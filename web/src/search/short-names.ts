/**
 * The short names people use for a district, a town or a city in a storm ("JCPS", "philly", "nyc
 * public schools"). The one list: the post page reads it (post/meant.ts), the build files districts
 * under it (find-format.ts) and the Worker's finder knows by it what to look for (api/src/short.ts).
 * The map's own search does not know them. This module has no imports, so Node loads it directly.
 */

/**
 * A district's letters, and the NCES ids of the districts known by them. Each was checked in
 * December 2026 in the directory's source (the district's web address there, or a school of its own
 * with the letters in its name) or on the district's own site. Letters with several districts have
 * them all, for a page or an answer to show one after the other. Smaller ones are here where their
 * own web address in NCES's table of districts (2024-25) is these letters and they have three
 * schools or more: whoever types them there means that one.
 * An "...isd" or "...usd" also has the districts whose own names those letters are the first letters
 * of ("Austin Independent School District"), from a third of the biggest one's schools on. Letters
 * that a district about as big is known by, but not provably, are left out (KSD, SCPS): one alone
 * would be taken for the one that was meant.
 */
export const DISTRICT_LETTERS: readonly string[] = [
  'aacps: 2400060', // Anne Arundel County, MD
  'aaps: 2602820', // Ann Arbor, MI
  'aasd: 5500390', // Appleton, WI
  'acps: 5100090 2400030 5100120', // Albemarle County, VA; Allegany County, MD; Alexandria, VA
  'aisd: 4808940 4807710 4808700 4808130 4807830 4808090', // Austin, TX; Aldine, TX; Arlington, TX; Amarillo, TX; Alief, TX; Alvin, TX
  'aps: 3500060 1300120 0802340 5100270 3904348', // Albuquerque; Atlanta; Aurora, CO; Arlington, VA; Akron
  'bcps: 2400120 1200180 5100420 5100510 2607560', // Baltimore County, MD; Broward, FL; Botetourt County, VA; Buchanan County, VA; Byron Center, MI
  'bcsd: 4501170 0603630 3619950 3604290 3605460', // Berkeley, SC; Bakersfield City, CA; Bedford, NY; Beekmantown, NY; Brighton, NY
  'bisd: 4811680 4810230 4809670 4811790 4809860 4811190 4812180 4809570', // Brownsville, TX; Birdville, TX; Beaumont, TX; Bryan, TX; Belton, TX; Brazosport, TX; Burleson, TX; Bastrop, TX
  'bps: 2502790 3605850 2503090 3800014 3005140 2905580', // Boston; Buffalo; Brockton, MA; Bismarck; Browning Elementary, MT; Boonville, MO
  'bvsd: 0802490', // Boulder Valley, CO
  'ccisd: 4815270 4814280 4815240 4815300', // Corpus Christi, TX; Clear Creek, TX; Copperas Cove, TX; Corrigan-Camden, TX
  'ccps: 1301230 5100840 2400270 2400240 5100600 5100660 5100750', // Clayton County, GA; Chesterfield County, VA; Charles and Cecil County, MD; Campbell, Caroline and Charlotte County, VA
  'ccs: 3904380 3700011 1801200 2610380 3607770', // Columbus, OH; Cumberland County, NC; Carmel Clay, IN; Coloma, MI; Clinton, NY
  'ccsd: 3200060 1301290 4501440 0802910 4900120 5601470 3620340 3500390 1907170 3606470 4205370', // Clark County, NV; Cobb County, GA; Charleston, SC; Cherry Creek, CO; Cache, UT; Campbell County, WY; Clarkstown, NY; Central, NM; Cherokee, IA; Canton, NY; Central Columbia, PA
  'cfisd: 4816110', // Cypress-Fairbanks, TX
  'cjusd: 0609390', // Colton Joint, CA
  'cms: 3702970', // Charlotte-Mecklenburg, NC
  'cmsd: 3904378 4204890 2801050', // Cleveland; Canon-McMillan, PA; Clarksdale, MS
  'cnusd: 0609850', // Corona-Norco, CA
  'cps: 1709930 3904375 2901000 4400240 1802490 2707380 3606540', // Chicago; Cincinnati; Columbia, MO; Cranston, RI; Crown Point, IN; Caledonia, MN; Carle Place Union Free, NY
  'cusd: 0607440 0609030 0401870 0609620 0609390 0607970 0608130 0608370 0606900 0608760 0607560 0608970', // Capistrano, CA; Clovis, CA; Chandler #80, AZ; Compton, CA; Colton, CA; Central, CA; Ceres, CA; Chico, CA; Calexico, CA; Claremont, CA; Carpinteria, CA; Cloverdale, CA
  'cvesd: 0608610', // Chula Vista Elementary, CA
  'cvsd: 5301110 4205700', // Central Valley, WA; Chartiers Valley, PA
  'dcps: 1100030 1200480 2400300 5101140', // Washington, D.C.; Duval, FL; Dorchester County, MD; Dickenson County, VA
  'dcsd: 0803450 1301740 3200090', // Douglas County, CO; DeKalb County, GA; Douglas County, NV
  'dmps: 1908970', // Des Moines
  'dps: 0803360 3701260 3904384 0901020 1711850', // Denver; Durham, NC; Dayton; Danbury, CT; Decatur, IL
  'dpscd: 2601103', // Detroit
  'dsusd: 0611110', // Desert Sands, CA
  'dvusd: 0407750', // Deer Valley, AZ
  'eacs: 1802850', // East Allen County, IN
  'ecasd: 5504050', // Eau Claire, WI
  'ecisd: 4818180 4818000 4817850 4818280', // Edinburg, TX; Ector County, TX; East Central, TX; El Campo, TX
  'ecsd: 3200120 2612420 4502070', // Elko, NV; East China, MI; Edgefield, SC
  'egusd: 0612330', // Elk Grove, CA
  'episd: 4818300', // El Paso, TX
  'evsc: 1803450', // Evansville, IN
  'fcps: 5101260 2101860 2400330 5101320', // Fairfax County, VA; Fayette County, KY; Frederick County, MD; Fauquier County, VA
  'fcusd: 0613890', // Folsom-Cordova, CA
  'fsusd: 0613360', // Fairfield-Suisun, CA
  'fusd: 0614550 0613920 0614400 0402860 0402920', // Fresno, CA; Fontana, CA; Fremont, CA; Flagstaff, AZ; Florence, AZ
  'fwcs: 1803630', // Fort Wayne, IN
  'fwisd: 4819700', // Fort Worth, TX
  'fwps: 5302820', // Federal Way, WA
  'gbaps: 5505820', // Green Bay, WI
  'ggusd: 0614880', // Garden Grove, CA
  'gpisd: 4821420 4820250', // Grand Prairie, TX; Galena Park, TX
  'grps: 2616440', // Grand Rapids, MI
  'gusd: 0403400 0615240 0615180 0615510 0600051 0615840 0615150', // Gilbert, AZ; Glendale, CA; Gilroy, CA; Goleta Union Elementary, CA; Gridley, CA; Gravenstein Union Elementary, CA; Geyserville, CA
  'hcisd: 4822530', // Harlingen, TX
  'hcps: 5101890 1200870 2400390 5101830', // Henrico County, VA; Hillsborough, FL; Harford County, MD; Hanover County, VA
  'hcpss: 2400420', // Howard County, MD
  'hisd: 4823640 4822170', // Houston; Hallsville, TX
  'hsd: 4100023 2306510', // Hillsboro, OR; Hermon, ME
  'husd: 0616740 0616920 0600014 0403780 0403870 0617430 0600044 0601339', // Hayward, CA; Hemet, CA; Hesperia, CA; Higley, AZ; Humboldt, AZ; Holtville, CA; Healdsburg, CA; Hamilton, CA
  'ips: 1804770 2506480', // Indianapolis; Ipswich, MA
  'ipsd: 1741690', // Indian Prairie, IL
  'iusd: 0684500 0618390', // Irvine, CA; Inglewood, CA
  'jcps: 2102990 3702370 3702340', // Jefferson County (Louisville), KY; Johnston County, NC; Jackson County, NC
  'kckps: 2007950', // Kansas City, KS
  'kcps: 2916400', // Kansas City, MO
  'kusd: 5507320 0400295', // Kenosha, WI; Kingman, AZ
  'lausd: 0622710', // Los Angeles, CA
  'lcisd: 4826580 4815180', // Lamar, TX; Lubbock-Cooper, TX
  'lcps: 5102250 3501500 3702610 5102280', // Loudoun County, VA; Las Cruces, NM; Lenoir County, NC; Louisa County, VA
  'lisd: 4827300 4827030 4828500 4826790 4828110 4826640', // Lewisville, TX; Leander, TX; Lubbock, TX; Laredo, TX; Longview, TX; Lampasas, TX
  'lps: 3172840 2621840 0805310 2918540', // Lincoln, NE; Livonia, MI; Littleton, CO; Liberty, MO
  'lrsd: 0509000', // Little Rock, AR
  'lwsd: 5304230', // Lake Washington, WA
  'mcps: 2400480 5102520 3018570 3018540 5102360 5102490', // Montgomery County, MD; Montgomery County, VA; Missoula's two, MT; Manassas City, VA; Middlesex County, VA
  'mcpss: 0102370', // Mobile County, AL
  'mdusd: 0626370', // Mount Diablo, CA
  'mmsd: 5508520', // Madison, WI
  'mnps: 4703180', // Nashville
  'mps: 5509600 2721240 0404970 0102430', // Milwaukee; Minneapolis; Mesa, AZ; Montgomery, AL
  'mvusd: 0625800 0600029 0600018', // Moreno Valley, CA; Murrieta Valley, CA; Mountain Valley, CA
  'nacs: 1808250', // Northwest Allen County, IN
  'neisd: 4832940', // North East, TX
  'nhcs: 3703330 1800690', // New Hanover County, NC; North Harrison, IN
  'nhps: 0902790', // New Haven, CT
  'nisd: 4833120 4833180 4832160', // Northside, TX; Northwest, TX; Navarro, TX
  'nmusd: 0627240', // Newport-Mesa, CA
  'nps: 3411340 5102670 2508940', // Newark, NJ; Norfolk, VA; Northbridge, MA
  'nsd: 5305910 0626670', // Northshore, WA; National Elementary, CA
  'nvusd: 0626640', // Napa Valley, CA
  'ocps: 1201440', // Orange, FL
  'ocsd: 4503910 3411970', // Orangeburg, SC; Ocean City, NJ
  'okcps: 4022770', // Oklahoma City
  'omsd: 0628470', // Ontario-Montclair, CA
  'ops: 3174820', // Omaha
  'ousd: 0628050 0628650', // Oakland, CA; Orange, CA
  'pgcps: 2400510', // Prince George's County, MD
  'pisd: 4835100 4834320 4834830 4836000 4835190 4834260', // Plano, TX; Pasadena, TX; Pflugerville, TX; Prosper, TX; Pleasanton, TX; Paradise, TX
  'pps: 4110040 4219170 5103000 2309930', // Portland, OR; Pittsburgh; Portsmouth, VA; Portland, ME
  'psd: 0803990 1731740 1731230', // Poudre, CO; Plainfield, IL; Peoria, IL
  'psusd: 0629550', // Palm Springs, CA
  'pvusd: 0405930 0629490 0629640', // Paradise Valley, AZ; Pajaro Valley, CA; Palo Verde, CA
  'pwcs: 5103130', // Prince William County, VA
  'rcas: 4659820', // Rapid City, SD
  'rcps: 5103330 5103300 5103390 5103180', // Roanoke County, Roanoke and Rockingham County, VA; Radford City, VA
  'rcsd: 3624750 2803830 0632130 0102880', // Rochester, NY; Rankin County, MS; Redwood City Elementary, CA; Russell County, AL
  'risd: 4837020 4837650 3502250 4837800', // Richardson, TX; Rockwall, TX; Roswell, NM; Roosevelt, TX
  'rps: 1734510 5103240 2731800', // Rockford, IL; Richmond, VA; Rochester, MN
  'sacs: 1800030', // Southwest Allen County, IN
  'saisd: 4838730 4838700', // San Antonio, TX; San Angelo, TX
  'sausd: 0635310', // Santa Ana, CA
  'sbcsc: 1810290', // South Bend, IN
  'scsd: 3628590 3904481 0509480', // Syracuse, NY; Springfield, OH; Searcy County, AR
  'scusd: 0633840 0635430', // Sacramento City, CA; Santa Clara, CA
  'sfps: 3502370', // Santa Fe, NM
  'sfusd: 0634410', // San Francisco, CA
  'sisd: 4840710 4841220 4840950 4840740 4839180 2680930', // Socorro, TX; Spring, TX; Southwest, TX; Somerset, TX; Sanger, TX; Saginaw, MI
  'sjusd: 0634620 0634590 0634440 0408080', // San Juan, CA; San Jose, CA; San Jacinto, CA; St Johns, AZ
  'slps: 2929280', // St. Louis
  'smcps: 2400600', // St. Mary's County, MD
  'smsd: 2011640 4222050', // Shawnee Mission, KS; South Middleton, PA
  'spps: 2733840', // Saint Paul, MN
  'sps: 5307710 2511130 5308250 2928860 1737080 5103710 4027300', // Seattle; Springfield, MA; Spokane; Springfield, MO; Springfield, IL; Suffolk, VA; Seminole, OK
  'susd: 0638010 0407570 0408170 0635250 0636270 0636970 0407300 4111610', // Stockton, CA; Scottsdale, AZ; Sunnyside, AZ; Sanger, CA; Selma, CA; Snowline, CA; Sahuarita, AZ; South Umpqua, OR
  'svusd: 0633860 0636840 0636820 0600159', // Saddleback Valley, CA; Simi Valley, CA; Silver Valley, CA; Scott Valley, CA
  'svvsd: 0805370', // St. Vrain Valley, CO
  'swcsd: 3904480', // South-Western City, OH
  'tps: 4030240 3904490 5308700 2633720', // Tulsa; Toledo, OH; Tacoma, WA; Tecumseh, MI
  'trusd: 0601332', // Twin Rivers, CA
  'tsd: 0805400 4223550', // Thompson School District, CO; Towanda, PA
  'tusd: 0408800 0639420 0640150 0600047 0600158', // Tucson, AZ; Torrance, CA; Tustin, CA; Tracy, CA; Turlock, CA
  'tvusd: 0600028', // Temecula Valley, CA
  'u46: 1713710', // Elgin, IL
  'ucps: 3704620 4704290', // Union County, NC; Union County, TN
  'uisd: 4843650', // United, TX
  'vusd: 0641160 0640980 0641190 0408850 0640590', // Visalia, CA; Ventura, CA; Vista, CA; Vail, AZ; Vacaville, CA
  'wcps: 2400660 5103870', // Washington County, MD; Warren County, VA
  'wcpss: 3704720', // Wake County, NC
  'wcs: 4704530 5103900 1812450 3904502', // Williamson County, TN; Washington County, VA; Washington, IN; Wellston City, OH
  'wesd: 0409060', // Washington, AZ
  'wps: 2513230 1741250 0905070 2513050 5104050 4032460', // Worcester, MA; Waukegan, IL; Wethersfield, CT; Wilmington, MA; Winchester City, VA; Wewoka, OK
  'wsd: 4901200 5009360', // Weber, UT; Winooski Incorporated, VT
  'wsfcs: 3701500', // Winston-Salem, NC
  'yisd: 4846680 4846650', // Ysleta, TX; Yorktown, TX
];

