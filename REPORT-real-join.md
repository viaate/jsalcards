# Report: everything in one app (branch side/real-join)

**Ready. Everything is joined and every GitHub check is green. Nothing is turned on.**

- Take `side/real-join` at **aaabad8a**.
- The checks ran on c9626d33. aaabad8a only adds the last commit of side/real-alerts to the history. Its files are exactly the same as those of c9626d33.
- Two of the three full pushes are used.
- One thing to do before alerts are turned on: look at the alerts screens of the joined app once ("Not proven", 1).

## What is in it

Made from `side/app-two` f731f17. Merged, with their histories, in this order. No lane has a commit that is not in it.

| Lane | Commit taken |
|---|---|
| side/leftovers | eadff9c |
| side/real-back (server, sender, weather files) | a714874 |
| side/real-words (invite page, privacy, support, terms) | e82d43f |
| side/real-page | 9b95948 |
| side/real-weather-app | 152ecec |
| side/real-friends | 8f1141b |
| side/real-alerts (the one age question: 94be2df, 8b4da45) | ae35953, its newest |

The live branch (d9de8c6 when this was joined) has no commit that is missing here.

## The runs

| Run | Commit | Result |
|---|---|---|
| iOS app 52082408411 | c9626d33 | green, all five jobs, the two that may fail too |
| CI 52082408456 | c9626d33 | green |
| iOS core 52082408356 | c9626d33 | green |
| iOS app 52059127966 (first full push) | 3306760c | red: `map` failed, `app` was cut at its time limit. All of it is repaired |
| CI 52059128134, iOS core 52059128281, Status 52059128016 | 3306760c | green |
| Alerts proof 52073891933 (that lane's own) | 67a70d3d | green, all four jobs |

What the first run showed: word files of four pictures that were behind the app, the Settings foot measured in the wrong place, a test photo that smeared its own colors, and the time limit.

## Your rulings

| Ruling | How it stands |
|---|---|
| Call it, few words | One question or one result, the numbers, one short line. The rest is behind the "?". Friends stand under the tiles: a name, a pick, a streak |
| Few words everywhere | Alerts, the age question, friends, weather, own picture and Settings have one short line at most. The whole of it is behind a "?" that looks the same everywhere (`Shell/MoreWords.swift`) |
| No badge | Only a picture the person added. The small house in Settings is gone |
| The name and the moved map | They worked together already: the name goes with its school, ends before the round buttons, and leaves the marker free |
| Why page | Says one temperature. When it already says how cold it will feel, the bus-hour line is not there. The card on My School keeps the bus hour, because nothing else on that page says it |
| Offline with nothing to show | "You're offline" alone |
| "Checked by Snowlight" | On the site, in the app, in the tests |
| One age question | One sheet, one kept answer (yes or no) for alerts and friends |
| Privacy | `PrivacyInfo.xcprivacy`, `ios/README.md`, ?privacy and ?app-privacy were read against the code. The site's policy now tells of saved flights, which it did not |

## Decisions I made, please look at them

1. **Friends show only in an app built with the alerts part** (`project-alerts.yml`, the form `store.sh` builds). Apple's own age answer is only in that form. In another build there is no word of friends, and an invite link says "Friends isn't open right now." So turn FRIENDS on only once people have such a build.
2. If iOS says late that a person is under 13, the open friends page closes and the group is left at once.
3. The proof files of alerts and friends (`proof/`, `alerts-proof.yml`, `friends-proof.yml`) are not in the join. They are in the history of their own branches.
4. A guard in `WholePathTests.testANightWithTheAppOpen` counted at least 5,000 steps. The joined app does more reads in one night, so the guard now counts them too. What the test asks for is the same.
5. The two offline maps, one that never read anything and one that once did, now read the same, so their two pictures are alike.
6. New test: the word file of every dark picture must equal its light one, and the three empty maps are held to the code. It found two wrong files that only a Mac would have shown.
7. A map draws one more time, a second after it first comes to rest. On the alerts branch one dark map stayed without its lower tiles, although the engine said it was done. That a frame was lost on the way to the screen is my reading, not proven. The extra frame costs nothing one could notice.
8. Where alerts are off in iPhone Settings, My School shows "Open Settings" as the first button, before "Not now". It stood under it.
9. "Your made-up name" broke in the middle of a word on the friends sheets. It is "Made-up name" now.
10. The time limits of the Macs' jobs are 60 minutes (`app`, `map`) and 77 (`ui`). A slow Mac needed all of the 40 for `app` with nothing wrong. No check is easier for it.
11. The tiny test photo of `picture-check.sh` has its edges on a JPEG's blocks. The old one smeared its own colors. The check is as strict as before.
12. In a group the map says "3 of 4 picked Closed" over the school in the place of its name.

## Good to know

- After "Make a group" it takes one more tap to open the share sheet.
- A new invite link ends the old one, and the app does not say so. The day a link ends is not shown either.
- On the Lock Screen, a closed day can now say "Tomorrow 41%" in the second line. No picture of that exists.
- Google's part of Flights is off and needs its own words in the privacy policy before it is turned on.
- ?terms, ?app-privacy and ?support say things about alerts and friends that are true with the switches off, too.
- The website's words for chances and flights that came with side/leftovers are not in WORDS.md: it holds the app, the privacy, terms, support and invite pages, and the store texts, as asked.

## Proven

- Core tests: 1,123 in St John's and 1,123 in Kiritimati time, none failed. The same on GitHub.
- On this machine: `check-ios`, `sync-fixtures`, `export-style`, `gen-golden --check`, `map-check`, `server-check`, `store-dry` and the parse of every screen.
- On GitHub: the site's, the api's and the pipeline's own checks.
- The app with widgets, live card and alerts builds on Xcode 26.6.
- I looked at every picture of the last run, light and dark: iPhone, iPad and Duo. No word is cut, the layers sign is right, state lines show on the dark map, and the Duo's Settings have the right colors.
- On the alerts branch: turning alerts on, the age question on a small iPhone too, every state, and the storm card from start to gone.

## Not proven

1. **The alerts screens of the joined app have no pictures.** They were taken on the alerts branch. After that the join changed three things in them: the "?" is the one that friends use, too, "Open Settings" is the first button on My School, and the small house in Settings is gone. All of it builds.
2. A real alert through Apple, and a real storm card through Apple. That needs Apple's key and a real iPhone.
3. The person's own picture beside a closed alert. A simulator cannot show it.
4. "Tomorrow 41%" on the Lock Screen of a closed day has a test and no picture.
5. The lost frame of the map (decision 7) did not come back, but its cause is a guess.
6. I did not run the pipeline's and the site's full tests on this machine. GitHub did.
7. The Status check did not start for c9626d33, because no file of it had changed.

## What is off, and how to turn it on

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

**Way back for all of it:** with every switch off, nothing on the server needs it. If it must go, revert the merge, but keep the files 0007 and 0008: the tables are empty and Cloudflare does not undo them. To take only friends out, revert merge 80b6fcd and what 0945608 changed under `Friends/`.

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

The private page `app-all` has 14 screens: https://claude.ai/artifact/Nj6SPLRGg5MVseS7r1kCJV

Ten are from the joined app's last run. The alert, the storm card and the age question are from the alerts branch. The Lock Screen widget is from an older run. Every school in it is made up.

`WORDS.md`, beside this file, has every new or changed public word, by screen.
