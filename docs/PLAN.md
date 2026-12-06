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
- **不做重型神经图检索/向量数据库训练**（如 SPEM 的 Skill-GNN 或本地嵌入模型托管）：面向本地 50～2,000 个 Skill 的规模，确定性 AST 图谱 + 轻量 BM25/词法检索 + 类型化邻居展开即可在 `< 300ms` 内完成且零 GPU/API 依赖。

### 1.4 前沿研究与开源生态对标（设计借鉴与取舍）

结合 [skill-graph-references.md](skill-graph-references.md) 调研的 2026 年最新论文与开源先例，下表汇总被 SkillWeave 吸收的高实用价值设计及其落地位置：

| 参考来源 | 核心实证/设计机制 | 吸收进 SkillWeave 的工程设计 | 落地里程碑 |
| :--- | :--- | :--- | :---: |
| **SkillDAG** (`arXiv:2606.03056`) | 图谱不应藏在黑盒里，而应作为 Agent 可调用接口暴露 `matches + prerequisites + conflicts`；边编辑采用 `propose-then-commit`（无环/非矛盾校验 + append-only 日志） | ① 新增 `conflicts_with` / `supersedes` / `similar_to` 负向与替代关系边；② M2 暴露 `search_skill_graph` 结构化查询工具；③ M4 `overlay.json` 采用 append-only 操作日志 + 写前无环/冲突校验与一键回滚 | M1 / M2 / M4 |
| **GraSP** (`arXiv:2604.17870`) | 检索与执行间引入 **DAG 编译层**（`order / data / state` 三类边）；平铺加载超过 $M=3$ 个 Skill 即性能退化；基于局部子图修复将失败重跑成本从 $O(N)$ 降至 $O(d^h)$ | ① 将边显式归类到 `order`/`data`/`state` 三语义层并抽取产物前置门控契约；② 启动指令改为「阶段门控 + 每阶段仅按需加载 1～2 个子 Skill」；③ M4 结合磁盘产物自动计算受影响下游子图实现局部 Resume | M1 / M3 / M4 |
| **SkillNet** (`arXiv:2603.04448`) & **SkillScriptBench** (`arXiv:2610.04008`) | 从 Safety / Completeness / Executability / Maintainability / Cost-awareness 五维体检；检验 Markdown 说明与配套 `scripts/`、`references/` 资产的双向一致性 | 新增确定性静态体检器（`health-checker.ts`）：① 校验 `SKILL.md` 引用的本地脚本/参考文档是否真实存在（防文档-脚本漂移）；② 解析 `compatibility` 检查本地工具前提；③ 统计每个 Skill/Pack 的 **Prompt 注入 Token 成本** | M1 / M3 / M5 |
| **CUA-Skill** (`arXiv:2601.21123`) & **SPEM** (`arXiv:2610.26995`) | 原子能力与参数可行域约束解耦；将验证过的执行路径沉淀为可复用 **Skill-DAG 模板** | ① 参数 Schema 增加必填/枚举域/数值边界/路径存在性等前置校验；② M4 自定义编排升级为可版本化、可导出的 **Weave DAG 模板** | M1 / M3 / M4 |
| **AERS** & **Agent Skills 标准** (`agentskills/agentskills`) | 标准 frontmatter（`compatibility` / `metadata`）及社区依赖提案；AERS 用「单根路由 `SKILL.md` + `catalog/skills.json`」管理 1,151+ Skill 防平铺爆炸 | ① M1 扫描器兼容 `catalog/skills.json` 与标准/扩展依赖字段；② M5 上下文瘦身同时支持 Antigravity `skills.json` 过滤与导出 AERS 风格根路由包 | M1 / M5 |
| **SkillsBench** (`arXiv:2602.12670`) | 冗长文档与多余 Skill 导致负收益；长轨迹下易指令漂移；要求用配对实验量化 Skill 收益 | 第 5 节新增「全量平铺 vs. 分层暴露 + 图谱路由」配对对照评测指标（首轮 Token、路由命中率、漏步率、局部恢复成本） | 第 5 节验收 |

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
│   │   │   ├── health-checker.ts   # 静态体检（资产漂移/弃用冲突/compatibility/Token 账单）
│   │   │   ├── graph-query.ts      # 类型化图谱检索（词法匹配 + 邻居前置依赖 + 冲突信号）
│   │   │   ├── state-reader.ts     # 工作区运行态适配器 & 受影响子图局部 Resume 计算
│   │   │   ├── overlay-merger.ts   # Append-only 覆写日志合并 + 无环/非矛盾校验引擎
│   │   │   ├── command-builder.ts  # 阶段门控启动指令 & 子图断点续跑指令生成器
│   │   │   └── index.ts
│   │   └── tests/
│   │       ├── fixtures/           # 脱敏的 ARIS / ClaudeKit / 单体 / 松散 Skill 测试样本
│   │       └── *.test.ts           # Vitest 单元测试与黄金快照回归测试
│   ├── server/                     # Antigravity MCP App Server（打包为单文件 dist/server.mjs）
│   │   └── src/
│   │       ├── index.ts            # stdio MCP Server 入口，注册 ui:// 资源与工具
│   │       ├── tools-model.ts      # Model 可见工具（open_skill_hub, search_skill_graph, resolve_skill_pipeline）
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

