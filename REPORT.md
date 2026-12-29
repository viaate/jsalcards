READY: take 04ad4701bbac1e087aa867fd1b5690399824df24 (branch side/next-three-check), which is 2f121aad5 plus one small fix.

# Check of the next site update (page, Try it, 153 schools)

No fault found that should stop it. One rare wrong sentence was fixed.

## Fixed (1)
- **/snow-day-chance/ could say "highest … left" without knowing.** If one state had a posted closing and the chances file had no chance for that same state, the page named another state's number as the highest left. Now it says "the highest snow day chance Snowlight has". Seen only with made-up data. The new check in `web/tests/snow-day.test.ts` failed before the fix.

## Left as they are (your call)
1. **School count.** The map goes from 118,211 to 118,364 schools. These still say 118,211: `web/src/copy-get.ts` (2 places), `social/facts.md`, `social/facts-at-launch.md`, and queued posts 0009 and 0043. /about/ counts by itself. I did not change them: a test ties the get page to facts.md, and the posts are tied to facts.md too. Change them together, after the directory is live. The old number is too low, not harmful.
2. **Some same-name closings now wait instead of showing.** A new school that shares its name with another school makes a bare name unclear. In 293 (station list × way to write the name) cases that matched right before, the closing now goes to review and is not shown. Examples of the names: Notre Dame High, Christian Brothers Academy, St. Viator, Montini. None goes to the wrong school. Against that, 6,259 cases for the new schools now match right and 66 wrong matches stop. If you want them back, pin them per station list in `pipeline/config/aliases.yaml`.
3. **24 invented name forms ("<K-8 school> School HS") match a new school wrongly.** I made these forms up and have not seen a list write them.
4. **Phone text at twice the size** (text only, not zoom), 393 px wide: the big number and the bars run past the edge and the page scrolls sideways. Fine with browser zoom to 200% and with a 32 px default font. Reasoned from a copy of the effect in Chromium, not seen on an iPhone.
5. A hand-made address such as `/#find=%` gives one error in the console. The map still opens, with an empty box.
6. If a server ever sent status 503 with the code `wrong_key`, Try it would call the key bad. Our API never sends that pair (read in `api/src/open`).
7. The new schools have no height in the pinned height table until it is built again. Until then an alert for high ground only reaches them too, so their chance could be too high. Other schools are not touched (heights go by school id).
8. Not from this change: supplement entries SN000098, SN000099 (Jan 27), SN000042 (Jan 28), SN000002, SN000029, SN000032 (Feb 24) go stale in 2027. Each changes the directory in mid-winter unless checked again first.

## What was run
- **Page:** 4,810 builds: 37 days × 13 times × 10 kinds of data. Days: clock change, Thanksgiving, winter break, MLK and Presidents' Day, February, March, June, summer. Data: quiet, storm, posted, posted both days, states missing, missing and posted, old file, no file, no closings file, every state missing. Each page was compared with the front page of the same build. No "0%", no school called open, no false "every other state", no disagreement.
- **Box:** 17 texts in Chromium at desktop and phone size with touch: quotes, accents, emoji, %, #, tags, script tries, 300 letters, ZIP, blanks. All arrived whole (cut at 80), nothing typed was sent in a request, no script ran, and back returned to the page. 8 hand-made addresses, one with 100,000 letters: no script ran. After going back the box is empty.
- **Looks:** 7 states of the page at 320, 393 and 1280 px: no sideways scroll. I looked at pictures of them.
- **Try it:** 23 kinds of answer, 7 mistyped keys, no answer for 30 s (then "No answer came"), offline, a double tap, key replaced, key deleted, keyboard alone. The key was not in the address, history, storage, console, page or another host. The page's policy blocked example.com, the live host and a web socket. The live API was asked without a key only: 401, and it lets the page ask.
- **Schools:** directory built twice, old and new: exactly 153 more. No double by name, address or place. All 153 placed again by the Census address tool: right town and state, 0 m off. I asked all 153 schools' own sites (more than the 40 you wanted): 142 show the same address. The other 11 rest on a weaker match, another public list or the entry's own source. None was found closed. 1,021 station lists × names (33,895 jobs) matched old and new: 0 closings moved to a new school. Ids run on from SN000117 to SN000269, none used twice. None taken out.
- **Suites:** web 5,679 passed, 13 skipped (after the fix). Copy lint 344 passed. Pipeline 33,298 passed, 62 skipped (before the fix, which touches only web). Types, eslint and prettier fine. Browser specs: developers 19, school-pages (open site) 14, app/schools-base/smoke 7, all passed.
- **Sizes:** first script 28,785 of 28,820 B (35 left). Front page 15,449 B, with its longest answer 15,869 of 16,000. The small script of the school pages is under 22,000 (its test).
- **Whole change read** for private or real things: nothing found but the public facts of the schools. Docs fit the change.

## Not checked
- Safari and Firefox (not on this machine), a real iPhone, a real screen reader. The marks for one (status line, labels) are there.
- A real key against the live API. Pipeline tests named _perf or _speed, Lighthouse, the api and iOS suites, the other browser specs.
- SN000207 and SN000178: their own sites did not answer my reader (429, a redirect loop). They rest on the entry's own source and the Census address.
- About 55 of the 153 have a federal id that only an older federal file has. I did not have that file.
- The live hour below is from the docs and code, not from a trial.

## The first hour after live
A new directory gives every school a new place number, so files made for the old one are not used.
- **0 to 1 min:** the reader sees the new directory, empties the closings files and stops. The next reader builds the new directory and reads all again.
- **About 10 to 25 min (my estimate):** the map shows no closings. The host's cache can add up to 10 min.
- **About 24 min, up to an hour:** chances are gone until the chance job starts again. /snow-day-chance/ then says "This page has no snow day chances right now", or, in the break, when they are back.
- **Wrong school lit?** No. Site, phone alerts, API and posts each check the directory's stamp and skip a file of another one.
- **Phone alerts:** none is sent meanwhile, and "it is lifted" is never sent because a closing left the file. They go by school id, so nobody is told twice.
- **iPhone app:** keeps the last closings it had, with their age.
- Dec 30 is in the break, so little is posted. Do not do it on a storm night.

Look at, in this order:
1. /snow-day-chance/ and the front page say the same day ("Sun, Jan 3, 2027").
2. The live closings file has the same directory stamp as schools/meta.json, 118,364 schools, within about 25 min.
3. The chances file has it too, within an hour. If the `edition` alert stays longer: docs/deployed-edition.md.
4. /developers/: one try with your own key, and one with a letter changed.
5. One new school by name on the map.

## Take back one piece alone
- **Page:** take back its files, its links (index.html, about, lists, site-files) and the `#find=` part of index.html. If only a sentence is wrong, change it in `copy-snow-day.ts`.
- **Try it:** take back `developers.html`, `src/developers/`, `copy-developers*.ts` and `tools/developers-page.ts` together.
- **One school:** delete its entry and put its id in `retired_ids`. **All:** the same for each. Never use an id again. Each time the directory changes, the hour above comes again.
