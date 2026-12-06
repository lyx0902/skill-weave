import type { ParsedSkillDocument } from '../ast-parser.js';
import type { SkillEdge } from '../types.js';
import { createEdge, isValidSkillToken, normalizeToken } from './common.js';

export interface DeclaredDepsResult {
  edges: SkillEdge[];
  deprecated: boolean;
  supersededBy?: string;
}

const USES_SKILLS_RE =
  /\b(?:uses|requires|depends on|powered by|delegates to)\s+((?:`?[a-z][a-z0-9_-]{1,63}`?(?:\s*(?:,|and|\+|\/)\s*)?)+)\s+skills?\b/gi;

const ACTION_SKILL_RE =
  /\b(?:activate|using|with|via|invoke|call|run|delegat(?:e|ing)\s+to)\s+`\/?([a-z][a-z0-9_-]{1,63})`(?:\s*(?:\+|and|\/)\s*`\/?([a-z][a-z0-9_-]{1,63})`)?\s+skills?\b/gi;

const SKILL_DEPS_BLOCK_RE = /\*\*Skill Dependencies:?\*\*\s*(.+)/gi;

const SUPERSEDED_RE =
  /\b(?:deprecated|retired|replaced)\b[^.\n]{0,80}?\b(?:superseded by|replaced by|use|→|->|proceed with)\s+[`"]?\/?([a-z][a-z0-9_-]{2,63})[`"]?/i;

const ALTERNATIVE_RE =
  /\b(?:experimental\s+alternative|alternative|drop-in replacement)\s+to\s+[`"]?\/?([a-z][a-z0-9_-]{2,63})[`"]?/gi;

const CONFLICTS_RE =
  /\b(?:conflicts?\s+with|mutually exclusive with|do not combine with)\s+[`"]?\/?([a-z][a-z0-9_-]{2,63})[`"]?/gi;

function extractTokensFromListPhrase(phrase: string): string[] {
  const tokens: string[] = [];
  const parts = phrase.split(/(?:,|\band\b|\+|\/)/i);
  for (const part of parts) {
    const clean = normalizeToken(part);
    if (clean && isValidSkillToken(clean)) {
      tokens.push(clean);
    }
  }
  return tokens;
}

export function extractDeclaredDeps(
  skillId: string,
  doc: ParsedSkillDocument,
  knownIds: Set<string>,
): DeclaredDepsResult {
  const edges: SkillEdge[] = [];
  const seen = new Set<string>();
  let deprecated = false;
  let supersededBy: string | undefined;

  const pushEdge = (
    source: string,
    target: string,
    kind: SkillEdge['kind'],
    confidence: SkillEdge['confidence'],
    label?: string,
  ) => {
    if (source === target) return;
    const key = `${source}::${kind}::${target}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push(createEdge({ source, target, kind, origin: 'declared-deps', confidence, label }));
  };

  // 1. Frontmatter declared dependencies / parent / extends
  for (const dep of doc.frontmatter.declaredDependencies) {
    const target = normalizeToken(dep);
    if (isValidSkillToken(target, knownIds)) {
      pushEdge(skillId, target, 'requires', 'high', 'frontmatter');
    }
  }
  if (doc.frontmatter.parent) {
    const parent = normalizeToken(doc.frontmatter.parent);
    if (isValidSkillToken(parent, knownIds)) {
      pushEdge(parent, skillId, 'calls', 'high', 'frontmatter parent');
    }
  }
  if (doc.frontmatter.extends) {
    const ext = normalizeToken(doc.frontmatter.extends);
    if (isValidSkillToken(ext, knownIds)) {
      pushEdge(skillId, ext, 'requires', 'high', 'frontmatter extends');
    }
  }

  const combinedText = `${doc.frontmatter.description}\n${doc.body}`;

  // 2. Deprecation & Supersedes detection (SkillDAG)
  if (/\bDEPRECATED\b/i.test(doc.frontmatter.description) || /^#\s+.*DEPRECATED/im.test(doc.body)) {
    deprecated = true;
  }
  const supMatch = combinedText.match(SUPERSEDED_RE);
  if (supMatch) {
    const replacement = normalizeToken(supMatch[1]);
    if (replacement !== skillId && (knownIds.has(replacement) || isValidSkillToken(replacement))) {
      deprecated = true;
      supersededBy = replacement;
      pushEdge(replacement, skillId, 'supersedes', 'high', `replaces deprecated /${skillId}`);
    }
  }

  // 3. Alternative / Similar & Conflict detection (SkillDAG)
  ALTERNATIVE_RE.lastIndex = 0;
  let altMatch: RegExpExecArray | null;
  while ((altMatch = ALTERNATIVE_RE.exec(combinedText)) !== null) {
    const target = normalizeToken(altMatch[1]);
    if (target !== skillId && knownIds.has(target)) {
      pushEdge(skillId, target, 'similar_to', 'medium', 'alternative');
    }
  }

  CONFLICTS_RE.lastIndex = 0;
  let confMatch: RegExpExecArray | null;
  while ((confMatch = CONFLICTS_RE.exec(combinedText)) !== null) {
    const target = normalizeToken(confMatch[1]);
    if (target !== skillId && knownIds.has(target)) {
      pushEdge(skillId, target, 'conflicts_with', 'high', 'declared conflict');
    }
  }

  // 4. Semi-structured "Uses X, Y, Z skills" declarations (captures both installed & missing skills!)
  USES_SKILLS_RE.lastIndex = 0;
  let usesMatch: RegExpExecArray | null;
  while ((usesMatch = USES_SKILLS_RE.exec(combinedText)) !== null) {
    for (const target of extractTokensFromListPhrase(usesMatch[1])) {
      pushEdge(skillId, target, 'requires', 'high', 'declared dependency');
    }
  }

  // 5. "Activate `X` skill" / "using `X` skill" / "with `X` + `Y` skills"
  ACTION_SKILL_RE.lastIndex = 0;
  let actMatch: RegExpExecArray | null;
  while ((actMatch = ACTION_SKILL_RE.exec(combinedText)) !== null) {
    for (const raw of [actMatch[1], actMatch[2]]) {
      if (!raw) continue;
      const target = normalizeToken(raw);
      if (isValidSkillToken(target, knownIds)) {
        pushEdge(skillId, target, 'calls', 'high', 'skill invocation');
      }
    }
  }

  // 6. "**Skill Dependencies:** ..."
  SKILL_DEPS_BLOCK_RE.lastIndex = 0;
  let depBlock: RegExpExecArray | null;
  while ((depBlock = SKILL_DEPS_BLOCK_RE.exec(doc.body)) !== null) {
    for (const target of extractTokensFromListPhrase(depBlock[1])) {
      pushEdge(skillId, target, 'requires', 'high', 'Skill Dependencies');
    }
  }

  return { edges, deprecated, supersededBy };
}
