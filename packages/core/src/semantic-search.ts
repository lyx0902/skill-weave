import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type {
  BgeM3EmbeddingConfig,
  SkillAliasesDocument,
  SkillGraphSnapshot,
  SkillNode,
} from './types.js';

interface EmbeddingCacheEntry {
  contentHash: string;
  vector: number[];
  updatedAt: string;
}

interface EmbeddingCacheFile {
  version: 1;
  model: string;
  entries: Record<string, EmbeddingCacheEntry>;
}

/**
 * Parse a standard .env file without external dependencies.
 */
export function parseDotEnvContent(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim().replace(/^export\s+/, '');
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) result[key] = value;
  }
  return result;
}

/**
 * Load environment variables from candidate .env files (process.env always wins).
 */
export function loadDotEnvVars(candidatePaths: string[], baseEnv: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const filePath of candidatePaths) {
    if (!filePath || !existsSync(filePath)) continue;
    try {
      const parsed = parseDotEnvContent(readFileSync(filePath, 'utf8'));
      for (const [k, v] of Object.entries(parsed)) {
        if (!(k in merged) && v !== '') merged[k] = v;
      }
    } catch {
      // ignore unreadable .env
    }
  }
  for (const [k, v] of Object.entries(baseEnv)) {
    if (typeof v === 'string' && v !== '') {
      merged[k] = v;
    }
  }
  return merged;
}

/**
 * Resolve optional BGE-M3 / OpenAI-compatible embedding configuration.
 * Returns null if no API key & base URL are configured (graceful fallback to pure BM25).
 */
export function resolveBgeM3Config(options?: {
  workspaceRoot?: string;
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
}): BgeM3EmbeddingConfig | null {
  const candidates: string[] = [];
  if (options?.workspaceRoot) {
    candidates.push(join(options.workspaceRoot, '.env.local'), join(options.workspaceRoot, '.env'));
  }
  if (options?.dataDir) {
    candidates.push(join(options.dataDir, '.env'));
  }

  const vars = loadDotEnvVars(candidates, options?.env ?? process.env);
  const baseUrl = (vars.SKILL_WEAVE_EMBEDDING_BASE_URL || vars.BGE_M3_API_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (vars.SKILL_WEAVE_EMBEDDING_API_KEY || vars.BGE_M3_API_KEY || '').trim();
  const model = (vars.SKILL_WEAVE_EMBEDDING_MODEL || vars.BGE_M3_MODEL || 'BAAI/bge-m3').trim();
  const timeoutRaw = Number(vars.SKILL_WEAVE_EMBEDDING_TIMEOUT_MS || '8000');
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw >= 1000 ? timeoutRaw : 8000;

  if (!baseUrl || !apiKey) return null;
  return { baseUrl, apiKey, model, timeoutMs };
}

function atomicWrite(filePath: string, data: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  renameSync(tmp, filePath);
}

/**
 * Read persisted offline bilingual aliases (`${dataDir}/aliases.json`).
 */
export function readAliasesDocument(dataDir: string): SkillAliasesDocument {
  const filePath = join(dataDir, 'aliases.json');
  if (!existsSync(filePath)) {
    return { version: 1, updatedAt: new Date(0).toISOString(), aliases: {} };
  }
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<SkillAliasesDocument>;
    const aliases: Record<string, string[]> = {};
    if (raw.aliases && typeof raw.aliases === 'object') {
      for (const [k, v] of Object.entries(raw.aliases)) {
        if (Array.isArray(v)) {
          aliases[k.toLowerCase()] = v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
        }
      }
    }
    return {
      version: 1,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      aliases,
    };
  } catch {
    return { version: 1, updatedAt: new Date(0).toISOString(), aliases: {} };
  }
}

export function writeAliasesDocument(dataDir: string, aliases: Record<string, string[]>): SkillAliasesDocument {
  const doc: SkillAliasesDocument = {
    version: 1,
    updatedAt: new Date().toISOString(),
    aliases,
  };
  atomicWrite(join(dataDir, 'aliases.json'), doc);
  return doc;
}

