import { useState } from 'react';
import { localizedRoleLabel, useI18n } from '../lib/i18n.js';
import {
  formatTokenCount,
  type GraphPayload,
  type InspectorTab,
  type SurfaceMode,
  type UiSkillDetail,
  type UiSkillNode,
} from '../types.js';

interface InspectorProps {
  graph: GraphPayload;
  node: UiSkillNode | null;
  detail: UiSkillDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  activeTab: InspectorTab;
  surface: SurfaceMode;
  onSelectSkill: (skillId: string) => void;
  onOpenFile: (fileUri?: string, fallbackPath?: string) => void;
}

export function Inspector({
  graph,
  node,
  detail,
  detailLoading,
  detailError,
  activeTab,
  surface,
  onSelectSkill,
  onOpenFile,
}: InspectorProps) {
  const { locale, t } = useI18n();
  const [showMarkdown, setShowMarkdown] = useState(false);

  if (!node) {
    return (
      <div className="sw-empty-state">
        <p className="sw-muted">{t.selectSkillToInspect}</p>
      </div>
    );
  }

  const incomingEdges = graph.edges.filter((e) => e.target === node.id);
  const outgoingEdges = graph.edges.filter((e) => e.source === node.id);
  const issues =
    detail?.healthIssues ??
    graph.health.issues.filter((i) => i.skillId === node.id || i.target === node.id);

  if (activeTab === 'structure') {
    const assetsByCategory = (['references', 'scripts', 'templates', 'data', 'docs'] as const).map(
      (cat) => ({
        category: cat,
        items: (detail?.assets ?? []).filter((a) => a.category === cat),
        fallbackItems: node.assets[cat],
      }),
    );

    const totalAssets = assetsByCategory.reduce(
      (sum, g) => sum + Math.max(g.items.length, g.fallbackItems.length),
      0,
    );

    return (
      <div className="sw-inspector-body">
        {node.stages.length > 0 && (
          <div className="sw-section">
            <h3 className="sw-section-title">
              {t.workflowSteps} ({node.stages.length})
            </h3>
            <div className="sw-step-list">
              {node.stages.map((stage) => (
                <div key={stage.id} className="sw-step-card">
                  <div className="sw-step-head">
                    <span className="sw-count-pill">#{stage.order}</span>
                    <span className="sw-step-title">{stage.title}</span>
                  </div>
                  {stage.skills.length > 0 && (
                    <div className="sw-chip-row">
                      {stage.skills.map((sid) => (
                        <button
                          key={sid}
                          type="button"
                          className="sw-link-chip"
                          onClick={() => onSelectSkill(sid)}
                        >
                          /{sid}
                        </button>
                      ))}
                    </div>
                  )}
                  {stage.outputs.length > 0 && (
                    <div className="sw-step-outputs">
                      {t.outputPrefix} {stage.outputs.map((o) => <code key={o}>{o}</code>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {(detail?.internalRoutes ?? node.internalRoutes).length > 0 && (
          <div className="sw-section">
            <h3 className="sw-section-title">
              {t.referencedInternalRoutes} ({(detail?.internalRoutes ?? node.internalRoutes).length})
            </h3>
            <div className="sw-asset-list">
              {(detail?.internalRoutes ?? node.internalRoutes).map((route) => (
                <div key={route.targetPath} className="sw-asset-row">
                  <div className="sw-asset-meta">
                    <span className="sw-asset-name">{route.label}</span>
                    <code className="sw-asset-path">{route.targetPath}</code>
                  </div>
                  <div className="sw-asset-actions">
                    {!route.exists ? (
                      <span className="sw-mini-tag sw-mini-tag--err">{t.missingBadge}</span>
                    ) : (
                      <button
                        type="button"
                        className="sw-btn sw-btn--xs"
                        onClick={() =>
                          onOpenFile(
                            route.fileUri,
                            node.dirPath ? `${node.dirPath}/${route.targetPath}` : route.targetPath,
                          )
                        }
                      >
                        {surface === 'aux_pane' ? t.btnOpen : t.btnCopyPath}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="sw-section">
          <h3 className="sw-section-title">
            {t.bundledLocalAssets} ({totalAssets})
          </h3>
          {totalAssets === 0 ? (
            <p className="sw-muted">{t.noBundledAssets}</p>
          ) : (
            assetsByCategory.map((group) => {
              if (group.items.length === 0 && group.fallbackItems.length === 0) return null;
              return (
                <div key={group.category} className="sw-asset-group">
                  <div className="sw-role-group-label">
                    {group.category}/ ({Math.max(group.items.length, group.fallbackItems.length)})
                  </div>
                  <div className="sw-asset-list">
                    {group.items.length > 0
                      ? group.items.map((item) => (
                          <div key={item.relativePath} className="sw-asset-row">
                            <code className="sw-asset-path">{item.relativePath}</code>
                            <button
                              type="button"
                              className="sw-btn sw-btn--xs"
                              onClick={() => onOpenFile(item.fileUri, item.filePath)}
                            >
                              {surface === 'aux_pane' ? t.btnOpen : t.btnCopyPath}
                            </button>
                          </div>
                        ))
                      : group.fallbackItems.map((rel) => (
                          <div key={rel} className="sw-asset-row">
                            <code className="sw-asset-path">{rel}</code>
                          </div>
                        ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // Details Tab
  const inputs = node.artifacts.filter((a) => a.direction === 'input');
  const outputs = node.artifacts.filter((a) => a.direction === 'output');

  return (
    <div className="sw-inspector-body">
      {node.deprecated && (
        <div className="sw-alert sw-alert--warn">
          <strong>{t.deprecatedSkillTitle}</strong>
          {node.supersededBy ? (
            <span>
              {' '}— {t.supersededByPrefix}{' '}
              <button
                type="button"
                className="sw-inline-link"
                onClick={() => onSelectSkill(node.supersededBy!)}
              >
                /{node.supersededBy}
              </button>
            </span>
          ) : (
            <span> — {t.considerAlternative}</span>
          )}
        </div>
      )}

      {node.role === 'ghost-missing' && (
        <div className="sw-alert sw-alert--err">
          <strong>{t.missingSkillDepTitle}</strong> — {t.referencedByPrefix}{' '}
          {incomingEdges.map((e) => e.source).join(', ') || 'skills'}, {t.notInstalledLocally}
        </div>
      )}

      <div className="sw-section">
        <div className="sw-meta-chips">
          <span className={`sw-role-pill sw-role-pill--${node.role}`}>
            {localizedRoleLabel(node.role, locale)}
          </span>
          <span className="sw-badge">{node.scope}</span>
          <span className="sw-badge">pack: {node.packId}</span>
          {node.version && <span className="sw-badge">v{node.version}</span>}
        </div>
        <p className="sw-desc">{node.description || t.noDescription}</p>

        {node.filePath && (
          <div className="sw-file-action-bar">
            <button
              type="button"
              className="sw-btn sw-btn--primary"
              onClick={() => onOpenFile(detail?.fileUri ?? node.fileUri, node.filePath)}
            >
              {surface === 'aux_pane' ? t.openSkillMd : t.copySkillMdPath}
            </button>
            <button
              type="button"
              className="sw-btn"
              onClick={() => setShowMarkdown((v) => !v)}
              disabled={detailLoading}
            >
              {showMarkdown ? t.hideSource : detailLoading ? t.loading : t.previewMarkdown}
            </button>
          </div>
        )}
        {node.filePath && <div className="sw-path-caption">{node.filePath}</div>}
      </div>

      {node.tokens.bodyTokens > 0 && (
        <div className="sw-section">
          <h3 className="sw-section-title">{t.tokenFootprintTitle}</h3>
          <div className="sw-kv">
            <span className="sw-kv-key">{t.promptInjectionPerTurn}</span>
            <span className="sw-kv-val">
              ~{formatTokenCount(node.tokens.promptTokens)} {t.tokensUnit}
            </span>
            <span className="sw-kv-key">{t.fullSkillMdBody}</span>
            <span className="sw-kv-val">
              ~{formatTokenCount(node.tokens.bodyTokens)} {t.tokensUnit}
            </span>
            {node.compatibility && (
              <>
                <span className="sw-kv-key">{t.compatibilityLabel}</span>
                <span className="sw-kv-val">{node.compatibility}</span>
              </>
            )}
          </div>
        </div>
      )}

      {(inputs.length > 0 || outputs.length > 0) && (
        <div className="sw-section">
          <h3 className="sw-section-title">{t.artifactContractsTitle}</h3>
          {inputs.length > 0 && (
            <div className="sw-chip-row">
              <span className="sw-kv-key">{t.inputsLabel}</span>
              {inputs.map((a) => (
                <code key={`in-${a.path}`} className="sw-artifact-chip">
                  {a.path}
                </code>
              ))}
            </div>
          )}
          {outputs.length > 0 && (
            <div className="sw-chip-row">
              <span className="sw-kv-key">{t.outputsLabel}</span>
              {outputs.map((a) => (
                <code key={`out-${a.path}`} className="sw-artifact-chip sw-artifact-chip--out">
                  {a.path}
                </code>
              ))}
            </div>
          )}
        </div>
      )}

      {(outgoingEdges.length > 0 || incomingEdges.length > 0) && (
        <div className="sw-section">
          <h3 className="sw-section-title">
            {t.connectionsTitle} ({incomingEdges.length} · {outgoingEdges.length})
          </h3>
          {incomingEdges.length > 0 && (
            <div className="sw-chip-row">
              <span className="sw-kv-key">{t.upstreamLabel}</span>
              {incomingEdges.slice(0, 12).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  className="sw-link-chip"
                  onClick={() => onSelectSkill(e.source)}
                >
                  {e.source} <span className="sw-muted">({e.kind})</span>
                </button>
              ))}
            </div>
          )}
          {outgoingEdges.length > 0 && (
            <div className="sw-chip-row">
              <span className="sw-kv-key">{t.downstreamLabel}</span>
              {outgoingEdges.slice(0, 16).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  className="sw-link-chip"
                  onClick={() => onSelectSkill(e.target)}
                >
                  {e.target} <span className="sw-muted">({e.kind})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {issues.length > 0 && (
        <div className="sw-section">
          <h3 className="sw-section-title">
            {t.healthDiagnosticsTitle} ({issues.length})
          </h3>
          <div className="sw-issue-list">
            {issues.map((issue, idx) => (
              <div key={`${issue.code}-${idx}`} className={`sw-issue-item sw-issue-item--${issue.severity}`}>
                <span className="sw-mini-tag">{issue.code}</span>
                <span>{issue.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {detailError && <div className="sw-alert sw-alert--err">{detailError}</div>}

      {showMarkdown && detail?.markdown && (
        <div className="sw-section">
          <h3 className="sw-section-title">
            {t.markdownPreviewTitle} {detail.markdownTruncated ? t.truncatedTag : ''}
          </h3>
          <pre className="sw-pre sw-pre--tall">{detail.markdown}</pre>
        </div>
      )}
    </div>
  );
}
