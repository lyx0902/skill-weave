# SkillWeave 系统架构与功能详述

> 本文档面向希望全面了解 **SkillWeave** 功能边界、内部模块划分、核心算法、通信协议与安全机制的开发者与贡献者。读完本文后，你可以清楚掌握：这个插件能做什么、数据如何从本地 `SKILL.md` 流转到交互式图谱与 AI Agent、以及每一层为什么这样设计。

---

## 1. 设计目标与核心原则

当 AI 编程助手（如 Antigravity）在本地沉淀了数十乃至上千个 `SKILL.md` 时，纯文本平铺目录会带来三个系统性问题：**多级流水线层级不可见**、**缺失依赖与资产漂移难以察觉**、**全量注入提示词导致 Token 膨胀和路由准确率下降**。

SkillWeave 围绕四条架构原则解决上述问题：

1. **零侵入原文件（Non-Invasive by Design）**：对本地所有 Skill 目录严格保持**只读扫描**，绝不改动用户的原始 `SKILL.md` 与客户端核心配置；所有手动分组、增删连线、自定义 Weave 模板和参数预设全部保存在插件专属数据目录的 `overlay.json` 中。
2. **核心引擎零宿主依赖（Host-Agnostic Core）**：所有扫描、解析、抽取、聚类、体检、检索、覆写合并、运行态探测与上下文瘦身逻辑全部收敛在纯 TypeScript 包 `@skill-weave/core` 中，可同时驱动 Antigravity MCP Server、独立 CLI 与外部 Agent Harness。
3. **模型上下文极简（Context Hygiene）**：将重型图谱加载与交互操作隔离在仅前端可见的 `visibility: ["app"]` 工具中，对大模型只暴露 3 个高信噪比图谱工具，避免插件本身变成上下文负担。
4. **严格 CSP 离线单文件（Self-Contained MCP App）**：前端工作台打包为单个无外链的 `app.html`（~579 KB），零外部 CDN/网络请求，原生适配 Antigravity 严格的 Webview CSP 沙箱与浅/深色主题变量。

---

## 2. 整体分层架构与 Monorepo 地图

SkillWeave 采用 npm workspaces 管理的 4 子包分层架构，清晰分离「纯计算引擎」、「宿主传输层」、「沙箱前端」与「独立自动化 CLI」：

```mermaid
flowchart LR
    Sources["本地多源 Skill 仓库\nWorkspace / ~/.agents / Plugins / Builtin / AERS"] --> Core["@skill-weave/core\n扫描缓存 · 解析 · 6路抽取 · 角色/聚包\n健康体检 · 图检索 · Overlay · 运行态 · 瘦身"]
    Core --> Server["@skill-weave/server\ndist/server.mjs (stdio MCP Server)"]
    Core --> CLI["@skill-weave/cli\ndist/cli.mjs (独立命令行与 CI)"]
    Server <-->|"原子读写 ${PLUGIN_DATA}/overlay.json"| Store["Append-Only Overlay 持久化存储"]
    Server -->|"3 个模型可见工具\nopen_skill_hub / search_skill_graph / resolve_skill_pipeline"| Agent["Antigravity AI Agent"]
    Server <-->|"8 个 UI 私有工具\nvisibility: app"| UI["@skill-weave/ui\ndist/app.html (单文件 React MCP App)"]
    UI -->|"双入口挂载: global 全屏 + aux_pane 侧栏"| Host["Antigravity 宿主工作台"]
```

### 目录与模块职责清单

