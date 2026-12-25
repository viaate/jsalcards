/**
 * The street map's tiles, each fetched once: every browser of a film gets it from here, and so does
 * the next film of the same place. A page whose requests are watched keeps none by itself, so
 * without this each browser would wait for the same megabytes each time the camera comes by.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as rest } from 'node:timers/promises';

import type { Page } from '@playwright/test';

/** A tile of one edition of the map: `.../20261220_080001_pt/14/4775/6190.pbf`. It never changes. */
export const isTile = ({ pathname }: URL): boolean =>
  /\/\d{8}_\w+\/\d+\/\d+\/\d+\.pbf$/u.test(pathname);

const TRIES = 3;

async function load(url: string): Promise<Buffer> {
  for (let left = TRIES - 1; ; left--) {
    try {
      const answer = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!answer.ok) throw new Error(`${url}: ${String(answer.status)}`);
      return Buffer.from(await answer.arrayBuffer());
    } catch (error) {
      if (left === 0) throw error;
      await rest(400);
    }
  }
}

/** Answers with a tile's bytes, kept in `cache`. */
export function tileKeeper(cache: string): (url: string) => Promise<Buffer> {
  const known = new Map<string, Promise<Buffer>>();
  const get = async (url: string): Promise<Buffer> => {
    const file = join(cache, `${createHash('sha256').update(url).digest('hex').slice(0, 24)}.pbf`);
    if (existsSync(file)) return readFileSync(file);
    const bytes = await load(url);
    mkdirSync(cache, { recursive: true });
    // Whole or not at all: another film may be reading it.
    const part = `${file}.${String(process.pid)}`;
    writeFileSync(part, bytes);
    renameSync(part, file);
    return bytes;
  };
  return (url) => {
    const kept = known.get(url);
    if (kept !== undefined) return kept;
    const coming = get(url);
    known.set(url, coming);
    // One that failed is asked for again.
    coming.catch(() => known.delete(url));
    return coming;
  };
}

/** Gives `page` its tiles from `tile`, those of `hosts` only. */
export async function giveTiles(
  page: Page,
  hosts: readonly string[],
  tile: (url: string) => Promise<Buffer>,
): Promise<void> {
  if (hosts.length === 0) return;
  await page.route(
    (url) => hosts.includes(url.hostname) && isTile(url),
    async (route) => {
      let body: Buffer;
      try {
        body = await tile(route.request().url());
      } catch {
        // The map says that a part of it is missing, and the film stops there.
        await route.abort();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/vnd.mapbox-vector-tile',
        headers: { 'access-control-allow-origin': '*' },
        body,
      });
    },
  );
}
