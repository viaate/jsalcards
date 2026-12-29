import XCTest
@testable import SnowlightCore

/// The word files of the tour's pictures of the first screen, of a town typed there, of a day with a late
/// winter alert, of a slow network and of none, of the Why page on the closed Duo, of a closed day that is only cold,
/// of Search with nothing typed and of Call it. On the Mac the tour holds what the app wrote to these files, letter for letter; here each is held to the same model on the same fixture, so that a wrong file fails
/// before a Mac runs. What is read is Fixtures/tour-words/, the copies ios/tools/sync-fixtures.mjs makes
/// of ios/tools/tour-words/ and its `--check` holds to them.
final class TourWordsTests: XCTestCase {
    private static let first = ["light-pick-first.txt", "dark-pick-first.txt", "duo/light-myschool-pick-first.txt"]
    private static let town = ["light-pick-town.txt"]
    private static let openTown = ["light-myschool-open-town.txt"]
    private static let late = ["light-myschool-late.txt", "dark-myschool-late.txt", "light-myschool-why-late.txt"]
    private static let after = ["light-myschool-why-after.txt", "dark-myschool-why-after.txt"]
    private static let why = ["duo/light-myschool-why.txt"]
    private static let cold = ["light-myschool-closed-cold.txt"]
    /// Call it's, by the states of `-tour.callit`.
    private static let callIt = [
        "free": ["light-callit-free.txt", "dark-callit-free.txt"],
        "picked": ["light-callit-picked.txt", "dark-callit-picked.txt", "duo/light-callit-picked.txt"],
        "chosen": ["light-callit-chosen.txt", "dark-callit-chosen.txt", "light-callit-chosen-ax5.txt"],
        "on": ["light-callit-on.txt", "dark-callit-on.txt", "light-callit-on-ax5.txt"],
        "sold": ["light-callit-sold.txt", "dark-callit-sold.txt"],
        "won": ["light-callit-won.txt", "dark-callit-won.txt"],
        "closed": ["light-callit-closed.txt", "dark-callit-closed.txt"],
        "waits": ["light-callit-waits.txt", "dark-callit-waits.txt"],
        "told": ["light-callit-told.txt", "dark-callit-told.txt"],
        "asks": ["light-callit-asks.txt", "dark-callit-asks.txt"],
        "first": ["light-callit-first.txt", "dark-callit-first.txt", "light-callit-first-ax5.txt"],
        "used": ["light-callit-used.txt", "dark-callit-used.txt"],
        "how": ["light-callit-how.txt", "dark-callit-how.txt", "light-callit-how-ax5.txt"],
        "rules": ["light-callit-rules.txt", "dark-callit-rules.txt"],
        "detail": ["light-callit-detail.txt", "dark-callit-detail.txt"],
        "back": ["light-callit-back.txt", "dark-callit-back.txt"],
        "break": ["light-callit-break.txt", "dark-callit-break.txt"],
        "town": ["light-callit-town.txt", "dark-callit-town.txt"],
    ]

    /// The friends' on the same page: by the states of `-tour.callit` and `-tour.friends`.
    private static let friends = [
        "unpicked before": ["light-callit-friends-unpicked.txt"],
        "sure before": ["light-callit-friends-before.txt"],
        "sure looked": ["light-callit-friends-looked.txt", "dark-callit-friends-looked.txt", "light-callit-friends-looked-ax5.txt"],
        "closed told": ["light-callit-friends-told.txt"],
        "sure ten": ["light-callit-friends-ten.txt"],
        "sure make": ["light-callit-friends-make.txt"],
        "sure ready": ["light-callit-friends-ready.txt"],
        "sure join": ["light-callit-friends-join.txt"],
        "sure refused": ["light-callit-friends-refused.txt"],
    ]
    /// Settings with the sheet over it that changes the person's name in their group.
    private static let rename = ["light-settings-rename.txt"]
    private static let slow = ["light-myschool-slow.txt"]
    private static let cantReach = ["light-myschool-cant-reach.txt", "dark-myschool-cant-reach.txt"]
    private static let cut = ["light-myschool-cant-reach-named.txt"]
    private static let chances = ["light-map-chance.txt", "dark-map-chance.txt"]
    private static let opens = ["light-myschool-opens.txt", "dark-myschool-opens.txt"]
    private static let opensChance = ["light-myschool-opens-chance.txt"]
    /// The share cards', by the fixtures of `-tour.shared`.
    private static let cards = ["closed", "delayed", "night"]
    private static let cardFiles = cards.flatMap { ["light-card-\($0)-story.txt", "light-card-\($0)-post.txt"] }
    /// The maps with nothing on them.
    private static let nothing = ["offline", "updated", "unreached"].map { "light-map-\($0).txt" }
    private static let search = ["light-search.txt"]
    private static let searchSaved = ["light-search-saved.txt"]
    private static let searchNow = ["light-search-now-saved.txt"]
    /// What is outside the school now, by fixture.
    private static let now = [
        "tour-now-closed": ["light-myschool-now-closed.txt"],
        "tour-now-delayed": ["light-myschool-now-delayed.txt"],
        "tour-now-nothing": ["light-myschool-now-nothing.txt"],
        "tour-now-chance": ["light-myschool-now-chance.txt", "light-myschool-now-why.txt", "light-myschool-now-why-rows.txt"],
    ]