/**
 * Build an offline LLM prompt to enrich bilingual colloquial aliases/tags for installed Skills.
 */
export function buildAliasGenerationPrompt(snapshot: SkillGraphSnapshot, packId?: string): {
  prompt: string;
  skillCount: number;
} {
  const targets = snapshot.nodes.filter(
    (n) => n.role !== 'ghost-missing' && (!packId || n.packId === packId),
  );
  const catalog = targets.map((n) => ({
    id: n.id,
    pack: n.packId,
    description: n.description.slice(0, 180),
  }));

  const prompt = [
    'You are generating bilingual (Chinese + English) search aliases for local AI Agent Skills.',
    'For each skill below, return 5-8 concise colloquial Chinese & English search phrases/synonyms users would type when looking for that capability.',
    'Return ONLY a JSON object mapping skillId -> string[] (no markdown fences):',
    '{"paper-poster-html": ["学术海报", "会议海报", "做poster", "conference poster html"]}',
    '',
    'Skills:',
    JSON.stringify(catalog, null, 2),
  ].join('\n');

  return { prompt, skillCount: targets.length };
}

export function buildSkillEmbeddingText(node: SkillNode, aliases?: string[]): string {
  const parts = [
    node.id,
    node.name !== node.id ? node.name : '',
    `pack:${node.packId}`,
    node.description,
    aliases && aliases.length > 0 ? `aliases: ${aliases.join(', ')}` : '',
    node.headings.slice(0, 8).map((h) => h.text).join(' | '),
  ].filter(Boolean);
  return parts.join('\n').slice(0, 1200);
}

export function computeEmbeddingContentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export type EmbeddingFetchFn = typeof fetch;

/**
 * Call an OpenAI-compatible `/embeddings` endpoint (e.g. SiliconFlow / DeepInfra / local vLLM serving BAAI/bge-m3).
 */
export async function fetchOpenAiCompatibleEmbeddings(
  inputs: string[],
  config: BgeM3EmbeddingConfig,
  fetchFn: EmbeddingFetchFn = fetch,
  options?: { maxRetries?: number },
): Promise<number[][]> {
  if (inputs.length === 0) return [];
  const endpoint = config.baseUrl.endsWith('/embeddings')
    ? config.baseUrl
    : `${config.baseUrl}/embeddings`;
  const maxRetries = options?.maxRetries ?? 3;

  const effectiveTimeoutMs = inputs.length > 1 ? Math.max(config.timeoutMs, 30000) : config.timeoutMs;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);
    try {
      const resp = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          input: inputs,
        }),
        signal: controller.signal,
      });
      if (resp.status === 429 && attempt < maxRetries) {
        const retryAfterSec = Number(resp.headers.get('retry-after') || '0');
        const waitMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 15000)
            : 2500 * (attempt + 1);
        clearTimeout(timer);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      if (!resp.ok) {
        throw new Error(`Embedding API HTTP ${resp.status}: ${await resp.text()}`);
      }
      const json = (await resp.json()) as {
        data?: Array<{ index?: number; embedding?: number[] }>;
      };
      const rows = Array.isArray(json.data) ? json.data : [];
      rows.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      const vectors = rows.map((r) => (Array.isArray(r.embedding) ? r.embedding : []));
      if (vectors.length !== inputs.length || vectors.some((v) => v.length === 0)) {
        throw new Error('Embedding API returned incomplete vector payload.');
      }
      return vectors;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Embedding API exhausted retries.');
}

function readEmbeddingCache(dataDir: string, model: string): EmbeddingCacheFile {
  const filePath = join(dataDir, 'embeddings-cache.json');
  if (!existsSync(filePath)) {
    return { version: 1, model, entries: {} };
  }
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<EmbeddingCacheFile>;
    if (raw.model !== model || !raw.entries || typeof raw.entries !== 'object') {
      return { version: 1, model, entries: {} };
    }
    return { version: 1, model, entries: raw.entries };
  } catch {
    return { version: 1, model, entries: {} };
  }
}

