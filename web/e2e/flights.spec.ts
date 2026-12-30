/**
 * The mode switch and Flights mode (flights spec FL-2): switching and Back, the mode kept on the
 * device, deep links to an airport, a route and a flight, the airport panel's answer and FAA
 * line, an old file turning gray with its age, search, the Best time to fly grid, the light
 * theme, a phone's width, and Schools left exactly as it was.
 *
 * The suite's build has no live root, so the flights files are read from the site's own data
 * folder, which these checks answer for: every chance, FAA program, record, usual flight and
 * waiver in them is SYNTHETIC, made up here and living only in this test. The airports are the
 * site's own (public/flights/airports.json).
 *
 * The street tiles are the tests' own (streets.ts), so none of this needs the network but the
 * test of the tags among the place names, which wants the real map's.
 */
import { readFileSync } from 'node:fs';

import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';

import { viewAt } from './address';
import { flightsCopy } from '../src/copy-flights';
import { BASEMAP_IDS } from '../src/map/basemap/ids';
import { OFFSHORE_OPEN_ZOOM } from '../src/modes/flights/us-offshore';
import { contrastOf } from './contrast';
import { test } from './streets';
import { fontsReady } from './waits';

/** Schools' layers on the shared map (src/modes/schools-layers.ts SCHOOL_LAYER_IDS). */
const SCHOOL_LAYER_IDS = [
  BASEMAP_IDS.glow,
  BASEMAP_IDS.schoolDots,
  BASEMAP_IDS.schoolLight,
  BASEMAP_IDS.schoolSelected,
  BASEMAP_IDS.schoolNames,
  BASEMAP_IDS.schoolSpace,
  'later-rings',
  'later-rings-near',
  'later-rings-close',
];

const ROW = (n: number): number[] => [n, n, n, n, n];

/** The local date in a zone at `at`. */
function localDay(at: Date, zone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(at);
}

/**
 * The page's clock in the checks that need one: Monday, Jan 5, 2026, 8:00 am in Kansas City
 * (CST), so every block and usual flight before it is over and every one after it is not.
 */
const NOW = new Date('2026-01-05T14:00:00Z');

// The site's service worker, once it controls a page, fetches the flights files itself, past the
// page's routes below: a test that goes to a third address could read the real (empty) host and
// show "could not read". Every test here serves its own files, so no worker takes part.
test.use({ serviceWorkers: 'block' });
const ALL = [0b11111, 0b11111, 0b11111];

interface Files {
  readonly generatedAt: Date;
  /** MCI's cancel chance in every block. */
  readonly mciCancel?: number;
  /** MCI's departure cancel chances by day and block, in place of mciCancel's. */
  readonly mciRows?: (number | null)[][];
  /** MCI's departure chances of a 45+ minute delay by day and block, in place of 6% everywhere. */
  readonly mciLate?: number[][];
  /** Every MCI value the usual rate. */
  readonly mciUsual?: boolean;
  readonly mciWhy?: number[][];
  readonly programs?: unknown[];
  /** LAX's FAA programs. */
  readonly laxPrograms?: unknown[];
  /** More airports in the live file: code, zone and cancel chance in every block. */
  readonly extra?: readonly (readonly [string, string, number])[];
  /** A SkyWest (OO) flight from MCI with a number a bigger airline sells it under. */
  readonly regional?: boolean;
  readonly waivers?: unknown;
  /** When the FAA's programs were read, if not with the rest of the file. */
  readonly programsAt?: Date;
  /** Fields of an airport's live entry by its code, over the made-up ones (JFK is added). */
  readonly over?: Readonly<Record<string, Record<string, unknown>>>;
  /** More records/<code>.json files, by code, beside MCI's. */
  readonly records?: Readonly<Record<string, unknown>>;
  /** More routes/<code>.json files' usual flights, by code, beside MCI's. */
  readonly routes?: Readonly<Record<string, readonly unknown[]>>;
  /** A month a year back in those files, beside the newest one: its usual flights, by code. */
  readonly yearBack?: Readonly<Record<string, readonly unknown[]>>;
  /** flights/track-record.json. */
  readonly track?: unknown;
  /** The model the live file names its chances as from (its `fit`); none by default. */
  readonly fit?: string;
}

function airport(code: string, zone: string, cancel: number, made: Date, programs: unknown[] = []) {
  return {
    code,
    today: localDay(made, zone),
    dep_canc: [ROW(cancel), ROW(cancel), ROW(cancel)],
    dep_late: [ROW(60), ROW(60), ROW(60)],
    arr_canc: [ROW(cancel), ROW(cancel), ROW(cancel)],
    arr_late: [ROW(60), ROW(60), ROW(60)],
    rough: [cancel, cancel, cancel],
    runs: [null, null, null],
    usual: [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ],
    rough_usual: 0,
    why: [[0], [], []],
    programs,
    alerts: [],
    now: null,
  };
}

/**
 * How long a check may take once a page or a panel opens or a panel closes: the map's next frame is
 * drawn in software here (SwiftShader), and Chrome's read of it (GLES2::ReadPixels) has held a
 * phone's page for 6 s and more at its 2.6x screen, so the page could not answer a check within
 * 5 s while the focus was already where it belongs (CI run 48073987638), and one question
 * for a flight's rows, asked 2 s after the page opened, had no answer 5 s later (51273603069).
 */
const REDRAW = { timeout: 30_000 };

/** Answers for the flights files the page reads from the site's data folder. */
/** The rows under a Flights answer (LR-F18.2), each as "label | value". */
async function factRows(scope: Locator): Promise<string[]> {
  return scope
    .locator('.fl-fact')
    .evaluateAll((rows) =>
      rows.map(
        (row) =>
          `${row.querySelector('dt')?.textContent.trim() ?? ''} | ${row.querySelector('dd')?.textContent.trim() ?? ''}`,
      ),
    );
}

/** The one usual note's words after its subject (copy-flights.ts usualNote, LR-SF8). */
const usualSaid = (subject: string, where = 'here'): string => {
  const both =
    subject.startsWith('Both') || (subject.includes('cancel') && subject.includes('delay'));
  const what = both
    ? 'get cancelled or leave 45+ min late'
    : subject.includes('delay')
      ? 'leave 45+ min late'
      : 'get cancelled';
  return `${subject} the usual rate. That is how often flights ${where} ${what} at this time of year. It is not a forecast, so it does not count the coming weather or FAA delays.`;
};

/** How often the page's own time below is told on, in milliseconds. */
const BEAT_MS = 50;

interface OwnTime {
  /** The page's own time now. */
  readonly ran: () => number;
  /** How much of it, from one such time to another, a frame the page waited for was late. */
  readonly late: (from: number, to: number) => number;
  /** The page's own time when each thing watched for was first there. */
  readonly seen: Partial<Record<string, number>>;
}

/**
 * Keeps the page's own time: the milliseconds it had to itself, told on every BEAT_MS by its real
 * timers. A frame that holds the page counts as two beats at most, however long the hold: without
 * a graphics card the map's first frame over streets holds it for 7 s and more on a busy machine
 * (e2e/app.spec.ts FIRST_FLIGHT_MS), and every timer of the page's with it, which no phone does. A
 * wait of the page's own counts in full. It notes when each of `marks` (a selector, and the whole
 * text it must have) is first there, and each frame that came late (lateFrames below). Only for a
 * page whose date is fixed by fixDate below, never by page.clock, which can make a wait of the
 * page's longer than the page asked for.
 */
async function keepOwnTime(
  page: Page,
  marks: Readonly<Record<string, readonly [selector: string, text?: string]>> = {},
): Promise<void> {
  await page.addInitScript(
    ({ beat, wanted }) => {
      const wait = window.setTimeout.bind(window);
      const now = performance.now.bind(performance);
      let last = now();
      let told = 0;
      const ran = (): number => told + Math.min(now() - last, 2 * beat);
      const tick = (): void => {
        told = ran();
        last = now();
        wait(tick, beat);
      };
      wait(tick, beat);
      /** The frames that came late: when each was due, two beats after its ask, and came. */
      const frames: [due: number, came: number][] = [];
      const ask = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) => {
        const due = ran() + 2 * beat;
        return ask((time) => {
          if (ran() > due) frames.push([due, ran()]);
          draw(time);
        });
      };
      const late = (from: number, to: number): number => {
        let sum = 0;
        let counted = from;
        for (const [due, came] of frames) {
          const start = Math.max(due, counted);
          const end = Math.min(came, to);
          if (end <= start) continue;
          sum += end - start;
          counted = end;
        }
        return sum;
      };
      const seen: Partial<Record<string, number>> = {};
      new MutationObserver(() => {
        for (const [name, [selector, text]] of Object.entries(wanted)) {
          if (seen[name] !== undefined) continue;
          const element = document.querySelector(selector);
          if (element === null) continue;
          if (text === undefined || element.textContent.trim() === text) seen[name] = ran();
        }
      }).observe(document, { childList: true, characterData: true, subtree: true });
      Object.assign(window, { __own: { ran, late, seen } satisfies OwnTime });
    },
    { beat: BEAT_MS, wanted: marks },
  );
}

/** The page's own time now (keepOwnTime). */
async function ownTime(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __own: OwnTime }).__own.ran());
}

/** The page's own time when the thing watched for as `name` came (keepOwnTime), once it has. */
async function cameAt(page: Page, name: string, timeout?: number): Promise<number> {
  const at = await page.waitForFunction(
    (mark) => (window as unknown as { __own: OwnTime }).__own.seen[mark],
    name,
    { polling: 100, timeout: timeout ?? 30_000 },
  );
  return (await at.jsonValue()) ?? Infinity;
}

/**
 * How much of the page's own time (keepOwnTime) from `from` to `to` a frame it had asked for was
 * late, past two beats. Without a graphics card the browser can keep the next frame from a page for
 * 8 s while the page's timers run on. Only for what the map draws, and only from the end of the
 * page's own waits, which always count: a page that asks again too late fails under such a frame too.
 */
async function lateFrames(page: Page, from: number, to: number): Promise<number> {
  return page.evaluate(
    ([start, end]) => (window as unknown as { __own: OwnTime }).__own.late(start, end),
    [from, to] as const,
  );
}

/**
 * Stops the page's calendar at `now`, before it opens or while it is open, and nothing else (as
 * app.spec.ts fixDate): its timers and frames stay the browser's own. For a check that holds the
 * page to seconds. page.clock runs both itself, and where a frame has held the page it sets its
 * own time back by as long as that hold lasted: a timer the page set just as the hold ended then
 * runs that much late. So the page's 2 s wait after a failed read took 10 s where the map had held
 * the page for 8, and all 10 counted as the page's own (CI run 51986053723).
 */
async function fixDate(page: Page, now: Date): Promise<void> {
  const fix = (time: number): void => {
    class FixedDate extends Date {
      constructor(...args: unknown[]) {
        super(...((args.length === 0 ? [time] : args) as [number]));
      }

      static override now(): number {
        return time;
      }
    }
    globalThis.Date = FixedDate as unknown as DateConstructor;
  };
  await page.addInitScript(fix, now.getTime());
  await page.evaluate(fix, now.getTime());
}

/** The tags the map's overlay shows now, each with its look (layer.ts writes them on it). */
async function shownTags(page: Page): Promise<[string, string][]> {
  const said = await page
    .locator('canvas.flights-airport-tags')
    .evaluate((node) => (node as HTMLCanvasElement).dataset.tags ?? '')
    .catch(() => '');
  return said
    .split(' ')
    .filter((each) => each !== '')
    .map((each) => each.split(':') as [string, string]);
}

/** Every label layer's visibility and filter, and the place and state names drawn now. */
async function labelState(page: Page): Promise<{ layers: string[]; names: string[] }> {
  return page.evaluate(() => {
    const map = (window as unknown as { snowlightMap?: LabelMap }).snowlightMap;
    if (map === undefined) return { layers: ['no map'], names: [] };
    const labels = map.getStyle().layers.filter((layer) => layer.type === 'symbol');
    const ids = labels.map((layer) => layer.id);
    return {
      layers: ids.map(
        (id) =>
          `${id} ${JSON.stringify(map.getLayoutProperty(id, 'visibility') ?? 'visible')} ${JSON.stringify(map.getFilter(id) ?? null)}`,
      ),
      names: map
        .queryRenderedFeatures({
          layers: ids.filter((id) => /label-(city|town|village|state)|states-in-view/.test(id)),
        })
        .map(
          (feature) =>
            `${feature.layer.id}:${String(feature.properties.name ?? feature.properties.label)}`,
        )
        .sort(),
    };
  });
}

/**
 * The tags the overlay drew at rest, each with its box on the map's canvas, and the map's
 * labels any of them meets, as MapLibre itself hit-tests its placed labels.
 */
async function tagsAndNames(page: Page): Promise<{
  boxes: [string, number, number, number, number][];
  met: string[];
  names: number;
  width: number;
  height: number;
}> {
  return page.evaluate(() => {
    const map = (window as unknown as { snowlightMap?: LabelMap }).snowlightMap;
    const overlay = document.querySelector<HTMLCanvasElement>('canvas.flights-airport-tags');
    if (map === undefined || overlay === null)
      return { boxes: [], met: ['no map'], names: 0, width: 0, height: 0 };
    const boxes = JSON.parse(overlay.dataset.boxes ?? '[]') as [
      string,
      number,
      number,
      number,
      number,
    ][];
    const labels = map
      .getStyle()
      .layers.filter((layer) => layer.type === 'symbol')
      .map((layer) => layer.id);
    const met = boxes.flatMap(([code, x0, y0, x1, y1]) =>
      map
        .queryRenderedFeatures(
          [
            [x0, y0],
            [x1, y1],
          ],
          { layers: labels },
        )
        .map(
          (feature) =>
            `${code} over ${feature.layer.id}:${String(feature.properties.name ?? feature.properties.label)}`,
        ),
    );
    const names = map.queryRenderedFeatures({
      layers: labels.filter((id) => /label-(city|town|village|state)/.test(id)),
    }).length;
    const canvas = map.getCanvas();
    return { boxes, met, names, width: canvas.clientWidth, height: canvas.clientHeight };
  });
}

/** The map as the label checks read it. */
interface LabelMap {
  getStyle(): { layers: { id: string; type: string }[] };
  getLayoutProperty(id: string, name: string): unknown;
  getFilter(id: string): unknown;
  queryRenderedFeatures(
    geometry: [[number, number], [number, number]] | { layers: string[] },
    options?: { layers: string[] },
  ): { layer: { id: string }; properties: Record<string, unknown> }[];
  getCanvas(): HTMLCanvasElement;
}

async function serveFlights(page: Page, files: Files): Promise<void> {
  const made = files.generatedAt;
  const stamp = `${made.toISOString().slice(0, 16).replace(/[-:]/g, '')}Z`;
  const at = made.toISOString().replace(/\.\d+Z$/, 'Z');
  const live = {
    schema_version: 1,
    generated_at: at,
    slot: 'slot-1',
    stamp,
    run: at,
    programs_at:
      files.programsAt === undefined ? at : files.programsAt.toISOString().replace(/\.\d+Z$/, 'Z'),
    alerts_at: at,
    weather_at: at,
    observed_at: at,
    airports: [
      {
        ...airport('MCI', 'America/Chicago', files.mciCancel ?? 200, made, files.programs ?? []),
        ...(files.mciRows === undefined ? {} : { dep_canc: files.mciRows }),
        ...(files.mciLate === undefined ? {} : { dep_late: files.mciLate }),
        ...(files.mciUsual === true ? { usual: [ALL, ALL, ALL, ALL], rough_usual: 7 } : {}),
        ...(files.mciWhy === undefined ? {} : { why: files.mciWhy }),
      },
      airport('LAX', 'America/Los_Angeles', 10, made, files.laxPrograms ?? []),
      airport('DEN', 'America/Denver', 10, made),
      ...(files.over?.JFK === undefined ? [] : [airport('JFK', 'America/New_York', 3, made)]),
      ...(files.extra ?? []).map(([code, zone, cancel]) => airport(code, zone, cancel, made)),
    ].map((entry) => ({ ...entry, ...(files.over?.[entry.code] ?? {}) })),
    ...(files.fit === undefined ? {} : { fit: files.fit }),
  };
  const routes = {
    schema_version: 1,
    generated_at: at,
    code: 'MCI',
    months: [
      {
        month: '2026-09',
        flights: [
          // Every day, in the morning and the evening (MCI's clock), landing on LAX's.
          {
            carrier: 'WN',
            number: 1234,
            to_airport: 'LAX',
            leaves: 600,
            lands: 720,
            weekdays: 127,
            days: 30,
            cancelled: 0,
            late: 2,
          },
          // The same flight number twice in a month, as BTS lists a changed schedule.
          {
            carrier: 'WN',
            number: 1234,
            to_airport: 'LAX',
            leaves: 615,
            lands: 735,
            weekdays: 96,
            days: 8,
            cancelled: 0,
            late: 1,
          },
          ...(files.regional === true
            ? [
                {
                  carrier: 'OO',
                  number: 5489,
                  to_airport: 'LAX',
                  leaves: 1220,
                  lands: 1340,
                  weekdays: 127,
                  days: 30,
                  cancelled: 0,
                  late: 2,
                },
              ]
            : []),
          {
            carrier: 'AA',
            number: 88,
            to_airport: 'LAX',
            leaves: 1080,
            lands: 1200,
            weekdays: 127,
            days: 30,
            cancelled: 1,
            late: 3,
          },
        ],
      },
    ],
  };
  const record = {
    schema_version: 1,
    generated_at: at,
    code: 'MCI',
    first: '2015-01-01',
    last: '2026-09-30',
    lines: [
      {
        kind: 2,
        blocks: 300,
        bad: 77,
        days: 160,
        bad_days: 42,
        share: 99,
        others: 50,
        worse: 40,
        better: 5,
        verdict: 2,
      },
    ],
    carriers: [],
  };
  const routesOf = (code: string): unknown => {
    const flights = files.routes?.[code];
    return flights === undefined
      ? null
      : {
          ...routes,
          code,
          months: [
            { month: '2026-09', flights },
            ...(files.yearBack?.[code] === undefined
              ? []
              : [{ month: '2026-01', flights: files.yearBack[code] }]),
          ],
        };
  };
  await page.route('**/data/flights/**', async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.replace(/^.*\/data\/flights\//, '');
    const body =
      name === 'latest.json'
        ? { schema_version: 1, generated_at: at, slot: 'slot-1', stamp }
        : name === 'live/slot-1.json'
          ? live
          : name === 'routes/mci.json'
            ? routes
            : name === 'records/mci.json'
              ? record
              : name === 'waivers.json' && files.waivers !== undefined
                ? files.waivers
                : name === 'track-record.json' && files.track !== undefined
                  ? files.track
                  : (files.records?.[name.replace(/^records\/(\w+)\.json$/, '$1').toUpperCase()] ??
                    routesOf(name.replace(/^routes\/(\w+)\.json$/, '$1').toUpperCase()));
    if (body === null) await route.fulfill({ status: 404, body: '' });
    else
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
  });
}

async function switchTo(page: Page, name: 'Schools' | 'Flights'): Promise<void> {
  await page.getByRole('radio', { name }).click();
}

/** Schools as a fresh load shows it: its search, menu, key and the switch, and nothing of Flights. */
async function expectSchoolsWhole(page: Page): Promise<void> {
  // Called right after a page load too: a slow runner can take seconds to start the app, whose
  // switch comes in once it has, as the other checks after a load wait for it.
  await expect(page.getByRole('radiogroup', { name: 'Show' })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.stage > .legend')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Search a school, city, or ZIP' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Schools' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.locator('.mode-ui')).toHaveCount(0);
  await expect(page.locator('.fl-head')).toHaveCount(0);
  await expect(
    page.getByRole('list', { name: 'Chance of cancels and long delays today' }),
  ).toHaveCount(0);
  await expect(page.getByText('We could not read the flight chances just now.')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('header.bar > *')].map(
        (node) => node.className.split(' ')[0] ?? '',
      ),
    ),
  ).toEqual(['wordmark', 'search', 'menu-button', 'mode-switch']);
}

test.describe.configure({ timeout: 120_000 });

test('switches between Schools and Flights, with Back, and keeps the mode on the device', async ({
  page,
}) => {
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  await page.goto('/');
  const switcher = page.getByRole('radiogroup', { name: 'Show' });
  await expect(switcher).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('radio', { name: 'Schools' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  const schoolsKey = page.locator('.stage > .legend');
  await expect(schoolsKey).toBeVisible();

  await switchTo(page, 'Flights');
  await expect(page).toHaveURL(/[?&]mode=flights/);
  await expect(
    page.getByRole('list', { name: 'Chance of cancels and long delays today' }),
  ).toBeVisible();
  await expect(schoolsKey).toBeHidden();
  await expect(
    page.getByRole('combobox', { name: 'Search an airport, flight or route' }),
  ).toBeVisible();
  await expect(page.getByRole('combobox', { name: /Search a school/ })).toBeHidden();

  await page.goBack();
  await expect(page).not.toHaveURL(/mode=/);
  await expectSchoolsWhole(page);
  await page.goForward();
  await expect(page).toHaveURL(/mode=flights/);
  await expect(schoolsKey).toBeHidden();
  // And back by the switch: Schools whole again.
  await switchTo(page, 'Schools');
  await expectSchoolsWhole(page);

  // Kept on this device: the bare address opens on the mode last picked, and says so.
  await switchTo(page, 'Flights');
  await expect(page).toHaveURL(/mode=flights/);
  await page.goto('/');
  await expect(page).toHaveURL(/mode=flights/, { timeout: 60_000 });
  await expect(page.getByRole('radio', { name: 'Flights' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // An old link to a school still opens Schools.
  await page.goto('/?at=39.1,-94.6,9');
  await expect(page.getByRole('radio', { name: 'Schools' })).toHaveAttribute(
    'aria-checked',
    'true',
    {
      timeout: 60_000,
    },
  );

  // The keyboard: the arrows move between the modes.
  await page.getByRole('radio', { name: 'Schools' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Flights' })).toBeFocused();
  await expect(page).toHaveURL(/mode=flights/);
});

test('opens an airport from a link: the answer first, the day by block, the FAA and the record', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    programs: [
      { program: 2, minutes: 30, until: null, why: 2 },
      { program: 0, minutes: null, until: null, why: 1 },
    ],
  });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  // Schools' chance look (LR-F9): the number, what it is, then one block of rows (LR-F18.2).
  // Every usual flight left today has a 20% chance, so the day's number is 20.
  await expect(answer.locator('.fl-hero-number')).toHaveText('20%', { timeout: 60_000 });
  await expect(answer.locator('.fl-hero-meaning')).toHaveText('20% Chance of a cancel today');
  // The reason, the live FAA program, then the late chance, each a label and its value.
  await expect
    .poll(() => factRows(answer))
    .toEqual(['Why | Snow in the forecast', 'FAA now | Ground stop', '45+ min late | 6%']);
  // The chances never count the FAA, and the note under the rows says so of both shown.
  await expect(answer.getByTestId('flights-faa-note')).toHaveText(
    'These chances do not count what the FAA says.',
  );
  // No callout, no level sentence, no "up to", no code the title shows already.
  await expect(answer).not.toContainText(/risk|up to|MCI/);
  expect(await answer.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    'rgba(0, 0, 0, 0)',
  );
  await expect(answer).not.toHaveClass(/is-old/);
  await expect(page.getByTestId('flights-blocks')).toContainText('20%');
  // 8 am: the early block (5 to 9 am) still runs, so none is over. The third day by its name.
  await expect(page.getByTestId('flights-blocks')).not.toContainText('Over');
  await expect(page.getByRole('group', { name: 'Day' })).toContainText('Wednesday');
  // A screen reader reads each block with its hours and both of its values, each with the level
  // its bar shows in words (TRAV-R11-S3).
  await expect(page.getByRole('listitem').filter({ hasText: 'Morning, 9 am to noon.' })).toHaveText(
    'Morning, 9 am to noon. Cancel: 20%, high risk. 45+ min late: 6%, low risk.',
  );
  // The ground stop listed after the delay is shown first, never hidden.
  await expect(page.getByTestId('flights-faa').locator('.fl-text').first()).toContainText(
    'Ground stop',
  );
  await expect(page.getByTestId('flights-faa')).toContainText('Ground stop');
  await expect(page.getByTestId('flights-faa')).toContainText('Because of weather.');
  await expect(page.getByTestId('flights-record')).toContainText('Snow: Cancels sooner than most');
  // No waivers file (none is published): nothing is said of waivers, never "just now".
  await expect(page.getByTestId('flights-waivers')).toHaveCount(0);
  await expect(page.locator('.mode-ui .detail')).not.toContainText(
    /could not check|just now|Checked \d/u,
  );
  await expect(page.locator('.fl-updated')).toHaveText('Updated 5 min ago');
});

test('lists only the times of day still to come, the last one as from now', async ({ page }) => {
  // 10 pm at MCI: every time of the day is over but the night.
  const late = new Date('2026-01-06T04:00:00Z');
  await page.clock.setFixedTime(late);
  await serveFlights(page, { generatedAt: new Date(late.getTime() - 5 * 60_000), mciUsual: true });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-meaning')).toHaveText(
    '20% Usual chance of a cancel from now to 5 am',
    { timeout: 60_000 },
  );
  // No table repeats the one time left, and no time that is over is shown or read.
  await expect(page.getByTestId('flights-blocks')).toHaveCount(0);
  const panel = page.locator('.mode-ui .detail');
  await expect(panel).not.toContainText('Over');
  await expect(panel.locator('.sr-only li')).toHaveCount(1);
  await expect(answer.getByTestId('flights-usual')).toHaveText(usualSaid('Both chances are'));
  // A day ahead: every time of day, the usual values in plain words, with no bar and no tag.
  await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  const blocks = page.getByTestId('flights-blocks');
  await expect(blocks).toContainText('Time of day');
  await expect(blocks.locator('.fl-when')).toHaveCount(5);
  await expect(blocks.locator('.fl-bar')).toHaveCount(0);
  await expect(blocks.locator('.fl-value.is-usual')).toHaveCount(10);
  await expect(blocks).not.toContainText(/usual/iu);
  // No dot anywhere in the panel: no middle dot, no bullet (LR-F18).
  await expect(panel).not.toContainText(/[·•]/u);
});

test('draws a bar only beside a forecast value that shows risk, never as a dot', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000), mciCancel: 60 });
  await page.goto('/?mode=flights&airport=MCI');
  const blocks = page.getByTestId('flights-blocks');
  await expect(blocks).toBeVisible({ timeout: 60_000 });
  // 6% cancel is some risk: a bar; 6% late is low: plain words and no room kept for a bar.
  const bars = await blocks.locator('.fl-bar').evaluateAll((all) =>
    all.map((bar) => ({
      track: bar.getBoundingClientRect().width,
      fill: bar.querySelector('span')?.getBoundingClientRect().width ?? 0,
    })),
  );
  expect(bars).toHaveLength(5);
  for (const bar of bars) {
    expect(bar.fill).toBeGreaterThanOrEqual(10);
    expect(bar.fill).toBeLessThan(bar.track);
  }
  // The hero's number is one the file holds, written as the table writes it.
  await expect(page.getByTestId('flights-answer').locator('.fl-hero-number')).toHaveText('6%');
  await expect(blocks).toContainText('6%');
});

