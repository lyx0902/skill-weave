import type {
  AffectedSubgraphPlan,
  SkillGraphSnapshot,
  SkillNode,
  SkillParameterSpec,
  WeaveTemplate,
} from './types.js';

export interface BuildInvocationInput {
  skillId: string;
  taskInput?: string;
  startStageId?: string;
  paramValues?: Record<string, string | number | boolean | null | undefined>;
  stageGated?: boolean;
}

export interface ParameterValidationError {
  name: string;
  message: string;
}

export interface BuiltInvocation {
  skillId: string;
  valid: boolean;
  errors: ParameterValidationError[];
  command: string;
  prompt: string;
  contextSummary: string;
  selectedStageTitle?: string;
  upstreamArtifacts: string[];
  activeSubSkills: Array<{ id: string; filePath?: string; missing: boolean }>;
}

export function validateParameters(
  specs: SkillParameterSpec[],
  values: Record<string, string | number | boolean | null | undefined>,
): ParameterValidationError[] {
  const errors: ParameterValidationError[] = [];

  for (const spec of specs) {
    const val = values[spec.name];
    const isEmpty = val === undefined || val === null || (typeof val === 'string' && val.trim() === '');

    if (spec.required && isEmpty) {
      errors.push({ name: spec.name, message: `Parameter "${spec.name}" is required.` });
      continue;
    }
    if (isEmpty) continue;

    if (spec.type === 'enum' && spec.options && spec.options.length > 0) {
      const strVal = String(val);
      if (!spec.options.includes(strVal)) {
        errors.push({
          name: spec.name,
          message: `"${spec.name}" must be one of: ${spec.options.join(', ')}.`,
        });
      }
    } else if (spec.type === 'number') {
      const numVal = typeof val === 'number' ? val : Number(val);
      if (!Number.isFinite(numVal)) {
        errors.push({ name: spec.name, message: `"${spec.name}" must be a valid number.` });
      } else {
        if (spec.min !== undefined && numVal < spec.min) {
          errors.push({ name: spec.name, message: `"${spec.name}" must be >= ${spec.min}.` });
        }
        if (spec.max !== undefined && numVal > spec.max) {
          errors.push({ name: spec.name, message: `"${spec.name}" must be <= ${spec.max}.` });
        }
      }
    } else if (spec.type === 'boolean') {
      if (typeof val !== 'boolean' && val !== 'true' && val !== 'false') {
        errors.push({ name: spec.name, message: `"${spec.name}" must be true or false.` });
      }
    }
  }

  return errors;
}

function formatParamValue(val: string | number | boolean): string {
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  return /\s/.test(val) ? `"${val.replace(/"/g, '\\"')}"` : val;
}

