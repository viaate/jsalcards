#!/usr/bin/env node
// @ts-check
/**
 * Builds the picture a phone shows when somebody texts the site's link: `npm run build:share-card`.
 *
 * Input: the app icon (scripts/logo/icon.svg), the words in src/copy-front-links.ts
 * (previewPicture) and the site's own Geist file, as the package ships it.
 * Output, committed: public/share-card.v2.png, 2400 x 1260, the picture's 1200 x 630 at twice its
 * size. index.html names it (og:image), and so do /about/ and the lists of schools
 * (src/pages/render.ts PREVIEW_PICTURE).
 *
 * It is one picture for every link and every day, so nothing in it says that a school is closed,
 * no number is in it, and no date. It is the icon seen wider: icon.svg with its view, its hill and
 * its crystal moved (PICTURE_EDITS), so the snowflake is always the logo's own, and the words are
 * set in the snow as the school cards set their big line (BIG in src/ui/share-card.ts).
 *
 * The name carries a version. An app keeps the picture it fetched for a link, so a new picture
 * needs a new name, and an old name goes on answering: messages already sent point at
 * public/share-card.v1.png, the site's first one, which is why that file stays.
 *
 * Chromium draws it, since the words need the variable font. It draws a shade with noise of one
 * step in 255, which a PNG packs badly, so each row of plain sky and of plain snow is then given
 * its one color (calm): the file is 100 kB, a third as large. Some apps show no picture over
 * 300 kB (MOST_BYTES).
 *
 * --check draws it again and exits 1 if the committed picture is another one to the eye: another
 * Chromium may shade an edge a little differently, so up to MOST_CHANGED of its pixels may.
 *
 *   node scripts/build-share-card.mjs [--check]
 */
/* global document -- the page's own, inside page.evaluate */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const ICON = join(WEB, 'scripts', 'logo', 'icon.svg');
const FONT = join(
  WEB,
  'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
);

/** The picture, under public/. */
export const PICTURE = 'share-card.v2.png';
/** The picture's shape, and how many pixels each unit of it is. */
export const WIDTH = 1200;
export const HEIGHT = 630;
export const SCALE = 2;
/** The most the file may be: WhatsApp, for one, leaves out a larger picture. */
export const MOST_BYTES = 300_000;

/** The sky's own dark, for the words in the snow. */
const INK = '#0b0f17';

/** How far a channel may be from the drawing before --check counts the pixel, of 255. */
const NEAR = 8;
/** The most of the pixels --check lets differ. */
const MOST_CHANGED = 0.002;

/**
 * What turns icon.svg into the picture: the wider view, the hill run across it (its crest 62 above
 * its ends), the crystal at 0.55 of the icon's size over the crest, and the breath of sky between
 * the two as in the icon (50 of its units, 27.5 here). The crystal is cut at the snow by a mask,
 * not a clip, so its arms are cut as one shape.
 * @type {ReadonlyArray<readonly [string, string]>}
 */
const PICTURE_EDITS = Object.freeze([
  [
    'viewBox="0 0 1024 1024"',
    `width="${String(WIDTH)}" height="${String(HEIGHT)}" viewBox="0 0 ${String(WIDTH)} ${String(HEIGHT)}"`,
  ],
  ['y1="732.4" x2="0" y2="1024"', `y1="362" x2="0" y2="${String(HEIGHT)}"`],
  [
    '<clipPath id="above"><path d="M0 742Q512 590 1024 742V0H0Z"/></clipPath>',
    `<mask id="above" maskUnits="userSpaceOnUse" x="0" y="0" width="${String(WIDTH)}" height="${String(HEIGHT)}"><path fill="#fff" d="M0 396.5Q600 272.5 1200 396.5V0H0Z"/></mask>`,
  ],
  ['<rect width="1024" height="1024"', `<rect width="${String(WIDTH)}" height="${String(HEIGHT)}"`],
  ['clip-path="url(#above)"', 'mask="url(#above)"'],
  ['translate(512 604)', 'translate(600 300.4) scale(0.55)'],
  ['M0 792Q512 640 1024 792V1024H0Z', `M0 424Q600 300 1200 424V${String(HEIGHT)}H0Z`],
]);

/**
 * The picture as an SVG, from icon.svg's text, with `words` in the snow; without them, the ground
 * alone. Each edit must find its text exactly once: a redrawn icon.svg fails here, never quietly
 * gives another picture.
 * @param {string} icon
 * @param {string} words
 */
