// The id of the school the site's list has nearest to a place: node near.mjs <lat> <lon>
const at = process.argv.slice(2).map(Number);
const SITE = 'https://snowlightmap.com/data/';
const files = (await (await fetch(`${SITE}files.json`)).json()).files;
const bytes = new DataView(await (await fetch(SITE + files['schools/points.bin'])).arrayBuffer());
let [best, far] = [-1, Infinity];
for (let i = 0; i < bytes.getUint32(8, true); i += 1) {
  const o = 16 + i * 13;
  const d = ((bytes.getInt32(o, true) / 1e6 - at[1]) * 0.71) ** 2 + (bytes.getInt32(o + 4, true) / 1e6 - at[0]) ** 2;
  if (d < far) [best, far] = [i, d];
}
const index = await (await fetch(SITE + files['schools/details/index.json'])).json();
const each = Math.ceil(index.directory.schools / index.shards);
const shard = await (await fetch(`${SITE}schools/details/${index.files[Math.floor(best / each)]}`)).json();
process.stdout.write(`${shard.rows[best - shard.first][0]}\n`);
