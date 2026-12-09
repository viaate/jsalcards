// A SYNTHETIC full winter of the leaderboard (made-up histograms, no real day or outcome), for the
// page's speed test.
import {
  MODELS,
  SCALE,
  addDays,
  generator,
  parseLeaderboard,
  type Leaderboard,
  type Model,
} from '../leaderboard';

/** A SYNTHETIC full winter: every weekday from Oct 28 to Apr 30, both issues, every comparison. */
export function fullWinter(): Leaderboard {
  const random = generator(3);
  const days: unknown[] = [];
  let day = '2026-10-28';
  const hist = (bins: number, grid: number): number[][] => {
    const found = new Map<number, [number, number]>();
    for (let i = 0; i < bins; i += 1) {
      const at = Math.min(SCALE, Math.floor(random() * (SCALE / grid + 1)) * grid);
      const held = found.get(at) ?? [0, 0];
      held[random() < at / SCALE ? 0 : 1] += 1 + Math.floor(random() * 20);
      found.set(at, held);
    }
    return [...found].sort((x, y) => x[0] - y[0]).map(([at, [c, o]]) => [at, c, o]);
  };
  // Every chance of a block on the same rows: one histogram's weights, spread over each chance's bins.
  const block = (models: readonly Model[], bins: number): unknown => {
    const base = hist(bins, 10);
    return {
      rows: bins,
      models: Object.fromEntries(
        models.map((name) => [
          name,
          name === 'B'
            ? base.map(([at, c, o]) => [
                Math.min(SCALE, (at ?? 0) + Math.floor(random() * 10)),
                c,
                o,
              ])
            : base,
        ]),
      ),
    };
  };
  while (day <= '2027-04-30') {
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) {
      for (const issue of ['evening', 'morning']) {
        const entry: Record<string, unknown> = { day, issue };
        for (const [name, bins] of [
          ['ab', 400],
          ['ac', 100],
          ['abc', 300],
        ] as const) {
          entry[name] = {
            school_day: block(MODELS[name], bins),
            district_day: block(MODELS[name], Math.floor(bins / 3)),
          };
        }
        days.push(entry);
      }
    }
    day = addDays(day, 1);
  }
  const found = parseLeaderboard({
    schema_version: 1,
    scale: SCALE,
    updated_at: '2027-05-01T13:00:00Z',
    days,
  });
  if (found === null) throw new Error('the made-up winter does not read');
  return found;
}
