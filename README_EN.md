<div align="center">
  <img src="plugin-template/assets/logo.svg" width="72" height="72" alt="SkillWeave Logo" />
  <h1>SkillWeave</h1>
  <p><strong>Native Multi-Level Skill Graph Manager &amp; Visual Pipeline Orchestrator for Antigravity</strong></p>
  <p>Multi-source incremental scanning, 4-layer typed dependency graphs, 5-dimension static health diagnostics, cross-pack Weave templates, parameterized runner &amp; subgraph resume, context slimming, bilingual UI, standalone CLI</p>
  <p>v0.2.2 | MIT License | Antigravity MCP App | Node.js &gt;= 20 | Windows / macOS / Linux</p>
  <p><a href="README.md">简体中文</a> | <strong>English</strong></p>
  <p>
    <a href="#how-to-use-it-day-to-day-5-real-workflows">Daily Workflows</a> |
    <a href="#interface-preview">Interface Preview</a> |
    <a href="#key-features">Key Features</a> |
    <a href="#quick-start">Quick Start</a> |
    <a href="#bge-m3-hybrid-retrieval-setup-optional">BGE-M3 Setup</a> |
    <a href="#mcp-tool-design-for-agents">MCP Tools</a> |
    <a href="#cross-harness-setup-claude-code--codex--cursor--standalone-cli">Cross-Harness CLI</a> |
    <a href="#configuration-graph-model--data-paths">Configuration</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/hero-workbench.png" alt="SkillWeave Full-Page Workbench Preview" width="100%" />
</p>

> Mounted natively inside Antigravity via the official MCP App protocol (`global` full-page view + `aux_pane` side pane), and **fully portable to Claude Code, Codex CLI, and Cursor** via standard stdio MCP + Physical Vault Isolation + standalone CLI / AERS Root Router export. Scans local `SKILL.md` libraries read-only and stores custom grouping, edges, and templates separately in `overlay.json` — **never modifying any original Skill files**.

---

## How to Use It Day-to-Day (5 Real Workflows)

You don't need to change how you code or write papers — just reach for SkillWeave in these **5 everyday moments**:

1. **Workflow 1: Describe what you want in plain language instead of hunting through 100+ skill folders**
   - **Before**: Your `.agents/skills/` holds 100+ skills with cryptic names; you forget which `/xxx` to invoke or accidentally run a deprecated skill like `/paper-poster`.
   - **With SkillWeave**: Simply ask in chat — *"Use SkillWeave to find the right skill for turning my paper into a conference poster"*. Your agent calls `search_skill_graph` (bilingual BM25 + optional BGE-M3), immediately finds `/paper-poster-html`, warns that `/paper-poster` is deprecated, and loads only that 1 file.

2. **Workflow 2: Stitch skills from different packs into your own repeatable SOP & inspect full step contracts (Weave Studio)**
   - **Before**: Your favorite frontend skills (`brand`, `ui-ux-pro-max`, `design-system`, `ui-styling`, `impeccable`) live in separate packs, so you manually nudge the agent step by step on every project.
   - **With SkillWeave**: Open **Weave** in the top bar (scaled cleanly to **80% of the viewport**), chain them into a reusable template with handoff artifacts (`MASTER.md` → `tokens.css` → `src/`), human checkpoints, and multi-line **step instructions**. Click **Details** beside any saved workflow's Delete button to open a **full-width secondary detail view** showing every step's invoked `/skillId`, live readiness (`Ready` / `VAULT` / `Missing`), expected output artifact, and guidance — or click **Edit** to load it back into the composer for in-place updates. Next time you start a project, type a one-line goal and click **Run in Chat** so the agent executes stage-by-stage while loading only 1 active skill per stage.

3. **Workflow 3: Stop burning first-turn tokens on 100+ skills — isolate to Vault, pull on demand**
   - **Before**: Having 114 installed skills injects `~9,500 tokens` of flat skill descriptions on every turn, slowing down responses and hurting routing accuracy.
   - **With SkillWeave**: Open **Vault** → click **Hard Vault Isolate** to safely move low-level L2 atomic skills out of auto-discovery roots (cutting first-turn skill prompt tokens by **~85%** across Antigravity, Claude Code, Codex, and Cursor). Whenever your agent needs a vaulted skill, it pulls just that `SKILL.md` (or a single heading section) via `load_skill_body`. Click **Restore Vaulted Skills** anytime for 100% lossless rollback.