- [x] **T0.1 初始化仓库与 Workspace**
  - 初始化 npm workspaces（`core`/`server`/`ui`）、`tsconfig.base.json`、`vitest` 配置与 `.gitignore`。
- [x] **T0.2 搭建最小 MCP App Server 与单文件 UI 骨架**
  - `server` 注册资源 `ui://skill-weave/app.html`（MIME：`text/html;profile=mcp-app`）。
  - 注册入口工具 `open_skill_hub`，同时声明 `com.google.antigravity/ui.entrypoints` 为 `aux_pane`（标题 `SkillWeave`）和 `global`（标题 `SkillWeave`），并配套 app-only 诊断工具 `app_ping`。
  - `ui` 接入 `App` 类完成 `app.connect()`、主题同步（`applyDocumentTheme` + `applyHostStyleVariables` + `onhostcontextchanged`），在页面打印当前 `hostCapabilities` 与测试 `app.callServerTool()` 往返。
- [x] **T0.3 编写构建、安装与热重载脚本**
  - 实现 `scripts/build.mjs`、`scripts/install.mjs`（支持 `--dev` 模式通过 `SKILL_WEAVE_APP_HTML` 直读仓库 `ui/dist/app.html`）与 `scripts/reload-mcp.mjs`（含 `--verify` 状态核验）。
  - 生成基础 `plugin-template/plugin.json`、`mcp_config.json`、`skills/skill-weave/SKILL.md` 与 `assets/logo.svg`。
- **✅ M0 验收标准**：在 Antigravity 左侧边栏和对话右侧 `+` 菜单都能看到并打开 `SkillWeave`，无 CSP 报错，切换明暗主题时面板颜色实时同步，`app.callServerTool` 返回正常。

---

### Milestone 1：Core Engine —— 多源扫描、图谱编译与静态体检引擎（约 1.5 ～ 2 天）

> **目标**：打造高精度、零外部依赖的 Skill 图谱编译与体检引擎，把平铺的 ARIS、ClaudeKit Design、AERS 风格目录、单体 Skill 与内建 Skill 准确编译成带类型边、产物契约与健康画像的结构化图谱。

- [x] **T1.1 多源目录扫描器（`scanner.ts`）**
  - 扫描源覆盖（并记录优先级与来源标签）：
    1. 当前工作区 `.agents/skills`、`.agent/skills` 及 `.agents/skills.json`（解析 `entries`、`inherits`、`include_only`、`exclude`）
    2. 用户全局 `~/.agents/skills`
    3. Antigravity 全局 `~/.gemini/config/skills`
    4. 已安装插件 `~/.gemini/config/plugins/*/skills`
    5. Antigravity 内建 Skill 目录（自动探测，只读标记）
    6. **AERS 风格根路由清单**：自动探测 Skill 目录内的 `catalog/skills.json`（将上千级 vendored 子 Skill 识别为折叠子目录而非丢失）
  - 为每个 Skill 扫描内部子目录资产：`references/`、`scripts/`、`templates/`、`data/`、`docs/`。
  - 实现基于 `mtimeMs + size` 的内存/文件增量解析缓存。