test('grays an old file with its age and never shows its FAA line as live', async ({ page }) => {
  await serveFlights(page, {
    generatedAt: new Date(Date.now() - 3 * 3_600_000),
    programs: [{ program: 0, minutes: null, until: null, why: 1 }],
  });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer).toHaveClass(/is-old/, { timeout: 60_000 });
  await expect(answer).toContainText('Old: from 3 h ago');
  // An old file names its days by their dates, never as today, and gives no number or level.
  await expect(page.getByRole('group', { name: 'Day' })).not.toContainText('Today');
  await expect(answer).not.toContainText('risk');
  await expect(answer.locator('.fl-hero-number')).toHaveCount(0);
  // Its reasons are its own, never now's: in gray, with the file's age, never "No storm".
  const why = page.getByRole('region', { name: 'Why' });
  await expect(why).toContainText('Snow in the forecast');
  // The file's age is said once, in the headline, not again under the reasons.
  await expect(why.locator('.fl-note').last()).not.toContainText('Old');
  await expect(page.locator('.mode-ui .detail').getByText('Old: from 3 h ago')).toHaveCount(1);
  await expect(why).not.toContainText('No storm in the forecast');
  await expect(why.locator('.fl-text')).toHaveCount(0);
  // Its FAA read is what it said then, in gray with its age, never as now and never lost.
  await expect(answer).not.toContainText('Ground stop');
  await expect(page.getByTestId('flights-faa-old')).toHaveText('Ground stop');
  await expect(page.getByTestId('flights-faa')).toContainText('FAA status from 3 h ago');
  await expect(page.getByTestId('flights-faa')).not.toContainText('could not read');
  // The key goes gray with the map's tags, never naming a risk the map does not show.
  const key = page.locator('.flights-legend');
  await expect(key).toHaveClass(/is-old/);
  await expect(key).toHaveAttribute('aria-label', 'The map is old, so it shows no risk now.');
});

test('says an FAA status not read "just now" only from a fresh file, an old one by its age', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 3 * 3_600_000),
    over: { MCI: { programs: null } },
  });
  const old = 'We could not read the FAA status in our update from 3 h ago.';
  await page.goto('/?mode=flights&airport=MCI');
  const faa = page.getByTestId('flights-faa');
  await expect(faa).toContainText(old, { timeout: 60_000 });
  await expect(faa).not.toContainText('just now');
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const ends = page.getByTestId('flights-end');
  await expect(ends.first()).toContainText(old, { timeout: 60_000 });
  await expect(ends.first()).not.toContainText('just now');
  // A fresh file's pass is just now.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    over: { MCI: { programs: null } },
  });
  await page.goto('/?mode=flights&airport=MCI');
  await expect(faa).toContainText('We could not read the FAA status just now.', {
    timeout: 60_000,
  });
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  await expect(ends.first()).toContainText('We could not read the FAA status just now.', {
    timeout: 60_000,
  });
});

test('searches a route and shows Best time to fly, then a flight from it', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    // Tomorrow morning is the safest; the evenings the worst.
    mciRows: [
      [30, 30, 30, 80, 30],
      [20, 20, 20, 80, 20],
      [40, 40, 40, 80, 40],
    ],
  });
  await page.goto('/?mode=flights');
  const field = page.getByRole('combobox', { name: 'Search an airport, flight or route' });
  await expect(field).toBeVisible({ timeout: 60_000 });
  await field.fill('MCI to LAX');
  const option = page.getByRole('option', { name: /MCI to LAX/ });
  await expect(option).toHaveClass(/is-target/);
  expect(await contrastOf(option.locator('.fl-option-kind'))).toBeGreaterThanOrEqual(4.5);
  // Picked from the keyboard: the panel takes the focus, as Schools' does.
  await field.press('Enter');
  await expect(page).toHaveURL(/route=MCI-LAX/);
  await expect(page.locator('.mode-ui .detail')).toBeFocused();
  const grid = page.getByTestId('flights-grid');
  await expect(grid).toBeVisible();
  // Three days by five blocks: the usual flights fly in the morning and the evening only.
  await expect(grid.locator('.fl-cell')).toHaveCount(15);
  await expect(grid.locator('button.fl-cell')).toHaveCount(6);
  const best = page.getByTestId('flights-best');
  await expect(best.locator('.fl-hero-number')).toHaveText('3%');
  await expect(best.locator('.fl-hero-meaning')).toHaveText(
    '3% Chance of a cancel tomorrow, 9 am to noon. It is the safest time to fly.',
  );
  // An empty cell says why, to a screen reader and on the screen.
  const empty = grid.getByRole('img', { name: 'Today, Early: No usual flights' });
  await expect(empty).toHaveCount(1);
  await expect(empty).toHaveText('No flights');

  // Pressed from the keyboard: on a phone the sheet grows as its rows come into view.
  const row = page.getByRole('button', { name: /WN 1234/ }).first();
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/flight=WN1234-MCI/);
  await expect(page.getByTestId('flights-card')).toContainText('MCI');
  await expect(page.getByTestId('flights-card')).toContainText('LAX');
  await expect(page.getByTestId('flights-card')).toContainText('10:00 am');
  // Its own past storm days are not in the files yet: said plainly, the airport's record below.
  await expect(page.getByTestId('flights-record')).toContainText(
    'We do not have this flight on past storm days yet.',
  );
  // No waivers file: no waiver card and no line of it, never a page "not checked just now".
  await expect(page.getByTestId('flights-waivers')).toHaveCount(0);
  await expect(page.locator('.mode-ui .detail')).not.toContainText(
    /could not check|just now|Checked \d/u,
  );

  // A flight number with the airport typed after it.
  await field.fill('AA 88 MCI');
  await page.getByRole('option', { name: /AA 88/ }).click();
  await expect(page).toHaveURL(/flight=AA88-MCI/);
});

test('says the usual rate as the usual rate, never as a level, under a storm and a stop', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  const made = new Date(NOW.getTime() - 10 * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciCancel: 10,
    mciUsual: true,
    mciWhy: [[0], [0], []],
    programs: [{ program: 0, minutes: null, until: null, why: 1 }],
    waivers: {
      schema_version: 1,
      generated_at: made,
      airlines: [
        { code: 'WN', name: 'Southwest', path: '/alerts', state: 'checked', read_at: made },
        { code: 'AA', name: 'American', path: '/alerts', state: 'not_checked', read_at: null },
      ],
      waivers: [
        {
          airline: 'WN',
          airports: null,
          all_airports: false,
          travel_from: '2026-01-04',
          travel_to: '2026-01-07',
          unclear_days: [],
          on_page: true,
          active: true,
          last_seen: made,
        },
      ],
    },
  });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  // Monday, Jan 5, 2026: the usual rate as itself, never as a forecast or a level.
  await expect(answer.locator('.fl-hero-meaning')).toHaveText(
    '1% Usual chance of a cancel on a Monday',
    { timeout: 60_000 },
  );
  const usualRows = await factRows(answer);
  expect(usualRows).toContain('Forecast | None for this day yet');
  await expect(answer).not.toContainText('risk');
  expect(usualRows.filter((row) => row.startsWith('Why | '))).toEqual([]);
  // One plain note says which numbers are usual and what they leave out, never a row of its own.
  await expect(answer.getByTestId('flights-usual')).toHaveText(usualSaid('Both chances are'));
  expect(usualRows.filter((row) => /^(Usual rate|Left out) \| /u.test(row))).toEqual([]);
  // One Forecast row, never two.
  expect(usualRows.filter((row) => row.startsWith('Forecast | '))).toHaveLength(1);
  // A waiver that names no airports plainly is unclear; an airline not read is not checked.
  const waivers = page.getByTestId('flights-waivers');
  await expect(waivers).toContainText('We could not tell if it covers this trip.');
  await expect(waivers).toContainText('We could not check American’s page just now.');
  await expect(waivers).not.toContainText('no waiver');
});

test('says nothing of waivers from an old waivers file, at the airport and the flight', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // Read 3 hours ago, past its 2-hour limit: its "checked" pages are not checked lately.
  const made = new Date(NOW.getTime() - 3 * 3_600_000).toISOString().replace(/\.\d+Z$/, 'Z');
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    waivers: {
      schema_version: 1,
      generated_at: made,
      airlines: [
        { code: 'WN', name: 'Southwest', path: '/alerts', state: 'checked', read_at: made },
        { code: 'AA', name: 'American', path: '/alerts', state: 'not_checked', read_at: null },
      ],
      waivers: [],
    },
  });
  await page.goto('/?mode=flights&airport=MCI');
  await expect(page.getByTestId('flights-answer').locator('.fl-hero-number')).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('flights-faa')).toBeVisible();
  await expect(page.getByTestId('flights-waivers')).toHaveCount(0);
  await expect(page.locator('.mode-ui .detail')).not.toContainText(
    /could not check|just now|Checked \d/u,
  );
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  await expect(page.getByTestId('flights-card')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('flights-waivers')).toHaveCount(0);
  await expect(page.locator('.mode-ui .detail')).not.toContainText(
    /could not check|just now|Checked \d/u,
  );
});

/** JFK's cancels the usual rate and its late chances the forecast's, as on Nov 26, 2026. */
const CANCEL_USUAL = [ALL, [0, 0, 0], ALL, [0, 0, 0]];
/** A record with one strong wind line (SYNTHETIC numbers in the shape of JFK's). */
function windRecord(code: string, days: number, badDays: number) {
  return {
    schema_version: 1,
    generated_at: '2026-11-22T14:11:48Z',
    code,
    first: '2020-01-31',
    last: '2026-09-30',
    lines: [
      {
        kind: 5,
        blocks: 87,
        bad: 15,
        days,
        bad_days: badDays,
        share: 48,
        others: 66,
        worse: 0,
        better: 0,
        verdict: 0,
      },
    ],
    carriers: [],
  };
}

test('says a usual cancel chance as usual on a windy day, with what past windy days did here', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    over: { JFK: { usual: CANCEL_USUAL, why: [[3], [3], []] } },
    records: { JFK: windRecord('JFK', 60, 12) },
  });
  await page.goto('/?mode=flights&airport=JFK');
  const answer = page.getByTestId('flights-answer');
  // The cancel number is the usual rate: said so, though the late chance is the forecast's,
  // and over the blocks left today, as the day number is.
  await expect(answer.locator('.fl-hero-meaning')).toHaveText(
    'under 1 percent Usual chance of a cancel for the rest of today',
    { timeout: 60_000 },
  );
  // No "Why" under the usual headline: the forecast's wind is said as the weather, and one plain
  // note (LR-SF8) names the cancel chance as the usual rate and what it leaves out.
  await expect
    .poll(() => factRows(answer))
    .toEqual(['45+ min late | 6%', 'Weather | Strong wind in the forecast']);
  await expect(answer.getByTestId('flights-usual')).toHaveText(usualSaid('The cancel chance is'));
  // No section says the reasons again; what past windy days did here is the record's, below:
  // the share of the windy hours, never whole days, and the record's bad days never said.
  await expect(page.getByTestId('flights-why')).toHaveCount(0);
  await expect(page.getByTestId('flights-record')).toContainText(
    '5% cancelled on 60 such days. Other airports: 7%.',
  );
  await expect(answer).not.toContainText('risk');
});

/**
 * FLIGHTS-STORM-A: MCI's own cancel test failed, so its cancels are the usual rate, but today's
 * evening block is in a rough-weather band that passed: the model's 18% with its usual bit off.
 * Its late chances passed their own test (forecast everywhere).
 */
const FALLBACK_MCI = {
  usual: [[0b10111, 0b11111, 0b11111], [0, 0, 0], ALL, ALL],
  rough_usual: 0b111,
  dep_canc: [[10, 12, 15, 180, 18], ROW(10), ROW(10)],
  dep_late: [ROW(60), ROW(60), ROW(60)],
  runs: ['2026-01-05T00:00:00Z', '2026-01-05T00:00:00Z', '2026-01-05T00:00:00Z'],
};

test('shows a rough-weather fallback block as a forecast among usual ones', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[3], [], []],
    over: { MCI: FALLBACK_MCI },
  });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-meaning')).toBeVisible({ timeout: 60_000 });
  // The hero's number is no longer all usual: never said as the usual chance. It is the
  // evening's own 18%, that time named.
  await expect(answer.locator('.fl-hero-meaning')).not.toHaveText(/^\S+ Usual chance/u);
  await expect(answer.locator('.fl-hero-meaning')).toHaveText(
    '18% Chance of a cancel today, 5 to 9 pm',
  );
  // The block table: the fallback block shows its level and no Usual mark; the other blocks'
  // cancels keep theirs.
  const cells = await page
    .getByTestId('flights-blocks')
    .locator('.fl-value')
    .evaluateAll((all) =>
      all.map((cell) => ({
        text: cell.textContent.trim(),
        level: cell.getAttribute('data-level'),
        usual: cell.classList.contains('is-usual'),
        none: cell.classList.contains('is-none'),
      })),
    );
  expect(cells).toHaveLength(10);
  const cancels = cells.filter((_, index) => index % 2 === 0);
  expect(cancels[3]).toMatchObject({ level: 'cancel', usual: false });
  expect(cancels[3]?.text).toMatch(/^18%/u);
  for (const [index, cell] of cancels.entries())
    if (index !== 3 && !cell.none) expect(cell).toMatchObject({ level: null, usual: true });
  // A column that mixes the two tags its usual values in words.
  expect(cancels[0]?.text).toBe('1% usual');
  // The one note: part of the cancel chance is the usual rate.
  await expect(answer.getByTestId('flights-usual')).toHaveText(
    usualSaid('Part of the cancel chance is'),
  );
  // The rough day chance is the usual rate here: never said.
  await expect(page.getByTestId('flights-rough')).toHaveCount(0);
  // The map's dot is filled by the block's level, never hollow.
  await expect.poll(() => shownTags(page), { timeout: 30_000 }).toContainEqual(['MCI', 'cancel']);
});

test('says a rough day chance from a passed fallback band, as a forecast', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[3], [], []],
    // Today's rough day chance passed its band's gate: the model's, its usual bit off.
    over: { MCI: { ...FALLBACK_MCI, rough: [460, 10, 10], rough_usual: 0b110 } },
  });
  await page.goto('/?mode=flights&airport=MCI');
  await expect(page.getByTestId('flights-rough')).toHaveText(
    'Chance that 1 in 10 flights or more get cancelled today: 46%.',
    { timeout: 60_000 },
  );
  // Tomorrow's is the usual rate: not said.
  await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  await expect(page.getByTestId('flights-rough')).toHaveCount(0);
});

test('says a hub’s rough-weather fallback block as a forecast, never as the usual chance', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // DEN to LAX has no nonstop flights: DEN flies to MCI, which flies on to LAX, so MCI is the hub.
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[3], [], []],
    over: { MCI: FALLBACK_MCI },
    routes: {
      DEN: [
        {
          carrier: 'WN',
          number: 77,
          to_airport: 'MCI',
          leaves: 600,
          lands: 840,
          weekdays: 127,
          days: 30,
          cancelled: 0,
          late: 1,
        },
      ],
    },
  });
  await page.goto('/?mode=flights&route=DEN-LAX');
  const hub = page.getByTestId('flights-hubs').locator('li');
  await expect(hub).toHaveCount(1, { timeout: 60_000 });
  // The hub's number is its riskiest time left today, the evening's fallback block: a forecast,
  // named as that time's and never said as the usual chance (the other blocks' cancels are usual).
  await expect(hub).toHaveText('MCI, Kansas City: Chance of a cancel this evening: 18%');
  // A forecast: no usual note under the hubs.
  await expect(page.getByTestId('flights-hubs-usual')).toHaveCount(0);
});

/** A usual flight of the routes tests, every day of its month (made up). */
function daily(number: number, to: string, leaves: number, lands: number): unknown {
  return {
    carrier: 'WN',
    number,
    to_airport: to,
    leaves,
    lands,
    weekdays: 127,
    days: 30,
    cancelled: 0,
    late: 1,
  };
}

test('shows a route that flies only in winter, from the month of the file that has it', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    // The same number goes somewhere else in the newest month.
    routes: { DEN: [daily(77, 'MCI', 600, 840), daily(78, 'MCI', 700, 940)] },
    yearBack: { DEN: [daily(78, 'LAX', 1080, 1200)] },
  });
  await page.goto('/?mode=flights&route=DEN-LAX');
  await expect(page.getByTestId('flights-grid')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('flights-hubs')).toHaveCount(0);
  const panel = page.locator('.mode-ui .detail');
  await expect(panel).toContainText('what usually flies, from Jan 2026');
  // Its flight opens as the one picked, to Los Angeles, and again from its own link.
  await panel.getByTestId('flights-grid').getByRole('button').last().press('Enter');
  await panel.locator('.fl-row-button').first().press('Enter');
  await expect(page).toHaveURL(/flight=WN78-DEN/);
  await expect(panel.locator('.fl-name')).toHaveText('Denver to Los Angeles', REDRAW);
  await expect(panel).toContainText('Usual times from Jan 2026');
  await page.reload();
  await expect(panel.locator('.fl-name')).toHaveText('Denver to Los Angeles', REDRAW);
});

test('a flight searched after one picked on a route opens on its own first place, and a leg chosen stays over the days', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    // Both numbers land at two places, Los Angeles the second.
    routes: {
      DEN: [42, 55].flatMap((number) => [
        daily(number, 'MCI', 1080, 1260),
        daily(number, 'LAX', 1090, 1210),
      ]),
    },
  });
  await page.goto('/?mode=flights&route=DEN-LAX');
  await expect(page.getByTestId('flights-grid')).toBeVisible({ timeout: 60_000 });
  const panel = page.locator('.mode-ui .detail');
  const name = panel.locator('.fl-name');
  await panel.getByTestId('flights-grid').getByRole('button').last().press('Enter');
  await panel.locator('.fl-row-button', { hasText: 'WN 42' }).press('Enter');
  await expect(name).toHaveText('Denver to Los Angeles', REDRAW);
  const field = page.locator('.fl-head .search-input');
  await field.fill('WN 55 DEN');
  await field.press('Enter');
  await expect(page).toHaveURL(/flight=WN55-DEN(?:&|$)/);
  await expect(name).toHaveText('Denver to Kansas City', REDRAW);
  await panel.getByRole('button', { name: 'DEN to LAX', exact: true }).press('Enter');
  await expect(name).toHaveText('Denver to Los Angeles', REDRAW);
  await panel.getByRole('button', { name: 'Tomorrow', exact: true }).press('Enter');
  await expect(page).toHaveURL(/day=1/);
  await expect(name).toHaveText('Denver to Los Angeles', REDRAW);
});

test('says under the hubs that a hub’s usual chance is the usual rate, and what it leaves out', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciUsual: true,
    routes: {
      DEN: [
        {
          carrier: 'WN',
          number: 77,
          to_airport: 'MCI',
          leaves: 600,
          lands: 840,
          weekdays: 127,
          days: 30,
          cancelled: 0,
          late: 1,
        },
      ],
    },
  });
  await page.goto('/?mode=flights&route=DEN-LAX');
  const hub = page.getByTestId('flights-hubs').locator('li');
  await expect(hub).toHaveText(/^MCI, Kansas City: Usual chance of a cancel /u, {
    timeout: 60_000,
  });
  await expect(page.getByTestId('flights-hubs-usual')).toHaveText(
    'A chance marked usual is the usual rate at MCI. That is how often flights there get cancelled at this time of year. It is not a forecast, so it does not count the coming weather or FAA delays.',
  );
});

test('leaves a time already over empty, with no word in the grid, and names it to a screen reader', async ({
  page,
}) => {
  // 4 pm in Kansas City: the morning's usual flight has left.
  await page.clock.setFixedTime(new Date('2026-01-05T22:00:00Z'));
  await serveFlights(page, { generatedAt: new Date('2026-01-05T21:55:00Z') });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const grid = page.getByTestId('flights-grid');
  const morning = grid.getByRole('img', { name: 'Today, Morning: Over' });
  await expect(morning).toHaveCount(1, { timeout: 60_000 });
  await expect(morning).toHaveText('');
  await expect(grid).not.toContainText('Over');
});

test('picks no time on an all-usual Best time to fly until one is chosen', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciUsual: true,
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const best = page.getByTestId('flights-best');
  await expect(best.locator('.fl-hero-meaning')).toContainText(
    'We cannot pick a best time, because no time here has a full forecast.',
    {
      timeout: 60_000,
    },
  );
  const grid = page.getByTestId('flights-grid');
  await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByTestId('flights-pick')).toHaveText('Pick a time to see its flights.');
  await expect(page.locator('.fl-rows')).toHaveCount(0);
  await grid.locator('button.fl-cell').first().click();
  await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('.fl-rows .fl-pill').first()).toContainText('usual');
  await expect(page.getByTestId('flights-pick')).toHaveCount(0);
  // Opened on a later day, none of its times looks picked either.
  for (const day of ['1', '2']) {
    await page.goto(`/?mode=flights&route=MCI-LAX&day=${day}`);
    await expect(best.locator('.fl-hero-meaning')).toContainText(
      'We cannot pick a best time, because no time here has a full forecast.',
      {
        timeout: 60_000,
      },
    );
    await expect(grid.locator('button.fl-cell').first()).toBeVisible();
    await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(page.getByTestId('flights-pick')).toHaveText('Pick a time to see its flights.');
    await expect(page.locator('.fl-rows')).toHaveCount(0);
  }
});

test('ranks a rough-weather fallback time on Best time to fly and never a usual one', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[3], [], []],
    over: { MCI: FALLBACK_MCI, LAX: { runs: FALLBACK_MCI.runs } },
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const { levels, usual } = await routeCells(page);
  // Every time is usual in part (MCI's cancels) but those in the fallback block (18:00).
  expect(usual.some(Boolean)).toBe(true);
  expect(usual.some((each) => !each)).toBe(true);
  for (const [index, each] of usual.entries()) if (!each) expect(levels[index]).not.toBeNull();
  const best = page.getByTestId('flights-best');
  await expect(best.locator('.fl-hero-meaning')).not.toHaveText(
    'We cannot pick a best time, because no time here has a full forecast.',
  );
});

test('says no past days beside a forecast cancel chance, even where the late chance is usual', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    over: { JFK: { usual: [[0, 0, 0], ALL, [0, 0, 0], ALL], why: [[3], [3], []] } },
    records: { JFK: windRecord('JFK', 60, 12) },
  });
  await page.goto('/?mode=flights&airport=JFK');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-meaning')).toHaveText(
    'under 1 percent Chance of a cancel for the rest of today',
    { timeout: 60_000 },
  );
  // The same two rows by value (LR-SF8): the delay chance is the usual rate, never the forecast
  // cancel chance; the wind is said as the weather, never as "Why" beside a usual number.
  await expect(answer.getByTestId('flights-usual')).toHaveText(usualSaid('The delay chance is'));
  const said = await factRows(answer);
  expect(said).toContain('Weather | Strong wind in the forecast');
  expect(said.filter((row) => row.startsWith('Why | '))).toEqual([]);
  await expect(answer).not.toContainText(' since 2020');
  await expect(page.getByTestId('flights-why')).toHaveCount(0);
});