4. **Workflow 4: Resume interrupted multi-stage pipelines without redoing finished work**
   - **Before**: Returning to a multi-stage research, patent, or refactor workflow in a new chat often causes the agent to overwrite already-completed artifacts like `PAPER_PLAN.md` or `IDEA_REPORT.md`.
   - **With SkillWeave**: Ask *"Use SkillWeave to resolve `paper-writing` and check which disk artifacts exist in this workspace"* (or use **Run → Subgraph Resume** in the side pane). SkillWeave verifies disk artifacts (`[EXISTS]` / `[MISSING]`), skips completed upstream stages, and resumes right where you left off.

5. **Workflow 5: Audit third-party skill packs in 3 seconds before they fail mid-run**
   - **Before**: You install a popular skill pack from GitHub and only discover halfway through a task that it depends on missing skills (`frontend-design`, `chrome-devtools`) or broken script paths.
   - **With SkillWeave**: Click **Alerts** in the left sidebar — missing external dependencies appear immediately as red dashed ghost nodes with exact diagnostics. During live runs, if an agent discovers a new dependency or conflict, it queues an edge via `propose_skill_edge` for you to **Approve** or **Reject** in the **Edit** tab.

### 30-Second Quick Reference

| What I want to do right now | Say this in chat / click this in UI |
| :--- | :--- |
| Find the best skill without remembering its name | *"Use SkillWeave to find a skill for building a dark-mode accessible dashboard"* |
| See how a big skill pack's stages connect | Open **SkillWeave** from left sidebar → click any Pack in the skill tree |
| Save, inspect, or edit my own cross-pack workflow | Top bar **Weave** → compose steps & guidance / click **Details** to inspect artifacts or **Edit** in place → **Run in Chat** |
| Cut first-turn prompt token bloat (-80%+) | Top bar **Vault** → **Hard Vault Isolate** (1-click lossless restore anytime) |
| Pick up yesterday's multi-stage pipeline | *"Use SkillWeave to resolve `paper-writing` and check workspace artifacts"* |
| Check a newly installed skill pack for broken links | Left sidebar → **Alerts** filter → inspect red ghost nodes & missing scripts |

---

## Interface Preview

