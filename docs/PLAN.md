# SkillWeave — Antigravity 多级 Skill 管理与 Pipeline 编排插件任务规划报告

> **项目代号 / Plugin ID**：`skill-weave`\
> **展示名称**：`SkillWeave`\
> **定位**：Antigravity 原生多级 Skill 图谱管理、依赖体检与 Pipeline 可视化编排调用插件（Core 引擎可跨 Agent Harness 复用）\
> **目标交付节奏**：MVP（Milestone 0～3）约 **5～6 人日（AI 辅助）**；完整开源版（Milestone 0～5）约 **10～15 人日（AI 辅助）**

---

## 1. 项目愿景与设计边界

### 1.1 核心痛点

1. **物理扁平化**：Antigravity 仅对 `skills/` 与 `skills.json` 进行单层扫描，导入 ARIS（70+ Skill）、ClaudeKit Design 等套件后全部混排在同级列表中。
2. **隐式层级不可见**：多级编排逻辑（顺序链、分支轨道、路由表、产物接力、参数契约）散落在 `SKILL.md` 正文里，缺乏全局鸟瞰与断点切入视角。
3. **隐性依赖断链无感知**：Skill 间交叉引用缺失（如本地实测 `banner-design` 引用了 4 个未安装 Skill）无法提前预警。
4. **调用心智负担高**：复杂 Pipeline 参数众多（如 `VENUE`、`AUTO_PROCEED`、`REVIEWER_DIFFICULTY`），手敲命令易出错；多套大型 Skill 库同时注入系统提示词也会造成上下文膨胀。

### 1.2 核心设计原则

- **零侵入优先（Read-Only by Default）**：Phase 1/2 绝不改写用户的原始 `SKILL.md`，绝不手改 `~/.gemini/config/config.json`；所有用户自定义覆写存入 `${PLUGIN_DATA}`。
- **零上下文污染**：界面所需的扫描、解析、缓存、覆写工具全部标记 `visibility: ["app"]`，对大模型完全不可见。
- **多形态泛化**：同时适配链式 Pipeline（ARIS）、星型 Router（ClaudeKit）、单体内部模块化 Skill（`ui-ux-pro-max`）以及松散独立 Skill（支持人工可视化“编织”自定义 Pipeline）。
- **核心与宿主解耦**：`packages/core` 不依赖任何 Antigravity API，保证可独立单测、提供 CLI 并复用于你的 agent harness。

### 1.3 明确的非目标（Out of Scope for V1）

- 不内置远程 Skill 市场下载器（聚焦本地多源库的拓扑管理、编排与调用）。
- 不做重型独立桌面客户端（Electron/Tauri），完全以 Antigravity 原生 MCP App（`aux_pane` + `global`）交付。
- 不替大模型直接编排/执行子 Skill 的 LLM 推理循环——由插件构造精准的执行指令/上下文并交由 Antigravity 原生会话引擎执行。

---

## 2. 仓库结构与部署架构

### 2.1 独立 Git 源码仓库布局（建在你自己的项目目录下）

