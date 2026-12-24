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
| Words on the site | `npm run lint:copy` | 3 to 4 min |
| One part of the site, such as the map | `npx vitest run src/map` | 30 s |
| More than one part of the site | `npx vitest run` | 2 min |
| What a visitor sees or taps | `npm run e2e -- --project=desktop --trace off e2e/themes.spec.ts`, with the spec for that part | 1 to 5 min |
| The page's first script (`index.html`, `App.svelte`, `main.ts`, `map/basemap/load.ts`) | the same with `e2e/shell.spec.ts`: it holds the script's size | 2 min |
| `api/` | `npm run check && npm test` | 30 s |
| Anything in `pipeline/` | `uv run ruff check && uv run ruff format --check && uv run mypy --strict snowlight tests` | 1 min, then seconds |
| One module of the pipeline | `uv run pytest --no-cov -n auto tests/live/test_pool.py`, with its own test file | seconds to 2 min |
| A file in `.github/workflows/` | `uv run pytest --no-cov -n auto tests/test_ci_workflow.py tests/test_preview_workflow.py tests/live/test_live_workflows.py` | under 1 min |
| | in `web/`: `npx vitest run tests/ci-e2e.test.ts` | 10 s |

Run each from its own folder (`web/`, `api/` or `pipeline/`). Use `--no-cov` for part of the
pipeline's tests: the coverage gate is for the whole suite and fails on a part. One test by name:
`npx playwright test e2e/app.spec.ts -g 'words of its name'`, or `uv run pytest -k words`.

The whole suites are long on one machine: about an hour for the browser tests and as much for the
pipeline's. Leave them to GitHub, which splits them.

## What GitHub runs

Two workflows start on a push to the default branch, side by side:

- **Preview** (`preview.yml`) builds the site and puts it live. It does not wait for the checks.
- **CI** (`ci.yml`) runs every check in 14 jobs at once.

| Job | Time |
| --- | --- |
| Preview: a push is live | 6 to 7 min, up to 12 when a deploy is under way |
| CI: all of it | 11 to 14 min (25 before December 24, 2026, when one browser job took 18) |
| `e2e`, each of the five jobs | 6 to 14 min |
| `pipeline tests`, each of the three | 8 to 12 min |
| `web`, `perf` | 8 to 9 min |
| `storm-drill`, `pipeline timing` | 4 to 10 min |
| `pipeline checks`, `api`, `pipeline` | about 1 min each |

GitHub's machines differ: the same job can take half as long again on a slow one. A red CI run does
not take the site down or hold it back: push the fix.

## Keeping it fast

- The browser tests are split into five jobs by the time their files take, in `ci.yml` under `e2e`.
  To see the times, run `npm run e2e -- --project=desktop --trace off --reporter=json > times.json`,
  or compare the jobs of a finished run. When one job grows well past the others, move a file's
  name from its line to another's. `web/tests/ci-e2e.test.ts` fails if a test is then in two jobs
  or in none.
- The pipeline's tests are split into three jobs by folder and first letter.
  `uv run pytest --no-cov -n auto --durations=30 tests/predict` lists the slowest.
- GitHub runs at most 20 jobs at once for us, and the live jobs share them. Make a slow test
  cheaper before adding a job.

## Tests that hold on a slow machine

A test that fails only because its machine was busy holds up a fix. So:

- Wait for the thing itself (a word on the page, a request seen, an event), never for a number of
  seconds. A browser test waits up to 30 s for a state, a unit test runs up to 30 s: these stop a
  hang, they prove nothing about speed.
- When speed is what the test proves, give it its own limit and say so. Read the time where a busy
  machine does not stretch it: the page's own clock, CPU time, or the best of several runs.
- Set the clock and the time zone when a date matters. Never count on the day being the same at the
  end of a test as at its start.
- After changing a test, break the code on purpose and see the test fail. Then put it back.
- To try a test on a busy machine, start a few busy loops beside it:
  `for i in 1 2 3 4 5 6; do timeout 120 sh -c 'while :; do :; done' & done`