- [x] **T1.2 Markdown AST 基础解析器（`ast-parser.ts`）**
  - 提取 YAML frontmatter（Agent Skills 标准字段 `name`、`description`、`license`、`compatibility`、`metadata.author`、`metadata.version`、`argument-hint`，以及社区扩展字段 `dependencies`/`depends`/`requires`/`parent`/`extends`）。
  - 提取章节大纲（`##`/`###` 标题树）、代码块、GFM 表格与相对链接，供下游抽取器复用。
- [x] **T1.3 实现确定性静态抽取器（`extractors/`，对齐 GraSP 三语义层 + SkillDAG 负向关系）**
  - 每条边除具体 `kind` 外，均携带统一语义维度 `layer: 'order' | 'data' | 'state' | 'relation'`，方便图谱编译与局部恢复：
  1. `flow-chain.ts`（`order`）：解析代码块与 Overview 中的箭头序列（`/a → /b → /c`、`->`）及分支树（`├──`、`└──`、`┌→`），输出 `sequence` / `branch` 边。
  2. `stage-calls.ts`（`order`）：解析 `Stage N` / `Phase N` / `Step N` 章节内出现的合法 `/<skill>` 与 `` `<skill>` `` 调用，保留阶段序号 `order`。
  3. `routing-table.ts`（`order`）：解析类似 `## Sub-skill Routing` 的 Markdown 表格，抽取外部 Skill 路由边（`route`）与内置 `references/*.md` 子能力。
  4. `declared-deps.ts`（`state` / `relation`）：
     - 正向依赖：匹配 `**Skill Dependencies:**`、`Uses ... skills`、`Activate \`X\` skill`、`using \`Y\` skill` 与 frontmatter `dependencies`，输出 `requires` / `calls` 边。
     - **负向与替代关系（吸收 SkillDAG）**：匹配 `DEPRECATED`、`superseded by /X`、`alternative to \`X\``、`instead of \`X\``、`conflicts with`，输出 `supersedes` / `conflicts_with` / `similar_to` 边，防止 Agent 误选已废弃或互斥变体（如本地 `paper-poster` → `paper-poster-html`、`paper-illustration-image2` ↔ `paper-illustration`）。
  5. `path-and-ghost.ts`（`state`）：匹配 `../<name>/SKILL.md`、`.claude/skills/<name>/...`、`~/.agents/skills/<name>/...`；词典比对后，对不存在的 `<name>` 自动生成 `ghost-missing` 幽灵节点与断链边。
  6. `params-and-artifacts.ts`（`data` / `state`）：
     - 解析 `## Constants` 中的 `- **KEY = value** — desc`，自动推断字段类型（`boolean` / `enum` / `number` / `string`）、默认值、说明与**参数可行域约束**（必填、枚举允许集合、数值范围、文件路径类型，吸收 CUA-Skill）；兜底解析 `argument-hint`。
     - 解析 `**Output:**` / `## Inputs` / `## Default Outputs` 中的标志性产物路径（如 `IDEA_REPORT.md`、`EXPERIMENT_PLAN.md`），建立 `artifact_flow` 边与**轻量产物门控契约（Precondition / Postcondition Artifacts）**（吸收 GraSP）。
