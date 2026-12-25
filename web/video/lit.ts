/** Which schools are lit on a frame, and since when. Pure, tested without a page. */
import type { Design } from './design.ts';
import type { Change, Shown } from './record.ts';

/** Each frame's lights: every lit school's status and the frame it came on; -1 for no pulse. */
export type LitFrame = ReadonlyMap<number, { readonly status: Shown; readonly since: number }>;

/** The lights `changes` make on `frame`, worked out from the first frame on. */
export function litOn(
  design: Pick<Design, 'beats'>,
  changes: readonly Change[],
  frame: number,
): LitFrame {
  const lit = new Map<number, { status: Shown; since: number }>();
  let done = 0;
  let at = -Infinity;
  for (let f = 0; f <= frame; f++) {
    const beat = design.beats[f];
    if (beat === undefined) throw new Error(`there is no frame ${String(f)}`);
    if (beat.minute < at) {
      // The clock ran back: from the start of the record again, with no pulse.
      lit.clear();
      done = 0;
    }
    const back = beat.minute < at;
    at = beat.minute;
    for (let change = changes[done]; change !== undefined; change = changes[++done]) {
      if (change.minute > at) break;
      if (change.status === null) lit.delete(change.school);
      else {
        const was = lit.get(change.school);
        const pulses = beat.pulse && !back;
        if (was?.status !== change.status) {
          lit.set(change.school, { status: change.status, since: pulses ? f : -1 });
        }
      }
    }
  }
  return lit;
}