export function buildPipelineInvocation(
  snapshot: SkillGraphSnapshot,
  input: BuildInvocationInput,
): BuiltInvocation {
  const nodeById = new Map<string, SkillNode>();
  for (const node of snapshot.nodes) nodeById.set(node.id, node);

  const node = nodeById.get(input.skillId);
  if (!node) {
    return {
      skillId: input.skillId,
      valid: false,
      errors: [{ name: 'skillId', message: `Skill "${input.skillId}" not found in graph.` }],
      command: `/${input.skillId}`,
      prompt: `/${input.skillId}`,
      contextSummary: `Skill "${input.skillId}" not found.`,
      upstreamArtifacts: [],
      activeSubSkills: [],
    };
  }

  const paramValues = input.paramValues ?? {};
  const errors = validateParameters(node.parameters, paramValues);
  const stageGated = input.stageGated ?? true;

  // Build concise slash command
  const constantOverrides: string[] = [];
  const positionalArgs: string[] = [];

  for (const spec of node.parameters) {
    const val = paramValues[spec.name];
    if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) continue;

    if (spec.source === 'argument-hint') {
      positionalArgs.push(formatParamValue(val));
    } else if (val !== spec.defaultValue) {
      constantOverrides.push(`${spec.name}: ${formatParamValue(val)}`);
    }
  }

  const taskPart = input.taskInput?.trim()
    ? `"${input.taskInput.trim().replace(/"/g, '\\"')}"`
    : positionalArgs.join(' ');

  let command = `/${node.id}`;
  if (taskPart) {
    command += ` ${taskPart}`;
  }
  if (constantOverrides.length > 0) {
    command += ` — ${constantOverrides.join(', ')}`;
  }

  // Determine stage selection & upstream artifact prerequisites
  const orderedStages = [...node.stages].sort((a, b) => a.order - b.order);
  const selectedStageIdx = input.startStageId
    ? orderedStages.findIndex((s) => s.id === input.startStageId)
    : -1;
  const selectedStage = selectedStageIdx >= 0 ? orderedStages[selectedStageIdx] : undefined;

  const upstreamArtifacts: string[] = [];
  if (selectedStageIdx > 0) {
    for (let i = 0; i < selectedStageIdx; i += 1) {
      for (const out of orderedStages[i].outputs) {
        if (!upstreamArtifacts.includes(out)) upstreamArtifacts.push(out);
      }
    }
  }
  for (const art of node.artifacts) {
    if (art.direction === 'input' && !upstreamArtifacts.includes(art.path)) {
      upstreamArtifacts.push(art.path);
    }
  }

  // Collect direct sub-skills for the active stage or top-level flow
  const activeSubSkillIds = new Set<string>();
  if (selectedStage) {
    for (const s of selectedStage.skills) activeSubSkillIds.add(s);
  } else {
    const directFlowEdges = snapshot.edges
      .filter(
        (e) =>
          e.source === node.id &&
          (e.kind === 'sequence' || e.kind === 'branch' || e.kind === 'route' || e.kind === 'calls'),
      )
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    for (const e of directFlowEdges.slice(0, 6)) {
      activeSubSkillIds.add(e.target);
    }
  }

  const activeSubSkills = Array.from(activeSubSkillIds).map((id) => {
    const target = nodeById.get(id);
    return {
      id,
      filePath: target?.filePath,
      missing: !target || target.role === 'ghost-missing',
    };
  });

  // Build Stage-Gated Compact Execution Prompt (GraSP + SkillsBench anti-drift design)
  const promptLines: string[] = [command];

  if (stageGated && (selectedStage || orderedStages.length > 0 || activeSubSkills.length > 0 || node.filePath)) {
    promptLines.push('');
    promptLines.push('---');
    promptLines.push('**SkillWeave Execution Plan (Stage-Gated):**');
    if (node.filePath) {
      promptLines.push(`- Primary Skill: \`${node.id}\` (\`${node.filePath}\`)`);
    }
    if (selectedStage) {
      promptLines.push(`- Resume / Start Point: **${selectedStage.title}** (skip earlier completed stages)`);
    }
    if (upstreamArtifacts.length > 0) {
      promptLines.push(
        `- Precondition Artifacts to Verify First: ${upstreamArtifacts.map((a) => `\`${a}\``).join(', ')}`,
      );
    }
    if (activeSubSkills.length > 0) {
      const immediate = activeSubSkills.slice(0, 2);
      const formatted = immediate
        .map((s) => (s.filePath ? `\`${s.id}\` (\`${s.filePath}\`)` : `\`${s.id}\`${s.missing ? ' [MISSING]' : ''}`))
        .join(', ');
      promptLines.push(
        `- Progressive Loading Rule: Read only the 1–2 sub-skills needed for the current stage first (${formatted}); verify stage output artifacts on disk before loading subsequent stages.`,
      );
    }
    if (node.supersededBy) {
      promptLines.push(
        `- Note: \`${node.id}\` is marked deprecated and superseded by \`/${node.supersededBy}\`.`,
      );
    }
  }

  const summaryLines = [
    `[SkillWeave Context] Skill: ${node.name} (${node.role}, pack: ${node.packId})`,
    node.filePath ? `Path: ${node.filePath}` : undefined,
    selectedStage ? `Entry Stage: ${selectedStage.title}` : undefined,
    constantOverrides.length > 0 ? `Parameters: ${constantOverrides.join(', ')}` : undefined,
    activeSubSkills.length > 0
      ? `Direct Sub-skills: ${activeSubSkills.map((s) => s.id).join(' -> ')}`
      : undefined,
    upstreamArtifacts.length > 0 ? `Artifacts: ${upstreamArtifacts.join(', ')}` : undefined,
    `Launch Command: ${command}`,
  ].filter((l): l is string => Boolean(l));

  return {
    skillId: node.id,
    valid: errors.length === 0,
    errors,
    command,
    prompt: promptLines.join('\n'),
    contextSummary: summaryLines.join('\n'),
    selectedStageTitle: selectedStage?.title,
    upstreamArtifacts,
    activeSubSkills,
  };
}

/**
 * Compile a custom Weave DAG Template into a structured multi-step stage-gated orchestration prompt.
 */
