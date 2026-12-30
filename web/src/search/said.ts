/**
 * Names as people say them: one rule for which school or district a text names, by the words of its
 * name, its level, and the town, district and state said with it ("Pioneer High School Ann Arbor",
 * "washburn hs minneapolis", "Fairfax County Public Schools"). The Worker's finder reads it
 * (api/src/finder.ts), the build cuts the finder's files by it (tools/find-files.ts), and the map's
 * search asks it for the words of a text it finds nothing for (school-word.ts).
 *
 * A name and a text are read alike (`readName`), with the search's own tokens and abbreviations
 * (normalize.ts), into:
 *
 *   core    the words that say which one it is ("washburn", "ps 321", "saint ignatius")
 *   levels  high, junior high, middle, intermediate, elementary, primary: "HS", "Sr High" and
 *           "Senior High School" are all high; a level never swaps for another one
 *   soft    words that may be left out or added ("catholic", "charter", "public", an initial)
 *
 * `costOf` then says how far a text is from one school or district: null where they are two
 * different ones, 0 where everything said fits. Every word said must be in the name, or be the
 * town, the district or the state. A word of the name that was not said costs, so "Washington High"
 * is George Washington High only where nothing is called just that.
 */
import { ABBREVIATIONS, ruleHolds, tokenize } from './normalize.ts';
import { STATES } from './states.ts';

/** Under this a name is what was said; from here on it is only close to it. */
export const CLOSE = 5;
/** What each difference costs (costOf). */
const COST = {
  /** A plural or another spelling of the same word: "Hill" for "Hills". */
  spelling: 2,
  soft: 1,
  /** Two levels of which one is the one said ("Junior-Senior High"). */
  sharedLevel: 2,
  /** No level in the name, and its grades are of the one said. */
  byGrades: 2,
  /** A number said as "PS" where the name has "IS", or a name after a number that was left out. */
  designator: 2,
  /** A place said that is its district and not its town. */
  districtOnly: 1,
  /** The place said before the name. */
  placeFirst: 2,
  /** The school's own town in its name, not said. */
  ownTown: 5,
  /** Only a part of its town was said: Chicago for Chicago Heights, which is another town. */
  otherTown: 5,
  /** "Salem Catholic School", for a school that is called just by its town and is none. */
  otherSchool: 5,
  /** Another level of the same years: a middle school called a junior high. */
  nearLevel: 8,
  /** The text says a school and it is a district, or the other way round. */
  otherKind: 10,
  extra: 10,
  /** One of those is before the words said: Upper Pine Hollow goes after Pine Hollow Lakes. */
  before: 1,
} as const;
/** What a letter mistyped costs (the finder's last try). */
export const TYPO = 20;
/** From here on it is another one. */
const TOO_FAR = 31;

/** Words that say nothing of which school it is. */
const STOP = new Set(
  'the of and for at in a an on near by no number school schools district'.split(' '),
);
/** Words of a name that may be missing on either side. */
const SOFT = new Set(
  (
    'catholic parochial parish charter public magnet campus program inc llc community junior senior ' +
    'child children preschool sch k8 k12 k6 k5 k4'
  ).split(' '),
);
/** Those of them that say which school it is, where its name has nothing else but its town. */
const KIND_SAID = new Set(
  'catholic parochial parish charter magnet community child children preschool'.split(' '),
);
/** The same for a district's name, whose kind is said in many ways. */
const DISTRICT_SOFT = new Set(
  (
    'unified independent consolidated community unit city county area local exempted village joint union ' +
    'regional township reorganized free central municipal supervisory corp corporation public ' +
    'cooperative administrative parish board education department inc state'
  ).split(' '),
);
/** After "High", these make it a word of the name: "High Point", "High Desert". */
export const HIGH_NAMES = new Set(
  (
    'point desert plain plains bridge tech technology country meadow meadows mountain sierra rock ridge ' +
    'springs road street peak hill hills view island valley prairie lakes'
  ).split(' '),
);
const LEVEL_END = new Set(['school', 'schools', 'campus', 'district', 'magnet', 'charter']);
/** New York's kinds of numbered schools, before their numbers. */
const DESIGNATORS = new Set(['ps', 'is', 'ms', 'jhs', 'hs', 'es']);
const LEVEL_SAID =
  /^(?:high|hs|shs|jhs|jh|middle|elementary|elem|es|primary|intermediate|junior|jr|senior|sr|school|academy)$/;
