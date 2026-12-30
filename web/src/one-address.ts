/**
 * The states where a school and a district have one address, their own page's
 * (/schools/<st>/<name>-<id>/ and /districts/<st>/<name>-<id>/): the page is the same for everybody
 * and the live map opens on it in place (docs/school-pages.md "The map on the page"). Everywhere
 * else a page is as it was, and sends a person on to the map at /?school=<id> or /?district=<id>.
 *
 * This list is the only place that says so. A state is turned on by adding its two letters here,
 * all of them by "all" in place of the list, and off again by taking them out. The next build then
 * writes its pages the one way or the other, and says how many there are of each kind.
 */
export type AddressStates = readonly string[] | 'all';

export const ONE_ADDRESS_STATES: AddressStates = ['nc', 'tn', 'al', 'oh'];

/** Whether a school's or a district's page in `state` ("NC", "nc") is its one address. */
export function oneAddress(state: string, states: AddressStates = ONE_ADDRESS_STATES): boolean {
  return states === 'all' || states.includes(state.toLowerCase());
}

/** The states as one word, for a build's script and a test's settings: "nc,tn", "all", "". */
export function addressWord(states: AddressStates): string {
  return states === 'all' ? states : states.join(',');
}

/** What addressWord wrote. */
export function addressStates(word: string): AddressStates {
  if (word === 'all') return word;
  return word.split(',').filter((state) => state !== '');
}
