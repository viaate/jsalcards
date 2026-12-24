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
  /** Its first light and the minute it ends on (tell), on the video's clock. */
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
 * A late story runs on while more than this share of its late schools has yet to close or go
 * remote: the number it ends on must still be true of nearly all of them that morning.
 */
const STILL_TURNING = 0.1;

/** What was lit after one minute's changes. */
interface Moment {
  readonly minute: number;
  /** How many of the changes had come by then. */
  readonly upTo: number;
  readonly closed: number;
  readonly late: number;
  /** Late now, but closed or remote later that morning. */
  readonly turning: number;
}

function momentsOf(changes: readonly Change[]): Moment[] {
  const turns = new Map<number, number>();
  for (const { school, minute, status, turned } of changes) {
    if (status === CLOSED || turned === true) turns.set(school, minute);
  }
  const lit = new Map<number, Shown>();
  const moments: Moment[] = [];
  changes.forEach(({ school, minute, status }, i) => {
    if (status === null) lit.delete(school);
    else lit.set(school, status);
    if (changes[i + 1]?.minute === minute) return;
    const late = [...lit].filter(([, shown]) => shown === LATE);
    moments.push({
      minute,
      upTo: i + 1,
      closed: lit.size - late.length,
      late: late.length,
      turning: late.filter(([one]) => (turns.get(one) ?? minute) > minute).length,
    });
  });
  return moments;
}

/** The first of `moments` with the most schools `kind`, and of those with the most of the other. */
function most(kind: 'closed' | 'late', moments: readonly Moment[]): Moment | undefined {
  const other = kind === 'closed' ? 'late' : 'closed';
  return moments.reduce<Moment | undefined>((best, now) => {
    if (best === undefined || now[kind] > best[kind]) return now;
    // As many of its own and more of the other: a wave of late starts after the last closing.
    return now[kind] === best[kind] && now[other] > best[other] ? now : best;
  }, undefined);
}

/** There is no story: no school was closed or late, or every late one went remote. */
export class NothingLit extends Error {}

/**
 * The story `changes` tell, up to the first minute its lead count (closed, or late) is highest, with
 * the most of the other kind beside it; `around` are the changes of the schools outside the place.
 *
 * Late starts often turn into closings within the hour. When many of them do (STILL_TURNING), the
 * story runs on past the most late starts, to the most closings after that.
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
  const moments = momentsOf(changes);
  const closings = most('closed', moments);
  const lates = most('late', moments);
  // Closed leads, for that is what people come for; late does on a day that is mostly late.
  const lateLeads = (lates?.late ?? 0) > 2 * (closings?.closed ?? 0);
  let end = lateLeads ? lates : closings;
  const settled = ({ late, turning }: Moment): boolean => turning <= late * STILL_TURNING;
  if (lateLeads && lates !== undefined && !settled(lates)) {
    end = most(
      'closed',
      moments.filter((moment) => moment.minute >= lates.minute && settled(moment)),
    );
  }
  if (end === undefined || end.closed + end.late === 0) {
    throw new NothingLit('no school there was closed or late that day');
  }
  const { minute, closed, late } = end;
  const kept = numbered(changes.slice(0, end.upTo), at);
  return {
    ...kept,
    around: numbered(
      around.filter((change) => change.minute <= minute),
      at,
    ),
    lead: late > 2 * closed ? LATE : CLOSED,
    start: kept.changes[0]?.minute ?? 0,
    end: minute,
    closed,
    late,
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
  for (const { school, minute, status, burst = minute } of story.changes) {
    if (status === null) {
      lit.delete(school);
      continue;
    }
    if (lit.get(school) === status) continue;
    lit.set(school, status);
    const last = bursts.at(-1);
    if (last?.minute === burst) last.lit++;
    else bursts.push({ minute: burst, lit: 1 });
  }
  return bursts;
}

/** The longest a school's light waits for its turn, in minutes on the video's clock. */
export const TURN_WAIT = 15;
/** The part of its last minute a story still runs: its last lights come on in it. */
const LAST = 0.999;

/** How long the lights of `minute` have to come on, in minutes: to the next ones, or the end. */
function roomOf(minute: number, next: number | undefined, end: number): number {
  return next === undefined ? end + LAST - minute : Math.min(TURN_WAIT, next - minute);
}

/** Any order, but always the same: neighbors in a list do not light side by side. */
const shuffled = (school: number): number => Math.imul(school + 1, 0x9e3779b1) >>> 0;

/**
 * `story` with its schools coming on one by one. The record learns of many in one minute, and a
 * burst of them reads as one flash; here they take turns until the next burst, TURN_WAIT minutes
 * at the most. A light is never earlier than its minute, so no count is ever more than the map
 * showed by the time on the clock, and the last one is on before the story's last minute is over.
 */
export function oneByOne(story: Story): Story {
  const spread = (changes: readonly Change[]): Change[] => {
    const groups = new Map<number, Change[]>();
    for (const change of changes) {
      const group = groups.get(change.minute);
      if (group === undefined) groups.set(change.minute, [change]);
      else group.push(change);
    }
    const minutes = [...groups.keys()];
    return [...groups].flatMap(([minute, group], at) => {
      const room = roomOf(minute, minutes[at + 1], story.end);
      return group
        .sort((a, b) => shuffled(a.school) - shuffled(b.school))
        .map((change, i) => ({
          ...change,
          minute: minute + (room * i) / group.length,
          burst: minute,
        }));
    });
  };
  return {
    ...story,
    changes: spread(story.changes),
    around: { ...story.around, changes: spread(story.around.changes) },
    end: story.end + LAST,
  };
}

/**
 * Whether there is anything to build up: a place whose lights all came on in one minute (one big
 * district, a small state) would only stand still for ten seconds.
 */
export function builds(story: Pick<Story, 'changes'>): boolean {
  return burstsOf(story).length > 1;
}

/** How much of the clock's running time goes to the bursts; the rest is spread over the hours. */
const BURST_SHARE = 0.86;

/**
 * The clock's pace over the build: `minuteAt(share)` for a share 0 to 1 of its time. It hurries
 * through the quiet hours and slows while many schools light, and never runs back.
 */
export function pace(story: Story, burstShare = BURST_SHARE): (share: number) => number {
  const { start, end } = story;
  const bursts = burstsOf(story);
  const span = Math.max(1, end - start);
  // A burst twice as big gets less than twice the time: its lights come faster, as the storm does.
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
    spent += ((1 - burstShare) * (burst.minute - minute)) / span;
    corners.push([spent, burst.minute]);
    // The time a burst is given runs from its first light to its last, the clock with it.
    const room = Math.min(TURN_WAIT, (bursts[i + 1]?.minute ?? end) - burst.minute);
    spent += (burstShare * (weights[i] ?? 0)) / whole;
    spent += ((1 - burstShare) * room) / span;
    minute = burst.minute + room;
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