- [x] **T1.4 Pack 四级聚类、节点角色分级、静态体检与图谱检索引擎**
  - `pack-clusterer.ts` 归类优先级：`用户覆写` > `所属 Plugin/Builtin` > `frontmatter metadata.author`（如 `claudekit`） > `共享外部引用指纹`（如 `../shared-references/reviewer-backends.md` 识别 ARIS） > `弱连通分量聚类` > `Standalone`。
  - `role-classifier.ts` 角色判定：`macro-pipeline`（L0）、`workflow`（L1）、`router`（L1 星型）、`shared-utility`（入度 $\ge 3$ 且非主链）、`atomic`（L2）、`ghost-missing`。
  - **`health-checker.ts` 确定性静态体检（吸收 SkillNet + SkillScriptBench + SkillsBench）**：
    - **资产漂移检测**：校验 `SKILL.md` 正文引用的内部 `references/*.md`、`scripts/*`、`templates/*` 相对路径是否在磁盘真实存在，捕获“文档写了脚本但文件缺失/改名”的漂移。
    - **循环依赖与弃用冲突检测**：标记硬依赖环（不导致前端布局死循环）以及与替代版本并存的 `deprecated` / `conflicts_with` 节点。
    - **环境前提提示**：汇总 frontmatter `compatibility` 与正文声明的外部 CLI/MCP 依赖。
    - **Token 成本画像**：计算每个 Skill / Pack 的 **首轮 Prompt 注入估算 Token（`name + description`）** 与 **按需正文 Token（`SKILL.md` 全文）**，直观暴露上下文膨胀源头。
  - **`graph-query.ts` 类型化图谱检索引擎（吸收 SkillDAG）**：基于轻量 BM25 / 词法匹配 + 类型化邻域展开，输入自然语言查询即可在毫秒级返回 `{ matches, prerequisites, stageContext, conflicts, alternatives }`，零外部向量库依赖。
- [x] **T1.5 黄金回归测试集**
  - 以脱敏后的 ARIS 核心链、ClaudeKit Design 套件、`ui-ux-pro-max`、AERS 风格目录及合成松散/弃用冲突 Skill 建立测试集，断言节点数、Pack 归属、边类型（含 `supersedes`/`conflicts_with`）、Ghost Node 与资产漂移检出率、Token 统计及参数 Schema 准确性。
- **✅ M1 验收标准**：扫描本机真实目录耗时 `< 300ms`；ARIS 自动聚为一包并准确还原 `research-pipeline`、`idea-discovery`、`experiment-bridge`、`auto-review-loop`、`paper-writing`、`patent-pipeline`、`paper-talk` 多级链路；`design` 识别为 `router` 并指向 `brand`/`design-system`/`ui-styling`；`banner-design` 准确检出 4 个缺失依赖节点；`paper-poster` 准确识别为 `supersedes` → `paper-poster-html`；`search_skill_graph` 能返回匹配项及其前置依赖与冲突信号。

---

### Milestone 2：MCP App Server 与 Agent 结构化图谱接口闭环（约 1 天）

> **目标**：把 Core Engine 接入 MCP Server，同时完成「面向 UI 的 App-only 工具集」与「面向大模型的结构化图谱路由接口」（吸收 SkillDAG），并保障 Windows 路径安全。

- [x] **T2.1 App-only 工具完整实现（`tools-app.ts`）**
  - `app_scan_graph`：接受可选 `workspaceRoot` / `forceRefresh`，返回轻量化图谱 JSON（含 Pack Token 成本汇总与健康告警计数，严格控制在 1 MiB 以内，大字段按需拉取）。
  - `app_read_skill_detail`：返回指定 Skill 的完整 `SKILL.md` 摘要/原文、参数表单 Schema（含约束）、产物契约、体检诊断条目、内部 `steps/references/scripts` 列表与合法 `file:///` URI。
  - `app_save_overlay`：保存用户覆写操作日志（原子写入 `${PLUGIN_DATA}/overlay.json`，执行写前无环与非矛盾校验）。
  - `app_build_invocation`：根据选中节点、起点阶段、表单参数值，生成**阶段门控紧凑启动指令**与上下文摘要（显式标注当前阶段只需读取的 1～2 个子 Skill 路径与产物验收点，抑制过度召回与指令漂移）。
