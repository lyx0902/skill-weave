<div align="center">
  <img src="plugin-template/assets/logo.svg" width="72" height="72" alt="SkillWeave Logo" />
  <h1>SkillWeave</h1>
  <p><strong>Antigravity 原生多级 Skill 图谱管理与可视化编排插件</strong></p>
  <p>多源增量扫描、四层有类型依赖图谱、5 维静态健康体检、Weave 跨包编排、参数化启动与断点续跑、上下文瘦身、中英双语工作台、独立 CLI</p>
  <p>v0.2.2 | MIT License | Antigravity MCP App | Node.js &gt;= 20 | Windows / macOS / Linux</p>
  <p><strong>简体中文</strong> | <a href="README_EN.md">English</a></p>
  <p>
    <a href="#日常开发怎么用起来5-个真实场景">日常怎么用</a> |
    <a href="#界面预览">界面预览</a> |
    <a href="#主要功能">主要功能</a> |
    <a href="#快速安装与使用">快速安装</a> |
    <a href="#bge-m3-混合检索配置指南可选进阶">BGE-M3 配置</a> |
    <a href="#面向-agent-的-mcp-工具分层">MCP 工具</a> |
    <a href="#跨平台-cli-与-claude-code--codex--cursor-接入">跨平台 CLI</a> |
    <a href="#配置说明语义模型与数据目录">配置与数据目录</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/hero-workbench.png" alt="SkillWeave 全屏工作台界面预览" width="100%" />
</p>

> 通过官方 MCP App 协议挂载在 Antigravity 左侧栏（全屏视图）与右侧对话侧栏（Side Pane）双入口；**同时完整支持 Claude Code、Codex 与 Cursor**（通过标准 stdio MCP + 物理 Vault 隔离 + 独立 CLI / AERS Root Router 导出）。只读扫描本地多源 `SKILL.md` 仓库，所有手动分组、新增连线与自定义工作流模板均独立保存在 `overlay.json`，**绝不修改任何原始 Skill 文件**。

---

## 日常开发怎么用起来？（5 个真实场景）

装完 SkillWeave 后，不需要改变你原有的写代码或写论文习惯——只需在下面 **5 个最常卡壳的时刻** 用上它，立刻见效：

1. **场景 1：本地 Skill 装了上百个记不住名字，直接说中文大白话精准找工具**
   - **以前**：`.agents/skills/` 里躺着 100 多个纯英文 `SKILL.md`，想把论文做成学术海报或写个暗黑模式管理后台，根本记不住该敲哪个 `/xxx`，还容易误调已弃用的旧版（如 `/paper-poster`）。
   - **现在怎么用**：直接在对话里说大白话——*“用 SkillWeave 找一下帮我做学术会议海报的技能”*。Agent 自动调用 `search_skill_graph`（中英双语 BM25 + 可选 BGE-M3），秒级定位 `/paper-poster-html`，同时顺带警告 `/paper-poster` 已弃用，避免乱读一堆无关文件。

2. **场景 2：把不同套件里的零散 Skill 串成自己的专属 SOP（跨包编排与详情检视）**
   - **以前**：你的 `brand`、`ui-ux-pro-max`、`design-system`、`ui-styling`、`impeccable` 散落在不同包里，每次做网页前端都要自己手动分步催 Agent 先定规范、再写组件、最后验收。
   - **现在怎么用**：打开工作台右上角 **编织（Weave）**（支持 `80%` 主界面比例自适应缩放），把这几个技能串成一套可复用的模板（比如**「网页前端完整工作流」**），填好每步的交接产物（`MASTER.md` → `tokens.css` → `src/`）、人工检查点（Checkpoint）与多行**步骤执行指引**。保存后可随时点击每个工作流删除按钮旁的 **详情** 进入**全宽二级详情页**，一眼核对全部步骤的调用 Skill、实时就绪/隔离/缺失状态、预期产物与执行指引，也可点击 **载入编辑** 原位微调顺序或内容；接新需求时只需填一句目标、点 **当前对话运行**，Agent 就会按阶段自动推进且每步只加载当前那 1 个 Skill。

