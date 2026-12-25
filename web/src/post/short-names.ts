/**
 * The short names people use for a district or a town in a storm ("JCPS", "philly"), which the
 * map's own search does not know. Read by the post page alone (meant.ts).
 */

/**
 * A district's letters, and the NCES id of each big district known by them. Each was checked on
 * December 24 or 25, 2026 in the directory's source (the district's web address there, or a
 * school of its own with the letters in its name) or on the district's own site. Letters with
 * several districts have them all, for the page to show one under the other.
 */
export const DISTRICT_LETTERS: readonly string[] = [
  'aacps: 2400060', // Anne Arundel County, MD
  'aaps: 2602820', // Ann Arbor, MI
  'acps: 2400030 5100120', // Allegany County, MD; Alexandria, VA
  'aps: 3500060 1300120 0802340 5100270 3904348', // Albuquerque; Atlanta; Aurora, CO; Arlington, VA; Akron
  'bcps: 2400120', // Baltimore County, MD
  'bps: 2502790 3605850 2503090 3800014', // Boston; Buffalo; Brockton, MA; Bismarck
  'bvsd: 0802490', // Boulder Valley, CO
  'ccs: 3904380 3700011 1801200', // Columbus, OH; Cumberland County, NC; Carmel Clay, IN
  'ccsd: 3200060 4501440 0802910 4900120 5601470 3620340', // Clark County, NV; Charleston, SC; Cherry Creek, CO; Cache, UT; Campbell County, WY; Clarkstown, NY
  'cms: 3702970', // Charlotte-Mecklenburg, NC
  'cmsd: 3904378', // Cleveland
  'cps: 1709930 3904375 2901000 4400240', // Chicago; Cincinnati; Columbia, MO; Cranston, RI
  'dcps: 1100030 2400300', // Washington, D.C.; Dorchester County, MD
  'dcsd: 0803450 3200090', // Douglas County, CO; Douglas County, NV
  'dmps: 1908970', // Des Moines
  'dps: 0803360 3701260 3904384 0901020 1711850', // Denver; Durham, NC; Dayton; Danbury, CT; Decatur, IL
  'dpscd: 2601103', // Detroit
  'eacs: 1802850', // East Allen County, IN
  'ecasd: 5504050', // Eau Claire, WI
  'evsc: 1803450', // Evansville, IN
  'fcps: 5101260 2101860 2400330 5101320', // Fairfax County, VA; Fayette County, KY; Frederick County, MD; Fauquier County, VA
  'fwcs: 1803630', // Fort Wayne, IN
  'gbaps: 5505820', // Green Bay, WI
  'grps: 2616440', // Grand Rapids, MI
  'hcps: 5101890 2400390 5101830', // Henrico County, VA; Harford County, MD; Hanover County, VA
  'hcpss: 2400420', // Howard County, MD
  'hisd: 4823640', // Houston
  'ips: 1804770', // Indianapolis
  'jcps: 2102990 3702370', // Jefferson County (Louisville), KY; Johnston County, NC
  'kckps: 2007950', // Kansas City, KS
  'kcps: 2916400', // Kansas City, MO
  'kusd: 5507320', // Kenosha, WI
  'lcps: 5102250 3501500 3702610', // Loudoun County, VA; Las Cruces, NM; Lenoir County, NC
  'lps: 3172840 2621840 0805310 2918540', // Lincoln, NE; Livonia, MI; Littleton, CO; Liberty, MO
  'mcps: 2400480 5102520 3018570 3018540', // Montgomery County, MD; Montgomery County, VA; Missoula's two, MT
  'mmsd: 5508520', // Madison, WI
  'mnps: 4703180', // Nashville
  'mps: 5509600 2721240 0404970 0102430', // Milwaukee; Minneapolis; Mesa, AZ; Montgomery, AL
  'nacs: 1808250', // Northwest Allen County, IN
  'nhps: 0902790', // New Haven, CT
  'nps: 3411340 5102670', // Newark, NJ; Norfolk, VA
  'okcps: 4022770', // Oklahoma City
  'ops: 3174820', // Omaha
  'pgcps: 2400510', // Prince George's County, MD
  'pps: 4110040 4219170 5103000 2309930', // Portland, OR; Pittsburgh; Portsmouth, VA; Portland, ME
  'psd: 0803990 1731740 1731230', // Poudre, CO; Plainfield, IL; Peoria, IL
  'pwcs: 5103130', // Prince William County, VA
  'rcas: 4659820', // Rapid City, SD
  'rcps: 5103330 5103300 5103390', // Roanoke County, Roanoke and Rockingham County, VA
  'rcsd: 3624750 2803830', // Rochester, NY; Rankin County, MS
  'rps: 1734510 5103240 2731800', // Rockford, IL; Richmond, VA; Rochester, MN
  'sacs: 1800030', // Southwest Allen County, IN
  'sbcsc: 1810290', // South Bend, IN
  'scsd: 3628590 3904481', // Syracuse, NY; Springfield, OH
  'slps: 2929280', // St. Louis
  'smcps: 2400600', // St. Mary's County, MD
  'smsd: 2011640', // Shawnee Mission, KS
  'spps: 2733840', // Saint Paul, MN
  'sps: 5307710 2511130 5308250 2928860 1737080 5103710', // Seattle; Springfield, MA; Spokane; Springfield, MO; Springfield, IL; Suffolk, VA
  'svvsd: 0805370', // St. Vrain Valley, CO
  'tps: 4030240 3904490', // Tulsa; Toledo, OH
  'u46: 1713710', // Elgin, IL
  'wcpss: 3704720', // Wake County, NC
  'wps: 2513230 1741250', // Worcester, MA; Waukegan, IL
  'wsfcs: 3701500', // Winston-Salem, NC
];

/**
 * More ways to say a district whose name in use is not the directory's (copy-post.ts
 * DISTRICT_NAMES), and its id there.
 */
export const DISTRICT_WORDS: readonly (readonly [words: string, id: string])[] = [
  ['Washington DC', '1100030'],
];

/** A town's name, which the search finds it by, and its state's code. */
export type Town = readonly [name: string, state: string];

/** What a town is called for short, and the town; the likelier one first where it is two. */
export const TOWNS: readonly (readonly [short: string, ...towns: Town[]])[] = [
  ['nyc', ['New York', 'NY']],
  ['nyc doe', ['New York', 'NY']],
  ['dc', ['Washington', 'DC']],
  ['philly', ['Philadelphia', 'PA']],
  ['slc', ['Salt Lake City', 'UT']],
  ['okc', ['Oklahoma City', 'OK']],
  ['kc', ['Kansas City', 'MO'], ['Kansas City', 'KS']],
  ['kcmo', ['Kansas City', 'MO']],
  ['kck', ['Kansas City', 'KS']],
  ['indy', ['Indianapolis', 'IN']],
];

/** New York City's boroughs, which the search index does not have: the middle of each. */
export const BOROUGHS: readonly {
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
}[] = [
  { name: 'Bronx', lat: 40.8448, lon: -73.8648 },
  { name: 'Brooklyn', lat: 40.6501, lon: -73.9496 },
  { name: 'Manhattan', lat: 40.7831, lon: -73.9712 },
  { name: 'Queens', lat: 40.7282, lon: -73.7949 },
  { name: 'Staten Island', lat: 40.5795, lon: -74.1502 },
];