- [x] **T2.2 Model 可见工具与引导 Skill（`tools-model.ts` + `SKILL.md`）**
  - `open_skill_hub({ packId?, skillName? })`：支持空参默认打开，也支持 Agent 定向聚焦打开某个 Pipeline。
  - **`search_skill_graph({ query, packId?, limit? })`（新增，吸收 SkillDAG）**：将类型化技能图谱直接作为推理期结构化接口暴露给 Agent，返回紧凑 JSON 三元组：`matches`（候选 Skill 与绝对路径）+ `prerequisites & stageContext`（前置依赖/所属 Pipeline 阶段）+ `conflicts & alternatives`（弃用/互斥/同类替代提醒），使模型在海量 Skill 下按需只加载 1～2 个正文。
  - `resolve_skill_pipeline({ skillName })`：返回结构化阶段顺序、产物门控契约、直接上下游和绝对文件路径，供模型按需查询。
  - 完善精简的 `skills/skill-weave/SKILL.md`（告知 Agent 何时打开可视化面板、何时先调 `search_skill_graph` / `resolve_skill_pipeline` 再读取目标 `SKILL.md`）。
- [x] **T2.3 跨平台路径与安全校验**
  - 统一使用 `url.pathToFileURL()` 生成 `toggle-aux-pane` 所需的 `file:///` URI，处理 Windows 盘符与空格编码。
  - 对所有文件路径读取做根目录白名单边界校验。
- **✅ M2 验收标准**：通过 Vitest / MCP Client 验证全部工具响应结构符合 Zod Schema；`app_scan_graph` 全量结果 < 300 KB；`search_skill_graph("poster")` 准确返回 `paper-poster-html` 并附带 `paper-poster` 弃用冲突提示；`visibility: ["app"]` 工具在对话中对模型不可见。

---

### Milestone 3：Interactive UI —— 自适应三栏工作台与阶段门控启动台（约 2 ～ 2.5 天）

> **目标**：交付高颜值、低认知负担、真正顺手好用的 MVP 交互界面，实现“看得清（层级+健康+Token 账单）、配得快（带参数校验）、跑得稳（阶段门控指令）”。

- [x] **T3.1 全局框架与双模式响应式布局**
  - 检测 `app.getHostCapabilities()` 自动识别当前处于 **`aux_pane`（窄侧边栏执行态）** 还是 **`global`（宽屏全屏管理态）**，自动切换布局密度与可执行按钮。
  - 顶部工具栏：搜索框（复用 `graph-query` 搜名称/描述/触发词）、视图切换（图谱 / 列表）、刷新扫描、**健康体检角标**（聚合缺失 Skill、脚本/文档断链漂移、弃用冲突，点击一键筛选）以及**总 Prompt Token 估算徽章**。
- [x] **T3.2 左栏：多级 Skill 树（`SkillTree.tsx`）**
  - 第一级：Skill 集合 Pack 折叠分组（显示数量、健康状态与首轮 Prompt Token 占比，如 `ARIS (74 · ~3.2k tok)`、`ClaudeKit Design (5 · 4 missing)`、`Builtin`、`Standalone`）。
  - 第二级：按角色分块展示：`Pipelines & Routers`（可递归展开 L0 → L1 → L2，防环保护）、`Shared Utilities`、`Atomic Skills`。
  - 支持快速过滤标签：`全部` / `仅 Pipeline` / `当前工作区` / `有健康告警`。
- [x] **T3.3 中栏：自适应交互式画布（`GraphCanvas.tsx`）**
  - 基于 Dagre LR/TB 布局渲染 SVG 画布，支持滚轮缩放、拖拽平移、自适应居中（Fit View）。
  - **形态自适应**：
    - 选中 Pipeline（如 `research-pipeline`）：展示阶段泳道与上下游 DAG，区分实线（`order` 顺序主链）、虚线（分支/可选）、点线（`data` 产物传递契约）、橙/红告警线（`conflicts_with` / `supersedes`）；支持点击“展开/折叠子 Pipeline”与“显示/隐藏 Shared Audit 公共连线”，杜绝毛线球。
    - 选中 Router（如 `design`）：以星型中心辐射布局展示外部路由与内置文档分支。
    - 缺失依赖节点以红色虚线框标注 `Missing Skill`，已弃用节点以灰化删除线徽章标注 `Deprecated → 替代项`。
  - 悬停或点击节点，高亮其完整上下游祖先与后代路径。
