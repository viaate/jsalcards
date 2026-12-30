READY: side/short-names at 8bbbfe8bbbec469fe958f898c4ce5f5ad69de925 (one commit on 61d3ab3). GitHub: every check passed; the 3 deploy and build jobs were skipped, as they are off a side branch.

**The five questions** (before -> now)
- is jcps closed tomorrow: a virtual school in NC, close -> several 3: Jefferson County KY, Johnston County NC, Jackson County NC
- nyc public schools snow day tomorrow: close 36, Minnesota first -> New York City as one, told in one sentence
- is school closed in 48104: none -> several, "Near 48104:" the Ann Arbor district's answer and 3 schools by name
- are fairfax county schools closed: several, California first -> several 3, Virginia's first
- chance of no school tomorrow at new trier: close -> one, New Trier Township HSD 203
**60 fresh questions**, written before any was tried: 55 worked the first time, 4 with the old code. "Worked" is my own
judgement: the right place is `one`, or first of `several`. The other 5 were mended afterwards (marked * in
QUESTIONS.txt), so 60 of 60 now is no fresh measure.

**What it does**
- Letters: one list, web/src/search/short-names.ts, for /post and the finder. It grew from 65 lines to 140.
  New ones are proven by the district's own web address (federal table 2024-25), or, for "...isd" and "...usd",
  by the first letters of its own name.
- New York City: match is `several` (32), `answer` one sentence: how many of all its schools are closed; "is closed"
  only when all are; the chance is its largest district's, and says so.
- ZIP codes: up to 3 districts and 3 schools (5 with no district), never `one`. Same schools as the map; where it has none,
  the nearest within 20 miles. With a school's name, the ZIP code tells which one of that name.
- Order: bigger districts first; districts before schools where no school or level is said.
- Also: Florida's districts are found as "... County Schools", and a district without its "HSD" where that is unique.

**Old against new:** 250,000 lookups (20,000 schools x 11 forms, 3,000 districts x 10), 154 differences, all in
DIFFERENCES.txt. 140 are longer or shorter lists of alike ones (mostly Florida's counties), 11 went to `one` rightly,
1 from a wrong `one` to `several`, 1 was not found either way. One lost the district it was made from: "CCSD snow
day", for an Illinois district listed as "CCSD 62", was `close` with 10 and is now the ten districts known as CCSD.
I left that: nobody asks for district 62 so. With its number it is found as before.

**Cost** (finder alone, Node, files in memory)
- 1,500 usual questions: 0.19 -> 0.18 ms in the middle, 2.6 -> 2.6 at the 99th. Letters or ZIP: about the same, one file more.
- Slowest text found by search, in counted work: 13.6 million before and after. By the clock, too noisy to tell apart.
- Some made-up strings of letters plus common words went from about 1 to 4 ms; still under the slowest.
- Site files: 2,066 as before, 9.4 -> 11.4 MB. A build takes about 1 second longer. Not measured in Cloudflare's runtime.
- Search worker 19,975 bytes, unchanged; the map's scripts have the same sizes. The /post script is 4 KB bigger.

**My decisions**
- Jackson MO is not under JCPS: its site does not use the letters. Jackson County NC is: its site does.
- KSD, SCPS, MCSS and TCSS are left out: another district about as big seems to be called so, which I could not prove.
- Letters of six or more (SBCUSD) are left out, as the list's own test allows 3 to 5.
- "new trier high school" stays close: the directory has two campuses.

**Still not read:** letters not on the list; BCPS does not offer Broward FL (not provable); other cities with
several districts, and a town alone ("schools closed in quenby"), as before.

**Landing:** nothing has to land first. Old files with new code answer the names, letters and ZIP codes as before; new
files with old code are fine. A running Worker copy that kept an old file goes on without the new parts until it ends.

**Tests, all run here and passing:** api 419, web 5,675 (13 skipped, none by me), check, lint, format, copy lint. New:
api/test/short.test.ts and a ZIP test in web/tests/find-files.test.ts. Not run here: e2e, perf and pipeline (GitHub ran those).
The copy lint needs about 235 of its 300 seconds on this machine, before this change too.

**To take it back alone:** git revert the one commit. File names and versions did not change, so nothing else is needed.
