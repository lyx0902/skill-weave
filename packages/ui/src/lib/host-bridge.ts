import type { App } from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import type {
  EdgeKind,
  GraphPayload,
  SurfaceMode,
  UiBuiltInvocation,
  UiContextSlimPreview,
  UiRunPreset,
  UiSkillDetail,
  UiWeaveTemplate,
} from '../types.js';

const toggleAuxPaneResultSchema = z
  .object({
    isError: z.boolean().optional(),
  })
  .passthrough();

export async function callScanGraph(
  app: App,
  options?: { workspaceRoot?: string; forceRefresh?: boolean },
): Promise<GraphPayload> {
  const result = await app.callServerTool({
    name: 'app_scan_graph',
    arguments: {
      ...(options?.workspaceRoot ? { workspaceRoot: options.workspaceRoot } : {}),
      ...(options?.forceRefresh !== undefined ? { forceRefresh: options.forceRefresh } : {}),
    },
  });
  if (result.isError) {
    throw new Error(extractTextError(result) || 'app_scan_graph failed');
  }
  return result.structuredContent as unknown as GraphPayload;
}

export async function callReadSkillDetail(app: App, skillId: string): Promise<UiSkillDetail> {
  const result = await app.callServerTool({
    name: 'app_read_skill_detail',
    arguments: { skillId },
  });
  if (result.isError) {
    throw new Error(extractTextError(result) || `Failed to load detail for "${skillId}"`);
  }
  return result.structuredContent as unknown as UiSkillDetail;
}

export async function callBuildInvocation(
  app: App,
  params: {
    skillId: string;
    taskInput?: string;
    startStageId?: string;
    resumeFromSkillId?: string;
    weaveTemplateId?: string;
    paramValues?: Record<string, string | number | boolean | null>;
    stageGated?: boolean;
  },
): Promise<UiBuiltInvocation> {
  const result = await app.callServerTool({
    name: 'app_build_invocation',
    arguments: params,
  });
  if (result.isError) {
    throw new Error(extractTextError(result) || 'app_build_invocation failed');
  }
  return result.structuredContent as unknown as UiBuiltInvocation;
}

export async function callSaveOverlay(
  app: App,
  params: {
    packOverrides?: Record<string, string>;
    addEdge?: { source: string; target: string; kind: EdgeKind; label?: string };
    removeEdgeId?: string;
    hiddenSkills?: string[];
    upsertWeave?: UiWeaveTemplate;
    deleteWeaveId?: string;
    upsertPreset?: UiRunPreset;
    deletePresetId?: string;
    undo?: boolean;
    reset?: boolean;
    note?: string;
  },
): Promise<{ ok: boolean; validationErrors?: string[]; graph: GraphPayload }> {
  const result = await app.callServerTool({
    name: 'app_save_overlay',
    arguments: params,
  });
  if (result.isError) {
    throw new Error(extractTextError(result) || 'app_save_overlay failed');
  }
  return result.structuredContent as unknown as {
    ok: boolean;
    validationErrors?: string[];
    graph: GraphPayload;
  };
}

export async function callContextSlim(
  app: App,
  params: {
    action:
      | 'preview'
      | 'apply'
      | 'restore'
      | 'export-router'
      | 'vault-isolate'
      | 'vault-restore'
      | 'vault-status';
    packIds?: string[];
    workspaceRoot?: string;
    keepWorkflows?: boolean;
  },
): Promise<{
  action: string;
  preview?: UiContextSlimPreview;
  skillsJsonPath?: string;
  backupPath?: string;
  restored?: boolean;
  mode?: string;
  movedCount?: number;
  restoredCount?: number;
  vaultedCount?: number;
  totalVaultedCount?: number;
  remainingVaultedCount?: number;
  savedPromptTokens?: number;
  graph?: GraphPayload;
  bundle?: { rootSkillMd: string; catalogJson: string; skillCount: number; packName: string };
}> {
  const result = await app.callServerTool({
    name: 'app_context_slim',
    arguments: params,
  });
  if (result.isError) {
    throw new Error(extractTextError(result) || 'app_context_slim failed');
  }
  return result.structuredContent as never;
}

