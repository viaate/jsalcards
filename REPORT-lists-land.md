# Closings articles (KRIS, KRGV, KMVT): second look and landing

Branch `side/lists-land`, head `1ef23f464`: `side/leftovers` (eadff9c01) with `side/lists-id-tx` (79d5037cd) and three more commits: dba1a4f33 (the work), 3eb31af06 (a test's name), 1ef23f464 (a file's layout).

## In short

- **The reader at 79d5037cd was not safe to put live.** It believed a sentence made only of words it knew. About 60 of some 80 made-up traps got a closing out of it that was none. On real stories it gave **5 wrong rows**: 4 from summer-school lists, 1 for a district that opened late that day.
- I wrote the middle of it again. Now a whole sentence has to be of a known form, and any other sentence under the same name that may say otherwise takes the row away.
- On 252 real stories of the three stations, 2020 to 2026: **197 right rows, 0 wrong.** 144 named districts were left without a row.
- **Decisions: KRIS on, KRGV on, KMVT shadow only.**
- **Idaho stays at 85.98%** (779 of 906 schools; 86.54% by closure weight). It is not at 90%.
- **Texas: 88.53%** on proven whole-market lists, **94.12%** with KRGV, which is on but not proven by the gate's own rule.
- **GitHub's checks on 1ef23f464 are all green.**

## 1. Real past stories

| station | stories read | with a closings title | right rows | wrong rows | named, no row |
|---|---|---|---|---|---|
| KRGV | 105 (2020 to 2026) | 14 | 144, from 7 lists | 0 (was 5) | 68 |
| KRIS | 141 (2020 to 2026) | 10 | 51: 50 from 3 lists, 1 from a story the reader would not follow | 0 | 76 |
| KMVT | 6 (2025, 2026) | 1 | 2, from 1 story | 0 | 0 |

How it was done, and its limits:

- **web.archive.org could not be read from here.** Every connection was cut after about 13 seconds. The repo reads it only from GitHub's machines, and I may not start a run. I used the stations' own open sitemaps instead (215,836 addresses) and picked the stories whose addresses spoke of schools closed or late, storms, hurricanes, floods, heat, water, power or threats.
- So each story was read **as it stands today**, with its own publish and change times. The first versions of a story that was later edited could not be read. Edits are covered by made-up tests only.
- "Right" means as the story's own text says, compared by me line by line. I did not check a second source for those days.
- "Named, no row" is mostly a missed closing or delay in words the reader does not take, and some districts that were open. I did not split the two.
- I tuned the sentence forms on the storm lists. The other stories (floods, power, threats, one-district news) were not tuned on, and none gave a wrong row.
- **Right rows by list:** KRGV February 2021 25, January 2022 13, February 2022 3, January 2024 24, January 2025 41, March 2025 15, January 2026 23. KRIS January 21, 2025 15, January 22, 2025 12, January 26, 2026 23. The KRIS list of September 2021 gives none now.
- **Old dates:** I moved each story's clock by 14 to 730 days. KRIS and KRGV gave no row. KMVT's two came back whenever the weekday matched, because its story names only a weekday.
- **Names:** every name went through the real matcher with a directory I built here. Each was placed on the district meant, or on none. No name lit a school outside its market. A few common names fit two and are left dark.

Every trap you listed is a made-up test in `tests/stations/test_station_articles.py` (160 cases): last year's story, a delay, a game, a flooded road, one building, "no closures", a closing called off, a college under a district's name, two districts in one heading, a question in the title, an updated story. A question in a title is never followed.

## 2. What is on

| station | decision | why |
|---|---|---|
| KRIS, Corpus Christi | **on** | 3 lists read right for 3 different days, 0 wrong. That is just the minimum. |
| KRGV, Rio Grande Valley | **on** | 7 lists read right on different days, 0 wrong. |
| KMVT, Twin Falls | **shadow** | Only 1 story could be read; 3 are asked for. Older addresses answer 404. |

- **How shadow works:** a new set, `NOT_YET_LIT_SOURCES` in `snowlight/live/provenance.py`. KMVT is read and logged, and its rows are held as `excluded_platform`. To put it on later, take its id out of that set.
- **Coverage counts only what is on.** `coverage.py` now marks such a list `unlit`. This also stops counting WIBX (Utica, New York) as working; it was already dark on the map and never proven.

| state | before | with what is on |
|---|---|---|
| Idaho | 779 of 906 = 85.98% | the same. KMVT would add 46 schools (91.06%), still 89.66% by closure weight. |
| Texas, proven whole-market lists | 8,954 of 10,373 = 86.32% | 9,183 = 88.53% (KRIS adds 229) |
| Texas, with KRGV | | 9,763 = 94.12% (KRGV adds 580) |

- KRGV is not proven because the gate wants a storm warning on the day a past post went up, and KRGV posts days ahead. I did not touch that rule.
- The two proven bases (779 and 8,954) are the first report's. I recounted the schools each station adds, not the bases, and did not run `gate report`.
- These shares count every active list as answering. The first report found 37 of 190 Idaho and Texas lists not answering from this kind of machine.
- 88.53% rests partly on KRIS, which answers from here.

## 3. In the live loop

Measured with the repo's own reader on the three live sites, two passes. All answered, all empty. The rest is from made-up tests in `tests/live/test_dated_lists.py`, or from reading the code where I say so.

