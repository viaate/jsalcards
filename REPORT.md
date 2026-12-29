# The first school week, practiced: Sat Jan 2 to Tue Jan 5, 2027

Written Tue Dec 29, 2026. Nine agents: four finders, two checkers, two fixers, one cold reader. All times are UTC unless a line says otherwise. Steps: C cad772fb4, N bcfc2ec4d, H 5cc32b40d, S1 24d3c5b11, S2 61eef4d62, OLD b0b9c8bbf.

## In short

- The four hand-overs held. The chances, the frozen Monday, the sums of the reasons and the words on the pages were right in every state tried.
- No fault was made by N, H, S1 or S2 in what a fresh page shows. The faults found are older, but for one sentence in tabs opened before N.
- **One fault should be fixed before Sunday evening: a list that says "Open" or "On Time" for a school and then changes that line to "Closed" leaves the school dark all day.** The fix is on side/first-week.
- 8 findings: 6 confirmed, 2 refuted. 3 have a commit (one of them a docs line only), 3 are left with the reason.
- **THE FIX OF A3-E MOVES THE LIVE READER'S VERSION (live_version). versions.py IS NOT TOUCHED, BUT merge.py IS ONE OF THE FILES THE VERSION IS MADE FROM. THE FIRST HAND-OVER AFTER IT REFUSES THE CARRY ONCE. LAND IT WHILE NO CLOSING OR DELAY IS UP OR COMING.** The fault cannot be fixed without it.

## What to land, and when

The branch side/first-week is based on 61eef4d62. Each commit can also be picked alone.

| Commit | What | When |
|---|---|---|
| 6072896 | A3-E, "Open" then "Closed" lights | Before N or with N (Sat Jan 2, about 21:00Z) is best. With S1 at the latest. **Not with S2.** |
| db62176 | A4-F1, search engines hear of new closings after a storm day | Any time. Not needed before Jan 4. Best on a day with no closings up. |
| 4f3f22b | A2-1, one docs paragraph | Any time from N on, best with S1. It conflicts on C. |

Why not with S2: a running reader keeps its old code for up to 320 minutes, so the hand-over could come as late as about 01:50Z on Monday, while Sunday evening's closings go up. With N it is done by about 03:00Z on Sunday, with S1 by about 20:30Z on Sunday.

Before the push of 6072896: look that the public closings file shows no closing and no delay, for today or a coming day. After it the log says `carry: none (key)` once and every stored reading is made again. Going back moves the version again, at the same price. N, H, S1 and S2 do not move it: all of them and OLD give the same live_version.

## Findings that were confirmed

### A3-E, high. "Open", then "Closed" on the same line: dark all day. FIXED (6072896)

- **What a visitor would have seen:** a school that is closed on Monday shows nothing on the map or in its sheet for the rest of the day. The same for a delay or a remote day after "Open", "On Time", "Normal Schedule" or "Closing canceled". While the list said "Open", nothing false was shown.
- **Why:** new words on a line are dated from the line's first posting. So the old "Open" and the new "Closed" counted as said at one time, which is a conflict, and a conflict shows nothing.
- **Proof:** the real status reader, ledger, resolver and merge on a made-up school: Open at 5:00, Closed at 5:30, dark to the end of the day. The same on OLD, C, N, H, S1 and S2. A second agent wrote it again from scratch. Before the fix, 63 of the new tests failed.
- **The fix:** the line's own older word no longer stands against its newer status (`_replaced` in pipeline/snowlight/live/merge.py). Another list's "Open", or another line's, still does.
- **The cold reader found two holes in the first try, and both are closed in 6072896.** (1) Open, Closed, Open, and then an old copy with "Closed" within 3 hours lit an open school. (2) A "Closed" with a stamp of its own from days before lit too. Both have tests that failed on the first try.
- **The price:** a line that goes Open, Closed, Open, Closed within 3 hours stays dark at the last "Closed", as it does today.
- **Checked against S2:** 700 random stories on two lists, 4,900 steps. Nothing that lit before went dark or changed. 492 answers that were dark now light.
- How often real lists write such words was not measured.

### A4-F1, low. After a storm day the search engines are not told of Tuesday's new closings. FIXED (db62176)

- **What a visitor would have seen:** nothing wrong on the site. On Bing and the like, Tuesday morning's newly closed schools could show with Monday's text until the engine comes by itself.
- **Why:** a closing that ends at midnight counted as news like a new closing. Midnight in the east is 05:00Z, so Monday's ended closings used up the day's 10,000 addresses before Tuesday's were posted.
- **Proof:** the real page keys and the real pick. With 9,000 schools closed on Monday, 1,000 of Tuesday's 2,000 new ones were told; with 10,000, none. After the fix, all 2,000 in both cases.
- **The fix:** a page whose posted day is only over has its own reason, comes after new closings and gets at most 1,000 a day. A closing taken back during its day still counts as a new status.
- Older code reads the new record and the other way round; nothing is told twice. The price: after a big storm, ended pages past the first 1,000 are told only when something else on them changes.