/** The name in use of a district that the directory writes another way, by its id. */
export const DISTRICT_NAMES: Readonly<Record<string, string>> = {
  '0803360': 'Denver',
  '0806480': 'Widefield',
  '1100030': 'D.C. Public Schools',
  '1602100': 'West Ada',
  '5000395': 'Essex Westford',
};

/** More ways to say a district, and its id: what its own site calls it, or its city. */
export const DISTRICT_WORDS: readonly (readonly [words: string, id: string])[] = [
  ['Washington DC', '1100030'],
  ['Jeffco', '0804800'],
  ['Metro Nashville', '4703180'],
];

/** New York City's 32 numbered districts, as the directory writes them (pipeline social/storm.py NYC_PART). */
export const NEW_YORK_PART = /^new york city geographic district #/iu;

/** What New York City's schools are called together: one city, 32 districts in the directory. */
export const NEW_YORK_WORDS: readonly string[] = [
  'nyc',
  'new york city',
  'nyc doe',
  'nycdoe',
  'nycps',
  'new york city doe',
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

const joined = (words: string): string => words.toLowerCase().replace(/[^a-z0-9]+/gu, '');

/** Every short name of a district or a city that has a place of its own in the finder's files. */
export interface ShortName {
  /** Its letters and digits alone: "u46", "westada". */
  readonly key: string;
  /** letters: hardly ever said of another. name: other places have it too ("Denver"). */
  readonly kind: 'letters' | 'name' | 'city';
  /** NCES ids of its districts. A city's are known by their names (NEW_YORK_PART). */
  readonly ids: readonly string[];
}

const ABOUT_SCHOOLS = /\b(?:public|schools?|district)\b/giu;
export const SHORT_NAMES: ReadonlyMap<string, ShortName> = new Map(
  [
    ...DISTRICT_LETTERS.map((line): ShortName => {
      const [key = '', ids = ''] = line.split(': ');
      return { key, kind: 'letters', ids: ids.split(' ') };
    }),
    ...[
      ...Object.entries(DISTRICT_NAMES).map(([id, name]) => [name, id] as const),
      ...DISTRICT_WORDS,
    ].map(([name, id]): ShortName => ({
      key: joined(name.replace(ABOUT_SCHOOLS, '')),
      kind: 'name',
      ids: [id],
    })),
    ...NEW_YORK_WORDS.map((words): ShortName => ({ key: joined(words), kind: 'city', ids: [] })),
  ].map((each) => [each.key, each]),
);
