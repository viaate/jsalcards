import Foundation
import XCTest
@testable import SnowlightCore

/// What the Call it tab says from the tap until the answer, on a fake clock and made-up files: the fine print
/// under the tiles while picks are open, once they have closed and once the day could have settled; the line
/// for a person who made no pick; and the row of a pick that waits. Each table is one evening and the day after
/// it, looked at as the app looks: what the files tell is settled first, then the screen is made.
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

    /// What VoiceOver reads from the result down to the last row, an element a line, in the page's order
    /// (CallIt/CallItPage.swift): a tile and a row are one element each, their words joined; the picked tile has
    /// the selected trait, and one that can be tapped is a button. How it works is left out.
    private func heard(_ model: CallItModel, file: StaticString = #filePath, line: UInt = #line) -> [String] {
        var all: [String] = []
        if let result = model.result {
            all.append(result.words.drawnString)
        }
        if let question = model.question {
            all.append(question.asks.drawnString)
            all += question.split.map { [$0.closed.drawnString, $0.open.drawnString] } ?? []
            all += question.tiles.map { tile in
                let traits = [tile.isPicked ? "selected" : nil, question.canPick ? "button" : nil].compactMap { $0 }
                return ([tile.word.drawnString, tile.pays.drawnString] + traits).joined(separator: ", ")
            }
            all.append(plain(question.fine, file: file, line: line))
        }
        all += model.line.map { [plain($0, file: file, line: line)] } ?? []
        all += model.rows.map { row in
            return [row.day.drawnString, row.picked.drawnString + row.word.drawnString, row.end?.drawnString ?? "nothing"].joined(separator: ", ")
        }
        return all
    }

    /// The characters of a text, a no-break space as a space, and held to its form: whole sentences, none said
    /// twice, one space between them, the typed apostrophe.
    private func plain(_ text: ShownText, file: StaticString = #filePath, line: UInt = #line) -> String {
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

    /// The fine print or the line, whichever stands there.
    private func said(_ book: CallItBook, _ input: MySchoolInput, file: StaticString = #filePath, line: UInt = #line) -> String {
        let model = callItModel(book.seen(input), input)
        return (model.question?.fine ?? model.line).map { plain($0, file: file, line: line) } ?? "nothing"
    }

    // A pick's whole life ------------------------------------------------------------------------

    /// Closed picked for Tuesday at 64% on Monday at 3:30 PM, word for word as VoiceOver reads it until Tuesday's
    /// answer: the chance moves to 81%, picks close at 9 PM, the day comes, the phone has no new file at 3:30 PM,
    /// and one made at 3:35 PM tells.
    func testAPickFromTheTapToTheAnswer() throws {
        let place = Place()
        let first = try look(place, moment("2027-01-11", 15, 30), 0.64)
        XCTAssertEqual(heard(callItModel(CallItBook(), first)), [
            "Closed or open Tuesday?", "64% chance of no school", "36% open", "Closed, Win 156 flakes, button", "Open, Win 278 flakes, button",
            "Each pick is 100 flakes. Payouts follow the 64% forecast. Flakes have no cash value. Settled by the closings we find. Picks close at 9:00 PM.",
        ])
        var book = CallItBook().picking(.closed, in: first)
        XCTAssertEqual(heard(callItModel(book, first)), [
            "Closed or open Tuesday?", "64% chance of no school", "36% open", "Closed, Win 156 flakes, selected, button", "Open, Win 278 flakes, button",
            "Each pick is 100 flakes. Payouts follow the 64% forecast. Flakes have no cash value. Settled by the closings we find. Picks close at 9:00 PM."
                + " You’ll know by Tuesday afternoon.",
        ])

        let moved = [
            "Closed or open Tuesday?", "81% chance of no school", "19% open", "Closed, Win 156 flakes, selected, button", "Open, Win 526 flakes, button",
            "Each pick is 100 flakes. Payouts follow the 81% forecast. You picked at 64%. Flakes have no cash value. Settled by the closings we find."
                + " Picks close at 9:00 PM. You’ll know by Tuesday afternoon.",
        ]
        let closed = [
            "Closed or open Tuesday?", "81% chance of no school", "19% open", "Closed, Win 156 flakes, selected", "Open, Win 278 flakes",
            "Picks for Tuesday are locked. You’ll know by Tuesday afternoon. Flakes have no cash value.",
        ]
        // From 7:30 AM the site's chance is Wednesday's: the bar goes.
        let day = ["Closed or open Tuesday?"] + closed[3...]
        let untold = day.dropLast() + ["Picks for Tuesday are locked. Still waiting for Tuesday’s closings. Flakes have no cash value."]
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
            XCTAssertEqual(heard(callItModel(book, input)), words, name)
        }
        // A closings file made since 3:30 PM brings Wednesday's question. Where it can't tell Tuesday, with no season's
        // count beside it, Tuesday's pick is a row; and it is one with no file at all, once its day is over.
        let wednesday = [
            "Closed or open Wednesday?", "30% chance of no school", "70% open", "Closed, Win 333 flakes, button", "Open, Win 143 flakes, button",
            "Each pick is 100 flakes. Payouts follow the 30% forecast. Flakes have no cash value. Settled by the closings we find. Picks close at 9:00 PM.",
        ]
        let next = try input(place, closings(half), predictions(half, 0.3, zone: place.zone), nil, now: half)
        XCTAssertEqual(heard(callItModel(book.seen(next), next)), wednesday + ["Tue, Jan 12, Picked Closed, Waiting"])
        let over = try input(place, nil, nil, nil, now: moment("2027-01-13", 0))
        XCTAssertEqual(heard(callItModel(book.seen(over), over)), ["Snowlight can’t reach its data right now.", "Tue, Jan 12, Picked Closed, Waiting"])
        // The answer.
        let told = try look(place, moment("2027-01-12", 15, 35), 0.3)
        XCTAssertEqual(
            heard(callItModel(book.seen(told), told)), ["No closing was up for Tuesday when we checked, so Open wins."] + wednesday + ["Tue, Jan 12, Picked Closed, Lost 100"]
        )
        let sooner = try look(place, moment("2027-01-12", 5, 30), 0.81, closed: ["2027-01-12"])
        XCTAssertEqual(heard(callItModel(book.seen(sooner), sooner)).first, "You got Tuesday right. Won 156 flakes.", "a closing settles sooner")
    }

    /// The same days with no pick made. For the three hours from 9 PM to midnight the line says what has closed.
    func testAnEveningWithoutAPick() throws {
        let place = Place()
        let closed = "Picks for Tuesday are locked. Your next pick shows up here on Tuesday."
        let nine = try moment("2027-01-11", 21)
        let midnight = try moment("2027-01-12", 0)
        for (name, input, words) in [
            ("Monday, 3:29 PM", try look(place, moment("2027-01-11", 15, 30) - 1, 0.64), "Your next pick shows up here later today."),
            ("9:00 PM", try look(place, nine, 0.81, files: 5), closed),
            ("9:05 PM", try look(place, moment("2027-01-11", 21, 5), 0.81), closed),
            ("11:59 PM", try look(place, midnight - 1, 0.81, files: 5), closed),
            ("Tuesday, midnight", try look(place, midnight, 0.81, files: 5), "Your next pick shows up here later today."),
            ("6 AM", try look(place, moment("2027-01-12", 6), 0.81), "Your next pick shows up here later today."),
        ] {
            XCTAssertEqual(heard(callItModel(CallItBook(), input)), [words], name)
        }
        for (hour, minutes) in [(19, 0), (20, 59)] as [(Int64, Int64)] {
            let open = try look(place, moment("2027-01-11", hour, minutes), 0.81)
            XCTAssertEqual(
                said(CallItBook(), open),
                "Each pick is 100 flakes. Payouts follow the 81% forecast. Flakes have no cash value. Settled by the closings we find. Picks close at 9:00 PM."
            )
        }
        // A phone whose clock is slow: a file's own stamp says that 9 PM is past.
        let slow = try input(
            place, closings(nine + minute), predictions(nine - 10 * minute, 0.64, zone: place.zone), season("2027-01-10"), now: nine - 10 * minute
        )
        XCTAssertEqual(said(CallItBook(), slow), closed)
        XCTAssertEqual(said(try picked(), slow), "Picks for Tuesday are locked. You’ll know by Tuesday afternoon. Flakes have no cash value.")
    }

    /// The evening is the school's; the hours and what is today the reader's. Two zones west 3:30 PM at the school
    /// is their Tuesday afternoon too. Far east of it their own Tuesday afternoon is over by then, or not even the
    /// day is the same: the sentence says whose afternoon it is.
    func testAReaderOnAnotherClock() throws {
        let know = "You’ll know by Tuesday afternoon."
        let there = "You’ll know by Tuesday afternoon at the school."
        let readers: [(zone: String, viewer: String, closes: String, know: String, next: String, after: String)] = [
            ("America/New_York", "America/Denver", "7:00 PM", know, "on Tuesday.", "on Tuesday."),
            ("America/New_York", "Pacific/Honolulu", "4:00 PM", know, "on Tuesday.", "on Tuesday."),
            ("America/Los_Angeles", "America/Chicago", "11:00 PM", know, "on Tuesday.", "later today."),
            ("America/Los_Angeles", "America/New_York", "12:00 AM", there, "later today.", "later today."),
            ("America/New_York", "Europe/London", "2:00 AM", there, "later today.", "later today."),
            ("America/New_York", "Asia/Tokyo", "11:00 AM", there, "on Wednesday.", "on Wednesday."),
            ("Pacific/Honolulu", "America/New_York", "2:00 AM", there, "later today.", "later today."),
            ("Pacific/Guam", "America/New_York", "6:00 AM", know, "on Tuesday.", "on Tuesday."),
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
                "Each pick is 100 flakes. Payouts follow the 81% forecast. You picked at 64%. Flakes have no cash value. Settled by the closings we find."
                    + " Picks close at \(reader.closes). \(reader.know)",
                here
            )
            for (day, hour, minutes) in [("2027-01-11", 21, 0), ("2027-01-12", 6, 0), ("2027-01-12", 15, 29)] as [(String, Int64, Int64)] {
                let input = try look(place, when(day, hour, minutes), 0.81)
                XCTAssertEqual(said(book, input), "Picks for Tuesday are locked. \(reader.know) Flakes have no cash value.", "\(here), \(day) \(hour)")
            }
            let old = try look(place, when("2027-01-12", 15, 30), 0.81, files: 150)
            XCTAssertEqual(said(book, old), "Picks for Tuesday are locked. Still waiting for Tuesday’s closings. Flakes have no cash value.", here)
            let told = try look(place, when("2027-01-12", 15, 35), 0.81)
            XCTAssertEqual(book.seen(told).past.first?.end, .lost, here)
            // With no pick made.
            let nine = try look(place, when("2027-01-11", 21), 0.81)
            XCTAssertEqual(said(CallItBook(), nine), "Picks for Tuesday are locked. Your next pick shows up here \(reader.next)", here)
            let midnight = try look(place, when("2027-01-12", 0), 0.81)
            XCTAssertEqual(said(CallItBook(), midnight).replacingOccurrences(of: "Your next pick shows up here ", with: ""), reader.after, here)
        }
        // A phone set to a zone the app has no clock for is told the school's own.
        var nowhere = try look(Place(), moment("2027-01-11", 21), 0.64)
        nowhere = MySchoolInput(
            closings: nowhere.closings, predictions: nowhere.predictions, season: nowhere.season, school: 1, record: nowhere.record,
            schoolZone: nowhere.schoolZone, viewerZone: nil, now: nowhere.now
        )
        XCTAssertEqual(said(try picked(), nowhere), "Picks for Tuesday are locked. You’ll know by Tuesday afternoon. Flakes have no cash value.")
    }

    /// Friday's pick, before the weekend and the Monday many schools take off: no question takes its place on
    /// Friday, so it says that it waits until the day is over, and then is a row. And with no pick: the days that
    /// were asked about are the ones said to be closed, and no other evening has the sentence.
    func testAFridaysPickAndADayOff() throws {
        let place = Place()
        let thursday = try look(place, moment("2027-01-14", 20), 0.4)
        let book = CallItBook().picking(.open, in: thursday)
        XCTAssertEqual(said(book, thursday).hasSuffix("Picks close at 9:00 PM. You’ll know by Friday afternoon."), true)
        let closed = "Picks for Friday are locked. You’ll know by Friday afternoon. Flakes have no cash value."
        let untold = "Picks for Friday are locked. Still waiting for Friday’s closings. Flakes have no cash value."
        for (name, input, words) in [
            ("Thursday, 9 PM", try look(place, moment("2027-01-14", 21), 0.4), closed),
            ("Friday, 3:29 PM", try look(place, moment("2027-01-15", 15, 29), 0.4), closed),
            ("3:30 PM, a closings file of 3:25", try look(place, moment("2027-01-15", 15, 30), 0.4, files: 5), untold),
            ("3:35 PM", try look(place, moment("2027-01-15", 15, 35), 0.4), "Your next pick shows up here on Monday."),
        ] {
            XCTAssertEqual(said(book, input), words, name)
        }
        let saturday = try look(place, moment("2027-01-16", 0), 0.4, files: 515)
        XCTAssertEqual(heard(callItModel(book.seen(saturday), saturday)), [
            "Your next pick shows up here the day before school.", "Fri, Jan 15, Picked Open, Waiting",
        ])
        let told = try look(place, moment("2027-01-15", 15, 35), 0.4)
        XCTAssertEqual(heard(callItModel(book.seen(told), told)), [
            "Your pick for Friday won 167 flakes.", "Your next pick shows up here on Monday.", "Fri, Jan 15, Picked Open, Won 167",
        ])

        for (day, words) in [
            ("2027-01-14", "Picks for Friday are locked. Your next pick shows up here on Monday."),
            // Saturday, and then the third Monday of January: no pick was asked for.
            ("2027-01-15", "Your next pick shows up here on Monday."), ("2027-01-16", "Your next pick shows up here on Monday."),
            ("2027-01-17", "Your next pick shows up here on Monday."),
            ("2027-01-18", "Picks for Tuesday are locked. Your next pick shows up here on Tuesday."),
            // The winter break: December 18 is the first of the days many schools take off.
            ("2026-12-16", "Picks for Thursday are locked. Your next pick shows up here Sunday, Jan 3."),
            ("2026-12-17", "Your next pick shows up here Sunday, Jan 3."), ("2027-01-02", "Your next pick shows up here Sunday, Jan 3."),
            ("2027-01-03", "Picks for Monday are locked. Your next pick shows up here Monday, Jan 4."),
        ] {
            let input = try look(place, moment(day, 21, 5), 0.4)
            XCTAssertEqual(said(CallItBook(), input), words, day)
        }
        // A day already posted could not be picked: what stands on the map says why.
        let posted = try look(place, moment("2027-01-11", 21, 5), 0.4, closed: ["2027-01-12"])
        XCTAssertEqual(said(CallItBook(), posted), "Your next pick shows up here on Tuesday.")
    }

    // What closes the tiles ------------------------------------------------------------------------

    /// Tiles that can't be tapped before 9 PM: a closing posted for the day has closed its picks, and it says so. A
    /// phone with no fresh file, or whose first reads are still on their way, has not: picks are open and it can't
    /// ask, so it doesn't say that they have closed, nor by what chance they pay. At 9 PM they have, file or not.
    func testPicksAreCalledClosedOnlyWhenTheyAre() throws {
        let place = Place()
        let book = try picked()
        let eight = try moment("2027-01-11", 20)
        let closed = "Picks for Tuesday are locked. You’ll know by Tuesday afternoon. Flakes have no cash value."
        let open = "Each pick is 100 flakes. Flakes have no cash value. Settled by the closings we find. You’ll know by Tuesday afternoon."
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
            XCTAssertEqual(model.question?.canPick, false, name)
            XCTAssertEqual(said(book, input), open, name)
            XCTAssertEqual(said(book, at(eight + 60 * minute, input)), closed, "\(name), at 9 PM")
        }
        // Where the bar stands at another chance than the pick's, the tile's payout is still explained.
        let moved = try input(place, nil, predictions(eight, 0.81, zone: place.zone), fresh.season, now: eight)
        XCTAssertEqual(callItModel(book, moved).question?.split?.closed.drawnString, "81% chance of no school")
        XCTAssertEqual(
            said(book, moved),
            "Each pick is 100 flakes. You picked at 64%. Flakes have no cash value. Settled by the closings we find. You’ll know by Tuesday afternoon."
        )
    }

    /// The chance a pick was made at is said only while another one is shown: not when it comes back, nor when the
    /// person changes sides, which makes the pick again at the chance shown.
    func testThePicksOwnChanceIsSaidOnlyWhenItDiffers() throws {
        let place = Place()
        func payouts(_ book: CallItBook, _ chance: Double) throws -> String {
            let fine = said(book, try look(place, moment("2027-01-11", 19), chance))
            let from = try XCTUnwrap(fine.range(of: "Payouts"))
            let to = try XCTUnwrap(fine.range(of: " Flakes have"))
            return String(fine[from.lowerBound..<to.lowerBound])
        }
        let book = try picked()
        XCTAssertEqual(try payouts(book, 0.65), "Payouts follow the 65% forecast. You picked at 64%.")
        XCTAssertEqual(try payouts(book, 0.64), "Payouts follow the 64% forecast.")
        XCTAssertEqual(try payouts(book, 0.6449), "Payouts follow the 64% forecast.", "the whole percent is the one shown")
        XCTAssertEqual(try payouts(book, 0.95), "Payouts follow the 95% forecast, up to 1,000. You picked at 64%.")
        let changed = book.picking(.open, in: try look(place, moment("2027-01-11", 19), 0.81))
        XCTAssertEqual(try payouts(changed, 0.81), "Payouts follow the 81% forecast.")
        XCTAssertEqual(try payouts(CallItBook(), 0.81), "Payouts follow the 81% forecast.")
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
                    let words = model.question.map { $0.fine.drawnString } ?? model.rows.first?.end?.drawnString ?? "nothing"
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
                    "Each pick is 100 flakes. Flakes have no cash ", "Picks for Tuesday are locked. You’ll know by ",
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
