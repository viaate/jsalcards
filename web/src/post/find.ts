/** What a search result is on the post page: its place, its link and its schools. */
import { saysItsState, tagOf, townName } from '../copy-post';
import type { Directory } from '../data/directory';
import type { SearchHit } from '../search';
import { STATES } from '../search/states';
import { formatView } from '../state/url';
import { nameOf } from './names';
import { areaAround, districtSchools } from './place';
import type { Area } from './place';
import { SITE, districtLink } from './story';
import type { Place } from './story';

/** How close the map opens on a town (app/startup.ts ZOOM.city). */
const TOWN_ZOOM = 11;

/**
 * Towns whose bare name reads as a word, a person or another place: every one of the automatic
 * posts' (pipeline social/storm.py TWIN_CITIES), and more, since any town can be typed here.
 */
const NEEDS_STATE = new Set(
  [
    // social/storm.py's.
    'Abilene, Albany, Athens, Auburn, Augusta, Aurora, Beaumont, Bend, Billings, Birmingham',
    'Bismarck, Bloomington, Bridgeport, Buffalo, Casper, Charleston, Chico, Clarksville',
    'Columbia, Columbus, Davenport, Duluth, Eugene, Fayetteville, Flint, Frederick',
    'Gainesville, Garden City, Greenville, Indio, Jackson, Johnson City, Jonesboro, Lafayette',
    'Lancaster, Lexington, Lincoln, Logan, Longview, Lowell, Macon, Madison, Mansfield',
    "Medford, Midland, Mobile, Montgomery, Newark, O'Fallon, Oceanside, Peoria, Portland",
    'Providence, Reading, Richmond, Rochester, Salem, Santa Maria, Santa Rosa, Springfield',
    'St. Cloud, St. George, Toledo, Tyler, Waterloo, Williston, Wilmington, Worcester',
    // Countries, and places abroad.
    'Aberdeen, Alberta, Alexandria, Algiers, Amsterdam, Angola, Antioch, Arlington, Babylon',
    'Bagdad, Belfast, Belgium, Bergen, Berlin, Bethlehem, Bogota, Bolivia, Brazil, Bristol',
    'Brooklyn, Cairo, Calais, Calcutta, Cambridge, Canton, Carthage, Chili, China, Cologne',
    'Cordova, Corinth, Corsica, Crete, Damascus, Delhi, Denmark, Dover, Dresden, Dublin',
    'Edinburgh, Edmonton, Egypt, England, Finland, Florence, Geneva, Genoa, Glasgow, Granada',
    'Greece, Greenland, Grenada, Halifax, Hamburg, Hamilton, Hanover, Havana, Havre, Hebron',
    'Holland, Hollywood, Ireland, Italy, Jamaica, Jericho, Johannesburg, Jordan, Kingston',
    'Klondike, Lebanon, Lisbon, London, Madrid, Malta, Manchester, Manhattan, Manila',
    'Marseilles, Mecca, Medina, Melbourne, Mexico, Milan, Montevideo, Montreal, Moscow',
    'Naples, Nassau, Nazareth, Newcastle, Newport, Norway, Odessa, Ontario, Orleans, Osaka',
    'Oxford, Palestine, Panama, Panama City, Paris, Persia, Plymouth, Poland, Portsmouth',
    'Prague, Rhodes, Rotterdam, Russia, Samoa, Santiago, Sardinia, Scotland, Seville, Sparta',
    'Stockholm, Stuttgart, Sudan, Toronto, Trinidad, Tripoli, Tunis, Turkey, Valencia',
    'Vancouver, Venice, Verona, Versailles, Victoria, Vienna, Wales, Warsaw, Waterford',
    'Wellington, Windsor, Yukon, Zurich',
    // Words, names of people, and what a reader takes for something else.
    'Accident, Advance, Agency, Alliance, Alpha, Anchor, Arena, Aspen, Assumption, Badger',
    'Banks, Basin, Beach, Beacon, Beaver, Bells, Beverly, Bishop, Blessing, Bountiful',
    'Brandon, Brilliant, Brush, Buckeye, Burden, Butler, Cache, Canyon, Carson, Cascade',
    'Center, Central, Centre, Century, Champion, Circle, Clever, Climax, Clinton, Clover',
    'Colon, Combine, Comfort, Commerce, Concord, Concrete, Continental, Converse, Corona',
    'Crescent, Crystal, Defiance, Delta, Diamond, Dinosaur, Douglas, Drain, Eagle, Early',
    'Earth, Economy, Energy, English, Enterprise, Eureka, Evergreen, Faith, Flushing, Forest',
    'Forks, Fountain, Franklin, Freedom, Friend, Friendship, Frost, Garland, Gates, Globe',
    'Golden, Grace, Granite, Grant, Grants, Green, Grove, Happy, Harmony, Harrison, Harvest',
    'Haven, Hazard, Helper, Highland, Holiday, Homestead, Honor, Hooks, Hudson, Humble',
    'Hurricane, Ideal, Imperial, Independence, Index, Industry, Interior, Island, Jasper',
    'Jefferson, Junction, Justice, Keystone, Laurel, Lawrence, Liberal, Liberty, Loving',
    'Loyal, Lucky, Marion, Marks, Marshall, Media, Mentor, Meridian, Metropolis, Midway',
    'Miles, Mission, Monroe, Mulberry, Mustang, Narrows, Needles, Noble, Normal, Norman',
    'North, Ocean, Omega, Orange, Outlook, Panhandle, Paradise, Pearl, Peculiar, Petal',
    'Pioneer, Plain, Plantation, Portal, Pound, Powers, Price, Prosper, Protection, Rainbow',
    'Ranger, Republic, Reserve, Rifle, Riverside, Royal, Sandwich, Savage, Scott, Seaside',
    'Section, Shamrock, Sisters, Snowflake, Sparks, Spring, Stamps, Standard, Sterling',
    'Strong, Stuart, Success, Summit, Sundance, Sunflower, Sunrise, Sunset, Sunshine',
    'Superior, Surprise, Talent, Tangent, Taylor, Temple, Tower, Trail, Trinity, Union, Unity',
    'Universal, University, Valentine, Victor, Vista, Wake Forest, Walker, Walls, Walnut',
    'Warren, Wayne, Welcome, Western, White, White House, White Settlement, Wilson, Winner',
    'Winter, Winters, Worth',
  ].flatMap((line) => line.split(', ')),
);

