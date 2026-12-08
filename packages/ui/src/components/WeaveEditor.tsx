import type { App, McpUiHostCapabilities } from '@modelcontextprotocol/ext-apps';
import { useEffect, useMemo, useState } from 'react';
import {
  callBuildInvocation,
  callContextSlim,
  callManageProposals,
  callManifestAndAi,
  callSaveOverlay,
  copyTextToClipboard,
  sendToCurrentConversation,
  sendToNewConversation,
} from '../lib/host-bridge.js';
import { localizedRoleLabel, useI18n } from '../lib/i18n.js';
import {
  formatTokenCount,
  type EdgeKind,
  type GraphPayload,
  type StudioPanel,
  type UiContextSlimPreview,
  type UiSkillNode,
  type UiWeaveStep,
  type UiWeaveTemplate,
} from '../types.js';

interface OverlayEditorProps {
  app: App | null;
  graph: GraphPayload;
  node: UiSkillNode | null;
  onGraphUpdated: (graph: GraphPayload) => void;
  onStatusToast: (msg: string) => void;
}

export function OverlayEditorPanel({
  app,
  graph,
  node,
  onGraphUpdated,
  onStatusToast,
}: OverlayEditorProps) {
  const { t } = useI18n();
  const [packInput, setPackInput] = useState('');
  const [targetSkill, setTargetSkill] = useState('');
  const [edgeKind, setEdgeKind] = useState<EdgeKind>('sequence');
  const [edgeLabel, setEdgeLabel] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectableSkills = useMemo(
    () =>
      graph.nodes
        .filter((n) => n.role !== 'ghost-missing' && n.id !== node?.id)
        .sort((a, b) => a.id.localeCompare(b.id)),
    [graph.nodes, node?.id],
  );

  useEffect(() => {
    if (!node) return;
    const currentPack = graph.packs.find((p) => p.id === node.packId);
    setPackInput(graph.overlay?.packOverrides?.[node.id] ?? currentPack?.name ?? '');
    setValidationError(null);
  }, [node?.id, node?.packId, graph.packs, graph.overlay?.packOverrides]);

  if (!node) {
    return (
      <div className="sw-empty-state">
        <p className="sw-muted">{t.selectSkillToEdit}</p>
      </div>
    );
  }

  const outgoingEdges = graph.edges.filter((e) => e.source === node.id);
  const opCount = graph.overlay?.operationCount ?? 0;
  const pendingProposals = graph.pendingProposals ?? [];

  const handleProposal = async (proposalId: string, action: 'approve' | 'reject') => {
    if (!app) return;
    setBusy(true);
    setValidationError(null);
    try {
      const res = await callManageProposals(app, { action, proposalId });
      if (res.ok === false) {
        setValidationError((res.validationErrors ?? [res.error || 'Proposal action failed']).join('\n'));
      } else if (res.graph) {
        onGraphUpdated(res.graph);
        onStatusToast(action === 'approve' ? t.btnApprove : t.btnReject);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const runMutation = async (
    payload: Parameters<typeof callSaveOverlay>[1],
    successMsg: string,
  ) => {
    if (!app) return;
    setBusy(true);
    setValidationError(null);
    try {
      const res = await callSaveOverlay(app, payload);
      if (!res.ok) {
        setValidationError((res.validationErrors ?? ['Operation rejected by invariant check.']).join('\n'));
      } else {
        onGraphUpdated(res.graph);
        onStatusToast(successMsg);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sw-inspector-body">
      {validationError && (
        <div className="sw-alert sw-alert--err">
          <strong>{t.invariantRejected}</strong> {validationError}
        </div>
      )}

      {/* Pending Agent Edge Proposals (Human-in-the-loop Approval Queue) */}
      {pendingProposals.length > 0 && (
        <div className="sw-section">
          <h3 className="sw-section-title">
            {t.pendingProposalsTitle} ({pendingProposals.length})
          </h3>
          <div className="sw-step-list">
            {pendingProposals.map((p) => (
              <div key={p.id} className="sw-step-card">
                <code className="sw-asset-path">
                  {p.source} --{p.kind}--&gt; {p.target}
                </code>
                <p className="sw-muted">{p.reason}</p>
                <div className="sw-action-row">
                  <button
                    type="button"
                    className="sw-btn sw-btn--primary sw-btn--xs"
                    disabled={busy}
                    onClick={() => void handleProposal(p.id, 'approve')}
                  >
                    {t.btnApprove}
                  </button>
                  <button
                    type="button"
                    className="sw-btn sw-btn--xs"
                    disabled={busy}
                    onClick={() => void handleProposal(p.id, 'reject')}
                  >
                    {t.btnReject}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Move / Rename Pack */}
      <div className="sw-section">
        <h3 className="sw-section-title">{t.packAssignmentTitle}</h3>
        <div className="sw-field">
          <input
            type="text"
            className="sw-input"
            list="sw-pack-suggestions"
            placeholder={t.packInputPlaceholder}
            value={packInput}
            onChange={(e) => setPackInput(e.target.value)}
          />
          <datalist id="sw-pack-suggestions">
            {graph.packs.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
        </div>
        <div className="sw-action-row">
          <button
            type="button"
            className="sw-btn sw-btn--primary sw-btn--sm"
            disabled={busy || !packInput.trim()}
            onClick={() =>
              void runMutation(
                { packOverrides: { [node.id]: packInput.trim() }, note: `Move ${node.id} -> ${packInput.trim()}` },
                `${node.id} → ${packInput.trim()}`,
              )
            }
          >
            {t.btnSavePack}
          </button>
          <button
            type="button"
            className="sw-btn sw-btn--sm"
            disabled={busy}
            onClick={() => {
              const nextHidden = Array.from(new Set([...(graph.overlay?.hiddenSkills ?? []), node.id]));
              void runMutation({ hiddenSkills: nextHidden, note: `Hide ${node.id}` }, `${t.btnHideSkill}: ${node.id}`);
            }}
          >
            {t.btnHideSkill}
          </button>
        </div>
      </div>

      {/* Propose-then-Commit Typed Edge */}
      <div className="sw-section">
        <h3 className="sw-section-title">{t.addTypedEdgeTitle}</h3>
        <div className="sw-field">
          <label className="sw-label" htmlFor="sw-edge-target">
            {t.targetSkillLabel} <code>{node.id}</code>)
          </label>
          <select
            id="sw-edge-target"
            className="sw-select"
            value={targetSkill}
            onChange={(e) => setTargetSkill(e.target.value)}
          >
            <option value="">{t.selectTargetSkill}</option>
            {selectableSkills.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} ({s.packId})
              </option>
            ))}
          </select>
        </div>
        <div className="sw-action-row">
          <select
            className="sw-select"
            value={edgeKind}
            onChange={(e) => setEdgeKind(e.target.value as EdgeKind)}
          >
            <option value="sequence">sequence (order)</option>
            <option value="requires">requires (state)</option>
            <option value="route">route (order)</option>
            <option value="branch">branch (optional)</option>
            <option value="conflicts_with">conflicts_with (relation)</option>
            <option value="supersedes">supersedes (relation)</option>
            <option value="similar_to">similar_to (relation)</option>
          </select>
          <input
            type="text"
            className="sw-input"
            placeholder={t.edgeLabelPlaceholder}
            value={edgeLabel}
            onChange={(e) => setEdgeLabel(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="sw-btn sw-btn--primary sw-btn--sm"
          disabled={busy || !targetSkill}
          onClick={() =>
            void runMutation(
              {
                addEdge: {
                  source: node.id,
                  target: targetSkill,
                  kind: edgeKind,
                  label: edgeLabel.trim() || undefined,
                },
                note: `Add ${edgeKind} edge ${node.id} -> ${targetSkill}`,
              },
              `${node.id} --${edgeKind}--> ${targetSkill}`,
            )
          }
        >
          {t.btnValidateAddEdge}
        </button>
      </div>

      {/* Remove Outgoing Edges */}
      {outgoingEdges.length > 0 && (
        <div className="sw-section">
          <h3 className="sw-section-title">
            {t.outgoingEdgesTitle} ({outgoingEdges.length})
          </h3>
          <div className="sw-asset-list">
            {outgoingEdges.slice(0, 15).map((e) => (
              <div key={e.id} className="sw-asset-row">
                <code className="sw-asset-path">
                  {e.kind} → {e.target}
                </code>
                <button
                  type="button"
                  className="sw-btn sw-btn--xs"
                  disabled={busy}
                  onClick={() =>
                    void runMutation({ removeEdgeId: e.id, note: `Remove edge ${e.id}` }, `${t.btnRemove}: ${e.target}`)
                  }
                >
                  {t.btnRemove}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Append-Only Audit Log Undo / Reset */}
      <div className="sw-section">
        <div className="sw-param-head">
          <h3 className="sw-section-title">
            {t.overlayHistoryTitle} ({opCount} {t.opsUnit})
          </h3>
        </div>
        <div className="sw-action-row">
          <button
            type="button"
            className="sw-btn sw-btn--sm"
            disabled={busy || opCount === 0}
            onClick={() => void runMutation({ undo: true }, t.btnUndoLast)}
          >
            {t.btnUndoLast}
          </button>
          <button
            type="button"
            className="sw-btn sw-btn--sm"
            disabled={busy || opCount === 0}
            onClick={() => void runMutation({ reset: true }, t.btnResetAuto)}
          >
            {t.btnResetAuto}
          </button>
        </div>
      </div>
    </div>
  );
}

interface StudioModalProps {
  mode: StudioPanel;
  app: App | null;
  graph: GraphPayload;
  hostCapabilities: McpUiHostCapabilities | undefined;
  onClose: () => void;
  onGraphUpdated: (graph: GraphPayload) => void;
  onStatusToast: (msg: string) => void;
}

export function StudioModal({
  mode,
  app,
  graph,
  hostCapabilities,
  onClose,
  onGraphUpdated,
  onStatusToast,
}: StudioModalProps) {
  const { t, locale } = useI18n();
  // Weave Composer state (M4 T4.2)
  const [weaveName, setWeaveName] = useState('');
  const [weaveDesc, setWeaveDesc] = useState('');
  const [weaveTask, setWeaveTask] = useState('');
  const [steps, setSteps] = useState<UiWeaveStep[]>([]);
  const [pickSkill, setPickSkill] = useState('');
  const [viewingWeaveId, setViewingWeaveId] = useState<string | null>(null);
  const [editingWeaveId, setEditingWeaveId] = useState<string | null>(null);

  // Vault / Slimming & Manifest / AI state (M5 T5.1-T5.3)
  const [vaultTab, setVaultTab] = useState<'slim' | 'manifest' | 'ai'>('slim');
  const [selectedPackId, setSelectedPackId] = useState<string>(graph.packs[0]?.id ?? 'aris');
  const [keepWorkflows, setKeepWorkflows] = useState(false);
  const [slimPreview, setSlimPreview] = useState<UiContextSlimPreview | null>(null);
  const [routerBundle, setRouterBundle] = useState<{ rootSkillMd: string; catalogJson: string } | null>(null);
  const [manifestJson, setManifestJson] = useState('');
  const [aiPromptText, setAiPromptText] = useState('');
  const [aiResponseJson, setAiResponseJson] = useState('');
  const [busy, setBusy] = useState(false);

  const allRealSkills = useMemo(
    () => graph.nodes.filter((n) => n.role !== 'ghost-missing').sort((a, b) => a.id.localeCompare(b.id)),
    [graph.nodes],
  );

  const nodeById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  useEffect(() => {
    if (mode !== 'weave') {
      setViewingWeaveId(null);
    }
  }, [mode]);

  useEffect(() => {
    if (mode === 'vault' && vaultTab === 'slim' && app) {
      void callContextSlim(app, {
        action: 'preview',
        packIds: selectedPackId === '__all__' ? undefined : [selectedPackId],
        keepWorkflows,
      })
        .then((res) => {
          if (res.preview) setSlimPreview(res.preview);
        })
        .catch(() => {});
    }
  }, [mode, vaultTab, app, selectedPackId, keepWorkflows]);

  if (mode === 'none') return null;

  const canSendMessage = Boolean(app && hostCapabilities?.message);
  const savedTemplates = graph.overlay?.weaveTemplates ?? [];
  const viewingTemplate = viewingWeaveId
    ? savedTemplates.find((tpl) => tpl.id === viewingWeaveId) ?? null
    : null;
  const editingTemplate = editingWeaveId
    ? savedTemplates.find((tpl) => tpl.id === editingWeaveId) ?? null
    : null;

  const addWeaveStep = () => {
    if (!pickSkill) return;
    setSteps((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}-${prev.length + 1}`,
        skillId: pickSkill,
        order: prev.length + 1,
        checkpoint: false,
      },
    ]);
    setPickSkill('');
  };

  const moveWeaveStep = (index: number, delta: -1 | 1) => {
    setSteps((prev) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next.map((s, idx) => ({ ...s, order: idx + 1 }));
    });
  };

  const cancelEditWeave = () => {
    setEditingWeaveId(null);
    setWeaveName('');
    setWeaveDesc('');
    setSteps([]);
    setPickSkill('');
  };

  const loadTemplateForEdit = (tpl: UiWeaveTemplate) => {
    const ordered = [...tpl.steps].sort((a, b) => a.order - b.order);
    setEditingWeaveId(tpl.id);
    setWeaveName(tpl.name);
    setWeaveDesc(tpl.description ?? '');
    setSteps(
      ordered.map((s, idx) => ({
        ...s,
        id: s.id || `step-${tpl.id}-${idx + 1}`,
        order: idx + 1,
      })),
    );
    setPickSkill('');
    setViewingWeaveId(null);
  };

  const deleteWeaveTemplate = async (tpl: UiWeaveTemplate) => {
    if (!app) return;
    setBusy(true);
    try {
      const res = await callSaveOverlay(app, { deleteWeaveId: tpl.id });
      if (res.ok) {
        onGraphUpdated(res.graph);
        if (viewingWeaveId === tpl.id) setViewingWeaveId(null);
        if (editingWeaveId === tpl.id) cancelEditWeave();
        onStatusToast(`${t.btnDelete}: ${tpl.name}`);
      }
    } catch (err) {
      onStatusToast(`Delete weave failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const saveWeaveTemplate = async () => {
    if (!app || !weaveName.trim() || steps.length === 0) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const existing = editingWeaveId
        ? savedTemplates.find((tpl) => tpl.id === editingWeaveId) ?? null
        : null;
      const tpl: UiWeaveTemplate = {
        id: existing?.id ?? editingWeaveId ?? `weave-${Date.now()}`,
        name: weaveName.trim(),
        description: weaveDesc.trim(),
        version: existing?.version ?? '1.0.0',
        steps: steps.map((s, idx) => ({
          id: s.id,
          skillId: s.skillId,
          order: idx + 1,
          parallelGroup: s.parallelGroup?.trim() || undefined,
          artifactOutput: s.artifactOutput?.trim() || undefined,
          checkpoint: Boolean(s.checkpoint),
          instructions: s.instructions?.trim() || undefined,
        })),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      const actionNote = existing ? `Updated Weave "${tpl.name}"` : `Saved Weave "${tpl.name}"`;
      const res = await callSaveOverlay(app, { upsertWeave: tpl, note: actionNote });
      if (res.ok) {
        onGraphUpdated(res.graph);
        cancelEditWeave();
        onStatusToast(actionNote);
      }
    } catch (err) {
      onStatusToast(`Save weave failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const launchWeave = async (tpl: UiWeaveTemplate, target: 'current' | 'new' | 'copy') => {
    if (!app) return;
    setBusy(true);
    try {
      const built = await callBuildInvocation(app, {
        skillId: tpl.id,
        weaveTemplateId: tpl.id,
        taskInput: weaveTask.trim() || undefined,
      });
      if (target === 'copy') {
        await copyTextToClipboard(built.prompt);
        onStatusToast(`Copied Weave "${tpl.name}" prompt to clipboard.`);
      } else if (target === 'current') {
        const r = await sendToCurrentConversation(app, built.prompt);
        onStatusToast(r.message);
        onClose();
      } else {
        const r = await sendToNewConversation(app, built.prompt);
        onStatusToast(r.message);
        onClose();
      }
    } catch (err) {
      onStatusToast(`Launch failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="sw-modal-backdrop"
      onClick={onClose}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="sw-modal" onClick={(e) => e.stopPropagation()}>
        <div className="sw-modal-header">
          <h2 className="sw-modal-title">
            {mode === 'weave' ? t.weaveModalTitle : t.vaultModalTitle}
          </h2>
          <button type="button" className="sw-btn sw-btn--xs" onClick={onClose}>
            {t.btnClose}
          </button>
        </div>

        <div className="sw-modal-body">
          {mode === 'weave' ? (
            viewingTemplate ? (
              (() => {
                const orderedSteps = [...viewingTemplate.steps].sort((a, b) => a.order - b.order);
                const artifactCount = orderedSteps.filter((s) => Boolean(s.artifactOutput?.trim())).length;
                const checkpointCount = orderedSteps.filter((s) => Boolean(s.checkpoint)).length;
                let missingCount = 0;
                let vaultedCount = 0;
                for (const s of orderedSteps) {
                  const found = nodeById.get(s.skillId);
                  if (!found || found.role === 'ghost-missing') missingCount += 1;
                  else if (found.vaulted) vaultedCount += 1;
                }
                const updatedShort = viewingTemplate.updatedAt
                  ? viewingTemplate.updatedAt.slice(0, 16).replace('T', ' ')
                  : '';

                return (
                  <div className="sw-weave-detail-page">
                    <div className="sw-weave-detail-topbar">
                      <button
                        type="button"
                        className="sw-btn sw-btn--sm"
                        onClick={() => setViewingWeaveId(null)}
                      >
                        {t.btnBackToList}
                      </button>
                      <div className="sw-inline-actions">
                        <button
                          type="button"
                          className="sw-btn sw-btn--sm"
                          disabled={busy}
                          onClick={() => loadTemplateForEdit(viewingTemplate)}
                        >
                          {t.btnLoadEdit}
                        </button>
                        <button
                          type="button"
                          className="sw-btn sw-btn--sm sw-btn--danger"
                          disabled={busy}
                          onClick={() => void deleteWeaveTemplate(viewingTemplate)}
                        >
                          {t.btnDelete}
                        </button>
                      </div>
                    </div>

                    <div className="sw-weave-detail-hero">
                      <div className="sw-weave-detail-hero-head">
                        <h3 className="sw-weave-detail-title">{viewingTemplate.name}</h3>
                        <div className="sw-inline-actions">
                          <span className="sw-meta-chip">v{viewingTemplate.version}</span>
                          <code className="sw-meta-chip sw-meta-chip--mono">{viewingTemplate.id}</code>
                        </div>
                      </div>

                      <p className="sw-weave-detail-desc">
                        {viewingTemplate.description?.trim() || t.weaveNoDescription}
                      </p>

                      <div className="sw-weave-meta-row">
                        <span className="sw-meta-chip">
                          {orderedSteps.length} {t.weaveStepsUnit}
                        </span>
                        <span className="sw-meta-chip">
                          {artifactCount} {t.weaveArtifactsUnit}
                        </span>
                        <span className="sw-meta-chip">
                          {checkpointCount} {t.weaveCheckpointsUnit}
                        </span>
                        {missingCount > 0 ? (
                          <span className="sw-meta-chip sw-meta-chip--danger">
                            {missingCount} {t.weaveMissingSkillsWarn}
                          </span>
                        ) : vaultedCount > 0 ? (
                          <span className="sw-meta-chip sw-meta-chip--warn">
                            ✓ {t.weaveAllReady} · {vaultedCount} {t.weaveVaultedNote}
                          </span>
                        ) : (
                          <span className="sw-meta-chip sw-meta-chip--success">
                            ✓ {t.weaveAllReady}
                          </span>
                        )}
                        {updatedShort && (
                          <span className="sw-weave-updated">
                            {t.weaveUpdatedLabel}: {updatedShort}
                          </span>
                        )}
                      </div>

                      <div className="sw-weave-launch-bar">
                        <input
                          type="text"
                          className="sw-input"
                          placeholder={t.weaveTaskPlaceholder}
                          value={weaveTask}
                          onChange={(e) => setWeaveTask(e.target.value)}
                        />
                        <div className="sw-inline-actions">
                          {canSendMessage && (
                            <button
                              type="button"
                              className="sw-btn sw-btn--primary sw-btn--sm"
                              disabled={busy}
                              onClick={() => void launchWeave(viewingTemplate, 'current')}
                            >
                              {t.btnRunInChat}
                            </button>
                          )}
                          {canSendMessage && (
                            <button
                              type="button"
                              className="sw-btn sw-btn--sm"
                              disabled={busy}
                              onClick={() => void launchWeave(viewingTemplate, 'new')}
                            >
                              {t.btnNewSession}
                            </button>
                          )}
                          <button
                            type="button"
                            className="sw-btn sw-btn--sm"
                            disabled={busy}
                            onClick={() => void launchWeave(viewingTemplate, 'copy')}
                          >
                            {t.btnCopyPrompt}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="sw-weave-timeline-section">
                      <h4 className="sw-section-title">
                        {t.weaveDetailStepsTitle} ({orderedSteps.length})
                      </h4>
                      <div className="sw-weave-timeline">
                        {orderedSteps.map((st, idx) => {
                          const skillNode = nodeById.get(st.skillId);
                          const isMissing = !skillNode || skillNode.role === 'ghost-missing';
                          const isVaulted = Boolean(skillNode?.vaulted);
                          const artifactText = st.artifactOutput?.trim();
                          const parallelText = st.parallelGroup?.trim();
                          const guidanceText = st.instructions?.trim();

                          return (
                            <div key={st.id || `${st.skillId}-${idx}`} className="sw-weave-timeline-item">
                              <div className="sw-weave-timeline-rail">
                                <span className="sw-weave-step-index">{idx + 1}</span>
                                {idx < orderedSteps.length - 1 && (
                                  <span className="sw-weave-timeline-line" aria-hidden="true" />
                                )}
                              </div>

                              <div className="sw-weave-detail-step-card">
                                <div className="sw-weave-step-top">
                                  <div className="sw-weave-skill-ident">
                                    <code className="sw-weave-skill-cmd">/{st.skillId}</code>
                                    {skillNode && !isMissing && (
                                      <>
                                        <span className="sw-meta-chip">[{skillNode.packId}]</span>
                                        <span className="sw-meta-chip">
                                          {localizedRoleLabel(skillNode.role, locale)}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <div className="sw-inline-actions">
                                    {isMissing ? (
                                      <span className="sw-meta-chip sw-meta-chip--danger">
                                        {t.weaveSkillMissing}
                                      </span>
                                    ) : isVaulted ? (
                                      <span className="sw-meta-chip sw-meta-chip--warn">
                                        {t.vaultTag}
                                      </span>
                                    ) : (
                                      <span className="sw-meta-chip sw-meta-chip--success">
                                        {t.weaveSkillReady}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {skillNode?.description && (
                                  <p className="sw-weave-skill-summary">{skillNode.description}</p>
                                )}

                                <div className="sw-weave-contract-row">
                                  <span className="sw-weave-contract-label">{t.weaveArtifactLabel}:</span>
                                  {artifactText ? (
                                    <span className="sw-artifact-pill">{artifactText}</span>
                                  ) : (
                                    <span className="sw-artifact-pill sw-artifact-pill--empty">
                                      {t.weaveNoArtifact}
                                    </span>
                                  )}
                                  {st.checkpoint && (
                                    <span className="sw-checkpoint-pill">
                                      ⏸ {t.weaveCheckpointBadge}
                                    </span>
                                  )}
                                  {parallelText && (
                                    <span className="sw-parallel-pill">
                                      ∥ {t.weaveParallelBadge}: {parallelText}
                                    </span>
                                  )}
                                </div>

                                {guidanceText && (
                                  <div className="sw-step-guidance">
                                    <span className="sw-step-guidance-label">{t.weaveGuidanceLabel}</span>
                                    <p className="sw-step-guidance-body">{guidanceText}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="sw-studio-grid">
                {/* Left: Create or Edit Weave Template */}
                <div className="sw-section">
                  <h3 className="sw-section-title">{t.composeWeaveTitle}</h3>
                  {editingWeaveId && (
                    <div className="sw-editing-banner">
                      <span>
                        {t.editingWeaveBanner}{' '}
                        <strong>{editingTemplate?.name ?? weaveName}</strong>
                      </span>
                      <button
                        type="button"
                        className="sw-btn sw-btn--xs"
                        onClick={cancelEditWeave}
                      >
                        {t.btnCancelEdit}
                      </button>
                    </div>
                  )}
                  <input
                    type="text"
                    className="sw-input"
                    placeholder={t.weaveNamePlaceholder}
                    value={weaveName}
                    onChange={(e) => setWeaveName(e.target.value)}
                  />
                  <input
                    type="text"
                    className="sw-input"
                    placeholder={t.weaveDescPlaceholder}
                    value={weaveDesc}
                    onChange={(e) => setWeaveDesc(e.target.value)}
                  />

                  <div className="sw-action-row">
                    <select
                      className="sw-select"
                      value={pickSkill}
                      onChange={(e) => setPickSkill(e.target.value)}
                    >
                      <option value="">{t.addSkillAnyPack}</option>
                      {allRealSkills.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id} [{s.packId}]
                        </option>
                      ))}
                    </select>
                    <button type="button" className="sw-btn sw-btn--sm" disabled={!pickSkill} onClick={addWeaveStep}>
                      {t.btnAddStep}
                    </button>
                  </div>

                  {steps.length > 0 && (
                    <div className="sw-step-list">
                      {steps.map((st, idx) => (
                        <div key={st.id} className="sw-step-card">
                          <div className="sw-param-head">
                            <strong>
                              #{idx + 1} /{st.skillId}
                            </strong>
                            <div className="sw-inline-actions">
                              <button
                                type="button"
                                className="sw-btn sw-btn--xs"
                                disabled={idx === 0}
                                title="Move Up"
                                onClick={() => moveWeaveStep(idx, -1)}
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className="sw-btn sw-btn--xs"
                                disabled={idx === steps.length - 1}
                                title="Move Down"
                                onClick={() => moveWeaveStep(idx, 1)}
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                className="sw-btn sw-btn--xs"
                                onClick={() => setSteps((prev) => prev.filter((x) => x.id !== st.id))}
                              >
                                {t.btnRemove}
                              </button>
                            </div>
                          </div>
                          <div className="sw-action-row">
                            <input
                              type="text"
                              className="sw-input"
                              placeholder={t.artifactPlaceholder}
                              value={st.artifactOutput ?? ''}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((x) => (x.id === st.id ? { ...x, artifactOutput: e.target.value } : x)),
                                )
                              }
                            />
                            <input
                              type="text"
                              className="sw-input"
                              placeholder={t.parallelGroupPlaceholder}
                              value={st.parallelGroup ?? ''}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((x) => (x.id === st.id ? { ...x, parallelGroup: e.target.value } : x)),
                                )
                              }
                            />
                          </div>
                          <textarea
                            rows={2}
                            className="sw-textarea sw-textarea--sm"
                            placeholder={t.instructionsPlaceholder}
                            value={st.instructions ?? ''}
                            onChange={(e) =>
                              setSteps((prev) =>
                                prev.map((x) => (x.id === st.id ? { ...x, instructions: e.target.value } : x)),
                              )
                            }
                          />
                          <label className="sw-toggle-row">
                            <input
                              type="checkbox"
                              checked={Boolean(st.checkpoint)}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((x) => (x.id === st.id ? { ...x, checkpoint: e.target.checked } : x)),
                                )
                              }
                            />
                            <span>{t.humanCheckpointLabel}</span>
                          </label>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="sw-action-row">
                    <button
                      type="button"
                      className="sw-btn sw-btn--primary"
                      disabled={busy || !weaveName.trim() || steps.length === 0}
                      onClick={() => void saveWeaveTemplate()}
                    >
                      {editingWeaveId ? t.btnUpdateWeave : t.btnSaveWeave} ({steps.length})
                    </button>
                    {editingWeaveId && (
                      <button
                        type="button"
                        className="sw-btn"
                        disabled={busy}
                        onClick={cancelEditWeave}
                      >
                        {t.btnCancelEdit}
                      </button>
                    )}
                  </div>
                </div>

                {/* Right: Saved Weave Templates */}
                <div className="sw-section">
                  <h3 className="sw-section-title">
                    {t.savedWeavesTitle} ({savedTemplates.length})
                  </h3>
                  <input
                    type="text"
                    className="sw-input"
                    placeholder={t.weaveTaskPlaceholder}
                    value={weaveTask}
                    onChange={(e) => setWeaveTask(e.target.value)}
                  />
                  {savedTemplates.length === 0 ? (
                    <p className="sw-muted">{t.noWeavesSaved}</p>
                  ) : (
                    <div className="sw-step-list">
                      {savedTemplates.map((tpl) => {
                        const ordered = [...tpl.steps].sort((a, b) => a.order - b.order);
                        return (
                          <div key={tpl.id} className="sw-step-card">
                            <div className="sw-param-head">
                              <strong>{tpl.name}</strong>
                              <div className="sw-inline-actions">
                                <button
                                  type="button"
                                  className="sw-btn sw-btn--xs"
                                  disabled={busy}
                                  onClick={() => setViewingWeaveId(tpl.id)}
                                >
                                  {t.btnDetails}
                                </button>
                                <button
                                  type="button"
                                  className="sw-btn sw-btn--xs"
                                  disabled={busy}
                                  onClick={() => void deleteWeaveTemplate(tpl)}
                                >
                                  {t.btnDelete}
                                </button>
                              </div>
                            </div>
                            <code className="sw-asset-path">
                              {ordered.map((s) => `/${s.skillId}`).join(' → ')}
                            </code>
                            <div className="sw-action-row">
                              {canSendMessage && (
                                <button
                                  type="button"
                                  className="sw-btn sw-btn--primary sw-btn--xs"
                                  disabled={busy}
                                  onClick={() => void launchWeave(tpl, 'current')}
                                >
                                  {t.btnRunInChat}
                                </button>
                              )}
                              {canSendMessage && (
                                <button
                                  type="button"
                                  className="sw-btn sw-btn--xs"
                                  disabled={busy}
                                  onClick={() => void launchWeave(tpl, 'new')}
                                >
                                  {t.btnNewSession}
                                </button>
                              )}
                              <button
                                type="button"
                                className="sw-btn sw-btn--xs"
                                disabled={busy}
                                onClick={() => void launchWeave(tpl, 'copy')}
                              >
                                {t.btnCopyPrompt}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          ) : (
            <div className="sw-inspector-body">
              <div className="sw-tab-bar">
                <button
                  type="button"
                  className={`sw-tab-btn ${vaultTab === 'slim' ? 'is-active' : ''}`}
                  onClick={() => setVaultTab('slim')}
                >
                  {t.vaultTabSlim}
                </button>
                <button
                  type="button"
                  className={`sw-tab-btn ${vaultTab === 'manifest' ? 'is-active' : ''}`}
                  onClick={() => setVaultTab('manifest')}
                >
                  {t.vaultTabManifest}
                </button>
                <button
                  type="button"
                  className={`sw-tab-btn ${vaultTab === 'ai' ? 'is-active' : ''}`}
                  onClick={() => setVaultTab('ai')}
                >
                  {t.vaultTabAi}
                </button>
              </div>

              {vaultTab === 'slim' && (
                <div className="sw-section">
                  <h3 className="sw-section-title">{t.slimSectionTitle}</h3>
                  <div className="sw-action-row">
                    <select
                      className="sw-select"
                      value={selectedPackId}
                      onChange={(e) => setSelectedPackId(e.target.value)}
                    >
                      <option value="__all__">{t.allInstalledPacks}</option>
                      {graph.packs.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.skillCount} · ~{formatTokenCount(p.promptTokens)} tok)
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="sw-toggle-row">
                    <input
                      type="checkbox"
                      checked={keepWorkflows}
                      onChange={(e) => setKeepWorkflows(e.target.checked)}
                    />
                    <span>{t.keepWorkflowsLabel}</span>
                  </label>

                  {slimPreview && (
                    <div className="sw-alert sw-alert--ok">
                      <strong>{t.projectedSavingsTitle}</strong> {slimPreview.exposedSkills.length}/
                      {slimPreview.totalSkills} {t.skillsExposedUnit} ·{' '}
                      <code>
                        {formatTokenCount(slimPreview.beforePromptTokens)} →{' '}
                        {formatTokenCount(slimPreview.afterPromptTokens)} tok
                      </code>{' '}
                      (<strong>-{slimPreview.reductionPercent}%</strong>). {t.hiddenL2Hint}
                    </div>
                  )}

                  <p className="sw-muted">{t.vaultIsolatedHint}</p>

                  <div className="sw-action-row">
                    <button
                      type="button"
                      className="sw-btn sw-btn--primary"
                      disabled={busy || !app}
                      onClick={async () => {
                        if (!app) return;
                        setBusy(true);
                        try {
                          const res = await callContextSlim(app, {
                            action: 'vault-isolate',
                            packIds: selectedPackId === '__all__' ? undefined : [selectedPackId],
                            keepWorkflows,
                          });
                          if (res.graph) onGraphUpdated(res.graph);
                          onStatusToast(
                            `Vaulted ${res.movedCount ?? 0} skill(s) (-${formatTokenCount(res.savedPromptTokens ?? 0)} tok).`,
                          );
                        } catch (err) {
                          onStatusToast(err instanceof Error ? err.message : String(err));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t.btnVaultIsolate}
                    </button>
                    <button
                      type="button"
                      className="sw-btn"
                      disabled={busy || !app || (graph.vaultedCount ?? 0) === 0}
                      onClick={async () => {
                        if (!app) return;
                        setBusy(true);
                        try {
                          const res = await callContextSlim(app, {
                            action: 'vault-restore',
                            packIds: selectedPackId === '__all__' ? undefined : [selectedPackId],
                          });
                          if (res.graph) onGraphUpdated(res.graph);
                          onStatusToast(`Restored ${res.restoredCount ?? 0} vaulted skill(s).`);
                        } catch (err) {
                          onStatusToast(err instanceof Error ? err.message : String(err));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t.btnVaultRestore} ({graph.vaultedCount ?? 0})
                    </button>
                  </div>

                  <div className="sw-action-row">
                    <button
                      type="button"
                      className="sw-btn sw-btn--sm"
                      disabled={busy || !app}
                      onClick={async () => {
                        if (!app) return;
                        setBusy(true);
                        try {
                          const res = await callContextSlim(app, {
                            action: 'apply',
                            packIds: selectedPackId === '__all__' ? undefined : [selectedPackId],
                            keepWorkflows,
                          });
                          onStatusToast(`${res.skillsJsonPath}`);
                        } catch (err) {
                          onStatusToast(err instanceof Error ? err.message : String(err));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t.btnApplySlim}
                    </button>
                    <button
                      type="button"
                      className="sw-btn sw-btn--sm"
                      disabled={busy || !app}
                      onClick={async () => {
                        if (!app) return;
                        setBusy(true);
                        try {
                          const res = await callContextSlim(app, { action: 'restore' });
                          onStatusToast(`${t.btnRestoreFull}: ${res.mode}`);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t.btnRestoreFull}
                    </button>
                    <button
                      type="button"
                      className="sw-btn sw-btn--sm"
                      disabled={busy || !app}
                      onClick={async () => {
                        if (!app) return;
                        setBusy(true);
                        try {
                          const res = await callContextSlim(app, {
                            action: 'export-router',
                            packIds: selectedPackId === '__all__' ? undefined : [selectedPackId],
                          });
                          if (res.bundle) {
                            setRouterBundle(res.bundle);
                            onStatusToast(`AERS Root Router (${res.bundle.skillCount})`);
                          }
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t.btnExportRouter}
                    </button>
                  </div>

                  {routerBundle && (
                    <div className="sw-section">
                      <div className="sw-param-head">
                        <h4 className="sw-section-title">{t.aersRouterTitle}</h4>
                        <div className="sw-action-row">
                          <button
                            type="button"
                            className="sw-btn sw-btn--xs"
                            onClick={() => void copyTextToClipboard(routerBundle.rootSkillMd).then(() => onStatusToast(t.btnCopySkillMd))}
                          >
                            {t.btnCopySkillMd}
                          </button>
                          <button
                            type="button"
                            className="sw-btn sw-btn--xs"
                            onClick={() => void copyTextToClipboard(routerBundle.catalogJson).then(() => onStatusToast(t.btnCopyCatalog))}
                          >
                            {t.btnCopyCatalog}
                          </button>
                        </div>
                      </div>
                      <pre className="sw-pre sw-pre--tall">{routerBundle.rootSkillMd}</pre>
                    </div>
                  )}
                </div>
              )}

              {vaultTab === 'manifest' && (
                <div className="sw-section">
                  <h3 className="sw-section-title">{t.manifestSectionTitle}</h3>
                  <div className="sw-action-row">
                    <select
                      className="sw-select"
                      value={selectedPackId}
                      onChange={(e) => setSelectedPackId(e.target.value)}
                    >
                      {graph.packs.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.skillCount})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="sw-btn sw-btn--sm"
                      disabled={busy || !app}
                      onClick={async () => {
                        if (!app) return;
                        const res = await callManifestAndAi(app, {
                          action: 'export-manifest',
                          packId: selectedPackId === '__all__' ? graph.packs[0]?.id : selectedPackId,
                        });
                        if (res.json) {
                          setManifestJson(res.json);
                          onStatusToast(t.btnExportPackJson);
                        }
                      }}
                    >
                      {t.btnExportPackJson}
                    </button>
                  </div>

                  <textarea
                    className="sw-textarea"
                    rows={10}
                    placeholder={t.manifestPlaceholder}
                    value={manifestJson}
                    onChange={(e) => setManifestJson(e.target.value)}
                  />
                  <div className="sw-action-row">
                    <button
                      type="button"
                      className="sw-btn"
                      disabled={!manifestJson.trim()}
                      onClick={() => void copyTextToClipboard(manifestJson).then(() => onStatusToast(t.btnCopyJson))}
                    >
                      {t.btnCopyJson}
                    </button>
                    <button
                      type="button"
                      className="sw-btn sw-btn--primary"
                      disabled={busy || !manifestJson.trim() || !app}
                      onClick={async () => {
                        if (!app) return;
                        setBusy(true);
                        try {
                          const res = await callManifestAndAi(app, {
                            action: 'import-manifest',
                            payloadJson: manifestJson,
                          });
                          if (res.graph) onGraphUpdated(res.graph);
                          onStatusToast(`${res.importedPack} (+${res.importedSkills})`);
                        } catch (err) {
                          onStatusToast(err instanceof Error ? err.message : String(err));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t.btnImportOverlay}
                    </button>
                  </div>
                </div>
              )}

              {vaultTab === 'ai' && (
                <div className="sw-section">
                  <h3 className="sw-section-title">{t.aiSectionTitle}</h3>
                  <div className="sw-action-row">
                    <button
                      type="button"
                      className="sw-btn sw-btn--sm"
                      disabled={busy || !app}
                      onClick={async () => {
                        if (!app) return;
                        const res = await callManifestAndAi(app, {
                          action: 'ai-prompt',
                          packId: 'standalone',
                        });
                        if (res.prompt) {
                          setAiPromptText(res.prompt);
                          onStatusToast(`${res.targetSkillIds?.length ?? 0} standalone`);
                        }
                      }}
                    >
                      {t.btnGeneratePrompt}
                    </button>
                    {canSendMessage && aiPromptText && (
                      <button
                        type="button"
                        className="sw-btn sw-btn--primary sw-btn--sm"
                        onClick={async () => {
                          if (!app) return;
                          const r = await sendToCurrentConversation(app, aiPromptText);
                          onStatusToast(r.message);
                        }}
                      >
                        {t.btnSendPromptChat}
                      </button>
                    )}
                    {aiPromptText && (
                      <button
                        type="button"
                        className="sw-btn sw-btn--sm"
                        onClick={() => void copyTextToClipboard(aiPromptText).then(() => onStatusToast(t.btnCopyPrompt))}
                      >
                        {t.btnCopyPrompt}
                      </button>
                    )}
                  </div>

                  {aiPromptText && <pre className="sw-pre">{aiPromptText.slice(0, 600)}…</pre>}

                  <textarea
                    className="sw-textarea"
                    rows={6}
                    placeholder={t.aiResponsePlaceholder}
                    value={aiResponseJson}
                    onChange={(e) => setAiResponseJson(e.target.value)}
                  />
                  <button
                    type="button"
                    className="sw-btn sw-btn--primary"
                    disabled={busy || !aiResponseJson.trim() || !app}
                    onClick={async () => {
                      if (!app) return;
                      setBusy(true);
                      try {
                        const res = await callManifestAndAi(app, {
                          action: 'import-ai-proposals',
                          payloadJson: aiResponseJson,
                        });
                        if (res.graph) onGraphUpdated(res.graph);
                        const rej = res.rejectedEdges?.length ?? 0;
                        onStatusToast(
                          `+${res.acceptedPackOverrides} packs, +${res.acceptedEdges} edges${rej > 0 ? ` (${rej} rejected)` : ''}`,
                        );
                      } catch (err) {
                        onStatusToast(err instanceof Error ? err.message : String(err));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {t.btnValidateCommitAi}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