/** Letters written apart: "J H", "H S", "P S". */
const APART = new Set(['jh', 'hs', 'ms', 'es', 'ps', 'jhs', 'shs']);
/** Short forms people say that no directory writes, beside the search's own. */
const SAID: Readonly<Record<string, string>> = {
  mlk: 'martin luther king',
  nyc: 'new york city',
  jfk: 'john f kennedy',
  fdr: 'franklin d roosevelt',
  ed: 'education',
};
/** One spelling for words said for each other. */
export const SAME: Readonly<Record<string, string>> = {
  street: 'saint',
  sainte: 'saint',
  mountain: 'mount',
  anne: 'ann',
  centre: 'center',
  technical: 'tech',
  technology: 'tech',
  technological: 'tech',
  preparatory: 'prep',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
};

/** Single-word abbreviations by their short form, from the search's own rules. */
const LONG = new Map<string, readonly string[]>();
for (const rule of ABBREVIATIONS) {
  const [short] = rule.short;
  // "St." is Saint and Street, which SAME reads as one.
  if (
    short !== undefined &&
    rule.short.length === 1 &&
    rule.place === undefined &&
    !LONG.has(short)
  )
    LONG.set(short, rule.long);
}
for (const [short, long] of Object.entries(SAID)) LONG.set(short, long.split(' '));
const PLACED = ABBREVIATIONS.filter((rule) => rule.place !== undefined);

/** The one spelling of a word. Own words only: every object has a "constructor". */
const sameAs = (word: string): string => (Object.hasOwn(SAME, word) ? (SAME[word] ?? word) : word);

const isNumber = (word: string): boolean => /^\d+[a-z]?$/.test(word);

/** What two spellings of one word share: "hills" and "hill". */
export function keyOf(word: string): string {
  return word.length >= 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}

export interface NameRead {
  readonly core: readonly string[];
  /** Of "HJMIEP": high, junior high, middle, intermediate, elementary, primary; '' for none. */
  readonly levels: string;
  readonly soft: readonly string[];
  /** Whether the words "school", "schools", or a district's kind are in it. */
  readonly school: boolean;
  readonly schools: boolean;
  readonly district: boolean;
}

/** The tokens with letters put together, numbers bare and abbreviations spelled out. */
function spelledOut(tokens: readonly string[]): string[] {
  const joined: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? '';
    if (token.length === 1) {
      const three = token + (tokens[i + 1] ?? '') + (tokens[i + 2] ?? '');
      const two = token + (tokens[i + 1] ?? '');
      if (three.length === 3 && APART.has(three)) {
        joined.push(three);
        i += 2;
        continue;
      }
      if (two.length === 2 && APART.has(two)) {
        joined.push(two);
        i += 1;
        continue;
      }
      const next = tokens[i + 1] ?? '';
      if (token === 'k' && /^\d{1,2}$/.test(next)) {
        joined.push(`k${next}`);
        i += 1;
        continue;
      }
    }
    // "O Fallon", "Mc Kinley": one word, as most write it.
    const after = tokens[i + 1] ?? '';
    if ((token === 'o' || token === 'mc') && /^[a-z]{4,}$/.test(after)) {
      joined.push(token + after);
      i += 1;
      continue;
    }
    const glued = /^(ps|is|ms|jhs|hs|es)(\d+)$/.exec(token);
    if (glued) joined.push(...glued.slice(1));
    else joined.push(token);
  }
  const out: string[] = [];
  for (let i = 0; i < joined.length; i++) {
    const token = joined[i] ?? '';
    const next = joined[i + 1] ?? '';
    // "PS 321", "PS/IS 155", "Public School 321".
    if (DESIGNATORS.has(token) && (isNumber(next) || DESIGNATORS.has(next))) {
      out.push(token);
      continue;
    }
    if (token === 'public' && next === 'school' && isNumber(joined[i + 2] ?? '')) {
      out.push('ps');
      i += 1;
      continue;
    }
    if (isNumber(token)) {
      out.push(token.replace(/^0+(?=\d)/, ''));
      continue;
    }
    const placed = PLACED.find((rule) => ruleHolds(joined, 0, joined.length, i, rule));
    if (placed) out.push(...placed.long);
    else out.push(...(LONG.get(token) ?? [token]));
  }
  return out.map(sameAs);
}