| 目录 / 子包 | 核心文件 | 职责说明 |
| :--- | :--- | :--- |
| **`packages/core/src/`** | `types.ts`、`scanner.ts`、`ast-parser.ts`、`graph-builder.ts` | 多源发现、增量指纹缓存、Markdown 结构化解析与主构图编排 |
| `packages/core/src/extractors/` | `common.ts`、`flow-chain.ts`、`stage-calls.ts`、`routing-table.ts`、`declared-deps.ts`、`path-and-ghost.ts`、`params-and-artifacts.ts` | 六路确定性信息抽取器，生成四层有类型边、参数规范与产物契约 |
| `packages/core/src/`（分析与编排） | `role-classifier.ts`、`pack-clusterer.ts`、`health-checker.ts`、`graph-query.ts`、`command-builder.ts` | 三遍角色分类、多级自动聚包、5 维健康体检、图谱检索与指令编译 |
| `packages/core/src/`（高级能力） | `overlay-merger.ts`、`state-reader.ts`、`context-slimmer.ts`、`manifest-io.ts`、`ai-assist.ts` | DAG 无环覆写合并与回放、运行态与子图续跑、上下文瘦身、包清单与 AI 聚类 |
| **`packages/server/src/`** | `index.ts`、`paths.ts`、`store.ts`、`graph-service.ts`、`tools-model.ts`、`tools-app.ts` | MCP stdio 服务端、路径安全边界、Overlay 原子持久化与 3+8 工具注册 |
| **`packages/ui/src/`** | `main.tsx`、`lib/host-bridge.ts`、`lib/i18n.tsx`、`components/{SkillTree,GraphCanvas,Inspector,PipelineRunner,WeaveEditor}.tsx` | 自适应三栏工作台、MCP App 桥接、中英双语、Dagre 画布、启动台与编排/瘦身弹窗 |
| **`packages/cli/src/`** | `index.ts` | 独立 CLI（`scan`、`search`、`graph`、`check`、`slim-preview`、`export-router`） |
| **`scripts/`** | `build.mjs`、`install.mjs`、`reload-mcp.mjs`、`bench-scan.mjs`、`eval-paired.mjs` | 一键构建、开发/正式插件安装、Antigravity MCP 热重载核验与性能/路由评测 |
| **`plugin-template/`** | `plugin.json`、`mcp_config.json`、`assets/logo.svg`、`skills/skill-weave/SKILL.md` | Antigravity 插件清单、MCP 启动配置、图标及配套指引 Skill |

---

## 3. 核心图谱编译管线（`@skill-weave/core`）

`graph-builder.ts` 将分散在本地文件系统中的 Markdown 文件，通过一条确定性、零 LLM 成本的 7 阶段管线编译为完整的 `SkillGraphSnapshot`：

```mermaid
flowchart TD
    P1["1. 多源扫描与增量缓存 (scanner.ts)"] --> P2["2. 单遍结构化解析与 Token 估算 (ast-parser.ts)"]
    P2 --> P3["3. 六路确定性抽取 (extractors/*)"]
    P3 --> P4["4. 三遍角色自动分类 (role-classifier.ts)"]
    P4 --> P5["5. 多级自动聚包 (pack-clusterer.ts)"]
    P5 --> P6["6. 5 维静态健康体检 (health-checker.ts)"]
    P6 --> P7["7. Overlay 覆写合并 (overlay-merger.ts)"]
```

### 3.1 多源扫描与双层缓存（`scanner.ts` + `ast-parser.ts`）

- **自动扫描 5 类来源**：
  1. **工作区级**：`<workspace>/.agents/skills/`（及 `skills.json`）、`.claude/skills/`、`.codex/skills/`、`.cursor/skills/`；
  2. **用户全局级**：`~/.agents/skills/`、`~/.gemini/config/skills/`、`~/.claude/skills/`、`~/.codex/skills/`、`~/.cursor/skills/`（同名按优先级自动去重）；
  3. **已安装插件级**：`~/.gemini/config/plugins/*/skills/`（自动提取插件名称作为归属依据）；
  4. **系统内建级**：`~/.gemini/antigravity/builtin/skills/`（只读）；
  5. **AERS 目录索引**：自动识别 `catalog/skills.json` 分级索引结构。
- **单遍结构化解析器**：针对百级以上 `SKILL.md` 扫描场景，默认采用手写单遍结构化 Markdown 解析器提取 YAML Frontmatter、标题大纲、代码块、表格与行内引用，跳过全量字符级 AST 构树开销（同时保留 `parseMarkdownAstWithRemark` 按需导出）；并同时估算 `promptTokens`（注入系统提示词的元数据成本）与 `bodyTokens`（完整正文体积）。
- **双层缓存机制**：
  - **文件级缓存**：以 `(filePath, mtimeMs, size)` 缓存已解析结果，未改动文件直接跳过磁盘解析；
  - **快照级指纹缓存**：对所有发现文件汇总指纹，无变更时直接命中内存快照。实测本机 114 个真实 Skill **冷扫描约 213–254 ms，热缓存约 13.7 ms**。

