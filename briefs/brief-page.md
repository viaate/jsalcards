# Brief: the app grows into the page's pictures
Branch `side/real-page`, from the last commit of `side/real-shared` (another session makes it; if it is not there yet, wait for the lead). Lane 5 of 6.

You are one of six cloud sessions that make every sentence of www.getsnowlight.com true before the iPhone app goes to the App Store. Snowlight is a US map of school closings with a chance of no school. Repo: github.com/viaate/jsalcards (PUBLIC). Live branch: claude/keen-faraday-oy7yqw; a push to it deploys, so never push to it, never open a pull request, never start, rerun or cancel a workflow by hand. Push only the branches named here.
**Rules.** Free only: no paid service, no sign-up. Never touch secrets, DNS, hosting settings or the live database. Never put into code, tests, docs or commits: anything about the owner, a real school with an invented event, a real school's logo or name from the pictures in web/get/img, a team id, a model id; write "the competitor" for the other calculator. Test schools are the made-up ones already in the repo. Do not touch .github/workflows/live-read.yml or flights-live.yml.
**Tests.** Never skip, loosen or repeat a test until it passes; find the cause. Public words are short and plain (a 12 year old reads them), no em dash, and pass the copy lint, which nobody loosens. A document in docs/ or ios/README.md that your change makes wrong is changed in the same commit.
**Commits.** Often, each pushed with `[skip ci]` in the message unless you want the machines. The message is one plain sentence on what is now true, then the attribution lines your session gives you.
**At the end** push REPORT-<lane>.md on `<your branch>-report`: the commit, its runs, what is proven and how, what is not, questions, how to take it back. The contract below is fixed: other sessions build against it now. If it can't work, write to the lead in the report or stop and ask; do not change it alone.

## The job
Everything on the page that is not an alert, a storm card, weather or friends, and that the app does not have yet. Look at web/get/img and web/src/copy-get.ts: the page stays as it is, the app grows into it. The pictures show a real school: never write its name anywhere, never copy a picture into ios/. Read ios/README.md, "The rules", first: check-ios.mjs holds nearly every line. A view draws only what its model hands it; words are made in SnowlightCore/Words.
**Yours:** badge and own picture, SchoolHeader, SeasonCard, Text/ and ShareLines for the share card, Map/ controls and cards, Glance and LockViews, SchoolLines for "Open today", the map's names. **Not yours:** the files C9 names (use them, do not change them), ios/Alerts/, the storm card, weather blocks and charts, Call it, Settings outside `BadgePicker`, web/, api/, pipeline/. A new form in check-ios.mjs: only added, exact, with its own negative test.

## In this order; stop where the time ends and say where
1. **The badge everywhere the page has a crest:** My School's header, the map's name bubble, the saved rows, Call it's marker through the shared view. Letters: first letters of the first two real words of the name ("Lincoln High" gives LH; school words like Elementary and Middle count last), color from the id, readable in light and dark. Two schools of one person must not look the same if it can be helped.
2. **"Add your school's logo"** (`BadgePicker`): on a saved school, iOS's own photo picker (no permission needed), cut to a square, 256 x 256 PNG in the shared folder, "Remove picture". It stays on the phone; the words say so: "Only on this iPhone. We never see it." Goes when the school is taken off. Widgets, alerts and the storm card read the same file.
3. **Share card:** one tap opens iOS's share sheet with the picture ready, in the site's own Story and Post shapes (web/src/ui/share-card.ts, share-card-art.ts, docs/live.md "The share cards"), made on the phone. The day, and "Posted 5:42 AM" where the list gave a time, else "As of 6:55 AM". The text and link of today stay with it.
4. **Wide Lock Screen widget:** "Closed today" / "Tomorrow 41%" when tomorrow has a chance, else as today.
5. **Map tab:** the name bubble over the home school, as My School's map has it.
6. **The count for every school:** with none counted: "No closed, late or remote days found since Oct 26" (the date from the file). Never say how many days are left. The website's panel is not part of this.
7. **"Open today"** when `live/opens.json` holds this school and day and closings.json has the same `generated_at` and `directory` (docs/notify.md, the open statements). Never because nothing is posted: that stays "Nothing posted today".
8. **Layers button** on the map: a small menu with "Closings today", "Chance for tomorrow", "Roads". It uses what the map already draws. The map's credit stays on the screen. First one picture for the lead with two shapes of the menu; then build the one picked.
9. **Map names:** road number signs, lakes and counties when close, only if the tiles we already read hold them; same style as the site's map. Last, and only if small.

## Prove
- Swift tests for every rule above: letters for 200 names of the made-up directory, both generated_at cases, a missing or broken picture file, a picture of 50 megapixels, a school with no count, the widget's three lines at each length.
- Tour pictures of each piece in light, dark, the largest text size, a small iPhone and the open Duo, each beside the page's picture, in one sheet for the lead.
- The share pictures against the site's for the same made-up school: same words, same day.
- Nothing new is sent or read but `live/opens.json`: the network guard's list of the tour is the proof.
- Two full Mac runs at most; the last commit must be green in all five jobs.

## The contract with the other sessions
**C9. The app's shared pieces** (branch `side/real-shared`, made by lane 4 from side/app-join; after that nobody changes these files without the lead)
- `SnowlightCore/Files/ServerAddress.swift`: the API root once, and `ServerCall` (method, URL, body, key), made only there: `.phoneNew .phoneChange .phoneGone .friendsNew .friendsJoin .friends .friendsMe .friendsLook .friendsCode .friendsRemove .friendsLeave`.
- `SnowlightKit/Net/ServerFetcher.swift`: the one file that sends anything: `actor ServerFetcher { func send(_ call: ServerCall) async -> ServerAnswer }`, `enum ServerAnswer { case ok(Data), refused(Int, String), unreachable }`. Same closed session as LiveFetcher: no cookie, no cache, no redirect.
- `SnowlightKit/Shell/PhoneKeys.swift`: Keychain, this device only: `enum PhoneKey { case phone, friends }`, `read`, `keep`, `forget`. After a fresh install both are forgotten (a mark in the settings store is missing).
- `SnowlightCore/State/AgeAnswer.swift` (`enum AgeAnswer { case unknown, old, young }`, kept under `age13` as yes or no) and `SnowlightKit/Age/AgeSheet.swift` (`protocol AgeTool { func ask() async -> AgeAnswer }`, then "When were you born?", month and year). Young: never asked again.
- `SnowlightCore/State/SchoolBadge.swift` (`SchoolBadge(id:name:)` -> `letters`, `hue`) and `SnowlightKit/Badge/BadgeView.swift` (`BadgeView(badge, picture: Data?, size:)`). An own picture is `badges/<school id>.png`, 256 x 256, in the shared group folder, read by `SharedPlace.badge(of:)`.
- Empty places, each its own file and drawn as nothing until its lane fills it: `AlertsSection` (Settings, after Saved schools), `FriendsSection` (Settings, last), `AlertsOffer` (My School, under the status), `FriendsPart` (Call it, under the fine print), `BadgePicker` (a saved school's row).
- `LiveAddress.swift` and LiveFetcher read three more files: `live/opens.json`, `weather/now.json`, `weather/bus-hour.json`. RootView hands `snowlight://join/` to `JoinLink`. `project-alerts.yml`, `App/Push.entitlements` and `Alerts/` exist, empty but building. check-ios.mjs holds all of this in exact forms.
