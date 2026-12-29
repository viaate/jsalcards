# READY: ask by name, in one request

Branch `side/ask`, final commit `d28ef4926600134332b907286d23f924f0da3ad3`, on top of `1655e35` (`side/open-on`). GitHub's checks on it: all green (deploy jobs skipped, as on any side branch).
The tool server at `/mcp` is built and switched OFF. How it all works: `docs/ask.md`.

## What is now true
- One finder in the Worker (`api/src/finder.ts`) answers `/v1/search`, `/open/v1/find` and `/mcp`. It takes a name as
  people say it, with or without town, district and state. The rule is shared with the map (`web/src/search/said.ts`).
- `/v1/search` gives an `answer` sentence and typed `matches` beside the old fields. Old fields are as they were, except
  that `results` now finds more names, and a search without a state works.
- The map's own search uses the same rule, only where it found nothing at all before.
- A page with a closing posted during a break now says when the next chance shows (part 4, its own commit).

## The names (449: your 17, 8 schools from each of 48 states and DC, 40 districts)
| | right first | right in first 3 | nothing found | WRONG first |
|---|---|---|---|---|
| Old `/v1/search` | 133 | 137 | 307 | 9 |
| New finder | 431 | 444 | 3 | 0 |
| Map before | 366 | 384 | 62 | 2 |
| Map now | 422 | 443 | 3 | 2 |

- The 3 with nothing are right: St. Ignatius High School (oh), Lincoln Elementary School Springfield (il) and The
  Lakeview School (ar) are not in our directory under those names. The other 14 of your 17 are found.
- New finder: 42 of the 449 fit several schools equally. It says so and lists them, and never picks one.
- Two more lists by the same rule, other schools: 431 and 423 first, 0 wrong, 3 nothing each.
- The map's 2 wrong ones ("riverdale school riverdale", "Hope, RI") were wrong before too. Not mended.
- Map speed: found before 2.6 ms, now 2.6; found nothing before 3.8 ms, now 5.3; as typed 0.7, now 0.7 (middle).

## Computing time: NOT always under 10 ms
Under workerd here, real directory, made-up closings and forecast, less the runtime's own 0.8 ms:

| | middle | 99th of 100 | answer time, middle / 99th |
|---|---|---|---|
| California | 3.8 | 15.1 ms | 7 / 18 ms |
| Texas | 3.6 | 14.7 ms | 6 / 18 ms |
| New York | 4.0 | 23.0 ms | 7 / 26 ms |
| no state | 3.8 | 15.0 ms | 7 / 18 ms |
| 1,222 questions, each by its usual time of 4 | 3.8 | 9.1 ms | |
| the same through `/mcp` | 3.2 | 7.9 ms | |

About 4 in 100 went over 10 ms, mostly one-off pauses. Over it every time: a few very common names without a state
and one long name (up to 14 ms), and the first question of a fresh copy (14 to 16 ms). Cloudflare lets some go over, but
only its own numbers can show if any fail. Answer times are without the network: add three or four short trips.
At most 19 files a question (50 allowed). Build: about 3 s more, 9.4 MB more (site about 807 of 950 MB).

## How old an answer can be
`updated_at` says. As a rule some minutes: lists read about every 5, then 60 s in the Worker and 60 s at the asker. If the
reading stops, 90 minutes and those two at most; then `no_report`, never `none_posted`.

## What a question costs
One of the 100,000 requests a day, no database row. `/mcp` takes 60 a minute and 2,000 a day from one network, 10,000 a
day from all, but counted in each running copy of the Worker alone: a brake, not a sure total. Refused ones count too.

## The tool server, on and off
`api/wrangler.toml`: `MCP = "on"` or `"off"`, push to the live branch. Tested with the official SDK's client (2.6.0)
in the protocol of 2026-07-28 and the older ones. One tool: `is_school_closed`.

## Examples (made-up closings and chances)
`GET /v1/search?q=washburn%20hs%20minneapolis` gives, shortened:
`{"match":"one","match_count":1,"matches":[{"kind":"school","name":"Washburn High","city":"Minneapolis","state":"MN","grades":"9-12","id":"272124001055","status":{"code":"none_posted","for_date":"2026-12-29","updated_at":"2026-12-29T11:29:14-05:00"},"chance":{"available":true,"percent":6,"for_date":"2026-12-30"}}],"answer":"Washburn High in Minneapolis, MN has no closing or delay posted for Tue, Dec 29 (as of 11:29 AM on Tue, Dec 29, local time). Chance of no school on Wed, Dec 30: 6%.","results":[...]}`

`POST /mcp` with `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"is_school_closed","arguments":{"school":"Pioneer High School","state":"mi"}}}`
gives "2 fit "Pioneer High School" equally well. ..." with a sentence for each, and the same typed fields.

`GET /open/v1/find?name=...&state=...` (with a key): the same shape as before, `districts`, `schools`, `more`.

## Decided
- `status.code` has one more word: `some_schools`, for a district with some, not most, schools closed.
- `reason` has three more: `summer_break`, `not_made_yet`, and `closing_posted` also covers delays.
- One tool, not two. Several matches: 8 listed; the chance is read for the first two parts of the forecast only.
- No search of nearby towns. `/llms.txt`: only the "Search by name" line changed.
- `@modelcontextprotocol/client` is a new test-only package; the test that lists the API's packages names it.
- Two browser tests list every file the build ships; they now name the finder's files.

## Not proven
- Nothing ran on Cloudflare itself. Look at its CPU numbers after the deploy (error 1102 means too heavy).
- No AI service has asked `/mcp` for real; that a small model picks the tool was not tried.
- `real-data.spec.ts` needs the pipeline's full output and runs nowhere on GitHub. I changed its list of shipped files
  (types and lint are clean) but could not run it.

## Run
Here: whole api and web unit suites, type checks, lint, lint:copy, the workflow tests, and 56 browser tests around
search, developers, sizes and deploys. 55 passed; the share picture's test needs a browser version not on this
machine. format:check is clean but for two build leftovers git ignores. On GitHub: everything, that test too.

## Order of going live, and the way back
Worker and site deploy apart. Until the site has its new files, a search with a state answers as before and one without
says `try_again`. To go back: revert the commits of this branch. No database change, no stored data. The tool server
alone: `MCP = "off"`.
