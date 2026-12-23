/** What a search result is on the post page: its place, its link and its schools. */
import { ownDistrict } from '../app/school';
import { tagOf } from '../copy-post';
import type { Directory } from '../data/directory';
import type { SearchHit } from '../search';
import { formatView } from '../state/url';
import { areaAround, districtSchools } from './place';
import type { Area } from './place';
import { SITE, districtLink } from './story';
import type { Place } from './story';

/** How close the map opens on a town (app/startup.ts ZOOM.city). */
const TOWN_ZOOM = 11;

/** Towns whose bare name reads as a word, a person or another place (pipeline social/storm.py). */
const NEEDS_STATE = new Set(
  (
    'Abilene Albany Athens Auburn Augusta Aurora Beaumont Bend Billings Birmingham Bismarck ' +
    'Bloomington Bridgeport Buffalo Casper Charleston Chico Clarksville Columbia Columbus ' +
    'Davenport Duluth Eugene Fayetteville Flint Frederick Gainesville Greenville Jackson ' +
    'Lafayette Lancaster Lexington Lincoln Logan Longview Lowell Macon Madison Mansfield ' +
    'Medford Midland Mobile Montgomery Newark Peoria Portland Providence Reading Richmond ' +
    'Rochester Salem Springfield Toledo Tyler Waterloo Williston Wilmington Worcester'
  ).split(' '),
);

/** A town's hashtag: with its state's letters unless it is the best known of its name (and no short word). */
export function townTag(name: string, state: string, known: boolean): string | null {
  if (name === 'New York') return '#NYC';
  if (name === 'Washington' && state === 'DC') return '#WashingtonDC';
  return tagOf(name, known && name.length > 4 && !NEEDS_STATE.has(name) ? '' : state);
}

export interface Found {
  readonly place: Place;
  readonly area: Area;
}

/**
 * The place a result names. `known` is whether a town is the first the search gives for its bare
 * name, the biggest of that name.
 */
export function foundFor(
  directory: Directory,
  hit: Pick<SearchHit, 'kind' | 'id' | 'state' | 'lat' | 'lon'>,
  shown: { readonly name: string; readonly sub: string },
  known: boolean,
): Found | null {
  const { state, lat, lon } = hit;
  const spot = { lat, lon };
  const at = `${SITE}/?at=${formatView({ ...spot, zoom: TOWN_ZOOM })}`;
  const school = hit.kind === 'school' ? directory.schoolIndex(hit.id) : -1;
  const district =
    hit.kind === 'district'
      ? directory.districtIndex(hit.id)
      : school >= 0
        ? (directory.district[school] ?? -1)
        : -1;
  if (district >= 0) {
    const id = directory.meta.districts.ids[district] ?? '';
    const { district: name } = ownDistrict(id, directory.meta.districts.names[district] ?? '');
    const link = districtLink(id);
    const schools = districtSchools(directory, district);
    if (schools.length === 0) return null;
    return {
      place: { ...spot, name, state, link, tag: name.includes(' ') ? tagOf(name) : null },
      area: { districts: [district], area: false, schools, wider: [] },
    };
  }
  const area = areaAround(directory, spot);
  if (area === null) return null;
  // A school of no district (a private one): the town it is in.
  const name = hit.kind === 'city' ? shown.name : (shown.sub.split(',')[0] ?? shown.name);
  const own = directory.meta.districts.ids[area.districts[0] ?? -1];
  return {
    place: {
      ...spot,
      name,
      state,
      link: area.area || own === undefined ? at : districtLink(own),
      tag: townTag(name, state, hit.kind === 'city' && known),
    },
    area,
  };
}
