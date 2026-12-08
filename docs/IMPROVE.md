# SkillWeave v0.2.0 演进规划与改进方案（IMPROVE）

> 本文档整理了针对 SkillWeave v0.1.0 源码审查后的 5 项关键短板分析与工程落地方案，按 **Wave 1 → Wave 2 → Wave 3** 顺序推进，目标是在保持插件轻量（零重型运行时依赖、模型侧工具极简）的前提下，补齐中英混合高精度检索、跨 Harness 真瘦身闭环、运行态产物自动感知与半自动图谱进化。

---

## 一、v0.1.0 核验发现的 5 项关键改进点

| # | 问题域 | v0.1.0 现状短板 | v0.2.0 目标态 |
| :-: | :--- | :--- | :--- |
| **1** | **检索精度（`graph-query.ts`）** | 仅靠英文词 + 中文 2-gram/单字字面 `includes` 打分，中文口语意图查纯英文 Skill 易漏召或被单字噪声干扰 | **字段加权 BM25 + 内置中英技术词桥 + 离线 `aliases.json` 别名索引 + 可选 BGE-M3 向量 RRF 混合检索** |
| **2** | **真瘦身闭环（`context-slimmer.ts`）** | 向 `.agents/skills.json` 写顶层 `include_only`/`exclude`：① 未按官方 `entries[]` Schema；② 无法过滤全局 `~/.agents/skills/`，对全局大包未真正拦截 | **修复官方 `entries[]` 软过滤 + 新增跨 Harness 物理 Vault 隔离（无损一键还原）+ `load_skill_body` 模型拉取工具** |
| **3** | **模型侧运行态与图谱进化（`tools-model.ts`）** | `resolve_skill_pipeline` 仅返回静态拓扑；`validateProposedEdge` 仅服务 UI，Agent 无法在执行期反馈新发现的依赖或冲突 | **`resolve_skill_pipeline` 增加工作区磁盘产物实检与推荐续跑点 + 新增 `propose_skill_edge` 待审提案队列与 UI 一键审批** |
| **4** | **评测说服力（`eval-paired.mjs`）** | 仅 5 条精准英文查询，过于“送分”，缺乏量化对比 | **扩充至 40 条四象限评测集（中文口语 / 英文模糊 / 弃用冲突 / 跨包管线），自动输出 v0.1 vs v0.2 对比指标表** |
| **5** | **工程卫生与跨平台传播** | `.idea/` 曾被早期提交带入 Git 索引；README 强绑定 Antigravity，低估对 Claude Code / Codex / Cursor 的通用价值 | **移出 `.idea/` 追踪 + 补齐 `.env.example` + README 顶部强化跨 Harness / CLI 接入指引与实测数据表** |

---

## 二、分波次实施计划

### Wave 1：工程卫生 + BM25/双语/BGE-M3 混合检索引擎 + 40 条硬核评测

- [x] **T1.1 工程卫生清理**
  - 执行 `git rm -r --cached .idea` 清理 Git 索引中的 IDE 文件（保留本地配置）。
  - 在 `.gitignore` 增加 `.env`、`.env.local`，新增 `.env.example` 规范 BGE-M3 环境变量入口。
- [x] **T1.2 语义索引与 BGE-M3 混合检索模块（`packages/core/src/semantic-search.ts`）**
  - 实现轻量零依赖 `.env` 读取器与 OpenAI 兼容 Embedding 客户端（默认适配 `BAAI/bge-m3`）：
    - `SKILL_WEAVE_EMBEDDING_BASE_URL`（兼容 `BGE_M3_API_URL`）
    - `SKILL_WEAVE_EMBEDDING_API_KEY`（兼容 `BGE_M3_API_KEY`）
    - `SKILL_WEAVE_EMBEDDING_MODEL`（默认 `BAAI/bge-m3`）
  - 向量持久化缓存 `${PLUGIN_DATA}/embeddings-cache.json`（按 `contentHash` 增量更新），查询阶段使用余弦相似度 + **倒数排名融合（RRF）** 与 BM25 结果合并；未配置 `.env` 时自动静默降级为纯本地检索，零报错、零延迟惩罚。
  - 支持 `${PLUGIN_DATA}/aliases.json` 离线中英文别名缓存，并在 `ai-assist.ts` 提供别名批量生成 Prompt。
