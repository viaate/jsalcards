**READY, commit `e977398` on `side/private-schools` (merges cleanly into the main branch as of December 29, 2026). Land it after January 5, 2027, only while the map is empty.**

# Private high schools missing from the map

The map gains 153 private schools with a grade from 9 to 12 (86,468 students in their last federal survey). They are entries SN000117 to SN000269 in `pipeline/config/directory-supplement.yaml`; the only other file changed is one test (section 6). The directory goes from 118,211 to 118,364 schools. The lead's own choices are at the end.

## 1. How many are missing

Compared with the federal private school surveys of 2021-22, 2019-20 and 2017-18 (48 states and DC, schools with a grade 9-12), matched by survey id, then name and place, then address:

- 7,511 of the earlier ids are still current, 549 more are on the map under a new id, 34 were already in the supplement, 73 were doubles between rounds.
- **2,965 are not on the map.** Last seen: 1,198 in 2021-22, 832 in 2019-20, 935 in 2017-18. Many of these have closed, are online only, or are weekend schools; I did not sort all of them.
- By size: 332 with 500 students or more, 223 with 300-499, 365 with 150-299, 768 with 50-149, 1,277 under 50.
- Elementary schools (top grade 1 to 8), counted only: 3,618.

**Independent check, three snowy states.** Catholic high schools on the lists of the dioceses of Cleveland and Columbus (Ohio), Detroit (Michigan), and Milwaukee and La Crosse (Wisconsin). After this change every school on those lists is on the map except two: St. Edward (Lakewood, OH) and Pacelli Catholic High School (Stevens Point, WI). Both were in an earlier survey. The only school on those lists that no survey id is known for is Gabriel Richard Catholic High (Riverview, MI), already an older entry. So the earlier surveys missed one school at most. That says nothing about independent, Christian or Jewish schools: I tried no athletic association and no list of those.

| State | Missing | 500+ | 300-499 | 150-299 | 50-149 | under 50 | Added |
|---|---|---|---|---|---|---|---|
| OH | 73 | 22 | 7 | 15 | 11 | 18 | 21 |
| MI | 53 | 4 | 3 | 12 | 16 | 18 | 10 |
| PA | 199 | 15 | 14 | 13 | 43 | 114 | 9 |
| NY | 169 | 32 | 20 | 29 | 41 | 47 | 17 |
| IL | 82 | 8 | 3 | 7 | 27 | 37 | 9 |
| IN | 36 | 5 | 3 | 5 | 8 | 15 | 4 |
| WI | 40 | 6 | 1 | 7 | 9 | 17 | 6 |
| MN | 44 | 6 | 7 | 7 | 6 | 18 | 5 |
| MA | 56 | 2 | 9 | 10 | 13 | 22 | 2 |
| CT | 48 | 4 | 4 | 5 | 19 | 16 | 2 |
| NJ | 90 | 13 | 11 | 10 | 31 | 25 | 9 |
| MO | 48 | 4 | 4 | 5 | 13 | 22 | 3 |
| IA | 11 | 1 | 1 | 4 | 3 | 2 | 2 |
| MD | 71 | 7 | 2 | 14 | 18 | 30 | 5 |
| VA | 82 | 8 | 2 | 11 | 22 | 39 | 5 |
| KY | 34 | 2 | 3 | 5 | 12 | 12 | 2 |
| AL | 61 | 8 | 6 | 11 | 12 | 24 | 0 |
| AR | 19 | 2 | 0 | 1 | 5 | 11 | 1 |
| AZ | 44 | 3 | 1 | 7 | 16 | 17 | 0 |
| CA | 377 | 43 | 23 | 32 | 102 | 177 | 0 |
| CO | 35 | 5 | 2 | 2 | 7 | 19 | 3 |
| DC | 11 | 4 | 1 | 0 | 3 | 3 | 2 |
| DE | 11 | 3 | 1 | 2 | 2 | 3 | 3 |
| FL | 329 | 20 | 23 | 38 | 104 | 144 | 0 |
| GA | 129 | 13 | 7 | 17 | 42 | 50 | 0 |
| ID | 20 | 1 | 1 | 3 | 3 | 12 | 0 |
| KS | 12 | 2 | 0 | 3 | 4 | 3 | 2 |
| LA | 46 | 10 | 7 | 7 | 10 | 12 | 0 |
| ME | 28 | 4 | 0 | 1 | 9 | 14 | 1 |
| MS | 33 | 3 | 5 | 9 | 10 | 6 | 0 |
| MT | 7 | 0 | 0 | 3 | 0 | 4 | 1 |
| NC | 99 | 6 | 9 | 14 | 13 | 57 | 5 |
| ND | 5 | 0 | 0 | 1 | 1 | 3 | 0 |
| NE | 8 | 2 | 1 | 1 | 1 | 3 | 1 |
| NH | 17 | 1 | 1 | 2 | 3 | 10 | 1 |
| NM | 14 | 1 | 2 | 1 | 3 | 7 | 1 |
| NV | 14 | 2 | 1 | 0 | 3 | 8 | 0 |
| OK | 27 | 4 | 2 | 5 | 7 | 9 | 5 |
| OR | 49 | 4 | 3 | 7 | 12 | 23 | 3 |
| RI | 13 | 0 | 0 | 1 | 3 | 9 | 0 |
| SC | 41 | 5 | 5 | 4 | 10 | 17 | 0 |
| SD | 6 | 1 | 0 | 1 | 2 | 2 | 0 |
| TN | 107 | 15 | 8 | 10 | 16 | 58 | 5 |
| TX | 143 | 23 | 13 | 13 | 44 | 50 | 0 |
| UT | 24 | 2 | 0 | 1 | 6 | 15 | 0 |
| VT | 19 | 1 | 2 | 1 | 3 | 12 | 1 |
| WA | 54 | 5 | 4 | 3 | 15 | 27 | 4 |
| WV | 23 | 0 | 1 | 5 | 3 | 14 | 3 |
| WY | 4 | 0 | 0 | 0 | 2 | 2 | 0 |
| **All** | 2965 | 332 | 223 | 365 | 768 | 1277 | 153 |

