import type { ParsedSkillDocument } from '../ast-parser.js';
import type { SkillEdge } from '../types.js';
import { createEdge, isValidSkillToken, normalizeToken } from './common.js';

export interface PathAndGhostResult {
  edges: SkillEdge[];
  sharedRefs: string[];
  referencedAssets: string[];
}

const SIBLING_SKILL_PATH_RE = /\.\.\/([a-z][a-z0-9_-]{1,63})\/SKILL\.md\b/gi;
const SHARED_REF_RE = /\.\.\/(shared-references\/[a-zA-Z0-9_./-]+)/g;
const CROSS_SKILL_ROOT_RE =
  /(?:\.claude|\.agents|\.agent|~\/\.claude|~\/\.agents|~\/\.gemini\/config)\/skills\/([a-z][a-z0-9_-]{1,63})(?:\/|(?=['"`\s)]))/gi;
const LOCAL_ASSET_LINK_RE =
  /(?:^|[\s(`"'[])(\.?\/?(?:references|scripts|templates|data)\/[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*\.[a-zA-Z0-9]{1,8})(?:$|[\s)`"'.,;:\]])/g;

export function extractPathsAndGhosts(
  skillId: string,
  doc: ParsedSkillDocument,
  knownIds: Set<string>,
): PathAndGhostResult {
  const edges: SkillEdge[] = [];
  const seenTargets = new Set<string>();
  const sharedRefs = new Set<string>();
  const referencedAssets = new Set<string>();

  const pushTarget = (rawTarget: string, label: string) => {
    const target = normalizeToken(rawTarget);
    if (target === skillId || target === 'shared-references' || seenTargets.has(target)) return;
    if (!isValidSkillToken(target, knownIds)) return;
    seenTargets.add(target);
    edges.push(
      createEdge({
        source: skillId,
        target,
        kind: 'requires',
        origin: 'path-and-ghost',
        confidence: 'high',
        label,
      }),
    );
  };

  // 1. Inspect AST markdown links first
  for (const link of doc.links) {
    const url = link.url.split('#')[0].trim();
    if (!url || /^https?:\/\//i.test(url) || url.startsWith('mailto:')) continue;

    const sharedMatch = url.match(/^\.\.\/(shared-references\/.+)$/);
    if (sharedMatch) {
      sharedRefs.add(`../${sharedMatch[1]}`);
      continue;
    }

    const siblingMatch = url.match(/^\.\.\/([a-z][a-z0-9_-]{1,63})\/SKILL\.md$/i);
    if (siblingMatch) {
      pushTarget(siblingMatch[1], 'relative SKILL.md link');
      continue;
    }

    const localAssetMatch = url.match(/^(?:\.\/)?((?:references|scripts|templates|data)\/[a-zA-Z0-9_./-]+)$/);
    if (localAssetMatch && !localAssetMatch[1].includes('<') && !localAssetMatch[1].includes('{')) {
      referencedAssets.add(localAssetMatch[1]);
    }
  }

  // 2. Scan full body for shared-references fingerprints (even in inline code or blockquotes)
  SHARED_REF_RE.lastIndex = 0;
  let sharedBodyMatch: RegExpExecArray | null;
  while ((sharedBodyMatch = SHARED_REF_RE.exec(doc.body)) !== null) {
    sharedRefs.add(`../${sharedBodyMatch[1]}`);
  }

  // 3. Scan full body for ../<name>/SKILL.md
  SIBLING_SKILL_PATH_RE.lastIndex = 0;
  let sibMatch: RegExpExecArray | null;
  while ((sibMatch = SIBLING_SKILL_PATH_RE.exec(doc.body)) !== null) {
    pushTarget(sibMatch[1], 'relative path');
  }

  // 4. Scan full body (including bash code blocks) for .claude/skills/<name>/... or ~/.agents/skills/<name>/...
  CROSS_SKILL_ROOT_RE.lastIndex = 0;
  let crossMatch: RegExpExecArray | null;
  while ((crossMatch = CROSS_SKILL_ROOT_RE.exec(doc.body)) !== null) {
    pushTarget(crossMatch[1], 'skill path reference');
  }

  // 5. Scan non-cross-skill local asset references for SkillScriptBench asset-drift checking
  for (const line of doc.body.split(/\r?\n/)) {
    // Ignore lines referencing ANOTHER skill's directory or generic e.g. examples
    if (/(?:\.claude|\.agents|\.agent|~\/\.claude|~\/\.agents)\/skills\//i.test(line)) continue;
    if (line.includes('../')) continue;
    if (/\be\.g\.,?\s/i.test(line)) continue;
    if (/\bsee\s+`[a-z][a-z0-9_-]+`\s+(?:references|scripts|templates)\//i.test(line)) continue;

    LOCAL_ASSET_LINK_RE.lastIndex = 0;
    let assetMatch: RegExpExecArray | null;
    while ((assetMatch = LOCAL_ASSET_LINK_RE.exec(line)) !== null) {
      const cleaned = assetMatch[1].replace(/^\.\//, '');
      if (cleaned.includes('<') || cleaned.includes('*') || cleaned.includes('{') || cleaned.includes('$')) {
        continue;
      }
      referencedAssets.add(cleaned);
    }
  }

  return {
    edges,
    sharedRefs: Array.from(sharedRefs).sort(),
    referencedAssets: Array.from(referencedAssets).sort(),
  };
}
