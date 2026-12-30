/**
 * A school that is listed under the name of one of its parts: "The Pine Hollow School - Quenby
 * Campus", "Pine Hollow Academy Upper School", "Pine Hollow High (Continuation)", and a district with
 * its county after its name. People say it without that, and then the text is the whole name of
 * another school as well (finder.ts).
 */
import type { Entry } from '../../web/src/search/find-format.ts';
import { readName, type Candidate } from '../../web/src/search/said.ts';

const KIND =
  '(?:school|academy|institute|center|college|elementary|high|middle|prep|preparatory|montessori|district)';
const SIDE = '(?:north|south|east|west|main|central|upper|lower|middle|downtown)';
const CAMPUS = /\bcampus(?:\s\d+)?$/iu;
/** Its end, where that is a campus: each with what has to be before it. */
const CAMPUSES = [
  // "- Quenby Campus".
  /\s+[-\u2013]\s*[^-\u2013]*$/u,
  // "Pine Hollow Academy-Quenby Campus", "Pine Hollow School Quenby Campus".
  new RegExp(`(?<=\\b${KIND}\\b.*)\\s*[-\u2013,]\\s*[^-\u2013,]*$`, 'iu'),
  new RegExp(`(?<=\\b${KIND})\\s+(?!(?:for|of|and)\\b)(?:\\S+\\s+){0,3}campus$`, 'iu'),
  new RegExp(`(?<=\\S)\\s+${SIDE}\\s+campus$`, 'iu'),
];
/** And where it is another part. */
const PARTS = [
  /\s*[-\u2013,]\s*(?:upper|lower)(?:\s+(?:school|division))?$/iu,
  /\s+[-\u2013]\s*(?:north|south|east|west|main|central|secondary)$/iu,
  /(?<=\S)\s+(?:upper|lower)(?:\s+school)?$/iu,
  // "Pine Hollow School District No. 6 in the county of Quenby": where it is, in a law's words.
  /\s+(?:in|of)\s+the\s+county\s+of\s.*$/iu,
];

/** A name without its part, or null for a name that has none. */
export function withoutPart(name: string): string | null {
  let whole = name.includes('(') ? name.replace(/\s*\([^)]*\)/gu, '').trim() : name;
  if (CAMPUS.test(whole))
    for (const campus of CAMPUSES) if (CAMPUS.test(whole)) whole = whole.replace(campus, '');
  for (const part of PARTS) whole = whole.replace(part, '');
  return whole === name || whole === '' ? null : whole;
}

/** What a line of such a school has: only that is looked at closely, as a word has a thousand. */
const HINTS = ['(', 'campus', 'upper', 'lower', '- ', '\u2013 ', 'the county of'];
/** Where a line has the id, seven digits for a district, and the name as it is written (find-format.ts). */
const ID_FIELD = 6;
const NAME_FIELD = 8;

/**
 * Whether all that the text leaves out of a line's name is its part. The name starts with what it is
 * called without that, so most lines are done after one word.
 */
export function onlyPartUnsaid(
  line: string,
  core: string,
  unsaid: (core: string, joined: string) => number,
): boolean {
  const first = core.indexOf(' ');
  if (first < 0 || unsaid(core.slice(0, first), '') > 0) return false;
  if (!HINTS.some((hint) => line.includes(hint))) return false;
  const fields = line.split('\t', NAME_FIELD + 1);
  const name = withoutPart(fields[NAME_FIELD] ?? '');
  if (name === null) return false;
  return unsaid(readName(name, fields[ID_FIELD]?.length === 7).core.join(' '), '') === 0;
}

/** The school as it is called without its part, or null where that is no name of its own. */
export function wholeOf(entry: Entry): Candidate | null {
  const name = withoutPart(entry.name);
  if (name === null) return null;
  const { core, levels, soft } = readName(name, entry.isDistrict);
  // Only its town is left ("Two Rivers - Central Campus"), or nothing was taken but "(the)".
  if (core.every((word) => entry.city.includes(word)) || core.length === entry.core.length)
    return null;
  return { ...entry, core, levels, soft };
}