```text
skill-weave/
├── package.json                    # pnpm / npm workspaces 根配置与统一脚本
├── tsconfig.base.json
├── docs/
│   ├── PLAN.md                     # 本任务规划报告
│   └── ARCHITECTURE.md
├── packages/
│   ├── core/                       # 纯 TS 核心引擎（零宿主依赖，可复用于 agent harness）
│   │   ├── src/
│   │   │   ├── types.ts            # Node / Edge / Pack / Overlay / RunState Schema
│   │   │   ├── scanner.ts          # 多源 Skill 目录与 skills.json 扫描 + mtime 缓存
│   │   │   ├── ast-parser.ts       # gray-matter + remark Markdown AST 解析器
│   │   │   ├── extractors/         # 6 路确定性抽取器（流水线/阶段/路由表/依赖/路径/参数）
│   │   │   ├── pack-clusterer.ts   # 四级 Pack 聚类（Plugin/Author/共享引用/连通分量）
│   │   │   ├── role-classifier.ts  # L0/L1/Router/L2/Shared/Ghost 角色判定
│   │   │   ├── state-reader.ts     # 工作区运行态适配器（ARIS runs / PATENT_STATE 等）
│   │   │   ├── overlay-merger.ts   # 自动图谱 + 用户覆写（含自定义 Pipeline）合并引擎
│   │   │   ├── command-builder.ts  # 参数化启动指令 & 断点续跑指令生成器
│   │   │   └── index.ts
│   │   └── tests/
│   │       ├── fixtures/           # 脱敏的 ARIS / ClaudeKit / 单体 / 松散 Skill 测试样本
│   │       └── *.test.ts           # Vitest 单元测试与黄金快照回归测试
│   ├── server/                     # Antigravity MCP App Server（打包为单文件 dist/server.mjs）
│   │   └── src/
│   │       ├── index.ts            # stdio MCP Server 入口，注册 ui:// 资源与工具
│   │       ├── tools-model.ts      # Model 可见工具（open_skill_hub, resolve_skill_pipeline）
│   │       ├── tools-app.ts        # App-only 工具（扫描/详情/覆写/运行态/Preset）
│   │       ├── store.ts            # ${PLUGIN_DATA} 原子化 JSON 读写
│   │       └── paths.ts            # Windows/macOS/Linux 跨平台路径与 file:// URI 规范化
│   ├── ui/                         # 单文件 MCP App 前端（Vite + vite-plugin-singlefile）
│   │   └── src/
│   │       ├── main.tsx            # @modelcontextprotocol/ext-apps 握手与暗亮主题同步
│   │       ├── store/              # 前端状态管理（选中的 Pack/Node/视图模式/表单值）
│   │       ├── components/
│   │       │   ├── SkillTree.tsx       # 左栏：多级树 + Pack 切换 + 搜索/筛选
│   │       │   ├── GraphCanvas.tsx     # 中栏：Dagre/ELK 自适应 SVG 画布（Pipeline/Router）
│   │       │   ├── Inspector.tsx       # 右栏：详情/内部资源下钻/缺失依赖提示
│   │       │   ├── PipelineRunner.tsx  # 右栏：动态参数表单 + 断点起点 + 三种运行动作
│   │       │   └── WeaveEditor.tsx     # Phase 2：自定义 Pipeline 编织器与拓扑覆写编辑
│   │       └── styles/             # 基于 Antigravity --color-* CSS 变量与安全回退值
│   └── cli/                        # Phase 3：独立 CLI（skill-weave scan / graph / check）
├── plugin-template/                # Antigravity 插件模板文件
│   ├── plugin.json                 # name: "skill-weave", displayName: "SkillWeave"
│   ├── mcp_config.json             # 指向 node "${PLUGIN_ROOT}/dist/server.mjs"
│   ├── assets/logo.svg             # 128x128 透明背景、双主题高对比度图标
│   └── skills/skill-weave/SKILL.md # 极简引导 Skill（告知 Agent 何时打开面板或查拓扑）
└── scripts/
    ├── build.mjs                   # 统一构建 core + ui (singlefile) + server (esbuild bundle)
    ├── install.mjs                 # 一键部署到 ~/.gemini/config/plugins/skill-weave/（支持 --dev）
    └── reload-mcp.mjs              # 调用 Antigravity RefreshMcpServers RPC 热重启 Server
```

### 2.2 部署后的插件运行目录结构

运行 `node scripts/install.mjs` 后，目标目录 `~/.gemini/config/plugins/skill-weave/` 仅包含极简运行产物（总体积 < 3 MB，零 `node_modules`）：

```text
~/.gemini/config/plugins/skill-weave/
├── plugin.json
├── mcp_config.json
├── assets/logo.svg
├── skills/skill-weave/SKILL.md
└── dist/
    ├── server.mjs                  # esbuild 打包的单文件 ESM MCP Server
    └── app.html                    # Vite singlefile 打包的单文件 MCP App UI
```

```mermaid
flowchart LR
    Repo["本地 Git 源码仓 (任意目录)"] -->|"npm run build"| Bundle["dist/server.mjs + dist/app.html"]
    Bundle -->|"install.mjs (拷贝或 dev 指向)"| PluginDir["~/.gemini/config/plugins/skill-weave/"]
    PluginDir -->|"Antigravity 自动发现"| MCP["MCP Server (stdio)"]
    MCP <-->|"${PLUGIN_DATA}"| Data["overlay.json / presets.json / cache.json"]
    MCP -->|"ui://skill-weave/app.html"| UI["aux_pane 侧边栏 & global 全屏视图"]
```

---

## 3. 核心技术选型与约束清单

