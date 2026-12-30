# The Snowlight iPhone app

The native iPhone app of Snowlight (snowlightmap.com): the same closings map and the same
chance of no school as the site, in SwiftUI. This folder holds all of it. Nothing here is
part of the site or the data pipeline, and nothing here changes them.

It is built and tested on GitHub's standard hosted machines, which are free for this public
repository. No Mac, no Apple account, no signing identity and no secret is needed for any
of it. Putting it on the owner's own iPhone is the one exception: that is done on the owner's
Mac mini with the owner's free Apple Account, and nothing of it is committed ("On your iPhone (M6)"
below).

| Folder | What it is |
|---|---|
| `SnowlightCore/` | A pure Swift package: the data shapes, the day rules, the words, the screen models. Foundation only, so it builds and tests on Linux too. |
| `SnowlightKit/` | The SwiftUI package: the views. It draws only what a screen model of SnowlightCore hands it. Its `Net/` folder holds the one file that reads the phone's clocks and zone (rule 4), the two that read the network, the one that sends to the app's own server (rule 5), the one that hears whether the phone is online, and the loop that keeps My School live (rule 5). Its `Map/` folder holds the live map ("The live map (R36)" below). |
| `App/` | The app's entry point, five lines. |
| `project.yml` | The XcodeGen spec. The `.xcodeproj` is made from it on the Mac runner and never committed. |
| `Card/` | The app's part in Messages: the live card, an extension that draws a texted school's day in the chat and keeps it up to date ("The live card in Messages" below). |
| `Widget/`, `project-widget.yml` | The widgets of the Lock Screen and of the Home Screen, and the spec that builds the app with both extensions, for a phone. `project.yml` names none of it ("The Lock Screen's widgets" and "The Home Screen's widget" below). |
| `project-card.yml` | The live card's own part of that spec, taken in by one line of it. Without that line the app has no card and no button for one. |
| `project-alerts.yml` | The outermost spec, which the App Store's build is made of: `project-widget.yml` with the rights alerts need (`App/Push.entitlements`) and the storm card ("Alerts and friends: what they share" below). |
| `App.xcconfig` | The app target's settings file (M6): the real identifier where signing is off, and the git-ignored `Local.xcconfig` where it exists. |
| `open.command`, `ON-YOUR-IPHONE.md` | M6: on the Mac, make the project and open it in Xcode; the owner's one-page guide. |
| `tools/` | The scripts the workflows run, and the files they compare against; `tools/phone.sh` puts the app on the owner's phone (M6); `tools/store.sh` sends it to Apple ("To the App Store"). |

## The rules

Each rule is held by a script, a test or the compiler, named beside it.

1. **No signing material, no secret, no billed machine.** No certificate, key, profile,
   keychain, account export, certificate request, signed app, team value or token anywhere in
   the repository (`signing.file`). Every CI build passes `CODE_SIGNING_ALLOWED=NO`. Two scripts
   sign: `tools/phone.sh`, run on the owner's Mac with the git-ignored `Local.xcconfig` ("On your
   iPhone (M6)"), and `tools/store.sh`, which signs a finished unsigned archive for the App Store
   and sends it ("To the App Store"). No other file allows signing or asks Xcode to
   make a profile, and only the first registers a phone (`signing.build`). A workflow runs the first
   only as its dry run or its proof, and only `ios-store.yml` runs the second's upload
   (`workflow.signing`). That workflow alone reads secrets, four of them; what starts it, whose
   repository it is, the one step that gets them and the step that removes the key are held line for
   line (`workflow.store`), and no other workflow of the repository, the site's included, may name one of
   the four or reach for all secrets at once (the same rule; `iOS core` runs on a change under `ios/`, so
   such a line in a workflow of the site is found at the next iOS push). The other iOS workflows read none
   (`workflow.secrets`). All of them have
   `permissions: contents: read`, run only on `ubuntu-24.04`, `macos-26` or `xcode-27`, and
   use only `actions/checkout@v7`, `actions/setup-node@v7` and `actions/upload-artifact@v7`.
   (`tools/check-ios.mjs`, rules `signing.*`, `workflow.*`, `runner.label`.)
   `ios/Local.xcconfig` and any copy of it are git-ignored, and so are the build's folder and
   the project (`signing.ignore` reads the ignore file as git does): it exists only on the Mac
   that puts the app on the owner's phone, and holds the owner's team. A team setting is only
   ever given a reference, `$(SNOWLIGHT_TEAM)`, never a value. Read in every file whole,
   comments, this README and `check-ios` itself included: no team setting given a value
   (codesign's and a property list's key and value over two lines included), no team value
   on a line that says team, no App ID's prefix (the team) and no separate identifier of the
   phone builds (`signing.team`); no signing identity or personal team, which name a person
   (`signing.identity`); no iPhone's id, ECID, serial number or name (`signing.device`); and
   no email address, which is how an Apple ID is written, but a placeholder of a domain kept
   for examples such as example.com (`signing.email`).
2. **The app says nothing the site would not.** Every shown string is a `ShownText`. Only
   `SnowlightCore/Sources/SnowlightCore/Words/` can make one: the initializer is not public
   (the compiler holds that for the kit), and `check-ios` refuses every other way to make
   one in the rest of SnowlightCore. The kit and the app may not import SnowlightCore with
   `@testable` or an underscored attribute, which would see past what it makes public
   (`view.import`), and neither they (the tour included) nor SnowlightCore may use an
   unchecked cast, raw memory or a symbol looked up by name (`code.unsafe`), but for one
   read: the tour's measure (`Tour/TourMeasure.swift`, route step 3, debug only) reads the
   app's footprint with `task_info`, which hands its answer back only through a pointer, so
   that file alone may use raw memory, in that one read, written once. `Words/` is the site's words,
   ported and proven against the site's own code (the golden files), plus the short list
   of words only the app has (`tools/app-words.txt`, each marked approved or pending with
   who said so).
3. **A view draws only what its screen model hands it.** No string literal in a view (but
   symbol names in `Shell/Names.swift`, the two names of `Shell/ThisPhone.swift`, rule
   11, the three names of `Shell/ThisInstall.swift`, rule 12, the one of `Text/ThisApp.swift`, the eight header words of `Net/LiveFetcher.swift` and the four
   header words of `Net/SiteFetcher.swift`, rule 5; the map's names and the site's own six
   addresses in `Map/MapNames.swift`, `map.names` and `map.address`; and the ten header words of
   `Map/MapEngine.swift`, `map.engine`);
   `Text(` only in `Shell/Shown.swift`, and there
   only as `Text(verbatim:)` from a `ShownText`; no word table named; no system formatter;
   no value turned into words; nothing of the device read (its clock, zone, language,
   files, settings; but the clocks and the zone in `Net/DeviceClock.swift`, rule 4, and the
   settings store in `Shell/WindowStyle.swift` and `Shell/SchoolStore.swift`, which hand it
   whole to SnowlightCore; the copies of public files in `Net/KeptFiles.swift`, rule 5; and the app's own page in iOS Settings, whose address
   `Pick/PhoneSettings.swift` makes of iOS's own text in one form, `view.settings`; and what
   `Shell/ThisInstall.swift` reads of this copy of the app, rule 12). The share sheet is
   opened by `Shell/Shown.swift` alone, over the one text SnowlightCore made for it, and for a school's page with the card's picture before it (`view.share`). `Card/` is held to
   every rule of a view, but for the forms "The live card in Messages" names (`card.extension`). SnowlightCore's public surface holds no text at all but two things:
   a `ShownText`'s characters (`drawnString`, read only in `Shell/Shown.swift`) and what a
   person typed into search (`SearchQuery.typed`, reachable in a view only as the binding
   `$query.typed`). So SnowlightCore hands a view no other text; what the system itself
   could hand a view as text (a number spelled out, a name, an identifier, the device's
   own words) is refused by the lists of `words.value` and `view.device`. (`check-ios`,
   rules `words.*`, `view.*`, `core.publicstring`.)
4. **No read of the device's clock or zone, of the process's environment or of the
   phone's own settings store, in SnowlightCore or in a test.** The clock, the zones and
   the settings store are always parameters. The one test that may read the clock, the
   zone and the environment is `ThisMachineTests.swift`: it proves the odd test zone took
   hold. One kit file, `Net/DeviceClock.swift` (route step 3), reads the phone's wall clock,
   a clock that only moves forward and the phone's zone, each in one form only
   (`Date().timeIntervalSince1970`, `ProcessInfo.processInfo.systemUptime`,
   `TimeZone.autoupdatingCurrent.identifier.utf8`), and hands them on as numbers and bytes,
   never as words; no other file of the kit or the app reads them (`device.clock`,
   `view.device`). SnowlightCore reads
   nothing else of the machine either (its files, the app's bundle, a process, a random
   value, a path such as the zone file), and no test starts a process or names a path of
   the machine: the fixtures come from the tests' own bundle. One test file may start a
   process, `JSONReadTestsAppleStops.swift`, and only with Swift Testing's exit tests: child
   processes of the tests themselves, in which the JSONDecoder that judges the reader is handed
   the seven numbers that stop Apple's own strtod ("How a file's bytes are read" below). It is
   also the one test file that may import Testing. (`core.device`, `tests.device`,
   `tests.import`.)
5. **No network in a test, in SnowlightCore or in a view, and two files that read: one the
   live files, one the site's own; one that sends, to the app's own server and only for a person who
   turned alerts on or joined friends; and the map engine, which reads the map's tiles.**
   (`core.network`, `tests.network`, `view.network`; the engine's part is at this rule's end.)
   The one that sends is `Net/ServerFetcher.swift`. It takes a `ServerCall` and nothing else, and only
   `Files/ServerAddress.swift` of SnowlightCore makes one: twelve calls below one root, each with a method, a path, bytes for a body
   and a key of the server's own form (`core.server`, `net.server`; both files are held piece by piece, as they are written). Only
   the kit's `Alerts/` and `Friends/` may name it (`net.caller`) or read a key (`phone.keys`), and a launch
   of the picture tour sends nothing.
   `Net/LiveFetcher.swift` reads the live files; only `Net/LiveSchool.swift` names it and makes
   the one there is. `Net/SiteFetcher.swift` reads the site's own files, each by an address
   only SnowlightCore's `Files/SiteFiles.swift` makes, below the one folder written there,
   `https://snowlightmap.com/data/` (`core.address`). The root view makes the one site fetcher
   and the one live school, and shows the live school a school in one place and one form, which
   hands it none on a launch of the picture tour or a UI test; the debug tour names none of
   them (`net.caller`). So the app makes a request for My School only with a school chosen and
   while it is in front, and reads the list of schools only while Pick or Search is open; the one
   thing it reads with no school is what the map of the whole country draws, behind Pick on the open iPhone Duo
   ("The country behind Pick and Search" below) and on every phone once "Not now" was tapped there, or the same two files for the page a live update in Messages
   opened on a phone with no school picked ("The live card in Messages" below; `RootView.readsCountry`), and of a school besides the home school (one tapped on
   a map, one whose page is open, and the other saved ones while their days are listed) the details'
   index and the one shard of 256 schools it is in, the files My School's own record is read from ("A
   tap on a school" and "Every saved school's day" below; `Net/SchoolRecords.swift`, which the map feed
   alone makes and starts, once); no picture's launch makes one (LR-17; "My School,
   live (route steps 7 and 11)" and "Pick your school, Search and the saved schools" below).
   The live fetcher reads seven kinds of live file and no other, and a widget the parts of one: the three the site's page reads
   (`live/closings.json`, `predictions/latest.json`, `live/season.json`) and, only while a pick of the game waits
   for that day, one day's own (`live/days/<YYYY-MM-DD>.json`, named by a real calendar day alone; the lead's
   one addition, December 25, 2026; "Call it (R36)" below), `live/opens.json`, the schools that said themselves that they are open ("Open today" below), and the two of the
   weather outside (`weather/now.json`, `weather/bus-hour.json`; "What is outside now" below; `net.site` holds that the second root serves them all), at the two live roots the site's build names:
   `https://viaate.github.io/snowlight-live/v1/` and, for a network that blocks that host,
   `https://status.snowlightmap.com/api/live/v1/`, which serves the same files on the site's own
   domain ("A network that blocks the live host" below says when it is asked). SnowlightCore's
   `Files/LiveAddress.swift` alone writes the two roots and the four paths, each once, and makes
   an address of them in one form (`core.address`); the fetcher writes none and makes none
   (`net.address`, `net.literal`). `net.site` holds all six to the site's own files beside the tree
   (the defaults of `VITE_SNOWLIGHT_LIVE_ROOT` and `VITE_SNOWLIGHT_LIVE_FALLBACK` in
   `.github/workflows/preview.yml`, `LIVE_PATHS` in `web/src/data/files.ts`, which must name exactly the first
   three, and for the day's `PUBLISHED_PATHS.liveDay` and the second root's own list, `status/shared/live-proxy.ts`). A change to those
   site files fails the guard at the next push that runs iOS core, which runs only on a change
   under `ios/`: a change to the site alone fails at the next iOS push. The one other place a root
   may come from is S1's `files.json` (`live`), which says where the site's own page was built to
   read: where it names others, by the repository variables the guard does not see, the app
   reads those from its next read on. It takes one only where the site's own rule for a root does
   (`liveRootOf`: https, a folder, no query, fragment or credentials), and only in its plainest
   form; `core.address` holds that no other text becomes a root. Five addresses the app reads nothing
   from are made in four more files. `Files/InviteLink.swift` makes two for a group of friends (`core.card`): the invitation a friend is sent, which is only ever text, for the share sheet, and the mail that reports one, to our own address with the server's name for them and nothing else, which iOS opens after a tap. `Files/CardLink.swift` makes the one a live card carries (`core.card`). `Files/SchoolLink.swift` makes two: the site's link to a school,
   which is only ever text, for the
   share sheet, and the call to a school's phone, which iOS opens after a tap (`core.link`: each in one
   form, from an id the site's check takes or ten digits; no other text of the app calls or mails).
   `Files/SitePages.swift` makes the three of the site's own pages that Settings
   links to (how it guesses, the app's own privacy policy, Support), each a name on the site's own list of pages (`core.address`), which iOS opens in the
   browser.
   Each read is one GET with no body, from one ephemeral session with no cache, cookie
   store or credential store, no cookie sent or accepted and every redirect refused; with a
   User-Agent (`Snowlight`) and an Accept-Language (`en`) of its own in place of the system's,
   which would name the app's build, the system's version and the phone's languages, and no
   other header of its own but If-None-Match. `net.fetch` reads all of that in the file's own
   code: each setting of the session and of the request is named once, in its one form; the
   one session is made with that configuration and one listener, whose four methods hear an
   answer begin, its bytes and its end, and refuse every redirect; the one read is that
   session's plain data task of the request as it was set; the tag sent as If-None-Match is the caller's own, named only where the read takes it
   (`tag held: Tag?`) and in the one `if let` that sends it; the tag is the fetcher's own
   struct, whole (`struct Tag: Equatable, Sendable`, its one field `fileprivate let value: String`): the
   host's text and nothing else, which only this file can make or read, so no other file can
   hand in bytes of its own as a tag. It is made of a host's ETag, or of the one the phone kept with its copy
   of the file (`init?(copy: KeptBrought)`), which SnowlightCore read and checked and alone makes; and its
   text leaves the file in one function, `copy(of:tag:from:by:at:)`, into such a copy. It is named only in
   its seven places (that struct and that function, the
   answer's `file(Data, Tag?)`, what came of a read so far and where the listener keeps it, the
   read's signature and the one tag made from the ETag), and nothing in the file extends it or takes its name; no other file can make
   one or read its `value` (both are `fileprivate`: the compiler holds that), nor turn one into
   text another way (check-ios: `Mirror` by `words.value`, `String(describing:)` by
   `words.system`, a string with it put in by `words.literal`); the debug tour, which the words
   rules do not read (rule 8), cannot even name one, since the tag is the fetcher's own
   (`LiveFetcher.Tag`) and the tour may not name the fetcher (`net.caller`); the file names none of the
   phone's clocks or its zone (`DeviceClock`); and nothing reads past the session
   (`net.fetch`, `net.literal`). Refusing a redirect is a difference from the site, whose
   fetch follows one: if the live root ever redirected
   (say, a custom domain set on the owner's Pages site), the app would read the second root,
   whose own reader takes a redirect for a failure too (`live-proxy.ts`), and then show the
   can't-reach state, while the site kept reading. **No session caches anything**, on disk or
   in memory: every request
   goes past any local copy to the host, as the site's `cache: 'no-cache'` does. What the phone keeps
   between two runs of the app is the app's own copies of public files, in `Net/KeptFiles.swift` alone
   (`net.kept`; lead ruling R39 lifted LR-7; "What the phone keeps" below). The ETag a
   host gives a file comes back to the caller with the file; the caller keeps it with the
   file it took, and hands it back with its next read of that file, sent as
   If-None-Match, so an unchanged file costs a 304, and the file held is still the newest (on
   a 304 the site's browser hands the page the copy it kept; the app holds its own). A file
   not taken lends no tag, but for the very file held sent again under another one (the same
   `generated_at`), so a caller that holds no file gets the file. A tag kept with the phone's copy goes back to
   the one root that gave it. So no live read carries anything of the phone or the school: what goes is
   the address, the two headers of its own, the tag the live host itself gave, which the second
   root passes on and which goes to no other pair of roots than its file came from, and what the system
   adds to fetch any file (on Linux's Foundation: Host, Accept and Accept-Encoding; on a phone
   only a real read can show it). The site's fetcher is written in the same forms, held by the
   same rules, with no tag, no address of its own and no URL made. What it tells the site is
   which file is read: a school's details shard holds 256 schools, and no request names the
   school. The two fetchers share their settings' forms; the site's session has a delegate that
   refuses every redirect and does nothing else, and its one read is `data(for:)`. `Net/PhoneOnline.swift` hears from the system whether the phone is online and in Low Data Mode, through
   the one monitor Apple gives for it, and makes no request (`net.online`). Nothing in `Net/`
   logs anything (`net.log`), and each file imports only the modules named for it, none that
   draws (`net.import`, an import after a semicolon included).
   The third reader is MapLibre, whose requests are the engine's own. It reads what its style
   names and nothing else, as the site's map does: the street tiles' list and tiles at
   `https://tiles.openfreemap.org/planet`, from zoom 7 on, and the school archive the site's list
   of files names, by ranges. `Map/MapNames.swift` holds the first address, once, held to the
   site's own file (`map.address`); the second is made by `SiteFiles` alone. `Map/MapEngine.swift`
   gives the engine its one session before the first map view, with the live fetcher's settings:
   nothing kept, no cookie, no credential, and the same two headers in place of the system's
   (`map.engine` holds the file line by line). A piece of a file is asked for as it lies in the file
   ("The archive is read by pieces" below); a whole file, as a street tile is, may come zipped. No other read of the app
   asks for a piece. The engine keeps the tiles it read in its own store
   on the phone, as a browser does. What a tile's address says is which part of the country is
   looked at. The one map is made and the engine started only with a school chosen, behind Pick on
   the open iPhone Duo, or after its "Not now", and never on a launch of the picture tour, whose own map reads files of the
   app alone (`map.host`).
6. **Every Swift test runs in CI under a zone that is not UTC**, the same tests on every
   machine, none skipped. Both hosted machines' own zone is UTC, where code that leans on
   the device's zone by mistake gives right answers. Each `swift test` step sets `TZ` and
   `SNOWLIGHT_EXPECT_ZONE` to the same odd zone (`workflow.zone`); no test may be skipped
   or kept from a platform (`tests.skip`); the count of tests in the source is the number
   in `tools/test-count.txt` (`tests.count`, 1246 today: 1245 of XCTest's and one of Swift
   Testing's, which `swift test` runs after them and which is written `@Test func test...()`,
   with no trait, so that it is counted and never left out; the UI tests have a count of their
   own, `tools/ui-test-count.txt`, 68 today, since they run on the `ui` job only). A test asks
   which platform it runs on in one place, the one `#if` in `JSONReadTestsAppleStops.swift`
   (check-ios holds its five lines to their one form): a Bool that says whether the judge is
   Apple's, and so in which process it is handed those seven numbers. No other test file may
   name that Bool but `JSONReadTests.swift`, and that one only to pick between two values, so no
   test can leave itself out on the Mac by it. The same rows are judged on every machine.
7. **Made-up schools only.** Fixtures are the pipeline's synthetic ones; no school crest or
   logo is ever committed.
8. **The picture tour is debug code.** Everything under `Tour/` is inside one `#if DEBUG`
   (`tour.debug`), and the Mac job builds Release too and looks for the tour's launch keys
   in the release app (`tools/build.sh`). The words rules (`words.*`: a literal, `Text(`, a
   word table, the system's formatters and `String(describing:)`, a value turned into words)
   and the rules of a view's reads and layout (`view.device`, `view.layout`) do not read the
   tour, by design: it names its launch keys, writes its own log lines, measures and words
   files, and reads the window's geometry, none of which a release build holds. It is held to
   `tour.debug`, `tour.network` (the network only in its guard, in place of `view.network`),
   `code.unsafe` (raw memory only in its measure's one read), `view.import`, the map's
   `map.host`, `map.view` and `map.location`, `net.caller` (it names no live fetcher,
   LEAD-RULINGS R35) and, as every file is, rule 1's.
9. **English only.** No `.lproj` folder and no strings file (`language.file`).
10. **Laid out from the room the window gives, never for one phone.** The same app runs on
   an iPhone 17 Pro (402 x 874 pt), on the iPhone Duo closed (466 x 678 pt, of which the
   system's own controls take an 84 pt column on the right; both measured by the app on the
   simulator) and open (951 x 669 pt on its side: the device profile's figure, 2007 x 2853 px
   at 3x, NOT measured, since the simulator never showed the app on the inner screen), and a
   fold or an unfold changes the room while it runs (not proven: no simulator here folds). So a view never reads the
   device's screen, idiom or orientation and writes no length of 300 pt or more
   (`view.layout`; its lengths are not read in `Net/`, whose numbers are status codes and
   milliseconds, and which draws nothing: it imports Foundation alone, `net.import`); content
   sits inside the safe area, so it stops where the system's
   controls begin; and every screen's content keeps to the readable column
   (`Layout/ReadableColumn.swift`, at most `ContentLayout.readableLimit`, 672 pt, the
   width of the system's readable content guide at the standard text size). On a window of the
   regular width class with room enough beside it, the open Duo on its side, a page is a panel
   that floats over the map ("The open Duo" below): `SnowlightCore/State/FloatingPlace.swift`,
   tested as a pure function of the room (`FloatingPlaceTests`, and `ContentLayoutTests` for the
   readable width: tests of functions, not a proof of a live fold). Only the system's own
   tab bar, navigation bars, toolbars and sheets carry the app's controls, so the system
   moves them to the side on the Duo; no custom bar is ever drawn. The app stands upright alone
   on an iPhone and on the closed Duo, by `project.yml`'s one orientation line, and nothing in it
   asks for the full screen (`duo.window`; why, under "The open Duo"). `Tour/` is measurement
   only, debug code outside this rule: `TourGeometry` reads and logs the window's
   orientation and the bars' places so the pictures can be judged, and nothing it reads
   reaches a layout.
11. **One file knows whether the phone has an outside screen.** The Outside
   screen row of Settings exists only on an iPhone Duo, and no documented call of the iOS
   27.1 SDK says whether a phone has an outside screen (UIKit's hinge interaction, iOS 27.1,
   says whether a phone has a hinge and reports Closed on the closed Duo simulator; whether
   to use it is the lead's ruling, open). So `Shell/ThisPhone.swift` reads the
   phone's model name (on the simulator, the simulated phone's, which the simulator hands
   the app as `SIMULATOR_MODEL_IDENTIFIER`; on a phone, the system's `hw.machine`) as bytes,
   and SnowlightCore's `PhoneModel` says whether it is a Duo (`iPhone19,4`, tested; the name
   is the simulator's device profile's, not yet confirmed on a real iPhone Duo). The file hands out one Bool. It alone may hold those two names and read `ProcessInfo`; every
   other rule holds in it (`words.literal`, `view.device`, with samples).
12. **One file reads the signing profile inside the app and makes a notice, and there is one
   notice** (lead R39). `Shell/ThisInstall.swift` hands the profile's bytes to SnowlightCore's
   `InstallEnd`, which finds in them one date and whether phones are listed, and nowhere else; it alone asks whether the phone is
   set to 24 hours; and it alone makes a notice of the phone's own, the one that says this copy of
   the app stops opening tomorrow, which does not repeat and is asked for only by a tap. Each is
   there once, in one form, and no other file of the kit or the app, the tour included, may name
   the framework that shows notices (`phone.install`), but for the function in `Shell/Shown.swift`
   that gives this one its words. So the app has no notice of a closing, whose silence a family
   could take for "school is open" (R39), and none from a server.

`check-ios.mjs` reads code, not comments, and skips itself and this file, which both name
what is banned; the values of rule 1 (a team setting's value, a team value, an App ID's
prefix, a signing identity or personal team, an iPhone's id, ECID, serial number or name, an
email address) it reads everywhere, since naming a rule never needs one. It tests itself on every run
first: a list of samples, at least one for
every rule and one for every entry of its lists of the clock, the zone, the environment,
the network, the device, the machine and the ways around the type system (each planted
wherever its list applies: in SnowlightCore, in a test, in a view), each of which must be
refused; and one change to the clean live fetcher for every entry of `net.fetch`'s forms and
of the names it refuses (each setting written twice among them, which only the count's upper
bound refuses, five other tags sent as If-None-Match, and the tag's struct opened, grown,
given a conformance, extended, named again or taken as a generic's name), each of which must be refused for that
entry's own reason, not by another entry by chance.
Its lists are lists: a spelling a list leaves out passes it. The locks that need no list
are the compiler's (the word tables, `ShownText`'s initializer and every text form of
SnowlightCore are not public, and `view.import` keeps the kit from seeing past that) and
the public-surface rule. A lock the compiler would hold for the system's own plain-string
controls is still to come (for example, the kit declaring their `StringProtocol` forms
unavailable, proven on the Mac). The screen itself is read on My School by M1's UI test
(`UITests/MySchoolTextTests.swift`, "My School (M1)" below): every label and value it reads
must be one of the model's words, grouped as `tools/tour-words/ui/` says, or one of the
words iOS itself draws there (`tools/tour-words/system/myschool.txt`). `check-ios` holds the
UI tests to the test rules too (`tests.device`, `tests.network`, `tests.skip`, and their
own count).

## The workflows

Four workflows, all in `.github/workflows/`. Logic lives in `tools/` so the workflow files
change rarely.

- **`ios-core.yml`, iOS core** (Linux, about a minute). On every push or pull request that
  changes `ios/**` or the file itself. Runs `tools/check-ios.mjs`, the fixture check
  (`tools/sync-fixtures.mjs --check`), the golden check under two odd zones
  (`America/St_Johns`, `Pacific/Kiritimati`), a syntax-only parse of the kit, the app and its two extensions
  (`swiftc -frontend -parse`), a dry run of the App Store's script against stand-ins for Xcode
  (`tools/store-dry.sh`), and the core tests under each of the two zones.
- **`ios-app.yml`, iOS app** (macOS: about 25 minutes in all, its jobs side by side). On the same
  changes. Five jobs: `app (macos-26, Xcode 26.6)`, the one that counts, with Xcode pinned by its path;
  `map` and `ui` on the same image, below;
  `app (xcode-27, may fail)`, the same steps on the newer image with its default Xcode and
  an iOS 27 simulator, allowed to fail while that image is marked a preview, but for the core tests, which
  there run in the fifth, `duo (xcode-27, may fail)`, after the iPhone Duo's tour (below). The two app jobs took
  23:45 and 28:07 in run 51215714686, 3 minutes of the second the core tests, which it then still had; their limit is
  40 and only ends a job that hangs. An app job runs the
  core tests on Apple's Foundation, fetches XcodeGen (pinned by version and checksum),
  generates the project, builds Debug and Release unsigned for the simulator (and, on macos-26, the app
  as the App Store gets it, unsigned, with every check of `tools/store.sh`), takes the
  picture tour (and, in it, prints the seconds and memory of a read of a predictions file of
  today's size, route step 3), prints the colors at named points, and uploads the small pictures:
  `ios-shots` (and `ios-shots-27`), 14 days. The macos-26 app job also runs the phone
  script's dry run and proves the path of its settings file, unsigned (M6). The map job, last, builds
  the app's other form, with its two extensions in it, unsigned (`tools/widget-check.sh`). The UI tests
  run in a job of their own, `ui (macos-26, Xcode 26.6)`, on the same image and Xcode, since
  086baf3 (`tools/ui-test.sh`, four groups, My School's, the map's, the taps and drags, Call it's with them, which go on with
  the map's simulator, at most 24 minutes for the first, which builds them, 25 for the second, 40 for
  the taps, which took 28:30 on a slow machine with none failed, and 20 for the iPad's, the last, whose pictures are the artifact `ios-shots-ipad`; "On an iPad" below). On a simulator just made the app
  is started before the tests until a start takes 20 seconds or less (four times at most), since XCTest gives a start 60 seconds and its very first there can take longer
  (run 51257986225). Then Xcode opens it once, in a run of one small test that nobody judges and that is not
  counted: Xcode's own first start on a new simulator is slow too (run 51830650914), and it then falls there and
  in no test of the suite, which runs whole after it, each test once.
  Where a test failed, the script prints what the app noted of itself: also each finger the map and the panels were
  told of, how late, and where the map came to rest (`Tour.noteTouch`, `Tour.noteMapDrag`, debug builds only), so a tap or a drag
  that did nothing can be told from one the app never heard.
  Twice one did nothing, and the cause is not found: a tap on the saved schools' grabber (run 51974105922) and a drag of
  the map on a new, slow simulator (run 51995454863), both before the app noted this. Neither came back: 50 more of the
  first test alone, and 21 more runs of all the map's taps, each on a new simulator. One finger there was heard 1.9 s late (run
  52005591213), and the map's engine moves only while it hears a finger move.
- **`ios-store.yml`, iOS store** (macOS). On a push to the branch `release/ios` of this repository and on
  nothing else: signs the app and sends it to Apple ("To the App Store", below). While its secrets are not
  set it says so in one line and ends green.
- **`ios-words-watch.yml`, iOS words watch** (Linux, under a minute). On a push that
  changes the site's code (`web/src/**`, `web/scripts/check-copy.mjs`), the pipeline's
  shared fixtures or the file itself: `sync-fixtures.mjs --check` and `gen-golden.mjs
  --check`. **A warning only, until testers hold the app** (LEAD-RULINGS R6): the job never
  fails. It writes one of two warnings on the run's page: "iPhone app words" when an answer
  of the site or a shared fixture changed (the next iOS push then fails until the golden
  files and the Swift port are brought up to date), or "iPhone app generator" when the
  generator could not load the site's code (no word is known to have changed). It watches
  all of `web/src`, and the generator refuses any file the site's modules load or import
  from anywhere else, under `web/` outside `src`, under `pipeline/` or at the root (its
  exit 4), judging each by the real file it is, through any symbolic link to a file or a
  folder, and lets no site module import one of Node's own modules (its exit 2), so the
  watch cannot fall behind what the generator reads.

**A notice of iOS's own over a picture.** Some minutes after a simulator's first start iOS lays "Ready for Apple
Intelligence" over the app for some seconds. In run 51870381920 it stood over `light-myschool-closed`, and its
shadow darkened the school's marker. The tours (`tools/tour.sh`, `tools/duo.sh`) look at each picture for the
notice's icon (`tools/notice.mjs`, in both looks: the icon without its edge, where the notice's own ground shows),
say so in the log, and take the picture again until the notice is gone (`tools/notice.sh`); no color is held to
less for it. No setting that keeps the notice away is known. The first
time a run meets one, the log has what SpringBoard says of it. The iPad's pictures of the UI tests are only looked at.

**A map picture that was "not idle after 20 s"** can be a Mac that stood still. In run 51849156237 the app's own
word at the 20 seconds came at least 7 seconds late, and the picture taken then was whole, the same as a passing
run's. The app now says how late that word is (`the limit's end was heard ... s late`, in the picture's log):
near 0 the map was slow, and many seconds say that the app had no turn meanwhile.

**A change to any file under `.github/workflows/` runs the normal CI**, because the
pipeline and web tests read every workflow file. Before pushing one, run these locally:

```
cd pipeline && uv run pytest -q -p no:cacheprovider --no-cov tests/test_preview_workflow.py tests/predict/test_workflow.py
cd web && npx vitest run src/pwa/tests/config.test.ts
```

A push whose changed files are all under `ios/` starts iOS core and iOS app and nothing
else: `CI` ignores `ios/**`, and `Preview` ignores `ios/**` and the iOS workflow files.

On the `xcode-27` job only, the tour also runs on the **iPhone Duo** (`tools/duo.sh`,
in a job of its own, with 1600 s; the iPhone 18 Pro's tour has 2400 s of
the tour's clock, and a picture it has no time for is said and skipped: the iPhone tour
that counts is the macos-26 job's): the five screens closed,
light and dark (10 pictures, `duo-closed-<look>-<screen>`, from the outer screen,
`--display=1`), with the Outside screen setting on Beside the map and My School drawn from
the tour fixture `tour-closed` (`duo-closed-<look>-myschool-closed`); then, from route step
6, the chance on My School with the status bar at the fixtures' own 6:55: D1 (`tour-chance-no-delay`)
Beside the map and Under the controls, light and dark (`duo-closed-<look>-myschool-chance`,
`-chance-under`), and D1b (`tour-chance`) Beside the map, light only
(`duo-closed-light-myschool-chance-delay`), as the route's LR-11 counts them, and the Why page over that
chance, light only (`duo-closed-light-myschool-why`, `-tour.why open`); then Settings with
Under the controls chosen (`duo-closed-<look>-settings-under`), My School with details
known Beside the map (`duo-closed-<look>-myschool-details`, `tour-details`) and My School
closed Under the controls (`duo-closed-<look>-myschool-closed-under`); then Under the
controls chosen in code through the tiles' own call
(`duo-closed-light-settings-chose-under`) and, after the app is stopped and started again
without the tour touching the kept layout, Settings once more (`duo-closed-light-settings-kept`,
which must show Under the controls chosen): 24 pictures; and from route step 8, right after
the chance's block, the first read on My School Beside the map, light only, from `tour-closed`
at a point of its reads (`-tour.read`), as the route's LR-11 counts them: D5's loading and
can't reach (`duo-closed-light-myschool-loading`, `-cant-reach`), and after them Pick your school
with a school picked, light only (`duo-closed-light-myschool-pick`), for Continue among the side
controls (no tab bar may stand there), and the same screen as a new user meets it, with nothing typed and
Continue waiting (`duo-closed-light-myschool-pick-first`); and what version 4 added, light only: the saved schools in
My School's panel, over the live map (`duo-closed-light-map-saved`), and any school's
page over Settings (`duo-closed-light-settings-page`); then, light only, Call it with the game, Beside the
map (`duo-closed-light-callit-picked`); and last, light only, a closed day with all its cards, Beside the map
(`duo-closed-light-myschool-closed-next`, "Under a closed day: the weather, the night, the year and the schools
around"): 32 pictures. **Four step 8
pictures wait for route step 2** (LEAD-RULINGS R35): D5 in dark
(`duo-closed-dark-myschool-loading`, `-cant-reach`) and D6 in light and dark
(`duo-closed-<look>-myschool-live`), because the 1000 s this job had could not hold them: a picture
starts only with 40 s left besides the grids' 60, so the last must start by 900 s, and at the
slowest pace seen (run 49236784546: its 23 in 833 s, 14.4 s a picture in the chance's block
and 12.8 s in the setting's, after one picture that took two to three minutes) the six would
have put the last one's start past it (about 900 to 909 s), so it would not have been taken and
the job, which may fail, would have ended red. The two add 26 to 29 s at that pace, so the last picture starts about 850 s; at the
faster run's pace (8.5 s a picture) those 25 end about 775 s. (Pick's one picture adds one more: at the
slowest pace the last then starts about 865 s, inside the 900. Version 4's two add some 30 s, and the map up
to 20 more, so the tour has 1100 s of the job's 30 minutes since; run 51257986225 took its 26 in 663, and
run 51586208724 its 28 in 843. The Why page and the first screen add 4 to 10 s each there: about 865 s, some
235 s left. Call it's one and the closed day's come after it, and may start until 1000: runs 51273603149, 51586208724 and 51608261965 had
the 28 of their time by 831, 828 and 609 s, and run 51722281669 its last, the closed day's, the 32nd, at 917. In run 51789551537 the phone took 379 s to start, and the tour
stopped at 25: it has 1600 s of the job's 40 minutes since, and the iPhone's tour beside it 1900 s in place of 1450, and 2400 since the friends' pictures are in its list.) Their launches (`closed()`'s
`loading`, `cant-reach` and `live`), their pixel lines and their words files
(`tools/tour-words/duo/dark-myschool-{loading,cant-reach,live}.txt`,
`light-myschool-live.txt`) are kept for step 2's split of the Duo's pictures; until then no
picture reads those four files. Their words are compared with `tools/tour-words/duo/` where
there is a file (Settings, with the Outside screen row), else with the iPhone's
`tools/tour-words/` files; the app must say it is on a phone with an outside screen; and
the app's own geometry line must show the system's tab bar standing upright on the right on
the screens of the three tabs, and none on Pick; on the Why page, which covers the tabs, the line is printed only.
A screen that never comes up or cannot be pictured, a changed word,
the app not knowing it is on a Duo or a tab bar elsewhere fails the job; so do, once the
image has the Duo's device type and a runtime that makes it, a Duo that does not boot, an
app that cannot be installed, and fewer than 32 pictures (out of time included). After each
picture the tour counts the black pixels where the Dynamic Island is (above the time): run
43204344211 caught a black disc there, drawn by the system in three light pictures in a
row and gone 4 s later; such a picture is kept aside (`ios/out/duo/<name>-island.png`) and
taken again, up to twice. The job is still `may fail` (`continue-on-error` in
`ios-app.yml`), so a failure of the Duo's turns that job red but not the run: whether to
make it count is the lead's decision (changing `ios-app.yml` starts the site's CI once). The job also
prints what the iOS SDK's UIKit and SwiftUI say about an outer display, a fold, a posture
or a hinge (rule 11): the 27.1 SDK has UIKit's `UIHingeInteraction` (`UIHinge.h`,
`UIHingeInteraction.h`), and on a build with that SDK the tour puts one on the window and
writes what it reports (`hinge:` lines, `Tour/TourGeometry.swift`), on the iPhone and on
the Duo. The pictures stay in `ios-shots-27`
and are also printed into the log as colour grids (`tools/grid.swift`, 96 columns), with
the band of the Settings pictures that holds the Outside screen row (y 200 to 352 pt) at
one cell per point (`grid <picture>-band`). The
Duo cannot be opened on GitHub's image (no fold command in simctl and no Simulator.app
there), so no picture is of the inner screen itself (`--display=3` is pictured once and stays
black); the open layout is pictured on the `map` job's iPhone instead ("The open Duo" below).

What the Mac job checks: the pinned Xcode exists; the core tests; XcodeGen's checksum; the
two unsigned builds for the simulator and, on the macos-26 job, one unsigned Release build
for a generic iPhone (`generic/platform=iOS`, `CODE_SIGNING_ALLOWED=NO`, no team), so the
code only a real phone runs (`ThisPhone`'s `hw.machine`) is compiled; on the macos-26 job,
the phone script's dry run under the Mac's own `/bin/bash` and the proof of the settings
file's path (M6); every tour screen says
it is ready; the words of 275 pictures equal
`tools/tour-words/`, 123 on the app jobs (124 pictures with the probe, whose file is printed only) and 152
on the `map` job (counted from the tour's own logs, Dec 27, 2026): every picture that came with version 4, the two of a town typed, the two of the map on a quiet day, the five of its dots, the map moved to one state with no school and Settings with none, the eight of
the map with nothing on it or in the open Duo's room with no school, those at the largest text
size, and 22 on an iPad, these last two kinds held to the words file of the same screen's ordinary picture; the pixel
lines; and, on the `ui` job, the UI tests. The tour also prints, and never judges, the
measure of route step 3 (`measure-parse`, "The live files and the phone's clocks" below). The words file of a picture is **the words its
screen model offers the view**, read off the model in the app; it is not a reading of the
screen. `tools/tour-words/system/` lists by hand the words iOS itself draws on each screen.
Only `myschool.txt` lists any yet: the joiner iOS puts between the words of one element
(", ") and the four words it draws on My School (Search, Tab Bar, and the scroll bar's
"Vertical scroll bar, 1 page" with its value "0%"), read by the UI test in iOS app run
43699970415. The UI test compares both on My School.

The pixel lines (`tools/pixels.swift`), one per named point, x and y in percent from the
left and the top:

| Pictures | Point | Must be |
|---|---|---|
| all but the probe, the map and My School drawn from a fixture | 50%, 60% (50%, 75% on `<look>-callit`); not on the map | the `page` color of the look the screen is in: `#ffffff` light, `#131418` dark (the two forced pictures are in the opposite look; Dark-then-System is light) |
| the tab screens but the map, whose three are printed only | 94% from the top, at x 10%, 47%, 69% (My School, Call it, Settings; measured on iOS 27.2, and right on iOS 26 too), inside each tab's capsule and clear of its symbol and name | the chosen tab's point at least 12 away from the page color (the system's capsule); the other two within 10 of it (the bar's glass), but on the dark Settings (`dark-settings`, `light-settings-forced-dark`), a page that scrolls: there within 4 of `#1f2126`, the lighter glass iOS draws over one (measured in run 51257986225); over Call it's dark panel with the game on it, whose page ends at the bar, within 4 of `#1a1a1e` (run 52443277354) |
| `<look>-map` (no school picked), `<look>-map-offline`, `-updated`, `-unreached` (nothing on the map, and why) | 91%, 52% | the map's ground within 8, at the Atlantic: `mapBg` light, `#000000` dark. That it is the map of the whole country its facts say |
| `<look>-callit` (no school picked) | the boxes from 42% to 58% across: 39% to 43%, 46% to 51%, 56% to 59% | at least 40, 60 and 60 from the `page` color: the tab's glyph, its words, the button that opens Pick |
| settings but `-saved` and `-install` | 40%, 22% and 72%, 22% | the Light tile `#ffffff` and the Dark tile `#131418`, in either look |
| settings but `-saved` and `-install` | x 60%, every point from 37% to 41% | the `page` color: no Outside screen row on an iPhone |
| `light-settings-saved` (two schools saved, R36d) | 40%, 46% and 72%, 46%; x 5% to 50%, some point from 18% to 22% and from 25% to 29% | the two tiles, under the Saved schools section; at least 60 from the `page` color: the two schools' rows drawn |
| `light-settings-install` (the `map` job: the same, and when this copy stops opening) | as `-saved`; and x 14% to 50%, some point from 71% to 75%, from 76% to 79% and from 83% to 88% | the same; and at least 60 from the `page` color: the line, the button under it and the last row's words |
| every `<look>-settings*` on the iPhone, at its last row | the boxes from 19, 434 to 20, 448 pt and from 66, 445 to 330, 460 pt; lower where more stands over the last lines: on `-first` 53, `-forced-row` 141.5, `-saved` and `-picture` 196, `-install` 294 | at least 16 from the `page` color: the thin ring round the app's mark; at most 170 from it: the two links, no stronger than `ink2` |
| `light-settings-install` | the boxes from 20 and 43 to 42 and 53 across, 654 to 678 pt; from 120, 626 to 180, 636 pt | the bell before the button's words, and the page between them; the end of the line over it, whose second line has the date with the time |
| `light-settings-forced-row` | the same run as on the plain ones | must FAIL: the tour shows the row on this iPhone for this one picture (`-tour.row shown`), the negative sample that shows the run can find a row |
| `dark-probe` | 10%, 25% | `#12a594`, printed yes or no and never a failure |
| `duo-closed-*` (the Duo, closed; My School drawn from a fixture below) | 40%, 60% (75% on Call it, which has no school there; 53% on Settings, over its last lines), but not on the map; on the other tab screens also 25%, 94% | the `page` color: the content left of the system's side controls, and no tab bar along the bottom; 90%, 66% (the side tab platter's glass) printed yes or no |
| `duo-closed-*-settings*` | x 10%, some point from 31% to 50% | at least 60 from the `page` color: the Outside screen row (its heading and its first tile's bold bar) under Appearance |
| `<look>-myschool-{closed,details,tomorrow}` (M1) | 50%, 75%; the tab points at 94% | `sheet` (`#ffffff` / `#1b1c21`) within 8, the panel's ground below the season card; the tab points as above, held to `sheet` (the page ends at the bar, and under it lies the panel's own ground) |
| the same | 5%, 23%; 43%, 17% (43%, 16% on `-details`); 8%, 56%; 50%, 31% (not on `-details`) | the map's ground `mapBg` (`#e6ebf2` / `#000000`) within 8; the closed marker's core (`#1d9be6` / `#7fd4ff`) within 12; the season card `fill` (`#f2f3f5` / `#2a2b31`) within 8; the grabber `grab` (`#d4d5da` / `#55575f`) within 16 |
| the same | four ink lines: the district line, the day line, Posted's words, the season card's line (and the details line on `-details`, printed only) | each line's first and last ink, in points, against the draft's own ink drawn from its HTML with the fixture's words: the edge the line is aligned by within 1 pt, the other within 1 pt or 1% of the line's width, whichever is larger (LEAD-RULINGS R21 B1, R22 F1) |
| `<look>-myschool-closed-next`, `<look>-myschool-closed-friday`, `light-myschool-closed-first`, `light-myschool-closed-cold` (a closed day with all its cards) | `<look>-myschool-closed`'s points, the ground at 3% across; on `-next`, `-first` and `-cold` the first three ink lines | as on `-closed` |
| the same | the boxes x 65% to 94%, y 43% to 45% and x 72% to 94%, y 47% to 48%; on `-next` x 10% to 90%, y 66% to 68% and y 83% to 85%; on `-friday` x 10% to 90%, y 75% to 77%; on `-first` and `-cold` x 9% to 50%, y 74% to 75%; on `-cold` x 85% to 94%, y 43% to 45% | some point of each at least 60 from the ground it lies on, `sheet` for the first two and `fill` for the rest: the day's forecast beside the big word, and its title; the bars of the night and the marks of the school year's strip; those marks; a dot for each school around; how cold it feels, right of its sign. Worked out from the lengths, and so drawn in run 51722281669, and `-cold` in run 51740269524 |
| `<look>-myschool-map` (the `map` job: the same day over a made-up town) | `-closed-next`'s points but 5%, 23%; 82%, 9% and 59%, 20%; the boxes x 22% to 50%, y 22% to 25% and x 70% to 95%, y 27% to 28% | as there; two schools of the town, lit, at least 60 from `mapBg`; its streets, some point at least 24 from it; whose map it is, some point at least 120 from it |
| `<look>-callit-town` (the `map` job: Call it over that same town) | `<look>-callit-picked`'s points but 5%, 23%, and the town's own of the line above, its last box from y 30% to 31% | as there, but the two schools within 12 of `mapBg`: after 3:30 PM the map is tomorrow's, and nobody has posted for it |
| `light-myschool-moved`, `dark-myschool-away` (the `map` job: that town moved by a hand, and so the panel down) | on `-moved` 26%, 21% and 41%, 24%; on `-away` 20%, 14% | the closed marker's core within 12 where the map took it, and a school of the town, lit, at least 60 from `mapBg`; on `-away` the other of the two. The round button that goes back to the school is judged by eye |
| `light-myschool-closed-ax5`, `light-myschool-closed-next-ax5` (M1, the largest text size) | 5%, 23% and 43%, 17%; 87%, 12% | the map's ground and the marker's core, as on `-closed`, judged; `closedChip` (`#1791dc`) within 12 in the chip's trailing padding, so the callout's chip is whole on screen (LEAD-RULINGS R24 X2); the panel's ground and the tab points printed only; no card, grabber or ink line; "Tuesday," alone on its line over the tab bar: some point from x 5% to 40%, y 85% to 87%, at least 60 from `sheet`, and all of x 60% to 95% there within 8 of it. The rest of the picture is judged by eye: Posted under the day, nothing cut, nothing overlapping |
| `light-*-ax5` of the `map` job (the largest text size, "At the largest text sizes" below) | 90%, 23% on Pick; 5%, 23% on My School; 2%, 90% on its Why page; 2%, 60% on Search, Settings and a school's page; 3%, 60% on the map | `mapBg` on the first two and white on the third, each within 8: the ground, where no text stands at any size; on the map printed only. The rest is judged by eye |
| `ipad-<look>-*` (the `map` job, on an iPad) | 50%, 60%; 3%, 50% | nothing: printed only, since iPadOS says where the phone's window stands |
| `duo-closed-light-myschool-closed-next` (a closed day with all its cards, Beside the map) | the points of `duo-closed-light-myschool-closed`, the ground at 2% across; the boxes x 55% to 77%, y 38% to 40% and x 8% to 70%, y 69% to 70% | as there; some point at least 60 from `sheet`: the day's forecast beside the big word; at least 60 from `fill`: the bars of the night |
| `duo-closed-<look>-myschool-{closed,details,closed-under}` (M1) | 40%, 75% and 25%, 94%; 90%, 40% | `sheet` within 8: the panel's ground, and no tab bar along the bottom; in the side column, the map's ground within 16 Beside the map (A), `sheet` within 16 Under the controls (B) |
| `duo-closed-light-myschool-pick` (Pick your school) | 80%, 35%; 2%, 70%; 60%, 93%; and every Duo picture's run down x 90% | `sheet` within 8; the picked row's `fill` within 8; `sheet` within 8 where the wide Continue was; ink in the side column, where on this screen only Continue's chevron can be |
| `duo-closed-light-myschool-pick-first` (the same, nothing typed) | 80%, 35%; 2%, 70%; 60%, 93%; down x 90% from y 58% to 96% | `sheet` within 8 at all three: no row is picked; some point at least 40 from the page: Continue's chevron, paler while it waits (`#a2a7ad`, 93 away, in run 51689163344) |
| `duo-closed-light-myschool-why` (the Why page, Beside the map) | 0%, 75% and 0%, 97%; the box from 4%, 40% to 40%, 60%; 90%, 40% | `sheet` within 8, the panel's ground to the window's foot; some point at least 60 from it: the page's words; the map's ground within 16, so the panel stops at the side controls; the alert's card at 75%, 17% and the run down x 90% printed (run 51689163344: the card is there, and the run is empty, since iOS stands the button to go back under its clock, at y 29%) |
| `<look>-pick` (Pick your school on the iPhone) | 90%, 23%; 97%, 40%; 3%, 66%; 15%, 92% | `mapBg`; `sheet`; the picked row's `fill`; Continue's `solid`: each within 8 |
| `light-pick-town` (the `map` job: a town typed; the school picked has a name of two lines) | `<look>-pick`'s points; the box from 70%, 60% to 95%, 61%; 4%, 69%; the box from 5%, 69% to 25%, 70% | as on `-pick`; `sheet` within 8 all over: no count beside "Results"; the picked row's `fill` within 8, a line lower than a row of one line goes; the town under the second line, at least 60 from `sheet` |
| `<look>-pick-first` (the same, nothing typed) | 90%, 23%; 97%, 40%; 3%, 66%; down x 50% from y 58% to 85%; 15%, 92%; the box x 42% to 58%, y 91% to 93% | `mapBg`; `sheet` at the next three, all the way down, so nothing is listed: each within 8; at the last, `fill2` within 8, at least 20 from `sheet` and at least 60 from `solid`: Continue is there and waits; and somewhere in the box a point at least 60 from `fill2`: its word can be read |
| `duo-closed-light-map-saved` (the saved schools in My School's panel) | x 41% from y 52% to 53%; the boxes from x 4% to 40% at y 64%, 73%, 82% and 93%, 1% high; x 80% from y 66% to 97%; the box from 4%, 98% to 80%, 99%; every Duo picture's run down x 90% | the grabber; each row's words, "Add a school" the last; `sheet` within 8 right of them and under them, so no row is cut at the foot; the map's ground at 90%, 40% printed only |
| `duo-closed-light-settings-page` (any school's page) | the box from 4%, 10% to 60%, 45%; 60%, 20% | some point at least 60 from `sheet`: the page's words; at least 60 from `#131418`, which Settings has there; the share button's and Close's `fill` printed (both there in run 51689163344) |
| `light-myschool-open-pick`, `light-myschool-open-town`, `dark-search-open-found` (the same room, the country behind the panel) | 47%, 56%; across y 35% from x 60% to 74%; down x 68% from y 43% to 52%; across y 36% or 39% from x 3% to 15% | the map beside the panel; the wordmark, or on Search the pill's words; the school found; the panel's words; on Pick the box from 75%, 65% to 89%, 66%: the map's credit |
| `light-myschool-open-town` (the same room, a town typed) | the box from 30%, 45% to 41%, 46%; across y 49% from x 3% to 15%; the box from 3%, 62% to 20%, 65%; across y 46% from x 55% to 65% | the panel's glass (`#f3f5f7`) within 12 all over: no count; the town under the second line of the picked name; rows down to the panel's own foot; that name over the map, at least 150 from `mapBg` |
| `light-myschool-open-first` (the same room, Pick as the app first opens) | down x 21% from y 47% to 58%; across y 35% and 36% as on `-pick`; the box from 20, 382.7 to 150, 385.4 pt | a line of the country under the short panel; the wordmark; the panel's words; the map's credit as on `-pick`; the panel's glass (`#f3f5f7`) within 5: no line under "Use my location" with nothing below it |
| `light-myschool-open-first`, `light-myschool-open-pick` | the box from 6, 312.7 to 70, 315.4 pt | the top of the title's letters at least 190 from `mapBg`: in full ink, not faded as under a bar |
| `light-myschool-facts` (the `map` job: the school's phone and address) | `light-myschool-closed`'s points; across y 67% from x 62% to 95%, and y 77% from x 13% to 40% | as on `-closed`; some point of each at least 60 from `sheet`: the phone's number, and the address's second line |
| `<look>-myschool-others` (the `map` job: the other saved schools' days, R39) | `<look>-myschool-closed`'s points, the ground at 3% across; the boxes from x 5% to 50% at y 65% to 68%, 70% to 74% and 77% to 81% | as on `-closed`; the heading and each row's words at least 60 from `sheet` |
| every `<look>-myschool-*` with the school's name but `-ax5`, on the iPhone | 87%, 34% (32% with details or a note, 38% under the chance) | the round share button's `fill` within 8 |
| `<look>-myschool-open-<fixture>` (the open Duo's room on an iPhone, the `map` job) | 71%, 50%; 60%, 45%; 21%, 65%; across y 38% | the marker's core in the middle of the free map; the map beside the panel and under its foot (printed only on `-closed-next`, whose panel is as high as its room); the panel's words |
| `light-myschool-open-closed-next` (a closed day with all its cards in that room) | the points above; across y 57% from x 3% to 25% | as above; some point at least 60 from `mapBg`: the marks of the school year's strip |
| `light-myschool-open-others` (the same rows in that room) | the points above; the boxes from x 3% to 25% at y 49% to 50%, 51% to 52% and 54% to 55% | as above; the heading and the two names, at least 60 from `mapBg` |
| `<look>-myschool-now-*` (the `map` job: what is outside now) | 3%, 60%; the boxes of `outsideNowPoints` in `tools/pixels.swift` | `sheet` within 8; the degrees, what stands under them, the day's snow, the bus hour's row, the sentence under it where the rows are open (`-now-why-rows`), and the bus before 7 AM: each at least 60 from `sheet` |
| `<look>-map-now-saved`, `<look>-search-now-saved` | `-map-saved`'s and `-search-saved`'s | the same |
| `<look>-map-dots` (the `map` job: a quiet day of the whole country, with every school there is and none a dot) | the boxes from 28%, 46% to 38%, 49% and from 42%, 54% to 51%, 57%; 91%, 52%; the boxes of points 174 to 182, 518 to 526 and 154 to 162, 416 to 424 | inside Colorado and inside Texas, where 637 and 1,296 of the made-up schools are, the land (`#eef0f2` / `#000000`) within 2 all over; the Atlantic, the map's ground within 8; the nation's outline and a state's line, each at least 24 from the land |
| `<look>-myschool-dots` (the `map` job: the same day around the school, every school a dot) | `<look>-myschool-nothing`'s points but 5%, 23%; the boxes from 54%, 21% to 56%, 23% and from 20%, 14% to 23%, 17%; 62%, 20% | as there; a school around in each box, its dot at least 100 from `mapBg`; the ground beside them within 12 |
| `dark-map-archive` (the `map` job: the archive read over the network, `tools/archive.sh`) | 50%, 49%; 62%, 49% | a dot of the archive, `#f5f5f5` within 8; the ground beside it, `#000000` exact |
| `light-map-card` (the `map` job: a tapped school's card) | 9%, 85%; across y 45% from x 61% to 63% | the card's first button, `solid`, within 8, so the two stand side by side; the ring round the school's light, in ink, at least 150 from the map |
| `<look>-map-saved` (the `map` job: the saved schools' days, R39) | 97%, 86%; 50%, 54%; across x 5% to 50% at y 63%, 70%, 77% and 85%; the boxes from 5%, 64% and 71% to 7%, 2% lower; the box from 47%, 91% to 55%, 92%; down x 70% from 25% to 28% | `sheet` within 8, over the tab bar; the grabber within 16; each row's name and "Add a school", and the first two's status shapes, at least 60 from `sheet`; the tab bar's glass within 14 of `sheet` all over, so no row shows through it; the lights over the sheet at least 60 from `mapBg` |
| `<look>-search`, `light-search-es` | iOS 27: the box from 55%, 12% to 56%, 30%; iOS 26: from 35%, 93% to 60%, 95% | the search field is on the screen: its ground, at least 8 from the page, or its prompt, at least 60 |
| `<look>-search-saved` (the `map` job: Search with nothing typed and schools saved) | down x 97% from 20% to 80%; the boxes from x 5% to 50% in each fifth from y 12% to 72% | the page beside the rows, within 8; the rows' words, at least 60 from it |
| `light-search-open-saved` (the same in the open Duo's room) | 47%, 56%; the box from 60%, 35% to 74%, 36%; the boxes from x 3% to 20% in each fifth from y 38% to 58% | the map beside the panel, `mapBg` within 8; the pill's words; the rows in the panel, at least 60 from it |
| `light-school-page`, `dark-school-page-chance` (the `map` job: any school's page, R39) | down x 98% from 20% to 90%; across y 12% from x 5% to 50%; 76%, 12% and 87%, 12%; the boxes from x 5% to 50%, y 16% to 17% and 24% to 25% | `sheet` within 8 all the way; the district line in the top row; in the same row the share button and Close, `fill` within 8; the school's name, and the day's big word or number, at least 60 from `sheet` |
| the same `duo-closed` pictures | 38%, 13% (38%, 12% with details); 6%, 54%; 41%, 22% / 18% / 21%; 50%, 21% on B only | the marker's core within 12 (with details in dark, `#6fbae1`, the approved picture's own colour under the draft's panel shadow, R23 M1); the season card's `fill` within 8; the grabber's `grab` within 16, centred on the content left of the column; on B, `sheet` within 8 where a grabber centred on the whole panel would be. No page title line (My School draws none) |
| `<look>-myschool-chance{,-delay}` (route step 6, D1 and D1b), `<look>-myschool-night` and `light-myschool-calm` (the chance's details) | 3%, 75% (the panel's margin: the rows run under the chance); the tab points at 94%; 5%, 23%; 50%, 34% | as on `-closed`: `sheet`, the tab points held to `sheet`, `mapBg` within 8, the grabber `grab` within 16 (the panel at 288) |
| the same | 43%, 17%; 46%, 18%; 40%, 17% | the chance marker's dot (`ink` `#0d0e12` / white) within 12; its ring's arc (`#12a594` / `#5fe3cc`; on `-calm`, 2%, the track there) within 16; its track (`#e6e6e7` / `#404040`: at night the track, `#333333`, under the dot's glow, the draft's own pixel there) within 12 |
| `<look>-myschool-chance{,-delay}`, `<look>-myschool-night` | across y 63%, x 5% to 45% (66% on `-delay`, one line lower) | some point at least 60 from `sheet`: the line under the chance drawn ("Not posted yet · Live · 6:50 AM") |
| `<look>-myschool-late` (an alert that starts too late to count) | `light-myschool-calm`'s points; across y 60%, x 5% to 45%; across y 70%, x 13% to 60% | as on `-calm`; some point of each at least 60 from `sheet`: the line under the chance, and the row that says no alert starts before school |
| `<look>-myschool-why`, `light-myschool-why-calm`, `light-myschool-why-late`, `<look>-myschool-why-after` (the Why page) | 5%, 4%; 3%, 75%; 3%, 94%; 90%, 15% (on `<look>-myschool-why` only: the others have no card) | `mapBg`; `sheet` twice, so no tab bar; the alert's card in `sheet`: each within 8 |
| `<look>-myschool-chance{,-delay}` | the district line; on `-delay` the late start's line; the number, its sign and the chance's line printed only | each line's ink against the draft's own, as M1's ink lines; the three new styles' lines printed until fitted |
| `duo-closed-<look>-myschool-chance{,-under,-delay}` (route step 6) | M1's Duo My School points but the season card's, the panel's ground at 2%, 75%; 38%, 13%; 39%, 15% (A) or 40%, 14% (B) | as on `-closed` and `-closed-under`; the chance marker's dot within 12; its ring's arc printed |
| `<look>-myschool-{loading,cant-reach}` (route step 8, D5) | 50%, 75%; the tab points at 94%; 5%, 23%; 43%, 17%; 50%, 11%; 50%, 31% | `sheet`, the tab points held to `sheet`, `mapBg` within 8, and `mapBg` within 8 where the marker and the callout would be (none is drawn), the grabber `grab` within 16 (the panel at 260) |
| `<look>-myschool-loading` | 15%, 34% and 37%, 39%; 40%, 34% and 85%, 39% | the bones' `fill` within 8; right of each, `sheet` within 8: the bones are 30% and 80% of the column |
| `<look>-myschool-cant-reach` | the line's two lines; 7%, 49% | each line's ink against the draft's own, printed until the new style is fitted; the button "Try again" in `fill` within 8, worked out from the lengths |
| `<look>-myschool-live` (route step 8, D6) | `-closed`'s points and four ink lines; across y 65%, x 38% to 62% | as on `-closed`; some point at least 60 from `sheet`: the update line drawn; its ink against the draft's own, printed until the new style is fitted |
| `light-myschool-named` (the `map` job, lead ruling R39: the name over the first reads' shapes) | the points of `-loading` but its bones; 37%, 43% and 15%, 47%; 85%, 43% and 40%, 47%; the district line | the two shapes under the name, `fill` within 8, and right of each `sheet`; the line's ink as on `-closed` |
| `light-myschool-slow` (the `map` job: the first reads on their way for longer than 8 s) | the points of `-loading`; across y 43%, x 5% to 60% | as there; some point at least 60 from `sheet`: the line under the shapes, worked out from the lengths |
| `light-myschool-cant-reach-named` (the `map` job: no network, and copies that say nothing of the day) | the points of `-cant-reach` but its button; 7%, 58%; the district line | as there; the button in `fill` within 8, worked out from the lengths; the line's ink as on `-closed` |
| `light-myschool-kept` (the `map` job, R39: no network, the page told from the phone's copies) | `-live`'s points and `-closed`'s four ink lines | as on `-live`: its line reads "Offline · Updated 6:50 AM" |
| `<look>-myschool-{delayed,remote,early,nothing,beside,days,evening,early-posted,note,season}` (route steps 9 and 12 to 14: D2, D3, D1c, D4, D8, D7), and `light-myschool-delayed-next` (a delay with a forecast and all the cards) | 50%, 75% (3% where a card lies there); the tab points at 94%; 5%, 23%; 43%, 17%; 50%, 31% (34% under the chance, none on `-note`); 8% at each card; 6% at the big word | as on `-closed`; the marker's core within 12, each in its own color; on `-delayed-next` the box x 5% to 35%, y 57% to 60%, some point at least 60 from `sheet`: the forecast under the day; on `-delayed`, `-delayed-next`, `-remote` and `-early` across y 12%, x 30% to 70%, some point at least 60 from `mapBg`: the callout drawn; the big word's own ink within 12; on `-evening` across y 69%, x 5% to 45%, some point at least 60 from `sheet`: the line that says how new its files are, which moves what follows it down to there |
| `<look>-callit-<state>` (R36) | 5%, 23%; 43%, 17%; 50%, 34%; the tab points at 94%; and what the state draws: the tiles at 6%, 53% and 93%, 53%; the amounts at 10%, 63% and 42%, 63%; the button at 10%, 70% (`-chosen`) or 10%, 68% (`-on`); the card over the question at 93%, 48% (`-won`, `-told`, `-detail`, `-back`, `-asks`); 3%, 86% (`-waits`, `-break`); on `-how` and `-rules` 5%, 75% alone | as on `-chance`, the closed marker's dot on `-waits` and `-won`; the bar over the `sheet`, since this page ends at its top edge; the picked tile's and the button's `solid`, the other tile's, the amounts' and the cards' `fill`, a tenth of `closed` on `-won`, and `sheet` inside the ring of the amount chosen and on what the "?" opens, each within 8. `-first-ax5`: the first two points alone |
| `light-callit-friends-{unpicked,before,looked,ten,told}`, `dark-callit-friends-looked` | the same first points and tab points; the tiles at 6%, 53% and, on `-before`, 93%, 53%; on `-unpicked` both at 68%, under Monday's card at 93%, 48% | as above: the picked tile's `solid`; after a look or 9 PM the other tile is drawn paler and not read |
| `light-callit-friends-{make,ready,join,refused}`, `light-settings-rename` | 4%, 75% | the sheet's own `page`, within 8 |
| `duo-closed-<look>-myschool-{loading,cant-reach}` (route step 8; taken in light only until route step 2, R35) | M1's Duo My School points but the season card's and the marker's; 38%, 13%; on `-loading` 15%, 26%, 40%, 32% and 32%, 26% | as on `-closed`; `mapBg` within 8 where the marker would be; the bones' `fill` within 8, and `sheet` right of the district line's |
| `duo-closed-<look>-myschool-live` (route step 8; not taken until route step 2, R35) | `-closed`'s points; across y 67%, x 30% to 52% | as on `-closed`; some point at least 60 from `sheet`: the update line drawn |
| every `duo-closed-*` but `-myschool-pick-first` and `-myschool-why` (their own rows) | x 90%, some point from 58% to 96% | at least 60 from the ground: the system's side controls drawn (tab icons, search glyph) |
| `duo-closed-light-callit-picked` (R36) | 2%, 75%; 90%, 40%; 38%, 13%; 41%, 22%; 5%, 51%; 77%, 51% | as on `duo-closed-light-myschool-chance`: `sheet`, `mapBg` under the side column, the chance marker's dot and the grabber; the picked tile's `solid` and the other's `fill`, each within 8 |
| every `duo-closed-*` but search, My School, the map and Call it | across y 4%, some point from x 4% to 40% | at least 60 from the ground: the page title drawn |
| `duo-closed-*-map` (no school picked) | down x 90% from y 58% to 96%; 90%, 40% | something of the side controls at least 60 from the map's ground; that ground, printed only |
| `duo-closed-*-callit` (no school picked) | from x 30% to 52%: y 36% to 40%, 45% to 49%, 57% to 60% | at least 40 from the ground (the glyph), then 60 (the words, the button) |
| `duo-closed-*-settings*` | across y 42%: x 2% to 4%, and x 41% to 42% | the chosen tile's ring (at least 60 from the page) at the first place with Beside the map, at the second with Under the controls (`-under`, `-chose-under`, `-kept`); the other place the page (within 12) |
| `<look>-myschool-cooked-{1,3,5,closed,show,back}` (`-back`: after a look at Settings), and `-1` at the largest of the standard text sizes (`-1-xxxl`) and at the largest of all (`-1-ax5`) | the roof of the chosen tab's house (71.5 to 76 across, 808 to 811 pt, measured on iOS 27.2), and the glass of its capsule on both sides (46 to 60 and 88 to 102 across, 805 to 825 pt) | the roof's middle shade at least 3 to 1 from every point of that glass, as the web counts contrast (WCAG 1.4.11): while the block's night lay behind the bar it turned the glass dark in the light look, its snow turned it light in the dark look, and the chosen tab did not always turn with it; now the page ends at the bar, over the panel's own ground |

The tab and tile places were measured on the small iPhone 17 Pro pictures of iOS app run
42914332720 (iOS 26.5), and hold the same in run 42898061415: the chosen capsule 20 away
from the page in light and 37 in dark, the bar 2 and 4. On another device, as on the
xcode-27 job, those lines are printed and not judged until their places are measured
there.

## The iPhone Duo

The owner's own phone is an iPhone Duo (iOS 27.1), so the app is made for it as well as
for an ordinary iPhone (the DUO LEG, Nov 11 and 12, 2026). Everything below was read from
the `xcode-27` job's log unless it says otherwise.

### Its sizes

| Shape | Points | Where the number comes from |
|---|---|---|
| iPhone 17 Pro | 402 x 874 pt, tab bar along the bottom (y 791, 83 pt high) | the app's own geometry line, macos-26 job, iOS 26.5 |
| Duo closed (outer screen) | **466 x 678 pt** at 3x (1398 x 2034 px), compact width and regular height, portrait; safe area top 0, left 0, bottom 34, right 84 | the app's own geometry line on the Duo simulator, iOS 27.1 runtime, first in run 43129256570 and in every Duo run since |
| Duo closed, the system's side controls | the tab bar stands upright on the right (x 397, 69 pt wide, the full 678 pt high); the three tabs sit in a bottom-aligned column 48 pt wide (x 394, y 444 to 654), icons only, with the search glyph at its foot (x 415, y 606, 48 x 48) | the same line: the system's own views and their frames |
| Duo open (inner screen) | **669 x 951 pt** at 3x upright (2007 x 2853 px), so 951 x 669 pt on its side | the simulator's device profile only: **not measured**, the app was never shown on the inner screen (below) |

Apple's spec page gives the panels as 1398 x 2034 px outside (the same as the simulator)
and 1878 x 2670 px inside; the simulator's inner screen is 2007 x 2853 px, the App Store
Connect picture size. The owner's own screenshots of the closed phone are 457 pt wide, not
466: which width a real phone gives is open until the app runs on it (`tools/phone.sh
--geometry` reads it there, "On your iPhone (M6)"). The content beside the side controls is
382 pt wide on the simulator; with draft 3's 20 pt margins the column is 342 pt.

### How the simulator shows each screen

- **One device type for both poses:** "iPhone Duo"
  (`com.apple.CoreSimulator.SimDeviceType.iPhone-Duo`, model `iPhone19,4`, product class
  V68, at least iOS 27.1). On the `xcode-27` image only two runtimes make it: iOS 27.1
  (24A94425) and the device-only iOS 27.2-iPhone19-4 (24B91016s); the tour boots 27.1
  first. The app is built with Xcode 27.1 (27A9275) and the iOS 27.1 SDK
  (`iphonesimulator27.1`, 24A94232; Swift 6.4); the deployment target stays iOS 26.0.
- **Two screens:** `--display=1` "LCD" (primary), the outer screen, 1398 x 2034 px, and
  `--display=3` "LCD-1" (primary-1), the inner screen, 2007 x 2853 px. A `simctl io
  screenshot` that names no display is refused ("Cannot choose between 2 displays");
  `internal` and `main` are refused the same way, `inner`, `outer`, `cover` and
  `secondary` do not exist, and `external` hangs.
- **It cannot be opened on GitHub's image.** simctl, CoreSimulator, SimulatorKit and the
  device profile have no fold, hinge or posture command; Simulator.app (whose Device menu
  may have one) is not on the image; switching the screens' power on and off does not open
  the phone (the outer screen goes to the Home Screen, the app keeps its 466 x 678 pt
  window, the inner screen stays black); and a landscape mode for the inner screen is
  refused ("No mode found"). So the inner screen is pictured once per run and is black,
  and the open Duo has no picture of its own. Apple documents three buttons for it, in Device Hub's
  window (Xcode, "Interacting with your app in Device Hub"), and no command: its page on the
  command line names none. It can be measured there, on a Mac with a screen, or on the owner's
  phone.
- **The hinge:** the iOS 27.1 SDK has UIKit's `UIHingeInteraction` (`UIHinge.h`,
  `UIHingeInteraction.h`; status unknown 0, closed 1, partly open 2, fully open 3, and an
  angle in radians). On the closed Duo simulator it reports "status 1 (Closed), angle 0.0
  radians" at every launch; on an iPhone 18 Pro it reports nothing. The SDK has no call
  that says a phone has an outside screen. The runtime's only fold file is
  `SpringBoardFoundation.framework/hinge-samples.csv`, recorded hinge angles, not a
  control.
- **The Dynamic Island** now and then shows as a black disc above the time in a picture
  (run 43204344211, three pictures in a row, gone 4 s later); the tour retakes such a
  picture (above).

### The Outside screen setting

On the Duo only, Settings has a second row directly under Appearance, drawn the same way:
the heading "Outside screen", the grey aside "When your iPhone is closed", and two picture
tiles, "Beside the map" and "Under the controls", the chosen one ringed and its name
ticked, as Appearance does. The words are the owner's (approved Nov 12, 2026: "I like the
wording") and live in the words file like every other word.

- **A, Beside the map, is the default:** the content stops where the system's side
  controls begin, and the map (from M1) runs on under them. **B, Under the controls:** the
  content runs on under them to the right edge.
- The choice is kept across launches (`OutsideScreenStore`, the key `outsideScreen`,
  `beside` or `under`; anything else reads as A).
- **On any other iPhone the row does not exist**, and Settings is M0a's (the `settings`
  pixel line above, with a forced-row negative sample that proves the line can fail).
- The tiles are the approved mock-up's two small map pictures (ground, lake, roads, school
  dot, sheet, time bar and glass circle), drawn from tokens.
- Its effect is one layout value, `SideControls` (`SnowlightCore/State/OutsideScreen.swift`):
  on a Duo, in compact width, with A, the content stops beside the controls; in every other
  case it runs under them, as on M0a. The kit reads it through `Layout/SideControls.swift`
  (`PageGround`). The plain tab uses it, and My School uses its own form of it,
  `PanelShape` ("My School (M1)" below). The DUO LEG's proof pictures (the placeholder
  ground in the chance teal under each layout) left in M1's step 8, when My School's own
  pictures took their place: at 90%, 40%, in the side column, the map's ground with A and
  the panel's with B.
- How the app knows it is on a Duo: rule 11.

### Approved Duo rulings for later pieces

The owner's rulings on the iPhone Duo (LEAD-RULINGS R14 to R17, design/app/duo/ROUND7-BRIEF.md
and the DUO LEG spec), with the piece that builds each:

- **The system's own controls, on the right** (R15): only the system's tab view, navigation
  bars, toolbars and sheets carry the app's controls, so on the Duo the system moves them
  to the right side; no custom bar anywhere; content keeps to the safe area and the layout
  margins. Every piece.
- **The Outside screen setting** (built, the DUO LEG; above). **M1 and every later screen
  with a sheet over the map** (My School and its states, Why, Call it, Map, Pick a school)
  applies its layout value.
- **Continue on Pick a school is the phone's own round glass button** with draft 3's
  chevron (owner's choice 1), on the Duo in either pose. Built: `Pick/PickScreen.swift` stands in a
  navigation stack there, with Continue as an item of its bottom bar, and the system places it at
  the foot of its side controls. The system does so only with an item that has both a symbol and a
  title (Apple, "Adjusting bar behavior on iPhone Duo"), so it is a label of both, and VoiceOver
  reads "Continue" as before. It waits, disabled, until a school is picked. Every other iPhone
  keeps the draft's wide button. The system stands the tab bar and a screen's buttons in one
  column, and makes room in it by moving buttons into a menu ("Raise the bar with iPhone Duo",
  developer.apple.com/videos/play/tech-talks/111462), so on the Duo the tabs are not in the window
  until a school is picked, nor while Pick is back for a school that is gone; the live school, the
  maps and the game are told what happens by the window itself (`Shell/RootView.swift`). The stack
  also has an empty bar at the top, 54 high from 24 down on the closed Duo; the screen is laid out
  from the window's own top, past it. Open, the panel's top lies under that bar, where iOS fades what scrolls,
  so the panel's scroll view has that effect hidden (`scrollEdgeEffectHidden`), on every page.
- **The open Duo** (R16, and the owner's ruling on round 6b): the map over the whole display and
  the page in a glass panel with Apple Maps' dimensions. Built: "The open Duo" below.
- **Band for band** (R17): every Duo screen, closed and open, is built only from mock-ups
  the owner has seen and approved, drawn from draft 3, and every later screen's proof
  pictures come in three shapes: iPhone 17 Pro, Duo closed, Duo open.
- **Open for the lead:** whether the `xcode-27` job stops being `may fail` (green in run
  43237329408, red in 43217555420 and 43226985119 when the Duo ran out of time on a slow
  runner); whether `ThisPhone` moves from the model name to the hinge; the width a real
  closed Duo gives (466 or 457 pt); and the ruled differences between the Duo pictures and
  the mock-ups (in the DUO LEG report).

### The open Duo

The owner approved the side by side of `design/app/duo/html/land-*.html`: Apple Maps' own open
layout with Apple's own dimensions, measured on the owner's phone. The map runs over the whole
951 x 669 pt display; the page floats over it at the left in the system's Liquid Glass, 400 pt
wide, 8 pt from the edges, its corner 46 pt, as tall as what it holds and at most 653 pt (a
longer page scrolls inside it), with Apple's grabber where a finger can let it down ("Panels that
move" below); the school's marker stands in the middle of
the map beside it; the tabs, the search button and the time stand at the right, where the system
puts them. Inside the panel is draft 3's page, band for band; only the grounds change: a card is a
denser layer over the glass and runs 4 pt past the column on each side, as drawn.

**Who draws what**

| Part | File |
|---|---|
| Where a panel floats, or that it does not | `State/FloatingPlace.swift` (`FloatingPlaceTests`): the width class, the window's size and the safe area, never the device |
| The glass, the grabber, the scroll kept over a fold, the colors on glass | `Panel/GlassPanel.swift` |
| How a finger moves a panel | `Panel/PanelDrag.swift`, by `State/PanelHeights.swift` |
| My School and Call it, on every phone: the map's window, and the panel at its foot or floating | `Panel/PanelStage.swift` |
| The window and its safe area, measured | `Panel/WindowRoom.swift` |

**The tabs there.** My School and Call it: their panels. Settings: its page in the panel, over My
School's map and marker. The map is whole behind each, and beside My School's panel stand the day's pill, the
round buttons and the key ("The map with the panel down" below). "Why 64%" is pushed inside the panel, with a round back button in
its corner, and the alert's card on the map beside it. Pick and Search: the panel over the whole
country ("The country behind Pick and Search", next), and on Pick Continue among the side controls.

**A fold while the app runs.** The tab, the schools and every store live above the pages, so a fold
touches none of them. Each page is one view in both layouts: it asks for its place again when the
window's size changes, the map's window in it stays the same view, and the scroll is handed over
(`KeptScroll`). Why, open over the whole closed screen, moves into the panel and back. There is
one map view: on the open Duo Settings, Pick and Search borrow it from My School, by
the rule that gives it to Call it (`MapSlotView`). A map a person has moved keeps its place (`MapHost`). What is
under a cover may be out of the window, and is then told of a fold only when it is back, so it is the
Why page itself that sees the window grow and makes way.

**What an app needs to have the whole inner screen, from Apple's own words** (read on Dec 22, 2026):

- *The iOS 27.1 SDK.* "When you build your app with the iOS 27.1 SDK, your app extends to the edge
  of the screen"; with the iOS 27 SDK it stops beside the time, and with an older one it is "in the
  center of the display, with empty space surrounding the window" (Tech Talk "Prepare your app for
  iPhone Duo", developer.apple.com/videos/play/tech-talks/111461; "Three steps to make your app
  shine on iPhone Duo", developer.apple.com/iphone-duo/prepare). So the app put on the owner's Duo
  must be built by Xcode 27.1 or later; `tools/phone.sh` says so where the Mac's Xcode is older.
- *No landscape entry in the plist.* "The interface orientation on the outer display behaves like
  any other iPhone", and "The inner display doesn't honor your supported interface orientations"
  (the same talk). So `project.yml` keeps its one upright orientation: every iPhone and the closed
  Duo stay upright, and the open Duo gives the app its room on its side by itself.
- *Not `UIRequiresFullScreen`.* Of that key the talk says: "iPhone Duo respects your supported
  interface orientations, but your app will scale on the inner display". The app has never had it,
  and `duo.window` keeps it out.
- *Layout by size classes*: the inner screen is regular in both, the outer one compact in width
  when upright (the same talk; "Preparing your app for iPhone Duo", in Apple's Technology Overviews).

Apple also describes the open Duo held upright, with the bars along the bottom; the owner's phone
does not turn that way. There, and in half of the inner screen beside another app, the window is not
wide enough for the panel and the map, and the page rests at the window's foot as on an iPhone.

**What proves it, and what does not.** The places and the colors: `FloatingPlaceTests`. The layout
itself: three pictures of the `map` job, `light-` and `dark-myschool-open-closed` and
`light-myschool-open-chance`, for which a debug key (`-tour.room open`, `Tour/TourOpen.swift`) gives
the window of the iPhone 17 Pro the open Duo's room and its regular size classes and draws it
small; the words are held to `tools/tour-words/`, and the app's own line must say where the panel
floats. Four more have the country behind the panel, with the lights of the made-up storm and no
request (`-tour.lights storm` in that room): `light-myschool-open-first`, Pick as the app first
opens, `light-myschool-open-pick`, a name typed and a school picked, `light-myschool-open-town`, a town
typed, whose list is longer than the panel, and `dark-search-open-found`.
Each of these must make one map view, make no request and find the map idle, the app must say that
the country stands in its room and how far down its key goes, and the named points are judged (from version 3; they were printed
until runs 50995571770 and 51103686792 had shown the room). Those runs showed five points wrong, all
for one cause: the iPhone stood its tab bar and Pick's Continue at the room's foot, where an open Duo
has nothing. So in this room My School has no tab bar and Continue is in the bar at the top, and the
country behind Pick has the whole height it has on a Duo. Search keeps the iPhone's tab bar there, and with it
two places for its country: the bar is 83 pt high until the tour has made its room and 64 in it, and in one of
nine runs read (51689163344) the map view was made so late that the country was laid out over the 83 alone and
stood 19 pt higher than in the others. In three of the nine the view behind a Pick picture came as late;
no bar stands there, and nothing moved. The app's line tells the two places apart, the tour says which it was, and
any other fails it. What only an open Duo shows: the system's side controls and time
there, the glass over the town's live map, a real fold, and the step from Pick to My School.
Every picture with a map is taken until two in a row are the same: a slow simulator can show a map's last
frame seconds after the map says it is idle (run 51761092669 had half of a town's streets). In run 52053824261 the last
frame never came: the engine had said it was drawn in full, and the two lower tiles stayed away in pictures 8 seconds apart. So the
app draws a map once again a second after it first comes to rest (`Map/MapHost.swift`).
So is the picture of a look switched in code: iOS turns its tab bar over some time later (run 52005964199 had it half way).

**How it differs from the drawings.** The crests and the snowfall are not in the app on any phone; the weather is the day's forecast: its snow, else its ice, else how cold it feels ("What the renders add to a status's
page" below); the map's round buttons stand on the map beside the
side controls, as on the closed Duo, not among them; the drawing's Continue stands 24 pt from the
display's foot, and the app's where the system puts it.

### The country behind Pick and Search (R36f)

The first thing a person sees on an open Duo is Pick your school, before there is a school whose
town a map could show. So the map there is the whole country, with today's lights: the app's one
map view, which later stands behind My School, over the whole display. Search has the same.

| Part | File |
|---|---|
| Where the country stands, and what is written over it | `State/CountryPlace.swift` (`CountryPlaceTests`) |
| The pins of the schools found, and the marker and name of the one picked | `Screens/PickMap.swift` (the same tests) |
| The page's map: the map view, the wordmark, the pill, the key and the pins | `Pick/CountryMap.swift` |

**The rules**

- **In free room, never under anything, and in the larger of two.** While nothing is found the panel
  is short, and the country takes the width of the display under it (x 24 to 851 of the 951): half as
  wide again as it would be beside the panel on Pick, and near twice on Search, so no part of the
  display is left empty. As the schools found, or in Search with nothing typed the saved ones, make the
  panel longer the country moves beside it, as wide as the room between the panel and the side controls (x 424 to 851). It keeps 16 pt clear of the
  panel, the side controls, the lines at the top and the key at its foot; so does My School's country, with
  no school picked, of its own panel and the side controls (`mapTabLayout`). The wordmark and the pill
  always stand beside the panel, on the middle of the room there, and the key on the middle of the
  country's. The side controls are given their 84 pt even where the safe area names less. While a name
  is typed all of it stands above the keyboard, by where the page's room ends and not by what inset
  the system reports for the keys.
- **Nothing touches the display's round corners** (about 54 pt; Apple's panel, 8 pt in with corners
  of 46, follows them): the panel keeps its 8 pt all round them, everything written over the map is
  farther from a side than a corner reaches, and so is the country. Held with a safe area at the top
  and with none.
- **The pins cost no read.** The rows hold the places the search index gives (`PickRow.spot`). Schools
  that would lie on one another are one pin, and one off this map (Alaska, Hawaii, the territories)
  has none. The picked school has My School's own plain marker and its name; one right under the lines
  at the top, as the northernmost are above the keyboard, has the marker alone.
- **What it reads, and where.** With no school, the closings and the predictions file, at the pace
  they always have (`LiveRun.country`, `LiveRunTests`), and the places file: what the lights, the key
  and the pill need; and the engine what its style names, as on the other maps. Pick tells the root
  view whether the map is seen, so folded, and on every other phone, that screen reads what it always
  did. The two forms are held by `net.caller` and `map.host`; and that the map coming or going never
  shows the live school its school again, which where Pick is back for a school the directory has lost
  would take Pick away and bring it back for ever (`net.caller`, `LiveRunTests`).
- **The outline first.** The map is made at once there, with no school archive, so the
  country's bundled outline is on the screen before anything is read, and with no network at all. So
  it is behind My School, Call it and Settings on the open Duo until the school's place is known:
  the country beside the panel with no marker on it, then the school's town (`mapKnowsSchool`). On
  every other phone those pages keep the plain ground until then. The phone keeps that place with the school
  ("The map behind My School" below), so it is a matter of the first launch at most.
- **Continue is one step.** The page changes over the map with no fade; My School takes the same map
  view, which flies to the school's place as the row has it, before the school's record is read
  (`MapFeed.expect`), or goes there at once for a person who asked for less motion. No third map
  view is ever made.

It differs from the drawing, which has a town's map there, in what the owner asked for: before a
school is picked there is no town. No locate button stands on it (there is no school to go back to),
and the map's credit, which the drawing leaves out: "© OpenMapTiles © OpenStreetMap contributors" on one small
line under the key, at the trailing end of the room (`creditTop`), over the keyboard while that is up. From this
far the map draws its own bundled lines alone, but a tap that could mean several schools zooms in to the street
map. OpenStreetMap's guidelines (read December 2026) name no distance: they ask for a credit in a corner of the
map, seen with no tap, and would rather, but do not require, that it stands only where its data does. So it
stands at every distance, as My School's does, and never comes late. It gives way to a school's
card with the key.
Search's field is the app's own on an iPhone Duo, open and closed ("Pick your school, Search and the
saved schools" below), and there in the panel, over what it finds. Its pin has no shadow.

### Panels that move (R37)

A panel that draws a grabber follows a finger between its heights and settles on one; a panel with
one height draws none.

| Panel | Its heights | The grabber |
|---|---|---|
| My School, at the window's foot (every iPhone, the closed Duo) | as drawn; let down to one row, 94 pt over the tab bar, with the whole map free above; with two or more schools saved also between the two, as high as shows their rows whole, up to half of the window; and, where the page is longer than its room, up to the top of the screen | drawn; none with no school picked, where the row is all there is |
| Call it, at the window's foot (every iPhone, the closed Duo) | the same, but let down until its first two rows, 110 pt, stand over the tab bar, and with nothing between | drawn |
| My School, Call it and Settings, floating (the open Duo) | whole at the top, as drawn; let down to the display's foot, where the same 110 pt of it stand | drawn, but on one so short that there is nothing to let down |
| Pick's sheet (every iPhone, the closed Duo) | as drawn; and up at the top, where it stands while a name is typed | drawn, but in a window so short that the two are one |
| Pick and Search, floating (the open Duo) | one: the country behind them is framed by it | none |
| The Why page | one | none; the drawing has one, which moved nothing |

**The rules**, all arithmetic, in `State/PanelHeights.swift` (`PanelHeightsTests`):

- Let go, a panel goes to the nearest height; let go by a finger still on its way, faster than 300 pt a
  second, to the next one the way it was thrown, and thrown up faster than 1200 past the saved schools to the page. A finger that has stood still for more than a tenth of a
  second throws nothing, whatever the speed of its last move, which UIKit's pan may still tell. A finger
  never takes the panel past its first height or its last, so it never leaves the screen.
- A drag is the panel's or its page's, never both, and that is settled at its first points. By the
  grabber (44 pt) it is the panel's; one that begins on the grabber itself (24 pt) is so also where the
  panel can go no farther that way, and is no tap on it. Elsewhere a pull down is the panel's where the
  page is at its top; any other drag scrolls the page where it has more to show. A panel that is let
  down comes up by a pull anywhere on it.
- A finger that starts on the live map over a panel is the map's to the end, and drags no panel and no page
  (`Map/MapPad.swift`, "The map behind My School" below); My School's panel goes down by itself as that map moves. One that starts on the panel never moves the map.
- At the window's foot, what lifts My School's and Call it's panel off its rest is still the
  system's own scroll, so its page is reached as before by a hand, VoiceOver and a keyboard; it stops
  with the panel at the top of the screen or back at rest, never between.
- What a tap brings under the tab bar comes into view by the same scroll (`PanelHeights.showing`; Call it's button that puts the
  flakes, "Call it (R36)"): up to the top of the screen, and as much farther as it takes; not at all where all of it is seen already.
- What is let down shows its first rows, My School's its one row: both grow with the reader's text size, and a page
  that was scrolled goes back to its top.

`Panel/PanelDrag.swift` hands those rules the finger: a pan of UIKit's own, which every scroll in
the panel waits for, so the two never move at once; one that runs across is a row's swipe. The
grabber is also a button: a tap turns the panel over, and VoiceOver reads it by what that does,
"Lower the panel" or "Raise the panel". For a person who asked for less motion the panel is at its
height at once. `UITests/PanelDragTests.swift` drags My School's panel and the glass one in the open
Duo's room, throws one, taps both grabbers, and folds the phone while a finger holds the panel
(`-tour.room folds` folds it under a finger that stays two seconds): a panel that goes away lets go of
the drag, so the next one stands as drawn and its grabber answers. For these the room stands at its own
size (`-tour.roomSize whole`: 951 x 669 from the screen's top corner, the glass panel on the screen and
the rest past its edge), not drawn small as for the pictures: in a window drawn small, which only the
tour makes, the test never found the grabber to be tapped (iOS app run 51200440789). How it feels under
a thumb only a phone shows.

## My School (M1)

M1 turns approved draft 3's "My School, closed" into the app's first real screen, copied
band for band (LEAD-RULINGS R17): the same order, sizes, gaps, type, colours in light and
dark, and words. Every value is the build spec's (`design/app/build/m1-my-school.md`, SPEC
r5, in the lead's notes, not in this repository), each traced to a line of the draft or
written as a difference the lead ruled. The screen is handed its model by the live school ("My
School, live" below), or by the debug tour, whose fixtures the pictures here are made of
(`Shell/RootView.swift`); a tour launch with no fixture shows the tab with no school picked.

**With no school picked** My School is the map of the whole country with the row "Pick your school" at its foot, which opens Pick
(`MySchool/NoSchoolMap.swift`; "The map with the panel down" below). Call it says what it will show, with its own glyph and one
button that opens Pick (`Shell/NoSchoolTab.swift`, the words in `ShellModel`), centred in the free room as
Apple's ContentUnavailableView is, and Settings has a row for it, "Pick your school",
where the saved schools will stand. A person meets them after "Not now" on Pick, which
else covers the window from the first launch until a school is taken, and again once the last one is removed in
Settings or none of them is in the site's directory (`RootView.showsPick`). With a
school picked, a window with no room for the panel shows the tab's name alone (`Shell/EmptyTab.swift`).

### The screen

Back to front, as the draft stacks it: the map's window (the map's plain ground, its top
fade, the school's marker and stem, and over the marker the callout, in the system's glass,
with the school's name and its status chip); the panel's ground; and the system's own scroll
view holding the panel (top corners 38, its grabber, "Panels that move" above), whose content is the
district line in a row of 36 pt, the school's name, the status word with the day's forecast at its right,
the day row (the day, the draft's clock glyph and Posted), the details line when the school posted any, and
the cards: the other posted days, the next day's chance, the season, and the schools around ("What the
renders add to a status's page" below). The page ends at the tab bar's top edge, and under the bar lies
the panel's own ground, as on Call it (`endsAtBar`, `Panel/PanelStage.swift`). iOS 26's bar takes the tone of its glass, and whether it is
dark or light, from the scroll view that lies behind it, and goes by what that holds, not by a ground drawn over it: a black card under that ground turned
the bar gray over a white page, and its tabs could not be read, whatever color they were given. So there the scroll view itself ends at the bar, and the page
fades in the 8 pt over it; on iOS 27, whose glass goes by what is seen, the page runs on and fades behind the bar's first 16 pt.

Three states are built, on the iPhone and on the closed Duo:

| State | Approved picture | Shapes | Tour fixture |
|---|---|---|---|
| S1, closed, the status only | `d3t/out/myschool-closed-{light,dark}-screen.png`; `duo/out/closed-myschool-{light,dark}.png`, `closed-myschool-under-{light,dark}.png` | iPhone; Duo closed Beside the map (A) and Under the controls (B) | `tour-closed` |
| S2, closed, details known | `d3t/out/myschool-closed-details-{light,dark}-screen.png`; `duo/out/closed-details-{light,dark}.png` | iPhone; Duo closed A | `tour-details` |
| S3, closed for tomorrow, after 3:30 PM | none of its own: S1's drawing with tomorrow's words | iPhone | `tour-tomorrow` |

Where the panel rests and where the dot sits come from the room alone, through
`SnowlightCore/State/PanelPlace.swift`:

- **`PanelShape`**: `.bottomBar` (the tab bar along the bottom: every iPhone; the open Duo's
  panel floats instead, above), `.outsideBeside` (the closed Duo, Beside the map: the panel stops
  where the system's side column begins) and `.outsideUnder` (the closed Duo, Under the
  controls: the panel's ground runs on under the column, its content stays in the safe
  area). `panelShape(outsideScreen:widthClass:)` takes the same two inputs as
  `SideControls`.
- **`PanelPlace.clear(ofTop:)`** keeps the dot and its callout in the window where one is too short for the
  drawn rest: the dot stands as much lower as the callout needs to be 8 under the safe
  area's top, and the panel only where less than 100 pt of map would be left between the two, the least that is drawn over the
  tab bar; so on the smallest iPhone the phrase of "How cooked are you" is over the tab bar on a storm evening. On a 375 x 812 pt iPhone the callout would else reach the time, and in a window 669 pt
  high whose panel does not float the dot would stand above it (`PanelPlaceTests`). The 17 Pro and the closed Duo keep their places. My School's content keeps
  to the readable column there (rule 10), as Call it's does.
- **`panelPlace(shape:details:windowHeight:bottomInset:safeWidth:)`** gives the panel's rest,
  the marker's place, the margins, the grabber's centre and the callout's limits. The panel
  rests the draft's full content and its drawn gap above the room's bottom (the tab bar's top
  on the iPhone, the window's bottom on the closed Duo), so it rests where the draft draws it:
  260 (240 with details) on the iPhone 17 Pro, 140 (114) Beside the map and 134 Under the
  controls on the closed Duo, with the dot at 151, 140, 87, 84 and 85. Under the controls
  with a details line has no drawing (RD-19): from route step 13 on, when most closings have
  one (their reason), the panel rests there as with the status alone. It reads no text size: at the
  largest text the panel rests where it does at the standard size and its content scrolls.
- Every length is a band of `State/Bands.swift` (119, 25 of them the chance's from route step 6, 6 the first read's and the update line's from step 8, 4 the other states' from step 9 and 19 the other days' from step 12, with the bones' two widths as shares of the column, `BandShare`), every colour a token of
  `State/Tokens.swift` (56, light and dark) or a line of `State/Shadows.swift`, each with
  its line in the draft beside it (`BandsTests`, `PanelPlaceTests`, `TokensTests` hold the
  written tables). The type styles (`SnowlightKit/Tokens/TypeStyles.swift`) are the draft's
  at the standard size and grow with the reader's text size, each anchored to a system
  style; their letter spacing was measured against the draft's own ink (LEAD-RULINGS R21
  B1), and their figures are the proportional ones the draft draws (R22 F1).

### The model and its families

`mySchoolModel(_:)` (`Screens/MySchoolModel.swift`) makes, from one `MySchoolInput` (the
school, its zone and the viewer's, its record, the closings and season files, and the time),
everything the screen may show: the tabs, the callout, the header, the big status, the
season card and the panel's rest. A screen model arranges words and types none: the site's
lines come from `Words/SchoolLines.swift` (the site's `statusLine`, `statusLines`, `kindOf`,
`seasonLine` and `splitName`, ported, and the two ruled lines `districtLine` and
`seasonCard`), and the app's 19 words of M1 (the 12 month names, "Grades", "closed",
"delayed", "since" and three separators) are typed in `Words/AppWords.swift` and listed in
`tools/app-words.txt`. What the renders add to the closed page is in "What the renders add to a
status's page" below. Two golden families hold the model to the site:

- **`school-view.json`**: 4,008 cases in four blocks (the six closings fixtures at every
  school, six school zones and twelve times; 30 one-change mutations; five season files;
  four kinds of school by five grade forms), each the site's own `schoolView` answer.
  `SchoolViewTests` gives the same answer for every case, string for string;
  `MySchoolModelTests` proves over every case that each shown word is one of the allowed
  kinds, that the big status is the site's map light, and that the drawn lines and `held`
  together are exactly the site's lines; `MySchoolClockTests` sweeps the clock in five
  zones with the viewer in another.
- **`school-names.json`**: 56 made-up name forms, the site's `shownName`, `districtShown`
  and `schoolView`'s name and campus. The names come in the form the site shows them (server
  piece S3); the app ports only the site's cut of the campus off the name
  (`SchoolNameTests`).

From step 1b of the route to the owner's phone the input also holds the predictions file
(`MySchoolInput.predictions`), and the model gives the site's chance (`chance`: its number
and its line, from `Words/ChanceLines.swift`, for the first of today and tomorrow that no
posted row decides and that is not under way). What leads, first match wins (PLAN section
4): the big status; else the chance (`Lead.chance`, drawn from route step 6 as D1 and D1b:
"The chance (route step 6)" below); else the other posted day; else the line that nothing is
posted (route step 9, "My School's other states" below); else,
with no closings file had, the line that says the data cannot be reached; and before the
first reads end, nothing of the school but loading (route step 8, "The first read, can't
reach and the update line" below). The chance's late start is drawn under a leading chance (D1b) and,
from route step 12, in the card of a chance that does not lead (D1c). The model's `nextChange` is the site's panel's next turn
(`Days/PanelTurns.swift`): the earlier of the chance's (7:30 AM, or the buses) and the
map's; or the next moment a word of the chance's details turns, where that is sooner. The school's zone the app will hand the model is the one the panel tells from the
file (`toldSchoolZone`), the unread mark of its state while none is read. The viewer's zone
is the phone's where the app's zone check accepts it (`MySchoolInput.viewerClock(phone:)`,
route step 1c), and none otherwise: the model then tells no time on the viewer's clock (no
Posted), where the site would tell it in UTC. A third family holds all of it to the site:

- **`school-chance.json`**: 226 cases, `schoolView` as watchSchool shows it over the four tour
  fixtures by the examples predictions file and by none, and from step 6 over `tour-chance` by
  D1's file, the examples file with Tuesday's chance of a late start at 0, which
  `tour-chance-no-delay` holds (`MySchoolChanceTests`: the zone, the chance and its late
  start, the decided days, the lines and the lead, the next turn, and the words, which are
  those of the same input with no file, the chance's own and the weather of the status's day;
  from step 6 also that a leading
  chance, and only a leading chance, is drawn with its chip and its rest, the season card
  held and not handed, a chance that does not lead held (alone where it has no late start:
  `tour-closed` by the examples file with Wednesday's chance of a delay at 0), and that
  `tour-chance-no-delay`'s predictions file is the family's own D1 file).

The three tour fixtures of M1 (`Fixtures/tour/{tour-closed,tour-details,tour-tomorrow}.json`,
made once from the pipeline's synthetic files and the source from then on) show "Synthetic
Middle School B" in "Synthetic District One". A fourth, `tour-chance.json` (route step 1b), is
`tour-closed` with that school's row taken out of Tuesday's closings, the pipeline's examples
predictions file under the key `predictions`, and the school zone that file gives (Chicago):
its chance of 62% for Tuesday leads, with a 21% chance of a late start: D1b's pictures (route
step 6). A fifth, `tour-chance-no-delay.json` (step 6), is `tour-chance` with that district's
chance of a delay on Tuesday set to 0, so the site gives no late start: D1's pictures; it
reads in no golden family (its answers are `tour-chance`'s but the late start,
`MySchoolChanceTests`). `tour-late.json` is `tour-chance` at 6:55 AM of its Tuesday, with that district's two
days taken from the pipeline's late-alert file (`late_alert_predictions.json`): a chance of 1% that leads,
and an advisory from 10 AM; its sentence is one the `late-alert` golden family has
(`TourWordsTests`). `tour-after.json` is `tour-late` with that day right after a winter closing instead: a
forecast high of 20 degrees, a chance of 14% and a storm watch out. `tools/sync-fixtures.mjs` writes them into
`Tour/TourFixtures.swift`, each as one base64 string inside `#if DEBUG`, and `--check` fails
on any difference; `tools/build.sh` fails when the Release app holds any fixture's whole
base64 text or its name. `-tour.fixture <name>` (and `-tour.zone <IANA name>`, the viewer's
zone) read one through `MySchoolInput.decode(_:viewerZone:)`, as the app will read its input;
from route step 8, `-tour.read loading|unreached|live|slow|cut` hands it at a point of its reads
(`MySchoolInput.reading`, `withNoLiveFile`; "The first read, can't reach and the update line").

### What is held

The draft draws one state of the site's My School, and sheet D the others; what the site says
and no built step draws yet is kept in the model and drawn nowhere, so nothing is lost without
a trace.

- **`MySchoolModel.HeldLead`**, why nothing of the day is drawn: `unsaid` (nothing can be said of the day: the school has no
  day now by any clock the app has, the closings file is for another edition of the directory
  than the school's record and the file before it has nothing posted for the school, or the site's
  own formatters refuse the row's line, so the site
  shows none; the app never says then that nothing is posted). A delay, remote learning, an
  early dismissal and a day with nothing posted were held until route step 9 and are drawn from
  it (`Lead.posted`, `Lead.nothing`: sheet D's D2 and D3), and the other of today and tomorrow
  where only it is posted from step 12 (`Lead.other`: D4d). The chance (no row for the status day, and the site gives a chance)
  was held from route step 1b and is drawn from step 6 (`Lead.chance`, D1 and D1b); what was
  `loading` until step 8 (no closings file the site accepts is had) is drawn from step 8 as
  two leads of their own, `Lead.loading` (the first reads on their way, D5) and
  `Lead.cantReach` (the first reads ended with no closings file and no chance to lead, D5);
  a held lead is D3's page without its line and its day: the plain marker, the name, the season
  card and the update line, as the site's panel then stands with no status line. Until the lanes
  were joined it showed the plain tab (LR-5 rule 1), a page with nothing on it but its title.
- **`MySchoolModel.HeldPart`**, the parts of what the site says that the screen does not
  draw: `name` (the record has no shown name) and `season` (the season card under a leading
  chance: the approved chance page draws none, LEAD-RULINGS R27 Q2 (b), so the model hands none
  there; route step 6). The lines of the other posted days, and a chance beside a status with its
  late start, were held until route step 12, and "Checked by Snowlight", the reason and the
  campus until step 13; they are drawn from them ("My School's other states" below).

So with route step 14 every lead and every part of a day the site tells is drawn (the build
spec's A12, as LEAD-RULINGS R36 holds it), each from a drawing the owner approved. What is still
held on a phone: `unsaid`, a day the app itself cannot tell (the school's zone comes with the
predictions file, so where that file was not had, from 3:30 PM until the whole country is on one
day again), whose page stands without a status; `name`, a school whose record has no shown name
(server piece S3 gives it); and one ruled omission,
`season` under a leading chance, which real data reaches on every day the chance leads and which
is never drawn, since the owner approved the chance page without a season card (R27 Q2 (b), R28).
LR-18's neighbour reason stays out of the app altogether.

### The ruled differences

What a person sees differ from the approved pictures, each ruled by the lead (the build
spec's section 3; LEAD-RULINGS R17 to R23), and nothing else:

- **Data the app does not have:** no map picture in M1 (a plain map-coloured ground with
  the marker and the callout; the live map stands there since R36, but not in the tour's
  pictures, which make no request); no snowfall; in the place of the drawn temperature the word has the day's
  forecast beside it: snow, else ice, else how cold it feels; no strip of school days until the season file has the days, the card being 54 pt
  shorter without it (both in "What the renders add to a status's page" below); no crests (the callout's own
  no-crest form, and the header's tile left out, so the district line starts at the content
  edge); made-up names, the callout showing the same whole name as the header.
- **Words that are the site's:** the details line is the site's sentence ("No buses.
  After-school activities cancelled."); the district line is "<district> · Grades <grades>"
  when the school has a district and grades (with a no-break space between "Grades" and them, so
  that a line too long for its room breaks at the dot), the district alone when it has no grades the
  site reads, and the site's own kind line for a private, charter or virtual school; the day
  line is "Tuesday, January 12" (the site's weekday, the app's month table, approved through
  the draft).
- **What the system draws:** the callout's glass (Liquid Glass), the tab bar with only the
  draft's four icons and the chosen one's ink (black on light glass, white on dark, whichever look the app is in:
  iOS turns the glass by what lies under it, iOS 26 by what the scroll view there holds; `RootView.colorTabs`), the search button with the system's magnifier, the status bar (the
  tour's override: 6:55, or 4:15 for tomorrow), the tab bar's soft shadow on the panel around it, the home indicator (never in a
  simulator picture); on the closed Duo the system's side column, icons only. The panel is
  our own scroll view, not a system sheet, and does not snap in M1.
- **The system's font:** with the whole line's width held to the draft's, the letters of the
  system's font still sit a little apart from the draft's own (R21 B1, R22 R3-S1).
- **The closed Duo's width:** the simulator's closed Duo is 466 pt wide (382 pt of content),
  the mock-up 457 (373); the margins are 16 as drawn and the extra 9 pt widen the content
  only, so the grabber, centred on the content, sits 4.5 pt right of the mock-up's.

### Our drawings: the glyphs and the app icon

The draft's own glyphs, never system symbols, for the three tabs (filled when chosen, line
when not) and the clock beside Posted: 7 files in `SnowlightKit/Glyphs.xcassets`, each the
draft's SVG flattened to one filled path, template images that keep their vectors. Search
keeps the system's magnifier, and the share button has Apple's own drawing, which the draft's is after.

| Asset | File | `viewBox` | sha256 starts |
|---|---|---|---|
| `glyph.school.fill`, `glyph.school.line` | `schoolFill.svg`, `schoolLine.svg` | 0 0 24 24 | `d618746cbafad13c`, `bab156c5d9e16a40` |
| `glyph.pick.fill`, `glyph.pick.line` | `pickFill.svg`, `pickLine.svg` | 0 0 24 24 | `8c33a32f77f7033b`, `c300c9392e36aa0c` |
| `glyph.gear.fill`, `glyph.gear.line` | `gearFill.svg`, `gearLine.svg` | 0 0 24 24 | `22ae04d623a3274b`, `1a71f01a36040100` |
| `glyph.clock` | `clock.svg` | 0 0 20 20 | `c91060d4fe959d78` |

Their names live only in `Shell/Names.swift` (`GlyphName`), which hands out two images: the
tab icon (`Image(_:bundle:)` inside the tab's `Label`, whose title is the model's word) and
the decorative clock (`Image(decorative:bundle:)`, which VoiceOver never names). `check-ios`
rule `glyph.flat` keeps every `.svg` under `ios/` one plain filled path: one `<path`, one
`fill="#000"`, and no mask, variable, `currentColor`, stroke, transform, style or opacity.
The tab icons are drawn at 24 pt, the draft's size (step 5's pictures).

The app icon (`App/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png`) is the site's logo 8,
the snow crystal over the hill (the owner's pick): the site's own `web/scripts/logo/icon.svg`
drawn at 1024 px by the site's own `draw()` at commit `cfcfaf91`, 1024 x 1024, no alpha,
23,365 bytes, its pixels' sha256 starting `e4ac5472c0c66626`. Shrunk to 180 px the site's
way it equals the site's `apple-touch-icon.v2.png` byte for byte. `project.yml` names it
(`ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon`); both builds compile it.

### The pictures, the words and the UI test

The macos-26 job's tour takes 7 pictures of My School on the iPhone 17 Pro:
`<look>-myschool-closed`, `-details` and `-tomorrow`, light and dark, and
`light-myschool-closed-ax5`, the closed screen with the reader's text at its largest
(`-UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL`), judged by
eye for one thing only: nothing cut, nothing overlapping, the panel scrolls. The draft draws
no large-text layout, so it follows LEAD-RULINGS R24 and Apple's Dynamic Type guidance, and
nothing changes at the standard size: the day row keeps the day, the clock and Posted side
by side when they fit and otherwise puts Posted (clock and time) on its own line under the
day, which wraps only at spaces (`ViewThatFits`, `MySchool/StatusBlock.swift`); the clock
grows with Posted's text (`@ScaledMetric`, 14 pt at the standard size); the callout's text
stops growing at `xxxLarge`, the system's own cap for its map and bar controls, its capsule's
38 pt is a minimum height, and a name too long for its room ends in an ellipsis so the chip
stays whole on screen (`MySchool/SchoolCallout.swift`); VoiceOver still reads the whole name.
On the iPhone 17 Pro the capped callout fits its room whole, "Tuesday," stands over the tab bar, and
Posted's line comes as the page scrolls. At the accessibility sizes the district line has the
whole width and may break at every space (`ShownText.loose`), and the share button a row of its own under the
day (`MySchool/SchoolDay.swift`). The xcode-27
job's Duo tour takes 6 (`duo-closed-<look>-myschool-closed`, `-details` and
`-closed-under`). From route step 6 the iPhone's tour takes 4 more and the Duo's 5 more, of
the chance ("The chance (route step 6)" below), and from step 8 6 more on the iPhone, of the
first read and the update line, and 2 more on the Duo, of the first read in light, the other
four waiting for route step 2 ("The first read, can't reach and the update line (route step
8)" below), from step 9 8 more on the iPhone, from step 12 8 more and from steps 13 and 14 2 more each ("My School's
other states" below), with the late alert 3 more ("The chance's details and the Why page (R36)" below), and of a closed day with
all its cards 8 more and the Duo's 1 ("Under a closed day" below): 48 of My School on the
iPhone and 32 Duo pictures in all (two of them Pick's, one the saved schools', one Call it's). Each picture's words file
(`tools/tour-words/<picture>.txt`, `tools/tour-words/duo/`) holds the model's words; a line
may end in a space the draft draws, which `tools/.editorconfig` keeps editors from trimming.
Under the chance the model hands no season card (it is held), so no view can draw one there
and the chance's words files hold none of its words. The pixel lines are in the table under
"The workflows".

The UI test (`UITests/MySchoolTextTests.swift`, target `SnowlightUITests`; run by `tools/ui-test.sh`
on the `ui` job only, unsigned, on a simulator of its own) launches the six pictures of S1 to S3,
from route step 6 the four of the chance, and from step 8 the six of the first read, the line that
says the data cannot be reached and the update line, with the tour's arguments and reads every
element's label and value, as VoiceOver groups them. Every grouping line of
`tools/tour-words/ui/<picture>.txt` (one element per line, its model words separated by a tab,
joined by the system's joiner) must be read once, and nothing else may be read but the words of
`tools/tour-words/system/myschool.txt`; an asset name never. VoiceOver reads the callout as one
element (the name, then what the chip says), the district line, the school's name as a heading, the status
block as one element (the site's "Closed today" in place of the word, then the day, Posted and the
details) and the season card as one, and the panel's grabber as a button by what it does; the map's
ground, the marker, the stem and the clock are decoration. Under the chance (route step 6) it reads
the callout (the name, then what its chip means, "62% chance of no school Tuesday", as over a closed day
"Closed today" or "Closed tomorrow"; the pie is decoration), the district line, the name, and the chance as
one element: "62% chance of no school Tuesday" for the number, its sign and the line under them, and, under
D1b, the late start, then the line under it ("Not posted yet · Live · 6:50 AM") as one more. What is drawn
short is read whole, "6 to 9 inches" for "6 to 9 in" and "4 hours 46 minutes" for "4h 46m"
(`SnowlightCore/Words/SpokenWords.swift`, of words the app has already). The number of UI tests run must equal `tools/ui-test-count.txt` (68: the six of S1
to S3, the chance's four, step 8's six, the map's UI test of M3, Call it's thirteen, four of them about friends, the fourteen on Pick,
Search, the saved schools, their pages and the next day's Why, the eight on the map, the eight that move the map behind My School and Call it, the four that drag the panels, the two of "How cooked are you" and the two on an iPad). Under
step 8's loading the tab bar's names, "Loading" and the grabber are read (the bones draw no word;
lead ruling R36d); under can't reach, the owner's line, what happens next, the button "Try again" and the grabber; under the update line, the closed screen's elements and the
line as one more.

### The chance (route step 6)

Step 6 of the route to the owner's phone draws the chance where it leads (no row posted for
the status day, and the site gives a chance), as sheet D draws it: **D1**, the chance, and
**D1b**, the chance with the site's late start under it (`design/app/sheet-d/html/`
`d1-chance-*`, `d1b-chance-delay-*`, `duo-d1-chance-*`, `duo-b-d1-chance-*`,
`duo-d1b-chance-delay-*`), which copy approved draft 3's "My School, chance"
(`premium/d3t/myschool-chance-light.html`, "HC") and its Duo mock-up
(`duo/html/closed-chance-light.html`) with what this route cannot fill left out. The owner
approved both, D1 in both Duo layouts (LEAD-RULINGS R28). Real data reaches it from
step 11 ("My School, live" below); the debug tour hands the screen the model of a fixture.

| Part | As drawn | The app |
|---|---|---|
| The panel's rest | 288 on the iPhone (HC:9), 140 Beside the map and 134 Under the controls on the closed Duo (the status page's rests) | `PanelRest.chance`, `PanelPlace` (`chanceRestAboveBottomBar` 503 above the tab bar's top) |
| The marker | a 34 pt ring of the chance round the dot, its arc from 12 o'clock as long as the chance, on a white disc with a hairline and a shadow by day; the dot `ink` 12 pt by day, white 16 pt with a dark ring and a glow at night (JS:42-46, :157-166; CSS:226-236) | `ChanceMarker` (`MySchool/SchoolMarker.swift`), its colors `Shadows.chanceRing`, `chanceDisc`, `chanceCore`; the stem stops 17 above the dot (JS:165) |
| The callout's chip | "62%" after a 14 pt pie of the chance, 7 and 10 in, on the chance's tint with a 1.2 pt ring (CSS:244-248, JS:49-55, :174) | `CalloutForm.chance`, `ChancePie` (`MySchool/SchoolCallout.swift`), `Shadows.chanceChip`, `chancePie` |
| The badge's row | the "High chance" badge's box kept, hidden, so the number sits where drawn (owner question 6 waited then) | the badge from 50% (R36, below), in a row of `chancePillRow`; no row under 50% |
| The number | "62", 82 pt heavy, line box 68, 3 left of the edge (HC:16); its sign 36 pt bold, 4 right of it, 1 below its top (HC:17) | `ChanceBlock`, type styles `chanceNumber`, `chancePercent` |
| The line | "Chance of no school Tuesday", 20 pt semibold, 8 below (HC:22) | type style `chanceLine` |
| The late start (D1b) | "21% chance of a late start instead", the draft's grey line, 15 pt, 12 below (D1B:67, HC:24) | `panelLine`, `ink2` |
| The season card | none: the approved chance page draws none (R27 Q2 (b)) | none handed: held (`HeldPart.season`), a ruled omission |

Its words, each the site's own or the app's list: the chip and VoiceOver's reading of the
number, "62%" (`format.chance`, `web/src/copy-format.ts:275`; `ui/ChanceSection.svelte:133`
reads `{chance.number}%`); "62" (`chanceFormat.chanceNumber`, `copy-chance.ts:492`;
`app/chance.ts:1510`); "%" (the app's word, LR-10, `tools/app-words.txt`); "Chance of no
school Tuesday" (`chanceOn`, `copy-chance.ts:487`, its `noSchool` `:43` and `weekday`
`:481`; `app/chance.ts:1511`); "21% chance of a late start instead" (`delayInstead`,
`copy-chance.ts:764`; `app/chance.ts:1596`). The name and the district line are M1's.

The pictures: `<look>-myschool-chance` (D1, `tour-chance-no-delay`) and
`<look>-myschool-chance-delay` (D1b, `tour-chance`) on the iPhone 17 Pro, light and dark;
`duo-closed-<look>-myschool-chance` and `-chance-under` (D1 in A and B) and
`duo-closed-light-myschool-chance-delay` (D1b in A) on the closed Duo; the status bar at 6:55, not at the
drafts' 8:14, since the page says "Live · 6:50 AM" of its file. Their pixel lines are in the table under "The workflows". The side by side
(LEAD-RULINGS R17.2) puts each full-size picture (`ios-screens-full`; the Duo's from the
xcode-27 job, `ios/out/full/duo/`) beside its sheet page at the same 3x: `d1-chance-<look>`,
`d1b-chance-delay-<look>`, `duo-d1-chance-<look>`, `duo-b-d1-chance-<look>` and
`duo-d1b-chance-delay-light`, rendered with the fixtures' words so that only the ruled
differences below remain; a Duo picture the simulator loses waits for the next push (R30).

**The differences from the drafts**, besides M1's ruled ones (no map picture, the system's
glass, tab bar and side column, the system's font): the fixtures' words ("62", "Tuesday",
"Synthetic Middle School B") in place of the sheet's made-up ones ("64", "Wednesday",
"Wrenwood Hill School"); on the closed Duo the simulator's 466 pt in place of the mock-up's
457 (M1's ruled difference); and, since R36, the parts the approved chance page draws and
sheet D left out ("The chance's details and the Why page" below).

**Measured in the drafts' renderer** (Playwright 1.63.0's Chromium, 3x, the sheet's pages with
the fixtures' words, every box read with `getBoundingClientRect` and every ink line off the
3x picture as `tools/pixels.swift` reads the app's), against what the bands give the app, in
points from the window's top leading corner:

| Part | D1, D1b on the iPhone (402 x 874) | Duo A / Duo B (457 x 678) | The app |
|---|---|---|---|
| The panel | top 288; grabber 183 to 219, 295 to 300 | top 140 / 134; grabber 168.5 (centred on the content) | rest 791 - 503 = 288; 140 / 134 (`panelPlace`); grabber M1's |
| The district line | row 310 to 346, its line 318 to 338; ink 20.74 to 263.27 | row 162 / 156 | M1's header at the rest + 22 |
| The name | 355 to 382 | 207 / 201 | M1's |
| The badge's row | 394 to 420 (hidden) | 246 / 240 | `chanceHeroGap` 12, `chancePillRow` 26 |
| The number | box 17 to 116.6, 430 to 498; ink 19.86 to 116.41 | 282 / 276 | `chanceNumberGap` 10, `chanceNumberLeading` -3, line box 68 |
| The sign | box 120.6 to 152.1, 431 to 467; ink 121.98 to 151.10 | 283 / 277 | `percentGap` 4, `percentTop` 1, line box 36 |
| The chance's line | 506 to 531; ink 20.58 to 270.14 | 358 / 352 | `chanceLineGap` 8, line box 25 |
| The late start (D1b) | 543 to 563; ink 20.92 to 251.40 | 395 (A) | `delayGap` 12, `delayLine` 20 |
| The marker | dot 175, 147; ring 158 to 192, 130 to 164; core 12 (day), 16 (night); stem 174.5, 117 to 130 | dot 175, 87 / 85 | `markerAboveRestBottomBarChance` 141; M1's Duo dots; `chanceGauge` 34; `chanceStemEnd` 17 |
| The callout | 34 to 316.2, 79 to 117 (282.17 wide): the name 187.58 wide, the chip 243.58 to 311.17, 85 to 111, its pie 250.58 to 264.58, 91 to 105 | 19 / 17 | M1's callout, 30 above the dot; `chipChanceLeading` 7, `chipPie` 14, `chipPieGap` 5, `chipPadding` 10 |
| Colors at the pixel lines' points | the dot `#0d0e12` / `#fefefe`; the arc `#12a594` / `#6ae5cf`; the track `#e6e6e7` / `#404040`; the map `#e6ebf2` / `#000000`; the grabber `#d4d5da` / `#55575f`; the panel `#ffffff` / `#1b1c21` | the dot `#0d0e12` / `#fbfbfb`; the arc `#12a594` / `#60d4c0` (A), `#62d6c2` (B); the column the map's (A) or the panel's (B) | the tokens and `Shadows` lines above |

**Not fitted yet:** the three new type styles' tracking (R21 B1's method needs the
simulator's own ink): each is the CSS value moved as the measured style nearest in size and
weight moved. Their ink lines (the number, the sign, the line) are printed against the
draft's own ink and not judged until the first macos-26 run's pictures fit them; the
district line and the late start's line, in styles already fitted, are judged.

### The chance's details and the Why page (R36)

Under the chance the page now shows what approved draft 3 draws there
(`premium/d3t/myschool-chance-light.html`), and "Why 64%" opens the draft's Why page
(`why-chance-light.html`) over the whole screen. The card of a next day's chance under a status has the same
link, and it opens the same page. Its bar is the system's own navigation bar (R15),
so its back button is the system's glass circle at the top left on an iPhone, and on the closed Duo
it goes where the system puts its side controls, as the approved Duo page
(`duo/html/closed-why-light.html`) draws it. The page's panel meets those controls as My School's
does, beside them or on under them (`PanelShape`). **Only what the site itself says today is
drawn**; a part it has no fact for is left out. A calm day, which is most days,
has its number, "Why 2%", and one row: "No winter alert".

**Few words stand open on the Why page.** A row is its title, its number and at most one short line. The first
sentence of the reason stands under the chance. The sentences after it, each part's own sentence with what a joined part
adds together, what did not move the chance (behind "All together") and what the bus hour is (behind "Bus hour") each open
with a tap on their row, which then has a small arrow (`WhyFold` in `MySchool/WhyPage.swift`). VoiceOver says them with the
row, open or closed. No word is left out or changed: `ChanceDetailLines.parted` cuts the site's reason after its first
sentence, and `ChanceDetailsTests` puts the two back together for every made-up day. `<look>-myschool-now-why-rows`
(`-tour.why rows`) has every row open, and a UI test taps one.

The facts come from the predictions file alone, read by `Files/ChanceDetailFile.swift` with every
check of the site's `data/forecast-detail.ts` and `data/night.ts`. The sentences are the site's
(`Words/ChanceDetailWords.swift`, from `copy-chance.ts`), put together as the site's
`app/steps.ts` does with no standing file read (`Words/ChanceDetailWhy.swift`). The golden families
`chance-details` and `late-alert` hold all of it to the site's code, and on Dec 22, 2026 the day's
real file gave the site's own answers for every district and one private school in forty, at two
times: 37,560 of 37,560.

| Drawn | Shown when | What it says |
|---|---|---|
| "High chance" | from 50% | the drawing's badge, with the chance's pie |
| The cold beside the number | the chance's own sum states a wind chill | "−4°", "Wind chill at the bus stop". No other cold is shown here: how cold it feels at 7 AM (`feels_7am`, on a day a school of the district is closed) stands beside a posted day's word alone |
| The bus hour beside the number, and its row on the Why page | the sum states no wind chill, and the weather file has 7 AM of that day | "19°", "Bus hour, 7 AM", and on the page "Bus hour", "19° at the bus stop", "7 AM" and, behind a tap on that row, that every school's bus hour is taken as 7 AM ("What is outside now" below) |
| "Snow forecast in 4h 46m" | the night's chart shows and its snow is ahead | counts to the start of the first hour with new snow at every public school of the district; else the site's "Up from 41% at 5 PM" stands there |
| The bars | exactly while the site shows its night chart | an hour a bar: how much the site's chart (the least new snow at any public school by then) grows in that hour, so heavy hours are tall; no bar says an amount. VoiceOver reads the site's own sentence |
| The rows | what there is | the snow and its heaviest hours, the ice, the day's alert ("Active", or "Over" where the file says it is) or that there is none (none before school, where one starts later that day), and that school was said to be on |
| The Why page | the site gives a why | the alert’s card (none where the file says the alert is over), the site's one plain reason, what comes hour by hour, "Not posted yet", and the parts that add up to the chance |

**An alert that starts too late to count.** A winter alert counts for a school day when it starts
before 9 AM on it. Where the file names one that starts later that day (`why.alert_from`,
`docs/predict.md`), the Why page says which alert, when, and why the chance leaves it out, in the
site's words: "A winter advisory starts at 10 AM on Tuesday. Most schools decide before then, so it
does not raise this chance." The words wrap where they are longer than a line. From 4 PM on the
school's clock the reason is "Most schools are out by then", and where the forecast raised the day
one more sentence says so. The row under the chance and the page's first part read "No winter alert
before school" (the day after a day off keeps "Right after a day with no school"). No card of an
alert stands over the page, since the alert does not count. An alert the app cannot read (another
name, another day, a start before 9 AM) is left out alone, and the day says what it said before.
The weekday goes at the school's midnight, and "starts" turns to "started" at the alert's own
minute: `ChanceDetails.nextChange` holds both moments. The panel leaves a day at 7:30 AM, as the
site's does, before any such alert starts, so today "started" is said by the model's tests alone.
`LateAlertTests` holds the words, the turns and My School's page to it.

**The day right after a winter closing.** It follows the day's forecast high (the base `after_high`,
`docs/predict.md`): highest at 32 degrees or less, lowest at 45 or more. The Why page says that
school was off, how warm the day gets and what that does: "School was off the day before, and it stays
below freezing. The forecast high is 20 degrees. On cold days like this, more schools stay closed."
Its first part says whose list the number comes from, and that another state starts lower or that the
list is lent, which takes the school's own state. Over days off the closing was "on Friday", on a
Monday and on the Tuesday after a holiday Monday (`schoolDayBefore`), and so in every other sentence
of the day after. An older file has the bases it had, and the app says the site's words for those
too. The first day back after a storm over the days off (`days_off`) has its words as well; the
forecast does not use it yet.

**An extreme cold warning day.** Its start follows how many such days the place gets a winter (the base
`cold_start`, `docs/predict.md`), and the Why page says what the number comes from: "A cold warning is
out. We look at Illinois, Ohio and Missouri. Schools there closed or went remote on about 8 in 10 days
like this."; where they come now and then, "We don’t know yet how often schools close on such days here.";
and in North Dakota, "Schools in North Dakota rarely close for one." A run of cold days with school on, a
day after a day off, and a morning that will not feel that cold, or was not read, say that. Its one part
says how often such days come here, from the standing file, which is read for such a day too. The card and
the row under the chance name the cold warning, and never a stronger alert beside it: the file does not say
whether that one is over. Of a private school the app says only that such days are rare, come now and then
or are common, where the site counts them for its county.

**A watch.** It moves no chance and has no row or card under it. Where a winter storm watch or a cold watch
is out for a day with no alert that counts (`why.watch`), the Why page says so: "A winter storm watch
is out for Tuesday. The National Weather Service is watching for a big storm. If the watch turns into a
warning, this chance goes up." The page's first part and the row under the chance then read "No
warning or advisory for this day". Beside an alert that starts too late, that alert is said alone.

How it differs from the drawing: "Bus hour" is 7 AM for every school, and its row says so once it is tapped (no school's own bus
time is known; "What is outside now" below); no "Nights like this" (the site says it from its standing file, which the app
does not read) and in its place on the Why page the sum itself; the forecast's time is never said
(the owner's ruling, Nov 1); the site's words for the snow and the alert in place of the draft's
("Winter storm warning"), but for the drawing's "Heavy snow overnight", which stands where the district's low
amount by 7 AM is 4 inches or more, else "Snow"; no school badge, as everywhere yet; Apple's
symbols in place of the draft's small drawings. How it differs from the site: the district is
named whole, as the app's header names it; districts next door are counted, not named; and a
night-before outlook's line, which the pipeline has switched off, would leave the why out.

While the night's chart shows, the model changes each minute (`ChanceDetails.nextChange`), and it
drops the chart at the moment the site would; without it, the model changes where a word of it
would ("at 5 PM" is "last night" from midnight on, and "10 AM on Tuesday" is "10 AM" once it is
Tuesday), and a test reads every made-up sum over fourteen hours to hold that no word changes
sooner. At the accessibility text sizes a row's value stands under its words, and "Why 64%" under
the line beside it; the chart names the hour the snow starts only where it fits. The new app words
are in `tools/app-words.txt`.
The lengths are in `State/ChanceBands.swift`; the four new type styles are not fitted yet.
Pictures: `<look>-myschool-night`, `<look>-myschool-why` (`tour-night`), `light-myschool-calm`
and `light-myschool-why-calm` (`tour-calm`, with `-tour.why open`); `<look>-myschool-late` and
`light-myschool-why-late` (`tour-late`: 6:55 AM on a school day, an advisory from 10 AM); and on the closed
Duo `duo-closed-light-myschool-why` (`tour-chance`). The last four were first drawn in iOS app run
51689163344 and looked at there; `TourWordsTests` holds their words on every machine.

**Nothing runs through the clock.** On a page without a bar of iOS's own (Settings, the panels of My School and Call it, and Call it with
no school) what is scrolled up fades out before it reaches the clock and the battery (`Panel/ClockVeil.swift`): the page's own color lies
behind them once the page is scrolled, and nothing of it is there at rest.

The Why page has such a color behind its bar too, the map's, down to under the title's second line: iOS's own fade let the big title run into the day.
Under the Why page's bar the page asks for iOS's soft fade (`.scrollEdgeEffectStyle(.soft, for: .top)`).
iOS 26 fades there by itself; iOS 27, left to itself, drew a flat band that ended in a line 115.7 pt down,
on all three of its Why pictures. With the soft fade there is no line: on the three of iOS app run 51689163344
the ground is one shade from over the bar's foot to under it, by day and at night.

**Not posted yet, and how new that is** (lead R39). Right under the chance, and under its late start
where it has one, stands "Not posted yet · Live · 5:50 AM": the update line, moved up from the foot of
this one page so that a small phone shows it at once, and said once. "Not posted yet" is said only where
it is known: the chance leads, the closings file is of the school's own directory and can say its day,
and the update line calls that file live (the phone online, the file at most twenty minutes old and held
no longer). At the moment it stops being live the page is made again and the update line stands alone:
"Updated 5:50 AM". The Why page says "Not posted yet" in the very same cases; until this step it said it
from any closings file of the right directory, however old. `MySchoolModel` holds the two parts,
`posting` and `update`, and `freshness` joins them (`MySchoolPostingTests`, and a sweep over
`school-chance`'s cases). The pictures of the chance are taken with their files just read (`-tour.read
live`), so that they show the line.

### "How cooked are you": how easily the school closes

Right under the day's answer and its weather, above everything that explains it, a school's page and My School say in one of
the site's 25 phrases how easily the school's district closes next to the districts around it, with the two counts it
comes from, a snow hill with the snowflake on the school's own of five places, and "Show a friend". The site has it from the
same files in the same words (`docs/predict.md`, "How easily a school closes"); the app adds none.

- **It follows the files.** Without the `habits` stamp in `predictions/latest.json` the app asks for no file and draws
  nothing; a school without a row has no block, no gap and no line that says so. `habitRow` (`Files/HabitFile.swift`) takes
  and refuses the rows `habitOf` does, and `HabitDay` (`Days/HabitDay.swift`) has it where `habitFits` does: not on a day of a flood, a
  hurricane, a severe storm, heat or an outage, nor while the page loads.
- **The files.** `State/PastRun.swift` reads the one of 127 files the open page's school is in, keeps it on the phone, tells
  it from there with no network, and reads it again only where the stamp names a newer one. A read that brought nothing is
  made once more after a minute. The standing file, for the row below, is read on a storm day alone and never kept,
  for it is about 0.9 MB.
- **It pushes nothing.** A row that is in within a second of the day stands in its place; a later one under the page's
  cards, for as long as that page is shown (`MySchool/SchoolDay.swift`).
- **The words** are in `Words/HabitWords.swift` and in no other file; the hill's numbers in `State/HabitLook.swift`, its lengths in
  `State/HabitBands.swift`. It is drawn as the widget's hill is (`Hill/HabitScene.swift`), the same in light and dark. VoiceOver reads
  the phrase, the counts and the place on the scale as one, then the button. A count ("5 of 14") is never broken over two lines, there
  and behind the row of the why, but at the accessibility text sizes, where it may be wider than its room (`ShownText.counted`).
- **Show a friend** turns into "Story" and "Group chat". Each opens iOS's share sheet with a picture of that shape (1080 by 1920,
  1080 by 1350) and the site's message with the link to the school. `Words/HabitPicture.swift` says where each letter goes, by the
  site's own rules, and `Share/HabitDrawing.swift` draws it, off the main thread, as soon as the button is tapped. It has no day on it,
  no picture of a person's own and no name of a person. A sheet put away says nothing.
- **The why** has the row "What ... did before" where the district's own past moved the chance (`ChanceDetailWhy.swift`), with
  the counts behind it, or without them where the block on the same page has said them. Behind the row the app says too, in the site's
  words, that the more storms are known, the more it counts.

Held by the golden families `habits` and `chance-details`, `HabitTests`, `PastRunTests`, `TourWordsTests`, two UI tests
(`UITests/HabitTapTests.swift`) and the pictures `<look>-myschool-cooked-*`, `<look>-school-page-cooked` and
`light-cooked-*` (`-tour.habit`, `Tour/TourHabit.swift`), in the `map` job. On those with the tab bar the chosen tab's
house is read against its own glass (`tools/pixels.swift`, `chosenTab`). The map's small card has no block: a tap on it opens the
page, which has. No widget, alert, storm card, live text or Call it says any of it.

### Share, and the school's phone and address (lead R39)

**The share button.** At the end of the page's top row, as every drawing has it (36 round on the card's
color, 44 for a finger); at the accessibility text sizes on a row of its own under what leads the page, and on
the page of a school in the system's sheet beside Close. One tap opens iOS's own share sheet over the site's
share card, its picture ("The card's picture" below) and one text: what the card says of
the school's day, then the site's link to it. "Synthetic Middle School B: Closed today · Tuesday, Jan 12.
As of 6:50 AM ET. https://snowlightmap.com/?school=..." The words are the site's, whole
(`Words/ShareLines.swift`, held to it letter for letter by `school-share`): each day by its date, and when
the older of the files it comes from was made, so a message read tomorrow is not wrong. Where the site
offers no card, since nothing is said of the school's day, the link goes alone; so it does where this
phone and the school have no clock the app can name. It is one text and not a link with a note, for two
reasons: every app a person may pick then gets both, and the sheet asks no server for a picture of the
link. The app sends nothing itself and is told nothing of what was picked. None of it is drawn on the page,
so the words files do not hold it. The link opens the site: a free Apple account cannot have a link open
the app.

**The card's picture** is the site's own share card (docs/live.md, "The share cards"), made on the phone when the button is tapped
(`Share/CardPicture.swift`), in both of the site's shapes: 1080 by 1350 for a post, which every app gets, and 1080 by 1920 for a
story, for the two apps `StoryApps` names. Both are drawn at the tap, before the sheet opens, since iOS may ask for one from anywhere. What it says is the site's `cardModel` line for line (`Words/ShareCard.swift`) with
one change: where the list gave the status a time, "Posted 5:42 AM" stands in the place of "As of 6:55 AM", on the same clock and
by the same rule for naming it. Where the school said itself that it is open, "Open today" is the card's line. How it is laid out is
`layoutCard`, ported number for number (`Words/ShareCardLayout.swift`): the golden family `share-card` holds every line, size,
letter, tick and shape of the site's 23 made-up samples in both shapes, both sides measuring with one made-up face. The letters themselves are
iOS's own face, where the site's are Geist, so a long name may break at another word. A page that says nothing of its school's day
has no card, and the link goes alone, as before.

"Save Image" in that sheet asks iOS to add a picture to the person's photos, with the app's one sentence for it (`project.yml`); the app
can look at none. Which shape an app gets, and what it does with the text beside the picture, only that app on a real phone can show.

**Phone and address.** At the page's foot, over the update line, in the chance's own row style
(`MySchool/SchoolFacts.swift`; no drawing has them): two of the facts the site has under its panel, each
only where the directory gives it, the phone first. A tap on the phone has iOS ask, and then call; a number
that is not ten digits gives no row. Both come from the school's record, so nothing more is read.

Held by `SchoolShareTests` and, on the screen, by `light-myschool-facts` (`tour-facts`: `tour-closed` with
both), taken in the `map` job, the shortest.

### Open today, no day counted, and a person's own picture

**Open today** (`Files/OpensFile.swift`, `State/OpensRun.swift`). `live/opens.json` lists the schools that said themselves that they are open
on a day. It is read after each closings file, once, and only while the page is in front. The app says "Open today" where that file
holds this school and this day, and has the same `generated_at` and `directory` as the closings file on the page; while the next
one is on its way the word of the last one stands. A posted status always wins, and today's chance gives way to the school's own word. That
nothing is posted never makes a school open: that stays "Nothing posted today". The file never decides which live host is asked.

**A school with no day counted** has the season card too: "No closed, late or remote days found since Oct 26", the date the file's
own. It is left out where a status stands for today, and nothing says how many days are left.

**A person's own picture** of a school is added in Settings, on the saved school's row, and nowhere else (`Picture/PicturePicker.swift`, iOS's own
photo picker, which hands over the one photo chosen and asks for no permission). It is cut to its middle square and kept as a PNG of 256 by 256
in the folder the widgets share (`PictureCutter`, `OwnPicture`), read down as it is opened so that a very large photo costs little memory
(`tools/picture-check.sh`, in the `map` job). It stands before the school's name on the school's own page and on its tag on the map, and nowhere else: not in a list of
schools, on Call it, with friends, in an alert, on the storm card or a widget, nor in anything shared. A
school without one has its name and nothing beside it, no letters and no empty room. It goes when it is removed or the school is taken
off. In a build without that folder no picture can be added, and Settings offers none.

### The first read, can't reach and the update line (route step 8)

Step 8 of the route to the owner's phone draws what My School shows while its first reads are
on their way, when they bring nothing, and how current what it shows is, as sheet D draws them:
**D5** loading and can't reach, and **D6**, the update line (`design/app/sheet-d/html/`
`d5-loading-*`, `d5-cant-reach-*`, `d6-live-*`, `duo-d5-*`, `duo-d6-*`), which copy approved
draft 3's "My School, closed" (`premium/d3t/myschool-closed-light.html`) and its Duo mock-up.
The owner approved them with owner questions 14 and 15 (LEAD-RULINGS R28): "Snowlight can’t
reach its data right now." when the app cannot reach its data and has nothing yet; no pull to
refresh, the screen shows itself again every minute and a small "Live · 6:55 AM" line at the
bottom shows it is current. Real data reaches them from step 11 ("My School, live" below); the
debug tour hands the screen a fixture at a point of its reads (`-tour.read`).

**The rules, in SnowlightCore** (`State/LiveHold.swift`, `Screens/MySchoolModel.swift`):

- **The first read** is the site's `settled` (`app/school.ts` `watchSchool`, :1524-1525):
  nothing of the school is drawn until the first read of both the closings and the
  predictions file has ended, with an answer, a failure or its timeout (20 s and 60 s, the
  pace of step 1c), on either of the phone's two clocks. Until then the model leads with
  `Lead.loading` and hands the tabs alone (`header` is nil): the shape of what is coming,
  without words, as the site's skeleton is (`ui/DetailPanel.svelte:259-264`, `aria-hidden`);
  VoiceOver, which would find an empty page, says "Loading" (`MySchoolModel.loading`, R36d). Shapes that
  have stood for 8 s get one line under them, "Still loading. This is taking longer than usual."
  (`MySchoolModel.slow`, `LiveRun.slowAfter`): both live roots have had their 4 s by then. Live,
  one page does not wait: a status posted for the day ("My School, live" below). A page that says that nothing is on
  file while the chances were not had says the same line, so that it is not taken for a school with no chance
  (`stillWaits`; My School's and any other school's).
  `LiveHold` keeps the files the reads brought (only a newer closings or predictions file,
  `newerClosings`, `newerPredictions`), when the closings file shown was first taken on both
  clocks (the site's `heldSince`, `heldFor`, `state/freshness.ts:102-128`), and which first
  reads have ended; `nextWake` wakes the screen for the next read, the model's next change or
  the first reads' timeouts, whichever comes first.
- **Can't reach**: once the first reads have ended with no closings file had and no chance to
  lead, the model leads with `Lead.cantReach` (the owner's line, `AppWords.cantReach`, R28) and
  hands nothing else: no marker, no callout, no card, as D5 draws it. Where the school's record is
  had, on the phone or read, its name stands over the line, and over the shapes of the first reads
  (lead ruling R39; `waitingModel`). Under the line stand what happens next, "It tries again by itself.", or where
  iOS says that the phone is on no network "You’re offline. This page comes back by itself.", and the
  button "Try again" (`MySchoolModel.retry`; "My School, live" below); at the foot, where the phone keeps a closings
  file, when Snowlight last got through ("What the phone keeps" below). Any other school's page has all of this
  too; Call it has the line and "It tries again by itself."; a row and a card the line alone. While no
  closings file has come, no page, row or card gives a chance (`LiveHold.input`, `MapCardInput.chances`): the
  day may well be called off, as the site's panels hold it (`unheard`, `app/school.ts`). The site gives
  one where its server answers that there is no such file; the app does not. A closings file the site
  refuses is had as none, and one of another directory as an answer, beside which the chance leads.
- **A read that fails after a file came** keeps it, as the site's panel does (`take`, `app/school.ts`):
  the status stays, and only its update line changes. A file its first read did not bring is
  read again 1, 2, 4, 8 and 16 s after, as the site's `readAgain` does (`app/tries.ts:103`,
  `readFirst`, `app/school.ts:1411`; `State/LiveRun.swift`, step 11).
- **The update line** is the site's `updateState` (`state/freshness.ts:70-86`, ported in
  `State/Freshness.swift` and held by the `freshness` family) over the closings file shown, on
  the viewer's clock: "Live · 6:50 AM" while the phone is online and the file is at most twenty
  minutes old by its own stamp and by how long the app has held it, "Updated 6:50 AM" after
  that, "Offline · Updated 6:50 AM" offline: the site's `UpdateTime` draws all three in one
  element (`copy-format.ts:208-220`), so the two later forms are D6's own line in its other
  two states, in its place and type (LEAD-RULINGS R35 (a), accepted; shown to the owner beside
  D6 in the side by side). It stands at the foot of the panel on every page that draws the
  school, but where the chance leads right under the chance ("Not posted yet" above): the site shows it beside every panel, the owner's answer to
  question 15 (R28) is that this line shows the screen is current, and R36 draws every part
  real data can reach (until route step 9 it was drawn on D6's own page alone, R35 (b)). With
  no reads (a fixture as it is), no closings file or no viewer's clock there is none. Where it is
  drawn, the model's next change takes in the
  moment it stops saying "Live", one millisecond on, as the site's `UpdateTime` does
  (`ui/UpdateTime.svelte:62-77`).
- **No school, no read** (LR-17): the school is picked in the app and kept on the phone
  (lead ruling R36, which dropped the school built into the app; "Pick your school, Search and
  the saved schools" below), its id one the site's own check takes (`parseSchoolId`,
  `HomeSchool`); with none picked no live file is read, but for the map of the whole country,
  behind Pick on the open iPhone Duo ("The country behind Pick and Search" above) or after its "Not now". No file of the kit or the app but
  `Net/LiveFetcher.swift` and its one caller names the live fetcher, the debug tour's files included
  (`net.caller`), and that file makes none (`net.fetch`). With no school and no such map the
  run of the reads asks for nothing (`LiveRunTests`), and a launch of the picture tour or a UI test shows it none.
  LR-17's plain tab for an id not in its shard is not kept: that school brings the Pick screen
  back ("My School, live" below).

| Part | As drawn | The app |
|---|---|---|
| The panel's rest | 260 on the iPhone (D5:14, the status page's), 140 Beside the map on the closed Duo | `PanelRest.statusOnly`, M1's `PanelPlace` |
| Loading (D5) | the district line's bone, 30% of the column and 18 high, centred in the 36 pt top row; 9 below the row the name's, 80% and 26 high; rounded 6, `fill`; no words (D5:71-73, :85-86), and "Loading" for VoiceOver | `LoadingBones` (`MySchool/FirstRead.swift`), `boneRadius`, `boneShortHeight`, `boneNameHeight`, `BandShare` |
| Can't reach (D5) | the owner's line, the panel's first, in draft 3's page title type, 700 34/40, `ink` (CSS:272, D5R:80) | `CantReachLine`, type style `cantReach`, `cantReachLine` |
| Under it (no drawing has it) | 8 under the line, what happens next in `text`, `ink2`; 12 under that the button, a capsule 44 high in `fill`, its word in `subStrong`; while it tries, the system's spinner in the word's place. As where Pick is refused the phone's place | `TryAgainBlock` (`MySchool/FirstRead.swift`) |
| Slow (no drawing has it) | 14 under the shapes, one line in `text`, `ink2` | `QuietLine` there |
| The map | its ground and fade alone: no marker, no callout (nothing is known) | `MapWindow` with no marker |
| The update line (D6) | centred at the foot of the panel's content, 17 under the season card, draft 3's tick type, 500 12/15, `ink3` (D6:74, :96) | `UpdateLine`, type style `updateLine`, `updateGap`, `updateLine` |

Its words: "Snowlight can’t reach its data right now." (the owner's, R28, owner question 14,
with the site's apostrophe as `web/src/copy-account.ts:118` types "can’t"; `tools/app-words.txt`);
"Live · 6:50 AM" (`format.liveAt`, `web/src/copy-format.ts:208-210`: `copy.nav.live`,
`copy.ts:248`, the site's dot and `time`; through `updateState`, `state/freshness.ts:84`), and
its other forms "Updated 6:50 AM" (`format.updatedAt`, `copy-format.ts:213-215`,
`copy.live.updated`, `copy.ts:231`) and "Offline · Updated 6:50 AM" (`format.offline`,
`copy-format.ts:218-220`, `copy.live.offline`, `copy.ts:232`). "Try again" is the site's word on such a button
(`copy-trips.ts` `retry`). Loading draws no words for its first 8 s. The rest
are M1's.

The pictures: `<look>-myschool-loading`, `-cant-reach` and `-live` on the iPhone 17 Pro, light
and dark (`tour-closed` with `-tour.read loading`, `unreached`, `live`), and
`duo-closed-light-myschool-loading` and `-cant-reach` on the closed Duo Beside the map, light
only, as LR-11 counts them (R35), all at 6:55. The Duo's other four, D5 in dark and D6
(`-live`) in light and dark, wait for route step 2's split of the Duo's pictures, since the
Duo job's 1600 s cannot hold them ("The workflows"); their launches, pixel lines and words
files are kept for it. Their words files hold the model's words (the tabs alone under
loading); their pixel and ink lines are in the table under "The workflows". The side by side
(R17.2) puts each full-size picture beside its sheet page at 3x, `d5-loading-<look>`,
`d5-cant-reach-<look>`, `d6-live-<look>`, `duo-d5-loading-light` and `duo-d5-cant-reach-light`,
rendered with `tour-closed`'s words; a Duo picture the simulator loses waits for the next push
(R30), and the Duo's `duo-d5-*-dark` and `duo-d6-live-*` pages wait for their pictures (step 2).

**The differences from the drafts**, besides M1's ruled ones: the fixture's words ("Live ·
6:50 AM": `tour-closed`'s closings file was made at 11:50Z, read at 6:55; "Synthetic Middle
School B", "Synthetic District One") in place of the sheet's ("Live · 6:55 AM", "Wrenwood Hill
School", "Tamsen Ridge Schools"); on the closed Duo the simulator's 466 pt in place of the
mock-up's 457 (M1's), so the bones there are 105 and 280 wide where the mock-up's are 102.3
and 272.8. The three things sheet D has no page of their own for (SHEET.md Q12, R17.3), as the
lead ruled them (LEAD-RULINGS R35): (a) "Updated 6:50 AM" and "Offline · Updated 6:50 AM" are
D6's own line in its other two states, the site's words in D6's place and type: accepted, and
shown to the owner beside D6 in the side by side; (b) the update line on the pages D6 does not
draw stands in D6's place there (above, R36); (c) D5 and D6 on the closed
Duo Under the controls are placed by the same under-the-controls rule every other My School
form uses (`PanelShape.outsideUnder`: the panel's ground under the column, its content in the
safe area), with no picture of them until route step 2.

**Measured in the drafts' renderer** (Playwright 1.63.0's Chromium, 3x, the sheet's pages with
`tour-closed`'s words, every box read with `getBoundingClientRect` and every ink line off the
3x picture as `tools/pixels.swift` reads the app's), against what the bands give the app, in
points from the window's top leading corner:

| Part | iPhone (402 x 874) | Duo A (457 x 678) | The app |
|---|---|---|---|
| The panel | top 260; grabber 183 to 219, 267 to 272 | top 140; grabber 168.5 | rest 260 / 140 (`panelPlace`), M1's grabber |
| The district line's bone | 20 to 128.6, 291 to 309 (108.594 wide: 30% of 362); `#f2f3f5` / `#2a2b31` | 16 to 118.3, 171 to 189 | `contentTop` 22, centred in `topRow` 36, `boneShortHeight` 18, share 0.3 |
| The name's bone | 20 to 309.6, 327 to 353 (289.594: 80%) | 16 to 288.8, 207 to 233 | `nameGap` 9, `boneNameHeight` 26, share 0.8, `boneRadius` 6 |
| The can't-reach line | box 20, 282, 362 wide, 80 high: two lines of 40, "Snowlight can’t reach" (rect 324.11 wide; ink 20.91 to 342.84) and "its data right now." (263.42; ink 21.37 to 282.25); 700 34/40, letter-spacing -0.45 | 16, 162; the same two lines (ink 16.91 to 338.84, 17.37 to 278.25) | `cantReachLine` 40, type style `cantReach` |
| The update line | box 20 to 382, 564 to 579, centred; ink 163.20 to 238.83 (75.63, its middle 201.0); 500 12/15, letter-spacing -0.41 (the page's, inherited), `#6f727b` / `#8b8e99` | 444 to 459; ink 148.75 to 224.32 | season card 475 to 547 + `updateGap` 17, `updateLine` 15; `ink3` |
| Colors at the pixel lines' points | the bones `#f2f3f5` / `#2a2b31`; right of them `#ffffff` / `#1f2025` and `#1d1e23` (the dark panel's top gradient); the map `#e6ebf2` / `#000000` where the marker and the callout would be; the grabber `#d4d5da` / `#55575f`; the panel `#ffffff` / `#1b1c21` | the same; the column the map's | the tokens |

**Not fitted yet:** the two new type styles' tracking (R21 B1's method needs the simulator's
own ink): `cantReach` is the CSS's -0.45 moved as the school's name moved (-0.26), `updateLine`
the CSS's -0.41 moved as the card's key moved (+0.01). Their ink lines are printed against the
draft's own ink and not judged until the first macos-26 run's pictures fit them; the four ink
lines of the closed screen under D6 are judged as on `-closed`.

### My School's other states (route steps 9 and 12 to 14)

What My School shows beyond one closing or one chance, as sheet D draws it and the owner approved
it (`design/app/sheet-d/html/`; LEAD-RULINGS R28). Every one is a copy of the approved closed or
chance page with its status block or its cards changed; the rest of the page (the district line,
the name, the season card, the update line) is that page's.

- **A school day with no row, under the next day's chance**: from 7:30 AM to 3:30 PM the page leads with the next day,
  and said nothing of today. While its closings file is live it says "Nothing posted today" where a day's posted line
  would stand (`MySchoolModel.unposted`, `GlanceLines.nothingToday`, the widget's words). Not on a day with no school, and
  never by an old file.
- **D2, a delay, remote learning, an early dismissal** (`d2-delayed`, `d2-remote`, `d2-early`):
  the status's word in the big word's place and type, in the status's own ink (the draft gives a
  hero tint to a closing alone; `MySchool/StatusLook.swift`); under it, for a late start and an
  early dismissal, the site's own fact ("2-hour delay · Starts at 10:00 AM", `format.delay`,
  `format.dismissal`; `Posted.fact`) in the day's type and the status's ink; then the day and
  Posted. "Early dismissal" stands on two lines of 66, its two words one under the other
  (`ShownText.words`), since a text that wraps by itself would set them at the font's own height,
  81; where the two fit on one line they stand on one. Over the map D2 draws no marker and no
  callout, for the draft has none for these statuses, and R27 Q5 left them to come with the map. They
  are there now (lead R39): the closed day's marker in the status's own color, the one the live map
  draws a chosen school in, and the name with the site's status in its ink on its tint
  (`Shadows.statusMarker`, `statusChip`; the chip's word stands out from its ground by 4.5 to 1 or
  more, `TokensTests`). Call it's map has the same.
- **D3, nothing posted** (`alt-d3-balanced`, the even break the lead chose, R27 Q6): the owner's
  line "No closing or delay on file" (question 2c), never "open", in the draft's page title, on
  two even lines (`EvenLines`, the CSS's `text-wrap: balance`), and the day the map is about. **Of a
  Saturday or a Sunday it says "No school"**, as the widgets do (lead, Dec 26, 2026), by the widgets' own rule
  (`isNoSchoolWeekend`, `Days/SchoolCalendar.swift`), in a break too: never of a school day, nor of a break's weekdays or Thanksgiving, where the
  calendar, which is no school's own, only knows what most schools do. So do the card of a tapped school and a live card; a row of the saved schools, which
  shows no day, says "No school today" or, once Friday's afternoon tells of Saturday, "No school tomorrow". It
  leads only where the file can say it: for the school's own edition of the directory, on a day
  the school has, with no row for its today or tomorrow, and with no chance to lead. Over the map
  the plain marker of a school nothing lights (`Shadows.unlitMarker`, draft 3's `.mk.none`), under
  its name with no chip (`CalloutForm.unlit`).
- **When the next chance shows**: from 7:30 AM on a Friday, and through a break, the predictions
  file holds no school day ahead, and the site says in the chance's place when the next one shows
  (`waitLine`, where `waitsForNextDay` holds and nothing is posted for any day;
  `Words/ChanceLines.swift`, `Days/ChanceDay.swift`). Where the closings file is had and is for the
  school's own edition of the directory, the app says it exactly where the site does. In two states
  the site says it and the app does not: with no closings file the app says that it cannot reach its
  data (`Lead.cantReach`), and with another edition's it says of the day only what the file before it
  had posted for the school, or nothing ("While the directory changes" below). The line stands under D3's day in the draft's grey line (`.details`):
  "Monday’s chance of no school shows up here on Sunday."; in a long break the reason first, "Most
  schools are on winter break. Snow day chances are back Sunday, Jan 3." or "Most schools are out
  for the summer. Chances of no school are back Sunday, Aug 15."; on the last school day before one,
  when no school is off yet, "Snow day chances are back Sunday, Jan 3, after winter break."; and
  from the midnight before it shows, "later today". The day comes from the calendar the chances are
  made by, ported from the site's (`Days/SchoolCalendar.swift`). Where the file has tomorrow off and
  that calendar does not, no day is named: "The chance of no school shows up here the day before each school day."
  (`chanceCopy.waitLine`). The line is told by the school's own day, so it turns at the school's
  midnight, which is one of the panel's turns (`MySchoolModel.nextChange`; `NextChanceTests`). It
  wraps to as many lines as it takes, and the panel is not measured by it: the panel stands at its
  drawn rest and its content scrolls where it is taller than the room, so a longer line is never cut
  (`MySchool/NothingBlock.swift`, `Panel/PanelStage.swift`). Sheet D was drawn before the site had
  it, so it is the one thing on these pages no drawing carries; it is in the drawing's own parts.
- **D4, the other posted days** (route step 12; `MySchool/DayCards.swift`,
  `MySchool/OtherDayBlock.swift`): every line the site has for a day that does not lead is drawn,
  whole and in its order. Under what leads, a card a day (`d4a`, `d4b`; `MySchoolModel.DayCard`):
  the status's shape (the draft's map legend's, `StatusShape`) and the weekday as its key, the
  site's line, and in grey what the site says under it, a line each (D4 draws only a note there;
  a late start's fact and the details take the note's own line). Where the chance leads, a line a
  day under the school's name (`d4c`; `DayBand`): "Closed today · Posted 5:42 AM" stays until
  midnight after a closed day (question 2b), and everything below it sits its 18 points lower.
  Where neither a row for the map's day nor a chance leads, the other day's line stands in the big
  word's place (`d4d`; `Lead.other`): "Closed tomorrow", posted before 3:30 PM (question 2d), and
  the same block says "Closed today" on an evening with no chance to lead. Over the map it has the
  plain marker, as D4d draws it.
- **D1c, tomorrow's chance under today's status** (step 12): a card of its own after the other posted days'
  (`MySchoolModel.ChanceCard`): the chance's pie (the callout's, `ChancePie`) and the weekday, "Why 41%" at
  the end of that row, the number, "Chance of no school", and in grey the approved card's reason and, where
  the site gives one, the late start; and under them the night, while the site shows it (next section).
- **D8, the whole note, and the campus** (step 13). Sheet D draws the note in two forms (Q15); the
  app takes the details form (`d8b`, `d8d`), the approved details page's own: Posted stays beside
  the day with its clock, as draft 3 draws it, and the rest of the site's note, "Checked by
  Snowlight · Winter storm" (`Posted.note`), stands in the draft's details line under it, the panel at
  that page's rest (240 on the iPhone). The details the school posted ("No buses.") follow on a
  line of their own, as on the site, which no drawing has together. The campus the site cuts off a
  school's name stands on a grey line straight under it (`Header.campus`), on every page with a
  name; the callout over the map has the name alone.
- **The season card with remote or early dismissal days** (step 14). Every count takes the one form:
  "2 closed · 1 delayed · 1 remote · 1 dismissed early since Oct 27", each count above 0 in the site's
  order, and the counts alone where the file names no day it counts from. Sheet D's D7 had the site's own
  sentence here ("since Oct 27: closed 2 days, delayed 1, remote 1."), as the lead ruled for M1 (RD-10);
  since December 2026 the card has one way to say it. A line too long for the card breaks between its
  parts (`ShownText.tight`), but at the accessibility text sizes, and VoiceOver reads it with plain
  spaces.

### What is outside now

The temperature at the school, and whether snow is falling there, come from two live files of the site's pipeline
(`docs/live.md`, "The weather files"; `Files/WeatherFiles.swift`): `weather/now.json`, a byte a school for the degrees and a bit for the snow,
and `weather/bus-hour.json`, the temperature forecast for 7 AM of the next one or two days. The schools stand in both in the
order of `live/closings.json`, so a file of another edition of the directory is not used.

| Where | What it says |
|---|---|
| Beside the word of a status posted for today | "28°" over "Snow in Sampleton", or over "In Sampleton now" where no snow was seen. Where the town leaves no room, "Snow outside" and "Outside now"; where that is too long too, the weather goes under the day. The day's snow is then the first gray line under the day |
| Under a status posted for another day | the forecast of its own day, never "now" |
| Beside the line of a day with nothing posted and no chance | the same as beside a status |
| Beside a chance | "19°" over "Bus hour, 7 AM", but where the chance's sum states a wind chill that stands there alone |
| At the end of a saved school's row, where the row tells the day | the sign and "28°" (under the day at the accessibility sizes) |
| In a widget, a live card, a map card, an alert, Call it | nothing |

The sign is a snow cloud where snow is falling now (for the bus hour: where an inch or more is forecast), else a thermometer.
That no snow was seen is never said: the radar can miss it. VoiceOver reads "28 degrees", then "Snow in Sampleton".

**When it is read** (`State/WeatherRun.swift`): `now.json` as the app comes to the front with a school saved, or a school's page
open over the map of the whole country, and every 5 minutes after, or 10 in Low Data Mode, with its tag; the bus hour's file only
while a chance or its Why page shows. Nothing waits for either: the weather comes after the page and moves nothing. The
temperature is said for 100 minutes from its time (`at`), the snow for 60 from its own (`snow_at`), and the bus hour until
7 AM of its day or for 6 hours from its forecast (`run_at`), whichever comes first. A file that is missing, does not read, is too
old or has no value for the school leaves the page as it is without it, with no word of an error. Neither file is kept on the
phone, and how a read of one goes never changes which of the two live roots the other files are read from (`State/LiveRoots.swift`).

Settings says where it comes from, under the links to the page about the guesses and the privacy policy (`Screens/SettingsFoot.swift`).
Tests: `WeatherFilesTests`, `WeatherRunTests`, over files the pipeline's own code made of made-up schools
(`Fixtures/weather/`, `Fixtures/tour/tour-now-*.json`). Pictures, all of the `map` job: `<look>-myschool-now-closed`, `-delayed`,
`-nothing`, `-chance`, `-why` and `-others`, `<look>-map-now-saved` and `<look>-search-now-saved`; and at the largest text
Closed's, the chance's, the Why page's and the saved schools', light. There the weather lies under the bar on My School, so Closed's, the late
start's, the chance's and nothing's are also taken at the first of the accessibility sizes (`-ax1`).

### What the renders add to a status's page

The renders of the closed page show more than the first drawings did. `SnowlightCore` makes all of it, and
the views draw it. Nothing here is a guess: each part is a value one of the app's files already has, and
where the file has none, the part is not there.

| Part | Where the model has it, and what draws it | Where it comes from, and when it is not there |
|---|---|---|
| The weather at the right of the big word: "5 to 8 in", "Snow forecast" | `Posted.weather` (`Words/DayWeatherLines.swift`); `MySchool/WeatherBlock.swift` | Under a status of today, what is outside now where that is known, with the snow as the first gray line, "5 to 8 in of snow forecast today." ("What is outside now" below). Else the forecast the predictions file has for the status's own day: the snow, its low end rounded down and its high end up, from 1 inch; else the ice; else how cold it is forecast to feel at 7 AM on the district's clock (`feels_7am`, which the file gives only for a day a school of the district is closed on, so a delayed school of that district shows it too), "19°" and "Feels like at 7 AM", at 32 degrees or below; else the wind chill at the bus stop that the day's chance counted. `feels_7am` changes no chance and no reason, and no card has it. Not there when the file has no forecast of that day, is old, or is of another edition of the directory |
| The next day's card: its reason, "Why 41%" and the night | `ChanceCard.reason`, `ChanceCard.night`; the link and its page are the chance's own `details`; `MySchool/DayCards.swift`, `MySchool/CardNightChart.swift` | The same details a leading chance has. The reason is "Snow forecast overnight" while the night shows, else the first of the details' rows that gives one ("Snow 2 to 4 in", "Winter advisory", "No winter alert"); but where the district said school is on, that comes before both. The bars are the hours of the site's night chart, from two hours before the snow, or from now; the site opens that chart 24 hours before 7 AM |
| When the next chance shows, where the next day is no school day | `waitCard`; `MySchool/DayCards.swift` | The site's own line ("Monday’s chance of no school shows up here on Sunday."), under a status posted for today. The site says it only on a page with nothing posted (`waitsBeside`, `Days/ChanceDay.swift`, is the app's own rule) |
| The strip of days in the season card | `strip` (`Screens/SeasonStrip.swift`); `MySchool/SeasonStripView.swift` | The days behind the counts, `marks` in `live/season.json`. A live file from before Dec 25, 2026 has none, nor has one whose days do not make its counts, and then there is no strip. A pin is a day counted and nothing else, so the pins are always as many as the words say; today is a mark of its own |
| The schools around: "11 closed · 3 delayed within 10 miles" | `nearby(_:under:)` (`Screens/Nearby.swift`), beside the model; `MySchool/NearbyCard.swift` | The map's own lights within 10 miles, the school itself left out. How many schools there are in all is not said, since one with nothing posted is not known to be open. Not there under a status posted for another day than the map's, whose lights are the day's own. A tap on the card lets the panel down |

**The order of the cards** is one on every page: the other posted days, the next day's chance or when it shows,
this school year, the schools around, then the phone and the address (`MySchool/SchoolDay.swift`). The schools
around are My School's alone: the card shows the map around the home school, so the page of
another school has none.

**The sizes.** The weather stands beside the big word where 12 points are left between them, and under the day
where they are not ("Delayed" with a long forecast, any word at the largest text). Up to 26 schools around are a
dot each, on one line; more are one bar, split as the counts are. A month's name is drawn where it touches no
other and not "Today", and an hour under the night where it touches no other. The two new type styles,
`weatherValue` and `markName`, are not fitted; their tracking is an estimate.

**VoiceOver** reads each card as one element, in its words: the night is the site's own sentence, and the strip
and the dots, which only draw the line above them, are not read. "Why 41%" is a button after its card, and
the card of the schools around is one button, whose hint is "Map". Nothing here moves, so there is nothing for
Reduce Motion to still.

`marks` is one flat list of whole numbers: for each school in the file's order, one for each day
counted, rising, the days since `since` times four plus the status (0 closed, 1 delayed, 2 remote,
3 early dismissal). It is read only where every school's days are the ones its four counts count; if
not, there is no strip and the counts stand as they are. A reader that does not know the key passes it by.

The lengths are in `State/ClosedBands.swift`. Six made-up fixtures show it: `tour-closed-next` (a
closed Tuesday at 8:14 AM, with 41% for Wednesday and a snowy night), `tour-closed-friday` (closed
for ice, with no school day ahead), `tour-closed-first` (the first closing on file, which has no
season card), `tour-closed-cold` (the same with no snow and no ice, only how cold it feels),
`tour-delayed-next` (the first with a late start in the closing's place, whose forecast goes
under the day, and an advisory for Wednesday) and `tour-map-town`, the places of their 20 schools (`MapLiveInput.around`). The app jobs
picture the first five (`<look>-myschool-closed-next`, `<look>-myschool-closed-friday`,
`light-myschool-closed-first`, `light-myschool-closed-cold`, `light-myschool-delayed-next`, and the first at the largest text, `light-myschool-closed-next-ax5`), the Duo's
tour the first, and the `map` job the same day over its town, light and dark (`<look>-myschool-map`), and moved by a hand (`light-myschool-moved`, `dark-myschool-away`), and in
the open Duo's room (`light-myschool-open-closed-next`). `DayWeatherTests`, `SeasonStripTests` and
`NearbyTests` hold the parts, with `ChanceDetailsTests` and `NextChanceTests` for the two cards.

### At the largest text sizes

At the accessibility text sizes, which no sheet draws, the other states follow LEAD-RULINGS R24 as the closed
screen does: no word is broken inside itself and nothing is cut. "Delayed", "Remote" and "dismissal"
are wider than "Closed", and at the largest sizes wider than an iPhone's column, so such a big word
is drawn as wide as the column (`MySchool/StatusBlock.swift`), the two words of "Early dismissal" at
one size; and the words beside the chance's number in its card go under it, with "Why 41%" under them
(`MySchool/DayCards.swift`). The weather goes under the day, its amount over its title where the two do not fit
on one line. One picture takes a closed day with its cards at the largest size
(`light-myschool-closed-next-ax5`), and shows what stands above the page's fold. The `map` job takes the other
screens there, light: `light-pick-first-ax5`, `-pick-`, `-search-`, `-settings-saved-`, `-myschool-chance-`,
`-myschool-cant-reach-`, `-myschool-delayed-`, `-myschool-nothing-`, `-myschool-why-`, `-map-lights-`,
`-map-card-`, `-map-saved-` and `-school-page-ax5`. On those: a row of a list is as high as its words are,
none of which is cut (`Settings/SavedSchools.swift`, `Schools/SavedDaysList.swift`); what stands beside a
number goes under it (`Map/MapCardView.swift`, `MySchool/WhyPage.swift`); the room under Pick's list is as
high as Continue is (`Pick/PickScreen.swift`); and the words of the map's attribution, in a popover that does
not scroll, stop growing at the first accessibility size, as Settings' tiles do.

Made-up fixtures draw them (`Fixtures/tour/tour-delayed.json`, `tour-remote`, `tour-early`,
`tour-nothing`, from step 12 `tour-beside`, `tour-days`, `tour-evening` and
`tour-early-posted`, from step 13 `tour-note` and from step 14 `tour-season`: `tour-closed` with
the school's rows, name or season changed, or a Saturday with none), and the golden family
`school-states` holds every word of them to the site's own panel, over two days of moments and
over eighteen more files for the line of the next chance (`MySchoolStatesTests`), whose words
for every day of the year `next-chance` holds (`NextChanceTests`). The macos-26 job's
tour takes each on the iPhone 17 Pro, light and dark (`<look>-myschool-delayed`, `-remote`,
`-early`, `-nothing`, `-beside`, `-days`, `-evening`, `-early-posted`, `-note`, `-season`), with
the status bar at the drafts' times. No Duo picture takes them, since that job has no time left
(R35), and no UI test reads them yet. The five new type styles (`dayBand`, `cardLine`, `cardNote`,
`cardNumber`, `cardPercent`) take a measured style's tracking where size, weight and CSS agree and
an estimate where not, until those pictures fit them; no ink line judges them.

### On an iPad

The app is an iPhone app and stands upright alone (`project.yml`), and an iPad can install it: iPadOS runs it
in a window of a phone's size. The `map` job's second list (`TOUR_SET=ipad`, `tools/tour.sh`) takes every
screen once on an iPad held upright, `ipad-light-<screen>`, and six of them dark, and prints the window and
the insets the app was given. `UITests/IPadTests.swift`, the `ui` job's last group, starts seven screens with
the iPad upright and seven with it on its side, then turns it back with the app open: on each the title and the
tab bar must be inside the window, and each of the bar's buttons must take a tap. `tools/ipad.sh` says which iPad.
The window's three dots hang a little under its safe area's top on an iPad held sideways, so under so low a top the map's day
pill stands 8 points under it, as My School's callout does, and not 4 over it (`MapBands.pillTop`).
On iPadOS 27 they hang under it held upright too, over the first words of a page. The system says how far they reach
(`Layout/WindowDots.swift`): the page's title, Pick's wordmark and the map's day pill start beside them, and on a wide window
the panel over the map stands beside them as a whole.

## Pick your school, Search and the saved schools (lane PICK, R36)

Until a school is picked, and again where the site's directory no longer has any of those saved, the
app opens to "Pick your school", drawn from approved draft 3
(`onboarding-pick-light.html`; the dark look by the tokens): a sheet over the map's plain ground
with the search field, "Use my location", the schools found and Continue. Continue makes the
picked school the home school. "Not now", plain grey words at the right of the title with 44 points to touch
(lead, Dec 25, 2026), closes Pick with none and opens My School's map, of the whole country, with everything
it has with a home school but what is that school's own. A tapped school's card offers it as the home school there. The app keeps
"Not now" (`ChosenSchools.isLater`, the key `schools.later`) and opens on that map from then on, with no Pick,
until a school is picked; the row on My School, the button on Call it and the row in Settings open Pick again. A list of schools still on its way is
given up as Pick is left, so a slow phone reads the map's files and not 2.5 MB it has no use for. The Search tab shows the same rows under its own field, and with nothing typed
a page of its own ("Search with nothing typed" below);
Settings lists the saved schools (`settings-light.html`), and with none picked has "Pick your school" in their place. The tour's
plain pictures of Settings name no schools, so they have neither (`listedSchools`); `MapTapTests` taps the row.

**The search is the site's.** The site's own index (`search-index.bin`, about 2.5 MB, named by
its `files.json`) is read when Pick or Search opens, and never before. `Search/` in SnowlightCore
is a port of the site's engine, file for file, and gives the site's answers: the same records, in
the same order, matched at the same letters. Two golden families hold it, both over invented
schools and towns: `search` (an index the site's own builder wrote, every record of it, 130 and
more typed texts, the rows as the site's list draws them, and broken files the site refuses) and
`written-names` (the site's title case and spelled-out shortenings, since the directory writes
about four in ten names in capitals). The index is untrusted: every length in it is checked, and a
file out of form is refused whole and asked for again.

**Rules**

- The list is read, taken apart and searched in one actor (`Pick/SchoolList.swift`), never on the
  main thread; a key pressed only starts a task. Each question has a number and gives up the one
  before it, and an answer to an older question never takes a newer one's place (`PickState`).
- Only schools can be picked. Where the text names a town first, the rows are up to five schools
  there whose own name has the words, then the first five the text finds anywhere, then the 30
  nearest the town, then the rest of both. A ZIP code gives the schools nearest it, after up to five
  there whose name has it; a district alone, the schools nearest it. At most 60 rows.
- **What the app does beyond the site's search** (`Screens/SchoolFinder.swift`). In the engine every
  typed word must match, and the site asks it once more only without a "school" typed after a name
  (`web/src/search/school-word.ts`, which is not ported: the first point here does the same). Here the
  text is asked again where people write a name another way than the directory, and what that finds
  goes under what the text itself finds:
  - without "the", "my", "school" and "schools", with hs, ms and es written out as high, middle and
    elementary, and with "ps121" as two words. A school whose whole name is those words goes first,
    unless the text itself found one of that name;
  - with fewer than 20 schools so far, without the words for a level too ("high", "elementary",
    "jr"), so that a wrong level still finds the school;
  - with none at all, with one word left out at a time, never a level, and the reading that finds
    the fewest schools first;
  - a text that is just a town's name, with or without its state, means the town of that name whose
    schools have the most pupils, by the schools' own addresses (`SchoolTowns`, made once with the
    engine). The engine's own first town is the one with the most people, and its list has no parts of
    a city.

  The marked letters in a name are still the ones the typed words match there.
- **A school near the person goes first.** Hundreds of schools share a name, and the engine lists the
  largest in the country. With a place to look around, the schools within 40 km of it whose names have
  the words go before all others (the engine's own `near`); one there goes before every other of its
  name also where only the app's further questions, or a typo, found it; and a town's name means the
  one there, with its own largest schools first. A place with nothing near it that matches changes
  nothing. On Pick the place is where the phone is, once "Use my location" was answered and until the
  screen closes; in Search it is the phone's after "Schools near you", and else the home school's, found in the list by its id
  (`SchoolFinder.place(of:)`). Over 31,000 texts made from the site's index, with a place 3 km from
  the school meant, a short name has it among the first five rows 99 times in 100, and 78 without one.
- The count beside "Results" stands only over a whole list: every school that was found, and none
  that is there only for being near. Over a list that was cut, or filled with the nearest schools,
  there is no count, since it would read as if that were all.
- The engine is let go when neither screen is open; the file as it came stays in memory for the
  run and is never written to the phone.
- Where the list does not come, the line says so from the first try that failed, with nothing typed
  too, until the list is there. It is asked for again after 1, 2, 4, 8 and then every 16 seconds, by
  one task a screen, and at once when the phone is online again or the app is back in front, after
  which the waits begin anew (`State/ListTries.swift`); a try on its way is left to end. So typing with
  no connection never asks for it more often. A try after a failed one reads
  the site's list of its files anew. The index may take three minutes, not the usual one: on a phone
  its plan has slowed to 128 kbit/s it takes two and a half, and would never come whole otherwise.
- **A saved school that leaves the directory is passed over and never forgotten** (R37,
  `State/ChosenSchools.swift`). It keeps its place in the list, with a mark (the key
  `schools.gone`). The home school is the first that has none, so the next saved school that is
  there is shown at once, and over it My School says "Synthetic Middle School B is no longer
  listed." for as long as the lost one stands before it: until it is back, or the person removes it or
  moves it down. Settings lists it with "No longer listed" under
  its name; a tap opens its page and has it looked for again, and moves no school. A saved school that is
  not the home school is found to be lost the same way, by the read of its own record
  (`RecordRun.isMissing`). In every new edition of the directory that the app reads,
  each marked school is looked for once, by the one shard that would hold it and after the shown
  school's own record (`LiveRun.look`); found, its mark goes, and the list is as it was: a school
  that was home is home again. Only a directory read whole, from a list read anew, marks a school.
  One that does not come, in whole or in part, changes nothing (`LiveRunTests`,
  `ChosenSchoolsTests`).
- Where none of the saved schools is in the directory, Pick is back with "Your school isn’t in the
  list any more. Pick it again." under its title, in place of the drawing's line. The first is still
  looked for every ten minutes. The school picked goes to the front, and the lost ones are kept
  after it, as far as five have room.
- **A sixth home school is never silent** (lead ruling R38, `ChosenSchools.choose`). Five can be saved.
  Where five are and another is made the home school, on a tapped school's card, on its page or on Pick,
  one makes room for it: one that is no longer listed (of several, the last in the list), else the last
  one. My School, which each of those taps leads to, says so at its top, scrolled to its first line, and
  VoiceOver is given it a second after the page has come, since what it reads of a new page cuts off a
  line said before (no Mac job hears it: a check by hand, on a phone): "You can save 5 schools, so
  Synthetic Middle School B was taken off." ("one" where no name was kept with it). The line goes by
  itself as the page is left, as the app goes behind another and with the next change made to the list
  (`SchoolStore.takenOff`), and is kept nowhere. In Settings every school that can be made home is one of
  the five, so nobody leaves there. Where the list is full, a school that is only to be saved is not
  offered to be: no "Add a school" in Settings or on the map, and no "Save this school" on a card or a
  page.
- **One search field.** Whose it is depends on the phone, never on how it is held
  (`Shell/SearchTab.swift`, `ownsField`): on every other iPhone it is the system's, and on an iPhone
  Duo, closed and open, the app's own, in one place of the code. The system keeps its field in its
  bar, beside the page that asked for it, so a page that had it closed and not open could leave it
  standing after a fold, beside the panel's. A fold keeps what is typed and how far the schools
  found are scrolled.
- While the first try for the list is on its way and nothing is typed, no
  line is drawn, and VoiceOver reads "Loading schools" where the line would be, which takes no room
  (lead ruling R36d).
- **Search with nothing typed** (`Screens/SearchStart.swift`, `Shell/SearchStartList.swift`; no drawing has
  it) is a page as in Apple's own apps, from the top: "Saved schools", each with its day in the rows of
  My School's list; "Recently searched", the schools last opened from what Search found, newest first, five at
  most, none of them a saved one, with "Clear" beside the heading; and "Schools near you", Pick's row for the
  phone's place with "Never sent to us" (`Pick/PlaceRow.swift`). A heading with nothing under it is not
  there, so a new user has that row alone, under the page's title. The title is the system's own large
  one, over the field of iOS 27, which is always shown there (`SearchTab.place`), as over the page of iOS 26, and stands only where the field is the system's. A line that the list did not come stands over all of it, and the page is
  still there to be used. A tap on "Schools near you" puts what comes of it in the page's place, under the
  same words, with "Clear" to go back; a letter typed and taken away again, and leaving the tab, go back too
  (`PickState.isAtRest`, `isNear`; `RecentSchoolsTests`).
- "Use my location" takes what a name found off the screen at once, with the school tapped in it.
- **Location** is asked for in one file, `Pick/PhoneLocation.swift`, once, after a tap on "Use my
  location" or on Search's "Schools near you": one permission (while the app is in use), one reading to about a kilometre a tap. It is
  handed to the ranking on the phone and kept in memory while Pick or Search is open (`Pick/SchoolSearch.swift`),
  so that a name typed after it finds the schools near the person first; the next tap or the closing
  screen drops it. It is never written down, and no request ever carries it. `map.location` holds the file to
  those forms, refuses CoreLocation's asking types everywhere else, and holds the one sentence iOS
  asks with in `project.yml`. Where the app may not have it (the person said no, now or before, or
  location is off for the whole phone or not theirs to turn on), a tap says "Location is off for
  Snowlight.", which is true of each, with a button that opens the app's own page in iOS Settings
  (`Pick/PhoneSettings.swift`, `view.settings`; lead ruling R37). iOS is asked once, ever: a second
  tap says the same. The line goes with the next thing asked, and when the app is back in front and
  the phone now lets it have the place; nothing is read until the next tap. Where the phone is
  allowed but cannot say where it is, the search field takes the keyboard, the other way to find a
  school.
- What is kept on the phone is the schools' ids, home first, five at most, each one's name and
  town as the search showed them when it was picked, so that Settings lists them at once and with
  no connection, and where each stands on the map, from the same row, or from the site's file of the schools'
  places the first time the map has it, so that the map behind My School need not wait for that file
  (`State/ChosenSchools.swift`). It is the school's place, never the phone's. No status or chance is ever
  kept there.
- Beside them are kept the schools last opened from what Search found, five at most, each one's id, name, town
  and place on the map, so that a tap opens its page again (`State/RecentSchools.swift`, the key
  `schools.recent`): never what was typed, never when, and not a school that is saved already. "Clear" leaves
  nothing of it. What does not read is had as none. It is on this phone alone, and nothing sends it.

**How it differs from the drawings**: no map picture and no pins behind the sheet but on the open Duo,
where the map is the whole country ("The country behind Pick and Search" above), no school logos, no
app icon beside the wordmark, no grades beside the town (the index holds none), no count beside
"Results" where the list is not whole, and Settings' Alerts are not there. The drawing shows no keyboard: while one is
up the sheet rises to the top and Continue steps aside. Continue waits, paler, until a school is
tapped. The words of the empty field, there and in Search on the Duo, are in `ink2`, about 6 to 1 on the
field in either look: the system's own grey for them, 1.8 to 1 by day and 2.6 at night, was barely
seen. On the closed Duo the sheet follows the Outside screen setting, as My School's panel does. On
the Duo, Continue is the phone's own round button among the side controls, as drawn
("Approved Duo rulings" above), and open, the sheet is the panel over the live map. The
glass, lock, arrow, plus and grip are the system's symbols. A school found whose name fits on one line
has the row of 58 that is drawn; a longer name takes a second line and its row grows, since schools of
one town can differ only at the ends of their names. At the accessibility text sizes a name takes the
lines it needs. In Settings a name keeps to one line, or two at those sizes, where the rows are half as
high again and the counts go under their headings. In
Settings a school is held and dragged to change its place, or swiped to delete it (the system's own
word). A tap on a school, there and in Search, opens its page ("Every saved school's day, and any
school's page" below) and changes none; the page offers to make it the home school, which goes on to My
School, or to save it. A tap on the home school opens My School. A name the
directory cut off in the middle of its last word is shown as written, where the site, which knows
the fix from its build, drops the cut word.

**Measured** on the site's real index (198,726 records) on a busy Linux server, Release: read and
taken apart in half a second, and its towns in a quarter to a third of a second more; the rows for a
key pressed in 1.9 ms at the median and 39 ms at most over 31,000 texts; the schools nearest a point
in 1 ms; and on the main thread at most 0.04 ms a key. The engine gave the site's own answer to all
8,738 texts asked of both (6,043 of them picked again by a second check, with typos, marks, other
scripts and long runs of words), and each of 141,079 real names read as the site shows it.

Those 31,000 texts are real schools written 31 ways, a thousand each. How often the school that was
meant is among the rows, with the rules above and without them (the engine's first 20 rows, a town's
nearest schools above the others of its name):

| What is typed | Without | With |
|---|---|---|
| its name; its town or its ZIP code with it | 98 to 100% | 99 to 100% |
| its name without "High School" and the like | 89%, in the first five 66% | 95%, in the first five 78% |
| "school" where the name has none | 3% | 99% |
| "my school is" before it | 1% | 99% |
| another word for the level | 12% | 95% |
| hs, jr high, grade school | 44% | 96% |
| "ps121" in one word | 1% | 100% |
| two typos | 82% | 94% |
| a name half typed | 73% | 82% |
| the town alone; with its state | 58%; 73% | 78%; 86% |
| the ZIP code alone | 94% | 100% |
| the big town near it alone | 9% | 23% |
| words run together | 7% | 11% |
| the first letters of its words | 0% | 0% |

The tour's pictures are `light-pick` and `dark-pick` (`-tour.pick found`: a made-up name typed and
the first school picked, over the golden family's made-up index), `light-pick-town` and, in the open Duo's
room, `light-myschool-open-town` (`-tour.pick town`: a town of that index typed, "foxmere", so that the list goes
on to the schools near it, has no count and is longer than its panel, and the first school, the one picked, has a
name of two lines; both on the `map` job), `light-pick-first` and `dark-pick-first`
(`-tour.pick first`: the screen a new user meets, nothing typed and Continue waiting), and `light-settings-saved`
(`-tour.schools two`: two of its schools saved); of Search, `light-search` and `dark-search`, a new user's
page, and on the `map` job `light-search-saved`, `dark-search-saved` and, in the open Duo's room,
`light-search-open-saved` (`-tour.schools storm -tour.recent shown`: three schools saved, with their days, and three
opened before); no tour launch reads the site's list.

**The UI tests** (`UITests/SchoolsTapTests.swift`, twelve, on the `ui` job, in the map's group, which
has the time for them) do it by hand: Pick opens, a made-up name is typed, its school tapped,
Continue lands on My School and Settings lists it as home; in Search a tap opens a school's page, which
offers it as home or saved, then, saved, as home only, and changes nothing when it is closed; with the field emptied again the school opened
is under "Recently searched", opens its page from there and goes with "Clear"; and
Settings lists three, opens the page of one, which says its day and leaves the home school as it was, makes
it home by the page's button and removes one by a swipe and Delete; on a phone that keeps its place to itself (`-tour.location refused`, which asks
the phone nothing) a tap on "Use my location" says so and offers the page in Settings, and the search
goes on (VoiceOver says the line at every such tap, a second one too, which changes nothing on the
screen: `PickState.refuse` hands it the line); a school that is no longer listed gives way to the
next, with its line, is still in Settings, where a tap looks for it and makes it no home school, and takes
its line with it as it is removed; with five saved a sixth is made home from Search, and My
School names the one taken off until it is left; and a fold with Search open, and back, leaves one search field each time, with
the name typed in it (`-tour.room folds`: no simulator folds by a command, so the window is given
the closed phone's room and the open one's by turns, as the app comes back to the front); and a fold with a
school's page open moves it from the panel to the sheet and back; and another school's page opened over
the home school's Why closes that Why, open and folded. Those last two touch the open Duo's panel, so its room
stands at its own size (`-tour.roomSize whole`), as for the tests that drag it. They start
the app with `-tour.schools none`, `two`, `lost`, `five` or `storm` (`Tour/TourSchools.swift`, debug builds only):
the real Pick, Search and Settings, with the schools kept in a settings store of the tour's own,
emptied at each launch, and the made-up index in place of the site's (`SchoolList(madeUp:)`, a list
with no reader), so nothing is asked of the network and the app's own schools are never touched.
Every step waits for the element's own state, never for a set time, and taps an element, never a
place. A step that is not so within 20 seconds ends its test, here and in the tests that tap the map and
drag the panels, and prints what stands on the screen instead (`UITests/Telling.swift`); after a group
that failed `tools/ui-test.sh` prints what the tour said of itself on those launches too
(`Tour/TourNotes.swift`: the room it gave the window, where a panel can stand, how a finger let it go).
A made-up fixture goes with a launch on My School alone, so the test of the sixth school opens there and
taps Search.

A saved school's row can be held and dragged to its place, and drawn aside to its Delete button. The system tells the two apart by
time: a finger that has not gone ten points in about 0.35 seconds holds the row, and drawing it aside then does nothing, in Apple's own
list too (measured on iOS 26 and 27: a finger at 80 points a second or faster uncovers Delete, one at 40 or slower, or one that rests
for 0.4 seconds first, holds the row; it goes back to its place and nothing is lost). An app on a busy Mac hears of a flick's moves late
and all at once, and now and then takes it for such a rest. And iOS looks at every finger first, for a gesture of its own, by a gate on
the window: until the gate lets go of it no swipe of the app's gets the finger, and on a busy Mac it now and then keeps a flick, for
which no list can do anything. So with `-tour.finger told` the app says how long it took to hear that a finger was on its way and
whether iOS let go of it (`Tour/TourFinger.swift`), and the tests that draw a row aside go by it: a finger heard within 0.3 seconds
and let go has to uncover Delete the first time, and any other is made again, ten times at most.

## Call it (R36)

The Call it tab is a small game on the phone: call Closed or Open for the
school's next school day the evening before. A pick is free, and on an evening that could go either way
flakes, points that are worth nothing, can be put on it. No account, and nothing sent but what a person sends by their own
hand ("Send to a friend" below) and, for a person in a group of friends, what "Friends in Call it" below lists.
`SnowlightCore/State/CallIt.swift` holds its rules and what it keeps,
`Screens/CallItModel.swift` the screen, `Words/CallItLines.swift` its lines; the kit draws it in
`CallIt/`, and `CallItStore` (`Shell/WindowStyle.swift`, the one view file with the settings
store) keeps it. `CallItTests` holds the pick and how it settles on a fake clock, `CallItFlakesTests` the flakes put on one and sold,
each trick with them and what an old kept game becomes, `CallItTricksTests` those
with the clock, a closing that is known and a second tap, `CallItFlakesWordsTests` what the page says of them, `CallItNextTests` the hours picks
open and close and the line on when the next shows, `CallItWaitTests` what is said from the tap to
the answer, `CallItDaysTests` the days without one, `CallItRecordTests` the record, and `CallItDayFileTests`
how a pick settles by its day's own file, live over a made-up network too; `DayFileTests` holds the file's reader to the
pipeline's own answers (`live/golden/day_statuses.json`, 142 made-up days, written by
`pipeline/tests/live/test_day_golden.py`).

**The page has almost no words** (December 26, 2026). A state shows one question or one result, the numbers, and at most one short
line; all else is behind the "?" beside the title, or VoiceOver's. No state has more than twenty words, the rows of the picks and
the numbers aside (`TourWordsTests.testWhatCallItsPicturesShow`), and each rare line has eight at most.

| State | What the page shows under "Call it", the "?", the flakes and the streak |
|---|---|
| a pick can be made | "Closed or open Tuesday?", two tiles with a percent each, "Picks close at 9 PM" |
| picked, and flakes can go on | the tile picked, solid with a tick; 50, 100, 250 |
| an amount chosen | "Put 100, get 156" and, in the line's place, "Lose 100 if you’re wrong" |
| flakes on it | the other tile dimmed; "100 on Closed", "64% → 79%" ("Get 156" while the chance is what it was), "Sell for 123" |
| picks have closed | the tiles, the other one dimmed; a lock and "You’ll know by Tuesday afternoon" |
| how it went, until the next pick | "You were right" and "+56", "Not this time" and "−100", or "Called off" and "100 back"; with no flakes no number |
| the person is asked | "Was your school closed Monday?", Yes, No |
| no pick can be made | "No pick tonight", "Come back Sunday"; under them "Your picks", "14 of 17 right" and the rows |

- *The percents.* Closed has the number of My School's callout and Open the rest of the hundred. They roll when the chance moves.
- *The school's name* is on the map's callout. Where that is not in view it stands as one small line under the title: always at the
  accessibility text sizes and on the closed iPhone Duo, and elsewhere while the page is scrolled over the callout.
- *The card of a result* opens at a tap: the sentence on what was posted or found, when the next pick shows, and "My school was closed"
  where it can be said, dimmed once all three of a school year are used. VoiceOver has all of that on the card, that button as an action
  while it can be tapped; dimmed it is read where it stands.
- *VoiceOver* reads the long form wherever the page has a short one (`CallItLine`): a tile's "64% chance of no school. Get 156 flakes.",
  "Sell to switch" on the dimmed one, "The chance went from 64% to 79%.", "Picks close at 9 PM. You’ll know by Tuesday afternoon.", and a
  row's "Mon, Jan 11. Picked Closed. Lost 100."
- *The "?"* (`CallIt/CallItHelp.swift`) opens a sheet about half as high as the window: four lines with a mark each, "Flakes have no cash value." and
  "All rules", which turns the same sheet to every rule below. It never opens by itself.
- *What moves.* The tile picked turns solid in one step of 0.15 s, the amounts slide in under it, the percents roll; with Reduce Motion
  none of it. A side picked is felt, and so are flakes going on.

**A pick.** One a school a day, for the day of the site's own chance (`headlineDay`) where that
is the school's tomorrow. Where the site gives no such chance (a Friday, a break, no file or an
old one, tomorrow posted) there is no pick, nor for a day many schools take off (below), and one
line says when the next shows. Picks open with the first closings file made from 3:30 PM on, on the
school's clock the day before (the reader makes one every five minutes): the file that says that day's own pick
can be told. They close there at 9 PM, by the phone's clock, by the files' own stamps and by how long the phone has had the closings file since its
stamp (`noEarlier`), so a clock set back opens none again; or once any row is
posted for the day. A pick is free, whatever the chance, and until picks close its side can change, at the chance shown
then. Every pick counts for the streak and the record, with flakes on it, without, or sold.

- *Why not before 3:30 PM.* Changing sides is free, so a pick of Closed at 1% in the morning, before
  a storm's alert is out, was a free ticket: kept if the chance rose, changed to Open if not.
- *Why not at 3:30 by the clock alone.* The phone's file is up to some minutes old then and can't tell today's
  pick yet, so tomorrow's question would come first and today's pick stand as "Waiting" under it. Until that file
  comes a pick waiting for today is the question, its tiles closed, or the page says "No pick yet", "Come back later today".

**Flakes on a pick** (`CallItBook.card`, `putting`, `selling`). A person starts with 1,000. While the chance shown is 20% to
80%, both included, the amounts stand under the tiles of a pick made: 50, 100, 250 and
500, as far as each is at most a quarter of what the person has. None is chosen beforehand: a tap on an amount brings
the one button that puts it on, with what a right pick would bring ("Put 100, get 156"), and what a wrong one loses; the page alone knows of it until then (`choosing`), and
it is chosen no more once the side, the chance or the balance is another. It is once an evening, on one
pick, over all schools, and on at most 12 evenings of a school year (July 1 to June 30; kept by the day the pick is for, so two
schools in two time zones have one evening).

- *What they bring.* A right pick brings the amount over the side's chance when they went on, to the nearest flake: 100 on
  Closed at 64% bring 156, on Open 278. That number counts the flakes put on: they left the balance as they went on, so "Get 156
  flakes" is those 100 coming back and 56 more. How it went is counted from before the pick, all three ways: "+56", "−100", "100 back". A wrong one loses the amount and nothing more. While they are on the side stands: neither
  tile can be tapped, the other one is dimmed, and VoiceOver says "Sell to switch" on it wherever there is the button that sells them.
- *Selling.* Until picks close one tap sells them all, for the amount times the side's chance now over its chance then, rounded down, at
  least 1: 123 for those 100 at 79%. That goes on when the chance has left 20% to 80%, and it never brings more than a right pick
  would (`CallItFlakesTests` reads all 48,312 pairs of numbers). After it the pick is free again, its side can change, and no flakes go on that evening.
- *At the number on the button.* What stood on the page goes with the tap (`for:`), and at another number nothing happens. Nothing is put on
  or sold once any row is posted for the day, from 9 PM on, or while the closings file is not live: older than the 20 minutes My School
  says "Live" for, by when it was made and by how long the phone has held it (`isLive`, `State/Freshness.swift`), so a phone without
  network keeps no old price, nor does one whose clock is set back. That second count stands still while the phone
  sleeps (`DeviceClock.forward`), so with each new closings file `CallItStore` starts waits that go on in that sleep (`Task.sleep`, for
  `CallItReads.ages`: 20 minutes, and each hour up to 6), and the file is told to have been had for no less than the longest that has ended.
  A launch has no closings file until the network has answered in it, so none is old then without its age being known.
  The page turns by the clock alone then (`liveEnds`).
- *Nor once a closing was seen* (`posted`): one up at 6:30 PM and gone from the file an hour later opens the picks again, at a chance made
  before it. The side can still change, and flakes are locked on that pick: they would go on, or be sold, at a price that does not know
  what the person does. Seen for the school shown with no pick made, it is kept until its day begins (`CallItBook.closings`), and a
  pick made later has seen it too. A late start seen and gone locks nothing.
- *Nor twice.* A tap carries what stood on its page, and the book it meets is the one after the last tap: flakes that are on do not go on
  again, those sold are not sold again (`testASecondTapOnTheSamePage`).
- *The balance.* With fewer than 200 and none on a pick a person is put back to 200, for nothing. 50 is a quarter of
  that, so there is always an amount.

*Why 20% to 80%, a quarter and 12.* At 1% the chance alone would bring a hundred times the amount for one evening. Over ten winters the
middle district has 4.7 evenings at 20% to 80%, one in ten more than 8.7; the end of 12 is met in 5% to 9% of winters. With
always the most on Closed through one snowy winter 9% of made-up people end under 400 flakes; with a half in place of a quarter it is 39%.

*When none can go on* one line says so in the place of "Picks close at 9 PM": "Flakes are paused until the next update", "A closing was up, so flakes are locked",
"Your flakes are on another school tonight" or "You used all 12 flake nights this year". Outside 20% to 80%, with no side
picked or with no amount that fits there are no amounts. The page has no count of evenings left, which would read as a push to use them.

**No pick for a day many schools take off** (`isOffForMany`, `State/CallItDays.swift`). The calendar the
chances are made by knows Thanksgiving, December 24 to January 1 and the summer. On other days off a
school that was never going to open posts nothing, so Closed would read "Lost", or posts its planned day
off, so it would read as a snow day. The pipeline keeps such days out of what the chances learn from, and
the game leaves out the same ones: the Monday to Wednesday of Thanksgiving week, December 18 to January 3,
the third Mondays of January and February, Election Day, Veterans Day as observed, Columbus Day and Good
Friday; thirteen school days in 2026-27. It is a port of `likely_break`
(`pipeline/snowlight/predict/calendar.py`), held to ten school years of the pipeline's own. A pick already
waiting for one settles as any other.

**When the next pick shows** (`callItNext`, `CallItLines.waits`). In the question's place stand
"No pick tonight" and a line with a day, from the calendar My School's own line reads (`nextChance`; "When the next chance
shows" above) and in its shape: "Come back Sunday", "Come back later today" on that
day itself, under "No pick yet", and with a long break before it, or when it is a week or more ahead, the date too: "Come back
Sunday, Jan 3". (From the Thursday before Thanksgiving week the next is ten days off: "Come back Sunday, Nov 29".)
A pick for a day can be made on the day before it alone, so:

| Why there is no question | The day the line names |
|---|---|
| no closings file made since 3:30 PM yet | today, for tomorrow's pick: "later today"; the day before the next day with a pick, where tomorrow has none |
| picks for tomorrow have closed: 9 PM on the school's clock, by the phone's clock or a file's own stamp | the day before the school day after tomorrow, so never "later today" at the school |
| a row is posted for tomorrow, or for the days after it | the day before the first school day with no row |
| no school tomorrow: a Friday, a weekend, Thanksgiving, a break | the day before the next school day |
| tomorrow, or a day after it, is one many schools take off | the day before the first school day that is not |
| no chance file that speaks for the school (none, one over 90 minutes old, one of another edition), a closings file of another edition, or a chance file and a calendar that differ on tomorrow | none is sure: "No pick yet", "Come back the night before school" |

From 9 PM to the school's midnight, on an evening a pick could be made, the page says what has closed in the place of "No pick tonight"
(`CallItNext.closed`): "Picks are locked", "Come back Tuesday". (Not "closed": on this
page that is a side, and it would read as news of the school.) Before a day the game does not ask about (a Saturday, a
day many schools take off, one posted) it does not.

With no closings file at all one line says "Can’t get the closings. Still trying.", and until the first reads
end there is none. The day is found on the school's clock, as picks are, but "today" is the
reader's: one west of the school who is still on the day before reads the weekday until their own
midnight, and one ahead of it reads "later today" from theirs, while it is still the evening before at
the school (My School's line, as the site's, goes by the school's day alone). For a reader so far ahead
that 3:30 PM at the school falls on their next day (a school in Los Angeles read in Paris or Japan), that
next day is the one named. It turns with the tab left open (`CallItModel.nextLook`: the school's midnight
and the reader's) and with each new file, and wraps to as many lines as it
takes, in a page that scrolls. `CallItNextTests` reads it through whole weeks on six clocks, for readers
on those and others, and holds it to the pick that then shows.

My School's line names the day the site's next chance shows, and the site gives a chance to the days many
schools take off too. So before one (Friday to Sunday before the third Monday of January, say) My School
names the Sunday and Call it the Monday, whose pick is for Tuesday. On every other day, with nothing
posted, the two name the same one.

**From the tap to the answer** (`CallItLines.fine` and `waiting`, `CallItPick.wait`). The one line under the tiles, and what VoiceOver
hears for it, on the school's clock:

| When | The line | To VoiceOver |
|---|---|---|
| picks open, none made | "Picks close at 9 PM" | the same |
| a pick made | the same | "Picks close at 9 PM. You’ll know by Tuesday afternoon." |
| an amount chosen | "Lose 100 if you’re wrong" | with "You can sell until 9 PM." after it |
| flakes on it, with their button | none | the pick's line above, read with the question |
| from 9 PM, or once a row is posted for the day | a lock, "You’ll know by Tuesday afternoon" | "Picks for Tuesday are locked. You’ll know by Tuesday afternoon." |
| from 3:30 PM on the day itself, still untold | a lock, "Still waiting for Tuesday’s closings" | "Picks for Tuesday are locked. Still waiting for Tuesday’s closings." |
| before 9 PM, on a phone with no fresh file or whose first reads are on their way: tiles that can't be tapped | "You’ll know by Tuesday afternoon" | the same: picks have not closed, so it does not say so |

That the closings found decide it, that the person is asked where none is, and that a pick is free are behind the "?", as "Flakes have no cash value." is.

"By Tuesday afternoon" is true of every ending: a closing settles a pick sooner, and from 3:30 PM the day's own
file does. For a reader whose own Tuesday afternoon is over by then (6 PM or later on their clock, or the next day: a
school in Los Angeles read in New York or Tokyo) it ends "… Tuesday afternoon at the school". The words turn with the
tab left open and no new file, at 9 PM, at 3:30 PM and at the midnight that ends the day. From that midnight on, or as
soon as the next day's question is up, the pick is a row, with "Waiting" where the others have what they brought.
VoiceOver reads the line right after the two tiles, so a tile that can't be tapped is followed by the reason.

**What stands over and under it.** From 7:30 AM My School's percent is the next day's, while the pick for today still
waits: the callout then names the school alone, so that no percent stands over a question about another day
(`callout(_:about:)`). A pick whose closings could not be told asks its person at its own school only; at any other
school the page says "Another school’s pick needs your answer" (`asksElsewhere`).

**Settling.** By the closings found, never by the phone's clock:

1. a closings file made on the day or later with the school closed or remote that day (what the
   site's chance is a chance of): Closed was right, at once;
2. from the first closings file made at 3:30 PM at the school (the site's own turn of the map's day) with no
   such row, the day's own file, `live/days/<day>.json`, read then, once. It holds each change of the
   day, and the pipeline's own rule for what a school did reads it (`day_status.py`, ported in
   `Files/DayFile.swift`): the last status shown, or, where the last change is that it went, the status up at
   9:30 AM. So a closing up at 9:30 counts though it went at 10:40, one gone by 9:29 was taken back, a late
   start in a closing's place is a late start, and one first posted at noon counts while it stands. Closed or remote:
   Closed was right. Anything else, or nothing: Open was. Not sooner than 3:30: a two-hour delay at dawn can still
   become a closing.

*Why the day's own file.* A row can leave the closings file before its day is over, when the list it was read from is
cleared or turns to the next day. Counted on 30 days (November 12 to December 24, 2026): 3,465 school-days stood closed
or remote at 9:30 AM; 377 of them (11%) had no such row left at 3:30 PM and 604 (17%) at 7 PM, and none had turned into
a delay. Until December 25, 2026 the game went by the closings file alone and called those days open: about one
right Closed in seven. The day's file has every one of the 3,465. Of all 6,225 school-days with a row on those 30 days the old
way told 5,683 as the pipeline does when asked at 3:30 PM and 5,467 at 7 PM; the new way 6,061 and 6,064 (a
closing first posted later than that is known to neither).

*How it is read* (`State/DayRun.swift`). It is the fourth of the live files, read like the other three: at the two
live roots by the same rules, 20 s for a read, its tag sent with the next, a file over 8 MB refused, no read without a
school or behind another app. But it is asked for by the game alone (`CallItBook.days`): while a pick waits, of any of the
person's schools, and the closings file in hand was made at or after 3:30 PM of its day at that school. The live run writes both in
one upload, so the day's file is then there and as new. One read tells every pick of its day. A phone with no
such pick makes no request more than before. It is not kept on the phone: what it says is, as a settled pick.

| What comes | What the pick does |
|---|---|
| nothing yet: the first read is on its way, a second most often | waits, and its own question stays with "Still waiting for Tuesday’s closings"; the next day's is not asked, so nothing is shown and taken away again |
| the day's file, of the pick's directory and made since 3:30 PM (or final) | settles |
| the host's own word that it has none (404 or 410) | settles as a day nothing was found for, at once: none is written for a day on which no school anywhere posted a thing. The season's count is not asked: what is new in it is another day's |
| nothing, an error, bytes that are not that day's file | waits: read again 1, 2, 4, 8 and 16 s after, then every five minutes. The next day's question comes meanwhile, and the pick is a row with "Waiting" |
| a file made before 3:30 PM (a host may serve a copy some minutes old), of another directory, or emptied by an emergency stop | the same, read again every five minutes |

*When the old way takes over: 9 PM of the day at the school*, by the closings file's own stamp, once every quick read has
failed too. Not sooner, because the old way is wrong about one closing in seven and waiting costs nothing: the next pick
can be made meanwhile, and the longest the live host has been out of reach is under an hour. Not later, because that is
when the next day's picks close, and because after the school's midnight the closings file has no word of the day. The old way is:

3. a closings file made on the day from 3:30 PM with no such row: Open was right. A file emptied on purpose (the
   emergency stop) has no row either, so the season file, emptied with it, must not be empty;
4. for a day gone by, `live/season.json`: the school's days closed or remote
   since the newest count from before the day. No new one, or as many as there were weekdays,
   tells the day (less the day before, where a closing was seen on that one); anything between does not. The
   file counts whole days over everywhere, so the morning after it may not tell yet: the pick
   waits. No weekend day has had a school in the live files (Nov 9 to Dec 21, 2026).

The day before with no row in its evening is not taken for a school day: one closing in six is gone by then, and the one new
day of the count would be read as the pick's own (a closing on Tuesday gone by the evening, and 250 on Open for Wednesday lost to it).

A day none of these tells gives the flakes on the pick back and leaves the streak alone; so does one still
untold a week on, or whose season count began again. With flakes on it the pick waits out that week for its day's file first. So the game can be left for weeks: the live host keeps the
last month's days, and a pick whose day went by unseen is told by its file with the first look. A pick that the old way
settled before stays as it is.

*How it was proven* (December 25, 2026). `DayFile` read all 30 real days and gave, day by day, as many closed, delayed,
remote, early and taken back as the pipeline's own code. The whole app was built and its tests run on GitHub's Macs with Apple Swift 6.3.3
and 6.4 (run 51701761339), and every picture of the tab looked at. No picture shows the moment the file is on its way, and no
Mac test reads a real day's file: that moment is held by `CallItDayFileTests` alone, on a fake network.

**The question to the person** (`CallItBook.asks`, `answering`). Most schools are on no list that is read: 96% have had nothing found this
school year. So where the files would say that nothing was posted, and flakes are on the pick, the person is asked, on a card in the
result's place: "Was your school closed Tuesday?", Yes or No ("No closing was up for Tuesday when we checked. Was your school closed or remote?" to VoiceOver). Their word settles
it as a file would, flakes, streak and record, and is kept with the row (`said`). Without the question 100 on Open brought 138 on
this season's evenings at such schools, and 100 on Closed 33. It can be answered untruly; that fools the person's own phone alone.

- It is asked of a pick with flakes on it alone. A free one, and one whose flakes were sold, settles as Open. A late start or an
  early dismissal was found, so it is not asked about.
- The answer is for the day the buttons stood under (`CallItAsked`), so a tap that comes twice, or as the page turns to another school,
  tells no other day. How that day went stands in the question's place until the tab is shown again, whatever has settled since;
  with two days to ask about, the second is asked then. Putting the app away counts as leaving the tab.
- The pick waits for the answer as a row with "Waiting", never as the question over the tiles, and no result shows before it. The
  next evening's pick can be made meanwhile. With two days unanswered the older one is asked about first.
- A day answered after a later one has settled counts for the streak in its own place (`CallItBook.count`): right on Tuesday, wrong on
  Wednesday and right on Thursday is a streak of 1, whichever is told last. The best streak follows: with
  the first day told while an earlier one waits, the best there was before is kept (`sure`), and a late answer leaves the most of that,
  the runs in the rows and the streak there is.
- That it is asked is kept (`unfound`), so the question stays through the night and in an app opened anew, and the day's file is
  not read again. A closing found after all settles the pick.
- Not answered a week after its day began, by the closings file's own stamp, the flakes come back and the streak stays.

*What no file tells.* Two more rules soften it:

- a closed or remote row for the day seen in a file made before the day began is kept with the pick
  (`posted`). If the day's file has no change of the school at all (struck out by hand), or in the old way nothing is there
  at 3:30 PM or the season's count has no new day, the day is untold: the flakes
  back, the streak as it was. A delay in its place is a posting, and Open was right;
- the last word on their own school is the person's (`CallItBook.sayingClosed`). Under a wrong Closed of the newest
  settled day a button in its opened card says "My school was closed" while that result shows: the
  streak that pick had ended comes back (`ended`), and the day leaves the record. It is for a pick that was free at the end, so there are
  no flakes to give back (one of an old game, with its 100 on it, gives those), and it pays no win, since it can't be checked. Two schools called wrong on one
  day can each be set aside, and the streak comes back with the last of them.

The button has an end: three picks a school year (`CallIt.asideMost`, counted beside the year's counts), and none where a
late start or an early dismissal was posted for the day (`shifted`), which the app did see. After the third the same button
stands in the opened card dimmed and takes no tap (`CallItModel.Result.usedClosed`), so that it does not just vanish; no line says
why yet. Without an end to it no wrong Closed would ever end a streak.

And the words say what was found, not what the school did: "No closing was up for Tuesday when we checked, so Open wins."
A right Open reads as a wrong Closed does ("No closing was up for Tuesday when we checked, so Open wins."), then what it brought, since "You got Tuesday right" would be untrue for a school that
did close; a right Closed was posted, so it says it.

One closing in thirty that is up before 9:30 AM is taken back by then, and rule 1 has settled its pick by that time if the app
was opened while it was up. It stays settled.

**The result** (`CallItModel.Result`, `CallItBook.told`). A pick settles while nobody looks, so a card under the
title says how the shown school's newest settled one went: "You were right" and "+56", "Not this time" and "−100", "Called off" and "100 back", the number
only with flakes on it to the end. Opened, or by VoiceOver, it says why. With flakes on it: "You got Tuesday right. You got 156 back, 56 more than you put in.", "No closing
was up for Tuesday when we checked, so Open wins. You got 278 back, 178 more than you put in." or "Tuesday doesn’t count. Your 100 flakes are back." Free or sold: "You got Tuesday right." and
"Tuesday doesn’t count." Either way: "Tuesday was posted closed or remote, so Closed wins.", "No closing was up for Tuesday when we
checked, so Open wins." or, where the person's word made an Open wrong, "You said Tuesday was closed or remote, so Closed wins." It shows from when the pick settles until
one for a later day is made at that school, and for 7 days after its day at most; the weekday tells the day for 6 of
them, then its date ("Tue, Jan 12"), on the reader's clock. So no mark of having been seen is kept. Its row is in the
list wherever that shows.

The tap that makes the next pick does not take the card away while the tab stays on the screen, nor does any other on the page
(`CallItStore.tapped`, `keepsResult`): the tiles stand under it and would move under the finger. How an answered day went stays in the
question's place the same way (`answered`), that day's and not the newest one's. It goes when the tab is shown again, or when those picks close. One with the button stays until they close in any case, so that a person who picks first can still
say it.

**Send to a friend** (`PickShare`, `CallItLines.asking` and `telling`; the owner's yes to the Friends pictures, December 25,
2026). It stands in two places, and both open iOS's own share sheet over a short text the core makes
(`ShareSheetButton`, `Shell/Shown.swift`, as My School's share button does):

| Where | When | The text |
|---|---|---|
| a share mark at the end of the question's line | a pick is made for the question's day, and the site gives its chance for that day | "I called Closed for Tuesday. Snowlight says 64% chance of no school. What do you call?" |
| a round button on the result's card | the pick was right | "I called Closed for Tuesday at 64% and got it right. Streak 3." |
| the same | a Closed was wrong | "I called Closed for Tuesday at 64%. It was open." |
| the same | an Open was wrong | "I called Open for Tuesday at 36%. There was no school." |

- Never the school, its town, a name or the flakes: a friend who gets it knows whose school it is, and whoever it is passed
  on to does not. `testNoSentTextNamesTheSchool` reads it at each chance, for both sides and every end.
- No address goes with it. My School's own share adds the site's link to the school, and that link names the school. The
  bare address would open a site that has no game, and the pictures have the text alone.
- No button on a day given back, nor after "My school was closed": that pick counts for nothing. No share mark where the site
  gives no chance for the day (a row posted, from 7:30 AM of the day itself, the file too old), since the text says it.
- The first text has the chance over the tiles now, not the one picked at. The others have the picked side's own share of
  the chance it was picked at, as the bar shows it: Closed at 64% is Open at 36%.
- The day is the weekday while that alone tells it, else the date ("Tue, Jan 12"), by the rule of the card's own sentence.
- The streak is the flame's number, said from two in a row on.
- "It was open." is the person's word on their own school. The card itself says only what was found.
- The app sends and keeps nothing, and is told nothing of what was picked in the sheet. Both are the share mark alone; VoiceOver reads "Send to a friend", and as its hint the text, so it is heard before it is sent and the two buttons are told apart.

**The record** (`State/CallItRecord.swift`, `CallItLines.record`). In most places nearly every evening stands at 1%,
so a pick is free and brings no flakes, and one wrong pick ends the streak. So on the line of "Your picks" stands a count that no storm
sets back to nothing, "12 of 15 right", and at the end of All rules one or two lines: "Right this year: you 12 of 15, the forecast 13 of 15." and, while it is
more than the flame says, "Best streak 6".

- The forecast is the other player: at the pick's own chance it calls Closed from 50% up and Open below
  (`CallIt.forecastCallsClosedFrom`). A pick settled counts for both, each right or wrong by the same closings; a day
  given back counts for neither.
- "My school was closed" takes its day out of both counts, and the streak it brings back can be the best one.
- A school year is July 1 to June 30, by the pick's day. The first pick told of a new one starts the counts again, and
  one of the year before, told after it, changes nothing. From the reader's July 1 until then the counts are left
  out, as it is with no pick told. The best streak stays for good; while it is the streak there is, or none, there is
  no second line.
- It is the person's, over all their schools, so its line at the end of All rules is there at a school with no pick yet too. The
  title and the count beside it stand over rows alone: with none there is neither.
- The counts are kept as such, not made from the rows, which are the last 40. A game kept before there was a record is
  filled from those rows once: the counts of the newest one's school year, and as the best streak the longest run in
  them, the one the last wrong pick ended or the streak there is.

**How it works** (`CallItModel.HowItWorks`, `CallItLines.steps` and `rules`, `CallIt/CallItHelp.swift`). Behind the "?", on every state. First four
lines, each after its mark, and the foot:

> Pick the night before. It’s free. · Add flakes to win more. · Change your mind? Sell them. · Right picks grow your streak.
>
> Flakes have no cash value. **All rules**

All rules has every fact of the game, and the record after them:

> The evening before a school day, call Closed or Open. It’s free.
>
> Picks open at 3:30 PM and close at 9 PM, on your school’s clock.
>
> The closings we find decide it. Closed wins if we find your school closed or remote that day. If not, Open wins, even with a late start or an early dismissal. But if we find nothing and there are flakes on your pick, we ask you.
>
> You’ll know by the afternoon of that day.
>
> Did we miss that your school was closed? Tap the result to tell us.
>
> When the chance of no school is 20% to 80%, you can put flakes on your pick: 50 to 500, up to a quarter of what you have. That’s once an evening, on up to 12 evenings a school year.
>
> A right pick wins them back and more. A wrong one loses them. Until picks close you can sell them. When your side’s chance goes up, so does the price. When it goes down, the price drops too.
>
> After you sell, your pick still counts.
>
> If a closing was up for that day, flakes are locked. If our updates stop, flakes are paused.
>
> Flakes are points for this game only. You can’t buy them, and they have no cash value. If you run low, you’re back at 200.
>
> The flame is your streak of right picks in a row. Skip a day and it stays.
>
> Apple has no part in this game.

The tests hold each line to the game: every number in them, the side each status of the map is, and the streak over a week without a pick and over the winter
break; and that "no cash value" is one tap away on every state.

**Schools.** A pick belongs to the school it was made for: it keeps that school's place, its
directory and its clock, so it settles while another school is shown, and a new directory moves
it when its own school is. The rows are the shown school's; the flakes, the streak and the
record are the person's.

**What is kept** (`CallItBook`, one key of the settings store, JSON): the flakes, the streak, the best one, one school
year's counts, the evenings flakes went on in one school year (`evenings`), the closings seen for days to come (`closings`), the waiting picks and the last 40 settled, by school id and day,
each with the flakes put on it (`flakes`, 0 for a free one), what they were sold for (`sold`) and, settled, whether the person's
word did it (`said`). No name and no live file ("What the phone keeps" below has those).
Its version is 1 since the first build: what came later is optional, so a text kept before reads. What a pick brings is not in
it: it is worked out from the pick's percent. A pick or a row kept with no `flakes` is from when each had 100 on it, and has them still: it
brings what it brought then, 1,000 at most (a side counts as 10% at least, which no pick made since is under), can be sold, and its
side stands meanwhile. A pick or a row that does not read, or with an amount or a sale that no tap makes, is left out alone, evenings that do not read count as none, and a part of the record that does not, or is out of range, is made from the
rows again; flakes or a streak out of range start the game again.

**What it says.** The chance on the tiles is the site's, for its day, and goes when it gives none.
A pick says what the person called and what it brought, never what a school will do or did; its result
says what was posted or not found. The page names a number of flakes to lose or win only once the person has chosen or put on an amount.

**Under the tiles** (`CallItFlakes`, `CallIt/CallItParts.swift`). The tiles stay where they are as it comes, grows and goes. The amounts are grey
capsules of one width; the chosen one is the panel's own color with a ring of ink, so the one filled thing there is the button. Nothing is
put on by one tap from the first page: a side, an amount, the button. The button that puts them on and the one that
sells them overlap, so for one second after the first is tapped the other does nothing: a second tap in the same place does not sell what the first put on
(`CallItScreen.sellsAfter`; `testTwoQuickTapsOnPutSellNothing`).

*Seen whole.* The page ends at the tab bar's top edge (`endsAtBar`, `Panel/PanelStage.swift`), as My School's does: under
it lies the panel's own ground, into which the page fades, so no button and no number is half read there. With
the last result's card still over the question the button, or the line under it, could end under the bar. So a tap on a tile, and one on an amount, which brings the button,
take the page up until all of it stands over the bar (`pageShows`, `KeepsScroll`; at once with less motion), and do nothing where it
does already, as on all the pictures. Opened, the page stands at its top: on a small phone, with a result's card and flakes on at once, the button
that sells is then a scroll away.

**At the largest text sizes** the chips go under the title and the school's name under them, the tiles over each other, the amounts two in a row where they do not fit in one,
the chance's move under the flakes that are on, and what a past pick brought under its day (My School's own rows do the same).

**How it differs from the drawing** (the states drawn on December 26, 2026, and the two tiles again on December 27, less tall, with the percent smaller and its sign as large as
the number): the flake, the flame, the two sides' marks and the colors are the app's own; "Send to a friend"
before the day is a share mark on the question's line, which the drawing has not; a small arrow says that the result's card opens; a lock stands before the line once picks have closed. The list
stands only where no pick can be made, as drawn. The map's window, marker and callout are My School's own. Every word has its line in `tools/app-words.txt`.

**Pictures.** `-tour.callit <state>` (`Tour/TourCallIt.swift`) shows it on made-up books, every tap made in code through the page's own calls.
Each state is taken in both looks, `<look>-callit-<state>`; `chosen`, `on`, `first` and `how` once more at the largest text size (`light-callit-<state>-ax5`), and
`picked` on the closed iPhone Duo (`duo-closed-light-callit-picked`) and `first` on the iPad.

| State | When, and the chance shown | What it shows |
|---|---|---|
| `free` | Sunday 8:20 PM, 3% (the fixture `tour-callit-calm`) | nothing picked, and no flakes to put on |
| `picked` | Monday 5:10 PM, 64% (`tour-callit-storm`) | Closed picked, and the amounts |
| `chosen` | the same | 100 chosen, and its button |
| `used` | the same | the one line for a person whose twelve evenings are used up |
| `how`, `rules` | the same, before the pick | what the "?" opens, and All rules |
| `on` | 8:20 PM, 79% (`tour-callit-rise`) | the 100 put on, and their price now |
| `sold` | the same | the same after they were sold |
| `won` | Tuesday 7:05 AM (`tour-callit-after`) | the school posted closed: what the pick won, and the rows |
| `closed` | 9:05 PM at the school (`tour-callit-night`) | a pick once picks have closed |
| `waits` | a school closed today with no chance on file (`tour-closed`) | "No pick yet", and the rows |
| `break` | December 24, 8:20 PM (`tour-callit-break`) | "No pick tonight" until the winter break is over |
| `told`, `detail` | Monday 8:20 PM, 64% (`tour-callit`) | Monday's wrong Closed over the question, and its card opened |
| `back` | the same | Monday given back, its flakes with it |
| `asks` | the same | the question to the person |
| `first` | the same | a new player's first evening |
| `town` | a closed Tuesday, 5:14 PM, Wednesday at 41% (`tour-callit-town`) | Closed picked, over the real map: the `map` job's made-up town (`-tour.lights town`) behind the page |

The largest text is judged by its ground alone, the rest by eye (nothing cut, nothing overlapping, the page scrolls).
What it hands over is not drawn, so no words file has it. `TourWordsTests` plays every state in SnowlightCore, with the same books, and
holds the words files to it. Without the key the tab of a
tour launch is the plain one, as it is with no school chosen. The root view tells the game what
the live school's reads bring (`CallItReads`), whichever tab is shown, and the tab looks at the
clock again each time it is shown, so tiles that 9 PM has closed are never drawn as open.

Two more states are for the pictures of friends, on the same Monday at 88% (`tour-callit-sure`), when no flakes can go on: `unpicked` and `sure`.

Nine UI tests (`UITests/CallItTapTests.swift`) tap on those states with a finger: the other tile takes the pick and costs no flakes; the "?" opens How it works with "no cash value" in view, and All rules behind it; an amount brings its button,
100 go on Closed and leave the balance, the other tile is no button meanwhile, and sold they are back; Monday's wrong Closed keeps its card
through Tuesday's pick, and "My school was closed" in the opened card gives back the 100 that an old game had on it; "Yes" answers the question, and the win stands in its place;
under Monday's card the button of an amount chosen, and the line under it, end over the tab bar; and at the largest text size every button of the page is inside the
window, a finger high and over no other. None opens the share sheet, whose parts are iOS's own.

### Friends in Call it

A group of two to ten people who call the same school, with no account. It is made by "Play with friends" and joined by a link, by nobody
else: no contacts, no search, no strangers. `State/FriendsBook.swift` holds what the phone knows of the group, what it may ask of the
server (docs/accounts.md, `/v1/friends`) and what each answer means; `Screens/FriendsModel.swift` is what is drawn, `Words/FriendsLines.swift` its lines,
`State/FriendFace.swift` the field a person types their name in, `Words/FriendNames.swift` the server's list of made-up names. In the kit `Friends/FriendsStore.swift`
sends, one call after another, and keeps the book; `FriendsPart.swift` is the part of the Call it page, `FriendsSheets.swift` the sheets,
`NameField.swift` the field on them (iOS's own text view, which asks before each key: SwiftUI's puts a name right a moment later, and quick keys got lost), `FriendsSection.swift` "Change name" and "Leave the group" in Settings, and `JoinPlace.swift` answers an invitation wherever the app stands.

- *What is seen.* Under the tiles a row for each friend: the letter, the name, the pick and the streak, and no sentence. One short line stands
  there only where a pick did not get to the friends. A friend's flakes are on their held row; VoiceOver reads the place and the flakes with
  the row. The sheet that makes a group and the one that joins it say in one line what friends see, and all of it behind the "?" (`FriendsMore`).
- *What is sent.* Without a group, nothing. In one: the pick for the group's school alone, the streak, the right picks of the school year and
  of how many, and the flakes, under the name the person goes by and a color; never the school, which stands in the link and stays on the phones. A
  name a person gives a friend stays on their phone too, and stands over the friend's own.
- *The name.* A person types it, under the word "Nickname" and over "Use a nickname, not your full name.": it asks for no real name. The field starts with a made-up one, chosen whole as the keyboard comes up, so the first key takes its place, and "Pick
  another" puts the next one in; a name that was typed goes on at its end. Letter and button follow each key; the color is the person's, by chance, and
  stays. The field takes twenty letters and one line: a letter too many is not taken, of a longer text put in the start stays, with the mark behind it,
  and an empty field has the name again that it was given. Nothing more is judged on the phone.
- *A name the server turns down.* The server holds each to the list of words the site's usernames are held to, and says of which kind the no is: "2 to 20
  letters.", "Use letters and up to 4 numbers.", "Try another name." or "Somebody has that name." The line stands under the field until the next key, and what was typed stays.
  For a made-up name nobody touched the next one is asked for by itself, three times at most (`FriendFace.next`). In Settings "Change name" opens
  the same field with the name the person has; the server takes ten changes a day.
- *A look.* A person picks first. "See their picks" then shows what the others picked, and that person's side stays for the day ("Your pick is locked"; `looked`,
  `State/CallIt.swift`): the phone locks it only once the server has the look, so without a network nothing is lost and nothing is seen.
  Who does not look can change until 9 PM at the school, when everybody's picks show.
- *The link.* It works for about a week, and a new one ends the one before it at the server. Where the phone has no link that still works, a line
  says so under "Invite a friend" before the tap that makes one: "A new link ends the old one."
- *The order.* By streak, then by right picks; equals share a place, which VoiceOver says. A streak is grey until that friend has picked for the day. "3 of 4 picked
  Closed" counts those whose side is seen, from two on, and stands over the school in its name's place.
- *On the map* their letters stand in a fixed ring round the school (`FriendsRing`), the same seat for each whatever the order: where nobody is.
- *When it asks.* Only while the tab is shown and the app in front: once a minute for five minutes and then every five, at once for a pick or a
  look, and not before the time the server names where it says to slow down (`FriendsBook.wait`).
- *When it can't.* The last rows stay, with their time, and the game waits for nothing. A group that is gone (left, taken out, the school year
  over) is let go with its key. Friends switched off at the server reads "Friends isn't open right now." to who tries to make a group.
- *Under 13* there is no group: the one question about age is asked before the first sheet, of a person invited too.
- *A report* is a mail the person sends, with the friend's code at the server; where no app writes mail a small window says what to write.

**Pictures.** `-tour.friends <state>` with a state of `-tour.callit` (`Tour/TourFriends.swift`, whose stand-in answers for the server):
`light-callit-friends-{unpicked,before,looked,ten,told}`, `-looked` in the dark look and at the largest text size too, and the sheets,
`-make`, `-ready`, `-join` and `-refused`, an invitation with a name somebody has; and `light-settings-rename`, the sheet of "Change name". `TourWordsTests` holds their
words. Four UI tests make a group under a typed name and leave it, change the name in Settings, look at the others' picks, and name a friend.

## To the App Store

`.github/workflows/ios-store.yml` builds the app on one of GitHub's Macs, signs it for the App Store and
sends it to Apple. From there it goes to TestFlight, which puts it on the owner's phone, and the same build
can be sent in for the App Store. What goes is `project-alerts.yml`'s app: with the widgets, the
live card in Messages and what alerts need. **The switch for the card** is one line of `ios-store.yml`, `STORE_CARD: with`: with `without`
there, the build has no card and no button for one, and nothing else of it changes. `tools/store.sh` then builds from
copies of `project-alerts.yml` and `project-widget.yml` without the line `- project-card.yml`; the project itself, and so the app on the owner's phone, keeps
the card. `tools/store-dry.sh` runs both ways on every push.
**What of it is proven:** the unsigned build and every look at it run on every push (`tools/build.sh`), and
the script's own steps run against stand-ins (`tools/store-dry.sh`). The signing and the sending are not
proven until the first real upload: no account was there to try them with.

**Who does what.** Apple calls the person who enrolled the **Account Holder**. That can be the app's owner, who then
does every step below. Or another adult holds the account and invites the owner as **Admin** in App Store Connect
(Users and Access, People, the plus sign; the invitation ends after 3 days). Then:

| Step | Who may do it | Apple's page |
|---|---|---|
| Accept agreements, renew the membership | the Account Holder alone | [Roles][ap-roles] |
| Ask once for access to the App Store Connect API | the Account Holder alone | [API][ap-api] |
| Register identifiers and app groups | the Account Holder; an Admin only if the membership is an organization's | [App ID][ap-id], [app group][ap-group], [users][ap-users] |
| Make the Team Key | the Account Holder or an Admin | [API][ap-api] |
| Make the app's page | the Account Holder or an Admin | [New app][ap-app] |
| Add testers | the Account Holder or an Admin | [Internal testers][ap-test] |
| Send in for review | the Account Holder or an Admin | [Submit][ap-submit] |
| Release | the Account Holder or an Admin | [Release][ap-release] |

**An individual's or an organization's membership** makes the one difference. People invited to an individual's
account get App Store Connect only: they are not on its team, and Certificates, Identifiers & Profiles stays closed
to them, an Admin too. In an organization's team an Admin has it from the start. "Enrolled as", under Membership
details at developer.apple.com/account, says which one it is.

[ap-roles]: https://developer.apple.com/help/account/access/roles/
[ap-api]: https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/
[ap-id]: https://developer.apple.com/help/account/identifiers/register-an-app-id/
[ap-group]: https://developer.apple.com/help/account/identifiers/register-an-app-group/
[ap-users]: https://developer.apple.com/help/app-store-connect/manage-your-team/add-and-edit-users/
[ap-app]: https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app/
[ap-test]: https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/
[ap-submit]: https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/
[ap-release]: https://developer.apple.com/help/app-store-connect/manage-your-apps-availability/select-an-app-store-version-release-option/

**What is done first, in this order** (Apple's own pages, read December 25, 2026):

1. The membership is active, and the Account Holder has agreed to what Apple asks at
   developer.apple.com/account and in App Store Connect under Business. Without that no app can be added.
   If the Account Holder is another adult, they invite the owner as Admin now.
2. Register one app group and three identifiers (developer.apple.com/account, Certificates, Identifiers &
   Profiles, Identifiers, the plus sign), in this order. The Account Holder or an Admin does it;
   under an individual's membership the Account Holder does this.
   - App Groups: `group.com.snowlightmap.app`.
   - App IDs, App, "Explicit": `com.snowlightmap.app`, with five boxes ticked: **App Groups**, and in its Configure that
     group; **Push Notifications**, and under it **Broadcast Capability** (the storm card); **Time Sensitive Notifications**; and
     **Declared Age Range**. All but Broadcast Capability, a setting at Apple alone, are in `App/Push.entitlements`.
   - The same: `com.snowlightmap.app.widget`, with **App Groups** alone ticked and that group.
   - The same: `com.snowlightmap.app.card`, with no capability ticked. (Not needed for a build without the card.)
3. Make the app in App Store Connect (Apps, the plus sign, New App). Apple takes no build for an app that is
   not there. Platforms: iOS. Name: `Snowlight: School Closings`. Primary Language: English (U.S.). Bundle ID:
   `com.snowlightmap.app`. SKU: `snowlight-ios` (nobody else sees it). User Access: Full Access. Then Create.
4. In Users and Access, Integrations, App Store Connect API: ask for access (the Account Holder, once),
   then under **Team Keys** make a key with the role **Admin**. Apple holds the certificate and signs with it,
   and only the Account Holder and Admins may have that done with a key; an Individual Key cannot make a
   profile at all. Apple looks at the request for access first, which can take a while. The `.p8` file can be
   downloaded once. A key's role cannot be changed later: a wrong one is revoked and made anew.
5. Put four values in this repository's Settings, under Secrets and variables, Actions, New repository
   secret. They go nowhere else, and never into a chat or a file here. They are secrets of the whole
   repository: whoever may push a branch to it could write a workflow that reads them. So nobody but the
   owner and the lead gets the right to push. The day another person does, move the four into a GitHub
   environment that only `release/ios` may use, name it in both jobs of `ios-store.yml`, and revoke the old key.
   An Account Holder who is not the owner needs no access to this repository.

| Secret | What it is | Where it is read |
|---|---|---|
| `APP_STORE_KEY_ID` | the key's id, 10 characters | beside the key in the list of Team Keys |
| `APP_STORE_ISSUER_ID` | the account's issuer id, 36 characters | above that list |
| `APP_STORE_KEY_P8` | the whole text of the `.p8` file | the file, opened as text (on an iPhone: below) |
| `APPLE_TEAM_ID` | the Team ID, 10 characters | developer.apple.com/account, Membership details (the Account Holder can read it there) |

**The `.p8` file on an iPhone** (not tried yet: try it with a made-up text file first). Safari puts the file in
Files, under Downloads. The iPhone knows no app for `.p8`, so give it a name it can open: in Files, tap More
(the three dots), View Options, Show All Extensions; then touch and hold the file, Rename, and change the end from
`.p8` to `.txt`. Tap it, touch and hold the text, Select All, Copy, and paste it into GitHub's Secret field. If
the text will not open or copy, use any computer you trust. Keep the file in Files: Apple gives it once. The
script takes the key with its line ends lost, with only its middle, or as base64, so a paste that looks like one
long line is fine.

**To send a build:** push the commit to the branch `release/ios`. Push only a commit whose iOS core and iOS
app runs are green: this workflow does not wait for them. Some minutes after it ends, the build is in App
Store Connect under TestFlight. A tester inside the account (Internal Testing) gets it with no review of
Apple's, and a build works for 90 days. To send the same commit again, run the workflow again on GitHub.

**The version and the build number.** `MARKETING_VERSION` in `project.yml` is what people see: raise it once a
version is in the App Store, since Apple then takes no more builds for it. The build number is the
workflow's run number and attempt (run 12, tried twice: 12.2), so each upload has a larger one with no edit.
Renaming `ios-store.yml` would begin the runs again at 1: raise `MARKETING_VERSION` with it, which begins
the numbers anew.

**How it is kept safe.** The build and the signing are two steps. The first makes an unsigned archive, with
no key on the machine, and stops on a wrong identifier, version, build number, icon, SDK or kind of device,
a privacy file or a license that is missing, and any trace of the picture tour. The second gets the
four values, writes the key into a folder only it can read, and has Xcode sign the archive and send it. The
folder is removed when that ends, however it ends, and a last step asks once more. No certificate and no
keychain is made. The run's log is public, so what Xcode says is not shown: a refusal we know becomes one
sentence that says what to do. Of Xcode's lines of errors only the words of a fixed list in `store.sh` are
shown, with ITMS codes and the numbers of errors; all else is three dots. So no name can come through, and an
account of one person has that person's name as its team. No artifact and no cache holds anything of it.

**The archive is unsigned for a second reason.** To sign a build while it is made, Xcode wants a profile that
lists a phone, and a new account has none. A signature for the App Store lists none.

**What each part is allowed.** An unsigned archive does not say it, and the export goes by what the archive says, so
the app group and the leave to get alerts would be missing without a word. So once the archive has been looked at, `store.sh` gives each part in
it a signature of nobody (`codesign --sign -`), which needs no account: the app with `App/Push.entitlements`, the widgets
with the app group from `Widget/AppGroup.entitlements`, the card with nothing. It reads the group back from the two, and Apple's service for alerts from the app, and stops where it is not
there. The upload puts the real signature in its place. That Apple takes the result is **not proven** until the first
real upload. On a Mac at GitHub, Xcode 26.6 was asked to export this archive with a made-up team and no account: it asked for
that team's certificate and for a profile for each of the three identifiers, and did not say "No Team Found in Archive", as
one public report of a Mac app's archive signed by nobody has it. The version, the build number and the lowest iOS must be the app's in each part, and each has its own
`PrivacyInfo.xcprivacy`. What the app and the widgets share is files, not settings, so Apple's reason `1C8F.1` is not
needed.

**What the App Store looks at in the app.** `App/PrivacyInfo.xcprivacy`: no tracking; what alerts and friends have the
server keep once a person turns them on (Device ID, User ID, Gameplay Content and Other Data, for what the app does alone); and
the two kinds of system call Apple wants a reason for, the app's own settings (`CA92.1`) and the time since the
phone started (`35F9.1`, `Net/DeviceClock.swift`). The card's has those two and nothing collected, and the widgets' the second alone. A new use of such a call is added there in the same commit.
`ITSAppUsesNonExemptEncryption` is NO: the app has only iOS's own https. `App/MapLibre-LICENSE.txt` is the map
engine's license, which must travel with it: "Licenses", beside Support at the foot of Settings, opens it and the letters' (`Map/Fonts/OFL.txt`)
in iOS's own preview. At the foot of Settings: whose app this is, and the ways to
Support and to the app's own privacy policy, `?app-privacy` ("When this copy stops opening", below); the site's
policy speaks of accounts, which the app does not have, and of alerts by e-mail. The page in the App Store gives the same
address. A copy from TestFlight or the App
Store never says that it stops opening.

**Still open before it is sent in for review** (TestFlight does not wait for these). On an
iPad every screen has been seen and each tab tapped on a simulator ("On an iPad" above); a reviewer may open an iPhone app
on one, where the row that calls a school may do nothing. And
`?support` and `?app-privacy` must be live on the site, with the owner's yes to their words.
Apple's questions about the age rating ask of simulated gambling: Call it lets people put flakes on a pick, so the answer
says what it is. Friends compare their streaks, so contests are a yes too. Alerts and friends must be on at the server by
then: their buttons show also while they are off, and then only say that they don't work. The notes for the reviewer
say that flakes are free, cannot be bought and have no cash value, that a pick can be made only from 3:30 PM to 9 PM at the school before a school day, and that nobody signs in. And the build for review
is the one with `STORE_CARD: without`, until two iPhones have shown the card ("The live card in Messages").
Where the three tabs stand and the chosen tab's glyph are judged on every picture of GitHub's iOS 26 Macs, and hold there. On iOS 27 most
colors are printed and not judged, the tab bar's among them, so somebody looks at those pictures before the app goes to the App Store.

## On your iPhone (M6)

M6 puts the app on the owner's own iPhone (an iPhone Duo on iOS 27.1) from the owner's Mac
mini, signed by the owner's free Apple Account (its personal team): no paid account, nothing
bought, no sign-up. The lead runs one script on the Mac in a Remote Control session; the
owner's part (Xcode from the App Store, signing in to Xcode, Trust and pairing, Developer
Mode, and again when the install ends) is in `ON-YOUR-IPHONE.md`, one page in plain words.
What goes on the phone is a Release build: Pick your school, My School live, the live map, Call it,
Search and Settings. The
install itself settles the phone's model name: the script prints it (`iPhone19,4` on the
simulator; rule 11). The closed Duo's real width (466 or 457 pt, "Its sizes") is read with
`--geometry`: a Debug build, installed and started as the picture tour starts it, whose own
geometry line (`Tour/TourGeometry.swift`: the window, the safe area, the size classes, the
system's bars) and hinge lines the script reads from the app's console for 30 seconds and
prints. That launch keeps the Outside screen layout the owner chose and sets the look back to
System, as a fresh install has it.

| File | What it does |
|---|---|
| `tools/phone.sh` | Checks Xcode and the phone, finds the team, makes the project, builds, installs and starts the app; stops with one plain sentence when the owner has something to do. |
| `tools/pin.sh` | The map engine's pin check (M3 2.1), shared by `tools/build.sh`, `tools/ui-test.sh` and `tools/phone.sh`: the build that goes onto the phone is held to the same bytes as CI's. |
| `tools/widget-check.sh` | CI alone: the app with its two extensions in it, built unsigned for a generic iPhone and looked at. |
| `open.command` | Double-clicked on the Mac: `tools/phone.sh --open`, which makes the project with the team and the separate identifier, checks them as the install does and opens it in Xcode, where Run puts the app on the phone. |
| `App.xcconfig` | The app target's settings file, named for Debug and Release in `project.yml`: `SNOWLIGHT_APP_ID = $(SNOWLIGHT_APP_ID_$(CODE_SIGNING_ALLOWED))`, which is `com.snowlightmap.app` only where signing is off and `com.snowlightmap.phone.unset` (no one's app) where Xcode may sign; then `#include? "Local.xcconfig"`. |
| `Local.xcconfig` | Never committed (`.gitignore` ignores `Local.xcconfig*`; `signing.ignore`, `signing.file`); written by the script on the Mac, first under `ios/out/phone/` and then moved into place: `SNOWLIGHT_TEAM` (the team), `DEVELOPMENT_TEAM = $(SNOWLIGHT_TEAM)`, `SNOWLIGHT_APP_ID` (the separate identifier) and `CODE_SIGN_STYLE = Automatic`. |
| `ON-YOUR-IPHONE.md` | The owner's guide. |

**How the team and the identifier reach the build.** The app target's
`PRODUCT_BUNDLE_IDENTIFIER` is `$(SNOWLIGHT_APP_ID)`: named in `project.yml` so XcodeGen
makes none from `bundleIdPrefix`, and a reference because a target's own setting would win
over any settings file. `App.xcconfig` gives it the real identifier only where signing is off
(`CODE_SIGNING_ALLOWED=NO`, which every CI build passes), and where Xcode may sign a
placeholder that is no one's app, so a team picked by hand in Xcode without `Local.xcconfig`
signs the placeholder, never the real identifier. Then it takes `Local.xcconfig` if it is
there, whose lines come later and so win. Xcode documents the question mark: a missing file
is passed over quietly. XcodeGen reads at most `App.xcconfig`'s own lines (for
`bundleIdPrefix` and the target's attributes) and does not follow `#include?` (XcodeProj's
reader takes only `#include "..."`), so the project it makes is the same with or without
`Local.xcconfig`, and a fresh generate never clears the team: it stays in `Local.xcconfig`.

**CI is unaffected**: CI never has `Local.xcconfig` and passes `CODE_SIGNING_ALLOWED=NO` on
every build's command line, so every setting a CI build resolves is what it was (the
identifier `com.snowlightmap.app`, no team); the project file itself differs only by the
settings file's reference and the identifier written as a reference. The macos-26 app job
proves it on every push (below), and `check-ios` holds that no CI file signs
(`signing.build`, `workflow.signing`).

**The separate identifier** is `com.snowlightmap.phone.` and the first ten hex characters of
the sha256 of the team id: the same every time for the same team (a reinstall replaces the
app rather than adding a second, and a free team may make only 10 identifiers a week), its
own to that team (a free team cannot register an identifier another team holds), and it does
not reveal the team. Anyone holding a team id can check it against the identifier, though, so
it is never committed (`signing.team`) and the script prints `<phone app id>` in its place.
The real identifier is never signed by a free Apple Account: the script reads back from Xcode
itself the identifier and the team it will build with, for the install and for `--open`, and
stops unless they are the phone identifier and the team, and it reads the built app's own
identifier before installing it. It never passes a team on the command line. In Xcode, the
owner never picks a team in Signing & Capabilities.

**The script**, run from the repository's folder on the Mac (it finds its own way there):

```
bash ios/tools/phone.sh --dry-run    # say every command, run none (also on Linux)
bash ios/tools/phone.sh --check      # the checks alone: no build, no settings file written
bash ios/tools/phone.sh              # Release: build, install on the phone, start
bash ios/tools/phone.sh --debug      # the same with Debug
bash ios/tools/phone.sh --geometry   # Debug, started as the tour starts it: the real width
bash ios/tools/phone.sh --open       # make the project and open it in Xcode (what open.command runs)
bash ios/tools/phone.sh --no-widget  # the app alone, neither extension tried
```

1. **Xcode:** `DEVELOPER_DIR` if set, else the one `xcode-select` names when it is a whole
   Xcode, else the App Store's `/Applications/Xcode.app` (no system setting is changed); the
   App Store's current Xcode is expected, not CI's pin. It must run (`xcodebuild -version`),
   have no first-launch work pending, and have an iOS SDK at least the app's deployment target
   (read from `project.yml`); one before iOS 27.1 is said, since an iPhone Duo then does not give
   the app its whole screens ("The open Duo"). The dry run walks the same steps and says each.
2. **The phone:** Xcode's own list (`xcrun devicectl list devices --json-output`), read with
   `plutil`: exactly one physical iPhone connected (others known but unavailable are only
   counted), paired, Developer Mode on, its iOS at least the deployment target and no newer
   in major version than Xcode's SDK (newer in minor version is said and goes on). Where it is
   not paired and this Xcode's `devicectl` lists `manage pair`, the script asks it to pair
   once, for at most 60 seconds; otherwise it stops with the Device Hub sentence. Apple notes
   that a phone may need pairing again after an iOS update.
3. **The team:** from `Local.xcconfig` when it is there (refused unless it is as the script
   writes it, or when it names a team Xcode plainly no longer holds); else from Xcode's own
   settings (`defaults export com.apple.dt.Xcode`, made XML by `plutil`): the `teamID` of
   each team marked `isFreeProvisioningTeam`, never a paid team; exactly one, which is written
   to `Local.xcconfig`. No password or token passes through the script: the owner signs in to
   Xcode, and the signing is Xcode's.
4. **The project:** XcodeGen fetched as CI does it (`tools/get-xcodegen.sh`, with the version
   and the checksum `ios-app.yml` pins, read from it), then generated.
5. **Before the build** (and before `--open` opens Xcode): `xcodebuild -showBuildSettings`
   must say the phone identifier and the team, else nothing is built or opened.
6. **A new profile:** Xcode keeps the profile it made on the Mac, and would sign with it again, so
   the day the install stops opening would not move. The script first looks at each profile Xcode
   holds (`~/Library/Developer/Xcode/UserData/Provisioning Profiles`, and the place before Xcode 16,
   `~/Library/MobileDevice/Provisioning Profiles`) and moves those of this app's own identifier, the
   team and the separate identifier letter for letter, into a dated folder beside it
   (`Provisioning Profiles moved by Snowlight/<day and time>`), which it says. Where the form with
   the extensions is tried it moves theirs too, the same identifier with `.widget` or `.card` after it, letter for
   letter (lead ruling R40): made on an earlier day they would end before the app's. It deletes none and
   touches no other app's. Where the app does not reach the phone, they go back. Where Xcode gets no
   new one (Apple not reached, the account's session over), the one moved aside goes back and the app
   is built with it (its log is `build-old-profile.log`; `build.log` keeps the reason). The script
   then says that the day did not move and, last of all, why and what to do: for a session that is
   over the sentence that has the owner sign in again in Xcode, since no further run could move the
   day until then; for a Mac that did not get through, to run it again once it is online. Whether
   Apple gives a free account a whole new 7 days each time is for the Mac to show: the script reads
   the end from the built app and says so where it is less than 6 days off. Where an
   extension's profile ends before the app's all the same, the script says its day too.
7. **The form with the two extensions, tried first** ("The Lock Screen's widgets" below).
8. **The build:** `xcodebuild build` for the phone (`platform=iOS,id=...`) with
   `-allowProvisioningUpdates -allowProvisioningDeviceRegistration`: automatic signing with
   the free team. Release unless `--debug` or `--geometry`. Then the map engine's pin
   (`tools/pin.sh`) on the packages it resolved.
9. **Install and start:** the built app's own identifier must be the phone one; the end of
   the profile Xcode put in it is read (`security cms -D`, its `ExpirationDate`); then
   `xcrun devicectl device install app` and `xcrun devicectl device process launch
   --terminate-existing`. It ends by saying which form is on the phone and the day and hour the
   install stops opening, in the Mac's own time: the install is renewed by a run before then.

It asks nothing and waits for no one. Where the owner has something to do it stops with one
plain sentence: install Xcode; open it once (licence, first-launch parts); get iOS in Xcode's
Components; sign in under Apple Accounts (none, or more than one free team; a team missing
for the app itself, while one missing for another target is left to the lead); plug the phone
in, unlock it and tap Trust; pair it in Xcode's Device Hub; turn on Developer Mode, restart,
swipe up and tap Enable (pairing first, if the switch is not there); wait while the Mac gets
the phone ready (busy, Preparing); update Xcode or the phone; unlock the Mac's keychain or
allow codesign; trust the developer on the phone (Settings > General > VPN & Device
Management); remove an app (three at most on a free Apple Account) or wait (10 identifiers a
week). A build, install or launch error it does not know prints its lines that say error.

Its exit status: 0 the app is on the phone and started (and for `--check`, `--open`, a dry
run and the proof, all went as said); 1 stopped, with the sentence that says what to do; 2 an
option it does not know; 3 the app is on the phone and did not start, because the phone was
locked or its developer is not trusted yet: the sentence says what the owner taps.

It prints no team id, phone id, phone name, person's name or email, nor the separate
identifier: the commands it shows carry `<team>`, `<phone>` and `<phone app id>`, the Mac's
home folder is shown as `~`, and every log stays in `ios/out/phone/` (git-ignored), from which
only error lines are shown, with those values and any device's UDID, CoreDevice id, name,
ECID or serial number hidden. Xcode's settings, the device list and the profile are read in a
private folder of the Mac's own temporary space, outside the repository, and deleted when the
script ends, however it ends. It is written for the Mac's own `/bin/bash` 3.2.

**If the script cannot find the team** although the owner is signed in (Xcode keeps its teams
under names other than those above), the lead may write `Local.xcconfig` by hand on the Mac,
in exactly the script's form (the table above; the identifier is `com.snowlightmap.phone.`
and the first ten characters of `printf %s <team> | shasum -a 256`). The team id is the
Organizational Unit of the "Apple Development" certificate in the Mac's Keychain Access once
Xcode has made one. It is never committed, and never pasted into a message or a report.

**What CI proves** (the macos-26 app job, after its build; no account, no phone, unsigned):
the dry run under `/bin/bash`, and `--prove-include`: without `Local.xcconfig` and with
`CODE_SIGNING_ALLOWED=NO`, as every CI build has it, Xcode says the app is
`com.snowlightmap.app` with no team; without it where Xcode may sign, the app is not
`com.snowlightmap.app` and has no team; with a throwaway one whose team is empty it says
`com.snowlightmap.phone.proof`, still no team, automatic signing; the throwaway file is then
removed. It prints whether a team is set, never a team. `check-ios` holds rule 1's M6 rules,
each with refused samples.

**What only the Mac can prove**, on the first run there: the field names of devicectl's JSON
(`connectionProperties.pairingState` and `tunnelState`, `deviceProperties.developerModeStatus`
and `osVersionNumber`, `hardwareProperties.udid`, `identifier`) and of Xcode's teams
(`isFreeProvisioningTeam`, `teamID`); `devicectl manage pair` and its `--timeout`; whether
`devicectl ... launch --console` carries the app's standard error, which `--geometry` reads;
`security cms -D ... -o` and the form of the profile's `ExpirationDate`; command-line signing
with a free personal team; the error words the script turns into sentences; whether a
keychain box comes up; the real width; the 7 days. All of it is written from what is known
of them and walked only against stand-ins on Linux (each Mac command stood in for: every
mode, each stop above, an interrupt mid-build, a failed write of the settings file). If
command-line signing balks, `open.command` and Run in Xcode do the same with the same files.

### When this copy stops opening (lead R39)

A free Apple Account's install stops opening 7 days after its profile is made. Until version 4 only the
Mac said the day. Now the app says it, from the profile iOS keeps inside it:

- **In Settings**, at its foot: "This copy works until Monday, December 28 at 11:19 PM.", on the phone's
  own clock, zone and 12 or 24 hours. No-break spaces hold "December 28 at 11:19 PM." together, so that the
  time never stands alone on a line; at the accessibility text sizes, where that is wider than the page, each
  of its words may start a line (`ShownText.loose`).
- **At the top of My School**, the same line, in the copy's last two days.
- **"Remind me the day before"**, with a bell before it, under the line in Settings: iOS asks once, and the phone sets one
  notice of its own for 6 PM on the day before the end, "Snowlight stops opening tomorrow. Install it
  again to keep it." The button is then ticked, and a tap takes the notice back. Once that time is past
  there is no button. Where iOS refuses, "Open Settings" stands in its place.

`Files/InstallEnd.swift` looks for one key in the profile's bytes, `ExpirationDate`, and takes its date
only where the key is there once with a whole date after it, and only in a profile that has the key of a list
of phones, `ProvisionedDevices`. A profile for TestFlight or the App Store has no such list (Apple's TN3125)
and its date is not the day the copy stops, so those copies say nothing and set no notice. Everything else in
the profile (the team, the person's name, the ids of the phones) is not read. With no profile (the simulator,
so every picture and test of CI but the one with a made-up end) or a zone the app's list does not have, nothing is said; and nothing
once the end is past. `Screens/SettingsFoot.swift` says what is shown and when the notice is due, pure and
tested (`InstallEndTests`). `Shell/ThisInstall.swift` reads the profile and speaks to iOS (rule 12). An
install before the notice is due has a later end, so each time the app comes to the front a notice that
is set is set again for the end of the copy that is there, and one the phone has already shown for the
copy before is taken out of Notification Center (only while this copy's own is still to come). That
holds from the first time the new copy is opened: `tools/phone.sh` starts the app, and where the phone
was locked and it could not, it says that opening the app once moves the reminder too. Until then the
old notice would come at its old time. Nothing of it leaves the phone.

**Settings' last row** is the approved drawing's (`settings-light.html`): the app's icon, in the drawing's thin
ring, and its name over two links in grey, always right after the last section: at the page's own foot, as drawn, it left a hole over it. The links' words are the two pages' own titles on the site, "How Snowlight
guesses" and "Privacy policy" (golden family `pages`), in place of the drawing's "How the chance works"
and "Privacy"; `Files/SitePages.swift` makes their addresses. **Above it and above the line of the end**
stand whose app it is not, "Not made by a school or government. It can be late or wrong, so check with your
school.", the link "Support", to the site's own page
(`web/src/copy-support.ts`, `snowlightmap.com/?support`), which the App Store asks for, and one row, "Map data", with a link to
OpenMapTiles and one to OpenStreetMap: the site's own two addresses of its map's credit (`Map/MapNames.swift`), whose
credit on the map itself stays as it is. A third link does not
fit beside the two of the last row, and the last row and the end's line keep their places: with two schools saved and the
end's line, the fullest page, the row took what was free over the foot and between its parts. None of these
has a drawing: they are the page's own grey line, links and row. The picture is `light-settings-install` (`-tour.install ends`,
`Tour/TourInstall.swift`), in the map job.

### The Lock Screen's widgets

Two sizes of one widget, both in the picker (`Widget/`). The round one is a closed ring filled to the chance, with
"41%" and "TUE" in it. The wide one has three lines: "41% tomorrow", "Chance of no school" and the school. When a
closing is posted the ring is whole and says "Closed", and the lines say "Closed today" and "Posted 5:42 AM". The
Home Screen's takes the same faces from the same reads (below).

**What they say** is SnowlightCore's (`Screens/Glance.swift`), read off the model of My School at that moment, so it
is the app's own number and the app's own day. iOS is handed the faces of the next 30 hours at once, each with the
moment it is from, and shows each at its time.

| What is so | The first two lines | Round |
|---|---|---|
| a chance | 41% tomorrow / Chance of no school | the ring to 41%, at most to 95% |
| a posted closing | Closed today / Posted 5:42 AM | the whole ring, Closed |
| the same, not said again for 90 minutes | Closed today / Updated 5:52 AM | Closed, no ring |
| another status | Delayed start today / Today, 10:00 AM | Delayed (Remote, Early), no ring |
| a school day, nothing posted, no chance | Nothing posted today / Updated 8:10 AM | a clock |
| a weekend, in a break too | No school today / Next chance Sunday | a calendar |
| another day of a break or a holiday, by the calendar | Most schools off Mon / Next chance Sun, Jan 3 | a calendar |
| what was read is over 90 minutes old | No update / since 6:12 PM (Offline, where the phone is) | No data |
| nothing was ever read | No update / Tap to open | No data |
| no school picked | Pick a school / in Snowlight | Pick |

A chance needs both files, the chances' and the closings', to be at most 90 minutes old: a closing may be posted that
nobody could read. The face for when that is over is already in what iOS was handed, so no old number stays however
late iOS comes back. The day turns at the school's own midnight and its own 3:30 PM and 7:30 AM; a time is on the
phone's clock. A name too long for its line gives way to the date. After the last of
the 30 hours stands "No update".

**What they read.** A widget has about 30 MB of memory, so it never reads a file of the whole country's chances. The
same run of the reads as the app's, in a small form (`RootedRun(for: .widget)`), asks for `live/closings.json`, the
school's own part of the chances (`predictions/parts/<number>.json`, one of 127, about 38 KB, some 7 KB as sent), and
where it has no record of the school, the site's list, its index and one shard. It asks both roots, as the app does.
A part says which it is: another one, or the whole file, is refused. What it read is kept in the shared folder, with
its true time, for the next time, and a file that has not changed is not sent again.

**What they took.** On a simulator at GitHub (iOS 26.5) the widgets' process held 12 to 20 MB and never more than 21
(`footprint`'s own count), the same with 6,000 rows in the closings file. A real phone was not measured.

**When they read.** iOS gives a widget some 40 to 70 readings a day and promises none. It is asked for one every 20
minutes from 5 to 11 PM before a school day and every 15 from 4:30 to 8 AM on one, on the school's clock, once an hour
in between, and every four hours where no school day is near: about 50 on a school day.

**What the app tells them.** The home school's id, in a file of the shared folder (`Net/SharedPlace.swift`), and for the Home
Screen's the list of the saved schools and their maps. It has them drawn anew when the home school changes, when a map has been drawn, each time it comes to the front, and while it is
there, a few seconds after what they say would change (`Shell/LockWidgets.swift`). A tap on one opens that school in the app.
Before a phone just started is unlocked, that file cannot be read: they then say that there is no update, and not that
no school is picked.

**The app is the same with them and without them.** `project.yml` does not know of them. `project-widget.yml` is
`project.yml` whole (XcodeGen's `include`) with the targets of the two extensions, the widgets' and, from
`project-card.yml`, the live card's ("The live card in Messages" below), and adds to the app's own target
four things: the two extensions, the entitlements file with the group, and the app's own address and the group's name
(`Card/Opens.plist`, which stands in for `App/Info.plist` and so says its one key too). It makes a project of its own,
`ios/SnowlightWithWidget.xcodeproj` (git-ignored). `widget.lock` holds all of that line by line. In an app without
that Info.plist line there is no shared folder, and nothing of this is done.

`project-alerts.yml` is that project whole once more, with what alerts need, for a paid account alone (next part).

**A free Apple Account.** Whether one signs an extension and an app group on the owner's phone is not known until
it is tried. Apple's table "Supported capabilities (iOS)" ticks App Groups for a free account, and an
extension is no capability.

### Alerts and friends: what they share

Three parts of the app send something to a server or draw what a person added, and these pieces are theirs together, so each is
there once:

| Piece | What it is |
|---|---|
| `Files/ServerAddress.swift`, `Net/ServerFetcher.swift` | Every call the app can make to its server, and the one file that sends them (rule 5). The answer is `ok`, `refused` with the server's own words, never shown (`ServerRefusal` reads them), or `unreachable`. |
| `Shell/PhoneKeys.swift` | The phone's two keys, in the Keychain, on this device only: no backup has them. iOS keeps a Keychain when an app is deleted, so a fresh install forgets both first (`InstallMark`). Where a key cannot be kept, what it is of may not stay on. (`phone.keys`) |
| `Age/`, `AgeAnswer`, `AgeQuestion`, `AgeTalk` | The one question about age, for people of 13 and older: iOS is asked first (Declared Age Range), and where it says nothing, or gives no answer in six seconds with nothing of its own on the screen (`AgeTalk`, `AgeWait`), the app asks for a month and a year. iOS's own answer still counts when it comes late: "too young" closes the question and turns off again what was turned on, "old enough" changes nothing. Only yes or no is kept, on the phone, and nobody is asked twice. (`phone.age`) |
| `Picture/`, `SharedPictures`, `SharedPlace.picture(of:)` | A person's own picture of a school, a PNG of 256 by 256 in the folder the widgets share. Without one nothing is drawn and no room is kept. |
| `Files/JoinLink.swift` | A friend's invitation, `snowlight://join/<code>.<school>`, taken only in that very form (`core.card`). |
| `Shell/AppDesk.swift` | The schools, the picks and the way to a school's page, for the parts that stand on several pages. |

The places of friends are `Friends/FriendsSection.swift` in Settings, `Friends/FriendsPart.swift` in
Call it and `Friends/JoinPlace.swift` over the pages ("Friends in Call it"). A group is started or joined only in the form of the
app with alerts (`FriendsStore.isThere`), the one with the right to ask iOS for an age: in another Call it has no word of friends, and
an invitation that opens it says "Friends isn't open right now.".

**What is seen without a server.** `tools/server-check.sh` builds `Net/ServerFetcher.swift` as it is but for one line, which moves
each call to a server on the same machine, and holds all twelve calls to their method, path, headers and body, and
what the app makes of a refusal, a redirect (not followed), a page of another's, too long an answer and none. `iOS core` runs it on every push.

**The form of the app with alerts.** `project-alerts.yml` is `project-widget.yml` whole, and adds the rights in
`App/Push.entitlements` (alerts, those that may show at once, the age range and the widgets' group) and the storm card.
`alerts.part` holds it line by line. A free account can sign none of that, so `tools/phone.sh` stays with `project-widget.yml`; an app
built without them does not say of itself that it may have a storm card (`ThisApp.hasAlerts`), shows no switch, starts no group and asks for nothing.
The seven places in the code that keep it so are held by `alerts.part` as well: the pictures and the UI tests run with the tour, which
has an answer of its own to whether alerts and friends are there, and cannot see the app's go wrong. The map job builds the form with alerts, unsigned
(`tools/widget-check.sh`), and `store.sh` makes the App Store's build of it. What signing it needs of the Apple account is not proven yet.

### Alerts and the storm card

**The switch** stands in Settings after Saved schools (`Alerts/AlertsSection.swift`) and, until alerts are on or a person said not now, on
My School (`Alerts/AlertsOffer.swift`). A tap asks for the age, then iOS asks whether alerts may be shown, then Apple gives
the phone's address, and only then does the server hear of the phone. Where one of these says no, alerts are off and the line says why
(`AlertsModel`): off in iPhone Settings, for people of 13 and older, or not possible now. No state has more than one short line on the
page; what is longer, as the whole of what the server keeps, is behind a "?" (`Shell/MoreWords.swift`, the same for friends).

| Piece | What it is |
|---|---|
| `State/PhoneBook.swift` (core) | Which call goes to the server and when: the phone made known, a change, "still here" after 7 days, and forgotten. It keeps what the server last took, so nothing goes twice, waits as long as the server asks, and says what is still owed. |
| `State/AlertChoices.swift`, `Screens/AlertsModel.swift` (core) | What a person wants to be told, and the words and rows of the section. |
| `Alerts/AlertsDesk.swift` | The one that holds it while the app runs, asks iOS and sends (`alerts.desk`). |
| `Alerts/PhoneNotices.swift` | Everything asked of iOS about alerts, and the app's own object that hears of one. An alert shows while the app is open too, and a tap opens its school (`alerts.notices`). |
| `Alerts/NoticeSchool.swift` | Which school an alert is of. |
| `State/StormMorning.swift`, `Screens/StormFace.swift`, `State/StormPlan.swift` (core), `Widget/StormCard.swift` | The storm card on the Lock Screen, in the Dynamic Island, on a watch and in a car. |
| `Alerts/StormCards.swift` | What the phone does for it: it tells the server Apple's address to start one, ends the older of two for one school and day, and ends all where they are off. The app itself starts none (`alerts.storm`). |

The bodies the app sends are held to the server's own (`Fixtures/phones/phones-golden.json`, a copy of `api/test/phones-golden.json`; `PhoneBookTests`).
No number stands on the app's icon. An alert is its words alone, as the server sent them. In an app built without alerts none of this is there. For pictures the tour has `-tour.alerts`,
`-tour.storm` and `-tour.notice` (`Tour/TourAlerts.swift`), and `-tour.age` for a stand-in for iOS's answer about age (`Tour/TourAge.swift`).

### The Home Screen's widget

It has three looks, each small, medium and large: the night map, the snow hill and the light beams ("The other two looks" below). What is
said here of the night map's words, lights, map and readings is so of all three.

The night map (`Widget/HomeWidget.swift`, `HomeViews.swift`; an iPad's are less tall, so the words stand on
the widget's foot): the roads and the water around the
school on black, a light on the school, a dot for each school around, and big words. The words stand in the widget, never in the
picture. What each says is `Night`, a part of the same `Glance` the Lock Screen shows, so the two never differ.

| What is so | The light on the school | The words |
|---|---|---|
| a chance | a teal ring, as full as the chance and never whole | 41% / Chance of no school / Tomorrow |
| closed, delayed, remote, let out early | that status's own color | Closed / Today · Posted 5:42 AM / 66 of 96 nearby schools |
| the same, not said again for 90 minutes | its outline, on a dimmer map | Closed, and Updated 5:52 AM |
| a school day, nothing posted | white | Not posted / Today |
| a weekend, in a break too | white | No school / Saturday / Back Monday |
| another day of a break or a holiday | white | Winter break / Most schools off / Back Mon, Jan 4 |
| too old, or never read | out | No update / Since 6:12 PM, or No data / Tap to open |
| no school picked | a white plus | Pick a school / Tap to pick |

**The day** of a posted status stands in the bright line right under the big word on every size, so that a closing of tomorrow is not taken for today's; how
many schools are closed stands in the gray line. On the medium snow hill the day begins the one line in the snow, and the medium light beams do not say how many.

**The other lights are real schools.** Each dot is a school of `points.bin`, where it stands. It is lit blue or amber only
where a closings file of the last 90 minutes, of the same edition of the directory, says it is closed or delayed on the very day the words are
about. On a tinted or clear Home Screen, where there is one color, a closed one is a full dot
and a delayed one a small ring (`LateRing`). "Nearby" is 15 miles around, on every size. A light is faint where a word stands over it, and none is under the ring.

**The map.** A widget cannot run a map engine in its memory. The app draws one picture for each size of each saved school
(`Map/NightPictures.swift`, by the style `Map/Styles/night.json`, drawn from the same street tiles as the app's own map), while it is in
front and online, and leaves them in the shared folder with the dots' places (`NightGround`, `Net/NightFiles.swift`). A picture is drawn once, and
again only for another edition of the directory. It is kept in grays, a quarter of the memory that colors take. Until it is there, the widget is black with faint rings around the school's light, and says the same words.
The three looks on one page took the widgets' process to 28 MB on GitHub's simulator, of about 30. So the made-up school's picture, up to 1.3 MB on the large size,
is asked for only in the gallery, before anything is known, and where no school is picked.

**Whose school.** The widget's own editor lists "My School", the school that is home in the app, and each saved school. One taken out of the app's list stays the widget's school until
another is chosen; its map and what was last read of it stay for a week after a widget last asked (`SharedAsked`). The Lock Screen's have no such choice: they show the home school.

**In the gallery** it shows a made-up school's map (`Widget/Night.xcassets`) and says whose map it is, © OpenStreetMap contributors.

**The other two looks** (`Widget/HomeLooks.swift`). They say the same words, made in the same place (`Night`, `Screens/HomeLook.swift`), by the same reading.

- **Snow hill** (`HillViews.swift`, `State/HillPlan.swift`, `State/HillInk.swift`): the app's icon. Its snowflake fills with light from the snow up,
  as far as the chance. Only a posted closing makes it whole, and then the sky is blue. Delayed, remote and let out early are its outline in that status's
  color. It has no map.
- **Light beams** (`BeamViews.swift`, `State/BeamGround.swift`): the night map seen from low over the ground. A light stands over the school,
  as high as the chance, under dots that show how high it can go. Over a posted school it has no end. A school around throws up a light where the night map lights its dot.

**Picking a look.** Each look is a widget of its own in the gallery: the night map first, by the name in iOS it always had (`snowlight.home`), then
`snowlight.hill` and `snowlight.beams`. The widget's editor has "Look" under "School", with the three names, so any of them can be changed where it is
and keeps its school. Each of the three has an editor of its own in the code, since iOS asks for the value a question begins with without saying which of them it is for: with one for all
three, a new snow hill would begin as the night map. Both answers are kept as plain words (`DynamicOptionsProvider` over text). With a school as an `AppEntity` and the look as
an `AppEnum`, the editor on the simulator kept what was chosen and the widget was still given the value it began with. A widget from before there were looks has none kept with it and stays the night map.

**The map of the light beams** is drawn only where that look is in use. Only a widget can read what its owner chose, so each time iOS asks one for its
faces it leaves the sizes of the light beams on this phone in the shared folder (`SharedLooks`). The app draws those sizes the next time it is in front, and throws
them away once no widget has that look. Until then the light stands on black with faint rings, with the same words.

**What it reads** is what the Lock Screen's read, once for both: a reading of a school that is under way, or just made, is
handed to every widget of that school (`WidgetReads.swift`).

**`tools/phone.sh` tries it and does without it.** It builds the form with the two extensions first, in a build
folder of its own, reads back from what was signed that both the app and the extension have the group, and
installs it. Whatever goes wrong there, a project that is not made, a build, a signature Apple refuses, an
install the phone refuses, it says why in one line, shows the lines that say error with the private values
hidden, and then builds and installs the app alone as if the other had never been. Only two causes end the
run at once, since the app alone would meet them too: a key this Mac does not let `codesign` use, and a
locked phone. Where Xcode could not use its Apple Account, or the Mac did not get through to Apple, it says
that Apple was not asked: that is no answer on them, and the question is still open. Its last lines say
which form is on the phone: "the app is on the iPhone WITH the Lock Screen's widgets" (and the live card, where it is in the project) or "WITHOUT the live
card and the widget", and why. The two go on together or not at all.
A phone can also take that form and then not start it. For a developer it does not trust yet and for an app
group it refuses iOS has one sentence, so the script cannot tell which: it says which form is on the phone and
until when, what to tap or where the log is, and that, should the app still not open, a run with `--no-widget`
puts the app alone on the phone. It ends with 3, as wherever the app is on the phone and was not seen to start.
The two take a second and a third of the 10 identifiers a free account can make in a week,
`<phone app id>.widget` and `<phone app id>.card`, the same every time.

CI builds both forms unsigned on every push: `project.yml`'s in every job, and this one in the map job
(`tools/widget-check.sh`: Release for a generic iPhone, the identifiers, each extension's kind and its
version looked at, and that the widgets hold nothing of the map's engine).

### The live card in Messages

"Text a live update", on My School and on any school's page under what leads it, puts a card in a message: the
snow hill of the Home Screen's widget, its snowflake lit as far as the chance of no school, with the school and the day. It is sent once, by the person, in iOS's own sheet. In
a chat on an iPhone with Snowlight the card then keeps itself up to date: the light climbs and sinks as the chance does, and
once a closing is posted it fills the snowflake, the sky turns blue and the card says Closed. No second message is sent.

**How.** An iMessage extension (`Card/`, target `SnowlightCard`) with a live layout (`MSMessageLiveLayout`): iOS
starts it when a chat with a card is opened and draws its view where the bubble is. Nobody can push to it and it is told
of nothing, so it reads for itself, by the app's own code (`Net/`, compiled into it by the project): at once, then the
closings about once a minute and the chances about every five while a card is on the screen, and nothing once the last has
left it. Each school with a card on the screen has one reader, however many cards it has (`Card/CardReads.swift`), in the small
form the widgets read by (`RootedRun(for: .card)`): the closings, the school's own part of the chances
(`predictions/parts/<number>.json`, about 38 KB) and its record. Where the host says that it has no such part, or sends
another thing in its place, the same read goes on with the whole country's file, and so does every later one while the card is on the
screen; no copy of that file is kept. A read that fails on its way says nothing of the part, and the part is asked for
again. So a card moves while somebody looks at the chat; opened later it goes from what it last said to what is true now.

**What a card is** (`Files/CardLink.swift`): the site's link to the school with `&card=1&day=YYYY-MM-DD` after it.
One card, one school, one school day. The site opens the school from it and passes over the rest.
A card is text someone sent, so it is taken only where the address made again from what was read out of it is
that very text (`core.card`); any other says "Update Snowlight to see this." and reads nothing.

**A tap opens the school in the app.** iOS lets an extension of Messages open its own app and nothing else, no page of the
web either (Apple, `NSExtensionContext.open`), so the app has an address of its own, `snowlight://school/<id>`. The form with the
extension alone brings it to the app (`Card/Opens.plist`), and `RootView` opens that school's page. Any app may send such an
address, so it is taken only where it is that very form around a school's id, and it does no more than open the page.
On the phone of somebody who has just got the app no school is picked yet: the page then comes over Pick, with the closings
and the chances read for it, and Pick is there again when it is closed.

**What it says** (`Screens/LiveCard.swift`, on `mySchoolPage`'s own rules but for the two below): the chance; Closed, Delayed start, Early dismissal or Remote day as posted, a delay never as a full snowflake; a
posted status taken back, and then the chance again; nothing posted; and, while it cannot read, what it last
said, a chance for no longer than 90 minutes after its file was made: then all light goes out and the card says "No update, Since 5:02 PM". What it last said is kept on the phone for the 50 newest cards (`State/CardMemory.swift`): the
kind, the number and the time, under the school and the day. Once the day is over it stays at its last true word with
the day, and reads no more; that nothing was posted it says only where that was read once the day was under way, else no more than "Over". No chance is ever drawn as full: only a posted closing fills the snowflake, and a chance of
95% or more leaves its tip dark.

**The words on it** (`Screens/CardHill.swift`) are few: the number and the day over "Chance of no school", or "Closed" over "Today · Posted
5:42 AM". "Today" and "Tomorrow" stand there only while they are true on the reader's clock and on the school's; else the day has its name. When it
was read is not on the face: the face is gray once that is too long ago, and VoiceOver says the time.

Two things the app need not mind and a card must, since it may be the only thing somebody looks at. A card that said a posted
status takes it back only by a closings file made no earlier than the one that said it: while that file cannot be read, is of
another directory or is an older copy, the card stays at Closed with its time, whatever chance is read beside it. And a chance
had beside a closings file of another directory, or one older than 90 minutes, is not on the face: that is the gray one, and VoiceOver
says the number with its own time. With no closings file at all no chance is given, as in the app: "Snowlight can’t reach its data right now."

**How the light moves** (`State/CardLight.swift`): from what was last shown to the new number, slower for a longer
way, and the figures turn with it; for a closing the number goes first, the light runs to the tip while the sky turns blue, and only then the word Closed stands
there; back when it is taken back; not at all with Reduce Motion. A move that has begun ends before the next. A card put away half
way begins anew at what is true when it comes back.

**On a phone without the app** (`Text/CardMessage.swift`) the message is a picture and two lines under it, and none of it ever
changes. So it says when it was so, close to the word, and that a tap shows it live. The picture (`Text/SentCardView.swift`,
`State/SentPlan.swift`, `Screens/SentCard.swift`) is the medium widget's: the big word in the sky beside the snowflake, "Tue, Jan 12"
over it and "as of Mon 9:20 PM" under it, and in the snow one button, "Tap to see it live". Under the picture stand "Maple Street
School: Delayed start Tue, Jan 12 as of Mon 9:20 PM" and "Get Snowlight for updates". A phone may show these lines and not the
picture, as Messages does of somebody it does not know, so the first says all of it by itself, and the list of chats says the same;
a name so long that the status or its time would be cut off there stands after them.

- **The time** is when the file that says it was made, on the school's clock: "as of 5:49 AM" on the day itself, with its weekday of any other,
  the date alone from six days on. No hour a late start begins at stands there, and no "tomorrow": the picture could not take them back.
- **The shape.** Messages draws the picture 280 points wide and lets the whole bubble be 293 high, words and all; what is over is cut
  off above and below (measured in the simulator's Messages, iOS 26.5 and 27.2, on an iPhone of the usual size and on no other). Four
  lines of words leave 204, so the picture is 280 by 184, and larger text on the phone cuts only sky and snow, up to the largest of the
  usual sizes; there a name of two lines takes the button. At the accessibility sizes the words nearly fill the bubble and the picture
  is a strip over them. Apple's page says that Messages cuts 6 points off at each side; it cut none there, and no word or button stands
  so near. The picture before was 240 by 284 and lost the snowflake's top and the date. Messages lays the app's icon on the top left
  corner, so the name begins beside it; the picture has the icon too, a little smaller, for a phone that lays none there.
- **The button is drawn, not real.** A tap anywhere on a message is Messages' own. By Apple's account an iPhone without the app shows
  the app's name under the message, and a tap on that name leads to the app in the App Store; no page of Apple's says that a tap on the
  picture does too, and it was not seen. On a Mac a click opens the message's address, the site's page of the school with the day's news.
  Systems older than iOS 10 get the picture and that address as two messages. Of a text that goes out as SMS Apple says only that this
  layout supports it, and of an Android nothing. Before the app is in the App Store there is nothing for a tap to lead to.

**Where the button is.** Only in the form with the extension in it, on a phone that can send messages, for a school whose
day is told (`Text/ThisApp.swift` looks for `SnowlightCard.appex` inside the app). In the form without it there is no
button and the page is as it was.

**A bubble iOS says nothing about.** iOS is to hand a bubble's part the message it stands for. Until it does, the
card says "Tap to see this.", from the first moment the bubble is there and on both sides of the chat: it once waited three
seconds before it said so, and stood gray and empty for as long on the phone that got it. It says so with its view, with its first
layout and with every call of iOS that names no message, whichever comes first, also where iOS calls it a bubble only later. Asked for its
size before the chat has a breadth, it gives the usual one (`CardPlan.width(in:grown:)`), never none. In a bubble Messages
keeps under 100 points high the hill would have letters too small to read, so the card is its few words alone (`CardHill.few`). A message with no address
keeps those words in the bubble, and over the chat says "Update Snowlight to see this." The tap asks iOS
for the card over the chat (`requestPresentationStyle`), where it does name the message, and the card tells the tapped
bubble, which is live from then on until the chat is left. Messages lays the app's icon and name on the bubble itself,
so the card leaves them out there and draws them only over the chat.

**A tap iOS leaves unanswered.** Whether iOS opens the app from a bubble is iOS's to say. Where the app has not come two
seconds after the tap, the card opens over the chat instead, live, so a tap always does something.

**What it does not do** (`card.extension`): it never sends, puts nothing in the field, does not ask who is in the chat,
has no entitlement and asks for no permission. A tap opens its own school in the app, and nothing else.

| File | What it does |
|---|---|
| `Files/CardLink.swift`, `State/CardMemory.swift`, `State/CardLight.swift`, `State/CardPlan.swift`, `State/SentPlan.swift`, `Screens/LiveCard.swift`, `Screens/CardHill.swift`, `Screens/SentCard.swift`, `Screens/LiveText.swift`, `Words/CardLines.swift` | all of it that is a rule, on Linux too (`LiveCardTests`, `CardHillTests`) |
| `Hill/HillDrawing.swift` | the snow hill itself, one drawing for the widget and the card |
| `Text/LiveCardView.swift` | the card, 240 points broad and 262 high, the same in a light and a dark chat. It keeps one height through all it says and gets higher with the phone's text; from the accessibility sizes on, what is one line in the snow stands in two. Messages keeps the height a bubble once had: where the text was made larger since, the card takes the largest size it has room for there (`CardPlan`) |
| `Text/TextUpdate.swift`, `Text/CardMessage.swift`, `Text/ThisApp.swift` | the button and iOS's sheet, the message, whether the extension is there |
| `Text/SentCardView.swift` | the picture for a phone without the app, 280 by 184 points |
| `Card/CardViewController.swift`, `CardStore.swift`, `CardReads.swift`, `Pictures.swift` | the extension: its view in the bubble, one card, the reads of each school with a card, the drawings |
| `Card/Opens.plist` | the app's own address, for the tap; and the one key of `App/Info.plist`, whose place it takes |

**What the simulator showed, and what it cannot.** On a Mac at GitHub (iOS 26.5, a made-up school, files served there):

- **Sent, tapped, live.** Messages sent the card and wrote "Delivered" under it. The bubble said "Tap to see this.": the
  simulator tells a bubble which message it stands for no more than before. A tap on it opened the card over the chat, iOS
  handing the message over, with no step of the test's. Closed again, the same bubble in the chat said 41% and went by itself to
  64%, to 91%, to the whole snowflake and "Closed", and back to 41% when the closing was taken back; light and dark; nothing was
  sent again. With no network it kept what it said, and an hour and a half later it was gray and said "No update".
- **The light.** From one number to another and to a closing it moved at the screen's own pace, 60 pictures a second.
- **The address.** The app opened by a card's own address shows that school with its live number, over another home school and
  with no school picked. A tap on the opened card does it too: the app came to the front at the card's school.
- **Both sides.** The bubble not tapped yet says "Tap to see this." on the sender's side and on the side that got it. For a moment
  before that the receiving chat can hold Messages' own small empty bubble. Tapped there, the card showed 41% and kept it in the chat.
- **Room and memory.** Every face fits the card's height at four text sizes, up to the largest, and in a bubble whose height is
  from the standard one. The smallest words are a very long school name's, just under 10 points at the standard size. The first
  picture of a card took 0.6 s in an app just started and 0.05 s after that. In Messages itself the card's part stood at
  about 63 MB with the small files, 71 to 82 MB at its peak (`footprint`). Each school's card reads for itself: ten cards of ten schools took
  2 MB more than one in an app of their own, and about 285 MB more where the host had no small parts and each read a file as large
  as the whole country's.
- **The app taken off the phone.** The same chat, opened after Snowlight was deleted, shows the last picture Messages kept
  of each bubble, still, with "Get Snowlight" under the one that was received.

- **The message for a phone without the app** (iOS 26.5 and 27.2, every status, a school name of two lines, dark, six text sizes). In the
  chat of the one who sent it the picture stands whole over its lines, with nothing cut off up to the largest usual text size; there the
  drawn icon's tip shows over Messages' own, and for a name of two lines, whose words then take five, the button is cut. The simulator
  gives the phone that got it no picture: it calls the sender unknown and shows the lines alone, with the app's icon, and after the app is
  deleted without it. A tap there did nothing, and no "Get Snowlight" link stood under these.

Not seen in any run of these words: the picture on a phone that got it, what a tap does there, and the button's own sheet, since the
simulator cannot send a message from an app. Only two iPhones can show whether iOS hands a bubble its message there:
developers have written to Apple that live layouts stay empty on real iPhones since iOS 17. The build for the App Store has
the card all the same, so that TestFlight can show it on two. Until they have shown it, a build for review is sent with
`STORE_CARD: without` in `ios-store.yml` ("To the App Store" above): that build has no card and no button.

## My School, live (route steps 7 and 11)

My School shows the chosen school's real day, read from the same files the site reads and kept
up to date by itself. The school is the home school the phone keeps, the first of its saved
schools; LR-6's school built into the app was dropped (LEAD-RULINGS R36).

| File | What it does |
|---|---|
| `Files/SiteFiles.swift` | `data/files.json`, the plain-named list of the site's hashed files (S1, written by the site's build). It names four files the app reads: the search index, the schools' places, the map's school tiles and the details index. A published name is taken only where it is that file's own, with or without a content hash; anything else is had as none. It makes every address of the site the app reads (`core.address`) |
| `Files/DetailsFiles.swift` | the details index and a shard of 256 schools, checked row by row as the site checks them (`data/details.ts`, `data/details-format.ts`), and one school's record. S3's `shown` names come from beside the rows; without them the school has no name to show, never the directory's own spelling |
| `State/LiveRun.swift` | the run of the reads, a pure function of what happened and when: which file to read next, what an answer changes, what the screen shows, when to look again |
| `State/LiveRoots.swift`, `State/RootedRun.swift`, `Files/LiveAddress.swift` | which of the two live roots a live file is asked of and when the other is asked, the run above over the two, and their addresses ("A network that blocks the live host" below) |
| `Net/SiteFetcher.swift`, `Net/PhoneOnline.swift`, `Net/LiveSchool.swift` | the kit's part: the reader of the site's files, the system's word on whether the phone is online and in Low Data Mode, and the loop that does what each step of the run says. Bytes are read into checked files off the main thread |

**The rules** (each in `LiveRunTests`, on a fake clock and a fake network):

- With no school, nothing is read, but the two files of the map of the whole country where it is seen, behind Pick
  on the open Duo and after "Not now", or of a page a live update opened. With a school's page open over that map, the season file too. With
  one, files are read only while the app is in front, at the site's pace: the closings file each minute, the predictions file each five, the season
  file each ten. While the phone is in Low Data Mode each waits twice as long (`LiveRun.saves`; Apple's own word for it,
  `NWPath.isConstrained`): two minutes, ten and twenty; the first reads and the tries after a failure come as soon as ever. The screen shows itself again at each answer and at each turn of the day (7:30
  AM, 3:30 PM, midnight) by the clock alone.
- The school's record takes three small reads, each naming the next: the list, the index, the
  shard. A try that fails starts again from the list, 1 s later, then twice as long each time, at
  most 30 s, as the site's own tries do. So while the site has no `files.json`, the screen says
  it cannot reach its data and shows the day within half a minute of the file's coming.
- A live file that has never come is read again 1, 2, 4, 8 and 16 s after a failure, and from the
  start when the app comes back to the front or the phone back online.
- With the phone back online every live file is asked for at once, held or not, each by one read and no two of one
  file at a time; and so is each older than its pace when the app comes to the front. So the chance comes back with
  the closings. After a failure the waits are the usual ones. A file held stays through
  any failure, half file or older copy, and its update line says how old it is.
- "Try again" (`LiveRun.again`) reads at once the live files, those held too, a record that is not had, and with them the
  records of the other schools and the map's own list (`MapFeed.again`). A read on its way is that read and gets no
  second one; a host that said "too many" is still given its time; and the tries the run makes by itself stay as they
  are. The button waits until the closings file and the record have been answered for (each read has 20 s), and for
  2 s at the least, so however often it is tapped there is one try every two seconds at the most. The line stands
  meanwhile (`TryAgainTests`).
- With no tap a server that was down is found again within a minute, and a phone back online reads at once. After an
  outage of the server alone, what failed with the closings file is asked for as soon as that file is had again, so the
  chance comes back with it.
- A status posted for the school's day is on the screen as soon as the closings file and the record
  are had. It does not wait for the predictions file, by far the larger (718 KB as sent on Dec 22,
  2026), which on a slow network can take its whole minute. Every other page waits for both,
  and so does a posted status in the hours when the day is not one and the same on every clock of
  the contiguous US, since the school's own clock comes with the predictions file.
- After a night in the background every file is due at once, by whichever of the two clocks
  counted the night; a read that was on its way is given up. The day shown is the clock's own, so
  yesterday's closing is never said of today. A clock set back holds no read off.
- A season file whose counts end on an earlier day than those held, of the same school year and
  directory, is an older copy and is not taken; it is the one live file that does not say when it
  was made. The site takes each as it comes.
- Back after more than twenty minutes away (as long as a file counts as live), "No closing or
  delay on file" is not said from what was read before: the shapes of what is coming stand there
  until the first reads since have ended. What was posted for today before is shown meanwhile. With
  the phone offline the page stands as it was, its update line saying of when.
- A read made on coming back that brings nothing is tried again 1, 2, 4, 8 and 16 s after, and not
  a minute after: a phone just woken often loses its first reads with last night's connections.
- The system may end a read when the app is put away. One for something never had is then no
  try: it starts over the moment the app is back in front, and the screen shows what is coming
  meanwhile, not that the data cannot be reached.
- When the school is changed, a late answer for the one before changes nothing.
- When a live file comes from another edition of the directory than the school's record, the list
  and the record are read again at once, and while the site still serves the old edition, one,
  two, four, eight and then every ten minutes later. Until then a closings file of the other
  edition is not shown: a school is its place in one edition, so not even "nothing is posted" can
  be said from it. What the file before it had posted for the school stays ("While the directory
  changes" below).
- A school the directory does not have (it closed, and the directory dropped it), by a list read
  anew, is looked for again every ten minutes while it is the one shown. `LiveSchool.directory` says
  so to the saved schools, which show the next one, or bring the Pick screen back where none is left
  ("Pick" above): My School could only say for good that it cannot reach its data. Picked again, the
  very same school is looked for at once, from a list read anew: its day shows, or it makes way again.
- When the school is changed after a deploy, the index read for the one before may name files that
  are gone or that do not have the new school: the list is then read anew at once.

**The whole path** is held by `WholePathTests`, on the same fake clocks and made-up files, in the
pieces the root view joins (`Shell/RootView.swift`): with nothing kept, no live file is read and
the app opens to Pick; the list names the search index, a name is typed and tapped, and Continue
keeps the school; the shapes of what is coming, then its real day, word for word; a changed file
on the screen within its minute; the app closed and opened with no network, then back; an
afternoon, night and morning with the app open; and another school chosen in Settings. At every
second of the first minute and every minute after, the screen is the shapes of what is coming,
the can't-reach line with what stands under it, or the school's page by its name with its update line.

**Against the site's own code** (Dec 22, 2026, 03:36Z's live files and the site's real directory,
outside CI): 200 schools picked at random and the 103 the closings file then had, at 26 moments
(the live files as they were, the day's turns, a made-up storm over the same schools with every
status, shift, reason, note and detail, older, missing and other editions' predictions, a weekend).
Each went through `LiveRun` from the files' bytes: all 7,878 pages say what the site's panel says,
line for line (name, campus, what the school is, status lines, chance, wait line, season, update
line and the map's light), and shows itself again no later than the site's next turn. By its shown
name, 302 of the 303 were among the twenty rows the search gave then; the other is listed twice at
one place, and its twin was there, as on the site.

**How it differs from the site.** The site's panel shows a posted status only once the predictions
file has been read or given up, and shows what it holds from the day before while it reads; the app
does as the rules above say. The site starts a second try beside a slow one after 2 s; the
app waits for the first to end or for its 20 s. The app reads what was never
had at once on coming back to the front, which the page leaves to its next poll.

**How it was proven here.** The kit's `Net/` files were built on Linux against stand-ins for
Combine and Network and run against the real live files and a local copy of the site's own staged
data (Dec 22, 2026): all 118,211 schools of the 462 shards read back at their own places with a
shown name, and 40 schools picked one after another each showed their day within 1.2 s in a debug
build. The live host answered the tags of the files held with 304s. That day's predictions file
is 8.7 MB, twice the size step 3 measured: read in 0.2 s in a release build on Linux, about 80 MB
held in memory while it is shown and as much again while the next one is read. What only the Mac
proves: that the same files and the root view compile against the iOS
SDK. What only a phone proves: the path monitor and the return from the background.

## What the phone keeps (lead ruling R39)

The app keeps copies of public files on the phone, so that a launch says something at once and, with no
network, something at all. LR-7 ("memory only") held until version 4.

| File | What it does |
|---|---|
| `State/KeptRules.swift` | every rule of the copies, each a function with its own test (`KeptRulesTests`) |
| `State/KeptFile.swift` | a copy as it is written: the file's own bytes as they came, and before them which file it is, the moment the app first held it, when it was made, and a sum over all of it. A copy cut short or with one byte turned does not read (`KeptFileTests`): JSON alone would read, and name another day |
| `State/KeptHold.swift` | the copies of the live files while the app runs, apart from what its own reads brought, until the network has answered for each |
| `State/KeptPages.swift` | what the copies may say of a school at a moment, My School's and every other's by the one function (`KeptPagesTests`) |
| `State/LiveRun.swift` | what a copy changes in the run of the reads (`opens`, `opened`, `keptPages`, `copy(of:)`), on the same fake clocks (`KeptRunTests`, several runs of the app one after another) |
| `State/RecordRun.swift` | the same for the other saved schools' records (`opens`, `opened`, `copies(of:)`; `RecordRunTests`) |
| `Screens/WaitingModel.swift`, `MySchool/FirstRead.swift` | the page while it waits, under the school's name, and what stands under its line and its shapes |
| `Net/KeptFiles.swift` | the one file that touches the disk: one folder below Application Support, left out of the phone's backup; a copy written whole or not at all, one thing after another in the order asked for; and what is no copy deleted from the folder as it is listed, since an app ended as it writes may leave a part of one |

The file of how easily the school closes is kept in the same way (`State/PastRun.swift`), for the school of a page.

What is on the disk is what the hosts publish for everyone. A record is kept as the whole shard it came
in, 256 schools, under the id of the school it is for, which the phone's list of saved schools holds too.
No list, no place, no time but the moment a file was first had. Nothing of it is sent anywhere. Copies are read
for a school chosen, and with none for the country's map, which keeps the two files it reads, closings and
predictions, too: so a start with no network after "Not now" can say when Snowlight last got through. The places are not kept, so
no light stands on that map until the network is back. A launch
of the picture tour or a UI test, which has no school of its own, reads and writes none.

**The records of the saved schools.** The records of all of them are kept (lead ruling R40): the home school's as My School
reads it, the others' as their rows and pages do (`Net/SchoolRecords.swift`), through the one keeper of the copies,
`Net/LiveSchool.swift`'s. A school that is only looked at, on its page or a card, has none kept; saved from there it has its
shard read once more, for the copy. The home school's name is drawn as soon as its record is read from the phone, over
the shapes of what is coming, and the closings file alone can then say "Closed": the index and
the shard are not asked for. A live file of another directory has the record read again, as before, and until
that one is had the phone keeps the closings file that goes with the record it has ("While the directory changes"
below). A record is read again too once it was had for a week, the age at which the site's own worker lets its directory go, since the names
the site shows can change with its code. The network is asked for the record once the phone has said that it has none, or
has said nothing for 2 s. A school made the home school whose record the app has already, its page being open or its row seen,
keeps its name and its day: that record is handed on (`LiveRun.handed`), and its shard is read once more where the
phone has no copy of it. A copy is no word of the directory's: it does not bring back a school marked "No longer
listed", and the record of a school the directory is found not to have is deleted. So is one whose
school is taken off the list. A saved school marked "No longer listed" is looked for at each launch all the same: where the record
shown is a copy, the list read once a launch then leads on to the index, 7 KB that nobody without such a school reads. Where the record is had and the data cannot be reached, the line that says
so stands under the school's name.

**When Snowlight last got through.** A copy that may not answer the page (it has nothing for the school's day, and that is
never said) still says one honest thing: under the line that the data cannot be reached, on My School and on any
school's page, "Updated 6:50 AM" or "Offline · Updated 6:50 AM" of it (`KeptPages.lastTime`), from when it may speak and
only while this launch's reads have brought no closings file. It says nothing of the school, and nothing else of the
copy is there: the year's card or a closing of another day would be as good as word that nothing is posted.

**The closings and season files.** With no network the last closings file still says what was posted, with its age: "Offline ·
Updated 6:50 AM". A status told from a copy that is wrong on a school morning is the worst this app
could do, so:

- No status comes from a copy until this launch's first read of the closings file has ended, with an answer or a failure, or has gone on for
  4 s on the clock that only moves forward. A read given up because the wall clock was set ahead does not count as ended. The site's worker does the same with its copy (`LIVE_TIMEOUT_SECONDS`).
  Until then the page waits, under the school's name.
- The age is on the screen in the same frame and is never "Live"; where no age can be told (the phone's zone
  has no clock here), nothing is.
- A copy never says that nothing is posted, which is stricter than the site: the page says that the data
  cannot be reached. The Why page beside one does not say "Not posted yet" either. "Closed tomorrow", where it
  would lead, waits for the chance's first read, as it does on any page.
- A status is of its own day, by the same functions as ever: at midnight yesterday's is gone.
- A copy made, or first had, more than two minutes later than the phone's clock now says is as none: that clock
  was set back, or was ahead then.
- When the network answers for the file, by the word that nothing changed or by a file, the copy is the file held
  where it is still the newest, from the moment the phone first had it, and only then may its line say
  "Live". A moment later than now was told by a clock that was ahead, and is counted back from now by the clock that
  only moves forward, or a chance minutes old would count as hours old. So is that of a file this launch read, at each
  answer the network gives for it: a clock put right while the app stays open hides a chance until the
  predictions file's next answer, at most five minutes on. Else it is gone, from the phone too: a newer file with nothing in it clears everything. Which of the two is
  newer goes by when each was made, so a copy first had by a clock since set back still stands against an older file from a
  host that lags.
- A copy speaks of a school's day alone, on My School and in the other schools' rows, cards and pages, where its
  age is part of what they say ("Every saved school's day" below). The map, the game and the look for a new
  directory are handed only what this launch read, and whether its own first reads have ended: the other schools by the
  two files alone (`filesSettled`, in `State/LiveRun.swift` and `Net/LiveSchool.swift`), the game, which is the home
  school's, once that school waits for nothing else either (`settled`). What leads My School does not tell them that: a chance from a copy may
  stand there while both reads are on their way.
- A copy that cannot be written takes the old one with it.

**While the chance is on its way.** With the closings file read and no row in it for the day, a page that waits only for the
predictions file has the school's name, how new the closings file is, and a shape where the number goes. It does not
say "Not posted yet" (lead ruling R40): on a day with no chance those words would be taken back seconds
later by the page that follows, which says that nothing is on file.

**The predictions file, the tags and the roots.** The largest of the files (8.9 MB, 739 KB as sent, on Dec 22, 2026)
is kept whole, read and written off the main thread.

- No chance is told from a copy before the closings file's first read lets it speak, since a status that read is about to
  bring may stand against it, and none 90 minutes after its file was made, by the wall clock or by the one that only moves forward. The page
  wakes for that moment. The same end now holds for a file read this launch, where a clock set back gave it longer,
  on My School, in the other schools' rows, cards and pages, and in the game, which then asks for no pick. Only a clock
  set back to before the file was had, with the network answering, gives a chance more: it cannot be told from one that was
  ahead, so the 90 minutes are then counted from when the phone had the file.
- Beside a closings file just read, a copy gives the page its chance only where the chance leads, and the line then says
  "Updated" until the predictions file's own answer comes; a status just read is not made to look old for it.
- The school's clock comes with a copy of any age: it is the same in every file of a directory. It does not change with
  the directory either, so a file of the one before tells it too, by the place the school had there
  (`SchoolRecord.place(in:)`), until the first one of the new directory is read.
- Each live file is asked for once the phone has given its copy (2 s at most), with the tag its host gave it and only of
  the root that gave it (`copyFrom`, `State/RootedRun.swift`). An unchanged file then costs a 304. The live host
  gives every file a new tag each time it publishes any of them, so that saves a launch soon after another; one
  later in the day still reads the file.
- With a record kept, nothing would read the site's list, which names the live roots: it is read once a launch, after the
  closings file. A school made the home school later in the same launch does not have it read again.

**While the directory changes.** The site's school directory is made anew now and then, and the files do not change over at
one moment: the closings file is of the new directory some minutes before the site serves a school's record of it, and the
predictions file comes last, up to an hour later. A school is its place in one directory, so for those minutes the newest
closings file says nothing of it. A day the app knows to be posted stays all the same (`State/KeptRules.swift`, rules 12
and 13; `DirectoryChangeTests`), on My School and in every row, card and page:

- The last closings file of the record's own directory is held in memory beside the newer one, and goes on telling what it
  has posted for the school, by the rules of the phone's copies: with its age ("Updated 9:05 PM") and never "Live", never that
  nothing is posted, and each day until its own end. While it has a day posted, no chance leads for that day. A school with nothing in
  it has its page as if there were no such file: its chance stays while the predictions file is still of the record's
  directory.
- The new record, once read, is told by the new file alone. So a closing that was taken back meanwhile stays until then,
  with its age.
- The school's clock is told by the older predictions file until the new one comes, so "Closed" for tomorrow stays the big
  word in the evening. Should the predictions file be the first to change, the record of the new directory comes before a
  closings file of it: the older one then tells the closing by the place the school had.
- A launch in between finds on the phone the closings file that goes with the record there, with its own tag: the newer file
  does not take its place before the new record is had. That file is then read once more with no tag, since the word
  that nothing changed would bring nothing to keep. The predictions and season files are kept the same way.
- A record read again only for being a week old is not taken from a new directory before one of the live files is of it.

What does change: the lights on the map are the newest file's, so a school's own light may be out for those minutes, and the
season's line may be gone. A launch with only the new record and the older predictions file on the phone does not know the
school's clock until the next one is read: "Closed tomorrow" is then a line, not the big word, in the evening.

**A whole week, by the minute** (`KeptWeekTests`). A made-up school's closings are posted, changed and taken back over a week with a new
directory in the middle, whose closings file, records and predictions file come hours apart, so that a phone is opened between them
at any step, and a phone lives through it: the app opened, put away and ended at any
step, a copy on its way to the disk lost with it, on a good, a slow and a silent network and on none, with the phone's clock set back for
some launches. At every step and every minute the page is compared with an oracle written in that file from the rules
above alone, which calls none of the app's rules; and at every step where a copy may speak, and every fourth of the others, the
same school's page made as another school's is held to say what My School says. 60 such weeks were walked when it was written. CI walks the
first, which comes by every kind of page: the Mac jobs run these tests too and have little time left (`weeks` is how many).

## A network that blocks the live host (R36d)

Many a school's and office's Wi-Fi blocks `github.io`, where the live files are. The site then
reads them through a second address on its own domain, which fetches the same files from the
live host (`status/shared/live-proxy.ts`), and the app does the same by the same rules.
`State/LiveRoots.swift` is `web/src/data/live-roots.ts`, step for step; `State/RootedRun.swift`
puts it under the run of the reads, which still sees one read, however many requests it takes.

**The rules** (in the golden family `live-roots`: 215 visits run through the site's own
`rootedFetch` on a made-up clock and network, 72 of them of six reads; `LiveRootsTests`,
`RootedRunTests`):

- The live host is asked first, and alone while it answers: on a good network every read is the
  one request it was. The second root is asked at once when the first's connection fails, or
  something else comes in the file's place, and after 4 seconds without the beginning of an
  answer. So a large file that only takes long to come asks for nothing more, and a blocked
  host that hangs holds the page for 4 seconds, not for the 20 or 60 a read may take.
- What answers is judged as a browser judges it for the site. Every answer of the live host
  carries its leave for other sites' pages (`Access-Control-Allow-Origin: *`); an error without it
  is a filter's, and is no answer. A web page in the file's place, a redirect (a captive portal's)
  and a 200 that is neither JSON nor has that leave are none either. An error with it (a 404, a 429,
  a 5xx) is the live host's own word, which the second root could only repeat.
- A second root that answered is read first for ten minutes, and a file is asked of it at most
  every three minutes, since its answers count against a daily limit the whole site shares: the
  reads between are over with no request, and what is held stands with its own time. Then the
  first is tried first again. (As in the site, a read of the second begun just before the ten
  minutes end and answered just after starts them again, so they may be longer while the app
  stays in front on one network.) A second root that failed is left alone for ten minutes.
- The newest file wins, whichever root it came from. The second may be up to a minute behind: a
  file made earlier than the one held is not taken and lends no tag. A file the second began to send
  that never came whole is none it gave, and is asked for again when next wanted.
- What works is remembered in memory, for the run of the app, as the site remembers it for the visit.

**The app's own rules**, for a phone: a change of its network (each word of the system's monitor)
forgets both memories, so a phone that leaves the school's Wi-Fi reads the live host again with
its next read; coming back to the app forgets that the second root failed, since the person may
have signed in to the network, and so does "Try again"; a read the app was put away during says nothing of either
root, as the system may have cut it off: when it fails no second root is asked, and a file the app
has not got is asked for anew at once; and the quick tries of such a file (1, 2, 4, 8 and 16 s after
a read that brought nothing) ask the second root though it failed a moment ago. The site's page has
the copy its worker kept to show for those ten minutes; the app has nothing, and one request lost on a
phone just woken would else leave a school's network without its day until the ten minutes ended. So
where both roots are out of reach a file is asked of the second six times in the first half minute,
then once in ten minutes.

**What has no backup.** `snowlightmap.com` and `tiles.openfreemap.org` have one address each.
Where a network blocks the site itself: the Pick screen and Search say "Couldn't load schools.
Trying again." and try on, so no school can be picked there; with a school kept, its record cannot
be read either, so My School shows "Snowlight can’t reach its data right now." whatever the live
files say, and the map has no lights and no dots, and says that line in the pill's place. Each comes back by itself on a
network that lets the site through. What was read before stays while the app runs. Where only the
tiles are blocked, everything else works: the map of the whole country is as it was, as the app
carries it, and closer than zoom 7.5 it is plain ground inside the country's border, with the lights,
the school dots and the chosen school but no streets, water or town names, and says nothing of it. The
second live root is on the site's own domain, so a network that blocks all of `snowlightmap.com`
blocks it too.

**How it was proven here** (Dec 22, 2026). Both real addresses sent the same three files, byte for
byte, with the same tags. The kit's `Net/` files as they are were run on Linux, over the core, in a
release build: against the two real addresses, passed on by the same machine, where with the first
closed all three real files came through the second within 1.7 s; and against two made-up roots and
a site on the same machine: with the first root closing
the connection, refused, or answering with a page, a filter's 403 or a redirect, the page had its
day within a second of the start; with one that hangs, at 4.2 s, and the three requests on it
were let go; with a large file sent over six seconds, no second request; with the second root
failing once, or its file cut half way, its next try a second later; with that file begun and never
ended, a second after the read's 20 seconds. Another 4,000 visits of fourteen reads each, made as the
golden family's are, went as the site's code says. Linux's Foundation is not Apple's: how long an
iPhone takes to report a blocked connection, and a real school's filter, only a phone shows.

## The live map (R36)

My School stands on the site's own map, with a light at every school that is closed, delayed, remote
or leaves early today, in both looks: a strip of it over the school's page, and all of it once the panel is let down
("The map with the panel down" below). Call it has the same strip. It draws approved draft 3's map (`d3t/map-full-light.html`).

| File | What it does |
|---|---|
| `Files/SchoolPoints.swift` | the site's `points.bin`, 13 bytes a school, read as the site reads it (`parsePoints`): each school's place and district. It is refused whole when its length or its header is wrong |
| `Screens/MapLive.swift`, `Words/MapWords.swift`, `State/MapBands.swift` | what the live files put on the map (`mapLive(_:)`): the lit schools status by status, the key's counts, the pill's words, the chosen school's place and light, and the next instant any of it changes; the map's words; every length |
| `Map/MapFeed.swift` | reads the places through the site's list of files, makes the model again when a file, the school or the connection changes or a clock turns, makes the one map, says what it shows, and counts the schools around the home school |
| `Map/MapHost.swift`, `Map/MapStyles.swift`, `Map/MapEngine.swift` | one map view and what it is set to; the style with the real addresses in it; how the engine reaches the network (rule 5) |
| `Map/MapGlow.swift`, `Map/GlowPainter.swift`, `Map/Glow/` | the lights: the site's own light, drawn by the phone's graphics in a layer of the app's own, and the one switch between it and the circles; what one frame of it does; its shaders and their numbers ("The lights are the site's own light" below) |
| `State/GlowNumbers.swift`, `State/GlowCurves.swift`, `State/GlowPoints.swift`, `State/GlowRegion.swift`, `State/GlowFrame.swift` | that light's numbers, taken out of the site's code; its sizes and strengths by zoom; the lit schools packed for the graphics; the part of the picture that is lit; and what a frame hands the shaders |
| `State/LightCrowd.swift` | how many lights stand near each light, by which the circles are drawn out from zoom 6, where there is no light |
| `Map/SchoolDots.swift` | every school's dot from zoom 5 in, from the places the app holds |
| `Screens/MapTap.swift`, `State/MapMarks.swift`, `Screens/MapCard.swift`, `State/MapCardPlace.swift` | what a tap does (opens a school, or zooms in toward several), how big the marks are, what a card says and offers, and where it stands |
| `Screens/MapZoomed.swift` | where the pins of the schools found stand over the country behind a panel once a tap has zoomed it in |
| `State/MapMoved.swift`, `Map/MapPad.swift` | the map behind a panel once a hand has moved it: how far the map has carried the school's marker, the camera kept for another window, and the round button back; and the piece of a phone's page through which that map hears the fingers |
| `Map/MapCarried.swift`, `State/FarMarker.swift` | what a page draws at the school, and how small it gets far out, carried by the map: My School's and Call it's marker with its stem, its callout and the friends round it |
| `Map/MapTaps.swift`, `Map/MapCards.swift`, `Map/MapCardView.swift` | the tap, the open card, and the card drawn |
| `Map/SchoolMap.swift`, `MySchool/MapWindow.swift` | the map behind My School and Call it, with the school's marker and callout |
| `State/MapChromePlace.swift`, `Map/MapChrome.swift`, `Map/MapControls.swift` | where the pill, the round buttons, the key and the credit stand on the free map, and each of them drawn |
| `Panel/PanelStand.swift`, `Screens/SchoolRow.swift`, `Panel/SchoolRowView.swift`, `MySchool/NoSchoolMap.swift` | where My School's panel stands; what its one row says, and the row drawn; the screen with no school picked |

**The rules** (in `MapLiveTests` and the golden family `map-lights`, against the site's code):

- A school's light is the big status of its own My School page: its row on the day its own clock
  shows, by its zone from the predictions file. With no predictions file for that directory, the
  one day every contiguous clock agrees on; while they differ, no light and no pill.
- The key counts the schools the map lights, and gives no count while it lights none, as the site
  does. A status with none beside others that have some is drawn quietly.
- An empty map says why. While the pill says "Live", the places are had and no school is lit, the key is the one
  line "No closings on the map now." (`Key.none`): four statuses with no count read as a map that did not load. While
  the closings or the places are not had, "Still loading. This is taking longer than usual." takes the pill's place
  after 8 s; on a phone with no network the day's place says "You’re offline" at once (`linePill`) (`MapLive.waits`, `MapNote`). The places, 1.5 MB, get 180 s for a read: on a slow line the 60 s of the
  other files never ended with an answer (`MapFeed.longest`).
- The pill names the day the map shows and when the closings file was made. Where the map shows two
  days (after 3:30 PM in the East), it says the site's line ("Wednesday in ET · Tuesday in CT, MT
  and PT"). "Live" ends twenty minutes after the file, by itself.
- **A map with nothing on it says why** (lead, Dec 25, 2026), in one line in the pill's place, so it never looks
  as if no school were closed: with no network "You’re offline" alone; online, once the first reads have ended and
  the live files or the places could not be read, "Snowlight can’t reach its data right now.". While the first
  reads are on their way it says nothing, and with a light on the map the pill is as ever. It goes by itself.
- **With no school picked** the map opens on the whole country, the round button under the layers' is a globe that goes back there and says so
  to VoiceOver ("Show the whole country"), and there is no marker. While the whole country is in view there is nothing to go
  back to and no globe, so none at the start. In view is: all of the
  country inside the room the home view fits it in, each side at most 4 points past it (`MapModel.showsWholeCountry`), told as the
  camera comes to rest and not while it moves (`WholeCountry`, `Map/MapHost.swift`). The phone's place is not asked for.
- The map stands at the chosen school, and the round button goes back there. The app asks for no
  location for it. A place found later moves the map unless a person has moved it by then, and
  another school chosen moves it wherever it is; the same school's place, read again with a new
  edition of the directory, moves nothing. A fold or an unfold of the Duo sets it anew for the
  new window, unless a person has moved it. Only a gesture counts as that: MapLibre 7.1.0 tells of a
  view given another size in the same words, with no reason (`Transform::resize`).
- Places and closings of two editions of the directory are never put together: no light is drawn
  until both are of one. Until then the site's list is asked for again, and the places only when it
  names others than those held.
- **The map behind My School** opens as the strip of the map around one school, about 7
  miles across (zoom 11, `MapModel.placing`; beside a floating panel 12.5), so at first it loads little: the four or so
  street tiles that strip touches. The archive of all the country's schools is read a piece at a
  time, for the place the map shows, once the site's list has said where it is. It waits for nothing the site has to say: it is made as the app starts
  and stands at the school from the first page on, by the place the phone keeps with the school
  (`ChosenSchools.spot`); a school saved before the app kept places waits once more for the file of places,
  and its place is kept then. The lights come when that file and the closings have, every school's dot with that file alone.
- **Whose map it is** stands on that strip over the panel's top edge, at the right, on one line where that fits and else on two
  ("© OpenMapTiles", "© OpenStreetMap contributors", `MapCreditLines`), with no tap needed:
  OpenStreetMap's guidelines ask that a map's credit is seen without one, and OpenMapTiles' licence and
  OpenFreeMap's page ask for these two names. It moves with the panel, takes no touch and is read by
  VoiceOver; the links open from it once the panel is down. On the open Duo it stands at the window's foot, and gives way
  to a school's card, over the country too, before the school's place is known. Over the plain ground there is none;
  the country behind Pick and Search has its own ("The country behind Pick and Search").
- **A hand moves that map** on every phone, behind Call it too: one finger moves it, two
  fingers and a double tap zoom it, with the engine's own recognizers and so its own speed and glide, within the site's limits; it neither
  turns nor tilts. The page's scroll lies over it, so its empty top is a view that hands the map its
  fingers and lets no drag of the scroll or the panel begin with one of them (`Map/MapPad.swift`). The school's marker and
  callout are the page's, not the map's, and the map carries them (next), so they slide under the panel and out of the
  window with it.
- *What is drawn at the school stands still on the map*, not one frame behind a finger, a throw or a pinch. The page draws the
  marker, its stem, its callout and the friends round it once, at its own point for the school, in a view of its own
  (`MapCarried`). As the engine starts to draw a frame, on the main thread, the host asks it where the school is in that very
  frame and moves the view by the whole way, in whole pixels (`MapHost.carry`, `CarriedWay`): one layer has another place, and
  nothing is published, laid out or drawn again. What kept the callout between the window's edges at rest goes along as it is.
  At rest the way is nothing, so the drawing is to the pixel where the page has it, also before the map has drawn.
- *Far out the marker is small* (`State/FarMarker.swift`), or it would cover a whole state of closings. From zoom 9 down to zoom 5 its dot
  goes from 16 to 9 points, its white ring from 3 to 2, and the disc, the glow and the chance's ring to nothing; a small shadow stays. The name
  over it leaves between zoom 7 and 6.5: the row or the card says it. All of it comes back on the way in. Only then is the marker drawn
  again in a frame; filmed from zoom 11 to 2.7 and back on the closed Duo and the 18 Pro, it was on its school in every frame, and the pinch as fast as without it.
- *The map and those views reach the screen together.* On its own the engine shows a frame as soon as the GPU has it, one frame before
  or after the views. While it has an annotation view of its own it waits, and shows its Metal layer in the views' transaction
  (`presentsWithTransaction`; MapLibre 7.1.0, `updatePresentsWithTransaction` in `MLNMapView.mm`), and it has no other switch for
  that. So the host gives it one, empty and out of every tap's reach, at a place no map here shows (`MapHost.tie`). The price: the main thread
  waits each frame until the GPU has taken the work. The engine turns it off while its view is in no window, and on again, itself.
  The drawing itself is no annotation view: those lie under the fade at the window's top and out of VoiceOver's
  sight, and are found by a query of what is drawn, which fails now and then and has nothing before the style is read.
- *What the pages still hear of a moved map* (`MapTrack`): that it is moved, and where the marker is each time the map has come to
  rest. Both are for the button back alone. Nothing is told per frame.
- *120 frames a second.* An iPhone gives an app 60 unless its Info.plist says `CADisableMinimumFrameDurationOnPhone`. Xcode has
  no setting for that key, so it is in `App/Info.plist`, which Xcode's own keys are added to, and in `Card/Opens.plist`, which takes its place
  in the projects with the extensions (`check-ios`, rule `map.rate`; `tools/build.sh` and `tools/widget-check.sh` read it in the
  built app). The engine asks for frames also while nothing moves, so the host has it ask for all the display has only while the
  map moves, and for 60 at rest (`MapHostWatch.pace`): up where the engine says that a move begins, down where it says that the move is
  over. That it is idle is not that word: the engine says so after every whole frame that leaves nothing to do, also under a finger, and
  by it the country's map changed its pace 18 and 60 times in two drags that now change it twice (run 52189726016). It counts only with
  no finger on the map: the engine never tells the end of a drag whose map is taken away under it. `tools/ui-test.sh` reads from the
  tour's notes how often the pace changed in each drag of its taps group, and more than three times fails the group.
- *The way back* is one round button, with the locate mark ("Back to your school" for VoiceOver). On My School it stands under the
  layers button, while the panel is down and on the open Duo always; on Call it over the credit at the right, only while a hand
  has moved the map, and over the callout where that has come to rest at its place (`MapBack`). It flies the map back, or cuts for a
  person who asked for less motion. Over half a step of zoom or more the way is the engine's
  flight, which keeps the school in the window all the way; its plain move swung it out (`MapHostWatch.farSteps`). Whoever leaves My School finds
  its page up again and the map at the school; behind Call it a moved place is kept while the app runs. Another home school or a new start begins at the school.
- *A tap on the map behind My School* that means a school opens its card, or comes closer to several ("A tap on a school"
  below). One where no school is lets the panel down, as the card of the schools around does, and the map stays where it
  is. Over the plain ground, with no live map, a drag is the page's.
- My School and Call it, and on the open Duo Settings, Pick and Search, draw over the same one map
  view. The page shown last holds it, and only the page that holds it says its look and where it stands (`MapSlotView`): opening one takes the
  map from the other only while it is shown, and news for a page behind the tabs changes nothing on
  the page shown. The map ends just below the panel's top edge until a finger first comes to it or the panel is first let down, and
  from then on reaches the window's foot (`PanelPlace.mapFoot`); but on the closed Duo Beside the
  map, where it runs on under the system's side controls to the window's foot, and on the open Duo,
  where it fills the window.
- No work over the schools is done on the main thread, which is handed the finished model; and the
  lights are packed there too and handed over as one piece of memory, 32 bytes a school, never an object a school. On Linux, a made-up directory
  of 100,000 schools with 20,000 of them listed takes the sorting and counting well under a second
  (`MapLiveTests`).
- The engine reads the style it is made with before its view is handed back, so before it has a
  delegate to tell (MapLibre 7.1.0, `setStyleJSON:` and `Style::Impl::loadJSON`). A host therefore
  fills the lights and the marker itself once the view is made, and again at each later style.

**The lights are the site's own light.** On the site a storm is light: thousands of schools add up to a soft field with
bright hearts, and the state lines stay in sight. The engine's circles lie over each other as paint does, and however they
were sized a storm of them was a flat, loud patch. So the app draws the light as the site does (`web/src/map/glow/`), with the
phone's graphics, in a layer of its own inside the map engine (`MLNCustomStyleLayer`):

1. *Gathered*: every lit school's light is added to a picture of four numbers a pixel, one a status, each able to hold far more
   than a screen shows (`rgba16Float`), at two pixels a point at most. Each school is one point of one draw call.
2. *Spread*: that picture is halved up to seven times and added back from the smallest up, which is the wide soft glow; and on
   the way a blur makes one field of a town's schools and lifts one school alone to where it can be found.
3. *Laid on the map* in one draw over the whole screen, where the four numbers become one color, a pile of them brighter ever
   more slowly and never past its status's own color. By night the light is added to the map, so what lies under it stays in
   sight; by day the lights are water, which is the app's own (number 1 of the list below).
4. From zoom 10.5 each school has its mark, in the site's four shapes: closed is a disc, delayed a ring, remote a diamond, early
   half a disc.

- *No number of it is typed by hand.* `tools/export-glow.mjs` takes them out of the site's code, into `State/GlowNumbers.swift` for the
  sums and `Map/Glow/numbers.msl` for the shaders. The sums are the site's, held to its answers at every zoom by the golden family
  `map-glow` (`GlowTests`), and so is what the core hands each shader. The shaders are written again after the site's, and no script can
  say that two of them draw the same: the tool holds the sha256 of the site's and of every line they take from elsewhere (`WATCHED`),
  so that a change there fails `tools/map-check.sh` until someone has looked. It also holds the structs of the shaders to those of
  the core, field by field. Tried on Dec 29, 2026 with 42 faults planted one at a time, 31 in the site's code and the tool's files and 11 in
  the app's own sums: nine of the first and seven of the others got past, which the last lines of `WATCHED` and
  `testTheShadersAreHandedTheSitesNumbers` were then written for, and now none does.
- *When in a frame.* The engine draws the map in one pass, and inside a pass no other can be opened. But it asks such a layer
  twice: before that pass (`preDraw`), when its command buffer is there with nothing open on it, and inside (`draw`). So the light is
  gathered and spread in passes of the engine's own buffer at the first call and laid on the map at the second. One buffer, so the
  light always has the camera of its own frame and nothing waits, and the simulator and an iPhone go the same way
  (`render_custom_layer.cpp`, `renderer_impl.cpp` at 7.1.0). After a layer's `draw` the engine sets all it had set again.
- *The shaders are text in the app's bundle*, compiled by the phone the first time a map is made, off the main thread. Compiled
  with the app they would need Xcode's Metal toolchain, which is a download of its own since Xcode 26 and is on no free runner for certain.
- *Where it lies*: right over the circles' place in each style, as on the site: over the roads and the plain dots, under the names of streets
  and places; by day under the state lines as well. A lit school's own plain dot is covered, since the site draws none there; a second small
  layer does that right over the dots. Covered from the light's own layer, a city's name under a storm had a hole at every school.
  From zoom 9 to 12.75 a plain dot has a soft light of its own too, which stood round a lit school as a gray rim by day: the layer of it is
  told which schools are lit and leaves them out (`MapGlow.clear`), as the site's does.
- *What it costs*: the pictures are made once for a size of the map and kept, nothing is made in a frame, and one that shows the
  same lights from the same camera lays the light it has. At rest no frame is asked for. A school that has just closed comes in with
  the site's one pulse of 1.6 seconds, during which frames are; none for a person who asked for less motion, and none for what was
  lit when the map was opened. When the phone needs the room, and when the app is not seen, the pictures are given back.
- *The way back* are the circles below. Where the graphics refuse one of the programs or have no room for the pictures, `MapGlow.choose`
  shows them instead: the one switch, in one place. While the programs are being made neither is drawn; after two seconds of that
  the circles are, until the light is there.
- *The app's own: all that differs from the site's light, and why.* Everything else is the site's, to the number.
  1. **By day the lights are water** (`State/GlowWater.swift`, and `water` in `glow.msl`). The site's day is ink in three flat steps. On a phone it was the plainer of the
     two maps, a storm on it a flat patch with a hard edge, and few schools slivers and crumbs of the first step; so the app had dots for them, and two looks on one map. Now
     every lit school is a drop of one clear water. Drops that lie near each other run together, and the more are lit round a place, the deeper the blue there; one alone
     is a small round bead. *Where the water ends* is told by the first picture: each school is one round spot in it, 1 in its middle, and the shore is where the spots together
     pass a level. *How deep it is* is told by the same picture halved once and blurred, in which each spot is wide (4 to 7 points of standard deviation). The deepest color belongs to a storm's heart
     (900 schools on such a spot over the whole country, 40 close in), and on the way there each doubling is about one step. Nothing else of the site's light by day is used.
     - *It stays true*: no lit school is dry, no water is farther than 12 points from one, and between two groups the map is dry. A small gap inside a crowd closes, a big one does not.
       A dense town's own shore is held back, for it would swell too far, but only on its far side: held back everywhere, a school a little off such a town had no water at all.
     - *Four kinds are four colors* with a paler line between them, never a mixture, which would be brown. In a storm a school of another kind is found from about zoom 5.
     - *It ends at the coast*, for the sea has a color of its own on the map to zoom 7, and at the shore of a lake from there to zoom 9. A school that stands right at it keeps
       its whole bead, and so do two or three in one yard; a pool ends at the line, and in the middle of a narrow sound between two full shores there is none. From zoom 9 on the
       rivers have the lakes' color and would cut the water, so from there it lies over both, a tenth clearer for the roads. The state lines lie over it.
     - *It is calm while the map is zoomed.* A small gap is thin water first and opens over a longer way, and a spot of another kind has a size before it has its color. The first
       form, with every edge crisp from the start, let such spots spring up.
     - *Close in* the round marks take over from zoom 10.5 to 11, as on the site; there a bead is as big as its mark.
     - *The key's marks* have the water's own colors by day (`MapKeyColors`), but for the middle step of the chances: the water's is 2.9 to 1 on the key's white, and the mark
       keeps the 3.1 it had. The words and the counts beside them are what they were.
     **Few schools, seen from far out, by night** (`GlowFewness` in `State/GlowFew.swift`; to zoom 6.5). The site's light is made for a storm. On a phone
     that shows the whole country a point is twelve kilometers, and there thousands of schools add up to a field with a heart; some hundred
     over a few states do not, and each stays at the one faint brightness that a school alone is lifted to. The site has that fault on a phone too. So
     each light is told how far it is one of few: wholly up to 400 on the whole map, not at all from 2,000, where nothing of this is left and the picture is
     the site's. One of few shines up to six times stronger and is held less, so it has a heart and a soft edge in its own color: up to 201 of 255
     where some hundred lie over a few states and 233 where they stand close, a storm's hearts 224 to 236. The more stand close together the less it is, down to nothing for 600 of a city, whose light has its heart by itself.
     It was nothing from 250 on at first, long before that heart is there: a city's light sank by a third while 120 of its schools became 250. And it ended at zoom 5.5, where
     a state with forty schools closed was duller than from far out.
  2. **A group far from a storm** is one of few by itself: up to 60 lit within some 700 kilometers, not at all from 160. A storm's own thin ends are the storm's.
  3. **A town closed alone** is one place from far out by night however many schools it has (up to 3 places lit round it, not at all from 15).
  4. **One school alone**: by night it is the site's. By day the site leaves next to nothing of it over the whole country; as water it is a bead 6 points across
     there and 9 from zoom 5, which looks the same at each.
  5. **Tomorrow's chances**: the site draws no such map. Each step has its color from the key and gives light as a status of that color would (a low one twice that, or
     one school of it would not be found), and however many schools have it, a step stays below the next. The first try gave every
     step a closed school's strength, and round a storm stood a wide flat fog of low chances with a hard edge at the middle ones.
     What is posted covers the chances under it, or a closed school's blue would be mixed with their green.
     *By day* they are the same water in teal, and there deeper is a higher chance and never more schools: one school at 60 percent is as deep as a city of them. Where
     closings are posted over them on one map the chances have seven tenths of their strength, so that the blue is seen first.
     *By night few of them* were all held at the one faint brightness of a school alone until Dec 29, 2026, so that only their colors told the steps. The low ones were darker
     than the state lines, and the high ones, whose color is the palest of the three, were gray: a pale color shown dim is a gray one. Now each shines as much stronger as its
     step says (`GlowFewness.steps`: 5, 40 and 85 of 100 of what one of few closings gets), and for so few each step has a light and a most of its own (`GlowLook.few`, the two
     lower ones a little more close in, where each is a point among the gray dots of all schools): the low ones in the chances' teal and not in the key's slate, the high ones
     always under a closed school's. The steps are held against each other all over the map (`GlowFewness.chances`): how few there are is told by their number alone and not by
     a whole city among them, only those of its own step share the strength with a school, and one alone is as strong as one of a group as soon as lower ones are a group
     anywhere. Told as closings are, one high school far from sixty low ones was darker than they were, and so was a high town beside a city with one low chance for all
     of its schools. What is posted over so few hides more of them than of many, and keeps its colors (`GlowFrame.hiding`); under a storm that is posted, few
     chances are as faint as they were. *However many there are*, the high step's light is as deep a teal as the middle one's where it is dim and turns into its own pale color
     as it gets bright (`GlowFrame.deep`, and `toned` in `glow.msl`). Thousands had the same gray patch where the chance is highest. Over the whole country it is now also up to
     1.4 times brighter there, by zoom 6.5 as bright as it was; the low and the middle ones of thousands are as they were. A group far from thousands shines no more than it
     did: what a step gets at most is one number for the whole map.
  How far a light is one of few is counted where the lights are packed, off the main thread, and goes beside them to the shaders: 16 bytes a light and one struct more
  (`GlowFew`); by day nothing of it is read. `GlowFewTests` holds the rules, and that from 1 to 1,000 lights and from zoom 2 to 9 nothing jumps. The water is handed over in
  `GlowWater`, and `GlowWaterTests` holds what is made of it: the sums of the shader done once more, on made-up schools.
- *Measured* in the simulator, an iPhone 17 Pro with iOS 27 on a runner of GitHub, against the site's own build at the same places, zooms and
  looks, on the same made-up lights (runs 52341236510, 52357418885, 52372897708 and 52412633733 of `side/dots-proof`, Dec 28, 2026). What the lights add to the
  map, all of it and how wide the brighter half of it is, as the site has it and as the app has it:

  | | zoom 2.3 | 3 | 4 | 5 | 6 | 7 | 9 |
  |---|---|---|---|---|---|---|---|
  | a storm by night, light | 2401, 2469 | 7153, 7294 | 30003, 30497 | 50369, 50699 | 51639, 51752 | 49060, 49457 | 29295, 28314 |
  | wide, points | 48, 49 | 83, 84 | 170, 173 | 254, 255 | 256, 256 | 231, 231 | 166, 164 |
  | a town by night, light | 579, 574 | 1799, 1797 | 9214, 9215 | 6590, 6528 | 5605, 5598 | 6983, 6968 | 17998, 17409 |

  From zoom 3 to 9 the two pictures by night are 1 to 3.4 of 255 apart where there is light (the circles were 35 to 60; at 2.3 the site's camera
  stops at an edge of its own, a little to the side), and up to zoom 7 the state lines stand out of a storm by 43 to 60 on both. By day
  the app has the water now, which is measured below. At zoom 11 and 13 the marks are the site's; where two overlap, the other one can lie on
  top. One lone school by night: 53, 98, 111 and 45 on both at zoom 2.3, 3, 4 and 6.
- *Tomorrow's chances by night, measured* (Dec 29, 2026, made-up places, the same shaders on Linux; no Mac has built it yet). How bright the middle of a place is, of 255, for
  the low, the middle and the high step. One school alone at zoom 2.3: 38, 62 and 75 before, 48, 59 and 70 now, a closed school there 76. 115 schools at zoom 2.3: 38, 70 and 89
  before, 53, 98 and 156 now, closed ones 191; at zoom 4: 39, 72 and 89 before, 52, 92 and 145 now, closed ones 180; at zoom 6 the middle and the high step 124 and 155 before,
  108 and 148 now, closed ones 178. How gray a high one is, its weakest color as a share of its strongest, where it is dim: 0.36 before, 0.21 now, the middle step's 0.19. The
  order is right in groups of 12, 60, 115 and 300, for low beside high, for one high or middle one among low ones, at zoom 2.3 to 6.5; only one low school among many high ones
  is drowned in their light at zoom 2.3 (135 against 133) and told from them from zoom 3 on (118 against 133). One high school 1,000 kilometers from 60 low ones is 128 at zoom 2.3 and
  they are 76, from 60 middle ones 128 and they 107; four high ones in a town 147 and a city's 650 low ones 90. A city's 600 high ones are 177 and
  closed ones there 212; before they were as bright. Only a city's 900 middle ones outshine one high school alone (138 against 129). While zooming, what is lit changes by 4.1
  of 255 at most in a twentieth of a zoom level; with one school more by 8.0 while fewer than 20 are lit, and by 0.6 past 40. Of 2,000 and 23,379 chances the high ones where they are dim are what
  changed, by 23 and 19 of 255 at most. Closings (6 to 6,251, night and day) and chances by day (40 to 23,379) differ in no number from what they were, in eight views each from
  zoom 2.3 to 9. Half of the places posted over few chances changed by less than 2 or 3 of 255, and none by more than 16; without the hiding it was 11 and 20.
  One school alone, posted right among high ones, is brighter by up to 21 than it was there and still blue.
- *A day with few closings, measured* (12, 60, 291 and 1,000 made-up lights in up to four parts of the country, zoom 2.3 to 8.6, against the site's own build and the light as it was; run 52459432911 of
  `side/map-dots-try`, Dec 29, 2026). The painter on the runner's own graphics: for a storm of some 6,000, for 2,000 in one part of the country and for tomorrow's chances (their nights are others since, see above) not one number of
  the picture differs from the light as it was, in 13 views from zoom 2.3 to 8.6; for one school alone by night none by more than 2 of 255. 291 lights took these graphics
  3.8 to 4.3 ms a frame, the middle one, a storm 3.9 to 4.2 and a map with no light 0.5. With closings coming in one by one,
  from the first to the 45th, what was lit already changed by 6.4 of 255 at most, over all of it, and in a hundred steps
  to 1,000 by 8.9, where 15 lights become 18. The day of that run was the one before the water. Two numbers of the night came after it (600 of a city for 250, zoom 6.5 for 5.5), measured by the same shaders on Linux, whose pictures are within 0.6 of 255 of
  the Mac's where there is light. The strength they change is nought for every light of the storm, of the 2,000 and of the chances as they were then, so those pictures stay. One city closing, from the first school to 969, never
  gives less than 93 of 100 of the most light it gave before (it was 61); a line along a coast loses a fifth between 1,000 lights and 1,800, slowly, on the way to the
  site's own light. In steps of 0.04 of a zoom from 2.3 to 7 the lights of 1 to 1,000 change by 11 of 255 at most, over all of them. Macs build these two and draw the
  app's own pictures of the map with them (run 52491853254 of `side/dots-proof`, iOS 26 and 27); the numbers here are Linux's alone.
- *The water, measured* (Dec 29 and 30, 2026, made-up places, the app's own shader and numbers on Linux, and on the graphics of GitHub's Macs in runs 52589773656, 52618700685,
  52641665453 and, as it is now, 52671633963; no phone has drawn it yet). *True*: with 1, 2, 60, 400, 2,000 and 20,000 closed (all over the country, as a storm, in towns, along
  a line and along the coasts) and zoom 2 to 10.3 no lit school is dry: its place is covered to three quarters at least. The water reaches 12.0 points from the nearest one at
  most, round 500 schools in the middle of the biggest city closed alone, 11.9 in the storm, and 3 to 5 points round one alone; only 20,000 on one line, which no day has, take
  it to 13. *What the first form had wrong*, and its design with it: a dense town's shore was held back on all its sides, and a school 5 to 18 points off one of 60 schools and
  more stood dry or was a pale ghost, from zoom 2.3 to 8. Now the shore is held back the more, the farther off the town it lies, and how small a drop on its own is, is asked in
  the drop's middle, for beside a town it was small on one side and big on the other. The wide blur reaches to four of its standard deviations for three, at most 32 pixels, or
  the end of a city's blur is a fine line through a drop beside it. *Depth*: the deepest blue is #2e86c9 for one school, #2470af for 291 over the country and #11457a in the
  storm. *Calm*: in steps of 0.05 of a zoom from 2.35 to 10.5 the same ground, seen over a square of 2 points, changes by 121 of 255 at most in the middle of the storm (192
  before a small gap was thin water first), by 94 with 291 closed (94) and by 80 with one town (104). In eight parts of the storm the most is 95 to 127, each time one gap of a
  point and a half that opens; it was 95 to 123 with the dry schools, and a school with water was worth that. In one such step 1 place in 1,000 of the storm changes by more
  than 60. *Like its design*: in views from zoom 2.3 to 8.6 at most 1.6 percent of the pixels are more than 2 of 255 from it, and 3.3 percent in the storm at zoom 6, all of
  them shores that the repair moved by less than a point; before it, at most 0.8. *The night is untouched*: 108 pictures of nine sets of lights from zoom 2.3 to 13, drawn by
  the shader as it was and as it is, are the same to the last bit, and so is every number the night's shader reads. So are 60 pictures on the Mac, in the last run too. There 33
  numbers of their 755 million were first another by 1 of 255: two big functions had lost their second caller with the old day, a compiler then builds them into the night's own
  program, and that joins its sums another way. `glow_never_fragment` calls them now and is never drawn, and `export-glow.mjs --check` holds that. Without it the third run had
  just those 33 again. *What it costs*: the spots of the biggest storm fill 19 million pixels a frame at most (zoom 5) where the dots before filled less than one, and the
  light's steps of spreading are saved. On those Macs a frame of the storm by day took 2.1 to 5.3 ms, the middle one of each view from zoom 2.3 to 9. In the first three runs
  that was 0.66 to 1.11 of what the day before it took on the same machine in the same minutes. In the fourth the water took what it always had, but the day before it was a
  quarter faster than in the others, and the storm was at 0.85 to 1.31 of it, at 1.59 at zoom 6 and at 1.41 at zoom 7, which is more than the third that was allowed: *whether
  the storm is fast enough is open* until a quiet Mac or a phone has said so. Its first step alone, where the light is gathered, is the dear one: 1.31 to 1.44 at zoom 5 in the
  first three, 1.94 in the fourth. 291 closed took 1.9 to 3.1 ms (0.52 to 0.86), tomorrow's chances 1.6 to 2.5 (0.46 to 0.73), closings over chances 2.6 to 4.7 (0.46 to 0.65),
  and a map with no light 0.4 to 0.6 as before. *The same there as here*: in 25 views, three of them with schools beside big towns, the Mac's picture is more than 2 of 255 from
  the one drawn on Linux in at most 0.5 percent of the pixels, and two runs of the same shader gave the same pictures. If a phone is too slow with it, the first thing to turn
  down is how far a spot is drawn (`GlowFrame.dropReach`): 3.8 for 4.3 saves a fifth of it, and at zoom 6 1.4 percent of the pixels change by more than 2 of 255. The narrow
  picture on fewer pixels a point is no way out: at 1.5 for 2 there are fine streaks along the shores.
- *The simulator cannot read the picture back*, which the water does by day to end at the coast and at a lake, so there it runs on over them. Every
  iPhone with iOS 26 can.
- *Time.* In a pinch from the country to zoom 6 and back out and drags over the storm, the screen's turns were 16.67 ms apart, the middle one and the
  95th of 100, with the light, with the circles and with neither. The graphics took 0.15 to 0.20 ms a frame for 6,251 lights and 0.14 to 0.21 for
  23,379 chances (95 of 100 under 0.47), the circles 0.06 to 0.10, a map with no light the same. The main thread took 1.8 to 2.6 ms a frame (95
  of 100 under 8.4) against 1.4 to 2.0 (under 6.7). Chances with posted schools among them are two lights in one frame: 0.27 to 0.36 ms, and
  2.4 to 3.5 on the main thread (95 of 100 under 8 to 19). New lights cost the main thread once: 4 ms for a storm, 13 for the chances, to name the
  lit schools to the plain dots' layer; the packing is off it. The programs take 0.6 to 2.8 s the first time, off the main thread. At rest no frame was drawn.
  The app's memory was within 2 MB of the circles' for a storm and 13 to 27 MB under it for the chances; the light's pictures, some 20 MB by
  their size, are the graphics' own and may not be in that count.
- *The programs and the first finger.* 120 starts on a runner (iOS 26, some with six other programs keeping every core busy; runs 52448444357 and
  52459432911 of `side/map-dots-try`, Dec 29, 2026), the programs new to the graphics each time. They do not hold up the finger. One that came down
  while they were made was heard 5 to 37 ms late (17 of them, the middle one 23), and 8 to 45 (17) where none were made at all. The longest wait of
  the main thread as the map then begins to move was 155 to 295 ms (237) while they were made and 147 to 387 (223) without: that is the app's own, as
  the map begins to move and the panel goes down. What holds the thread there is only half known. Apple's `sample`, run on six more starts (run
  52466657915), found the main thread busy in two, and none of the six shows the drag itself: most of the busy time was the UI test asking the app
  for all that is on its screen (29 and 40 of 100, which no phone in a hand has) and the map waiting for the simulator's next picture (57 and 13);
  the light was in none of it. `testAFingerOnTheMapMovesTheMapAndTheButtonTakesItBack` failed once while four simulators ran; it held 4 times of 4
  alone and 12 of 12 with six programs keeping every core busy, so why it failed is not known. The programs are made off the main thread, in a task of
  the priority of what a person waits for, and nothing on the main thread waits for them but the light itself. Two other ways were tried and not kept:
  a low priority made the light 2 to 4 s later, and making them only after the map's first picture 1 s later; no finger was heard sooner with either.
- *What it may cost a phone.* The simulator's graphics times above are too small to be the whole of it. The app's painter alone, run on the same
  runner's own graphics (a Mac's, shared by virtual machines) at an iPhone 17 Pro's 1206 by 2622 with another camera in every frame, took
  3.9 to 4.9 ms a frame, the middle one (95 of 100 under 5.2 to 7.3, one of 31), against 0.4 with no light (run 52412633733). At 60 frames
  a second a frame has 16.7 ms, and at 120, which a moving map asks for, 8.3 for the light and the map together: a phone about as fast as
  that has room for it at 60 and little at 120. Laying the light a frame already has, as at rest, gathers nothing.
- *Turned* to the other look and back, put behind another app and back, in a smaller window and back (as a phone that folds), told to give its
  pictures back, set to the circles and back, and with its programs refused: each time the right picture, the last with the circles.
- *Not proven*: no real iPhone has shown it. The simulator draws 60 frames a second at most and on a computer's graphics, so 120 a second under a
  finger on a ProMotion iPhone (the first thing to feel for, by the times just above), the warmth and the battery are open, and so is an old iPhone; so is the reading back inside the engine's own pass,
  which only the painter alone has shown.

**The circles, where there is no light.** They are the engine's own, two layers of each style (`lights-halo`, `lights-dot`),
hidden and their source empty while the light is drawn. Until Dec 28, 2026 they were what everybody saw, and what follows is how
they were made to be as near the site as circles come. Over the whole country the
site draws a lone closed school as a soft glow some 5 points wide. The app's was a point half as wide there, with a fifth of
its light: hard to find once no other dot was on the map. A glow as wide for every light would have made a storm one blot, since
the engine lays circles over each other where the site adds light up and then tones it down.

- *What a light is drawn by*, out from zoom 6: how many others stand near it, `near`, from 0 for one alone to 24, 2 more each time
  there are twice as many. `State/LightCrowd.swift` counts them on a net of 512 squares across the world, some 60 kilometers
  each, where the map's model is made and so off the main thread. `MapLive.drawn` holds the lights in groups of one color and one
  `near`, and the map takes each group as one shape.
- *Counted apart*: what is posted among what is posted, all statuses together, and tomorrow's chances among the chances. Counted with
  the chances round it, a school that had posted for tomorrow was drawn as faint as one of thousands, and could not be seen.
- *A town or a city closed alone* is no storm. With squares half as wide the two had the same numbers, and a town of 80 closed schools
  was drawn smaller than one school alone.
- *How*: `export-style.mjs`, row 6, `FAR`. A lone light is a wide soft glow, and its point only comes up from zoom 4; the more stand
  near, the narrower each one's glow and the weaker, so that all together leave between two fifths and nine tenths of their color
  over the ground, and the state lines stay in sight. A point too weak for a screen's 256 steps of a color is left out: hundreds of
  them on one spot came out in another color. From zoom 6 in every size and strength is what it was, whatever stands near;
  from 5 to 6 the lights go over from the one to the other. Halfway a size and a strength that both hang on `near` make a third
  more light than the site has, so there the glow is softer (`FAR.halfway`).
- *By day* the site shows next to nothing of a lone light until zoom 5. There the app has the night's width, and as
  much ink as the night has light.
- *What stays*: the points' radius, so what a tap finds and the ring round a tapped school (`State/MapMarks.swift`), and the own
  school's marker. No circle is drawn that was not drawn before.
- *Measured* on a Mac's simulator with made-up lights, beside the site's (Dec 28, 2026). A lone closed school by night, how wide it
  is in points and how strong in its middle, of 255: at zoom 2.3 it was 2.5 and 148 and is 5.2 and 103, the site's 5.4 and 98; at
  zoom 4 it was 4.3 and 202 and is 16.3 and 104, the site's 16.7 and 98; at zoom 5.5 it was 6.9 and 236 and is 10.6 and 178, the
  site's 10.5 and 176. By night all four statuses are within 15 percent of the site's width, middle and light from zoom 2.3 to
  5.5. In a storm of 6,251 lights by night the state lines stand out about as much as on the site or more: at zoom 2.3 by 66 to
  85, the site's by 43 to 60, where they had been down to 17. The crowds of that storm took 40 to 50 milliseconds to count, those
  of a region of 23,379 chances 100 to 150, off the main thread and in a debug build. No phone was asked. These were taken before the
  lights were counted apart and on the wider squares.
- *Measured since*, in the engine built on Linux (the same release, 7.1.0) beside the site's own page, by night, and not yet on a Mac:
  a lone light has 0.93 to 1.16 of the site's light and 0.90 to 1.04 of its width from zoom 2.3 to 5.5, and about four fifths of its
  light at zoom 2, as far out as the map goes. A town of 80 closed schools at zoom 2.3 is 7.8 points wide, where it was 4.1 and the
  site's is 9.8; a city of 740 is 6.1, and the site's 21.9. In the storm the state lines stand out by 43 to 49, the site's by 38 to 43.
- *One thing the engine does*: as the map passes a whole zoom, for one frame it can draw the lights of the old tile and of the new
  ones over each other, and they are brighter for that frame (`update_renderables.hpp`: the old one stays until all the new
  ones are there, and circles are not cut at a tile's edge). One of two filmed zooms showed it, at zoom 5. `synchronousUpdate` on
  the source ends it, and makes the frame at each whole zoom up to twice as long on the main thread: left out.
- *How many it can draw*: on a Mac the engine drew the first 33,000 or so circles of a tile and no more (see the dots below).
  Tomorrow's chances over ten states are fewer. Over some fifteen a made-up field had 44,217 in one tile with the whole country in
  sight; the engine on Linux drew them all, and no Mac was asked. If a Mac leaves some out, they are the last ones: what is posted,
  and the highest chances.

**Every school is a dot** from about a whole state in, on every map of the app, under the lights and the school's marker;
over the whole country none is, as on the site. There only the schools with something posted are on the map, over the land
and its borders. On the way in the dots come up out of nothing from zoom 5, each grows and brightens, and what is closed
today outshines them.

- *Two sources draw them.* The app's own, from the places it holds (`points.bin`, `Map/SchoolDots.swift`), from zoom 5 in;
  and the school archive's, with the site's ring and light, from zoom 9, which the archive starts at. The archive's come in
  between zoom 9 and 9.5 over the app's, on one curve of size, so no eye sees the change (a dot is 0.72 strong at zoom 9, 0.93
  at 9.25 and whole at 9.5), and with no archive the dots are still there.
- *How big, how bright and from where in* is the site's own rule, whole (`web/src/map/basemap/dots.ts`), and the app has no
  number of its own: `export-style.mjs`, row 7, takes both curves, the first zoom and the color from the site's code into
  the two styles (`school-dust`). A dot is 0 strong at zoom 5, 0.26 at 6, 0.38 at 7, 0.52 at 8, 0.72 at 9 and 1 from 9.5.
  Up to zoom 9 the site's dot has a softer edge than this engine draws, up to a pixel further out. With the site's radius the
  app's dots gave two thirds of its light at zoom 6 and four fifths at 8 (on a Mac's simulator, Dec 28, 2026), so the script
  gives them the radius that makes the light the same: 0.93 points for 0.75 at zoom 6, 1.42 for 1.25 at 8, the site's own from 9.
  By night the two are within a twentieth then, in a city's middle. By day the app's give a little more, 1.05 times at zoom 8
  and 1.2 at 5.5, since the site's edge ends there where it would be lighter than the land; side by side it hardly shows.
- *Where dots lie one on the other* the site keeps the brighter, and this engine would add them up: the middle of a big city
  came out four times as bright as on the site. So a dot is whole and in the color its strength gives on the land
  (`#404040` at zoom 6 at night), where the site's is see-through: a crowd of them is as bright as one, and no brighter.
  Only from zoom 5 to 5.25 it is see-through too, so nothing comes all at once over water. By day the site lays a dot on
  white and keeps the darker of that and the map, so there it shows only from zoom 5.3 and is lighter than one laid on the
  land; the app's has that color (`#d0d2d4` at zoom 6). Laid on the land, as it was, a city's middle was 2.7 times as strong
  as the site's at zoom 5.5.
- *Where schools share a place* there is one dot (`SchoolPoints.places`): 118,211 schools stood at 109,861 places in Dec 2026.
- *How many the engine can draw*: of a tile with 50,000 dots it drew the first 33,000, and whole states were empty (on a Mac's
  simulator; no phone was asked). The fullest tile at zoom 5, where the dots begin, holds 19,416 of the real places, and one
  at zoom 4 would hold 40,014. No tile further out is drawn, so none is too full. `SchoolDotsTests` holds a country as full as
  the real one to it.
- *What it costs*, measured on a Mac's simulator (Dec 27, 2026, a virtual M1, Release build, the site's 118,211 schools,
  with dots over the whole country too, so with more to draw than now): the
  source is made off the main thread in 80 to 120 ms, up to 0.6 s while the app starts; the main thread puts it on the map in
  under 1 ms, and the dots are drawn within 16 ms. It takes 5 MB more memory, about 20 MB once the country was moved about. The
  country moved no slower than with no dots. Once after an install the engine builds its program for these circles, which held
  the main thread for 50 to 90 ms there. One feature for each school took 200 ms and some 65 MB. No iPhone was measured.
- *A light covers its school's dot*: the lights are drawn over the dots. A tap means a light at every zoom, and a
  school's own dot from zoom 9.

**The archive is read by pieces.** Until Dec 27, 2026 no phone had ever drawn a dot of it. The engine asks for a piece of
the file, `Range: bytes=0-126` first; the phone's own session adds that the answer may come zipped (`Accept-Encoding`); and the
site's host then cuts the piece out of the zipped file, so the first 127 bytes came as 118 that no one can read. A browser
never asks for a piece zipped, so the site always had its dots. `Map/MapEngine.swift` now asks for each piece as it lies in
the file (`identity`), and for a whole file, a street tile, as before. No other read of the app asks for pieces.

**What it needs from the site.** The places and the school archive have the names `data/files.json`
gives them (S1). Until the site serves that file the map draws the country, the streets, the towns
and the key, with no light and no dot, says that it can't reach its data, and asks again after 5 seconds, then twice as
long each time, at most every four minutes, while the app is in front; and at once when the phone is back online or the
closings come again after they did not. The places may take three minutes, as the list of schools may, for a phone its plan
has slowed to 128 kbit/s.

**How it differs from the drawing.** The credit, which the map's data asks for, is one line over the row, and that line is the button that opens its four links. The pill and the key each take a second line where one has no room for
their words, and the buttons then stand below the pill's second. Every light on the map is a
round one in its status's color until the streets are near, and has its status's shape from there (zoom 10.5), as on the site. The quiet rings of a later day's
closings, the states' names and the schools' names are not drawn. With the panel down the chosen school has its marker alone, since the row says its name and its day.

**The layers button** opens iOS's own menu: "Closings today", ticked at every start, or "Chance for tomorrow"; and "Roads", on at every start.
Nothing more is read for any of it.

- *Chance for tomorrow* (`Screens/MapChance.swift`) lights each school whose chance for tomorrow, on its own clock, is 10% or more as
  the site rounds it, in three steps (10%, 30%, 60%), from the predictions file the app has already. A school that has posted for
  tomorrow has its status's light in its place, and that status joins the key. The pill says tomorrow's date and when the chances were
  made. A tap opens a school as ever. The chances are on the map while My School's panel is down or, on the open Duo, floats: under a phone's page, and
  behind every other page, it shows what is posted, as the schools around and the saved schools' days always do, and the choice comes back with the map. With no file, or one too old for My School, no school is lit and nothing is said of a chance.
- *Roads* hides the street tiles' roads, bridges, tunnels and their names (`MapNames.roadLayers`), and shows again just those the
  style itself had in sight.

### The map with the panel down

My School is one screen on one map. At rest it is the school's page with a strip of the map over it; with the panel down it is the
whole map, with one row for the school at its foot.

- **What lets the panel down**: the first move of the map by a hand, in one motion and with the finger still on the map; a tap that opens a
  school or comes closer to several; a tap where no school is, or on the plain ground; the card of the schools around; "Not now" on Pick, and a start with no school.
  Not a touch that only stops a glide, not a flight of the app's own, and nothing on Call it, whose panel stays.
- **What brings it back**: the round button, a tap on the row or the grabber, a pull up, and My School's tab tapped once more. Each takes the
  map back to the school as well, so with the page up the map is always there. A widget, an alert, the live card, an invitation and "Make
  this my home school" open the page. Whoever leaves the screen and comes back finds the page up
  and the map at the school (`PanelStand.reset`); over a fold the panel stays where it stands; a new start has the page.
- **The map does not jump.** Its view grows from the strip to the whole window under the finger, and an engine that is handed another size keeps
  the middle of its view: so the camera is set in the same turn as the size, and the school stays under the same point, at the same zoom
  (`MapMovedTests`). That point is held also when a file read meanwhile gives the page another rest.
- **The row** (`Screens/SchoolRow.swift`, `SchoolRowTests`) has the school's name, one gray line under it and, where there is one, the big word at
  the right: Closed, Delayed, Remote or Early, or the chance, "41%". The line is what the district said ("2-hour delay"), else
  when it posted, with "Tomorrow" before it where that is the day; under a chance, its day; with nothing posted, what the school's card says
  of that; and while nothing is known, the school's town. VoiceOver reads it as one button. At the accessibility text sizes the word goes under the line.
- **On the free map** stand the day's pill, the layers button and the one that goes back, and over the row the key and the credit, which go with the
  panel (`State/MapChromePlace.swift`). At rest there is none of it but the credit: on one line where that has room
  under the school's marker, else on two beside it (`PanelPlace.creditLineRoom`). The callout fades with the page, and the marker stays. A tapped
  school's card takes the place of the row and the key.
- **With two or more schools saved** the panel can also stand between the two, with each school's day ("Every saved school's day" next). A finger
  on the map takes it past that, down to the row.
- **With no school picked** the row says "Pick your school", with the arrow of "Why 41%" at its end, and opens Pick. A school just picked, whose place is not known yet, has the
  country behind its row, and the map flies to it when the place comes, unless a hand has moved it by then.
- **On the open Duo** the map is whole at all times: the pill, the buttons and the key stand on the free part of it, the callout stays, and the panel
  keeps its two heights. Its one row is "Pick your school", which is all the panel holds with no school picked.

**A tap on a school** (lead ruling R37). A tap on a school's light, or near it, opens its card over the
map's foot: its name, its town and its district, its status for the day the map shows or its chance,
that day, and what can be done with it: "Make this my home school", which brings up
its page, or "Save this school", the card's own word (lead ruling R38), while it is not saved and
there is room; for the home school itself, "My School". With no school picked or every saved one no longer
listed it offers the home school alone: a school saved there would be the home school. A tap on the
card's words, but over Pick, opens the school's whole page ("Every saved school's day" next). The rules:

- *Which school*, as the site finds it (`web/src/map/school-taps.ts`): a mark is in reach within 16
  points of its edge, the site's own reach for a finger. The marks are the lights, at every zoom, and
  each school's own dot from zoom 9 on, so a school with nothing posted opens too,
  with its chance. A tap could mean the schools whose mark is under the finger, else all in reach;
  where that is one, it opens. It is worked out from the places the lights are drawn
  from, as on the site, and not asked of the map engine: the lights are shapes that know no
  school. `export-style.mjs --check` holds the marks' sizes here to the drawn ones.
- *Where it could mean several, none opens* (lead ruling R38), and the map zooms in toward them, as the
  site does (`tapAction`, `drillView`): their middle goes to the middle of the free part of the map,
  the map as close as keeps them all 48 points inside it, zoom 11 at most and two levels at least, and
  never past zoom 16. So tap by tap it comes down to one school under the finger. Schools that no zoom
  tells apart (within two points of each other at zoom 16, or on a map within half a level of it) open
  the nearest: the nearest edge, then the one drawn on top, then the nearest middle. An open card
  closes as the map zooms. The golden family `map-tap` holds 480 taps, on three windows and at ten
  zooms, to the site's own code, given the marks as big as the app draws them. The site's dots are
  marks from about zoom 7.9 on, where they are half strong, the app's from zoom 9: further out a finger covers more of them than can be told apart.
  Where no dot is drawn, over the whole country, a tap on a school with nothing posted does nothing on either. The site's
  schools' names, which are marks there too, are not drawn in the app.
- *How the map gets there*: as it goes anywhere, in one short flight, or at once for a person who asked
  for less motion. Behind My School that is the person's own move and lets the panel down: no later file takes it back, and the
  round button does. The map engine's own double tap still zooms, and opens nothing. The engine
  stops a flight at any touch: a tap that only did that has the flight go on, as on the site, so the map
  arrives; a hand that then moves the map ends it. The app has no word for a map that came closer, so
  VoiceOver says none.
- *What is a tap*: one finger, once, that the engine's double tap and its tap and hold did not take,
  on a map that stood still as it landed. A drag, a pinch, and a touch that stops a gliding map are
  none. Nor is the second of a double tap, which the site leaves out by the same limits: within 500
  milliseconds and 30 points of a tap that was one (`Map/MapTaps.swift`; `MapTapTests`).
- *What it says* is what My School would say of the same school at that moment (`mySchoolModel`), and
  it changes with the files and the clock while it is open.
- *What it reads*: the school is known by its place in the directory, which is all the lights hold;
  its name is in the site's school details, so the index and the one shard of 256 schools it is in are
  read, as for My School. No request names the school or where the phone is. Until it comes the card
  has My School's grey shapes, and a read that fails is said and tried again while the card is open.
- *Where it stands*: over the tab bar, in the place of the row and the key, never higher than 12 points under the
  round buttons, and longer words scroll in it (`MapTapTests` holds it on a 375 x 667 phone, the
  iPhone 17 Pro and both screens of the Duo). The map moves up where the light would be under it. A
  ring marks the light. The row it covers is taken out of the page while it is open, not hidden alone: it was not in what the app
  hands VoiceOver, and no finger reached it, but on iOS 26 a UI test still found it there and took it
  for tappable (run 52434268306; `MapMoveTests`).
- *It closes* with its button, the two-finger scrub, a tap where no school is, or by leaving the page.
  VoiceOver goes to it as it opens and says its words once they are had, and once more where what is
  known of its day comes after its name; a card that is only renewed says nothing (`MapCard.aloud`).
- *On the open Duo* the map fills the display on every page, so there a tap works behind the panels of
  My School, Call it, Settings, Pick and Search too. Behind My School and Call it a hand moves that map as well; over the
  whole country none does: where a tap has zoomed that in, the pins of the schools found stand where they then
  are, or are left out past the edge of the free map, and it goes back to where its page has it by a tap
  where no school is, with no card open, by leaving the page, and by whatever moves it anyway (a fold,
  the keyboard, another school, another answer). A status that comes meanwhile leaves it be. The home
  school opens no card where the map stands at it, whose page then lies beside it: a tap that means it
  opens nothing, and a neighbor on the same campus opens only by its own mark. On the whole
  country behind Search the home school opens its card, with "My School". On every other phone the card of a
  school tapped behind Call it stands over the panel's foot, and a tap where no school is does nothing there.

**What proves it.** The core tests and golden files on every machine; the two styles, which
`export-style.mjs --check` holds to the site's; and the pictures `<look>-map-*`: the tour's screen `map` is My School with the panel
down, and `myschool` the page at rest. `<look>-map-lights`, of the `map` job, has the lights of a made-up storm of 291 schools with the
key, the pill, the buttons, the marker and the row of one of its schools, from the fixture `tour-map-lights`, with no request (`-tour.lights storm`), whose
words are held to `tools/tour-words/` and whose marker is held to the closed color where the home
view puts it. `<look>-map-quiet` is the same map on a day with no school lit (`tour-map-quiet`, `-tour.lights quiet`),
whose key says "No closings on the map now." A third, `light-map-card`, has the card of one of the storm's schools open
(`-tour.card <latitude>,<longitude>`; its record is the fixture `tour-map-shard`'s), and
`UITests/MapTapTests.swift`, three of its seven tests on the `ui` job, taps that light by hand, saves the school,
makes it home, taps between several lights and then the one school the map has come closer to, closes
the card both ways and drags the map. Two more tap "Not now" on Pick: the country is there with no home school, a tapped
school becomes it, and a second start opens to it; and a start with no network after "Not now" opens on that map and
says so. The map with no school picked is `<look>-map` on every job (`-tour.lights country`), the three lines of a map
with nothing on it `<look>-map-offline`, `-updated` and `-unreached` on the `map` job. The map behind My School has two pictures, `<look>-myschool-map`: the
closed day of `tour-closed-next` over a made-up town (`-tour.lights town` with that fixture), whose streets,
lake and names are four small tiles that `tools/make-tour-town.mjs` draws and whose schools are the fixture
`tour-map-town`'s, lit. Each must make one map view, no request, find the map idle and stand at zoom 11. Two more have that town moved as by a
finger (`-tour.moved <down>,<left>`): `light-myschool-moved`, the marker gone with the map, and
`dark-myschool-away`, the school out of sight, each with the panel down and the button back. `UITests/MapMoveTests.swift` moves it by
hand: a drag on the map, one right over the panel's edge and one by the grabber, a pinch and a double tap, the
button, a tap on a school and on empty map, the other tabs and Call it, each time asking where the
panel stands, and where the map does: by the callout at rest, and with the panel down by a light, which opens its card only where the finger took it. A
fifth test in `MapTapTests` taps the ground over the panel where there is no live map, then the card of the schools around: each
lets the panel down.

The dots have five pictures on the `map` job. `<look>-map-dots` is a quiet day of the whole country, where no dot may be, and `<look>-myschool-dots`
the same day around the school, where every one is, each with 30,120 made-up schools (`-tour.dots shown`; `tools/make-tour-schools.mjs`); the
storm of `<look>-map-lights` is taken with them too. `dark-map-archive` is the one picture with a request in it: its map reads a school archive
from a server on the same Mac (`tools/archive-server.mjs`) that answers as the real host does, with a piece of the zipped
file to whoever takes that, and it must draw at least 20 of the archive's own dots (`tools/archive.sh`). It is taken of a copy
of the debug app that may read plain http from its own Mac; the app that is built may not. The made-up archive and schools
are held to their tools by `tools/map-check.sh`. The site's real files and street tiles are on no picture of a job: they were looked
at on a Mac's simulator on Dec 27, 2026, dark and light, around downtown Minneapolis, at zoom 7 and of the whole country.

### Every saved school's day, and any school's page (lead ruling R39)

**The days.** Where two or more schools are saved, My School's panel can stand between its page and its row, with approved draft 3's
list "Saved schools" (`d3t/map-light.html`): a row for each, with its name and its day under it,
"Closed today · Posted 5:42 AM", so a parent of three sees three answers with no tap. With one there is no such height, nor on
the open Duo. Search has the same rows while nothing is typed. The other saved schools' rows stand at My School's
foot too, over its update line, and under the line that its data cannot be reached, there only those whose
day can be told, since a row that says the same line again hides the one that knows
(`OtherSchoolDays`; no drawing has them there, lead ruling R39): that page is the one that opens at 5:30
in the morning. It has neither its own school nor one that is no longer listed, and while its own first
reads are on their way it draws none; the page of another school never has them.

**Any school's page.** A tap on a row there or in Settings, on a school found in Search or on the words of
a tapped school's card opens that school's whole page: both days, the note, the chance with its night and
its Why, the season and how fresh it is. The home school does not change; for the home school each of those
taps brings up My School's page. No drawing has the page, so it is the simplest form of what there is: My School's own
content (`MySchool/SchoolDay.swift`) in the system's sheet, Close at its top corner with the share button
beside it, on the district line's row, and the card's two actions at its foot, with no second map. On the open Duo it takes the place of what the floating panel
shown holds, whichever screen's it is, with the round button that goes back; a fold moves it from the one
to the other, with its Why and how far it was scrolled. Opened while the home school's own Why is open,
which the map beside the open Duo's panel allows, it closes that Why (`schoolPageIsOpen`): the alert's card
beside the panel would be read as the other school's, and a fold can cover the screen with one page only.

| Part | File |
|---|---|
| The rows, and what each says | `Screens/SavedDays.swift` (`SavedDaysTests`) |
| The page of a school | `Screens/SchoolPage.swift` (the same tests) |
| When what is held may say that nothing is on file | `State/FilesFromBefore.swift` (the same tests) |
| Which record is read next, and when | `State/RecordRun.swift` (`RecordRunTests`) |
| Where the list stands | `State/MapSheetPlace.swift` (`MapSheetPlaceTests`) |
| The reads; the rows and the open page, made again as things change | `Net/SchoolRecords.swift`; `Schools/SchoolDays.swift` |
| The rows and the page drawn | `Schools/SavedDaysList.swift`, `SchoolPageSheet.swift`; `Panel/GlassPanel.swift` puts the page in the panel |

**The rules**

- A row, a light, a card, a page and My School never differ: each is `mySchoolModel` over the same files
  at the same moment. The rows and cards are held to it for every fixture of the tour, and the page to My
  School's own model with the season and the update line.
- **What is not known is not said.** Until a school's record is had, and before the first reads of the
  live files have ended, a row has its name and its town. That nothing is on file is said only once both
  live files have been read since the app was opened or came back after twenty minutes or more, or both
  reads have had their time, and never while the live run itself holds a file for one of before
  (`LiveRun.isFromBefore`): a home school that is closed is shown before the predictions file has come,
  and another child's school may have a chance in it. What is posted is said at once. A closings file of
  another edition of the directory than the school's record says nothing of it, and what the file before had posted for
  it stays, with its age ("While the directory changes" above). Where a record cannot be
  reached, the row says that the data cannot; a school no longer listed says so, until a directory has it again:
  that comes of the look for it at each launch, of a person opening its page, or of that page left open as
  the directory changes (`RecordRun.isFound`).
- The rows, the open page and the open card are made again at each step of the live run, at most a minute
  apart, as My School is, and publish only what differs: with the phone's clock set anew while the app is in
  front, a wait for midnight or 3:30 PM would end at the wrong moment. The lights, which cost more, are then
  made again where the clock was moved by a minute or more (`LiveMoment.isSetAnew`).
- *What it reads*: for each school besides the home school the details' index, read once for all of
  them, and the shard of 256 schools it is in, about 22 KB; one shard serves every school in it, and a
  record had is read no more in that run of the app but for a new edition of the directory. At most four
  more shards for saved schools, and one for each school whose page is opened; the same files at the same
  addresses as My School's own record, so no request says which school was meant. Only while My School,
  Search or a page is shown, one read at a time, and only in front. A try that brings nothing is made
  again after 1 s, then twice as long each time, at most 30 s; for a newer edition the site does not serve
  yet, after a minute, then twice as long, at most ten. A shard that does not come holds back only its own
  schools: the others' are read before the next try. A saved school's record is kept on the phone, and
  while that copy will do, nothing is read for it at all ("What the phone keeps" above).
- *With no network, or a slow one*, a row, a card and a page say what the phone's copies of the live files do, by
  My School's own rules for them and by the same code (`State/KeptPages.swift`): not before this launch's first
  read of the closings file has ended, failed or gone on for 4 s, a chance no longer than 90 minutes, and
  never that nothing is posted. The page waits, says that it cannot reach its data and has its button as My School does.
  A row and a card have no update line, so the copy's age stands in their own words:
  "Closed today · Posted 5:42 AM · Offline · Updated 6:50 AM".
- *Between two editions of the directory* a page does as My School does: a day the file before had posted stays, with its
  age, and a chance stays while its file is of the record's own edition. With neither there are shapes until the first
  look for the school's newer record has ended, then, should it have brought none, that the data cannot be reached.
- The list stands as high as shows its rows whole, and they end 15 pt over the tab bar. As many are in view as
  leave the map half of the window: two or three schools and "Add a school" on every iPhone from 844 pt high
  and on the closed Duo; with more, the rest scroll, and a pull up brings the page only at their end. The rows' real heights count, which the
  kit measures: a long name or a long day makes its row taller. A height less than 60 pt from the page's or the row's is left out. The key stands on
  the list's edge and goes with it. A card takes its place while it is open. At the largest text on a small phone, where not one row fits whole under
  the round buttons and the key, it starts there and its rows scroll. `MapSheetPlaceTests` holds all of it on
  thirteen windows, for none to five schools.
- One page at a time. Leaving the tab closes it; so does making its school the home school, which brings up My
  School's page.

**How it differs from the drawing.** No crests, as everywhere in the app; the home school
has the glyph Settings marks it with; a chance has its pie in the shape's place; "Add a school", which the drawing has
under the tab bar, stands over it, since iOS's bar is glass and showed the row's words garbled. A line too long for its
room goes on under itself, never cut.

**What proves it.** The core tests; seven pictures of the `map` job: `<look>-myschool-others`, the rows at My School's
foot, and `light-myschool-open-others`, the same in the open Duo's room; `light-map-saved` and
`dark-map-saved`, three of the storm's own schools in the list (`-tour.schools storm`, `-tour.stands list`); and `light-school-page` and
`dark-school-page-chance`, the page over Settings (`-tour.page <fixture>`, `Tour/TourDays.swift`); and the list
and the page once each on the closed Duo (`tools/duo.sh`). By hand,
in the simulator: `UITests/MapTapTests.swift` reads the three rows clear of the tab bar, lets the panel down to its row
and up, opens a page and finds the home school as it was. The reads themselves run on no Mac job: only a
phone shows them.

## The live files and the phone's clocks (route step 3)

Step 3 of the route to the owner's phone put in the kit the two files real data comes
through. Step 11 wired them ("My School, live (route steps 7 and 11)" above).

| File | What it does | Held by |
|---|---|---|
| `Net/DeviceClock.swift` | `wall()`: the phone's clock, whole milliseconds since 1970 (`Date().timeIntervalSince1970`); `forward()`: a clock that only moves forward, the milliseconds the phone has been awake (`ProcessInfo.processInfo.systemUptime`). They are the two clocks of the site's `Clocks` (`data/live.ts:268-277`) that `State/LiveSchedule.swift` counts on. `zone()`: the phone's zone name as UTF-8 bytes, read afresh each time (`TimeZone.autoupdatingCurrent`), for SnowlightCore to check against the app's list (`viewerClock`, SnowlightCore's own and not public), which it does at each step of the run of the reads (`RootedRun.step`) | rule 4, `device.clock` |
| `Net/LiveFetcher.swift` | An actor with one ephemeral session. `read(_:within:tag:)` makes one request for one live file, at the one address SnowlightCore made for it (`LiveAddress`), with the tag of the file the caller holds as If-None-Match (none when it holds none), gives it up after the seconds the caller gives (`LivePace`'s timeouts) or when the task that listens is cancelled, and tells what comes, in order: `begun(LiveHead)`, the status and the two headers `State/LiveRoots.swift` judges, as soon as the host begins to answer; then how it ended: `file(bytes, tag)` (a 200, with the tag the host gave it, a `Tag` only this file makes or reads (`fileprivate`, and `net.fetch` holds the struct whole), which the caller keeps in memory with the file it takes and hands back with its next read of that file), `unchanged` (a 304: the file held is still the newest), `tooMany` (a 429) or `failed` (anything else, a redirect included): the ends `LiveSchedule`'s `ReadEnd` counts. The fetcher itself keeps nothing between reads | rule 5, `net.*` |

**The parse's seconds and size** (LR-3). On the Mac's picture tour, the launch
`-tour.measure parse` (`Tour/TourMeasure.swift`, debug only) builds in memory a predictions
file of today's size: 4,379,213 bytes and 18,227 districts, as the file was on Dec 12, 2026,
made of the examples file's two districts, copies of its first (a chance on both days, with
its hours, its why and its record) and districts with nothing to forecast in seven US zones.
It reads it inside the tour fixture `tour-chance`, through `MySchoolInput.decode`, off the
main thread, three times, and writes for each read its seconds (on `DeviceClock`'s forward
clock), whether the file was taken (the fixture's school keeps its chance) and the app's
memory as the system counts it (`task_info`'s `phys_footprint`, and its peak), with
whether `DeviceClock`'s zone is on the app's list. `tools/tour.sh` prints it as
`measure-parse` and keeps it with the words in `ios-shots`; it never fails. LR-3 moves server
piece S2 up when that read takes over 0.5 s or 100 MB. The memory judged is how far the reads
took the footprint above where it stood before them. The peak `task_info` gives is the
highest since the app started, so the reads' own rise shows only where they set a new one;
where they did not, the launch's peak hides theirs, and the line says so and gives the least
(the most a read left held) and the most (the peak before them) it can be, and says "not
known" unless both fall on one side of 100 MB. On Linux the same build of the file
(4,377,654 bytes, 1,424 copies of the first district) was read in 1.22 to 1.30 s, in a debug
and in a release build alike, with the whole process at most 78 MB resident: the tour's
number is a Debug build's, and on Linux that was no slower. The first macos-26 run's
`measure-parse` (8abf3a8, iOS app run 49124889767) read it in 1.756, 1.573 and 1.437 s, the
footprint 43.0 MB above the start and its peak 72.1 MB: over LR-3's 0.5 s, and nearly all of it
JSONDecoder's read of the bytes into a `JSONValue`. So the lead ruled (R30) that the read be
replaced first, S2 to move up only if the next measure is still over 0.5 s: `JSONReader.swift`
reads the same bytes into the same value in one pass ("The port", "How a file's bytes are
read"). On Linux, the same file (4,378,805 bytes with the fixture around it) through
`MySchoolInput.decode`, on one machine shared with other work, three rounds of three processes
of three reads each, the old read against the new (measured again once the reader worked out
long numbers itself, R33): in a Debug build 1.21 to 1.75 s against 0.16 to 0.25 s (median 0.19
s); in a Release build 1.21 to 1.44 s against 0.06 to 0.10 s (median 0.08 s); the whole process
at most 75 to 90 MB resident against 66 to 67 MB. Step 3's simulator read was about 1.35 times
Linux's, which puts the new one near 0.26 s and at most about 0.34 s; only the next macos-26
run's `measure-parse` says. A measure of a Release build would need a ruling of
its own, since the tour is debug only (rule 8).

What Linux proves, in CI: check-ios's self-test and its rules on the two files, and the
parse of both. Outside CI, both were also typechecked on Linux's Foundation in the Swift 5
and Swift 6 language modes, and the fetcher was run there against a local stand-in server:
a 200 with its tag, a 304 for that tag handed back, a 200 again with no tag handed (a caller
that gave the file up), a 429, a timeout of 1 s, a redirect not followed, a read given up by
its caller, a cookie the host set not sent back, and no header sent but Host, Accept,
Accept-Encoding, its own two and If-None-Match. (That was the fetcher of step 3; the one that hears
an answer begin was run as "A network that blocks the live host" says.) Linux's Foundation is not
Apple's.

What only the Mac proves: that both compile against the iOS SDK (the Debug and Release builds
for the simulator, and the Release build for a generic iPhone); that `NoRedirect`'s method and `Listener`'s four are
the delegate's own (a near miss would compile with a warning; a redirect would be followed, or a
read would hear nothing and end by its time);
that the measure compiles (`task_info` and `task_vm_info`'s fields are Darwin's) and runs, and
its seconds and memory on the simulator; and the Release check, which looks for the new launch
key `tour.measure` in the Release app. From R30, also: that `JSONReader` reads every file as
Apple's JSONDecoder read it with the judge's key strategy (`JSONReadTests` in the Mac jobs' core
tests, its made and changed files judged by Apple's Foundation: its encodings from
String(bytes:encoding:), its rounding of numbers, its check of a zero and its read of a repeated
key's later value); that Apple's strtod stops on the seven rows the tests say it stops on
(`JSONReadTestsAppleStops`); that the Mac's Swift runtime's `Double(String)` reads the numbers the
reader hands it (at most 19 significant digits, from 1e-307, as digits and an exponent) as
Apple's strtod reads them as written (Swift's own parser on a 6.4 runtime, the C library's
strtod before it; which one the Mac's runtime has, and which 6.4 release, no job prints; Linux
CI's 6.4.3 was probed, and Apple's strtod from its published source, no other), and that the reader's own reading of every other
number, plain Swift on its own arrays, gives there what it gives on Linux; and the new read's
seconds and memory on the simulator (`measure-parse`). Not proven by any job: which iOS 26
releases' JSONDecoder passes a repeated key's later value over (the Mac's is not the phone's).
Not proven by any job yet: that Apple's session hands a redirect met by an async `data(for:)`, the
site fetcher's read, to the session's delegate, as Linux's Foundation did; only a read of a stand-in redirect on the
simulator would show it, and none is run. What only a phone proves, from step 11: the headers
the system adds there, that it keeps the User-Agent and Accept-Language the fetcher sets, and
everything a real read does.

## Making the golden files again

The golden files (`SnowlightCore/Tests/SnowlightCoreTests/Fixtures/golden/<family>.json`)
are the site's own answers, made by running the site's TypeScript modules in plain Node
(22.18 or newer; no `npm ci`). The generator never writes a sentence or an answer of its
own: every answer in a case is what a site function returned (`{"throws": true}` where it
threw a RangeError, apart from `null`, where it said nothing). `tools/gen-golden.mjs` says,
family by family, which site functions a case holds and in which order; a case is one line,
a list of its inputs and then the answers (instants as milliseconds since 1970, UTC; a number
JSON cannot hold, such as NaN, as the text `"NaN"`). `GoldenShapeTests` holds each family's
shape.

| Family | Site functions | Cases |
|---|---|---|
| `copy` | the `copy` object, `detailsCopy`, `chanceCopy.noSchool` and `waitLine` | 1 |
| `clock` | `format.clock` | 1,443 |
| `time` | `format.time` | 2,810 |
| `instant` | `parseInstant` | 50 |
| `days` | `format.day`, `format.dayWithYear`, `chanceFormat.weekday`, `chanceFormat.chanceOn` | 373 |
| `stamps` | `format.liveAt`, `updatedAt`, `offline`, `posted` | 600 |
| `status-on` | `format.statusOn` | 403 |
| `shift` | `format.delay`, `format.dismissal` | 894 |
| `chance` | `format.chance`, `chanceFormat.chanceNumber`, `chanceFormat.delayInstead` | 209 |
| `grades` | `format.grades`, `format.number` | 274 |
| `details` | `detailsFormat.said` | 326 |
| `season-line` | `seasonFormat.line` | 1,021 |
| `season-file` | `parseSeason`, `schoolSeason`, `lastDayOver`, and that the days behind the counts change none of them | 228 |
| `map-day` | `mapDay`, `nextMapTurn`, `localDay`, `todayEverywhere`, `clockToday`, `schoolToday` | 5,839 |
| `turns` | `unreadZoneOf` (every code AA to ZZ and traps), `nextTurnOf` | 2,032 |
| `zones` | `isTimeZone`, `regionOf` | 449 |
| `closings` | `parseClosings`, `rowOn`, `schoolStatus` (no covered file), `litStatus` | 6,043 |
| `predictions` | `parsePredictions`, `zonesOf` and `zoneOf`, `schoolOutlook`, `headlineDay`, `underWay` | 3,781 |
| `freshness` | `updateState` | 532 |
| `ids` | `isSchoolId`, `parseSchoolId` | 60 |
| `school-view` (M1) | `schoolStatus`, `schoolView`, `mapDay`, `litStatus`, with the two name tables empty | 4,008 |
| `school-names` (M1) | `shownName`, `districtShown`, `schoolView`'s `name` and `campus`, with the name tables empty | 56 |
| `map-view` (M3) | `viewLimits` (R36: with `near`, a school in place of the visitor, too), `constrainView`, `lngFromMercatorX`, `latFromMercatorY`, for the windows of `tools/map-windows.json` | 372 |
| `map-tap` (R38) | `tapAction`, with `drillView`'s camera held to the window's limits by `constrainView`, for a finger over sixteen scenes of lights and dots at ten zooms on three windows; the sizes of the marks, which `school-taps.ts` asks of the modules that draw the site's, are the app's own | 484 |
| `map-lights` (R36) | `parsePoints`; `lightAndSee`, `countStatuses` and `shownDays` over the shared closings and predictions files and changed copies, at the hours a clock turns; `mapDays`' line and the named zones of `planFor`, whose lines are restated (printed with their sha256, and stopped on if the site's change) | 158 |
| `map-glow` | the site's light: `glowStyleAtZoom`, `kernelUniforms`, `bloomPlan`, `denseShareAt`, `fieldPeak` and `fieldReachPx` from zoom 1.9 past the last street zoom, on every stop of the site's curves and between them, on four sizes of map; where the blur runs (`targetBox`, `levelBox`, `blurBoxes`); the packing (`packPoints`); and the size of the picture the light is gathered on, whose lines are restated (held as those of `map-lights` are) | 147 |
| `newer` (route, 1c) | `newerClosings`, `newerPredictions` (pairs of stamped files), the pace (`LIVE_POLL_MS`, `LIVE_READ_TIMEOUT_MS`, `LIVE_SIDE_POLL_MS`, `PREDICTIONS_READ_TIMEOUT_MS`, `SEASON_READ_MS`), and `turnTimer`'s wait (the site's own timer, `setTimeout` a stand-in that notes the wait) | 85 |
| `school-chance` (route, 1b; 6) | `schoolView`, `schoolLines`' `decided`, `nearbyTurn`, `nextTurn`, `latestZone`, with watchSchool's own lines restated (which chances it reads, the outlook, the school's zone, its status, the zones of the schools nearby, its view, its next turn; each printed with its sha256 and stopped on if the site's lines change), over the four tour fixtures, by the examples predictions file and by none, and `tour-chance` by D1's file (step 6) | 226 |
| `school-states` (route, 9; 12 to 14) | `schoolView` as watchSchool shows it, as `school-chance` restates it: its status lines whole, its chance, its `waitLine`, its season line, the map's day and the school's light, over the tour fixtures of My School's other states at their own moments and over a sweep of two days, and over changed copies of `tour-nothing` for when the next chance shows (`waitsForNextDay`), round a weekend and round each break | 119 |
| `next-chance` | `isSchoolDay` for every day of 28 years; `nextChance` for each day of two school years and, in the six after them, of the weeks round each break; `waitLine` for an outlook that waits, over every day of a school year, on each side of the school's midnight on seven clocks from Guam's to American Samoa's, and at both ends of the long breaks in seven years | 1,896 |
| `share-card` | what the site's share card says for the tour's schools (`app/share-card.ts` `cardModel`), and the layout of its made-up samples in both shapes (`ui/share-card.ts` `layoutCard`, `ui/share-card-art.ts`, `ui/tests/share-card-samples.ts`) with a face both sides reckon alike | `ShareCardTests` |
| `school-share` (lead R39) | the text of the site's own share card (`app/share-card.ts` `cardModel`, `copy-share.ts` `alt`) for the panel as `school-chance` restates it, `factsOf`'s address and phone, `format.phone`, and the link (`state/url.ts` `shareHref` at `pages/render.ts` `SITE`), over the tour's My School fixtures and nine changed ones, five viewers and a day of moments | 341 |
| `chance-view` (route, 1a) | `chanceView`'s `day`, `number`, `meaning` and `delay` over `schoolOutlook`, on the examples predictions file, the same file stamped two hours later, the golden file (another directory) and seven one-change mutations; 370 cases give a chance | 620 |
| `chance-details` (R36) | `whyView`, `movedView` and `chanceView`'s night chart over `schoolOutlook`, with no names and no standing file, on the examples file with one day's parts replaced: every base, reason and forecast step the contract has, nine nights and four broken ones, a night's snow with nothing to compare it with, raising the chance and lowering it, school said to be on where the snow moved the chance more, the run before at eight distances, days a day ahead, a night from the morning before it and two more beside a posted day, six days whose alert is over, the day right after a closing by its forecast high (every edge of the high, each alert, what is refused), a watch on every kind of day, the first day back after a storm, a Monday and the Tuesdays after a holiday, and the pipeline’s own `watch_predictions.json`, and a part that goes the other way than the line that says how the chance moved | 610 |
| `late-alert` | `whyView` of a day that names a winter alert starting too late to count (`why.alert_from`), at any moment from the evening before it to the midnight it ends: every start on both sides of 9 AM and 4 PM, at noon and on the half hour; the six alerts of `LATE_ALERTS`; eleven clocks from Guam's to American Samoa's, on both sides of their midnights and of the alert's minute, for a reader there and one elsewhere; the Sundays the clocks change and their Mondays; every kind of day, raised by the forecast and not; 21 alerts that are refused and 12 days on what may stand beside one; and the pipeline's own `late_alert_predictions.json` | 428 |

The generator also writes `SnowlightCore/Sources/SnowlightCore/Files/ZoneNames.swift`, the
app's list of time zone names (421 today): Node's own names, `UTC` and the long US
spellings Node leaves out, each kept only where the site's `isTimeZone` accepts it, so the
list is never wider than the site. It stops unless exactly 28 names on the list have a region
in the site's `regionOf` table. Where the site accepts a zone name the list does not hold
(`america/chicago`, `US/Central`, `EST`), a case says `narrower` (the `predictions` file
cases, the `map-day` cases and the `underWay` cases), and there the app must refuse: no file,
no clock, a day not said.

The files the closings, predictions and season cases read are copies of the pipeline's
synthetic test files, in `SnowlightCore/Tests/SnowlightCoreTests/Fixtures/site/` under their
names in `pipeline/tests/` (`tools/sync-fixtures.mjs`, byte for byte; `--check` fails on any
difference). The same tool copies the words files of sixteen tour pictures (`TOUR_WORDS`) from
`tools/tour-words/` into `Fixtures/tour-words/`, where `TourWordsTests` holds each whole file to the
model's own words, so a wrong one fails here and not on the Mac: a core test reads nothing but its
own bundle. Change the file in `tools/tour-words/`, then copy. Make the copies first, then the golden files.
The four tiles of the picture tour's made-up town (`Fixtures/tour/tiles/town-11-*.mvt`) are drawn by
`tools/make-tour-town.mjs`, and `tools/map-check.sh` fails when one is not what that tool draws: after a change
to it, run it, then `sync-fixtures.mjs`.
After a change to the site's words
or rules, or to a shared fixture:

```
node ios/tools/sync-fixtures.mjs                                  # copy the fixtures
node ios/tools/gen-golden.mjs                                     # write the golden files
node ios/tools/gen-golden.mjs                                     # again: git status shows no change
TZ=Pacific/Kiritimati node ios/tools/gen-golden.mjs               # in another zone: still no change
TZ=America/St_Johns node ios/tools/gen-golden.mjs --check         # what CI runs
TZ=Pacific/Kiritimati node ios/tools/gen-golden.mjs --check
node ios/tools/sync-fixtures.mjs --check
```

`--check` compares answers, not bytes: a site file whose comment changed is printed as a
note and fails nothing; the zone list is compared whole. Exit codes: 0 all match; 1 an
answer differs (it prints the family, the first differing case and the changed site files);
2 the site's code could not be loaded; 3 Node too old or wrong usage; 4 a site file outside
what the words watch covers. Then update the Swift port until its tests pass, and commit
both together. The golden folder is 5,422,662 bytes in 41 files (the
route's LR-15, as LEAD-RULINGS R26 accepted it, allowed 3,750,000 before
R36's families came; no file over 840 KB), and making it takes about 4 seconds.
The route's new families each have a cap of their own (LR-15), which the generator holds for
each family it writes: `chance-view` 60,000, `chance-details` 840,000 (740,000 until it had the extreme cold warning
days), `school-chance` 40,000,
`school-states` 60,000, `next-chance` 135,000, `late-alert` 115,000, `newer` 15,000, `details-shards` 25,000, `map-lights` 60,000, `map-glow` 160,000, `map-tap` 70,000, `school-share` 60,000, `share-card` 170,000, `search`
200,000, `written-names` 270,000 and `live-roots` 110,000; and `school-view` stays at its 600,000.

The generator also writes `Fixtures/rules-version.json`, beside `golden/` and never in it:
the app's rules version (37 today, raised by who checked a day said in new words, by the share card's picture, by why a Missouri or Kentucky day starts lower, by the day after a closing by its forecast high and the site's plainer words, by the two pages the app links to, by the search that reads a text again without "in" or "school", by the reason of a day school is said to be on, by the
snow line beside a night chart, by the clocks of the schools nearby, by the night beside a posted day and the season file's days, by the light of the map's schools, and by where an extreme cold warning day starts) and
the sha256 over every family's cases. `--check` fails when the sha256 differs; writing keeps the
number while the sha256 holds and raises it by one when not, and `State/RulesVersion.swift` must
say the same number (`RulesVersionTests`).
`school-view` reads the three tour fixtures of M1, `school-chance` those and `tour-chance`, and
`school-states` those of the other states (`Fixtures/tour/`), so a changed fixture changes their answers; `tour-chance-no-delay`'s
predictions file is `school-chance`'s D1 file, made from the examples file
(`MySchoolChanceTests` holds the two the same).

## The port

The site's rules are ported to Swift in slices (M0b), each with the tests that read its
golden families. Slice A, the files, is in `SnowlightCore/Sources/SnowlightCore/Files/`:

| Swift file | Site code it ports | Read by |
|---|---|---|
| `JSONValue.swift` | JSON as the site's checks see it; `isWhole`, `isIndex`, `isTimeZone` (narrower: the list, then this machine) | `JSONValueTests`, `ZoneNamesTests` |
| `JSONReader.swift` (route, R30) | a file's bytes read into a `JSONValue` in one pass (the site's `response.json()`, `data/files.ts:182`), exactly as the JSONDecoder read it replaced read them to swift-foundation 6.2 (below) | `JSONReadTests` |
| `Instant.swift` | `parseInstant` (`state/instant.ts`), `nextDay`, and the calendar sums by hand | `InstantTests` |
| `Stamp.swift` | `parseStamp` (`data/map-day.ts`), `sameStamp` (`data/school-day.ts`) | every file's tests |
| `ClosingsFile.swift` | `parseClosings`, `decodeDay` (`data/closings.ts`), `rowOn` and the details column (`data/school-day.ts`) | `ClosingsFileTests` |
| `SeasonFile.swift` | `parseSeason`, `lastDayOver`, `schoolSeason` (`data/season.ts`); and the days behind the counts (`seasonMarks`), the app's own | `SeasonTests`, `SeasonStripTests` |
| `PredictionsFile.swift` | `parsePredictions` and the private schools (`data/map-day.ts`), `zonesOf`, `zonesFor`, `zoneOf`, `schoolZone`, `regionOf`, `inContiguous`; `schoolEntry` (`data/school-day.ts`) | `PredictionsFileTests`, `ZoneNamesTests` |
| `EditionFile.swift` | `schools/edition.json` by its schema (the site has no check of it) | `EditionFileTests` |

Everything in `Files/` is internal to SnowlightCore: no text leaves the package but a
`ShownText`. An instant is whole milliseconds (`Int64`); a JavaScript Date that is invalid
(the golden files' `"NaN"`) cannot be one, and the site says nothing there. Where a site
function throws, the Swift one throws (`lastDayOver`, `schoolSeason`). A forecast's
`buses_at` and every part of the predictions file M0 does not read are kept as the file holds
them.

**How a file's bytes are read** (route step 3, LEAD-RULINGS R30). `JSONReader.swift` reads a
file's bytes into a `JSONValue` in one pass. Until R30 that was JSONDecoder's work, which made
each value by trying a Bool, a Double, a String, a list and an object in turn; on a predictions
file of today's size it took over a second (LR-3, "The live files and the phone's clocks"
above). The reader takes and refuses what that JSONDecoder took and refused, and gives the same
value, every number to the bit (an exact tie between two Doubles to the even one, however many
zeros follow it; below) and every text to the byte, as swift-foundation's JSONDecoder read a
`JSONValue` in its 6.2 releases (Swift 6.2 came with iOS 26.0, the app's oldest system).

JSONDecoder did not read one thing the same way on every system: the value of a repeated key. To
6.2 it read every value, a repeated key's later one too, and kept the first. From 6.3
(swift-foundation's commit 97b4581, in Swift 6.3 and in the 6.4.3 of Linux CI), its read with
the default keys passes that later value over unread, so it takes a file whose repeated key's
later value it would refuse anywhere else: `{"a":1,"a":01}`, a number too large, a lone
surrogate, bytes that are not UTF-8, an escape JSON has not, a raw control character. Which iOS
26 releases have which, no job here can tell; very likely 26.0 has 6.2's. The reader reads every
value, as 6.2 did (chosen at the review of R30's reader, for the lead to confirm): a phone whose
Foundation has the later read took those files and now refuses them. The pipeline writes none of
them, and the site refuses each of them too but the number too large, the lone surrogate and the
bytes that are not UTF-8 (the table below).

`JSONReadTests` holds the two equal, with JSONDecoder's read kept there alone as the judge, its key
strategy one of its own (it turns no key; any strategy but the default sends every object through
the read that decodes each value) so that it reads as 6.2 did on every Foundation: every golden
family; every fixture, with the checked files and, from a tour fixture, the input and the model
made from it; a predictions file of today's size, built as the tour's measure builds it; 20,000
files made from a seed (numbers at a Double's edges and long ones whose whole part, fraction's
leading zeros, fraction digits, zeros or nines after those and exponent's leading zeros each have
up to 1,100 digits, exact ties between two Doubles with zeros after them to 700 to 1,100 bytes,
every escape, surrogates, UTF-8 and bytes that are not, keys that repeat or that Unicode deems
equal, a byte order mark, UTF-16 and UTF-32);
over 20,000 more, the fixtures and those files cut short at each place or changed by one byte; 600
numbers of up to 40,807 bytes; exponents too large for a Double whose low digits a parse that
wrapped would read as a small one; and a table of the edge cases, each with what the app reads. 600
more exact ties, normal and subnormal, of either sign, are held to the even Double worked out in
the test itself, and 2,063 numbers next to such ties, of every count of significant digits from 20
to 801, to the Double each is made next to. The Mac's core tests hold the same against Apple's
JSONDecoder, but for seven rows of the table that stop it, which are judged in child processes
("The rows that stop Apple's strtod", below). So the reader keeps JSONDecoder's ways, odd ones too: one comma after a last item, at
most 512 lists and objects one inside another, the first of two same keys, and a zero written with
an exponent refused where JSONDecoder's check of it misread its last bytes (`isTrueZero`: `0e1` and
`-0.0e5` are refused, `0e0` and `-0e1` are zero). It reads a number of any length to the nearest
Double, an exact tie to the even one, as the strtod JSONDecoder called did. From its 6.4 runtime,
Swift's own `Double(String)` is no longer strtod but Swift's own parser, and on Swift 6.4.3 (Linux
CI's) it is wrong on some numbers in three ways, each the standard library's bug, noted here and
not reported from this repo (it is also nil past 16,384 bytes). First, it rounds an exact tie
between two Doubles written with more than 768 digits (counted from the first that is not 0,
trailing zeros included) away from zero, where strtod rounds it to the even one, so it is wrong
where the even Double is the one nearer zero: it reads the first 768 digits exactly and sums up the
rest as one digit, 0 where they are all 0, but its sum (`initMPFromDigits` in the standard
library's `FloatingPointFromString.swift`, `if digit >= 0x30`; its main branch has since compared
`> 0x30`) takes a 0 for a digit that is not 0. So 1 + 2^-53 written out with 715 zeros after it
(770 bytes) is 1.0000000000000002 there, not 1, and 2^-1075 in its 752 digits with 17 zeros and
`e-324` (775 bytes) is 5e-324, not 0 (which JSONDecoder refused); R32's probe of 80,492 ties
written to every length from 600 to 1,100 bytes found it wrong on none of the 31,512 of 768 digits
or fewer and on 26,552 of the 48,980 of more (glibc's strtod: none). Second, it stops the process
with an assertion (`divideMPbyMP`, `FloatingPointFromString.swift:1211`) on some numbers of 58 or
more digits, counted as it counts them (trailing zeros included), that its fast path cannot settle
(58 is where R33's verifier's model of its sizing first finds one; it finds none of 50 or fewer):
the shortest seen are the whole number 87487863878712927455281152 written with a point and 138
zeros (165 bytes) and as 8.7487863878712927455281152, 138 zeros and `e25` (168 bytes), and a tour
fixture with one more key holding either stopped `MySchoolInput.decode` with R32's reader, where
the JSONDecoder before R30 took it (the reader now takes it). Third, it reads a number at or just
above the point halfway from the largest Double below 2^-1021 to 2^-1021 as 2^-1022 where it is
2^-1021: 4.45014771701440252e-308, 445014771701440252e-325, and that point itself, (2^54 - 1) x
2^-1075, in its 768 digits in any form. Its fast path needs a binary exponent above -1022, and its
slow path's branch for subnormals, which takes that binade too, carries a rounding up into the
exponent only once. So `Double(String)` is handed only a number of at most 19 significant digits
whose first is in the place of 1e-307 or more (`JSONReader.handedToSwift`), and only as those
digits and an exponent (`-12345e-20`), never as the file writes it; a number of at most 15 digits
and no exponent the reader still works out with one exact division, and one whose first digit is in
the place of 10^309 or more is refused as past the largest Double. A probe of 1,132,454 numbers
next to the points halfway between two Doubles, 1,085,932 of them of 16 to 19 significant digits,
the rest fewer, in every binade from 1e-307 to the largest Double, of both signs, written as the
reader hands them, found Swift 6.4.3's `Double(String)` wrong on none and stopped by none, and
glibc's strtod wrong on none, against answers worked out exactly in Python (two ways that share
nothing). Before 6.4 the runtime calls the C library's strtod: on a phone Apple's own, which has
the second of these bugs too (below). So the same was asked of Apple's, built on Linux from its
published source with its assertions on: 1,500,003 more such numbers, 1,458,123 of them of 16 to 19
significant digits, in all 2,044 binades from 1e-307's to the largest Double's, of both signs,
written as the reader hands them, against answers worked out exactly in Python: none wrong, none
stopped. Nor was any of 1,208,860 others, of 1 to 19 digits at random, as a Double's shortest form
has them, or next to either end of that range, against Python's own `float`. That source file is
the same, byte for byte, in all six releases of Libc Apple has published from 1698.100.8 to
1752.120.2, and the Mac jobs' macOS 26.7.3 and 27.0.1 both stop at the same line of it (below). So
no number is known that the reader hands a phone's runtime and its parser is not right on.
Every other number, of more than 19 significant digits or below 1e-307, the reader works out
itself, exactly, with no raw memory and no C library (`LongDecimal`, the way Go's strconv reads the
numbers its fast paths cannot, in the reader's own words and code): it keeps the first 800
significant digits and whether any after them is not 0 (`cut`); halves and doubles that decimal by
powers of two, each step exact but for digits past the 800th, which are dropped, setting `cut`
where one is not 0, until its whole part is the Double's significand; and rounds that whole part to
the nearest, a tie to the even one unless `cut` says the number is above it. No point where
rounding to a Double turns has more than 768 significant digits, so with 800 kept, each such point
lies on the place of the last digit kept or above it at every step, and the number cut short lies
on the same side of it as the whole number. Probes of 68,792 numbers next to ties, of every count
of significant digits from 20 to 801, three times for each of six kinds of Double (normal,
subnormal, near the smallest normal, near the largest Double, near 1, named edges), both signs, in
four forms; of R33's verifier's 4,919 cases, the numbers that stopped 6.4.3 and those near 2^-1021
among them; and of 106,455 more made by its generator, found the reader wrong on none and stopped
by none. It keeps what is open in an array of its own, never in a call inside a call, so no depth
of nesting can use up a thread's stack, and it checks every byte it reads against the file's end: a
file cut short, or not JSON, is nil, never a crash. It uses no raw memory (rule 2).
JSONSerialization was measured and not used: on Linux it read the same file in 2.2 s with 355 MB at
its peak, and Apple's hands back `true` and `1` as one kind of number, which the site's checks keep
apart. `JSONValue` is no longer `Decodable` (a test holds that), so the old read cannot come back
by mistake.

**The rows that stop Apple's strtod** (LEAD-RULINGS R34). Apple's JSONDecoder hands a number's
bytes to the C library's strtod, and Apple's own (Libc's `strtofp.c`, which Swift 6.4's parser is
derived from) stops the process, as Swift 6.4.3's does, on a few long numbers its fast path cannot
settle: `Assertion failed: (...), function divideMPByMP, file strtofp.c, line 1390`. It did so to
the core tests of both Mac jobs the first time the table's long numbers reached them (iOS app run
49236784546), and the tests after that row never ran. Apple's published source (Libc-1752.100.10,
that line at that number) was built on Linux, outside this repo, and put under Linux's JSONDecoder
in place of glibc's strtod, and every core test run that way: of all the numbers they hand it, in
the golden families, the fixtures, the file of today's size, the made and changed files, the
numbers of every length and the table, it stops on seven, all rows of the table
(87487863878712927455281152 with 138 zeros in two forms and a tie of 369 digits with 267 zeros in
one, each of either sign, and that tie in a second form), and reads every other as the table and
the reader do. It is rare: of 1,500,000 more numbers next to ties, of 20 to 801 digits, it stopped
on two (the shorter of 453 digits), and of a million more made files on none. No row is dropped for
it. Those seven are a list of their own (`EdgeCases.stopApplesStrtod`). The app's reader is held to
them on every machine, as to every row. On Linux JSONDecoder is handed them with all the others, in
the tests' own process, as before. On Apple's platforms, where that would end the run, it is handed
each in a child process instead, by a Swift Testing exit test (XCTest has none;
`JSONReadTestsAppleStops`), which must stop, by the signal of an assertion (SIGABRT) and with
`strtofp.c` in what it says as it stops, so a child that ends for any other reason fails; on Linux
the same child must read the row right. A first child, which must read a plain number and end well
on every machine, shows that a child runs at all. Should that test say that a child did not stop,
Apple has mended its strtod in the Mac's system: then its row moves back to the table's other rows
(`numbersInFull`), where the Mac's JSONDecoder is held to it again, and once none is left the file,
its exception in check-ios and this paragraph go. Should the core tests on the Mac end with that
assertion once more, a new number stops it: it goes into the list.

The judge is the JSONDecoder of the machine the tests run on, and that changes with the
runner's Swift, not with the repo (Linux CI's went from 6.4.2, P9, to 6.4.3). Should a later
Foundation read a file otherwise (by mending `isTrueZero`, say, since `0e1` is JSON), the
comparisons in `JSONReadTests` fail on Linux or the Mac with no change to the app. The reader
is the spec now, and its table of edge cases is held apart from the judge: if
`testTheEdgeCasesReadAsTheTableSays` passes and the judge's tests fail
(`testJSONDecoderStillReadsTheEdgeCasesAsTheTableSays`, the golden, fixture, made, mutated and
number comparisons), the runner's Foundation changed. Then the reader and its table stay as
they are; the case goes into the table if it is not there; the judge (`JSONDecoderRead.read`)
is given the old answer for it, with a line here naming the Foundation that reads it otherwise;
and whether the app should follow is the lead's to rule. If the table's own test fails, the
app's read changed.

Where the app's read differs from the site's (`response.json()`), it did before R30 too, on
iOS 26.0's Foundation, and stays so:

| The file holds | The site | The app |
|---|---|---|
| a comma after the last item (`[1,]`) | refuses the file | takes it |
| a key twice | the last | the first (the later one's value read all the same: where it is one of those below, the app refuses the file) |
| two keys Unicode deems equal (`é` and `e` with an accent mark; `K` and the Kelvin sign) | both | the first |
| more than 512 lists and objects one inside another | takes it | refuses the file |
| a number too large for a Double (`1e400`) | Infinity | refuses the file |
| a number that rounds to zero from digits not all 0 (`1e-400`) | 0 | refuses the file |
| a zero JSONDecoder's check misread (`0e1`, `-0.0e5`) | 0 or -0 | refuses the file |
| bytes in a text that are not UTF-8 | U+FFFD for each | refuses the file |
| a lone surrogate escaped (`"\ud800"`) | keeps it | refuses the file |
| UTF-16 or UTF-32 | refuses the file | takes it |

Both drop a UTF-8 byte order mark, keep a null apart from a missing key, keep a minus zero's
sign, read a number of any length, read only JSON's four spaces as space, and refuse a file cut
short; and both refuse a repeated key's later value that is not JSON (`{"a":1,"a":01}`, `-`,
`"\x"`, a raw control character), which the default read of a JSONDecoder from swift-foundation
6.3 on took.

Slices B and C, the days and the words, are in `Days/`, `Words/` and `State/`:

| Swift file | Site code it ports | Read by |
|---|---|---|
| `Days/LocalDate.swift` | `parseLocalDate` (`copy-format.ts`), the day `Date.parse` reads, the day of the week | `DaysTests` |
| `Days/WallClock.swift` | the day and minute on a zone's clock (`wallClock`, `localDay`), `atWall` (`data/map-day.ts`) and `atLocalTime` (`app/chance.ts`) | every day rule's tests |
| `Days/MapDay.swift` | `todayEverywhere`, `mapDay`, `nextMapTurn`, `nextTurnOf`, `clockToday`, `unreadZoneOf`, the 3:30 PM turn (`data/map-day.ts`) | `MapDayTests` |
| `Days/SchoolDay.swift` | `schoolToday`, `schoolStatus` with no covered file (`data/school-day.ts`): no "open" | `SchoolStatusTests` |
| `Days/Light.swift` | `litStatus` (`data/closings.ts`) | `LightTests` |
| `Days/ChanceDay.swift` | `schoolOutlook` and its gates (`data/school-day.ts`), the bus time (`data/forecast-detail.ts`), `underWay`, `headlineDay` (`app/chance.ts`) | `ChanceDayTests` |
| `Days/SchoolCalendar.swift` | the calendar the chances are made by: `isSchoolDay`, `nextChance` (`data/school-calendar.ts`) | `NextChanceTests` |
| `Days/MySchoolDay.swift` | the app's one new rule (PLAN section 4, rules A and B2): the big status and the other posted days | `MySchoolDayTests` |
| `Words/SiteWords.swift` | the fixed words M0 needs (`copy.ts`, `copy-details.ts`, `copy-chance.ts`) | `SiteWordsTests`, `DetailsWordsTests` |
| `Words/SiteFormat.swift` | `format.number`, `clock`, `time`, `day`, `dayWithYear`, `liveAt`, `updatedAt`, `offline`, `posted`, `statusOn`, `delay`, `dismissal`, `chance`, `grades` (`copy-format.ts`); `weekday`, `chanceOn`, `waiting`, `chanceNumber`, `delayInstead` (`copy-chance.ts`); `dotted` | `ClockAndTimeTests`, `DaysTests`, `StampsTests`, `StatusOnTests`, `ShiftTests`, `ChanceWordsTests`, `NextChanceTests`, `GradesTests` |
| `Words/DayWeatherLines.swift` | the app's own words for the amounts `chanceView` says of a day (`app/chance.ts`) | `DayWeatherTests` |
| `Words/DetailsWords.swift` | `detailsFormat.said` (`copy-details.ts`) | `DetailsWordsTests` |
| `Words/SeasonWords.swift` | `seasonFormat.line` (`copy-season.ts`) | `SeasonTests` |
| `Words/ShareLines.swift` (lead R39) | the share card's text (`copy-share.ts` `alt`, `asOf`, `cardDay`; `app/share-card.ts` `cardModel`; `app/share-offer.ts`) and the panel's address and phone (`app/school.ts` `factsOf`) | `SchoolShareTests` |
| `Files/SchoolLink.swift` (lead R39) | the site's link to a school (`state/url.ts` `shareHref`) and the call to its phone | `SchoolShareTests` |
| `Files/CardLink.swift`, `Words/CardLines.swift` | the app's own: a live card's address and its words, in the site's forms of a time and a day | `LiveCardTests` |
| `State/LiveSchedule.swift` (route, 1c) | `newerClosings`, `newerPredictions` (`data/live.ts:227-249`), the pace (`:179`, `:212`, `:257`, `:606`), `turnTimer`'s wait (`data/live.ts:1150-1202`), and the app's own schedule over them: each file read at its pace from its last read, counted on the phone's two clocks as the site counts a poll's (`Clocks`, `elapsed`, `pollWhileVisible`, `data/live.ts:268-288`, `:338-415`: due once the pace has passed on the clock that only moves forward or on the wall clock, so a wall clock set back holds no read off), the closings file read at once when the phone comes back online, as the site's `online` renews its one reader of that file and reads through it (`:386-392`; `closingsReader`'s `renew`, `:574-581`), while the predictions file keeps its own five-minute gate (`app/school.ts:1380-1404`, `data/live.ts:715-719`) and the season file is not read again for it, the screen shown again at each read and at the model's next change (on the wall clock), and a 429 stretching that file's pace, doubled each time, to six times at most. The 429 rule is the app's (the site has none), and so is reading the season file again every `SEASON_READ_MS` (`data/season.ts:36`, the time one read serves every panel) while the screen is in front, with the closings file's timeout: the site reads it only as a panel opens (`app/school.ts:1499-1504`) | `LiveScheduleTests` |
| `Days/PanelTurns.swift` (route, 1b) | the school panel's own clocks: the zone it tells a school's day by (`watchSchool`, `app/school.ts:1214-1232`, with `toldZones`, `data/live.ts:739-754`), `latestZone` and `nextTurn` (`app/chance.ts:424-559`), `nearbyZone`, `nearbyTurn` and `earlier` (`app/school.ts:583-622`), and the panel's next turn (`app/school.ts:1297-1298`) | `MySchoolChanceTests`, `MySchoolClockTests` |
| `Words/ChanceLines.swift` (route, 1a) | the chance section's headline: `chanceView`'s `day`, `number`, `meaning` and `delay` (`app/chance.ts:1492-1621`) over `headlineDay`; with `SchoolLines.decided` (`app/school.ts:769-772`), which days a posted row decides; from step 6 also the page's reading of the number and its sign, `format.chance` (`ui/ChanceSection.svelte:133`), and the chance itself for the drawings; and `waitLine` for one outlook, the line in its place while the next chance is still to come (the site asks it for several only in its area panel, which the app has not) | `ChanceHeroTests`, `NextChanceTests` |
| `State/Freshness.swift` | `updateState`, `LIVE_FRESH_MS`, `LIVE_LEAD_MS` (`state/freshness.ts`), the viewer's zone and the time held as parameters | `FreshnessTests` |
| `State/LiveHold.swift` (route, 8) | the school panel's `settled` (`app/school.ts:1524-1525`: the first read of the closings and predictions files ended, an answer, a failure or the timeout), a failed read keeping what was read (`take`), and the page's hold of the file the update line tells of (`heldSince`, `heldFor`, `state/freshness.ts:102-128`); with the screen's next wake for the first reads' timeouts | `MySchoolReadsTests` |
| `State/HomeSchool.swift` (route, 8) | the app's own: a school of the app, an id the site's `parseSchoolId` takes, or none, and with none no read (LR-17) | `MySchoolReadsTests` |
| `State/LiveRun.swift` (route, 7 and 11) | the school panel's first reads and their quick tries (`readFirst`, `readAgain`, `app/school.ts`), the tries for its record (`app/tries.ts`), and the app's own rules around them: an edition change, a school that is gone, coming back to the front or online ("My School, live" above) | `LiveRunTests` |
| `State/KeptRules.swift`, `State/KeptFile.swift` (R39) | the app's own ("What the phone keeps" above) | `KeptRulesTests`, `KeptFileTests`, `KeptRunTests` |
| `State/LiveRoots.swift` (R36d) | `rootedFetch`, with `answered`, `reached` and `NOT_THERE` (`data/live-roots.ts`), less the worker's kept copies, which the app has none of; and the app's own rules for a phone ("A network that blocks the live host" above) | `LiveRootsTests` |
| `State/RootedRun.swift` (R36d) | the app's own: the run of the reads over the two roots | `RootedRunTests`, and `LiveRunTests` and `WholePathTests` with one root |
| `Files/LiveAddress.swift` (R36d) | the site's two roots and three paths; `liveRootOf` (`pwa/config.ts`) for a root its list names, in fewer forms | `LiveRootsTests` |
| `Files/SiteFiles.swift` (route, 7) | the site build's `data/files.json` (`tools/data-files.ts`), a published name by `plainPath` (`data/paths.ts`) | `SiteFilesTests` |
| `Files/DetailsFiles.swift` (route, 7) | `parseShardIndex`, `parseShard`, the source's `get` (`data/details.ts`); `isDetailRow`, `compareSchoolIds`, `shardOf` (`data/details-format.ts`); S3's `shown` | `DetailsShardsTests` |
| `Files/SchoolPoints.swift` (R36) | `parsePoints` (`data/directory.ts`) | `MapLiveTests` |
| `Screens/MapLive.swift` (R36) | `lightAndSee`, `countStatuses` (`data/closings.ts`), `shownDays` (`data/map-day.ts`), when a file is shown and the zones it names (`planFor`, `data/live.ts`) | `MapLiveTests` |
| `Screens/SeasonStrip.swift` | the app's own: the strip of days under the season card's counts | `SeasonStripTests` |
| `Screens/Nearby.swift` | the app's own: the map's lights within 10 miles of the page's school | `NearbyTests` |
| `Screens/MapTap.swift` (R37, R38) | `tapAction`, `schoolsInReach`, `meantSchool`, `drillView` for a finger (`map/school-taps.ts`), less the dust (the dots further out than zoom 9) and the names | `MapTapTests` |
| `Words/MapWords.swift` (R36) | `mapDays` and its clocks' words (`copy-format.ts`), the credit (`basemap/openfreemap.ts`, `basemap/attribution.ts`) | `MapLiveTests` |
| `State/SchoolID.swift` | `isSchoolId`, `parseSchoolId` (`state/ids.ts`), JavaScript's `trim()` by hand | `SchoolIDTests` |
| `State/SavedSchools.swift` | the app's own: the ids, at most five, each once, the first home | `SavedSchoolsTests` |
| `State/ChosenSchools.swift` (R36) | the app's own: that list as the phone keeps it, with each school's name and town as the search showed them, and where it stands on the map | `ChosenSchoolsTests` |
| `Search/SearchText.swift`, `SearchStates.swift` (R36) | the search's words and abbreviations (`search/normalize.ts`), the states (`search/states.ts`) | `SearchTests` |
| `Search/SearchFile.swift`, `SearchTrie.swift` (R36) | the index file and the lists built from it (`search/format.ts`, `decode.ts`), the dictionary and the typo distances (`search/trie.ts`) | `SearchTests` |
| `Search/SearchReading.swift`, `SearchPhrase.swift`, `SearchEngine.swift` (R36) | what was typed (`search/query.ts`), the order of its words (`search/phrase.ts`), the ranking and where a name matched (`search/engine.ts`) | `SearchTests` |
| `Search/GzipFile.swift` (R36) | the header and trailer of a gzip file taken off (RFC 1952); the site's browser inflates by itself | `SearchTests` |
| `Words/WrittenName.swift`, `NameTables.swift` (R36) | a written name as the site shows it (`text/names.ts`, and `stateOfId` of `text/school-names.ts`) | `WrittenNameTests` |
| `State/RecordRun.swift`, `FilesFromBefore.swift`, `Screens/SavedDays.swift`, `SchoolPage.swift` (R39) | the app's own, over `mySchoolModel`; the waits between tries are `TRY_TIMES` (`app/tries.ts`) | `RecordRunTests`, `SavedDaysTests` |
| `Screens/PickModel.swift`, `Words/PickLines.swift` (R36) | the rows' names as the site's list draws them (`app/search.ts`), and the app's own: which answer is shown, and when its count is said | `PickModelTests`, `SearchTests` |
| `Screens/SchoolFinder.swift`, `Words/PlainWords.swift` | the app's own: which of the engine's answers are rows, in what order, and what else is asked where people write a name another way | `SchoolFinderTests`, `PickModelTests` |
| `State/ListTries.swift` | the app's own: when the list of schools is asked for again while it does not come | `ListTriesTests` |

A zone is asked one thing only, its offset at an instant, and only a name the app's zone check
accepts is asked; any other name has no clock (no day, no time, a refused line), never a
crash. The clock and the zones are always parameters. Month and weekday names come from small
English tables; no formatter of the system's is used. Where the site's function throws, the
Swift one throws (`SiteRefusal`); where it returns null, nil, and `delay` and `dismissal` keep
the two apart. Where the site accepts a zone name the app does not hold, the app reads no
clock: the `map-day` and `underWay` cases mark those `narrower`. The big status is always the
school's light (`litStatus`), and it and the other posted days are always exactly the rows of
the site's `schoolStatus`, the rows after tomorrow included.

## Bumping the pinned Xcode

The `app`, `map` and `ui` jobs pin Xcode by its path: `DEVELOPER_DIR` in `.github/workflows/ios-app.yml`.
`ios-store.yml` has the same line, and `tools/store-dry.sh` fails while the two differ.
When the `macos-26` image drops that Xcode, the job's first step fails with "The pinned
Xcode is gone from this image" and lists the Xcodes it has.

1. Read the image's README in `actions/runner-images` (macOS 26, arm64) for the Xcode
   versions, their paths and the simulator runtimes each one carries.
2. Set `DEVELOPER_DIR` to the new `/Applications/Xcode_<version>.app/Contents/Developer`,
   change the job's name to say which, and check that `SIM_OS_PREFIX` ("iOS 26.") still
   matches a runtime and `SIM_DEVICE` ("iPhone 17 Pro") still exists there.
3. It is a workflow change: run the three workflow-reading tests above, then push. It
   starts the normal CI once, which must be green.
4. The tab and tile places of `tools/pixels.swift` were measured on iPhone 17 Pro: if the
   device changes, measure them again on the first pictures and change `measuredOn`.

## Bumping XcodeGen

XcodeGen is fetched as the release's `xcodegen.zip`, pinned by version and checksum
(`XCODEGEN_VERSION` and `XCODEGEN_SHA256` in `ios-app.yml` and `ios-store.yml`, held equal by
`tools/store-dry.sh`; `tools/get-xcodegen.sh` checks it). To move to a new version, on any machine:

```
curl -fsSL -o xcodegen.zip https://github.com/yonaskolb/XcodeGen/releases/download/<version>/xcodegen.zip
sha256sum xcodegen.zip            # compare with the digest on the release page
unzip -l xcodegen.zip             # must show xcodegen/bin/xcodegen
rm xcodegen.zip
```

Put the version and the digest you computed in both files. Read the release notes for
changes to `project.yml`'s keys. It is a workflow change, as above.

## What the first runs proved

M0a's answers to what nobody could confirm without a Mac, each with the run it was read
from (Nov 10 and 11, 2026; all runs are on `viaate/jsalcards`). The last runs read here
are those of commit 66549a8, both green on the first attempt: iOS core 42946510117 and
iOS app 42946510032.

- **P1, Liquid Glass in the pictures:** for the lead's eyes. The tab bar reads as the
  system's own floating bar: a rounded pill with a soft shadow, a darker capsule on the
  chosen tab, and a round search button apart at the right. Over the plain page the
  bar's glass is only a faint tint (`#fdfdfd` over `#ffffff`, `#17181b` over `#131418`; over a dark
  page that scrolls, as Settings since version 4, `#1f2126`, and `#1a1a1e` over My School's dark sheet, `#1b1c21`, since its page ends at the bar),
  so those pictures cannot show glass bending what lies behind it. Over the probe's
  Metal teal, the glass button and the glass label take on a darker teal of their own,
  with a light rim and a soft shadow. Best seen in `light-myschool.jpg`,
  `dark-settings.jpg` and `dark-probe.jpg` of `ios-shots` from iOS app run 42946510032.
- **P2, the status bar time override:** yes on the iOS 26.5 simulator: 9:41, full bars, a
  charging battery (run 42880463735, and every picture since, last in run 42946510032).
  On the xcode-27 job's iOS 27.2 simulator the override was accepted with no refusal; its
  pictures are in `ios-shots-27`, for the lead.
- **P3, does a Metal view draw in a simulator picture:** yes on both jobs (run
  42914332720, again in run 42946510032): "dark-probe 10% 25% #12a594 ... yes" on
  `macos-26` and on `xcode-27`, the exact teal; the probe's file said "metal device:
  Apple iOS simulator GPU" and "drawable presented: yes", and the app's own log "one
  drawable of 1206 x 1311 pixels was sent to be presented" and "the frame's commands
  completed".
- **P4, minutes,** whole job and its main steps, in seconds:

  | Job | First run | The last run |
  |---|---|---|
  | `core (Linux)` | 54 (run 42862198695, two tests: versions 17, tests 32) | 64 (run 42946510117: versions 19, guards 0, golden check 1, parse 1, tests 36 and 2 in the second zone) |
  | `app (macos-26, Xcode 26.6)` | 83, build only (run 42870517150: machine facts 11, core tests 32, XcodeGen 1, build 27); 359 with the first picture (run 42880463735, tour 244) | 633 (run 42946510032: machine facts 43, core tests 33, XcodeGen 1, Debug and Release builds 48, tour 462, colors 18, small pictures 4, uploads 6) |
  | `app (xcode-27, may fail)` | 728 (run 42914332720: machine facts 15, core tests 58, build 34, tour 588, colors 16) | 575 (run 42946510032: machine facts 7, core tests 34, both builds 34, tour 465, colors 20, uploads 4) |

  The two macOS jobs run side by side: the whole iOS app run took 10 min 33 s
  (42946510032). In the tour, a cold hosted simulator takes about 1.5 to 2.5 minutes to
  boot and 1 to 2 more to install the app; then a picture every 5 to 30 seconds, with
  now and then one picture that takes one to two minutes.
- **P6, can a lane fetch the pictures:** yes (run 42880463735): `ios-shots` came by plain
  `curl` of the artifact's zip, with no token, its sha256 equal to the upload's digest;
  again for runs 42898061415, 42914332720 and 42946510032, once each. No fallback is in
  use.
- **P7, does `simctl ui appearance` reach the app:** yes for both looks (run 42898061415,
  and every run since): the light pictures read `#ffffff` and the dark ones `#131418` at
  50%, 60%, the `page` token exactly.
- **P8, the xcode-27 leg:** green in its first run (job 130172715589 of run 42914332720,
  728 s) and in the last (job 130280510033 of run 42946510032, 575 s): image
  xcode-27-arm64 20261104.0337.1, macOS 27.0.1, Xcode 27.1 (27A9275), Apple Swift 6.4,
  the iOS 27.2 runtime with iPhone 18 Pro; 36 tests with the St. John's line; Debug and
  Release built with no warning and the Release app clean; the page line of all 14 shell
  pictures ok and the words of 14 pictures equal; the probe's teal read back exactly. In
  run 42939935001 it stopped before the first picture: that image has two iOS 27.2
  runtimes, one of them made for one new phone only, and the tour took that one
  ("Incompatible device"). `tools/tour.sh` now makes the device on each matching
  runtime in turn, newest first, and keeps the first that accepts it. In run 42946510032
  the ordinary runtime came first, so that fallback has been walked only on Linux, with
  stand-ins for `xcrun`. The tab and tile points, measured on iPhone 17 Pro, are printed
  there and not judged: all 10 tile lines say yes, and 20 of the 44 tab lines say no. On
  iPhone 18 Pro with iOS 27.2 the chosen tab's point and the point of the tab to its
  right read alike (`#ebebeb` light, `#191a20` dark), and in dark the rest of the bar
  reads `#323338`, lighter than the chosen tab: the reverse of iOS 26.5 (bar `#17181b`,
  capsule `#38393d`). Both the places and the rule must be measured on that device
  before they are judged.
- **P9, does XcodeGen 2.46.0's project build:** yes with Xcode 26.6 (run 42870517150) and
  with Xcode 27.1 (run 42914332720), with no warning, and again in run 42946510032.
  **Xcode 26.6 printed Swift 6.3.3** ("Apple Swift version 6.3.3 (swiftlang-6.3.3.1.3
  clang-2100.1.1.101)"); Linux has Swift 6.4.2; the same source compiles on both.
- **P10, the zones:** both machines' own zone is UTC (`date +%Z`). The odd test zone took
  hold through `TZ` alone, no fallback: "ThisMachineTests: this machine's zone is
  America/St_Johns, -12600 seconds from GMT on 2027-01-15" and "ThisMachineTests: this
  machine's zone is Pacific/Kiritimati, 50400 seconds from GMT on 2027-01-15" on Linux
  (run 42946510117), and the St. John's line on macOS (run 42946510032, both jobs).
- **P11, the Spanish picture:** no change: `light-search-es` is byte for byte
  `light-search` (run 42898061415, and again in run 42946510032). That proves nothing
  yet: the search screen at rest shows no word of iOS's own (the bar's search button is a
  symbol), so iOS had nothing to translate. A picture that would show such a word needs
  the field in use or another system control.
- **P12, Dark back to System at once:** yes, no fallback (run 42898061415, and every run
  since): started on a stored Dark with the simulator light and switched to System in
  code after the first frame, the picture is light ("light-settings-dark-then-system
  50% 60% #ffffff ... ok"), System is chosen, and its words have "Follows your device"
  back.
- **P13, `simctl launch --stdout --stderr`:** yes on Xcode 26.6 (run 42880463735): the two
  files landed at exactly the host paths given, and the app's own lines were in the
  stderr file.
- **P14, the standard runners:** GitHub's table of standard runners for public
  repositories was re-read on Nov 10, 2026 at 21:34 UTC
  (docs.github.com, actions/reference/runners/github-hosted-runners): it lists `xcode-27`
  beside `macos-26` ("free and unlimited on public repositories"); the image list still
  marks Xcode 27 a preview, so `continue-on-error` stays. **For the lead:** look at the
  account's billing page once; the first xcode-27 run was 42914332720.
- **P15, the Linux parse step:** yes (run 42898061484, and every run since):
  `swiftc -frontend -parse` read every kit and app source without resolving its imports,
  in about a second.

Also measured, in the last runs: 36 XCTest tests pass in each of the three required runs
(Linux under two zones, macOS under one) and on the xcode-27 job, none skipped. The
guard's self-test refused 349 samples across 43 rules. On the `app` job all 68 judged
pixel lines are ok and none is WRONG. `ios-shots` is 482,467 bytes with 15 pictures and
15 words files, kept 14 days, against a budget of 4 MB; `ios-shots-27` is 509,295 bytes.

### What M1's runs proved

M1 was built in the small steps of its build spec, each pushed alone and green on iOS core
and both iOS app jobs before the next (Nov 14 and 15, 2026; all runs on `viaate/jsalcards`):

| Step | What it added | Green runs (iOS core, iOS app) |
|---|---|---|
| 1 | the full token set, the shadows | 43564615967, 43564615946 |
| 2 | the bands and the panel's places | 43630326150, 43630326097 |
| 3 | the two families, the tour fixtures, the rules version | 43636424385, 43636424370 |
| 4 | the model and the app words | 43642302406, 43642302422 |
| 5 | the glyphs, the tab icons, the app icon | 43647001439, 43647001266 |
| 6a | the fixtures in the tour, the Release check | 43651474512, 43651474509 |
| 6b | S1 on the iPhone | 43671333544, 43671333560 (its second fix) |
| 7 | S2 and S3 on the iPhone | 43679475004, 43679474737 |
| 8 | the closed Duo | 43690185304, 43690185353 |
| 9a | VoiceOver labels and the UI test | 43699970414, 43699970415 |
| 9b | the system's words on My School, the strict read on | 43703814258, 43703814241 |
| 10 | the largest-text picture, this README | 43708366993, 43708366968 |
| 10, fix | the largest-text layout (LEAD-RULINGS R24) and its chip line | 43716281497, 43716281495 (its second fix) |

Minutes, job start to end, macos-26 / xcode-27, on each step's first run and its last green
run (iOS core took about a minute on every step):

| Step | First run | Last green run |
|---|---|---|
| 1 | 8.9 / 17.3 | the same |
| 2 | 9.0 / 21.8 | the same |
| 3 | 10.5 / 24.1 | the same |
| 4 | 10.2 / 24.9 | the same |
| 5 | 7.6 / 22.9 | the same |
| 6a | 11.4 / 21.5 | the same |
| 6b | 8.6 (a pixel line red) / 25.3 | 7.4 / 21.1 |
| 7 | 12.3 (an ink line red) / 24.2 | 10.6 / 24.8 |
| 8 | 8.1 / 24.5 (a pixel line red) | 12.1 / 20.0 |
| 9a | 22.7 (the UI step red) / 21.0 | 21.3 / 22.1 (red, allowed: a simulator screenshot hung) |
| 9b | 24.7 / 26.1 | the same |
| 10 | 21.9 / 19.5 | 20.5 / 21.0 (R24's fix) |

The UI test added about 9 minutes to the macos-26 job from step 9a on. No run was ever
started again by hand; each red run was read, fixed and pushed again.

- **The UI test runner launches unsigned** (`CODE_SIGNING_ALLOWED=NO`) on the macos-26
  job's arm64 simulator, so the ad-hoc form was never needed; its step takes 8.5 to 9
  minutes, about 6 of them the build for testing.
- **XCUITest keeps, under an element made with `.accessibilityElement(children: .combine)`,
  each child's text as its own element**, which VoiceOver never reads; the test reads the
  tree as VoiceOver does and stops under a labelled text or button.
- **The status bar override** holds the draft's 6:55 (and 4:15 for tomorrow), four bars,
  three Wi-Fi arcs and the battery at 85% on the iOS 26.5 simulator.
- **The tab icons** are drawn at 24 pt, the draft's size, and no tab pixel point lands on
  their ink (step 5's pictures).
- **The bottom inset** the content reports on the iPhone 17 Pro is 83 pt (the tab bar's top
  at 791), as the panel's rule assumes; a view laid out over the whole window sees no safe
  area, so the screen measures it with a view that keeps to the safe area.
- **The draft's letter spacing** was drawn by Playwright 1.63.0's Chromium from the static
  SF Pro files, which add no tracking of their own; iOS's system font adds its own tracking
  for each size, and `.tracking()` goes on top of it. So each type style's added tracking is
  the measured value that makes the line's ink as wide as the draft's (LEAD-RULINGS R21 B1),
  with the proportional figures the draft draws (R22 F1). Every measured line is within 1 pt
  of the draft's width; the ink lines of the pixel table hold them.
- **Beside the map on the closed Duo** the panel is narrower than the window, so the scroll
  view's stack is aligned to the leading edge (a centred stack put the panel over the side
  column). The iPhone and Under the controls are unchanged by it.
- **The dark marker with details on the closed Duo** reads `#6fbae1` in the approved picture,
  not the bare token `#7fd4ff`: the draft's dark panel shadow lies over the dot there. Its
  pixel line holds the approved picture's colour (R23 M1); every other new Duo point matches
  its approved picture within its allowance.
- **At the largest text size** (R24) the callout capped at `xxxLarge` fits the iPhone 17 Pro's
  370 pt room whole, and the standard-size pictures did not change: 0 pixels differ on four of
  the six, and at most 2 levels inside the callout's glass on the two others.
- **The xcode-27 job's Duo screenshots** now and then hang (`simctl io screenshot` on the outer
  display, steps 6b and 9a): that job is allowed to fail, and the tour then says which
  picture it skipped. No run was started again for it.

### What M3 part 1's runs proved

M3 part 1 put the map engine, MapLibre Native, into the app and drew the site's own map
on the Map tab, in the debug tour only (Nov 28 and 29, 2026; all runs on
`viaate/jsalcards`). A Release build made no map then; since R36 it does ("The live map (R36)"
above, which also says what of part 2 is not drawn yet).

Each step was pushed alone and was green on iOS core and iOS app before the next:

| Step | What it added | Green runs (iOS core, iOS app) |
|---|---|---|
| 1a | the `map` and `ui` jobs, before the engine | 46187995461, 46187995476 |
| 1b | MapLibre 7.1.0 pinned, the probe picture | 46193488545, 46193488514 |
| 2 | the site's style exported for dark and light, and checked | 46198939512, 46198939545 |
| 2b | the US mask archive | 46203683267, 46203683308 |
| cut (3) | the `duo` job apart from the xcode-27 job | 46209295451, 46209295470 |
| 3a0 | the tour's empty school archive, the Release check of its files | 46213281912, 46213281887 |
| 3a1 | the map's screen model and its golden family | 46217549830, 46217549852 |
| 3a2 | the one map view in the Map tab's page | 46230019967, 46230019987 (its second fix) |
| 3b1 | the two map fonts and the home cut | 46234361743, 46234361752 |
| 3b2 | the fonts drawn, the state camera picture, the strict read | 46239555769, 46239555618 |
| 3b2, fix | the site's 0.6 pt hairline on a 3x screen | 46245994991, 46245995093 |

Minutes, job start to end, on each step's last green run (app / map / ui / xcode-27 /
duo; iOS core took one to two minutes on every step):

| Step | app | map | ui | xcode-27 | duo |
|---|---|---|---|---|---|
| 1a | 11.6 | 0.9 | 8.5 | 25.9 | |
| 1b | 10.6 | 7.6 | 10.4 | 25.3 | |
| 2 | 10.5 | 7.5 | 9.2 | 24.6 | |
| 2b | 8.6 | 5.8 | 8.7 | 28.3 | |
| cut (3) | 12.2 | 6.4 | 10.2 | 18.5 | 10.8 |
| 3a0 | 15.1 | 7.9 | 9.8 | 12.5 | 12.5 (red, allowed) |
| 3a1 | 9.2 | 6.4 | 8.9 | 15.0 | 15.6 |
| 3a2 | 14.2 | 4.1 | 12.2 | 14.9 | 12.6 |
| 3b1 | 13.1 | 6.3 | 11.7 | 16.8 | 16.8 (red, allowed) |
| 3b2 | 12.0 | 5.7 | 14.6 | 21.4 | 17.4 (red, allowed) |
| 3b2, fix | 13.1 | 6.1 | 16.1 | 12.5 | 11.8 |

On step 2b the xcode-27 job passed the 27-minute line (a slow runner: the Duo's tour ran
to its deadline), so the Duo's pictures moved to their own `duo` job (cut (3)); no job
passed 27 minutes again until version 3 (28:07 in run 51215714686; "The workflows" above). With weather,
friends and alerts joined, run 52059127966 took 38.8 minutes in `map`, 43.9 in `ui`, 38.7 on xcode-27 and 25.7 in `duo`, and
`app` was ended at its 40 with its pictures not done, so the limits are 60, and 77 for `ui`. The `duo` job may fail like the xcode-27 job: its three red runs
were the simulator's (a screenshot that never came, twice, and once an install so slow
that its 1000-second budget ran out after 9 of its 18 pictures, all 9 passing). No run was
ever started again by hand.

- **U1, does MapLibre draw in a hosted runner's simulator picture:** yes, on 7.1.0 (7.0.0
  was not needed). The probe's three points were the exact teal and white (run
  46193488514).
- **U2, the package on both runner images:** yes. Resolving the 166.5 MB binary package
  adds about 24 to 27 seconds to a job; linking it about 2 seconds to a build. The pin
  check holds commit `51a47dd...` and the distribution's checksum on every Mac job.
- **U3, place names drawn from the bundled fonts:** yes. `font-faces` with the two Geist
  Map fonts draws in the distributed binary: Wichita's name is ink from 268.98 to 311.85
  pt (42.87 wide) in `dark-map-state` (runs 46239555618 and 46245995093).
- **U4, `pmtiles://` reading a local archive:** yes. The mask and the tour's school
  archive both load from `file://` (no map goes idle without both headers), with no
  network request on any map picture.
- **U7, one accessibility element on the map:** no, as first built: the framework's
  hidden logo was read as "Mapbox" under the map (run 46222366100). Yes by the spec's own
  fallback: the map view and all under it are hidden from VoiceOver, and one clear view
  over it carries the site's label "Map of weather school closings", no value, no
  children and the one trait direct interaction (runs 46230019987 and since).
- **U8, the fonts' bytes on Linux and on `ubuntu-24.04`:** the same bytes (fontTools
  4.68.0 on Python 3.12.3, under both zones; run 46234361743).
- **The app's size** (`du` of the unsigned app; before the engine, with it, now):

  | Build | Step 1a | Step 1b | Now |
  |---|---|---|---|
  | Debug, simulator | 2.8M | 19M | 22M |
  | Release, simulator | 1.3M | 17M | 20M |
  | Release, iPhone (generic iOS) | 1.3M | 9.2M | 12M |

  The engine is about 8 MB of an iPhone build; the styles (about 1.5 MB), the mask
  (1.1 MB) and the two fonts (0.1 MB) the rest.
- **Seconds to idle** on the last run (the limit L stays 20 s): the country 2.52, the
  map from My School 0.39, the state camera 2.13; the probe's 1.70 to 2.94.
- **The iPhone 17 Pro's insets**, as M1's geometry line printed them: top 62, bottom 83,
  leading 0, trailing 0 (a first layout pass prints all zeros, then these).
- **The system's tab view draws each tab's page on an opaque ground** (black in dark;
  the facts' superview line shows the page's `HostingView` as `#000000ff`), and SwiftUI
  on iOS has no public way to clear it. So the one map view is hosted inside the Map
  tab's page, filling it under the tab bar, and is never made again on a tab switch.
- **The engine's own events:** it says the map rendered in full only once per style,
  while the style loads, and on the last frame it can say idle before it says rendered
  in full; the tour waits for both, in either order, after its camera is set. On a view
  made at no size the style's own camera did not hold, so the camera is set after the
  first layout.
- **The simulator's own banner** ("Ready for Apple Intelligence") can lie over the top of
  a picture; it is the system's, not the app's (the state picture of run 46245995093).

### What the one screen's films proved

Until the end of December 2026 the map had a tab of its own, with a second map view. Then it became My School's ("The map with the panel
down" above). It was built and tried on a Mac
with Xcode 27.2, on the closed iPhone Duo first, then in the open one's room and on an iPhone 18 Pro. None of it ran on iOS 26 there.

- **One pace for each drag.** As the panel gives way the map's view grows twice, and each time the host asked for the display's full pace anew: up to
  six changes in one drag. It asks only for a hand's own move or one of the app's that is animated: two changes in each of the drags of the UI tests.
- **Gestures are never switched off under a finger.** The engine then never tells again of a move's begin or end, and the button back never came.
  The map is taken out of the finger first, and the gestures go off once it is up (`MapHostWatch.heedHand`; `testTheMapTakenFromAFingerMovesAgain`).
- **The tab bar.** With the panel's own ground under it the chosen tab's glyph stands at least 11 to 1 from its glass on every picture of "How cooked are you",
  on iOS 27.2, and on iOS 26 too since the page's scroll view ends at the bar there ("The screen" above).
  On iOS 27 Search lies in the same bar, and the dark glass of the tabs not chosen is lighter than on iOS 26, where the bar's points are judged.
