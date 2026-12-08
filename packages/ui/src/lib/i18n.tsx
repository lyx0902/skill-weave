import { createContext, useContext, type ReactNode } from 'react';
import type { SkillRole } from '../types.js';

export type Locale = 'zh-CN' | 'en';

export interface I18nMessages {
  // Surface & Topbar
  surfaceSidePane: string;
  surfaceFullView: string;
  surfacePreview: string;
  langSwitchTitle: string;
  searchPlaceholder: string;
  promptTokSuffix: string;
  missingShort: string;
  alertsShort: string;
  healthy: string;
  viewGraph: string;
  viewList: string;
  btnWeave: string;
  btnVault: string;
  btnRefresh: string;
  btnScanning: string;
  mobileSkills: string;
  mobileInspectRun: string;
  scanErrorPrefix: string;
  retryScan: string;
  scanningStatus: string;

  // Inspector header tabs
  btnLaunch: string;
  tabDetails: string;
  tabStructure: string;
  tabRun: string;
  tabEdit: string;

  // SkillTree
  filterAll: string;
  filterPipelines: string;
  filterWorkspace: string;
  filterAlerts: string;
  groupPipelinesRouters: string;
  groupSharedUtilities: string;
  groupAtomicSkills: string;
  groupMissingDeps: string;
  noSkillsMatch: string;
  resetFilter: string;
  missTag: string;

  // GraphCanvas
  listViewTitle: string;
  colSkill: string;
  colRole: string;
  colPack: string;
  colTokens: string;
  colStagesParams: string;
  packOverview: string;
  nodesUnit: string;
  edgesUnit: string;
  toggleSubPipelines: string;
  toggleShared: string;
  toggleArtifacts: string;
  btnFit: string;
  canvasEmpty: string;
  legendSeq: string;
  legendBranch: string;
  legendData: string;
  legendRoute: string;
  missingSkillLabel: string;
  deprecatedLabel: string;
  stgShort: string;

  // Inspector
  selectSkillToInspect: string;
  workflowSteps: string;
  outputPrefix: string;
  referencedInternalRoutes: string;
  missingBadge: string;
  btnOpen: string;
  btnCopyPath: string;
  bundledLocalAssets: string;
  noBundledAssets: string;
  deprecatedSkillTitle: string;
  supersededByPrefix: string;
  considerAlternative: string;
  missingSkillDepTitle: string;
  referencedByPrefix: string;
  notInstalledLocally: string;
  noDescription: string;
  openSkillMd: string;
  copySkillMdPath: string;
  hideSource: string;
  loading: string;
  previewMarkdown: string;
  tokenFootprintTitle: string;
  promptInjectionPerTurn: string;
  fullSkillMdBody: string;
  tokensUnit: string;
  compatibilityLabel: string;
  artifactContractsTitle: string;
  inputsLabel: string;
  outputsLabel: string;
  connectionsTitle: string;
  upstreamLabel: string;
  downstreamLabel: string;
  healthDiagnosticsTitle: string;
  markdownPreviewTitle: string;
  truncatedTag: string;

  // PipelineRunner
  selectSkillToRun: string;
  cannotLaunchMissing: string;
  runPresetsTitle: string;
  btnCancel: string;
  btnAddPreset: string;
  presetPlaceholder: string;
  btnSave: string;
  subgraphResumeTitle: string;
  btnResumeFrom: string;
  fullPipelineOption: string;
  resumeLocallyFrom: string;
  blastRadiusLabel: string;
  affectedLabel: string;
  upstreamLockedLabel: string;
  taskTargetLabel: string;
  taskPlaceholder: string;
  entryStageLabel: string;
  startFromBeginning: string;
  preconditionArtifacts: string;
  parametersTitle: string;
  unsetOption: string;
  stageGatedTitle: string;
  stageGatedDesc: string;
  launchPreviewLabel: string;
  editedTag: string;
  btnReset: string;
  fixValidationErr: string;
  btnRunCurrent: string;
  btnSending: string;
  btnRunNew: string;
  btnStarting: string;
  btnAttachContext: string;
  btnAttaching: string;
  btnCopyPrompt: string;
  btnCopySlash: string;
  globalNoChatHint: string;