test('names the weather the record speaks to, though another reason comes first', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // Cold first, then strong wind (SYNTHETIC order: the file lists weather kinds first).
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    over: { JFK: { usual: CANCEL_USUAL, why: [[5, 3], [3], []] } },
    records: { JFK: windRecord('JFK', 60, 12) },
  });
  await page.goto('/?mode=flights&airport=JFK');
  const answer = page.getByTestId('flights-answer');
  await expect
    .poll(() => factRows(answer), { timeout: 60_000 })
    .toContain('Weather | Strong wind in the forecast');
  const said = await factRows(answer);
  expect(said.filter((row) => row.startsWith('Weather | '))).toEqual([
    'Weather | Strong wind in the forecast',
  ]);
  // The other reason once, as a row of its own after it.
  expect(said.slice(said.indexOf('Weather | Strong wind in the forecast'))).toEqual([
    'Weather | Strong wind in the forecast',
    'Also | Deep cold in the forecast',
  ]);
});

test('says no past days on a flight whose cancel chance is the forecast’s at one end', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[], [], []],
    // LAX's arrival cancels the usual rate, with strong wind in its forecast.
    over: {
      LAX: { usual: [[0, 0, 0], [0, 0, 0], ALL, [0, 0, 0]], why: [[3], [], []] },
    },
    records: { LAX: windRecord('LAX', 35, 0) },
  });
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const answer = page.getByTestId('flights-answer');
  // MCI's cancel chance is a forecast: the flight's number is not the usual rate as a whole.
  await expect(answer.locator('.fl-hero-meaning')).toHaveText('21% Chance of a cancel today', {
    timeout: 60_000,
  });
  // Its headline reads as a forecast, as the airport's does with a forecast cancel: no record
  // rows, which would say past weather the rows above do not. The cancel number is LAX's usual
  // rate in part, so LAX's wind is said as the weather, never as "Why" (LR-SF8).
  await expect(answer.getByTestId('flights-usual')).toHaveText(
    usualSaid('Part of the cancel chance is', 'at LAX'),
  );
  const said = await factRows(answer);
  expect(said).toContain('At LAX | Strong wind in the forecast');
  expect(said.filter((row) => row.startsWith('Why | '))).toEqual([]);
  expect(
    said.filter((row) => /^(\w+ days (here|at )|Cancelled|Other airports)/u.test(row)),
  ).toEqual([]);
});

test('gives the storms at big airports no place on a flight, as they are at other airports', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[6], [], []],
    over: { LAX: { usual: [[0, 0, 0], [0, 0, 0], ALL, [0, 0, 0]] } },
  });
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-meaning')).toHaveText('21% Chance of a cancel today', {
    timeout: 60_000,
  });
  // The storms are at other airports: "At MCI" would say they are here.
  const said = await factRows(answer);
  expect(said).toContain('Weather | Storms at big airports');
  expect(said.filter((row) => row.startsWith('At MCI'))).toEqual([]);
});

test('says a flight whose cancels are usual at both ends as usual, beside forecast late chances', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // JFK to PHL on Nov 26 in shape: each end's cancels the usual rate, its late chances the
  // forecast's, strong wind in the landing airport's forecast.
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[], [], []],
    over: { MCI: { usual: CANCEL_USUAL }, LAX: { usual: CANCEL_USUAL, why: [[3], [], []] } },
    records: { LAX: windRecord('LAX', 35, 4) },
  });
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-meaning')).toHaveText(
    /^\d+% Usual chance of a cancel on a Monday$/u,
    { timeout: 60_000 },
  );
  await expect.poll(() => factRows(answer), REDRAW).toContain('Windy days at LAX | 35 since 2020');
  const said = await factRows(answer);
  // The forecast's wind never as the reason for the usual cancel chance, and neither end is
  // said as not ready: both forecasts are there, their late chances shown.
  expect(said.filter((row) => row.startsWith('Why | '))).toEqual([]);
  expect(said.filter((row) => row.includes('Not ready'))).toEqual([]);
  await expect(answer.getByTestId('flights-usual')).toHaveText(
    usualSaid('The cancel chance is', 'at MCI and LAX'),
  );
  // The weather the record rows speak to, at the airport they are for.
  expect(said).toContain('At LAX | Strong wind in the forecast');
  expect(said.indexOf('At LAX | Strong wind in the forecast')).toBeLessThan(
    said.indexOf('Windy days at LAX | 35 since 2020'),
  );
  expect(said).toContain('Cancelled at LAX | 5% in the wind');
  expect(said.filter((row) => row.startsWith('45+ min late | '))).toHaveLength(1);
  await expect(answer).not.toContainText('risk');
});

/** JFK and PHL on the host file: cancels usual at both ends, the landing end's late usual too. */
const HOST_SHAPE = [ALL, [0, 0, 0], ALL, ALL];
/** A run read for each day, as on the host file (a forecast is there, its test failed). */
const RUNS = ['2026-01-05T00:00:00Z', '2026-01-05T00:00:00Z', '2026-01-05T00:00:00Z'];

/** The rows' words LR-SF8 ended: half forms and per-combination values. */
const HALF_FORMS =
  /weather left out|Usual rate in part|The usual rate|Part of this chance|Not ready.*\n.*None/u;

test('marks a flight’s delay as usual where the larger end’s late value is the usual rate', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // The delay is the larger of the two ends': here LAX's usual 9%, over MCI's forecast 4%, so the
  // number shown is wholly the usual rate (LR-SF8 rule 1).
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[], [], []],
    over: {
      MCI: { usual: HOST_SHAPE, runs: RUNS, dep_late: [ROW(40), ROW(40), ROW(40)] },
      LAX: {
        usual: HOST_SHAPE,
        runs: RUNS,
        arr_late: [ROW(91), ROW(91), ROW(91)],
        why: [[3], [], []],
      },
    },
    records: { LAX: windRecord('LAX', 35, 4) },
  });
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-meaning')).toHaveText(
    /^\d+% Usual chance of a cancel on a Monday$/u,
    { timeout: 60_000 },
  );
  await expect.poll(() => factRows(answer), REDRAW).toContain('45+ min late | 9%');
  const said = await factRows(answer);
  // One note names both numbers as the usual rate and says what they leave out; no row does.
  expect(said.filter((row) => /^(Usual rate|Left out) \| /u.test(row))).toEqual([]);
  await expect(answer.getByTestId('flights-usual')).toHaveText(
    usualSaid('Both chances are', 'at MCI and LAX'),
  );
  expect(said.join('\n')).not.toMatch(HALF_FORMS);
  expect(said.filter((row) => row.startsWith('Why | '))).toEqual([]);
  // Both forecasts were read: neither end is said as not ready.
  expect(said.filter((row) => row.startsWith('Forecast | '))).toEqual([]);
});

/** JFK on the host file: cancels usual, its departure late chance the forecast's, arr_late usual. */
const JFK_HOST = { usual: HOST_SHAPE, runs: RUNS, dep_late: [ROW(86), ROW(86), ROW(86)] };
/** JFK's usual flights for the flight and route tests: to BOS, and to LAX in SEA's place. */
const JFK_FLIGHTS = [
  {
    carrier: 'B6',
    number: 1015,
    to_airport: 'BOS',
    leaves: 960,
    lands: 1035,
    weekdays: 127,
    days: 30,
    cancelled: 0,
    late: 2,
  },
];

test('marks JFK to BOS’s delay as usual, BOS’s usual arrival rate over JFK’s forecast', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    extra: [['BOS', 'America/New_York', 3]],
    over: {
      JFK: { ...JFK_HOST, why: [[3], [3], []] },
      BOS: { usual: HOST_SHAPE, runs: RUNS, arr_late: [ROW(91), ROW(91), ROW(91)] },
    },
    records: { JFK: windRecord('JFK', 60, 12) },
    routes: { JFK: JFK_FLIGHTS },
  });
  await page.goto('/?mode=flights&flight=B61015-JFK');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-meaning')).toHaveText(
    /^\d+% Usual chance of a cancel on a Monday$/u,
    { timeout: 60_000 },
  );
  await expect.poll(() => factRows(answer), REDRAW).toContain('Windy days at JFK | 60 since 2020');
  const said = await factRows(answer);
  expect(said).toContain('45+ min late | 9%');
  expect(said.filter((row) => /^(Usual rate|Left out) \| /u.test(row))).toEqual([]);
  await expect(answer.getByTestId('flights-usual')).toHaveText(
    usualSaid('Both chances are', 'at JFK and BOS'),
  );
  expect(said).toContain('At JFK | Strong wind in the forecast');
  expect(said.join('\n')).not.toMatch(HALF_FORMS);
  expect(said.filter((row) => row.startsWith('Why | '))).toEqual([]);
  await expect(answer).not.toContainText('risk');
});

/** Every label and value under the answer on one line (LR-F18 uniform rows). */
async function rowLines(scope: Locator): Promise<string[]> {
  return scope.locator('.fl-fact').evaluateAll((rows) =>
    rows.flatMap((row) => {
      const cells = [row.querySelector('dt'), row.querySelector('dd')];
      return cells.flatMap((cell) => {
        if (cell === null) return [];
        const line = Number.parseFloat(getComputedStyle(cell).lineHeight);
        const lines = Math.round(cell.getBoundingClientRect().height / line);
        return lines === 1 ? [] : [`${cell.textContent.trim()} (${String(lines)} lines)`];
      });
    }),
  );
}

// Each kind of weather the record speaks to: reason, record kind and its rows' words.
for (const [why, kind, name] of [
  [3, 5, 'wind'],
  [1, 1, 'ice'],
  [2, 3, 'thunder'],
  [4, 4, 'fog'],
  [0, 2, 'snow'],
] as const) {
  test(`keeps every row on one line at 360 px beside a usual cancel chance, ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.clock.setFixedTime(NOW);
    const record = (code: string) => {
      // The longest values a row can carry: four figures of days, and "Under 1%" twice.
      const r = windRecord(code, 1112, 0);
      return { ...r, lines: r.lines.map((line) => ({ ...line, kind, share: 4, others: 4 })) };
    };
    // The airport: JFK's shape, its late chances the forecast's.
    await serveFlights(page, {
      generatedAt: new Date(NOW.getTime() - 5 * 60_000),
      over: { JFK: { usual: CANCEL_USUAL, why: [[why], [why], []] } },
      records: { JFK: record('JFK') },
    });
    await page.goto('/?mode=flights&airport=JFK');
    const answer = page.getByTestId('flights-answer');
    await expect
      .poll(() => factRows(answer), { timeout: 60_000 })
      .toContainEqual(expect.stringMatching(/^Weather \| /u));
    await expect(answer.getByTestId('flights-usual')).toHaveText(usualSaid('The cancel chance is'));
    expect(await rowLines(answer)).toEqual([]);
    // The flight, both ends' cancels usual: as forecast lates, and as on the host file.
    // The flight: both ends' cancels usual, as forecast lates and as on the host file, with the
    // FAA's longest row at both ends; and the longest usual row, a cancel chance usual in part.
    const departures = [{ program: 2, minutes: 60, until: null, why: 2 }];
    const flights = [
      { mci: CANCEL_USUAL, lax: CANCEL_USUAL, faa: false, which: 'The cancel chance is' },
      { mci: HOST_SHAPE, lax: HOST_SHAPE, faa: true, which: 'Both chances are' },
      {
        mci: HOST_SHAPE,
        lax: [[0, 0, 0], [0, 0, 0], [0, 0, 0], ALL],
        faa: false,
        which: 'The delay chance and part of the cancel chance are',
      },
    ];
    for (const { mci, lax, faa, which } of flights) {
      await page.unroute('**/data/flights/**');
      await serveFlights(page, {
        generatedAt: new Date(NOW.getTime() - 5 * 60_000),
        mciWhy: [[], [], []],
        ...(faa ? { programs: departures, laxPrograms: departures } : {}),
        over: {
          MCI: { usual: mci, runs: RUNS },
          LAX: {
            usual: lax,
            runs: RUNS,
            why: [[why], [], []],
            arr_late: [ROW(91), ROW(91), ROW(91)],
          },
        },
        records: { LAX: record('LAX') },
      });
      await page.goto('/?mode=flights&flight=WN1234-MCI');
      await expect(answer.getByTestId('flights-usual')).toHaveText(
        usualSaid(which, 'at MCI and LAX'),
        {
          timeout: 60_000,
        },
      );
      // The record row comes from a file of its own, which can land after the usual line.
      if (lax === CANCEL_USUAL || lax === HOST_SHAPE)
        await expect
          .poll(() => factRows(answer), { timeout: 60_000 })
          .toContainEqual(expect.stringMatching(/^[\w ]+ days at LAX \| 1112 since/u));
      const said = await factRows(answer);
      if (lax === CANCEL_USUAL || lax === HOST_SHAPE)
        expect(said).toContainEqual(expect.stringMatching(/^[\w ]+ days at LAX \| 1112 since/u));
      if (faa)
        expect(
          said.filter((row) => /^FAA at (MCI|LAX) \| Departures late now$/u.test(row)),
        ).toHaveLength(2);
      expect(await rowLines(answer)).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  });
}

test('draws no level on a route time whose cancels are usual at both ends, and ranks none', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // A forecast late chance of 32% at both ends, which alone would make a level.
  const late = [ROW(320), ROW(320), ROW(320)];
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[], [], []],
    over: {
      MCI: { usual: CANCEL_USUAL, dep_late: late, arr_late: late },
      LAX: { usual: CANCEL_USUAL, dep_late: late, arr_late: late },
    },
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const grid = page.getByTestId('flights-grid');
  await expect(grid.locator('button.fl-cell').first()).toBeVisible({ timeout: 60_000 });
  // Both ends of the open route keep their tags: held as the open airport is, never given way.
  await expect
    .poll(async () => (await shownTags(page)).map(([code]) => code))
    .toEqual(expect.arrayContaining(['MCI', 'LAX']));
  const levels = await grid
    .locator('button.fl-cell')
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute('data-level')));
  expect(levels.length).toBeGreaterThan(0);
  expect(levels.filter((level) => level !== null)).toEqual([]);
  const labels = await grid
    .locator('button.fl-cell')
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute('aria-label') ?? ''));
  expect(labels.filter((label) => !label.endsWith('chance of a cancel, usual'))).toEqual([]);
  // The late chances are the forecast's: the one rule names the cancel chance alone.
  const best = page.getByTestId('flights-best');
  await expect(best.locator('.fl-hero-meaning')).toHaveText(
    'We cannot pick a best time, because no time here has a full forecast.',
  );
  expect(await factRows(best)).toEqual([]);
  await expect(best.getByTestId('flights-usual')).toHaveText(
    usualSaid('The cancel chance is', 'at MCI and LAX'),
  );
  // The route shows no delay number: its note names the cancel chance alone.
  await expect(page.locator('.mode-ui .detail')).not.toContainText(/45\+ min late|Both chances/u);
});

/** A route grid's cells as drawn: each cell's level, usual mark and label, and its first pill. */
async function routeCells(page: Page): Promise<{
  levels: (string | null)[];
  usual: boolean[];
  labels: string[];
  pill: string;
}> {
  const grid = page.getByTestId('flights-grid');
  await expect(grid.locator('button.fl-cell').first()).toBeVisible({ timeout: 60_000 });
  const cells = grid.locator('button.fl-cell');
  const levels = await cells.evaluateAll((all) =>
    all.map((cell) => cell.getAttribute('data-level')),
  );
  const usual = await cells.evaluateAll((all) =>
    all.map((cell) => cell.classList.contains('is-usual')),
  );
  const labels = await cells.evaluateAll((all) =>
    all.map((cell) => cell.getAttribute('aria-label') ?? ''),
  );
  await cells.first().click();
  const pill = page.locator('.fl-pill').first();
  await expect(pill).toBeVisible();
  return { levels, usual, labels, pill: (await pill.textContent())?.trim() ?? '' };
}

test('never marks a route’s forecast cancel chance usual for a usual late chance (PIT to SNA)', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // The host file's pattern: cancels the model's at both ends, the arrival's late chance usual.
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[], [], []],
    over: {
      MCI: { usual: [[0, 0, 0], [0, 0, 0], [0, 0, 0], ALL], runs: RUNS },
      LAX: {
        usual: [[0, 0, 0], [0, 0, 0], [0, 0, 0], ALL],
        runs: RUNS,
        arr_late: [ROW(91), ROW(91), ROW(91)],
      },
    },
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const { usual, labels, pill } = await routeCells(page);
  // The cancel number is wholly the forecast's: no usual mark, never "Usual rate".
  expect(usual.filter(Boolean)).toEqual([]);
  expect(labels.filter((label) => label.includes('usual'))).toEqual([]);
  expect(pill).toMatch(/^\d+% cancel$/u);
  // The delay chance is the usual rate, which never ranks one time over another: said by value.
  const best = page.getByTestId('flights-best');
  expect(await factRows(best)).toEqual([]);
  await expect(best.getByTestId('flights-usual')).toHaveText(
    usualSaid('The delay chance is', 'at MCI and LAX'),
  );
  // Its cancel chances are the forecast's: never said as all usual.
  await expect(best.locator('.fl-hero-meaning')).toHaveText(
    'We cannot pick a best time, because no time here has a full forecast.',
  );
});

test('marks a route’s cancel chance usual in part where one end’s is (JFK to SEA on a windy day)', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // JFK in MCI's place: cancels usual, a 30% forecast late chance; LAX in SEA's: the model's
  // cancels, its arrival late chance usual.
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[3], [3], []],
    over: {
      MCI: { usual: HOST_SHAPE, runs: RUNS, dep_late: [ROW(300), ROW(300), ROW(300)] },
      LAX: { usual: [[0, 0, 0], [0, 0, 0], [0, 0, 0], ALL], runs: RUNS },
    },
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const { levels, usual, labels, pill } = await routeCells(page);
  // Part of each cancel number is the usual rate: marked, with no forecast level color.
  expect(levels.filter((level) => level !== null)).toEqual([]);
  expect(usual.filter((each) => !each)).toEqual([]);
  expect(labels.filter((label) => !label.endsWith('chance of a cancel, usual in part'))).toEqual(
    [],
  );
  expect(pill).toMatch(/^\d+% cancel, usual in part$/u);
  const best = page.getByTestId('flights-best');
  expect(await factRows(best)).toEqual([]);
  await expect(best.getByTestId('flights-usual')).toHaveText(
    usualSaid('Part of the cancel chance is', 'at MCI'),
  );
  await expect(best.locator('.fl-hero-meaning')).toHaveText(
    'We cannot pick a best time, because no time here has a full forecast.',
  );
});

test('says no past days on an old file, only its age', async ({ page }) => {
  await serveFlights(page, {
    generatedAt: new Date(Date.now() - 3 * 3_600_000),
    over: { JFK: { usual: CANCEL_USUAL, why: [[3], [3], []] } },
    records: { JFK: windRecord('JFK', 60, 12) },
  });
  await page.goto('/?mode=flights&airport=JFK');
  const answer = page.getByTestId('flights-answer');
  await expect(answer).toHaveClass(/is-old/, { timeout: 60_000 });
  await expect(answer).toContainText('Old: from 3 h ago');
  await expect(answer).not.toContainText(' since 2020');
  await expect(answer.locator('.fl-fact')).toHaveCount(0);
});

test('shows no track record count the live file contradicts, and a record that fits whole', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  const track = (late: number) => ({
    schema_version: 1,
    generated_at: '2026-11-22T14:11:13Z',
    test_first: '2025-10-01',
    test_last: '2026-09-30',
    usual_first: '2024-10-01',
    usual_last: '2025-09-30',
    tests: [
      {
        target: 1,
        lead: 1,
        skill: -0.01,
        skill_published: 0,
        skill_confirmed: 0,
        published: late === 0 ? 0 : 3,
        tested: 351,
        bins: [],
      },
    ],
    airports: ['DEN', 'LAX', 'MCI'].map((code) => ({ code, passed: [31, late, 31, 31, 31] })),
    months: [],
  });
  // The live file shows MCI's late chance from the forecast; this record passed it nowhere.
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000), track: track(0) });
  await page.goto('/?mode=flights&page=record');
  await expect(page.getByTestId('flights-track-not-shown')).toHaveText(
    'These scores are from Nov 22, 2026. They are not for the chances on the map now, so we do not show them.',
    { timeout: 60_000 },
  );
  await expect(page.getByText(/(Shown at|Passed the test at) \d+ of/u)).toHaveCount(0);
  await expect(page.getByTestId('flights-track')).toHaveCount(0);
  // Nor the same record's months.
  await expect(page.getByTestId('flights-track-months')).toHaveCount(0);

  await page.unrouteAll({ behavior: 'wait' });
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000), track: track(31) });
  await page.goto('/?mode=flights&page=record');
  await expect(page.getByTestId('flights-track')).toContainText(
    'Did not beat the usual rate. Passed the test at 3 of 351 airports.',
    { timeout: 60_000 },
  );
  await expect(page.getByTestId('flights-track-months')).toHaveCount(1);
  await expect(page.getByTestId('flights-track-not-shown')).toHaveCount(0);
  await expect(page.getByTestId('flights-track-fallback')).toHaveCount(0);

  // The airports' own late gates failed, but a rough-weather band shows the model's late chance
  // there: the record lists them, so it is for the map's chances, and says how those did.
  await page.unrouteAll({ behavior: 'wait' });
  const banded = track(0);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    track: {
      ...banded,
      tests: banded.tests.map((test) => ({
        ...test,
        fallback_units: 1200,
        fallback_skill: 0.041,
        fallback_skill_confirmed: 0.032,
        fallback_bands: [3],
      })),
      fallback: ['DEN', 'LAX', 'MCI'].map((code) => ({ code, passed: [0, 7, 0, 0, 0] })),
    },
  });
  await page.goto('/?mode=flights&page=record');
  await expect(page.getByTestId('flights-track-fallback')).toHaveText(
    'At other airports in strong wind: beat the usual rate by 4% (3% out of selection), on a year we had already studied.',
    { timeout: 60_000 },
  );
  await expect(page.getByTestId('flights-track-not-shown')).toHaveCount(0);
});

test('offers the track record only where its scores are of the model the map shows', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // Every gate of this record fits the map's chances: only the models the files name differ.
  const record = (fit: string | null) => ({
    schema_version: 1,
    generated_at: '2026-11-22T14:11:13Z',
    test_first: '2025-10-01',
    test_last: '2026-09-30',
    usual_first: '2024-10-01',
    usual_last: '2025-09-30',
    tests: [
      {
        target: 0,
        lead: 1,
        skill: 0.05,
        skill_published: 0.04,
        skill_confirmed: 0.03,
        published: 3,
        tested: 351,
        bins: [],
      },
    ],
    airports: ['DEN', 'LAX', 'MCI'].map((code) => ({ code, passed: [31, 31, 31, 31, 31] })),
    months: [],
    ...(fit === null ? {} : { fit }),
  });
  const menu = page.getByRole('button', { name: 'Flights menu' });
  const offered = page.getByRole('button', { name: 'How our flight chances did' });
  for (const [fit, shown] of [
    ['0123456789abcdef', true],
    ['fedcba9876543210', false],
    [null, false],
  ] as const) {
    await page.unrouteAll({ behavior: 'wait' });
    await serveFlights(page, {
      generatedAt: new Date(NOW.getTime() - 5 * 60_000),
      fit: '0123456789abcdef',
      track: record(fit),
    });
    // The mode reads the record as it loads: its line is judged before the menu opens, so it
    // is there (or not) the moment the menu is, never coming in after a keyboard passed it.
    const read = page.waitForResponse((response) =>
      response.url().endsWith('/flights/track-record.json'),
    );
    await page.goto('/?mode=flights');
    await expect(page.locator('.fl-updated')).toBeVisible({ timeout: 60_000 });
    await (await read).finished();
    await menu.click();
    await expect(page.getByRole('button', { name: 'My trips' })).toBeVisible();
    if (shown) {
      // There as the menu is: no wait for it to come in.
      expect(await offered.isVisible()).toBe(true);
      await offered.click();
      await expect(page.getByTestId('flights-track')).toContainText(
        'Beat the usual rate by 4%. Passed the test at 3 of 351 airports.',
        { timeout: 30_000 },
      );
    } else {
      // The record of another model, or of none named: no line that opens a panel of nothing.
      await page.waitForTimeout(500);
      await expect(offered).toHaveCount(0);
      // Opened by its address, it says plainly that its scores are not shown, with their date.
      await page.goto('/?mode=flights&page=record');
      await expect(page.getByTestId('flights-track-not-shown')).toHaveText(
        'These scores are from Nov 22, 2026. They are not for the chances on the map now, so we do not show them.',
        { timeout: 60_000 },
      );
      await expect(page.getByTestId('flights-track')).toHaveCount(0);
    }
  }
});

test('draws Flights in the light theme in its own tokens', async ({ page, context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('snowlight:theme', JSON.stringify({ id: 'daylight' }));
  });
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  await page.goto('/?mode=flights&airport=MCI');
  const panel = page.locator('.mode-ui .detail');
  await expect(panel).toBeVisible({ timeout: 60_000 });
  const background = await panel.evaluate((element) => getComputedStyle(element).backgroundColor);
  // Daylight's surface is white; Midnight's is near black.
  expect(background).toBe('rgb(255, 255, 255)');
  // The kind of place beside the row the keyboard is on.
  await page
    .getByRole('combobox', { name: 'Search an airport, flight or route' })
    .fill('MCI to LAX');
  const option = page.getByRole('option', { name: /MCI to LAX/ });
  await expect(option).toHaveClass(/is-target/);
  expect(await contrastOf(option.locator('.fl-option-kind'))).toBeGreaterThanOrEqual(4.5);
});

test('draws the switch as a sibling of the search under Snowball, its words whole in either face', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem('snowlight:theme', JSON.stringify({ id: 'snowball' }));
  });
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  /** The switch's look against the search box's beside it, and each mode's word in its button. */
  const look = (): Promise<{
    theme: string | null;
    switcher: { border: string; shadow: string; font: string };
    search: { border: string; shadow: string; font: string };
    words: { left: number; right: number; inLeft: number; inRight: number }[];
  }> =>
    page.evaluate(() => {
      const of = (box: string, words: string): { border: string; shadow: string; font: string } => {
        const element = document.querySelector(box);
        const text = document.querySelector(words);
        if (element === null || text === null) throw new Error(`no ${box}`);
        const style = getComputedStyle(element);
        return {
          border: style.borderTopWidth,
          shadow: style.boxShadow,
          font: getComputedStyle(text).fontFamily,
        };
      };
      return {
        theme: document.documentElement.getAttribute('data-theme'),
        switcher: of('.mode-switch', '.mode-switch .word'),
        search: of('header.bar > .search:not(.mode-own)', '.wordmark'),
        words: [...document.querySelectorAll('.mode-switch .mode')].map((button) => {
          const box = button.getBoundingClientRect();
          const word = button.querySelector('.word')?.getBoundingClientRect();
          const glyph = button.querySelector('svg')?.getBoundingClientRect();
          return {
            left: Math.min(glyph?.left ?? box.left, word?.left ?? box.left),
            right: word?.right ?? box.right,
            inLeft: box.left,
            inRight: box.right,
          };
        }),
      };
    });
  for (const address of ['/', '/?mode=flights']) {
    await page.goto(address);
    await expect(page.getByRole('radiogroup', { name: 'Show' })).toBeVisible({ timeout: 60_000 });
    await fontsReady(page);
    await expect.poll(async () => (await look()).theme, { timeout: 30_000 }).toBe('snowball');
    const seen = await look();
    // Snowball's ink outline and hard offset, and its face, as the search box and wordmark have.
    expect(seen.switcher.border).toBe(seen.search.border);
    expect(seen.switcher.shadow).toBe(seen.search.shadow);
    expect(seen.switcher.font).toBe(seen.search.font);
    expect(seen.switcher.font).toContain('Fredoka');
    // Every registered mode's word whole inside its own button (the switch's one width).
    for (const word of seen.words) {
      expect(word.left).toBeGreaterThanOrEqual(word.inLeft);
      expect(word.right).toBeLessThanOrEqual(word.inRight);
    }
  }
  // Flights' own menu, results and update line, each as Schools' own under Snowball (D1).
  const card = (selector: string, pseudo?: string): Promise<Record<string, string> | null> =>
    page.evaluate(
      ([box, after]) => {
        const element = document.querySelector(box);
        if (element === null) return null;
        const style = getComputedStyle(element, after);
        return {
          border: style.borderTopWidth,
          shadow: style.boxShadow,
          radius: style.borderTopLeftRadius,
          background: style.backgroundColor,
          content: style.content,
          position: style.position,
        };
      },
      [selector, pseudo] as const,
    );
  await page.goto('/');
  await expect(page.getByRole('radiogroup', { name: 'Show' })).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await look()).theme, { timeout: 30_000 }).toBe('snowball');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.locator('.menu')).toBeVisible();
  const menu = await card('.menu');
  await page.keyboard.press('Escape');
  await page.goto('/?mode=flights');
  await expect(page.getByRole('button', { name: 'Flights menu' })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Flights menu' }).click();
  await expect(page.locator('.fl-menu')).toBeVisible();
  expect(await card('.fl-menu')).toEqual(menu);
  await page.keyboard.press('Escape');
  // Schools' results list needs a build with schools (app.spec): it is Snowball's card as the
  // menu is, with the 16px corners of its own sheet (SearchResults.svelte).
  await page.getByRole('combobox', { name: 'Search an airport, flight or route' }).fill('MCI');
  await expect(page.locator('.fl-results')).toBeVisible();
  expect(await card('.fl-results')).toEqual({ ...menu, radius: '16px' });
  // The update line on Snowball's sticker, as the key's beside it (and Schools' update time).
  await expect(page.locator('.fl-updated')).toBeVisible();
  const sticker = await card('.fl-updated', '::before');
  const key = await card('.flights-legend', '::before');
  expect(sticker?.content).toBe('""');
  expect({ ...sticker, radius: '' }).toEqual({ ...key, radius: '' });
  expect(sticker?.radius).toBe('14px');
});

test('fits each mode’s word whole in its button in the page’s own face, the widest', async ({
  page,
}) => {
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  await page.goto('/');
  await expect(page.getByRole('radiogroup', { name: 'Show' })).toBeVisible({ timeout: 60_000 });
  await fontsReady(page);
  const widths = await page.evaluate(() =>
    [...document.querySelectorAll('.mode-switch .mode')].map((button) => {
      const box = button.getBoundingClientRect();
      const word = button.querySelector('.word')?.getBoundingClientRect();
      const glyph = button.querySelector('svg')?.getBoundingClientRect();
      return {
        fits: (glyph?.left ?? box.left) >= box.left && (word?.right ?? box.right) <= box.right,
        font: getComputedStyle(button).fontFamily,
      };
    }),
  );
  for (const width of widths) {
    expect(width.font).toContain('Geist');
    expect(width.fits).toBe(true);
  }
});

test('says a failed live read inside the open panel, never that it is still reading', async ({
  page,
}) => {
  await page.route('**/data/flights/**', async (route) => {
    const name = new URL(route.request().url()).pathname;
    if (/latest\.json$|\/live\//.test(name)) await route.abort();
    else await route.fulfill({ status: 404, body: '' });
  });
  for (const address of [
    '/?mode=flights&airport=MCI',
    '/?mode=flights&route=MCI-LAX',
    '/?mode=flights&flight=WN1234-MCI',
  ]) {
    await page.goto(address);
    const panel = page.locator('.mode-ui .detail');
    await expect(panel).toContainText('We could not read the flight chances just now.', {
      timeout: 60_000,
    });
    await expect(panel).not.toContainText('Reading flight chances');
  }
});

test('reads the flight chances again within seconds of a first read that failed', async ({
  page,
}) => {
  await keepOwnTime(page, {
    failed: ['.fl-updated', 'We could not read the flight chances just now.'],
    read: ['.fl-updated', 'Updated 5 min ago'],
  });
  await fixDate(page, NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  let asked = 0;
  await page.route('**/data/flights/latest.json', async (route) => {
    asked += 1;
    if (asked <= 2) await route.abort();
    else await route.fallback();
  });
  await page.goto('/?mode=flights&airport=MCI');
  const line = page.locator('.fl-updated');
  const failedAt = await cameAt(page, 'failed', 60_000);
  // Asked again 1 s later, and 2 s after that: the third read brings it.
  expect((await cameAt(page, 'read')) - failedAt).toBeLessThan(10_000);
  await expect(line).toHaveText('Updated 5 min ago');
  await expect(page.getByTestId('flights-answer').locator('.fl-hero-number')).toHaveText('20%');
  // The airports on the map take their colors from it too.
  await expect
    .poll(async () => (await shownTags(page)).some(([, look]) => look !== 'none'))
    .toBe(true);
  // Once it is in, the page is back to its own pace: no more asked soon after.
  await page.waitForTimeout(5_000);
  expect(asked).toBe(3);
});

test('asks for the flight chances again within seconds while the waivers file never answers', async ({
  page,
}) => {
  await keepOwnTime(page, {
    failed: ['.fl-updated', 'We could not read the flight chances just now.'],
    read: ['.fl-updated', 'Updated 5 min ago'],
  });
  await fixDate(page, NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  let waivers = 0;
  await page.route('**/data/flights/waivers.json', () => {
    waivers += 1;
  });
  let asked = 0;
  await page.route('**/data/flights/latest.json', async (route) => {
    asked += 1;
    if (asked <= 2) await route.abort();
    else await route.fallback();
  });
  await page.goto('/?mode=flights&airport=MCI');
  const failedAt = await cameAt(page, 'failed', 60_000);
  expect((await cameAt(page, 'read', 60_000)) - failedAt).toBeLessThan(10_000);
  expect(waivers).toBeGreaterThan(0);
});

for (const [what, address, file, bad, good] of [
  [
    'a flight’s usual times',
    'flight=WN1234-MCI',
    'routes/mci.json',
    flightsCopy.flight.notReady,
    '[data-testid="flights-card"]',
  ],
  [
    'a route’s usual flights',
    'route=MCI-LAX',
    'routes/mci.json',
    null,
    '[data-testid="flights-grid"] button.fl-cell',
  ],
  [
    'an airport’s record',
    'airport=MCI',
    'records/mci.json',
    flightsCopy.record.notReady,
    '.fl-record-line',
  ],
] as const) {
  test(`shows ${what} soon after one failed read, with the panel left open`, async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
    let asked = 0;
    await page.route(`**/data/flights/${file}`, async (route) => {
      asked += 1;
      if (asked === 1) await route.fulfill({ status: 503, body: '' });
      else await route.fallback();
    });
    await page.goto(`/?mode=flights&${address}`);
    const panel = page.locator('.mode-ui .detail');
    await expect(panel.locator(good).first()).toBeVisible({ timeout: 60_000 });
    if (bad !== null) await expect(panel).not.toContainText(bad);
    expect(asked).toBe(2);
  });
}

test('draws the airports soon after one failed read of their list, with no reload', async ({
  page,
}) => {
  await keepOwnTime(page, {
    read: ['.fl-updated', 'Updated 5 min ago'],
    airports: ['canvas.flights-airport-tags'],
  });
  await fixDate(page, NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  let asked = 0;
  let askedAgainAt = Infinity;
  await page.route('**/flights/airports.json', async (route) => {
    asked += 1;
    if (asked === 1) {
      await route.abort();
      return;
    }
    askedAgainAt = await ownTime(page);
    await route.continue();
  });
  await page.goto('/?mode=flights&airport=MCI');
  // The live file is in, and the list is not: the page asks for the list again by itself.
  const readAt = await cameAt(page, 'read', 60_000);
  const drawnAt = await cameAt(page, 'airports');
  // The wait for the new ask counts in full; after it, a frame the browser gives late does not.
  const late = await lateFrames(page, Math.max(readAt, askedAgainAt), drawnAt);
  expect(drawnAt - readAt - late).toBeLessThan(10_000);
  await expect(page.locator('canvas.flights-airport-tags')).toHaveCount(1);
  await expect(page.getByTestId('flights-answer').locator('.fl-hero-number')).toHaveText('20%');
  expect(asked).toBe(2);
});

test('fits a phone’s width with nothing running off the side', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect(page.getByTestId('flights-grid')).toBeVisible({ timeout: 60_000 });
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    view: window.innerWidth,
    switcher: document.querySelector('.mode-switch')?.getBoundingClientRect().right ?? 0,
    menu: document.querySelector('.menu-button.mode-own')?.getBoundingClientRect().left ?? 0,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.view);
  expect(widths.switcher).toBeLessThanOrEqual(widths.menu);
});

test.describe('the key on a phone', () => {
  // Each sets its own screen: run once.
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'desktop', 'Sets its own viewports; runs once.');
  });

  // An iPhone's widths, a Pixel's, and the first that keeps the key on one line.
  for (const width of [360, 375, 390, 393, 412, 420, 430]) {
    test(`keeps the key clear of the attribution button and under the update line, at ${String(width)} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
      await page.goto('/?mode=flights');
      const key = page.locator('.flights-legend');
      const button = page.locator('.maplibregl-ctrl-attrib-button');
      await expect(key).toBeVisible({ timeout: 60_000 });
      await expect(button).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('.fl-updated')).toBeVisible();
      await fontsReady(page);
      const at = await page.evaluate(() => {
        const box = (selector: string): DOMRect | undefined =>
          document.querySelector(selector)?.getBoundingClientRect();
        return {
          key: box('.flights-legend'),
          button: box('.maplibregl-ctrl-attrib-button'),
          line: box('.fl-updated'),
          rows: [...document.querySelectorAll('.flights-legend li')].map(
            (item) => Math.round(item.getBoundingClientRect().top * 10) / 10,
          ),
          lastRow: box('.flights-legend li:last-child'),
        };
      });
      if (at.key === undefined || at.button === undefined || at.line === undefined) {
        throw new Error('no key, attribution button or update line');
      }
      // The key ends 8px or more before the button, at the foot of the screen.
      expect(at.key.right).toBeLessThanOrEqual(at.button.left - 8);
      expect(Math.abs(800 - 16 - at.key.bottom)).toBeLessThan(1);
      // One line where it fits, two lines of two on a narrower phone, its lower line level with
      // the button across from it.
      const lines = [...new Set(at.rows)];
      if (width >= 420) expect(lines).toHaveLength(1);
      else {
        expect(at.rows).toEqual([lines[0], lines[0], lines[1], lines[1]]);
        if (at.lastRow === undefined) throw new Error('no last key');
        const middle = (box: DOMRect): number => box.top + box.height / 2;
        expect(Math.abs(middle(at.lastRow) - middle(at.button))).toBeLessThanOrEqual(1);
      }
      // The update line over the key, never on it.
      expect(at.line.bottom).toBeLessThanOrEqual(at.key.top);
    });
  }
});

