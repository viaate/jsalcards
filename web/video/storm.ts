/**
 * Makes a storm's video: `npm run video -- --day 2026-12-15 --place michigan`.
 *
 * Reads the site's own public files (the school directory, the time zones, the day's record),
 * works out the story (story.ts), draws every frame of it on a page of its own (stage.ts) in
 * headless Chromium, and packs the frames with ffmpeg (film.ts). docs/video.md has the options.
 */
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import type { Job } from './design.ts';
import { film } from './film.ts';
import { placeOf, stateOf } from './place.ts';
import type { Place, Shape } from './place.ts';
import { isDay, onOneClock, readDay, sameStamp } from './record.ts';
import { dayFile, readSite } from './site.ts';
import { FPS, tell } from './story.ts';
import type { School, Story } from './story.ts';
import { ffmpeg, say } from './tools.ts';
import { WHYS } from './words.ts';

const here = import.meta.dirname;

/** The clocks a video can be on, and their letters. */
const CLOCKS: Readonly<Record<string, string>> = {
  'America/New_York': 'ET',
  'America/Chicago': 'CT',
  'America/Denver': 'MT',
  'America/Phoenix': 'MT',
  'America/Los_Angeles': 'PT',
};

/** The lower 48 from corner to corner. */
const COUNTRY: readonly School[] = [
  { lon: -124.8, lat: 49.4 },
  { lon: -66.9, lat: 24.5 },
];

/** The states' shapes the map itself carries. */
function shapes(): Shape[] {
  const source = readFileSync(join(here, '../src/map/basemap/us-geo.ts'), 'utf8');
  const file = /geo\/us-states\.[0-9a-f]+\.json/.exec(source)?.[0];
  if (file === undefined) throw new Error('the map names no file of state shapes');
  const data = JSON.parse(readFileSync(join(here, '../public', file), 'utf8')) as {
    states: Shape[];
  };
  return data.states;
}

/**
 * What the camera frames: a state's own outline (its biggest piece of land), so its shape is
 * known at once; the lit schools themselves for anything bigger.
 */
function aimOf(place: Place, story: Story, states: readonly Shape[]): readonly School[] {
  const [code, second] = [...place.states];
  if (code === undefined || second !== undefined) return story.schools;
  const rings = states.find(({ name }) => name === place.name)?.rings ?? [];
  const corners = rings.map((ring) =>
    Array.from({ length: ring.length / 2 }, (_, i) => ({
      lon: ring[i * 2] ?? 0,
      lat: ring[i * 2 + 1] ?? 0,
    })),
  );
  const area = (ring: readonly School[]): number =>
    Math.abs(
      ring.reduce((sum, a, i) => {
        const b = ring[(i + 1) % ring.length] ?? a;
        return sum + a.lon * b.lat - b.lon * a.lat;
      }, 0),
    );
  return corners.sort((a, b) => area(b) - area(a))[0] ?? story.schools;
}

/** The story of `day` in `asked`, from the site's public record. */
async function job(
  { day, asked, why }: { day: string; asked: string; why: string },
  seconds: number,
  bpm: number | null,
): Promise<Job> {
  const place = placeOf(asked);
  const cache = join(here, 'out/cache');
  const [site, file] = await Promise.all([readSite(cache), dayFile(day)]);
  const record = readDay(file);
  if (!sameStamp(record.directory, site.stamp)) {
    throw new Error(`the record of ${day} is for another edition of the school directory`);
  }
  const states = shapes();
  const lon = (school: number): number => site.lngLat[school * 2] ?? 0;
  const lat = (school: number): number => site.lngLat[school * 2 + 1] ?? 0;
  const timed = record.runs.filter(({ school }) => site.zoneOf(school) !== null);
  const inPlace = ({ school }: { school: number }): boolean => {
    const state = stateOf(site.ids[school] ?? '', lon(school), lat(school), states);
    return state !== null && place.states.has(state);
  };
  const runs = timed.filter(inPlace);
  if (runs.length === 0) throw new Error(`no school in ${place.name} was closed or late on ${day}`);
  // The clock most of the story's schools keep.
  const zones = new Map<string, number>();
  const zoneOf = (school: number): string => site.zoneOf(school) ?? 'America/New_York';
  for (const { school } of runs) zones.set(zoneOf(school), (zones.get(zoneOf(school)) ?? 0) + 1);
  const clock = [...zones].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'America/New_York';
  const around = timed.filter((run) => !inPlace(run));
  const story = tell(
    onOneClock({ day, runs }, zoneOf, clock),
    (school) => ({ lon: lon(school), lat: lat(school) }),
    onOneClock({ day, runs: around }, zoneOf, clock),
  );
  if (!record.final) say(`${day} is not over yet: this is the record so far`);
  return {
    story,
    place: place.name,
    day,
    why,
    zone: CLOCKS[clock] ?? '',
    bpm,
    seconds,
    aim: aimOf(place, story, states),
    wide: place.slug === 'us' ? COUNTRY : null,
    dots: [...site.lngLat],
  };
}