| 层级                  | 推荐选型                                                               | 选型理由                                                                          |
| :-------------------- | :--------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| **运行时与语言**      | Node.js 20+ / TypeScript 5.x                                           | 与前端同构，Windows 零 Python 环境问题，冷启动快                                  |
| **Markdown 解析**     | `gray-matter` + `unified` + `remark-parse` + `remark-gfm`              | AST 级解析，准确识别 GFM 表格（Routing 表）、代码块、标题层级与链接，避免正则脆性 |
| **MCP 协议与 UI SDK** | `@modelcontextprotocol/sdk` + `@modelcontextprotocol/ext-apps` + `zod` | 官方标准 SEP-1865 SDK，自动处理握手、主题同步、能力探测与校验                     |
| **前端框架与打包**    | React 19 (或 Preact) + Vite + `vite-plugin-singlefile`                 | 产物为单个自包含 HTML，严格满足 MCP App `default-src 'none'` CSP 要求             |
| **图布局与渲染**      | `@dagrejs/dagre`（或 `elkjs`）+ 原生 SVG（支持平移/缩放）              | 比大型 Canvas/WebGL 图库轻量 10 倍，无字体/外链隐患，原生适配宿主 CSS 变量        |
| **Server 打包**       | `esbuild`（单文件 ESM 输出）                                           | 部署无需复制上万个 `node_modules` 文件，彻底消除 Windows 路径过长和启动慢问题     |
| **测试框架**          | `vitest`                                                               | 原生支持 TS、快照测试，方便对 100+ 真实 Skill 做回归测试                          |

---

## 4. 分阶段详细任务拆解（WBS）

### Milestone 0：工程脚手架与 Antigravity 通路验证（约 0.5 天）

> **目标**：先跑通“源码仓构建 → 安装到插件目录 → Antigravity 侧边栏与全局页双入口成功渲染”的最小闭环，提前扫清 Windows 路径、CSP 与通信暗礁。

- [ ] **T0.1 初始化仓库与 Workspace**
  - 初始化 Git 仓库、`package.json` workspaces（`core`/`server`/`ui`）、`tsconfig.base.json`、`vitest` 配置。
- [ ] **T0.2 搭建最小 MCP App Server 与单文件 UI 骨架**
  - `server` 注册资源 `ui://skill-weave/app.html`（MIME：`text/html;profile=mcp-app`）。
  - 注册入口工具 `open_skill_hub`，同时声明 `com.google.antigravity/ui.entrypoints` 为 `aux_pane`（标题 `SkillWeave`）和 `global`（标题 `SkillWeave`）。
  - `ui` 接入 `App` 类完成 `app.connect()`、主题同步（`applyDocumentTheme` + `applyHostStyleVariables` + `onhostcontextchanged`），在页面打印当前 `hostCapabilities` 与测试 `app.callServerTool()` 往返。
- [ ] **T0.3 编写构建、安装与热重载脚本**
  - 实现 `scripts/build.mjs`、`scripts/install.mjs`（支持 `--dev` 模式通过 `SKILL_WEAVE_APP_HTML` 直读仓库 `ui/dist/app.html`）与 `scripts/reload-mcp.mjs`。
  - 生成基础 `plugin-template/plugin.json`、`mcp_config.json` 与 `assets/logo.svg`。
- **✅ M0 验收标准**：在 Antigravity 左侧边栏和对话右侧 `+` 菜单都能看到并打开 `SkillWeave`，无 CSP 报错，切换明暗主题时面板颜色实时同步，`app.callServerTool` 返回正常。

---

### Milestone 1：Core Engine —— 多源扫描与六路通用解析引擎（约 1.5 ～ 2 天）

> **目标**：打造高精度、零外部依赖的 Skill 拓扑分析引擎，能把 ARIS、ClaudeKit Design、单体 Skill 与内建 Skill 准确还原成结构化图谱。

- [ ] **T1.1 多源目录扫描器（`scanner.ts`）**
  - 扫描源覆盖（并记录优先级与来源标签）：
    1. 当前工作区 `.agents/skills`、`.agent/skills` 及 `.agents/skills.json`（解析 `entries`、`inherits`、`include_only`、`exclude`）
    2. 用户全局 `~/.agents/skills`
    3. Antigravity 全局 `~/.gemini/config/skills`
    4. 已安装插件 `~/.gemini/config/plugins/*/skills`
    5. Antigravity 内建 Skill 目录（自动探测，只读标记）
  - 为每个 Skill 扫描内部子目录资产：`references/`、`scripts/`、`templates/`、`data/`、`docs/`。
  - 实现基于 `mtimeMs + size` 的内存/文件增量解析缓存。
