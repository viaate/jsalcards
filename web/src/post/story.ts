/**
 * What the map shows for a place right now, as the post page tells it: the closings on the
 * schools' map day (data/closings.ts litStatus, the map's own rule for its lights) and the chance
 * each district's panel shows (app/district.ts districtView). Nothing is worked out anew here.
 */
import { districtView } from '../app/district';
import { ownDistrict } from '../app/school';
import type { LiveFiles } from '../app/school';
import { clearDistrict } from '../copy-post';
import type { ChanceStory, ClosingsStory } from '../copy-post';
import { litStatus } from '../data/closings';
import type { Directory } from '../data/directory';
import { clockToday, mapDay, nextDay, schoolZone, zonesFor, zonesOf } from '../data/map-day';
import { PREDICTIONS_FRESH_MS, rowOn } from '../data/school-day';
import { parseInstant } from '../state/instant';
import { Reason } from '../types/generated';
import type { LocalDate, PredictionsFile } from '../types/generated';
import type { Area, Spot } from './place';

/** Where the post is about, as the search gave it. */
export interface Place extends Spot {
  readonly name: string;
  readonly state: string;
  readonly link: string;
  readonly tag: string | null;
}

export const SITE = 'snowlightmap.com';

export function districtLink(id: string): string {
  return `${SITE}/?district=${id}`;
}

/** A school the picture marks: where it is, and its status; null for a chance. */
export interface Mark {
  readonly lon: number;
  readonly lat: number;
  readonly status: 0 | 1 | 2 | 3 | null;
}

export interface Told<T> {
  readonly story: T;
  readonly marks: readonly Mark[];
}

export interface Stories {
  /** A live file is missing or old: no post is made. */
  readonly stale: boolean;
  readonly closings: Told<ClosingsStory> | null;
  readonly chance: Told<ChanceStory> | null;
  /** Where the map waits for the next school day: when the next chance shows, as its panel says. */
  readonly wait: string | null;
}

/** An area's closings lead its post from this many schools, or this share of them. */
const AREA_LEAST = 3;
const AREA_SHARE = 0.1;

const COLD = new Set(['wind_chill', 'cold']);
const SNOW = new Set(['snow_total', 'snow_hours', 'ice', 'icy_roads', 'snow_stops']);

/** Whether a district's chance for a day is for cold alone, so no one calls it a snow day. */
export function coldAlone(
  predictions: PredictionsFile | null,
  district: number,
  day: LocalDate,
): boolean {
  const at = predictions?.days.indexOf(day) ?? -1;
  const entry = predictions?.districts.find((each) => each.district === district)?.days[at];
  if (entry?.state !== 'forecast') return false;
  const why = entry.why as {
    readonly base?: { readonly alert?: string | null; readonly weather?: string | null };
    readonly reasons?: readonly { readonly kind: string }[];
  };
  const alert = why.base?.alert ?? why.base?.weather ?? null;
  const kinds = (why.reasons ?? []).map((reason) => reason.kind);
  const cold = alert === 'extreme_cold_warning' || alert === 'cold';
  if (alert !== null && !cold) return false;
  return (cold || kinds.some((kind) => COLD.has(kind))) && !kinds.some((kind) => SNOW.has(kind));
}

/** "64" to 64, "<1" to 0, ">99" to 100: the order of the numbers as shown. */
const worth = (number: string): number =>
  number.startsWith('<') ? 0 : number.startsWith('>') ? 100 : Number(number);

