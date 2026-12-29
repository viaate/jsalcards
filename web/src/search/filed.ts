/**
 * What only the Worker's finder (api/src/finder.ts) and its files (find-format.ts) need of the rule
 * in said.ts: under which words a name is filed and looked up, and a question's words around a name.
 * Apart, so that the map's search does not carry it.
 */
import { tokenize } from './normalize.ts';
import { SAME, keyOf, type NameRead, type Said } from './said.ts';

/**
 * Words too many schools have to look one up by: a school is filed under its other words, and one
 * with none but these under `lightKey` and its town's (filedUnder).
 */
const LIGHT = new Set(
  (
    'saint academy christian center montessori learning education early day virtual alternative prep ' +
    'college tech career online ps is ms jhs hs es'
  ).split(' '),
);

/** Every word a name can have for `word`, itself among them: a slip in any of them is looked for. */
export const saidFor = (word: string): string[] => [
  word,
  ...Object.keys(SAME).filter((other) => SAME[other] === word),
];

/** What a school or a district is filed under in the finder's files: keys of words of its name. */
export function filedUnder(name: NameRead, town: readonly string[]): string[] {
  const heavy = name.core.map(keyOf).filter((key) => !LIGHT.has(key));
  if (heavy.length > 0) return [...new Set(heavy)];
  return [lightKey(name.core), ...town.filter((key) => !LIGHT.has(key))];
}

/** The key of a name made only of words too common to look up. */
export function lightKey(core: readonly string[]): string {
  return `=${core
    .map(keyOf)
    .filter((key) => LIGHT.has(key))
    .sort()
    .join(' ')}`;
}

/**
 * The keys to look a text up by: every school it can name is filed under one of them. A state said
 * last is left out where another word is given, as whatever has both is filed under that too.
 */
export function lookedUpBy({ core, states }: Pick<Said, 'core' | 'states'>): string[] {
  const last = states.find(({ to }) => to === core.length);
  const inState = (at: number): boolean => last !== undefined && at >= last.from;
  const keys = core.map(keyOf);
  const heavy = keys.filter((key) => !LIGHT.has(key));
  const named = keys.filter((key, at) => !LIGHT.has(key) && !inState(at));
  const words = [...new Set(named.length > 0 ? named : heavy)];
  return heavy.length === keys.length ? words : [...words, lightKey(core)];
}

// --- A question ---------------------------------------------------------------------------------

/** Words around a name in a question ("Is ... closed tomorrow?"), which are no part of it. */
const ASKED_BEFORE =
  /^\s*(?:(?:hey|please|tell me|what(?:'s|’s| is)|check)\s+)?(?:(?:if|whether)\s+)?(?:(?:is|are|will|does|do|has|did)\s+)?(?:there\s+(?:be\s+)?(?:any\s+)?school\s+(?:today\s+|tomorrow\s+)?(?:at|in|for)\s+|(?:the\s+)?(?:snow\s?day\s+)?(?:chances?|odds)(?:\s+of\s+(?:a\s+snow\s?day|no\s+school))?\s+(?:at|in|for)\s+|(?:a\s+)?snow\s?day\s+(?:at|in|for)\s+)?/i;
const ASKED_AFTER =
  /[\s,]+(?:(?:be|going to be|have|having)\s+)?(?:(?:closed|open|delayed|cancell?ed|remote|closings?|closures?|delays?|status|snow\s?days?(?:\s+chances?)?|(?:have|having)\s+(?:school|a snow\s?day))\s*)?(?:(?:today|tonight|tomorrow|this morning|right now|on\s+\w+day)\s*)?\?*\s*$/i;

/** The last words such a question can end with: only then is its end looked at closely. */
const ASKS =
  /(?:\?|closed|open|delayed|cancell?ed|remote|closings?|closures?|delays?|status|chances?|school|day|days|today|tonight|tomorrow|morning|now)\s*$/i;

/** A question's text without the words around its name. */
export function bare(text: string): string {
  const kept = text.replace(ASKED_BEFORE, '');
  const cut = ASKS.test(kept) ? ASKED_AFTER.exec(kept) : null;
  const named = cut === null || cut.index === 0 ? kept : kept.slice(0, cut.index);
  return tokenize(named).length === 0 ? text : named;
}