const MOST_BYTES = 20_000_000;

const USAGE = `npm run video -- --day YYYY-MM-DD [--place us|michigan|great-lakes] [--bpm 120]
  [--why snow] [--seconds 10] [--out FILE.mp4] [--browsers N] [--stills 0,90,180 (PNG frames
  beside the video's name, no video)] [--chromium PATH (or CHROMIUM; Playwright's own by default)]`;

export async function storm(argv: readonly string[]): Promise<void> {
  const { values: args } = parseArgs({
    args: [...argv],
    options: {
      kind: { type: 'string', default: 'storm' },
      day: { type: 'string' },
      place: { type: 'string', default: 'us' },
      seconds: { type: 'string', default: '10' },
      why: { type: 'string', default: 'weather' },
      bpm: { type: 'string' },
      out: { type: 'string' },
      browsers: { type: 'string' },
      stills: { type: 'string' },
      chromium: { type: 'string', default: process.env.CHROMIUM },
      help: { type: 'boolean', default: false },
    },
  });
  if (args.help || args.day === undefined || !isDay(args.day)) {
    say(USAGE);
    process.exitCode = args.help ? 0 : 1;
    return;
  }
  const seconds = Number(args.seconds);
  if (!(seconds >= 8 && seconds <= 15)) throw new Error('--seconds is 8 to 15');
  const bpm = args.bpm === undefined ? null : Number(args.bpm);
  if (bpm !== null && !(bpm >= 60 && bpm <= 200)) throw new Error('--bpm is 60 to 200');
  const count = Number(args.browsers ?? Math.max(1, Math.min(3, availableParallelism() - 1)));
  if (!Number.isInteger(count) || count < 1) throw new Error('--browsers is 1 or more');
  const asked = args.stills?.split(',').map(Number);
  const frames = Math.round(seconds * FPS);
  if (asked?.some((frame) => !Number.isInteger(frame) || frame < 0 || frame >= frames) === true) {
    throw new Error(`--stills are frames from 0 to ${String(frames - 1)}`);
  }
  // Asked for now, not after minutes of drawing.
  if (asked === undefined) ffmpeg(['-version']);
  if (!(args.out ?? '.mp4').endsWith('.mp4')) throw new Error('--out is a file that ends in .mp4');
  if (!WHYS.includes(args.why)) throw new Error(`--why is one of ${WHYS.join(', ')}`);
  const made = await job({ day: args.day, asked: args.place, why: args.why }, seconds, bpm);
  const out = resolve(args.out ?? join(here, 'out', `${args.day}-${placeOf(args.place).slug}.mp4`));
  const { story } = made;
  await film({
    page: 'index.html',
    job: made,
    out,
    stills: asked,
    browsers: count,
    chromium: args.chromium,
    hosts: [],
    sound: null,
    mostBytes: MOST_BYTES,
    rate: '10M',
    told: (frames) =>
      `${made.place}, ${args.day ?? ''}: ${String(story.closed)} closed, ` +
      `${String(story.late)} late; ${String(frames)} frames`,
  });
}
