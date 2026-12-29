// notice.mjs <picture.png>...
//
// Whether iOS has laid one of its own notices over a picture of the simulator's screen: the banner that slides
// down over the app with Settings' icon at its start. In iOS app run 51870381920 it was "Ready for Apple
// Intelligence", some three minutes after the boot; it stood over light-myschool-closed for the one moment that
// picture was taken, and its shadow darkened the school's marker (#2093d8 for #1d9be6). notice.sh asks this of each
// picture, and takes it again once the notice has gone.
//
// It looks for the icon alone, a gray square of 38 pt with a white gear, in the top 200 pt, wherever it is there,
// in either look and at any brightness: the picture's top in cells of 2 pt against the icon's own 19 x 19 cells
// (GEAR, read from that run's picture), by how closely the two rise and fall together (1 is the same). The icon's
// edge and corners are left out: they show the notice's own ground, white in the light look and near black in the
// dark one, and with them a dark picture gave 0.51 and was called clear (dark-callit-town, iOS app run 52462306571).
// That picture gives 1.00, as does the first run's light one; of 2,931 pictures without a notice, in both looks
// (app, map, the iPad's and iOS 27's), none gives more than 0.65.
// It judges no color of the app and loosens none: a picture it calls clear is held to its points as ever.
// What it does not see: a notice of another app, and one still sliding in or out over the top edge.
//
// It prints one line for each picture with a notice, and ends with 10 when there is one, with 0 when there is
// none, and with 1 when a picture cannot be read. Node alone, so that it needs no build on the Mac.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { inflateSync, constants } from 'node:zlib';

/** How much of the picture is looked at, from its top, in points. */
const DEPTH = 200;
/** The icon's side in cells of 2 pt. */
const SIDE = 19;
/** From here the picture's cells are the icon. */
const ALIKE = 0.8;
/** The icon's cells, row by row, each its lightness. */
const GEAR = '9fXr0cO9urm4t7a0s7O3w+D19fXesaqqqqqqqquqqqqqqqqs0Pbqrqenp6q0uNXb1rayqaenp6nhzaKiorLA3PHv5/Dv17qvoqKiv7menq6/8vbQnKafqdfttqmdnquumZy57sXK48bJxriYxOivmpmgp5Sj09GPxe25lqC5vJTWyJ2UmqGPpOactbWn4ZCPj7eppOKajpacisXkjL2WidHRm46ft67ntYeTlofJ1o+5iYW9kePk5/Dn4LiEj4+AvNqDso2AzMKIfI+nl9ytfYyJfJDSjZyjmtF5e32rmJXPh3qJg3eHtrl3o96je4unn3jDrn92hn5zdZPKrbPGl6OfjnSux4pycoWBbm5+j8K9p3B3c4m4woh4bW6KlGlpaXiFoLW+u8W8oYF0aGlpoMlmZGRkZnBylZyUcW1kY2Rka9b0pWNhYWFhYF5gXl9gYWFhaLf49PPIjnRpZ2lrbG5wcXaBntf6+Q==';

/** How round the icon's corners are, in cells. */
const ROUND = 5;
/** The icon's own cells, by their place in GEAR. Not its edge and its corners: what is seen there is the notice itself, white in the
 * light look and near black in the dark one. */
const OWN = Array.from({ length: SIDE * SIDE }, (_, i) => i).filter((i) => {
  const off = (at) => Math.max(0, ROUND - 0.5 - at, at + ROUND + 0.5 - SIDE);
  return Math.hypot(off(i % SIDE), off(Math.floor(i / SIDE))) < ROUND - 0.5;
});