- [x] **T3.4 右栏：节点检查器 & 单体下钻 & Pipeline 启动台（`Inspector.tsx` + `PipelineRunner.tsx`）**
  - **详情 Tab**：展示描述、来源作用域、Token 成本（描述 / 全文）、输入/输出产物门控契约、依赖与体检状态（含脚本/文档漂移与冲突提醒），以及「打开 `SKILL.md`」按钮（在 `aux_pane` 调用 `com.google.antigravity/toggle-aux-pane`；在 `global` 提供复制路径）。
  - **内部结构 Tab（适配单体大 Skill 如 `ui-ux-pro-max`）**：树状展示该 Skill 内部的 `Workflow Steps`、`references/*.md`、`scripts/*`（并标出文档引用存在/缺失状态），支持一键打开任意引用文档！
  - **运行 Tab（Pipeline Runner）**：
    - 起点选择器：「从头运行」或勾选任意中间 Stage/Sub-Pipeline 作为切入点（提示前置产物契约要求）。
    - 动态参数表单：自动把 `Constants` 渲染为 Toggle 开关、Enum 下拉框、文本输入框，并带参数说明 tooltip 与**可行域前置校验**（CUA-Skill：必填项、枚举值、数值边界）。
    - 实时**阶段门控命令预览框**（显式约束当前阶段仅加载 1～2 个子 Skill 并在产物落盘后进入下一阶段，允许手动微调）。
    - 三种原生动作（按能力自动显隐）：
      1. **在当前对话运行**（`app.sendMessage`）
      2. **在新后台会话运行**（`app.sendMessage` + `_meta: {"com.google.antigravity/message": {"target": "new"}}`）
      3. **附加到输入框**（`app.updateModelContext`，附带选中 Pipeline 拓扑摘要与资源链接）
      4. *(global 视图降级)*：**一键复制完整启动指令**
- **✅ M3（MVP 总验收）**：在真实 Antigravity 中打开 `SkillWeave` 侧边栏，浏览 ARIS 多级结构与 Token 成本画像，选中 `paper-writing` 在表单勾选 `VENUE=NeurIPS`、`AUTO_PROCEED=false`，点击运行成功触发对话执行；点击任意节点能直接打开对应 `SKILL.md`；查看 `design`、`banner-design` 与 `paper-poster` 能清晰看到路由关系、缺失依赖、资产漂移与弃用替代提示。

---

### Milestone 4：Phase 2 —— 可演进拓扑、Weave DAG 模板与子图局部恢复（约 2.5 ～ 3.5 天）

> **目标**：突破纯静态解析的上限，以可验证/可回滚的方式演进图谱，将跨套件编排沉淀为可复用 DAG 模板，并在长任务失败/阻塞时实现 $O(d^h)$ 子图局部续跑。

- [x] **T4.1 可校验、可回滚的拓扑覆写编辑器（`overlay-merger.ts` + UI，吸收 SkillDAG）**
  - 支持在 UI 中手动：重命名/新建 Pack、把某 Skill 拖入指定 Pack、手动补充/删除类型化边（含 `depends_on` / `conflicts_with` / `supersedes`）、标记某节点为隐藏/噪音。
  - **Propose-then-Commit 校验与 Append-Only 日志**：所有变更以不可变操作记录追加到 `${PLUGIN_DATA}/overlay.json`，提交前自动执行**硬依赖无环检查**与**冲突非矛盾检查**，支持单步撤销、历史审计与一键「重置为自动推断」。
- [x] **T4.2 「Weave」可复用 Skill-DAG 模板编排器（吸收 SPEM + CUA-Skill）**
  - 允许用户从任意 Pack（甚至跨 ARIS + Design + 独立工具）勾选多个 Skill，按顺序/并行排布 DAG 节点、定义每步的**产物交接契约（输出文件/检查点）**与默认参数，保存为可版本化、可复用的 **Weave Template**（如 `my-paper-to-landing-page`）。
  - 点击运行时，自动构造阶段门控编排 Prompt（明确每步的 Skill 绝对路径、前置产物检查、每阶段渐进加载边界与人工检查点），通过 `sendMessage` 下发执行。