export function pictureSvg(icon, words) {
  let out = icon;
  for (const [from, to] of PICTURE_EDITS) {
    const found = out.split(from).length - 1;
    if (found !== 1) {
      throw new Error(
        `build-share-card: icon.svg should hold ${JSON.stringify(from)} once, and holds it ${String(found)} times`,
      );
    }
    out = out.replace(from, () => to);
  }
  if (words === '') return out;
  if (!/^[\p{L} ]+\?$/u.test(words)) {
    throw new Error(`build-share-card: the picture asks a question in plain words, not ${words}`);
  }
  // The question mark stands off a little. The words' ink, not their advance, is in the middle: x
  // is 5 to the left of it.
  const text = `<text x="595" y="562" text-anchor="middle" fill="${INK}">${words.slice(0, -1)}<tspan dx="4.14">?</tspan></text>`;
  return out.replace('</svg>', () => `${text}</svg>`);
}

/**
 * The middle of some values: of an even count, the mean of the two in the middle, a half to the
 * even side.
 * @param {number[]} values
 */
function middle(values) {
  values.sort((a, b) => a - b);
  const last = values.length - 1;
  const mean = ((values[last >> 1] ?? 0) + (values[(last + 1) >> 1] ?? 0)) / 2;
  return Number.isInteger(mean) ? mean : 2 * Math.round(mean / 2);
}

/**
 * Each row's plain sky, and its plain snow, in that row's one color. What is near neither, and
 * every edge, stays as drawn.
 * @param {Buffer} data raw RGB pixels, changed in place
 * @param {number} width
 */
export function calm(data, width) {
  const row = width * 3;
  for (let start = 0; start < data.length; start += row) {
    for (const plain of [
      (/** @type {number} */ sum) => sum < 90,
      (/** @type {number} */ sum) => sum > 540,
    ]) {
      /** @type {[number[], number[], number[]]} */
      const seen = [[], [], []];
      for (let at = start; at < start + row; at += 3) {
        const [r = 0, g = 0, b = 0] = data.subarray(at, at + 3);
        if (!plain(r + g + b)) continue;
        seen[0].push(r);
        seen[1].push(g);
        seen[2].push(b);
      }
      if (seen[0].length < 40) continue;
      const color = seen.map(middle);
      for (let at = start; at < start + row; at += 3) {
        if (color.every((value, i) => Math.abs((data[at + i] ?? 0) - value) <= 2)) {
          data.set(color, at);
        }
      }
    }
  }
}

/**
 * The picture's raw RGB pixels, as Chromium draws `svg` with the site's face.
 * @param {string} svg
 */
async function draw(svg) {
  const { chromium } = await import('@playwright/test');
  const font = (await readFile(FONT)).toString('base64');
  // Letters as a phone or a Mac sets them, never each fitted to a whole pixel.
  const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
  try {
    const page = await browser.newPage({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: SCALE,
    });
    await page.setContent(
      `<!doctype html><style>@font-face{font-family:Geist;font-weight:100 900;src:url(data:font/woff2;base64,${font})}
      body{margin:0}svg{display:block}text{font:700 188px Geist;letter-spacing:-.038em;word-spacing:.07em}</style>${svg}`,
    );
    const faces = await page.evaluate(
      async () => (await document.fonts.load('700 188px Geist')).length,
    );
    if (faces !== 1) throw new Error('build-share-card: the Geist file did not load');
    const { data } = await sharp(await page.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return data;
  } finally {
    await browser.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== '--check');
  if (unknown.length > 0) {
    throw new Error(`build-share-card: unknown arguments: ${unknown.join(' ')}. Usage: [--check]`);
  }
  const { frontLinksCopy } = await import('../src/copy-front-links.ts');
  const width = WIDTH * SCALE;
  const height = HEIGHT * SCALE;
  const pixels = await draw(
    pictureSvg(await readFile(ICON, 'utf8'), frontLinksCopy.previewPicture),
  );
  if (pixels.length !== width * height * 3) {
    throw new Error(`build-share-card: drew ${String(pixels.length)} bytes of pixels`);
  }
  calm(pixels, width);

  const file = join(WEB, 'public', PICTURE);
  if (args.includes('--check')) {
    const kept = await sharp(file).removeAlpha().raw().toBuffer();
    let changed = kept.length === pixels.length ? 0 : width * height;
    for (let at = 0; changed < width * height && at < pixels.length; at += 3) {
      if ([0, 1, 2].some((i) => Math.abs((kept[at + i] ?? 0) - (pixels[at + i] ?? 0)) > NEAR)) {
        changed += 1;
      }
    }
    console.log(`build-share-card: ${String(changed)} pixels of ${PICTURE} differ`);
    if (changed > width * height * MOST_CHANGED) {
      console.error(`build-share-card: out of date. Run npm run build:share-card.`);
      process.exitCode = 1;
    }
    return;
  }
  const png = await sharp(pixels, { raw: { width, height, channels: 3 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true, palette: false })
    .toBuffer();
  if (png.length > MOST_BYTES) {
    throw new Error(`build-share-card: ${String(png.length)} bytes, over ${String(MOST_BYTES)}`);
  }
  await writeFile(file, png);
  console.log(`wrote public/${PICTURE} (${String(png.length)} bytes)`);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