<table>
  <tr>
    <th width="50%">5-Dimension Health Diagnostics, Ghost Nodes &amp; Dark Mode</th>
    <th width="50%">Dynamic Parameter Form, Stage Gates &amp; One-Click Runner</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-diagnostics-dark.png" alt="Dark mode router graph with missing dependency ghost nodes and diagnostics" width="100%" />
      <p>Automatically adapts to light and dark host themes. Filter alerts with one click to spot missing external dependencies rendered as red dashed ghost nodes (e.g. <code>frontend-design</code>, <code>chrome-devtools</code>), paired with actionable diagnostics in the inspector.</p>
    </td>
    <td>
      <img src="docs/images/card-runner.png" alt="Parameterized pipeline runner and stage selector" width="100%" />
      <p>Parses typed parameters, defaults, enums, and ordered stages from <code>SKILL.md</code> into an interactive launch form. Pick a starting stage, toggle stage-gated execution, and launch directly into the current chat, a new background session, or clipboard.</p>
    </td>
  </tr>
  <tr>
    <th>Weave Studio: Cross-Pack Composer, In-Place Edit &amp; Step Guidance</th>
    <th>Vault: Dual-Mode Context Slimming &amp; AERS Root Router Export</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-weave-studio.png" alt="Weave Studio cross-pack custom DAG template composer with edit mode, step reorder, instructions, and Details button" width="100%" />
      <p>Scales smoothly to <strong>80% of the main viewport</strong>. Compose new templates or click <strong>Edit</strong> to update existing ones in place with step reordering (<code>↑</code>/<code>↓</code>), expected artifacts, parallel groups, human checkpoints, and multi-line <strong>step guidance</strong>. Every saved template on the right exposes a <strong>Details</strong> button beside Delete.</p>
    </td>
    <td>
      <img src="docs/images/card-vault-slim.png" alt="Vault dual-mode context slimming preview showing 82.5% token savings and AERS router export" width="100%" />
      <p>Preview tiered exposure for large skill packs (saving <strong>82.5%</strong> first-turn prompt tokens on ARIS), apply either <strong>Hard Vault Isolation</strong> (effective across Antigravity, Claude Code, Codex, and Cursor) or workspace <code>skills.json</code> soft filtering with 1-click lossless restore, and export AERS-style Root Router bundles.</p>
    </td>
  </tr>
  <tr>
    <th>Weave Full-Width Detail View: Complete Steps &amp; Artifact Handoffs</th>
    <th>Adaptive Side Pane (aux_pane) &amp; Monolithic Asset Drill-Down</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-weave-detail-full.png" alt="Full-length capture of Weave full-width secondary detail view showing all 5 steps of web-frontend-full with skills, live status, output artifacts, checkpoints, and step instructions" width="100%" />
      <p>Click <strong>Details</strong> on any saved workflow to open its full-width detail page: the summary header shows description, version, live skill health (<code>Ready</code> / <code>VAULT</code> / <code>Missing</code>), and a direct launch bar, while the vertical timeline lists every step's <code>/skillId</code>, highlighted <strong>Output Artifact</strong>, <code>⏸ Human Checkpoint</code>, and <strong>Guidance</strong>, with one-click <strong>Edit</strong>.</p>
    </td>
    <td>
      <img src="docs/images/card-aux-pane-detail.png" alt="Adaptive narrow side-pane layout showing ui-ux-pro-max internal structure and scripts/data asset drill-down" width="100%" />
      <p>In the chat right-hand <code>+</code> side pane, SkillWeave adapts into a compact tabbed layout (<code>Tree / Graph / Inspect &amp; Run</code>) for effortless lookup alongside active chats. For monolithic skills like <code>ui-ux-pro-max</code>, the Structure tab drills down into all 22 internal routes, <code>scripts/</code>, and <code>data/</code> assets with one-click source opening.</p>
    </td>
  </tr>
  <tr>
    <th>Non-Invasive Overlay Editor with DAG Invariant Checks</th>
    <th>Instant Bilingual Switching (ZH / EN) &amp; List Audit View</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-edit-overlay.png" alt="Overlay editor with pack override and typed edge validation" width="100%" />
      <p>Reassign packs, hide noisy skills, or add/remove typed edges without touching source files. Propose-then-commit validation blocks dependency cycles and contradictions automatically, backed by an append-only log with instant Undo and Reset.</p>
    </td>
    <td>
      <img src="docs/images/card-en-list.png" alt="English UI and structured list view with role and token breakdown" width="100%" />
      <p>Switch seamlessly between Simplified Chinese and English right from the top bar without restarting. Toggle between the interactive Dagre graph canvas and the structured table view to audit roles, token footprints, and issues at scale.</p>
    </td>
  </tr>
</table>

---

## Why SkillWeave

Once an AI coding agent accumulates 50–2,000+ `SKILL.md` files (such as ARIS research pipelines, ClaudeKit Design, builtin utilities, and personal skills), flat skill lists break down in three predictable ways:

1. **Hierarchy disappears**: Multi-stage pipelines (`L0 → L1 → L2`), star routers, and artifact handoff contracts flatten into an undifferentiated list, hiding the right entry point.
2. **Broken links & asset drift fail silently**: Referenced sub-skills that are not installed, missing `references/*.md` or `scripts/*` files, and deprecated duplicates silently degrade runs mid-execution.
3. **Prompt bloat degrades routing**: Empirical studies (SkillsBench, GraSP, SkillDAG) show that injecting dozens of low-level skills per turn inflates token cost and hurts tool/skill selection accuracy.

**SkillWeave** compiles local `SKILL.md` repositories into a typed 4-layer directed graph — giving humans an interactive workbench and giving AI agents a compact, on-demand graph query interface.

---

## Key Features

