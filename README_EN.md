<div align="center">
  <img src="plugin-template/assets/logo.svg" width="72" height="72" alt="SkillWeave Logo" />
  <h1>SkillWeave</h1>
  <p><strong>Native Multi-Level Skill Graph Manager &amp; Visual Pipeline Orchestrator for Antigravity</strong></p>
  <p>Multi-source incremental scanning, 4-layer typed dependency graphs, 5-dimension static health diagnostics, cross-pack Weave templates, parameterized runner &amp; subgraph resume, context slimming, bilingual UI, standalone CLI</p>
  <p>v0.2.0 | MIT License | Antigravity MCP App | Node.js &gt;= 20 | Windows / macOS / Linux</p>
  <p><a href="README.md">简体中文</a> | <strong>English</strong></p>
  <p>
    <a href="#interface-preview">Interface Preview</a> |
    <a href="#why-skillweave">Why SkillWeave</a> |
    <a href="#key-features">Key Features</a> |
    <a href="#quick-start">Quick Start</a> |
    <a href="#mcp-tool-design-for-agents">MCP Tools</a> |
    <a href="#standalone-cli--ci-integration">CLI &amp; CI</a> |
    <a href="#configuration-graph-model--data-paths">Configuration</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/hero-workbench.png" alt="SkillWeave Full-Page Workbench Preview" width="100%" />
</p>

> Mounted natively inside Antigravity via the official MCP App protocol (`global` full-page view + `aux_pane` side pane), and **fully portable to Claude Code, Codex CLI, and Cursor** via standard stdio MCP + Physical Vault Isolation + standalone CLI / AERS Root Router export. Scans local `SKILL.md` libraries read-only and stores custom grouping, edges, and templates separately in `overlay.json` — **never modifying any original Skill files**.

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
    <th>Weave Studio: Cross-Pack Workflow Composer</th>
    <th>Vault: Lossless Context Slimming &amp; Token Budget</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-weave-studio.png" alt="Weave Studio cross-pack custom DAG template composer" width="100%" />
      <p>Compose independent skills from different packs (such as <code>brand</code> → <code>ui-ux-pro-max</code> → <code>design-system</code> → <code>ui-styling</code> → <code>impeccable</code>) into reusable DAG templates with artifact handoff contracts, parallel groups, and human checkpoints.</p>
    </td>
    <td>
      <img src="docs/images/card-vault-slim.png" alt="Vault context slimming preview showing 82.5% token savings" width="100%" />
      <p>Preview tiered exposure for large skill packs (e.g., exposing only top-level entry pipelines in ARIS saves <strong>82.5%</strong> first-turn prompt tokens), apply safely with automatic <code>.bak</code> backup/restore, or export AERS-style Root Router bundles.</p>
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
- **Weave Studio (Cross-Pack Orchestration)**: Chain skills from any pack into reusable multi-step DAG templates with step instructions, expected artifact outputs, parallel groups, and human checkpoints — ready to launch in one click.
- **Vault (Context Slimming & Ecosystem Portability)**: Preview and apply lossless workspace `skills.json` tiered exposure (`-70%` to `-85%` first-turn prompt tokens with automatic `.bak` backup & restore), export AERS-style Root Router bundles, import/export `skill-pack.json` manifests, and generate on-demand AI semantic clustering prompts for standalone skills.
- **Native Bilingual UI (`中 / EN`)**: Instant top-bar switching between Simplified Chinese and English across every panel, legend, diagnostic, and modal.

---

## Quick Start

> Prerequisites: Antigravity installed, plus **Node.js `>= 20`** (**npm `>= 10`** is only required when building from source). No Marketplace registration is needed — Antigravity automatically discovers plugins placed in `~/.gemini/config/plugins/`.

### Option 1: Let Your Agent Install It (Recommended)

Send the following prompt to Antigravity (or any coding agent with local shell access):

> Please clone and install the SkillWeave plugin (`https://github.com/lyx0902/skill-weave`). Read `README_EN.md`, run `npm install`, `npm run build`, and `npm run install:plugin`, then run `node scripts/reload-mcp.mjs --verify` to hot-reload and confirm all 11 MCP tools report `MCP_SERVER_STATUS_READY`. Do not modify any of my existing `SKILL.md` files.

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

Download `skill-weave-v0.2.0.zip` from Releases (or generate it via `npm run package:release`), unzip it, and run the bundled installer script (or copy the extracted `skill-weave/` folder into `~/.gemini/config/plugins/skill-weave/`), then restart Antigravity:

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

> Optional upgrade: copy [.env.example](.env.example) to `.env` (in workspace root or `~/.gemini/antigravity/plugin_data/skill-weave/.env`) with any OpenAI-compatible **BGE-M3** embedding API to enable cached `BM25 + BGE-M3` RRF hybrid search (~3.6s one-time warm-up for 114 skills with HTTP 429 retry & disk checkpointing; falls back seamlessly to pure local BM25 when unconfigured).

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
| Workspace | `<workspace>/.agents/skills/`, `<workspace>/.agents/skills.json` | Project-local skills and tiered exposure config |
| User Global | `~/.agents/skills/`, `~/.gemini/config/skills/` | Personal installed packs (ARIS, ClaudeKit, Impeccable, etc.) |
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
- **Milestones & Design Plan**: [docs/PLAN.md](docs/PLAN.md)
- **Research References**: [docs/skill-graph-references.md](docs/skill-graph-references.md)