- [x] **T1.3 字段加权 BM25 + 中英技术词桥（`packages/core/src/graph-query.ts`）**
  - 替换字面累加打分为标准 BM25（IDF + 长度归一化 + 字段权重 `id/name > aliases > description > headings > packId`），去除中英文高频停用词单字噪声。
  - 内置轻量中英领域同义词桥（涵盖科研写作、海报、幻灯片、公式证明、引用核查、专利、网页前端/设计系统/Tailwind/无障碍、构建排错、GPU 实验等）。
  - 同步函数 `querySkillGraph` 保持毫秒级零异步开销，并新增异步 `querySkillGraphHybrid` 供 MCP Server 在配置了 BGE-M3 时透明启用混合召回。
- [x] **T1.4 40 条四象限评测基准（`scripts/eval-paired.mjs`）**
  - 覆盖：12 条中文口语意图 + 10 条英文模糊描述 + 8 条弃用/冲突/缺失依赖检测 + 10 条跨包/多阶段管线与子图续跑评测。
  - 支持 `--fixture`（CI 可复现黄金库）与本机真实库双模式，输出 `v0.1 Legacy` vs `v0.2 BM25+Bridge`（及可选 `+BGE-M3`）对比指标表。

### Wave 2：物理 Vault 真瘦身 + 官方 `skills.json` Schema + `load_skill_body`

- [x] **T2.1 修复工作区 `skills.json` 软过滤 Schema（`packages/core/src/context-slimmer.ts`）**
  - 严格遵循 Antigravity 官方 `json_configs.md` 规范，生成 `entries: [{ path: ".agents/skills", include_only, exclude }]` 结构并保留 `.bak` 自动备份与还原。
- [x] **T2.2 跨 Harness 物理 Vault 隔离与一键无损还原（`context-slimmer.ts` + `scanner.ts`）**
  - `applyVaultIsolation(dataDir, snapshot, preview)`：仅对用户级可移动原子 Skill（排除 `builtin`、`plugin`、`skill-weave` 自身与已保留入口）执行跨盘安全移动至 `${dataDir}/vault/<packId>/<skill>/`，并原子写入 `${dataDir}/vault-manifest.json` 记录原路径与迁移时间。
  - `restoreVaultSkills(dataDir, skillIds?)`：按清单一键无损还原至原路径（支持按包或全量恢复）。
  - `scanner.ts` 自动扫描 Vault 目录并标记 `vaulted: true`、`originalDirPath`，保证隔离后的 Skill 在图谱、检索与编排中仍全量可见，但所有外部 Harness 宿主（Antigravity / Claude Code / Codex / Cursor）启动时不再加载，实现真实的首轮 `-70% ~ -85%` Prompt Token 降低。
- [x] **T2.3 模型侧第 4 个工具：`load_skill_body({ skillId, section? })`（`packages/server/src/tools-model.ts`）**
  - 经 `allowedRoots`（自动包含 Vault 目录）路径安全校验，返回目标 Skill 的完整 `SKILL.md` 正文或指定标题章节，彻底打通「只暴露入口 → 图谱查到隔离技能 → MCP 按需拉取正文」闭环。
- [x] **T2.4 前端 Vault 弹窗与节点徽标升级（`packages/ui`）**
  - 在 `SkillTree`、`GraphCanvas` 标识 `VAULT` 隔离态；在 `WeaveEditor` 的 Vault 弹窗提供「物理 Vault 隔离（推荐 · 跨 Harness 真生效）」与「工作区 `skills.json` 软过滤」双模式操作与一键还原。

### Wave 3：产物门控自动感知 + 半自动图谱进化 + 跨 Harness 文档发布

- [x] **T3.1 `resolve_skill_pipeline` 升级工作区产物实检**
  - 支持可选 `workspaceRoot` 参数，调用 `state-reader.ts` 实时核验每个阶段的契约产物是否存在于磁盘，输出 `[EXISTS]` / `[MISSING]` 明细、已完成阶段与推荐续跑起点 `recommendedResumeStage`。
