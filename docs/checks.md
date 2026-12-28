# Checks: what to run for a small fix, and how long it takes

GitHub runs every check on each push, so run here only what your change can break. Then push. The
times are from a machine with four CPUs and nothing else to do; a busy one takes longer.

## Once

```sh
cd web && npm ci
cd ../api && npm ci
cd ../pipeline && uv sync
```

## By what you changed

| You changed | Run | Time |
| --- | --- | --- |
| Anything in `web/` | `npm run check` | 25 s |
| | `npm run lint` | 80 s |
| | `npm run format:check` | 20 s |
| Words on the site | `npm run lint:copy` | 2 to 3 min |
| One part of the site, such as the map | `npx vitest run src/map` | 30 s |
| More than one part of the site | `npx vitest run` | 2 min |
| What a visitor sees or taps | `npm run e2e -- --project=desktop --trace off e2e/themes.spec.ts`, with the spec for that part | 1 to 5 min |
| The page's first script (`index.html`, `App.svelte`, `main.ts`, `map/basemap/load.ts`) | the same with `e2e/shell.spec.ts`: it holds the script's size | 2 min |
| `api/` | `npm run check && npm test` | 30 s |
| Anything in `pipeline/` | `uv run ruff check && uv run ruff format --check && uv run mypy --strict snowlight tests` | 1 min, then seconds |
| One module of the pipeline | `uv run pytest --no-cov -n auto tests/live/test_pool.py`, with its own test file | seconds to 2 min |
| A file in `.github/workflows/` | `uv run pytest --no-cov -n auto tests/test_ci_workflow.py tests/test_preview_workflow.py tests/live/test_live_workflows.py` | under 1 min |
| | in `web/`: `npx vitest run tests/ci-e2e.test.ts tests/ci-web.test.ts` | 15 s |
| `social/zernio/` | `npm ci && npm test` (it needs `ffmpeg`, and no key) | 20 s |

Run each from its own folder (`web/`, `api/`, `pipeline/` or `social/zernio/`). Use `--no-cov` for part of the
pipeline's tests: the coverage gate is for the whole suite and fails on a part. One test by name:
`npx playwright test e2e/app.spec.ts -g 'words of its name'`, or `uv run pytest -k words`.

The whole suites are long on one machine: about an hour for the browser tests and as much for the
pipeline's. Leave them to GitHub, which splits them.

## What GitHub runs

Two workflows start on a push to the default branch, side by side:

- **Preview** (`preview.yml`) builds the site and puts it live. It does not wait for the checks.
- **CI** (`ci.yml`) runs every check in 16 jobs at once, then two short ones, `web` and
  `pipeline`, that are green only when all of their parts are.

| Job | Time |
| --- | --- |
| Preview: a push is live | 6 to 7 min, up to 12 when a deploy is under way |
| CI: all of it | about 14 min (25 before December 24, 2026, when one browser job took 18) |
| `e2e`, each of the five jobs | 6 to 14 min |
| `pipeline tests`, each of the three | 8 to 12 min |
| `perf` | 7 to 9 min |
| `web checks`, `web tests` | about 3 min each, 5 on a slow machine (worked out from the times of the one job they were) |
| `storm-drill`, `pipeline timing` | 4 to 6 min |
| `pipeline checks`, `api`, `social`, `pipeline` | about 1 min each |
| `web` | a few seconds |

GitHub's machines differ: the same job can take half as long again on a slow one. A red CI run does
not take the site down or hold it back: push the fix.

## Keeping it fast

- The browser tests are split into five jobs by the time their files take, in `ci.yml` under `e2e`.
  To see the times, run `npm run e2e -- --project=desktop --trace off --reporter=json > times.json`,
  or compare the jobs of a finished run. When one job grows well past the others, move a file's
  name from its line to another's. `web/tests/ci-e2e.test.ts` fails if a test is then in two jobs
  or in none.