- **Fast Multi-Source Incremental Scanning**: Automatically discovers workspace skills (`.agents/skills` + `skills.json`), user global libraries (`~/.agents/skills`, `~/.gemini/config/skills`), installed plugins, Antigravity builtins, and AERS `catalog/skills.json`. Fingerprint-cached (`< 260ms` cold / `< 15ms` hot across 114 real skills).
- **Six Deterministic Extractors & 4-Layer Semantic Graph**: Extracts `order` (`sequence` / `branch` / `route`), `data` (`artifact_flow`), `state` (`requires` / `calls`), and `relation` (`supersedes` / `conflicts_with` / `similar_to`) edges with zero LLM cost — distinguishing real routing tables from comparison tables to avoid false links.
- **5-Dimension Static Health Diagnostics & Token Accounting**: Flags missing external skills, Markdown-to-disk asset drift, hard dependency cycles, deprecated or conflicting variants, and runtime prerequisites, alongside per-pack and per-skill Prompt / Body token footprints.
- **Dual-Entrypoint Adaptive 3-Column Workbench**:
  - **Left (`SkillTree`)**: 4-tier automatic pack clustering (ARIS / ClaudeKit / Builtin / Plugin / Standalone), `L0 → L1 → L2` nested expansion, token badges, and instant `All / Pipelines / Workspace / Alerts` filters.
  - **Center (`GraphCanvas` & List View)**: Interactive Dagre SVG graph (zoom, pan, Fit-to-View, anti-hairball shared-utility folding, hover ancestor/descendant path highlighting) plus a sortable structured table view.
  - **Right (`Inspector`, `Run`, `Edit`)**: One-click `SKILL.md` opening, monolithic internal asset drill-down, dynamic parameter forms with Run Presets, **GraSP Subgraph-Local Resume** (reusing verified upstream artifacts on disk and rerunning only affected downstream nodes), and non-invasive overlay editing.
- **Weave Studio & Full-Width Workflow Detail View**: Chain skills from any pack inside a responsive **80% viewport** modal with step reordering (`↑`/`↓`), multi-line step `instructions`, expected `artifactOutput`, parallel groups, and human checkpoints. Click **Details** beside any saved template to open a full-width timeline inspecting every step's `/skillId`, live readiness (`Ready` / `VAULT` / `Missing`), expected artifact handoff, and guidance — or click **Edit** for in-place updates and one-click launch.
- **Vault (Context Slimming & Ecosystem Portability)**: Preview and apply lossless workspace `skills.json` tiered exposure (`-70%` to `-85%` first-turn prompt tokens with automatic `.bak` backup & restore), export AERS-style Root Router bundles, import/export `skill-pack.json` manifests, and generate on-demand AI semantic clustering prompts for standalone skills.
- **Native Bilingual UI (`中 / EN`)**: Instant top-bar switching between Simplified Chinese and English across every panel, legend, diagnostic, and modal.

---

## Quick Start

> Prerequisites: Antigravity installed, plus **Node.js `>= 20`** (**npm `>= 10`** is only required when building from source). No Marketplace registration is needed — Antigravity automatically discovers plugins placed in `~/.gemini/config/plugins/`.

### Option 1: Let Your Agent Install It (Recommended)

Send the following prompt to Antigravity (or any coding agent with local shell access):

> Please clone and install the SkillWeave plugin (`https://github.com/lyx0902/skill-weave`). Read `README_EN.md`, run `npm install`, `npm run build`, and `npm run install:plugin`, then run `node scripts/reload-mcp.mjs --verify` to hot-reload and confirm all 14 MCP tools report `MCP_SERVER_STATUS_READY`. Do not modify any of my existing `SKILL.md` files.

### Option 2: Manual CLI Build & Install

```bash
# 1. Install dependencies
npm install

# 2. Build @skill-weave/core, single-file UI, MCP server, and standalone CLI
npm run build

# 3. Install self-contained plugin bundle into ~/.gemini/config/plugins/skill-weave/
# Safe to move or delete the source repository afterward
npm run install:plugin
```

> After installation, simply **restart Antigravity** (or reload MCP servers in Settings) to activate SkillWeave.
> If you run inside an Antigravity Agent terminal, you can run `node scripts/reload-mcp.mjs --verify` for zero-restart hot reload. Contributors developing the UI can use `npm run install:plugin:dev` so UI rebuilds take effect immediately.

