import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostCapabilities,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';
import { GraphCanvas } from './components/GraphCanvas.js';
import { Inspector } from './components/Inspector.js';
import { PipelineRunner } from './components/PipelineRunner.js';
import { SkillTree } from './components/SkillTree.js';
import { OverlayEditorPanel, StudioModal } from './components/WeaveEditor.js';
import { callReadSkillDetail, callScanGraph, openFileInHost } from './lib/host-bridge.js';
import { I18nProvider, useI18n, type Locale } from './lib/i18n.js';
import {
  formatTokenCount,
  type FilterMode,
  type GraphPayload,
  type InspectorTab,
  type MobilePane,
  type StudioPanel,
  type SurfaceMode,
  type UiSkillDetail,
  type ViewMode,
} from './types.js';
import './styles/app.css';

function applyHostContextStyles(ctx: McpUiHostContext | undefined): void {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

function detectSurface(
  connected: boolean,
  capabilities: McpUiHostCapabilities | undefined,
): SurfaceMode {
  if (!connected) return 'standalone';
  if (capabilities?.message || capabilities?.updateModelContext) {
    return 'aux_pane';
  }
  return 'global';
}

function pickDefaultSkill(
  graph: GraphPayload,
  focus?: { packId?: string | null; skillName?: string | null },
): { packId: string | null; skillId: string | null } {
  if (focus?.skillName) {
    const norm = focus.skillName.trim().toLowerCase().replace(/^\/+/, '');
    const exact = graph.nodes.find((n) => n.id === norm || n.name.toLowerCase() === norm);
    if (exact) return { packId: exact.packId, skillId: exact.id };
  }

  if (focus?.packId) {
    const packNodes = graph.nodes.filter((n) => n.packId === focus.packId && n.role !== 'ghost-missing');
    if (packNodes.length > 0) {
      const top =
        packNodes.find((n) => n.role === 'macro-pipeline') ??
        packNodes.find((n) => n.role === 'router') ??
        packNodes.find((n) => n.role === 'workflow') ??
        packNodes[0];
      return { packId: focus.packId, skillId: top.id };
    }
  }

  const preferred =
    graph.nodes.find((n) => n.id === 'research-pipeline') ??
    graph.nodes.find((n) => n.role === 'macro-pipeline') ??
    graph.nodes.find((n) => n.role === 'router') ??
    graph.nodes.find((n) => n.role === 'workflow') ??
    graph.nodes[0];

  return {
    packId: preferred?.packId ?? graph.packs[0]?.id ?? null,
    skillId: preferred?.id ?? null,
  };
}

function SkillWeaveWorkbench() {
  const appRef = useRef<App | null>(null);
  const detailCacheRef = useRef<Map<string, UiSkillDetail>>(new Map());
  const pendingFocusRef = useRef<{ packId?: string | null; skillName?: string | null }>({});

  const [connected, setConnected] = useState(false);
  const [hostCapabilities, setHostCapabilities] = useState<McpUiHostCapabilities | undefined>(undefined);
  const [hostContext, setHostContext] = useState<McpUiHostContext | undefined>(undefined);
  const [graph, setGraph] = useState<GraphPayload | null>(null);
  const [scanLoading, setScanLoading] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('graph');
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('details');
  const [studioPanel, setStudioPanel] = useState<StudioPanel>('none');
  const [mobilePane, setMobilePane] = useState<MobilePane>('canvas');

  const [detail, setDetail] = useState<UiSkillDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [locale, setLocaleState] = useState<Locale>(() =>
    typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh')
      ? 'zh-CN'
      : 'en',
  );
  const userSetLocaleRef = useRef(false);

  const setLocale = useCallback((next: Locale) => {
    userSetLocaleRef.current = true;
    setLocaleState(next);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadGraph = useCallback(async (forceRefresh = false) => {
    const app = appRef.current;
    if (!app) return;
    setScanLoading(true);
    setScanError(null);
    if (forceRefresh) {
      detailCacheRef.current.clear();
    }
    try {
      const data = await callScanGraph(app, { forceRefresh });
      setGraph(data);
      setSelectedSkillId((prevSkill) => {
        if (prevSkill && !pendingFocusRef.current.skillName && data.nodes.some((n) => n.id === prevSkill)) {
          return prevSkill;
        }
        const picked = pickDefaultSkill(data, pendingFocusRef.current);
        pendingFocusRef.current = {};
        setSelectedPackId(picked.packId);
        return picked.skillId;
      });
    } catch (err) {
      setScanError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanLoading(false);
    }
  }, []);

  // Connect to Antigravity host on mount
  useEffect(() => {
    let active = true;
    const app = new App({ name: 'SkillWeave', version: '0.2.1' }, {});
    appRef.current = app;

    // Register handlers BEFORE connect() so no initial notification is missed
    app.ontoolinput = (params) => {
      if (!active) return;
      const args = (params.arguments ?? {}) as { packId?: string; skillName?: string };
      if (args.packId || args.skillName) {
        pendingFocusRef.current = { packId: args.packId, skillName: args.skillName };
      }
    };

    app.ontoolresult = (result) => {
      if (!active) return;
      const sc = result.structuredContent as
        | { focus?: { packId?: string | null; skillName?: string | null } }
        | undefined;
      if (sc?.focus?.packId || sc?.focus?.skillName) {
        pendingFocusRef.current = sc.focus;
        setGraph((current) => {
          if (current) {
            const picked = pickDefaultSkill(current, sc.focus);
            setSelectedPackId(picked.packId);
            setSelectedSkillId(picked.skillId);
            pendingFocusRef.current = {};
          }
          return current;
        });
      }
    };

    app.onhostcontextchanged = (ctx) => {
      if (!active) return;
      applyHostContextStyles(ctx);
      setHostContext((prev) => ({ ...(prev ?? {}), ...ctx }));
    };

    app
      .connect()
      .then(() => {
        if (!active) return;
        const caps = app.getHostCapabilities();
        const ctx = app.getHostContext();
        applyHostContextStyles(ctx);
        setHostCapabilities(caps);
        setHostContext(ctx);
        if (!userSetLocaleRef.current && ctx?.locale) {
          setLocaleState(ctx.locale.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en');
        }
        setConnected(true);
        if (caps?.serverTools) {
          void loadGraph(false);
        } else {
          setScanLoading(false);
          setScanError('Host did not advertise serverTools capability.');
        }
      })
      .catch((err) => {
        if (!active) return;
        setConnected(false);
        setScanLoading(false);
        setScanError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      active = false;
    };
  }, [loadGraph]);

  const surface = useMemo(() => detectSurface(connected, hostCapabilities), [connected, hostCapabilities]);

  const selectedNode = useMemo(() => {
    if (!graph || !selectedSkillId) return null;
    return graph.nodes.find((n) => n.id === selectedSkillId) ?? null;
  }, [graph, selectedSkillId]);

  // Load skill detail lazily whenever selectedSkillId changes
  useEffect(() => {
    if (!selectedSkillId || !appRef.current || !hostCapabilities?.serverTools) {
      setDetail(null);
      return;
    }

    const cached = detailCacheRef.current.get(selectedSkillId);
    if (cached) {
      setDetail(cached);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }

    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);

    callReadSkillDetail(appRef.current, selectedSkillId)
      .then((res) => {
        if (cancelled) return;
        detailCacheRef.current.set(selectedSkillId, res);
        setDetail(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setDetail(null);
        setDetailError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSkillId, hostCapabilities?.serverTools]);

  const handleSelectSkill = useCallback(
    (skillId: string) => {
      setSelectedSkillId(skillId);
      const node = graph?.nodes.find((n) => n.id === skillId);
      if (node) {
        setSelectedPackId(node.packId);
      }
    },
    [graph],
  );

  const handleOpenFile = useCallback(
    async (fileUri?: string, fallbackPath?: string) => {
      const res = await openFileInHost(appRef.current, surface, fileUri, fallbackPath);
      showToast(res.message);
    },
    [surface, showToast],
  );

  const handleOpenInternalAsset = useCallback(
    (targetPath: string, fileUri?: string) => {
      const fallback = selectedNode?.dirPath ? `${selectedNode.dirPath}/${targetPath}` : targetPath;
      void handleOpenFile(fileUri, fallback);
    },
    [selectedNode, handleOpenFile],
  );

  return (
    <I18nProvider locale={locale} setLocale={setLocale}>
      <WorkbenchLayout
        app={appRef.current}
        surface={surface}
        hostCapabilities={hostCapabilities}
        hostContext={hostContext}
        graph={graph}
        scanLoading={scanLoading}
        scanError={scanError}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        filterMode={filterMode}
        setFilterMode={setFilterMode}
        viewMode={viewMode}
        setViewMode={setViewMode}
        selectedPackId={selectedPackId}
        setSelectedPackId={setSelectedPackId}
        selectedSkillId={selectedSkillId}
        selectedNode={selectedNode}
        inspectorTab={inspectorTab}
        setInspectorTab={setInspectorTab}
        studioPanel={studioPanel}
        setStudioPanel={setStudioPanel}
        mobilePane={mobilePane}
        setMobilePane={setMobilePane}
        detail={detail}
        detailLoading={detailLoading}
        detailError={detailError}
        toast={toast}
        onLoadGraph={loadGraph}
        onSelectSkill={handleSelectSkill}
        onOpenFile={handleOpenFile}
        onOpenInternalAsset={handleOpenInternalAsset}
        onGraphUpdated={(nextGraph) => {
          detailCacheRef.current.clear();
          setGraph(nextGraph);
        }}
        onStatusToast={showToast}
      />
    </I18nProvider>
  );
}

interface WorkbenchLayoutProps {
  app: App | null;
  surface: SurfaceMode;
  hostCapabilities: McpUiHostCapabilities | undefined;
  hostContext: McpUiHostContext | undefined;
  graph: GraphPayload | null;
  scanLoading: boolean;
  scanError: string | null;
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  filterMode: FilterMode;
  setFilterMode: (v: FilterMode | ((prev: FilterMode) => FilterMode)) => void;
  viewMode: ViewMode;
  setViewMode: (v: ViewMode) => void;
  selectedPackId: string | null;
  setSelectedPackId: (v: string | null) => void;
  selectedSkillId: string | null;
  selectedNode: GraphPayload['nodes'][number] | null;
  inspectorTab: InspectorTab;
  setInspectorTab: (v: InspectorTab) => void;
  studioPanel: StudioPanel;
  setStudioPanel: (v: StudioPanel | ((prev: StudioPanel) => StudioPanel)) => void;
  mobilePane: MobilePane;
  setMobilePane: (v: MobilePane) => void;
  detail: UiSkillDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  toast: string | null;
  onLoadGraph: (force?: boolean) => Promise<void>;
  onSelectSkill: (skillId: string) => void;
  onOpenFile: (fileUri?: string, fallbackPath?: string) => Promise<void>;
  onOpenInternalAsset: (targetPath: string, fileUri?: string) => void;
  onGraphUpdated: (next: GraphPayload) => void;
  onStatusToast: (msg: string) => void;
}

function WorkbenchLayout({
  app,
  surface,
  hostCapabilities,
  hostContext,
  graph,
  scanLoading,
  scanError,
  searchQuery,
  setSearchQuery,
  filterMode,
  setFilterMode,
  viewMode,
  setViewMode,
  selectedPackId,
  setSelectedPackId,
  selectedSkillId,
  selectedNode,
  inspectorTab,
  setInspectorTab,
  studioPanel,
  setStudioPanel,
  mobilePane,
  setMobilePane,
  detail,
  detailLoading,
  detailError,
  toast,
  onLoadGraph,
  onSelectSkill,
  onOpenFile,
  onOpenInternalAsset,
  onGraphUpdated,
  onStatusToast,
}: WorkbenchLayoutProps) {
  const { locale, t, toggleLocale } = useI18n();

  return (
    <div className={`sw-app sw-app--${surface}`} data-theme={hostContext?.theme ?? 'light'}>
      {/* Top Toolbar */}
      <header className="sw-topbar">
        <div className="sw-topbar-left">
          <div className="sw-brand-compact">
            <svg className="sw-logo-sm" viewBox="0 0 128 128" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id="sw-top-bg" x1="16" y1="16" x2="112" y2="112" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#3B82F6" />
                  <stop offset="55%" stopColor="#6366F1" />
                  <stop offset="100%" stopColor="#06B6D4" />
                </linearGradient>
              </defs>
              <rect x="8" y="8" width="112" height="112" rx="26" fill="url(#sw-top-bg)" />
              <path d="M36 44 C54 44, 54 64, 68 64 C80 64, 82 44, 94 44" stroke="#FFF" strokeWidth="7" strokeLinecap="round" />
              <path d="M36 84 C54 84, 54 64, 68 64 C80 64, 82 84, 94 84" stroke="#A5F3FC" strokeWidth="7" strokeLinecap="round" />
              <circle cx="36" cy="44" r="8" fill="#FFF" />
              <circle cx="36" cy="84" r="8" fill="#CFFAFE" />
              <circle cx="66" cy="64" r="10" fill="#FFF" />
              <circle cx="94" cy="44" r="8" fill="#FFF" />
              <circle cx="94" cy="84" r="8" fill="#CFFAFE" />
            </svg>
            <span className="sw-brand-name">SkillWeave</span>
            <span className="sw-surface-tag">
              {surface === 'aux_pane'
                ? t.surfaceSidePane
                : surface === 'global'
                  ? t.surfaceFullView
                  : t.surfacePreview}
            </span>
            <button
              type="button"
              className="sw-lang-btn"
              onClick={toggleLocale}
              title={t.langSwitchTitle}
              aria-label={t.langSwitchTitle}
            >
              <span className={locale === 'zh-CN' ? 'is-active' : ''}>中</span>
              <span className="sw-lang-sep">/</span>
              <span className={locale === 'en' ? 'is-active' : ''}>EN</span>
            </button>
          </div>

          <input
            type="search"
            className="sw-search-input"
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="sw-topbar-right">
          {graph && (
            <>
              <span
                className="sw-stat-pill"
                title={`~${graph.health.totalPromptTokens} ${t.tokensUnit}`}
              >
                ~{formatTokenCount(graph.health.totalPromptTokens)} {t.promptTokSuffix}
              </span>
              <button
                type="button"
                className={`sw-stat-pill sw-stat-pill--btn ${
                  graph.health.totalIssues > 0 ? 'sw-stat-pill--warn' : 'sw-stat-pill--ok'
                } ${filterMode === 'alerts' ? 'is-active' : ''}`}
                onClick={() => setFilterMode((m) => (m === 'alerts' ? 'all' : 'alerts'))}
              >
                {graph.health.missingSkills > 0
                  ? `${graph.health.missingSkills} ${t.missingShort} · ${graph.health.totalIssues} ${t.alertsShort}`
                  : graph.health.totalIssues > 0
                    ? `${graph.health.totalIssues} ${t.alertsShort}`
                    : t.healthy}
              </button>
            </>
          )}

          <div className="sw-segmented" role="group">
            <button
              type="button"
              className={`sw-seg-btn ${viewMode === 'graph' ? 'is-active' : ''}`}
              onClick={() => setViewMode('graph')}
            >
              {t.viewGraph}
            </button>
            <button
              type="button"
              className={`sw-seg-btn ${viewMode === 'list' ? 'is-active' : ''}`}
              onClick={() => setViewMode('list')}
            >
              {t.viewList}
            </button>
          </div>

          <button
            type="button"
            className={`sw-btn sw-btn--sm ${studioPanel === 'weave' ? 'sw-btn--primary' : ''}`}
            disabled={!graph}
            onClick={() => setStudioPanel((p) => (p === 'weave' ? 'none' : 'weave'))}
          >
            {t.btnWeave}
            {graph?.overlay?.weaveTemplates.length ? ` (${graph.overlay.weaveTemplates.length})` : ''}
          </button>

          <button
            type="button"
            className={`sw-btn sw-btn--sm ${studioPanel === 'vault' ? 'sw-btn--primary' : ''}`}
            disabled={!graph}
            onClick={() => setStudioPanel((p) => (p === 'vault' ? 'none' : 'vault'))}
          >
            {t.btnVault}
          </button>

          <button
            type="button"
            className="sw-btn sw-btn--sm"
            disabled={scanLoading}
            onClick={() => void onLoadGraph(true)}
          >
            {scanLoading ? t.btnScanning : t.btnRefresh}
          </button>
        </div>
      </header>

      {/* Compact Pane Switcher (visible on narrow aux_pane widths < 900px) */}
      <nav className="sw-mobile-nav">
        <button
          type="button"
          className={`sw-mobile-tab ${mobilePane === 'tree' ? 'is-active' : ''}`}
          onClick={() => setMobilePane('tree')}
        >
          {t.mobileSkills} ({graph ? graph.nodes.filter((n) => n.role !== 'ghost-missing').length : 0})
        </button>
        <button
          type="button"
          className={`sw-mobile-tab ${mobilePane === 'canvas' ? 'is-active' : ''}`}
          onClick={() => setMobilePane('canvas')}
        >
          {viewMode === 'graph' ? t.viewGraph : t.viewList}
        </button>
        <button
          type="button"
          className={`sw-mobile-tab ${mobilePane === 'inspector' ? 'is-active' : ''}`}
          onClick={() => setMobilePane('inspector')}
        >
          {t.mobileInspectRun}
        </button>
      </nav>

      {/* Main Content */}
      {scanError ? (
        <div className="sw-center-status">
          <div className="sw-alert sw-alert--err">
            <strong>{t.scanErrorPrefix}</strong> {scanError}
          </div>
          <button type="button" className="sw-btn sw-btn--primary" onClick={() => void onLoadGraph(true)}>
            {t.retryScan}
          </button>
        </div>
      ) : !graph ? (
        <div className="sw-center-status">
          <p className="sw-muted">{t.scanningStatus}</p>
        </div>
      ) : (
        <div className={`sw-workbench sw-mobile-pane--${mobilePane}`}>
          <div className="sw-col sw-col--tree">
            <SkillTree
              graph={graph}
              searchQuery={searchQuery}
              filterMode={filterMode}
              onFilterModeChange={setFilterMode}
              selectedPackId={selectedPackId}
              selectedSkillId={selectedSkillId}
              onSelectPack={(packId) => setSelectedPackId(packId)}
              onSelectSkill={onSelectSkill}
            />
          </div>

          <div className="sw-col sw-col--canvas">
            <GraphCanvas
              graph={graph}
              viewMode={viewMode}
              searchQuery={searchQuery}
              filterMode={filterMode}
              selectedPackId={selectedPackId}
              selectedSkillId={selectedSkillId}
              onSelectSkill={onSelectSkill}
              onOpenAsset={onOpenInternalAsset}
            />
          </div>

          <aside className="sw-col sw-col--inspector">
            <div className="sw-inspector-head">
              <div className="sw-inspector-title-row">
                <h2 className="sw-inspector-title" title={selectedNode?.name ?? ''}>
                  {selectedNode?.name ?? t.tabDetails}
                </h2>
                {selectedNode && selectedNode.role !== 'ghost-missing' && (
                  <button
                    type="button"
                    className="sw-btn sw-btn--xs sw-btn--primary"
                    onClick={() => setInspectorTab('run')}
                  >
                    {t.btnLaunch}
                  </button>
                )}
              </div>

              <div className="sw-tab-bar" role="tablist">
                {(
                  [
                    ['details', t.tabDetails],
                    [
                      'structure',
                      `${t.tabStructure}${
                        selectedNode
                          ? ` (${
                              selectedNode.stages.length +
                              selectedNode.assets.references.length +
                              selectedNode.assets.scripts.length
                            })`
                          : ''
                      }`,
                    ],
                    ['run', `${t.tabRun}${selectedNode?.parameters.length ? ` (${selectedNode.parameters.length})` : ''}`],
                    ['edit', `${t.tabEdit}${graph.pendingProposals?.length ? ` (${graph.pendingProposals.length})` : ''}`],
                  ] as Array<[InspectorTab, string]>
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={inspectorTab === tab}
                    className={`sw-tab-btn ${inspectorTab === tab ? 'is-active' : ''}`}
                    onClick={() => setInspectorTab(tab)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sw-inspector-scroll">
              {inspectorTab === 'run' ? (
                <PipelineRunner
                  app={app}
                  graph={graph}
                  node={selectedNode}
                  surface={surface}
                  hostCapabilities={hostCapabilities}
                  onGraphUpdated={onGraphUpdated}
                  onStatusToast={onStatusToast}
                />
              ) : inspectorTab === 'edit' ? (
                <OverlayEditorPanel
                  app={app}
                  graph={graph}
                  node={selectedNode}
                  onGraphUpdated={onGraphUpdated}
                  onStatusToast={onStatusToast}
                />
              ) : (
                <Inspector
                  graph={graph}
                  node={selectedNode}
                  detail={detail}
                  detailLoading={detailLoading}
                  detailError={detailError}
                  activeTab={inspectorTab}
                  surface={surface}
                  onSelectSkill={onSelectSkill}
                  onOpenFile={(uri, path) => void onOpenFile(uri, path)}
                />
              )}
            </div>
          </aside>
        </div>
      )}

      {graph && studioPanel !== 'none' && (
        <StudioModal
          mode={studioPanel}
          app={app}
          graph={graph}
          hostCapabilities={hostCapabilities}
          onClose={() => setStudioPanel('none')}
          onGraphUpdated={onGraphUpdated}
          onStatusToast={onStatusToast}
        />
      )}

      {toast && (
        <div className="sw-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <SkillWeaveWorkbench />
    </StrictMode>,
  );
}
