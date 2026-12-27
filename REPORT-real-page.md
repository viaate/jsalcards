# Report: the page's parts in the iPhone app (branch side/real-page)

**The last commit needs one more full Mac run before it goes live.** Its head is `9b95948`. My two Mac runs are used up, and I repaired five things after the second one. No Mac has built, tapped or pictured those repairs.

- Branch: `side/real-page`, head `9b95948`, made from `side/real-shared` d5eeb16. It holds all of `side/real-shared` and `side/app-join` as of 5d99aaf.
- Picture sheet, private: https://claude.ai/artifact/6dadWYRsxkXqJdM4Vk73Qj (named "app-page")
- I could not send the lead a message: this session has no tool for it. This file is the only word.

## The Mac runs

| Run | Commit | Result |
| --- | --- | --- |
| 52006538168 | cacc21f | Did not compile. Repaired, and stopped by the second push. |
| 52017495461 | c3371c8 | `duo` and `app` on Xcode 27 green. `app` on Xcode 26, `ui` and `map` red. |

Why the second run was red, and what was done:

| Job | Cause | Now |
| --- | --- | --- |
| app, and one step of map | The widget and the Messages card are built with `Shown.swift` too, and could not find the share card's drawing | Repaired in 4e5d4f0: the page hands the drawing over |
| ui, My School's words | VoiceOver read "Share" twice, 12 tests | Repaired in 015749d |
| ui, taps | Ran out of its 15 minutes. The first fault made the map group be skipped, so this group had to start a simulator of its own, on a slow machine | No repair of its own. The 14 tests that ended all passed, the layers menu and `testAStartOfflineAfterNotNow` among them |
| ui, iPad | Ran out of its 15 minutes while the simulator was starting. **None of its tests ran** | Nothing known |
| map, colors | My new pictures had no named points | Added. I ran the same judge on Linux over that run's own new pictures, with only the part that loads a file replaced: 108 points, none wrong |

`testOneTapOpensTheShareSheet` is in the map group, so it has **never run**.

Looking at the pictures showed three more things, also repaired after the run:

- The home school's name ran under the round map buttons (Duo, iPad, and an iPhone with the saved schools open). It now ends before them and slides aside as the map moves.
- On the map of tomorrow's chances the chip beside that name still said "Closed", today's word. It now says the chance for tomorrow, or what is posted for tomorrow.
- The layers button's sign has three layers, as the page's has. Please look at it in the next run: the symbol's name is checked by no Linux test.

## The nine points

| Point | State |
| --- | --- |
| 1 No badge | Built, pictured |
| 2 Add a picture | Built, pictured with a made-up picture. The photo picker itself was never opened by a test |
| 3 Share card | Built, pictured beside the site's for three states and both shapes |
| 4 Wide Lock Screen widget | Built, held by Core tests. **No picture of it** |
| 5 Name over the home school | Built, pictured. The repairs above are not |
| 6 The count for every school | Built, pictured |
| 7 Open today | Built, pictured |
| 8 Layers button | Built as iOS's own menu, the calmer shape. The other shape is a drawing on the sheet |
| 9 Road signs, lakes, counties | Left out: the site's own map draws none of them, so there is no style to carry over and it is not small |

## Proven on 9b95948, on Linux

All 1,025 Core tests, `check-ios`, `sync-fixtures`, `export-style`, `gen-golden --check`, `store-dry`, `map-check` and `server-check`. The kit's files parse; they are compiled only on a Mac.

The website's own checks, the browser tests, pipeline and api were green on GitHub at cacc21f. Nothing outside `ios/` was changed by me since.

## Not run, or not proven

- Any Mac job on the head. The map group of UI tests, the iPad tests and the tap tests after `testTheMapBehindMySchoolOpensTheMapTab`, at any commit of mine.
- The copy lint on this machine (its packages are not installed here). GitHub ran it at cacc21f; words changed since are in `ios/` only.
- Pictures on a small iPhone. An open Duo is pictured only as its room drawn small on an iPhone.
- That Instagram and Snapchat take the Story shape: neither is on a simulator.
- One picture I cannot explain for certain: on Xcode 27, `dark-map` has no state lines. The light one there, the Duo's dark one and every dark one on Xcode 26 have them. My change does not touch those lines while roads are on. README tells of slow machines drawing a map late, and this one was slow. Please look at it in the next run.
- The pictures were compared by eye with the page's pictures. Those are not on the sheet, since they show a real school.

## What I chose

- The share sheet gets the Post shape, and the Story shape only for Instagram and Snapchat. The card is set in the iPhone's own letters, so a line can break elsewhere than on the site. With no card to draw, the link goes alone. "Send to a friend" in Call it is as it was.
- The layers choice is not kept between starts. Only the Map tab changes. The steps are 10, 30 and 60 percent.
- The name on the map takes no touch.
- A page led by a chance shows no card about the school year, as before.
- The wide widget says "Posted ..." when its chance is more than 90 minutes old. The Lock Screen widget shows no own picture. The Home Screen widget is unchanged.
- "Open today" can come a moment after the page, once `live/opens.json` is read. That file is the only new thing read; nothing new is sent.
- Small edits outside my list: `Settings/SavedSchools.swift` and `SchoolStore.swift`, for the picture's row and its removal. A sentence for saving a photo was added to the app's settings, and `check-ios` holds it.

## Questions

1. Settings still has the small house beside the home school's name; the map's and search's rows lost it with the badges. Should Settings lose it too?
2. Is the iPhone's own menu the right shape for the layers button? Both are on the sheet.

## How to take it back

Revert the merge of this branch: `git revert -m 1 <the merge commit>`. No server, database or setting was changed. A picture a person added stays as an unused file on their own phone.
