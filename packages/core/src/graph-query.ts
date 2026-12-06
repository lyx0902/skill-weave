import {
  computeBgeM3QueryScores,
  resolveBgeM3Config,
  type EmbeddingFetchFn,
} from './semantic-search.js';
import type {
  BgeM3EmbeddingConfig,
  GraphQueryConflict,
  GraphQueryMatch,
  GraphQueryPrerequisite,
  GraphQueryResult,
  GraphQueryStageContext,
  SkillGraphSnapshot,
  SkillNode,
} from './types.js';

export interface QueryGraphOptions {
  packId?: string;
  limit?: number;
  includeDeprecated?: boolean;
  /** Optional offline bilingual aliases (`skillId -> string[]`) */
  aliases?: Record<string, string[]>;
  /** Optional pre-computed vector cosine similarity scores (`skillId -> similarity`) fused via RRF */
  vectorScores?: Map<string, number> | null;
}

export interface HybridQueryGraphOptions extends QueryGraphOptions {
  workspaceRoot?: string;
  dataDir?: string;
  embeddingConfig?: BgeM3EmbeddingConfig | null;
  fetchFn?: EmbeddingFetchFn;
  cachedVectors?: Map<string, number[]>;
  onError?: (err: unknown) => void;
}

const EN_STOPWORDS = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'for', 'and', 'or', 'with', 'my', 'me',
  'is', 'are', 'be', 'do', 'does', 'can', 'this', 'that', 'it', 'if', 'as', 'at', 'by',
  'how', 'help', 'please', 'want', 'need', 'use', 'using', 'into', 'from', 'about',
]);

const CJK_STOPCHARS = new Set([
  '的', '了', '帮', '我', '把', '做', '一', '个', '下', '给', '在', '用', '去', '和',
  '与', '是', '有', '吗', '呢', '吧', '啊', '这', '那', '要', '想', '能', '让', '看',
  '跑', '写', '出', '成', '为', '对', '到', '里', '上', '中', '来', '请', '再', '更',
]);

/**
 * Built-in bidirectional Chinese <-> English technical domain bridge.
 * Expands colloquial Chinese or fuzzy English intents into canonical skill terms with zero external dependencies.
 */
