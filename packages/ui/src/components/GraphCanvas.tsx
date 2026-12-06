import dagre from '@dagrejs/dagre';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { localizedRoleLabel, useI18n } from '../lib/i18n.js';
import {
  formatTokenCount,
  type FilterMode,
  type GraphPayload,
  type NodeRunStatus,
  type SkillRole,
  type UiSkillEdge,
  type UiSkillNode,
  type ViewMode,
} from '../types.js';

interface GraphCanvasProps {
  graph: GraphPayload;
  viewMode: ViewMode;
  searchQuery: string;
  filterMode: FilterMode;
  selectedPackId: string | null;
  selectedSkillId: string | null;
  onSelectSkill: (skillId: string) => void;
  onOpenAsset?: (targetPath: string, fileUri?: string) => void;
}

interface CanvasNode {
  id: string;
  label: string;
  subtitle: string;
  role: SkillRole | 'internal-doc';
  deprecated?: boolean;
  supersededBy?: string;
  isFocus: boolean;
  sharedBadges: string[];
  internalRoutePath?: string;
  internalRouteUri?: string;
  missingAsset?: boolean;
  runStatus?: NodeRunStatus;
}

interface CanvasEdge {
  id: string;
  source: string;
  target: string;
  kind: UiSkillEdge['kind'] | 'internal-route';
  label?: string;
}