### Option 3: Zero-Build Release ZIP (No `npm install` Needed)

Download `skill-weave-v0.2.2.zip` from Releases (or generate it via `npm run package:release`), unzip it, and run the bundled installer script (or copy the extracted `skill-weave/` folder into `~/.gemini/config/plugins/skill-weave/`), then restart Antigravity:

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux
sh ./install.sh
```

### Dual Entrypoints

| Entrypoint | Surface Mode | Best For |
| :--- | :--- | :--- |
| **Left Navigation Sidebar → SkillWeave** | Full-Page View (`global`) | Panoramic graph exploration, health audits, Weave template authoring, Vault context slimming |
| **Chat Right `+` Panel → SkillWeave** | Side Pane (`aux_pane`) | Side-by-side lookup during chat, one-click `Open SKILL.md`, launching workflows directly into the active conversation or a new session |

### Updating, Packaging & Uninstalling

- **Fast dev updates**: When installed with `npm run install:plugin:dev`, run `npm run build` after UI edits (and re-run `npm run install:plugin:dev` + reload MCP if server code changed).
- **Build a shareable Release ZIP**: Run `npm run package:release` to output a self-contained `dist/release/skill-weave-v<version>.zip` and `.sha256` checksum ready for GitHub Releases or direct sharing.
- **Clean uninstall**: Run `uninstall.ps1` / `uninstall.sh` from the release bundle, or delete `~/.gemini/config/plugins/skill-weave/` and restart Antigravity. Optionally remove `~/.gemini/antigravity/plugin_data/skill-weave/` to clear saved overlays and templates. **Your original `SKILL.md` files and chat history remain untouched.**

---

## MCP Tool Design for Agents

To keep model context lean, SkillWeave separates **5 concise model-visible tools** from **9 UI-private tools**:

| Visibility | Tool Name | Purpose |
| :--- | :--- | :--- |
| **Model-visible** | `open_skill_hub` | Opens the interactive SkillWeave workbench, optionally focused on a specific `packId` or `skillName` |
| **Model-visible** | `search_skill_graph` | **Field-weighted BM25 + bilingual Chinese/English bridge + offline aliases + optional BGE-M3 RRF hybrid search**, returning paths, prerequisites, stage context, and deprecation/conflict alerts |
| **Model-visible** | `resolve_skill_pipeline` | Resolves ordered stages and dependencies, and when `workspaceRoot` is provided, **checks live disk artifact status (`EXISTS`/`MISSING`)** and outputs a recommended resume stage |
| **Model-visible** | `load_skill_body` | Safely loads full `SKILL.md` instructions (or a single Markdown `section`) for both active and **physically Vaulted** skills |
| **Model-visible** | `propose_skill_edge` | Lets agents propose newly discovered dependency/conflict edges during execution; validated against cycles/contradictions and queued for human approval without mutating `overlay.json` |
| **App-only (9 tools)** | `app_ping`, `app_scan_graph`, `app_read_skill_detail`, `app_save_overlay`, `app_build_invocation`, `app_read_run_state`, `app_context_slim`, `app_manifest_and_ai`, `app_manage_proposals` | Restricted to `visibility: ["app"]` for workbench UI interactions — zero extra tool schema overhead in model prompts |

---

## Paired Benchmark (114 Real Skills · 45 Five-Category Queries)

Measured via `node scripts/eval-paired.mjs --hybrid` across 114 real installed skills (12 colloquial Chinese intents, 10 fuzzy English descriptions, 8 deprecation/missing-dependency checks, 10 cross-pack multi-stage pipeline queries, plus 5 hard zero-bridge Chinese semantic queries):

| Metric | v0.1 Legacy Literal | v0.2 BM25 + Bridge | v0.2 + BGE-M3 Hybrid (RRF) |
| :--- | :---: | :---: | :---: |
| **Top-1 Accuracy** | 55.6% (25/45) | 80.0% (36/45) | **91.1% (41/45)** |
| **Ret@5 Recall** | 68.9% (31/45) | 88.9% (40/45) | **97.8% (44/45)** |
| **MRR@5** | 0.611 | 0.835 | **0.941** |
| **Colloquial Chinese Top-1 / Ret@5** | 50.0% Ret@5 | 100.0% Ret@5 | **100.0% / 100.0% (12/12)** |
| **Zero-Bridge Hard Chinese Ret@5** | 0.0% (0/5) | 0.0% (0/5) | **80.0% (4/5)** |
| **Deprecation / Missing-Dep Catch** | - | **100.0% (7/7)** | **100.0% (7/7)** |
| **Local Scoring Latency** | 1.23 ms | 3.79 ms | **4.06 ms** (cached vectors) |
| **First-Turn Prompt Tokens (All / ARIS)** | 9,493 / 6,455 tok | **1,389 / 1,129 tok** | **-85.4% / -82.5%** |

> Pure local `BM25 + Bilingual Bridge` works out of the box with zero API keys and ~4 ms latency. For maximum recall on colloquial cross-lingual queries, enable optional **BGE-M3** hybrid search below.

---

## BGE-M3 Hybrid Retrieval Setup (Optional)

SkillWeave supports any **OpenAI-compatible `/v1/embeddings` API** (such as SiliconFlow's free `BAAI/bge-m3` endpoint, or self-hosted Ollama / vLLM). On first run, SkillWeave embeds all local skills once (~3.6s for 114 skills) and persists vectors to `embeddings-cache.json`, incrementally updating only changed `SKILL.md` files afterward.

### Step 1: Create your `.env` file

Copy [.env.example](.env.example) to `.env` in either location (**precedence: process env > workspace `.env` > global plugin data `.env`**):

- **Global across all workspaces (Recommended)**: `~/.gemini/antigravity/plugin_data/skill-weave/.env` (Windows: `C:\Users\<username>\.gemini\antigravity\plugin_data\skill-weave\.env`)
- **Single workspace only**: `<workspace>/.env` (already gitignored so secrets are never committed)

```dotenv
SKILL_WEAVE_EMBEDDING_BASE_URL=https://api.siliconflow.cn/v1
SKILL_WEAVE_EMBEDDING_API_KEY=sk-your-api-key
SKILL_WEAVE_EMBEDDING_MODEL=BAAI/bge-m3
SKILL_WEAVE_EMBEDDING_TIMEOUT_MS=8000
```

> Also accepts `BGE_M3_API_URL`, `BGE_M3_API_KEY`, and `BGE_M3_MODEL`. Point `BASE_URL` and `MODEL` at any OpenAI-compatible provider or local server as needed.

### Step 2: Warm up the vector cache & verify

Run the paired evaluation script once from the repository root:

```bash
node scripts/eval-paired.mjs --hybrid
```

When you see `BGE-M3 active: 45/45` and `embeddings-cache.json` written, the live `search_skill_graph` MCP tool will automatically reuse that cache with no restart required.

### Step 3: Everyday behavior & troubleshooting

- **Zero-crash fallback**: If `.env` is absent, offline, or rate-limited, SkillWeave silently degrades to local `BM25 + Bilingual Bridge` (`~4 ms`) without ever interrupting your conversation.
- **Getting `HTTP 429: RPM limit exceeded` on SiliconFlow?**
  1. If you use a shared VPN/proxy or TUN mode, `api.siliconflow.cn` may be routed through a crowded proxy exit IP whose shared gateway quota is exhausted (even `GET /v1/user/info` returns 429). Add a **DIRECT** bypass rule for `siliconflow.cn` in your proxy settings and retry.
  2. SkillWeave batches 32 skills per call with 600ms pacing, per-batch disk checkpointing, and automatic HTTP 429 exponential backoff — indexing 114 skills takes only **4 requests total**.
- **Verify active mode in chat**: `search_skill_graph` prints `(bm25+bge-m3)` or `(bm25-local)` on its first response line so you always know which retrieval engine answered.

---

## Cross-Harness Setup (Claude Code / Codex / Cursor) & Standalone CLI

Both the stdio MCP server (`dist/server.mjs`) and standalone CLI (`dist/cli.mjs`) are host-agnostic and plug directly into **Claude Code, Codex CLI, or Cursor**:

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

Combine **Physical Vault Isolation + `load_skill_body`** or **AERS Root Router Export** for real, harness-independent prompt token savings:

```bash
# Scan local skills & print Pack / Token summary (or --json for programmatic use)
node dist/cli.mjs scan
node dist/cli.mjs scan --workspace /path/to/repo --json

