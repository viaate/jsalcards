import Foundation
import XCTest
@testable import SnowlightCore

/// Call it, settled by the day's own file (State/CallIt.swift, State/DayRun.swift): each kind of day by the rule, what
/// the pick waits for and until when, what the screen shows meanwhile, and the whole of it on a fake clock and a fake
/// network. The schools are the fixtures' made-up ones, position 1 and 3 of a directory of 6, on Chicago's
/// clock but where a test says another. January 12, 2027 is a Tuesday; 3:30 PM in Chicago is 21:30 UTC.
final class CallItDayFileTests: XCTestCase {
    typealias Change = (minute: Int, status: Int?)
    private let tuesday = "2027-01-12"
    private let stamp = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)

    private func json(_ value: Any) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(JSONSerialization.data(withJSONObject: value)))
    }

    private func closingsObject(_ made: String, _ rows: [(day: String, school: Int, status: Int)] = [], edition: [String: Any] = MadeDay.edition) -> [String: Any] {
        let days: [[String: Any]] = Dictionary(grouping: rows) { $0.day }.sorted { $0.key < $1.key }.map { day, rows in
            let schools = rows.map { $0.school }.sorted()
            let shifted = rows.filter { $0.status == 1 || $0.status == 3 }
            return [
                "day": day, "gaps": zip(schools, [-1] + schools).map { $0 - $1 - 1 }, "statuses": rows.map { $0.status }, "announced": rows.map { _ in NSNull() },
                "reasons": rows.map { _ in NSNull() }, "shifts": shifted.map { _ in 120 }, "clocks": shifted.map { _ in NSNull() },
            ]
        }
        return ["schema_version": 1, "generated_at": made, "directory": edition, "days": days]
    }

    private func closings(_ made: String, _ rows: [(day: String, school: Int, status: Int)] = [], edition: [String: Any] = MadeDay.edition) throws -> ClosingsFile {
        return try XCTUnwrap(parseClosings(json(closingsObject(made, rows, edition: edition))))
    }

    private func predictionsObject(_ made: String, _ days: [String], zone: String = "America/Chicago") -> [String: Any] {
        let entry: [String: Any] = ["state": "forecast", "p_no_school": 0.64, "p_delay": 0.0, "reasons": [0]]
        let district: [String: Any] = ["district": 0, "time_zone": zone, "neighbors": [], "days": [entry, entry]]
        return ["schema_version": 1, "generated_at": made, "directory": MadeDay.edition, "days": days, "districts": [district]]
    }

    private func seasonObject(_ through: String, noSchool: Int, blank: Bool = false) -> [String: Any] {
        return [
            "schema_version": 1, "season": "2026-2027", "since": "2026-10-27", "through": through, "directory": MadeDay.edition,
            "content_sha256": blank ? NSNull() : MadeDay.digest, "gaps": blank ? [] : [1], "closed": blank ? [] : [noSchool],
            "delayed": blank ? [] : [1], "remote": blank ? [] : [0], "early_dismissal": blank ? [] : [0],
        ]
    }

    private func season(_ through: String = "2027-01-11", noSchool: Int = 2, blank: Bool = false) throws -> SeasonFile {
        return try XCTUnwrap(parseSeason(json(seasonObject(through, noSchool: noSchool, blank: blank))))
    }

    private func record(_ index: Int = 1, edition: DirectoryStamp? = nil) throws -> SchoolRecord {
        let row: [Any] = [
            index == 1 ? "000000000002" : "000000000004", "Synthetic School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA",
            NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any](),
        ]
        return try XCTUnwrap(recordOf(json(row), index: index, directory: edition ?? stamp, shown: "Synthetic School", districtShown: "Synthetic District One"))
    }

    private func input(_ now: String, _ closings: ClosingsFile?, _ predictions: [String: Any]?, season: SeasonFile?, school: Int = 1, days: DayWords?) throws -> MySchoolInput {
        let place = try record(school)
        let chances = try predictions.map { try XCTUnwrap(parsePredictions(json($0))) }
        var input = MySchoolInput(
            closings: closings, predictions: chances, season: season, school: school, record: place,
            schoolZone: toldSchoolZone(chances, record: place), viewerZone: "America/New_York", now: try XCTUnwrap(parseInstant(now))
        )
        input.reads = LiveReads(settled: true, online: true, closingsHeldMs: 0)
        input.days = days
        return input
    }

    /// The evening before a day at 7:20 PM in Chicago or, for a school of another zone, whenever `now` is, a pick made.
    private func picked(_ side: CallSide = .closed, school: Int = 1, zone: String = "America/Chicago", now: String = "2027-01-12T01:20:00Z", day: String = "2027-01-12", book: CallItBook = CallItBook()) throws -> CallItBook {
        let start = try XCTUnwrap(siteDayStart(day))
        let eve = try XCTUnwrap(isoDay(start - 86_400_000))
        let last = try XCTUnwrap(isoDay(start - 2 * 86_400_000))
        let evening = try input(now, closings(now), predictionsObject(now, [eve, day], zone: zone), season: season(last), school: school, days: DayWords())
        let made = book.picking(side, in: evening)
        XCTAssertNotNil(made.pick(for: evening.record.id, day: day), "a pick can be made")
        return made
    }

    private func words(_ word: DayWord?, day: String = "2027-01-12") throws -> DayWords {
        var days = DayWords()
        days.said[try XCTUnwrap(LiveDay(day))] = word
        return days
    }

    /// The day's file at 3:35 PM, with the school's changes; none for a school that showed nothing.
    private func file(_ changes: [Change], school: Int = 1, made: String = "2027-01-12T21:35:00Z", isFinal: Bool = false) throws -> DayWord {
        return .file(try MadeDay.read(MadeDay.file(tuesday, made: made, changes.isEmpty ? [4: [(300, 0)]] : [school: changes], isFinal: isFinal)))
    }

    /// The book at 3:36 PM on the day, no row up, with what is known of the day's file.
    private func afternoon(_ book: CallItBook, _ word: DayWord?, now: String = "2027-01-12T21:36:00Z", closings made: String = "2027-01-12T21:35:00Z") throws -> (book: CallItBook, input: MySchoolInput) {
        let seen = try input(now, closings(made), predictionsObject("2027-01-12T21:00:00Z", ["2027-01-12", "2027-01-13"]), season: season(), days: words(word))
        return (book.seen(seen), seen)
    }

    private func end(_ book: CallItBook) -> CallItEnd? {
        return book.past.first?.end
    }

    // The rule --------------------------------------------------------------------------------

    /// Each kind of day, for a Closed and for an Open, by a day's file of 3:35 PM with no row left in the closings file.
    func testEachKindOfDay() throws {
        let kinds: [(what: String, changes: [Change], isClosed: Bool)] = [
            ("up at 9:29 and gone", [(340, 0), (569, nil)], false),
            ("up at 9:30 and gone at 10:40", [(340, 0), (640, nil)], true),
            ("remote, gone at 10:40", [(340, 2), (640, nil)], true),
            ("taken down at 11 AM", [(340, 0), (660, nil)], true),
            ("a late start in its place", [(340, 0), (430, 1)], false),
            ("a late start in its place, gone at noon", [(340, 0), (430, 1), (720, nil)], false),
            ("first posted at noon", [(720, 0)], true),
            ("first posted at noon and gone", [(720, 0), (840, nil)], false),
            ("posted the evening before, and gone at 10", [(-300, 0), (600, nil)], true),
            ("posted the evening before, and taken back", [(-300, 0), (-100, nil)], false),
            ("an early dismissal", [(680, 3)], false),
            ("nothing posted", [], false),
        ]
        for kind in kinds {
            for side in CallSide.allCases {
                let told = try afternoon(picked(side), file(kind.changes)).book
                XCTAssertEqual(end(told), (side == .closed) == kind.isClosed ? .won : .lost, "\(kind.what), \(side)")
                XCTAssertTrue(told.open.isEmpty, kind.what)
            }
        }
    }

    /// A Closed called wrong on a day with a late start has no button; one on a day with nothing posted has.
    func testALateStartInTheFileTakesTheButton() throws {
        for (changes, says) in [([(340, 0), (430, 1)], false), ([(340, 1), (640, nil)], false), ([(680, 3)], false), ([], true)] as [([Change], Bool)] {
            let (book, seen) = try afternoon(picked(), file(changes))
            XCTAssertEqual(end(book), .lost)
            XCTAssertEqual(callItModel(book, seen).result?.saysClosed != nil, says)
        }
    }

    /// A row that is up says so at once, at any hour and whatever is known of the day's file, as before.
    func testARowThatIsUpTellsTheDayAtOnce() throws {
        for (made, now) in [("2027-01-12T12:00:00Z", "2027-01-12T12:01:00Z"), ("2027-01-12T21:35:00Z", "2027-01-12T21:36:00Z")] {
            for word in [nil, DayWord.failed(isGivenUp: false), .absent] {
                let row = try closings(made, [(tuesday, 1, 0)])
                let seen = try input(now, row, nil, season: season(), days: words(word))
                XCTAssertEqual(end(try picked().seen(seen)), .won)
            }
        }
    }

    /// A closing seen the evening before and in no change of the day's file was struck out by hand: the day is untold.
    func testAClosingStruckOutByHand() throws {
        let night = try input("2027-01-12T03:20:00Z", closings("2027-01-12T03:15:00Z", [(tuesday, 1, 0)]), nil, season: season("2027-01-10"), days: DayWords())
        let book = try picked().seen(night)
        XCTAssertEqual(book.open.first?.posted, true)
        XCTAssertEqual(end(try afternoon(book, file([])).book), .returned)
        XCTAssertEqual(end(try afternoon(book, file([(-300, 0), (-100, nil)])).book), .lost, "and one the file has taken back is told")
    }

    /// Two schools on one day are told by one file, each by its own changes, and its day is asked for once.
    func testTwoSchoolsOnOneDay() throws {
        let both = try picked(.closed, school: 3, book: picked(.closed))
        XCTAssertEqual(both.open.count, 2)
        let waiting = try afternoon(both, nil)
        XCTAssertEqual(waiting.book.days(waiting.input), [LiveDay(tuesday)])
        let one = DayWord.file(try MadeDay.read(MadeDay.file(tuesday, made: "2027-01-12T21:35:00Z", [1: [(340, 0), (660, nil)], 3: [(340, 0), (500, nil)]])))
        let told = try afternoon(both, one).book
        XCTAssertEqual(told.past.map { "\($0.school) \($0.end)" }.sorted(), ["000000000002 won", "000000000004 lost"])
    }

    // Other clocks ----------------------------------------------------------------------------

    /// 3:30 PM is the school's own: in Los Angeles two hours after Chicago's, and an hour off on the wall of UTC
    /// after each change of the clocks.
    func testTheAfternoonOfTheSchoolsOwnClock() throws {
        let places: [(zone: String, day: String, evening: String, before: String, from: String)] = [
            ("America/Chicago", "2027-01-12", "2027-01-12T01:20:00Z", "2027-01-12T21:29:59Z", "2027-01-12T21:30:00Z"),
            ("America/Los_Angeles", "2027-01-12", "2027-01-12T03:20:00Z", "2027-01-12T23:29:59Z", "2027-01-12T23:30:00Z"),
            ("America/New_York", "2027-01-12", "2027-01-12T00:20:00Z", "2027-01-12T20:29:59Z", "2027-01-12T20:30:00Z"),
            // The Mondays after the clocks change, on both sides of it: 21:30 UTC in winter, 20:30 in summer.
            ("America/Chicago", "2026-11-02", "2026-11-02T01:20:00Z", "2026-11-02T21:29:59Z", "2026-11-02T21:30:00Z"),
            ("America/Chicago", "2027-03-15", "2027-03-15T00:20:00Z", "2027-03-15T20:29:59Z", "2027-03-15T20:30:00Z"),
        ]
        for place in places {
            let book = try picked(zone: place.zone, now: place.evening, day: place.day)
            let early = try input(place.before, closings(place.before), nil, season: season(), days: DayWords())
            XCTAssertEqual(book.seen(early).days(early), [], place.zone)
            let due = try input(place.from, closings(place.from), nil, season: season(), days: DayWords())
            XCTAssertEqual(book.seen(due).days(due), [LiveDay(place.day)], place.zone)
            // A file from a second before says nothing yet; one from then on does.
            for (made, isTold) in [(place.before, false), (place.from, true)] {
                let file = try MadeDay.read(MadeDay.file(place.day, made: made, [1: [(-240, 0), (570, nil)]]))
                let seen = try input(place.from, closings(place.from), nil, season: season(), days: words(.file(file), day: place.day))
                XCTAssertEqual(end(book.seen(seen)), isTold ? .won : nil, "\(place.zone) \(place.day)")
            }
        }
    }

    // What it waits for -----------------------------------------------------------------------

    /// The pick waits while the file is on its way or cannot be read or used, through 8:59 PM; from the closings file of
    /// 9 PM the old way takes over, once the quick reads are over; the host's word that there is no file, at once.
    func testHowLongItWaits() throws {
        let other = MadeDay.file(tuesday, made: "2027-01-12T21:35:00Z", [1: [(340, 0)]], edition: ["generated_on": "2026-12-01", "schools": 6, "districts": 2])
        var emptied = MadeDay.file(tuesday, made: "2027-01-12T21:35:00Z")
        emptied["content_sha256"] = NSNull()
        let early = MadeDay.file(tuesday, made: "2027-01-12T21:25:00Z", [1: [(340, 0)]])
        let unread: [(String, DayWord?, Bool)] = [
            ("on its way", nil, false), ("failed", .failed(isGivenUp: false), false), ("given up", .failed(isGivenUp: true), true),
            ("another directory's", .file(try MadeDay.read(other)), true), ("emptied", .file(try MadeDay.read(emptied)), true), ("made too early", .file(try MadeDay.read(early)), true),
        ]
        for (what, word, isOver) in unread {
            for made in ["2027-01-12T21:35:00Z", "2027-01-13T02:59:59Z"] {
                let (book, seen) = try afternoon(picked(), word, now: "2027-01-13T02:59:59Z", closings: made)
                XCTAssertNil(end(book), "\(what), \(made)")
                XCTAssertEqual(book.days(seen), [LiveDay(tuesday)], "and it is asked for")
            }
            let late = try afternoon(picked(), word, now: "2027-01-13T03:00:30Z", closings: "2027-01-13T03:00:00Z").book
            XCTAssertEqual(end(late), isOver ? .lost : nil, what)
        }
        XCTAssertEqual(end(try afternoon(picked(), .absent).book), .lost)
        XCTAssertEqual(end(try afternoon(picked(.open), .absent).book), .won)
    }

    /// Before 3:30 PM nothing is asked for, nor with a closings file of another directory, nor with no pick.
    func testWhatIsAskedFor() throws {
        let book = try picked()
        for (made, edition, isAsked) in [
            ("2027-01-12T21:29:59Z", MadeDay.edition, false), ("2027-01-12T21:30:00Z", MadeDay.edition, true), ("2027-01-14T12:00:00Z", MadeDay.edition, true),
            ("2027-01-12T21:35:00Z", ["generated_on": "2026-12-01", "schools": 6, "districts": 2], false),
        ] as [(String, [String: Any], Bool)] {
            // The phone's own clock, far ahead here, says nothing.
            let seen = try input("2027-01-14T12:01:00Z", closings(made, edition: edition), nil, season: season(), days: DayWords())
            XCTAssertEqual(book.days(seen), isAsked ? [LiveDay(tuesday)] : [], made)
            XCTAssertEqual(CallItBook().days(seen), [])
        }
        XCTAssertEqual(book.days(try input("2027-01-12T21:36:00Z", nil, nil, season: nil, days: DayWords())), [])
    }

    /// The app opened three days later: the day's file, by then final, tells what the season's count could not.
    func testAPickWhoseDayWentByUnseen() throws {
        let final = try file([(340, 0), (660, nil)], made: "2027-01-13T10:00:00Z", isFinal: true)
        func friday(_ word: DayWord?) throws -> CallItBook {
            // Two days more with no school of the four since: the count alone cannot say which.
            let seen = try input("2027-01-15T18:00:00Z", closings("2027-01-15T17:58:00Z"), nil, season: season("2027-01-14", noSchool: 4), days: words(word))
            return try picked().seen(seen)
        }
        XCTAssertEqual(end(try friday(final)), .won)
        XCTAssertNil(end(try friday(nil)))
        XCTAssertNil(end(try friday(.failed(isGivenUp: false))))
        XCTAssertEqual(end(try friday(.failed(isGivenUp: true))), .returned)
    }

    /// A season file emptied with an emergency stop, and the day's file with it: nothing is told from their silence.
    func testAnEmergencyStop() throws {
        var emptied = MadeDay.file(tuesday, made: "2027-01-12T21:35:00Z")
        emptied["content_sha256"] = NSNull()
        for made in ["2027-01-12T21:35:00Z", "2027-01-13T03:10:00Z"] {
            let seen = try input("2027-01-13T03:11:00Z", closings(made), nil, season: season(blank: true), days: words(.file(MadeDay.read(emptied))))
            XCTAssertNil(end(try picked().seen(seen)), made)
        }
    }

    // What is kept ----------------------------------------------------------------------------

    /// The text a phone kept before flakes were chosen, a pick waiting in it and one that the old way settled: it reads as it
    /// did, is written again with the 100 on each and nothing more, and the pick is told by its day's file. The settled one stays as it is.
    func testAGameKeptBefore() throws {
        let text = #"{"version":1,"flakes":800,"streak":0,"best":3,"year":{"from":2026,"told":1,"yours":0,"forecasts":0,"aside":0},"open":[{"school":"000000000002","day":"2027-01-12","closed":true,"percent":64,"zone":"America/Chicago","index":1,"directory":{"generatedOn":"2026-09-24","schools":6,"districts":2},"before":{"season":"2026-2027","since":"2026-10-27","through":"2027-01-10","noSchool":2},"eve":false,"posted":true}],"past":[{"school":"000000000002","day":"2027-01-11","closed":true,"percent":58,"right":false,"ended":3}]}"#
        let book = try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
        XCTAssertEqual(book.open.count, 1)
        func object(_ data: Data?) throws -> NSDictionary {
            return try XCTUnwrap(JSONSerialization.jsonObject(with: XCTUnwrap(data)) as? NSDictionary)
        }
        let written = text.replacingOccurrences(of: #""percent":64,"#, with: #""percent":64,"flakes":100,"#)
            .replacingOccurrences(of: #""percent":58,"#, with: #""percent":58,"flakes":100,"#)
        XCTAssertEqual(try object(book.stored()), try object(Data(written.utf8)), "nothing more is kept")
        let told = try afternoon(book, file([(-300, 0), (660, nil)])).book
        XCTAssertEqual(told.past.map { $0.end }, [.won, .lost])
        XCTAssertEqual(told.past.last, book.past.first, "a pick settled the old way stays as it is")
        XCTAssertEqual(told.flakes, 800 + 156)
    }

    // The screen ------------------------------------------------------------------------------

    /// While the first read is on its way the day's own question stays, with the words it has, and the next is not asked;
    /// a read that failed lets the next question come, and the pick waits as a row.
    func testNothingJumpsWhileTheFileIsOnItsWay() throws {
        let asking = try afternoon(picked(), nil)
        XCTAssertTrue(asking.book.isAsking(asking.input))
        let waits = callItModel(asking.book, asking.input)
        XCTAssertEqual(waits.question?.asks.drawnString, "Closed or open Tuesday?")
        XCTAssertEqual(waits.question?.fine?.spoken.drawnString, "Picks for Tuesday are locked. Still waiting for Tuesday’s closings.")
        XCTAssertEqual(waits.question?.tiles.map { $0.canTap }, [false, false])
        XCTAssertNil(waits.result)
        XCTAssertEqual(asking.book.picking(.open, in: asking.input), asking.book, "no next pick can be made")

        let failed = try afternoon(picked(), .failed(isGivenUp: false))
        let next = callItModel(failed.book, failed.input)
        XCTAssertEqual(next.question?.asks.drawnString, "Closed or open Wednesday?")
        XCTAssertEqual(next.question?.tiles.map { $0.canTap }, [true, true])
        XCTAssertEqual(callItRows(failed.book, "000000000002", shown: "2027-01-13").map { $0.end.drawnString }, ["Waiting"])
        XCTAssertNotNil(failed.book.picking(.open, in: failed.input).pick(for: "000000000002", day: "2027-01-13"))

        let told = try afternoon(picked(), file([(340, 0), (660, nil)]))
        let model = callItModel(told.book, told.input)
        XCTAssertEqual(model.result?.words.drawnString, "You got Tuesday right.")
        XCTAssertEqual(model.question?.asks.drawnString, "Closed or open Wednesday?")
        // The day after, nothing is said in the question's place for the moment the read takes.
        let later = try afternoon(picked(), nil, now: "2027-01-13T14:00:00Z", closings: "2027-01-13T13:59:00Z")
        let morning = callItModel(later.book, later.input)
        XCTAssertNil(morning.question)
        XCTAssertNil(morning.line)
        XCTAssertEqual(morning.rows.map { $0.end.drawnString }, ["Waiting"])
    }

    // The whole of it, live -------------------------------------------------------------------

    /// The app in front from 3:20 PM in Chicago on, over a made-up network, with the game told of the reads as the root
    /// view tells it.
    private final class Live {
        let world = LiveRunTests.World()
        var book: CallItBook
        /// When each pick was settled, on the world's clock.
        var settledAt: [Int64] = []

        init(_ book: CallItBook, both: Bool = false) {
            self.book = book
            if both {
                world.run = RootedRun()
            }
            world.zone = Data("America/Chicago".utf8)
            world.heard = { [weak self] _, _ in
                self?.see()
            }
        }

        var input: MySchoolInput? {
            let reads = CallItReads(
                closings: world.run.closings, predictions: world.run.predictions, season: world.run.season, record: world.run.record,
                settled: world.run.settled, chanceIsOver: world.run.chanceIsOver, days: world.run.dayWords
            )
            return reads.input(phoneZone: world.zone, now: world.moment.wall, closingsHeldMs: world.run.closingsHeld(at: world.moment))
        }

        func see() {
            guard let seen = input else {
                world.run.want([], at: world.moment)
                return
            }
            let next = book.seen(seen)
            settledAt += Array(repeating: world.now, count: next.past.count - book.past.count)
            book = next
            world.run.want(book.days(seen), at: world.moment)
        }

        /// The reads of the day's file, of both roots, as "name at".
        var asked: [String] {
            return world.asked.filter { $0.name.contains("day ") }.map { "\($0.name) \($0.at)" }
        }
    }

    private static let minute: Int64 = 60_000
    /// The first closings file made at 3:30 PM: read 11 minutes on, made a minute before.
    private static let due: Int64 = 11 * minute + 100

    private func live(_ book: CallItBook, _ day: LiveRunTests.Reply.Says, both: Bool = false) throws -> Live {
        let live = Live(book, both: both)
        let files = RunFiles()
        let world = live.world
        world.wallFrom = try XCTUnwrap(parseInstant("2027-01-12T21:20:00Z"))
        world.replies = [
            "closings": LiveRunTests.Reply(says: .fresh(closingsObject(""))),
            "predictions": LiveRunTests.Reply(says: .fresh(predictionsObject("", ["2027-01-12", "2027-01-13"]))),
            "season": LiveRunTests.Reply(says: .file(files.bytes(seasonObject("2027-01-11", noSchool: 2)))),
            "list": LiveRunTests.Reply(says: .file(files.list())),
            "index": LiveRunTests.Reply(says: .file(files.index())),
            "shard 000000000002": LiveRunTests.Reply(says: .file(files.shard())),
            "day 2027-01-12": LiveRunTests.Reply(says: day),
        ]
        world.run.show(try files.school("000000000002"))
        world.run.front(true)
        return live
    }

    private func gone(at minute: Int) -> LiveRunTests.Reply.Says {
        return .fresh(MadeDay.file(tuesday, made: "", [1: [(340, 0), (minute, nil)]]))
    }

    /// A closing taken down at 11 AM: the day's file is asked for with the first closings file of 3:30 PM, once, and the
    /// pick is won a moment after it.
    func testAClosingTakenDownInTheMorning() throws {
        let live = try self.live(picked(), gone(at: 660))
        live.world.run(until: CallItDayFileTests.due - 1)
        XCTAssertEqual(live.asked, [])
        XCTAssertNil(end(live.book))
        live.world.run(until: 180 * CallItDayFileTests.minute)
        XCTAssertEqual(live.asked, ["day 2027-01-12 660100"])
        XCTAssertEqual(live.settledAt, [660_200])
        XCTAssertEqual(end(live.book), .won)
        XCTAssertEqual(live.world.run.dayWords, DayWords(), "and nothing of the day is held")
    }

    /// With no pick no day's file is ever asked for, and the other reads are those of a phone that never played.
    func testNoReadWhileNothingWaits() throws {
        let idle = try live(CallItBook(), gone(at: 660))
        let played = try live(picked(), gone(at: 660))
        for one in [idle, played] {
            one.world.run(until: 120 * CallItDayFileTests.minute)
        }
        XCTAssertEqual(idle.asked, [])
        XCTAssertEqual(idle.world.asked.map { "\($0.name) \($0.at)" }, played.world.asked.filter { !$0.name.contains("day ") }.map { "\($0.name) \($0.at)" })
    }

    /// The host has no file: no school anywhere posted a thing. Its word is an answer, by either root.
    func testNoFileForTheDay() throws {
        for status in [404, 410] {
            let live = try self.live(picked(.open), .error(status))
            live.world.run(until: 60 * CallItDayFileTests.minute)
            XCTAssertEqual(live.asked, ["day 2027-01-12 660100"])
            XCTAssertEqual(end(live.book), .won)
        }
        // On a network that blocks the live host the second root says it.
        let blocked = try live(picked(.open), .blocked, both: true)
        blocked.world.second = ["day 2027-01-12": LiveRunTests.Reply(says: .error(404))]
        blocked.world.run(until: 60 * CallItDayFileTests.minute)
        XCTAssertEqual(blocked.asked, ["day 2027-01-12 660100", "second day 2027-01-12 660200"])
        XCTAssertEqual(end(blocked.book), .won)
        // An error of the host's own is no such word.
        let broken = try live(picked(.open), .error(503))
        broken.world.run(until: 60 * CallItDayFileTests.minute)
        XCTAssertNil(end(broken.book))
        XCTAssertGreaterThan(broken.asked.count, 6)
    }

    /// A network that blocks the live host by name: the second root brings the file.
    func testTheSecondRoot() throws {
        let live = try self.live(picked(), .page, both: true)
        live.world.second = ["day 2027-01-12": LiveRunTests.Reply(says: gone(at: 660))]
        live.world.run(until: 60 * CallItDayFileTests.minute)
        XCTAssertEqual(live.asked, ["day 2027-01-12 660100", "second day 2027-01-12 660200"])
        XCTAssertEqual(end(live.book), .won)
    }

    /// Reads that bring nothing: again 1, 2, 4, 8 and 16 s after, then every five minutes; the pick waits, and is told by
    /// the first that comes.
    func testReadsThatFail() throws {
        for says in [LiveRunTests.Reply.Says.nothing, .half, .page, .file(Data("{}".utf8)), .fresh(MadeDay.file("2027-01-11", made: ""))] {
            let live = try self.live(picked(), says)
            live.world.run(until: CallItDayFileTests.due + 900)
            XCTAssertTrue(live.book.isAsking(try XCTUnwrap(live.input)), "one lost at once: the next is a second later")
            live.world.run(until: CallItDayFileTests.due + 5 * CallItDayFileTests.minute)
            XCTAssertEqual(live.asked, [660_100, 661_200, 663_300, 667_400, 675_500, 691_600].map { "day 2027-01-12 \($0)" })
            XCTAssertEqual(live.world.run.dayWords.word(of: tuesday), .failed(isGivenUp: true))
            XCTAssertNil(end(live.book))
            XCTAssertEqual(callItModel(live.book, try XCTUnwrap(live.input)).question?.asks.drawnString, "Closed or open Wednesday?")
            live.world.run(until: 30 * CallItDayFileTests.minute)
            XCTAssertEqual(live.world.times("day 2027-01-12").suffix(3), [991_600, 1_291_600, 1_591_600])
            live.world.replies["day 2027-01-12"] = LiveRunTests.Reply(says: gone(at: 660))
            live.world.run(until: 60 * CallItDayFileTests.minute)
            XCTAssertEqual(end(live.book), .won)
            XCTAssertEqual(live.settledAt, [1_891_700])
        }
    }

    /// A host that cannot be read all evening: the pick waits until the closings file of 9 PM, and the old way tells it.
    func testTheOldWayAtNine() throws {
        let live = try self.live(picked(), .nothing)
        let nine = 340 * CallItDayFileTests.minute
        live.world.run(until: nine)
        XCTAssertNil(end(live.book))
        live.world.run(until: nine + 2 * CallItDayFileTests.minute)
        XCTAssertEqual(end(live.book), .lost)
        XCTAssertEqual(live.settledAt, [nine + CallItDayFileTests.minute + 100])
        XCTAssertLessThan(live.asked.count, 75, "and it was asked for no more than every five minutes")
    }

    /// A copy the host still serves from before 3:30 PM: asked for again five minutes later, with its tag.
    func testACopyFromBefore() throws {
        let live = try self.live(picked(), .file(RunFiles().bytes(MadeDay.file(tuesday, made: "2027-01-12T21:26:00Z", [1: [(340, 0), (660, nil)]]))))
        live.world.run(until: CallItDayFileTests.due + 400_000)
        XCTAssertEqual(live.asked, ["day 2027-01-12 660100", "day 2027-01-12 960100"])
        XCTAssertEqual(live.world.tagged.filter { $0.name.contains("day ") }.map { $0.at }, [960_100])
        XCTAssertNil(end(live.book))
        // The word that it has not changed says no more than the file did.
        live.world.replies["day 2027-01-12"] = LiveRunTests.Reply(says: .unchanged)
        live.world.run(until: CallItDayFileTests.due + 700_000)
        XCTAssertNil(end(live.book))
        live.world.replies["day 2027-01-12"] = LiveRunTests.Reply(says: gone(at: 660))
        live.world.run(until: CallItDayFileTests.due + 1_000_000)
        XCTAssertEqual(end(live.book), .won)
    }

    /// A host that never ends its answer is given up after 20 s, and a run of "too many" stretches the pace.
    func testAHostThatHangsOrRefuses() throws {
        let hangs = try live(picked(), .stalls)
        hangs.world.run(until: CallItDayFileTests.due + 60_000)
        XCTAssertEqual(hangs.world.times("day 2027-01-12").prefix(3), [660_100, 681_100, 703_100])
        XCTAssertEqual(hangs.world.run.dayWords.word(of: tuesday), .failed(isGivenUp: false))
        let refuses = try live(picked(), .tooMany)
        refuses.world.run(until: 120 * CallItDayFileTests.minute)
        XCTAssertEqual(refuses.world.times("day 2027-01-12"), [660_100, 1_260_100, 2_460_100, 4_260_100, 6_060_100])
        XCTAssertNil(end(refuses.book))
    }

    /// Put away during the read: none is made meanwhile, the one cut off is no try, and coming back asks at once.
    func testTheAppPutAway() throws {
        let live = try self.live(picked(), .nothing)
        live.world.replies["day 2027-01-12"] = LiveRunTests.Reply(after: 5_000, says: .nothing)
        live.world.run(until: CallItDayFileTests.due + 1_000)
        live.world.run.front(false)
        live.world.run(until: CallItDayFileTests.due + 600_000)
        XCTAssertEqual(live.asked, ["day 2027-01-12 660100"])
        XCTAssertNil(live.world.run.dayWords.word(of: tuesday))
        live.world.replies["day 2027-01-12"] = LiveRunTests.Reply(says: gone(at: 660))
        live.world.run.front(true)
        live.world.run(until: CallItDayFileTests.due + 601_000)
        XCTAssertEqual(live.asked, ["day 2027-01-12 660100", "day 2027-01-12 1260100"])
        XCTAssertEqual(end(live.book), .won)
    }

    /// Back on a network, what failed is asked for at once.
    func testBackOnline() throws {
        let live = try self.live(picked(), .nothing)
        live.world.run(until: CallItDayFileTests.due + 100_000)
        live.world.run.online(false)
        live.world.replies["day 2027-01-12"] = LiveRunTests.Reply(says: gone(at: 660))
        live.world.run.online(true)
        live.world.run(until: CallItDayFileTests.due + 101_000)
        XCTAssertEqual(live.asked.last, "day 2027-01-12 760100")
        XCTAssertEqual(end(live.book), .won)
    }

    /// A day no longer waited for: its read is stopped, and nothing of it is left.
    func testADayNoLongerWaitedFor() throws {
        let live = try self.live(picked(), .never)
        live.world.run(until: CallItDayFileTests.due + 1_000)
        XCTAssertEqual(live.asked.count, 1)
        live.book = CallItBook()
        live.see()
        live.world.run(until: CallItDayFileTests.due + 300_000)
        XCTAssertEqual(live.world.stopped.map { $0.name }, ["day 2027-01-12"])
        XCTAssertEqual(live.asked.count, 1)
        XCTAssertEqual(live.world.run.dayWords, DayWords())
    }
}