  // Overlay Editor & Weave/Vault Studio
  selectSkillToEdit: string;
  invariantRejected: string;
  packAssignmentTitle: string;
  packInputPlaceholder: string;
  btnSavePack: string;
  btnHideSkill: string;
  addTypedEdgeTitle: string;
  targetSkillLabel: string;
  selectTargetSkill: string;
  edgeLabelPlaceholder: string;
  btnValidateAddEdge: string;
  outgoingEdgesTitle: string;
  btnRemove: string;
  overlayHistoryTitle: string;
  opsUnit: string;
  btnUndoLast: string;
  btnResetAuto: string;

  weaveModalTitle: string;
  vaultModalTitle: string;
  btnClose: string;
  composeWeaveTitle: string;
  weaveNamePlaceholder: string;
  weaveDescPlaceholder: string;
  addSkillAnyPack: string;
  btnAddStep: string;
  artifactPlaceholder: string;
  parallelGroupPlaceholder: string;
  instructionsPlaceholder: string;
  humanCheckpointLabel: string;
  btnSaveWeave: string;
  btnUpdateWeave: string;
  btnCancelEdit: string;
  editingWeaveBanner: string;
  savedWeavesTitle: string;
  weaveTaskPlaceholder: string;
  noWeavesSaved: string;
  btnDetails: string;
  btnBackToList: string;
  btnLoadEdit: string;
  btnDelete: string;
  btnRunInChat: string;
  btnNewSession: string;
  weaveDetailStepsTitle: string;
  weaveArtifactLabel: string;
  weaveNoArtifact: string;
  weaveGuidanceLabel: string;
  weaveCheckpointBadge: string;
  weaveParallelBadge: string;
  weaveStepsUnit: string;
  weaveArtifactsUnit: string;
  weaveCheckpointsUnit: string;
  weaveAllReady: string;
  weaveMissingSkillsWarn: string;
  weaveVaultedNote: string;
  weaveSkillReady: string;
  weaveSkillMissing: string;
  weaveNoDescription: string;
  weaveUpdatedLabel: string;

  vaultTabSlim: string;
  vaultTabManifest: string;
  vaultTabAi: string;
  slimSectionTitle: string;
  allInstalledPacks: string;
  keepWorkflowsLabel: string;
  projectedSavingsTitle: string;
  skillsExposedUnit: string;
  hiddenL2Hint: string;
  btnApplySlim: string;
  btnRestoreFull: string;
  btnVaultIsolate: string;
  btnVaultRestore: string;
  vaultIsolatedHint: string;
  btnExportRouter: string;
  aersRouterTitle: string;
  btnCopySkillMd: string;
  btnCopyCatalog: string;

  pendingProposalsTitle: string;
  btnApprove: string;
  btnReject: string;
  vaultTag: string;

  manifestSectionTitle: string;
  btnExportPackJson: string;
  manifestPlaceholder: string;
  btnCopyJson: string;
  btnImportOverlay: string;

  aiSectionTitle: string;
  btnGeneratePrompt: string;
  btnSendPromptChat: string;
  aiResponsePlaceholder: string;
  btnValidateCommitAi: string;
}

