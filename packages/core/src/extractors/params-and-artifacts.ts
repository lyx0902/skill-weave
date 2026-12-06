import { basename } from 'node:path';
import type { ParsedSkillDocument } from '../ast-parser.js';
import type { ArtifactContract, SkillEdge, SkillParameterSpec, SkillParameterType } from '../types.js';
import { createEdge } from './common.js';

const CONSTANTS_SECTION_RE = /^(?:constants|parameters|configuration|options|settings)$/i;
const INPUTS_SECTION_RE = /^(?:inputs|prerequisites|required inputs)$/i;
const OUTPUTS_SECTION_RE = /^(?:outputs|default outputs|deliverables|artifacts)$/i;

// Matches: **KEY = value** — description  OR  **KEY = `value`** — description
const CONSTANT_ITEM_RE = /^([A-Z][A-Z0-9_]{1,40})\s*=\s*(`[^`]+`|\([^)]+\)|[^\s—–-]+)\s*(?:[—–-]+\s*(.*))?$/;

const OPTIONS_LIST_RE = /\boptions?:\s*([^.\n]+)/i;
const BACKTICK_TOKEN_RE = /`([^`\n]{1,40})`/g;
const UPPERCASE_ARTIFACT_RE =
  /`((?:[a-z0-9_.-]+\/)*[A-Z][A-Z0-9_-]{2,}(?:\.(?:md|json|pdf|tex|csv|yaml|yml|html|txt)))`/g;
const OUTPUT_LABEL_RE = /(?:^|\n)\s*(?:\*\*)?Outputs?:(?:\*\*)?\s*(.+)/gi;

function stripBackticks(val: string): string {
  return val.trim().replace(/^`|`$/g, '').trim();
}

function inferParameterSpec(name: string, rawVal: string, description: string): SkillParameterSpec {
  const cleanedVal = stripBackticks(rawVal);
  const isUnset = /^\(?(?:unset|none|null|empty)\)?$/i.test(cleanedVal);

  // Extract explicit enum options if present ("Options: `ICLR`, `NeurIPS`, ...")
  let options: string[] | undefined;
  const optMatch = description.match(OPTIONS_LIST_RE);
  if (optMatch) {
    const found: string[] = [];
    BACKTICK_TOKEN_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = BACKTICK_TOKEN_RE.exec(optMatch[1])) !== null) {
      const token = m[1].trim();
      if (token && !found.includes(token)) found.push(token);
    }
    if (found.length >= 2) {
      options = found;
    }
  } else {
    // Also detect inline enumerated modes like "`medium` (default): ... `hard`: ... `nightmare`:"
    const modeMatches = Array.from(description.matchAll(/`([a-z0-9_-]{2,24})`\s*(?:\([^)]*\))?\s*:/gi))
      .map((m) => m[1])
      .filter((v, idx, arr) => arr.indexOf(v) === idx);
    if (modeMatches.length >= 2 && (isUnset || modeMatches.includes(cleanedVal))) {
      options = modeMatches;
    }
  }

  let type: SkillParameterType = 'string';
  let defaultValue: string | number | boolean | null = isUnset ? null : cleanedVal;

  if (options && options.length >= 2) {
    type = 'enum';
  } else if (/^(?:true|false)$/i.test(cleanedVal)) {
    type = 'boolean';
    defaultValue = cleanedVal.toLowerCase() === 'true';
  } else if (/^-?\d+(?:\.\d+)?$/.test(cleanedVal)) {
    type = 'number';
    defaultValue = Number(cleanedVal);
  } else if (/(?:PATH|DIR|FILE|REPO|URL)/i.test(name)) {
    type = 'path';
  }

  let min: number | undefined;
  let max: number | undefined;
  if (type === 'number') {
    const rangeMatch = description.match(/\b(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\b/i);
    if (rangeMatch) {
      min = Number(rangeMatch[1]);
      max = Number(rangeMatch[2]);
    }
  }

  const required =
    isUnset && /\b(?:required|mandatory|must be set)\b/i.test(description) && !/\boptional|never blocks\b/i.test(description);

  return {
    name,
    type,
    defaultValue,
    required,
    options,
    min,
    max,
    description: description.trim(),
    source: 'constants',
  };
}

function parseArgumentHintFallback(argumentHint: string): SkillParameterSpec[] {
  const specs: SkillParameterSpec[] = [];
  const tokenRe = /\[([^\]]+)\]|<([^>]+)>/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(argumentHint)) !== null) {
    const optionalToken = match[1];
    const requiredToken = match[2];
    const rawName = (optionalToken ?? requiredToken ?? '').trim();
    if (!rawName) continue;
    const isPath = /(?:path|dir|file|pdf)/i.test(rawName);
    specs.push({
      name: rawName,
      type: isPath ? 'path' : 'string',
      defaultValue: null,
      required: Boolean(requiredToken),
      description: `Positional argument from argument-hint: ${argumentHint}`,
      source: 'argument-hint',
    });
  }
  return specs;
}

