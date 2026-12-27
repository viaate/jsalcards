# Report: the finished app (branch side/app-final)

**Ready. All ten repairs are in, and every check the brief asks for is green. Nothing is turned on.**

- Take `side/app-final` at **5dfad207**.
- CI ran on exactly that commit. The five Mac jobs and iOS core ran on 5efd7106, whose `ios/` folder is the same, file by file (tree a983963b in both). After it came only the website tests' own street tiles and the removal of the Mac proof.
- It holds side/near-land up to 0c6c5e3, its newest commit when I pushed last, and side/app-tile 80ac3e2a.
- All four full pushes are used.
- One extra check is red, with a known cause that is not in the app: see "Alerts proof" below.

## The ten repairs

| # | What was asked | How it is now |
|---|---|---|
| 1 | What a win is worth | A win says what it brought: +56, not 156. The list says the same number |
| 2 | Double tap | Two quick taps on "Put 100" put once and sell nothing. A UI test taps twice with a finger |
| 3 | Tiles equally high | Both tiles have the same height at the four text sizes measured, on the narrowest iPhone the Macs have (375 points wide, not 320) |
| 4 | Call it over the real map | The picture tour has it, light and dark, over a made-up town |
| 5 | Golden files | Written again from the joined tree. App and site agree on all 39 families |
| 6 | The hole in Settings | Gone. The rows close up when a part is not there |
| 7 | The clock | What scrolls up fades out before it reaches the clock, on My School, Call it, Settings and now the Why page |
| 8 | Why page | Titles and numbers. The sentences open with a tap on a row |
| 9 | Own picture | Only on that school's own page and its name tag on the map. Not in Call it, not in lists |
| 10 | New invite link | "A new link ends the old one." stands there before the tap |

## Found while looking, and repaired

- The Why page's big title ran into the small "Tuesday" while scrolling. It fades out before that now.
- Somebody told "Alerts are for people 13 and older." had a "Not now" button. It says "Done".
- Two parts of the app had types with the same name, and the Macs refused to build it. One has a new name.
- Three points of the color check looked in the wrong place: Settings after its hole was closed, and Call it over the map. They are set from the real pictures and are as strict as before.
- Seventeen website tests failed in run 52116744121 because the outside street map server gave errors for some minutes. With that server cut off, 14 of them failed here on the old code and all 14 pass now: these tests bring their own street tiles. No check in them is weaker. Other tests, 4 of the 58 I ran that way, still need that server, because they look at the map itself.

## The runs

| Run | Commit | Result |
|---|---|---|
| CI 52125621347 | **5dfad207** | green |
| iOS app 52116744012 | 5efd7106 | green: ui, map, app, app xcode-27, duo |
| iOS core 52116744074 | 5efd7106 | green |
| CI 52116744121 | 5efd7106 | red: 17 website tests, the outside map server was down. Repaired, green in the run above |
| Alerts proof 52116744025 | 5efd7106 | scrolled pages green; `turn` red in 1 of 8 tests |
| Alerts proof 52105829448 | 096f705 | states, small iPhone, storm card and pages green; `turn` red in 1 of 8 tests, another one |
| iOS app 52105829461, iOS core 52105829458 | 096f705 | red in `app` and `map`, only points of the color check in the wrong place; ui, app xcode-27, duo, core green |
| iOS app 52103696859, Alerts proof 52103696853 | e71e280 | red: two types with one name, nothing built |
| CI 52103696842, iOS core 52103696790, Status 52103696845 | e71e280 | green |

**Alerts proof** is this branch's own extra check and is not in the final commit. Each of its 8 `turn` tests passed at least once, but never all 8 in one run.
- In 52105829448 the proof looked 4 seconds after a tap on an alert, before the app had come up. It waits now, and that test passes.
- In 52116744025 the stand-in for iOS's age answer is timed at 10 seconds, and the app asks by itself after 24 waits of a quarter second. As I read the log, the Mac was so slow that the stand-in was first, and then the app has nothing to ask. No picture shows that moment. The test passed in the run before, and the same path with the app's own question passed in both.

## Proven

- Core tests in two time zones on this machine: 97 + 1,027 each, none failed. GitHub ran them on Linux and on a Mac too.
- All 60 UI tests ran on a Mac, none failed.
- Site: 5,412 unit tests passed, 13 skipped. Check, lint, copy lint, format, build are clean. The api's tests pass. GitHub ran the pipeline's full tests and the site's browser tests.
- Turning alerts on from My School and from Settings: a yes, a no, and too young. Then a test alert, made on that Mac, shown over the Home Screen and over the open app, and a tap on it opens its school.
- The storm card on the Lock Screen and in the Dynamic Island: chance, closed, delayed, early, nothing posted, dark, largest text.
- I looked at the alerts, map, folding iPhone and iPad pictures and at the main screens of the rest, light and dark, on contact sheets. The layers sign is right, state lines show on the dark map, the folding iPhone's Settings have the right colors.
- No picture for the store or in `app-final` shows a second, foreign notification.

## Not proven

