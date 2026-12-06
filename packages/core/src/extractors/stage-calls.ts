import type { ParsedSkillDocument } from '../ast-parser.js';
import type { SkillEdge, SkillStage } from '../types.js';
import { createEdge, extractSlashSkills } from './common.js';

const STAGE_HEADING_RE =
  /^(?:stage|phase|step|workflow|part)\s+([0-9]+(?:\.[0-9]+)?[a-z]?)\b[:.\-—\s]*(.*)$/i;

const OPTIONAL_STAGE_RE = /\b(?:optional|conditional|if\s+needed|fallback|alternative)\b/i;

const OUTPUT_LINE_RE = /(?:^|\n)\s*(?:\*\*)?Outputs?:(?:\*\*)?\s*(.+)/gi;
const ARTIFACT_FILE_RE = /`([^`\n]+\.(?:md|json|pdf|tex|svg|png|html|csv|pptx|yaml|yml))`/gi;
const REVERSE_MENTION_RE =
  /\b(?:internally runs|part of|called by|invoked (?:by|from)|orchestrated by|return to|back to|parent|rather than|instead of|not for|unlike|superseded by|replaced by|see also|for the full|feeds? into|next:\s*|hand(?:ed)?\s+off\s+to|when invoked from|triggered by|used by|passed through to|same\b.*\bas|do not|don't|never|e\.g\.|for example|manually)\b/i;

const DIRECT_INVOKE_LINE_RE =
  /(?:^\s*\/[a-z]|^\s*-\s*\/[a-z]|\b(?:invoke|run|call|execute|trigger|activate|proceed with|delegate(?:s|d)? to|use|using|via)\b|→|->)/i;

function parseStageOrder(token: string, fallbackIndex: number): number {
  const num = Number.parseFloat(token.replace(/[a-z]+$/i, ''));
  return Number.isFinite(num) ? num : fallbackIndex;
}

function extractBacktickKnownSkills(text: string, knownIds: Set<string>, selfId: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  // Only match backticked skills when paired with explicit invocation/skill phrasing to avoid noise
  const invokeRe =
    /(?:invoke|run|call|execute|trigger|activate|use|using|via|follow|delegate(?:\s+to)?)\s+(?:the\s+)?`\/?([a-z][a-z0-9_-]{1,63})`/gi;
  let match: RegExpExecArray | null;
  while ((match = invokeRe.exec(text)) !== null) {
    const candidate = match[1].toLowerCase();
    if (candidate === selfId || !knownIds.has(candidate) || seen.has(candidate)) continue;
    seen.add(candidate);
    found.push(candidate);
  }
  return found;
}

export interface StageExtractionResult {
  stages: SkillStage[];
  edges: SkillEdge[];
}

export function extractStageCalls(
  skillId: string,
  doc: ParsedSkillDocument,
  knownIds: Set<string>,
): StageExtractionResult {
  const stages: SkillStage[] = [];
  const edges: SkillEdge[] = [];
  const seenEdgeTargets = new Set<string>();

  let fallbackIndex = 1;
  for (const section of doc.sections) {
    const headingMatch = section.title.match(STAGE_HEADING_RE);
    if (!headingMatch) continue;

    const orderToken = headingMatch[1];
    const order = parseStageOrder(orderToken, fallbackIndex);
    fallbackIndex += 1;

    const stageTitle = section.title.trim();
    const isOptional = OPTIONAL_STAGE_RE.test(stageTitle);

    // Filter out lines explaining sub-pipeline internals or non-invocation contextual mentions
    const relevantLines = section.rawText
      .split(/\r?\n/)
      .filter((line) => !REVERSE_MENTION_RE.test(line) && DIRECT_INVOKE_LINE_RE.test(line));
    const filteredText = relevantLines.join('\n');

    const codeSkills: string[] = [];
    for (const block of section.codeBlocks) {
      for (const s of extractSlashSkills(block.value, knownIds, skillId)) {
        if (!codeSkills.includes(s)) codeSkills.push(s);
      }
    }

    const proseSlashSkills = extractSlashSkills(filteredText, knownIds, skillId);
    const proseBacktickSkills = extractBacktickKnownSkills(filteredText, knownIds, skillId);

    const stageSkills = Array.from(new Set([...codeSkills, ...proseSlashSkills, ...proseBacktickSkills]));

    // Extract outputs declared inside this stage
    const outputs: string[] = [];
    let outMatch: RegExpExecArray | null;
    OUTPUT_LINE_RE.lastIndex = 0;
    while ((outMatch = OUTPUT_LINE_RE.exec(section.rawText)) !== null) {
      const segment = outMatch[1];
      let fileMatch: RegExpExecArray | null;
      ARTIFACT_FILE_RE.lastIndex = 0;
      while ((fileMatch = ARTIFACT_FILE_RE.exec(segment)) !== null) {
        const artifact = fileMatch[1].trim();
        if (!outputs.includes(artifact)) outputs.push(artifact);
      }
    }

    stages.push({
      id: `stage-${orderToken.toLowerCase()}`,
      order,
      title: stageTitle,
      skills: stageSkills,
      outputs,
    });

    for (const target of stageSkills) {
      if (seenEdgeTargets.has(target)) continue;
      seenEdgeTargets.add(target);
      edges.push(
        createEdge({
          source: skillId,
          target,
          kind: isOptional ? 'branch' : 'sequence',
          origin: 'stage-calls',
          confidence: codeSkills.includes(target) ? 'high' : 'medium',
          order,
          label: stageTitle,
        }),
      );
    }
  }

  return { stages, edges };
}
