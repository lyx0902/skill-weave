---
name: skill-weave
description: Open the SkillWeave interactive workbench to browse multi-level Skill packs, search the typed Skill dependency graph (BM25 + bilingual bridge + optional BGE-M3), resolve Pipeline stages with live disk artifact checks, load vaulted SKILL.md bodies on demand, or propose newly discovered edges. Use when the user asks to view, organize, search, check dependencies of, or visually run Skills and Pipelines.
---

# SkillWeave

SkillWeave provides five lean model-visible MCP tools on the `skill-weave` server:

1. **`open_skill_hub({ packId?, skillName? })`**
   - Open the interactive workbench to browse Skill packs, inspect Pipeline DAGs, diagnose missing dependencies/assets, manage physical Vault slimming, approve edge proposals, or launch workflows.

2. **`search_skill_graph({ query, packId?, limit? })`**
   - Search installed and vaulted Skills via field-weighted BM25 + bilingual Chinese/English bridge (+ optional BGE-M3 RRF hybrid retrieval). Returns exact paths, prerequisites, stage context, and deprecation/conflict alerts.

3. **`resolve_skill_pipeline({ skillName, workspaceRoot? })`**
   - Resolve a Pipeline/Router into ordered stages, dependencies, artifact contracts, parameters, and live workspace disk artifact checks (`[EXISTS]` / `[MISSING]`) with a recommended resume stage.

4. **`load_skill_body({ skillId, section? })`**
   - Load the full `SKILL.md` body (or a specific Markdown heading section) of any active or physically Vaulted Skill safely on demand.

5. **`propose_skill_edge({ source, target, kind, reason, label?, artifact? })`**
   - Propose a newly discovered dependency, sequence, or conflict edge during execution. Validated immediately against dependency cycles and contradictions, then queued for human approval in SkillWeave without mutating `overlay.json` directly.
