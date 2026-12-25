/**
 * What there is to tell of a storm, in plain numbers: when it starts and where, the quiet hours,
 * when it takes off, which hundreds are passed when, who only starts late, and how it ends. The
 * words are written from these lines, so nothing in them is made up.
 */
import { weekdayAfter } from './script-check.ts';
import { countAt, isIn, passedAt, runOf } from './script-scene.ts';
import type { Part, Scene, Where } from './script-scene.ts';
import { STATES } from '../src/search/states.ts';
import { CLOSED, LATE } from './record.ts';
import type { Shown } from './record.ts';
import { clockText, dateText, numberText } from './words.ts';

/** A school coming on, or changing from late to closed or back. */
interface Light {
  readonly school: number;
  readonly minute: number;
  readonly status: Shown;
  readonly was: Shown | null;
}

function lightsOf({ changes }: Scene): Light[] {
  const lit = new Map<number, Shown>();
  return changes.flatMap(({ school, minute, status }) => {
    const was = lit.get(school) ?? null;
    if (status === null) lit.delete(school);
    else lit.set(school, status);
    return status === null || status === was ? [] : [{ school, minute, status, was }];
  });
}

/** Quiet is this long at least, with at most this share of the lights coming on. */
const QUIET = 90;
const HARDLY = 0.01;

/** The longest stretch between `from` and `to` in which at most `few` lights come on. */
export function quietIn(
  lights: readonly Pick<Light, 'minute'>[],
  few: number,
  from: number,
  to: number,
): { from: number; to: number; lit: number } | null {
  const minutes = lights.map(({ minute }) => minute).filter((m) => m > from && m < to);
  const marks = [from, ...minutes, to];
  let best: { from: number; to: number; lit: number } | null = null;
  for (let i = 0; i + 1 < marks.length; i++) {
    const last = Math.min(i + few + 1, marks.length - 1);
    const [a = 0, b = 0] = [marks[i], marks[last]];
    if (best === null || b - a > best.to - best.from) best = { from: a, to: b, lit: last - i - 1 };
  }
  return best !== null && best.to - best.from >= QUIET ? best : null;
}

/** The `minutes` in which the most lights come on. */
export function busiest(
  lights: readonly Pick<Light, 'minute'>[],
  minutes: number,
): { from: number; lit: number } {
  let best = { from: lights[0]?.minute ?? 0, lit: 0 };
  let end = 0;
  lights.forEach(({ minute }, i) => {
    while ((lights[end]?.minute ?? Infinity) <= minute + minutes) end++;
    if (end - i > best.lit) best = { from: minute, lit: end - i };
  });
  return best;
}

/** 100 when there are hundreds, else what makes a handful of steps. */
const stepOf = (most: number): number => (most >= 300 ? 100 : most >= 100 ? 50 : 10);

const AREAS = 4;

/** A night goes on until four in the morning (script-read.ts OF_A_DAY). */
const NIGHT_ENDS = 240;

