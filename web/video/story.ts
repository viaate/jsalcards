/**
 * What a video tells, worked out before anything is drawn: which schools light and when, where
 * the story ends, how fast its clock runs, and what each frame shows.
 *
 * Everything on the screen comes from here as numbers, so the counts are the lights: a frame's
 * count is how many schools it draws lit. Pure math, tested without a browser.
 */
import { CLOSED, LATE } from './record.ts';
import type { Change, Shown } from './record.ts';

export const FPS = 30;

export interface School {
  readonly lon: number;
  readonly lat: number;
}

/** The part of a day a video tells. */
export interface Story {
  /** The changes up to its end, in order; `school` is a place in `schools`. */
  readonly changes: readonly Change[];
  readonly schools: readonly School[];
  /** The count the video is about: closed, or late on a day that is mostly late. */
  readonly lead: Shown;
  /** Its first light and the minute the lead count was highest, on the video's clock. */
  readonly start: number;
  readonly end: number;
  /**
   * The schools outside the place that the map lit too: they keep the map's own small glow, as
   * on the storm cards, and are not counted.
   */
  readonly around: { readonly changes: readonly Change[]; readonly schools: readonly School[] };
  /** What the map showed at its end. */
  readonly closed: number;
  readonly late: number;
}

/** `changes` with their schools numbered anew, from 0, and where each is. */
function numbered(
  changes: readonly Change[],
  at: (school: number) => School,
): { changes: Change[]; schools: School[] } {
  const places = new Map<number, number>();
  const schools: School[] = [];
  const renamed = changes.map((change) => {
    let place = places.get(change.school);
    if (place === undefined) {
      place = schools.push(at(change.school)) - 1;
      places.set(change.school, place);
    }
    return { ...change, school: place };
  });
  return { changes: renamed, schools };
}

/** A school day's story is told by noon, in minutes after midnight. */
const NOON = 12 * 60;

/**
 * The story `changes` tell, up to the first minute its lead count (closed, or late) is highest, with
 * the most of the other kind beside it; `around` are the changes of the schools outside the place.
 */
export function tell(
  changes: readonly Change[],
  at: (school: number) => School,
  around: readonly Change[] = [],
): Story {
  // Told by noon: what is lit later that day is news of tomorrow or a late word of today. A day
  // with nothing lit by then is told whole.
  const early = changes.filter(({ minute }) => minute <= NOON);
  if (early.length > 0 && early.length < changes.length) return tell(early, at, around);
  const lit = new Map<number, Shown>();
  const ends = [CLOSED, LATE].map(() => ({ most: 0, minute: 0, upTo: 0, closed: 0, late: 0 }));
  for (let i = 0; i < changes.length;) {
    const minute = changes[i]?.minute ?? 0;
    for (; i < changes.length && changes[i]?.minute === minute; i++) {
      const change = changes[i];
      if (change === undefined) break;
      if (change.status === null) lit.delete(change.school);
      else lit.set(change.school, change.status);
    }
    const closed = [...lit.values()].filter((status) => status === CLOSED).length;
    const late = lit.size - closed;
    ends.forEach((end, kind) => {
      const now = kind === CLOSED ? closed : late;
      // As many of its own and more of the other: a wave of late starts after the last closing.
      const more = now === end.most && lit.size > end.closed + end.late;
      if (now > end.most || (now > 0 && more))
        ends[kind] = { most: now, minute, upTo: i, closed, late };
    });
  }
  // Closed leads, for that is what people come for; late does on a day that is mostly late.
  const lead = (ends[LATE]?.most ?? 0) > 2 * (ends[CLOSED]?.most ?? 0) ? LATE : CLOSED;
  const end = ends[lead];
  if (end === undefined || end.most === 0) {
    throw new Error('no school there was closed or late that day');
  }
  const kept = numbered(changes.slice(0, end.upTo), at);
  return {
    ...kept,
    around: numbered(
      around.filter(({ minute }) => minute <= end.minute),
      at,
    ),
    lead,
    start: kept.changes[0]?.minute ?? 0,
    end: end.minute,
    closed: end.closed,
    late: end.late,
  };
}

/** A burst: the lights that came on, or changed color, in one minute. */
export interface Burst {
  readonly minute: number;
  readonly lit: number;
}

export function burstsOf(story: Pick<Story, 'changes'>): Burst[] {
  const lit = new Map<number, Shown>();
  const bursts: { minute: number; lit: number }[] = [];
  for (const { school, minute, status } of story.changes) {
    if (status === null) {
      lit.delete(school);
      continue;
    }
    if (lit.get(school) === status) continue;
    lit.set(school, status);
    const last = bursts.at(-1);
    if (last?.minute === minute) last.lit++;
    else bursts.push({ minute, lit: 1 });
  }
  return bursts;
}

/** How much of the clock's running time goes to the bursts; the rest is spread over the hours. */
const BURST_SHARE = 0.86;

/**
 * The clock's pace over the build: `minuteAt(share)` for a share 0 to 1 of its time. It hurries
 * through the quiet hours and slows where many schools light, and never stops or runs back.
 */
export function pace(story: Story, burstShare = BURST_SHARE): (share: number) => number {
  const { start, end } = story;
  // The first lights are on as the clock starts: time spent on them would hold it still.
  const bursts = burstsOf(story).filter(({ minute }) => minute > start);
  const span = Math.max(1, end - start);
  // A burst twice as big gets less than twice the time, so no one minute holds the clock still.
  const weights = bursts.map(({ lit }) => Math.sqrt(lit));
  const whole = Math.max(
    1e-9,
    weights.reduce((sum, weight) => sum + weight, 0),
  );
  /** [share of the time, minute] corners, ascending in both. */
  const corners: [number, number][] = [[0, start]];
  let spent = 0;
  let minute = start;
  bursts.forEach((burst, i) => {
    // The time a burst is given runs up to it, from the minute of the one before.
    spent += (burstShare * (weights[i] ?? 0)) / whole;
    spent += ((1 - burstShare) * (burst.minute - minute)) / span;
    minute = burst.minute;
    corners.push([spent, minute]);
  });
  corners.push([1, end]);
  return (share) => {
    if (share <= 0) return start;
    if (share >= 1) return end;
    let i = 1;
    while (i < corners.length - 1 && (corners[i]?.[0] ?? 1) < share) i++;
    const [t0, m0] = corners[i - 1] ?? [0, start];
    const [t1, m1] = corners[i] ?? [1, end];
    return t1 <= t0 ? m1 : m0 + ((m1 - m0) * (share - t0)) / (t1 - t0);
  };
}

/**
 * The frames beats fall on: every beat of `bpm` from `from` to `to` (frames), each `per` times.
 */
export function beatFrames(bpm: number, from: number, to: number, per = 1): number[] {
  const step = (60 * FPS) / (bpm * per);
  const frames: number[] = [];
  for (let k = 0; ; k++) {
    const frame = Math.round(from + k * step);
    if (frame > to) return frames;
    if (frame !== frames.at(-1)) frames.push(frame);
  }
}
