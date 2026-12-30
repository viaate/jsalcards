# The count of closed districts

Commit: `d3ffb13d725572c599fd23188292c955b3c8a850` on `side/closed-count` (one commit; pushed without [skip ci], so it runs the checks once).

## What is there now

`/schools/#closed-today` and `/schools/<state>/#closed-today`: a sentence with the number, a short one with the rest, how it is counted, and the link "Link to this count". No script, no new style rule, no heading, nothing in titles or descriptions. Code: `web/src/pages/closed-count.ts`; words: `web/src/copy-closed-count.ts`.

## The sentences (made-up numbers)

| Case | Sentence |
| --- | --- |
| Storm morning, whole map | 49 school districts are closed Tue, Dec 1, as posted by 6:40 AM EST. Also posted: 13 districts delayed and 2 with some schools closed. Private schools: 5 closed. |
| Storm morning, a state | 40 school districts in Ohio are closed Tue, Dec 1, as posted by 6:40 AM EST. Also posted: ... |
| One | 1 school district in Kansas is closed Tue, Dec 1, as posted by 6:40 AM CST. |
| Before 3 PM, tomorrow posted | the sentence for the day, then: 3 school districts will be closed Wed, Dec 2, as posted by 3:20 PM EST on Tue, Dec 1. |
| Day over | the next day first, then: 8 school districts were closed Tue, Dec 1, as posted by 7:50 PM EST. |
| No district closed, something else posted | No school district in Kansas is posted as closed for Tue, Dec 1 so far, as of 6:40 AM CST. Also posted: 1 district delayed ... |
| Nothing, also in a break | Nothing is posted in Kansas for Tue, Dec 1 so far, as of 6:40 AM CST. (whole map: without the state) |
| Weekend | 1 school district will be closed Mon, Dec 7, as posted by 8:50 AM EST on Sat, Dec 5. |
| File old, missing, other directory | The count of closed districts can’t be shown right now. Look again in a few minutes. |

Under it: "Snowlight counts closings posted by school districts, news stations and states. It reads most lists again about every 5 minutes in the morning and evening, and about every 30 minutes at other times." and "A district counts as closed when at least half of its schools are. A charter school that runs on its own counts as a district. Planned days off are not counted. Some closings can be missing, and more can be posted at any time." (/schools/ adds that Alaska and Hawaii are not on the map; a state's page keeps its line on the other schools.)

## What the number counts, and why

Districts with at least half their schools closed: the rule the state's list already uses for "Closed" (`districtsWith`). The whole map's number is the states' lists added up. Districts with fewer schools closed, delays, remote days, early dismissals, private schools and public schools outside a district stand beside it. The state rows on /schools/ count private and partly closed ones too, so those rows add up to more than the number.

## Decisions that differ from the brief

- **No word "today" or "tomorrow".** `web/tests/school-pages.test.ts` forbids both on every page, because pages are read later. So: "closed Tue, Dec 1", and "were" or "will be".
- **"News stations", not "TV stations"**: the copy lint refuses "TV", and /about/ says news stations.
- **Not "every few minutes"**: docs/live.md says 5 minutes in the morning, the evening and weather alerts, else 30.
- **The old line went.** A state's page had "12 districts closed and 4 delayed ..., posted by ..."; this replaces it, and `stateFormat.districts` is removed. "Snowlight has found nothing so far for the other schools ..." moved into the block.
- **`districtsWith`** now gives all four statuses and the partly closed. A district half closed and half delayed counts once, as closed; before, it counted in both.

## Read as a news writer: what was mended

- A state's sentence names the state, so it stands alone in a story.
- A sentence about another day than the file's gives the file's day too.
- Near midnight the file lets go of a day zone by zone. In a state with schools in a zone further east, the day over would lose those schools, so no number is given for it then.
- Charter schools with a district of their own are in the number; the page says so.

## The record of changes

A changed count moves the state page's lastmod once; a new time, or the day being over by the clock, does not (both tested). No code change was needed: its key is made from the list the count comes from. `/schools/` has no lastmod and no record, by the rule in docs/school-pages.md, so a changed national count is not recorded there. I left that rule.

## Not built

**The last days with closings.** The build reads only closings.json, predictions and the standing file; none has past days. The live host has `live/days/<day>.json` (each school's changes of a day, `final` once it is over) and `live/days/index.json`. It would take: `fetch-live.mjs` reading the index and the last few final days, a check of each file's directory stamp, and a count of each school's last status by the same half rule.

## Tests

- New: `web/tests/closed-count.test.ts`, 14 tests; the main numbers are held to a count of its own made from the rows, the rest are written out. One new browser test (the address, with no script).
- Changed: `pages-near.test.ts` leaves the count's block out of its line lists (the new file tests it); `school-pages.test.ts` allows the link `#closed-today`.
- Run and passed: the web unit suite (270 files, 5,709 passed, 13 skipped), `npm run lint:copy` (344), `npm run check`, prettier and eslint on what changed, `e2e/school-pages.spec.ts` (16, desktop, which is the one project it runs in).
- After the whole unit run I made small edits (unused test helper removed; the date no longer breaks over two lines). After those I ran again the copy lint and five page test files, not the whole suite.
- Browser tests ran through a temporary config, not committed: the installed browser's path, two of the five servers.
- Not run: the other browser specs, eslint over the whole repo, the pipeline's, API's and iPhone app's tests, a build with the real directory.

## The way back

Revert the one commit. Nothing is stored and no file format changed. Links to `#closed-today` would then open the top of the page.

## Pictures

`pictures/<storm|evening|quiet>-<schools|ohio>-<phone|desktop>.png`, made-up schools only.