/** Reads a school's or a district's name, or a text that names one, from its tokens (tokenize). */
export function readTokens(tokens: readonly string[], ofDistrict = false): NameRead {
  // "Washington High School - 01": an office's number for it, which hardly anybody says.
  const office = tokens.length > 2 && !ofDistrict && /^0\d$/.test(tokens.at(-1) ?? '');
  const words = spelledOut(office ? tokens.slice(0, -1) : tokens);
  const levels = new Set<string>();
  const core: string[] = [];
  const soft: string[] = [];
  let school = false;
  let schools = false;
  let district = false;
  const last = words.length - 1;
  for (let i = 0; i <= last; i++) {
    const word = words[i] ?? '';
    const next = words[i + 1] ?? '';
    if (word === 'school') school = true;
    if (word === 'schools') schools = true;
    // "Union High School District" is one; "Clear Fork District Elementary School" is a school.
    if (word === 'district') district = true;
    else if (word === 'school') district = false;
    if (word === 'junior' || word === 'senior') {
      const high = next === 'high' || (word === 'junior' && next === 'senior');
      if (high && word === 'junior') levels.add('J');
      if (high || (word === 'senior' && i === last && i > 0)) {
        if (word === 'senior') levels.add('H');
        // "Junior High" is one level: its "High" is not read again.
        if (word === 'junior' && next === 'high') i += 1;
        continue;
      }
    }
    if (word === 'high' && (i > 0 || i === last || LEVEL_END.has(next)) && !HIGH_NAMES.has(next)) {
      levels.add('H');
      continue;
    }
    if (word === 'middle' && (i > 0 || i === last || LEVEL_END.has(next) || next === 'high')) {
      levels.add('M');
      continue;
    }
    if (word === 'elementary' || word === 'primary' || word === 'intermediate') {
      levels.add(word === 'elementary' ? 'E' : word === 'primary' ? 'P' : 'I');
      continue;
    }
    // "A" after a name is a letter of it ("Creekside A"), before one it is an article.
    if (STOP.has(word) && !(word === 'a' && i > 0)) continue;
    // "Creekside A" is not Creekside B: only a letter with a word on each side is an initial.
    const initial = /^[a-z]$/.test(word) && i > 0 && i < last && !LEVEL_END.has(next);
    if (initial || SOFT.has(word) || (ofDistrict && (DISTRICT_SOFT.has(word) || isNumber(word))))
      soft.push(word);
    else if (!core.includes(word)) core.push(word);
  }
  if (office) soft.push(String(Number(tokens.at(-1))));
  // A name of soft words alone ("Community High School"): they are what it is called.
  if (core.length === 0) core.push(...new Set(soft.splice(0)));
  return { core, levels: [...levels].sort().join(''), soft, school, schools, district };
}

export const readName = (name: string, ofDistrict = false): NameRead =>
  // "School District No. 1 in the county of Denver and State": where it is, in a lawyer's words.
  readTokens(
    tokenize(name.replace(/ in the count(?:y|ies) of | and state\b.*$/giu, ' ')),
    ofDistrict,
  );

/** The words of a town's or a district's name by which a text can say it, as keys. */
export function placeKeys(name: string): string[] {
  const keys = spelledOut(tokenize(name))
    .filter((word) => !STOP.has(word))
    .map(keyOf);
  return [...new Set(keys)];
}

// --- A text ------------------------------------------------------------------------------------

/** One school or district, read for costOf. */
export interface Candidate extends Pick<NameRead, 'core' | 'levels' | 'soft'> {
  readonly isDistrict: boolean;
  readonly state: string;
  /** Two words of its name written as one ("lakeview" of Lake View), where another name has that. */
  readonly joined: readonly string[];
  /** Keys of its town's and its district's words (placeKeys). */
  readonly city: readonly string[];
  readonly district: readonly string[];
  /** Grades as numbers, kindergarten 0 and before it -1; null where the directory gives none. */
  readonly low: number | null;
  readonly high: number | null;
}

/** A text as people say it, read once for every candidate. */
export interface Said extends NameRead {
  /** Its words as they were said, without the question around them. */
  readonly words: readonly string[];
  /** Places in `core` that a state's name or code is said by. */
  readonly states: readonly {
    readonly from: number;
    readonly to: number;
    readonly code: string;
  }[];
}

const STATE_BY_NAME = new Map<string, string>(
  STATES.flatMap(([code, name]) => [
    [name.toLowerCase(), code],
    [code.toLowerCase(), code],
  ]),
);
const STATE_WORDS_MOST = 3;

/** A state by its two letters or its name in full, or null. */
export function stateNamed(text: string): string | null {
  return STATE_BY_NAME.get(tokenize(text).join(' ')) ?? null;
}