### 3.2 六路确定性抽取器与四层语义边（`extractors/*`）

为避免把不同语义混成一团无类型连线，SkillWeave 将抽取出的关系映射到 **4 个语义层（`EdgeLayer`）** 和 **10 种有类型边（`EdgeKind`）**：

| 抽取模块 | 解析目标 | 产出边类型与语义层 | 关键防误报设计 |
| :--- | :--- | :--- | :--- |
| **`flow-chain.ts`** | 正文流程图、箭头链（`A → B → C`）、阶段标题顺序 | `sequence`、`branch`（`order` 层） | 过滤反向提及与对比语境，避免把介绍性文字误判为执行依赖 |
| **`stage-calls.ts`** | 各阶段下的 `/skill-name` 调用与子步骤编排 | `sequence`、`calls`（`order` / `state` 层） | 绑定精确 `stageId` 与阶段序号 `order`，支撑分阶段运行与局部续跑 |
| **`routing-table.ts`** | Markdown 表格中的路由分发关系 | `route`（`order` 层）或 `similar_to`（`relation` 层） | **精准区分路由表与对比表**：识别「定位对比（Role & Positioning）」或表中列出自身的对比表格，自动降级为 `similar_to` 而非误判为 `router` |
| **`declared-deps.ts`** | Frontmatter 或正文中显式声明的依赖、弃用替代与互斥提示 | `requires`（`state` 层）、`supersedes` / `conflicts_with`（`relation` 层） | 自动标记 `deprecated` 与 `supersededBy`（例如 `paper-poster` → `paper-poster-html`） |
| **`path-and-ghost.ts`** | 本地资产目录扫描、相对路径引用与未安装 Skill 引用 | 生成 `ghost-missing` 幽灵节点与 `assets` 盘点清单 | 递归发现 `references/`、`scripts/`、`templates/`、`data/`、`docs/`，核验正文引用的每个相对路径在磁盘上是否真实存在 |
| **`params-and-artifacts.ts`** | `argument-hint`、`Constants` 常量区与产物交接说明 | `artifact_flow`（`data` 层）、`parameters[]`、`artifacts[]` | 提取参数类型（`string` / `enum` / `number` / `boolean`）、默认值与范围约束，供前端直接生成校验表单 |

### 3.3 三遍角色自动分类（`role-classifier.ts`）

基于结构性边（`sequence`、`branch`、`route`、`calls`、`requires`）的出入度与标题特征，自动将节点划分为 6 种角色：

1. **Pass 1（基础角色）**：
   - 未在本地找到实体的被引用节点 → **`ghost-missing`**；
   - `route` 出边 `>= 2`（或 `>= 1` 且含 `routing/router/dispatch` 标题）→ **`router`**；
   - `sequence/branch` 出边 `>= 2`（或拥有 `>= 2` 个阶段且至少 1 条流程出边）→ **`workflow`**；
   - 其余独立节点 → **`atomic`**。
2. **Pass 2（L0 顶层晋升）**：若某 `workflow` 通过流程边编排了 `>= 2` 个子 `workflow` 或 `router`，则自动晋升为 L0 **`macro-pipeline`**（例如 `research-pipeline`）。
3. **Pass 3（公共工具识别）**：若某 `atomic` 节点的入度 `inDegree >= 3`（被多条流水线高频复用），则标记为 **`shared-utility`**，供画布默认折叠防毛线球。

### 3.4 多级自动聚包算法（`pack-clusterer.ts`）

为了让零散安装的 Skill 自动形成清晰套件（Pack），聚类器按优先级依次执行 6 级策略：