const EN_MESSAGES: I18nMessages = {
  surfaceSidePane: 'Side Pane',
  surfaceFullView: 'Full View',
  surfacePreview: 'Preview',
  langSwitchTitle: 'Switch interface language (简体中文 / English)',
  searchPlaceholder: 'Search skills, packs, triggers…',
  promptTokSuffix: 'prompt tok',
  missingShort: 'missing',
  alertsShort: 'alerts',
  healthy: 'Healthy',
  viewGraph: 'Graph',
  viewList: 'List',
  btnWeave: 'Weave',
  btnVault: 'Vault',
  btnRefresh: 'Refresh',
  btnScanning: 'Scanning…',
  mobileSkills: 'Skills',
  mobileInspectRun: 'Inspect & Run',
  scanErrorPrefix: 'Scan error:',
  retryScan: 'Retry Scan',
  scanningStatus: 'Scanning local Skill packs and compiling dependency graph…',

  btnLaunch: 'Launch',
  tabDetails: 'Details',
  tabStructure: 'Structure',
  tabRun: 'Run',
  tabEdit: 'Edit',

  filterAll: 'All',
  filterPipelines: 'Pipelines',
  filterWorkspace: 'Workspace',
  filterAlerts: 'Alerts',
  groupPipelinesRouters: 'Pipelines & Routers',
  groupSharedUtilities: 'Shared Utilities',
  groupAtomicSkills: 'Atomic Skills',
  groupMissingDeps: 'Missing Dependencies',
  noSkillsMatch: 'No skills match the current filter.',
  resetFilter: 'Reset Filter',
  missTag: 'miss',

  listViewTitle: 'List View',
  colSkill: 'Skill',
  colRole: 'Role',
  colPack: 'Pack',
  colTokens: 'Tokens (Prompt / Body)',
  colStagesParams: 'Stages / Params',
  packOverview: 'Pack Overview',
  nodesUnit: 'nodes',
  edgesUnit: 'edges',
  toggleSubPipelines: 'Sub-Pipelines',
  toggleShared: 'Shared',
  toggleArtifacts: 'Artifacts',
  btnFit: 'Fit',
  canvasEmpty: 'Select a Skill or Pack to visualize its topology.',
  legendSeq: 'Sequence',
  legendBranch: 'Branch',
  legendData: 'Artifact',
  legendRoute: 'Route',
  missingSkillLabel: 'Missing Skill',
  deprecatedLabel: 'Deprecated',
  stgShort: 'stg',

  selectSkillToInspect: 'Select a Skill from the tree or canvas to inspect details.',
  workflowSteps: 'Workflow Steps',
  outputPrefix: 'Output:',
  referencedInternalRoutes: 'Referenced Internal Routes',
  missingBadge: 'Missing',
  btnOpen: 'Open',
  btnCopyPath: 'Copy Path',
  bundledLocalAssets: 'Bundled Local Assets',
  noBundledAssets: 'No bundled references, scripts, templates, or data files found.',
  deprecatedSkillTitle: 'Deprecated Skill',
  supersededByPrefix: 'superseded by',
  considerAlternative: 'consider using an active alternative.',
  missingSkillDepTitle: 'Missing Skill Dependency',
  referencedByPrefix: 'referenced by',
  notInstalledLocally: 'not installed locally.',
  noDescription: 'No description declared in frontmatter.',
  openSkillMd: 'Open SKILL.md',
  copySkillMdPath: 'Copy SKILL.md Path',
  hideSource: 'Hide Source',
  loading: 'Loading…',
  previewMarkdown: 'Preview Markdown',
  tokenFootprintTitle: 'Context Token Footprint',
  promptInjectionPerTurn: 'Prompt injection / turn',
  fullSkillMdBody: 'Full SKILL.md body',
  tokensUnit: 'tokens',
  compatibilityLabel: 'Compatibility',
  artifactContractsTitle: 'Artifact Contracts',
  inputsLabel: 'Inputs:',
  outputsLabel: 'Outputs:',
  connectionsTitle: 'Connections',
  upstreamLabel: 'Upstream:',
  downstreamLabel: 'Downstream:',
  healthDiagnosticsTitle: 'Health Diagnostics',
  markdownPreviewTitle: 'SKILL.md Preview',
  truncatedTag: '(truncated)',

  selectSkillToRun: 'Select a Skill to configure parameters and launch.',
  cannotLaunchMissing: 'Cannot launch missing skill:',
  runPresetsTitle: 'Run Presets',
  btnCancel: 'Cancel',
  btnAddPreset: '+ Save Preset',
  presetPlaceholder: 'e.g. NeurIPS Strict Mode',
  btnSave: 'Save',
  subgraphResumeTitle: 'Subgraph-Local Resume (GraSP)',
  btnResumeFrom: 'Resume',
  fullPipelineOption: 'Full pipeline (no subgraph cut)',
  resumeLocallyFrom: 'Resume locally from',
  blastRadiusLabel: 'Blast radius:',
  affectedLabel: 'affected',
  upstreamLockedLabel: 'upstream locked',
  taskTargetLabel: 'Task / Target',
  taskPlaceholder: 'Topic, file path, or goal…',
  entryStageLabel: 'Entry / Resume Stage',
  startFromBeginning: 'Start from beginning',
  preconditionArtifacts: 'Precondition artifacts:',
  parametersTitle: 'Parameters',
  unsetOption: '(unset)',
  stageGatedTitle: 'Stage-gated execution plan',
  stageGatedDesc: 'progressive sub-skill & artifact checkpoints',
  launchPreviewLabel: 'Launch Preview',
  editedTag: '(edited)',
  btnReset: 'Reset',
  fixValidationErr: 'Fix parameter validation errors before launching.',
  btnRunCurrent: 'Run in Current Chat',
  btnSending: 'Sending…',
  btnRunNew: 'Run in New Session',
  btnStarting: 'Starting…',
  btnAttachContext: 'Attach to Input',
  btnAttaching: 'Attaching…',
  btnCopyPrompt: 'Copy Launch Prompt',
  btnCopySlash: 'Copy Slash Cmd',
  globalNoChatHint: 'Full-page sidebar view has no active chat session. Open SkillWeave from the right + side pane to run directly in chat.',

  selectSkillToEdit: 'Select a Skill to edit its pack membership or typed edges.',
  invariantRejected: 'Invariant Check Rejected:',
  packAssignmentTitle: 'Pack Assignment (Zero-Invasive Overlay)',
  packInputPlaceholder: 'Existing or new pack name…',
  btnSavePack: 'Save Pack',
  btnHideSkill: 'Hide Skill',
  addTypedEdgeTitle: 'Add Typed Edge (Acyclicity & Conflict Checked)',
  targetSkillLabel: 'Target Skill (from',
  selectTargetSkill: 'Select target skill…',
  edgeLabelPlaceholder: 'Label (optional)',
  btnValidateAddEdge: 'Validate & Add Edge',
  outgoingEdgesTitle: 'Outgoing Edges',
  btnRemove: 'Remove',
  overlayHistoryTitle: 'Overlay History',
  opsUnit: 'ops',
  btnUndoLast: 'Undo Last',
  btnResetAuto: 'Reset Auto',

  weaveModalTitle: 'Weave Studio · Custom Meta-Pipeline Composer',
  vaultModalTitle: 'Vault & Ecosystem Tools · Slimming / Manifest / AI Assist',
  btnClose: 'Close',
  composeWeaveTitle: 'Compose New Cross-Pack Weave DAG',
  weaveNamePlaceholder: 'Template name (e.g. Paper to Landing Page)',
  weaveDescPlaceholder: 'Short description (optional)',
  addSkillAnyPack: 'Add a skill from any pack…',
  btnAddStep: '+ Step',
  artifactPlaceholder: 'Output artifact (e.g. REPORT.md)',
  parallelGroupPlaceholder: 'Parallel group (optional)',
  instructionsPlaceholder: 'Step guidance / instructions (optional)…',
  humanCheckpointLabel: 'Pause for human checkpoint after this step',
  btnSaveWeave: 'Save Weave Template',
  btnUpdateWeave: 'Update Weave Template',
  btnCancelEdit: 'Cancel Edit',
  editingWeaveBanner: 'Editing template:',
  savedWeavesTitle: 'Saved Weave Templates',
  weaveTaskPlaceholder: 'Optional task input for launch…',
  noWeavesSaved: 'No custom Weave templates saved yet.',
  btnDetails: 'Details',
  btnBackToList: '← Back to Templates',
  btnLoadEdit: 'Edit',
  btnDelete: 'Delete',
  btnRunInChat: 'Run in Chat',
  btnNewSession: 'New Session',
  weaveDetailStepsTitle: 'Workflow Steps & Artifact Handoffs',
  weaveArtifactLabel: 'Output Artifact',
  weaveNoArtifact: 'No artifact specified',
  weaveGuidanceLabel: 'Guidance',
  weaveCheckpointBadge: 'Human Checkpoint',
  weaveParallelBadge: 'Parallel',
  weaveStepsUnit: 'steps',
  weaveArtifactsUnit: 'artifacts',
  weaveCheckpointsUnit: 'checkpoints',
  weaveAllReady: 'All skills ready',
  weaveMissingSkillsWarn: 'missing',
  weaveVaultedNote: 'vaulted',
  weaveSkillReady: 'Ready',
  weaveSkillMissing: 'Missing',
  weaveNoDescription: 'No description provided.',
  weaveUpdatedLabel: 'Updated',

  vaultTabSlim: 'Context Slimmer (Vault)',
  vaultTabManifest: 'Manifest (skill-pack.json)',
  vaultTabAi: 'AI Clustering Assist',
  slimSectionTitle: 'Dual-Mode Context Slimming & AERS Root Router',
  allInstalledPacks: 'All Installed Packs',
  keepWorkflowsLabel: 'Also keep L1 Workflows exposed (unchecked = L0 Macro-Pipelines & Routers only)',
  projectedSavingsTitle: 'Projected Token Savings:',
  skillsExposedUnit: 'skills exposed',
  hiddenL2Hint: 'Hidden L2 skills stay accessible via search_skill_graph & load_skill_body.',
  btnApplySlim: 'Workspace Soft Filter (.agents/skills.json)',
  btnRestoreFull: 'Restore Workspace skills.json',
  btnVaultIsolate: 'Hard Vault Isolate (Cross-Harness)',
  btnVaultRestore: 'Restore Vaulted Skills',
  vaultIsolatedHint: 'Physically moves hidden global L2 skills into SkillWeave Vault so Antigravity, Claude Code, Codex & Cursor stop injecting them on turn 1. Agents still read them on demand via load_skill_body.',
  btnExportRouter: 'Export AERS Root Router',
  aersRouterTitle: 'AERS Root Router SKILL.md',
  btnCopySkillMd: 'Copy SKILL.md',
  btnCopyCatalog: 'Copy catalog/skills.json',

  pendingProposalsTitle: 'Pending Agent Edge Proposals',
  btnApprove: 'Approve',
  btnReject: 'Reject',
  vaultTag: 'VAULT',

  manifestSectionTitle: 'Shareable skill-pack.json Import / Export',
  btnExportPackJson: 'Export Pack JSON',
  manifestPlaceholder: 'Exported skill-pack.json appears here, or paste one to import…',
  btnCopyJson: 'Copy JSON',
  btnImportOverlay: 'Import into Overlay',

  aiSectionTitle: 'On-Demand AI Semantic Clustering (Standalone Skills)',
  btnGeneratePrompt: '1. Generate Prompt',
  btnSendPromptChat: 'Send Prompt to Chat',
  aiResponsePlaceholder: '2. Paste the LLM returned JSON proposal here (validated for cycles & conflicts before commit)…',
  btnValidateCommitAi: 'Validate & Commit AI Proposals',
};