## 2. What was added

OH 21, MI 10, PA 9, NY 17, IL 9, IN 4, WI 6, MN 5, MA 2, CT 2, NJ 9, MO 3, IA 2, MD 5, VA 5, KY 2, AR 1, CO 3, DC 2, DE 3, KS 2, ME 1, MT 1, NC 5, NE 1, NH 1, NM 1, OK 5, OR 3, TN 5, VT 1, WA 4, WV 3.

68 of them have 500 students or more, 39 have 300-499, 45 have 150-299, one is smaller. In the 16 snowy states every missing school of 150 or more was looked at, except those I took from their names or from memory to be closed, online or not a day school; these are marked "not looked at" in the list. No school in CA, TX, FL, GA, AL, LA, MS, SC or AZ was looked at. I stopped there: the proofs in the snowy states had run dry.

Every entry has its address read on the school's own site (144) or its diocese's list (9) on December 29, 2026, and a point from the Census geocoder.

Weaker proofs, all inside the file's rules:

- **Eight entries have no current page for their grades** and keep the survey's, with a comment: Saint Ignatius, St. Vincent-St. Mary, Elyria Catholic, Bishop Noll, Camden Catholic, Holy Spirit, Gonzaga, Westside Christian.
- For a number of four-year high schools the page says "8th graders applying" or "incoming freshmen", not "grades 9-12".
- The pin is one campus where a school has several, the one with the high school: Trevor Day and Ethical Culture Fieldston (NY), University School and Cincinnati Christian (OH), and others. The file puts the whole grade span at the one pin.
- Bishop McGuinness (NC) is on "NC Hwy 66 S"; the geocoder writes "State Hwy 66".

**All 153 addresses must be matched again after August 1, 2027**, or the build drops the entries as `address_stale`. That is the file's rule for every entry.

## 3. Checking myself

- **First random tenth (15), proven again from scratch by an agent that was told only name and town:** 15 of 15 addresses, points and counties the same; 14 of 15 grade spans the same. Kennedy Catholic (Somers, NY) also runs grades 6-8.
- That is more than one in fifty, so I looked at all of them again: every address page fetched afresh, every address geocoded afresh (no point moved), and the pages of every entry not listed from pre-K read again for lower grades. This corrected two more lowest grades (Cincinnati Christian and Legacy Christian start at pre-K) and one street name (Christ Preparatory is on W 87th St Pkwy; same point). Three schools' sites answered 429 the second time (Al-Amal, Arundel, Christ Preparatory) and were left alone; their pages from the same day are the proof.
- It also showed that a first trial batch had never been merged: University School and Cuyahoga Valley Christian Academy were added, St. Edward left out (below).
- **Second random 15, other schools, same blind method:** 15 of 15 the same in address, point and grades. For Arundel and Christ Preparatory the second look could confirm the lowest grade only from a commercial directory.
- Four late additions (Notre Dame WV, Flint Hills KS, Delaware Valley Classical DE, Augustine OK) were proven once, not twice.