/**
 * The most a colour of a pixel may differ between two pictures of one page, of 255: Chrome smooths
 * a round corner a shade or three differently from one load to the next (the switch's, measured on
 * a busy machine), which no eye sees. Anything left behind, moved or tinted is past it.
 */
const SHADE = 4;

/** The furthest any colour of any pixel of `one` is from that of `other`, of 255. */
async function furthest(one: Buffer, other: Buffer): Promise<number> {
  const [a, b] = await Promise.all(
    [one, other].map((picture) =>
      sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ),
  );
  if (a === undefined || b === undefined) return Infinity;
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) return Infinity;
  return a.data.reduce((most, value, i) => Math.max(most, Math.abs(value - (b.data[i] ?? 0))), 0);
}

/**
 * The page with its map's drawing blanked, once it is at rest: its fonts in, the map live and still
 * with its attribution on it, nothing arriving on it, and two pictures in a row the same (SHADE).
 */
async function pageAtRest(page: Page): Promise<Buffer> {
  await expect(page.locator('.stage > .map .maplibregl-ctrl-attrib')).toBeAttached({
    timeout: 60_000,
  });
  await page.waitForFunction(
    () => {
      const { snowlightMap: map } = window as unknown as {
        snowlightMap?: { loaded(): boolean; areTilesLoaded(): boolean; isMoving(): boolean };
      };
      return (
        document.querySelector('svg.still') === null &&
        document.fonts.status === 'loaded' &&
        map !== undefined &&
        map.loaded() &&
        map.areTilesLoaded() &&
        !map.isMoving()
      );
    },
    null,
    { timeout: 60_000 },
  );
  // Its canvases hidden, not the map masked: a mask is drawn over all that lies on the map too.
  const picture = (): Promise<Buffer> =>
    page.screenshot({
      animations: 'disabled',
      style: '.stage > .map canvas { visibility: hidden !important; }',
    });
  let last = await picture();
  await expect
    .poll(async () => {
      await page.waitForTimeout(500);
      const before = last;
      last = await picture();
      return furthest(last, before);
    })
    .toBeLessThanOrEqual(SHADE);
  return last;
}

test('leaves Schools as it was: with the switch hidden, the page of a build with no modes', async ({
  page,
}) => {
  // The page with no mode code at all, as before the switch: its chunk never loads.
  await page.route('**/assets/host-*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('.stage > .legend')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  // The map's own frames are drawn by the GPU, whose last tile can land a frame apart between
  // two loads on a phone's screen: it is blanked in both, and every control over it compared.
  const before = await pageAtRest(page);
  expect(await page.locator('.mode-switch').count()).toBe(0);
  await page.unrouteAll();

  await page.goto('/');
  const switcher = page.locator('.mode-switch');
  await expect(switcher).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  // The switch taken out: anything else it or its code moved would differ.
  await switcher.evaluate((element) => {
    (element as HTMLElement).style.display = 'none';
  });
  // Looked at again while it differs: a part that is late comes in, and what the switch moved
  // never moves back.
  let without = await pageAtRest(page);
  for (let look = 0; look < 5 && (await furthest(without, before)) > SHADE; look += 1) {
    await page.waitForTimeout(2000);
    without = await pageAtRest(page);
  }
  const apart = await furthest(without, before);
  if (apart > SHADE) {
    await test.info().attach('before', { body: before, contentType: 'image/png' });
    await test.info().attach('without', { body: without, contentType: 'image/png' });
  }
  expect(apart).toBeLessThanOrEqual(SHADE);
});

test('a Flights link never shows Schools first, and a round trip leaves Schools as a fresh load', async ({
  page,
}) => {
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  await page.goto('/?mode=flights', { waitUntil: 'domcontentloaded' });
  // Marked by the page's head before its first paint: Schools' key never shows.
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBe('flights');
  await expect(page.locator('.stage > .legend')).toBeHidden();
  await expect(page.getByRole('radiogroup', { name: 'Show' })).toBeVisible({ timeout: 60_000 });
  await expect(
    page.locator('canvas[aria-label="Map of airports and their flight chances"]'),
  ).toHaveCount(1);
  await switchTo(page, 'Schools');
  await expectSchoolsWhole(page);
  await expect(page.locator('canvas[aria-label="Map of weather school closings"]')).toHaveCount(1);
  await page.waitForTimeout(1500);
  const after = await pageAtRest(page);
  // The map's labels as a fresh load has them: every layer's visibility and filter, and the
  // same place and state names drawn, none still held off by a tag that has gone.
  let labelsAfter = await labelState(page);
  await expect
    .poll(async () => {
      await page.waitForTimeout(500);
      const last = labelsAfter;
      labelsAfter = await labelState(page);
      return JSON.stringify(labelsAfter) === JSON.stringify(last);
    })
    .toBe(true);
  await page.goto('/');
  await expectSchoolsWhole(page);
  // The fresh load is looked at again while it differs: its last names and controls come in, and
  // what the round trip left behind is never in it.
  await expect
    .poll(async () => furthest(await pageAtRest(page), after), { timeout: 60_000 })
    .toBeLessThanOrEqual(SHADE);
  await expect.poll(async () => (await labelState(page)).layers).toEqual(labelsAfter.layers);
  await expect.poll(async () => (await labelState(page)).names).toEqual(labelsAfter.names);
});

test('keeps every place name of the basemap, each giving way to the tags, never under one', async ({
  page,
  streets,
}) => {
  // A storm over the Midwest: a crowd of tags over a crowd of names, the real map's towns.
  await streets.fromOutside();
  await serveFlights(page, {
    generatedAt: new Date(Date.now() - 5 * 60_000),
    extra: [
      ['MDW', 'America/Chicago', 300],
      ['MKE', 'America/Chicago', 300],
      ['STL', 'America/Chicago', 300],
      ['DSM', 'America/Chicago', 300],
      ['OMA', 'America/Chicago', 300],
    ],
  });
  await page.goto('/?mode=flights');
  await expect(page.locator('.flights-legend')).toBeVisible({ timeout: 60_000 });
  const fresh = await page.evaluate(() => {
    const map = (window as unknown as { snowlightMap?: LabelMap }).snowlightMap;
    return (map?.getStyle().layers ?? [])
      .filter((layer) => layer.type === 'symbol' && /label-(city|town|village)/.test(layer.id))
      .map(
        (layer) =>
          `${layer.id} ${JSON.stringify(map?.getLayoutProperty(layer.id, 'visibility') ?? 'visible')}`,
      );
  });
  // No name layer hidden under Flights: the same basemap as Schools (D1).
  expect(fresh.length).toBeGreaterThan(3);
  expect(fresh.filter((each) => each.endsWith(' "none"'))).toEqual([]);
  const header = await page.locator('.stage > .bar').boundingBox();
  for (const [center, zoom] of [
    [[-90, 40.5], 3.9],
    [[-89, 41.5], 4.6],
    [[-88.5, 42], 5.5],
    [[-94.7, 39.3], 8],
  ] as const) {
    // Wait for the tags at rest at this zoom: the first jump can come before they are drawn.
    const drawn = async (): Promise<number> => {
      await tagsAt(page, [...center], zoom);
      return (await tagsAndNames(page)).boxes.length;
    };
    await expect.poll(drawn, { timeout: 30_000 }).toBeGreaterThan(0);
    const seen = await tagsAndNames(page);
    // Tags and names both on the map, and no tag over any label the map drew.
    expect(seen.boxes.length, `tags at ${String(zoom)}`).toBeGreaterThan(0);
    expect(seen.names, `names at ${String(zoom)}`).toBeGreaterThan(0);
    expect(seen.met, `labels under tags at ${String(zoom)}`).toEqual([]);
    // No two tags meet; each is whole inside the map, clear of the page's header.
    for (const [i, [, x0, y0, x1, y1]] of seen.boxes.entries()) {
      expect(x0).toBeGreaterThanOrEqual(0);
      expect(y0).toBeGreaterThanOrEqual(0);
      expect(x1).toBeLessThanOrEqual(seen.width);
      expect(y1).toBeLessThanOrEqual(seen.height);
      if (header !== null)
        expect(
          y0 >= header.y + header.height ||
            y1 <= header.y ||
            x0 >= header.x + header.width ||
            x1 <= header.x,
        ).toBe(true);
      for (const [, a0, b0, a1, b1] of seen.boxes.slice(i + 1))
        expect(x0 < a1 && a0 < x1 && y0 < b1 && b0 < y1).toBe(false);
    }
  }
});

test('with no WebGL, a Flights link and a kept Flights show Schools whole, never a bare page', async ({
  page,
}) => {
  // No WebGL at all (a GPU block list, Lockdown Mode): the map never comes up.
  await page.addInitScript(() => {
    type GetContext = (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) => unknown;
    const get = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')
      ?.value as GetContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      writable: true,
      value: function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]): unknown {
        return kind.includes('webgl') ? null : get.call(this, kind, ...rest);
      },
    });
  });
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  const schoolsShows = async (): Promise<void> => {
    await expect(page.locator('.stage > .legend')).toBeVisible({ timeout: 60_000 });
    await expect(
      page.getByRole('combobox', { name: 'Search a school, city, or ZIP' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBeUndefined();
  };
  await page.goto('/?mode=flights');
  await schoolsShows();
  // The bare address on a device that kept Flights.
  await page.evaluate(() => {
    localStorage.setItem('snowlight:mode', 'flights');
  });
  await page.goto('/');
  await schoolsShows();
});

test('a Flights link draws no school layer in any frame, and Schools brings them back', async ({
  page,
}) => {
  // Every frame the map draws: the school layers on it, and those it draws (window.snowlightMap
  // is the map, set for a test browser).
  await page.addInitScript((ids: string[]) => {
    const drawn = new Set<string>();
    const present = new Set<string>();
    Object.assign(window, { schoolLayersDrawn: drawn, schoolLayersPresent: present });
    let held: unknown;
    Object.defineProperty(window, 'snowlightMap', {
      configurable: true,
      get: () => held,
      set: (map: {
        on: (event: string, listener: () => void) => void;
        getLayersOrder: () => string[];
        getLayer: (id: string) => { source?: string } | undefined;
        getLayoutProperty: (id: string, name: string) => unknown;
      }) => {
        held = map;
        map.on('render', () => {
          for (const id of map.getLayersOrder()) {
            if (!ids.includes(id) && map.getLayer(id)?.source !== 'schools') continue;
            present.add(id);
            if (map.getLayoutProperty(id, 'visibility') !== 'none') drawn.add(id);
          }
        });
      },
    });
  }, SCHOOL_LAYER_IDS);
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  await page.goto('/?mode=flights');
  await expect(
    page.getByRole('list', { name: 'Chance of cancels and long delays today' }),
  ).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  const read = (name: 'schoolLayersDrawn' | 'schoolLayersPresent'): Promise<string[]> =>
    page.evaluate(
      (key) => [...((window as unknown as Record<string, Set<string> | undefined>)[key] ?? [])],
      name,
    );
  // The school layers this build puts on the map, with or without data: none drawn in any frame
  // while Flights shows.
  const present = (await read('schoolLayersPresent')).filter((id) => !id.startsWith('later-'));
  test.info().annotations.push({ type: 'school layers', description: present.join(' ') });
  expect(await read('schoolLayersDrawn')).toEqual([]);
  // Schools again: every one of them drawn.
  await switchTo(page, 'Schools');
  await expect
    .poll(
      async () => {
        const drawn = await read('schoolLayersDrawn');
        return present.filter((id) => !drawn.includes(id));
      },
      { timeout: 30_000 },
    )
    .toEqual([]);
  expect(present.length).toBeGreaterThan(0);
});

/** The map's own calls a check needs (window.snowlightMap, set for a test browser). */
interface TestMap {
  getLayersOrder(): string[];
  getLayer(id: string): { source?: string } | undefined;
  getLayoutProperty(id: string, name: string): unknown;
  queryRenderedFeatures(options: { layers: string[] }): { properties: { code?: string } }[];
  jumpTo(options: { center: [number, number]; zoom: number }): void;
  once(event: string, listener: () => void): void;
  isStyleLoaded(): boolean;
  querySourceFeatures(source: string): unknown[];
  project(lonLat: [number, number]): { x: number; y: number };
  getCanvas(): HTMLCanvasElement;
}

/** The school layers (the glow among them) the map holds hidden: none, once Schools shows. */
async function hiddenSchoolLayers(page: Page): Promise<string[]> {
  return page.evaluate((ids: string[]) => {
    const map = (window as unknown as { snowlightMap?: TestMap }).snowlightMap;
    if (map === undefined) return ['no map'];
    return map
      .getLayersOrder()
      .filter((id) => ids.includes(id) || map.getLayer(id)?.source === 'schools')
      .filter((id) => !id.startsWith('later-'))
      .filter((id) => map.getLayoutProperty(id, 'visibility') === 'none');
  }, SCHOOL_LAYER_IDS);
}

/** Whether each of `codes` is on the map and clear of the open panel (beside it, or the sheet). */
async function inViewClearOfPanel(page: Page, codes: string[]): Promise<boolean> {
  // As public/flights/airports.json places them.
  const places: Record<string, [number, number]> = {
    MCI: [-94.7139, 39.3017],
    LAX: [-118.408, 33.9425],
  };
  const points = codes.map((code) => places[code]);
  return page.evaluate((lonLats) => {
    const map = (window as unknown as { snowlightMap?: TestMap }).snowlightMap;
    const panel = document.querySelector('.mode-ui .detail')?.getBoundingClientRect();
    if (map === undefined || panel === undefined) return false;
    const canvas = map.getCanvas().getBoundingClientRect();
    return lonLats.every((lonLat) => {
      if (lonLat === undefined) return false;
      const { x, y } = map.project(lonLat);
      const [px, py] = [canvas.left + x, canvas.top + y];
      const onScreen = px >= 0 && py >= 0 && px <= innerWidth && py <= innerHeight;
      const underPanel =
        px >= panel.left && px <= panel.right && py >= panel.top && py <= panel.bottom;
      return onScreen && !underPanel;
    });
  }, points);
}

/** A script the page loads whose body holds `marker`, aborted: a chunk that could not load. */
async function abortChunk(page: Page, marker: RegExp | string): Promise<void> {
  await page.route('**/assets/*.js', async (route) => {
    const url = route.request().url();
    if (typeof marker !== 'string') {
      if (marker.test(url)) await route.abort();
      else await route.fallback();
      return;
    }
    // A chunk still in flight when the test ends meets a closed page: nothing to answer.
    try {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes(marker)) await route.abort();
      else await route.fulfill({ response, body });
    } catch {
      // The page closed.
    }
  });
}

