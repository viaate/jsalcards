// @vitest-environment node
/**
 * What a phone shows when somebody texts the site's link: the picture public/share-card.v2.png
 * (scripts/build-share-card.mjs), its title and its description (index.html; the lists of schools
 * and /about/, src/pages/render.ts). It is the same on every day and for every school a link
 * opens, so nothing of it says a chance, a number or a closing.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import indexHtml from '../index.html?raw';
import { copy } from '../src/copy';
import { frontLinksCopy } from '../src/copy-front-links';
import { buildPages } from '../src/pages/build';
import { PREVIEW_PICTURE } from '../src/pages/render';
import { SITE } from '../src/pages/slug';
import { PRECACHE_GLOBS } from '../src/pwa/config';
import { NO_FIXES, detailsIndex, meta, shard } from './fixtures/school-pages';

const WEB = path.join(import.meta.dirname, '..');
const file = (name: string): Buffer => readFileSync(path.join(WEB, ...name.split('/')));

/** scripts/build-share-card.mjs, a plain Node module; this is the slice of it the test uses. */
const script = (await import(
  /* @vite-ignore */ path.join(WEB, 'scripts', 'build-share-card.mjs')
)) as {
  PICTURE: string;
  WIDTH: number;
  HEIGHT: number;
  SCALE: number;
  MOST_BYTES: number;
  pictureSvg: (icon: string, words: string) => string;
};

/** index.html's head without the waitlist, which the site serves. */
const open = indexHtml
  .split('<!-- waitlist:off:start -->')[1]
  ?.split('<!-- waitlist:off:end -->')[0];

describe('the picture of the site’s link (public/share-card.v2.png)', () => {
  const picture = file(`public/${script.PICTURE}`);

  it('is a PNG of 2400 by 1260, small enough for every app', async () => {
    expect(script.PICTURE).toBe('share-card.v2.png');
    const { format, width, height, hasAlpha } = await sharp(picture).metadata();
    expect({ format, width, height, hasAlpha }).toEqual({
      format: 'png',
      width: 2400,
      height: 1260,
      hasAlpha: false,
    });
    expect([script.WIDTH * script.SCALE, script.HEIGHT * script.SCALE]).toEqual([width, height]);
    // WhatsApp leaves out a picture over 300 kB.
    expect(script.MOST_BYTES).toBe(300_000);
    expect(picture.length).toBeLessThanOrEqual(script.MOST_BYTES);
  });

  it('is the app icon’s own snowflake over its hill, with the words in the snow alone', async () => {
    const ground = script.pictureSvg(file('scripts/logo/icon.svg').toString('utf8'), '');
    const drawn = await sharp(Buffer.from(ground), { density: 72 * script.SCALE })
      .removeAlpha()
      .raw()
      .toBuffer();
    const kept = await sharp(picture).removeAlpha().raw().toBuffer();
    expect(kept.length).toBe(drawn.length);
    const width = script.WIDTH * script.SCALE;
    // The rows of the words, from the top of the "S" to the foot of the "y".
    const [top, foot] = [845, 1185];
    let above = 0;
    let within = 0;
    for (let at = 0; at < kept.length; at += 3) {
      if ([0, 1, 2].every((i) => Math.abs((kept[at + i] ?? 0) - (drawn[at + i] ?? 0)) <= 8))
        continue;
      const row = Math.floor(at / 3 / width);
      if (row >= top && row < foot) within += 1;
      else above += 1;
    }
    // Elsewhere only edges differ, a pixel wide, where this drawing and Chromium's round apart: of
    // three million pixels about 3,400.
    expect(above).toBeLessThan(5_000);
    // The words' own ink.
    expect(within / (width * (foot - top))).toBeGreaterThan(0.2);
    // The words it was drawn with: run npm run build:share-card after changing them.
    expect(frontLinksCopy.previewPicture).toBe('Snow day?');
  });

  it('fails on an icon it does not know, and on words that are no plain question', () => {
    const icon = file('scripts/logo/icon.svg').toString('utf8');
    expect(() => script.pictureSvg(icon.replace('translate(512 604)', ''), '')).toThrow(/once/u);
    expect(() => script.pictureSvg(icon, '40% chance?')).toThrow(/plain words/u);
    expect(() => script.pictureSvg(icon, 'School is closed')).toThrow(/plain words/u);
  });

  it('is never in what the service worker keeps for the site: only other apps show it', () => {
    // Of the files at the root, those named here and the tab icons alone.
    expect(PRECACHE_GLOBS.filter((glob) => glob.includes('*') && !glob.includes('/'))).toEqual([
      'favicon-*.png',
    ]);
    expect(PRECACHE_GLOBS.some((glob) => glob.includes('share-card') || glob.includes('**'))).toBe(
      false,
    );
  });

  it('leaves the picture before it in place, which messages already sent point at', () => {
    expect(createHash('sha256').update(file('public/share-card.v1.png')).digest('hex')).toBe(
      '33a6465b8b11f2b83e499336407d48c169f12829dc99b9b4a4edde67e9936e8e',
    );
  });
});