const ZH_MESSAGES: I18nMessages = {
  surfaceSidePane: '侧边栏',
  surfaceFullView: '全屏视图',
  surfacePreview: '预览模式',
  langSwitchTitle: '切换界面语言（简体中文 / English）',
  searchPlaceholder: '搜索 Skill、套件或触发词…',
  promptTokSuffix: '首轮 tok',
  missingShort: '缺失',
  alertsShort: '告警',
  healthy: '健康',
  viewGraph: '图谱',
  viewList: '列表',
  btnWeave: '编织',
  btnVault: '瘦身库',
  btnRefresh: '刷新',
  btnScanning: '扫描中…',
  mobileSkills: '技能树',
  mobileInspectRun: '详情与运行',
  scanErrorPrefix: '扫描失败：',
  retryScan: '重新扫描',
  scanningStatus: '正在扫描本地 Skill 套件并编译依赖图谱…',

  btnLaunch: '去运行',
  tabDetails: '详情',
  tabStructure: '内部结构',
  tabRun: '运行',
  tabEdit: '编辑',

  filterAll: '全部',
  filterPipelines: '流水线',
  filterWorkspace: '工作区',
  filterAlerts: '告警',
  groupPipelinesRouters: '流水线与路由器',
  groupSharedUtilities: '共享工具',
  groupAtomicSkills: '原子技能',
  groupMissingDeps: '缺失依赖',
  noSkillsMatch: '没有符合当前筛选条件的 Skill。',
  resetFilter: '重置筛选',
  missTag: '缺',

  listViewTitle: '列表视图',
  colSkill: 'Skill 名称',
  colRole: '角色',
  colPack: '所属套件',
  colTokens: 'Token（首轮 / 正文）',
  colStagesParams: '阶段 / 参数',
  packOverview: '套件总览',
  nodesUnit: '节点',
  edgesUnit: '连线',
  toggleSubPipelines: '展开子链',
  toggleShared: '共享节点',
  toggleArtifacts: '产物边',
  btnFit: '居中适配',
  canvasEmpty: '请在左侧选择一个 Skill 或套件查看拓扑图。',
  legendSeq: '顺序',
  legendBranch: '分支',
  legendData: '产物',
  legendRoute: '路由',
  missingSkillLabel: '缺失依赖',
  deprecatedLabel: '已弃用',
  stgShort: '阶段',

  selectSkillToInspect: '在左侧树或画布中点击任意 Skill 查看详情。',
  workflowSteps: '工作流步骤',
  outputPrefix: '产物：',
  referencedInternalRoutes: '引用的内部路由文档',
  missingBadge: '缺失',
  btnOpen: '打开',
  btnCopyPath: '复制路径',
  bundledLocalAssets: '内置本地资产',
  noBundledAssets: '未检测到内置 references、scripts、templates 或 data 文件。',
  deprecatedSkillTitle: '已弃用 Skill',
  supersededByPrefix: '已被替代为',
  considerAlternative: '建议改用新版或活跃替代项。',
  missingSkillDepTitle: '缺失的 Skill 依赖',
  referencedByPrefix: '被以下 Skill 引用：',
  notInstalledLocally: '但本机尚未安装。',
  noDescription: 'Frontmatter 中未声明描述。',
  openSkillMd: '打开 SKILL.md',
  copySkillMdPath: '复制 SKILL.md 路径',
  hideSource: '收起源码',
  loading: '加载中…',
  previewMarkdown: '预览源码',
  tokenFootprintTitle: '上下文 Token 成本画像',
  promptInjectionPerTurn: '每轮系统提示词注入',
  fullSkillMdBody: '完整 SKILL.md 正文',
  tokensUnit: 'tokens',
  compatibilityLabel: '环境前提',
  artifactContractsTitle: '产物交接契约',
  inputsLabel: '输入：',
  outputsLabel: '输出：',
  connectionsTitle: '上下游连接',
  upstreamLabel: '上游调用方：',
  downstreamLabel: '下游依赖/子步骤：',
  healthDiagnosticsTitle: '健康体检诊断',
  markdownPreviewTitle: 'SKILL.md 源码预览',
  truncatedTag: '（已截断）',

  selectSkillToRun: '请选择一个 Skill 以配置参数并启动执行。',
  cannotLaunchMissing: '无法启动缺失的 Skill：',
  runPresetsTitle: '参数预设模板',
  btnCancel: '取消',
  btnAddPreset: '+ 保存预设',
  presetPlaceholder: '例如：NeurIPS 严格模式',
  btnSave: '保存',
  subgraphResumeTitle: '子图局部续跑（GraSP）',
  btnResumeFrom: '局部续跑',
  fullPipelineOption: '完整流水线（不做子图截断）',
  resumeLocallyFrom: '仅从该节点局部续跑',
  blastRadiusLabel: '影响半径：',
  affectedLabel: '个受影响节点',
  upstreamLockedLabel: '个已完成上游已锁定',
  taskTargetLabel: '任务主题 / 目标参数',
  taskPlaceholder: '输入研究方向、文件路径或目标…',
  entryStageLabel: '切入 / 断点续跑阶段',
  startFromBeginning: '从头完整运行',
  preconditionArtifacts: '前置产物契约：',
  parametersTitle: '运行参数',
  unsetOption: '（未设置）',
  stageGatedTitle: '阶段门控执行计划',
  stageGatedDesc: '按阶段渐进加载 1～2 个子 Skill 并校验产物契约',
  launchPreviewLabel: '启动指令预览',
  editedTag: '（已手工修改）',
  btnReset: '恢复生成',
  fixValidationErr: '请先修正上方参数校验错误再启动。',
  btnRunCurrent: '在当前对话运行',
  btnSending: '发送中…',
  btnRunNew: '在新后台会话运行',
  btnStarting: '创建中…',
  btnAttachContext: '附加到输入框',
  btnAttaching: '附加中…',
  btnCopyPrompt: '复制启动提示词',
  btnCopySlash: '复制斜杠命令',
  globalNoChatHint: '全屏侧栏页没有关联当前对话；请从对话右侧 + 菜单打开 SkillWeave 以一键直接运行。',

  selectSkillToEdit: '选择一个 Skill 以编辑其套件归属或手动补充类型化边。',
  invariantRejected: '不变量校验未通过：',
  packAssignmentTitle: '套件归属覆写（零侵入存入 Overlay）',
  packInputPlaceholder: '输入已有或新建的 Pack 名称…',
  btnSavePack: '保存归属',
  btnHideSkill: '隐藏此 Skill',
  addTypedEdgeTitle: '新增类型化边（自动执行无环与非矛盾校验）',
  targetSkillLabel: '目标 Skill（起点：',
  selectTargetSkill: '选择目标 Skill…',
  edgeLabelPlaceholder: '边标签说明（可选）',
  btnValidateAddEdge: '校验并添加边',
  outgoingEdgesTitle: '当前出边列表',
  btnRemove: '移除',
  overlayHistoryTitle: '覆写操作日志',
  opsUnit: '条记录',
  btnUndoLast: '撤销上一步',
  btnResetAuto: '重置为自动推断',

  weaveModalTitle: 'Weave 编排工作台 · 跨套件自定义 DAG 模板',
  vaultModalTitle: 'Vault 生态工具 · 上下文瘦身 / 清单共享 / AI 辅助',
  btnClose: '关闭',
  composeWeaveTitle: '编织新的跨套件 Weave DAG 模板',
  weaveNamePlaceholder: '模板名称（如：论文到宣传页全流程）',
  weaveDescPlaceholder: '简短说明（可选）',
  addSkillAnyPack: '从任意套件挑选一个 Skill…',
  btnAddStep: '+ 加入步骤',
  artifactPlaceholder: '预期输出产物（如 REPORT.md）',
  parallelGroupPlaceholder: '并行分组名（可选）',
  instructionsPlaceholder: '步骤执行指引（可选）…',
  humanCheckpointLabel: '此步骤完成后暂停等待人工检查点',
  btnSaveWeave: '保存 Weave 模板',
  btnUpdateWeave: '更新 Weave 模板',
  btnCancelEdit: '取消编辑',
  editingWeaveBanner: '正在编辑模板：',
  savedWeavesTitle: '已保存的 Weave 模板',
  weaveTaskPlaceholder: '运行时附带的任务说明（可选）…',
  noWeavesSaved: '尚未保存自定义 Weave 模板。',
  btnDetails: '详情',
  btnBackToList: '← 返回模板列表',
  btnLoadEdit: '载入编辑',
  btnDelete: '删除',
  btnRunInChat: '当前对话运行',
  btnNewSession: '新后台会话',
  weaveDetailStepsTitle: '工作流步骤与产物交接',
  weaveArtifactLabel: '预期产物',
  weaveNoArtifact: '未指定产物',
  weaveGuidanceLabel: '执行指引',
  weaveCheckpointBadge: '人工检查点',
  weaveParallelBadge: '并行组',
  weaveStepsUnit: '步',
  weaveArtifactsUnit: '个产物',
  weaveCheckpointsUnit: '个检查点',
  weaveAllReady: '全部 Skill 就绪',
  weaveMissingSkillsWarn: '个缺失',
  weaveVaultedNote: '个已隔离',
  weaveSkillReady: '已就绪',
  weaveSkillMissing: '缺失',
  weaveNoDescription: '暂无工作流描述。',
  weaveUpdatedLabel: '更新于',

  vaultTabSlim: '上下文瘦身（Vault）',
  vaultTabManifest: '清单导入导出（skill-pack.json）',
  vaultTabAi: 'AI 语义聚类辅助',
  slimSectionTitle: '双模式上下文瘦身 & AERS 根路由导出',
  allInstalledPacks: '全部已安装套件',
  keepWorkflowsLabel: '同时保留 L1 工作流暴露（不勾选则仅保留 L0 主流水线与路由器）',
  projectedSavingsTitle: '预计首轮 Token 节省：',
  skillsExposedUnit: '个 Skill 暴露',
  hiddenL2Hint: '隔离后的 L2 子 Skill 仍可通过 search_skill_graph 与 load_skill_body 按需拉取正文。',
  btnApplySlim: '工作区软过滤（.agents/skills.json）',
  btnRestoreFull: '还原工作区 skills.json',
  btnVaultIsolate: '物理 Vault 硬隔离（推荐 · 全平台真生效）',
  btnVaultRestore: '一键还原已隔离 Skill',
  vaultIsolatedHint: '将隐藏的全局 L2 原子 Skill 安全移入 SkillWeave 托管保险库，使 Antigravity / Claude Code / Codex / Cursor 彻底不再注入首轮上下文，同时支持一键 100% 原位恢复。',
  btnExportRouter: '导出 AERS 风格根路由',
  aersRouterTitle: 'AERS 根路由 SKILL.md 预览',
  btnCopySkillMd: '复制 SKILL.md',
  btnCopyCatalog: '复制 catalog/skills.json',

  pendingProposalsTitle: '待审批的 Agent 边提案',
  btnApprove: '批准入图',
  btnReject: '驳回',
  vaultTag: '已隔离',

  manifestSectionTitle: '可分享的 skill-pack.json 清单导入 / 导出',
  btnExportPackJson: '导出套件 JSON',
  manifestPlaceholder: '点击上方导出当前套件 JSON，或在此粘贴团队分享的 skill-pack.json 导入…',
  btnCopyJson: '复制 JSON',
  btnImportOverlay: '导入到 Overlay',

  aiSectionTitle: 'Standalone 独立技能按需 AI 语义聚类与关系提议',
  btnGeneratePrompt: '1. 生成聚类 Prompt',
  btnSendPromptChat: '发送 Prompt 到当前对话',
  aiResponsePlaceholder: '2. 将模型返回的 JSON 提议粘贴在此（入库前自动执行无环与非矛盾校验）…',
  btnValidateCommitAi: '校验并提交 AI 提议',
};