export async function callManageProposals(
  app: App,
  params: { action: 'list' | 'approve' | 'reject'; proposalId?: string },
): Promise<{
  action: string;
  ok?: boolean;
  error?: string;
  validationErrors?: string[];
  proposals?: Array<{
    id: string;
    source: string;
    target: string;
    kind: EdgeKind;
    reason: string;
    proposedAt: string;
  }>;
  graph?: GraphPayload;
}> {
  const result = await app.callServerTool({
    name: 'app_manage_proposals',
    arguments: params,
  });
  if (result.isError) {
    throw new Error(extractTextError(result) || 'app_manage_proposals failed');
  }
  return result.structuredContent as never;
}

export async function callManifestAndAi(
  app: App,
  params: {
    action: 'export-manifest' | 'import-manifest' | 'ai-prompt' | 'import-ai-proposals';
    packId?: string;
    payloadJson?: string;
  },
): Promise<{
  action: string;
  json?: string;
  prompt?: string;
  targetSkillIds?: string[];
  importedPack?: string;
  importedSkills?: number;
  importedEdges?: number;
  acceptedPackOverrides?: number;
  acceptedEdges?: number;
  rejectedEdges?: Array<{ edge: { source: string; target: string }; reasons: string[] }>;
  graph?: GraphPayload;
}> {
  const result = await app.callServerTool({
    name: 'app_manifest_and_ai',
    arguments: params,
  });
  if (result.isError) {
    throw new Error(extractTextError(result) || 'app_manifest_and_ai failed');
  }
  return result.structuredContent as never;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export async function openFileInHost(
  app: App | null,
  surface: SurfaceMode,
  fileUri: string | undefined,
  fallbackPath: string | undefined,
): Promise<{ opened: boolean; copied: boolean; message: string }> {
  if (app && surface === 'aux_pane' && fileUri) {
    try {
      const res = await app.request(
        {
          method: 'com.google.antigravity/toggle-aux-pane',
          params: { tabType: 'fileView', uri: fileUri },
        },
        toggleAuxPaneResultSchema,
      );
      if (!res.isError) {
        return { opened: true, copied: false, message: 'Opened file in Antigravity side pane.' };
      }
    } catch {
      // Host may return -32601 or reject on non-aux_pane surface -> fallback to copy
    }
  }

  const copyTarget = fallbackPath || fileUri || '';
  if (copyTarget) {
    const copied = await copyTextToClipboard(copyTarget);
    return {
      opened: false,
      copied,
      message: copied
        ? 'Copied absolute file path to clipboard.'
        : `File path: ${copyTarget}`,
    };
  }

  return { opened: false, copied: false, message: 'No local file path available for this item.' };
}

export async function sendToCurrentConversation(app: App, text: string): Promise<{ ok: boolean; message: string }> {
  const res = await app.sendMessage({
    role: 'user',
    content: [{ type: 'text', text }],
  });
  if (res.isError) {
    return { ok: false, message: 'Host declined sending the message.' };
  }
  return { ok: true, message: 'Dispatched launch prompt to current conversation.' };
}

export async function sendToNewConversation(app: App, text: string): Promise<{ ok: boolean; message: string }> {
  const params = {
    role: 'user' as const,
    content: [{ type: 'text' as const, text }],
    _meta: {
      'com.google.antigravity/message': { target: 'new' },
    },
  };
  const res = await app.sendMessage(params as Parameters<App['sendMessage']>[0]);
  if (res.isError) {
    return { ok: false, message: 'Host declined starting a new background conversation.' };
  }
  const meta = res._meta as Record<string, { conversationId?: string }> | undefined;
  const convId = meta?.['com.google.antigravity/message']?.conversationId;
  return {
    ok: true,
    message: convId
      ? `Started new background session (${convId.slice(0, 8)}…).`
      : 'Started new background conversation.',
  };
}

export async function attachContextToInput(app: App, text: string): Promise<{ ok: boolean; message: string }> {
  await app.updateModelContext({
    content: [{ type: 'text', text }],
  });
  return { ok: true, message: 'Attached pipeline context pill to your next chat message.' };
}

function extractTextError(result: { content?: Array<{ type: string; text?: string }> }): string {
  if (!Array.isArray(result.content)) return '';
  return result.content
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join(' ');
}