| case | what happens |
|---|---|
| quiet pass | 1 request per station, plus robots.txt when not cached. About 5 s each, nearly all of it the polite 5 s wait. |
| pass with a story up | 1 request more and about 5 s more per station (from the pace rule, not measured live). Reading a story takes under 0.03 s. |
| how often | every 5 minutes from 18:00 to 23:00 and 04:00 to 09:00 local, or under an alert; else every 30. |
| one station slow | cut at 10 s to connect, 30 s to answer. Hosts are read side by side, so others do not wait (from the code). |
| station down, or an error page | its rows stay 45 minutes (90 in quiet hours) after the last good read, then go dark. No school is shown open by it. |
| 403 | taken as a no: left alone for 24 hours. |
| story edited, closing taken back | dark at the next good read, in whatever words: the district is then in the list as "See the story", which lights nothing and stands against no other list. |
| district taken out, others left | dark at the next good read. |
| story gone from the index | its rows stay through their own day, as for a TV list. **If a station pulls a wrong story whole, the closing stays up until its day ends** or another list says otherwise. |
| evening story for tomorrow | lights tomorrow only. |
| midnight, Central and Mountain | each row names its own day and lights that day alone; tested in Central time. KMVT (Mountain) is dark. |
| day after, a break | a story left up lights nothing. |
| two lists up at once | only the newest is followed. A second one is missed. |
| title fits, no district named | an error for a person to read, not an empty list. |

## 4. The merge and the version

- No conflict: `side/leftovers` had only web changes since the two parted.
- `live_version()`: **`live-ec39a93011036679` to `live-8dfdfd861c6bb0b7`**. The reader's and matcher's parts stay `f5-d3a6e6badf936b62|f6-121bd604bea03121`.
- **When it takes effect:** not at the push, but when the running reader hands over to the next, up to 320 minutes later.
- **First pass on an empty map:** the new reader refuses the old one's notes once (`carry: none (key)`) and reads every list again. Nothing is lit, so nothing goes dark and nobody is notified. 3 lists more are read.
- **On a storm day it would do harm.** Every lit school goes dark until its own list is read well again: at the first pass for most, up to 30 minutes for others. A closing already gone from its list stays dark for the day. A school shown delayed can turn into closed, with a notification, if an older "closed" on another list is all that is left.

**Checks**

- GitHub on 1ef23f464: every job passed; the deploy and build jobs are skipped on side branches. Two pushes of the three allowed were used. The first (3eb31af06) failed one test: the registry file was not laid out as its own tool writes it. Fixed at the cause.
- Here: the whole pipeline suite, 32,800 passed, 593 skipped (they need built data), 0 failed, coverage 95.89%. The registry layout and one test name were corrected while it ran, so the clean run of the exact head is GitHub's.
- `ruff check`, `ruff format --check` and `mypy --strict snowlight tests`: clean.

## 5. Landing sheet

**When**

1. Saturday, January 2, 2027, after the version of that day has settled: at least one hand-over of the reader finished and passes good.
2. Only if the map is empty right then: https://status.snowlightmap.com/api/live/v1/live/closings.json must say `"days":[]`. It did on December 27, 00:31 UTC.
3. No closing expected for Sunday or Monday, January 3 and 4.
4. The **hand-over**, not the push, must come before 23:00 UTC. The reader can run 320 minutes, so push by **17:30 UTC**, or see in the live-read run's start time that its end falls before 23:00.
5. If any of these fails: not before the next quiet weekend.

**What to look at after**

| where | what it should show |
|---|---|
| https://github.com/viaate/jsalcards/actions/workflows/live-read.yml | a new run on the landed commit, in progress. Its log has `carry: none (key)` once. The run after that says `carry: <n> sources`. |
| https://status.snowlightmap.com/api/live/v1/live/closings.json | `"days":[]`, `"schema_version":1`, and a `generated_at` that moves about every 5 minutes. |
| https://status.snowlightmap.com | the row **Live school closings** says **Working**. |
| https://snowlightmap.com | the map opens and no school is lit. |
| by hand, in `pipeline`: `uv run snowlight stations fetch --only station-articles-krgv station-articles-kris station-articles-kmvt --out-dir /tmp/a --cache-dir /tmp/b` | all three `empty`, 0 rows, no error, unless a storm story is up. It said so on December 27. |

The next real cold snap in South Texas is the true test: compare the first lit rows with the story itself.

**The way back**

- **While the map is empty:** revert the merge commit (`git revert -m 1 <merge>`) and push. The version goes back to `live-ec39a93011036679`, and the first pass refuses the carry once more. Same rule: only on an empty map.
- **In a storm, never go back.** That is a new version too. If one of these lists is wrong, set the district right by hand in the admin.
- **If the whole map is wrong:** Actions, live-blank, Run workflow, action `blank`, prefix `every`. It takes about a minute. `release` lets it publish again.

## 6. Not done, or not sure

- Not run: `gate report`, any archive run, any GitHub run by hand.
- The first version of edited stories was not seen (see part 1).
- KRIS meets "at least three" exactly. If you want more margin, add `station-articles-kris` to `NOT_YET_LIT_SOURCES` before landing; Texas is then 86.32% proven.
- Scripps' terms (KRIS, KMVT) forbid robots. The registry records the project's decision to read closings lists anyway; I changed nothing there.
