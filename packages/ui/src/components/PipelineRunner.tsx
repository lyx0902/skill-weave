import type { App, McpUiHostCapabilities } from '@modelcontextprotocol/ext-apps';
import { useEffect, useMemo, useState } from 'react';
import {
  attachContextToInput,
  callBuildInvocation,
  callSaveOverlay,
  copyTextToClipboard,
  sendToCurrentConversation,
  sendToNewConversation,
} from '../lib/host-bridge.js';
import { useI18n } from '../lib/i18n.js';
import type {
  GraphPayload,
  SurfaceMode,
  UiBuiltInvocation,
  UiRunPreset,
  UiSkillNode,
  UiSkillParameterSpec,
} from '../types.js';

interface PipelineRunnerProps {
  app: App | null;
  graph: GraphPayload;
  node: UiSkillNode | null;
  surface: SurfaceMode;
  hostCapabilities: McpUiHostCapabilities | undefined;
  onGraphUpdated: (graph: GraphPayload) => void;
  onStatusToast: (msg: string) => void;
}

type ParamValueMap = Record<string, string | number | boolean | null>;

function buildInitialParams(specs: UiSkillParameterSpec[]): ParamValueMap {
  const init: ParamValueMap = {};
  for (const spec of specs) {
    init[spec.name] = spec.defaultValue ?? (spec.type === 'boolean' ? false : null);
  }
  return init;
}

function buildLocalFallbackCommand(
  node: UiSkillNode,
  taskInput: string,
  paramValues: ParamValueMap,
): string {
  const overrides: string[] = [];
  for (const spec of node.parameters) {
    const val = paramValues[spec.name];
    if (val === null || val === undefined || val === '') continue;
    if (spec.source === 'constants' && val !== spec.defaultValue) {
      overrides.push(`${spec.name}: ${val}`);
    }
  }
  const base = taskInput.trim() ? `/${node.id} "${taskInput.trim()}"` : `/${node.id}`;
  return overrides.length > 0 ? `${base} — ${overrides.join(', ')}` : base;
}

