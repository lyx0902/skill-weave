---
name: skill-weave
description: Open the SkillWeave interactive workbench to browse multi-level Skill packs, search the typed Skill dependency graph, resolve Pipeline stages, or launch parameterized Skill workflows. Use when the user asks to view, organize, search, check dependencies of, or visually run Skills and Pipelines.
---

# SkillWeave

SkillWeave provides three model-visible MCP tools on the `skill-weave` server:

1. **`open_skill_hub({ packId?, skillName? })`**
   - Call whenever the user wants to visually browse Skill packs, inspect Pipeline DAGs, diagnose missing dependencies/assets, check Token footprints, or configure and launch a workflow.
   - Pass optional `packId` or `skillName` to focus a specific pack or Skill, or `{}` for the default view.

2. **`search_skill_graph({ query, packId?, limit? })`**
   - Call before scanning large Skill collections manually. Returns ranked Skill matches with exact `SKILL.md` file paths, prerequisite dependencies, parent pipeline stage context, and deprecation/conflict alerts (`supersedes` / `conflicts_with`).
   - Use this to load only the 1–2 relevant `SKILL.md` files needed for the current stage.

3. **`resolve_skill_pipeline({ skillName })`**
   - Call when executing or planning a multi-stage Pipeline to retrieve its ordered stages, artifact handoff contracts, direct sub-skill absolute file paths, parameters, and missing dependency alerts.
