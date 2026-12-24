/**
 * The names a person must never read on the admin page: the data's letters A, B and C and a
 * trial's number (W1 to W9) as a name, "ours" and "theirs", and the words the page had for the
 * test version before it had a name. "A" is an article too ("A lower score is better"), so it
 * counts only where it stands as a name: with no small word after it ("served A", "A: 3", "A’s"),
 * before a verb, or, where a name leads its text, before what a name takes ("A lower").
 */
const OLD_NAMES: readonly RegExp[] = [
  /(?<![\p{L}\p{N}])A(?![\p{L}\p{N}]| \p{Ll})/u,
  /(?<![\p{L}\p{N}])A (?:and|or|is|was|has|had|does|did|serves|served|starts|shows|showed|reads|keeps|kept|says|alone|ahead)(?!\p{L})/u,
  /(?:^|· |: |, )A(?=$| ·|[:,’]| [\d−+]| (?:alone|ahead|lower|higher|is better)\b)/u,
  /(?<![\p{L}\p{N}])(?:[BC]|W[1-9])(?![\p{L}\p{N}])/u,
  /\b(?:ours|theirs)\b/iu,
  /\btrial\b|\btest step\b/iu,
];

/** Each of `texts` that holds an old name (checked on made-up lines in trial-words.test.ts). */
export function oldNames(texts: readonly string[]): string[] {
  return texts.filter((text) => OLD_NAMES.some((name) => name.test(text.trim())));
}

/** Everything a person reads or hears in `root`: each run of text, and each label and title. */
export function wordsIn(root: Element): string[] {
  const found: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode() !== null) found.push(walk.currentNode.textContent ?? '');
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const name of ['aria-label', 'title', 'alt', 'placeholder', 'aria-description'])
      found.push(element.getAttribute(name) ?? '');
  }
  return found.map((text) => text.replaceAll(/\s+/gu, ' ').trim()).filter((text) => text !== '');
}