- [ ] **T1.2 Markdown AST 基础解析器（`ast-parser.ts`）**
  - 提取 YAML frontmatter（`name`、`description`、`argument-hint`、`metadata.author`、`metadata.version`、扩展字段 `requires`/`parent`/`extends`）。
  - 提取章节大纲（`##`/`###` 标题树）、代码块、GFM 表格与相对链接，供下游抽取器复用。
- [ ] **T1.3 实现 6 路确定性静态抽取器（`extractors/`）**
  1. `flow-chain.ts`：解析代码块与 Overview 中的箭头序列（`/a → /b → /c`、`->`）及分支树（`├──`、`└──`、`┌→`），输出 `sequence` / `branch` 边。
  2. `stage-calls.ts`：解析 `Stage N` / `Phase N` / `Step N` 章节内出现的合法 `/<skill>` 与 `` `<skill>` `` 调用，保留阶段序号 `order`。
  3. `routing-table.ts`：解析类似 `## Sub-skill Routing` 的 Markdown 表格，抽取外部 Skill 路由边（`route`）与内置 `references/*.md` 子能力。
  4. `declared-deps.ts`：匹配 `**Skill Dependencies:**`、`Uses ... skills`、`Activate \`X\` skill`、`using \`Y\` skill`等半结构化声明，输出`requires`/`calls\` 边。
  5. `path-and-ghost.ts`：匹配 `../<name>/SKILL.md`、`.claude/skills/<name>/...`、`~/.agents/skills/<name>/...`；词典比对后，对不存在的 `<name>` 自动生成 `ghost-missing` 幽灵节点与断链边。
  6. `params-and-artifacts.ts`：
     - 解析 `## Constants` 中的 `- **KEY = value** — desc`，自动推断字段类型（`boolean` / `enum` / `number` / `string`）、默认值与说明；兜底解析 `argument-hint`。
     - 解析 `**Output:**` / `## Inputs` / `## Default Outputs` 中的标志性产物路径（如 `IDEA_REPORT.md`、`EXPERIMENT_PLAN.md`），建立 `artifact_flow` 边。
- [ ] **T1.4 Pack 四级自动聚类与节点角色分级（`pack-clusterer.ts` + `role-classifier.ts`）**
  - Pack 归类优先级：`用户覆写` > `所属 Plugin/Builtin` > `frontmatter metadata.author`（如 `claudekit`） > `共享外部引用指纹`（如 `../shared-references/reviewer-backends.md` 识别 ARIS） > `弱连通分量聚类` > `Standalone`。
  - 节点角色判定：`macro-pipeline`（L0）、`workflow`（L1）、`router`（L1 星型）、`shared-utility`（入度 $\ge 3$ 且非主链）、`atomic`（L2）、`ghost-missing`。
  - 自动检测循环依赖并标记告警（不导致前端布局死循环）。
- [ ] **T1.5 黄金回归测试集**
  - 以脱敏后的 ARIS 核心链、ClaudeKit Design 套件、`ui-ux-pro-max` 及合成松散 Skill 建立测试集，断言节点数、Pack 归属、边类型、Ghost Node 检出率与参数 Schema 抽取准确性。
- **✅ M1 验收标准**：扫描你本机真实目录耗时 `< 300ms`；ARIS 自动聚为一包并准确还原 `research-pipeline`、`idea-discovery`、`experiment-bridge`、`auto-review-loop`、`paper-writing`、`patent-pipeline`、`paper-talk` 多级链路；`design` 识别为 `router` 并指向 `brand`/`design-system`/`ui-styling`；`banner-design` 准确检出 4 个缺失依赖节点。

---

### Milestone 2：MCP App Server 与宿主联动闭环（约 1 天）

> **目标**：把 Core Engine 接入 MCP Server，完成 App-only 工具集、数据持久化与 Windows 路径兼容。