3. **场景 3：Skill 装太多拖慢响应还烧 Token？一键隔离瘦身，用时再秒拉**
   - **以前**：装了 ARIS（80 个）+ ClaudeKit + 个人工具共 114 个 Skill，每轮开聊先把近 `9,500 Token` 的平铺技能列表塞进上下文，既费额度又拉低路由准确率。
   - **现在怎么用**：打开右上角 **瘦身库（Vault）**，点击 **物理 Vault 硬隔离**——底层原子 Skill 会被安全移出宿主默认扫描区（只保留顶层入口，首轮上下文实测直降 **-85%**），对 Antigravity / Claude Code / Codex / Cursor 全部真生效；干活时 Agent 需要底层技能会自动调用 `load_skill_body` 按需拉取正文（甚至只拉单个章节），想恢复时点 **一键还原** 100% 原位恢复。

4. **场景 4：多阶段长任务做到一半中断了，自动感知磁盘产物从断点续跑**
   - **以前**：写论文、跑实验或写专利经常跨天进行，新开对话后 Agent 不知道昨天跑完的 `PAPER_PLAN.md` 或 `IDEA_REPORT.md` 是否已就绪，容易从第 1 步推倒重来。
   - **现在怎么用**：直接在对话里说 *“用 SkillWeave 检查 `paper-writing` 在当前目录的产物状态，看从哪一步续跑”*（或在工作台右侧 **运行** 面板直接选择断点续跑）。SkillWeave 会自动核验磁盘产物（标出 `[EXISTS]` / `[MISSING]`），跳过已完成的上游阶段，只重跑受影响下游。

5. **场景 5：刚从 GitHub 装完第三方 Skill 包，先花 3 秒做一次“排雷体检”**
   - **以前**：拉了一套热门设计或科研 Skill 包，用到一半 Agent 才报错说引用的 `frontend-design` / `chrome-devtools` 根本没装，或者脚本路径已失效。
   - **现在怎么用**：打开 SkillWeave 左侧点 **告警**，画布立刻以红色虚线标出所有缺失外部依赖与断链脚本，提前决定补装还是绕开；日常使用中如果 Agent 发现新的依赖或冲突，还会通过 `propose_skill_edge` 推到右侧 **编辑** 待审队列，你点一下 **批准入图** 即可安全演进图谱。

### 30 秒上手速查

| 我此刻想做什么 | 直接在对话里这么说 / 在界面点哪里 |
| :--- | :--- |
| 不记得技能名，想找最匹配的工具 | *“用 SkillWeave 找一下帮我做暗黑模式管理后台的技能”* |
| 可视化看清某个大套件的调用层级 | 点击左侧栏 **SkillWeave** → 左侧技能树展开对应 Pack 浏览 DAG |
| 固化或回看自己的跨包开发/科研流水线 | 工作台右上角 **编织（Weave）** → 编排步骤与指引 / 点 **详情** 看全步产物链路或 **载入编辑** → **当前对话运行** |
| 给首轮上下文大瘦身（省 80%+ Token） | 工作台右上角 **瘦身库（Vault）** → **物理 Vault 硬隔离**（随时可一键还原） |
| 接着昨天的长任务继续往下跑 | *“用 SkillWeave 解析 `paper-writing` 并检查当前目录产物看从哪步续跑”* |
| 排查新装 Skill 包有没有缺依赖 | 打开工作台 → 左上角点 **告警** 筛选，右侧直接看逐条诊断 |

---

## 界面预览