    /// "How cooked are you" (`-tour.habit`), by the fixture and the place on the scale; 0 for none.
    private static let cooked = [
        "tour-night 1": ["light-myschool-cooked-1.txt", "dark-myschool-cooked-1.txt"],
        "tour-night 3": ["light-myschool-cooked-3.txt"],
        "tour-night 5": ["light-myschool-cooked-5.txt", "dark-myschool-cooked-5.txt"],
        "tour-closed-next 1": ["light-myschool-cooked-closed.txt", "dark-myschool-cooked-closed.txt"],
        "tour-before 5": ["light-myschool-cooked-why.txt", "light-myschool-cooked-why-rows.txt"],
        "tour-before 0": ["light-myschool-before-why-rows.txt"],
    ]
    private static let cookedPage = ["light-school-page-cooked.txt", "dark-school-page-cooked.txt"]
    private static let cookedPictures = ["light-cooked-story.txt", "light-cooked-chat.txt"]

    /// Each file is the models' words, one to a line, and nothing else.
    private func hold(_ files: [String], to models: Any..., line: UInt = #line) throws {
        let words = models.flatMap { shownTexts(in: $0) }.map { $0.drawnString + "\n" }.joined()
        XCTAssertFalse(words.isEmpty, line: line)
        for file in files {
            XCTAssertEqual(String(decoding: try FixtureFile.data("tour-words/" + file), as: UTF8.self), words, file, line: line)
        }
    }

    /// A dark picture has the words of its light one: a word changed in one file alone would be seen on a Mac only.
    func testTheDarkPicturesSayWhatTheLightOnesDo() throws {
        let folder = try XCTUnwrap(GoldenFile.folder()).deletingLastPathComponent().appendingPathComponent("tour-words", isDirectory: true)
        let twins = Self.twins(of: try FileManager.default.contentsOfDirectory(atPath: folder.path))
        XCTAssertGreaterThan(twins.count, 40)
        for (dark, light) in twins {
            XCTAssertEqual(try FixtureFile.data("tour-words/" + dark), try FixtureFile.data("tour-words/" + light), dark)
        }
    }

    /// The dark files among these that have a light one too, each with it.
    private static func twins(of names: [String]) -> [(dark: String, light: String)] {
        return names.filter { $0.hasPrefix("dark-") }.sorted().map { (dark: $0, light: "light-" + $0.dropFirst(5)) }.filter { names.contains($0.light) }
    }

    /// The three maps with nothing on them, whose one line stands where the day does.
    func testTheMapsWithNothingOnThem() throws {
        let input = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let row = shownTexts(in: schoolRow(nil, kept: nil, offline: nil)).map { $0.drawnString }
        for (file, map) in [("offline", input.unread(online: false)), ("updated", input.unread(online: false, kept: true)), ("unreached", input.unread(online: true))] {
            let words = String(decoding: try FixtureFile.data("tour-words/light-map-\(file).txt"), as: UTF8.self).split(separator: "\n").map { String($0) }
            XCTAssertEqual(Array(words.dropFirst(3).dropLast()), shownTexts(in: mapLive(map)).map { $0.drawnString } + row, file)
        }
    }

    /// My School on a tour fixture as `-tour.read live` shows it: its files just read, the phone online.
    private func live(_ name: String) throws -> MySchoolModel {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name)
        return mySchoolModel(input.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
    }

    /// `-tour.pick first`: Pick as a new user meets it, with nothing typed.
    func testTheFirstScreen() throws {
        try hold(Self.first, to: PickModel(PickState()))
    }