export function storiesFor(input: {
  readonly directory: Directory;
  readonly live: LiveFiles;
  readonly place: Place;
  readonly area: Area;
  readonly now: Date;
}): Stories {
  const { directory, live, place, area, now } = input;
  const none: Stories = { stale: true, closings: null, chance: null, wait: null };
  const { closings, predictions } = live;
  const read = parseInstant(closings?.generated_at);
  const made = parseInstant(predictions?.generated_at);
  const fresh = (at: Date | null): at is Date =>
    at !== null && now.getTime() - at.getTime() <= PREDICTIONS_FRESH_MS;
  if (closings === null || predictions === null || !fresh(read) || !fresh(made)) return none;
  const stamp = {
    generated_on: directory.meta.generated_on,
    schools: directory.count,
    districts: directory.meta.districts.ids.length,
  };
  const zones = zonesOf(predictions);
  if (!zonesFor(zones, stamp) || !zonesFor(zones, closings.directory)) return none;

  const spot = (school: number): { lon: number; lat: number } => ({
    lon: directory.lngLat[school * 2] ?? 0,
    lat: directory.lngLat[school * 2 + 1] ?? 0,
  });
  const zoneAt = (school: number): string | null => {
    const { lon, lat } = spot(school);
    return schoolZone(zones, school, directory.district[school] ?? -1, lon, lat);
  };
  const nameOf = (district: number): string =>
    // Indiana's "MSD Lawrence Township" is said without its letters.
    ownDistrict(
      directory.meta.districts.ids[district] ?? '',
      directory.meta.districts.names[district] ?? '',
    ).district.replace(/^MSD (?:of )?(?=\S)/u, '');
  const sizes = new Map<number, number>();
  for (const district of directory.district) sizes.set(district, (sizes.get(district) ?? 0) + 1);
  const clear = (district: number, name = nameOf(district)): string =>
    clearDistrict(name, sizes.get(district) ?? 0);
  const alone = area.area ? null : (area.districts[0] ?? -1);
  const only = alone === null ? null : nameOf(alone);
  const own = alone !== null && only?.toLowerCase() === place.name.toLowerCase();
  const base = {
    place: own ? clear(alone, place.name) : place.name,
    state: place.state,
    area: area.area,
    district: own ? null : only,
    link: place.link,
    tag: place.tag,
  };

  // The closings: each school's light, on its own map day.
  const litOf = (schools: readonly number[]): (Mark & { readonly school: number })[] =>
    schools.flatMap((school) => {
      const status = litStatus(closings, stamp, school, zoneAt(school), now);
      return status === null ? [] : [{ ...spot(school), status, school }];
    });
  let counted = area.schools;
  let lit = litOf(counted);
  if (area.area && lit.length < AREA_LEAST) {
    const around = litOf(area.wider);
    if (around.length >= AREA_LEAST) [counted, lit] = [area.wider, around];
  }
  let told: Told<ClosingsStory> | null = null;
  const first = lit[0];
  const least = area.area ? Math.min(AREA_LEAST, AREA_SHARE * counted.length) : 1;
  if (first !== undefined && lit.length >= least) {
    const zone = zoneAt(first.school);
    const day = mapDay(now, zone);
    const today = clockToday(now, zone);
    if (day !== null && today !== null && zone !== null) {
      const counts: [number, number, number, number] = [0, 0, 0, 0];
      let named = 0;
      let snow = 0;
      for (const { status, school } of lit) {
        counts[status ?? 0] += 1;
        const reason = rowOn(closings, day, school)?.reason ?? null;
        if (reason !== null) named += 1;
        if (reason === Reason.winter_storm || reason === Reason.ice) snow += 1;
      }
      // Its districts, the one with most of them first.
      const byDistrict = new Map<number, number>();
      for (const { school } of lit) {
        const district = directory.district[school] ?? -1;
        if (district >= 0) byDistrict.set(district, (byDistrict.get(district) ?? 0) + 1);
      }
      const withOne = [...byDistrict].sort((a, b) => b[1] - a[1]).map(([district]) => district);
      // All of them in one district of the area: its own page is the link that shows them.
      const sole = area.area && withOne.length === 1 ? withOne[0] : undefined;
      const soleId = sole === undefined ? undefined : directory.meta.districts.ids[sole];
      told = {
        story: {
          ...base,
          ...(soleId === undefined ? {} : { link: districtLink(soleId) }),
          kind: 'closings',
          day,
          when: day === today ? 'today' : 'tomorrow',
          updated: read,
          timeZone: zone,
          snow: named > 0 && snow * 2 > named,
          counts,
          schools: counted.length,
          districts: withOne.map((district) => clear(district)),
        },
        marks: lit,
      };
    }
  }

  // The chance: each district's, as its panel shows it.
  let chance: Told<ChanceStory> | null = null;
  let wait: string | null = null;
  const shown = area.districts.flatMap((district) => {
    const view = districtView({
      id: directory.meta.districts.ids[district] ?? '',
      directory,
      settled: true,
      live,
      shipped: true,
      told: zones,
      now,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    const panel = view?.chance ?? null;
    wait ??= view?.waitLine ?? null;
    return panel === null ? [] : [{ district, name: clear(district), chance: panel }];
  });
  const lead = shown[0];
  const zone =
    lead === undefined
      ? null
      : (predictions.districts.find((each) => each.district === lead.district)?.time_zone ?? null);
  const today = clockToday(now, zone);
  if (lead !== undefined && zone !== null && today !== null) {
    const { day } = lead.chance;
    const same = shown.filter((each) => each.chance.day === day);
    const order = same.map((each) => each.chance.number).sort((a, b) => worth(a) - worth(b));
    chance = {
      story: {
        ...base,
        kind: 'chance',
        day,
        when: day === today || day !== nextDay(today) ? 'today' : 'tomorrow',
        updated: made,
        timeZone: zone,
        snow: !coldAlone(predictions, lead.district, day),
        low: order[0] ?? lead.chance.number,
        high: order[order.length - 1] ?? lead.chance.number,
        districts: same.map((each) => ({ name: each.name, number: each.chance.number })),
      },
      marks: area.schools.map((school) => ({ ...spot(school), status: null })),
    };
  }
  return { stale: false, closings: told, chance, wait };
}