1. **`override`**：用户在 `overlay.json` 中手动指定的套件归属（最高优先级）；
2. **`builtin` / `plugin`**：Antigravity 内建技能归入 `Antigravity Builtin`，插件技能归入对应插件名；
3. **`author`**：读取 Frontmatter 中的 `metadata.author`（如 `claudekit` → `ClaudeKit`）；
4. **`shared-ref`**：提取跨 Skill 共享外部参考路径指纹（如共享 `../shared-references/reviewer-backends.md` 且 `>= 3` 个 Skill 命中时自动聚为同一套件，如 `ARIS`）；
5. **`component`**：沿剩余已连边计算弱连通分量聚包；
6. **`standalone`**：完全孤立的独立 Skill 归入 `Standalone`（并支持在 Vault 中按需生成 AI 语义聚类建议）。

### 3.5 5 维静态健康体检（`health-checker.ts`）

零 LLM 成本自动巡检并汇总为 `SkillHealthSummary`：

1. **缺失依赖检查（`missing-skill`）**：捕获所有指向 `ghost-missing` 节点的断链；
2. **文档↔磁盘资产漂移（`missing-asset`）**：正文引用的脚本或参考文档在磁盘上不存在；
3. **硬依赖环路检测（`cycle`）**：使用 DFS 在硬依赖子图上检测循环依赖并输出完整环路径；
4. **弃用与冲突告警（`deprecated` / `conflict`）**：标出已弃用 Skill、推荐替代品及冲突对；
5. **环境前提与 Token 预警（`compatibility` / `high-token-cost`）**：提醒运行时依赖并汇总各 Pack 的 `promptTokens` 与 `bodyTokens`。

---

## 4. 编排、覆写、运行态与瘦身子系统

### 4.1 无侵入 Overlay 覆写与可撤销机制（`overlay-merger.ts` + `store.ts`）

用户的所有手动整理都记录在 `${PLUGIN_DATA}/overlay.json`（v2 结构 `SkillOverlayDocument`），包含 6 类状态与操作日志：
- `packOverrides`（套件改名/移动）、`addedEdges`（新增有类型边）、`removedEdgeIds`（隐藏自动推导边）、`hiddenSkills`（隐藏冗余节点）、`weaveTemplates`（跨包编排模板）、`presets`（参数运行预设）以及 **`operations[]`（Append-Only 操作日志）**。

**写前不变量校验（SkillDAG Propose-then-Commit）**：
- 拦截自环（`source === target`）；
- 拦截不存在的节点引用；
- **非矛盾校验**：同一对节点间若已存在 `conflicts_with`，禁止再添加硬依赖边，反之亦然；
- **无环校验**：新增 `sequence`/`branch`/`requires`/`calls`/`manual` 边前，试算是否引入新的依赖环，若成环则直接拒绝写入并返回具体环路径。

**原子写入与瞬时撤销**：
- `store.ts` 写入时先写同目录临时文件 `overlay.json.<pid>.<ts>.tmp` 再原子 `renameSync`，避免中途崩溃写坏 JSON；
- 每次撤销（Undo）只需截断 `operations[]` 末尾一条并调用 `replayOverlayOperations` 重新物化文档，天然保证状态严格一致。

### 4.2 参数化启动与 Weave 跨包编排（`command-builder.ts`）

提供三种结构化 Prompt 编译模式，均输出精确的本地 `SKILL.md` 路径与渐进式加载约束（要求 Agent 只读当前激活阶段的 `SKILL.md`）：
1. **单 Skill / Pipeline 参数化编译（`buildPipelineInvocation`）**：执行参数必填、枚举、数值上下界与布尔类型校验；支持指定起始阶段 `startStageId`，自动汇总前置阶段应已产出的 `upstreamArtifacts`，并可开启 **Stage-Gated（阶段门控）** 模式。
2. **Weave 跨包模板编译与检视（`command-builder.ts` + `WeaveEditor.tsx`）**：将跨套件编排的 `WeaveTemplate` 按 `order` 展开为多步执行剧本，附带每步的精确文件路径、指导语（`instructions`）、并行分组标记（`parallelGroup`）、产物交接契约（`artifactOutput`）与人工检查点（`checkpoint`）。前端支持按需切换至**全宽二级详情页**，结合实时 `graph.nodes` 核验每步 Skill 的套件归属、角色与健康态（`已就绪` / `VAULT 已隔离` / `缺失`），清晰展示全链路产物交接与执行指引，并支持一键**载入编辑**原位更新已有模板（保留原 `id`/`version`/`createdAt`）。
3. **子图局部断点续跑编译（`buildSubgraphResumeInvocation`）**：结合磁盘运行态生成仅覆盖受影响下游子图的恢复指令。