/** A town's hashtag: with its state's letters unless it is the best known of its name (and no short word). */
export function townTag(town: string, state: string, known: boolean): string | null {
  const name = townName(town, state);
  if (saysItsState(name)) return tagOf(name);
  const plain =
    known && name.length > 4 && !NEEDS_STATE.has(name) && !STATES.some(([, each]) => each === name);
  return tagOf(name, plain ? '' : state);
}

/**
 * Whether a town is the best known of the name it goes by, from the search's towns for that name:
 * the first of them, the biggest. The search puts a town with exactly that legal name before a
 * bigger one it writes another way ("Ventura", Iowa, before "San Buenaventura (Ventura)"), so with
 * such a one after it, none is.
 */
export function bestKnown(
  cities: readonly Pick<SearchHit, 'id' | 'name' | 'state'>[],
  town: Pick<SearchHit, 'id' | 'name' | 'state'>,
): boolean {
  const name = townName(town.name, town.state);
  const [first, ...others] = cities.filter(
    (each) => each.name === name || townName(each.name, each.state) === name,
  );
  return first?.id === town.id && others.every((each) => each.name === name);
}

export interface Found {
  readonly place: Place;
  readonly area: Area;
}

/** The place a result names. `known` is whether a town is the best known of its name. */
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
    const name = nameOf(directory, district);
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
  const town = hit.kind === 'city' ? shown.name : (shown.sub.split(',')[0] ?? shown.name);
  const name = townName(town, state);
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
