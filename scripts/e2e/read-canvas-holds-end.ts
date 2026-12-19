/**
 * When the canvas holds a meeting page logged end, read from the Diagnostics log (the
 * `diagnostics` probe's answer), in epoch ms; null when the log holds none. A snapshot of a canvas
 * that blocks the page for more than 250 ms makes the recorder draw that canvas's tiles as
 * placeholders for a while ("… its tiles are drawn as placeholders for N s"), from the moment the
 * snapshot returned, which the line's stamp follows at once. A scenario that judges what a tile
 * shows in the file waits for the last hold to end before it stops the recording.
 */
import { z } from 'zod';

const entriesSchema = z.array(z.object({ at: z.number(), message: z.string() }));
const HELD = /drawn as placeholders for (\d+(?:\.\d+)?) s/;

export function readCanvasHoldsEnd(diagnostics: unknown): number | null {
  const ends = entriesSchema.parse(diagnostics).flatMap(({ at, message }) => {
    const seconds = HELD.exec(message)?.[1];
    return seconds === undefined ? [] : [at + Number(seconds) * 1_000];
  });
  return ends.length === 0 ? null : Math.max(...ends);
}