    /// `-tour.pick town`: a town typed in the tour's made-up list, whose first school is picked. The list goes
    /// on to the schools near the town, so its heading has no count, and it is far longer than the panel of
    /// the open Duo, where the same screen stands over the made-up storm's map, whose words are in the file too.
    func testTheTownTyped() throws {
        var query = SearchQuery()
        query.typed = "foxmere"
        let found = try XCTUnwrap(SchoolFinder(index: try FixtureFile.data("tour/tour-search.bin"))).schools(for: query)
        XCTAssertFalse(found.isWhole)
        XCTAssertEqual(found.rows.count, 28)
        XCTAssertEqual(found.rows.first?.whole.drawnString, "Foxmere County Public Schools Virtual School K-12")
        var state = PickState()
        state.answer(found, to: state.ask())
        state.choose(try XCTUnwrap(found.rows.first))
        try hold(Self.town, to: PickModel(state))
        let storm = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        try hold(Self.openTown, to: PickModel(state), mapLive(storm))
    }

    /// tour-late: 6:55 on a school morning, with a winter advisory from 10 AM on the school's clock. The
    /// chance leads and has a why for `-tour.why open`; the sentence is one the site itself gives in
    /// late-alert.json; and the page says nothing of an alert that counts.
    func testTheDayWithALateAlert() throws {
        let model = try live("tour-late")
        XCTAssertEqual(model.lead, MySchoolModel.Lead.chance)
        XCTAssertEqual(model.chance?.number.drawnString, "1")
        let details = try XCTUnwrap(model.chance?.details)
        XCTAssertEqual(details.rows.map { $0.title.drawnString }, ["No winter alert before school"])
        XCTAssertNil(details.badge)
        let page = try XCTUnwrap(details.why)
        XCTAssertNil(page.alert)
        XCTAssertEqual(page.parts.map { $0.title.drawnString }, ["No winter alert before school"])
        let sentence = try XCTUnwrap(page.whole)
        XCTAssertEqual(sentence, "A winter advisory starts at 10\u{00A0}AM. Most schools decide before then, so it does not raise this chance.")
        let said = try GoldenFile.family("late-alert").cases.compactMap { kindOf($0) }.filter { $0.kind == "said" }
        XCTAssertTrue(said.contains { $0.entries.last?.text == sentence }, "the site never says it")
        try hold(Self.late, to: model)
    }

    /// tour-after: the morning right after a winter closing, whose chance follows the day's forecast high, with
    /// a storm watch out for the day. The longest reason the Why page can give, one the site itself gives.
    func testTheDayRightAfterAClosing() throws {
        let model = try live("tour-after")
        XCTAssertEqual(model.lead, MySchoolModel.Lead.chance)
        let details = try XCTUnwrap(model.chance?.details)
        XCTAssertEqual(details.rows.map { $0.title.drawnString }, ["Right after a day with no school"])
        let page = try XCTUnwrap(details.why)
        XCTAssertNil(page.alert)
        XCTAssertEqual(page.total.value.drawnString, "14%")
        XCTAssertEqual(page.whole?.hasPrefix("School was off the day before, and it stays below freezing."), true)
        XCTAssertEqual(page.whole?.hasSuffix("If the watch turns into a warning, this chance goes up."), true)
        try hold(Self.after, to: model)
    }

    /// `-tour.lights chance`: the map of tomorrow's chances round the made-up storm, with the shell's tabs before it the row of
    /// the storm's school on its closing today, and the map's own label last.
    func testTheMapOfTomorrowsChances() throws {
        let storm = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let evening = try XCTUnwrap(storm.ofTomorrowsChances)
        let home = try XCTUnwrap(SchoolRecord.made(in: try FixtureFile.data("tour/tour-map-shard.json"), at: [0]).first)
        let row = schoolRow(storm.page(of: home.record), kept: home.row, offline: nil)
        try hold(Self.chances, to: ShellModel(appearance: .system).tabs, mapChance(evening, over: mapLive(evening)), row, SiteWords.mapLabel)
    }