test('falls back to Schools whole, its glow and dots shown, when the modes code cannot load', async ({
  page,
}) => {
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  // The modes' host chunk (modes/host.ts) never comes.
  await abortChunk(page, /\/host-[\w-]+\.js$/);
  for (const [address, kept] of [
    ['/', true],
    ['/?mode=flights', false],
  ] as const) {
    if (kept)
      await page.addInitScript(() => {
        localStorage.setItem('snowlight:mode', 'flights');
      });
    await page.goto(address);
    await expect(page.locator('.stage > .legend')).toBeVisible({ timeout: 60_000 });
    await expect(
      page.getByRole('combobox', { name: 'Search a school, city, or ZIP' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.mode))
      .toBe(undefined);
    // Never Schools' key over a map with its own marks hidden: every school layer and the glow
    // the map holds shows again.
    await expect.poll(() => hiddenSchoolLayers(page), { timeout: 30_000 }).toEqual([]);
    // The address says what the page shows.
    expect(new URL(page.url()).searchParams.get('mode')).toBeNull();
  }
});

test('falls back to Schools whole when the app code cannot load, on a device that kept Flights', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('snowlight:mode', 'flights');
  });
  // The app's boot chunk (app/boot.ts) never comes: no host, no mode.
  await abortChunk(page, /\/boot-[\w-]+\.js$/);
  await page.goto('/');
  await expect(page.getByRole('combobox', { name: 'Search a school, city, or ZIP' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
  await expect(page.locator('.stage > .legend')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBeUndefined();
  await expect.poll(() => hiddenSchoolLayers(page), { timeout: 30_000 }).toEqual([]);
});

test('a Flights code that cannot load leaves Schools and an address without the mode', async ({
  page,
}) => {
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  // Flights' own chunk: the one that holds its map overlay's name.
  await abortChunk(page, 'flights-airport-tags');
  await page.goto('/?mode=flights&airport=MCI');
  await expect(page.locator('.stage > .legend')).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.mode))
    .toBe(undefined);
  await expect.poll(() => new URL(page.url()).searchParams.get('mode')).toBeNull();
  await expect.poll(() => hiddenSchoolLayers(page), { timeout: 30_000 }).toEqual([]);
});

test('turns what it shows old by the clock when the live host cannot be read again', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciWhy: [[0], [], []],
  });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-number')).toBeVisible({ timeout: 60_000 });
  // The host is gone (airport wifi): every read fails from here, and the clock runs on.
  await page.route('**/data/flights/**', (route) => route.abort());
  await page.clock.setFixedTime(new Date(NOW.getTime() + 61 * 60_000));
  // Within the page's 30 s clock: old, with its age, and no number said as current.
  await expect(answer).toHaveClass(/is-old/, { timeout: 45_000 });
  await expect(answer).toContainText('Old: from 1 h ago');
  await expect(answer.locator('.fl-hero-number')).toHaveCount(0);
  await expect(page.getByTestId('flights-blocks')).toHaveClass(/is-old/);
  await expect(page.getByTestId('flights-blocks').locator('[data-level]')).toHaveCount(0);
  await expect(page.getByTestId('flights-why')).toBeVisible();
  // The map's tags turn gray with it: no airport drawn at a level.
  await expect
    .poll(async () => {
      const tags = await shownTags(page);
      return tags.length > 0 && tags.every(([, look]) => look === 'none');
    })
    .toBe(true);
});

test('reads again at once when a phone wakes the next day, never yesterday’s chance as today’s', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciCancel: 300,
  });
  let reads = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/data/flights/latest.json')) reads += 1;
  });
  await page.goto('/?mode=flights&airport=MCI');
  const number = page.getByTestId('flights-answer').locator('.fl-hero-number');
  await expect(number).toHaveText('30%', { timeout: 60_000 });
  expect(reads).toBe(1);
  const seen = (state: 'hidden' | 'visible'): Promise<void> =>
    page.evaluate((to) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => to });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  // Asleep, the screen off, until the same time the next day, whose file says another chance.
  await seen('hidden');
  const nextDay = new Date(NOW.getTime() + 24 * 60 * 60_000);
  await serveFlights(page, {
    generatedAt: new Date(nextDay.getTime() - 5 * 60_000),
    mciCancel: 20,
  });
  await page.clock.setFixedTime(nextDay);
  await seen('visible');
  await expect(number).toHaveText('2%');
  await expect(page.locator('.fl-updated')).toHaveText('Updated 5 min ago');
  expect(reads).toBe(2);
});

test('reads again within seconds when the read as a phone wakes fails', async ({ page }) => {
  await keepOwnTime(page, { today: ['[data-testid="flights-answer"] .fl-hero-number', '2%'] });
  await fixDate(page, NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000), mciCancel: 300 });
  await page.goto('/?mode=flights&airport=MCI');
  const number = page.getByTestId('flights-answer').locator('.fl-hero-number');
  await expect(number).toHaveText('30%', { timeout: 60_000 });
  const nextDay = new Date(NOW.getTime() + 24 * 60 * 60_000);
  await serveFlights(page, {
    generatedAt: new Date(nextDay.getTime() - 5 * 60_000),
    mciCancel: 20,
  });
  let reads = 0;
  await page.route('**/data/flights/latest.json', async (route) => {
    reads += 1;
    if (reads === 1) await route.fulfill({ status: 503, body: '' });
    else await route.fallback();
  });
  await fixDate(page, nextDay);
  const wokeAt = await ownTime(page);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect((await cameAt(page, 'today')) - wokeAt).toBeLessThan(15_000);
  await expect(number).toHaveText('2%');
  expect(reads).toBe(2);
});

test('keeps the city picked for a flight that lands at two in its address, over a reload', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  const leg = (to_airport: string, lands: number) => ({
    carrier: 'WN',
    number: 42,
    to_airport,
    leaves: 900,
    lands,
    weekdays: 127,
    days: 30,
    cancelled: 0,
    late: 1,
  });
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  await page.route('**/data/flights/routes/mci.json', (route) =>
    route.fulfill({
      json: {
        schema_version: 1,
        generated_at: NOW.toISOString(),
        code: 'MCI',
        months: [{ month: '2026-09', flights: [leg('DEN', 960), leg('LAX', 1010)] }],
      },
    }),
  );
  await page.goto('/?mode=flights&flight=WN42-MCI');
  const chip = page.locator('.mode-ui .detail').getByRole('button', { name: 'MCI to LAX' });
  await expect(chip).toHaveAttribute('aria-pressed', 'false', { timeout: 60_000 });
  await chip.press('Enter');
  await expect(page).toHaveURL(/flight=WN42-MCI-LAX(&|$)/);
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).toBeFocused();
  await page.reload();
  await expect(chip).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
  // Opened at a minute of its own, the leg has it still after a press on it and on the other one.
  await page.goto('/?mode=flights&flight=WN42-MCI-LAX-900');
  await expect(chip).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
  await chip.press('Enter');
  await expect(page).toHaveURL(/flight=WN42-MCI-LAX-900(&|$)/);
  await page.locator('.mode-ui .detail').getByRole('button', { name: 'MCI to DEN' }).press('Enter');
  await expect(page).toHaveURL(/flight=WN42-MCI-DEN(&|$)/);
  await chip.press('Enter');
  await expect(page).toHaveURL(/flight=WN42-MCI-LAX-900(&|$)/);
});

test('"/" goes to the search, whose pick shows in a contrast theme', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  await page.goto('/?mode=flights');
  await expect(page.locator('.fl-updated')).toHaveText('Updated 5 min ago', { timeout: 60_000 });
  const field = page.locator('.fl-head .search-input');
  await page.keyboard.press('/');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await field.fill('new');
  await field.press('ArrowDown');
  const outline = (picked: string): Promise<string> =>
    page
      .locator(`.fl-option${picked}`)
      .first()
      .evaluate((node) => getComputedStyle(node).outlineStyle);
  expect(await outline('.is-target')).toBe('solid');
  expect(await outline(':not(.is-target)')).toBe('none');
});

test('shows no cut piece of the update time beside its menu, and all its words at 260 px wide', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 26 * 3_600_000) });
  await page.goto('/?mode=flights');
  const line = page.locator('.fl-updated');
  await expect(line).toHaveCSS('opacity', '1', { timeout: 60_000 });
  await page.locator('.fl-head .menu-button').click();
  await expect(page.locator('.fl-menu')).toBeVisible();
  await expect(line).toHaveCSS('opacity', '0');
  await page.keyboard.press('Escape');
  await expect(line).toHaveCSS('opacity', '1');
  await page.setViewportSize({ width: 260, height: 640 });
  const box = await line.boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(260);
});

test('grays an old storm file on Best time to fly: no level, no safest time, gray rows', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 70 * 60_000),
    mciRows: [
      [360, 290, 610, 380, 160],
      [50, 40, 40, 40, 40],
      [40, 40, 40, 40, 40],
    ],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const best = page.getByTestId('flights-best');
  await expect(best).toContainText('Old: from 1 h ago', { timeout: 60_000 });
  await expect(best.locator('.fl-hero-number')).toHaveCount(0);
  const grid = page.getByTestId('flights-grid');
  await expect(grid).toHaveClass(/is-old/);
  await expect(grid.locator('[data-level]')).toHaveCount(0);
  await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(0);
  const ink = await grid
    .locator('button.fl-cell')
    .first()
    .evaluate((node) => getComputedStyle(node).color);
  const gray = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--text-3)';
    document.querySelector('.fl-grid')?.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  expect(ink).toBe(gray);
  // A time picked by hand shows its flights with their numbers only: no level said as current.
  await grid.locator('button.fl-cell').first().click();
  const rows = page.locator('.fl-rows');
  await expect(rows).toContainText(/\d+% cancel/u);
  await expect(rows).not.toContainText('risk');
  await expect(rows.locator('[data-level]')).toHaveCount(0);
});

test('keeps the usual words on an old file’s Best time to fly, in gray and never as current', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 70 * 60_000),
    mciUsual: true,
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const best = page.getByTestId('flights-best');
  await expect(best).toContainText('Old: from 1 h ago', { timeout: 60_000 });
  await expect(best).toHaveClass(/is-old/);
  // Which numbers are the usual rate, said once, right under the old file's age.
  await expect(best.getByTestId('flights-usual')).toContainText(
    'is the usual rate at MCI. That is how often flights there get cancelled',
  );
  await expect(page.locator('.mode-ui .detail').getByText(/usual rate at MCI/u)).toHaveCount(1);
  // A time picked by hand: each flight's number keeps its usual word, gray, with no level.
  const grid = page.getByTestId('flights-grid');
  await grid.locator('button.fl-cell').first().click();
  const pills = page.locator('.fl-rows .fl-pill');
  await expect(pills.first()).toHaveText(/^(?:<1|\d+)% cancel, usual(?: in part)?$/u);
  await expect(pills.first()).toHaveClass(/is-old/);
  // The flights under it say the file's age too: what they show is never read as now's.
  await expect(page.getByTestId('flights-rows-old')).toHaveText('Old: from 1 h ago');
  await expect(page.locator('.fl-rows [data-level]')).toHaveCount(0);
  for (const text of await pills.allInnerTexts()) expect(text).toContain('usual');
});

test('heads no reasons on an old file that names none for the day', async ({ page }) => {
  await serveFlights(page, {
    generatedAt: new Date(Date.now() - 3 * 3_600_000),
    mciWhy: [[], [], []],
  });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer).toHaveClass(/is-old/, { timeout: 60_000 });
  await expect(page.getByTestId('flights-why')).toHaveCount(0);
  await expect(
    page.locator('.mode-ui .detail h3', { hasText: /In the forecast|Why/u }),
  ).toHaveCount(0);
});

test('says a live FAA ground stop under a calm answer, at the airport, the flight and the route', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciCancel: 10,
    programs: [{ program: 0, minutes: null, until: null, why: 1 }],
    laxPrograms: [{ program: 1, minutes: 95, until: null, why: 1 }],
  });
  const stop = 'FAA at MCI | Ground stop now';
  const delay = 'FAA at LAX | Ground delay now';
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.locator('.fl-hero-number')).toBeVisible({ timeout: 60_000 });
  // The airport's own panel names it already: the label is "FAA" alone.
  await expect.poll(() => factRows(answer), REDRAW).toContain('FAA now | Ground stop');
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const flight = page.getByTestId('flights-answer');
  await expect.poll(() => factRows(flight), { timeout: 60_000 }).toContain(stop);
  const flightRows = await factRows(flight);
  expect(flightRows).toContain(delay);
  // Right under the headline, on the first screen of a phone's sheet: before the other rows.
  expect(flightRows.indexOf(stop)).toBeLessThan(
    flightRows.indexOf('Airports counted | MCI and LAX'),
  );
  // Whole, not a sliver under the sheet's edge: both ends' rows.
  await expect(flight.locator('.fl-fact', { hasText: 'FAA at MCI' })).toBeInViewport({ ratio: 1 });
  await expect(flight.locator('.fl-fact', { hasText: 'FAA at LAX' })).toBeInViewport({ ratio: 1 });
  // The flight's two ends in view, its arc drawn, clear of the panel.
  await expect.poll(() => inViewClearOfPanel(page, ['MCI', 'LAX']), { timeout: 30_000 }).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const map = (window as unknown as { snowlightMap?: TestMap }).snowlightMap;
        return map?.querySourceFeatures('flights-route').length ?? 0;
      }),
    )
    .toBeGreaterThan(0);
  await page.goto('/?mode=flights&airport=MCI');
  await expect(page.getByTestId('flights-answer')).toBeVisible({ timeout: 60_000 });
  // The picked airport sits clear of the panel, never under the phone's sheet.
  await expect.poll(() => inViewClearOfPanel(page, ['MCI']), { timeout: 30_000 }).toBe(true);
  await page.goto('/?mode=flights&route=MCI-LAX');
  // The live stop and delay hold today (no end given): no time today is named. Every time left
  // unheld shows the same 2%, so the line says so, leaving the held times out (LR-F15.1), says
  // why today is not named (LR-F15.3a), and gives the FAA's lines (LR-F14.3).
  const best = page.getByTestId('flights-best');
  await expect(best).toContainText(
    'Every time shows the same chance: 2%. It leaves out times with an FAA hold.',
    { timeout: 60_000 },
  );
  await expect(best).not.toContainText('safest');
  // Both live holds hold today; the FAA rows under it name each (TRAV-R12-S3, TRAV-R13-S3).
  const tieRows = await factRows(best);
  expect(tieRows).toContain('Today | Held by FAA holds');
  expect(tieRows).toContain(stop);
  expect(tieRows).toContain(delay);
  // The flights that usually fly then: their numbers only, never "Low risk" under a ground stop,
  // and today's with the FAA programs said by them.
  await page.getByTestId('flights-grid').locator('button.fl-cell').first().click();
  const rows = page.locator('.fl-rows');
  await expect(rows).toContainText(/\d+% cancel/u);
  await expect(rows).not.toContainText('risk');
  await expect(
    page.locator('.fl-block', { has: rows }).locator('.fl-fact', { hasText: 'FAA at MCI' }),
  ).toHaveText(/Ground stop now/);
});

/** Every number the route's grid shows, and the one pressed. */
async function gridNumbers(page: Page): Promise<{ all: string[]; pressed: string[] }> {
  const cells = page.getByTestId('flights-grid').locator('button.fl-cell');
  return {
    all: await cells.allInnerTexts(),
    pressed: await page
      .getByTestId('flights-grid')
      .locator('button.fl-cell[aria-pressed="true"]')
      .allInnerTexts(),
  };
}

const lowestOf = (texts: readonly string[]): number =>
  Math.min(...texts.map((text) => (text.startsWith('Under') ? 0 : Number.parseInt(text, 10))));

test('names the lowest time even a point under the rest, and says the same only for one number', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  const route = async (mciRows: (number | null)[][]): Promise<void> => {
    await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000), mciRows });
    await page.goto('/?mode=flights&route=MCI-LAX');
    await expect(page.getByTestId('flights-grid').locator('button.fl-cell').first()).toBeVisible({
      timeout: 60_000,
    });
  };
  const best = page.getByTestId('flights-best');
  // 2% at MCI today and Wednesday, 1% tomorrow: tomorrow's cells a point under (LR-F14.2).
  await route([
    [20, 20, 20, 20, 20],
    [10, 10, 10, 10, 10],
    [20, 20, 20, 20, 20],
  ]);
  await expect(best).toContainText('Chance of a cancel tomorrow');
  await expect(best).toContainText('It is the safest time to fly.');
  let shown = await gridNumbers(page);
  expect(new Set(shown.all).size).toBeGreaterThan(1);
  expect(shown.pressed).toHaveLength(1);
  expect(lowestOf(shown.pressed)).toBe(lowestOf(shown.all));
  // Never "same" while two cells show different numbers.
  await expect(best).not.toContainText('same');
  // Today and tomorrow equal and lowest: the earliest, today.
  await route([
    [10, 10, 10, 10, 10],
    [10, 10, 10, 10, 10],
    [20, 20, 20, 20, 20],
  ]);
  await expect(best).toContainText('Chance of a cancel today');
  await expect(best).not.toContainText('same');
  shown = await gridNumbers(page);
  expect(lowestOf(shown.pressed)).toBe(lowestOf(shown.all));
  // Every cell the same: the line says so, with the number.
  await route([
    [10, 10, 10, 10, 10],
    [10, 10, 10, 10, 10],
    [10, 10, 10, 10, 10],
  ]);
  shown = await gridNumbers(page);
  expect(new Set(shown.all).size).toBe(1);
  await expect(best).toContainText(`Every time shows the same chance: ${shown.all[0] ?? ''}.`);
  await expect(best).not.toContainText('safest');
  // Raw chances a point apart that all show 5% (47 and 52 per mille with LAX's 1%): one level,
  // one color, one rank, so the same line, never a "safest" pick among them (LR-F15.1).
  await route([
    [42, 42, 42, 42, 42],
    [37, 37, 37, 37, 37],
    [42, 42, 42, 42, 42],
  ]);
  shown = await gridNumbers(page);
  expect(new Set(shown.all)).toEqual(new Set(['5%']));
  await expect(best).toContainText('Every time shows the same chance: 5%.');
  await expect(best).not.toContainText('safest');
  const cells = page.getByTestId('flights-grid').locator('button.fl-cell');
  const levels = await cells.evaluateAll((all) =>
    all.map((cell) => cell.getAttribute('data-level')),
  );
  expect(new Set(levels)).toEqual(new Set(['delay']));
  // Each cell says its level in words too, never by its color alone (LR-F15.2).
  for (const name of await cells.evaluateAll((all) => all.map((c) => c.getAttribute('aria-label'))))
    expect(name).toMatch(/: 5% chance of a cancel, some risk$/);
});

test('never names a time a live ground stop holds as the safest, and points to the FAA when it holds them all', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  const rows: (number | null)[][] = [
    [20, 20, 20, 20, 20],
    [510, 510, 510, 510, 510],
    [610, 610, 610, 610, 610],
  ];
  const best = page.getByTestId('flights-best');
  const stop = { program: 0, minutes: null, until: null, why: 1 };
  // A live stop at MCI with no end: today's 2% is held, so tomorrow is named, at its own number.
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciRows: rows,
    programs: [stop],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect(best).toContainText('Chance of a cancel tomorrow', { timeout: 60_000 });
  await expect(best).not.toContainText('today');
  const heldRows = await factRows(best);
  expect(heldRows).toContain('FAA at MCI | Ground stop now');
  // Why today is not named (LR-F15.3a).
  expect(heldRows).toContain('Today | Held by the FAA ground stop at MCI');
  // The cell pressed is tomorrow's, never one inside the stop.
  const pressed = page.getByTestId('flights-grid').locator('button.fl-cell[aria-pressed="true"]');
  await expect(pressed).toHaveAttribute('aria-label', /Tomorrow/);
  // A stop set to end in four days holds every time: the line points to the FAA, with no number.
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciRows: rows,
    programs: [{ ...stop, until: '2026-01-09T00:00:00Z' }],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect(best).toContainText(
    'The FAA has a ground stop at MCI now. Check back when it ends.',
    { timeout: 60_000 },
  );
  await expect(best.locator('.fl-hero-number')).toHaveCount(0);
  await expect(best).not.toContainText('safest');
  // An FAA read past its 30 minutes holds nothing, and says nothing as now.
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    programsAt: new Date(NOW.getTime() - 40 * 60_000),
    mciRows: rows,
    programs: [stop],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect(best).toContainText('Chance of a cancel today', { timeout: 60_000 });
  await expect(best).not.toContainText('Ground stop now');
  // Its age, as the airport panel gives it (LR-F15.3b).
  expect(await factRows(best)).toContain('FAA status | From 40 min ago');
  await expect(best).not.toContainText('Held by');
});