const BILINGUAL_DOMAIN_BRIDGE: Array<[RegExp, string[]]> = [
  // Academic paper, poster, slides, talks, review, rebuttal
  [/海报|展板|poster/i, ['poster', 'paper-poster-html', 'conference', 'html', 'print']],
  [/幻灯片|演讲|答辩|ppt|pptx|beamer|slides|talk/i, ['slides', 'paper-slides', 'paper-talk', 'beamer', 'presentation', 'pptx']],
  [/写论文|论文写作|起草论文|latex|草稿|paper\s*writ/i, ['paper-writing', 'paper-write', 'paper-plan', 'latex', 'pdf']],
  [/编译论文|编译pdf|构建pdf|compile\s*pdf|latex\s*error/i, ['paper-compile', 'latex', 'pdf', 'compile']],
  [/大纲|提纲|规划论文|outline/i, ['paper-plan', 'outline']],
  [/润色|精修论文|改论文|polish\s*paper|improve\s*paper/i, ['auto-paper-improvement-loop', 'paper', 'polish']],
  [/反驳|回复审稿|审稿意见|rebuttal|openreview/i, ['rebuttal', 'reviewer', 'response']],
  [/重投|改投|换会议|resubmit/i, ['resubmit-pipeline', 'resubmit', 'venue']],
  [/查新|有没有人做过|新颖性|novelty/i, ['novelty-check', 'novelty', 'literature']],
  [/文献|相关工作|调研|综述|论文检索|related\s*work|literature|survey/i, ['research-lit', 'arxiv', 'semantic-scholar', 'openalex', 'literature']],
  [/引用|参考文献|bib|胡编|幻觉|citation|reference/i, ['citation-audit', 'citation-crosscheck', 'bibliography', 'bib']],
  [/数字核对|数据核对|诚实度|实验审计|claim\s*audit|verify\s*numbers/i, ['paper-claim-audit', 'experiment-audit', 'result-to-claim', 'verify']],
  [/证明|定理|引理|公式|推导|数学|lean|proof|theorem|lemma|formula/i, ['proof-checker', 'proof-writer', 'formula-derivation', 'lean-formalize', 'theorem', 'proof']],
  [/消融|ablation/i, ['ablation-planner', 'ablation']],
  [/找\s*idea|选题|灵感|头脑风暴|研究方向|brainstorm|idea/i, ['idea-discovery', 'idea-creator', 'research-pipeline', 'idea']],
  [/细化方案|打磨|研究方案|refine/i, ['research-refine', 'research-refine-pipeline', 'proposal']],
  [/实验计划|跑实验|部署实验|实验队列|gpu|训练|experiment|training|modal|vast/i, ['experiment-plan', 'experiment-bridge', 'run-experiment', 'experiment-queue', 'monitor-experiment', 'training-check']],
  [/基金|国自然|nsfc|nsf|科研费|kakenhi|grant/i, ['grant-proposal', 'grant', 'funding']],
  [/审稿|锐评|拒稿|敌对评审|hostile|adversarial|kill\s*argument/i, ['kill-argument', 'research-review', 'auto-review-loop', 'review']],
  [/架构图|流程图|配图|插图|画图|作图|svg|mermaid|diagram|figure|chart/i, ['figure-spec', 'paper-figure', 'paper-illustration', 'mermaid-diagram', 'pixel-art']],
  [/像素图|像素画|pixel/i, ['pixel-art', 'svg']],
  [/知识库|wiki|field\s*map/i, ['research-wiki', 'wiki-enrich']],
  [/面试|八股|速查|cheatsheet|interview/i, ['interview-cheatsheet', 'tutorial']],
  [/overleaf|同步/i, ['overleaf-sync', 'overleaf']],
  [/机器人|具身|embodied|robot/i, ['idea-discovery-robot', 'robotics']],

  // Patent workflow
  [/专利|发明|实用新型|patent|cnipa|uspto/i, ['patent-pipeline', 'patent', 'invention']],
  [/权利要求|claim/i, ['claims-drafting', 'claims', 'patent']],
  [/现有技术|专利检索|prior\s*art/i, ['prior-art-search', 'patent-novelty-check', 'prior-art']],
  [/说明书|实施例|embodiment|specification/i, ['specification-writing', 'embodiment-description', 'figure-description']],
  [/专利审查|审查意见|examiner/i, ['patent-review', 'examiner']],

  // Frontend, Web UI, Design System, Styling, Brand, Banner
  [/前端|网页|界面|落地页|官网|后台|仪表盘|dashboard|landing\s*page|frontend|web\s*ui|interface/i, ['impeccable', 'ui-ux-pro-max', 'ui-styling', 'design-system', 'design', 'frontend', 'ui']],
  [/暗黑模式|深色模式|无障碍|响应式|tailwind|shadcn|radix|react|dark\s*mode|a11y|accessible|responsive/i, ['ui-styling', 'impeccable', 'ui-ux-pro-max', 'tailwind', 'shadcn', 'accessibility', 'dark']],
  [/设计系统|设计规范|token|变量|配色|字体|typography|palette|design\s*system/i, ['design-system', 'ui-ux-pro-max', 'impeccable', 'tokens', 'palette']],
  [/品牌|视觉识别|调性|brand|identity|voice/i, ['brand', 'design', 'identity']],
  [/横幅|海报图|广告图|首图|banner|hero\s*image|social\s*media/i, ['banner-design', 'design', 'banner']],
  [/动效|动画|精修|打磨界面|审计界面|animate|polish|critique|audit|harden/i, ['impeccable', 'ui-ux-pro-max', 'polish', 'audit', 'animate']],
  [/原型|先跑通|端到端实现|prototype|implement\s*feature/i, ['research-implement-feature', 'prototype']],
  [/报错|排错|调试|兼容|社区|解法|bug|error|workaround|debug/i, ['web-debug-search', 'debug', 'error', 'compatibility', 'github', 'stackoverflow']],
  [/性能分析|瓶颈|profile|benchmark|bottleneck/i, ['system-profile', 'profile', 'benchmark']],
  [/mcp\s*app|交互组件|小组件|widget/i, ['mcp-app-development', 'generative_ui']],
  [/图谱|编排|技能管理|依赖检查|skill\s*weave|skill\s*graph|pipeline/i, ['skill-weave', 'graph', 'pipeline']],
  [/定时|自动化|cron|schedule|automation/i, ['automation', 'schedule']],
  [/插件|plugin/i, ['plugin', 'agy-customizations']],
  [/飞书|通知|feishu|lark/i, ['feishu-notify', 'notify']],
];