    /// tour-open: the school said itself that it is open, no chance is had, and no day of it was counted. And tour-open-chance:
    /// the same word with tomorrow's chance leading, and never today's.
    func testTheDayASchoolSaysItIsOpen() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-open.json"), viewerZone: nil))
        let model = mySchoolModel(input)
        guard case .nothing(let said) = model.lead else {
            return XCTFail("\(model.lead)")
        }
        XCTAssertEqual(said.line.drawnString, "Open today")
        XCTAssertEqual(model.season?.counts.drawnString, "No closed, late or remote days found ")
        XCTAssertEqual(model.season?.since?.drawnString, "since Oct 27")
        XCTAssertEqual(model.share?.cardWords.map { $0.drawnString }.contains("Open today"), true)
        try hold(Self.opens, to: model)
        let chance = try live("tour-open-chance")
        XCTAssertEqual(chance.lead, MySchoolModel.Lead.chance)
        XCTAssertEqual(chance.unposted?.drawnString, "Open today")
        XCTAssertEqual(chance.chance?.day, "2027-01-13")
        try hold(Self.opensChance, to: chance)
    }

    /// `-tour.shared`: each card's lines, one to a line, in either shape.
    func testTheShareCards() throws {
        for card in Self.cards {
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-\(card).json"), viewerZone: nil))
            let words = try XCTUnwrap(mySchoolModel(input).share).cardWords.map { $0.drawnString + "\n" }.joined()
            XCTAssertFalse(words.isEmpty)
            for shape in ["story", "post"] {
                XCTAssertEqual(String(decoding: try FixtureFile.data("tour-words/light-card-\(card)-\(shape).txt"), as: UTF8.self), words, card)
            }
        }
    }

    /// The fixture with its school at a place of the scale.
    private func cooked(_ name: String, _ place: Int) throws -> MySchoolInput {
        let bytes = try FixtureFile.data("tour/\(name).json")
        return try XCTUnwrap(place == 0 ? MySchoolInput.decode(bytes, viewerZone: nil)
            : MySchoolInput.decode(bytes, viewerZone: nil, habits: try FixtureFile.data("tour/tour-habits.json"), place: place), name)
    }

    /// `-tour.habit`: the block on My School, on a closed day, beside the why and on another school's page, and the pictures.
    func testHowCookedYouAre() throws {
        for (key, files) in Self.cooked {
            let (name, place) = (String(key.dropLast(2)), try XCTUnwrap(key.last?.wholeNumberValue))
            let input = try cooked(name, place)
            let model = mySchoolModel(input.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
            XCTAssertEqual(model.habit == nil, place == 0, key)
            // Under a status of the day the schools around come after the page's own words, as the tour writes them.
            if case .posted = model.lead {
                let around = try XCTUnwrap(MapLiveInput.around(input, town: try FixtureFile.data("tour/tour-map-town.json")))
                try hold(files, to: model, try XCTUnwrap(nearby(mapLive(around), under: model)))
            } else {
                try hold(files, to: model)
            }
        }
        let input = try cooked("tour-night", 2)
        let page = schoolPage(input.shownSchool, row: nil, record: input.shownRecord, isMissing: false, isOut: false, in: ChosenSchools(), input.forPage)
        XCTAssertNotNil(page.model?.habit)
        try hold(Self.cookedPage, to: page)
        let share = try XCTUnwrap(mySchoolModel(try cooked("tour-night", 1)).habit?.share)
        for (file, kind) in zip(Self.cookedPictures, HabitKind.allCases) {
            let face = { (text: ShownText, _: CardWeight) in CardFaceBox(advance: Double(text.drawnString.count) * 55, left: 0, right: Double(text.drawnString.count) * 55) }
            try hold([file], to: share.picture(kind, face: face).words, share.text)
        }
    }

    /// The Why page on tour-chance: the words the model offers, with the alert's card over the panel.
    func testTheClosedDuosWhyPage() throws {
        let model = try live("tour-chance")
        XCTAssertEqual(model.lead, MySchoolModel.Lead.chance)
        XCTAssertEqual(model.chance?.details?.why?.alert?.title.drawnString, "Winter storm warning")
        try hold(Self.why, to: model)
    }

    /// tour-closed-cold: a closed day with no snow and no ice in its forecast, only how cold it feels at 7 AM.
    /// The words of the schools around come after the page's own, as the tour writes them.
    func testTheClosedDayThatIsOnlyCold() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed-cold.json"), viewerZone: nil))
        let model = mySchoolModel(input)
        guard case .posted(let posted) = model.lead else {
            return XCTFail("no status leads")
        }
        let weather = try XCTUnwrap(posted.weather)
        XCTAssertEqual([weather.value, weather.title, weather.spoken].map { $0.drawnString }, ["\u{2212}8\u{00B0}", "Feels like at 7\u{00A0}AM", "8 degrees below zero"])
        let live = try XCTUnwrap(MapLiveInput.around(input, town: try FixtureFile.data("tour/tour-map-town.json")))
        try hold(Self.cold, to: model, try XCTUnwrap(nearby(mapLive(live), under: model)))
    }


    /// What is outside the school now, beside a status, a day with nothing posted and a chance.
    func testWhatIsOutsideNow() throws {
        for (name, files) in Self.now {
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name)
            let model = name == "tour-now-chance" ? try live(name) : mySchoolModel(input)
            // Under a status of the day the schools around come after the page's own words, as the tour writes them.
            if case .posted = model.lead {
                let around = try XCTUnwrap(MapLiveInput.around(input, town: try FixtureFile.data("tour/tour-map-town.json")))
                try hold(files, to: model, try XCTUnwrap(nearby(mapLive(around), under: model)))
            } else {
                try hold(files, to: model)
            }
        }
    }

    /// Call it, played as Tour/TourCallIt.swift plays each state: its books, its fixtures and its taps. A book or a tap
    /// changed there alone fails on the Mac, on the words the app then writes.
    func testCallIt() throws {
        for (state, files) in Self.callIt {
            let open = ["how", "rules"].contains(state) ? try played(state).howItWorks.words(allRules: state == "rules") : []
            try hold(files, to: try shown(state, friends: nil) + open)
        }
    }

    /// The same with a group of friends, as Tour/TourFriends.swift has it: the page's words, and the friends' or their sheet's.
    func testCallItsFriends() throws {
        for (states, files) in Self.friends {
            let words = states.split(separator: " ").map { String($0) }
            try hold(files, to: try shown(words[0], friends: words[1]))
        }
    }

    /// Settings with the group of `-tour.friends rename`, as Tour/Tour.swift writes it: the page, the section of the group and
    /// the sheet over them.
    func testTheNameInSettings() throws {
        let book = try XCTUnwrap(FriendsBook.decode(try FixtureFile.data("tour/tour-friends-before.json")))
        let asks = FriendsAsks()
        let section = [asks.title, try XCTUnwrap(book.seenAs), asks.changeName, asks.leave]
        let clock = InstallClock(now: 0, zone: Data(), hours24: false)
        let page = ShellModel(appearance: .system).screen(.settings)
        try hold(Self.rename, to: page, SettingsFoot(end: nil, clock: clock, reminder: .none), section, FriendsForm(changing: try XCTUnwrap(FriendFace(of: book)), problem: nil))
    }

    /// What each of those pictures is there to show.
    func testWhatCallItsPicturesShow() throws {
        let tiles = ["Closed or open Tuesday?", "Closed", "64%", "Open", "36%"]
        let shown: [String: [String]] = [
            "free": ["Closed or open Monday?", "Closed", "3%", "Open", "97%", "Picks close at 9 PM"],
            "first": tiles + ["Picks close at 10 PM"],
            "picked": tiles + ["50", "100", "250", "Picks close at 9 PM"],
            "chosen": tiles + ["50", "100", "250", "Put 100, get 156", "Lose 100 if you’re wrong"],
            "used": tiles + ["You used all 12 flake nights this year"],
            "on": ["Closed or open Tuesday?", "Closed", "79%", "Open", "21%", "100 on Closed", "64% → 79%", "Sell for 123"],
            "sold": ["Closed or open Tuesday?", "Closed", "79%", "Open", "21%", "Sold for 123. Your pick still counts."],
            "won": ["You were right", "+56", "Your picks", "14 of 17 right"],
            "closed": tiles + ["You’ll know by Tuesday afternoon", "Your picks", "2 of 3 right"],
            "waits": ["No pick yet", "Come back the night before school", "Your picks", "2 of 3 right"],
            "told": ["Not this time", "−100"] + tiles + ["Picks close at 10 PM"],
            "detail": ["Not this time", "−100"] + tiles + ["Picks close at 10 PM"],
            "back": ["Called off", "100 back"] + tiles + ["Picks close at 10 PM"],
            "asks": ["Was your school closed Monday?", "Yes", "No"] + tiles,
            "break": ["No pick tonight", "Come back Sunday, Jan 3", "Your picks", "12 of 15 right"],
            "town": ["Closed or open Wednesday?", "Closed", "41%", "Open", "59%", "50", "100", "250", "Picks close at 9 PM"],
            "how": ["You were right"] + tiles + ["Picks close at 9 PM"],
            "rules": ["You were right"] + tiles + ["Picks close at 9 PM"],
        ]
        XCTAssertEqual(Set(shown.keys), Set(Self.callIt.keys))
        for (state, words) in shown {
            let page = try played(state)
            XCTAssertEqual(Heard.seen(page), words, state)
            // With "Call it", no page has more than twenty words but for the rows of the list; a number is none.
            let all = [page.title.drawnString] + Heard.seen(page)
            let count = all.joined(separator: " ").split(separator: " ").filter { $0.contains { $0.isLetter } }.count
            XCTAssertLessThanOrEqual(count, 20, state)
        }
        // Two percents make 100, and Closed has the number of My School's callout.
        let free = try played("free")
        XCTAssertEqual(free.question?.tiles.map { $0.share }, [3, 97])
        XCTAssertEqual(free.question?.tiles.map { $0.isPicked }, [false, false])
        XCTAssertTrue(shownTexts(in: free.callout as Any).contains { $0.drawnString == "3%" })
        XCTAssertEqual(try played("picked").question?.tiles.map { $0.isPicked }, [true, false])
        XCTAssertNil(try played("picked").question?.card?.put)
        XCTAssertEqual(try played("on").flakes?.number.drawnString, "1,140")
        XCTAssertNotNil(try played("won").result?.send)
        XCTAssertEqual(try played("won").flakes?.number.drawnString, "1,296")
        XCTAssertEqual(try played("closed").question?.tiles.map { $0.canTap }, [false, false])
        XCTAssertEqual(try played("closed").question?.isLocked, true)
        XCTAssertNotNil(try played("told").result?.saysClosed)
        XCTAssertNil(try played("back").result?.send)
        // One line at most eight words long says why there is nothing to do.
        for line in [AppWords.callItPaused, AppWords.callItFlakesLocked, AppWords.callItElsewhere, AppWords.callItUsed, AppWords.callItAsksElsewhere, AppWords.callItCantReach] {
            XCTAssertLessThanOrEqual(line.drawnString.split(separator: " ").count, 8, line.drawnString)
        }
    }

    /// A state of the game with its friends, as the tour writes its words.
    private func shown(_ state: String, friends: String?) throws -> [ShownText] {
        let (alone, at) = try game(state)
        var group = FriendsBook()
        if let name = friends, !["make", "join", "refused"].contains(name) {
            let file = try FixtureFile.data("tour/tour-friends-\(name == "ready" ? "before" : name).json")
            group = try XCTUnwrap(FriendsBook.decode(file), name)
        }
        // A group whose picks the person has looked at keeps theirs.
        let book = alone.hearing(group)
        let page = callItModel(book, at).choosing(state == "chosen" ? 100 : nil)
        let own = FriendsGame(book, at)
        let model = friendsModel(group, own, ChosenSchools(), FriendsNow(now: at.now))
        var face = FriendFace(name: try XCTUnwrap(FriendName(number: 497)), color: 2)
        var said = model.map { shownTexts(in: $0) } ?? []
        switch friends {
        case "make":
            said = shownTexts(in: FriendsForm(making: face, problem: nil))
        case "ready":
            said = shownTexts(in: try XCTUnwrap(FriendsReady(group, at: at.now)))
        case "join", "refused":
            let link = try XCTUnwrap(JoinLink(opened: "snowlight:" + "//join/K7QM2XWD9FTR.000000000002"))
            let isRefused = friends == "refused"
            if isRefused {
                face.field.typed = "Goalie 31"
            }
            said = shownTexts(in: FriendsForm(
                joining: link, at.shownRecord, isLost: false, isIn: false, as: face, ChosenSchools(), problem: isRefused ? .nameTaken(nil) : nil
            ))
        default:
            break
        }
        return shownTexts(in: page.over(model?.count)) + said
    }

    private func played(_ state: String) throws -> CallItModel {
        let (book, at) = try game(state)
        return callItModel(book, at).choosing(state == "chosen" ? 100 : nil)
    }

    private func game(_ state: String) throws -> (CallItBook, MySchoolInput) {
        func input(_ name: String) throws -> MySchoolInput {
            return try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name)
        }
        let isSure = ["unpicked", "sure"].contains(state)
        let story = isSure || ["picked", "chosen", "on", "sold", "won", "used", "how", "rules"].contains(state)
        var book = try XCTUnwrap(CallItBook.decode(Data(try XCTUnwrap(Self.books[state], state).utf8)), state)
        var at = try input(isSure ? "tour-callit-sure" : story ? "tour-callit-storm" : state == "free" ? "tour-callit-calm" : state == "waits" ? "tour-closed" : state == "break" ? "tour-callit-break" : state == "town" ? "tour-callit-town" : "tour-callit")
        book = book.seen(at)
        if story && !["how", "rules", "unpicked"].contains(state) || ["closed", "town"].contains(state) {
            book = book.picking(.closed, in: at)
        }
        if ["on", "sold", "won"].contains(state) {
            book = book.putting(100, for: 156, in: at)
        }
        if let later = ["on": "tour-callit-rise", "sold": "tour-callit-rise", "won": "tour-callit-after", "closed": "tour-callit-night"][state] {
            at = try input(later)
            book = book.seen(at)
        }
        if state == "sold" {
            book = book.selling(for: 123, in: at)
        }
        return (book, at)
    }

    /// The books of Tour/TourCallIt.swift.
    private static let books: [String: String] = {
        let school = #"{"school":"000000000002","day":"#
        let december = school + #""2026-12-17","closed":false,"percent":12,"flakes":0,"right":true},"#
            + school + #""2026-12-16","closed":true,"percent":71,"flakes":100,"right":true},"#
            + school + #""2026-12-15","closed":true,"percent":40,"flakes":0,"right":false}]}"#
        let used = #""evenings":{"from":2026,"days":["2026-12-16"]},"open":[],"past":["#
        let calm = #"{"version":1,"flakes":1240,"streak":2,"best":6,"year":{"from":2026,"told":15,"yours":12,"forecasts":13},"# + used + december
        let storm = #"{"version":1,"flakes":1240,"streak":3,"best":6,"year":{"from":2026,"told":16,"yours":13,"forecasts":14},"# + used
            + school + #""2027-01-04","closed":false,"percent":3,"flakes":0,"right":true},"# + december
        let four = school + #""2027-01-08","closed":false,"percent":12,"right":true},"#
            + school + #""2027-01-07","closed":true,"percent":71,"right":true},"#
            + school + #""2027-01-06","closed":true,"percent":55},"#
            + school + #""2027-01-05","closed":true,"percent":40,"right":false}]}"#
        let monday = school + #""2027-01-11","closed":true,"percent":58,"zone":"America/Chicago","index":1,"#
            + #""directory":{"generatedOn":"2026-09-24","schools":6,"districts":2},"flakes":100}"#
        let old = school + #""2026-12-17","closed":false,"percent":12,"right":true},"#
            + school + #""2026-12-16","closed":true,"percent":71,"right":true},"#
            + school + #""2026-12-15","closed":true,"percent":55},"#
            + school + #""2026-12-14","closed":true,"percent":40,"right":false}]}"#
        return [
            "free": calm, "unpicked": storm, "sure": storm, "picked": storm, "chosen": storm, "on": storm, "sold": storm, "won": storm,
            "closed": #"{"version":1,"flakes":1340,"streak":2,"open":[],"past":["# + four,
            // From before the winter break: a result shows for a week.
            "waits": #"{"version":1,"flakes":1340,"streak":2,"open":[],"past":["# + old,
            "town": #"{"version":1,"flakes":1340,"streak":2,"open":[],"past":["# + old,
            "told": #"{"version":1,"flakes":1240,"streak":0,"open":[],"past":["#
                + school + #""2027-01-11","closed":true,"percent":58,"right":false,"ended":2},"# + four,
            "asks": #"{"version":1,"flakes":1240,"streak":2,"open":["# + monday + #"],"past":["# + four,
            "how": storm, "rules": storm,
            "used": storm.replacingOccurrences(of: #""days":["2026-12-16"]"#, with: #""days":["2026-11-02","2026-11-03","2026-11-04","2026-11-05","2026-11-09","2026-11-10","2026-12-07","2026-12-08","2026-12-09","2026-12-10","2026-12-14","2026-12-15"]"#)
                .replacingOccurrences(of: #""right":true},"# + december, with: #""right":true}]}"#),
            "detail": #"{"version":1,"flakes":1240,"streak":0,"open":[],"past":["#
                + school + #""2027-01-11","closed":true,"percent":58,"right":false,"ended":2},"# + four,
            "back": #"{"version":1,"flakes":1340,"streak":2,"open":[],"past":["# + school + #""2027-01-11","closed":true,"percent":58,"flakes":100},"# + four,
            "break": #"{"version":1,"flakes":1240,"streak":2,"best":6,"year":{"from":2026,"told":15,"yours":12,"forecasts":13},"evenings":{"from":2026,"days":["2026-12-14"]},"open":[],"past":["#
                + school + #""2026-12-15","closed":false,"percent":12,"flakes":0,"right":true},"#
                + school + #""2026-12-14","closed":true,"percent":71,"flakes":100,"right":true},"#
                + school + #""2026-12-11","closed":true,"percent":40,"flakes":0,"right":false}]}"#,
            "first": #"{"version":1,"flakes":1000,"streak":0,"open":[],"past":[]}"#,
        ]
    }()

    /// `-tour.read` slow, unreached and cut, by the models Tour/Tour.swift makes of them.
    func testTheSlowNetworkAndNone() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        func reads(settled: Bool, online: Bool) -> MySchoolInput {
            return input.reading(LiveReads(settled: settled, online: online, closingsHeldMs: 0))
        }
        try hold(Self.slow, to: waitingModel(reads(settled: false, online: true), named: false, settled: false, isSlow: true))
        try hold(Self.cantReach, to: waitingModel(input.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)), named: false, settled: true))
        try hold(Self.cut, to: waitingModel(reads(settled: true, online: false), settled: true))
    }

    /// Search with nothing typed: a new user's; and `-tour.schools storm -tour.recent shown`, the storm's three
    /// schools saved with their days, and the first three schools of a made-up name opened before.
    func testSearchWithNothingTyped() throws {
        let page = ShellModel(appearance: .system).screen(.search)
        try hold(Self.search, to: page, SearchStart(schools: nil, days: nil, recent: RecentSchools()))
        let storm = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        var schools = ChosenSchools()
        var records: [HomeSchool: SchoolRecord] = [:]
        for one in SchoolRecord.made(in: try FixtureFile.data("tour/tour-map-shard.json"), at: [0, 49, 10]) {
            schools.add(one.row.school)
            schools.learn(one.row)
            records[one.row.school] = one.record
        }
        XCTAssertEqual(records.count, 3)
        let days = try XCTUnwrap(savedDays(schools, records: records, isOut: { _ in false }, storm.forCard))
        var query = SearchQuery()
        query.typed = "brackenfell"
        let found = try XCTUnwrap(SchoolFinder(index: try FixtureFile.data("tour/tour-search.bin"))).schools(for: query).rows
        var recent = RecentSchools()
        for row in found.prefix(3).reversed() {
            recent.note(row)
        }
        try hold(Self.searchSaved, to: page, SearchStart(schools: schools, days: days, recent: recent))
        // -tour.weather shown: the same with what is outside each now.
        let weather = try XCTUnwrap(OutsideWeather.decode(try FixtureFile.data("tour/tour-map-weather.json")))
        let now = try XCTUnwrap(savedDays(schools, records: records, isOut: { _ in false }, storm.forPage.with(weather).forRows))
        try hold(Self.searchNow, to: page, SearchStart(schools: schools, days: now, recent: recent))
    }

    /// Every copy is held by a test above, so a file added to the copies needs one too.
    func testEveryCopyIsHeld() throws {
        let folder = try XCTUnwrap(GoldenFile.folder()).deletingLastPathComponent().appendingPathComponent("tour-words", isDirectory: true)
        let found = try XCTUnwrap(FileManager.default.enumerator(atPath: folder.path)).compactMap { $0 as? String }
        let known = Self.first + Self.town + Self.openTown + Self.late + Self.after + Self.why + Self.cold + Self.slow + Self.cantReach
            + Self.cut + Self.search + Self.searchSaved + Self.chances + Self.opens + Self.opensChance + Self.cardFiles
            + Self.searchNow + Self.now.values.flatMap { $0 } + Self.callIt.values.flatMap { $0 } + Self.friends.values.flatMap { $0 } + Self.rename
            + Self.cooked.values.flatMap { $0 } + Self.cookedPage + Self.cookedPictures
        // The rest are a dark file and its light one, held to each other, and the maps with nothing on them.
        let files = found.filter { $0.hasSuffix(".txt") }
        XCTAssertEqual(known.filter { !files.contains($0) }, [])
        XCTAssertEqual(known.count, Set(known).count)
        let others = Set(Self.twins(of: files).flatMap { [$0.dark, $0.light] } + Self.nothing)
        XCTAssertEqual(files.filter { !known.contains($0) && !others.contains($0) }, [])
    }
}