test('never says a stop past the end the FAA gave it as in place now, on any panel', async ({
  page,
}) => {
  // Read 5 minutes ago with a stop set to end 4 minutes ago (7:56 am in Kansas City): the read is
  // live, the stop's stated end has passed (TRAV-R10-B3).
  await page.clock.setFixedTime(NOW);
  const until = new Date(NOW.getTime() - 4 * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciRows: [
      [20, 20, 20, 20, 20],
      [20, 20, 20, 20, 20],
      [20, 20, 20, 20, 20],
    ],
    programs: [{ program: 0, minutes: null, until, why: 1 }],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const best = page.getByTestId('flights-best');
  await expect
    .poll(() => factRows(best), { timeout: 60_000 })
    .toContain('FAA at MCI | Ground stop was set to end at 7:56 am');
  await expect(best).not.toContainText(/ now\b/);
  await page.goto('/?mode=flights&airport=MCI');
  const panel = page.getByTestId('flights-answer');
  await expect(page.getByTestId('flights-faa')).toContainText(
    'Ground stop, set to end at 7:56 am',
    {
      timeout: 60_000,
    },
  );
  expect(await factRows(panel)).toContain('FAA | Ground stop was set to end at 7:56 am');
  await expect(panel).not.toContainText(/ now\b/);
});

test('says a hold past its stated end the ended way on every line, and presses the tie’s own time', async ({
  page,
}) => {
  // 5:30 pm in Kansas City: today's only time left is the evening, which began at 5 pm, inside a
  // stop set to end at 5:20 pm; the read is 5 minutes old, so live (TRAV-R11-B1, B2).
  const now = new Date('2026-01-05T23:30:00Z');
  await page.clock.setFixedTime(now);
  const rows: (number | null)[][] = [
    [10, 10, 10, 10, 10],
    [300, 300, 300, 300, 300],
    [300, 300, 300, 300, 300],
  ];
  const best = page.getByTestId('flights-best');
  const pressed = page.getByTestId('flights-grid').locator('button.fl-cell[aria-pressed="true"]');
  const until = '2026-01-05T23:20:00Z';
  await serveFlights(page, {
    generatedAt: new Date(now.getTime() - 5 * 60_000),
    mciRows: rows,
    programs: [{ program: 0, minutes: null, until, why: 1 }],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect
    .poll(() => factRows(best), { timeout: 60_000 })
    .toContain('FAA at MCI | Ground stop was set to end at 5:20 pm');
  expect(await factRows(best)).toContain('Today | Not named until the next FAA update');
  const tie =
    /Every time shows the same chance: (\d+)%\. It leaves out times before the FAA hold was set to end\./;
  await expect(best).toContainText(tie);
  for (const said of ['Held by', 'with an FAA hold', 'in place', ' now'])
    await expect(best).not.toContainText(said);
  // The time pressed is the tie's own, the earliest no hold covers, at the headline's number.
  const number = tie.exec((await best.textContent()) ?? '')?.[1];
  await expect(pressed).toHaveAttribute('aria-label', /^Tomorrow, Morning: /);
  await expect(pressed).toHaveText(`${number ?? ''}%`);

  // LAX's ground delay past its end: its clock named, as every other time is Kansas City's (S4).
  await serveFlights(page, {
    generatedAt: new Date(now.getTime() - 5 * 60_000),
    mciRows: rows,
    laxPrograms: [{ program: 1, minutes: 45, until, why: 1 }],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect
    .poll(() => factRows(best), { timeout: 60_000 })
    .toContain('FAA at LAX | Ground delay was set to end at 3:20 pm LAX time');
  expect(await factRows(best)).toContain('Today | Not named until the next FAA update');
  await expect(best).toContainText(/It leaves out times before the FAA hold was set to end\./);
  await expect(best).not.toContainText('Held by');
  await expect(pressed).toHaveAttribute('aria-label', /^Tomorrow, Morning: /);

  // Both past their ends over the same times: each is named on its own FAA row, and the held
  // cell's name stays short (TRAV-R12-S2, S3, TRAV-R13-S4).
  await serveFlights(page, {
    generatedAt: new Date(now.getTime() - 5 * 60_000),
    mciRows: rows,
    programs: [{ program: 0, minutes: null, until, why: 1 }],
    laxPrograms: [{ program: 1, minutes: 45, until, why: 1 }],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect(best).toContainText(
    /Every time shows the same chance: \d+%\. It leaves out times before the FAA holds were set to end\./,
    { timeout: 60_000 },
  );
  const bothEnded = await factRows(best);
  expect(bothEnded).toContain('FAA at MCI | Ground stop was set to end at 5:20 pm');
  expect(bothEnded).toContain('FAA at LAX | Ground delay was set to end at 3:20 pm LAX time');
  expect(bothEnded).toContain('Today | Not named until the next FAA update');
  await expect(
    page.getByTestId('flights-grid').getByRole('button', { name: /^Today, Evening: / }),
  ).toHaveAccessibleName(
    /^Today, Evening: \d+% chance of a cancel, low risk, not named for FAA holds$/,
  );

  // A stop with no end, in force: today's 1% is held, and the time pressed is still the tie's own.
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciRows: rows,
    programs: [{ program: 0, minutes: null, until: null, why: 1 }],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const held = /Every time shows the same chance: (\d+)%\. It leaves out times with an FAA hold\./;
  await expect(best).toContainText(held, { timeout: 60_000 });
  expect(await factRows(best)).toContain('Today | Held by the FAA ground stop at MCI');
  await expect(pressed).toHaveAttribute('aria-label', /^Tomorrow, Morning: /);
  await expect(pressed).toHaveText(`${held.exec((await best.textContent()) ?? '')?.[1] ?? ''}%`);
  // A held cell says so by name, never as an open time lower than the headline (TRAV-R12-S2).
  const grid = page.getByTestId('flights-grid');
  await expect(grid.getByRole('button', { name: /^Today, Evening: / })).toHaveAccessibleName(
    /^Today, Evening: \d+% chance of a cancel, low risk, held by the FAA ground stop at MCI$/,
  );
  await expect(pressed).not.toHaveAttribute('aria-label', /held/);
});

test('says why a lower cancel chance is passed over, and a level from a long delay in words', async ({
  page,
}) => {
  // This evening shows the lowest cancel chance with a 30% chance of a long delay (Some risk);
  // every other time shows more, with no long delay (Low risk) (TRAV-R11-S1, S2, S3).
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciRows: [
      [30, 30, 30, 20, 30],
      [30, 30, 30, 30, 30],
      [30, 30, 30, 30, 30],
    ],
    mciLate: [
      [0, 0, 0, 300, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const best = page.getByTestId('flights-best');
  await expect(best).toContainText('Chance of a cancel today', { timeout: 60_000 });
  // The time passed over, as a row with its shown numbers (LR-F18.2); the grid shows its level.
  expect((await factRows(best)).filter((row) => row.startsWith('This evening | '))).toEqual([
    expect.stringMatching(/^This evening \| 3% cancel, \d+% delay$/),
  ]);
  const grid = page.getByTestId('flights-grid');
  await expect(grid.getByRole('button', { name: /^Today, Evening: / })).toHaveAccessibleName(
    'Today, Evening: 3% chance of a cancel, some risk of a long delay',
  );
  await expect(grid.getByRole('button', { name: /^Tomorrow, Morning: / })).toHaveAccessibleName(
    /^Tomorrow, Morning: \d+% chance of a cancel, low risk$/,
  );
  await expect(page.getByTestId('flights-late-note')).toHaveText(
    'A time can show more risk than its cancel chance when its chance of a long delay is high.',
  );
  // The airport's own blocks say the level their bars show, in words.
  await page.goto('/?mode=flights&airport=MCI');
  const evening = page.locator('ul.sr-only li', { hasText: /^Evening/ });
  await expect(evening).toHaveText(
    /^Evening, 5 to 9 pm\. Cancel: 2%, low risk\. 45\+ min late: 30%, some risk\.$/,
    { timeout: 60_000 },
  );
});

test('at the 25% late line, names the Low risk time and says the lower cancel chance passed over', async ({
  page,
}) => {
  // Today's evening shows 4% with 24% late (Low risk); tomorrow morning 3% with 25% late (Some
  // risk); every other time 9% (Some risk). With LAX's 1% cancel added and its 6% late under
  // MCI's, MCI's 30, 240 and 20, 250 per mille show as 4%, 24% and 3%, 25% (LR-F16.1, LR-F16.2,
  // TRAV-R12-B1).
  await page.clock.setFixedTime(NOW);
  const cancel = [
    [80, 80, 80, 30, 80],
    [80, 20, 80, 80, 80],
    [80, 80, 80, 80, 80],
  ];
  const late = (today: number, tomorrow: number): number[][] => [
    [60, 60, 60, today, 60],
    [60, tomorrow, 60, 60, 60],
    [60, 60, 60, 60, 60],
  ];
  const best = page.getByTestId('flights-best');
  const grid = page.getByTestId('flights-grid');
  const pressed = grid.locator('button.fl-cell[aria-pressed="true"]');
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciRows: cancel,
    mciLate: late(240, 250),
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect(best.locator('.fl-hero-meaning')).toHaveText(
    '4% Chance of a cancel today, 5 to 9 pm. It is the safest time to fly.',
    { timeout: 60_000 },
  );
  const passedRows = await factRows(best);
  expect(passedRows).toContain('45+ min late | 24%');
  expect(passedRows).toContain('Tomorrow morning | 3% cancel, 25% delay');
  await expect(pressed).toHaveAccessibleName('Today, Evening: 4% chance of a cancel, low risk');
  await expect(grid.getByRole('button', { name: /^Tomorrow, Morning: / })).toHaveAccessibleName(
    'Tomorrow, Morning: 3% chance of a cancel, some risk of a long delay',
  );
  // The other way round: 3% with 24% late is the Low risk time, and nothing is passed over.
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciRows: cancel,
    mciLate: late(250, 240),
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect(best.locator('.fl-hero-meaning')).toHaveText(
    '3% Chance of a cancel tomorrow, 9 am to noon. It is the safest time to fly.',
    { timeout: 60_000 },
  );
  const pickRows = await factRows(best);
  expect(pickRows).toContain('45+ min late | 24%');
  expect(pickRows.filter((row) => row.includes(' cancel, '))).toEqual([]);
});

test('opens a flight from a Best time row with the focus in it, and Escape gives the row back', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const grid = page.getByTestId('flights-grid');
  // A cell other than the one pressed at first, picked from the keyboard.
  const evening = grid.getByRole('button', { name: /^Tomorrow, Evening: / });
  await expect(evening).toBeVisible({ timeout: 60_000 });
  await evening.focus();
  await page.keyboard.press('Enter');
  await expect(evening).toHaveAttribute('aria-pressed', 'true');
  const row = page.locator('.mode-ui .detail .fl-row-button').first();
  const name = (await row.textContent()) ?? '';
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/flight=/);
  // The flight panel has the focus, as after a search pick, never the page itself (TRAV-R12-S1).
  await expect(page.locator('.mode-ui .detail')).toBeFocused();
  // Escape goes back to the route, its cell still picked, and gives the keyboard its row again.
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/route=MCI-LAX/);
  await expect(grid.getByRole('button', { name: /^Tomorrow, Evening: / })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const back = page.locator('.mode-ui .detail .fl-row-button').first();
  await expect(back).toBeFocused();
  await expect(back).toHaveText(name);
  // Escape again closes the route, as any panel.
  await page.keyboard.press('Escape');
  await expect(page.locator('.mode-ui .detail')).toHaveCount(0);
});

test('comes back to the route a flight was tapped open from, by Close and by Back alike', async ({
  page,
  isMobile,
}) => {
  // A tap, as a phone screen reader taps too: the row gets the focus back, and the cell picked
  // stays picked by Close and by Back, with Close and Back one step (TRAV-R13-S1, S2).
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  // The route opened in the page, from the search, so every step below is one page's history.
  await page.goto('/?mode=flights');
  const field = page.getByRole('combobox', { name: 'Search an airport, flight or route' });
  await expect(field).toBeVisible({ timeout: 60_000 });
  await field.fill('MCI to LAX');
  await page.getByRole('option', { name: /MCI to LAX/ }).click();
  await expect(page).toHaveURL(/route=MCI-LAX/);
  const grid = page.getByTestId('flights-grid');
  const evening = grid.getByRole('button', { name: /^Tomorrow, Evening: / });
  await expect(evening).toBeVisible({ timeout: 60_000 });
  await evening.click();
  await expect(evening).toHaveAttribute('aria-pressed', 'true');
  const panel = page.locator('.mode-ui .detail');
  const rows = panel.locator('.fl-row-button');
  const name = (await rows.first().textContent()) ?? '';
  // A row under a phone's sheet edge is tapped as a screen reader taps it, without moving there.
  const openRow = async (): Promise<void> => {
    if (isMobile) await rows.first().dispatchEvent('click');
    else await rows.first().click();
    await expect(page).toHaveURL(/flight=/);
  };
  const pickedIsKept = async (): Promise<void> => {
    // A phone's sheet glides away before the panel closes.
    await expect(page).toHaveURL(/route=MCI-LAX/, { timeout: 30_000 });
    await expect(page).not.toHaveURL(/flight=/);
    await expect(grid.getByRole('button', { name: /^Tomorrow, Evening: / })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(rows.first()).toBeFocused();
    await expect(rows.first()).toHaveText(name);
  };
  // Close, tapped.
  await openRow();
  await panel.getByRole('button', { name: 'Close' }).click();
  await pickedIsKept();
  // Back after Close leaves the route, never opening the flight again.
  await page.goBack();
  await expect(page).not.toHaveURL(/route=|flight=/);
  await expect(panel).toHaveCount(0);
  // Forward to the route keeps its cell; Back from the flight, as a phone's back gesture.
  await page.goForward();
  await pickedIsKept();
  await openRow();
  await page.goBack();
  await pickedIsKept();
  // Forward to the flight again: its Close still comes back to the route's own entry.
  await page.goForward();
  await expect(page).toHaveURL(/flight=/);
  await panel.getByRole('button', { name: 'Close' }).click();
  await pickedIsKept();
  await page.goBack();
  await expect(page).not.toHaveURL(/route=|flight=/);
});

test('leaves the keyboard with someone typing when a route’s rows come in late', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const rows = page.locator('.mode-ui .detail .fl-row-button');
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  await rows.first().press('Enter');
  await expect(page).toHaveURL(/flight=/);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/data/flights/routes/mci.json', async (route) => {
    await held;
    await route.fallback();
  });
  await page.reload();
  await expect(page.locator('.fl-updated')).toBeVisible({ timeout: 60_000 });
  await page.goBack();
  await expect(page).toHaveURL(/route=MCI-LAX/);
  const field = page.locator('.fl-head .search-input');
  await field.pressSequentially('den');
  release();
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.type('ver');
  await expect(field).toHaveValue('denver');
  await expect(field).toBeFocused();
});

test('names every FAA hold at both ends, on the lines, the answer and a held cell', async ({
  page,
}) => {
  // A live stop and a live 60-minute delay at MCI, and a live delay at LAX (TRAV-R13-S3, S4).
  await page.clock.setFixedTime(NOW);
  const until = '2026-01-09T00:00:00Z';
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    programs: [
      { program: 0, minutes: null, until: null, why: 1 },
      { program: 1, minutes: 60, until: null, why: 1 },
    ],
    laxPrograms: [{ program: 1, minutes: 45, until: null, why: 1 }],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  const best = page.getByTestId('flights-best');
  await expect
    .poll(() => factRows(best), { timeout: 60_000 })
    .toEqual(
      expect.arrayContaining([
        'FAA at MCI | Ground stop now',
        'FAA at MCI | Ground delay now',
        'FAA at LAX | Ground delay now',
        'Today | Held by FAA holds',
      ]),
    );
  // A held cell's name is short: the lines name each hold.
  await expect(
    page.getByTestId('flights-grid').getByRole('button', { name: /^Today, Evening: / }),
  ).toHaveAccessibleName(/^Today, Evening: \d+% chance of a cancel, [a-z ]+, held by FAA holds$/);
  // Set to end in four days, they hold every time: the answer points to the FAA, and the rows
  // under it name each hold (TRAV-R13-S3).
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    programs: [
      { program: 0, minutes: null, until, why: 1 },
      { program: 1, minutes: 60, until, why: 1 },
    ],
    laxPrograms: [{ program: 1, minutes: 45, until, why: 1 }],
  });
  await page.goto('/?mode=flights&route=MCI-LAX');
  await expect(best).toContainText('FAA holds cover every time now. Check back when they end.', {
    timeout: 60_000,
  });
  expect(await factRows(best)).toEqual([
    'FAA at MCI | Ground stop now',
    'FAA at MCI | Ground delay now',
    'FAA at LAX | Ground delay now',
  ]);
  await expect(best.locator('.fl-hero-number')).toHaveCount(0);
});

test('says a live FAA ground stop under a flight with no forecast for its day', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  const none = [null, null, null, null, null];
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciRows: [none, none, none],
    programs: [{ program: 0, minutes: null, until: null, why: 1 }],
  });
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const flight = page.getByTestId('flights-answer');
  await expect(flight).toContainText('No forecast chance for this day yet.', { timeout: 60_000 });
  expect(await factRows(flight)).toContain('FAA at MCI | Ground stop now');
  // With no number above it, the fact alone: no "this chance" that points at nothing.
  await expect(flight).not.toContainText('this chance');
});

test('gives a keyboard its focus back when a panel closes, never to the page itself', async ({
  page,
}) => {
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  // A link's panel: nothing on the page opened it, so the focus goes to the search field.
  await page.goto('/?mode=flights&airport=MCI');
  const close = page.locator('.mode-ui .detail').getByRole('button', { name: 'Close' });
  await expect(close).toBeVisible({ timeout: 60_000 });
  await close.focus();
  await page.keyboard.press('Enter');
  const field = page.getByRole('combobox', { name: 'Search an airport, flight or route' });
  await expect(field).toBeFocused(REDRAW);
  // Opened from the search field: back to it.
  await field.fill('MCI');
  await expect(page.getByRole('option').first()).toBeVisible();
  await field.press('Enter');
  await expect(page.locator('.mode-ui .detail')).toBeFocused(REDRAW);
  await close.focus();
  await page.keyboard.press('Enter');
  await expect(field).toBeFocused(REDRAW);
  // Escape inside an open panel closes it, as in Schools, and the focus goes back the same way.
  await field.fill('MCI');
  await expect(page.getByRole('option').first()).toBeVisible();
  await field.press('Enter');
  await expect(page.locator('.mode-ui .detail')).toBeFocused(REDRAW);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(page.locator('.mode-ui .detail')).toHaveCount(0, REDRAW);
  expect(new URL(page.url()).searchParams.get('airport')).toBeNull();
  await expect(field).toBeFocused(REDRAW);
  // The menu, opened from the keyboard, takes the focus, so its items come next in Tab order, and
  // Escape gives its button the focus back, as Schools' menu does (TRAV-R8-S1, S2).
  const menuButton = page.getByRole('button', { name: 'Flights menu' });
  await menuButton.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.fl-menu')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Past storms' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(page.locator('.fl-menu')).toHaveCount(0);
  await expect(menuButton).toBeFocused();
  // A press anywhere else closes it, as in Schools.
  await page.keyboard.press('Enter');
  await expect(page.locator('.fl-menu')).toBeVisible();
  await field.focus();
  await expect(page.locator('.fl-menu')).toHaveCount(0);
  // Each of its items opens a panel that takes the focus, as a pick in the search does.
  for (const item of ['Past storms', 'My trips']) {
    await menuButton.focus();
    await page.keyboard.press('Enter');
    await page.locator('.fl-menu').getByRole('button', { name: item }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.mode-ui .detail')).toBeFocused(REDRAW);
  }
});

test('tells a screen reader once that a search found nothing, and never that a minute has passed', async ({
  page,
}) => {
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  await page.goto('/?mode=flights');
  const line = page.locator('.fl-updated');
  await expect(line).toHaveText('Updated 5 min ago', { timeout: 60_000 });
  expect(
    await line.evaluate((node) => node.closest('[role="status"], [role="alert"], [aria-live]')),
  ).toBeNull();
  const none = 'No airport, flight or route found';
  const said = page.locator('.mode-ui [role="status"]').filter({ hasText: none });
  await expect(said).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Search an airport, flight or route' }).fill('zzzz');
  await expect(page.locator('.fl-results-none')).toHaveText(none);
  await expect(said).toHaveCount(1);
});

test('titles an FAA read past its limit without "now", at the airport and the flight', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    programsAt: new Date(NOW.getTime() - 45 * 60_000),
    programs: [{ program: 0, minutes: null, until: null, why: 1 }],
  });
  await page.goto('/?mode=flights&airport=MCI');
  const faa = page.getByTestId('flights-faa');
  await expect(faa).toContainText('FAA status from 45 min ago', { timeout: 60_000 });
  await expect(faa.locator('.fl-card-title')).toHaveText('FAA');
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const ends = page.getByTestId('flights-end');
  await expect(ends.first()).toContainText('FAA status from 45 min ago', { timeout: 60_000 });
  for (const title of await ends.locator('.fl-card-title').allInnerTexts())
    expect(title).not.toContain('now');
  // Nor any line under it on a later day: the flight's tomorrow, and the airport's Tomorrow tab.
  const noNow = (texts: string[]): void => {
    for (const text of texts) expect(text).not.toMatch(/\bnow\b/);
  };
  await page.goto('/?mode=flights&flight=WN1234-MCI&day=1');
  await expect(ends.first()).toContainText('FAA status from our last read', { timeout: 60_000 });
  noNow(await ends.allInnerTexts());
  await page.goto('/?mode=flights&airport=MCI');
  await page.getByRole('group', { name: 'Day' }).getByRole('button', { name: 'Tomorrow' }).click();
  await expect(faa).toContainText('FAA status from our last read', { timeout: 30_000 });
  noNow(await faa.allInnerTexts());
  // A fresh read keeps "now".
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    programs: [{ program: 0, minutes: null, until: null, why: 1 }],
  });
  await page.goto('/?mode=flights&airport=MCI');
  // Said once: the row under the answer says "FAA now", so the card under it is the FAA's.
  await expect
    .poll(() => factRows(page.getByTestId('flights-answer')), { timeout: 60_000 })
    .toContain('FAA now | Ground stop');
  await expect(page.getByTestId('flights-faa').locator('.fl-card-title')).toHaveText('FAA');
  // Where no row says it (tomorrow's tab), the card keeps "now" itself.
  await page.getByRole('group', { name: 'Day' }).getByRole('button', { name: 'Tomorrow' }).click();
  await expect(page.getByTestId('flights-faa').locator('.fl-card-title')).toHaveText('FAA now', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('flights-faa')).toContainText(
    'The FAA only says what is going on right now.',
  );
});

test('says an airport closed by two FAA notices once, and its FAA card is never left empty', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  // Two closures of one airport, as the live file held HNL on Nov 30 2026 (SYNTHETIC here).
  const closed = { program: 4, minutes: null, until: null, why: 0 };
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    programs: [closed, { ...closed }],
  });
  await page.goto('/?mode=flights&airport=MCI');
  const rows = (): Promise<string[]> => factRows(page.getByTestId('flights-answer'));
  await expect.poll(rows, { timeout: 60_000 }).toContain('FAA now | Airport closed');
  expect((await rows()).filter((each) => each.startsWith('FAA'))).toEqual([
    'FAA now | Airport closed',
  ]);
  // The card has no cause to give, so it names the program, once, with its age.
  const faa = page.getByTestId('flights-faa');
  await expect(faa.locator('.fl-text')).toHaveText(['Airport closed']);
  await expect(faa).toContainText('Updated 5 min ago');
  // The flight's card at MCI says it once too.
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const end = page.getByTestId('flights-end').first();
  await expect(end.locator('.fl-text')).toHaveText(['Airport closed'], { timeout: 60_000 });
});

test('offers the regional flight for a ticket number it runs under, never says it does not fly', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000), regional: true });
  await page.goto('/?mode=flights&flight=DL5489-MCI');
  const offer = page.getByTestId('flights-regional');
  await expect(offer).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.mode-ui .detail')).toContainText(
    'SkyWest flies OO 5489 from MCI to LAX at 8:20 pm for bigger airlines. Is this your flight?',
  );
  await expect(page.locator('.mode-ui .detail')).not.toContainText('does not usually fly');
  await offer.click();
  await expect(page).toHaveURL(/flight=OO5489-MCI/);
  await expect(page.getByTestId('flights-card')).toContainText('8:20 pm');
  // A number with no flight at all: said as not found, with where regional ones are listed.
  await page.goto('/?mode=flights&flight=DL4321-MCI');
  await expect(page.locator('.mode-ui .detail')).toContainText(
    'We could not find DL 4321 from MCI in the flights that usually fly.',
    { timeout: 60_000 },
  );
});

/** Jumps the map to `center` at `zoom`, and gives the tags its overlay shows once it rests. */
async function tagsAt(page: Page, center: [number, number], zoom: number): Promise<string[]> {
  await page.evaluate(
    async ([at, z]) => {
      const map = (window as unknown as { snowlightMap?: TestMap }).snowlightMap;
      if (map === undefined) return;
      map.jumpTo({ center: at, zoom: z });
      await new Promise<void>((resolve) => {
        map.once('idle', () => {
          // Told in a turn of its own, after the page's work (docs/checks.md).
          setTimeout(resolve);
        });
      });
    },
    [center, zoom] as const,
  );
  return (await shownTags(page)).map(([code]) => code);
}

test('draws airport code tags: the one in trouble wins a crowded spot', async ({ page }) => {
  // Midway at high risk beside a calm O'Hare: Midway's tag shows, O'Hare's gives way.
  await serveFlights(page, {
    generatedAt: new Date(Date.now() - 5 * 60_000),
    extra: [['MDW', 'America/Chicago', 300]],
  });
  await page.goto('/?mode=flights');
  await expect(
    page.getByRole('list', { name: 'Chance of cancels and long delays today' }),
  ).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => tagsAt(page, [-88, 41.9], 4), { timeout: 30_000 }).toContain('MDW');
  expect(await tagsAt(page, [-88, 41.9], 4)).not.toContain('ORD');
  // Zooming in brings in smaller airports, still with no overlaps.
  const national = await tagsAt(page, [-96, 38], 3);
  const closer = await tagsAt(page, [-88, 41.9], 7);
  expect(national.length).toBeGreaterThan(5);
  expect(closer).toContain('ORD');
  expect(new Set(closer).size).toBe(closer.length);
  // No two tags drawn meet: their boxes as drawn.
  const { boxes } = await tagsAndNames(page);
  expect(boxes.length).toBe(closer.length);
  for (const [i, [, x0, y0, x1, y1]] of boxes.entries())
    for (const [, a0, b0, a1, b1] of boxes.slice(i + 1))
      expect(x0 < a1 && a0 < x1 && y0 < b1 && b0 < y1).toBe(false);
});

