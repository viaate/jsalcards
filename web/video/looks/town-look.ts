/**
 * "In this town": one shot for each sentence, cut hard on the song's beat. The town at night from
 * above, the story's own shots (town-plays.ts), the drop onto the real place, the ending all our
 * videos share, and the line that follows it in each of these (town-night.ts). Captions, address and
 * cuts are the same for every story.
 */
import { mercator } from '../camera.ts';
import type { TownJob } from '../spoken-job.ts';
import { CREDIT, openStreet } from '../street.ts';
import { clockOf, pushAt } from '../town-time.ts';
import type { Now } from '../town-time.ts';
import { clamp, smooth } from './look.ts';
import type { Look } from './look.ts';
import type { Frame, Point, Seat } from './play.ts';
import { drawCity, drawEdge, mix, readCity, sightOf } from './town-ground.ts';
import type { Sight } from './town-ground.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownShot } from './town-play.ts';
import { TOWN_PLAYS } from './town-plays.ts';
import {
  THUMB_DOWN,
  drawAddress,
  drawCaption,
  drawCredit,
  drawName,
  drawSign,
  drawThumbnail,
  nameBox,
  postOf,
} from './town-type.ts';
import type { Post } from './town-type.ts';
import { NIGHT_CAPTIONS, openNight } from './town-night.ts';

const W = 1080;
const H = 1920;
/** Where the street tiles end, and with them the credit. */
const STREETS = 6.9;
/** Seconds of the drop onto the real place. */
const DROP = 1.3;
/** The middle of the captions, from the top. */
const CAPTIONS = 0.46;
/** Where the middle of the sign's panel stands: under the captions, or over them. */
const SIGN = { town: { x: 158, y: 378 }, real: { x: 180, y: 186 } };

const degrees = ([x, y]: Point): { lon: number; lat: number } => ({
  lon: x * 360 - 180,
  lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
});

/** A dark floor with a pool of light where the shot looks, and lines a meter apart. */
function drawFloor(g: CanvasRenderingContext2D, sight: Sight, { on, scale }: Stage): void {
  const [px, py, deep] = sight.see(on);
  g.fillStyle = '#050608';
  g.fillRect(0, 0, W, H);
  g.save();
  const [, far] = sight.see([on[0], on[1] - 0.5]);
  const [, near] = sight.see([on[0], on[1] + 0.5]);
  const flat = clamp((near - far) / Math.max(1, scale * 3));
  g.translate(px, py);
  g.scale(1, Math.max(0.06, flat));
  const reach = Math.min(1500, Math.max(760, 3.4 * scale * 3));
  const pool = g.createRadialGradient(0, 0, 0, 0, 0, reach);
  pool.addColorStop(0, 'rgb(104 88 72)');
  pool.addColorStop(0.35, 'rgb(62 53 46)');
  pool.addColorStop(0.7, 'rgb(24 22 22)');
  pool.addColorStop(1, 'rgb(5 6 8)');
  g.fillStyle = pool;
  g.fillRect(-reach, -reach, reach * 2, reach * 2);
  g.restore();
  // Lines on it, so a moving camera is seen to move.
  g.save();
  g.lineWidth = 2;
  const wide = Math.ceil(Math.min(14, reach / 3 / scale));
  const [cx, cy] = [Math.round(on[0]), Math.round(on[1])];
  for (let i = -wide; i <= wide; i++) {
    for (let k = -wide; k < wide; k++) {
      for (const [a, b] of [
        [
          [cx + i, cy + k],
          [cx + i, cy + k + 1],
        ],
        [
          [cx + k, cy + i],
          [cx + k + 1, cy + i],
        ],
      ] as const) {
        const off = Math.hypot((a[0] + b[0]) / 2 - on[0], (a[1] + b[1]) / 2 - on[1]) / wide;
        const [ax, ay, ad] = sight.see(a);
        const [bx, by, bd] = sight.see(b);
        if (off > 1 || ad < deep * 0.1 || bd < deep * 0.1) continue;
        g.strokeStyle = `rgb(255 226 190 / ${(0.11 * (1 - off)).toFixed(3)})`;
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
        g.stroke();
      }
    }
  }
  g.restore();
}

