/**
 * "How cooked are you" in a school's and a district's panel (src/ui/HabitCard.svelte), on a phone
 * and on a desktop: after the day's answer, whatever the answer is; nothing at all where nothing is
 * known, on the days it has no place on (app/school.ts habitFits), and without the stamp that
 * switches it on; and the two pictures behind "Show a friend".
 *
 * One build, with data staged in a temporary folder as open-first.spec.ts makes its own: its live
 * root is the real live host and its street tiles OpenFreeMap's, and every request to either is
 * answered here, so nothing goes out to them. Every school, district, closing and count is made up
 * for this test and lives only in the temporary folder. The page's clock is Playwright's.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { devices, expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { build, preview } from 'vite';
import type { PreviewServer } from 'vite';

import { habitCopy, ladder } from '../src/copy-habit';
import { shareCopy } from '../src/copy-share';
import { partOf, partPath } from '../src/data/open-address';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const LIVE_HOST = 'https://viaate.github.io/snowlight-live/v1/';
const TILES = 'https://tiles.openfreemap.org/';
const WAIT = { timeout: 30_000 };
/** Monday Jan 12, 2026, 6:53 AM in Kansas City, a made-up storm's morning. */
const NOW = new Date('2026-01-12T12:53:00Z');
const TODAY = '2026-01-12';
const TOMORROW = '2026-01-13';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'Runs once: it opens both sizes itself.');
});
test.describe.configure({ timeout: 240_000, mode: 'default' });

const SIZES = {
  phone: devices['Pixel 7'],
  desktop: { viewport: { width: 1440, height: 900 } },
} as const;
type Size = keyof typeof SIZES;
const BOTH: readonly Size[] = ['phone', 'desktop'];

/** Three made-up districts: Maple Street and Next Door are neighbors, and Oak Hill has no row. */
const DISTRICTS = [
  { id: '9900048', name: 'Maple Street Schools' },
  { id: '9900175', name: 'Next Door Schools' },
  { id: '9900302', name: 'Oak Hill Schools' },
] as const;
const [MAPLE, , OAK] = DISTRICTS;
const SCHOOLS = [
  { id: '990004800001', name: 'Maple Street School', lon: -94.6, lat: 39.05, district: 0 },
  { id: '990004800002', name: 'Maple Street High', lon: -94.55, lat: 39.08, district: 0 },
  { id: '990017500001', name: 'Next Door Elementary', lon: -94.65, lat: 39.0, district: 1 },
  { id: '990030200001', name: 'Oak Hill Elementary', lon: -94.58, lat: 39.1, district: 2 },
] as const;
const [SCHOOL, HIGH, NEXT_DOOR, NO_ROW] = SCHOOLS;
const STAMP = {
  generated_on: '2026-09-25',
  schools: SCHOOLS.length,
  districts: DISTRICTS.length,
};

function points(): Buffer {
  const bytes = Buffer.alloc(16 + 13 * SCHOOLS.length);
  bytes.write('SLPT', 0, 'latin1');
  bytes.writeUInt16LE(1, 4);
  bytes.writeUInt16LE(13, 6);
  bytes.writeUInt32LE(SCHOOLS.length, 8);
  bytes.writeUInt32LE(STAMP.districts, 12);
  SCHOOLS.forEach((school, i) => {
    const offset = 16 + 13 * i;
    bytes.writeInt32LE(Math.round(school.lon * 1e6), offset);
    bytes.writeInt32LE(Math.round(school.lat * 1e6), offset + 4);
    bytes.writeUInt32LE(school.district, offset + 8);
  });
  return bytes;
}

