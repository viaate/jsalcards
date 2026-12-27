Parts B, C and D of PLAN section 6 are finished as files in S/onemap/two/ (T below; S = S). No worktree was changed, nothing was pushed, and my copies under /dev/shm are gone. The files have 0 hits against the scan's private patterns.

## B: the word files

**Files**
- T/words.py: `python3 -I T/words.py <repo>` prints, `--write` changes. At a file it has no rule for it stops, changes nothing and names the file.
- T/words-list.txt: the printed list, with the reason for each count.
- T/RowWordsTests.swift: a core test (2 tests) that holds the new rows to SnowlightCore's own models.

**What it changes, of 260 word files**
- 4 are dropped.
- 238 lose line 2, "Map": 242 have it, less the 4 dropped.
- 20 rightly keep a later "Map" (the nearby card). PLAN says 18; two "cooked-closed" files have the card now.
- 26 get the row before the map's label: 28 have the label, less 2 dropped.
- 2 moved pictures get the row after the page.
- 4 `system/` notes lose "four".

**Proven on a copy**
- `diff -r` shows exactly those changes, and a second run finds nothing to do.
- sync-fixtures and its `--check` pass.
- `RowWordsTests` and `TourWordsTests`: 21 of 21 pass in America/St_Johns and Pacific/Kiritimati.
- The list is the same for onescreen-two, onemap and map-dots.
- `RowWordsTests` uses a stand-in for `schoolRow`, which does not exist yet. It does not read the two moved files, only their row.

**The core run corrected two rows I had only reasoned**
- "Posted 5:42 AM" has a no-break space before AM.
- On `-tour.lights quiet` the gray line is the town, "Sampleton, MI". PLAN's school is from a directory of 430 schools and the quiet file from one of 1, so the model says `held(.unsaid)`.
  - To picture "No closing or delay on file" instead, give that launch's record the quiet file's directory. Then change `QUIET` in words.py and the row in the test.

## C: the chosen tab at 3 to 1

**Files**
- T/pixels.patch: `git apply` it. It adds 87 lines to ios/tools/pixels.swift and removes none.
- T/tab_glyph.py: the Python stand-in.

**How it measures:** a quarter of the icon's box must stand out from the glass on each side, and the worse side counts. It holds pictures named `-myschool-cooked-`, except `-why`.

**Proven**
- I sorted the bars in S/cooked by eye. All 112 good ones pass (3.09 to 17.45) and all 23 bad ones fail (1.03 to 1.95).
- One is on the line and in neither list: `try/usual/dark-label-back`, 2.98.
- The patch parses and applies to onescreen-two, onemap and map-dots.
- The new Swift, compiled on Linux with a stand-in for the bitmap, gives the same 135 verdicts as Python. It has not run on a Mac.

**Limits**
- It checks the chosen tab only. `light-now-3-again1` and `-again2` pass although their other tabs can't be read.
- x = 67 was measured in the bar of FOUR tabs. An error of up to 5 points changes no verdict.

## D: the README

**Files**
- T/README-step6.txt: 78 replacements, with a short list on top of what to do by hand.
- T/readme.py: `python3 -I T/readme.py <ios/README.md> [--write]`. Each old text must stand exactly once, else nothing is written.

**Proven:** 78 of 78 fit the READMEs of onescreen-two, onemap and map-dots. It goes by words, because PLAN's README line numbers are off. Two history lines still say "Map tab", on purpose.

## What the first builder must still do

1. **Word files:** run words.py `--write` on the joined head. Take `dark-myschool.txt` and `light-myschool.txt` out of `TOUR_WORDS` in ios/tools/sync-fixtures.mjs, then run sync-fixtures.
2. **`Tour.rowLines`:** write name, gray line and big word (nothing for nil) right before the map's label, even where a list or card hides the row. In `finishMap`'s town branch it goes after `Tour.schoolLines` when `Tour.mapWay != nil`. On `-tour.lights chance` the row tells today's closing.
3. **`RowWordsTests`:** add it if wanted (core count +2) and put the real `schoolRow` in place of the stand-in.
4. **Tab "Map" in the core, not named in PLAN:** WaitingModel.swift:26 and MySchoolModel.swift:628. `AppWords.map` stays.
5. **`TourWordsTests`:** line 113 becomes `dropFirst(3).dropLast(2)`; PLAN has only the first half. Line 186 needs the three row words before `SiteWords.mapLabel`. Both edits passed on the copy.
6. **Other tests that failed on my copy once the tab was out:**
   - CallItNextTests 325
   - CallItTests 1044, 1199, 1200, 1245, 1247
   - MySchoolChanceTests 555, 563, 637
   - MySchoolModelTests 418, 422, 425, 487
   - MySchoolReadsTests 63, 67, 96, 190, 398, 411, 412, 414
   - MySchoolStatesTests 196-199, 208, 212-214, 219, 228
   - PickModelTests 292
   - ShellModelTests 20, 21, 56-58, 63, 67, 71, 83, 116, 120, 136
   - WholePathTests 148, 174, 193, 231, 292

   These are lines of assertions; often one tab list above them is the cause. In MySchoolChanceTests the `head[8]`, `[..<9]` and `[9...]` just above 563 each go down by one. ShellModelTests 7 types the tab too. CallItRecordTests 347 and CallItTests 1006 also failed. They test part A's change, both files have changed since, and I did not rerun them.
7. **`MapTextTests`:** on a map launch with no lights the chrome must stay away as today (`if let live`), or its words are missing from `ui/dark-map-national-quiet.txt`.
8. **After Mac round 1:**
   - Run `tab_glyph.py --find <picture>` for the icon's x in the three-tab bar. Put it in `mySchoolGlyph`, its comment and the README.
   - Fill every `[[ ]]` in the README; readme.py lists them.
   - Correct the counts: 1172 core tests (+2 with `RowWordsTests`) and 180 pictures.
9. **Tab points marked "printed only":** those on `-closed-next`, `-friday`, `-first`, `-cold` and `-delayed-next`, and the map's own three, can be judged once the page ends at the bar. The head of README-step6.txt says how.
