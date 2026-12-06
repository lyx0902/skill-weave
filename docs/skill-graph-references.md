# Skill 分层管理与工作流图谱（Skill Graph / DAG）研究基线参考

> 本文档整理了 2026 年围绕 **Agent Skills 分层组织、结构化技能图谱（Skill Graph / DAG）、运行时编排与评测基准** 的代表性论文与开源工程先例，供设计“分层 Skill 路由器 + 自动工作流编排器”时作为认知与架构基线。

## 一、核心论文：技能图谱、DAG 编译与运行时路由

### 1. SkillDAG: Self-Evolving Typed Skill Graphs for LLM Skill Selection at Scale
- **出处 / 时间**：EMNLP 2026 Findings（Tong Bai, Zhenglin Wan 等，NUS / 复旦 / A*STAR，2026 年 6 月）
- **链接**：[arXiv 摘要](https://arxiv.org/abs/2606.03056) | [arXiv HTML 全文](https://arxiv.org/html/2606.03056)
- **核心工作**：
  - 指出大规模 Skill 库（200～2,000 个 `SKILL.md`）中，纯平铺枚举和 Top-K 向量检索都把 Skill 当作孤立文档，完全丢失了 Skill 之间的结构关系（依赖、特化、冲突、重复）。
  - 将技能库建模为带类型边的有向图 $G = (V, E, \tau)$（边类型含 `depends_on`、`specializes`、`conflicts_with` 等），**关键创新在于不把图谱藏在黑盒检索管道里，而是直接作为 Agent 可调用的结构化接口暴露在推理期**：
    - `search` 返回三元组：`vector matches`（语义匹配）+ `typed-edge neighbors`（类型化邻居/前置依赖）+ `conflict signals`（冲突信号）；
    - `show` 按需拉取目标 Skill 正文；
    - `propose-edge / edit-edge` 允许 Agent 基于真实执行反馈提交新边，并通过无环检查与非矛盾校验（append-only 日志可回滚）实现跨任务图谱自进化。
  - **实验结论**：在 ALFWorld 和 SkillsBench 上显著超越传统 Graph-of-Skills 基线，且在技能池扩容 10 倍时 Ret@K 仍稳定在 78.2%。

### 2. GraSP: Graph-Structured Skill Compositions for LLM Agents
- **出处 / 时间**：Xia et al.（2026 年 4 月）
- **链接**：[arXiv HTML 全文](https://arxiv.org/html/2604.17870v1) | [arXiv PDF](https://arxiv.org/pdf/2604.17870)
- **核心工作**：
  - 核心论断：**Skill-based Agent 的瓶颈已经从“有没有 Skill”转移到“怎么编排 Skill”**，平铺序列脆弱的根因是“检索”与“执行”之间缺少一层 **DAG 编译层（Compilation Layer）**。
  - 提出四阶段架构：**Retrieve（基于经验记忆检索）→ Compile（编译为带 `state / data / order` 三类边的可执行 DAG，并做结构过滤剪枝）→ Execute & Verify（逐节点检查前置/后置条件）→ Local Repair / Fallback**。
  - **关键优势**：平铺链式执行一旦某步失败会导致整个后缀 $O(N)$ 作废；编译成 DAG 后，失败只影响其后代分支 $O(d_h) \ll O(N)$，支持 5 种局部图修复算子；消融实验表明，平铺执行在检索 Skill 数量超过 $M=3$ 后效果就开始下降，而 GraSP 对过度检索（$M=8$）依然稳健。

### 3. SkillNet: Create, Evaluate, and Connect AI Skills
- **出处 / 时间**：Yuan Liang, Ruobin Zhong 等（浙江大学 NLP 团队等联合发布，2026 年 2–3 月）
- **链接**：[arXiv HTML 全文](https://arxiv.org/html/2603.04448v1) | [GitHub 仓库](https://github.com/zjunlp/SkillNet)
- **核心工作**：
  - 针对超大规模技能库（组织了 50 万+ 技能），建立了统一的 **Skill Ontology（技能本体）**：包含 **Skill Taxonomy（分类树）**、**Skill Relation Graph（技能关系图谱）** 和 **Skill Package Library（技能包库）**。
  - 给出了从人类经验抽象技能、自动化构建技能关系图谱、多维度评估技能质量，以及在自主科研发现、自主编程 Agent 等场景下按任务切片发布技能合集的完整工程范式。

### 4. CUA-Skill: Develop Skills for Computer Using Agent
- **出处 / 时间**：Tianyi Chen 等（Microsoft，2026 年 1–2 月）
- **链接**：[arXiv 摘要](https://arxiv.org/abs/2601.21123) | [arXiv HTML 全文](https://arxiv.org/html/2601.21123v2) | [项目主页](https://microsoft.github.io/cua_skill/)
- **核心工作**：
  - 将原子技能解耦为三要素：**Skill Cell（最小意图单元）** + **Parameterized Execution Graph（参数化执行图，含参数可行域约束）** + **Skill Composition Graph（组合有向图，定义哪些原子技能可以合法串联）**。
  - 通过“检索增强规划器 → 重排器 → 参数实例化 → 记忆感知失败恢复 → 执行器”的闭环，证明了细粒度原子 Skill 配合显式组合图可以支撑跨应用长程工作流。

### 5. SPEM: Structure-Aware Procedural Memory for Efficient Skill Use in LLM Agents
- **出处 / 时间**：arXiv 2610.26995（2026 年 10 月）
- **链接**：[arXiv HTML 全文](https://arxiv.org/html/2610.26995v1)
- **核心工作**：
  - 将成功执行的轨迹压缩蒸馏为可复用的 **Skill-DAG 模板** 写回双层过程记忆（原子 Skill + Skill-DAG 模板）；面对新任务时不再每次从零规划依赖，而是直接检索匹配的 DAG 骨架并生成紧凑的执行指导。
  - 验证了“复用历史验证过的 DAG 骨架”比每次临时组装更能降低推理成本与步骤错误。

---

## 二、评测基准与工程维护参考

### 6. SkillsBench: Benchmarking How Well Agent Skills Work Across Diverse Tasks
- **出处 / 时间**：Xiangyi Li, Yimin Liu, Dawn Song 等（2026 年 2 月，v4 更新至 6 月）
- **链接**：[arXiv 摘要](https://arxiv.org/abs/2602.12670) | [arXiv HTML 全文](https://arxiv.org/html/2602.12670v1)
- **核心工作**：
  - 首个把 Agent Skills 作为一等评测对象的基准（84–87 个容器化任务、确定性 Verifier），强制对比 **No Skills / Curated Skills / Self-Generated Skills** 三组配对条件。
  - **关键实证结论**：
    1. Skill 在强流程、脆性格式、明确验收步骤的任务中收益最大；冗长文档或多余 Skill 反而会增加上下文负担并导致负收益。
    2. **Harness 的实现方式显著影响 Skill 效果**：有的 Harness 会读到 Skill 却不按步骤执行，长轨迹下容易发生指令漂移。

### 7. SkillScriptBench: Benchmarking Self-Evolution of Executable Agent Skill Packages Beyond Markdown
- **出处 / 时间**：arXiv 2610.04008（2026 年 10 月）
- **链接**：[arXiv HTML 全文](https://arxiv.org/html/2610.04008v1)
- **核心工作**：
  - 关注“Markdown 说明文档 + 配套可执行脚本”的双向一致性维护（350 个仓库级维护任务），提出将 Markdown 里的调用规范与代码 AST 节点绑定，避免文档和脚本脱节。

---

## 三、开源生态与标准现状（工程对齐参考）

- **Agent Skills 开放标准与未解痛点**：[agentskills/agentskills](https://github.com/agentskills/agentskills) 当前仅规范了平铺三段式加载；关于依赖声明（[Issue #100](https://github.com/agentskills/agentskills/issues/100)）、嵌套/互相调用（[Issue #137](https://github.com/agentskills/agentskills/issues/137)）和领域子目录分组（[Issue #143](https://github.com/agentskills/agentskills/issues/143)）尚未定稿。
- **根路由 Skill 工程范例（AERS）**：[brycewang-stanford/Auto-Empirical-Research-Skills/SKILL.md](https://github.com/brycewang-stanford/Auto-Empirical-Research-Skills/blob/main/SKILL.md) — 通过“唯一根路由 `SKILL.md` + `catalog/skills.json` + 本地检索脚本”管理 1,151 个 skill，防止 Harness 启动时平铺爆炸。
- **典型多阶段工作流靶标仓库（ARIS）**：[wanshuiyin/Auto-claude-code-research-in-sleep](https://github.com/wanshuiyin/auto-claude-code-research-in-sleep) — 含 31 个 `SKILL.md` 与多条流水线（如 [idea-discovery/SKILL.md](https://github.com/wanshuiyin/Auto-claude-code-research-in-sleep/blob/main/skills/idea-discovery/SKILL.md)），适合作为自动解析 Markdown 工作流并编译为分层 DAG 的首测对象。

---

## 四、给 Neon 的核心架构提炼（Design Takeaways）

1. **检索与执行之间必须有“编译/图谱层”**（来自 GraSP & SkillDAG）：不要只做语义相似度 Top-K 召回；应先离线将仓库编译成带类型边（`depends_on` / `produces` / `belongs_to_domain` / `conflicts_with`）的 DAG，再在运行时按需下发。
2. **把图谱作为 Agent 可查询接口，而非黑盒硬塞**（来自 SkillDAG）：暴露 `search(query) -> {matches, prerequisites, workflow_stage, conflicts}` 和 `load_skill(id)`，让主模型自己看得见全局阶段与前置依赖，只在进入对应阶段时加载 1～2 个子 Skill 正文，避免一次性注入过多 Skill 导致精度下降（SkillsBench / GraSP 共同印证）。
3. **用产物契约做轻量门控，不要过度写死节点内部**（来自 GraSP & CUA-Skill）：节点间的强约束放在“输入/输出文件（如 `IDEA_REPORT.md`）与前置阶段是否完成”，节点内部执行留给模型自主发挥，并在阶段切换处支持上下文压缩或会话交接。
4. **用配对评测验证收益**（来自 SkillsBench）：任何优化必须跑通“平铺加载 vs. 分层 DAG 路由”的对照实验，量化首轮 Token 占用、路由命中率、工作流漏步率与任务端到端通过率。