<table>
  <tr>
    <th width="50%">5 维依赖体检、幽灵缺失节点与深色主题</th>
    <th width="50%">动态参数表单、阶段门控与一键启动台</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-diagnostics-dark.png" alt="暗黑主题下的路由器依赖图与缺失 Skill 体检告警" width="100%" />
      <p>跟随客户端自动切换深色与浅色主题；按「告警」一键筛选异常 Skill，画布中以红色虚线直观标出被引用但未安装的幽灵依赖节点（如 <code>frontend-design</code>、<code>chrome-devtools</code>），右侧同步列出逐条修复建议。</p>
    </td>
    <td>
      <img src="docs/images/card-runner.png" alt="参数化管线启动台与阶段选择" width="100%" />
      <p>自动解析 <code>SKILL.md</code> 中的参数声明、默认值、枚举约束与阶段列表，以表单方式填写运行参数、指定起始阶段或开启阶段门控，一键发送至当前对话、后台新会话或复制规范指令。</p>
    </td>
  </tr>
  <tr>
    <th>Weave 编排工作室：跨套件编织、载入编辑与步骤指引</th>
    <th>Vault 瘦身库：双模式隔离压缩首轮 Prompt Token</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-weave-studio.png" alt="Weave 跨套件自定义 DAG 模板编排工作台（支持载入编辑、步骤排序、执行指引与详情入口）" width="100%" />
      <p>弹窗默认以 <strong>80% 主界面比例</strong> 随窗口等效缩放。左侧支持新建或<strong>载入编辑</strong>已有模板，逐步骤调整顺序（<code>↑</code>/<code>↓</code>）、填写预期产物、并行组、人工检查点与多行<strong>执行指引</strong>；右侧每个已保存模板均在「删除」旁提供 <strong>详情</strong> 入口，支持一键运行或复制启动指令。</p>
    </td>
    <td>
      <img src="docs/images/card-vault-slim.png" alt="Vault 双模式上下文瘦身预览与 AERS 根路由导出" width="100%" />
      <p>针对大型 Skill 套件（如 ARIS 80 个 Skill），直观预览分层暴露方案（本例节省 <strong>82.5%</strong> 首轮 Token），提供<strong>物理 Vault 硬隔离</strong>（跨 Antigravity / Claude Code / Codex / Cursor 真生效）与工作区 <code>skills.json</code> 软过滤双模式，并支持一键无损还原与 AERS 根路由包导出。</p>
    </td>
  </tr>
  <tr>
    <th>Weave 工作流全宽详情页：完整步骤、状态与产物交接</th>
    <th>对话右侧辅助面板（aux_pane）与单体 Skill 内部资产下钻</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-weave-detail-full.png" alt="Weave 工作流全宽二级详情页完整长截图：展示网页前端完整工作流 5 步调用 Skill、实时状态、预期产物、检查点与执行指引" width="100%" />
      <p>点击已保存工作流的 <strong>详情</strong> 按钮展开全宽二级详情页：顶部汇总描述、版本号、步数/产物/检查点统计、<strong>实时 Skill 健康度</strong>（已就绪 / <code>VAULT</code> / 缺失）与快捷启动栏；下方编号时间线完整呈现每步调用的 <code>/skillId</code>、高亮<strong>预期产物</strong>、<code>⏸ 人工检查点</code> 与多行<strong>执行指引</strong>，支持一键 <strong>载入编辑</strong>。</p>
    </td>
    <td>
      <img src="docs/images/card-aux-pane-detail.png" alt="对话右侧辅助面板窄屏自适应布局与 ui-ux-pro-max 单体内部结构资产下钻" width="100%" />
      <p>在对话右侧 <code>+</code> 辅助面板中自动切换为紧凑三栏分 Tab 视图（<code>技能树 / 图谱 / 详情与运行</code>），边聊边查不挤占主对话区；面对含大量内置脚本与数据集的单体 Skill（如 <code>ui-ux-pro-max</code>），可在「内部结构」中直览 22 项内部路由与 <code>scripts/</code>、<code>data/</code> 资产并一键打开源码。</p>
    </td>
  </tr>
  <tr>
    <th>无侵入 Overlay 覆写编辑与 DAG 无环校验</th>
    <th>中英双语实时切换与列表/Token 账单视图</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-edit-overlay.png" alt="右侧编辑栏与 Propose-then-Commit 类型化边覆写" width="100%" />
      <p>无需改动原文件即可调整 Skill 所属套件、隐藏冗余技能或增删类型化依赖边；写入前自动执行无环校验与冲突非矛盾校验，完整记录 Append-Only 操作日志并支持一键撤销与重置。</p>
    </td>
    <td>
      <img src="docs/images/card-en-list.png" alt="英文界面与列表视图展示角色与 Token 占用" width="100%" />
      <p>顶栏一键切换「简体中文 / English」，无需重启；支持在交互式有向图画布与结构化列表视图间自由切换，快速检索角色分布、Token 体积占比与异常条目。</p>
    </td>
  </tr>
</table>

---

## 为什么需要 SkillWeave