/** Reads a text that names a school or a district, with whatever place is said in it. */
export function readSaid(text: string): Said {
  // A ZIP code at the end says a place no name has; nothing here knows which.
  const said = text
    .replace(/\bwashington,?\s+d\.?\s?c\b\.?/iu, 'District of Columbia')
    .replace(/[\s,]+\d{5}(?:-\d{4})?\s*$/u, '');
  const tokens = tokenize(said);
  /**
   * Codes after a comma are states wherever they stand, but for the start of a town ("La Crosse",
   * "Mt. Prospect", "De Pere"); one at the end is, after a word.
   */
  const afterComma = new Set(
    [...said.matchAll(/,\s*(?!(?:la|mt|de)\b\.?\s*[a-z])([a-z]{2})\b/giu)].map((m) =>
      (m[1] ?? '').toLowerCase(),
    ),
  );
  const spans: { from: number; to: number; code: string }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    for (let n = Math.min(STATE_WORDS_MOST, tokens.length - i); n >= 1; n--) {
      const words = tokens.slice(i, i + n).join(' ');
      const code = STATE_BY_NAME.get(words);
      if (code === undefined) continue;
      if (words.length === 2) {
        const ends =
          i === tokens.length - 1 && i > 0 && tokens.slice(0, i).some((t) => t.length > 2);
        const comma = afterComma.has(words) && i > 0;
        if (!ends && !comma) continue;
        // "Washburn MS" is a middle school; "Washburn High MS" is in Mississippi.
        if (words === 'ms' && !comma && !tokens.slice(0, i).some((t) => LEVEL_SAID.test(t)))
          continue;
      }
      spans.push({ from: i, to: i + n, code });
      i += n - 1;
      break;
    }
  }
  // Each state's words are read as one word of the core, so its place in it can be told; a lone
  // code is no abbreviation there ("co", "in").
  const marked: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = spans.findIndex((span) => span.from === i);
    marked.push(n < 0 ? (tokens[i] ?? '') : `\u0001${String(n)}`);
    i = (spans[n]?.to ?? i + 1) - 1;
  }
  const read = readTokens(marked);
  const core: string[] = [];
  const states: { from: number; to: number; code: string }[] = [];
  for (const word of read.core) {
    const span = word.startsWith('\u0001') ? spans[Number(word.slice(1))] : undefined;
    if (span === undefined) {
      if (!core.includes(word)) core.push(word);
      continue;
    }
    const from = core.length;
    core.push(...tokens.slice(span.from, span.to).filter((t) => t.length > 0));
    states.push({ from, to: core.length, code: span.code });
  }
  return { ...read, words: tokens, core, states };
}

// --- How far a text is from a school -------------------------------------------------------------

const YEARS: Readonly<Record<string, (low: number, high: number) => boolean>> = {
  H: (_low, high) => high >= 10,
  J: (low, high) => low <= 9 && high >= 7,
  M: (low, high) => low <= 8 && high >= 6,
  I: (low, high) => low <= 8 && high >= 3,
  E: (low) => low <= 4,
  P: (low) => low <= 2,
};
const NEAR_LEVELS: readonly (readonly [string, string])[] = [
  ['J', 'M'],
  ['I', 'M'],
  ['I', 'J'],
  ['E', 'P'],
  ['E', 'I'],
];

function levelCost(said: string, of: Candidate): number | null {
  if (said === '' || said === of.levels) return 0;
  const levels = said.split('');
  if (of.levels === '') {
    if (of.isDistrict) return COST.byGrades;
    const { low, high } = of;
    if (low === null || high === null) return COST.byGrades;
    return levels.some((level) => YEARS[level]?.(low, high)) ? COST.byGrades : null;
  }
  if (levels.some((level) => of.levels.includes(level))) return COST.sharedLevel;
  const near = NEAR_LEVELS.some(
    ([a, b]) =>
      (said.includes(a) && of.levels.includes(b)) || (said.includes(b) && of.levels.includes(a)),
  );
  return near ? COST.nearLevel : null;
}

/** Whether a word of a town is anywhere in the text: in its name, its level ("Middle River"), too. */
const saysPlace = (said: Said, key: string): boolean =>
  said.core.some((word) => keyOf(word) === key) ||
  said.words.some((word) => keyOf(sameAs(word)) === key);