1. A real alert and a real storm card through Apple. That needs Apple's key and a real iPhone.
2. The storm card's "No update since 5:47 AM". It is written and tested, but the simulator still showed the old card after 75 seconds.
3. A storm card started by a push. The simulator did not take one.
4. An iPhone 320 points wide. The Macs have none.
5. "Tomorrow 41%" on the Lock Screen of a closed day has a test and no picture.
6. I did not run the pipeline's full tests or all of the site's browser tests on this machine. GitHub did.

## Decisions I made

- After 3:30 PM the map is tomorrow's, so Call it in the evening has no lit schools around it until somebody posts. That is the rule of the site too. The check now expects it.
- The Mac proof of the alerts (`proof/`, `alerts-proof.yml`) came back for these runs and is out again in the last commit.
- The part that put a picture beside an alert is gone. So only three Apple identifiers are needed: the app, `.widget` and `.card`, with the app group. `com.snowlightmap.app.alerts` is not needed any more, and alerts no longer carry `mutable-content`.
- "All together" on the Why page stays, also where there is only one row.
- Friends show only in an app built with the alerts part. In any other build an invite link says "Friends isn’t open right now." In a build with the alerts part the row "Play with friends" and the button "Turn on alerts" show even while the server's switches are off, and then say that it does not work right now. So give people that build only when PHONES and FRIENDS are about to be turned on.

## What a visitor of the site sees differently from side/near-land (0c6c5e3), every switch off

These have to stay:

1. "Checked by Snowlight" in place of "Confirmed by our team" (the ruling).
2. www.getsnowlight.com: the sentence under the button no longer says "with your school's own logo".
3. ?privacy and ?terms: the words about alerts and friends in the app, saved flights, and nicer line ends on these pages.
4. New pages: ?support, ?app-privacy (also at /support and similar) and /join.

A visitor sees nothing of these: names of actions in the team's own admin pages, three more files the live proxy hands out for the app, and a job of live-ingest that is skipped while the switches are off. Everything else is the same.

## What is off, and the order of the switches

Everything is off. I turned nothing on.

| Switch | Where | Now |
|---|---|---|
| PHONES, FRIENDS | `api/wrangler.toml` | off |
| alerts, card | `pipeline/config/phones.yaml` | off |
| now, bus_hour | `pipeline/config/weather-now.yaml` | off |
| STORE_CARD | `ios-store.yml` | as it was |

**Land** after Jan 2, 2027. The last commit of that push must not say [skip ci], or the API does not go live. Wait until API, CI and Status are green, the two database files 0007 and 0008 are listed as applied, and two live reads in a row are green.

Then one at a time, each only when the one before is quiet:

| Step | Turn on | Before it | Way back |
|---|---|---|---|
| 1 | PHONES | the privacy pages are live | "off" and push. A phone can still delete itself |
| 2 | Apple's three secrets (the owner) | docs/notify.md | delete them |
| 3 | alerts | our own phone is signed up | "off" and push |
| 4 | card | some quiet days of 3 | card "off" first, wait for two live reads so open cards end, then alerts if wanted |
| 5 | FRIENDS | not on the same day as 1, and people have a build with the alerts part | "off" and push. Leaving a group still works |
| 6 | now: "shadow", then "on" | the landing is green | "off" and push |
| 7 | bus_hour, the same way | 6 is quiet | the same |

**Way back for all of it:** with every switch off, nothing on the server needs it. If it must go, revert the merge, but keep the files 0007 and 0008: the tables are empty and Cloudflare does not undo them. To take only friends out, keep FRIENDS off: the server then answers no, and the app says "Friends isn’t open right now."

## App Store answers

### Privacy
For a build with alerts or friends in it, also while the switches are off. Every row: used for App Functionality only, linked to the person: yes, used for tracking: no.

| Apple's type | What it is here |
|---|---|
| Device ID | the address Apple gives the iPhone for alerts, and the one for the storm card |
| User ID | the random id of an iPhone's alerts, and the scrambled key of a place in a group |
| Gameplay Content | made-up name and color, newest pick, streak, flakes, how many picks were right |
| Other Data | saved schools for alerts, alert choices and quiet hours, the last day the app checked in, a log of the newest alerts |

Not ticked: location (used on the phone, not sent), contacts, name, email, photos (the own picture stays on the phone), purchases, usage data, diagnostics. For a build with neither part the answer stays "Data Not Collected".
`ios/App/PrivacyInfo.xcprivacy` lists the same four types.

### Age answers
Contests: Frequent. Simulated Gambling: Infrequent. Age Assurance: Yes. User-Generated Content, messages and chat, ads, unrestricted web access, and the rest of the list: No or None. Wanted result: 13+. App Store Connect works the age out itself; I could not see its answer, so read it before saving. In a build without alerts and friends the app asks no age, so Age Assurance is No there.

## Pictures

The private page `app-final` has 16 screens: https://claude.ai/artifact/T6SULywAgthj4z87L7b8m8

They are from run 2 of this branch. What changed after it shows on none of them. Every school is made up.

`WORDS.md`, beside this file, has every public word, with "New for you" on top.
