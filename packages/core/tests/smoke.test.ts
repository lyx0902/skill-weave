import { describe, expect, it } from 'vitest';
import { createEmptyGraphSnapshot, SKILL_WEAVE_VERSION } from '../src/index.js';

describe('@skill-weave/core smoke', () => {
  it('exports package version and builds an empty graph snapshot', () => {
    const snapshot = createEmptyGraphSnapshot();
    expect(snapshot.version).toBe(SKILL_WEAVE_VERSION);
    expect(snapshot.packs).toEqual([]);
    expect(snapshot.nodes).toEqual([]);
    expect(snapshot.edges).toEqual([]);
    expect(Number.isNaN(Date.parse(snapshot.generatedAt))).toBe(false);
  });
});