当本地积累了 50～2,000+ 个 `SKILL.md`（如科研流水线 ARIS、设计套件 ClaudeKit、内建工具与个人技能）时，原生扁平列表很快会遇到 3 个典型痛点：

1. **看不清上下游层级**：L0 总管线 → L1 子工作流 → L2 原子技能的调用链、路由器扇出关系与阶段产物交接全部混排在一起，难以判断该从哪个入口触发。
2. **断链与漂移静默失败**：Skill 中引用了未安装的外部依赖、正文提到的 `references/*.md` 或 `scripts/*` 文件在磁盘缺失、或者新旧版本并存弃用，往往要等 Agent 跑到一半报错才发现。
3. **首轮提示词膨胀拖垮路由**：实证研究（SkillsBench、GraSP、SkillDAG）表明，把几十上百个底层 Skill 平铺注入系统上下文，不仅浪费大量 Token，还会显著降低模型选对 Skill 的准确率。

**SkillWeave** 将零散的 `SKILL.md` 静态编译为可交互的四层有类型有向图，既为人类提供直观的可视化工作台，也为 AI Agent 提供精准的按需图谱检索接口。

---

## 主要功能

- **多源毫秒级增量扫描**：自动汇总工作区（`.agents/skills` 与 `skills.json`）、用户全局目录（`~/.agents/skills`、`~/.gemini/config/skills`）、已安装插件、Antigravity 内建技能及 AERS `catalog/skills.json`。内置内容指纹缓存，实测 114 个真实 Skill 冷扫描 `< 260ms`、热缓存 `< 15ms`。
- **六路确定性抽取与四层语义图谱**：零 LLM 成本自动还原 `order`（顺序 / 分支 / 路由）、`data`（阶段产物传递）、`state`（硬依赖 / 调用）与 `relation`（替代 / 冲突 / 相似）四类关系边，并准确区分路由表与对比表，避免误连。
- **5 维静态健康体检与 Token 预算账单**：一键扫描缺失外部 Skill、Markdown 正文与本地脚本/参考文件的漂移、依赖环路、已弃用或冲突变体、环境前提依赖，同时统计每个套件与单个 Skill 的 Prompt / 正文 Token 占用。
- **双入口自适应三栏工作台**：
  - **左栏多级技能树**：自动聚包（ARIS / ClaudeKit / Builtin / Plugin / Standalone）、L0→L1→L2 嵌套展开、Token 徽标与「全部 / 管线 / 工作区 / 告警」快捷筛选。
  - **中栏自适应画布与列表**：基于 Dagre 的交互式 SVG 有向图（缩放、拖拽、一键居中适配、高频公共工具自动折叠防毛线球、悬停高亮完整上下游链路）+ 结构化列表双视图。
  - **右栏详情、运行台与编辑器**：支持源码一键打开、单体内部资产下钻、动态参数表单与预设保存、**子图局部断点续跑**（探测磁盘已有产物，跳过上游已完成阶段只重跑受影响下游）以及无侵入覆写编辑。
- **Weave 跨包编排工作室与全宽工作流详情页**：突破单个套件边界，在 **80% 主界面比例自适应缩放** 的宽敞工作台中把任意已安装 Skill 串联为自定义多阶段 DAG 模板，支持步骤排序（`↑`/`↓`）、每步**执行指引（`instructions`）**、产物契约（`artifactOutput`）、并行组与人工检查点（`checkpoint`）。每个已保存模板均支持一键进入**全宽二级详情页**查看完整步骤时间线、实时依赖状态与预期产物，并支持**载入编辑**原位更新或直接一键启动。
- **Vault 上下文瘦身与生态互通**：支持预览并应用工作区 `skills.json` 分层暴露（通常减少 70%–85% 首轮 Prompt Token，自动 `.bak` 备份与一键恢复）、导出 AERS 风格根路由包、导入导出 `skill-pack.json` 分享团队编排，以及为散落 Standalone Skill 生成 AI 语义聚类提示词。
- **原生中英双语切换**：工作台顶栏提供实时 `中 / EN` 切换按钮，覆盖导航、图例、体检告警、编排弹窗与瘦身库全部文案。

---

## 快速安装与使用