/** The lightness of the picture's top, one number a point: {wide, high, light}. */
export function top(png) {
  if (png.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let at = 8;
  let head = null;
  const parts = [];
  while (at + 8 <= png.length) {
    const size = png.readUInt32BE(at);
    const kind = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + size);
    if (kind === 'IHDR') head = body;
    if (kind === 'IDAT') parts.push(body);
    if (kind === 'IEND') break;
    at += 12 + size;
  }
  if (!head) throw new Error('no header');
  const width = head.readUInt32BE(0);
  const height = head.readUInt32BE(4);
  const [depth, color, , , interlaced] = head.subarray(8);
  const channels = { 2: 3, 6: 4 }[color];
  if ((depth !== 8 && depth !== 16) || !channels || interlaced) throw new Error(`a PNG of a kind not read here (${depth} bits, color ${color})`);
  const step = channels * (depth / 8);
  const row = width * step;
  // Two pixels a point on an iPad, whose screen is 744 pt wide or wider; three on every iPhone.
  const scale = width / 2 >= 744 ? 2 : 3;
  const wide = Math.floor(width / scale);
  const high = Math.min(DEPTH, Math.floor(height / scale));
  const raw = inflateSync(Buffer.concat(parts), { finishFlush: constants.Z_SYNC_FLUSH });
  if (raw.length < high * scale * (row + 1)) throw new Error('the PNG is cut short');
  const light = new Float64Array(wide * high);
  let before = new Uint8Array(row);
  for (let y = 0; y < high * scale; y++) {
    const start = y * (row + 1);
    const filter = raw[start];
    const line = Uint8Array.from(raw.subarray(start + 1, start + 1 + row));
    for (let i = 0; i < row; i++) {
      const left = i >= step ? line[i - step] : 0;
      const up = before[i];
      const corner = i >= step ? before[i - step] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const near = left + up - corner;
        const a = Math.abs(near - left);
        const b = Math.abs(near - up);
        const c = Math.abs(near - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      line[i] += guess;
    }
    const to = Math.floor(y / scale) * wide;
    const size = depth / 8;
    for (let x = 0; x < wide * scale; x++) {
      const p = x * step;
      light[to + Math.floor(x / scale)] += (line[p] + line[p + size] + line[p + 2 * size]) / (3 * scale * scale);
    }
    before = line;
  }
  return { wide, high, light };
}

/** Where the picture's top is most like the icon: {alike, x, y}, x and y in points. */
export function likest({ wide, high, light }) {
  const count = OWN.length;
  const gear = Buffer.from(GEAR, 'base64');
  // The icon less its mean, and its length then: so the place's own mean falls out of the sum.
  const icon = Float64Array.from(OWN, (i) => gear[i]);
  const mean = icon.reduce((sum, one) => sum + one, 0) / count;
  let length = 0;
  for (let i = 0; i < count; i++) {
    icon[i] -= mean;
    length += icon[i] * icon[i];
  }
  length = Math.sqrt(length);
  // Each cell of 2 pt, by the point it begins at.
  const cells = new Float64Array(wide * high);
  for (let y = 0; y + 1 < high; y++) {
    for (let x = 0; x + 1 < wide; x++) {
      const at = y * wide + x;
      cells[at] = (light[at] + light[at + 1] + light[at + wide] + light[at + wide + 1]) / 4;
    }
  }
  // How far each of the icon's cells is from its first, in points of this picture.
  const steps = Int32Array.from(OWN, (i) => 2 * Math.floor(i / SIDE) * wide + 2 * (i % SIDE));
  let best = { alike: 0, x: 0, y: 0 };
  for (let y = 0; y + 2 * SIDE <= high; y++) {
    for (let x = 0; x + 2 * SIDE <= wide; x++) {
      const from = y * wide + x;
      let sum = 0;
      let all = 0;
      let squares = 0;
      for (let i = 0; i < count; i++) {
        const one = cells[from + steps[i]];
        sum += icon[i] * one;
        all += one;
        squares += one * one;
      }
      const here = Math.sqrt(Math.max(0, squares - (all * all) / count));
      // A place with next to nothing drawn on it is not the icon, whatever its faint shades do.
      if (here < 4 * SIDE) continue;
      const alike = sum / (length * here);
      if (alike > best.alike) best = { alike, x, y };
    }
  }
  return best;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.argv.slice(2);
  const all = paths[0] === '--all';
  if (all) paths.shift();
  let status = paths.length ? 0 : 1;
  for (const path of paths) {
    try {
      const { alike, x, y } = likest(top(readFileSync(path)));
      const there = alike >= ALIKE;
      if (there && status === 0) status = 10;
      if (there || all) console.log(`${path}: ${there ? "a notice of iOS's own, its icon" : 'no notice; the likest place is'} at ${x}, ${y} pt (${alike.toFixed(2)})`);
    } catch (error) {
      status = 1;
      console.log(`${path}: cannot be read: ${error.message}`);
    }
  }
  process.exit(status);
}