- The site's other checks are split into two jobs, `web-checks` and `web-tests`. The longest single
  check is `npm run lint:copy`: it reads the whole site for words out of place on one CPU, so it is
  not in the job of the other tests, and it is run once. A new test file under `web/tests/`, or in a
  `tests/` folder under `web/src/`, is in `web-tests` by itself. `web/tests/ci-web.test.ts` fails if
  a test file is in both jobs or in none, wherever it lies in `web/` (`bench/` has its own commands,
  and the `.spec` files of `e2e/` are the browser tests).
- The pipeline's tests are split into three jobs by folder and first letter.
  `uv run pytest --no-cov -n auto --durations=30 tests/predict` lists the slowest.
- GitHub runs at most 20 jobs at once for us, and the live jobs share them. Make a slow test
  cheaper before adding a job.

## Browser tests and the network

The map's streets come from an outside server, tiles.openfreemap.org, and now and then it turns a
machine away for some minutes. A test about something else must not fail for that:

- A spec whose map comes near a street (zoom 7 and closer) takes `test` from `web/e2e/streets.ts`,
  not from `@playwright/test`. Each page it opens then gets the tests' own street tiles, and the
  outside server is asked nothing. `web/e2e/streets.spec.ts` checks that the site draws them, and
  that the map shows and works while the outside server turns everyone away.
- These tests ask the real server, so they need the network: `city-zoom.spec.ts` and
  `us-only.spec.ts`, whole; the later days' rings in `app.spec.ts` and the tags among the place
  names in `flights.spec.ts`, which read real towns' names; and pictures taken for someone to look
  at (`SNOWLIGHT_..._SHOTS`). A new one calls `await streets.fromOutside()` before its page goes
  anywhere.
- When one of these fails with "This test asks the outside street-tile server (...), which turned
  this machine away", run it again later. If nothing else is wrong in its report, the site is not at
  fault.
- `real-data.spec.ts` and `flight-heals.spec.ts` are about real flights into the streets, and need
  the real server too. They are skipped where the pipeline's outputs are not staged.
- `accounts.spec.ts`, `pwa.spec.ts` and `school-pages.spec.ts` ask the real server, and pass when it
  turns the machine away.
- The tests' own tiles are answered by the browser itself, not by a route of Playwright's: a route
  turns the browser's own cache off, and then no test sees a page that shows an old file out of that
  cache. `live-origin.spec.ts` looks for one, so it takes no route of any kind.

## Tests that hold on a slow machine

A test that fails only because its machine was busy holds up a fix. So:

- Wait for the thing itself (a word on the page, a request seen, an event), never for a number of
  seconds. A browser test waits up to 30 s for a state, a unit test runs up to 30 s: these stop a
  hang, they prove nothing about speed.
- When a browser test waits inside the page on something the page also acts on (a map event, the
  fonts), end the wait in a turn of its own: `setTimeout(resolve)`, not `resolve()`. The page's own
  work otherwise runs between the end of the wait and its answer, and a memory clean-up in there
  makes Chromium 141 throw the answer away. Playwright then says "Execution context was destroyed,
  most likely because of a navigation", though the page went nowhere. `fontsReady` in
  `web/e2e/waits.ts` waits for the fonts this way.
- When speed is what the test proves, give it its own limit and say so. Read the time where a busy
  machine does not stretch it: the page's own clock, CPU time, or the best of several runs.
- In such a test, fix the date alone (`fixDate` in `web/e2e/flights.spec.ts`), not with Playwright's
  `page.clock`. That clock runs the page's timers too, and when the map holds the page for 8 s, a
  timer set right after it can run 8 s late.
- Set the clock and the time zone when a date matters. Never count on the day being the same at the
  end of a test as at its start.
- After changing a test, break the code on purpose and see the test fail. Then put it back.
- To try a test on a busy machine, start a few busy loops beside it:
  `for i in 1 2 3 4 5 6; do timeout 120 sh -c 'while :; do :; done' & done`