- [x] **T4.3 工作区运行态适配器与子图局部恢复（`state-reader.ts`，吸收 GraSP）**
  - 插件式读取当前工作区的状态文件（首期内置 ARIS 适配器：`.aris/runs/*.json`、`patent/PATENT_STATE.json`、`.aris/paper-talk/PIPELINE_STATE.json`）并校验各阶段声明的磁盘产物文件是否存在。
  - 在 DAG 节点右上角叠加实时状态灯（`done` / `running` / `provisional` / `blocked` / `artifact-ready`）。
  - **子图局部 Resume（$O(d^h)$ 而非整链重跑 $O(N)$）**：当某节点阻塞或修改参数需重跑时，自动计算受影响的下游子图并锁定已完成的上游产物契约，生成「仅重跑受影响子图」的精准 Resume 指令，并在阶段切换处支持开新会话交接防上下文漂移。
- [x] **T4.4 参数预设模板（Run Presets）**
  - 允许为某条 Pipeline 或 Weave Template 保存多套常用参数组合（如 `NeurIPS 投稿严格模式`、`快速 Draft 探索模式`），一键回填表单。
- **✅ M4 验收标准**：可将 3 个原本毫无关联的独立 Skill 编织为带产物契约的 Weave Template 并成功一键触发执行；手工添加会形成硬依赖环的边时被前置拦截并给出明确提示，合法编辑支持一键回滚；在包含 `.aris/runs/` 的项目里打开画布，能准确点亮各阶段状态并仅针对受影响下游子图一键 Resume。

---

### Milestone 5：Phase 3 —— 上下文瘦身（Vault/Preset + 根路由）、AI 辅助与开源生态（约 3.5 ～ 5 天）

> **目标**：从“管理展示好”升级到“实测帮 Agent 省 Token 且提精度”，并沉淀为可开源、可上架、可被其他 agent harness 复用的成熟项目。

- [x] **T5.1 双模式上下文瘦身（`skills.json` 分层暴露 + AERS 风格根路由导出）**
  - **Antigravity 精简上下文模式**：仅修改工作区或受控配置中的 `skills.json`（利用 `include_only` / `exclude`），将大型套件（如 ARIS）默认收敛为仅向模型暴露 L0/L1 顶层入口 Skill，实时对比瘦身前后的首轮 Prompt Token 账单。
  - 配套自动备份与一键还原「全量模式」；配合 M2 的 `search_skill_graph` + `resolve_skill_pipeline` 工具保证顶层 Pipeline 与自然语言任务仍能按需精准加载 1～2 个未暴露的 L2 子 `SKILL.md`。
  - **跨 Harness 根路由导出（吸收 AERS）**：支持将任意 Pack 一键导出为「单根路由 `SKILL.md` + `catalog/skills.json`」结构，直接供 Claude Code / Codex / 自研 Agent Harness 渐进加载，避免启动期平铺爆炸。
- [x] **T5.2 按需 AI 语义聚类与关系提议**
  - 对 `Standalone` 中零引用的松散 Skill 集合，提供「生成 AI 分组/关系提议」按钮（组装摘要 Prompt 发给当前会话或导出结构化 JSON），用户审阅勾选后经 M4 的无环/非矛盾校验写入 `overlay.json`（标记 `llm-inferred` → `manual`）。
- [x] **T5.3 标准化清单导入导出（`skill-pack.json`）**
  - 支持把某套 Skill 的层级、类型化边、产物契约与 Weave Template 导出为轻量 JSON 清单随仓库分享，其他团队成员导入即可零配置还原精准图谱。
- [x] **T5.4 独立 CLI 与 Agent Harness 集成包（`packages/cli`）**
  - 提供 `skill-weave scan --json`、`skill-weave search <query>`、`skill-weave graph --format mermaid|dot`，以及 **5 维静态 CI 体检命令 `skill-weave check`**（检测 Skill 断链、Markdown↔脚本/引用资产漂移、循环与弃用冲突、环境 `compatibility` 项、单 Pack Prompt Token 预算超标），直接赋能你的另一个 agent harness 项目。
- [x] **T5.5 开源文档与发布准备**
  - 完善中英文 `README.md`、架构图、GIF/截图演示、Windows/macOS/Linux 安装指南与单元测试 CI。
