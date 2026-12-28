import Foundation
import XCTest
@testable import SnowlightCore

/// The Call it tab as VoiceOver reads it, and as a person sees it.
enum Heard {
    /// From the result down to the last row, an element a line, in the page's order (CallIt/CallItPage.swift): a tile
    /// and a row are one element each, their words joined; the picked tile has the selected trait, and one that can be
    /// tapped is a button; so are the buttons of the question to the person, of the result and of the flakes, each amount,
    /// and "Send to a friend". What the "?" opens is left out.
    static func page(_ model: CallItModel, file: StaticString = #filePath, line: UInt = #line) -> [String] {
        func button(_ text: ShownText) -> String {
            return text.drawnString + ", button"
        }
        func bare(_ text: ShownText?) -> String? {
            return text.map { String($0.drawnString.dropLast()) }
        }
        var all: [String] = []
        if let asked = model.asks {
            all += [asked.words.spoken.drawnString, button(asked.yes), button(asked.no)]
        }
        if let result = model.result {
            all.append(result.words.drawnString)
            all += [result.next?.drawnString].compactMap { $0 }
            all += [result.saysClosed.map(button), result.usedClosed.map { $0.drawnString + ", dimmed, button" }, result.send.map { button($0.button) }].compactMap { $0 }
        }
        if let question = model.question {
            all.append(question.asks.drawnString)
            all += question.unshown.map { [plain($0, file: file, line: line)] } ?? []
            all += question.tiles.map { tile in
                let traits = [tile.isPicked ? "selected" : nil, tile.canTap ? "button" : nil]
                return ([tile.word.drawnString, bare(tile.spoken)] + traits).compactMap { $0 }.joined(separator: ", ")
            }
            if let card = question.card {
                all += card.amounts.map { $0.spoken.drawnString + ($0.flakes == card.put?.flakes ? ", selected, button" : ", button") }
                all += card.put.map { [$0.button.spoken.drawnString + ", button"] } ?? []
                all += card.stake.map { [$0.words, $0.move?.spoken ?? $0.wins].compactMap { $0?.drawnString } } ?? []
                all += card.sale.map { [button($0.button)] } ?? []
            }
            all += question.fine.map { [plain($0.spoken, file: file, line: line)] } ?? []
            all += question.send.map { [button($0.button)] } ?? []
        }
        all += rest(model, file: file, line: line).map { [$0] } ?? []
        all += rows(model.rows)
        return all
    }

    /// Where no pick can be made: "No pick tonight. Come back Sunday."
    static func rest(_ model: CallItModel, file: StaticString = #filePath, line: UInt = #line) -> String? {
        let words = [model.noPick?.spoken, model.line?.spoken].compactMap { $0 }
        return words.isEmpty ? nil : plain(CallItLines.sentences(words), file: file, line: line)
    }

    /// The rows: "Wed, Jan 13, Picked Closed, You got 156 back, 56 more than you put in.".
    static func rows(_ rows: [CallItModel.Row]) -> [String] {
        return rows.map { $0.spoken.drawnString.dropLast().replacingOccurrences(of: ". ", with: ", ") }
    }

    /// What a person sees of it, from the same place down, but for the callout, the rows and what a tap on the card opens.
    static func seen(_ model: CallItModel) -> [String] {
        var all: [ShownText?] = [model.asks?.words.shown, model.asks?.yes, model.asks?.no, model.result?.title, model.result?.change]
        if let question = model.question {
            all.append(question.asks)
            all += question.tiles.flatMap { [$0.word, $0.number.map { ShownText($0.drawnString + "%") }] }
            all += question.card?.amounts.map { $0.number } ?? []
            all += [question.card?.put?.button.shown, question.card?.stake?.words, question.card?.stake?.move?.shown, question.card?.stake?.wins, question.card?.sale?.button]
            all.append(question.fine?.shown)
        }
        all += [model.noPick?.shown, model.line?.shown, model.listTitle, model.record]
        return all.compactMap { $0?.drawnString.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ") }
    }

    /// The characters of a text, a no-break space as a space, and held to its form: whole sentences, none said
    /// twice, one space between them, the typed apostrophe.
    static func plain(_ text: ShownText, file: StaticString = #filePath, line: UInt = #line) -> String {
        let words = text.drawnString.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ")
        let sentences = words.dropLast().components(separatedBy: ". ")
        XCTAssertEqual(words.last, ".", words, file: file, line: line)
        XCTAssertEqual(Set(sentences).count, sentences.count, "said twice: \(words)", file: file, line: line)
        for sentence in sentences {
            XCTAssertEqual(sentence.first?.isUppercase, true, words, file: file, line: line)
        }
        XCTAssertFalse(words.contains("  ") || words.contains("'") || words.contains(".."), words, file: file, line: line)
        return words
    }
}

/// What the Call it tab says from the tap until the answer, on a fake clock and made-up files: the fine print
/// under the tiles while picks are open, once they have closed and once the day could have settled; the line
/// for a person who made no pick; and the row of a pick that waits. Each table is one evening and the day after
/// it, looked at as the app looks: what the files tell is settled first, then the screen is made. The picks here
/// have no flakes on them; one that has is told of in CallItFlakesWordsTests.
///
/// January 2027: the 11th is a Monday, the 18th one of the Mondays many schools take off.
final class CallItWaitTests: XCTestCase {
    private let directory = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)
    private let minute: Int64 = 60_000

