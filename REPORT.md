READY: take 4dde536e72f8acbbc12a81a75b97f6a839d6100a (branch side/next-three-names), one commit on top of 04ad4701bbac1e087aa867fd1b5690399824df24.

# Closings that a new school of the same name had sent to review

About two in three of the lost matches are back, and nothing that was right moved. What still waits has both schools in the list's area, is on a list that is switched off, or is too bare to be sure of.

## Why the matcher did not decide this itself
A list's area is its counties. The matcher also looks at counties up to about 80 km past them, because lists do name schools there (a New Hampshire list whose counties are Boston's). A school of the same name there sends the closing to review. Distance between two schools decides only when a list has a point on the map, and the live reader gives none. All the rivals here lie 4 to 73 km past the edge, so the rule did what it was built for. I did not loosen it by distance: its own reason, the New Hampshire case, looks just the same.

## What I changed
1. **One small rule** (`match/matcher.py`). When a listing is a public school's full name in the area, level and all ("Baldwin Middle School"), a private school past the edge whose name says no level and which teaches far more grades ("The Baldwin School", K-12) no longer holds it back. Everything else still does: any school in the area, a public K-12 school, or one whose name or grades are of that level.
2. **36 pins on 10 lists** (`aliases.yaml`), made by a script from the areas and each one read:
   - "Notre Dame High School" on 4 St. Louis, 3 Charleston-Huntington and 1 Elmira list.
   - "Indiana Christian Academy" on 2 Indianapolis lists.
   - In each, the area holds one school of the name. The other is 147 to 237 km from it, in a market with its own lists. A test checks this wherever the directory is built.
   - The file said every pin comes from a listing seen on that list. These do not (the forms are the usual ones), so the file's text now says so.

## Numbers (list × way to write the name)
I used more ways to write a name than the first reader, so I count 508, not 293. They were 21 schools on 66 lists; 16 schools on 42 lists are left.

| | Before | After |
|---|---|---|
| Right matches lost to review | 508 | 179 |
| of these, on lists that are switched on | 378 | 93 |
| Wrong matches that stop | 94 | 78 |
| Right matches of new schools gained | 18,637 | 18,665 |

- "Wrong matches that stop" fell by 16 because of the pins: "Notre Dame High School" on those lists always means the school in the area, even if a list meant the far one.
- 18 readings go from one record to another, before and after my change: "Columbia Independent, Columbia" now names the new school of that name, which is right.

**Proof of my change alone** (new directory, all 1,021 lists, every school in each area, 1,665,781 readings): lost 0, moved 0, gained 1,389.
- 1,061 name the right school. The rule also helps 74 other schools besides the two Baldwins, for example Woodlawn Middle.
- 328 are forms I made up for the far private school ("The Baldwin Middle School" for the K-12 school). They now light the school in the area that bears that name. I have not seen a list write them. They are the price of the rule.

## What still waits, and why (179)
- **86: lists that are switched off,** so nothing is shown from them today. 60 have no counties; in 26 both schools are in the area.
- **77: both schools are in the list's area:** St. Viator (18), Montini (6), Holy Name (8), Jackson Christian (20), St. Luke (12), Calvary Christian (10), Holy Spirit (3). No rule can tell them apart. A list that adds the town is matched.
- **12: Al-Noor Academy on the Boston lists.** The new one is 4 km past the edge and 8 km from the other. Either can be meant.
- **4: the bare "Notre Dame" on the St. Louis lists.** It may be a parish or another school, so I did not pin it.

## Point 3, the made-up "<K-8 school> School HS"
Not the same cause, so not changed. "Holy Spirit School HS" says high school, which rules out the K-8 school; the new high school is then the only one that fits. In the two I looked at closely, that is the fair reading.

## The live reader's version
The matcher's part changes (f6-121bd604bea03121 to f6-48a27d30dde47288); the status reader's and the live code's parts stay. The new directory already makes the reader read everything again, so landing this in the same push adds nothing. **Nothing else is needed: land it with the 153 schools on an empty map.** Landed later on its own, it empties the stored readings once more, so then wait for an hour with no closing up or coming.

## What was run
- Suites match, live, directory, listed and replays: 12,544 passed, 12 skipped, with the real directory built. After that run I changed two lines in one test (for mypy) and ran the match files I changed again: 189 passed.
- ruff, format and mypy --strict fine; 6 match timing tests passed. The new tests for the rule and the pin count fail on the old code.
- GitHub on this commit: every check passed (deploy and build are skipped on a side branch).

## Not checked
- No real closings list was read, so I do not know how often these names are posted.
- The other pipeline suites and the web and api suites were not run here, only on GitHub.
- The proof uses usual ways to write a name, not every possible one.
- Seen on the way, not changed: Notre Dame in Portsmouth, Ohio is in the directory twice (01060182 and A1903466, two addresses). The pin lights A1903466, the one that lit before.

## Take it back alone
Revert this one commit. The rule and the pins can also go apart: the method `_without_wider_strays` with its call and tests, or the 36 pins with their test. If the 153 schools are taken back, this commit can stay on the map: every pinned school is in the old directory too. Only the pin test, where a directory is built, would then miss the four new namesakes. Taking anything back changes the version again, so do that on an empty map too.
