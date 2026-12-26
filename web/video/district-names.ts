/**
 * The big districts whose name is too long for one caption (phrases.ts LONGEST), by the name a
 * "get ready" video is given ("Detroit Public Schools Community District, Michigan"), and the
 * shorter one people there use. No other name is changed.
 *
 * Each was seen in use on December 25, 2026, by the district itself, its state, the news or a
 * listing. But two take their county from us, for their state has another district of the name:
 * Hamilton Township is in Mercer and in Atlantic County, Evergreen in Clark and in Stevens. A name
 * with no shorter form that is clear and in use is not here ("Chula Vista Elementary" could be one
 * school): it stands whole, over two captions (ready-words.ts). The test holds every big district of the directory to all this
 * (tests/district-names.test.ts).
 */
export const SHORT_NAMES: Readonly<Record<string, string>> = {
  'Cartwright Elementary District, Arizona': 'Cartwright School District',
  'Peoria Unified School District, Arizona': 'Peoria Unified schools',
  'Phoenix Union High School District, Arizona': 'Phoenix Union schools',
  'Alum Rock Union Elementary schools, California': 'Alum Rock schools',
  'Roseville City Elementary schools, California': 'Roseville City schools',
  'Academy School District No. 20, Colorado': 'Academy District 20',
  'Savannah-Chatham County schools, Georgia': 'Savannah-Chatham schools',
  'Detroit Public Schools Community District, Michigan': 'Detroit Public Schools',
  'Rochester Community School District, Michigan': 'Rochester Community Schools',
  'North St. Paul-Maplewood Oakdale schools, Minnesota': 'ISD 622',
  'Rosemount-Apple Valley-Eagan schools, Minnesota': 'District 196',
  'South Washington County schools, Minnesota': 'SoWashCo Schools',
  'Hamilton Township Public School District, New Jersey': 'Hamilton, Mercer County',
  'Chapel Hill-Carrboro City schools, North Carolina': 'Chapel Hill-Carrboro schools',
  'Craven County Board of Education, North Carolina': 'Craven County Schools',
  'Bend-LaPine Administrative schools, Oregon': 'Bend-La Pine Schools',
  'Carrollton-Farmers Branch schools, Texas': 'Carrollton-Farmers Branch ISD',
  'Central Valley School District, Washington': 'Central Valley schools',
  'Evergreen School District (Clark), Washington': 'Evergreen, Clark County',
};
