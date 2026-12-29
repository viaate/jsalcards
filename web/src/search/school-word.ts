/**
 * Names as people say them, for the map's search: the word "school" typed after a name, and the
 * words the directory leaves out.
 *
 * In the engine every word typed must match, and it leaves out "school" only where
 * nothing else is found (engine.ts looser). But the directory writes many names without
 * it, so "wrenwood school" found the Wrenwood School District and hid Wrenwood
 * Elementary. Here the text is asked again without the word, as the iPhone app does
 * (SchoolFinder.swift), and the schools that finds are added to those the text found.
 *
 * A text that finds nothing at all is asked once more by the words of the name alone, and the
 * rule the Worker's finder has (said.ts) keeps what it takes for the same one: without "the" and
 * "school district", "HS" for a "High", "Junior High" for a "J H". Only such a text pays for it:
 * one that finds something is answered as before.
 */
import { DEFAULT_LIMIT, MAX_LIMIT, isNear } from './engine';
import type { SearchEngine } from './engine';
import { tokenize } from './normalize';
import { Tier } from './query';
import { costOf, placeKeys, readName, readSaid } from './said';
import type { NearView, SearchHit, SearchResults } from './types';

const SCHOOL_WORDS = new Set(['school', 'schools']);
/** Words that are no name by themselves: "the school" is asked only as it is. */
const NO_NAME = new Set(['the', 'my', 'a', 'school', 'schools']);
/** What a name's words are made of. */
const LETTER = /[\p{L}\p{N}]/u;

/** The text without its last "school" after a name, or null where it has none. */
function withoutSchool(raw: string): string | null {
  const spans: number[][] = [];
  const tokens = tokenize(raw, spans);
  const at = tokens.findLastIndex((token) => SCHOOL_WORDS.has(token));
  const span = spans[at];
  if (!span || tokens.slice(0, at).every((token) => NO_NAME.has(token))) return null;
  return raw.slice(0, span[0]) + raw.slice(span.at(-1));
}

/** Whether the words typed are the hit's whole name, as written or as shown. */
function isWhole(hit: SearchHit): boolean {
  const covers = (name: string, ranges: SearchHit['highlight']): boolean => {
    let rest = '';
    let from = 0;
    for (const [start, end] of ranges) {
      rest += name.slice(from, start);
      from = end;
    }
    return !LETTER.test(rest + name.slice(from));
  };
  return (
    hit.match === 'exact' &&
    (covers(hit.name, hit.highlight) ||
      (hit.shown !== undefined && covers(hit.shown, hit.shownHighlight ?? [])))
  );
}

/** How many of the words typed a hit's name has marked, at most `most`. */
function marks(hit: SearchHit, most: number): number {
  return Math.min(most, Math.max(hit.highlight.length, hit.shownHighlight?.length ?? 0));
}

/** How many hits at the start of a list are near where the person is looking. */
function nearRun(hits: readonly SearchHit[], near?: NearView): number {
  if (near === undefined) return 0;
  const far = hits.findIndex((hit) => !isNear(near, hit.lat, hit.lon));
  return far < 0 ? hits.length : far;
}

/** Hits the rule chooses from. */
const JUDGED = 50;

/** The schools a text names that found nothing as it was typed, or null. */
function asSaid(engine: SearchEngine, raw: string, near?: NearView): SearchResults | null {
  const said = readSaid(raw);
  const results = engine.search(said.core.join(' '), JUDGED, near);
  const judged = results.schools
    .flatMap((hit) => {
      const isDistrict = hit.kind === 'district';
      const of = {
        ...readName(hit.name, isDistrict),
        ...{ isDistrict, state: hit.state, joined: [], district: [], low: null, high: null },
        city: isDistrict ? [] : placeKeys(hit.sub.replace(/,[^,]*$/u, '')),
      };
      // The index has no grades: a school without a level in its name may be of any.
      const cost = said.levels === '' || of.levels !== '' ? costOf(said, of) : null;
      return cost === null ? [] : [{ hit, cost }];
    })
    .sort((a, b) => a.cost - b.cost)
    .map(({ hit }) => hit);
  // Still being typed, or with a slip: as the engine has it, where nothing said speaks against it.
  const open = said.levels === '' && said.states.length === 0 && !said.district;
  const schools = judged.length > 0 || !open ? judged : results.schools;
  return schools.length > 0 ? { ...results, schools } : null;
}

/**
 * The engine's answer, and where "school" was typed after a name, the schools found without it
 * too. Each list keeps its order. One found without the word goes under those as good, and
 * ahead only where it is near the person and they are not, where its whole name was typed and
 * none of theirs was, or where they match worse: with a typo, or by their town and not by name.
 */
export function searchSchools(
  engine: SearchEngine,
  raw: string,
  limit = DEFAULT_LIMIT,
  near?: NearView,
): SearchResults {
  const first = engine.search(raw, limit, near);
  const cap = Math.max(1, Math.min(MAX_LIMIT, Math.floor(limit) || DEFAULT_LIMIT));
  if (first.schools.length + first.cities.length + first.zips.length === 0) {
    const found = asSaid(engine, raw, near);
    return found === null ? first : { ...found, query: raw, schools: found.schools.slice(0, cap) };
  }
  // With no school found, the engine has already asked without the word.
  const text = first.schools.length > 0 ? withoutSchool(raw) : null;
  if (text === null) return first;
  const known = new Set(first.schools.map((hit) => hit.id));
  const plain = engine.search(text, limit, near).schools;
  if (plain.every((hit) => known.has(hit.id))) return first;

  // Fewer words in its name than another has: its town has the rest. The marks are those of the
  // text without "school". A hit that answer had no room for ranks no better than its last.
  const words = tokenize(text).length;
  const inName = new Map(plain.map((hit) => [hit.id, marks(hit, words)]));
  const most = Math.max(...inName.values());
  const last = [...inName.values()].at(-1) ?? 0;
  const named = first.schools.some(isWhole);
  // "Schools" in a name is no worse a match for "school": a hit counts as well as without the word.
  const matched = new Map(plain.map((hit) => [hit.id, Tier[hit.match]]));
  /** Less is better. */
  const place = (hit: SearchHit, isNearby: boolean, added: boolean): number => {
    if (isNearby) return 0;
    if (added && !named && isWhole(hit)) return 1;
    const tier = Math.min(Tier[hit.match], matched.get(hit.id) ?? Tier.fuzzy);
    return 2 + 2 * tier + ((inName.get(hit.id) ?? last) < most ? 1 : 0);
  };
  const firstNear = nearRun(first.schools, near);
  const plainNear = nearRun(plain, near);
  const typed = first.schools.map((hit, i) => ({ hit, at: place(hit, i < firstNear, false) }));
  const added = plain
    .map((hit, i) => ({ hit, at: place(hit, i < plainNear, true) }))
    .filter(({ hit }) => !known.has(hit.id));

  const schools: SearchHit[] = [];
  let next = 0;
  for (const { hit, at } of typed) {
    for (let one = added[next]; one && one.at < at; one = added[++next]) schools.push(one.hit);
    schools.push(hit);
  }
  schools.push(...added.slice(next).map(({ hit }) => hit));
  return { ...first, schools: schools.slice(0, cap) };
}
