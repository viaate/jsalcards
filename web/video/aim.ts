/**
 * What the camera frames, and the closest it comes: the place as large as it can be with the lit
 * schools on the screen and clear of the words. Pure, tested without a page.
 */
import { SCREEN, fit, onScreen } from './camera.ts';
import type { View } from './camera.ts';
import { within } from './place.ts';
import type { Place, Shape } from './place.ts';
import type { School } from './story.ts';

/** Where the words end, in CSS pixels: the lit schools stay below. */
const CLEAR = 290;
/** At most this share of the lit schools may stand behind the words or off the screen. */
const LOST = 0.02;

/** The closest view of `aim`: as large as it can be with the lit `schools` clear of the words. */
export function closest(aim: readonly School[], schools: readonly School[]): View {
  let view: View | null = null;
  for (let y0 = 200; y0 <= 340; y0 += 4) {
    view = fit(aim, { x0: 22, y0, x1: 338, y1: 560 }, 0.015);
    const seen = view;
    const under = schools.filter((school) => onScreen(seen, school)[1] < CLEAR + 6).length;
    if (under <= schools.length * LOST) break;
  }
  if (view === null) throw new Error('nothing to frame');
  return view;
}

/** Whether nearly all of `schools` are on the screen and clear of the words, framed by `aim`. */
export function holds(aim: readonly School[], schools: readonly School[]): boolean {
  const view = closest(aim, schools);
  const lost = schools.filter((school) => {
    const [x, y] = onScreen(view, school);
    return x < 0 || x > SCREEN.width || y < CLEAR || y > SCREEN.height;
  });
  return lost.length <= schools.length * LOST;
}

const cornersOf = (ring: readonly number[]): School[] =>
  Array.from({ length: ring.length / 2 }, (_, i) => ({
    lon: ring[i * 2] ?? 0,
    lat: ring[i * 2 + 1] ?? 0,
  }));

function areaOf(corners: readonly School[]): number {
  return Math.abs(
    corners.reduce((sum, a, i) => {
      const b = corners[(i + 1) % corners.length] ?? a;
      return sum + a.lon * b.lat - b.lon * a.lat;
    }, 0),
  );
}

/**
 * What the camera frames: a state's own outline, so its shape is known at once, and the lit
 * `schools` themselves for anything bigger.
 *
 * The outline is the state's biggest piece of land, unless that leaves lit schools out of the
 * picture (a storm in Michigan's Upper Peninsula): then it is the pieces they stand on.
 */
export function aimOf(
  place: Pick<Place, 'name' | 'states'>,
  schools: readonly School[],
  shapes: readonly Shape[],
): readonly School[] {
  if (place.states.size !== 1) return schools;
  const pieces = (shapes.find(({ name }) => name === place.name)?.rings ?? [])
    .map((ring) => ({ ring, corners: cornersOf(ring) }))
    .sort((a, b) => areaOf(b.corners) - areaOf(a.corners));
  const [biggest] = pieces;
  if (biggest === undefined) return schools;
  if (holds(biggest.corners, schools)) return biggest.corners;
  const off = (corners: readonly School[], { lon, lat }: School): number =>
    Math.min(...corners.map((corner) => Math.hypot(corner.lon - lon, corner.lat - lat)));
  const under = new Map<(typeof pieces)[number], number>();
  for (const school of schools) {
    const piece =
      pieces.find(({ ring }) => within(ring, school.lon, school.lat)) ??
      pieces.reduce((a, b) => (off(b.corners, school) < off(a.corners, school) ? b : a));
    under.set(piece, (under.get(piece) ?? 0) + 1);
  }
  const land = pieces
    .filter((piece) => (under.get(piece) ?? 0) > schools.length * LOST)
    .flatMap(({ corners }) => corners);
  return holds(land, schools) ? land : [...land, ...schools];
}
