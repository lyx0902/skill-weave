import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createEmptyOverlayDocument,
  normalizeOverlayDocument,
  replayOverlayOperations,
  undoLastOverlayOperation,
  type OverlayEdgeSpec,
  type OverlayOperation,
  type RunPreset,
  type SkillOverlayDocument,
  type WeaveTemplate,
} from '@skill-weave/core';

export interface OverlayMutationRequest {
  packOverrides?: Record<string, string>;
  addEdge?: OverlayEdgeSpec;
  removeEdgeId?: string;
  hiddenSkills?: string[];
  upsertWeave?: WeaveTemplate;
  deleteWeaveId?: string;
  upsertPreset?: RunPreset;
  deletePresetId?: string;
  importManifest?: {
    packOverrides: Record<string, string>;
    addedEdges: OverlayEdgeSpec[];
    weaveTemplates: WeaveTemplate[];
  };
  undo?: boolean;
  reset?: boolean;
  provenance?: 'manual' | 'llm-inferred';
  note?: string;
}

function overlayFilePath(dataDir: string): string {
  return join(dataDir, 'overlay.json');
}

export function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = join(filePath, '..');
  mkdirSync(dir, { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const serialized = `${JSON.stringify(data, null, 2)}\n`;
  try {
    writeFileSync(tempPath, serialized, 'utf8');
    renameSync(tempPath, filePath);
  } catch (err) {
    try {
      if (existsSync(tempPath)) unlinkSync(tempPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export function readOverlay(dataDir: string): SkillOverlayDocument {
  const filePath = overlayFilePath(dataDir);
  if (!existsSync(filePath)) {
    return createEmptyOverlayDocument();
  }
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<SkillOverlayDocument>;
    return normalizeOverlayDocument(raw);
  } catch {
    return createEmptyOverlayDocument();
  }
}

export function commitOverlayMutation(dataDir: string, req: OverlayMutationRequest): SkillOverlayDocument {
  const current = readOverlay(dataDir);
  const now = new Date().toISOString();

  if (req.undo) {
    const undone = undoLastOverlayOperation(current);
    atomicWriteJson(overlayFilePath(dataDir), undone);
    return undone;
  }

  const newOps: OverlayOperation[] = [];
  const makeId = (suffix: string) => `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${suffix}`;

  if (req.reset) {
    newOps.push({
      id: makeId('reset'),
      timestamp: now,
      type: 'reset',
      payload: {},
      provenance: 'manual',
      note: req.note ?? 'Reset overlay to auto-inferred graph',
    });
  }

  if (req.packOverrides && Object.keys(req.packOverrides).length > 0) {
    newOps.push({
      id: makeId('pack'),
      timestamp: now,
      type: 'set-pack-overrides',
      payload: { packOverrides: req.packOverrides },
      provenance: req.provenance ?? 'manual',
      note: req.note,
    });
  }

  if (req.addEdge) {
    newOps.push({
      id: makeId('edge'),
      timestamp: now,
      type: 'add-edge',
      payload: { edge: req.addEdge },
      provenance: req.addEdge.provenance ?? req.provenance ?? 'manual',
      note: req.note,
    });
  }

  if (req.removeEdgeId) {
    newOps.push({
      id: makeId('rmedge'),
      timestamp: now,
      type: 'remove-edge',
      payload: { edgeId: req.removeEdgeId },
      provenance: 'manual',
      note: req.note,
    });
  }

  if (req.hiddenSkills) {
    newOps.push({
      id: makeId('hide'),
      timestamp: now,
      type: 'set-hidden-skills',
      payload: { hiddenSkills: req.hiddenSkills },
      provenance: 'manual',
      note: req.note,
    });
  }

  if (req.upsertWeave) {
    newOps.push({
      id: makeId('weave'),
      timestamp: now,
      type: 'upsert-weave',
      payload: { template: req.upsertWeave },
      provenance: 'manual',
      note: req.note,
    });
  }

  if (req.deleteWeaveId) {
    newOps.push({
      id: makeId('delweave'),
      timestamp: now,
      type: 'delete-weave',
      payload: { templateId: req.deleteWeaveId },
      provenance: 'manual',
      note: req.note,
    });
  }

  if (req.upsertPreset) {
    newOps.push({
      id: makeId('preset'),
      timestamp: now,
      type: 'upsert-preset',
      payload: { preset: req.upsertPreset },
      provenance: 'manual',
      note: req.note,
    });
  }

  if (req.deletePresetId) {
    newOps.push({
      id: makeId('delpreset'),
      timestamp: now,
      type: 'delete-preset',
      payload: { presetId: req.deletePresetId },
      provenance: 'manual',
      note: req.note,
    });
  }

  if (req.importManifest) {
    newOps.push({
      id: makeId('manifest'),
      timestamp: now,
      type: 'import-manifest',
      payload: req.importManifest as unknown as Record<string, unknown>,
      provenance: req.provenance ?? 'manual',
      note: req.note ?? 'Imported skill-pack manifest',
    });
  }

  if (newOps.length === 0) {
    return current;
  }

  const allOps = [...current.operations, ...newOps].slice(-200);
  const nextDoc = replayOverlayOperations(allOps);
  atomicWriteJson(overlayFilePath(dataDir), nextDoc);
  return nextDoc;
}