### 4.3 运行态探测与 GraSP 子图局部续跑（`state-reader.ts`）

- **多适配器只读探测**：依次检查工作区中的 `.aris/runs/*.json`、`patent/PATENT_STATE.json`、`.aris/paper-talk/PIPELINE_STATE.json` 以及各阶段声明的磁盘产出文件，将节点映射为 `done` / `running` / `provisional` / `blocked` / `skipped` / `artifact-ready` 6 种运行态并在画布节点上点亮状态灯。
- **局部恢复算法（`computeAffectedSubgraph`）**：当用户选择从中间某节点 `resumeFromSkillId` 重跑时，从该节点沿下游边做 BFS 计算受影响下游子图（复杂度 $O(d^h)$）与爆炸半径比例 `blastRadiusRatio`，自动锁定上游已完成节点并复用磁盘已验证产物，避免整条长流水线从头返工。

### 4.4 Vault 上下文瘦身、清单共享与 AI 聚类

- **分层上下文瘦身（`context-slimmer.ts`）**：默认仅保留顶层入口节点（`macro-pipeline`、`router` 及固定保留的 `skill-weave`；若某包无 `macro-pipeline`/`router` 则兜底保留入度为 0 的根 `workflow`），计算精确的瘦身前后 Prompt Token 账单。应用到 `<workspace>/.agents/skills.json` 前自动创建 `.agents/skills.json.skill-weave.bak`，支持一键无损还原；同时支持导出 AERS 风格根路由包（`SKILL.md` + `catalog/skills.json`）。
- **包清单导入导出（`manifest-io.ts`）**：支持将任意 Pack 的自定义分组、边与 Weave 模板导出为可版本控制的 `skill-pack.json`，导入时逐条校验边的无环性。
- **按需 AI 语义聚类（`ai-assist.ts`）**：针对未归类的 `Standalone` Skill，生成结构化聚类 Prompt 供用户发给任意大模型，再对返回的 JSON 提案逐条执行合法性与无环校验后安全合入 Overlay。

---

## 5. MCP 服务端与交互协议（`@skill-weave/server`）

### 5.1 模型工具 vs UI 私有工具（5 + 9 可见性分层）

| 分层 | 工具清单 | 设计目的 |
| :--- | :--- | :--- |
| **Model 可见（5 个）** | `open_skill_hub`<br>`search_skill_graph`<br>`resolve_skill_pipeline`<br>`load_skill_body`<br>`propose_skill_edge` | 供 AI Agent 打开工作台、执行 BM25/双语/可选 BGE-M3 混合查图、解析管线并实检磁盘产物断点、按需拉取激活或 Vault 隔离目录中的 `SKILL.md` 正文，以及提交经无环校验的新边提案至待审队列。 |
| **App 私有（9 个）** | `app_ping`<br>`app_scan_graph`<br>`app_read_skill_detail`<br>`app_save_overlay`<br>`app_build_invocation`<br>`app_read_run_state`<br>`app_context_slim`<br>`app_manifest_and_ai`<br>`app_manage_proposals` | 全部标注 `_meta.ui.visibility = ["app"]`，仅供 MCP App 前端调用，完全不进入大模型的 Tool Schema 列表。 |

### 5.2 端到端交互时序

```mermaid
sequenceDiagram
    participant User as 用户
    participant Host as Antigravity 宿主
    participant UI as app.html (MCP App)
    participant Server as dist/server.mjs (MCP Server)
    participant Disk as 本地 Skill 与 overlay.json

    User->>Host: 点击侧栏/全屏 SkillWeave（或 Agent 调用 open_skill_hub）
    Host->>UI: 加载 ui://skill-weave/app.html 并完成 ui/initialize 握手
    UI->>Server: tools/call app_scan_graph
    Server->>Disk: 增量扫描 SKILL.md + 读取 overlay.json + 探测运行态
    Disk-->>Server: 返回压缩图谱载荷 (< 300 KB)
    Server-->>UI: CompactGraphPayload（Packs / Nodes / Edges / Health / Overlay）
    User->>UI: 点击某 Skill 或在 Weave/Edit 中修改并点击运行
    UI->>Server: tools/call app_read_skill_detail / app_save_overlay / app_build_invocation
    Server-->>UI: 返回详情、校验结果或阶段门控 Prompt
    UI->>Host: ui/message 或 openLink（发送到当前对话 / 新会话 / 打开 SKILL.md）
```