### A2-1, low. A tab opened before N says one false sentence from S1 on. DOCS LINE (4f3f22b), no code

- **What a visitor would have seen:** on Sunday, in a tab still on the site from before N, under a district's past days: "These past days do not change Monday's 55%." From S1 on they do. The chance and the sum of the rows are right.
- **Proof:** a real tab left open over the change, on OLD and on C.
- **Why no code:** the sentence is gone since N, and a page that is already loaded cannot be changed. The tab loads itself again the first time it is hidden once the newer site is ready. **Keep the 18 hours between N and S1.** The iPhone app's words do not have the sentence (read, not run).

### A3-B, medium. The first storm on a list nobody wrote since before last winter stays dark. NOT FIXED

- **What a visitor would have seen:** in Savannah, Tampa Bay or Abilene (the station files gray-wtoc, gray-wwsb and sinclair-ktxs), a plain "Closed" or "2 Hour Delay" on the first storm day shows nothing that evening and the next morning. Any other list idle since before Nov 1, 2025 would do the same.
- **Proof:** the real registry entries for the first two and the real adapter, with made-up rows. The third was not run.
- **Why not fixed:** the small fix counts such an idle list as a good read. It was tried, and then an abandoned list makes its districts count as "read that morning" in morning-reads.json, which the boards use from Jan 4 to call quiet districts open. It would also hide the list from the daily alert. That is worse than the fault.
- **Until then:** watch these three on their first storm day and set closings by hand.

### A3-D, medium. A list that is empty for 3 hours or more and comes back with the same rows darkens its schools. NOT FIXED

- **What a visitor would have seen:** closed since Sunday evening and lit through the night while the list is empty. When the list comes back at 5 AM with the same "Closed", the light goes out for all of Monday. "Closed Monday" stays lit, and a gap under 3 hours does no harm.
- **Proof:** Sunday 19:00 closed, list empty 00:20 to 05:00 on Monday, same rows back (local time). The list must really read as empty: reads that fail do not do this.
- **Why not fixed:** the fix widens the most guarded part of the reader, how a row without a day is dated. A wrong step there lights open schools. It needs its own tests and time. The try-out is in a3-d-sketch.diff on this branch; it is not reviewed.
- **Until then:** set such a school by hand.

### A3-C, low. A list that failed all of Fri Jan 1 keeps plain "Closed" rows dark on the first evening and morning. NOT FIXED

- **What a visitor would have seen:** nothing for a plain "Closed" on that list on Sunday evening and Monday morning. "Closed Monday" lights.
- **Why:** the check asks for a good read on the school day before, and takes Jan 1 for one. One good read at any hour of Jan 1 is enough.
- **Why not fixed:** very few lists, if any, and the fix loosens the guard against old rows for every weekend.
- **Until then:** on Sat Jan 2, look which lists had no good read on Jan 1 and watch those by hand.

## Findings that were refuted

- **A1-1.** If the weather service answered fresh but with no alert at all for 10 minutes, storm chances would fall and come back. True, but docs/predict.md ("When a pass stays dark", rule 4) and a test say so on purpose, and nothing shows that the service ever did it.
- **A3-A.** One old row left on a list through the break keeps districts that also closed in December dark until a new district joins. docs/live.md ("A list back after a quiet spell") states that condition.

## Seen on the way, not checked by a second agent

- `live_labels.whole_reads` does not look at the morning record's `stale` mark. So an old hand-typed list judged empty counts as a whole read in morning-reads.json already today, and its quiet districts count as open on the boards from Jan 4. No visitor sees the boards. The docs do not say it is on purpose for that file. Worth a look before the boards are believed.

## What was practiced and held

**The chances**
- The whole chain C, N, H, S1, S2 through Wed Jan 6, each step with its own code and the files of the one before: 19 processes, 428 files, no dark pass, no error.
- In every file the reasons add up to the chance, and a "was" number is always an earlier, different one.
- C to N and N to H move no chance. H to S1 moves some by -4 to +7 points. S1 to S2 moves Ohio advisories by +1 to +24, North Dakota advisories by -20 to -30 and North Dakota warnings by -4 to +2. The first file after a hand-over does not say "up from"; the docs say that is on purpose, and the base in the file says where the number starts.
- Cold days: Monday counts as a first day after the break. Tuesday falls only once Monday is known to have had school.
- The day after a closing, a closing taken back, and the limit of 6 closings a winter.
- The frozen Monday: on time at 01:07Z and equal to the public chances. With a hand-over at that moment 4 minutes late, with the feed down 30 minutes late, both right.
- The learn step on Tuesday and Wednesday, and the fair board.
- At the S2 hand-over: feed down or stale, host refusing reads or writes, forecast down, an upload whose answer is lost, lost state. The old file stays, and no false word appears.
- The way back S2 to C and forward again, and two loops writing in turn.