const DATA: Readonly<Record<string, string | Buffer>> = {
  'schools/meta.json': JSON.stringify({
    schema_version: 1,
    generated_on: STAMP.generated_on,
    count: SCHOOLS.length,
    ids: SCHOOLS.map((school) => school.id),
    names: SCHOOLS.map((school) => school.name),
    districts: { ids: DISTRICTS.map(({ id }) => id), names: DISTRICTS.map(({ name }) => name) },
    school_years: { public: '2024-2025', private: '2023-2024' },
  }),
  'schools/points.bin': points(),
  'schools/details/index.json': JSON.stringify({
    schema_version: 1,
    directory: STAMP,
    shards: 1,
    first_ids: [SCHOOL.id],
    files: ['0.json'],
  }),
  'schools/details/0.json': JSON.stringify({
    schema_version: 1,
    directory: STAMP,
    first: 0,
    rows: SCHOOLS.map((school) => [
      ...[school.id, school.name, 0, school.district],
      ...[DISTRICTS[school.district].id, DISTRICTS[school.district].name, '1 Main St'],
      ...['Kansas City', 'MO', '64113', 'Jackson County', 'KG', '05', 300, '8165550100', []],
    ]),
  }),
};

/** The codes the closings file gives a reason. */
const [WINTER, FLOOD, HURRICANE] = [0, 3, 4];

/** The morning's closings: these schools closed today, each for a reason. */
function closings(rows: readonly (readonly [school: number, reason: number])[]): string {
  let last = -1;
  const gaps = rows.map(([school]) => {
    const gap = school - last - 1;
    last = school;
    return gap;
  });
  const day = {
    day: TODAY,
    gaps,
    statuses: rows.map(() => 0),
    announced: rows.map(() => null),
    reasons: rows.map(([, reason]) => reason),
    shifts: [],
    clocks: [],
  };
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-12T12:47:00Z',
    directory: STAMP,
    days: rows.length === 0 ? [] : [day],
  });
}

const chance = (reasons: readonly number[] = [WINTER]) => ({
  state: 'forecast',
  p_no_school: 0.4,
  p_delay: 0.05,
  reasons,
});
const NO_SCHOOL_DAY = { state: 'no_threat' };
type Day = ReturnType<typeof chance> | typeof NO_SCHOOL_DAY;

interface Morning {
  readonly closed?: readonly (readonly [school: number, reason: number])[];
  readonly days?: readonly [Day, Day];
  /** Whether latest.json names the habit files. */
  readonly on?: boolean;
}

/** Each district's row, by the file it is in: a made-up record for two of the three. */
const ROWS: readonly (readonly [string, ...number[]])[] = [
  [MAPLE.id, 1, 12, 3, 0, 9, 8, 5, 0],
  [DISTRICTS[1].id, 4, 11, 8, 2, 5, 7, 5, 0],
];
const PHRASE = habitCopy.phrases[1][ladder(partOf(MAPLE.id))] ?? '';

/** Every file of the live root on such a morning. */
function liveFiles({
  closed = [],
  days = [chance(), chance()],
  on = true,
}: Morning): Map<string, string> {
  const files = new Map<string, string>();
  const whole = {
    schema_version: 1,
    generated_at: '2026-01-12T12:50:00Z',
    directory: STAMP,
    days: [TODAY, TOMORROW],
    districts: DISTRICTS.map((_, district) => ({
      district,
      time_zone: 'America/Chicago',
      ...(district === 0 ? { neighbors: [1] } : {}),
      days,
    })),
  };
  files.set('live/closings.json', closings(closed));
  files.set(
    'predictions/latest.json',
    JSON.stringify({ ...whole, ...(on ? { habits: '0a1b2c3d4e5f' } : {}) }),
  );
  for (const { id } of DISTRICTS) {
    const part = partOf(id);
    const mine = whole.districts.filter(
      ({ district }) => partOf(DISTRICTS[district]?.id ?? '') === part,
    );
    files.set(
      partPath(part),
      JSON.stringify({ ...whole, districts: mine, part, parts: 127, school_rows: [] }),
    );
    files.set(
      `predictions/habits/${String(part)}.json`,
      JSON.stringify({
        schema_version: 1,
        part,
        parts: 127,
        stamp: '0a1b2c3d4e5f',
        made_on: '2026-01-03',
        districts: ROWS.filter(([row]) => partOf(row) === part),
        schools: [],
      }),
    );
  }
  return files;
}

let site: { readonly root: string; readonly server: PreviewServer; readonly url: string };