### 5.3 安全边界与载荷治理（`paths.ts` + `graph-service.ts`）

- **路径穿越防护**：每次构建图谱时动态收集所有合法 Skill 目录白名单 `allowedRoots`；读取任意 `SKILL.md` 或内部资产前强制调用 `assertPathWithinAllowedRoots`，拒绝任何越界相对路径访问。
- **跨平台 URI 规范化**：通过 `pathToFileURL` 将 Windows 盘符路径（含空格）统一编码为标准 RFC-8089 `file:///` URI，确保 Antigravity `openLink` 准确打开文件。
- **载荷体量控制**：`getCompactGraph` 会裁剪超长描述并限制资产预览数组长度，将 114 个 Skill 的全量交互图谱载荷控制在 `~282 KB`；`readSkillDetail` 对超大 Markdown 实施 180 KB 安全截断，保障前端秒开流畅。

---

## 6. 前端工作台架构（`@skill-weave/ui`）

前端基于 **React 19 + Vite + `vite-plugin-singlefile` + `@dagrejs/dagre` + `@modelcontextprotocol/ext-apps` v2** 构建，针对沙箱环境启用 Zod `jitless` 模式以避免 `eval`/`new Function` 触发 CSP 拦截。

### 6.1 双入口能力自适应

`main.tsx` 在连接宿主后根据 `hostCapabilities` 自动判断当前挂载面：
- **`global`（左侧主导航全屏视图）**：侧重全景图谱浏览、依赖体检、Overlay 编辑、Weave 编排与 Vault 瘦身；
- **`aux_pane`（右侧对话侧栏）**：检测到 `message` / `updateModelContext` 能力后，自动解锁「在当前对话运行」「新后台会话」「附加到输入框」与「打开 `SKILL.md`」快捷联动按钮。

### 6.2 组件职责与交互细节

| 组件 / 模块 | 职责与核心特性 |
| :--- | :--- |
| **`main.tsx`** | 管理 MCP App 连接生命周期、全局图谱状态、过滤/搜索、双视图切换（画布/列表）、`中 / EN` 语言切换、移动端窄窗分栏与全局 Toast |
| **`SkillTree.tsx`** | 左侧可独立滚动的多级技能树：四级聚包折叠、`L0 → L1 → L2` 递归展开、Token 徽标、缺失/告警角标与 `全部 / 管线 / 工作区 / 告警` 快捷筛选 |
| **`GraphCanvas.tsx`** | 基于 Dagre 的分层 SVG 交互画布：滚轮缩放、拖拽平移、一键居中适配、高频 `shared-utility` 默认折叠防毛线球、节点形态区分（管线/路由/原子/红色虚线幽灵缺失节点）、运行态状态灯与悬停高亮完整祖先/后代路径 |
| **`Inspector.tsx`** | 右侧详情与结构下钻面板：展示元数据、Token 拆解、健康告警逐条列表、阶段与产物契约、单体 Skill 内部 `references/`/`scripts/` 资产点击直达 |
| **`PipelineRunner.tsx`** | 动态参数表单与实时校验、起始阶段选择、Run Presets 预设存取、GraSP 子图局部续跑入口与多通道一键启动 |
| **`WeaveEditor.tsx`** | 包含右栏 **Overlay 覆写编辑器**（套件移动、Propose-then-Commit 类型化加边、Agent 边提案审批队列、撤销/重置）与两个支持 **`80vw × 80vh` 随窗口等比缩放** 的独立滚动弹窗：**Weave 编排工作室**（跨包多步模板编排、步骤 `↑`/`↓` 排序与 `instructions` 编辑、**全宽二级工作流详情页**、载入编辑原位更新与一键启动）和 **Vault 生态工具**（物理 Vault 硬隔离 / 工作区 `skills.json` 软过滤双模式预览应用与一键还原、AERS 路由导出、Manifest 导入导出、AI 语义聚类） |
| **`lib/host-bridge.ts`** | 封装所有 `app_*` MCP 工具调用与宿主动作桥接（发消息、开链接、复制剪贴板） |
| **`lib/i18n.tsx`** | 集中式简体中文 / English 双语词典与 React Context，支持顶栏一键瞬时切换 |