const DICTIONARIES: Record<Locale, I18nMessages> = {
  en: EN_MESSAGES,
  'zh-CN': ZH_MESSAGES,
};

export function localizedRoleLabel(role: SkillRole, locale: Locale): string {
  if (locale === 'zh-CN') {
    switch (role) {
      case 'macro-pipeline':
        return 'L0 主流水线';
      case 'workflow':
        return 'L1 工作流';
      case 'router':
        return 'L1 路由器';
      case 'shared-utility':
        return '共享工具';
      case 'atomic':
        return '原子技能';
      case 'ghost-missing':
        return '缺失依赖';
    }
  }
  switch (role) {
    case 'macro-pipeline':
      return 'L0 Pipeline';
    case 'workflow':
      return 'L1 Workflow';
    case 'router':
      return 'L1 Router';
    case 'shared-utility':
      return 'Shared';
    case 'atomic':
      return 'Atomic';
    case 'ghost-missing':
      return 'Missing';
  }
}

interface I18nContextValue {
  locale: Locale;
  t: I18nMessages;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  t: EN_MESSAGES,
  setLocale: () => {},
  toggleLocale: () => {},
});

export function I18nProvider({
  locale,
  setLocale,
  children,
}: {
  locale: Locale;
  setLocale: (next: Locale) => void;
  children: ReactNode;
}) {
  const toggleLocale = () => setLocale(locale === 'zh-CN' ? 'en' : 'zh-CN');
  return (
    <I18nContext.Provider value={{ locale, t: DICTIONARIES[locale], setLocale, toggleLocale }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
