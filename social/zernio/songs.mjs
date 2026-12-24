// Saves TikTok's own lists of trending songs a business may use, one file for each country.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { accountFor, ours } from './accounts.mjs';
import { explain } from './say.mjs';

export const COUNTRIES = [
  'US', 'CA', 'GB', 'IE', 'AU', 'NZ', 'ZA', 'PH', 'MX', 'BR', 'ES', 'FR', 'DE', 'IT', 'NL', 'SE', 'PL',
]; // prettier-ignore

/** The songs of one country's list. Throws when it does not read. */
async function tracksOf(zernio, accountId, countryCode) {
  const { data, error } = await zernio.accounts.listTikTokCommercialMusic({
    path: { accountId },
    query: { countryCode },
  });
  if (error) throw new Error(typeof error.error === 'string' ? error.error : 'the list was refused');
  const tracks = data?.tracks ?? [];
  if (tracks.length === 0) throw new Error('the list came back empty');
  return tracks;
}

/**
 * Whether a song of songs.json is still on one of the lists it was picked from: true, false, or null
 * when one of them did not read. Each list is read once, and only when it is asked for.
 */
export function onLists(zernio) {
  const clips = new Map();
  let account;
  const read = async (countryCode) => {
    try {
      account ??= ours(zernio.v2).then((found) => accountFor(found, 'tiktok').id);
      const tracks = await tracksOf(zernio, await account, countryCode);
      return new Set(tracks.map((track) => track.clip?.id));
    } catch {
      return null;
    }
  };
  return async ({ clip, lists }) => {
    let known = true;
    for (const [countryCode] of lists.map((list) => list.split(' '))) {
      if (!clips.has(countryCode)) clips.set(countryCode, await read(countryCode));
      const there = clips.get(countryCode);
      if (there?.has(clip)) return true;
      if (there === null) known = false;
    }
    return known ? false : null;
  };
}

/** Reads the 17 lists (100 songs each) into `folder` as c_US.json and so on. */
export async function songs(zernio, folder, { say }) {
  const accountId = accountFor(await ours(zernio.v2), 'tiktok').id;
  await mkdir(folder, { recursive: true });
  let good = true;
  for (const countryCode of COUNTRIES) {
    try {
      const tracks = await tracksOf(zernio, accountId, countryCode);
      await writeFile(join(folder, `c_${countryCode}.json`), `${JSON.stringify({ tracks })}\n`);
      say(
        `${countryCode}: ${tracks.length} songs, ${tracks.filter((t) => t.clip?.id).length} with a clip`,
      );
    } catch (error) {
      good = false;
      say(`${countryCode}: ${explain(error)}`);
    }
  }
  return good;
}