> 环境要求：已安装 Antigravity，且本机具备 **Node.js `>= 20`**（从源码构建安装还需 **npm `>= 10`**）。无需在插件市场上架或注册，安装到本地插件目录即可自动发现启用。

### 方式一：发给 Agent 自动安装（推荐）

直接将下面这段提示词发给 Antigravity（或其他可执行本地命令的编码 Agent）：

> 请帮我克隆并安装 SkillWeave 插件（`https://github.com/lyx0902/skill-weave` ）。先阅读 `README.md`，依次执行 `npm install`、`npm run build`、`npm run install:plugin`，最后运行 `node scripts/reload-mcp.mjs --verify` 热重载并确认 14 个 MCP 工具状态为 `MCP_SERVER_STATUS_READY`。不要改动我原有的任何 `SKILL.md` 文件。

### 方式二：命令行手动构建与安装

```bash
# 1. 克隆仓库并安装依赖
npm install

# 2. 构建核心引擎、单文件前端 UI、MCP Server 与独立 CLI
npm run build

# 3. 正式安装至 Antigravity 插件目录（~/.gemini/config/plugins/skill-weave/）
# 装完后产物完全自包含，删掉源码仓库也不影响正常使用
npm run install:plugin
```

> 安装完成后，直接**重启 Antigravity**（或在设置页刷新 MCP 服务）即可生效。
> 若你是直接在 Antigravity Agent 内置终端中运行，可执行 `node scripts/reload-mcp.mjs --verify` 免重启热重载；若你在做插件二次开发，可用 `npm run install:plugin:dev` 让前端 UI 重建后直接生效。

### 方式三：下载 Release 免构建 ZIP 包（无需 `npm install`）