---

## 7. 独立 CLI、构建与部署流水线

### 7.1 独立 CLI（`packages/cli/src/index.ts` → `dist/cli.mjs`）

直接复用 `@skill-weave/core`，面向 CI 门禁与其他 Agent Harness 提供 6 个子命令：
- `scan [--workspace <dir>] [--json]`：输出套件、角色与 Token 汇总；
- `search <query> [--pack <id>] [--json]`：执行图谱检索并返回前置依赖与冲突告警；
- `graph [--pack <id> | --skill <id>] --format <mermaid|dot>`：导出 Mermaid 或 Graphviz 拓扑源码；
- `check [--max-pack-tokens <n>] [--strict]`：执行 5 维健康检查，存在缺失依赖或在 `--strict` 下触发告警/超预算时返回退出码 `1`；
- `slim-preview [--pack <id>]`：预览分层暴露节省的 Token；
- `export-router --pack <id> --out <dir>`：生成 AERS 风格根路由目录包。

### 7.2 构建、安装与热重载链路（`scripts/`）

1. **`scripts/build.mjs`（四步构建）**：
   - `[1/4]` `tsc` 编译 `@skill-weave/core` 到 `packages/core/dist/`；
   - `[2/4]` `vite build` 打包单文件前端 `packages/ui/dist/app.html` 并复制到 `dist/app.html`；
   - `[3/4]` `esbuild` 将 `@skill-weave/server` 打包为单文件 ESM `dist/server.mjs`；
   - `[4/4]` `esbuild` 将 `@skill-weave/cli` 打包为单文件 ESM `dist/cli.mjs`。
2. **`scripts/install.mjs`**：将 `plugin-template/*` 与构建产物安装至 `~/.gemini/config/plugins/skill-weave/`。传入 `--dev` 时会在 `mcp_config.json` 中注入环境变量 `SKILL_WEAVE_APP_HTML` 直接指向源码仓 `packages/ui/dist/app.html`，前端改动后只需 `npm run build` 即可秒级生效。
3. **`scripts/reload-mcp.mjs`**：通过本机 Antigravity Language Server 接口触发 `RefreshMcpServers`，并在 `--verify` 模式下核验插件清单注册、`pluginDataDir` 路径与 11 个 MCP 工具的 `MCP_SERVER_STATUS_READY` 就绪状态。

---

## 8. 实测性能与质量基线

基于本机真实 Skill 仓库（**114 个已安装 Skill + 5 个缺失依赖幽灵节点，共 6 个 Pack**）的实测数据：

| 指标项 | 实测结果 | 说明 |
| :--- | :--- | :--- |
| 冷扫描耗时 | `213–254 ms` | 含全量 114 个 `SKILL.md` 解析、资产校验、6 路抽取与 5 维体检 |
| 热缓存扫描耗时 | `13.7 ms` | 文件级 + 快照指纹双缓存命中 |
| `app_scan_graph` 交互载荷 | `282.5 KB` | 稳定低于 300 KB 预算，保证前端首屏秒开 |
| 单文件前端包体积 | `~579 KB` | 包含 React 19、Dagre 与 MCP ext-apps v2，零外链 |
| 插件安装总体积 | `2.13 MB` | 含 Server、UI 与插件资源，无运行时 `node_modules` 依赖 |
| ARIS 上下文瘦身收益 | `-82.5%` | 暴露 14/80 入口技能，首轮 Prompt Token 从 `6.5k` 降至 `1.1k` |
| 自动化测试与类型检查 | `0` 类型错误 / `18/18` 测试通过 | 覆盖 Core 抽取器、黄金场景套件、Overlay/Slimmer/State、CLI 与 MCP Server |