test('draws airport code tags: of two at the same risk, the busier one', async ({ page }) => {
  // On a fresh file, read in a page of its own, so the tags are at their level, not gray: the
  // busier one then wins for its departures, not for an old file's gray.
  await serveFlights(page, {
    generatedAt: new Date(Date.now() - 5 * 60_000),
    extra: [
      ['MDW', 'America/Chicago', 300],
      ['ORD', 'America/Chicago', 300],
    ],
  });
  await page.goto('/?mode=flights');
  const legend = page.locator('.flights-legend');
  await expect(legend).toBeVisible({ timeout: 60_000 });
  await expect(legend).not.toHaveClass(/is-old/);
  await expect(page.locator('.fl-updated')).not.toHaveClass(/is-old/);
  const looks = async (): Promise<Record<string, string>> =>
    Object.fromEntries(await shownTags(page));
  await tagsAt(page, [-88, 41.9], 7);
  await expect.poll(looks, { timeout: 30_000 }).toMatchObject({ ORD: 'cancel', MDW: 'cancel' });
  for (const zoom of [2, 3, 4]) {
    await expect.poll(() => tagsAt(page, [-88, 41.9], zoom), { timeout: 30_000 }).toContain('ORD');
    expect((await looks()).ORD).toBe('cancel');
    // Midway, as much at risk but less busy, gives the crowded spot up.
    expect(await tagsAt(page, [-88, 41.9], zoom)).not.toContain('MDW');
  }
});

test('builds no WebGL program at start that Schools does not', async ({ page }) => {
  // Each program a mode's layers add costs a phone's graphics a long frame at start (LR-F13):
  // Flights draws its airports on a 2D canvas over the map instead.
  await page.addInitScript(() => {
    const counted = window as unknown as { programs: number };
    counted.programs = 0;
    for (const gl of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      const original = Object.getOwnPropertyDescriptor(gl, 'linkProgram')?.value as (
        this: WebGLRenderingContext,
        program: WebGLProgram,
      ) => void;
      gl.linkProgram = function (this: WebGLRenderingContext, program: WebGLProgram) {
        counted.programs += 1;
        original.call(this, program);
      };
    }
  });
  const programs = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { programs: number }).programs);
  // The count once the map has built its programs: above none, and the same over 2 seconds of
  // reads a second apart, however long a loaded machine takes to get there.
  const settled = async (): Promise<number> => {
    const seen: number[] = [];
    await expect
      .poll(
        async () => {
          seen.push(await programs());
          const [first = 0, ...rest] = seen.slice(-3);
          return rest.length === 2 && first > 0 && rest.every((count) => count === first);
        },
        { timeout: 30_000, intervals: [1_000] },
      )
      .toBe(true);
    return seen.at(-1) ?? 0;
  };
  await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
  await page.goto('/');
  await expect(page.locator('.stage > .legend')).toBeVisible({ timeout: 60_000 });
  const schools = await settled();
  await page.goto('/?mode=flights');
  await expect(page.locator('.flights-legend')).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(async () => (await shownTags(page)).length, { timeout: 30_000 })
    .toBeGreaterThan(0);
  expect(await settled()).toBeLessThanOrEqual(schools);
});

// The airport panel's look (flights-panel-look): the times left, tied tops named, one quiet row
// for the times already over, the delay row's own times, the FAA in the card's words.

/** The scene of the JFK picture: 10:30 am, its cancels the usual rate, a forecast afternoon delay. */
const TEN_THIRTY = new Date('2026-01-05T16:30:00Z');
const usualCancels = {
  dep_canc: [ROW(3), [4, 4, 10, 10, 10], ROW(3)],
  dep_late: [[60, 60, 210, 60, 60], [60, 60, 60, 60, 90], ROW(60)],
  usual: CANCEL_USUAL,
};

for (const width of [360, 390]) {
  test(`names the times a top value is for, and says the times over once, at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.clock.setFixedTime(TEN_THIRTY);
    await serveFlights(page, {
      generatedAt: new Date(TEN_THIRTY.getTime() - 5 * 60_000),
      over: { MCI: usualCancels },
    });
    await page.goto('/?mode=flights&airport=MCI');
    const answer = page.getByTestId('flights-answer');
    // Every time left shows <1%: no time named, the usual rate said as itself.
    await expect(answer.locator('.fl-hero-meaning')).toHaveText(
      'under 1 percent Usual chance of a cancel for the rest of today',
      { timeout: 60_000 },
    );
    // Drawn as the owner asked, "<1%"; said to a screen reader in words (LEAD RULING 2).
    await expect(answer.locator('.fl-hero-number')).toHaveText('<1%');
    await expect(answer.locator('.fl-hero-meaning .sr-only')).toHaveText('under 1 percent');
    await expect(answer.getByTestId('flights-usual')).toHaveText(usualSaid('The cancel chance is'));
    // The note sits right under the headline, before the rows.
    const order = await answer.evaluate((node) =>
      [...node.children].map((child) => child.className.split(' ')[0] ?? ''),
    );
    expect(order.indexOf('fl-note')).toBe(order.indexOf('fl-hero-meaning') + 1);
    // The delay row's top is the afternoon's alone: named, in the cells' own words.
    await expect.poll(() => factRows(answer), REDRAW).toContain('45+ min late | 21%, noon to 5 pm');
    expect(await rowLines(answer)).toEqual([]);
    // The early time is over: one quiet first row, never a value, and first for a screen reader.
    const over = page.getByTestId('flights-over');
    await expect(over).toHaveText('Already over5 to 9 am');
    await expect(over).not.toHaveClass(/fl-value/);
    expect(await over.evaluate((node) => node.getBoundingClientRect().height)).toBeLessThanOrEqual(
      24,
    );
    await expect(page.getByTestId('flights-blocks')).toContainText('Rest of today');
    const items = page.locator('.mode-ui .detail ul.sr-only li');
    await expect(items).toHaveCount(5);
    await expect(items.first()).toHaveText('Already over: 5 to 9 am.');
    await expect(items.nth(1)).toContainText('Morning, 9 am to noon.');
    const panel = page.locator('.mode-ui .detail');
    await expect(panel).not.toContainText(/\bOver\b/u);
    // A day ahead: three times tied at the top, said as one span; the delay's own top time.
    await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
    await expect(answer.locator('.fl-hero-meaning')).toHaveText(
      '1% Usual chance of a cancel on a Tuesday, noon to 5 am',
    );
    await expect.poll(() => factRows(answer), REDRAW).toContain('45+ min late | 9%, 9 pm to 5 am');
    await expect(page.getByTestId('flights-over')).toHaveCount(0);
    await expect(page.getByTestId('flights-blocks')).toContainText('Time of day');
    expect(await rowLines(answer)).toEqual([]);
  });

  test(`says a forecast top time with the FAA in the card's words, at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.clock.setFixedTime(NOW);
    await serveFlights(page, {
      generatedAt: new Date(NOW.getTime() - 5 * 60_000),
      programs: [{ program: 1, minutes: 75, until: null, why: 1 }],
      over: {
        MCI: {
          dep_canc: [[20, 40, 310, 90, 20], ROW(20), ROW(20)],
          dep_late: [[60, 100, 520, 300, 60], ROW(60), ROW(60)],
        },
      },
    });
    await page.goto('/?mode=flights&airport=MCI');
    const answer = page.getByTestId('flights-answer');
    await expect(answer.locator('.fl-hero-meaning')).toHaveText(
      '31% Chance of a cancel today, noon to 5 pm',
      { timeout: 60_000 },
    );
    // The delay's top is the headline's own time: not said again.
    await expect
      .poll(() => factRows(answer))
      .toEqual([
        'Why | Snow in the forecast',
        'FAA now | Ground delay, about 75 min',
        '45+ min late | 52%',
      ]);
    expect(await rowLines(answer)).toEqual([]);
    // Two chances in the rows (the cancel and the 45+ min late): the note says both.
    await expect(answer.getByTestId('flights-faa-note')).toHaveText(
      'These chances do not count what the FAA says.',
    );
    await expect(answer.getByTestId('flights-usual')).toHaveCount(0);
    // The FAA card keeps its title, its cause and its age, and does not say the program's length
    // again; its cause names the program, so no line is left with no subject.
    const faa = page.getByTestId('flights-faa');
    await expect(faa.locator('.fl-small').first()).toHaveText('Ground delay because of weather.');
    await expect(faa).toContainText('Updated 5 min ago');
    await expect(faa).not.toContainText('about 75 min');
    await expect(faa.locator('.fl-text')).toHaveCount(0);
    // 8 am: nothing over yet, so no quiet row, and the whole day's times.
    await expect(page.getByTestId('flights-over')).toHaveCount(0);
    await expect(page.getByTestId('flights-blocks')).toContainText('Time of day');
    // Square-ended bars, never under 10 px: no bar reads as a dot (LR-F18).
    const bars = await page
      .getByTestId('flights-blocks')
      .locator('.fl-bar span')
      .evaluateAll((all) =>
        all.map((fill) => ({
          width: fill.getBoundingClientRect().width,
          radius: Number.parseFloat(getComputedStyle(fill).borderTopLeftRadius),
        })),
      );
    expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars) {
      expect(bar.width).toBeGreaterThanOrEqual(10);
      expect(bar.radius).toBeLessThanOrEqual(1);
    }
    // A track only with its fill: no empty track beside a value reads as a zero bar.
    await expect(page.getByTestId('flights-blocks').locator('.fl-bar:not(:has(span))')).toHaveCount(
      0,
    );
    // And the lengths follow the values: a bigger value never has a shorter bar.
    const sized = await page
      .getByTestId('flights-blocks')
      .locator('.fl-value:has(.fl-bar)')
      .evaluateAll((all) =>
        all.map((cell) => ({
          value: Number.parseInt(cell.textContent.replace(/\D+/gu, ''), 10),
          width: cell.querySelector('.fl-bar span')?.getBoundingClientRect().width ?? 0,
        })),
      );
    for (const a of sized) {
      for (const b of sized) {
        if (a.value > b.value) expect(a.width).toBeGreaterThanOrEqual(b.width);
      }
    }
    // The rough day chance, a forecast here, as one sentence after the table.
    await expect(page.getByTestId('flights-rough')).toHaveText(
      'Chance that 1 in 10 flights or more get cancelled today: 20%.',
    );
  });
}

test('says the usual note on an old file, with no number and no level', async ({ page }) => {
  await serveFlights(page, {
    generatedAt: new Date(Date.now() - 3 * 3_600_000),
    mciUsual: true,
  });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer).toHaveClass(/is-old/, { timeout: 60_000 });
  await expect(answer.locator('.fl-hero-number')).toHaveCount(0);
  await expect(answer.getByTestId('flights-usual')).toHaveText(usualSaid('Both chances are'));
  await expect(page.getByTestId('flights-blocks').locator('[data-level]')).toHaveCount(0);
  await expect(answer.locator('[data-level]')).toHaveCount(0);
  // Never the rough day chance on an old file, nor a usual one.
  await expect(page.getByTestId('flights-rough')).toHaveCount(0);
});

test('never says a forecast rough day chance on an old file', async ({ page }) => {
  // A forecast rough value (its usual bit off), so only the old file's own rule can hide it.
  await serveFlights(page, {
    generatedAt: new Date(Date.now() - 3 * 3_600_000),
    over: { MCI: { rough: [460, 460, 460], rough_usual: 0 } },
  });
  await page.goto('/?mode=flights&airport=MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer).toHaveClass(/is-old/, { timeout: 60_000 });
  await expect(page.getByTestId('flights-rough')).toHaveCount(0);
  await expect(page.locator('.mode-ui .detail')).not.toContainText(/1 in 10/iu);
});

test('names a rough day chance’s day as its chip does before 5 am', async ({ page }) => {
  // 1 am in Kansas City: the file's first day is still Sunday's (its day starts at 5 am), so its
  // chip says the date, and the rough line says that date too, never "today".
  const ONE_AM = new Date('2026-01-05T07:00:00Z');
  await page.clock.setFixedTime(ONE_AM);
  await serveFlights(page, {
    generatedAt: new Date(ONE_AM.getTime() - 5 * 60_000),
    over: { MCI: { today: '2026-01-04', rough: [460, 80, 80], rough_usual: 0 } },
  });
  await page.goto('/?mode=flights&airport=MCI');
  await page.getByRole('button', { name: 'Sun, Jan 4', exact: true }).click({ timeout: 60_000 });
  await expect(page.getByTestId('flights-rough')).toHaveText(
    'Chance that 1 in 10 flights or more get cancelled on Sun, Jan 4: 46%.',
  );
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByTestId('flights-rough')).toHaveText(
    'Chance that 1 in 10 flights or more get cancelled today: 8%.',
  );
});

test('never says a usual rough day chance', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000), mciUsual: true });
  await page.goto('/?mode=flights&airport=MCI');
  await expect(page.getByTestId('flights-answer').locator('.fl-hero-meaning')).toContainText(
    'Usual chance',
    { timeout: 60_000 },
  );
  await expect(page.getByTestId('flights-rough')).toHaveCount(0);
  await expect(page.locator('.mode-ui .detail')).not.toContainText(/rough|1 in 10/iu);
});

test('puts a flight’s day chips over its answer, and ranks no backup plan on the usual rate', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000), mciUsual: true });
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  const answer = page.getByTestId('flights-answer');
  await expect(answer.getByTestId('flights-usual')).toContainText('at MCI', { timeout: 60_000 });
  const chips = page.getByRole('group', { name: 'Day' });
  const chipsBox = await chips.boundingBox();
  const answerBox = await answer.boundingBox();
  expect(chipsBox !== null && answerBox !== null && chipsBox.y < answerBox.y).toBe(true);
  // Part of the flight's chance is MCI's usual rate: no plan, no on-time number, no verdict.
  const backup = page.getByTestId('backup-plans');
  await expect(backup.getByTestId('backup-usual')).toHaveText(
    'We have no full forecast for this flight, so we cannot say which other flight is safer.',
    { timeout: 30_000 },
  );
  await expect(backup.getByTestId('backup-plan')).toHaveCount(0);
  await expect(backup).not.toContainText(/looks fine|on time|%/u);
  await expect(backup).not.toContainText('best option');
  // Both ends usual: the whole chance is the usual rate.
  await page.unroute('**/data/flights/**');
  await serveFlights(page, {
    generatedAt: new Date(NOW.getTime() - 5 * 60_000),
    mciUsual: true,
    over: { LAX: { usual: [ALL, ALL, ALL, ALL], rough_usual: 7 } },
  });
  await page.goto('/?mode=flights&flight=WN1234-MCI');
  await expect(backup.getByTestId('backup-usual')).toHaveText(
    'We have no full forecast for this flight, so we cannot say which other flight is safer.',
    { timeout: 60_000 },
  );
  await expect(page.locator('.mode-ui .detail')).not.toContainText('looks fine');
});

test('fills the screen with the sheet, with no strip beside it', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await serveFlights(page, { generatedAt: new Date(NOW.getTime() - 5 * 60_000) });
  for (const [width, height] of [
    [373, 812],
    [457, 678],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/?mode=flights&airport=MCI');
    const sheet = page.locator('.mode-ui .detail');
    await expect(sheet).toBeVisible({ timeout: 60_000 });
    const box = await sheet.boundingBox();
    expect(box?.x, `${String(width)} px`).toBe(0);
    expect(box?.width, `${String(width)} px`).toBe(width);
  }
});

// Airports off the continent (src/modes/flights/reach.ts): Hawaii, Alaska, Puerto Rico, the
// Virgin Islands, Guam and American Samoa, each shown on its own land in the room the panel
// leaves, a route to one with both its ends in view, and the map back on the continent, held to
// its own limits, once Flights goes.

/** Where public/flights/airports.json puts each airport: longitude, latitude. */
const PLACES: ReadonlyMap<string, [number, number]> = new Map(
  (
    JSON.parse(
      readFileSync(new URL('../public/flights/airports.json', import.meta.url), 'utf8'),
    ) as { airports: { code: string; lat: number; lon: number }[] }
  ).airports.map(({ code, lat, lon }) => [code, [lon, lat]]),
);

/** The map's own calls the offshore checks need. */
interface ReachMap {
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  getMinZoom(): number;
  getRenderWorldCopies(): boolean;
  getStyle(): { layers: { id: string }[]; sources: Record<string, unknown> };
  getLayer(id: string): unknown;
  project(lonLat: [number, number]): { x: number; y: number };
  queryRenderedFeatures(
    box: [[number, number], [number, number]],
    options: { layers: string[] },
  ): unknown[];
  jumpTo(options: { center: [number, number]; zoom: number }): void;
  on(event: string, listener: () => void): void;
  once(event: string, listener: () => void): void;
  isMoving(): boolean;
}

/** The room the open panel leaves the map (reach.ts panelRoom): beside it, or above the sheet. */
function roomOf(width: number, height: number): { x0: number; y0: number; x1: number; y1: number } {
  return width <= 719
    ? { x0: 40, y0: 150, x1: width - 40, y1: height - Math.round(height * 0.55) }
    : { x0: 520, y0: 100, x1: width - 80, y1: height - 80 };
}

/**
 * Where the map is, once it has come to rest: its view, where each of `codes` is on the screen
 * (in the copy of the world nearest the view), whether the offshore outline is drawn within
 * 60 px of each, and how many of its shapes are drawn in `room` (CSS px), if given.
 */
async function offshoreView(
  page: Page,
  codes: readonly string[],
  room: { x0: number; y0: number; x1: number; y1: number } | null = null,
): Promise<{
  lon: number;
  lat: number;
  zoom: number;
  points: Record<string, { x: number; y: number; coast: boolean }>;
  inRoom: number;
}> {
  await page.waitForFunction(
    () => {
      const map = (window as unknown as { snowlightMap?: ReachMap }).snowlightMap;
      return map !== undefined && !map.isMoving();
    },
    null,
    { timeout: 30_000 },
  );
  const places = codes.map((code) => [code, PLACES.get(code) ?? [0, 0]] as const);
  return page.evaluate(
    async ([ends, box]) => {
      const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
      await new Promise<void>((resolve) => {
        map.once('idle', resolve);
        (map as unknown as { triggerRepaint(): void }).triggerRepaint();
      });
      const center = map.getCenter();
      const points: Record<string, { x: number; y: number; coast: boolean }> = {};
      for (const [code, [lon, lat]] of ends) {
        const near = lon + 360 * Math.round((center.lng - lon) / 360);
        const { x, y } = map.project([near, lat]);
        const coast =
          map.queryRenderedFeatures(
            [
              [x - 60, y - 60],
              [x + 60, y + 60],
            ],
            { layers: ['reach-land-line'] },
          ).length > 0;
        points[code] = { x, y, coast };
      }
      const inRoom =
        box === null
          ? 0
          : map.queryRenderedFeatures(
              [
                [box.x0, box.y0],
                [box.x1, box.y1],
              ],
              { layers: ['reach-land-line'] },
            ).length;
      const seen = { lon: center.lng, lat: center.lat, zoom: map.getZoom(), points, inRoom };
      // Told in a turn of its own, after the page's work (docs/checks.md).
      await new Promise((resolve) => setTimeout(resolve));
      return seen;
    },
    [places, room] as const,
  );
}

/**
 * A hand's drag on the map from one point to another, held still a moment before letting go so
 * the map follows it exactly, with no fling; then the map at rest. A busy machine can lose a
 * stroke: up to `strokes` of them until `moved` says the map has moved. It waits for the map's
 * canvas to show first: until its first complete frame the still stands in for it, and a press
 * there reaches nothing that moves the map.
 */
async function handDrag(
  page: Page,
  [x0, y0]: readonly [number, number],
  [x1, y1]: readonly [number, number],
  moved: (view: { lon: number; lat: number }) => boolean,
  strokes = 3,
): Promise<{ lon: number; lat: number; zoom: number }> {
  await expect(page.locator('.maplibregl-map.is-live')).toHaveCount(1, { timeout: 30_000 });
  let view = await offshoreView(page, []);
  for (let stroke = 0; stroke < strokes && !moved(view); stroke++) {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps: 8 });
    await page.waitForTimeout(300);
    await page.mouse.up();
    view = await offshoreView(page, []);
  }
  return view;
}

/** Whether the map draws the copies of the world either side, and the reach's sources and layers on it. */
function reachState(page: Page): Promise<{ copies: boolean; reach: string[] }> {
  return page.evaluate(() => {
    const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
    const style = map.getStyle();
    return {
      copies: map.getRenderWorldCopies(),
      reach: [...style.layers.map(({ id }) => id), ...Object.keys(style.sources)].filter((id) =>
        id.startsWith('reach-'),
      ),
    };
  });
}

/** The reach's source and its two layers, all on the map once it reaches out. */
const REACHED = ['reach-land', 'reach-land-fill', 'reach-land-line'];

/**
 * Where the airport `code` is on the screen, in the copy of the world nearest the view, with no
 * query of the reach's layers (none may be on the map yet).
 */
function screenPoint(page: Page, code: string): Promise<{ x: number; y: number }> {
  const [lon, lat] = PLACES.get(code) ?? [0, 0];
  return page.evaluate(
    ([at, on]) => {
      const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
      const center = map.getCenter();
      return map.project([at + 360 * Math.round((center.lng - at) / 360), on]);
    },
    [lon, lat] as const,
  );
}

/** The 31 airports Flights lists off the continent, a test for each part of them. */
const OFFSHORE_GROUPS: readonly (readonly [string, readonly string[]])[] = [
  ['Hawaii, the Caribbean and the Pacific', 'HNL OGG KOA LIH ITO SJU BQN PSE STT STX GUM PPG'],
  ['Alaska', 'ANC FAI JNU KTN SIT ADQ CDV PSG WRG YAK BET SCC OME OTZ BRW AKN DLG ADK GST'],
].map(([where = '', codes = '']) => [where, codes.split(' ')] as const);

/** Requests for street tiles or the US mask, which the map never needs off the continent. */
function streetAsks(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (url.includes('openfreemap') || url.includes('us-mask')) asked.push(url);
  });
  return asked;
}