如果你拿到的是打包好的 `skill-weave-v0.2.2.zip`（开发者可运行 `npm run package:release` 一键生成），解压后无需编译，直接运行对应安装脚本（或将解压出的 `skill-weave/` 文件夹直接复制到 `~/.gemini/config/plugins/skill-weave/`），然后重启 Antigravity 即可：

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux
sh ./install.sh
```

### 双入口打开方式

安装完成后，可以通过 Antigravity 的两个原生入口使用 SkillWeave：

| 入口位置 | 视图模式 | 适用场景 |
| :--- | :--- | :--- |
| **左侧主导航栏 → SkillWeave** | 全屏工作台（`global`） | 全景浏览大中型 Skill 图谱、排查依赖告警、编排 Weave 模板、配置 Vault 上下文瘦身 |
| **对话右侧 `+` 面板 → SkillWeave** | 对话侧栏（`aux_pane`） | 边聊天边查图、一键在侧栏打开目标 `SKILL.md`、直接将编排指令发送至当前对话或后台新会话 |

### 更新与卸载

- **开发期热更新**：开发模式下（`npm run install:plugin:dev`）修改前端代码后直接运行 `npm run build` 刷新即可；修改服务端代码后再执行一次 `npm run install:plugin:dev` 并重载 MCP。
- **一键打分发包**：运行 `npm run package:release`，会在 `dist/release/` 下生成自包含的 `skill-weave-v<version>.zip` 与 `.sha256` 校验文件，可直接上传 GitHub Releases 或发给他人使用。
- **完全卸载**：运行 Release 包中的 `uninstall.ps1` / `uninstall.sh`，或手动删除 `~/.gemini/config/plugins/skill-weave/` 目录并重启 Antigravity。若需同时清理自定义模板与覆写记录，再删除 `~/.gemini/antigravity/plugin_data/skill-weave/`；**卸载不会影响任何原始 Skill 与聊天记录**。

---

## 面向 Agent 的 MCP 工具分层

为避免插件自身占用过多模型上下文，SkillWeave 严格遵循 **模型工具极简（5 个）、交互工具私有（9 个）** 的设计原则：

| 可见性 | 工具名 | 用途说明 |
| :--- | :--- | :--- |
| **模型可见** | `open_skill_hub` | 打开 SkillWeave 可视化工作台，可指定聚焦某个套件 `packId` 或技能 `skillName` |
| **模型可见** | `search_skill_graph` | **字段加权 BM25 + 中英双语词桥 + 离线别名 + 可选 BGE-M3 混合检索**，返回精确路径、前置依赖、所属阶段与弃用/冲突告警 |
| **模型可见** | `resolve_skill_pipeline` | 解析 Pipeline/Router 的有序阶段与依赖，并在提供 `workspaceRoot` 时**实检磁盘契约产物状态**，直接给出推荐断点续跑阶段 |
| **模型可见** | `load_skill_body` | 安全拉取任意激活或 **Vault 物理隔离目录** 中的 `SKILL.md` 正文（支持传 `section` 仅读指定标题段落，进一步节省 Token） |
| **模型可见** | `propose_skill_edge` | Agent 执行期发现新依赖/冲突时，经 DAG 无环与非矛盾校验后写入待审提案队列，用户在侧边栏一键批准入图 |
| **仅 UI 可见（9 个）** | `app_ping`、`app_scan_graph`、`app_read_skill_detail`、`app_save_overlay`、`app_build_invocation`、`app_read_run_state`、`app_context_slim`、`app_manifest_and_ai`、`app_manage_proposals` | 仅供工作台前端内部调用（`visibility: ["app"]`），不进入模型工具列表，零额外提示词开销 |

---

## 实测基准评测（114 个真实 Skill · 45 条五类查询）

基于本机 114 个真实安装 Skill（ARIS 80 + Builtin 16 + Standalone 9 + ClaudeKit 7 + Plugins 2）运行 `node scripts/eval-paired.mjs --hybrid`（覆盖 12 条中文口语意图、10 条英文模糊描述、8 条弃用/缺失依赖告警、10 条跨包多阶段管线，以及 5 条故意绕开内置词桥的零词桥中文语义难题）：

| 评测指标 | v0.1 字面匹配基线 | v0.2 BM25 + 双语词桥 | v0.2 + BGE-M3 混合（RRF） |
| :--- | :---: | :---: | :---: |
| **Top-1 命中率** | 55.6% (25/45) | 80.0% (36/45) | **91.1% (41/45)** |
| **Ret@5 召回率** | 68.9% (31/45) | 88.9% (40/45) | **97.8% (44/45)** |
| **MRR@5** | 0.611 | 0.835 | **0.941** |
| **中文口语意图 Top-1 / Ret@5** | 50.0% Ret@5 | 100.0% Ret@5 | **100.0% / 100.0% (12/12)** |
| **零词桥冷门中文 Ret@5** | 0.0% (0/5) | 0.0% (0/5) | **80.0% (4/5)** |
| **弃用 / 缺失依赖拦截率** | - | **100.0% (7/7)** | **100.0% (7/7)** |
| **本地单次检索延迟** | 1.23 ms | 3.79 ms | **4.06 ms**（向量缓存命中） |
| **首轮 Prompt Token 瘦身（全库 / ARIS）** | 9,493 / 6,455 tok | **1,389 / 1,129 tok** | **-85.4% / -82.5%** |

> 默认开箱即用纯本地 `BM25 + 中英双语词桥`（零依赖、毫秒级）。如果你经常用很口语化的中文查纯英文 Skill，推荐按下方配置免费的 **BGE-M3** Embedding API 开启 `BM25 + BGE-M3` 混合检索。

---

## BGE-M3 混合检索配置指南（可选进阶）

SkillWeave 支持接入任意 **OpenAI 兼容 `/v1/embeddings` 接口**（例如 [SiliconFlow 硅基流动](https://cloud.siliconflow.cn/) 免费提供的 `BAAI/bge-m3`、或本地 Ollama / vLLM 部署的 BGE-M3）。配置后系统会在首次查询时将本地全部 Skill 向量化并持久化缓存在 `embeddings-cache.json` 中（114 个 Skill 约 3.6 秒完成），后续只对增量改动的 `SKILL.md` 重新嵌入。

### 第 1 步：创建 `.env` 配置文件

复制仓库根目录的 [.env.example](.env.example) 为 `.env`，按你的需求放到以下位置之一（**两个都存在时，当前项目 `.env` 优先于全局目录，环境变量优先于文件**）：

- **全局所有项目生效（推荐）**：`~/.gemini/antigravity/plugin_data/skill-weave/.env`（Windows 为 `C:\Users\<你的用户名>\.gemini\antigravity\plugin_data\skill-weave\.env`）
- **仅在当前仓库生效**：`<workspace>/.env`（已被 `.gitignore` 屏蔽，不会误提交到 Git）

填入以下内容（以 SiliconFlow 免费 `BAAI/bge-m3` 为例）：

```dotenv
SKILL_WEAVE_EMBEDDING_BASE_URL=https://api.siliconflow.cn/v1
SKILL_WEAVE_EMBEDDING_API_KEY=sk-你的密钥
SKILL_WEAVE_EMBEDDING_MODEL=BAAI/bge-m3
SKILL_WEAVE_EMBEDDING_TIMEOUT_MS=8000
```

> 也兼容别名环境变量 `BGE_M3_API_URL`、`BGE_M3_API_KEY`、`BGE_M3_MODEL`；若使用自建本地 vLLM / OneAPI / OpenRouter 等兼容接口，只需替换对应的 `BASE_URL`、`API_KEY` 与模型名即可。

### 第 2 步：预热向量缓存并验证生效

在仓库根目录运行评测脚本，一次性完成全库向量建库并对比效果：

```bash
node scripts/eval-paired.mjs --hybrid
```

看到如下输出即代表 **BGE-M3 混合检索已真正生效**（生成的 `embeddings-cache.json` 会直接被 Antigravity 里的 `search_skill_graph` 工具复用，无需重启客户端）：

```text
Warming BGE-M3 embedding cache (BAAI/bge-m3 @ https://api.siliconflow.cn/v1)...
  OK in 3647 ms: 114 newly embedded, 0 loaded from disk cache (.../embeddings-cache.json).
=== SkillWeave v0.2 Paired Evaluation (45/45 queries | BGE-M3 active: 45/45) ===
```

### 第 3 步：日常使用与常见问题排查

- **自动静默降级**：如果未配置 `.env`、断网或接口超时/限流，SkillWeave 会自动无缝退回纯本地 `BM25 + 中英双语词桥`（`~4 ms`），**绝不会阻塞或报错中断你的对话**。
- **使用 SiliconFlow 遇到 `HTTP 429: RPM limit exceeded` 怎么办？**
  1. `api.siliconflow.cn` 是国内直连服务；如果你开了代理/VPN 的全局或 TUN 模式，共享机房节点的出口 IP 很容易触发硅基流动网关的合并 IP 限流（表现甚至连 `/v1/user/info` 都报 429）。请在代理规则中将 `siliconflow.cn` 设为 **DIRECT（直连）** 后重试；
  2. SkillWeave 已内置 `batchSize=32` 批量嵌入、批间 600ms 缓冲、逐批断点缓存以及 HTTP 429 自动指数退避重试，正常直连下全库 114 个 Skill 建索引仅消耗 **4 次请求**。
- **在对话中确认当前模式**：让 Agent 调用 `search_skill_graph` 时，返回首行会明确标注 `(bm25+bge-m3)` 或 `(bm25-local)`，一眼即可确认混合检索是否激活。

---

## 跨平台 CLI 与 Claude Code / Codex / Cursor 接入

除 Antigravity 原生插件外，SkillWeave 的 MCP Server（`dist/server.mjs`）与独立 CLI（`dist/cli.mjs`）完全脱离特定宿主，可直接接入 **Claude Code、Codex CLI、Cursor** 等任意支持 stdio MCP 的编程 Agent：

```json
{
  "mcpServers": {
    "skill-weave": {
      "command": "node",
      "args": ["/path/to/skill-weave/dist/server.mjs", "--data-dir=/path/to/skill-weave-data"]
    }
  }
}
```

配合 **物理 Vault 隔离 + `load_skill_body`** 或 **AERS Root Router 导出**，即可在任意 Agent Harness 中获得真实的首轮 Token 压缩与按需技能加载：

```bash
# 扫描本地 Skill 并输出套件与 Token 汇总（加 --json 便于脚本消费）
node dist/cli.mjs scan
node dist/cli.mjs scan --workspace /path/to/repo --json

# 类型化图谱检索（BM25 + 中英双语词桥，返回匹配项、前置依赖与冲突告警）
node dist/cli.mjs search "帮我把论文做成学术海报" --json

# 导出 Mermaid 流程图或 Graphviz DOT 拓扑图
node dist/cli.mjs graph --pack aris --format mermaid
node dist/cli.mjs graph --skill paper-writing --format dot

# 5 维静态健康检查（存在缺失依赖，或 --strict 下有告警/超出 Token 预算时返回退出码 1）
node dist/cli.mjs check --max-pack-tokens 8000 --strict

# 预览上下文瘦身 Token 收益 & 导出 AERS 风格根路由包
node dist/cli.mjs slim-preview --pack aris
node dist/cli.mjs export-router --pack aris --out ./aris-router
```

---

## 配置说明、语义模型与数据目录

<details>
<summary><strong>展开查看扫描目录来源、四层语义边定义、数据存储路径与开发验证命令</strong></summary>

### 1. 自动扫描来源

| 来源范围 | 默认路径 | 说明 |
| :--- | :--- | :--- |
| 工作区级 | `<workspace>/.agents/skills/`（及 `skills.json`）、`.claude/skills/`、`.codex/skills/`、`.cursor/skills/` | 优先识别 `.agents/skills` 并自动兼容 Claude Code / Codex / Cursor 工作区技能 |
| 用户全局级 | `~/.agents/skills/`、`~/.gemini/config/skills/`、`~/.claude/skills/`、`~/.codex/skills/`、`~/.cursor/skills/` | 自动跨客户端发现个人安装的技能套件（如 ARIS、ClaudeKit、Impeccable 等），同名按优先级自动去重 |
| 插件扩展级 | `~/.gemini/config/plugins/*/skills/` | 自动归类到对应插件命名空间 |
| 系统内建级 | `~/.gemini/antigravity/builtin/skills/` | 只读扫描 Antigravity 内建技能 |
| AERS 目录索引 | `catalog/skills.json` | 自动兼容 AERS 风格分级目录结构 |

### 2. 四层有类型语义边

| 语义层 | 边类型 | 含义与来源 |
| :--- | :--- | :--- |
| `order`（执行顺序） | `sequence`、`branch`、`route` | 阶段串行流程、条件分支与路由表扇出 |
| `data`（产物数据流） | `artifact_flow` | 上游产出文件（如 `MASTER.md`、`tokens.css`）与下游输入契约 |
| `state`（硬依赖状态） | `requires`、`calls` | 显式前置依赖与阶段内部工具/子技能调用 |
| `relation`（版本与互斥） | `supersedes`、`conflicts_with`、`similar_to` | 新旧替代、互斥冲突（覆写加边时防矛盾）与对比表相似关系 |

### 3. 数据存储与环境变量

| 路径 / 变量 | 说明 |
| :--- | :--- |
| `~/.gemini/config/plugins/skill-weave/` | 插件安装目录（含 `plugin.json`、`mcp_config.json`、`dist/server.mjs` 等） |
| `~/.gemini/antigravity/plugin_data/skill-weave/overlay.json` | 独立持久化的 v2 覆写文档（保存自定义套件归属、手动边、Weave 模板、参数预设与可撤销日志） |
| `SKILL_WEAVE_APP_HTML` | 开发模式（`--dev`）指向 `packages/ui/dist/app.html`，支持改完前端直接刷新生效 |
| `SKILL_WEAVE_DATA_DIR` | 自定义插件数据持久化目录（默认由 Antigravity `${PLUGIN_DATA}` 传入） |

### 4. 开发与测试验证命令

```bash
npm run typecheck              # 全 4 个子包（core / server / ui / cli）严格 TypeScript 类型检查
npm test                       # 运行 Vitest 单元测试与真实场景黄金集回归测试
node scripts/bench-scan.mjs    # 冷扫描 / 热缓存扫描性能基准测试
node scripts/eval-paired.mjs   # 上下文瘦身与路由精准度配对评测脚本
```

</details>

---

## 开源协议与文档

- **开源协议**：MIT License
- **架构设计**：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **演进规划与改进记录**：[docs/IMPROVE.md](docs/IMPROVE.md)
- **里程碑与路线图**：[docs/PLAN.md](docs/PLAN.md)
- **相关调研参考**：[docs/skill-graph-references.md](docs/skill-graph-references.md)