**What a visitor sees**
- About 6,000 page views on S2, C and OLD code, phone and desktop, viewers from Eastern to Guam time: no wrong sum, no wrong day word, no two sentences that contradict each other.
- A tab open over all hand-overs, and a tab opened on Saturday and looked at on Monday morning, say what a fresh page says.
- Each file failing alone shows no false line. Share cards, "how easily a school closes", the How page, the school and district pages.
- The older site reads the newest files, and the newest site the older ones, but for A2-1.

**The closings**
- 24 kinds of December leftovers: none lit a school falsely. About 90 dates without a year around New Year: the right year or dark. "Reopens January 4" never lit January 4.
- "Closed Monday and Tuesday", late start to closing and back, a closing taken back, a list empty for 10 minutes, error answers, old copies.
- Hand-overs in the night with the state carried: no light lost or added. Two readers at once: the file was never wrong.
- Four time zones and Arizona. 24,381 school views from the files, with the page code of S2, C and OLD: all as expected.

**What follows from a closing**
- 149 made-up weeks of storm and chance posts: no wrong day or count, no failed run. The first chance post is on the evening of Jan 5, for Wed Jan 6.
- Notices: each sent once, on the right local day, also over a hand-over.
- The status page with late jobs over the year change and the hand-overs.
- The plan for the first morning videos: Monday, Jan 4 can be planned from Mon 6:30 PM ET to Tue noon ET, posting at 7:15 AM local.
- Schedules: none is doubled or skipped from Jan 2 to 6.

## Numbers

| The big day | |
|---|---|
| Closings pass, 6,000 schools, 900 lists, without reading the lists | median 1.85 s, 95% under 2.66 s, longest 3.39 s |
| closings.json at its largest | 86 KB, 2.4 KB zipped (limit 400 KB). The made-up schools sit side by side, so a real storm packs less well. |
| The reader's private state after that night | 14.6 MB, 0.79 MB packed; memory 777 MB |
| Chances pass on S2, 6,744 of 18,227 districts in the storm | first 107 s, later 31 to 40 s; memory 1.63 GB |
| Chances file on S2 | 14.43 MB, 918 KB zipped (limits 16.5 MB and 1.5 MB) |
| The same on C | first 89 s, later 28 to 37 s; 14.44 MB, 917 KB zipped |
| The frozen day | 1.11 MB (limit 1.31 MB) |

## Checks that were run

On the branch as it is pushed (4f3f22b):
- GitHub's checks on that push: every job passed, among them all five e2e parts, perf, the storm drill, api and social. The jobs `build` and `deploy` skipped themselves, as they do on a side branch. One push was made, no job was run again.
- Here: all pipeline tests (33,038 passed, 600 skipped), the timing tests (53 passed), coverage 96% and over its limit, ruff, mypy.
- 6072896 alone picks clean on C, N, H and S1, and its two test files pass on each (656 tests).
- db62176 alone picks clean on C, N, H and S1. Its web tests were run on each before it got its last commit id; its content did not change.
- 4f3f22b picks clean on N, H and S1.

Before the last change to merge.py, the cold reader ran the web checks, the build, the site tests (5,540 passed), the school page tests in a desktop browser and both storm drills here, all green.

Not run: whole test suites on C, N, H or S1 with one commit picked. Why 600 tests skip themselves was not looked into.

## What was not tried

- The real hosts, their caches and GitHub's job queue; the real weather readers; pass times with real list reads.
- The iPhone app with the new files (no Swift here), Firefox and Safari.
- The site's service worker, but for the one tab of A2-1.
- `live once`, `live run`, `live rehearse` and `live soak` from the shell: only through their tests, with the clock moved.
- The leaderboard, the lead-time board and the trial's chances in the made-up week.
- Drawing the real post cards and videos: the posts got stand-in pictures.
- Chance and evening notices over the week. The closings card of a storm with 20,000 rows.
- A build of all 136,000 pages with a storm, for its time and the size of its record.
- The page of a far western school open over 7:30 AM Pacific; fresh pages at those times were read.
- West Virginia and New Mexico, whose outcomes are sealed: no list and no outcome of theirs was used.