function extractBaseTokens(text: string, dropStopwords: boolean): string[] {
  const lower = text.toLowerCase();
  const rawLatin = lower.match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  const latin: string[] = [];
  for (const tok of rawLatin) {
    if (tok.includes('-')) {
      latin.push(tok);
      for (const part of tok.split('-')) {
        if (part.length >= 2 && (!dropStopwords || !EN_STOPWORDS.has(part))) {
          latin.push(part);
        }
      }
    } else if (tok.length >= 2 && (!dropStopwords || !EN_STOPWORDS.has(tok))) {
      latin.push(tok);
    }
  }

  const cjkRuns = lower.match(/[\u4e00-\u9fff]+/g) ?? [];
  const cjkTokens: string[] = [];
  for (const run of cjkRuns) {
    if (run.length >= 2 && run.length <= 4) {
      cjkTokens.push(run);
    }
    for (let i = 0; i < run.length - 1; i += 1) {
      const bi = run[i] + run[i + 1];
      if (!dropStopwords || (!CJK_STOPCHARS.has(run[i]) || !CJK_STOPCHARS.has(run[i + 1]))) {
        cjkTokens.push(bi);
      }
    }
    // Only keep single CJK chars if the query itself is very short and the char is meaningful
    if (run.length === 1 && (!dropStopwords || !CJK_STOPCHARS.has(run[0]))) {
      cjkTokens.push(run[0]);
    }
  }

  return [...latin, ...cjkTokens];
}

function expandBilingualTerms(query: string): string[] {
  const expanded: string[] = [];
  for (const [pattern, terms] of BILINGUAL_DOMAIN_BRIDGE) {
    if (pattern.test(query)) {
      expanded.push(...terms);
    }
  }
  return Array.from(new Set(expanded.map((t) => t.toLowerCase())));
}

interface IndexedDoc {
  node: SkillNode;
  idTokens: string[];
  aliasTokens: string[];
  descTokens: string[];
  headingTokens: string[];
  packTokens: string[];
  termFreq: Map<string, number>;
  docLen: number;
}

const FIELD_WEIGHTS = {
  id: 5.0,
  alias: 3.6,
  desc: 2.2,
  heading: 1.4,
  pack: 1.0,
} as const;