/**
 * Incrementally build/update the local BGE-M3 embedding vector cache for all real skills.
 */
export async function syncSkillEmbeddingsCache(
  snapshot: SkillGraphSnapshot,
  config: BgeM3EmbeddingConfig,
  options?: {
    dataDir?: string;
    aliases?: Record<string, string[]>;
    fetchFn?: EmbeddingFetchFn;
    batchSize?: number;
  },
): Promise<{
  vectors: Map<string, number[]>;
  embeddedCount: number;
  cachedCount: number;
}> {
  const cache = options?.dataDir
    ? readEmbeddingCache(options.dataDir, config.model)
    : { version: 1 as const, model: config.model, entries: {} };

  const vectors = new Map<string, number[]>();
  const toEmbed: Array<{ id: string; text: string; hash: string }> = [];
  let cachedCount = 0;

  for (const node of snapshot.nodes) {
    if (node.role === 'ghost-missing') continue;
    const text = buildSkillEmbeddingText(node, options?.aliases?.[node.id]);
    const hash = computeEmbeddingContentHash(text);
    const hit = cache.entries[node.id];
    if (hit && hit.contentHash === hash && hit.vector.length > 0) {
      vectors.set(node.id, hit.vector);
      cachedCount += 1;
    } else {
      toEmbed.push({ id: node.id, text, hash });
    }
  }

  const batchSize = Math.max(1, Math.min(options?.batchSize ?? 32, 64));
  let embeddedCount = 0;
  for (let i = 0; i < toEmbed.length; i += batchSize) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 600));
    }
    const batch = toEmbed.slice(i, i + batchSize);
    const batchVectors = await fetchOpenAiCompatibleEmbeddings(
      batch.map((b) => b.text),
      config,
      options?.fetchFn,
    );
    const now = new Date().toISOString();
    for (let j = 0; j < batch.length; j += 1) {
      vectors.set(batch[j].id, batchVectors[j]);
      cache.entries[batch[j].id] = {
        contentHash: batch[j].hash,
        vector: batchVectors[j],
        updatedAt: now,
      };
      embeddedCount += 1;
    }
    // Checkpoint cache after each batch so rate limits never lose computed vectors
    if (options?.dataDir) {
      atomicWrite(join(options.dataDir, 'embeddings-cache.json'), cache);
    }
  }

  return { vectors, embeddedCount, cachedCount };
}

/**
 * Compute cosine similarity scores for a query against cached BGE-M3 skill vectors.
 * Fails softly (returns null) if network/API is unavailable so BM25 remains uninterrupted.
 */
export async function computeBgeM3QueryScores(
  snapshot: SkillGraphSnapshot,
  query: string,
  config: BgeM3EmbeddingConfig,
  options?: {
    dataDir?: string;
    aliases?: Record<string, string[]>;
    fetchFn?: EmbeddingFetchFn;
    cachedVectors?: Map<string, number[]>;
    batchSize?: number;
    onError?: (err: unknown) => void;
  },
): Promise<Map<string, number> | null> {
  try {
    const vectors =
      options?.cachedVectors ??
      (await syncSkillEmbeddingsCache(snapshot, config, {
        dataDir: options?.dataDir,
        aliases: options?.aliases,
        fetchFn: options?.fetchFn,
        batchSize: options?.batchSize,
      })).vectors;
    const [queryVec] = await fetchOpenAiCompatibleEmbeddings([query], config, options?.fetchFn);
    const scores = new Map<string, number>();
    for (const [skillId, vec] of vectors.entries()) {
      const sim = cosineSimilarity(queryVec, vec);
      if (sim > 0.25) {
        scores.set(skillId, Number(sim.toFixed(4)));
      }
    }
    return scores;
  } catch (err) {
    options?.onError?.(err);
    return null;
  }
}