- [x] **T3.2 模型侧第 5 个工具：`propose_skill_edge` 与待审提案队列**
  - Agent 调用 `propose_skill_edge({ source, target, kind, reason, artifact? })` 时，先经 `validateProposedEdge` 校验无环与非矛盾，通过后写入 `${PLUGIN_DATA}/pending-proposals.json`（不直接修改 `overlay.json`）。
  - 新增 `app_manage_proposals`（`list` / `approve` / `reject`）并在前端顶栏与「编辑」面板展示待审提案，用户点击 **批准** 后经 Append-Only 日志合入 `overlay.json`（支持随时 Undo）。
- [x] **T3.3 单元测试、跨 Harness 文档与实测基准收口**
  - 补全 BM25/双语/RRF 混合检索、Vault 隔离还原、`load_skill_body`、`resolve_skill_pipeline` 产物检测、`propose_skill_edge` 审批流全套单测。
  - 更新 `README.md`、`README_EN.md`、`docs/ARCHITECTURE.md`，顶部增加 Claude Code / Codex / Cursor 通用接入方式并贴入 40 条实测对比表。
  - 执行 `npm run build`、`npm run typecheck`、`npm test`、更新本地插件并验证 5+9（共 14 个）MCP 工具就绪。

---

## 三、模型侧 MCP 工具最终预算（克制控制在 5 个）

| # | 工具名 | 作用 | 引入阶段 |
| :-: | :--- | :--- | :---: |
| 1 | `open_skill_hub` | 打开可视化 SkillWeave 工作台 | v0.1 |
| 2 | `search_skill_graph` | BM25 + 中英词桥 + 别名 + 可选 BGE-M3 混合图谱检索 | v0.1 → **v0.2 升级** |
| 3 | `resolve_skill_pipeline` | 管线阶段解析 + 工作区磁盘产物实检与推荐续跑点 | v0.1 → **v0.2 升级** |
| 4 | `load_skill_body` | 安全读取激活或 Vault 隔离目录中的 `SKILL.md` 正文/指定章节 | **v0.2 新增** |
| 5 | `propose_skill_edge` | 提交经过无环校验的新依赖/冲突边提案至人工审批队列 | **v0.2 新增** |

---

## 四、后续交互体验增强（Weave 详情页与响应式缩放）

在 v0.2.1 跨 Harness 发现机制与发布流水线落地之后，针对日常高频使用的 Weave / Vault 工作台补充了三项纯前端交互升级（零后端协议改动）：

- [x] **Weave 全宽二级工作流详情页（`WeaveEditor.tsx` + `app.css` + `i18n.tsx`）**
  - 在「已保存的 Weave 模板」列表每条记录的 `删除` 按钮旁新增 `详情 / Details` 入口，点击后弹窗主体切换为全宽二级详情页。
  - 顶部汇总模板描述、版本号、步数/产物/检查点统计与实时依赖健康度（关联 `graph.nodes` 区分已就绪 / `VAULT` 已隔离 / 缺失告警），并内置任务输入框与一键运行栏。
  - 主体以编号时间线清晰呈现每一步调用的 `/skillId`、套件/角色标签、高亮预期产物（`artifactOutput`）、人工检查点（`checkpoint`）、并行组（`parallelGroup`）与多行执行指引（`instructions`）。
- [x] **编排闭环补齐（载入编辑 + 步骤排序 + 指引输入）**
  - 支持从详情页一键 **载入编辑** 回填左侧编排器原位更新模板（保留原 `id`/`version`/`createdAt`），补充步骤 `↑`/`↓` 排序按钮，并为每个步骤新增 `instructions` 多行执行指引输入框。
- [x] **Weave / Vault 弹窗 80% 视口自适应缩放（`app.css`）**
  - 移除原先 `860px × 680px` 固定上限，将共享 `.sw-modal` 升级为 `80vw × 80vh` 随主窗口等效缩放（窄侧栏 `<= 900px` 或矮窗 `<= 620px` 时自动放宽至 `92vw` / `90vh` 防挤压），同步联动内边距、网格与大文本框高度。