export function buildWeaveInvocation(
  snapshot: SkillGraphSnapshot,
  template: WeaveTemplate,
  taskInput?: string,
): { command: string; prompt: string; contextSummary: string; missingSkills: string[] } {
  const nodeById = new Map<string, SkillNode>();
  for (const n of snapshot.nodes) nodeById.set(n.id, n);

  const orderedSteps = [...template.steps].sort((a, b) => a.order - b.order);
  const missingSkills: string[] = [];

  const header = `Execute custom SkillWeave workflow **${template.name}** (v${template.version})${
    taskInput?.trim() ? ` for: "${taskInput.trim()}"` : ''
  }.`;

  const lines: string[] = [
    header,
    '',
    'Follow these steps in order (progressive loading: read only the active step’s SKILL.md before executing it, and verify its deliverable before advancing):',
    '',
  ];

  for (const step of orderedSteps) {
    const node = nodeById.get(step.skillId);
    const isMissing = !node || node.role === 'ghost-missing';
    if (isMissing) missingSkills.push(step.skillId);

    const parallelTag = step.parallelGroup ? ` [parallel group: ${step.parallelGroup}]` : '';
    const checkpointTag = step.checkpoint ? ' [HUMAN CHECKPOINT before next step]' : '';
    const pathPart = node?.filePath ? ` (\`${node.filePath}\`)` : isMissing ? ' [MISSING SKILL]' : '';

    lines.push(`${step.order}. **/${step.skillId}**${pathPart}${parallelTag}${checkpointTag}`);
    if (step.instructions?.trim()) {
      lines.push(`   - Guidance: ${step.instructions.trim()}`);
    }
    if (step.paramOverrides && Object.keys(step.paramOverrides).length > 0) {
      const formatted = Object.entries(step.paramOverrides)
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      if (formatted) lines.push(`   - Parameters: ${formatted}`);
    }
    if (step.artifactOutput?.trim()) {
      lines.push(`   - Expected Output Contract: \`${step.artifactOutput.trim()}\``);
    }
  }

  const command = orderedSteps.map((s) => `/${s.skillId}`).join(' → ');
  const contextSummary = [
    `[SkillWeave Template] ${template.name} (${orderedSteps.length} steps)`,
    `Chain: ${command}`,
    taskInput?.trim() ? `Task: ${taskInput.trim()}` : undefined,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    command,
    prompt: lines.join('\n'),
    contextSummary,
    missingSkills,
  };
}

/**
 * Compile a GraSP Subgraph-Local Resume prompt targeting ONLY the affected downstream subgraph O(d^h).
 */
export function buildSubgraphResumeInvocation(
  snapshot: SkillGraphSnapshot,
  plan: AffectedSubgraphPlan,
  taskInput?: string,
): { command: string; prompt: string; contextSummary: string } {
  const nodeById = new Map<string, SkillNode>();
  for (const n of snapshot.nodes) nodeById.set(n.id, n);

  const command = `/${plan.resumeFromSkillId}${taskInput?.trim() ? ` "${taskInput.trim()}"` : ''}`;
  const lines: string[] = [
    `Resume pipeline **/${plan.rootSkillId}** locally from **/${plan.resumeFromSkillId}** (Subgraph-Local Recovery · blast radius ${Math.round(plan.blastRadiusRatio * 100)}%).`,
    '',
  ];

  if (plan.lockedUpstreamNodes.length > 0) {
    lines.push(
      `- **Skip completed upstream stages**: ${plan.lockedUpstreamNodes.map((id) => `\`/${id}\``).join(', ')}`,
    );
  }
  if (plan.verifiedUpstreamArtifacts.length > 0) {
    lines.push(
      `- **Verified upstream artifacts on disk (reuse as-is)**: ${plan.verifiedUpstreamArtifacts.map((a) => `\`${a}\``).join(', ')}`,
    );
  }
  if (plan.missingUpstreamArtifacts.length > 0) {
    lines.push(
      `- **Missing precondition artifacts to confirm before running**: ${plan.missingUpstreamArtifacts.map((a) => `\`${a}\``).join(', ')}`,
    );
  }

  lines.push('- **Affected downstream subgraph to execute**:');
  for (const id of plan.affectedNodes) {
    const node = nodeById.get(id);
    lines.push(`  - \`/${id}\`${node?.filePath ? ` (\`${node.filePath}\`)` : ''}`);
  }
  lines.push('');
  lines.push(`Primary command: \`${command}\``);

  return {
    command,
    prompt: lines.join('\n'),
    contextSummary: `[SkillWeave Subgraph Resume] ${plan.rootSkillId} from ${plan.resumeFromSkillId} (${plan.affectedNodes.length} affected nodes)`,
  };
}