/** How far `said` is from `of`, or null where it is another one. */
export function costOf(said: Said, of: Candidate): number | null {
  const level = levelCost(said.levels, of);
  if (level === null) return null;
  let cost = level;
  let otherKind = false;
  if (of.isDistrict) {
    // A level or a lone "school" names a school, unless the text says district.
    if (!said.district && !said.schools) {
      if (said.levels !== '' && of.levels === '') return null;
      otherKind = said.levels !== '' || said.school;
    }
  } else if (said.district) return null;
  else otherKind = said.schools;
  if (otherKind) cost += COST.otherKind;

  const name = of.core.map(keyOf);
  const used = new Set<number>();
  const { core } = said;
  let placed = false;
  let inTown = false;
  let placeFirst = false;
  let farther = 0;
  let spelling = 0;
  let missing = 0;
  for (let i = 0; i < core.length; i++) {
    const span = said.states.find(({ from }) => from === i);
    // A state's words are the state's where it is in that one, unless its name has them all.
    if (span !== undefined) {
      const words = core.slice(span.from, span.to).map(keyOf);
      const own = words.every((word) => name.includes(word));
      if (!own && span.code === of.state) {
        i = span.to - 1;
        continue;
      }
      // Two letters are said of a state and of nothing else.
      if (!own && span.to === span.from + 1 && (core[i] ?? '').length === 2) return null;
    }
    const word = core[i] ?? '';
    const key = keyOf(word);
    // One word for two of the name's: they stand beside each other.
    if (of.joined.includes(key)) {
      const two = name.findIndex((first, n) => first + (name[n + 1] ?? '') === key);
      if (two >= 0) {
        used.add(two).add(two + 1);
        spelling = COST.spelling;
        continue;
      }
    }
    const at = name.indexOf(key);
    if (at >= 0) {
      used.add(at);
      if (of.core[at] !== word) spelling = COST.spelling;
      if (placed) placeFirst = true;
      continue;
    }
    if (of.city.includes(key) || of.district.includes(key)) {
      if (of.city.includes(key)) inTown = true;
      else farther = COST.districtOnly;
      placed = true;
      continue;
    }
    if (of.soft.includes(word)) continue;
    if (DESIGNATORS.has(word)) {
      missing += COST.designator;
      continue;
    }
    // A district's kind is said in many ways ("Area", "City", "Unified"), and seldom its number.
    // But "Michigan State" is a university, and not Michigan City's schools.
    if (of.isDistrict && word !== 'state' && DISTRICT_SOFT.has(word)) {
      missing += COST.soft;
      continue;
    }
    if (of.isDistrict && isNumber(word) && !of.soft.some(isNumber)) {
      // "PS 392 Penn Yan" is a school, and not the district of that town.
      missing += said.district || said.schools ? COST.designator : COST.otherKind;
      continue;
    }
    // "Lincoln El Springfield": the search reads that "El" only at a name's end.
    if (word === 'el' && i > 0 && (of.levels.includes('E') || of.levels === '')) continue;
    return null;
  }
  // A name of such words alone ("Catholic High School") is said by them.
  for (const word of said.soft) {
    const at = name.indexOf(keyOf(word));
    if (at >= 0) used.add(at);
  }
  // Its town and its district say where, not which: some word of its own name has to be said.
  if (used.size === 0) return null;
  if (inTown && of.city.some((key) => !saysPlace(said, key))) cost += COST.otherTown;
  cost += spelling + missing + farther + (placeFirst ? COST.placeFirst : 0);

  const numbered = of.core.findIndex((word) => isNumber(word));
  const byNumber =
    !of.isDistrict &&
    numbered > 0 &&
    DESIGNATORS.has(of.core[numbered - 1] ?? '') &&
    used.has(numbered);
  const firstUsed = Math.min(...used);
  let after = 0;
  let before = 0;
  let unsaid = 0;
  of.core.forEach((word, at) => {
    if (used.has(at)) return;
    // "PS 321" is PS 321 William Penn: the name after the number is hardly ever said.
    if (byNumber || (DESIGNATORS.has(word) && !of.isDistrict)) after = COST.soft;
    else if (isNumber(word) && DESIGNATORS.has(of.core[at - 1] ?? '')) after = COST.designator;
    else {
      const own = of.city.includes(name[at] ?? '') && !of.isDistrict;
      cost += own ? COST.ownTown : COST.extra;
      unsaid++;
      if (at < firstUsed) before = COST.before;
    }
  });
  // Half a name goes only as far as its town: "Pine Hollow" is not Pine Lakes in the Hollow
  // district, and "Pine School" not the Pine Lakes district.
  if ((farther > 0 || otherKind) && unsaid > 0) return null;
  cost += after + before;
  const left = of.soft.filter(
    // Hardly anybody says a district's number.
    (word) =>
      !(of.isDistrict && isNumber(word)) && !said.soft.includes(word) && !core.includes(word),
  ).length;
  // "Independent Community School District" is no farther than "Community School District".
  cost += of.isDistrict ? Math.min(left, 1) * COST.soft : left * COST.soft;
  const townOnly = !of.isDistrict && [...used].every((at) => of.city.includes(name[at] ?? ''));
  for (const word of said.soft) {
    const known = of.soft.includes(word) || of.core.includes(word);
    const key = keyOf(word);
    if (known || of.city.includes(key) || of.district.includes(key)) continue;
    // Creekside A is not Creekside B; an initial that is left out is no matter.
    cost +=
      word.length === 1 && of.soft.some((other) => other.length === 1) ? COST.extra : COST.soft;
    if (townOnly && KIND_SAID.has(word)) cost += COST.otherSchool;
  }
  return cost < TOO_FAR ? cost : null;
}

