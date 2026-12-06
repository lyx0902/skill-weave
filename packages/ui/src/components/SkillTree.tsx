import { useMemo, useState } from 'react';
import { localizedRoleLabel, useI18n } from '../lib/i18n.js';
import {
  formatTokenCount,
  type FilterMode,
  type GraphPayload,
  type UiSkillEdge,
  type UiSkillNode,
  type UiSkillPack,
} from '../types.js';

interface SkillTreeProps {
  graph: GraphPayload;
  searchQuery: string;
  filterMode: FilterMode;
  onFilterModeChange: (mode: FilterMode) => void;
  selectedPackId: string | null;
  selectedSkillId: string | null;
  onSelectPack: (packId: string) => void;
  onSelectSkill: (skillId: string) => void;
}

const FLOW_KINDS = new Set<UiSkillEdge['kind']>(['sequence', 'branch', 'route', 'calls']);

function matchesSearch(node: UiSkillNode, queryLower: string): boolean {
  if (!queryLower) return true;
  return (
    node.id.toLowerCase().includes(queryLower) ||
    node.name.toLowerCase().includes(queryLower) ||
    node.description.toLowerCase().includes(queryLower) ||
    node.packId.toLowerCase().includes(queryLower)
  );
}

export function SkillTree({
  graph,
  searchQuery,
  filterMode,
  onFilterModeChange,
  selectedPackId,
  selectedSkillId,
  onSelectPack,
  onSelectSkill,
}: SkillTreeProps) {
  const { locale, t } = useI18n();
  const [collapsedPacks, setCollapsedPacks] = useState<Record<string, boolean>>({});
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    'research-pipeline': true,
    'paper-writing': true,
    design: true,
  });

  const nodeById = useMemo(() => {
    const map = new Map<string, UiSkillNode>();
    for (const n of graph.nodes) map.set(n.id, n);
    return map;
  }, [graph.nodes]);

  const alertSkillIds = useMemo(() => {
    const set = new Set<string>();
    for (const issue of graph.health.issues) {
      if (issue.severity === 'info') continue;
      set.add(issue.skillId);
      if (issue.target && nodeById.has(issue.target)) {
        set.add(issue.target);
      }
    }
    for (const n of graph.nodes) {
      if (n.role === 'ghost-missing' || n.deprecated) set.add(n.id);
    }
    return set;
  }, [graph.health.issues, graph.nodes, nodeById]);

  const childrenBySource = useMemo(() => {
    const map = new Map<string, UiSkillEdge[]>();
    for (const edge of graph.edges) {
      if (!FLOW_KINDS.has(edge.kind)) continue;
      if (!map.has(edge.source)) map.set(edge.source, []);
      map.get(edge.source)!.push(edge);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.target.localeCompare(b.target));
    }
    return map;
  }, [graph.edges]);

  const filteredNodesByPack = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    const map = new Map<string, UiSkillNode[]>();

    for (const node of graph.nodes) {
      if (!matchesSearch(node, queryLower)) continue;
      if (filterMode === 'pipelines') {
        if (node.role !== 'macro-pipeline' && node.role !== 'workflow' && node.role !== 'router') continue;
      } else if (filterMode === 'workspace') {
        if (node.scope !== 'workspace') continue;
      } else if (filterMode === 'alerts') {
        if (!alertSkillIds.has(node.id)) continue;
      }

      if (!map.has(node.packId)) map.set(node.packId, []);
      map.get(node.packId)!.push(node);
    }

    return map;
  }, [graph.nodes, searchQuery, filterMode, alertSkillIds]);

  const togglePack = (packId: string) => {
    setCollapsedPacks((prev) => ({ ...prev, [packId]: !prev[packId] }));
  };

  const toggleNodeExpand = (key: string) => {
    setExpandedNodes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderNestedNode = (
    node: UiSkillNode,
    depth: number,
    pathKey: string,
    visited: Set<string>,
    edgeBadge?: string,
  ) => {
    const childEdges = (childrenBySource.get(node.id) ?? []).filter(
      (e) => nodeById.has(e.target) && !visited.has(e.target),
    );
    const hasChildren = depth < 2 && childEdges.length > 0;
    const isExpanded = Boolean(expandedNodes[pathKey]);
    const isSelected = selectedSkillId === node.id;
    const hasAlert = alertSkillIds.has(node.id);

    return (
      <div key={pathKey} className="sw-tree-branch">
        <div
          className={`sw-tree-item ${isSelected ? 'is-selected' : ''} ${
            node.role === 'ghost-missing' ? 'is-missing' : ''
          } ${node.deprecated ? 'is-deprecated' : ''}`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onClick={() => onSelectSkill(node.id)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectSkill(node.id);
            }
          }}
        >
          {hasChildren ? (
            <button
              type="button"
              className="sw-tree-caret"
              aria-label={isExpanded ? 'Collapse children' : 'Expand children'}
              onClick={(e) => {
                e.stopPropagation();
                toggleNodeExpand(pathKey);
              }}
            >
              {isExpanded ? '▾' : '▸'}
            </button>
          ) : (
            <span className="sw-tree-caret sw-tree-caret--leaf">•</span>
          )}

          <span className={`sw-role-dot sw-role-dot--${node.role}`} title={localizedRoleLabel(node.role, locale)} />
          <span className="sw-tree-name" title={node.description || node.name}>
            {node.name}
          </span>

          {edgeBadge && <span className="sw-mini-tag">{edgeBadge}</span>}
          {node.vaulted && <span className="sw-mini-tag">{t.vaultTag}</span>}
          {node.deprecated && <span className="sw-mini-tag sw-mini-tag--warn">DEP</span>}
          {node.role === 'ghost-missing' && <span className="sw-mini-tag sw-mini-tag--err">MISS</span>}
          {!node.deprecated && node.role !== 'ghost-missing' && hasAlert && (
            <span className="sw-mini-tag sw-mini-tag--warn">!</span>
          )}
        </div>

        {hasChildren && isExpanded && (
          <div className="sw-tree-children">
            {childEdges.map((edge) => {
              const child = nodeById.get(edge.target);
              if (!child) return null;
              const nextVisited = new Set(visited);
              nextVisited.add(child.id);
              const badge =
                edge.kind === 'branch' ? 'opt' : edge.kind === 'route' ? 'route' : undefined;
              return renderNestedNode(child, depth + 1, `${pathKey}>${child.id}`, nextVisited, badge);
            })}
          </div>
        )}
      </div>
    );
  };

  const renderPackSection = (pack: UiSkillPack) => {
    const packNodes = filteredNodesByPack.get(pack.id) ?? [];
    if (packNodes.length === 0) return null;

    const isCollapsed = Boolean(collapsedPacks[pack.id]) && !searchQuery.trim();
    const isPackActive = selectedPackId === pack.id;

    const orchestrators = packNodes.filter(
      (n) => n.role === 'macro-pipeline' || n.role === 'workflow' || n.role === 'router',
    );
    const shared = packNodes.filter((n) => n.role === 'shared-utility');
    const atomic = packNodes.filter((n) => n.role === 'atomic');
    const missing = packNodes.filter((n) => n.role === 'ghost-missing');

    // Sort L0 macro-pipelines first, then routers, then L1 workflows
    const roleOrder: Record<string, number> = { 'macro-pipeline': 0, router: 1, workflow: 2 };
    orchestrators.sort(
      (a, b) => (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9) || a.name.localeCompare(b.name),
    );

    return (
      <div key={pack.id} className="sw-pack-group">
        <div
          className={`sw-pack-header ${isPackActive ? 'is-active' : ''}`}
          onClick={() => {
            onSelectPack(pack.id);
            togglePack(pack.id);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectPack(pack.id);
              togglePack(pack.id);
            }
          }}
        >
          <span className="sw-pack-caret">{isCollapsed ? '▸' : '▾'}</span>
          <span className="sw-pack-name">{pack.name}</span>
          <span className="sw-pack-meta">
            <span className="sw-count-pill">{pack.skillCount}</span>
            {pack.promptTokens > 0 && (
              <span className="sw-tok-pill" title={`~${pack.promptTokens} prompt tokens per turn`}>
                {formatTokenCount(pack.promptTokens)}t
              </span>
            )}
            {pack.missingCount > 0 && (
              <span className="sw-mini-tag sw-mini-tag--err">
                {pack.missingCount} {t.missTag}
              </span>
            )}
          </span>
        </div>

        {!isCollapsed && (
          <div className="sw-pack-body">
            {orchestrators.length > 0 && (
              <div className="sw-role-group">
                <div className="sw-role-group-label">
                  {t.groupPipelinesRouters} ({orchestrators.length})
                </div>
                {orchestrators.map((n) =>
                  renderNestedNode(n, 0, `${pack.id}:${n.id}`, new Set([n.id])),
                )}
              </div>
            )}

            {shared.length > 0 && (
              <div className="sw-role-group">
                <div className="sw-role-group-label">
                  {t.groupSharedUtilities} ({shared.length})
                </div>
                {shared.map((n) => renderNestedNode(n, 0, `${pack.id}:sh:${n.id}`, new Set([n.id])))}
              </div>
            )}

            {atomic.length > 0 && (
              <div className="sw-role-group">
                <div className="sw-role-group-label">
                  {t.groupAtomicSkills} ({atomic.length})
                </div>
                {atomic.map((n) => renderNestedNode(n, 0, `${pack.id}:at:${n.id}`, new Set([n.id])))}
              </div>
            )}

            {missing.length > 0 && (
              <div className="sw-role-group">
                <div className="sw-role-group-label sw-role-group-label--err">
                  {t.groupMissingDeps} ({missing.length})
                </div>
                {missing.map((n) => renderNestedNode(n, 0, `${pack.id}:ms:${n.id}`, new Set([n.id])))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const totalVisible = Array.from(filteredNodesByPack.values()).reduce((acc, arr) => acc + arr.length, 0);

  return (
    <aside className="sw-sidebar">
      <div className="sw-filter-bar" role="tablist">
        {(
          [
            ['all', t.filterAll],
            ['pipelines', t.filterPipelines],
            ['workspace', t.filterWorkspace],
            ['alerts', `${t.filterAlerts} (${graph.health.totalIssues})`],
          ] as Array<[FilterMode, string]>
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            className={`sw-filter-pill ${filterMode === mode ? 'is-active' : ''} ${
              mode === 'alerts' && graph.health.totalIssues > 0 ? 'has-alerts' : ''
            }`}
            onClick={() => onFilterModeChange(mode)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="sw-tree-scroll">
        {totalVisible === 0 ? (
          <div className="sw-empty-state">
            <p className="sw-muted">{t.noSkillsMatch}</p>
            {(searchQuery || filterMode !== 'all') && (
              <button type="button" className="sw-btn" onClick={() => onFilterModeChange('all')}>
                {t.resetFilter}
              </button>
            )}
          </div>
        ) : (
          graph.packs.map((pack) => renderPackSection(pack))
        )}
      </div>
    </aside>
  );
}
