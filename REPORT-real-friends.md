# Friends in Call it: report

**Friends work and are green on GitHub's Macs at bcfe512. The head, 8f1141b, has three small repairs of looks after that, which no Mac has
built yet.** Both Mac pushes are used, so the head was pushed with [skip ci]. Please let it run on a Mac before the join, or take bcfe512.

Pictures (private page, "app-friends"): https://claude.ai/artifact/8iDJWZdHjsM7t8cZ5HGVaf

## What is there

Branch `side/real-friends`, on `side/app-join` df3a0cd and `side/real-shared` d5eeb16.

- A group is made, joined by link, seen, looked at and left, against contract C7. Nothing is sent without a group.
- The part in Call it, the row in Settings, the three sheets, the link's way in, the letters round the school.
- With no server answer, offline, or in a build without the shared group, the game plays on alone.

## Runs

On bcfe512, all green:

- iOS app 52032680725: `ui`, `app` and `map` on iOS 26, `app` and `duo` on Xcode 27.
- iOS core 52032680693, CI 52032680691.
- Friends proof 52032680682: `server` and `pictures`.

After it, with no run: 6e64e05 (the three repairs) and 8f1141b (merge of `side/app-join` 5d99aaf, docs only).

## Proven, and how

- **The whole way against the server's own code** (`side/real-back` a714874, `wrangler dev` on that Mac), on two simulators: one makes a
  group, the other joins by the link, both pick, one looks, the server goes away and the rows stay, one leaves in Settings and one in the game.
  Rows in the tables of groups, members and bars: 0 0 0 before, 1 2 0 with two, 0 0 0 after both left.
- **By finger** (`CallItTapTests`): make a group and leave it, look at the others' picks, name a friend.
- **The contract's bodies**: core tests read copies of friends-golden; `server-check.sh` sends 17 calls.
- **Looks**: every picture on the page above was looked at: no group, before a look, looked (light and dark), after 9 PM, ten people, the
  sheets, the questions, Settings, the largest text. Nothing cut off.
- On Linux, on 8f1141b: core tests in two zones, check-ios, sync-fixtures, golden, store and map dry runs, copy lint: all pass.

## Not proven

- The three repairs in 6e64e05, seen in the proof's pictures and only parsed and type-checked against a stand-in for SwiftUI here:
  1. A held row was see-through: where iOS moved it over the next one, both could be read at once. It has the panel's color now. Not on the open
     Duo's glass, where there is no one color.
  2. With ten people the "10" pushed its row to the right. All rows keep the same room now.
  3. Friends in Settings stood too close under Appearance: 24 points now, not 13.
- The dark look of the page's foot, the held row, the questions and Settings. The proof's pictures named dark came out light; the proof is
  repaired in the same commit, not run. The tour's dark picture after a look is truly dark and right.
- Two real phones, a real network, the share sheet itself, a real mail for a report.

## What went wrong on the way

- First Mac run, 52005964199 on d2e45ea. The rows after a look did not say Closed or Open: the pictures' stand-in
  answered in the kept form, not the server's. The app was right. Repaired in `Tour/TourFriends.swift`.
- Three finger tests of friends failed. They expected commas where the labels have full stops, one tapped a button that lay
  under the question, one failed through the stand-in. Repaired.
- With ten people two letters lay behind the school's name and one touched the edge. New seats.
- `light-callit-friends-unpicked` was measured at the wrong place: a card stands over the tiles there. Point moved.
- `light-settings-dark-then-system` on iOS 26: the tab bar was half way from dark to light. Not a friends screen. The
  picture was taken 2 s after the switch, on a slow Mac. The tour now takes it until two in a row are the same, as it does
  for maps. A bar that stays gray still fails. This is a small change in the shared `ios/tools/tour.sh`.
- First two-phone proof, 52005964284: the Mac was too busy starting two simulators at once. Now one phone at a time.

## To know

- After "Make a group" there is one tap more for the share sheet.
- A new code made by one member ends the link another member sent, with no word to them.
- On evenings when flakes can go on, their card pushes friends below the fold.
- Once two sides show, the count ("3 of 4 picked Closed") takes the place of the school's name and chance over the map.
- `api/test/friends-golden.json` is not on this branch. The app's copies are compared with it by
  `ios/tools/sync-fixtures.mjs --check` only once `api/` is joined. Run it after the join.
- The site's privacy and support words match the screens: leaving in Settings or in the game, touch and hold a row to report.
- No picture of friends on the Duo.
- Scrolled up, the page runs under the clock at the top of the screen, and the two are hard to read there. That is the panel's own way on this
  page, not of friends; it shows more now that the page is longer.
- MapTapTests.testAStartOfflineAfterNotNow is left to `side/real-alerts`; it passed in run 52005964199.

## Questions for the owner

- All words in `Words/FriendsLines.swift` and the friends' entries in `AppWords.swift` are new and wait for a yes. One differs from the
  brief's sheet: "Your made-up name" (the longer one broke over two lines).

## Before the join

`proof/` and `.github/workflows/friends-proof.yml` are for this branch only. Leave both out.

## Taking it back

Revert the merge of this branch. The group's key is in the phone's keychain and a build without friends does not read it.
Groups made by then stay on the server until its own clean-up at the end of the school year; `FRIENDS="off"` there hides them at once,
and leaving still works.
