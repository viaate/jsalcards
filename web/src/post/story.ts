/**
 * What the map shows for a place right now, as the post page tells it: the closings on the
 * schools' map day (data/closings.ts litStatus, the map's own rule for its lights) and the chance
 * each district's panel shows (app/district.ts districtView). Nothing is worked out anew here.
 */
import type { ChanceView } from '../app/chance';
import { districtView } from '../app/district';
import { districtShown } from '../app/school';
import type { LiveFiles } from '../app/school';
import { NEW_YORK_CITY, clearDistrict, inState, leadOf } from '../copy-post';
import type { ChanceStory, ClosingsStory, HereNow } from '../copy-post';
import { litStatus } from '../data/closings';
import { KIND_FLAGS } from '../data/details-format';
import type { Directory } from '../data/directory';
import { clockToday, mapDay, nextDay, schoolZone, zonesFor, zonesOf } from '../data/map-day';
import { PREDICTIONS_FRESH_MS, rowOn } from '../data/school-day';
import { oneAddress } from '../one-address';
import { districtPath } from '../pages/slug';
import { parseInstant } from '../state/instant';
import { stateOfId } from '../text/school-names';
import { Reason } from '../types/generated';
import type { LocalDate, PredictionsFile } from '../types/generated';
import { accountOf } from './accounts';
import { nameOf, unitsOf } from './names';
import type { Area, Spot } from './place';

/** Where the post is about, as the search gave it. */
export interface Place extends Spot {
  readonly name: string;
  readonly state: string;
  readonly link: string;
  readonly tag: string | null;
}

export const SITE = 'snowlightmap.com';

/**
 * The link to a district, by its position: its own page's address where that is its one address
 * (one-address.ts), as its panel on the map gives it (app/district.ts); by its id elsewhere, and
 * where that names no state (the Bureau of Indian Education's).
 */
export function districtLink(directory: Directory, district: number): string {
  const id = directory.meta.districts.ids[district] ?? '';
  const state = stateOfId(id);
  if (state === null || !oneAddress(state)) return `${SITE}/?district=${id}`;
  return `${SITE}${districtPath(state, districtShown(id, directory.meta.districts.names[district] ?? ''), id)}`;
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
  /**
   * The X account of each district the words can name, in the words' order, or of the one district
   * the story is about; null where we are sure of none (accounts.ts).
   */
  readonly accounts: readonly (string | null)[];
}

export interface Stories {
  /** A live file is missing or old: no post is made. */
  readonly stale: boolean;
  readonly closings: Told<ClosingsStory> | null;
  readonly chance: Told<ChanceStory> | null;
  /** Why no closings post is made here, and the status of the school picked (hereText). */
  readonly here: HereNow;
  /** Where the map waits for the next school day: when the next chance shows, as its panel says. */
  readonly wait: string | null;
}

/** An area's closings lead its post from this many schools, or this share of them. */
const AREA_LEAST = 3;
const AREA_SHARE = 0.1;
/** A district is said to be closed with nearly every school of it (pipeline storm.py NAMED_SHARE). */
const NAMED_SHARE = 0.9;
/** The most districts a closings post names. */
const NAMED = 3;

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

/** One number for a city's districts: the lower middle of their schools' (pipeline chance.py lower_middle). */
function lowerMiddle(
  each: readonly { readonly number: string; readonly schools: number }[],
): string {
  const half = each.reduce((sum, { schools }) => sum + schools, 0) / 2;
  let passed = 0;
  for (const { number, schools } of [...each].sort((a, b) => worth(a.number) - worth(b.number))) {
    passed += schools;
    if (passed >= half) return number;
  }
  return '';
}

