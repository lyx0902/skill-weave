import type { ParsedSkillDocument } from '../ast-parser.js';
import type { SkillEdge } from '../types.js';
import { createEdge, extractSlashSkills } from './common.js';

const OVERVIEW_SECTION_RE = /^(?:__preamble__|overview|pipeline|workflow|architecture|how it works|execution flow|stages)$/i;
const ARROW_LINE_RE = /(?:→|->|├──|└──|┌→|└→)/;
const OPTIONAL_HINT_RE = /\((?:optional|if\b[^)]*|conditional)\)|\boptional\b/i;
const REVERSE_OR_CONTEXT_RE =
  /\b(?:internally runs|inside|part of|called by|invoked (?:by|from)|orchestrated by|return to|back to|feeds? into|after|before|instead of|rather than|superseded by|replaced by|triggered by|used by)\b/i;

export function extractFlowChainEdges(
  skillId: string,
  doc: ParsedSkillDocument,
  knownIds: Set<string>,
): SkillEdge[] {
  const edges: SkillEdge[] = [];
  const seenTargets = new Set<string>();

  const candidateBlocks: Array<{ text: string; isBranchSection: boolean }> = [];

  for (const block of doc.codeBlocks) {
    // Skip executable shell/python/json code blocks that aren't diagram/flow blocks
    const lang = (block.lang ?? '').toLowerCase();
    if (lang && !['text', 'txt', 'plain', 'ascii', 'flow', 'mermaid', 'markdown', 'md'].includes(lang)) {
      continue;
    }
    if (ARROW_LINE_RE.test(block.value)) {
      const isBranchSection = Boolean(block.sectionTitle && /optional|branch|fallback/i.test(block.sectionTitle));
      candidateBlocks.push({ text: block.value, isBranchSection });
    }
  }

  for (const section of doc.sections) {
    if (!OVERVIEW_SECTION_RE.test(section.title)) continue;
    for (const line of section.rawText.split(/\r?\n/)) {
      if (ARROW_LINE_RE.test(line)) {
        candidateBlocks.push({ text: line, isBranchSection: false });
      }
    }
  }

  let orderCounter = 1;
  for (const block of candidateBlocks) {
    for (const line of block.text.split(/\r?\n/)) {
      if (!ARROW_LINE_RE.test(line)) continue;
      // Ignore lines describing internal sub-steps or reverse/upstream context
      if (REVERSE_OR_CONTEXT_RE.test(line)) continue;

      const skills = extractSlashSkills(line, knownIds, skillId);
      if (skills.length === 0) continue;

      const isTreeBranchLine = /[├└┌]/.test(line);

      for (const target of skills) {
        if (seenTargets.has(target)) continue;
        seenTargets.add(target);

        // Check if this specific token is marked optional immediately after it
        const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const tokenOptRe = new RegExp(`/${escaped}\\s*\\([^)]*optional[^)]*\\)`, 'i');
        const isOptional =
          block.isBranchSection ||
          isTreeBranchLine ||
          tokenOptRe.test(line) ||
          (skills.length === 1 && OPTIONAL_HINT_RE.test(line));

        edges.push(
          createEdge({
            source: skillId,
            target,
            kind: isOptional ? 'branch' : 'sequence',
            origin: 'flow-chain',
            confidence: 'high',
            order: orderCounter,
            label: isOptional ? `Branch ${orderCounter}` : `Step ${orderCounter}`,
          }),
        );
        orderCounter += 1;
      }
    }
  }

  return edges;
}