- [ ] **T2.1 App-only 工具完整实现（`tools-app.ts`）**
  - `app_scan_graph`：接受可选 `workspaceRoot` / `forceRefresh`，返回轻量化图谱 JSON（严格控制在 1 MiB 以内，大字段按需拉取）。
  - `app_read_skill_detail`：返回指定 Skill 的完整 `SKILL.md` 摘要/原文、参数表单 Schema、内部 `steps/references/scripts` 列表与合法 `file:///` URI。
  - `app_save_overlay`：保存用户覆写配置（原子写入 `${PLUGIN_DATA}/overlay.json`，防并发损坏）。
  - `app_build_invocation`：根据选中节点、起点阶段、表单参数值，生成标准化启动命令字符串与上下文摘要。
- [ ] **T2.2 Model 可见工具与引导 Skill（`tools-model.ts` + `SKILL.md`）**
  - `open_skill_hub({ packId?, skillName? })`：支持空参默认打开，也支持 Agent 定向聚焦打开某个 Pipeline。
  - `resolve_skill_pipeline({ skillName })`：返回结构化阶段顺序、直接上下游和绝对文件路径，供模型按需查询。
  - 编写精简的 `skills/skill-weave/SKILL.md`（告知 Agent 当用户想“浏览/管理/可视化调用 Skill 或 Pipeline”时调用 `open_skill_hub`）。
- [ ] **T2.3 跨平台路径与安全校验**
  - 统一使用 `url.pathToFileURL()` 生成 `toggle-aux-pane` 所需的 `file:///` URI，处理 Windows 盘符与空格编码。
  - 对所有文件路径读取做根目录白名单边界校验。
- **✅ M2 验收标准**：通过脚本或 MCP Inspector 验证全部工具响应结构符合 Zod Schema；`app_scan_graph` 全量结果 < 300 KB；`visibility: ["app"]` 工具在对话中对模型不可见。

---

### Milestone 3：Interactive UI —— 自适应三栏工作台与 Pipeline 启动台（约 2 ～ 2.5 天）

> **目标**：交付高颜值、低认知负担、真正顺手好用的 MVP 交互界面，实现“看得清、配得快、跑得起来”。

- [ ] **T3.1 全局框架与双模式响应式布局**
  - 检测 `app.getHostCapabilities()` 自动识别当前处于 **`aux_pane`（窄侧边栏执行态）** 还是 **`global`（宽屏全屏管理态）**，自动切换布局密度与可执行按钮。
  - 顶部工具栏：搜索框（模糊搜名称/描述/触发词）、视图切换（图谱 / 列表）、刷新扫描、断链预警角标（点击筛选所有 `ghost-missing`）。
- [ ] **T3.2 左栏：多级 Skill 树（`SkillTree.tsx`）**
  - 第一级：Skill 集合 Pack 折叠分组（显示数量与健康状态徽章，如 `ARIS (74)`、`ClaudeKit Design (5 · 4 missing)`、`Builtin`、`Standalone`）。
  - 第二级：按角色分块展示：`Pipelines & Routers`（可递归展开 L0 → L1 → L2，防环保护）、`Shared Utilities`、`Atomic Skills`。
  - 支持快速过滤标签：`全部` / `仅 Pipeline` / `当前工作区` / `有缺失依赖`。
- [ ] **T3.3 中栏：自适应交互式画布（`GraphCanvas.tsx`）**
  - 基于 Dagre LR/TB 布局渲染 SVG 画布，支持滚轮缩放、拖拽平移、自适应居中（Fit View）。
  - **形态自适应**：
    - 选中 Pipeline（如 `research-pipeline`）：展示阶段泳道与上下游 DAG，区分实线（顺序主链）、虚线（分支/可选）、点线（产物传递）；支持点击“展开/折叠子 Pipeline”与“显示/隐藏 Shared Audit 公共连线”，杜绝毛线球。
    - 选中 Router（如 `design`）：以星型中心辐射布局展示外部路由与内置文档分支。
    - 缺失依赖节点以红色虚线框标注 `Missing Skill`。
  - 悬停或点击节点，高亮其完整上下游祖先与后代路径。
