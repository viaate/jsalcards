# The Lock Screen widgets and the live card: report

**Done.** Both widgets are real, in one app with the live card. All checks passed on `522aeda`.

- Branch: `side/app-widgets`, head `c4eba94a0d4e64962949c8fc220493cb99e530c9`.
- The head differs from `522aeda` in three things: README lines, one comment re-wrapped, and the proof files taken out. It
  is marked [skip ci], so **GitHub has not run the head itself**. On it I ran check-ios (clean) and the pipeline's workflow
  tests (93 passed).
- It starts from `side/app-next` e0dd61f with `side/livecard` merged in. Three pushes with checks were used of six.

## Runs on `522aeda`, all green

| Run | What |
|---|---|
| 51776119574 | CI |
| 51776119612 | iOS core |
| 51776119671 | iOS app: app, ui, map, duo, app on Xcode 27 |
| 51776119606 | the proof: lock (job 160064544688), card (160064544873), store (160064544908) |

Before that push, on this Linux machine and with the same code: 798 core tests in both zones, check-ios, sync-fixtures,
gen-golden in both zones, map-check, store-dry (61 runs), the site's config tests, check-copy. All passed.

## The pictures

They are artifacts of run 51776119606 and are **deleted after 7 days**. Made-up schools only.

- **Lock Screen: 17846820673.** Ten steps, each lit and dimmed: no school picked, 41%, old data, closed today (light and
  dark), delayed, 97% with a long name at the largest text, closed tomorrow, a Saturday, no school again. Also the picker,
  the editor, and the app after a tap.
- **Live card: 17847103541.** **Store trial: 17845868202** (text only).

They come from the real widgets on a simulator's own Lock Screen (iPhone 17 Pro, iOS 26.5), reading files from a server on
that Mac. I looked at all ten steps of the last run, lit and dimmed, and compared them with the chosen looks. The picker, the
editor and the tapped app, and the live card's own pictures, I looked at from the run before (51765093205, on
`4003261`); the card's code has not changed since.

The pictures led to two repairs:
- A late start said "today" twice and had lost its clock sign. It now reads "Delayed start / Today, 10:00 AM", as chosen.
- iOS asked for new faces a dozen times within seconds as the phone was locked, and each time cost a reading. Now one reading
  answers for three seconds: 2 to 6 reads of the closings file in a step, where there were more than 20.

## Measured

| What | Size |
|---|---|
| Widgets' memory (`footprint`) | 12 to 20 MB, peak 21; the same with 6,000 closings. The limit is about 30 |
| Live card's memory | 24 to 25 MB; up to 62 MB with a chances file as large as the whole country's |
| The school's part of the chances, live | 35 to 38 KB, about 7 KB as sent |
| closings.json | 145 bytes on a quiet day; 48 KB with 6,000 made-up rows |
| The whole chances file (the widgets never read it) | 4.4 to 9 MB |

About 50 readings are asked for on a school day.

## New words a visitor sees

today, tomorrow, Nothing posted, No school, Most schools off, Next chance, No update, No data, Tap to open, Pick a school,
in Snowlight, Pick, percent, Less than, More than. In the picker: "Snow day" and "The chance of no school, and the closing
once it is posted." The live card's words are its own lane's.

## For the lead to decide

1. **Does the live card go into the build sent for review?** I would leave it out until two real iPhones have shown it. Take
   the one line `  - project-card.yml` out of `ios/project-widget.yml`; the scripts work either way.
2. **Who registers with Apple.** The Account Holder or an Admin makes the app group `group.com.snowlightmap.app` and the
   identifiers `com.snowlightmap.app` and `.widget` (both with App Groups and that group) and `.card` (with nothing). The
   steps are in the README, "To the App Store".
3. **The live card's memory.** It still reads the whole chances file. It could read the small parts, as the widgets do. Not done.

Also good to know: the widgets go by the two built-in addresses only, so moving the live files to a third needs a new app.

## Only real phones, or Apple, can show

- How often iOS really lets the widgets read, and their memory on a phone.
- The true Always-On screen, and tinted Lock Screens.
- Whether a free Apple Account signs the app group. `phone.sh` tries it, and installs the app without the extensions if not.
- Whether the live card draws itself in a bubble on a real iPhone. In the simulator the test's **tap on a live card did not
  open the app**, as before this work, so that tap is unproven.
- Whether Apple takes the upload. The export trial, with a made-up team and no account, failed as it must: Xcode asked for
  the certificate and three profiles, and did not refuse the archive itself. Nothing was sent.

## How to join

Tried with `git merge-tree`. `side/app-next` (e0dd61f) joins with no conflict.

**`side/app-polish` (ccb4908), four conflicts:**
- `ios-app.yml`: header comment lines. Keep both.
- `RootView.swift`: `opensLink` and `asksPick` stand side by side. Keep both.
- `ios/README.md`: the test count, and step 2 of the registration. Keep this branch's step 2, and add its two sentences: the
  Account Holder invites the owner as Admin, and under an individual's membership the Account Holder does this.
- `test-count.txt`: count again.

**`side/callit5` (4b1fa9d), four conflicts:**
- `TourWordsTests.swift`: keep both `cold` and `callIt`, and both tests.
- `Shown.swift`: header comment.
- `ios/README.md`: the counts of tests, pictures and word files.
- `test-count.txt`: count again.

Run check-ios after each join: it says the right count.

The proof files (`proof/`, `widgets-proof.yml`) are not in the head. To run them again, take them from `522aeda`; the workflow
runs only on a push to `side/app-widgets`.
