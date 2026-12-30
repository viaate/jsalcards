/**
 * The map in words, kept current: the answer in the page's #words (index.html), whether schools are
 * closed today or tomorrow and the chance of a snow day, which the build wrote and this rewrites
 * from the closings file the map lights by, at each file and each minute, in the same words
 * (copy-answer.ts) by the same counts (data/answer.ts). Once the newest file held is too old to
 * answer from, the answer goes: no sentence stands past its time, offline least of all.
 *
 * What the map does not read for every visitor comes from a small file the build writes with the
 * page (pages/now.json, pages/answer.ts): each state's highest chance, and the names of a few
 * schools. Without it, or once it is old, the answer says nothing of the chances.
 *
 * Loaded once the map is up. A build without school pages has no answer in its page, since its
 * links would lead nowhere, and this leaves the page as it is.
 */
import { PRIVATE_SCHOOLS, PRIVATE_STATES } from 'virtual:snowlight/private-states';

import { answerFormat } from '../copy-answer';
import type { Piece } from '../copy-answer';
import { ANSWER_FRESH_MS, answerInput, parseFacts } from '../data/answer';
import type { AnswerFacts, AnswerPlaces } from '../data/answer';
import type { Directory } from '../data/directory';
import { closingsReader, LIVE_POLL_MS, pollWhileVisible } from '../data/live';
import { stateOfId } from '../text/school-names';
import type { ClosingsFile } from '../types/generated';
import type { AppData } from './data';
import { frontWords } from './page-link';

/** How often the build's facts are asked for again: a new build comes every few minutes in a storm. */
const FACTS_MS = 10 * 60_000;
const NO_FACTS: AnswerFacts = Object.freeze({
  v: 1,
  at: null,
  chance: null,
  directory: null,
  names: {},
});

export interface WordsOptions {
  readonly data: AppData;
  readonly signal: AbortSignal;
  readonly now?: () => Date;
}

/** Where each school of the directory is, as the answer counts them. */
export function placesOf(
  directory: Directory,
  states = PRIVATE_STATES,
  schools = PRIVATE_SCHOOLS,
): AnswerPlaces {
  const { district, meta } = directory;
  /** Each school outside a district by its turn among them: its letter in the build's list. */
  const turns = new Map<number, number>();
  district.forEach((of, school) => {
    if (of < 0) turns.set(school, turns.size);
  });
  // A list of another directory's schools says nothing of this one's.
  const own = turns.size === schools.length;
  return {
    districtOf: (school) => district[school] ?? -1,
    stateOfDistrict: (index) => stateOfId(meta.districts.ids[index]),
    stateOfSchool: (school) => {
      const turn = turns.get(school);
      if (!own || turn === undefined) return null;
      const at = 2 * (schools.charCodeAt(turn) - 0x30);
      return states.slice(at, at + 2) || null;
    },
  };
}

/** The pieces as the paragraph's nodes: words, and links. */
function nodesOf(pieces: readonly Piece[]): (string | HTMLAnchorElement)[] {
  return pieces.map((piece) => {
    if (typeof piece === 'string') return piece;
    const link = document.createElement('a');
    link.href = piece.href;
    link.append(piece.text);
    return link;
  });
}

/** Starts it; does nothing in a page that has no words. */
export function startWords({ data, signal, now = () => new Date() }: WordsOptions): void {
  const words = frontWords();
  const answer = words?.querySelector<HTMLElement>('[data-at]') ?? null;
  if (answer === null) return;

  const { files } = data;
  const reader = closingsReader(files);
  let facts = NO_FACTS;
  let factsAsked = -Infinity;
  let places: { readonly of: Directory; readonly read: AnswerPlaces } | null = null;
  let turn = 0;

  const readFacts = async (): Promise<void> => {
    const at = now().getTime();
    if (at - factsAsked < FACTS_MS) return;
    factsAsked = at;
    try {
      const url = `${import.meta.env.BASE_URL}pages/now.json`;
      const answered = await fetch(url, { cache: 'no-cache', signal });
      const read = answered.ok ? parseFacts(await answered.json()) : null;
      if (read !== null) facts = read;
    } catch {
      // Offline, or gone: what is held stays, for as long as it stands.
    }
  };

  /** Where the file's schools are, or null while the directory it is for cannot be had. */
  const placesFor = async (file: ClosingsFile): Promise<AnswerPlaces | null> => {
    const directory = (await (await data.directories())?.read(file.directory)) ?? null;
    if (directory === null) return null;
    if (places?.of !== directory) places = { of: directory, read: placesOf(directory) };
    return places.read;
  };

  /** Takes the answer out once it is too old. */
  const dropOld = (): void => {
    const age = now().getTime() - Date.parse(answer.dataset.at ?? '');
    if (!(age <= ANSWER_FRESH_MS)) answer.replaceChildren();
  };

  const show = async (): Promise<void> => {
    const mine = ++turn;
    const file = reader.current;
    const listed = file?.days.some((group) => group.gaps.length > 0) === true;
    const found = file === null || !listed ? null : await placesFor(file).catch(() => null);
    if (mine !== turn || signal.aborted) return;
    const at = now();
    const input =
      file === null || (listed && found === null)
        ? null
        : answerInput(file, facts, at, found ?? NOWHERE);
    if (input !== null) {
      answer.dataset.at = input.at.toISOString();
      const pieces = answerFormat.answer(input);
      const said = pieces.map((piece) => (typeof piece === 'string' ? piece : piece.text)).join('');
      // The same words stay as they are, with a keyboard's place on one of their links.
      if (answer.textContent !== said) answer.replaceChildren(...nodesOf(pieces));
    } else {
      dropOld();
    }
  };

  const refresh = (): void => {
    // Before any read: a tab opened again after a night may wait long for its first.
    dropOld();
    void Promise.all([readFacts(), reader.read()]).then(show);
  };
  refresh();
  const stops = [
    pollWhileVisible(refresh, LIVE_POLL_MS, { pace: reader }),
    reader.subscribe(() => void show()),
  ];
  signal.addEventListener('abort', () => {
    for (const stop of stops) stop();
  });
}

/** For a file that lists no school: nothing is asked of it. */
const NOWHERE: AnswerPlaces = Object.freeze({
  districtOf: () => -1,
  stateOfSchool: () => null,
  stateOfDistrict: () => null,
});