## 4. What happens after the push

I read the documents and measured the directory; I did not run a landing.

**What changes in the directory.** All 118,211 current schools stay, with every field the same. Only 56 of them change position (ids starting with X, Y and Z sort after SN). Districts are unchanged. The files are 2.0 KB (`points.bin`) and 6.0 KB (`meta.json`) larger. But any change gives a new date and digest, so everything that goes by position is made again.

**Minute by minute.**

1. The push starts the preview. It builds and deploys the new directory within about 5 to 10 minutes.
2. Within 60 seconds of the deploy, the running closings reader sees another directory. It **blanks the public closings and timelines**, refuses its passes (`edition`), sets the alert and stops, so its successor can start on the new code. If the new reader is started first, it waits instead ("code ahead of the deploy") and blanks nothing.
3. The successor builds the new directory and reads the lists. The hand-over record is refused once (`carry: none (key)`): **the directory's digest is part of `derived_version`, so the reader's version changes** although its code does not. Every stored reading is derived again. Closings come back source by source: at once for a list whose last read was good, else at its own turn, every 30 minutes in calm hours.
4. A closing already off its list at that moment is gone for the day, and a delay whose words changed can come back as "Closed", with a notification. This is why the map must be empty.
5. GitHub Pages keeps old files for up to 10 minutes. A page whose map and closings are of different directories shows no closings, never wrong ones.
6. The chance file is dark until a prediction pass has read the new directory, up to about an hour. The stored edition is asked for every 60 seconds.
7. Past days are published again from the change log. Season counts are carried by school id and lose nothing. The list-proof record cannot use a day whose timeline is in the old positions, so the landing day itself does not count as proof.
8. School pages, name lists, search index and sitemaps are made with the same deploy.

**What must be true before it**

- The public closings file holds no closing or delay for today or tomorrow, and none is coming (no watch or warning in force or expected for the next school morning). A holiday or a Saturday morning is best.
- No admin status is up.
- No other change that moves `derived_version` is waiting; if one is, land both together, so the version moves once.
- The deployed edition is still digest `98638364…` with 118,211 schools.
- Nobody lands it between 18:00 and 23:00 or 04:00 and 09:00 Eastern.

**Saved schools stay right.** The browser, the account and the iPhone app keep schools by their id, not by position; the server accepts the new ids (eight letters or digits). The app holds a posted day through the change and drops the older file only when it has the new record (`DirectoryChangeTests`). A new school can be found and saved as soon as the new search index is served; an old open page needs a reload.

**Size.** A full build with this directory (no closings and no chances in the pages, because the live files are of the old directory) is 716.7 MB and 171,884 files; the 153 new school pages are 0.5 MB of it. With a day's texts in the pages the whole landing adds about 1 MB to the 829 MB of today: far below the 950 MB guard. The sitemaps stay five.

**Heights.** The table of school heights (`config/elevation.yaml`) lacks the 153. Until it is rebuilt, an alert "above 2,000 feet" reaches them as if it had no height limit. Nothing fails. Rebuilding means running the elevation workflow and pinning its result: a second, separate landing.

**The way back.** Reverting the commit is again a new directory: the same blanking, the same new version, the same conditions; so only on a calm day. A single wrong school is taken out by deleting its entry and putting its id under `retired_ids` (never reuse it), which is also a new directory. In a storm, leave the directory alone. A school somebody saved that then goes away is passed over by the app and not forgotten.

## 5. Would the new schools get closings?

Yes, from any list that names them; no list has to be added. The matcher was run on **made-up schools and rows only**:

| Made-up row | before | after |
|---|---|---|
| Marlowe Catholic High School | nothing | MARLOWE CATHOLIC HIGH SCHOOL |
| Marlowe Catholic HS | nothing | MARLOWE CATHOLIC HIGH SCHOOL |
| Marlowe Catholic | nothing | MARLOWE CATHOLIC HIGH SCHOOL |
| St. Oswin High School | nothing | ST OSWIN HIGH SCHOOL |
| St. Oswin | ST OSWIN SCHOOL | nothing (two schools fit) |
| St. Oswin School | ST OSWIN SCHOOL | nothing (two schools fit) |
| Ashfield Christian Academy | nothing | ASHFIELD CHRISTIAN ACADEMY |
| Ashfield Christian | nothing | nothing |
| Ashfield Catholic Schools | nothing | nothing |
| Ashfield City Schools | Ashfield City | Ashfield City |
| Ashfield High School | Ashfield High School | Ashfield High School |
| Ashfield | Ashfield City | Ashfield City |
| Brackwell Local Schools | Brackwell Local | Brackwell Local |

The two "St. Oswin" rows are the price: where a grade school and a new high school share a name, a list that gives the bare name now lights neither. To size it, each new school's own directory name was put through the real matcher, inside its county: 151 of 153 find the right school by their full name (none did before), 122 by a short form, 29 short forms light nothing, 2 mean another school (4 did before). Of 713 names of existing neighbours tried, 2 bare short forms become ambiguous (St. Viator in Illinois, Jackson Christian in Michigan); no full name changes. "Cranbrook Schools" and "Southwest Covenant Schools" do not find their school by that plural name; an alias would be needed once a list is seen to write it so.

## 6. Tests

- **GitHub's checks on `e977398`: all passed** (pipeline, web, browser, timing, social, API, storm drill). One push without [skip ci] was used. That runner builds no directory, so the tests that read the real one ran only here.
- **Whole pipeline suite** (without the two timing groups `_perf` and `_speed`): 33,215 passed, 53 skipped, 3 failed. The 3 fail **without my entries too**: they read a locally built directory, so GitHub skips them, and expected a school name that an older entry (SN000075) had changed. I corrected that expectation in `tests/match/test_match_real_parishes.py` without loosening it; its 12 cases pass now.
- That run began while I was still adding entries, so on the final file I ran `tests/directory` and `tests/match` again: 4,225 tests, all pass with the corrected expectation (the 3 above had loaded the old copy; the corrected file passes 191 of 191).
- **Web unit tests** (all, on the final directory staged): 5,484 passed, 11 skipped, 1 failed: `school-tiles.test.ts`, "name Wrenwood Hill as the page does". It looks for a made-up school (A1900000) in the real map tiles, so it can never pass where tiles have been built; GitHub skips it there. Not mine, not touched.
- **Site build** with the new directory: passes, and Saint Ignatius has its page.
- Not run: the browser tests against the new directory, and the iPhone app's tests.

## 7. For the lead to decide or do

1. **Numbers in texts that become old** (118,211 is now 118,364). I left them, because one belongs to another site and others to queued posts: `web/src/copy-get.ts:61` and `:125` with `web/tests/get-page.test.ts`; `social/facts.md`, `social/facts-at-launch.md`, `social/queue/0009.json`, `0043.json`. The map's own About page counts by itself.
2. **Six older entries go stale by themselves** and would each change the directory on their day: SN000098 and SN000099 on January 27, SN000042 on January 28, SN000002, SN000029 and SN000032 on February 24, 2027. A directory change on a January school morning is what this landing tries to avoid. Check those six again and put them in the same landing.
3. **St. Edward (895 students)** fails only because the geocoder answers "13500 Detroit Rd" where the school writes "Detroit Ave", about 110 m from the survey's own point. The rule says an exact match, so it is out. If you accept it by hand, the point is 41.48506, -81.78381.
4. **Three schools the build itself drops:** Notre Dame-Cathedral Latin (OH), Pacelli High (WI) and Bay Ridge Prep (NY). Another school with a like name is within 1 km (for the first two, their own grade school), and the build takes that for the same school. Letting `distinct_from` overrule that check would admit them; that is a change of code, so I did not make it.

## 8. Not checked

- No landing was tried; the hours after it are from the documents.
- Schools under 150 students: not looked at, 2,040 of them.
- Of the 920 with 150 or more, 470 were not looked at, most of them in the South and California.
- 118 schools whose own site refuses automated readers may well be open; a person with a browser could prove them. They include some of the largest: St. Xavier (OH), Detroit Country Day (MI), Germantown Academy (PA).
- Whether any real list names the new schools: not looked up.
- The full list of what stays out, with one reason each: `LEFT-OUT.csv` (2,812 schools).
