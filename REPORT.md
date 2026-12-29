READY 0065dbeace7184722bbbb43087e907391995b0e1

The base is ceffa6b29. There are ten commits on side/next-check, one a fault. All of the job was done. What was not tested is listed below.

## When to put it live

- `pipeline/snowlight/live/merge.py` changed, in the update and in my fix. That gives every stored reading a new version (docs/live.md, "When this code changes"). **Put it live only while no closing or delay is up or coming.** At the next hand-over of the reader, lines already gone from a list go dark for the rest of their day.
- If you can choose, let the site go up first and the Worker second. Old Worker + new site gave the same answers as today. New Worker + old site has a gap (see "Left").

## Faults I fixed

1. **An open school could light as closed (merge rule).** Three stories: a closing was taken back and an old copy of the list came back in other words ("Closed", "Open", "Closed due to snow" within minutes); an "Open" without a time was compared with the read before it; a line that once had two rows. The code before this update stayed dark in all three. Proof: 4 new tests fail on ceffa6b29. The price: a real second closing in other words within 3 hours of the first also stays dark. The docs already accepted that for the same words.
2. **"X is closed" was said of a district where 10 of 12 schools are closed.** The answer's sentence now says "has 10 of 12 schools closed on ...". `code` is unchanged. A small model repeats that sentence, so this was the worst fault for it.
3. **The finder named another school or town.** A public school for a Catholic one, a longer town for a shorter one, a district for a numbered school, a district of another state. Now they are `close`, or nothing. It also finds towns that start with La, Mt or De after a comma, which found nothing. A text over 120 letters finds nothing; before, it was cut and could lose its town.
4. **A school was "not found" for up to 5 minutes after a new build of the directory**, and that answer could be cached. One question could also ask for more than 50 files. Now the folder is checked and 31 word files is the most.
5. **A slow "nothing new" reply put older closings back for up to a minute.** This was there before the update.
6. **Heavy questions.** Twelve common words took about 35 ms. Now about 2 ms.
7. **The word "constructor" gave 503 every time.**
8. **Memory grew with every odd letter and long `state`.** Both now have an end.
9. **/mcp: one IPv6 connection could use up everybody's day.** It now counts as one asker (by /48).
10. **The 404 page went to another town's school by itself** when the address had another district's id, or when two schools differ only by "School" at the end. Now it offers them. A right id also works with the state's full name and with ".html".

Every fault above has a test that fails on the old code, except the memory of odd letters (only the `state` part has one) and the time in 6 (its test counts files, not time).

## Computing times, one whole /v1/search request

Measured in Node on a shared, busy machine. **Not in workerd and not on Cloudflare.** Compare the columns, not the numbers with 10 ms.

| Question | Before | After |
|---|---|---|
| 700 mixed questions, the middle one | 2.0 to 2.2 ms | 1.8 ms |
| 95th of 100 | 8.4 to 8.9 ms | 6.5 ms |
| 99th of 100 | 12.9 to 17.4 ms | 11.3 ms |
| The best of 3 tries: 99th, most | 5.9 to 6.7, 9.5 to 12.6 ms | 5.0, 6.2 ms |
| 12 common words (two texts) | 20 and 40 ms | 1.3 and 1.7 ms |
| "County" | 7.9 ms | 3.0 ms |
| "County Public Schools" | 8.0 ms | 3.6 ms |
| "Park Elementary School" | 4.4 ms | 2.7 ms |
| "New York City School" | 7.8 ms | 6.5 ms |
| First question of a fresh copy | 22 to 30 ms | 24.5 ms |

A fresh copy's first question is still over 10 ms here. Part of it is Node starting.

## /v1/search as a way round the 100 calls a month

It now gives any one school's or district's status and chance without a key, with no limit. Before, it only named schools. What the key still guards: a list for a whole state, the counts of a district, look-ups by id, and `fresh=now`. Nothing secret comes out. It costs the server more than before: kept 60 s, not 300, and up to 42 fetches, not 11. That is a choice of the update and I left it.

## How each part was checked