interface PositionedNode extends CanvasNode {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PositionedEdge extends CanvasEdge {
  points: Array<{ x: number; y: number }>;
  labelX: number;
  labelY: number;
}

const NODE_WIDTH = 196;
const NODE_HEIGHT = 60;
const DOC_NODE_WIDTH = 176;
const DOC_NODE_HEIGHT = 46;

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x} ${points[i].y} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last.x} ${last.y}`;
}

function truncateText(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export function GraphCanvas({
  graph,
  viewMode,
  searchQuery,
  filterMode,
  selectedPackId,
  selectedSkillId,
  onSelectSkill,
  onOpenAsset,
}: GraphCanvasProps) {
  const { locale, t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [direction, setDirection] = useState<'LR' | 'TB'>('LR');
  const [expandSubPipelines, setExpandSubPipelines] = useState(false);
  const [showSharedUtilities, setShowSharedUtilities] = useState(false);
  const [showArtifactEdges, setShowArtifactEdges] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [transform, setTransform] = useState({ x: 24, y: 24, scale: 1 });
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const nodeById = useMemo(() => {
    const map = new Map<string, UiSkillNode>();
    for (const n of graph.nodes) map.set(n.id, n);
    return map;
  }, [graph.nodes]);

  const focusedNode = selectedSkillId ? nodeById.get(selectedSkillId) ?? null : null;

  const subgraph = useMemo(() => {
    const visibleIds = new Set<string>();
    const rawEdges: CanvasEdge[] = [];
    const internalDocNodes: CanvasNode[] = [];
    const hiddenSharedByCaller = new Map<string, string[]>();

    const shouldHideAsShared = (targetId: string): boolean => {
      if (showSharedUtilities || targetId === selectedSkillId) return false;
      return nodeById.get(targetId)?.role === 'shared-utility';
    };

    const recordHiddenShared = (callerId: string, sharedId: string) => {
      if (!hiddenSharedByCaller.has(callerId)) hiddenSharedByCaller.set(callerId, []);
      const arr = hiddenSharedByCaller.get(callerId)!;
      if (!arr.includes(sharedId)) arr.push(sharedId);
    };

    if (focusedNode) {
      visibleIds.add(focusedNode.id);

      for (const e of graph.edges) {
        if (e.target !== focusedNode.id) continue;
        if (e.kind === 'artifact_flow' && !showArtifactEdges) continue;
        if (shouldHideAsShared(e.source)) continue;
        visibleIds.add(e.source);
      }

      const hop1Targets: string[] = [];
      for (const e of graph.edges) {
        if (e.source !== focusedNode.id) continue;
        if (e.kind === 'artifact_flow' && !showArtifactEdges) continue;
        if (shouldHideAsShared(e.target)) {
          recordHiddenShared(focusedNode.id, e.target);
          continue;
        }
        visibleIds.add(e.target);
        if (e.kind === 'sequence' || e.kind === 'branch' || e.kind === 'route' || e.kind === 'calls') {
          hop1Targets.push(e.target);
        }
      }

      if (expandSubPipelines) {
        for (const childId of hop1Targets) {
          for (const e of graph.edges) {
            if (e.source !== childId) continue;
            if (e.kind !== 'sequence' && e.kind !== 'branch' && e.kind !== 'route') continue;
            if (shouldHideAsShared(e.target)) {
              recordHiddenShared(childId, e.target);
              continue;
            }
            visibleIds.add(e.target);
          }
        }
      }

      if (focusedNode.role === 'router' && focusedNode.internalRoutes.length > 0) {
        for (const route of focusedNode.internalRoutes.slice(0, 8)) {
          const docId = `__doc__:${route.targetPath}`;
          internalDocNodes.push({
            id: docId,
            label: truncateText(route.label, 24),
            subtitle: truncateText(route.targetPath, 26),
            role: 'internal-doc',
            isFocus: false,
            sharedBadges: [],
            internalRoutePath: route.targetPath,
            internalRouteUri: route.fileUri,
            missingAsset: !route.exists,
          });
          rawEdges.push({
            id: `${focusedNode.id}::internal::${docId}`,
            source: focusedNode.id,
            target: docId,
            kind: 'internal-route',
            label: 'built-in',
          });
        }
      }
    } else {
      const targetPackId = selectedPackId ?? graph.packs[0]?.id;
      const packNodes = graph.nodes.filter((n) => !targetPackId || n.packId === targetPackId);
      const rank: Record<SkillRole, number> = {
        'macro-pipeline': 0,
        router: 1,
        workflow: 2,
        'ghost-missing': 3,
        'shared-utility': 4,
        atomic: 5,
      };
      const prioritized = [...packNodes].sort((a, b) => rank[a.role] - rank[b.role] || b.outDegree - a.outDegree);
      for (const n of prioritized.slice(0, 22)) {
        if (!shouldHideAsShared(n.id)) visibleIds.add(n.id);
      }
    }

    const seenEdgeIds = new Set<string>();
    for (const e of graph.edges) {
      if (!visibleIds.has(e.source) || !visibleIds.has(e.target)) continue;
      if (e.kind === 'artifact_flow' && !showArtifactEdges) continue;
      if (seenEdgeIds.has(e.id)) continue;
      seenEdgeIds.add(e.id);
      rawEdges.push({
        id: e.id,
        source: e.source,
        target: e.target,
        kind: e.kind,
        label: e.artifact || (e.order !== undefined ? `#${e.order}` : e.kind === 'supersedes' ? 'replaces' : undefined),
      });
    }

    const canvasNodes: CanvasNode[] = [];
    for (const id of visibleIds) {
      const n = nodeById.get(id);
      if (!n) continue;
      canvasNodes.push({
        id: n.id,
        label: truncateText(n.name, 24),
        subtitle:
          n.role === 'ghost-missing'
            ? t.missingSkillLabel
            : n.deprecated
              ? `${t.deprecatedLabel}${n.supersededBy ? ` → ${n.supersededBy}` : ''}`
              : `${localizedRoleLabel(n.role, locale)}${n.stages.length ? ` · ${n.stages.length} ${t.stgShort}` : ''}`,
        role: n.role,
        deprecated: n.deprecated,
        supersededBy: n.supersededBy,
        isFocus: n.id === selectedSkillId,
        sharedBadges: hiddenSharedByCaller.get(n.id) ?? [],
        runStatus: graph.runState?.nodeStates?.[n.id]?.status,
      });
    }

    return { nodes: [...canvasNodes, ...internalDocNodes], edges: rawEdges };
  }, [
    focusedNode,
    graph.edges,
    graph.nodes,
    graph.packs,
    nodeById,
    selectedPackId,
    selectedSkillId,
    expandSubPipelines,
    showSharedUtilities,
    showArtifactEdges,
    locale,
    t.missingSkillLabel,
    t.deprecatedLabel,
    t.stgShort,
  ]);

  const layout = useMemo(() => {
    const g = new dagre.graphlib.Graph();
    g.setGraph({
      rankdir: direction,
      nodesep: 26,
      ranksep: direction === 'LR' ? 64 : 50,
      marginx: 24,
      marginy: 24,
    });
    g.setDefaultEdgeLabel(() => ({}));

    for (const node of subgraph.nodes) {
      const isDoc = node.role === 'internal-doc';
      g.setNode(node.id, {
        width: isDoc ? DOC_NODE_WIDTH : NODE_WIDTH,
        height: isDoc ? DOC_NODE_HEIGHT : node.sharedBadges.length > 0 ? NODE_HEIGHT + 16 : NODE_HEIGHT,
      });
    }
    for (const edge of subgraph.edges) {
      g.setEdge(edge.source, edge.target, { edgeId: edge.id });
    }

    dagre.layout(g);

    const positionedNodes: PositionedNode[] = [];
    let maxX = 320;
    let maxY = 240;

    for (const node of subgraph.nodes) {
      const box = g.node(node.id);
      if (!box) continue;
      positionedNodes.push({ ...node, x: box.x, y: box.y, width: box.width, height: box.height });
      maxX = Math.max(maxX, box.x + box.width / 2 + 28);
      maxY = Math.max(maxY, box.y + box.height / 2 + 28);
    }

    const positionedEdges: PositionedEdge[] = [];
    for (const edge of subgraph.edges) {
      const routed = g.edge(edge.source, edge.target);
      const points = routed?.points ?? [];
      const mid = points[Math.floor(points.length / 2)] ?? { x: 0, y: 0 };
      positionedEdges.push({ ...edge, points, labelX: mid.x, labelY: mid.y - 6 });
    }

    return { nodes: positionedNodes, edges: positionedEdges, width: maxX, height: maxY };
  }, [subgraph, direction]);

  const fitToView = useCallback(() => {
    const el = containerRef.current;
    if (!el || layout.nodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const pad = 26;
    const scaleX = (rect.width - pad * 2) / Math.max(layout.width, 1);
    const scaleY = (rect.height - pad * 2) / Math.max(layout.height, 1);
    const nextScale = Math.max(0.32, Math.min(1.06, scaleX, scaleY));
    setTransform({
      x: Math.round((rect.width - layout.width * nextScale) / 2),
      y: Math.round((rect.height - layout.height * nextScale) / 2),
      scale: Number(nextScale.toFixed(3)),
    });
  }, [layout.height, layout.nodes.length, layout.width]);

  useEffect(() => {
    if (viewMode === 'graph') {
      const id = requestAnimationFrame(() => fitToView());
      return () => cancelAnimationFrame(id);
    }
    return undefined;
  }, [fitToView, viewMode, selectedSkillId, selectedPackId, direction, expandSubPipelines, showSharedUtilities]);

  const highlightSet = useMemo(() => {
    if (!hoveredId) return null;
    const relatedNodes = new Set<string>([hoveredId]);
    const relatedEdges = new Set<string>();

    const up = [hoveredId];
    while (up.length > 0) {
      const cur = up.shift()!;
      for (const e of layout.edges) {
        if (e.target === cur) {
          relatedEdges.add(e.id);
          if (!relatedNodes.has(e.source)) {
            relatedNodes.add(e.source);
            up.push(e.source);
          }
        }
      }
    }

    const down = [hoveredId];
    while (down.length > 0) {
      const cur = down.shift()!;
      for (const e of layout.edges) {
        if (e.source === cur) {
          relatedEdges.add(e.id);
          if (!relatedNodes.has(e.target)) {
            relatedNodes.add(e.target);
            down.push(e.target);
          }
        }
      }
    }
    return { nodes: relatedNodes, edges: relatedEdges };
  }, [hoveredId, layout.edges]);

  const handleWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setTransform((prev) => {
      const nextScale = Math.max(0.25, Math.min(2.4, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        scale: Number(nextScale.toFixed(3)),
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  };

  const handleMouseDown = (e: ReactMouseEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('.sw-graph-node')) return;
    dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, origX: transform.x, origY: transform.y };
  };

  const handleMouseMove = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    setTransform((prev) => ({
      ...prev,
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    }));
  };

  const handleMouseUp = () => {
    dragRef.current.active = false;
  };

  const listNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return graph.nodes.filter((n) => {
      if (selectedPackId && !q && filterMode === 'all' && n.packId !== selectedPackId) return false;
      if (q && !n.name.toLowerCase().includes(q) && !n.description.toLowerCase().includes(q)) return false;
      if (filterMode === 'pipelines' && n.role !== 'macro-pipeline' && n.role !== 'workflow' && n.role !== 'router') {
        return false;
      }
      if (filterMode === 'workspace' && n.scope !== 'workspace') return false;
      if (filterMode === 'alerts') {
        const hasIssue =
          n.role === 'ghost-missing' ||
          n.deprecated ||
          graph.health.issues.some((i) => i.severity !== 'info' && (i.skillId === n.id || i.target === n.id));
        if (!hasIssue) return false;
      }
      return true;
    });
  }, [graph.health.issues, graph.nodes, filterMode, searchQuery, selectedPackId]);

  if (viewMode === 'list') {
    return (
      <section className="sw-canvas-pane">
        <div className="sw-canvas-bar">
          <span className="sw-canvas-heading">
            {t.listViewTitle} · {listNodes.length}
          </span>
        </div>
        <div className="sw-list-scroll">
          <table className="sw-table">
            <thead>
              <tr>
                <th>{t.colSkill}</th>
                <th>{t.colRole}</th>
                <th>{t.colPack}</th>
                <th>{t.colTokens}</th>
                <th>{t.colStagesParams}</th>
              </tr>
            </thead>
            <tbody>
              {listNodes.map((node) => (
                <tr
                  key={node.id}
                  className={`sw-table-row ${selectedSkillId === node.id ? 'is-selected' : ''}`}
                  onClick={() => onSelectSkill(node.id)}
                >
                  <td>
                    <div className="sw-table-skill">
                      <span className={`sw-role-dot sw-role-dot--${node.role}`} />
                      <span className={node.deprecated ? 'sw-strike' : ''}>{node.name}</span>
                      {node.deprecated && <span className="sw-mini-tag sw-mini-tag--warn">DEP</span>}
                      {node.role === 'ghost-missing' && <span className="sw-mini-tag sw-mini-tag--err">MISS</span>}
                    </div>
                  </td>
                  <td>
                    <span className={`sw-role-pill sw-role-pill--${node.role}`}>
                      {localizedRoleLabel(node.role, locale)}
                    </span>
                  </td>
                  <td>{node.packId}</td>
                  <td className="sw-mono">
                    {node.tokens.promptTokens > 0
                      ? `${formatTokenCount(node.tokens.promptTokens)} / ${formatTokenCount(node.tokens.bodyTokens)}`
                      : '—'}
                  </td>
                  <td className="sw-mono">
                    {node.stages.length} / {node.parameters.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return (
    <section className="sw-canvas-pane">
      <div className="sw-canvas-bar">
        <div className="sw-canvas-title-wrap">
          <span className="sw-canvas-heading">
            {focusedNode
              ? `${focusedNode.name} (${localizedRoleLabel(focusedNode.role, locale)})`
              : `${t.packOverview} · ${selectedPackId ?? t.filterAll}`}
          </span>
          <span className="sw-muted">
            {layout.nodes.length} {t.nodesUnit} · {layout.edges.length} {t.edgesUnit}
          </span>
        </div>

        <div className="sw-canvas-controls">
          <button
            type="button"
            className={`sw-chip-btn ${expandSubPipelines ? 'is-on' : ''}`}
            onClick={() => setExpandSubPipelines((v) => !v)}
          >
            {t.toggleSubPipelines}
          </button>
          <button
            type="button"
            className={`sw-chip-btn ${showSharedUtilities ? 'is-on' : ''}`}
            onClick={() => setShowSharedUtilities((v) => !v)}
          >
            {t.toggleShared}
          </button>
          <button
            type="button"
            className={`sw-chip-btn ${showArtifactEdges ? 'is-on' : ''}`}
            onClick={() => setShowArtifactEdges((v) => !v)}
          >
            {t.toggleArtifacts}
          </button>
          <button
            type="button"
            className="sw-chip-btn"
            onClick={() => setDirection((d) => (d === 'LR' ? 'TB' : 'LR'))}
          >
            {direction}
          </button>
          <button type="button" className="sw-chip-btn" onClick={fitToView}>
            {t.btnFit}
          </button>
        </div>
      </div>

      <div ref={containerRef} className="sw-svg-stage">
        {layout.nodes.length === 0 ? (
          <div className="sw-empty-state">
            <p className="sw-muted">{t.canvasEmpty}</p>
          </div>
        ) : (
          <svg
            className="sw-svg"
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <defs>
              <marker id="sw-arrow-seq" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" className="sw-marker-seq" />
              </marker>
              <marker id="sw-arrow-route" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" className="sw-marker-route" />
              </marker>
              <marker id="sw-arrow-data" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" className="sw-marker-data" />
              </marker>
              <marker id="sw-arrow-warn" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" className="sw-marker-warn" />
              </marker>
            </defs>

            <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.scale})`}>
              {layout.edges.map((edge) => {
                const isDimmed = Boolean(highlightSet && !highlightSet.edges.has(edge.id));
                const isHighlighted = Boolean(highlightSet && highlightSet.edges.has(edge.id));
                const markerId =
                  edge.kind === 'artifact_flow'
                    ? 'url(#sw-arrow-data)'
                    : edge.kind === 'route' || edge.kind === 'internal-route'
                      ? 'url(#sw-arrow-route)'
                      : edge.kind === 'supersedes' || edge.kind === 'conflicts_with'
                        ? 'url(#sw-arrow-warn)'
                        : 'url(#sw-arrow-seq)';

                return (
                  <g
                    key={edge.id}
                    className={`sw-edge sw-edge--${edge.kind} ${isDimmed ? 'is-dimmed' : ''} ${
                      isHighlighted ? 'is-highlighted' : ''
                    }`}
                  >
                    <path d={buildSmoothPath(edge.points)} fill="none" markerEnd={markerId} />
                    {edge.label && (
                      <text x={edge.labelX} y={edge.labelY} textAnchor="middle" className="sw-edge-label">
                        {truncateText(edge.label, 22)}
                      </text>
                    )}
                  </g>
                );
              })}

              {layout.nodes.map((node) => {
                const isDimmed = Boolean(highlightSet && !highlightSet.nodes.has(node.id));
                const isHovered = hoveredId === node.id;
                const left = node.x - node.width / 2;
                const top = node.y - node.height / 2;

                return (
                  <g
                    key={node.id}
                    className={`sw-graph-node sw-graph-node--${node.role} ${
                      node.isFocus ? 'is-focus' : ''
                    } ${node.deprecated ? 'is-deprecated' : ''} ${
                      node.missingAsset ? 'is-missing-asset' : ''
                    } ${isDimmed ? 'is-dimmed' : ''} ${isHovered ? 'is-hovered' : ''}`}
                    transform={`translate(${left}, ${top})`}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => {
                      if (node.role === 'internal-doc') {
                        if (node.internalRoutePath && onOpenAsset) {
                          onOpenAsset(node.internalRoutePath, node.internalRouteUri);
                        }
                      } else {
                        onSelectSkill(node.id);
                      }
                    }}
                  >
                    <rect
                      width={node.width}
                      height={node.height}
                      rx={node.role === 'internal-doc' ? 8 : 10}
                      className="sw-node-rect"
                    />
                    <rect x={0} y={0} width={4} height={node.height} rx={2} className="sw-node-accent" />
                    <text x={14} y={22} className="sw-node-title">
                      {node.label}
                    </text>
                    <text x={14} y={39} className="sw-node-sub">
                      {node.subtitle}
                    </text>
                    {node.runStatus && (
                      <g transform={`translate(${node.width - 14}, 12)`}>
                        <circle r={4.5} className={`sw-run-led sw-run-led--${node.runStatus}`}>
                          <title>Runtime status: {node.runStatus}</title>
                        </circle>
                      </g>
                    )}
                    {node.sharedBadges.length > 0 && (
                      <text x={14} y={58} className="sw-node-shared">
                        +{node.sharedBadges.length} shared: {truncateText(node.sharedBadges.join(', '), 22)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        <div className="sw-legend">
          <span className="sw-legend-item">
            <span className="sw-legend-line sw-legend-line--seq" /> {t.legendSeq}
          </span>
          <span className="sw-legend-item">
            <span className="sw-legend-line sw-legend-line--branch" /> {t.legendBranch}
          </span>
          <span className="sw-legend-item">
            <span className="sw-legend-line sw-legend-line--data" /> {t.legendData}
          </span>
          <span className="sw-legend-item">
            <span className="sw-legend-line sw-legend-line--route" /> {t.legendRoute}
          </span>
        </div>
      </div>
    </section>
  );
}