- [ ] **T3.4 右栏：节点检查器 & 单体下钻 & Pipeline 启动台（`Inspector.tsx` + `PipelineRunner.tsx`）**
  - **详情 Tab**：展示描述、来源作用域、输入/输出产物清单、依赖状态，以及「打开 `SKILL.md`」按钮（在 `aux_pane` 调用 `com.google.antigravity/toggle-aux-pane`；在 `global` 提供复制路径）。
  - **内部结构 Tab（适配单体大 Skill 如 `ui-ux-pro-max`）**：树状展示该 Skill 内部的 `Workflow Steps`、`references/*.md`、`scripts/*`，支持一键打开任意引用文档！
  - **运行 Tab（Pipeline Runner）**：
    - 起点选择器：「从头运行」或勾选任意中间 Stage/Sub-Pipeline 作为切入点。
    - 动态参数表单：自动把 `Constants` 渲染为 Toggle 开关、Enum 下拉框、文本输入框，并带参数说明 tooltip。
    - 实时命令预览框（允许手动微调）。
    - 三种原生动作（按能力自动显隐）：
      1. **在当前对话运行**（`app.sendMessage`）
      2. **在新后台会话运行**（`app.sendMessage` + `_meta: {"com.google.antigravity/message": {"target": "new"}}`）
      3. **附加到输入框**（`app.updateModelContext`，附带选中 Pipeline 拓扑摘要与资源链接）
      4. *(global 视图降级)*：**一键复制完整启动指令**
- **✅ M3（MVP 总验收）**：在真实 Antigravity 中打开 `SkillWeave` 侧边栏，浏览 ARIS 多级结构，选中 `paper-writing` 在表单勾选 `VENUE=NeurIPS`、`AUTO_PROCEED=false`，点击运行成功触发对话执行；点击任意节点能直接打开对应 `SKILL.md`；查看 `design` 与 `banner-design` 能清晰看到路由关系与缺失依赖预警。

---

### Milestone 4：Phase 2 —— 可编辑拓扑、自定义编织与运行态观测（约 2.5 ～ 3.5 天）

> **目标**：突破纯静态解析的上限，让用户能“编织”任意 Skill 为私有 Pipeline，并实时看见长任务跑到了哪一步。

- [ ] **T4.1 拓扑覆写编辑器（`overlay-merger.ts` + UI）**
  - 支持在 UI 中手动：重命名/新建 Pack、把某 Skill 拖入指定 Pack、手动补充/删除有向边、标记某节点为隐藏/噪音。
  - 所有改动即时通过 `app_save_overlay` 持久化到 `${PLUGIN_DATA}/overlay.json`，下次扫描自动增量合并，并提供「重置为自动推断」按钮。
- [ ] **T4.2 「Weave」自定义 Meta-Pipeline 编排器（核心泛化利器）**
  - 允许用户从任意 Pack（甚至跨 ARIS + Design + 独立工具）勾选多个 Skill，按顺序/并行排布步骤、填写每步衔接说明与默认参数，保存为自定义编排（如 `my-paper-to-landing-page`）。
  - 点击运行时，自动构造结构化多步编排 Prompt（明确每一步调用的 Skill 名称、真实路径、交付产物与人工检查点），通过 `sendMessage` 下发给 Agent 顺序执行。
- [ ] **T4.3 工作区运行态适配器（`state-reader.ts`）**
  - 插件式读取当前工作区的状态文件（首期内置 ARIS 适配器：`.aris/runs/*.json`、`patent/PATENT_STATE.json`、`.aris/paper-talk/PIPELINE_STATE.json`）。
  - 在 DAG 节点右上角叠加实时状态灯（`done` / `running` / `provisional` / `blocked`），并在运行台提供「从阻塞/未完成阶段一键 Resume」按钮。
- [ ] **T4.4 参数预设模板（Run Presets）**
  - 允许为某条 Pipeline 保存多套常用参数组合（如 `NeurIPS 投稿严格模式`、`快速 Draft 探索模式`），一键回填表单。
- **✅ M4 验收标准**：可将 3 个原本毫无关联的独立 Skill 编织成自定义 Pipeline 并成功一键触发执行；在包含 `.aris/runs/` 的项目里打开画布，能准确点亮各阶段状态并支持一键续跑。

---

### Milestone 5：Phase 3 —— 上下文瘦身（Vault/Preset）、AI 辅助与开源生态（约 3.5 ～ 5 天）

> **目标**：从“管理展示好”升级到“帮 Agent 省 Token”，并沉淀为可开源、可上架、可被其他 agent harness 复用的成熟项目。

- [ ] **T5.1 基于 `skills.json` 的分层暴露与 Preset 切换（上下文瘦身）**
  - 新增「精简上下文模式」：仅修改工作区或受控配置中的 `skills.json`（利用 `include_only` / `exclude`），将大型套件（如 ARIS）默认收敛为仅向模型暴露 L0/L1 顶层入口 Skill。
  - 配套自动备份与一键还原「全量模式」；配合 `resolve_skill_pipeline` 工具保证顶层 Pipeline 在运行时仍能精准定位并读取未暴露的 L2 子 `SKILL.md`。