function filesIn(folder: string, prefix = ''): string[] {
  return readdirSync(path.join(folder, prefix), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesIn(folder, `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
  );
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  if (test.info().project.name !== 'desktop') return;
  const root = mkdtempSync(path.join(tmpdir(), 'snowlight-habit-e2e-'));
  const publicDir = path.join(root, 'public');
  const put = (file: string, bytes: string | Buffer): void => {
    mkdirSync(path.dirname(path.join(publicDir, file)), { recursive: true });
    writeFileSync(path.join(publicDir, file), bytes);
  };
  for (const file of filesIn(path.join(WEB, 'public'))) {
    if (!file.startsWith('data/')) put(file, readFileSync(path.join(WEB, 'public', file)));
  }
  for (const [file, bytes] of Object.entries(DATA)) put(`data/${file}`, bytes);
  const outDir = path.join(root, 'site');
  const before = process.env.VITE_SNOWLIGHT_LIVE_ROOT;
  process.env.VITE_SNOWLIGHT_LIVE_ROOT = LIVE_HOST;
  try {
    await build({
      root: WEB,
      publicDir,
      cacheDir: path.join(root, 'vite-cache'),
      logLevel: 'warn',
      build: { outDir, emptyOutDir: true },
    });
  } finally {
    if (before === undefined) delete process.env.VITE_SNOWLIGHT_LIVE_ROOT;
    else process.env.VITE_SNOWLIGHT_LIVE_ROOT = before;
  }
  const server = await preview({
    root: WEB,
    logLevel: 'warn',
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
  });
  const address = server.httpServer.address();
  if (typeof address !== 'object' || address === null) throw new Error('no address');
  site = { root, server, url: `http://127.0.0.1:${String(address.port)}/` };
});

test.afterAll(async () => {
  if (test.info().project.name !== 'desktop') return;
  await site.server.close();
  rmSync(site.root, { recursive: true, force: true });
});

interface Visit {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly panel: Locator;
  readonly block: Locator;
  /** Each address asked for, in order. */
  readonly asked: string[];
  readonly errors: string[];
}

/** Opens `query` at one size on such a morning, and waits until the panel has said its day. */
async function visit(
  browser: Browser,
  size: Size,
  query: string,
  morning: Morning,
  script?: () => void,
): Promise<Visit> {
  const context = await browser.newContext({
    ...SIZES[size],
    timezoneId: 'America/Chicago',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    acceptDownloads: true,
  });
  if (script !== undefined) await context.addInitScript(script);
  const live = liveFiles(morning);
  const page = await context.newPage();
  const asked: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  const headers = { 'Access-Control-Allow-Origin': new URL(site.url).origin };
  await context.route('https://viaate.github.io/**', async (route) => {
    const file = new URL(route.request().url()).pathname.replace('/snowlight-live/v1/', '');
    const body = live.get(file);
    const answer = body === undefined ? { status: 404 } : { status: 200, body };
    await route.fulfill({ ...answer, headers }).catch(() => undefined);
  });
  await context.route(`${TILES}**`, async (route) => {
    const json = !route.request().url().endsWith('.pbf');
    const body = json ? JSON.stringify({ tiles: [`${TILES}t/{z}/{x}/{y}.pbf`] }) : '';
    const type = json ? 'application/json' : 'application/x-protobuf';
    await route
      .fulfill({ status: 200, headers: { ...headers, 'Content-Type': type }, body })
      .catch(() => undefined);
  });
  await page.clock.install({ time: NOW });
  await page.goto(`${site.url}${query}`, { waitUntil: 'commit' });
  const panel = page.locator('aside.detail');
  await expect(panel.locator('h2')).toBeVisible(WAIT);
  return { context, page, panel, block: panel.getByTestId('habit'), asked, errors };
}

const count = (asked: readonly string[], what: RegExp): number =>
  asked.filter((url) => what.test(url)).length;

/** The whole files are in, and nothing more is asked for: what the page says now it keeps saying. */
async function settled({ page, asked }: Visit): Promise<void> {
  await expect.poll(() => count(asked, /predictions\/latest\.json/), WAIT).toBeGreaterThan(0);
  await expect.poll(() => count(asked, /geo\/us-lines/), WAIT).toBeGreaterThan(0);
  let before = -1;
  while (before !== asked.length) {
    before = asked.length;
    await page.waitForTimeout(1200);
  }
}

/** What the page put on the clipboard, in order. */
const copied = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { copied: string[] }).copied);