export const look: Look<TownJob> = async (job, { g }) => {
  await document.fonts.load("800 100px 'Geist Variable'");
  // The story's own clock: a play never sees the line that follows it.
  const clock = clockOf(job.lines, job.bars, job.phrases);
  const night = job.night === null ? null : openNight(job.night, job.story);
  const cuts = [...clock.shots, ...(job.night === null ? [] : [job.night])];
  const places = job.places.map(mercator);
  const centre: Point = [
    places.reduce((sum, [x]) => sum + x, 0) / places.length,
    places.reduce((sum, [, y]) => sum + y, 0) / places.length,
  ];
  const near = [...job.places].sort((a, b) => {
    const off = (one: { lon: number; lat: number }): number => {
      const [x, y] = mercator(one);
      return Math.hypot(x - centre[0], y - centre[1]);
    };
    return off(a) - off(b);
  })[0];
  const school = job.places[job.visit ?? -1] ?? near;
  if (school === undefined) throw new Error('the story has no place');

  // The map gives the ground, the water and the lines of the states. Its houses are drawn here.
  const first = { ...school, zoom: 14.3, pitch: 0, bearing: 0 };
  const street = await openStreet(first, []);
  const { map } = street;
  for (const layer of map.getStyle().layers) {
    if ('source-layer' in layer && layer['source-layer'] === 'building')
      map.setLayoutProperty(layer.id, 'visibility', 'none');
  }
  await street.draw(g, first);
  const city = readCity(map, school);
  const { heart, hub, axis, meter, half } = city;

  const play =
    TOWN_PLAYS[job.story]?.({
      heart,
      hub,
      axis,
      places,
      meter,
      clock,
      name: nameBox(g),
    }) ?? {};
  for (const { lines, scene } of clock.shots) {
    const [line = 0] = lines;
    const shot = play[line];
    if (scene === 'play' && shot === undefined)
      throw new Error(`${job.story}: line ${String(line)} has no shot in looks/town-plays.ts`);
    if (scene === 'play' && (shot?.seat === undefined) === (shot?.stage === undefined))
      throw new Error(`${job.story}: line ${String(line)} needs a seat or a stage, one of them`);
  }

  /** The zoom at which the school is `wide` CSS pixels from end to end. */
  const zoomTo = (wide: number): number =>
    Math.min(17.6, Math.max(15.2, Math.log2(wide / (2 * half * meter * 512))));
  const above = Math.min(15.95, zoomTo(120));
  const country = mercator(COUNTRY);

  /** The town from above: slowly on, never still. */
  const overTown = ({ since }: Now): Seat => ({
    on: hub,
    x: 180,
    y: 232,
    zoom: above + 0.03 * since,
    pitch: 57,
    bearing: axis - 24 + 1.5 * since,
  });
  /** From over the state down onto the school, then around it. */
  const drop = ({ since }: Now): Seat => {
    const share = clamp(since / DROP);
    // Fast at first, and it lands softly.
    const way = 1 - (1 - share) ** 3;
    const held = Math.max(0, since - DROP * 0.7);
    return {
      on: hub,
      x: 180,
      y: 404,
      zoom: mix(5.2, zoomTo(205), way) + 0.05 * held,
      pitch: 58 * smooth((way - 0.45) / 0.55),
      bearing: mix(0, axis + 28, smooth((way - 0.3) / 0.7)) + 2.6 * held,
    };
  };
  /** The whole country; in its last moment the camera sets off again, for the video starts over. */
  const away = ({ since, left }: Now): Seat => {
    const back = smooth((0.5 - left) / 0.5) * 0.25;
    const near = 0.03 * since + back;
    // It grows downwards: the line over the land keeps its place on nothing.
    const y = COUNTRY.y + NORTH * (2 ** near - 1);
    return { on: country, x: COUNTRY.x, y, zoom: COUNTRY.zoom + near, pitch: 0, bearing: 0 };
  };

  const pad = ({ x, y }: { x: number; y: number }): void => {
    map.setPadding({
      left: Math.max(0, 2 * x - 360),
      right: Math.max(0, 360 - 2 * x),
      top: Math.max(0, 2 * y - 640),
      bottom: Math.max(0, 640 - 2 * y),
    });
  };
  const seatOf = (now: Now, shot: TownShot | undefined): Seat | null => {
    if (shot?.stage !== undefined) return null;
    if (shot?.seat !== undefined) return shot.seat(now);
    return { town: overTown, real: drop, end: away, play: overTown }[now.shot.scene](now);
  };
  const sightAt = (seat: Seat): Sight => {
    const size = 512 * 2 ** seat.zoom;
    return sightOf({ ...seat, size, scale: meter * size });
  };

  /** The posts of each shot's sign: set where the camera comes to rest, so it stands on the ground. */
  const posts = new Map<number, Post | null>();
  const postFor = (now: Now, shot: TownShot | undefined): Post | null => {
    const known = posts.get(now.line);
    if (known !== undefined) return known;
    const { scene } = now.shot;
    const spot =
      shot?.sign !== undefined
        ? shot.sign
        : shot?.stage !== undefined
          ? null
          : scene === 'town'
            ? SIGN.town
            : scene === 'real'
              ? SIGN.real
              : null;
    let post: Post | null = null;
    if (spot !== null) {
      // Set in the middle of its time, so it stays near its place to the end.
      const from = scene === 'real' ? now.shot.from + DROP + 1 : (now.shot.from + now.shot.to) / 2;
      const seat = seatOf(clock.now(Math.min(now.shot.to - 0.05, from)), shot);
      if (seat !== null) post = postOf(sightAt(seat), spot.x * 3, spot.y * 3);
    }
    posts.set(now.line, post);
    return post;
  };

  const count = job.dots.length / 2;
  const every = Array.from({ length: count }, (_, i) =>
    mercator({ lon: job.dots[i * 2] ?? 0, lat: job.dots[i * 2 + 1] ?? 0 }),
  );
  const closings = Array.from({ length: job.closings.length / 2 }, (_, i) =>
    mercator({ lon: job.closings[i * 2] ?? 0, lat: job.closings[i * 2 + 1] ?? 0 }),
  );
  const dust = new OffscreenCanvas(W, H);
  const d = dust.getContext('2d');
  if (d === null) throw new Error('no 2d canvas');
  const pixels = d.createImageData(W, H);
  const sum = new Float32Array(W * H);
  /** Every school there is, gray, set between the pixels so that it glides. */
  const drawSchools = (sight: Sight, much: number): void => {
    if (much <= 0) return;
    sum.fill(0);
    for (const place of every) {
      const [x, y] = sight.see(place);
      const [ix, iy] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
      if (ix < 1 || iy < 1 || ix > W - 3 || iy > H - 3) continue;
      const [fx, fy] = [x - 0.5 - ix, y - 0.5 - iy];
      for (let row = 0; row < 3; row++) {
        const v = row === 0 ? 1 - fy : row === 1 ? 1 : fy;
        for (let col = 0; col < 3; col++) {
          const h = col === 0 ? 1 - fx : col === 1 ? 1 : fx;
          const q = (iy + row) * W + ix + col;
          sum[q] = (sum[q] ?? 0) + 0.42 * v * h;
        }
      }
    }
    const { data } = pixels;
    sum.forEach((s, p) => {
      const q = p * 4;
      data[q] = 214;
      data[q + 1] = 218;
      data[q + 2] = 222;
      data[q + 3] = s === 0 ? 0 : (118 * (1 - Math.exp(-s * 1.1)) + 84 * (1 - Math.exp(-s * 0.13))) * much; // prettier-ignore
    });
    d.putImageData(pixels, 0, 0);
    g.drawImage(dust, 0, 0);
  };

  /** The schools that closed on one real day, one by one, each large for a moment. */
  const drawClosings = (sight: Sight, { since, shot }: Now): void => {
    const long = Math.max(0.8, shot.to - shot.from - 0.45);
    for (const wide of [true, false]) {
      closings.forEach((place, i) => {
        const age = since - (i / Math.max(1, closings.length - 1)) * long;
        if (age < 0) return;
        const [px, py] = sight.see(place);
        const fresh = Math.exp(-age * 7);
        const r = wide ? 9 + 15 * fresh : 2.5 + 3.6 * fresh;
        const color = wide
          ? '127 212 255'
          : `${String(Math.round(127 + 110 * fresh))} ${String(Math.round(212 + 34 * fresh))} 255`;
        const light = g.createRadialGradient(px, py, 0, px, py, r);
        light.addColorStop(0, `rgb(${color} / ${wide ? (0.05 + 0.16 * fresh).toFixed(3) : '1'})`);
        light.addColorStop(
          wide ? 0.4 : 0.6,
          `rgb(${color} / ${wide ? (0.02 + 0.05 * fresh).toFixed(3) : '1'})`,
        );
        light.addColorStop(1, `rgb(${color} / 0)`);
        g.fillStyle = light;
        g.fillRect(px - r, py - r, r * 2, r * 2);
      });
    }
  };
  const drawSnow = (since: number): void => {
    g.fillStyle = '#eaf6ff';
    for (let i = 0; i < 170; i++) {
      const [a, b, c] = [(i * 0.7548777) % 1, (i * 0.5698403) % 1, (i * 0.618034) % 1];
      const y = ((b + since * (0.075 + 0.085 * c)) % 1) * (H - 980) + 980;
      const x = a * W + 26 * Math.sin(since * (0.7 + c) + i);
      // Fainter over the land, where a white speck would look like one more school.
      const inland =
        smooth((x - 20) / 120) *
        smooth((1060 - x) / 120) *
        smooth((y - 960) / 60) *
        smooth((1680 - y) / 100);
      g.globalAlpha =
        (0.2 + 0.5 * c) * smooth((y - 990) / 160) * smooth(since / 0.5) * (1 - 0.88 * inland);
      g.beginPath();
      g.arc(x, y, 1.6 + 3.2 * c * c, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  };

  const copy = new OffscreenCanvas(W, H);
  const c = copy.getContext('2d');
  if (c === null) throw new Error('no 2d canvas');

  return async (t) => {
    const told = clock.now(t);
    // Behind that line the ending goes on: its last moment is the video's.
    const now =
      told.shot.scene !== 'end'
        ? told
        : {
            ...told,
            left: job.seconds - t,
            aside: night?.stands(t, job.seconds - t) ?? 0,
            small: night?.small(t) ?? 1,
          };
    const shot = play[now.line];
    const seat = seatOf(now, shot);
    const { scene } = now.shot;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    let sight: Sight;
    let credit = 0;
    if (seat === null) {
      const stage = shot?.stage?.(now);
      if (stage === undefined) throw new Error('a shot stands on nothing');
      sight = sightOf({ ...stage, size: stage.scale });
      drawFloor(g, sight, stage);
      const { bearing, on, town = 1 } = stage;
      drawEdge(g, { bearing, on, much: town });
    } else {
      sight = sightAt(seat);
      pad(seat);
      await street.draw(g, { ...degrees(seat.on), ...seat });
      // The site's lines are faint for a map this dark: twice as bright, they read on a phone.
      const lines = smooth((seat.zoom - 5.5) / 2) * (1 - smooth((seat.zoom - 13) / 1.5));
      if (lines > 0) {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.8 * lines;
        g.drawImage(map.getCanvas(), 0, 0, W, H);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
      const here = smooth((seat.zoom - 13.4) / 1.6) * (shot?.town?.(now) ?? 1);
      drawCity(g, sight, city, {
        t,
        here,
        lit: shot?.school?.(now) ?? 1,
        closed: shot?.closed?.(now) ?? 0,
        rows: shot?.rows,
        windows: (at) => shot?.windows?.(now, at) ?? 1,
      });
      drawSchools(sight, smooth((9.2 - seat.zoom) / 2.4));
      credit = smooth((seat.zoom - STREETS + 0.3) / 0.3);
      if (scene === 'end') drawClosings(sight, now);
      // While it is far off the school is one warm light, so the eye goes with it.
      const dot = scene === 'real' ? 1 - smooth((seat.zoom - 13.5) / 1.8) : 0;
      if (dot > 0) {
        const [x, y] = sight.see(heart);
        const r = 74 * (1 + 0.12 * now.pulse);
        const light = g.createRadialGradient(x, y, 0, x, y, r);
        light.addColorStop(0, `rgb(255 255 255 / ${dot.toFixed(3)})`);
        light.addColorStop(0.16, `rgb(255 232 188 / ${dot.toFixed(3)})`);
        light.addColorStop(0.24, `rgb(255 206 140 / ${(0.5 * dot).toFixed(3)})`);
        light.addColorStop(1, 'rgb(255 206 140 / 0)');
        g.fillStyle = light;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // The far end of the town goes into the night, under the address.
      if (scene !== 'end') {
        const night = g.createLinearGradient(0, 0, 0, 560);
        night.addColorStop(0, 'rgb(4 5 8 / 0.94)');
        night.addColorStop(0.45, 'rgb(4 5 8 / 0.62)');
        night.addColorStop(1, 'rgb(4 5 8 / 0)');
        g.fillStyle = night;
        g.fillRect(0, 0, W, 560);
      }
    }
    const post = postFor(now, shot);
    // A thumbnail's type stands where the sign does.
    if (post !== null && job.thumbnail === null) {
      // On the way down it would pass behind the caption: it is lit once it stands over it.
      const [from, over] = shot?.lights ?? [DROP * 0.9, 0.16];
      const light = scene === 'real' ? smooth((now.since - from) / over) : 1;
      drawSign(g, sight, post, {
        town: job.town,
        state: job.state,
        light,
        plate: shot?.plate?.(now),
      });
    }
    const frame: Frame = {
      t,
      g,
      room: sight.room,
      ground: sight.ground,
      scale: sight.scale,
      bearing: sight.bearing,
      floor: () => {
        const whole = new Path2D();
        for (const { rings } of seat === null ? [] : city.houses.filter((one) => one.school)) {
          for (const ring of rings) {
            ring.forEach((at, i) => {
              const [x, y] = sight.see(at);
              if (i === 0) whole.moveTo(x, y);
              else whole.lineTo(x, y);
            });
            whole.closePath();
          }
        }
        return whole;
      },
    };
    g.save();
    shot?.draw(frame, now);
    g.restore();
    if (scene === 'end') drawSnow(now.since);
    night?.draw(g, t, now.left);

    const over = (): void => {
      g.save();
      shot?.over?.(frame, now);
      g.restore();
    };
    if (job.thumbnail !== null) {
      over();
      c.clearRect(0, 0, W, H);
      c.drawImage(g.canvas, 0, 0);
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      g.drawImage(copy, 0, THUMB_DOWN);
      drawThumbnail(g, job.thumbnail);
      drawCredit(g, CREDIT, credit);
      return;
    }
    // A cut gives the picture a push of a few pixels, over in three frames. The words stand still.
    const push = pushAt(cuts, t);
    if (push !== 1) {
      c.clearRect(0, 0, W, H);
      c.drawImage(g.canvas, 0, 0);
      g.drawImage(copy, (W * (1 - push)) / 2, (H * (1 - push)) / 2, W * push, H * push);
    }
    if (scene === 'end') drawName(g, now.since, job.closed, night?.small(t));
    over();
    if (job.night !== null) drawCaption(g, job.night.captions, t, H * NIGHT_CAPTIONS);
    drawAddress(g, night?.address(t, now.left));
    drawCredit(g, CREDIT, credit);
    if (shot?.written?.(now) !== false)
      drawCaption(
        g,
        job.captions,
        t,
        H * (shot?.captions ?? CAPTIONS),
        scene === 'end' && shot?.warm !== true,
      );
  };
};