- **Finder.** About 16,800 schools and districts of the real directory were asked by their own name and town. On the old code 12 of 10,747 schools found nothing and 11 found another one. On the final code: 4,927 schools and 2,026 districts, none missing, none wrong. In about 3,900 questions with a right name and a wrong town: 3,844 none, 35 close, 33 one, 1 several. The "one" answers I read were nearly all true (that town's district or metro area).
- **Merge rule.** A model was written from docs/live.md first. 2,800 random stories (442,000 reads) and all short stories, new code against old. No status the old code lit was lost. Every difference is a new light. The false ones are fault 1. About 25 odd stories were read by hand; the other odd ones were only sorted by a script. After the fix, 540 fresh stories showed none of those three again.
- **A posted day that is over (IndexNow).** 2,100 made-up builds, 6 time zones, 1,840 new closings: none was filed as over.
- **Old and new together.** `closings` and `chance` are the same in all four pairs. The page record reads both ways with 0 false changes (136,537 pages). A tab open since before recovers with one reload and keeps its words. No app code calls the changed addresses.
- **The merge commit.** Both hand-solved conflicts are right.
- **Small model.** I read about 20 answers. Day and time are always in the sentence. "No report" is never said as open.

## Sizes

| | Now | Limit | Left |
|---|---|---|---|
| Front page, gzipped | 15,974 | 16,000 | **26 bytes** |
| First script | 28,785 | 28,820 | 35 |
| School page script, gzipped | 21,949 | 22,000 | 51 |
| School page script, raw | 63,971 | 64,000 | 29 |
| Search worker | 19,975 | 20,000 | 25 |
| Whole site, every school with a status on both days | 936.9 MB | 950 MB | 13.1 MB |

The first four and the last were measured on ceffa6b29; I changed none of those scripts or pages. **The lane that rewrites the front page words has only 26 bytes.** The largest storm fits only because "Near here" is left out, as designed.

## Left, and why

- **/open/v1/find answers 503 `try_again` for every name until the new site is up**, about 3 to 10 minutes. Same if the site alone is rolled back. A fallback to the old list would say "no districts", which is worse than "try again". /v1/search with a state then says it could not look the name up.
- **On a day with about 8,000 schools posted on each of two days** the closings file passes 196,608 bytes and /v1/search says closings could not be checked. It is not false. The limit is older, measured, and seven times the biggest day so far. I wrote it into docs/ask.md.
- About 36 of 100 districts asked by exact name still give "several", because a school has the same name.
- "New York City School" offers a school in New City as "closest". It is said as only close.
- A slip in the level word ("Hihg") finds nothing. A few odd names find nothing.
- If a school's own line still says "Open" from earlier and its district's line goes to "Closed", the school lights as closed. The old code does that too when the district never said "Open".
- An old copy of a list that is more than 3 hours old can light a closing that was taken back. The docs accept it.
- /mcp (off): five IPv4 networks can still use up the day's 10,000. A body that never ends has no time limit of its own. Look at both before you switch it on.
- /open/v1/find no longer finds districts by half a word. The developers page says so already.
- `bundle.test.ts` fails on a machine where data is staged in web/public/data, because it counts the 404 script too. It passes in a clean copy.

## Tests run on the final code

On this machine: api 348 of 348 and types; web 5,603 passed, 11 skipped (they need built data), 1 failed only because real tiles were staged here, and passed after I moved them away (418 passed, 2 skipped in that folder); lint, lint:copy, format and types clean; pipeline tests/live 6,333 of 6,333; ruff and mypy clean.

GitHub, on the final commit (one push): every check passed, with the browser tests, the storm drill, the perf job and all the pipeline's tests. The jobs that build and deploy were skipped, as they should be on a side branch.

## Not tested

- Real computing time on Cloudflare or in workerd.
- The Playwright suite and Lighthouse on this machine (see GitHub's checks above). Safari and Firefox.
- The app: its code was read, not run.
- The pipeline's tests outside tests/live on this machine (GitHub ran them).
- How often real lists serve old copies. Hand-over between readers in the random stories.
- A storm where every school also shows a reason: the site could be somewhat larger.

## Look at this right after it is live

1. `/v1/search?q=<a school, its town>&state=<its state>`: `match` is `one`, and the sentence has the right town, day and time.
2. The same for a district with a closing up: "has N of M schools closed" when not all are.
3. `/v1/search?q=constructor+high+school`: 200 and `none`.
4. `/open/v1/find?name=...` with a key: 503 until the site is up, then 200. If it is still 503 after 15 minutes, the site build failed.
5. `https://snowlightmap.com/llms.txt`, `/schools/` and one state's page open.
6. `/schools/<state>/<a school's name>/` without its id goes to its page. The same name with an id of another district offers it and does not go.
7. The Worker's CPU time in Cloudflare (99th of 100) and the number of "exceeded CPU" errors in the first hour. If they rise, lower `TRIES`, `MISTYPED_WORDS` and `CLOSE_MOST` in api/src/finder.ts.
8. The reader's next hand-over: `carry: none (key)` once, then lists light again within 30 minutes.
9. The first site build: 0 pages changed by the new record code alone.
10. /mcp still answers that it is off.