export function PipelineRunner({
  app,
  graph,
  node,
  surface,
  hostCapabilities,
  onGraphUpdated,
  onStatusToast,
}: PipelineRunnerProps) {
  const { t } = useI18n();
  const [taskInput, setTaskInput] = useState('');
  const [startStageId, setStartStageId] = useState('');
  const [resumeSubSkillId, setResumeSubSkillId] = useState('');
  const [stageGated, setStageGated] = useState(true);
  const [paramValues, setParamValues] = useState<ParamValueMap>({});
  const [built, setBuilt] = useState<UiBuiltInvocation | null>(null);
  const [editedPrompt, setEditedPrompt] = useState('');
  const [userEdited, setUserEdited] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Run Presets (M4 T4.4)
  const [presetName, setPresetName] = useState('');
  const [showPresetSave, setShowPresetSave] = useState(false);

  const skillPresets = useMemo(
    () => (node ? (graph.overlay?.presets ?? []).filter((p) => p.skillId === node.id) : []),
    [graph.overlay?.presets, node],
  );

  const directSubSkills = useMemo(() => {
    if (!node) return [];
    return graph.edges
      .filter(
        (e) =>
          e.source === node.id &&
          (e.kind === 'sequence' || e.kind === 'branch' || e.kind === 'route' || e.kind === 'calls'),
      )
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
      .map((e) => ({
        id: e.target,
        status: graph.runState?.nodeStates?.[e.target]?.status,
      }));
  }, [graph.edges, graph.runState, node]);

  const blockedCandidate = useMemo(
    () => directSubSkills.find((s) => s.status === 'blocked' || s.status === 'provisional'),
    [directSubSkills],
  );

  useEffect(() => {
    if (!node) return;
    setTaskInput('');
    setStartStageId('');
    setResumeSubSkillId('');
    setParamValues(buildInitialParams(node.parameters));
    setBuilt(null);
    setUserEdited(false);
    setEditedPrompt(`/${node.id}`);
    setShowPresetSave(false);
    setPresetName('');
  }, [node?.id]);

  useEffect(() => {
    if (!node || node.role === 'ghost-missing') return;

    const fallbackCmd = buildLocalFallbackCommand(node, taskInput, paramValues);
    if (!app || !hostCapabilities?.serverTools) {
      if (!userEdited) setEditedPrompt(fallbackCmd);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      callBuildInvocation(app, {
        skillId: node.id,
        taskInput: taskInput.trim() || undefined,
        startStageId: resumeSubSkillId ? undefined : startStageId || undefined,
        resumeFromSkillId: resumeSubSkillId || undefined,
        paramValues,
        stageGated,
      })
        .then((res) => {
          if (cancelled) return;
          setBuilt(res);
          if (!userEdited) {
            setEditedPrompt(stageGated || resumeSubSkillId ? res.prompt : res.command);
          }
        })
        .catch(() => {
          if (!cancelled && !userEdited) {
            setEditedPrompt(fallbackCmd);
          }
        });
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    app,
    hostCapabilities?.serverTools,
    node,
    taskInput,
    startStageId,
    resumeSubSkillId,
    paramValues,
    stageGated,
    userEdited,
  ]);

  const orderedStages = useMemo(
    () => (node ? [...node.stages].sort((a, b) => a.order - b.order) : []),
    [node],
  );

  if (!node) {
    return (
      <div className="sw-empty-state">
        <p className="sw-muted">{t.selectSkillToRun}</p>
      </div>
    );
  }

  if (node.role === 'ghost-missing') {
    return (
      <div className="sw-inspector-body">
        <div className="sw-alert sw-alert--err">
          <strong>{t.cannotLaunchMissing}</strong> <code>{node.id}</code>
        </div>
      </div>
    );
  }

  const updateParam = (name: string, value: string | number | boolean | null) => {
    setUserEdited(false);
    setParamValues((prev) => ({ ...prev, [name]: value }));
  };

  const applyPreset = (preset: UiRunPreset) => {
    setUserEdited(false);
    setTaskInput(preset.taskInput ?? '');
    setStartStageId(preset.startStageId ?? '');
    setStageGated(preset.stageGated);
    setParamValues({ ...buildInitialParams(node.parameters), ...preset.paramValues });
    onStatusToast(`Applied preset "${preset.name}".`);
  };

  const handleSavePreset = async () => {
    if (!app || !presetName.trim()) return;
    const now = new Date().toISOString();
    const preset: UiRunPreset = {
      id: `preset-${Date.now()}`,
      name: presetName.trim(),
      skillId: node.id,
      taskInput: taskInput.trim() || undefined,
      startStageId: startStageId || undefined,
      stageGated,
      paramValues,
      createdAt: now,
      updatedAt: now,
    };
    try {
      const res = await callSaveOverlay(app, { upsertPreset: preset, note: `Saved preset "${preset.name}"` });
      if (res.graph) onGraphUpdated(res.graph);
      setPresetName('');
      setShowPresetSave(false);
      onStatusToast(`Saved preset "${preset.name}".`);
    } catch (err) {
      onStatusToast(`Save preset failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    if (!app) return;
    try {
      const res = await callSaveOverlay(app, { deletePresetId: presetId });
      if (res.graph) onGraphUpdated(res.graph);
      onStatusToast('Deleted preset.');
    } catch (err) {
      onStatusToast(`Delete failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const hasValidationErrors = Boolean(built && !built.valid && built.errors.length > 0);
  const canSendMessage = Boolean(app && hostCapabilities?.message);
  const canUpdateContext = Boolean(app && hostCapabilities?.updateModelContext);

  const handleRunCurrent = async () => {
    if (!app) return;
    setBusyAction('current');
    try {
      const res = await sendToCurrentConversation(app, editedPrompt);
      onStatusToast(res.message);
    } catch (err) {
      onStatusToast(`Failed to send: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunNew = async () => {
    if (!app) return;
    setBusyAction('new');
    try {
      const res = await sendToNewConversation(app, editedPrompt);
      onStatusToast(res.message);
    } catch (err) {
      onStatusToast(`Failed to start session: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleAttachContext = async () => {
    if (!app) return;
    setBusyAction('context');
    try {
      const summary = built?.contextSummary || editedPrompt;
      const res = await attachContextToInput(app, summary);
      onStatusToast(res.message);
    } catch (err) {
      onStatusToast(`Attach failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    const ok = await copyTextToClipboard(text);
    onStatusToast(ok ? `Copied ${label} to clipboard.` : 'Clipboard write blocked by browser.');
  };

  return (
    <div className="sw-inspector-body">
      {/* Parameter Presets Bar (M4 T4.4) */}
      <div className="sw-section">
        <div className="sw-param-head">
          <h3 className="sw-section-title">
            {t.runPresetsTitle} ({skillPresets.length})
          </h3>
          <button
            type="button"
            className="sw-btn sw-btn--xs"
            onClick={() => setShowPresetSave((v) => !v)}
          >
            {showPresetSave ? t.btnCancel : t.btnAddPreset}
          </button>
        </div>

        {showPresetSave && (
          <div className="sw-action-row">
            <input
              type="text"
              className="sw-input"
              placeholder={t.presetPlaceholder}
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
            />
            <button
              type="button"
              className="sw-btn sw-btn--primary sw-btn--sm"
              disabled={!presetName.trim()}
              onClick={() => void handleSavePreset()}
            >
              {t.btnSave}
            </button>
          </div>
        )}

        {skillPresets.length > 0 && (
          <div className="sw-chip-row">
            {skillPresets.map((preset) => (
              <span key={preset.id} className="sw-preset-pill">
                <button type="button" className="sw-inline-link" onClick={() => applyPreset(preset)}>
                  {preset.name}
                </button>
                <button
                  type="button"
                  className="sw-preset-del"
                  title={t.btnDelete}
                  onClick={() => void handleDeletePreset(preset.id)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* GraSP Subgraph-Local Resume (M4 T4.3) */}
      {directSubSkills.length > 0 && (
        <div className="sw-section">
          <div className="sw-param-head">
            <h3 className="sw-section-title">{t.subgraphResumeTitle}</h3>
            {blockedCandidate && (
              <button
                type="button"
                className="sw-btn sw-btn--xs sw-btn--primary"
                onClick={() => {
                  setUserEdited(false);
                  setResumeSubSkillId(blockedCandidate.id);
                }}
              >
                {t.btnResumeFrom} /{blockedCandidate.id}
              </button>
            )}
          </div>
          <select
            className="sw-select"
            value={resumeSubSkillId}
            onChange={(e) => {
              setUserEdited(false);
              setResumeSubSkillId(e.target.value);
            }}
          >
            <option value="">{t.fullPipelineOption}</option>
            {directSubSkills.map((s) => (
              <option key={s.id} value={s.id}>
                {t.resumeLocallyFrom} /{s.id}
                {s.status ? ` [${s.status}]` : ''}
              </option>
            ))}
          </select>
          {built?.subgraphPlan && (
            <div className="sw-hint-box">
              <span>
                {t.blastRadiusLabel}{' '}
                <strong>{Math.round(built.subgraphPlan.blastRadiusRatio * 100)}%</strong> (
                {built.subgraphPlan.affectedNodes.length} {t.affectedLabel} ·{' '}
                {built.subgraphPlan.lockedUpstreamNodes.length} {t.upstreamLockedLabel})
              </span>
            </div>
          )}
        </div>
      )}

      {/* Task / $ARGUMENTS */}
      <div className="sw-field">
        <label className="sw-label" htmlFor="sw-task-input">
          {t.taskTargetLabel} (<code>$ARGUMENTS</code>)
        </label>
        <input
          id="sw-task-input"
          type="text"
          className="sw-input"
          placeholder={node.argumentHint || t.taskPlaceholder}
          value={taskInput}
          onChange={(e) => {
            setUserEdited(false);
            setTaskInput(e.target.value);
          }}
        />
      </div>

      {/* Entry Stage Selector */}
      {orderedStages.length > 0 && !resumeSubSkillId && (
        <div className="sw-field">
          <label className="sw-label" htmlFor="sw-stage-select">
            {t.entryStageLabel}
          </label>
          <select
            id="sw-stage-select"
            className="sw-select"
            value={startStageId}
            onChange={(e) => {
              setUserEdited(false);
              setStartStageId(e.target.value);
            }}
          >
            <option value="">
              {t.startFromBeginning} ({orderedStages.length})
            </option>
            {orderedStages.map((st) => (
              <option key={st.id} value={st.id}>
                #{st.order} · {st.title}
              </option>
            ))}
          </select>
          {built && built.upstreamArtifacts.length > 0 && (
            <div className="sw-hint-box">
              {t.preconditionArtifacts}{' '}
              {built.upstreamArtifacts.map((a) => (
                <code key={a}>{a}</code>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dynamic Parameter Form */}
      {node.parameters.length > 0 && (
        <div className="sw-section">
          <h3 className="sw-section-title">
            {t.parametersTitle} ({node.parameters.length})
          </h3>
          <div className="sw-param-list">
            {node.parameters.map((spec) => {
              const value = paramValues[spec.name];
              const fieldErr = built?.errors.find((e) => e.name === spec.name);

              return (
                <div key={spec.name} className="sw-param-item">
                  <div className="sw-param-head">
                    <label className="sw-param-name" htmlFor={`param-${spec.name}`} title={spec.description}>
                      {spec.name}
                      {spec.required && <span className="sw-req">*</span>}
                    </label>
                    <span className="sw-mini-tag">{spec.type}</span>
                  </div>

                  {spec.type === 'boolean' ? (
                    <label className="sw-toggle-row">
                      <input
                        id={`param-${spec.name}`}
                        type="checkbox"
                        checked={Boolean(value)}
                        onChange={(e) => updateParam(spec.name, e.target.checked)}
                      />
                      <span>{Boolean(value) ? 'true' : 'false'}</span>
                    </label>
                  ) : spec.type === 'enum' && spec.options && spec.options.length > 0 ? (
                    <select
                      id={`param-${spec.name}`}
                      className="sw-select"
                      value={value === null || value === undefined ? '' : String(value)}
                      onChange={(e) => updateParam(spec.name, e.target.value || null)}
                    >
                      <option value="">{t.unsetOption}</option>
                      {spec.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : spec.type === 'number' ? (
                    <input
                      id={`param-${spec.name}`}
                      type="number"
                      className="sw-input"
                      min={spec.min}
                      max={spec.max}
                      value={value === null || value === undefined ? '' : String(value)}
                      onChange={(e) =>
                        updateParam(spec.name, e.target.value === '' ? null : Number(e.target.value))
                      }
                    />
                  ) : (
                    <input
                      id={`param-${spec.name}`}
                      type="text"
                      className="sw-input"
                      placeholder={
                        spec.defaultValue !== null && spec.defaultValue !== undefined
                          ? String(spec.defaultValue)
                          : t.unsetOption
                      }
                      value={value === null || value === undefined ? '' : String(value)}
                      onChange={(e) => updateParam(spec.name, e.target.value || null)}
                    />
                  )}

                  {spec.description && <p className="sw-param-desc">{spec.description}</p>}
                  {fieldErr && <p className="sw-param-err">{fieldErr.message}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stage-Gated Option */}
      <label className="sw-toggle-row sw-toggle-row--box">
        <input
          type="checkbox"
          checked={stageGated}
          onChange={(e) => {
            setUserEdited(false);
            setStageGated(e.target.checked);
          }}
        />
        <span>
          <strong>{t.stageGatedTitle}</strong> — {t.stageGatedDesc}
        </span>
      </label>

      {/* Editable Preview */}
      <div className="sw-field">
        <div className="sw-param-head">
          <label className="sw-label" htmlFor="sw-cmd-preview">
            {t.launchPreviewLabel} {userEdited ? t.editedTag : ''}
          </label>
          {userEdited && (
            <button
              type="button"
              className="sw-inline-link"
              onClick={() => {
                setUserEdited(false);
                if (built) setEditedPrompt(stageGated ? built.prompt : built.command);
              }}
            >
              {t.btnReset}
            </button>
          )}
        </div>
        <textarea
          id="sw-cmd-preview"
          className="sw-textarea"
          rows={stageGated || resumeSubSkillId ? 7 : 3}
          value={editedPrompt}
          onChange={(e) => {
            setUserEdited(true);
            setEditedPrompt(e.target.value);
          }}
        />
      </div>

      {hasValidationErrors && <div className="sw-alert sw-alert--err">{t.fixValidationErr}</div>}

      <div className="sw-action-stack">
        {canSendMessage && (
          <button
            type="button"
            className="sw-btn sw-btn--primary sw-btn--block"
            disabled={hasValidationErrors || busyAction !== null}
            onClick={() => void handleRunCurrent()}
          >
            {busyAction === 'current' ? t.btnSending : t.btnRunCurrent}
          </button>
        )}

        <div className="sw-action-row">
          {canSendMessage && (
            <button
              type="button"
              className="sw-btn"
              disabled={hasValidationErrors || busyAction !== null}
              onClick={() => void handleRunNew()}
            >
              {busyAction === 'new' ? t.btnStarting : t.btnRunNew}
            </button>
          )}
          {canUpdateContext && (
            <button
              type="button"
              className="sw-btn"
              disabled={busyAction !== null}
              onClick={() => void handleAttachContext()}
            >
              {busyAction === 'context' ? t.btnAttaching : t.btnAttachContext}
            </button>
          )}
        </div>

        <div className="sw-action-row">
          <button
            type="button"
            className={`sw-btn ${!canSendMessage ? 'sw-btn--primary sw-btn--block' : ''}`}
            onClick={() => void handleCopy(editedPrompt, t.launchPreviewLabel)}
          >
            {t.btnCopyPrompt}
          </button>
          {built?.command && built.command !== editedPrompt && (
            <button
              type="button"
              className="sw-btn"
              onClick={() => void handleCopy(built.command, t.btnCopySlash)}
            >
              {t.btnCopySlash}
            </button>
          )}
        </div>

        {surface === 'global' && <p className="sw-muted">{t.globalNoChatHint}</p>}
      </div>
    </div>
  );
}