function buildBm25Index(nodes: SkillNode[], aliases?: Record<string, string[]>): {
  docs: IndexedDoc[];
  df: Map<string, number>;
  avgDocLen: number;
} {
  const docs: IndexedDoc[] = [];
  const df = new Map<string, number>();
  let totalLen = 0;

  for (const node of nodes) {
    if (node.role === 'ghost-missing') continue;
    const idTokens = extractBaseTokens(`${node.id} ${node.name}`, false);
    const aliasList = aliases?.[node.id] ?? aliases?.[node.id.toLowerCase()] ?? [];
    const aliasTokens = extractBaseTokens(aliasList.join(' '), true);
    const descTokens = extractBaseTokens(node.description, true);
    const headingTokens = extractBaseTokens(node.headings.map((h) => h.text).join(' '), true);
    const packTokens = extractBaseTokens(node.packId, false);

    // Weighted term frequency per document
    const termFreq = new Map<string, number>();
    const addField = (tokens: string[], weight: number) => {
      for (const tok of tokens) {
        termFreq.set(tok, (termFreq.get(tok) ?? 0) + weight);
      }
    };
    addField(idTokens, FIELD_WEIGHTS.id);
    addField(aliasTokens, FIELD_WEIGHTS.alias);
    addField(descTokens, FIELD_WEIGHTS.desc);
    addField(headingTokens, FIELD_WEIGHTS.heading);
    addField(packTokens, FIELD_WEIGHTS.pack);

    let docLen = 0;
    for (const [tok, tf] of termFreq.entries()) {
      docLen += tf;
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
    totalLen += docLen;
    docs.push({
      node,
      idTokens,
      aliasTokens,
      descTokens,
      headingTokens,
      packTokens,
      termFreq,
      docLen,
    });
  }

  return {
    docs,
    df,
    avgDocLen: docs.length > 0 ? totalLen / docs.length : 1,
  };
}

function scoreDocBm25(
  doc: IndexedDoc,
  N: number,
  avgDocLen: number,
  df: Map<string, number>,
  queryLower: string,
  directTokens: string[],
  bridgeTerms: string[],
): { score: number; matchedBy: Set<'bm25' | 'alias' | 'bilingual'> } {
  const k1 = 1.2;
  const b = 0.75;
  const matchedBy = new Set<'bm25' | 'alias' | 'bilingual'>();

  const idLower = doc.node.id.toLowerCase();
  const nameLower = doc.node.name.toLowerCase();
  const descLower = doc.node.description.toLowerCase();
  const aliasSet = new Set(doc.aliasTokens);

  let score = 0;

  // Exact / phrase match boost
  if (queryLower.length >= 2) {
    if (idLower === queryLower || nameLower === queryLower) {
      score += 24;
      matchedBy.add('bm25');
    } else if (idLower.includes(queryLower) || nameLower.includes(queryLower)) {
      score += 11;
      matchedBy.add('bm25');
    } else if (descLower.includes(queryLower)) {
      score += 5;
      matchedBy.add('bm25');
    }
  }

  const scoreToken = (tok: string, multiplier: number, isBridge: boolean) => {
    const tf = doc.termFreq.get(tok) ?? 0;
    if (tf <= 0) return;
    const docFreq = df.get(tok) ?? 0;
    const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
    const norm = 1 - b + b * (doc.docLen / Math.max(1, avgDocLen));
    const contrib = idf * ((tf * (k1 + 1)) / (tf + k1 * norm)) * multiplier;
    if (contrib > 0) {
      score += contrib;
      matchedBy.add(isBridge ? 'bilingual' : 'bm25');
      if (aliasSet.has(tok)) matchedBy.add('alias');
    }
  };

  const uniqueDirect = Array.from(new Set(directTokens));
  for (const tok of uniqueDirect) {
    scoreToken(tok, 1.0, false);
  }

  // Bilingual domain bridge expansion (exact skill-id hits get a clean boost; generic terms use standard BM25 IDF)
  const directSet = new Set(uniqueDirect);
  for (const term of bridgeTerms) {
    if (idLower === term || nameLower === term) {
      score += 8.5;
      matchedBy.add('bilingual');
      continue;
    }
    const subTokens = extractBaseTokens(term, true);
    for (const st of subTokens) {
      if (!directSet.has(st)) {
        scoreToken(st, 0.72, true);
      }
    }
  }

  if (score > 0 && doc.node.deprecated) {
    // Demote deprecated skills so their active replacements rank first while still surfacing alerts
    score *= 0.6;
  }

  return { score: Number(score.toFixed(3)), matchedBy };
}

/**
 * Synchronous Field-Weighted BM25 + Bilingual Domain Bridge + Optional Aliases & RRF Vector Fusion.
 */
export function querySkillGraph(
  snapshot: SkillGraphSnapshot,
  query: string,
  options: QueryGraphOptions = {},
): GraphQueryResult {
  const trimmed = query.trim();
  const limit = Math.max(1, Math.min(options.limit ?? 5, 25));
  const includeDeprecated = options.includeDeprecated ?? true;

  const nodeById = new Map<string, SkillNode>();
  for (const node of snapshot.nodes) nodeById.set(node.id, node);

  const candidateNodes = snapshot.nodes.filter((node) => {
    if (node.role === 'ghost-missing') return false;
    if (options.packId && node.packId !== options.packId) return false;
    if (!includeDeprecated && node.deprecated) return false;
    return true;
  });

  const queryLower = trimmed.toLowerCase();
  const directTokens = extractBaseTokens(trimmed, true);
  const bridgeTerms = expandBilingualTerms(trimmed);

  const { docs, df, avgDocLen } = buildBm25Index(candidateNodes, options.aliases);
  const N = Math.max(1, docs.length);

  const bm25Ranked: Array<{
    node: SkillNode;
    score: number;
    matchedBy: Set<'bm25' | 'alias' | 'bilingual' | 'vector'>;
  }> = [];

  for (const doc of docs) {
    if (!trimmed) {
      bm25Ranked.push({
        node: doc.node,
        score: doc.node.outDegree + 1,
        matchedBy: new Set(['bm25']),
      });
      continue;
    }
    const { score, matchedBy } = scoreDocBm25(
      doc,
      N,
      avgDocLen,
      df,
      queryLower,
      directTokens,
      bridgeTerms,
    );
    if (score > 0) {
      bm25Ranked.push({
        node: doc.node,
        score,
        matchedBy: matchedBy as Set<'bm25' | 'alias' | 'bilingual' | 'vector'>,
      });
    }
  }

  bm25Ranked.sort((a, b) => b.score - a.score || a.node.id.localeCompare(b.node.id));

  // Optional Reciprocal Rank Fusion (RRF) with BGE-M3 / vector cosine similarities
  let finalRanked = bm25Ranked;
  if (trimmed && options.vectorScores && options.vectorScores.size > 0) {
    const rrfK = 60;
    const fusedMap = new Map<
      string,
      { node: SkillNode; rrf: number; matchedBy: Set<'bm25' | 'alias' | 'bilingual' | 'vector'> }
    >();

    bm25Ranked.forEach((item, idx) => {
      fusedMap.set(item.node.id, {
        node: item.node,
        rrf: 1 / (rrfK + idx + 1),
        matchedBy: new Set(item.matchedBy),
      });
    });

    const vecSorted = Array.from(options.vectorScores.entries())
      .filter(([id]) => {
        const n = nodeById.get(id);
        if (!n || n.role === 'ghost-missing') return false;
        if (options.packId && n.packId !== options.packId) return false;
        if (!includeDeprecated && n.deprecated) return false;
        return true;
      })
      .sort((a, b) => b[1] - a[1]);

    vecSorted.forEach(([id], idx) => {
      const n = nodeById.get(id);
      if (!n) return;
      const vecWeight = n.deprecated ? 0.6 : 1.0;
      const contrib = (1 / (rrfK + idx + 1)) * vecWeight;
      const existing = fusedMap.get(id);
      if (existing) {
        existing.rrf += contrib;
        existing.matchedBy.add('vector');
      } else {
        fusedMap.set(id, {
          node: n,
          rrf: contrib,
          matchedBy: new Set(['vector']),
        });
      }
    });

    finalRanked = Array.from(fusedMap.values())
      .map((entry) => ({
        node: entry.node,
        score: Number((entry.rrf * 1000).toFixed(3)),
        matchedBy: entry.matchedBy,
      }))
      .sort((a, b) => b.score - a.score || a.node.id.localeCompare(b.node.id));
  }

  const matches: GraphQueryMatch[] = finalRanked.slice(0, limit).map((item) => ({
    skillId: item.node.id,
    name: item.node.name,
    role: item.node.role,
    packId: item.node.packId,
    score: item.score,
    description: item.node.description,
    filePath: item.node.filePath,
    deprecated: item.node.deprecated,
    supersededBy: item.node.supersededBy,
    vaulted: item.node.vaulted,
    matchedBy: Array.from(item.matchedBy),
  }));

  const matchedIds = new Set(matches.map((m) => m.skillId));

  // Expand 1-hop typed prerequisites / dependencies for matched skills
  const prerequisites: GraphQueryPrerequisite[] = [];
  const seenPrereq = new Set<string>();
  const stageContextMap = new Map<string, GraphQueryStageContext['parentPipelines']>();
  const conflicts: GraphQueryConflict[] = [];
  const seenConflict = new Set<string>();

  for (const edge of snapshot.edges) {
    if (
      matchedIds.has(edge.source) &&
      (edge.kind === 'requires' || edge.kind === 'calls' || edge.kind === 'sequence' || edge.kind === 'route')
    ) {
      const key = `${edge.source}::${edge.target}::${edge.kind}`;
      if (!seenPrereq.has(key)) {
        seenPrereq.add(key);
        const targetNode = nodeById.get(edge.target);
        prerequisites.push({
          from: edge.source,
          requires: edge.target,
          kind: edge.kind,
          layer: edge.layer,
          filePath: targetNode?.filePath,
          missing: targetNode?.role === 'ghost-missing',
        });
      }
    }

    if (
      matchedIds.has(edge.target) &&
      (edge.kind === 'sequence' || edge.kind === 'branch' || edge.kind === 'route')
    ) {
      if (!stageContextMap.has(edge.target)) stageContextMap.set(edge.target, []);
      stageContextMap.get(edge.target)!.push({
        pipelineId: edge.source,
        stageTitle: edge.label,
        order: edge.order,
      });
    }

    if (
      (matchedIds.has(edge.source) || matchedIds.has(edge.target)) &&
      (edge.kind === 'supersedes' || edge.kind === 'conflicts_with' || edge.kind === 'similar_to')
    ) {
      const key = `${edge.source}::${edge.kind}::${edge.target}`;
      if (!seenConflict.has(key)) {
        seenConflict.add(key);
        const message =
          edge.kind === 'supersedes'
            ? `"${edge.source}" supersedes deprecated "${edge.target}".`
            : edge.kind === 'conflicts_with'
              ? `"${edge.source}" conflicts with "${edge.target}".`
              : `"${edge.source}" is a similar alternative to "${edge.target}".`;
        conflicts.push({
          source: edge.source,
          target: edge.target,
          kind: edge.kind,
          message,
        });
      }
    }
  }

  for (const m of matches) {
    if (m.deprecated && m.supersededBy) {
      const key = `${m.supersededBy}::supersedes::${m.skillId}`;
      if (!seenConflict.has(key)) {
        seenConflict.add(key);
        conflicts.push({
          source: m.supersededBy,
          target: m.skillId,
          kind: 'supersedes',
          message: `"${m.skillId}" is DEPRECATED — use "${m.supersededBy}" instead.`,
        });
      }
    }
  }

  const stageContext: GraphQueryStageContext[] = Array.from(stageContextMap.entries()).map(
    ([skillId, parentPipelines]) => ({
      skillId,
      parentPipelines: parentPipelines.sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    }),
  );

  return {
    query: trimmed,
    matches,
    prerequisites,
    stageContext,
    conflicts,
  };
}

/**
 * Async hybrid search: combines BM25 + Bilingual Bridge + Aliases with optional BGE-M3 embeddings via RRF.
 * Automatically falls back to pure local BM25 when no BGE-M3 API key is configured.
 */
export async function querySkillGraphHybrid(
  snapshot: SkillGraphSnapshot,
  query: string,
  options: HybridQueryGraphOptions = {},
): Promise<GraphQueryResult & { hybridMode: 'bm25+bge-m3' | 'bm25-local' }> {
  const config =
    options.embeddingConfig !== undefined
      ? options.embeddingConfig
      : resolveBgeM3Config({
          workspaceRoot: options.workspaceRoot,
          dataDir: options.dataDir,
        });

  let vectorScores: Map<string, number> | null = options.vectorScores ?? null;
  if (!vectorScores && config && query.trim().length > 0) {
    vectorScores = await computeBgeM3QueryScores(snapshot, query, config, {
      dataDir: options.dataDir,
      aliases: options.aliases,
      fetchFn: options.fetchFn,
      cachedVectors: options.cachedVectors,
      onError: options.onError,
    });
  }

  const res = querySkillGraph(snapshot, query, {
    ...options,
    vectorScores,
  });

  return {
    ...res,
    hybridMode: vectorScores && vectorScores.size > 0 ? 'bm25+bge-m3' : 'bm25-local',
  };
}
