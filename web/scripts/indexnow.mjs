#!/usr/bin/env node
// @ts-check
/**
 * Tells IndexNow which addresses the deploy that just ended changed (docs/school-pages.md,
 * "Telling search engines"): the ones the build picked (tools/indexnow.ts pickAddresses), kept in
 * <folder>/indexnow.json, in one request. Run by preview.yml's deploy job alone, after the site is
 * live, and only while web/indexnow.json says "on": true. It sends nothing from any branch but the
 * default one, nor from a copy of the repository, nor for a pull request, nor from a computer that
 * is not GitHub's; it never tries twice, not in a run started again by hand either; and whatever
 * happens it exits 0, so it can never fail a deploy.
 *
 *   node scripts/indexnow.mjs <folder> [--dry]
 *
 * --dry says what it would send, and sends nothing.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ENDPOINT = 'https://api.indexnow.org/indexnow';
const SITE = 'https://snowlightmap.com';
/** The repository the site is deployed from. */
const REPOSITORY = 'viaate/jsalcards';
/** The most addresses one request may hold (indexnow.org), and the most of a day (tools/indexnow.ts). */
const MOST = 10_000;
/** The switch and the key. */
const SETTINGS = fileURLToPath(new URL('../indexnow.json', import.meta.url));
/** How long the one request may take. */
const TIMEOUT_MS = 30_000;

/** @param {string} file @returns {unknown} */
function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Why nothing may be sent from here, or null where it may: the first try of a run of this
 * repository's default branch, on GitHub, and not a pull request's. A run started again could send
 * the same addresses twice while the day counts them once, so it sends none: engines find them by
 * the sitemaps.
 * @param {Readonly<Record<string, string | undefined>>} env
 */
export function refusal(env) {
  if (env.GITHUB_ACTIONS !== 'true') return 'not a GitHub run';
  if (env.GITHUB_REPOSITORY !== REPOSITORY) return 'another repository';
  if (env.GITHUB_RUN_ATTEMPT !== '1') return 'a run started again';
  if ((env.GITHUB_EVENT_NAME ?? '').startsWith('pull_request')) return 'a pull request';
  const branch = env.DEFAULT_BRANCH ?? '';
  if (branch === '' || env.GITHUB_REF !== `refs/heads/${branch}`) return 'not the default branch';
  return null;
}

/**
 * The request for a build's pick, or why there is none.
 * @param {unknown} settings web/indexnow.json
 * @param {unknown} record <folder>/indexnow.json
 * @returns {{ body: { host: string, key: string, keyLocation: string, urlList: string[] } } | { none: string }}
 */
export function requestFor(settings, record) {
  const { on, key } = /** @type {{ on?: unknown, key?: unknown }} */ (settings ?? {});
  if (on !== true) return { none: 'switched off (web/indexnow.json)' };
  if (typeof key !== 'string' || !/^[0-9a-f]{32}$/u.test(key)) return { none: 'no key' };
  const { urls } = /** @type {{ urls?: unknown }} */ (record ?? {});
  if (!Array.isArray(urls)) return { none: 'no record of what changed' };
  const urlList = urls.filter((url) => typeof url === 'string' && url.startsWith(`${SITE}/`));
  if (urlList.length === 0) return { none: 'nothing changed' };
  if (urlList.length > MOST) return { none: `${String(urlList.length)} addresses, over the limit` };
  return {
    body: { host: new URL(SITE).host, key, keyLocation: `${SITE}/${key}.txt`, urlList },
  };
}

/**
 * @param {string} folder @param {boolean} dry
 * @param {Readonly<Record<string, string | undefined>>} env
 * @param {(url: string, init: RequestInit) => Promise<Response>} [fetchImpl]
 * @param {unknown} [settings] web/indexnow.json's own where left out
 * @returns {Promise<string>} what happened, for the log
 */
export async function tell(folder, dry, env, fetchImpl = fetch, settings = readJson(SETTINGS)) {
  const request = requestFor(settings, readJson(join(folder, 'indexnow.json')));
  if ('none' in request) return `sent nothing: ${request.none}`;
  const count = `${String(request.body.urlList.length)} addresses`;
  if (dry) return `would send ${count}`;
  const refused = refusal(env);
  if (refused !== null) return `sent nothing: ${refused}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(request.body),
      signal: controller.signal,
    });
    return `sent ${count}: the answer was ${String(response.status)}`;
  } catch (error) {
    return `could not send ${count}: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    clearTimeout(timer);
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const folder = args.find((arg) => !arg.startsWith('--')) ?? '.pages';
  const said = await tell(folder, args.includes('--dry'), process.env).catch((error) => {
    return `stopped: ${error instanceof Error ? error.message : String(error)}`;
  });
  process.stdout.write(`::notice::IndexNow: ${said}\n`);
}
