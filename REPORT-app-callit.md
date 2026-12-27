# The Call it page with almost no words

Branch `side/app-callit`, on `side/app-join`. Built as `callit/DESIGN.md` of `side/callit-brief` draws it. The game itself (rules, prices, limits,
hours, what decides a day) is not changed.

**Done, ready to check and merge.** Head `64e677b7`. It holds `side/app-join` up to `5d99aaf7`, which was its newest commit when this was written.
All five Mac jobs and the Linux core job are green on that head (run 52072193684; core run 52072193681).

The sheet of all states, light and dark, at double size, is the private artifact named **app-callit**. It also has the largest text
size and the closed iPhone Duo. All schools in it are made up.

**Look at this before merging:** the two app jobs run close to their 40-minute limit. On this run they took 34:50 (iOS 26) and 36:19 (iOS 27). On the run before they took
37:34 and 36:42. The 19 new pictures are about 2:15 of each. More pictures from other lanes may push them over. I did not change the
limit; `ios/README.md` says how close it is.

## Words on the page, before and after

Counted: the title and every shown word with a letter in it. Not counted: the picks' rows, the tab bar, numbers alone, what
only VoiceOver says, the callout on the map.

| State (`-tour.callit`) | Before | After |
|---|---|---|
| free | 44 | 12 |
| picked | 62 | 12 |
| chosen | 79 | 14 |
| on | 76 | 12 |
| sold | 65 | 14 |
| won | 36 | 9 |
| closed | 42 | 17 |
| waits | 26 | 15 |
| told | 71 | 15 |
| asks | 66 | 15 |
| first | 208 | 12 |
| used (new picture) | - | 15 |
| detail (new; the opened sentence comes on top) | - | 15 |
| back (new) | - | 15 |
| break (new) | - | 13 |
| the "?" sheet | - | 31 |
| All rules | - | 243 |

`TourWordsTests` holds every state's words exactly, and at 20 at most.

## Rare states, old and new

| When | Old | New |
|---|---|---|
| flakes paused | Flakes are paused until the next update comes in. | Flakes are paused until the next update |
| a closing was up | A closing was up for Tuesday, so flakes are locked. | A closing was up, so flakes are locked |
| flakes at another school | You already put flakes on another school for Tuesday. | Your flakes are on another school tonight |
| 12 evenings used | You've used your 12 evenings with flakes this school year. Picks stay free. | You used all 12 flake nights this year |
| no data | Snowlight can't reach its data right now. It tries again by itself. | Can't get the closings. Still trying. |
| sold | Sold for 123 flakes. Your pick still counts. | Sold for 123. Your pick still counts. |
| another school's pick asks | Your pick at another school is waiting for your answer. | Another school's pick needs your answer |
| waiting | Picks for Tuesday are locked. You'll know by Tuesday afternoon. | a lock, "You'll know by Tuesday afternoon" |
| waiting, late | Picks for Tuesday are locked. Still waiting for Tuesday's closings. | a lock, "Still waiting for Tuesday's closings" |
| no pick, after 9 PM | Picks for Tuesday are locked. Your next pick shows up here on ... | "Picks are locked" / "Come back ..." |
| no pick, day known | Your next pick shows up here on Sunday. | "No pick tonight" / "Come back Sunday" |
| no pick, day unknown | Your next pick shows up here the day before school. | "No pick yet" / "Come back the night before school" |

## Yours to decide

1. The list of picks is hidden while a pick can be made, as drawn. One line in `callItModel` (`offer == nil`) brings it back.
2. Once the chance has moved, the page shows "64% -> 79%" and no longer what the pick would win. VoiceOver still says it. Where it has not
   moved, "Win 156" stands in that place.
3. With Open picked, the arrow shows Open's own percent, as its tile does.
4. While the person is asked about a day and there is no other question, when to come back is not said until they answer.
5. "Called off" is the drawing's word for flakes given back. A child may read it as "school was called off".
6. "Was your school closed Monday?" does not say that a remote day counts too. VoiceOver and All rules do.
7. Not in the drawing: a share mark without words beside the question once a pick is made ("Send to a friend" before the day), a small
   chevron on the result card that shows it opens, a lock before the line once picks have closed.
8. I found no age line in the code, so nothing about one changed.
9. At the largest text size and on the closed Duo the school's name stands under the title, as the drawing's text says. The map's callout is
   in view there too, so the name shows twice. `isApart` in `CallItPage.content` is the one line to change.
10. Where no day is known the page says "No pick yet", not the drawing's "No pick tonight".
11. The friends' rows have their place in `CallItPage.swift`, under the tiles and over "Your picks", marked by a comment.

## For the merge

`side/app-mapmove` also changes `RootView.swift`, `TourCallIt.swift`, `pixels.swift`, `tour.sh`, `app-words.txt`, both test counts and
`ui-test.sh`: expect small conflicts there.

## Checked, and not checked

- Mac jobs on the head, run 52072193684, all green: app on iOS 26, app on iOS 27, map, UI tests (with all 8 Call it tap tests), Duo.
- The run before, on `160c26fd`: the same five green, and the site's checks too. The head differs from it by two small fixes for the
  largest text size and one line of docs; the site's checks did not run again on the head.
- `check-ios.mjs` and `sync-fixtures --check` are clean on the head.
- By hand here, on an earlier commit: the full core suite in the St. John's and Kiritimati time zones (971 tests each, no failure).
- Every Call it picture was looked at: light, dark, largest text, closed Duo, three iPad views. The first Mac pictures showed two flaws at the
  largest text size (the lines of "How it works" ran together, the "?" stayed tiny). Both are fixed, and seen fixed.
- Some pictures say 10 PM and others 9 PM. That is right: in those the made-up school is one time zone west of the phone, so 9 PM there
  is 10 PM here. The page did this before too. All rules says "on your school's clock".

Not pictured anywhere: the small iPhone and the open iPhone Duo with the new page. By the sums, the title's row needs about 290 of
the 335 points of a 375-point iPhone and breaks onto two lines on a narrower one. VoiceOver was not listened to: its words are held by
tests, which read them but do not hear them.