export interface ParamsAndArtifactsResult {
  parameters: SkillParameterSpec[];
  artifacts: ArtifactContract[];
}

export function extractParamsAndArtifacts(doc: ParsedSkillDocument): ParamsAndArtifactsResult {
  const parameters: SkillParameterSpec[] = [];
  const seenParams = new Set<string>();
  const artifacts: ArtifactContract[] = [];
  const seenArtifacts = new Set<string>();

  const addArtifact = (path: string, direction: 'input' | 'output', stage?: string) => {
    const cleaned = path.trim().replace(/^\.\//, '');
    if (!cleaned || cleaned.includes('<') || cleaned.includes('{')) return;
    const key = `${direction}::${cleaned}`;
    if (seenArtifacts.has(key)) return;
    seenArtifacts.add(key);
    artifacts.push({ path: cleaned, direction, stage });
  };

  for (const section of doc.sections) {
    // 1. Constants -> Parameters
    if (CONSTANTS_SECTION_RE.test(section.title)) {
      for (const item of section.listItems) {
        // Strip leading/trailing bold markers around "KEY = value"
        const normalized = item.replace(/\*\*/g, '').trim();
        const match = normalized.match(CONSTANT_ITEM_RE);
        if (!match) continue;
        const [, paramName, rawVal, desc = ''] = match;
        if (seenParams.has(paramName)) continue;
        seenParams.add(paramName);
        parameters.push(inferParameterSpec(paramName, rawVal, desc));
      }
    }

    // 2. Inputs section -> Input artifact contracts
    if (INPUTS_SECTION_RE.test(section.title)) {
      UPPERCASE_ARTIFACT_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = UPPERCASE_ARTIFACT_RE.exec(section.rawText)) !== null) {
        addArtifact(m[1], 'input', section.title);
      }
    }

    // 3. Outputs section -> Output artifact contracts
    if (OUTPUTS_SECTION_RE.test(section.title)) {
      UPPERCASE_ARTIFACT_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = UPPERCASE_ARTIFACT_RE.exec(section.rawText)) !== null) {
        addArtifact(m[1], 'output', section.title);
      }
    }

    // 4. Inline "**Output:** `...`" anywhere in a stage or body
    OUTPUT_LABEL_RE.lastIndex = 0;
    let outLine: RegExpExecArray | null;
    while ((outLine = OUTPUT_LABEL_RE.exec(section.rawText)) !== null) {
      const seg = outLine[1];
      UPPERCASE_ARTIFACT_RE.lastIndex = 0;
      let fm: RegExpExecArray | null;
      while ((fm = UPPERCASE_ARTIFACT_RE.exec(seg)) !== null) {
        const stageName = section.title === '__preamble__' ? undefined : section.title;
        addArtifact(fm[1], 'output', stageName);
      }
    }
  }

  // Fallback to frontmatter argument-hint if no Constants were declared
  if (parameters.length === 0 && doc.frontmatter.argumentHint) {
    parameters.push(...parseArgumentHintFallback(doc.frontmatter.argumentHint));
  }

  return { parameters, artifacts };
}

/**
 * Connect producer skills (output artifact) to consumer skills (input artifact) via `artifact_flow` edges.
 */
export function buildArtifactFlowEdges(
  skillArtifacts: Map<string, ArtifactContract[]>,
): SkillEdge[] {
  const producersByCanonical = new Map<string, Set<string>>();
  const consumersByCanonical = new Map<string, Set<string>>();

  const IGNORE_GENERIC_ARTIFACTS = new Set(['README.md', 'SKILL.md', 'CHANGELOG.md', 'LICENSE.md']);

  for (const [skillId, list] of skillArtifacts.entries()) {
    for (const contract of list) {
      const canonical = basename(contract.path);
      if (IGNORE_GENERIC_ARTIFACTS.has(canonical)) continue;
      if (contract.direction === 'output') {
        if (!producersByCanonical.has(canonical)) producersByCanonical.set(canonical, new Set());
        producersByCanonical.get(canonical)!.add(skillId);
      } else {
        if (!consumersByCanonical.has(canonical)) consumersByCanonical.set(canonical, new Set());
        consumersByCanonical.get(canonical)!.add(skillId);
      }
    }
  }

  const edges: SkillEdge[] = [];
  const seen = new Set<string>();

  for (const [artifactName, producers] of producersByCanonical.entries()) {
    const consumers = consumersByCanonical.get(artifactName);
    if (!consumers) continue;

    for (const producer of producers) {
      for (const consumer of consumers) {
        if (producer === consumer) continue;
        const key = `${producer}::${consumer}::${artifactName}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push(
          createEdge({
            source: producer,
            target: consumer,
            kind: 'artifact_flow',
            origin: 'params-and-artifacts',
            confidence: 'medium',
            artifact: artifactName,
            label: artifactName,
          }),
        );
      }
    }
  }

  return edges;
}
