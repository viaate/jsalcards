/**
 * Connecticut's eight counties, by the towns and villages its schools' addresses name. Since 2022
 * the Census, and so the directory, gives a school there its planning region ("Western Connecticut
 * Planning Region"), which nobody searches closings by: people still say "Fairfield County"
 * (docs/search.md), whose towns never change.
 */
const TOWNS: Readonly<Record<string, string>> = {
  'Fairfield County':
    'Bethel, Bridgeport, Brookfield, Cos Cob, Danbury, Darien, Easton, Fairfield, Greenwich, Monroe, New Canaan, New Fairfield, Newtown, Norwalk, Old Greenwich, Redding, Ridgefield, Riverside, Sandy Hook, Shelton, Sherman, Southport, Stamford, Stratford, Trumbull, Weston, Westport, Wilton',
  'Hartford County':
    'Avon, Berlin, Bloomfield, Bristol, Broad Brook, Burlington, Canton, East Berlin, East Granby, East Hartford, East Hartland, East Windsor, Enfield, Farmington, Glastonbury, Granby, Hartford, Hartland, Kensington, Manchester, Marlborough, New Britain, New Britian, Newington, Plainville, Plantsville, Rocky Hill, Simsbury, South Glastonbury, South Windsor, Southington, Suffield, Tariffville, Unionville, Weatogue, West Hartford, West Simsbury, West Suffield, Wethersfield, Windsor, Windsor Locks',
  'Litchfield County':
    'Barkhamsted, Bethlehem, Bridgewater, Canaan, Colebrook, Cornwall, Falls Village, Goshen, Harwinton, Hawrinton, Kent, Lakeville, Litchfield, Morris, New Hartford, New Milford, New Preston, Norfolk, North Canaan, Northfield, Oakville, Plymouth, Roxbury, Salisbury, Sharon, South Kent, Terryville, Thomaston, Torrington, Warren, Washington, Washington Depot, Watertown, West Cornwall, Winchester, Winsted, Woodbury',
  'Middlesex County':
    'Centerbrook, Chester, Clinton, Cromwell, Deep River, Durham, East Haddam, East Hampton, Essex, Haddam, Higganum, Ivoryton, Killingworth, Middlefield, Middletown, Moodus, Old Saybrook, Portland, Westbrook',
  'New Haven County':
    'Ansonia, Beacon Falls, Bethany, Branford, Cheshire, Derby, East Haven, Guilford, Hamden, Madison, Meriden, Middlebury, Milford, Naugatuck, New Haven, North Branford, North Haven, Northford, Orange, Oxford, Prospect, Seymour, Southbury, Wallingford, Waterbury, West Haven, Wolcott, Woodbridge, Yalesville',
  'New London County':
    'Baltic, Bozrah, Colchester, East Lyme, Franklin, Gales Ferry, Griswold, Groton, Jewett City, Lebanon, Ledyard, Lisbon, Lyme, Montville, Mystic, New London, Niantic, North Franklin, North Stonington, Norwich, Oakdale, Old Lyme, Pawcatuck, Preston, Quaker Hill, Salem, Sprague, Stonington, Taftville, Uncasville, Voluntown, Waterford',
  'Tolland County':
    'Andover, Bolton, Columbia, Coventry, Ellington, Hebron, Mansfield, Mansfield Center, Rockville, Somers, Stafford, Stafford Springs, Storrs, Tolland, Union, Vernon, West Willington, Willington',
  'Windham County':
    'Ashford, Brooklyn, Canterbury, Central Village, Chaplin, Danielson, Dayville, Eastford, Hampton, Killingly, Moosup, North Grosvenordale, North Windham, Plainfield, Pomfret, Pomfret Center, Putnam, Scotland, Sterling, Thompson, Willimantic, Windham, Woodstock',
};

const COUNTIES: ReadonlyMap<string, string> = new Map(
  Object.entries(TOWNS).flatMap(([county, towns]) =>
    towns.split(', ').map((town): [string, string] => [town.toLowerCase(), county]),
  ),
);

/** The county of a Connecticut town or village, or null for one not in the list. */
export function connecticutCounty(town: string): string | null {
  return COUNTIES.get(town.toLowerCase()) ?? null;
}