    /// A school's clock and its reader's.
    private struct Place {
        var zone = "America/New_York"
        var viewer = "America/New_York"
    }

    private func json(_ value: Any) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(JSONSerialization.data(withJSONObject: value)))
    }

    private func stamp(_ directory: DirectoryStamp) -> [String: Any] {
        return ["generated_on": directory.generatedOn, "schools": directory.schools, "districts": directory.districts]
    }

    private func moment(_ day: String, _ hour: Int64, _ minutes: Int64 = 0, _ zone: String = "America/New_York") throws -> Int64 {
        return try XCTUnwrap(atWall(day, hour * 60 + minutes, zone))
    }

    /// A closings file with a closed row for each of these days.
    private func closings(_ made: Int64, closed: [String] = [], directory: DirectoryStamp? = nil) throws -> ClosingsFile {
        let days: [[String: Any]] = closed.map { day in
            return ["day": day, "gaps": [1], "statuses": [0], "announced": [NSNull()], "reasons": [NSNull()], "shifts": [], "clocks": []]
        }
        let file: [String: Any] = [
            "schema_version": 1, "generated_at": LiveRunTests.World.instant(made), "directory": stamp(directory ?? self.directory), "days": days,
        ]
        return try XCTUnwrap(parseClosings(json(file)), "the closings file does not read")
    }

    /// The chance file made at a moment, as the pipeline makes it: today and tomorrow in Los Angeles' time, with
    /// this chance on each school day of the calendar.
    private func predictions(_ made: Int64, _ chance: Double, zone: String) throws -> PredictionsFile {
        let first = try XCTUnwrap(localDay(made, "America/Los_Angeles"))
        let days = [first, try XCTUnwrap(siteNextDay(first))]
        let entries: [[String: Any]] = days.map { day in
            return isSchoolDay(day) ? ["state": "forecast", "p_no_school": chance, "p_delay": 0.0, "reasons": [0]] : ["state": "no_threat"]
        }
        let entry: [String: Any] = ["district": 0, "time_zone": zone, "neighbors": [], "days": entries]
        let file: [String: Any] = [
            "schema_version": 1, "generated_at": LiveRunTests.World.instant(made), "directory": stamp(directory), "days": days, "districts": [entry],
        ]
        return try XCTUnwrap(parsePredictions(json(file)), "the chance file does not read")
    }

    /// The season file through a day, with two closed days of the school's in it.
    private func season(_ through: String) throws -> SeasonFile {
        let file: [String: Any] = [
            "schema_version": 1, "season": "2026-2027", "since": "2026-10-27", "through": through, "directory": stamp(directory),
            "content_sha256": String(repeating: "5", count: 64), "gaps": [1], "closed": [2], "delayed": [0], "remote": [0], "early_dismissal": [0],
        ]
        return try XCTUnwrap(parseSeason(json(file)), "the season file does not read")
    }

    private func input(_ place: Place, _ closings: ClosingsFile?, _ predictions: PredictionsFile?, _ season: SeasonFile?, now: Int64) throws -> MySchoolInput {
        let row: [Any] = [
            "000000000002", "Synthetic School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(),
            NSNull(), [Any](),
        ]
        let school = try XCTUnwrap(recordOf(json(row), index: 1, directory: directory, shown: "Synthetic Middle School B", districtShown: "Synthetic District One"))
        return MySchoolInput(
            closings: closings, predictions: predictions, season: season, school: 1, record: school, schoolZone: toldSchoolZone(predictions, record: school),
            viewerZone: place.viewer, now: now
        )
    }

    /// The screen's input at a moment, on files made then or `files` minutes sooner, at this chance.
    private func look(_ place: Place, _ now: Int64, _ chance: Double, files: Int64 = 0, closed: [String] = []) throws -> MySchoolInput {
        let made = now - files * minute
        let through = try XCTUnwrap(localDay(made - dayMs, place.zone))
        return try input(place, closings(made, closed: closed), predictions(made, chance, zone: place.zone), season(through), now: now)
    }

    /// The same files at a later moment.
    private func at(_ now: Int64, _ input: MySchoolInput) -> MySchoolInput {
        var moved = MySchoolInput(
            closings: input.closings, predictions: input.predictions, season: input.season, school: input.school, record: input.record,
            schoolZone: input.schoolZone, viewerZone: input.viewerZone, now: now
        )
        moved.reads = input.reads
        return moved
    }

    /// Monday's pick for Tuesday, made at 3:30 PM at 64%.
    private func picked(_ side: CallSide = .closed, _ place: Place = Place()) throws -> CallItBook {
        return CallItBook().picking(side, in: try look(place, moment("2027-01-11", 15, 30, place.zone), 0.64))
    }

    /// The fine print or the line, whichever stands there.
    private func said(_ book: CallItBook, _ input: MySchoolInput, file: StaticString = #filePath, line: UInt = #line) -> String {
        let model = callItModel(book.seen(input), input)
        return (model.question?.fine?.spoken ?? model.question?.unshown).map { Heard.plain($0, file: file, line: line) } ?? Heard.rest(model, file: file, line: line) ?? "nothing"
    }

    // A pick's whole life ------------------------------------------------------------------------

    /// Closed picked for Tuesday at 64% on Monday at 3:30 PM, word for word as VoiceOver reads it until Tuesday's
    /// answer: the chance moves to 81%, picks close at 9 PM, the day comes, the phone has no new file at 3:30 PM,
    /// and one made at 3:35 PM tells.
    func testAPickFromTheTapToTheAnswer() throws {
        let place = Place()
        let first = try look(place, moment("2027-01-11", 15, 30), 0.64)
        XCTAssertEqual(Heard.page(callItModel(CallItBook(), first)), [
            "Closed or open Tuesday?", "Closed, 64% chance of no school, button", "Open, 36%, button",
            "Picks close at 9 PM.",
        ])
        var book = CallItBook().picking(.closed, in: first)
        XCTAssertEqual(Heard.page(callItModel(book, first)), [
            "Closed or open Tuesday?", "Closed, 64% chance of no school, selected, button", "Open, 36%, button",
            "50 flakes, button", "100 flakes, button", "250 flakes, button",
            "Picks close at 9 PM. You’ll know by Tuesday afternoon.",
            "Send to a friend, button",
        ])

        let moved = [
            "Closed or open Tuesday?", "Closed, 81% chance of no school, selected, button", "Open, 19%, button",
            "Picks close at 9 PM. You’ll know by Tuesday afternoon.",
            "Send to a friend, button",
        ]
        let closed = [
            "Closed or open Tuesday?", "Closed, 81% chance of no school, selected", "Open, 19%",
            "Picks for Tuesday are locked. You’ll know by Tuesday afternoon.", "Send to a friend, button",
        ]
        // From 7:30 AM the site's chance is Wednesday's: the percents go, and with it the button, whose text says it.
        let day = ["Closed or open Tuesday?", "Closed, selected", "Open", closed[3]]
        let untold = day.dropLast() + ["Picks for Tuesday are locked. Still waiting for Tuesday’s closings."]
        let nine = try moment("2027-01-11", 21)
        let half = try moment("2027-01-12", 15, 30)
        let steps: [(String, MySchoolInput, [String])] = [
            ("7 PM", try look(place, moment("2027-01-11", 19), 0.81), moved),
            ("8:59 PM", try look(place, nine - 1, 0.81, files: 5), moved),
            ("9:00 PM", try look(place, nine, 0.81, files: 5), closed),
            ("9:05 PM", try look(place, moment("2027-01-11", 21, 5), 0.81), closed),
            ("Tuesday, 6 AM", try look(place, moment("2027-01-12", 6), 0.81), closed),
            ("10 AM", try look(place, moment("2027-01-12", 10), 0.3), day),
            ("3:29 PM", try look(place, half - 1, 0.3, files: 5), day),
            ("3:30 PM, files of 3:25", try look(place, half, 0.3, files: 5), Array(untold)),
            ("3:34 PM, the same", try look(place, half + 4 * minute, 0.3, files: 9), Array(untold)),
            ("4 PM, no new file since 1 PM", try look(place, half + 30 * minute, 0.3, files: 180), Array(untold)),
            ("11:59 PM, the same", try look(place, moment("2027-01-13", 0) - 1, 0.3, files: 659), Array(untold)),
        ]
        for (name, input, words) in steps {
            book = book.seen(input)
            XCTAssertEqual(Heard.page(callItModel(book, input)), words, name)
        }
        // A closings file made since 3:30 PM brings Wednesday's question. Where it can't tell Tuesday, with no season's
        // count beside it, Tuesday's pick is a row; and it is one with no file at all, once its day is over.
        let wednesday = [
            "Closed or open Wednesday?", "Closed, 30% chance of no school, button", "Open, 70%, button",
            "Picks close at 9 PM.",
        ]
        let next = try input(place, closings(half), predictions(half, 0.3, zone: place.zone), nil, now: half)
        XCTAssertEqual(Heard.page(callItModel(book.seen(next), next)), wednesday)
        XCTAssertEqual(Heard.rows(callItRows(book.seen(next), "000000000002", shown: "2027-01-13")), ["Tue, Jan 12, Picked Closed, Waiting"])
        let over = try input(place, nil, nil, nil, now: moment("2027-01-13", 0))
        XCTAssertEqual(Heard.page(callItModel(book.seen(over), over)), ["Can’t get the closings. Still trying.", "Tue, Jan 12, Picked Closed, Waiting"])
        // The answer.
        let told = try look(place, moment("2027-01-12", 15, 35), 0.3)
        XCTAssertEqual(
            Heard.page(callItModel(book.seen(told), told)),
            ["No closing was up for Tuesday when we checked, so Open wins.", "My school was closed, button", "Send to a friend, button"] + wednesday
        )
        XCTAssertEqual(Heard.rows(callItRows(book.seen(told), "000000000002", shown: "2027-01-13")), ["Tue, Jan 12, Picked Closed, Wrong"])
        let sooner = try look(place, moment("2027-01-12", 5, 30), 0.81, closed: ["2027-01-12"])
        XCTAssertEqual(Heard.page(callItModel(book.seen(sooner), sooner)).first, "You got Tuesday right.", "a closing settles sooner")
    }

    /// From 7:30 AM My School's percent is Wednesday's, while Tuesday's pick is still asked about: over the game's page
    /// the callout then names the school alone. My School itself says of its day that nothing is posted, until 3:30 PM,
    /// and only by a file known to be new.
    func testTheMorningOfTheDay() throws {
        let place = Place()
        let book = try picked()
        func page(_ hour: Int64, _ minutes: Int64 = 0, files: Int64 = 0, closed: [String] = [], held: Int64 = 0) throws -> (game: CallItModel, school: MySchoolModel) {
            let input = try look(place, moment("2027-01-12", hour, minutes), 0.3, files: files, closed: closed)
                .reading(LiveReads(settled: true, online: true, closingsHeldMs: held * minute))
            return (callItModel(book.seen(input), input), mySchoolModel(input))
        }
        let early = try page(7, 29)
        // Call it's tag is My School's without the person's own picture.
        var tag = early.school.callout
        tag?.school = nil
        XCTAssertEqual(early.game.callout, tag, "Tuesday's percent, Tuesday's question")
        XCTAssertNotNil(early.game.callout?.chip)
        XCTAssertNil(early.school.unposted, "Tuesday's chance leads")
        for (hour, minutes) in [(7, 30), (10, 0), (15, 29)] as [(Int64, Int64)] {
            let shown = try page(hour, minutes)
            XCTAssertEqual(shown.school.chance?.day, "2027-01-13")
            XCTAssertNotNil(shown.school.callout?.chip)
            XCTAssertEqual(shown.game.question?.asks.drawnString, "Closed or open Tuesday?")
            XCTAssertNil(shown.game.callout?.chip, "\(hour):\(minutes)")
            XCTAssertEqual(shown.game.callout?.form, .unlit)
            XCTAssertEqual(shown.game.callout?.name, shown.school.callout?.name)
            XCTAssertEqual(shown.school.unposted?.drawnString, "Nothing posted today", "\(hour):\(minutes)")
            XCTAssertTrue(shown.school.bands.isEmpty)
        }
        // With no question the callout is My School's own.
        let none = try look(place, moment("2027-01-12", 10), 0.3)
        XCTAssertNotNil(callItModel(CallItBook(), none).callout?.chip)
        // Nothing is said of the day in the evening, by an old file, or by one held too long; and not where a row is.
        XCTAssertNil(try page(15, 30).school.unposted)
        XCTAssertNil(try page(10, files: 21).school.unposted)
        XCTAssertNil(try page(10, held: 21).school.unposted)
        XCTAssertNil(try page(10, closed: ["2027-01-12"]).school.unposted)
        // The page is made again when the line has to go.
        XCTAssertEqual(try page(15, 29).school.nextChange, try moment("2027-01-12", 15, 30))
        // Sunday: no school day to say it of.
        let sunday = try look(place, moment("2027-01-10", 10), 0.3).reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))
        XCTAssertNil(mySchoolModel(sunday).unposted)
        XCTAssertEqual(mySchoolModel(sunday).lead, .chance)
    }

    /// The same days with no pick made. For the three hours from 9 PM to midnight the line says what has closed.
    func testAnEveningWithoutAPick() throws {
        let place = Place()
        let closed = "Picks for Tuesday are locked. Come back Tuesday."
        let nine = try moment("2027-01-11", 21)
        let midnight = try moment("2027-01-12", 0)
        for (name, input, words) in [
            ("Monday, 3:29 PM", try look(place, moment("2027-01-11", 15, 30) - 1, 0.64), "No pick yet. Come back later today."),
            ("9:00 PM", try look(place, nine, 0.81, files: 5), closed),
            ("9:05 PM", try look(place, moment("2027-01-11", 21, 5), 0.81), closed),
            ("11:59 PM", try look(place, midnight - 1, 0.81, files: 5), closed),
            ("Tuesday, midnight", try look(place, midnight, 0.81, files: 5), "No pick yet. Come back later today."),
            ("6 AM", try look(place, moment("2027-01-12", 6), 0.81), "No pick yet. Come back later today."),
        ] {
            XCTAssertEqual(Heard.page(callItModel(CallItBook(), input)), [words], name)
        }
        for (hour, minutes) in [(19, 0), (20, 59)] as [(Int64, Int64)] {
            let open = try look(place, moment("2027-01-11", hour, minutes), 0.81)
            XCTAssertEqual(
                said(CallItBook(), open),
                "Picks close at 9 PM."
            )
        }
        // A phone whose clock is slow: a file's own stamp says that 9 PM is past.
        let slow = try input(
            place, closings(nine + minute), predictions(nine - 10 * minute, 0.64, zone: place.zone), season("2027-01-10"), now: nine - 10 * minute
        )
        XCTAssertEqual(said(CallItBook(), slow), closed)
        XCTAssertEqual(said(try picked(), slow), "Picks for Tuesday are locked. You’ll know by Tuesday afternoon.")
    }

    /// The evening is the school's; the hours and what is today the reader's. Two zones west 3:30 PM at the school
    /// is their Tuesday afternoon too. Far east of it their own Tuesday afternoon is over by then, or not even the
    /// day is the same: the sentence says whose afternoon it is.
    func testAReaderOnAnotherClock() throws {
        let know = "You’ll know by Tuesday afternoon."
        let there = "You’ll know by Tuesday afternoon at the school."
        let readers: [(zone: String, viewer: String, closes: String, know: String, next: String, after: String)] = [
            ("America/New_York", "America/Denver", "7 PM", know, "on Tuesday.", "on Tuesday."),
            ("America/New_York", "Pacific/Honolulu", "4 PM", know, "on Tuesday.", "on Tuesday."),
            ("America/Los_Angeles", "America/Chicago", "11 PM", know, "on Tuesday.", "later today."),
            ("America/Los_Angeles", "America/New_York", "12 AM", there, "later today.", "later today."),
            ("America/New_York", "Europe/London", "2 AM", there, "later today.", "later today."),
            ("America/New_York", "Asia/Tokyo", "11 AM", there, "on Wednesday.", "on Wednesday."),
            ("Pacific/Honolulu", "America/New_York", "2 AM", there, "later today.", "later today."),
            ("Pacific/Guam", "America/New_York", "6 AM", know, "on Tuesday.", "on Tuesday."),
        ]
        for reader in readers {
            let place = Place(zone: reader.zone, viewer: reader.viewer)
            let here = "\(reader.zone) in \(reader.viewer)"
            func when(_ day: String, _ hour: Int64, _ minutes: Int64 = 0) throws -> Int64 {
                return try moment(day, hour, minutes, reader.zone)
            }
            // At 8 PM: a pick can be made then in Guam too, whose Tuesday no chance file holds at 3:30 PM.
            let book = CallItBook().picking(.closed, in: try look(place, when("2027-01-11", 20), 0.64))
            XCTAssertEqual(book.open.count, 1, here)
            XCTAssertEqual(
                said(book, try look(place, when("2027-01-11", 20, 30), 0.81)),
                "Picks close at \(reader.closes). \(reader.know)",
                here
            )
            for (day, hour, minutes) in [("2027-01-11", 21, 0), ("2027-01-12", 6, 0), ("2027-01-12", 15, 29)] as [(String, Int64, Int64)] {
                let input = try look(place, when(day, hour, minutes), 0.81)
                XCTAssertEqual(said(book, input), "Picks for Tuesday are locked. \(reader.know)", "\(here), \(day) \(hour)")
            }
            let old = try look(place, when("2027-01-12", 15, 30), 0.81, files: 150)
            XCTAssertEqual(said(book, old), "Picks for Tuesday are locked. Still waiting for Tuesday’s closings.", here)
            let told = try look(place, when("2027-01-12", 15, 35), 0.81)
            XCTAssertEqual(book.seen(told).past.first?.end, .lost, here)
            // With no pick made.
            let nine = try look(place, when("2027-01-11", 21), 0.81)
            XCTAssertEqual(said(CallItBook(), nine), "Picks for Tuesday are locked. Come back \(reader.next.replacingOccurrences(of: "on ", with: ""))", here)
            let midnight = try look(place, when("2027-01-12", 0), 0.81)
            XCTAssertEqual(said(CallItBook(), midnight), (reader.after.hasPrefix("on ") ? "No pick tonight. Come back " : "No pick yet. Come back ") + reader.after.replacingOccurrences(of: "on ", with: ""), here)
        }
        // A phone set to a zone the app has no clock for is told the school's own.
        var nowhere = try look(Place(), moment("2027-01-11", 21), 0.64)
        nowhere = MySchoolInput(
            closings: nowhere.closings, predictions: nowhere.predictions, season: nowhere.season, school: 1, record: nowhere.record,
            schoolZone: nowhere.schoolZone, viewerZone: nil, now: nowhere.now
        )
        XCTAssertEqual(said(try picked(), nowhere), "Picks for Tuesday are locked. You’ll know by Tuesday afternoon.")
    }

    /// Friday's pick, before the weekend and the Monday many schools take off: no question takes its place on
    /// Friday, so it says that it waits until the day is over, and then is a row. And with no pick: the days that
    /// were asked about are the ones said to be closed, and no other evening has the sentence.
    func testAFridaysPickAndADayOff() throws {
        let place = Place()
        let thursday = try look(place, moment("2027-01-14", 20), 0.4)
        let book = CallItBook().picking(.open, in: thursday)
        XCTAssertEqual(said(book, thursday).hasSuffix("Picks close at 9 PM. You’ll know by Friday afternoon."), true)
        let closed = "Picks for Friday are locked. You’ll know by Friday afternoon."
        let untold = "Picks for Friday are locked. Still waiting for Friday’s closings."
        for (name, input, words) in [
            ("Thursday, 9 PM", try look(place, moment("2027-01-14", 21), 0.4), closed),
            ("Friday, 3:29 PM", try look(place, moment("2027-01-15", 15, 29), 0.4), closed),
            ("3:30 PM, a closings file of 3:25", try look(place, moment("2027-01-15", 15, 30), 0.4, files: 5), untold),
        ] {
            XCTAssertEqual(said(book, input), words, name)
        }
        // How Friday went stands there then, and when to come back is a tap on it away.
        let friday = try look(place, moment("2027-01-15", 15, 35), 0.4)
        XCTAssertEqual(callItModel(book.seen(friday), friday).result?.next?.drawnString, "Come back Monday")
        let saturday = try look(place, moment("2027-01-16", 0), 0.4, files: 515)
        XCTAssertEqual(Heard.page(callItModel(book.seen(saturday), saturday)), [
            "No pick yet. Come back the night before school.", "Fri, Jan 15, Picked Open, Waiting",
        ])
        let told = try look(place, moment("2027-01-15", 15, 35), 0.4)
        XCTAssertEqual(Heard.page(callItModel(book.seen(told), told)), [
            "No closing was up for Friday when we checked, so Open wins.", "Come back Monday", "Send to a friend, button", "Fri, Jan 15, Picked Open, Right",
        ])

        for (day, words) in [
            ("2027-01-14", "Picks for Friday are locked. Come back Monday."),
            // Saturday, and then the third Monday of January: no pick was asked for.
            ("2027-01-15", "No pick tonight. Come back Monday."), ("2027-01-16", "No pick tonight. Come back Monday."),
            ("2027-01-17", "No pick tonight. Come back Monday."),
            ("2027-01-18", "Picks for Tuesday are locked. Come back Tuesday."),
            // The winter break: December 18 is the first of the days many schools take off.
            ("2026-12-16", "Picks for Thursday are locked. Come back Sunday, Jan 3."),
            ("2026-12-17", "No pick tonight. Come back Sunday, Jan 3."), ("2027-01-02", "No pick tonight. Come back Sunday, Jan 3."),
            ("2027-01-03", "Picks for Monday are locked. Come back Monday, Jan 4."),
        ] {
            let input = try look(place, moment(day, 21, 5), 0.4)
            XCTAssertEqual(said(CallItBook(), input), words, day)
        }
        // A day already posted could not be picked: what stands on the map says why.
        let posted = try look(place, moment("2027-01-11", 21, 5), 0.4, closed: ["2027-01-12"])
        XCTAssertEqual(said(CallItBook(), posted), "No pick tonight. Come back Tuesday.")
    }

    // Send to a friend -------------------------------------------------------------------------------

    /// What a pick hands to the share sheet, from the tap until the day itself: the side, the weekday and the
    /// chance over the tiles then, not the one it was picked at.
    func testAPickSentToAFriend() throws {
        let place = Place()
        let monday = try look(place, moment("2027-01-11", 19), 0.64)
        XCTAssertNil(callItModel(CallItBook(), monday).question?.send, "no pick, no button")
        for side in CallSide.allCases {
            let word = side == CallSide.closed ? "Closed" : "Open"
            let book = CallItBook().picking(side, in: monday)
            for (name, input, chance) in [
                ("at the tap", monday, "64%"),
                ("8 PM, the chance moved", try look(place, moment("2027-01-11", 20), 0.81), "81%"),
                ("9:05 PM, picks closed", try look(place, moment("2027-01-11", 21, 5), 0.812), "81%"),
                ("Tuesday, 6 AM", try look(place, moment("2027-01-12", 6), 0.7), "70%"),
            ] {
                let send = try XCTUnwrap(callItModel(book.seen(input), input).question?.send, name)
                XCTAssertEqual(send.button.drawnString, "Send to a friend")
                XCTAssertEqual(
                    send.text.drawnString, "I called \(word) for Tuesday. Snowlight says \(chance) chance of no school. What do you call?", name
                )
            }
        }
        // Friday, from Thursday evening.
        let thursday = try look(place, moment("2027-01-14", 20), 0.4)
        XCTAssertEqual(
            callItModel(CallItBook().picking(.open, in: thursday), thursday).question?.send?.text.drawnString,
            "I called Open for Friday. Snowlight says 40% chance of no school. What do you call?"
        )
    }

    /// Where the site gives no chance for the pick's day the text would say one that nobody says: the pick waits
    /// on the screen, without the button.
    func testAPickIsNotSentWithoutTheSitesChance() throws {
        let place = Place()
        let book = try picked()
        let eight = try moment("2027-01-11", 20)
        for (name, input) in [
            ("a closing is posted", try look(place, eight, 0.64, closed: ["2027-01-12"])),
            ("no file for four hours", try look(place, eight, 0.64, files: 240)),
            ("no file at all", try input(place, nil, nil, nil, now: eight)),
            ("10 AM of the day", try look(place, moment("2027-01-12", 10), 0.3)),
        ] {
            let question = try XCTUnwrap(callItModel(book, input).question, name)
            XCTAssertEqual(question.tiles[0].number == nil, question.send == nil, name)
            XCTAssertNil(question.send, name)
        }
    }

    /// How a pick went, as its card hands it over: right with the streak from two in a row on, wrong with how the
    /// day was, and nothing for one that does not count. The percent is the side's own.
    func testAResultSentToAFriend() throws {
        func sent(_ side: CallSide, _ percent: Int, right: Bool?, streak: Int) throws -> String? {
            let end = right.map { ",\"right\":\($0)" } ?? ""
            let kept = "{\"version\":1,\"flakes\":1000,\"streak\":\(streak),\"open\":[],\"past\":[{\"school\":\"000000000002\","
                + "\"day\":\"2027-01-12\",\"closed\":\(side == CallSide.closed),\"percent\":\(percent)\(end)}]}"
            let book = try XCTUnwrap(CallItBook.decode(Data(kept.utf8)))
            let result = try XCTUnwrap(callItModel(book, look(Place(), moment("2027-01-12", 19), 0.3)).result)
            XCTAssertEqual(result.send?.button.drawnString, right == nil ? nil : "Send to a friend")
            return result.send?.text.drawnString
        }
        XCTAssertEqual(try sent(.closed, 64, right: true, streak: 3), "I called Closed for Tuesday at 64% and got it right. Streak 3.")
        XCTAssertEqual(try sent(.closed, 64, right: true, streak: 2), "I called Closed for Tuesday at 64% and got it right. Streak 2.")
        XCTAssertEqual(try sent(.closed, 64, right: true, streak: 1), "I called Closed for Tuesday at 64% and got it right.")
        // A wrong pick at another school since then has ended the streak.
        XCTAssertEqual(try sent(.closed, 64, right: true, streak: 0), "I called Closed for Tuesday at 64% and got it right.")
        XCTAssertEqual(try sent(.open, 64, right: true, streak: 3), "I called Open for Tuesday at 36% and got it right. Streak 3.")
        XCTAssertEqual(try sent(.closed, 64, right: false, streak: 0), "I called Closed for Tuesday at 64%. It was open.")
        XCTAssertEqual(try sent(.open, 64, right: false, streak: 0), "I called Open for Tuesday at 36%. There was no school.")
        XCTAssertEqual(try sent(.closed, 7, right: false, streak: 4), "I called Closed for Tuesday at 7%. It was open.", "no streak with a wrong one")
        XCTAssertNil(try sent(.closed, 64, right: nil, streak: 3))
        XCTAssertNil(try sent(.open, 64, right: nil, streak: 3))
    }

    /// From Tuesday's pick to its card and the button on it, on the game's own files; and "My school was closed"
    /// takes the button away, since the pick then counts for nothing.
    func testAResultIsSentAsItSettled() throws {
        let place = Place()
        func settled(_ side: CallSide, closed: [String]) throws -> (CallItBook, MySchoolInput) {
            let told = try look(place, moment("2027-01-12", 15, 35), 0.3, closed: closed)
            return (try picked(side).seen(told), told)
        }
        func send(_ book: CallItBook, _ input: MySchoolInput) -> String? {
            return callItModel(book, input).result?.send?.text.drawnString
        }
        let (won, one) = try settled(.closed, closed: ["2027-01-12"])
        XCTAssertEqual(send(won, one), "I called Closed for Tuesday at 64% and got it right.")
        let (late, two) = try settled(.open, closed: ["2027-01-12"])
        XCTAssertEqual(send(late, two), "I called Open for Tuesday at 36%. There was no school.")
        let (right, three) = try settled(.open, closed: [])
        XCTAssertEqual(send(right, three), "I called Open for Tuesday at 36% and got it right.")
        let (lost, four) = try settled(.closed, closed: [])
        XCTAssertEqual(send(lost, four), "I called Closed for Tuesday at 64%. It was open.")
        let back = callItModel(lost.sayingClosed(in: four), four).result
        XCTAssertNotNil(back)
        XCTAssertNil(back?.send)
        XCTAssertNil(back?.saysClosed)
    }

    /// A card stays for a week. On its last day the weekday would be read as today's: the text says the date
    /// there, as the card's own sentence does, and on no day before.
    func testAResultSentLaterSaysTheDate() throws {
        let place = Place()
        let book = try picked().seen(look(place, moment("2027-01-12", 15, 35), 0.3, closed: ["2027-01-12"]))
        var said: [String] = []
        for day in ["2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18", "2027-01-19", "2027-01-20"] {
            let input = try look(place, moment(day, 12), 0.3)
            guard let result = callItModel(book, input).result else {
                said.append("none")
                continue
            }
            let text = try XCTUnwrap(result.send?.text.drawnString, day)
            let name = text.contains("for Tuesday at") ? "Tuesday" : "Tue, Jan 12"
            XCTAssertEqual(text, "I called Closed for \(name) at 64% and got it right.", day)
            XCTAssertTrue(result.words.drawnString.contains(name), "\(day): \(result.words.drawnString)")
            said.append(name)
        }
        XCTAssertEqual(said, Array(repeating: "Tuesday", count: 7) + ["Tue, Jan 12", "none"])
    }

    /// At every chance, for both sides and every end, the text is one line of whole sentences with no school, no
    /// town, no flakes and no address in it, in words the site's own rules allow.
    func testNoSentTextNamesTheSchool() throws {
        let place = Place()
        let record = try look(place, moment("2027-01-11", 19), 0.5).record
        var texts: Set<String> = []
        for percent in 1...99 {
            let evening = try look(place, moment("2027-01-11", 19), Double(percent) / 100)
            for side in CallSide.allCases {
                let book = CallItBook().picking(side, in: evening)
                texts.insert(try XCTUnwrap(callItModel(book, evening).question?.send?.text.drawnString, "\(percent)"))
                for closed in [[], ["2027-01-12"]] {
                    let told = try look(place, moment("2027-01-12", 15, 35), 0.3, closed: closed)
                    texts.insert(try XCTUnwrap(callItModel(book.seen(told), told).result?.send?.text.drawnString, "\(percent)"))
                }
            }
        }
        XCTAssertEqual(texts.count, 99 * 6)
        XCTAssertEqual(record.shown, "Synthetic Middle School B")
        for text in texts {
            XCTAssertTrue(text.hasPrefix("I called "), text)
            for never in ["Synthetic", "Middle", "District", "GA", "flake", "http", "snowlightmap", "@", "\n", "  ", "..", "!", "'"] {
                XCTAssertFalse(text.contains(never), text)
            }
            XCTAssertEqual(text.filter { $0 == "%" }.count, 1, text)
            XCTAssertTrue(text.hasSuffix("?") || text.hasSuffix("."), text)
        }
    }

    // What closes the tiles ------------------------------------------------------------------------

    /// Tiles that can't be tapped before 9 PM: a closing posted for the day has closed its picks, and it says so. A
    /// phone with no fresh file, or whose first reads are still on their way, has not: picks are open and it can't
    /// ask, so it doesn't say that they have closed. At 9 PM they have, file or not.
    func testPicksAreCalledClosedOnlyWhenTheyAre() throws {
        let place = Place()
        let book = try picked()
        let eight = try moment("2027-01-11", 20)
        let closed = "Picks for Tuesday are locked. You’ll know by Tuesday afternoon."
        let open = "You’ll know by Tuesday afternoon."
        XCTAssertEqual(said(book, try look(place, eight, 0.64, closed: ["2027-01-12"])), closed)

        let fresh = try look(place, eight, 0.64)
        let other = DirectoryStamp(generatedOn: "2027-01-11", schools: 7, districts: 2)
        let cases: [(String, MySchoolInput)] = [
            ("no file for two hours", try look(place, eight, 0.64, files: 120)),
            ("no file at all", try input(place, nil, nil, nil, now: eight)),
            ("no closings file", try input(place, nil, fresh.predictions, fresh.season, now: eight)),
            ("a closings file of another edition", try input(place, closings(eight, directory: other), fresh.predictions, fresh.season, now: eight)),
            ("the first reads on their way", fresh.reading(LiveReads(settled: false, online: true, closingsHeldMs: 0))),
        ]
        for (name, input) in cases {
            let model = callItModel(book.seen(input), input)
            XCTAssertEqual(model.question?.tiles.map { $0.canTap }, [false, false], name)
            XCTAssertEqual(said(book, input), open, name)
            XCTAssertEqual(said(book, at(eight + 60 * minute, input)), closed, "\(name), at 9 PM")
        }
    }

    // The turn ---------------------------------------------------------------------------------------

    /// With the tab left open and no new file, or none at all, the words turn by the clock alone: at 9 PM, at 3:30
    /// PM on the pick's own day and at the midnight that ends it, all on the school's clock.
    func testTheWordsTurnWithTheTabLeftOpen() throws {
        for (zone, viewer) in [("America/New_York", "America/New_York"), ("America/New_York", "Asia/Tokyo"), ("America/Los_Angeles", "America/Denver")] {
            let place = Place(zone: zone, viewer: viewer)
            let book = try picked(.closed, place)
            let start = try moment("2027-01-11", 20, 0, zone)
            for input in [try look(place, start, 0.64, files: 120), try input(place, nil, nil, nil, now: start)] {
                var now = start
                var told: [(at: Int64, words: String)] = []
                let end = try moment("2027-01-13", 0, 5, zone)
                while now < end {
                    let model = callItModel(book, at(now, input))
                    let words = model.question?.fine?.spoken.drawnString ?? model.rows.first?.end.drawnString ?? "nothing"
                    if told.last?.words != words {
                        told.append((now, words))
                    }
                    guard let wait = model.nextLook else {
                        break
                    }
                    now += wait
                }
                let turns = [try moment("2027-01-11", 21, 0, zone), try moment("2027-01-12", 15, 30, zone), try moment("2027-01-13", 0, 0, zone)]
                XCTAssertEqual(told.map { String($0.words.prefix(45)) }, [
                    viewer == "Asia/Tokyo" ? "You’ll know by Tuesday afternoon at the schoo" : "You’ll know by Tuesday afternoon.", "Picks for Tuesday are locked. You’ll know by ",
                    "Picks for Tuesday are locked. Still waiting f", "Waiting",
                ], "\(zone) in \(viewer)")
                for (turn, look) in zip(turns, told.dropFirst()) {
                    XCTAssertGreaterThanOrEqual(look.at, turn, "\(look.words), \(zone) in \(viewer)")
                    XCTAssertLessThanOrEqual(look.at, turn + 250, "\(look.words), \(zone) in \(viewer)")
                }
            }
        }
    }
}
