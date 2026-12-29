# AI readers: READY

Branch `side/ai-readers`, commit `ce10332c79c6e6754fbc76935e955abd2f197ef2`, one commit on top of `side/open-on` (1655e35).
GitHub's checks on it: all green (deploy and build are skipped on a side branch).

## What is different
For a plain reader (no scripts):
- The front page says what Snowlight is, what a school's page gives, and the three ways to find a
  school (states, name lists, id lists), each with a link: 151 words where there were 16.
- `/schools/` ends with "How to find a school": three short paragraphs and three links.
- State pages can be read by readability (a hidden comma after each name, as other rows have).
- Private schools' id lists open with a small or a capital letter (`/schools/ids/a1234.txt`).
- The 404 page and `llms.txt` say right where small letters matter.

For a person:
- With scripts, the front page looks and reads as before. Without, the words are under the still map.
- A wrong address finds its page: `/schools/missouri/`, `/schools/MO/`, a school's or a district's
  name without its id. Exactly one with exactly that name: it goes there. Else "Did you mean one of
  these?" with at most five links. Nothing is like it: the 404 page as before.

## Numbers, before and after
Words by trafilatura / readability:

| Page | Before | After |
|---|---|---|
| Front | 16 / 5 | 151 / 151 |
| /schools/ | 20 / 0 | 101 / 98 |
| State, Kansas | 516 / 0 | 791 / 499 |
| State, DC | 381 / 0 | 427 / 368 |
| State, California | 10,041 / 5,961 | 10,041 / 7,973 |
| 404 | 96 / 93 | 107 / 104 |
| llms.txt | 0 / 818 | 0 / 858 |
| About 301/283, school 289/212, district 6,269/289, private list 14,364/9,758, developers 714/341, name list 0/61, id list 0/42,738 | same | same |

- Front page: 15,962 to 15,971 B gzip (limit 16,000). First script: 28,788 B, same (limit 28,820).
- Whole site: 823.4 to 828.8 MB (guard 950 MB). Files: 171,519 to 171,773.
- Small-letter id lists: 253 files, 5.1 MB. Build time: 48.4 to 50.7 seconds.
- Pages changed, over the whole directory of Oct 14: **0 of 118,211 school pages**, 0 district pages, 0 private
  lists. Changed: 49 state pages, `/schools/`, front, 404, `llms.txt`. Nothing new is told to
  search engines (the build log says `changed: 0`).

## Decided
- The words sit in the static shell, so they go as the app starts; `data-nosnippet` keeps them out
  of search snippets. Title and description are the same; `crawler-view.mjs` shows the same links.
- They start one screen down: the tests for the no-script first screen hold its layout. They have
  no digits: a test forbids digits there. The id is called "its id from nces.ed.gov" there, as the
  copy lint takes no "NCES" in fixed text. The lint is not changed.
- Room for them came from writing the page shorter, not from a limit: map lines in fewer
  characters, body without needless quotes, unused map-corner CSS gone, theme rules with a short
  root. The front page has 29 B left, so another lane that adds to it must watch the page test.
- The 404 finder is a file of its own, `/pages/not-found.js` (5.6 KB, by hand). It reads only this
  site's lists and sends nothing.
- "The" added to or left off a name is offered, not followed: it is not exactly the name.

## Checked
- Unit suite 5,522 passed (13 skipped, as before), `npm run check`, `lint`, `lint:copy` and
  `format:check` pass.
- Browser tests here: shell and school pages after the class fix below; themes, legal, smoke,
  waitlist, first visit, app and replay once before it. One bug of mine showed there and is fixed:
  my CSS class had the name the charts use and hid their labels. A test now keeps the name apart.
- By eye: front, `/schools/`, 404, on phone and desktop, scripts on and off, system light and dark
  (these pages are dark in both), and with old wrong addresses. 23 addresses tried on real data.
- New: `web/tests/plain-readers.test.ts`, a small reader with a least number of words per page kind.

## Not proven, or not repaired
- No AI assistant was tried on it: it is not live. GitHub Pages itself was only imitated.
- `pipeline/tests/test_preview_workflow.py` did not run here; `preview.yml` is not changed.
- The developers page was measured, but is not in the new words test.
- Name and id lists and `llms.txt` are plain text, and trafilatura gives nothing for plain text.
  The way by HTML is state, district, school.
- Capital letters in a state's or a name list's address, and small ones in a private school's own
  page address, are still a 404 for a reader without scripts. That page says what to do.
- California's state and private pages are very long; a reader with a limit sees only the start.
- An old browser that does not know `@media (scripting)` shows no words with scripts off.
- The front page's and `llms.txt`'s example school is a fixed address. If that school leaves the
  directory, change both. `/schools/` picks another by itself.

## The way back
Revert the one commit. No data, setting or stored thing changed. The small-letter lists and
`/pages/not-found.js` go away with the next build.