export function storiesFor(input: {
  readonly directory: Directory;
  readonly live: LiveFiles;
  readonly place: Place;
  readonly area: Area;
  readonly now: Date;
  /** The school picked, by its position in the directory, and its name as shown. */
  readonly school?: { readonly at: number; readonly name: string } | null;
}): Stories {
  const { directory, live, place, area, now, school: picked = null } = input;
  const none: Stories = {
    stale: true,
    closings: null,
    chance: null,
    here: { school: null, few: null },
    wait: null,
  };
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
  const sizes = new Map<number, number>();
  for (const district of directory.district) sizes.set(district, (sizes.get(district) ?? 0) + 1);
  const clear = (district: number, name = nameOf(directory, district)): string =>
    clearDistrict(name, sizes.get(district) ?? 0);
  const units = unitsOf(directory);
  /** An area's districts (names.ts Units) by name, one across the line told from the town's own. */
  const namesOf = (districts: readonly number[]): string[] => {
    const names = districts.map((unit) => (units.city(unit) ? NEW_YORK_CITY : clear(unit)));
    const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
    return names.map((name, i) => {
      const state = stateOfId(directory.meta.districts.ids[districts[i] ?? -1] ?? '');
      if (state === null || state === place.state) return name;
      const twin = names.some((other, j) => j !== i && same(other, name));
      return twin || same(name, place.name) ? inState(name, state) : name;
    });
  };
  const accountsOf = (districts: readonly number[]): (string | null)[] =>
    districts.map((district) => accountOf(directory.meta.districts.ids[district] ?? ''));
  const alone = area.area ? null : (area.districts[0] ?? -1);
  const only = alone === null ? null : nameOf(directory, alone);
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
  /**
   * The districts a post may name under the status `lead`: nearly every school of one, in the area
   * or not, is lit, and each of them with that status. The most schools of the area first.
   */
  const alike = (told: readonly (Mark & { readonly school: number })[], lead: number): number[] => {
    const here = new Map<number, number>();
    for (const { school } of told) {
      const district = directory.district[school] ?? -1;
      if (district < 0) continue;
      const unit = units.of(district);
      here.set(unit, (here.get(unit) ?? 0) + 1);
    }
    const whole = new Map([...here.keys()].map((unit) => [unit, { schools: 0, lit: 0, other: 0 }]));
    for (let school = 0; school < directory.count; school++) {
      if (((directory.kind[school] ?? 0) & KIND_FLAGS.virtual) !== 0) continue;
      const all = whole.get(units.of(directory.district[school] ?? -1));
      if (all === undefined) continue;
      const status = litStatus(closings, stamp, school, zoneAt(school), now);
      all.schools += 1;
      if (status !== null) all.lit += 1;
      if (status !== null && status !== lead) all.other += 1;
    }
    return [...here]
      .filter(([unit]) => {
        const all = whole.get(unit);
        return all?.other === 0 && all.lit >= NAMED_SHARE * all.schools;
      })
      .sort((a, b) => b[1] - a[1])
      .slice(0, NAMED)
      .map(([unit]) => unit);
  };
  let counted = area.schools;
  let lit = litOf(counted);
  if (area.area && lit.length < AREA_LEAST) {
    const around = litOf(area.wider);
    if (around.length >= AREA_LEAST) [counted, lit] = [area.wider, around];
  }
  /** A school's map day, and how its own clock calls it. */
  const dayOf = (school: number): { day: LocalDate; when: 'today' | 'tomorrow' } | null => {
    const zone = zoneAt(school);
    const day = mapDay(now, zone);
    const today = clockToday(now, zone);
    return day === null || today === null
      ? null
      : { day, when: day === today ? 'today' : 'tomorrow' };
  };
  const countsOf = (each: readonly Mark[]): [number, number, number, number] => {
    const counts: [number, number, number, number] = [0, 0, 0, 0];
    for (const { status } of each) counts[status ?? 0] += 1;
    return counts;
  };
  let told: Told<ClosingsStory> | null = null;
  const first = lit[0];
  const least = area.area ? Math.min(AREA_LEAST, AREA_SHARE * counted.length) : 1;
  if (first !== undefined && lit.length >= least) {
    const zone = zoneAt(first.school);
    const on = dayOf(first.school);
    if (on !== null && zone !== null) {
      const counts = countsOf(lit);
      let named = 0;
      let snow = 0;
      for (const { school } of lit) {
        const reason = rowOn(closings, on.day, school)?.reason ?? null;
        if (reason !== null) named += 1;
        if (reason === Reason.winter_storm || reason === Reason.ice) snow += 1;
      }
      // All of them in one district of the area: its own page is the link that shows them.
      const within = new Set(lit.map(({ school }) => directory.district[school] ?? -1));
      within.delete(-1);
      const sole = area.area && within.size === 1 ? [...within][0] : undefined;
      const listed = area.area ? alike(lit, leadOf(counts)) : [];
      told = {
        story: {
          ...base,
          ...(sole === undefined ? {} : { link: districtLink(directory, sole) }),
          kind: 'closings',
          ...on,
          updated: read,
          timeZone: zone,
          snow: named > 0 && snow * 2 > named,
          counts,
          schools: counted.length,
          districts: namesOf(listed),
        },
        marks: lit,
        accounts: accountsOf(area.area ? listed : area.districts),
      };
    }
  }

  // The page's own line: why the schools here make no closings post, and the picked one's status.
  const few = told === null && first !== undefined && lit.length < least;
  const fewOn = few ? dayOf(first.school) : null;
  const status =
    picked === null ? null : litStatus(closings, stamp, picked.at, zoneAt(picked.at), now);
  const pickedOn = picked === null || status === null ? null : dayOf(picked.at);
  const here: HereNow = {
    school:
      picked === null || status === null || pickedOn === null
        ? null
        : { name: picked.name, status, ...pickedOn },
    few: first === undefined ? 'none' : fewOn && { counts: countsOf(lit), ...fewOn },
  };

  // The chance: each district's, as its panel shows it.
  let chance: Told<ChanceStory> | null = null;
  let wait: string | null = null;
  const panelOf = (district: number): ChanceView | null => {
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
    wait ??= view?.waitLine ?? null;
    return view?.chance ?? null;
  };
  const shown = area.districts.flatMap((district) => {
    const members = area.area ? units.members(district) : [district];
    const panels = members.flatMap((each) => {
      const panel = panelOf(each);
      return panel === null ? [] : [{ ...panel, schools: sizes.get(each) ?? 0 }];
    });
    const day = panels[0]?.day;
    return day === undefined
      ? []
      : [{ district, day, number: lowerMiddle(panels.filter((panel) => panel.day === day)) }];
  });
  const lead = shown[0];
  const zone =
    lead === undefined
      ? null
      : (predictions.districts.find((each) => each.district === lead.district)?.time_zone ?? null);
  const today = clockToday(now, zone);
  if (lead !== undefined && zone !== null && today !== null) {
    const { day } = lead;
    const same = shown.filter((each) => each.day === day);
    const order = same.map((each) => each.number).sort((a, b) => worth(a) - worth(b));
    const names = namesOf(same.map((each) => each.district));
    chance = {
      story: {
        ...base,
        kind: 'chance',
        day,
        when: day === today || day !== nextDay(today) ? 'today' : 'tomorrow',
        updated: made,
        timeZone: zone,
        snow: !coldAlone(predictions, lead.district, day),
        low: order[0] ?? lead.number,
        high: order[order.length - 1] ?? lead.number,
        districts: same.map(({ number }, i) => ({ name: names[i] ?? '', number })),
      },
      marks: area.schools.map((school) => ({ ...spot(school), status: null })),
      accounts: accountsOf(same.map((each) => each.district)),
    };
  }
  return { stale: false, closings: told, chance, here, wait };
}
