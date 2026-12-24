// Saves TikTok's own lists of trending songs a business may use, one file for each country.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { accountFor, ours } from './accounts.mjs';
import { explain } from './say.mjs';

export const COUNTRIES = [
  'US', 'CA', 'GB', 'IE', 'AU', 'NZ', 'ZA', 'PH', 'MX', 'BR', 'ES', 'FR', 'DE', 'IT', 'NL', 'SE', 'PL',
]; // prettier-ignore

/** Reads the 17 lists (100 songs each) into `folder` as c_US.json and so on. */
export async function songs(zernio, folder, { say }) {
  const accountId = accountFor(await ours(zernio.v2), 'tiktok').id;
  await mkdir(folder, { recursive: true });
  let good = true;
  for (const countryCode of COUNTRIES) {
    try {
      const { data, error } = await zernio.accounts.listTikTokCommercialMusic({
        path: { accountId },
        query: { countryCode },
      });
      if (error)
        throw new Error(typeof error.error === 'string' ? error.error : 'the list was refused');
      const tracks = data?.tracks ?? [];
      if (tracks.length === 0) throw new Error('the list came back empty');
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