# Typed graph search (BM25 + bilingual bridge, prerequisites, stageContext, conflicts)
node dist/cli.mjs search "make my dashboard dark mode and accessible" --json

# Export topology as Mermaid flowchart or Graphviz DOT
node dist/cli.mjs graph --pack aris --format mermaid
node dist/cli.mjs graph --skill paper-writing --format dot

# 5-dimension CI health check (exits 1 on missing skills, or warnings/budget overflow under --strict)
node dist/cli.mjs check --max-pack-tokens 8000 --strict

# Preview tiered context slimming savings & export an AERS-style Root Router bundle
node dist/cli.mjs slim-preview --pack aris
node dist/cli.mjs export-router --pack aris --out ./aris-router
```

---

## Configuration, Graph Model & Data Paths

<details>
<summary><strong>Expand to view scan roots, 4-layer edge taxonomy, storage paths, and dev scripts</strong></summary>

### 1. Scanned Skill Sources

| Scope | Default Path | Notes |
| :--- | :--- | :--- |
| Workspace | `<workspace>/.agents/skills/` (`skills.json`), `.claude/skills/`, `.codex/skills/`, `.cursor/skills/` | Project-local skills across Antigravity, Claude Code, Codex, and Cursor |
| User Global | `~/.agents/skills/`, `~/.gemini/config/skills/`, `~/.claude/skills/`, `~/.codex/skills/`, `~/.cursor/skills/` | Cross-harness personal installed packs (ARIS, ClaudeKit, Impeccable, etc.) with priority deduplication |
| Plugins | `~/.gemini/config/plugins/*/skills/` | Grouped by plugin namespace |
| Builtin | `~/.gemini/antigravity/builtin/skills/` | Read-only Antigravity builtin skills |
| AERS Catalog | `catalog/skills.json` | Compatible with AERS-style hierarchical catalogs |

### 2. Four-Layer Typed Edge Taxonomy

| Layer | Edge Kinds | Meaning |
| :--- | :--- | :--- |
| `order` | `sequence`, `branch`, `route` | Sequential stages, conditional branches, and router fan-outs |
| `data` | `artifact_flow` | Upstream produced artifacts (`MASTER.md`, `tokens.css`, etc.) flowing into downstream stages |
| `state` | `requires`, `calls` | Explicit hard dependencies and intra-stage skill/tool invocations |
| `relation` | `supersedes`, `conflicts_with`, `similar_to` | Version deprecation, mutual exclusion (enforced by overlay validator), and comparison-table similarity |

### 3. Storage Paths & Environment Variables

| Path / Variable | Description |
| :--- | :--- |
| `~/.gemini/config/plugins/skill-weave/` | Installed plugin bundle (`plugin.json`, `mcp_config.json`, `dist/server.mjs`, etc.) |
| `~/.gemini/antigravity/plugin_data/skill-weave/overlay.json` | Persistent v2 overlay document (pack overrides, manual edges, Weave templates, run presets, and undoable operations log) |
| `SKILL_WEAVE_APP_HTML` | Set by `--dev` install to point directly at `packages/ui/dist/app.html` for instant UI rebuilds |
| `SKILL_WEAVE_DATA_DIR` | Overrides plugin data directory (defaults to Antigravity's `${PLUGIN_DATA}`) |

### 4. Development & Verification Commands

```bash
npm run typecheck              # Strict TypeScript check across core / server / ui / cli
npm test                       # Vitest unit, golden-suite, M4/M5, CLI, and server tests
node scripts/bench-scan.mjs    # Cold & hot incremental scan benchmark
node scripts/eval-paired.mjs   # Paired context-slimming & routing accuracy evaluation
```

</details>

---

## License & Documentation

- **License**: MIT License
- **System Architecture**: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Evolution & Improvement Log**: [docs/IMPROVE.md](docs/IMPROVE.md)
- **Milestones & Design Plan**: [docs/PLAN.md](docs/PLAN.md)
- **Research References**: [docs/skill-graph-references.md](docs/skill-graph-references.md)
