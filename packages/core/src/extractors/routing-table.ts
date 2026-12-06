import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ParsedSkillDocument } from '../ast-parser.js';
import type { InternalRouteItem, SkillEdge } from '../types.js';
import { createEdge, isValidSkillToken, normalizeToken } from './common.js';

const ROUTING_SECTION_RE = /(?:sub-?skill\s+routing|skill\s+routing|dispatch\s+table|^routing$)/i;
const COMPARISON_SECTION_RE = /(?:role\s*&?\s*positioning|comparison|alternatives|vs\.?|when\s+to\s+use|related\s+skills?)/i;
const SKILL_COL_RE = /^(?:sub-?skill|skill|target\s+skill)$/i;
const DETAIL_COL_RE = /(?:detail|file|path|reference|doc|source)/i;
const INTERNAL_PATH_RE = /`?((?:references|scripts|templates|data|docs)\/[a-zA-Z0-9_./-]+)`?/g;

export interface RoutingExtractionResult {
  edges: SkillEdge[];
  internalRoutes: InternalRouteItem[];
}

function classifyInternalKind(targetPath: string): InternalRouteItem['kind'] {
  if (targetPath.startsWith('scripts/')) return 'script';
  if (targetPath.startsWith('templates/')) return 'template';
  return 'reference';
}

export function extractRoutingTable(
  skillId: string,
  skillDir: string,
  doc: ParsedSkillDocument,
  knownIds: Set<string>,
): RoutingExtractionResult {
  const edges: SkillEdge[] = [];
  const internalRoutes: InternalRouteItem[] = [];
  const seenEdges = new Set<string>();
  const seenInternal = new Set<string>();

  for (const table of doc.tables) {
    const headerLower = table.headers.map((h) => h.toLowerCase());
    const skillColIdx = headerLower.findIndex((h) => SKILL_COL_RE.test(h));
    const detailColIdx = headerLower.findIndex((h) => DETAIL_COL_RE.test(h));
    const isRoutingSection = Boolean(table.sectionTitle && ROUTING_SECTION_RE.test(table.sectionTitle));
    const isComparisonSection = Boolean(
      table.sectionTitle && COMPARISON_SECTION_RE.test(table.sectionTitle),
    );

    // Check if table lists the current skill itself -> comparison/positioning table (similar_to), not a router!
    const listsSelfInSkillCol =
      skillColIdx >= 0 &&
      table.rows.some((row) => {
        const cell = row[skillColIdx] ?? '';
        const m = cell.match(/`?\/?([a-z][a-z0-9_-]{1,63})`?/i);
        return m ? normalizeToken(m[1]) === skillId : false;
      });
    const isComparisonTable = isComparisonSection || listsSelfInSkillCol;

    if (!isRoutingSection && !isComparisonTable && skillColIdx === -1 && detailColIdx === -1) {
      continue;
    }

    for (const row of table.rows) {
      const labelCell = (row[0] ?? '').replace(/`/g, '').trim();
      const skillCell = skillColIdx >= 0 ? (row[skillColIdx] ?? '') : '';
      const detailCell = detailColIdx >= 0 ? (row[detailColIdx] ?? '') : row.join(' ');
      const rowJoined = row.join(' ');

      // 1. Check for internal references/scripts in detail column or full row
      INTERNAL_PATH_RE.lastIndex = 0;
      let pathMatch: RegExpExecArray | null;
      while ((pathMatch = INTERNAL_PATH_RE.exec(detailCell)) !== null) {
        const targetPath = pathMatch[1].replace(/\\/g, '/');
        if (!seenInternal.has(targetPath)) {
          seenInternal.add(targetPath);
          internalRoutes.push({
            label: labelCell || targetPath,
            targetPath,
            kind: classifyInternalKind(targetPath),
            exists: existsSync(resolve(skillDir, targetPath)),
          });
        }
      }

      // 2. Check for external skill routes vs comparison peers
      if (skillColIdx >= 0 && !/built-?in/i.test(skillCell)) {
        const backtickMatch = skillCell.match(/`\/?([a-z][a-z0-9_-]{1,63})`/i);
        const slashMatch = skillCell.match(/(?:^|\s)\/([a-z][a-z0-9_-]{1,63})\b/i);
        const rawCandidate = backtickMatch?.[1] ?? slashMatch?.[1];

        if (rawCandidate) {
          const target = normalizeToken(rawCandidate);
          const isExplicitExternal = /external\s+skill/i.test(rowJoined);
          if (target !== skillId && (knownIds.has(target) || (isExplicitExternal && isValidSkillToken(target)))) {
            if (!seenEdges.has(target)) {
              seenEdges.add(target);
              edges.push(
                createEdge({
                  source: skillId,
                  target,
                  kind: isComparisonTable ? 'similar_to' : 'route',
                  origin: 'routing-table',
                  confidence: isComparisonTable ? 'medium' : 'high',
                  label: isComparisonTable ? 'comparison peer' : labelCell || undefined,
                }),
              );
            }
          }
        }
      }
    }
  }

  // Also capture standalone `references/...` mentions in prose (e.g. `Load references/slides-create.md`)
  const proseRefRe = /`((?:references|scripts|templates)\/[a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+)`/g;
  let refMatch: RegExpExecArray | null;
  while ((refMatch = proseRefRe.exec(doc.body)) !== null) {
    const targetPath = refMatch[1].replace(/\\/g, '/');
    if (seenInternal.has(targetPath)) continue;
    seenInternal.add(targetPath);
    internalRoutes.push({
      label: targetPath,
      targetPath,
      kind: classifyInternalKind(targetPath),
      exists: existsSync(resolve(skillDir, targetPath)),
    });
  }

  return { edges, internalRoutes };
}