/**
 * Whether the text is a name just as it is written, with nothing after it but its place: that one
 * is meant, whatever its words say elsewhere ("District of Columbia International School").
 */
export function isWhole(said: Said, name: string, of: Candidate): boolean {
  const words = said.words.slice(said.words[0] === 'the' ? 1 : 0);
  const written = name.replace(/^the\s+/iu, '');
  // Most names start another way: one look and on.
  if (!written.toLowerCase().startsWith((words[0] ?? '').slice(0, 1))) return false;
  const own = tokenize(written);
  if (own.length > words.length || own.some((word, n) => word !== words[n])) return false;
  let rest = words.slice(own.length);
  for (let n = STATE_WORDS_MOST; n > 0; n--)
    if (n <= rest.length && STATE_BY_NAME.get(rest.slice(-n).join(' ')) === of.state) {
      rest = rest.slice(0, -n);
      break;
    }
  const keys = placeKeys(rest.join(' '));
  return (
    keys.every((key) => of.city.includes(key) || of.district.includes(key)) &&
    // Chicago is not Chicago Heights.
    (!keys.some((key) => of.city.includes(key)) || of.city.every((key) => saysPlace(said, key)))
  );
}

/** Whether a text says a district by a district's words ("Hoover City", "Los Angeles Unified"). */
export const saysDistrict = (said: Said): boolean =>
  said.levels === '' &&
  !said.school &&
  (said.schools || said.district || [...said.core, ...said.soft].some((w) => DISTRICT_SOFT.has(w)));

/** The text with one of its words read as another, or two of them as one (the finder's last try). */
export function reread(said: Said, at: number, word: string, two = false): Said {
  const core = [...said.core.slice(0, at), sameAs(word), ...said.core.slice(at + (two ? 2 : 1))];
  const states = said.states
    .filter(({ from, to }) => to <= at || from > at + (two ? 1 : 0))
    .map((span) =>
      two && span.from > at ? { ...span, from: span.from - 1, to: span.to - 1 } : span,
    );
  return { ...said, core, states };
}

/**
 * How many of a name's words (a line's first field) the text says nowhere: each costs `ownTown` at
 * least, so that a name with more of them can wait until none with fewer fits. A numbered school's
 * and one with two words said as one are left to costOf.
 */
export function unsaidIn(said: Said): (core: string, joined: string) => number {
  const known = new Set(
    [...said.words.map(sameAs), ...said.words, ...said.core, ...said.soft].map(keyOf),
  );
  return (core, joined) => {
    if (joined !== '') return 0;
    let unsaid = 0;
    for (const word of core.split(' ')) {
      if (DESIGNATORS.has(word)) return 0;
      if (!known.has(keyOf(word))) unsaid++;
    }
    return unsaid;
  };
}
/** The least that each of those costs. */
export const UNSAID_LEAST = COST.ownTown;

/** The keys that every school or district the text names must have: what is looked for in a line. */
export function mustHave(said: Said): string[] {
  const { core, states } = said;
  return core
    .filter(
      (word, at) =>
        !states.some(({ from, to }) => from <= at && at < to) &&
        !DESIGNATORS.has(word) &&
        !DISTRICT_SOFT.has(word) &&
        !SOFT.has(word) &&
        !isNumber(word) &&
        word !== 'el',
    )
    .map(keyOf);
}