- **✅ M5 验收标准**：切换精简 Preset 后系统提示词注入的 Skill 数量与首轮 Token 减少 70%+，且通过 `search_skill_graph` / `/research-pipeline` 仍能完整执行子阶段；`skill-weave check` 可作为独立 CLI 在任意项目运行并检出资产漂移与依赖问题。

---

## 5. 测试与验收基准

| 测试层级 | 测试内容 | 验收标准 |
| :--- | :--- | :--- |
| **单元测试（Vitest）** | 确定性抽取器（含 `order/data/state` 边与 `supersedes/conflicts_with`）、Pack 聚类、环与非矛盾校验、资产漂移体检、参数约束推断、`graph-query` 检索、Windows 路径转 `file:///` | 核心解析器覆盖率 $\ge 85\%$，零误报把普通 URL/命令行 flag 当成 Skill |
| **黄金样本回归测试** | ARIS（链式）、ClaudeKit（星型+断链）、`ui-ux-pro-max`（单体内部结构）、AERS 风格目录、Builtin 与弃用冲突样本 | 五类原型均能稳定输出预期图谱与体检快照 |
| **性能基准** | 扫描 150 个真实 Skill（冷扫描 & 热缓存扫描）及 `search_skill_graph` 检索延迟 | 冷扫描 `< 300ms`；热缓存 `< 30ms`；图谱查询 `< 15ms`；MCP Server 进程启动 `< 500ms` |
| **配对对照评测（吸收 SkillsBench）** | 在代表性多阶段任务（如 ARIS 研究链 / Design 路由）上配对对比「全量平铺加载」vs.「精简 Preset + `search_skill_graph` + 阶段门控启动」 | 首轮 Prompt Skill Token 下降 $\ge 70\%$；路由命中率与阶段完成率不降反升（无漏步）；单阶段失败仅触发下游受影响子图重跑 |
| **Antigravity 真机联调** | Windows 环境下 `aux_pane` / `global` 双入口、暗亮主题切换、打开源文件、当前/新会话发送指令 | 全链路无报错、无白屏、无 CSP 拦截、无内存泄漏 |

---

## 6. 风险登记簿与缓解策略

| 风险项 | 严重度 | 缓解策略 |
| :--- | :---: | :--- |
| **1. 大图连线杂乱（70+ 节点毛线球）** | 高 | 默认按单个 Pack 或选中 Pipeline 聚焦展示；高频公共节点（入度 $\ge 3$）默认收起为节点底部徽章，按需开关展开 |
| **2. `global` 全屏页无 `sendMessage` 能力** | 中 | 严格按 `app.getHostCapabilities()` 渲染动作按钮，全局页主打全景浏览/编辑/体检/复制指令，侧边栏主打一键执行 |
| **3. Windows 路径空格与编码导致 `toggle-aux-pane` 失败** | 中 | 统一 `pathToFileURL()` 规范化，并处理错误回退提示（提供复制绝对路径） |
| **4. 隐藏 L2 子 Skill 导致原生斜杠调用失效** | 高 | Phase 1/2 保持只读不触碰任何配置；Phase 3 仅作为显式 Opt-in 功能，配套 `search_skill_graph` + `resolve_skill_pipeline` 与一键无损回滚 |
| **5. `SKILL.md` 格式极度自由导致解析遗漏** | 中 | 明确“确定性静态解析 + 单体内部下钻 + 可校验手工覆写/Weave 模板 + 按需 AI 提议”四层兜底，不假设所有库都遵守单一格式 |
| **6. 长轨迹指令漂移与过度召回退化（SkillsBench / GraSP）** | 中 | 启动指令采用“阶段门控 + 每阶段最多加载 1～2 个子 Skill + 产物文件验收点”，在长阶段交接处支持新会话切换与子图局部 Resume |
| **7. 宿主私有扩展 API 未来变动** | 低 | `packages/core` 与 Antigravity MCP App 层彻底隔离；所有宿主特有调用集中封装在一个适配模块并做能力降级处理 |

---