const LINKS = [
  { link: `?school=${SCHOOL.id}`, says: 'Its district had no school on 3 of 12 storm days.' },
  { link: `?district=${MAPLE.id}`, says: 'This district had no school on 3 of 12 storm days.' },
] as const;

for (const size of BOTH) {
  test(`stands after the day’s answer on a ${size}: a chance, a closing, and no school day ahead`, async ({
    browser,
  }) => {
    const mornings: readonly { morning: Morning; answer: string }[] = [
      { morning: {}, answer: '.number' },
      {
        morning: {
          closed: [
            [0, WINTER],
            [1, WINTER],
          ],
          days: [chance(), NO_SCHOOL_DAY],
        },
        answer: '.headline',
      },
      { morning: { days: [NO_SCHOOL_DAY, NO_SCHOOL_DAY] }, answer: '.head' },
    ];
    for (const { morning, answer } of mornings) {
      for (const { link, says } of LINKS) {
        const seen = await visit(browser, size, link, morning);
        const { context, page, panel, block, errors } = seen;
        await expect(block, `${link} ${answer}`).toHaveCount(1, WAIT);
        const closed = answer === '.headline';
        await expect(block.locator('.phrase')).toHaveText(
          closed ? habitCopy.closedToday[1] : PHRASE,
        );
        await expect(block.locator('.proof')).toContainText(says);
        await expect(block.locator('.proof')).toContainText(
          'Districts nearby: about 9 of the same 12.',
        );
        await expect(block).not.toContainText(/clos(?:ed|ings?) on|#|rank/iu);
        // Below the answer, and above the facts and the list of schools.
        const box = await block.boundingBox();
        const day = await panel.locator(answer).first().boundingBox();
        expect(box?.y ?? 0).toBeGreaterThanOrEqual((day?.y ?? 9999) + (day?.height ?? 0) - 1);
        const after = panel.locator('.facts, #district-schools').first();
        await expect(after).toHaveCount(1);
        expect((await after.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(
          (box?.y ?? 0) + (box?.height ?? 0) - 1,
        );
        // The answer is on the screen as the panel opens, and nothing runs out sideways.
        const height = page.viewportSize()?.height ?? 0;
        expect((day?.y ?? 0) + (day?.height ?? 0)).toBeLessThan(height);
        expect(await panel.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
        expect(errors).toEqual([]);
        await context.close();
      }
    }
  });

  test(`is nothing at all on a ${size} where nothing is known: the panel is the one without it`, async ({
    browser,
  }) => {
    for (const link of [`?school=${NO_ROW.id}`, `?district=${OAK.id}`]) {
      const said: string[] = [];
      for (const on of [true, false]) {
        const seen = await visit(browser, size, link, { on });
        await expect(seen.panel.locator('.number')).toHaveText('40%', WAIT);
        await settled(seen);
        await expect(seen.block).toHaveCount(0);
        // Its own file was read where the files are named, and held no row of it.
        expect(count(seen.asked, /predictions\/habits\//)).toBe(on ? 1 : 0);
        // As a person sees it: the words, and where each part stands.
        said.push(
          await seen.panel.evaluate((node) =>
            JSON.stringify([
              (node as HTMLElement).innerText,
              [...node.querySelectorAll('section, dl, h2, h3, button, a')].map((one) => {
                const { x, y, width, height } = one.getBoundingClientRect();
                return [one.tagName, x, y, width, height].join(' ');
              }),
            ]),
          ),
        );
        expect(seen.errors).toEqual([]);
        await seen.context.close();
      }
      expect(said[0]).toBe(said[1]);
    }
  });

  test(`is not there on a ${size} beside a flood or a hurricane, its own, its forecast’s or next door’s`, async ({
    browser,
  }) => {
    const quiet = [NO_SCHOOL_DAY, NO_SCHOOL_DAY] as const;
    const mornings: readonly Morning[] = [
      {
        closed: [
          [0, FLOOD],
          [1, FLOOD],
        ],
        days: quiet,
      },
      {
        closed: [
          [0, HURRICANE],
          [1, HURRICANE],
        ],
        days: quiet,
      },
      { days: [chance(), chance([HURRICANE])] },
      { closed: [[2, FLOOD]] },
    ];
    for (const morning of mornings) {
      for (const { link } of LINKS) {
        const seen = await visit(browser, size, link, morning);
        await settled(seen);
        await expect(seen.block, `${link} ${JSON.stringify(morning)}`).toHaveCount(0);
        // Not hidden: never asked for.
        expect(count(seen.asked, /predictions\/habits\/|HabitCard-/)).toBe(0);
        expect(seen.errors).toEqual([]);
        await seen.context.close();
      }
    }
    // Next door's snow is another matter.
    const seen = await visit(browser, size, LINKS[0].link, { closed: [[2, WINTER]] });
    await expect(seen.block).toHaveCount(1, WAIT);
    await seen.context.close();
  });

  test(`"Show a friend" makes the two pictures on a ${size}, by keyboard, with names a screen reader says`, async ({
    browser,
  }) => {
    for (const { link } of LINKS) {
      const place = link.startsWith('?school') ? SCHOOL.name : MAPLE.name;
      const seen = await visit(browser, size, link, {}, () => {
        // The device's own share sheet, as a phone has one: what it is given is kept.
        const kept: unknown[] = [];
        const copied: string[] = [];
        Object.assign(window, { kept, copied });
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: (text: string) => {
              copied.push(text);
              return Promise.resolve();
            },
          },
        });
        Object.assign(navigator, {
          canShare: () => true,
          share: async (data: ShareData) => {
            const [file] = data.files ?? [];
            const bitmap = file === undefined ? null : await createImageBitmap(file);
            kept.push([file?.name, bitmap?.width, bitmap?.height, data.text, data.url]);
          },
        });
      });
      const { context, page, panel, asked, errors } = seen;
      // Named by its phrase; the hill says the place in words; the scale's ends are not said twice.
      const block = panel.getByRole('region', { name: PHRASE });
      await expect(block).toHaveCount(1, WAIT);
      await expect(block.getByRole('img', { name: habitCopy.scale[1] })).toHaveCount(1);
      await expect(block.locator('.ends')).toHaveAttribute('aria-hidden', 'true');
      // The picture's code waits for the press.
      expect(count(asked, /habit-card-/)).toBe(0);
      const show = block.getByRole('button', { name: habitCopy.button });
      await show.focus();
      await page.keyboard.press('Enter');
      const pills = block.getByRole('group', { name: habitCopy.button });
      const story = pills.getByRole('button', { name: habitCopy.story });
      const chat = pills.getByRole('button', { name: habitCopy.chat });
      await expect(story).toBeFocused();
      await expect.poll(() => count(asked, /habit-card-/), WAIT).toBeGreaterThan(0);
      await page.keyboard.press('Enter');
      const kept = (): Promise<unknown[]> =>
        page.evaluate(() => (window as unknown as { kept: unknown[] }).kept);
      const sizes = { story: 1920, chat: 1350 } as const;
      if (size === 'phone') {
        // A phone gets its own sheet: the picture, the words and the place's own link.
        await expect.poll(async () => (await kept()).length, WAIT).toBe(1);
        await page.keyboard.press('Tab');
        await expect(chat).toBeFocused();
        await page.keyboard.press('Space');
        await expect.poll(async () => (await kept()).length, WAIT).toBe(2);
        const sent = await kept();
        for (const [at, kind] of (['story', 'chat'] as const).entries()) {
          const [name, wide, tall, text, url] = sent[at] as [
            string,
            number,
            number,
            string,
            string,
          ];
          expect(name).toMatch(new RegExp(`^snowlight-.+-${kind}\\.png$`, 'u'));
          expect([wide, tall]).toEqual([1080, sizes[kind]]);
          expect(text).toContain(
            `at ${place}. My ${link.startsWith('?school') ? 'school' : 'district'} is`,
          );
          expect(text).toContain('How cooked are you?');
          expect(new URL(url).search).toBe(link);
        }
      } else {
        // A computer saves the picture and copies the link, and the button says so for a moment.
        await expect(story.or(pills.getByRole('button', { name: shareCopy.saved }))).toBeFocused();
        await expect.poll(async () => (await copied(page)).length, WAIT).toBe(1);
        await page.keyboard.press('Tab');
        const download = page.waitForEvent('download');
        await page.keyboard.press('Space');
        const file = await download;
        expect(file.suggestedFilename()).toMatch(/^snowlight-.+-chat\.png$/u);
        await expect(pills.getByRole('button', { name: shareCopy.saved }).last()).toBeFocused();
        // The PNG's own header says its size.
        const bytes = readFileSync(await file.path());
        expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, sizes.chat]);
        await expect.poll(() => copied(page)).toEqual([`${site.url}${link}`, `${site.url}${link}`]);
        expect(await kept()).toEqual([]);
      }
      // A finger's size, each.
      for (const pill of await pills.getByRole('button').all()) {
        expect((await pill.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      expect(errors).toEqual([]);
      await context.close();
    }
  });
}

test('without the stamp the page asks for nothing of it, and its first script never holds it', async ({
  browser,
}) => {
  for (const { link } of LINKS) {
    const seen = await visit(browser, 'phone', link, { on: false });
    await expect(seen.panel.locator('.number')).toHaveText('40%', WAIT);
    await settled(seen);
    await expect(seen.block).toHaveCount(0);
    expect(count(seen.asked, /habit/i)).toBe(0);
    expect(seen.errors).toEqual([]);
    await seen.context.close();
  }
  // The page and its first script carry not a word of it; their sizes are shell.spec.ts's.
  const outDir = path.join(site.root, 'site');
  const html = readFileSync(path.join(outDir, 'index.html'), 'utf8');
  const entry = /assets\/index-[\w-]+\.js/u.exec(html)?.[0] ?? '';
  const first = readFileSync(path.join(outDir, entry), 'utf8');
  for (const text of [html, first]) {
    for (const words of [PHRASE, 'predictions/habits', habitCopy.button, habitCopy.ask]) {
      expect(text).not.toContain(words);
    }
  }
});

test('a school of a district listed next door keeps its own row, and a pick moves the block on', async ({
  browser,
}) => {
  const seen = await visit(browser, 'desktop', LINKS[1].link, {});
  const { context, panel, block, asked } = seen;
  await expect(block.locator('.proof')).toContainText('This district had', WAIT);
  // From the district's list to its school: the same row, said of the school.
  await panel.getByRole('button', { name: HIGH.name }).click();
  await expect(panel.locator('h2')).toHaveText(HIGH.name, WAIT);
  await expect(block.locator('.proof')).toContainText('Its district had no school on 3 of 12');
  expect(count(asked, /predictions\/habits\//)).toBe(1);
  await context.close();
  const other = await visit(browser, 'desktop', `?school=${NEXT_DOOR.id}`, {});
  await expect(other.block.locator('.proof')).toContainText(
    'Its district had no school in the building on 8 of 11 storm days.',
    WAIT,
  );
  await other.context.close();
});

test('every phrase keeps to two lines, down to the narrowest phone', async ({ browser }) => {
  const { context, page, block } = await visit(browser, 'phone', LINKS[0].link, {});
  await expect(block).toBeVisible(WAIT);
  const all = [...Object.values(habitCopy.phrases).flat(), ...Object.values(habitCopy.closedToday)];
  // 320 px is the narrowest phone; 312 asks for 8 px to spare, 346 is the narrowest with large letters.
  for (const width of [312, 320, 346, 375]) {
    await page.setViewportSize({ width, height: 667 });
    const long = await block.locator('.phrase').evaluate(
      (line, phrases) =>
        phrases.filter((phrase) => {
          line.textContent = phrase;
          line.classList.toggle('is-short', phrase.length <= 16); // As HabitCard.svelte does.
          const lines = line.clientHeight / parseFloat(getComputedStyle(line).lineHeight);
          return lines > 2.1 || line.scrollWidth > line.clientWidth;
        }),
      all,
    );
    expect(long, `at ${String(width)} px`).toEqual([]);
  }
  await context.close();
});
