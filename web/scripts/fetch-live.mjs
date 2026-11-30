#!/usr/bin/env node
// @ts-check
/**
 * Fetches the live files the school pages are built with (tools/school-pages.ts), just before
 * the site's build: live/closings.json and predictions/latest.json from the live root, into a
 * folder laid out as the live host serves them (default .live/, which git ignores and the build
 * never ships). Each must parse as JSON; one that cannot be had is a ::warning:: and is left out,
 * and the pages then say the status or chance is on the live map. It never fails the build.
 *
 *   node scripts/fetch-live.mjs --root <live root, ending in /> [--out <dir>]
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** The files, as the live host and the pages name them. */
export const LIVE_FILES = ['live/closings.json', 'predictions/latest.json'];
/** How long one file may take. */
const TIMEOUT_MS = 60_000;

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {{ root: string, out: string }} */
  const args = { root: '', out: '.live' };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = argv[i + 1] ?? '';
    if (flag === '--root') args.root = value;
    else if (flag === '--out') args.out = value;
    else throw new Error(`unknown option ${String(flag)}`);
    i++;
  }
  return args;
}

/** @param {string} message */
function warn(message) {
  process.stdout.write(`::warning::fetch-live: ${message}\n`);
}

/**
 * Fetches each file under `root` into `out`; returns how many were written.
 * @param {string} root @param {string} out @param {typeof fetch} [fetchImpl]
 */
export async function fetchLive(root, out, fetchImpl = fetch) {
  rmSync(out, { recursive: true, force: true });
  if (!/^https:\/\/[^/]+\/(?:.*\/)?$/u.test(root)) {
    warn(`no live root to read (${JSON.stringify(root)}): the pages are built without live files`);
    return 0;
  }
  let written = 0;
  for (const file of LIVE_FILES) {
    const url = new URL(file, root).href;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetchImpl(url, {
        signal: controller.signal,
        headers: { 'cache-control': 'no-cache' },
      });
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
      const text = await response.text();
      JSON.parse(text);
      const target = join(out, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text);
      written++;
    } catch (error) {
      warn(
        `${url}: ${error instanceof Error ? error.message : String(error)}; the pages leave it out`,
      );
    } finally {
      clearTimeout(timer);
    }
  }
  return written;
}

const invoked = process.argv[1];
if (invoked !== undefined && resolve(invoked) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const written = await fetchLive(args.root, resolve(args.out));
  process.stdout.write(
    `fetch-live: ${String(written)} of ${String(LIVE_FILES.length)} files in ${args.out}\n`,
  );
}
