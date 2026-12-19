// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createSnapshotGuard } from '../../src/lib/video/create-snapshot-guard';
import { readCanvasHoldsEnd } from './read-canvas-holds-end';

const NOW = 1_791_000_000_000;

/** The lines the recorder's snapshot guard logs when snapshots of one canvas block for `ms`. */
function guardLines(...blocks: number[]): string[] {
  const lines: string[] = [];
  const guard = createSnapshotGuard({ onLog: (message) => lines.push(message) });
  const canvas = {};
  let at = 0;
  for (const ms of blocks) {
    at += 100_000;
    guard.blocked(canvas, ms, at);
  }
  return lines;
}

const entry = (at: number, message: string) => ({ at, level: 'info', source: 'page:7', message });

describe('readCanvasHoldsEnd', () => {
  it('ends the last hold the recorder logged as long after its line as the line says', () => {
    // The guard holds a canvas back from the moment its snapshot returned, which the line follows.
    const [first, second] = guardLines(270, 300);
    expect(first).toContain('placeholders for 5 s');
    const diagnostics = [
      entry(NOW - 20_000, `[qh6rhq] ${first}`),
      entry(NOW - 1_000, 'video perf after 5 s: 13.6 frames/s encoded'),
      entry(NOW - 500, `[qh6rhq] ${second}`),
    ];
    const held = Number(/placeholders for (\d+) s/.exec(second ?? '')?.[1]) * 1_000;
    expect(readCanvasHoldsEnd(diagnostics)).toBe(NOW - 500 + held);
  });

  it('finds no hold where no snapshot blocked', () => {
    expect(readCanvasHoldsEnd([entry(NOW, 'recording started')])).toBeNull();
  });

  it('throws when the diagnostics probe answers something else', () => {
    expect(() => readCanvasHoldsEnd({ error: 'no such probe' })).toThrow();
  });
});