test.describe('airports off the continent', () => {
  // Each sets its own screen: run once.
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'desktop', 'Sets its own viewports; runs once.');
  });

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ] as const) {
    for (const [where, codes] of OFFSHORE_GROUPS) {
      test(`shows each airport in ${where} on its own land, a coast in view, at ${String(width)} px`, async ({
        page,
      }) => {
        test.setTimeout(codes.length * 15_000 + 60_000);
        await page.setViewportSize({ width, height });
        await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
        const asked = streetAsks(page);
        const room = roomOf(width, height);
        for (const code of codes) {
          await page.goto(`/?mode=flights&airport=${code}`);
          await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
          await expect
            .poll(async () => (await shownTags(page)).map(([shown]) => shown), {
              timeout: 30_000,
            })
            .toContain(code);
          // The outline drawn in the room the panel leaves, not only the airport's tag: a coast or
          // its whole island (Fairbanks and Bethel, inland, open further out for it).
          await expect
            .poll(async () => (await offshoreView(page, [code], room)).inRoom, {
              timeout: 30_000,
            })
            .toBeGreaterThan(0);
          const view = await offshoreView(page, [code], room);
          const point = view.points[code];
          // Its own coast or island drawn about it, not some other land elsewhere in the room;
          // those that open further out have theirs a little way off.
          if (OFFSHORE_OPEN_ZOOM[code] === undefined) expect(point?.coast, code).toBe(true);
          // At the zoom it opens at, or a step out, never closer than the street tiles start.
          const open = Math.min(6, OFFSHORE_OPEN_ZOOM[code] ?? 6);
          expect(view.zoom, code).toBeLessThanOrEqual(open + 1e-6);
          expect(view.zoom, code).toBeGreaterThanOrEqual(open - 0.5);
          expect(point?.x, code).toBeGreaterThanOrEqual(room.x0);
          expect(point?.x, code).toBeLessThanOrEqual(room.x1);
          expect(point?.y, code).toBeGreaterThanOrEqual(room.y0);
          expect(point?.y, code).toBeLessThanOrEqual(room.y1);
          // The address names the airport, and no view no link could open.
          expect(new URL(page.url()).searchParams.has('at'), code).toBe(false);
        }
        expect(asked).toEqual([]);
      });
    }

    test(`shows both ends of a route to Hawaii, Alaska and across the antimeridian, at ${String(width)} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
      const room = roomOf(width, height);
      for (const [from, to] of [
        ['LAX', 'HNL'],
        ['SEA', 'ANC'],
        ['HNL', 'GUM'],
      ] as const) {
        await page.goto(`/?mode=flights&route=${from}-${to}`);
        await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
        await expect
          .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 30_000 })
          .toEqual(expect.arrayContaining([from, to]));
        const view = await offshoreView(page, [from, to]);
        for (const code of [from, to]) {
          const point = view.points[code];
          const where = `${from}-${to}: ${code}`;
          expect(point?.x, where).toBeGreaterThanOrEqual(room.x0 - 1);
          expect(point?.x, where).toBeLessThanOrEqual(room.x1 + 1);
          expect(point?.y, where).toBeGreaterThanOrEqual(room.y0 - 1);
          expect(point?.y, where).toBeLessThanOrEqual(room.y1 + 1);
        }
      }
    });
  }

  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    test(`shows both ends of a route across the continent from a link in the room, at ${String(width)} px`, async ({
      page,
    }) => {
      // Seattle to Miami on a phone, above the sheet; Seattle to San Diego beside a desktop's
      // panel. Their fits put the map's middle over the ocean the continent's own limits hold the
      // map off: framed under them, a phone's opened at its widest zoom with Miami under the
      // sheet, and a desktop's at the whole country with both ends under the panel.
      await page.setViewportSize({ width, height });
      await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
      const room = roomOf(width, height);
      for (const [from, to] of [
        ['SEA', 'MIA'],
        ['SEA', 'SAN'],
      ] as const) {
        await page.goto(`/?mode=flights&route=${from}-${to}`);
        await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
        await expect
          .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 30_000 })
          .toEqual(expect.arrayContaining([from, to]));
        const view = await offshoreView(page, [from, to]);
        for (const code of [from, to]) {
          const point = view.points[code];
          const where = `${from}-${to}: ${code}`;
          expect(point?.x, where).toBeGreaterThanOrEqual(room.x0 - 1);
          expect(point?.x, where).toBeLessThanOrEqual(room.x1 + 1);
          expect(point?.y, where).toBeGreaterThanOrEqual(room.y0 - 1);
          expect(point?.y, where).toBeLessThanOrEqual(room.y1 + 1);
        }
        // Framed under the reach's limits, on with the link.
        expect((await reachState(page)).copies, `${from}-${to}`).toBe(true);
      }
    });

    test(`opens an airport on the continent from a link in the room with the continent's map alone, at ${String(width)} px`, async ({
      page,
    }) => {
      // Denver at zoom 6 is in the room under the continent's own limits: its link takes none of
      // the reach's land, limits or copies of the world, which would only slow a phone's opening.
      await page.setViewportSize({ width, height });
      await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
      await page.goto('/?mode=flights&airport=DEN');
      await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
      await expect
        .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 30_000 })
        .toContain('DEN');
      const room = roomOf(width, height);
      await expect
        .poll(
          async () => {
            const { zoom } = await offshoreView(page, []);
            const point = await screenPoint(page, 'DEN');
            return (
              zoom >= 5.5 &&
              point.x >= room.x0 &&
              point.x <= room.x1 &&
              point.y >= room.y0 &&
              point.y <= room.y1
            );
          },
          { timeout: 30_000 },
        )
        .toBe(true);
      await page.waitForTimeout(1000);
      expect(await reachState(page)).toEqual({ copies: false, reach: [] });
    });
  }

  test('puts their land on from a link to a flight from the continent to an island as its departure is read, before its panel finds where it lands', async ({
    page,
  }) => {
    // Denver to Honolulu on a phone: as for a route there, Honolulu's outline is on its way before
    // the map frames the flight, never its code alone on the water while the outline comes in.
    await page.setViewportSize({ width: 390, height: 844 });
    await serveFlights(page, {
      generatedAt: new Date(Date.now() - 5 * 60_000),
      routes: {
        DEN: [
          {
            carrier: 'UA',
            number: 384,
            to_airport: 'HNL',
            leaves: 540,
            lands: 840,
            weekdays: 127,
            days: 30,
            cancelled: 0,
            late: 2,
          },
        ],
      },
    });
    // Denver's usual flights held back: until they are read, the panel has not found where the
    // flight lands, and the map has not framed it.
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let asked = false;
    await page.route('**/data/flights/routes/den.json', async (route) => {
      asked = true;
      await held;
      await route.fallback();
    });
    await page.goto('/?mode=flights&flight=UA384-DEN');
    await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => asked, { timeout: 30_000 }).toBe(true);
    await expect
      .poll(async () => (await reachState(page)).reach, { timeout: 30_000 })
      .toEqual(expect.arrayContaining(REACHED));
    expect((await reachState(page)).copies).toBe(true);
    // On before Honolulu is on screen: the map is not at the flight yet.
    const before = await screenPoint(page, 'HNL');
    expect(before.x < 0 || before.x > 390 || before.y < 0 || before.y > 844).toBe(true);
    release();
    await expect
      .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 30_000 })
      .toEqual(expect.arrayContaining(['DEN', 'HNL']));
    await expect
      .poll(async () => (await offshoreView(page, ['HNL'], roomOf(390, 844))).points.HNL?.coast, {
        timeout: 30_000,
      })
      .toBe(true);
  });

  test("opens Fairbanks on a phone with Alaska's coast in the room, not its border with Canada alone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    const room = roomOf(390, 844);
    await page.goto('/?mode=flights&airport=FAI');
    await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 30_000 })
      .toContain('FAI');
    // Anchorage, on Cook Inlet's shore, in the room with the coast drawn about it.
    const view = await offshoreView(page, ['FAI', 'ANC'], room);
    expect(view.zoom).toBeLessThanOrEqual((OFFSHORE_OPEN_ZOOM.FAI ?? 6) + 1e-6);
    for (const code of ['FAI', 'ANC']) {
      const point = view.points[code];
      expect(point?.x, code).toBeGreaterThanOrEqual(room.x0);
      expect(point?.x, code).toBeLessThanOrEqual(room.x1);
      expect(point?.y, code).toBeGreaterThanOrEqual(room.y0);
      expect(point?.y, code).toBeLessThanOrEqual(room.y1);
    }
    expect(view.points.ANC?.coast).toBe(true);
  });

  test('cuts to Hawaii from a search, never passing a view held off the California coast', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    await page.goto('/?mode=flights');
    const field = page.getByRole('combobox', { name: 'Search an airport, flight or route' });
    await expect(field).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () => (await shownTags(page)).length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    // Every frame the map draws from here on.
    await page.evaluate(() => {
      const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
      const frames: [number, number, number][] = [];
      (window as unknown as { frames: typeof frames }).frames = frames;
      map.on('render', () => {
        const center = map.getCenter();
        frames.push([center.lng, center.lat, map.getZoom()]);
      });
    });
    await field.fill('HNL');
    await expect(page.getByRole('option', { name: /HNL/ }).first()).toBeVisible();
    await field.press('Enter');
    await expect(page).toHaveURL(/airport=HNL/);
    const view = await offshoreView(page, ['HNL']);
    expect(view.zoom).toBeGreaterThanOrEqual(5.5);
    expect(Math.abs(view.lon - -157.9)).toBeLessThan(3);
    const frames = await page.evaluate(
      () => (window as unknown as { frames: [number, number, number][] }).frames,
    );
    expect(frames.length).toBeGreaterThan(1);
    // No frame on the way shows the open ocean off California close in, as a glide held back by
    // the continent's limits would: it cuts across.
    expect(frames.filter(([lon, , zoom]) => lon > -150 && lon < -125 && zoom >= 5)).toEqual([]);
  });

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`goes home to the whole country from Hawaii by the wordmark, motion ${reducedMotion}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion });
      await page.setViewportSize({ width: 1280, height: 800 });
      await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
      await page.goto('/?mode=flights&airport=HNL');
      await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
      await expect
        .poll(async () => (await offshoreView(page, ['HNL'])).points.HNL?.coast, {
          timeout: 30_000,
        })
        .toBe(true);
      await page.getByRole('button', { name: 'Close' }).first().click();
      await expect(page).not.toHaveURL(/airport=/);
      await page.locator('.wordmark').click();
      // The country fitted into the frame, as at the start.
      await expect
        .poll(async () => {
          const { lon, lat, zoom } = await offshoreView(page, []);
          return Math.abs(lon - -95.86) < 0.5 && Math.abs(lat - 38.76) < 0.5 && zoom > 3.5;
        })
        .toBe(true);
      if (reducedMotion === 'reduce') return;
      // From Hawaii, out a little, a drag across the water reaches California: stroke after
      // stroke, the map follows the hand all the way, never held at the water's edge.
      await page.evaluate(() => {
        const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
        map.jumpTo({ center: [-158, 24], zoom: 3.4 });
      });
      let lon = -158;
      for (let stroke = 0; stroke < 6 && lon <= -125; stroke++) {
        const before = lon;
        ({ lon } = await handDrag(page, [1100, 400], [800, 380], (view) => view.lon > before + 1));
      }
      expect(lon).toBeGreaterThan(-125);
    });
  }

  test('leaves Hawaii for Schools on the continent, held to its own limits as a fresh load is', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    const limits = (): Promise<{ copies: boolean; minZoom: number; reach: string[] }> =>
      page.evaluate(() => {
        const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
        const style = map.getStyle();
        return {
          copies: map.getRenderWorldCopies(),
          minZoom: map.getMinZoom(),
          reach: [...style.layers.map(({ id }) => id), ...Object.keys(style.sources)].filter((id) =>
            id.startsWith('reach-'),
          ),
        };
      });
    await page.goto('/');
    await expectSchoolsWhole(page);
    const fresh = await limits();
    expect(fresh.copies).toBe(false);
    expect(fresh.reach).toEqual([]);
    await page.goto('/?mode=flights&airport=HNL');
    await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () => (await offshoreView(page, ['HNL'])).points.HNL?.coast, { timeout: 30_000 })
      .toBe(true);
    const flights = await limits();
    expect(flights.copies).toBe(true);
    expect(flights.minZoom).toBeLessThan(fresh.minZoom);
    await switchTo(page, 'Schools');
    await expectSchoolsWhole(page);
    const { lon, lat, zoom } = await offshoreView(page, []);
    expect(Math.abs(lon - -95.86)).toBeLessThan(0.5);
    expect(Math.abs(lat - 38.76)).toBeLessThan(0.5);
    expect(zoom).toBeGreaterThanOrEqual(fresh.minZoom);
    expect(await limits()).toEqual(fresh);
    expect(new URL(page.url()).searchParams.has('at')).toBe(false);
  });

  test('keeps Hawaii framed beside the panel as the window changes size, a phone turned', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    await page.goto('/?mode=flights&airport=HNL');
    await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () => (await offshoreView(page, ['HNL'])).points.HNL?.coast, { timeout: 30_000 })
      .toBe(true);
    for (const [width, height] of [
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      const room = roomOf(width, height);
      await expect
        .poll(
          async () => {
            const { zoom, points } = await offshoreView(page, ['HNL']);
            const point = points.HNL;
            return (
              zoom >= 5.5 &&
              point !== undefined &&
              point.x >= room.x0 &&
              point.x <= room.x1 &&
              point.y >= room.y0 &&
              point.y <= room.y1
            );
          },
          { timeout: 30_000 },
        )
        .toBe(true);
    }
  });

  test('stays on the whole country as the window changes size once the wordmark has sent the map home', async ({
    page,
  }) => {
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    // Guam, across the antimeridian, on a phone turned on its side; Denver on a desktop window
    // made smaller: the panel stays open, and the map where the wordmark sent it.
    for (const [code, [width, height], [toWidth, toHeight]] of [
      ['GUM', [390, 844], [844, 390]],
      ['DEN', [1280, 800], [1100, 760]],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/?mode=flights&airport=${code}`);
      await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
      await expect
        .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 30_000 })
        .toContain(code);
      const [airportLon, airportLat] = PLACES.get(code) ?? [0, 0];
      await expect
        .poll(async () => {
          const { lon, lat, zoom } = await offshoreView(page, []);
          const across = Math.abs(((((lon - airportLon + 540) % 360) + 360) % 360) - 180);
          return across < 4 && Math.abs(lat - airportLat) < 4 && zoom >= 5;
        })
        .toBe(true);
      await page.locator('.wordmark').click();
      const national = async (): Promise<boolean> => {
        const { lon, lat, zoom } = await offshoreView(page, []);
        return Math.abs(lon - -95.86) < 1 && Math.abs(lat - 40) < 3 && zoom < 4.5;
      };
      await expect.poll(national, { timeout: 30_000 }).toBe(true);
      await page.setViewportSize({ width: toWidth, height: toHeight });
      // The map has taken the window's new size, and come to rest.
      await page.waitForFunction(
        (wide) => document.querySelector('.maplibregl-canvas')?.clientWidth === wide,
        toWidth,
      );
      await page.waitForTimeout(400);
      expect(await national(), code).toBe(true);
      await expect(page.locator('.mode-ui .detail')).toBeVisible();
    }
  });

  test('writes no view to the address over Hawaii, and the view over Kansas as before', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    await page.goto('/?mode=flights');
    await expect(page.locator('.flights-legend')).toBeVisible({ timeout: 60_000 });
    // A hand on the map first, as anyone's who takes it out to Hawaii: Hawaii's land and limits
    // go on with it, so the map can be put there.
    await handDrag(page, [700, 420], [740, 440], (now) => Math.abs(now.lon - -95.86) > 0.1);
    const dragFrom = async (
      center: [number, number],
      zoom: number,
    ): Promise<{ lon: number; lat: number }> => {
      await page.evaluate(
        ([at, z]) => {
          const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
          map.jumpTo({ center: at, zoom: z });
        },
        [center, zoom] as const,
      );
      const view = await handDrag(
        page,
        [900, 420],
        [940, 440],
        (now) => Math.abs(now.lon - center[0]) > 0.1,
      );
      expect(Math.abs(view.lon - center[0])).toBeGreaterThan(0.1);
      return view;
    };
    // Dragged a little over Hawaii, not held off California.
    expect((await dragFrom([-157.9, 21.3], 6)).lon).toBeLessThan(-150);
    await page.waitForTimeout(1000);
    expect(new URL(page.url()).searchParams.has('at')).toBe(false);
    await dragFrom([-98, 38.5], 6);
    await expect
      .poll(() => viewAt(page), { timeout: 30_000 })
      .toMatch(/^3[78]\.\d+,-9[78]\.\d+,6$/);
  });

  test('puts their land on the map only once a hand moves it, a drag from California then reaching Hawaii', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    const reach = (): Promise<{ copies: boolean; minZoom: number; reach: string[] }> =>
      page.evaluate(() => {
        const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
        const style = map.getStyle();
        return {
          copies: map.getRenderWorldCopies(),
          minZoom: map.getMinZoom(),
          reach: [...style.layers.map(({ id }) => id), ...Object.keys(style.sources)].filter((id) =>
            id.startsWith('reach-'),
          ),
        };
      });
    const reached = ['reach-land', 'reach-land-fill', 'reach-land-line'];
    /** The mode's first view, at rest with its codes drawn: the continent's map alone. */
    const opened = async (): Promise<{ copies: boolean; minZoom: number; reach: string[] }> => {
      await page.goto('/?mode=flights');
      await expect(page.locator('.maplibregl-map.is-live')).toHaveCount(1, { timeout: 60_000 });
      await expect
        .poll(async () => (await shownTags(page)).length, { timeout: 30_000 })
        .toBeGreaterThan(0);
      await offshoreView(page, []);
      await page.waitForTimeout(1000);
      const first = await reach();
      expect(first.copies).toBe(false);
      expect(first.reach).toEqual([]);
      return first;
    };
    // The wheel's first turn, or the keys' first zoom out, goes on past the continent's widest
    // zoom: the land and its limits went on before the map worked the move out.
    for (const by of ['wheel', 'keys'] as const) {
      const first = await opened();
      if (by === 'wheel') {
        await page.mouse.move(800, 420);
        for (let turn = 0; turn < 4; turn++) {
          await page.mouse.wheel(0, 240);
          await page.waitForTimeout(60);
        }
      } else {
        await page.locator('.maplibregl-canvas').focus();
        await page.keyboard.press('Minus');
      }
      await expect
        .poll(async () => (await offshoreView(page, [])).zoom, { timeout: 30_000 })
        .toBeLessThan(first.minZoom - 0.25);
      const after = await reach();
      expect(after.copies, by).toBe(true);
      expect(after.reach, by).toEqual(expect.arrayContaining(reached));
      expect(after.minZoom, by).toBeLessThan(first.minZoom);
    }
    // A drag, the first hand on the map, from California out over the water: stroke after
    // stroke (out a level by the keys on the way), Hawaii comes into view, its coast drawn.
    await opened();
    const home = await offshoreView(page, []);
    await handDrag(page, [300, 420], [700, 420], (view) => view.lon < home.lon - 1);
    const after = await reach();
    expect(after.copies).toBe(true);
    expect(after.reach).toEqual(expect.arrayContaining(reached));
    await page.locator('.maplibregl-canvas').focus();
    await page.keyboard.press('Minus');
    await expect
      .poll(async () => (await offshoreView(page, [])).zoom, { timeout: 30_000 })
      .toBeLessThan(home.zoom - 0.5);
    const inView = (point: { x: number; y: number } | undefined): boolean =>
      point !== undefined && point.x >= 0 && point.x <= 1280 && point.y >= 0 && point.y <= 800;
    let view = await offshoreView(page, ['HNL']);
    for (let stroke = 0; stroke < 8 && !inView(view.points.HNL); stroke++) {
      const before = view.lon;
      await handDrag(page, [300, 420], [800, 420], (now) => now.lon < before - 1);
      view = await offshoreView(page, ['HNL']);
    }
    expect(inView(view.points.HNL)).toBe(true);
    await expect
      .poll(async () => (await offshoreView(page, ['HNL'])).points.HNL?.coast, {
        timeout: 30_000,
      })
      .toBe(true);
  });

  test('puts their land on as Flights starts where Schools left the map, San Juan on screen, and not at the whole country', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    const reach = (): Promise<{ copies: boolean; reach: string[] }> =>
      page.evaluate(() => {
        const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
        const style = map.getStyle();
        return {
          copies: map.getRenderWorldCopies(),
          reach: [...style.layers.map(({ id }) => id), ...Object.keys(style.sources)].filter((id) =>
            id.startsWith('reach-'),
          ),
        };
      });
    // Schools at the whole country, then Flights by the switch: the continent's map alone.
    await page.goto('/');
    await expectSchoolsWhole(page);
    await switchTo(page, 'Flights');
    await expect
      .poll(async () => (await shownTags(page)).length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    await offshoreView(page, []);
    await page.waitForTimeout(1000);
    expect(await reach()).toEqual({ copies: false, reach: [] });
    // Schools off Florida by a view link, San Juan in the screen's lower right, then Flights:
    // Puerto Rico's coast is drawn about San Juan's code, never the code alone on the water.
    await page.goto('/?at=26,-70,4.4');
    await expectSchoolsWhole(page);
    await switchTo(page, 'Flights');
    await expect
      .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 30_000 })
      .toContain('SJU');
    const view = await offshoreView(page, ['SJU']);
    const point = view.points.SJU;
    expect(point?.x).toBeGreaterThan(0);
    expect(point?.x).toBeLessThan(1280);
    expect(point?.y).toBeGreaterThan(0);
    expect(point?.y).toBeLessThan(800);
    await expect
      .poll(async () => (await offshoreView(page, ['SJU'])).points.SJU?.coast, { timeout: 30_000 })
      .toBe(true);
    const after = await reach();
    expect(after.copies).toBe(true);
    expect(after.reach).toEqual(
      expect.arrayContaining(['reach-land', 'reach-land-fill', 'reach-land-line']),
    );
    // Where it started, not moved by the reach going on.
    expect(Math.abs(view.zoom - 4.4)).toBeLessThan(1e-6);
  });

  test('puts their land on as a phone turned on its side brings San Juan on screen, where Schools left the map off Florida', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    // Schools off Florida by a view link on a phone held upright, then Flights by the switch:
    // San Juan is more than half a tag's width off the screen, so the continent's map alone.
    await page.goto('/?at=24,-75,4.2');
    await expectSchoolsWhole(page);
    await switchTo(page, 'Flights');
    await expect
      .poll(async () => (await shownTags(page)).length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    const upright = await offshoreView(page, []);
    await page.waitForTimeout(1000);
    const before = await screenPoint(page, 'SJU');
    expect(before.x > 390 + 20 || before.y > 844 + 20).toBe(true);
    expect(await reachState(page)).toEqual({ copies: false, reach: [] });
    // Turned on its side, San Juan comes on screen: Puerto Rico's coast is drawn about its code,
    // never the code alone on the water.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(
      (wide) => document.querySelector('.maplibregl-canvas')?.clientWidth === wide,
      844,
    );
    await expect
      .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 30_000 })
      .toContain('SJU');
    await expect
      .poll(async () => (await reachState(page)).reach, { timeout: 30_000 })
      .toEqual(expect.arrayContaining(REACHED));
    expect((await reachState(page)).copies).toBe(true);
    const view = await offshoreView(page, ['SJU']);
    const point = view.points.SJU;
    expect(point?.x).toBeGreaterThan(0);
    expect(point?.x).toBeLessThan(844);
    expect(point?.y).toBeGreaterThan(0);
    expect(point?.y).toBeLessThan(390);
    await expect
      .poll(async () => (await offshoreView(page, ['SJU'])).points.SJU?.coast, { timeout: 30_000 })
      .toBe(true);
    // The zoom it had, not moved by the reach going on.
    expect(Math.abs(view.zoom - upright.zoom)).toBeLessThan(1e-6);
  });

  test('puts their land on as the keyboard comes to the map, before its first key, whose zoom in draws no frame zoomed out', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    await page.goto('/?mode=flights');
    await expect(page.locator('.maplibregl-map.is-live')).toHaveCount(1, { timeout: 60_000 });
    await expect
      .poll(async () => (await shownTags(page)).length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    await offshoreView(page, []);
    await page.waitForTimeout(1000);
    expect(await reachState(page)).toEqual({ copies: false, reach: [] });
    // Tab by Tab to the map: on as it takes the focus, before any key that moves it.
    const onMap = (): Promise<boolean> =>
      page.evaluate(() => document.activeElement?.classList.contains('maplibregl-canvas') === true);
    for (let step = 0; step < 60 && !(await onMap()); step++) await page.keyboard.press('Tab');
    expect(await onMap()).toBe(true);
    await expect
      .poll(async () => (await reachState(page)).reach, { timeout: 30_000 })
      .toEqual(expect.arrayContaining(REACHED));
    expect((await reachState(page)).copies).toBe(true);
    // Every frame drawn for the first "=" is at the zoom it started from or closer in.
    const start = await page.evaluate(() => {
      const map = (window as unknown as { snowlightMap: ReachMap }).snowlightMap;
      const zooms: number[] = [];
      (window as unknown as { drawnZooms: number[] }).drawnZooms = zooms;
      map.on('render', () => zooms.push(map.getZoom()));
      return map.getZoom();
    });
    await page.keyboard.press('Equal');
    await expect
      .poll(async () => (await offshoreView(page, [])).zoom, { timeout: 30_000 })
      .toBeGreaterThan(start + 0.9);
    const drawn = await page.evaluate(
      () => (window as unknown as { drawnZooms: number[] }).drawnZooms,
    );
    expect(drawn.length).toBeGreaterThan(2);
    expect(Math.min(...drawn)).toBeGreaterThanOrEqual(start - 1e-6);
  });

  test('goes back to the airport open when it is picked again once the wordmark has sent the map home', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    await page.goto('/?mode=flights&airport=HNL');
    await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () => (await offshoreView(page, ['HNL'])).points.HNL?.coast, { timeout: 30_000 })
      .toBe(true);
    await page.locator('.wordmark').click();
    await expect
      .poll(async () => {
        const { lon, lat, zoom } = await offshoreView(page, []);
        return Math.abs(lon - -95.86) < 1 && Math.abs(lat - 40) < 3 && zoom < 4.5;
      })
      .toBe(true);
    // The wordmark leaves Flights' panel open.
    await expect(page.locator('.mode-ui .detail')).toBeVisible();
    const entries = await page.evaluate(() => history.length);
    const field = page.getByRole('combobox', { name: 'Search an airport, flight or route' });
    await field.fill('HNL');
    await expect(page.getByRole('option', { name: /HNL/ }).first()).toBeVisible();
    await field.press('Enter');
    // Back over Hawaii, its coast drawn about the airport, in the room beside the panel.
    const room = roomOf(1280, 800);
    await expect
      .poll(
        async () => {
          const { lon, zoom, points } = await offshoreView(page, ['HNL']);
          const point = points.HNL;
          return (
            Math.abs(lon - -157.9) < 4 &&
            zoom >= 5.5 &&
            point?.coast === true &&
            point.x >= room.x0 &&
            point.x <= room.x1 &&
            point.y >= room.y0 &&
            point.y <= room.y1
          );
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    // The same panel, not a second entry for it.
    await expect(page).toHaveURL(/airport=HNL/);
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test("draws the airports' codes only with the map they are for, never over the page's still", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await serveFlights(page, { generatedAt: new Date(Date.now() - 5 * 60_000) });
    await page.goto('/?mode=flights&airport=HNL');
    await expect
      .poll(async () => (await shownTags(page)).map(([shown]) => shown), { timeout: 60_000 })
      .toContain('HNL');
    await expect(page.locator('.maplibregl-map.is-live')).toHaveCount(1, { timeout: 30_000 });
    const overlay = page.locator('canvas.flights-airport-tags');
    const shown = (): Promise<string> =>
      overlay.evaluate((node) => getComputedStyle(node).visibility);
    expect(await shown()).toBe('visible');
    // Until the map's first complete frame (no is-live), hidden with the map's own canvas, by a
    // rule that comes with Flights' own styles, not the page's.
    const rule = await page.evaluate(() => {
      const map = document.querySelector('.maplibregl-map');
      map?.classList.remove('is-live');
      for (const sheet of Array.from(document.styleSheets)) {
        for (const each of Array.from(sheet.cssRules)) {
          if (each instanceof CSSStyleRule && each.selectorText.includes('flights-airport-tags'))
            return { selector: each.selectorText, href: sheet.href };
        }
      }
      return null;
    });
    expect(await shown()).toBe('hidden');
    expect(rule?.selector).toContain(':not(.is-live)');
    expect(rule?.href ?? '').toMatch(/\/assets\/[\w-]+\.css$/);
    await page.evaluate(() => document.querySelector('.maplibregl-map')?.classList.add('is-live'));
    expect(await shown()).toBe('visible');
  });
});
