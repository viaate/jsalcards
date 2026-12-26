# Idaho and Texas: closings lists (branch `side/lists-id-tx`, 2026-12-26)

## Result

- **Idaho: 85.98% to 91.06% of schools (779 to 825 of 906). Over 90% by schools, but not by closure weight: 86.54% to 89.66%.** The repo's formal gate asks for both, so Idaho's line in the gate would still fail, by 0.34 points.
- **Texas, lists that carry a whole market:**

| what is counted | before | after |
|---|---|---|
| proven lists only | 8,954 of 10,373 = 86.32% | 9,183 = **88.53%** |
| with `tegna-kbmt` (Beaumont: read, never seen filled), which seems to be how your 88% was counted | 9,123 = 87.95% | 9,352 = **90.16%** |
| with the Rio Grande Valley list too (built and read, **not proven**) | | 9,932 = 95.75% |

- Texas by the formal gate, districts' own pages included: 91.16% to 93.11% (weighted 94.94% to 96.49%). It passed before and still does.
- So on proven whole-market lists alone, **Texas is not at 90%**; it is 153 schools short. One archived capture of the Valley list would close that.

## Landing: it changes the reader version

`live_version()` goes from `live-ec39a93011036679` to `live-54324c08f38ee710`, because the new platform needs its lines in `live/provenance.py` and `replays/gates.py`. Land it only on a day with an empty map.

## Lists added

One new adapter, `station-articles`, and three entries in `pipeline/config/sources/station-articles.yaml`, every 10 minutes. None of these stations has a closings page; each types a storm's closings into a news article. The poller reads the station's index of new articles and opens an article only when its title is a closings one.

| list | whose, area | counts in the gate | live read from here |
|---|---|---|---|
| `station-articles-kmvt` | KMVT, Twin Falls County | yes | 200, 3,700 bytes, empty |
| `station-articles-kris` | KRIS, 10 counties around Corpus Christi | yes | 200, 8,488 bytes, empty |
| `station-articles-krgv` | KRGV, the Rio Grande Valley's 4 counties | **no** | 200, 132,915 bytes, empty |

Each whole command took 9 to 10 s, start-up, robots.txt and pacing included.

How sure:

- **KRIS: good.** Three real articles of two winters were read; rows compared with the text by eye, none wrong.
- **KRGV: good as a reader.** Articles of eight storms were read, same check. It lights the map when it writes. It is not proven, because it publishes days before the storm and the rule for past posts wants a warning on the article's own day. I did not touch that rule.
- **KMVT: weakest.** One story in its present form, naming two schools or districts, both in Twin Falls County. The county (46 schools) is credited on that, the way KIFI's counties are ("observed"). Its other six counties are not credited. **Idaho's whole gain rests on this one story.**

Safety, each with tests on made-up names:

- A sentence gives a row only if every word is known, it is about the whole district, and weekday and date agree. "May close", "some campuses", "tomorrow", remote days and contradictions give none. This loses some true closings on purpose.
- Each row lights its own day only.
- No article means empty, and never "open" (`SILENT_LISTS`).
- Another page form, or a closings article in which nothing can be read, is an error.

## Please judge: the proofs are masked

A past post proves a list through a committed fixture. Real fixtures would put real districts' closings in this public repo, so these two are masked: real address, times, days, kinds and row count, the original's SHA-256, made-up names, none of the words. This is a new slice method (`station-articles-masked-v1` in `history.py`); `make_entry` there also learned to take the article's own time. The rules that decide what proves are unchanged. If you do not accept masked proofs, both lists fall back to unproven and the shares to the "before" figures until an archive run or a storm shows them filled.

## Not proven after this change (every list counted as answering)

- Idaho, 81 schools: Cassia 17, Blaine 14, Jerome 13, Gooding 12, Minidoka 11, Lemhi 8, Lincoln 6. Biggest districts: Cassia 17, Minidoka 10, Blaine 8, Jerome 8.
- Texas, with no proven list or page: Hidalgo 232, Cameron 111, El Paso 91, Jefferson 87, Webb 46, Orange 25, Hardin 22, Starr 20, Victoria 16, Tyler 15, Jasper 14, Bee 9, Willacy 8, Zapata 7, Newton 6, Hudspeth 4, Culberson 1, Kenedy 1.

## Looked at, not taken

- KVIA (El Paso, 95 schools): prose that changes by the hour and also says who will not delay.
- KIII, KVEO: answer 403. Stopped there.
- KTLM: never seen filled. KGNS (Laredo): no working list.
- KEZJ and sister stations (Twin Falls radio): last list 2025-02-14, none for the storm of 2026-12-04.
- FlashAlert Boise, KTVB, KIVI: no Magic Valley names seen.
- Older KMVT stories: 404 since its site moved.

## Still open, smallest first

1. **Idaho's weighted 90%.** KIFI's own lists of January 2022 and earlier name Lemhi County's districts. Its entry credits only what was named since October 2022, so I left it. Adding Lemhi (8 schools) would by my arithmetic bring Idaho to about 91.9% and 91.0% weighted. It widens another list, so it is your call.
2. **KRGV's proof.** Its two past list addresses are in the registry (`former_urls`, `archive_urls`). An archive run that finds a filled capture of either proves it.
3. **KBMT** has still never been seen filled.

## How it was measured

`uv run snowlight stations coverage` gives the shares; `uv run snowlight stations gate report` gives the verdict. **I did not run `gate report`.** Two limits:

- Workflow artifacts older than 90 days have expired, so coverage rebuilt here misses old proofs. I joined its result with the proofs already recorded in `gaps.json` and `read-sources.json.gz`, the same way before and after. The "before" matches the recorded 779 of 906.
- **The figures above count every active list as answering.** On the real read of all 190 Idaho and Texas lists from this machine (71 minutes), 153 answered and 37 did not: 12 TEGNA stations timed out and 25 Finalsite district sites answered 403. Read that way, Idaho is the same (85.98% to 91.06%), but Texas is far lower: whole-market lists 76.27% to 78.47% proven, all sources 82.16% to 84.13%. San Antonio (Bexar, 502 schools) is the largest gap then. This may be only my address being turned away. **Please check on the live host that the TEGNA lists (KENS above all, and KBMT) and the Finalsite sites still answer**; if they do not, Texas is well under 90% whatever I add.

## Checks

- Whole pipeline test run, once: 33,195 passed, 55 skipped, 5 failed. Two failures were in my registry file and are fixed; `tests/stations` and the changed live and replay tests then passed (4,756). I did not repeat the whole run after that fix, which touched only `station-articles.yaml`.
- The other three are `test_match_real_parishes.py` (Sacred Heart). They fail the same on the untouched base. They run only where the NCES directory has been built, so they are probably skipped on GitHub; the directory built today names a school just past the counties differently from the test. Not touched.
- Timing tests: 53 passed. `ruff` and `mypy --strict`: clean.
- Not run: web and iOS tests, the copy lint (no web text changed), `gate report`, any archive run.

## How to take it back

Revert the one commit. To stop one list only, take its entry out of `station-articles.yaml` with its fixture and its line in `SILENT_LISTS`; that leaves the reader version alone. Reverting everything moves it again.