export function factsOf(scene: Scene): string[] {
  const { day, where, start, end } = scene;
  const lights = lightsOf(scene);
  const one = scene.states.size === 1;
  const stateName = (code: string): string => STATES.find(([c]) => c === code)?.[1] ?? code;
  /** The state a school is in, or in a video of one state the city it is near. */
  const areaOf = (at: Where | undefined): string => {
    if (at === undefined) return 'elsewhere';
    if (!one) return stateName(at.state);
    if (at.city === null) return 'far from any city on the map';
    const [city = '', state = ''] = at.city.split(', ');
    return `around ${city}${scene.states.has(state) ? '' : ` (${state})`}`;
  };
  const clock = (minute: number): string => {
    const on = weekdayAfter(day, Math.floor(minute / 1440)).slice(0, 3);
    return `${on} ${clockText(Math.floor(minute)).padStart(8)}`;
  };
  /** "mostly southern Michigan", when three in four are in one half of the state. */
  const sideOf = (some: readonly Light[]): string => {
    if (!one) return '';
    const halves = (['north', 'south', 'east', 'west'] as const).filter((half) => {
      const inside = some.filter(({ school }) => {
        const at = where[school];
        return at !== undefined && isIn(at, { halves: [half] });
      });
      return inside.length >= 0.75 * some.length;
    });
    return halves.map((half) => `, mostly ${half}ern ${scene.name}`).join('');
  };
  const inOrder = (some: readonly Light[]): string => {
    const areas = new Map<string, number>();
    for (const { school } of some) {
      const area = areaOf(where[school]);
      areas.set(area, (areas.get(area) ?? 0) + 1);
    }
    return [...areas]
      .sort((a, b) => b[1] - a[1])
      .slice(0, AREAS)
      .map(([area, count]) => `${area} ${numberText(count)}`)
      .join(', ');
  };
  const both = (minute: number, part: Part = {}): string => {
    const { closed, late } = countAt(scene, minute, part);
    return `${numberText(closed)} closed, ${numberText(late)} late`;
  };

  /** What the clock shows at `minute`, rounded up: nothing is told of the minute after the end. */
  const upTo = (minute: number): number =>
    Math.ceil(minute) >= Math.floor(end) ? end : Math.ceil(minute);

  const lines: string[] = [];
  const [eve, on, watched] = [-1, 0, 1].map((days) => weekdayAfter(day, days));
  lines.push(
    `${scene.name}. Schools closed on ${on ?? ''}, ${dateText(day)}; people watch on ${watched ?? ''} morning.`,
    // A night ends at four: nothing is told of it when the story starts later.
    (start < NIGHT_ENDS
      ? `Say "${eve ?? ''} night" and "${on ?? ''} morning" (a night is from 6 PM to 4 AM). `
      : `Say "${on ?? ''} morning": the first comes on after the night. `) +
      `To them "last night" is ${on ?? ''} night: do not say it.`,
    `Every time is the picture's clock (${scene.letters}), and every count is what it shows then.`,
    '',
    'HOW IT STARTS',
  );
  const early = lights.filter(({ minute }) => minute <= Math.ceil(start));
  lines.push(
    `${clock(Math.ceil(start))}  the first: ${both(Math.ceil(start))} (${inOrder(early)})${sideOf(early)}`,
  );
  for (const many of [10, 50]) {
    const at = lights[many - 1]?.minute;
    if (at === undefined || at >= end) continue;
    const minute = upTo(at);
    const until = lights.filter((light) => light.minute <= minute);
    lines.push(`${clock(minute)}  ${both(minute)} (${inOrder(until)})${sideOf(until)}`);
  }

  lines.push('', 'THE QUIET HOURS');
  const few = Math.floor(lights.length * HARDLY);
  const quiet = quietIn(lights, few, start, end);
  if (quiet === null)
    lines.push(`none: something comes on at least every ${String(QUIET)} minutes`);
  else {
    const [from, to] = [Math.ceil(quiet.from), Math.floor(quiet.to)];
    lines.push(
      `${clock(from)} to ${clock(to)}  only ${String(quiet.lit)} came on; ${both(from)} as it starts`,
    );
  }

  lines.push('', 'WHEN IT TAKES OFF');
  for (const minutes of [60, 10]) {
    const { from, lit } = busiest(lights, minutes);
    const some = lights.filter(({ minute }) => minute >= from && minute <= from + minutes);
    const kinds = [CLOSED, LATE].map((kind) => some.filter(({ status }) => status === kind).length);
    lines.push(
      `${clock(from)} to ${clockText(from + minutes)}  the busiest ${String(minutes)} minutes: ` +
        `${numberText(lit)} came on, ${numberText(kinds[0] ?? 0)} closed and ` +
        `${numberText(kinds[1] ?? 0)} late (${inOrder(some)})`,
    );
  }

  for (const [kind, word] of [
    [CLOSED, 'closed'],
    [LATE, 'late'],
  ] as const) {
    const run = runOf(scene, kind);
    const most = run.reduce((high, { count }) => Math.max(high, count), 0);
    if (most < 10) continue;
    lines.push('', `THE NUMBERS PASSED, ${word.toUpperCase()}`);
    const step = stepOf(most);
    let since = -Infinity;
    const passed = (count: number): number | null => {
      const at = passedAt(run, count);
      return at === null ? null : upTo(at);
    };
    for (let count = step; count <= most; count += step) {
      const at = passed(count);
      if (at === null) break;
      // Two passed in one minute: the higher one says it.
      if (count + step <= most && passed(count + step) === at) continue;
      const some = lights.filter(
        ({ minute, status }) => status === kind && minute > since && minute <= at,
      );
      lines.push(`${clock(at)}  ${numberText(count)}: ${both(at)} (new: ${inOrder(some)})`);
      since = at;
    }
  }

  // Each part of the place as the story ends, the hardest hit first.
  const partsOf = new Map<string, { closed: number; late: number }>();
  const now = new Map<number, Shown>();
  for (const { school, status } of scene.changes) {
    if (status === null) now.delete(school);
    else now.set(school, status);
  }
  for (const [school, status] of now) {
    const area = areaOf(where[school]);
    const part = partsOf.get(area) ?? { closed: 0, late: 0 };
    if (status === LATE) part.late++;
    else part.closed++;
    partsOf.set(area, part);
  }
  const areas = [...partsOf].sort((a, b) => b[1].closed + b[1].late - a[1].closed - a[1].late);
  const lates = areas.filter(([, { closed, late }]) => late >= 10 && late > 4 * closed);
  const turned = new Set(
    lights
      .filter(({ school, status, was }) => {
        return status === CLOSED && was === LATE && now.get(school) === CLOSED;
      })
      .map(({ school }) => school),
  ).size;
  lines.push('', 'WHO ONLY STARTS LATE');
  lines.push(
    ...(lates.length === 0
      ? ['no part of it: everywhere that was hit, schools closed too']
      : lates.map(([area, { closed, late }]) => {
          return `${area}: ${numberText(late)} late, ${numberText(closed)} closed`;
        })),
  );
  if (turned > 0) lines.push(`${numberText(turned)} said late first and then closed after all`);

  lines.push('', 'HOW IT ENDS');
  lines.push(`${clock(Math.floor(end))}  ${both(end)}`);
  lines.push(
    ...areas.slice(0, 8).map(([area, { closed, late }]) => {
      return `  ${area}: ${numberText(closed)} closed, ${numberText(late)} late`;
    }),
  );
  return lines;
}
