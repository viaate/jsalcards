/**
 * Whether two words are one slip apart: a letter missing, added or another, or two swapped. The
 * search's own editDistance (trie.ts) walks its dictionary; this is for two words by themselves.
 * This module has no imports.
 */
export function oneEdit(a: string, b: string): boolean {
  if (a.length > b.length) return oneEdit(b, a);
  if (b.length - a.length > 1) return false;
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  if (a.length < b.length) return a.slice(at) === b.slice(at + 1);
  if (a.slice(at + 1) === b.slice(at + 1)) return at < a.length;
  return a[at] === b[at + 1] && a[at + 1] === b[at] && a.slice(at + 2) === b.slice(at + 2);
}