describe('the words with the picture', () => {
  it('say what the site is for, and are true on every day', () => {
    expect(frontLinksCopy.previewTitle).toBe('Snowlight: see if school is closed');
    // One line of a message, on a phone.
    expect(frontLinksCopy.previewTitle.length).toBeLessThanOrEqual(40);
    for (const text of [
      frontLinksCopy.previewTitle,
      frontLinksCopy.previewPicture,
      copy.share.description,
    ]) {
      expect(text).not.toMatch(/\d|%|percent|chance|odds|today|tonight|tomorrow|right now/iu);
    }
    // No script ships the title: it is not in copy.ts.
    expect(JSON.stringify(copy)).not.toContain('see if school');
  });

  it('are in the front page, with the picture', () => {
    expect(open).toContain('<meta property="og:title" content="%copy.links.previewTitle%" />');
    expect(open).toContain('<meta property="og:description" content="%copy.share.description%" />');
    expect(open).toContain(
      `<meta property="og:image" content="https://snowlightmap.com/${script.PICTURE}" />`,
    );
    expect(open).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(open?.match(/property="og:image"/gu)).toHaveLength(1);
  });
});

describe('the pages beside the map', () => {
  const files = new Map<string, string>();
  buildPages(
    {
      meta: meta(),
      detailsIndex: detailsIndex(),
      shard: () => shard(),
      fixes: NO_FIXES,
      alike: [],
      css: '/pages/abc123.css',
      closings: null,
      predictions: null,
      standing: null,
      builtAt: new Date('2026-12-28T12:00:00Z'),
    },
    (name, content) => files.set(name, content),
  );
  const pages = [...files].filter(([name]) => name.endsWith('/index.html'));
  const lists = ['about', 'snow-day-chance', 'schools', 'schools/ks', 'schools/mo'].map(
    (at) => `${at}/index.html`,
  );

  it('/about/ and the lists show the same picture, under their own title', () => {
    expect(PREVIEW_PICTURE).toBe(`/${script.PICTURE}`);
    for (const name of lists) {
      const head = files.get(name)?.split('</head>')[0] ?? '';
      const title = /<title>([^<]+)<\/title>/u.exec(head)?.[1];
      expect(title, name).toBeTruthy();
      expect(head, name).toContain(
        `<meta property="og:title" content="${title ?? ''}"><meta property="og:image" content="${SITE}${PREVIEW_PICTURE}"><meta name="twitter:card" content="summary_large_image">`,
      );
    }
  });

  it('a school’s and a district’s page name the picture alone: there are 136,000 of them, near the site’s size limit', () => {
    const others = pages.filter(([name]) => !lists.includes(name));
    // Five schools and two districts.
    expect(others).toHaveLength(7);
    for (const [name, html] of others) {
      expect(html, name).toContain(
        `<meta property="og:image" content="https://snowlightmap.com${PREVIEW_PICTURE}">`,
      );
      expect(html.match(/og:|twitter:/gu), name).toEqual(['og:']);
    }
  });
});