- [ ] **T5.2 按需 AI 语义聚类与关系补全**
  - 对 `Standalone` 中零引用的松散 Skill 集合，提供「生成 AI 分组/串联建议」按钮（组装摘要 Prompt 发给当前会话或导出结构化 JSON），用户审阅勾选后写入 `overlay.json`（标记 `llm-inferred` → `manual`）。
- [ ] **T5.3 标准化清单导入导出（`skill-pack.json`）**
  - 支持把某套 Skill 的层级、描述与依赖导出为轻量 JSON 清单随仓库分享，其他团队成员导入即可零配置还原精准树状图。
- [ ] **T5.4 独立 CLI 与 Agent Harness 集成包（`packages/cli`）**
  - 提供 `skill-weave scan --json`、`skill-weave check`（CI 检测 Skill 断链与循环依赖）、`skill-weave graph --format mermaid|dot`，直接赋能你的另一个 agent harness 项目。
- [ ] **T5.5 开源文档与发布准备**
  - 完善中英文 `README.md`、架构图、GIF/截图演示、Windows/macOS/Linux 安装指南与单元测试 CI。
- **✅ M5 验收标准**：切换精简 Preset 后系统提示词注入的 Skill 数量可减少 70%+ 且运行 `/research-pipeline` 仍能完整执行子阶段；`skill-weave check` 可作为独立 CLI 在任意项目运行。

---

## 5. 测试与验收基准

| 测试层级                 | 测试内容                                                                                   | 验收标准                                                             |
| :----------------------- | :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| **单元测试（Vitest）**   | 6 路抽取器、Pack 聚类、环检测、参数 Schema 推断、Windows 路径转 `file:///`                 | 核心解析器覆盖率 $\ge 85\%$，零误报把普通 URL/命令行 flag 当成 Skill |
| **黄金样本回归测试**     | ARIS（链式）、ClaudeKit（星型+断链）、`ui-ux-pro-max`（单体内部结构）、Builtin             | 四个原型均能稳定输出预期结构快照                                     |
| **性能基准**             | 扫描 150 个真实 Skill（冷扫描 & 热缓存扫描）                                               | 冷扫描 `< 300ms`；热缓存 `< 30ms`；MCP Server 进程启动 `< 500ms`     |
| **Antigravity 真机联调** | Windows 环境下 `aux_pane` / `global` 双入口、暗亮主题切换、打开源文件、当前/新会话发送指令 | 全链路无报错、无白屏、无 CSP 拦截、无内存泄漏                        |

---

## 6. 风险登记簿与缓解策略

| 风险项                                                   | 严重度 | 缓解策略                                                                                                       |
| :------------------------------------------------------- | :----: | :------------------------------------------------------------------------------------------------------------- |
| **1. 大图连线杂乱（70+ 节点毛线球）**                    |   高   | 默认按单个 Pack 或选中 Pipeline 聚焦展示；高频公共节点（入度 $\ge 3$）默认收起为节点底部徽章，按需开关展开     |
| **2. `global` 全屏页无 `sendMessage` 能力**              |   中   | 严格按 `app.getHostCapabilities()` 渲染动作按钮，全局页主打全景浏览/编辑/体检/复制指令，侧边栏主打一键执行     |
| **3. Windows 路径空格与编码导致 `toggle-aux-pane` 失败** |   中   | 统一 `pathToFileURL()` 规范化，并处理错误回退提示（提供复制绝对路径）                                          |
| **4. 隐藏 L2 子 Skill 导致原生斜杠调用失效**             |   高   | Phase 1/2 保持只读不触碰任何配置；Phase 3 仅作为显式 Opt-in 功能，配套 `resolve_skill_pipeline` 与一键无损回滚 |
| **5. `SKILL.md` 格式极度自由导致解析遗漏**               |   中   | 明确“确定性静态解析 + 单体内部下钻 + 手工覆写/编织 + 按需 AI 补全”四层兜底，不假设所有库都遵守单一格式         |
| **6. 宿主私有扩展 API 未来变动**                         |   低   | `packages/core` 与 Antigravity MCP App 层彻底隔离；所有宿主特有调用集中封装在一个适配模块并做能力降级处理      |

---
