import Foundation
import XCTest
@testable import SnowlightCore

/// The live update (Screens/LiveCard.swift): one text about one school day of a made-up school, told at moments from
/// the evening before to the day after, over made-up files; what it keeps on the phone (State/CardMemory.swift); its
/// address (Files/CardLink.swift); how its ring moves (State/CardRing.swift); and the text that is sent
/// (Screens/LiveText.swift).
final class LiveCardTests: XCTestCase {
    private let eastern = "America/New_York"
    private let tuesday = "2027-01-12"

    private func at(_ instant: String) throws -> Int64 {
        return try XCTUnwrap(parseInstant(instant), instant)
    }

    private func json(_ text: String) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(Data(text.utf8)), "the test's own file does not read: \(text)")
    }

    private let stamp = #""directory": {"generated_on": "2026-09-24", "schools": 6, "districts": 2}"#

    private func record() throws -> SchoolRecord {
        let row = try json(#"["000000000002", "Maple Street School", 0, 0, "0000001", "Synthetic District One", null, null, "GA", null, null, "06", "08", null, null, []]"#)
        let directory = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)
        return try XCTUnwrap(recordOf(row, index: 1, directory: directory, shown: "Maple Street School", districtShown: "Synthetic District One"))
    }

    /// A closings file with one row of the school on one day, or none. `status` 0 closed, 1 delayed, 2 remote, 3 early.
    private func closings(_ made: String, day: String = "2027-01-12", status: Int? = nil, ago: Int = 10, schools: Int = 6) throws -> ClosingsFile {
        var days = ""
        if let code = status {
            let shift = code == 1 ? "120" : code == 3 ? "null" : ""
            let clock = code == 1 ? "600" : code == 3 ? "750" : ""
            days = #"{"day": "\#(day)", "gaps": [1], "statuses": [\#(code)], "announced": [\#(ago)], "reasons": [0], "shifts": [\#(shift)], "clocks": [\#(clock)], "manual": [], "details": []}"#
        }
        // Another count of schools is another directory.
        let stamp = self.stamp.replacingOccurrences(of: "\"schools\": 6", with: "\"schools\": \(schools)")
        return try XCTUnwrap(parseClosings(try json(#"{"schema_version": 1, "generated_at": "\#(made)", \#(stamp), "days": [\#(days)]}"#)))
    }

    /// A predictions file with the chance of its first and its second day; nil for a day with no school.
    private func chances(_ made: String, _ first: String, _ one: Double?, _ two: Double?) throws -> PredictionsFile {
        let days = [one, two].map { chance in
            chance.map { #"{"state": "forecast", "p_no_school": \#($0), "p_delay": \#($0 > 0.9 ? 0 : 0.1), "reasons": [0]}"# } ?? #"{"state": "no_threat"}"#
        }
        let second = try XCTUnwrap(siteNextDay(first))
        let other = #"{"state": "no_threat"}"#
        return try XCTUnwrap(parsePredictions(try json(
            #"{"schema_version": 1, "generated_at": "\#(made)", \#(stamp), "days": ["\#(first)", "\#(second)"], "districts": [{"district": 0, "time_zone": "America/New_York", "neighbors": [], "days": [\#(days.joined(separator: ", "))]}, {"district": 1, "time_zone": "America/New_York", "neighbors": [], "days": [\#(other), \#(other)]}], "schools": [], "outlooks": [], "zones": []}"#
        )))
    }

    private func link(_ day: String = "2027-01-12") throws -> CardLink {
        return try XCTUnwrap(CardLink(school: HomeSchool(id: "000000000002"), day: day))
    }

    private func card(_ now: String, _ closings: ClosingsFile?, _ chances: PredictionsFile?, memory: CardMemory? = nil, day: String = "2027-01-12",
                      settled: Bool = true, online: Bool = true, saysNothing: Bool = true, hasRecord: Bool = true, isMissing: Bool = false) throws -> LiveCard {
        let files = MapCardInput(closings: closings, predictions: chances, viewerZone: eastern, now: try at(now), settled: settled, saysNothing: saysNothing)
        return liveCard(
            try link(day), record: hasRecord ? try record() : nil, isMissing: isMissing, memory: memory,
            SchoolPageInput(files: files, season: nil, online: online, heldMs: 0)
        )
    }

    /// The words of a card, in the order it holds them, its spoken line left out.
    private func words(_ card: LiveCard) -> [String] {
        return (shownTexts(in: card.says) + [card.foot].compactMap { $0 }).map(plain)
    }

    /// The words hold together with spaces of their own (no break, narrow); here plain ones, to be read.
    private func plain(_ text: ShownText) -> String {
        return text.drawnString.replacingOccurrences(of: "\u{202f}", with: " ").replacingOccurrences(of: "\u{a0}", with: " ")
    }

    private func evening(_ chance: Double, made: String = "2027-01-11T22:02:00Z") throws -> PredictionsFile {
        return try chances(made, "2027-01-11", nil, chance)
    }

    // One text, from the chance to the closing --------------------------------------------------

    func testOneTextFromTheChanceToTheClosing() throws {
        let sent = try card("2027-01-11T22:03:00Z", try closings("2027-01-11T22:02:00Z"), try evening(0.41))
        XCTAssertEqual(sent.school?.drawnString, "Maple Street School")
        XCTAssertEqual(words(sent), ["41", "%", "Chance of no school Tuesday", "Live · 5:02 PM"])
        XCTAssertEqual(plain(sent.spoken), "Snowlight. Maple Street School. 41% chance of no school Tuesday.")
        XCTAssertFalse(sent.isOver)

        let later = try card("2027-01-12T01:15:00Z", try closings("2027-01-12T01:14:00Z"), try evening(0.64, made: "2027-01-12T01:10:00Z"), memory: sent.memory)
        XCTAssertEqual(words(later), ["64", "%", "Chance of no school Tuesday", "Live · 8:14 PM"])

        // The day's own morning: the file's first day is now the card's.
        let closed = try card("2027-01-12T10:50:00Z", try closings("2027-01-12T10:49:00Z", status: 0, ago: 7), try chances("2027-01-12T10:30:00Z", tuesday, 0.71, 0.2), memory: later.memory)
        guard case .posted(let posted) = closed.says else {
            return XCTFail("\(closed.says)")
        }
        XCTAssertEqual(posted.status, .closed)
        XCTAssertEqual(words(closed), ["Closed", "Tuesday, January 12", "Posted 5:42 AM"])
        XCTAssertEqual(plain(closed.spoken), "Snowlight. Maple Street School. Closed. Tuesday, January 12. Posted 5:42 AM.")
    }

    /// It is about the day it was sent for: another day's closing or chance never stands on it.
    func testItStaysAboutItsOwnDay() throws {
        // Monday itself is closed; the card is of Tuesday.
        let monday = try card("2027-01-11T15:00:00Z", try closings("2027-01-11T14:59:00Z", day: "2027-01-11", status: 0), try chances("2027-01-11T14:50:00Z", "2027-01-11", 0.9, 0.41))
        XCTAssertEqual(words(monday).prefix(3), ["41", "%", "Chance of no school Tuesday"])
        // Tuesday, after school began: Wednesday has a chance, the card says none of it.
        let begun = try card("2027-01-12T15:00:00Z", try closings("2027-01-12T14:59:00Z"), try chances("2027-01-12T14:50:00Z", tuesday, 0.41, 0.88))
        XCTAssertEqual(words(begun), ["No closing or delay on file", "Tuesday, January 12", "Live · 9:59 AM"])
        // And Wednesday closed is not Tuesday closed.
        let wednesday = try card("2027-01-12T15:00:00Z", try closings("2027-01-12T14:59:00Z", day: "2027-01-13", status: 0), try chances("2027-01-12T14:50:00Z", tuesday, 0.41, 0.88))
        XCTAssertEqual(words(wednesday).first, "No closing or delay on file")
    }

    func testEveryStatusHasItsOwnWords() throws {
        let want = [
            1: ["Delayed start", "2-hour delay · Starts at 10:00 AM"], 2: ["Remote learning"], 3: ["Early dismissal", "Dismissal at 12:30 PM"],
        ]
        for (code, first) in want {
            let shown = try card("2027-01-12T10:50:00Z", try closings("2027-01-12T10:49:00Z", status: code, ago: 7), nil)
            XCTAssertEqual(words(shown), first + ["Tuesday, January 12", "Posted 5:42 AM"])
        }
    }

    /// A closing taken back shows at once, though the card said Closed before.
    func testAClosingTakenBackShows() throws {
        let closed = try card("2027-01-12T01:15:00Z", try closings("2027-01-12T01:14:00Z", status: 0), try evening(0.64, made: "2027-01-12T01:10:00Z"))
        XCTAssertEqual(words(closed).first, "Closed")
        let back = try card("2027-01-12T02:15:00Z", try closings("2027-01-12T02:14:00Z"), try evening(0.58, made: "2027-01-12T02:10:00Z"), memory: closed.memory)
        XCTAssertEqual(words(back).first, "58")
        // Also where no chance can be read beside it.
        let bare = try card("2027-01-12T02:15:00Z", try closings("2027-01-12T02:14:00Z"), nil, memory: closed.memory)
        XCTAssertEqual(words(bare).first, "No closing or delay on file")
    }

    /// But only a closings file takes one back, made no earlier than the one that said it: a chance alone does not, nor a
    /// file of another directory, nor an older one.
    func testAPostedStatusStandsUntilAClosingsFileTakesItBack() throws {
        for (code, word) in [0: "Closed", 1: "Delayed start"] {
            let said = try card("2027-01-12T10:50:00Z", try closings("2027-01-12T10:49:00Z", status: code, ago: 7), nil)
            let kept = try XCTUnwrap(said.memory)
            let chance = try chances("2027-01-12T10:30:00Z", tuesday, 0.71, 0.2)
            let older = try closings("2027-01-12T10:44:00Z")
            for file in [nil, try closings("2027-01-12T10:59:00Z", schools: 7), older] {
                for read in [chance, nil] {
                    let still = try card("2027-01-12T11:00:00Z", file, read, memory: kept)
                    XCTAssertEqual(words(still).first, word)
                    XCTAssertEqual(words(still).suffix(2), ["Posted 5:42 AM", "Updated 5:49 AM"])
                    XCTAssertNil(still.memory)
                }
            }
            // Another status in an older file is not the newer word either.
            XCTAssertEqual(words(try card("2027-01-12T11:00:00Z", try closings("2027-01-12T10:44:00Z", status: 2), chance, memory: kept)).first, word)
            // The very next file takes it back.
            XCTAssertEqual(words(try card("2027-01-12T11:00:00Z", try closings("2027-01-12T10:50:00Z"), chance, memory: kept)).first, "71")
        }
    }

    /// A chance beside a closings file of another directory is not drawn as live: a closing may be posted that nobody
    /// could read. And as in the app, none is told while no closings file has come at all.
    func testAChanceAloneHasItsOwnTime() throws {
        let read = try chances("2027-01-12T10:30:00Z", tuesday, 0.71, 0.2)
        let alone = try card("2027-01-12T10:50:00Z", try closings("2027-01-12T10:49:00Z", status: 0, schools: 7), read)
        guard case .chance(let chance) = alone.says else {
            return XCTFail("\(alone.says)")
        }
        XCTAssertTrue(chance.isOld)
        XCTAssertEqual(words(alone), ["71", "%", "Chance of no school Tuesday", "Updated 5:30 AM"])
        XCTAssertTrue(plain(alone.spoken).hasSuffix("Updated 5:30 AM."))
        XCTAssertEqual(words(try card("2027-01-12T10:50:00Z", nil, read)), ["Snowlight can’t reach its data right now."])
    }

    /// Two schools of one name in one chat are told apart by the campus, in the card and in the words sent.
    func testTheCampusIsNamed() throws {
        let memory = CardMemory(word: CardWord(kind: .chance(0.41), made: try at("2027-01-11T22:02:00Z")), name: "Maple Street School", campus: "North Campus", zone: eastern)
        let kept = try card("2027-01-11T22:03:00Z", nil, nil, memory: memory, settled: false, hasRecord: false)
        XCTAssertEqual(kept.school?.drawnString, "Maple Street School · North Campus")
        XCTAssertTrue(plain(kept.spoken).hasPrefix("Snowlight. Maple Street School · North Campus. 41% chance"))
    }

    // The honest plain faces -------------------------------------------------------------------

    func testWhatItSaysWhileTheFilesAreOnTheirWay() throws {
        let first = try card("2027-01-11T22:03:00Z", nil, nil, settled: false)
        XCTAssertEqual(first.says, .loading)
        XCTAssertNil(first.memory)
        XCTAssertEqual(plain(first.spoken), "Snowlight. Maple Street School. Loading.")
        // Opened again later: the last number, marked as old and with its time, until the new one is had.
        let kept = try XCTUnwrap(try card("2027-01-11T22:03:00Z", try closings("2027-01-11T22:02:00Z"), try evening(0.41)).memory)
        let again = try card("2027-01-12T01:15:00Z", nil, nil, memory: kept, settled: false, hasRecord: false)
        guard case .chance(let old) = again.says else {
            return XCTFail("\(again.says)")
        }
        XCTAssertTrue(old.isOld)
        XCTAssertEqual(again.school?.drawnString, "Maple Street School")
        XCTAssertEqual(words(again).last, "Updated 5:02 PM")
        XCTAssertEqual(plain(again.spoken), "Snowlight. Maple Street School. 41% chance of no school Tuesday. Updated 5:02 PM.")
        // A chance read before the closings file is no word yet: a closing may be posted.
        XCTAssertEqual(try card("2027-01-11T22:03:00Z", nil, try evening(0.41), settled: false).says, .loading)
        // A posted row is.
        XCTAssertEqual(words(try card("2027-01-12T01:15:00Z", try closings("2027-01-12T01:14:00Z", status: 0), nil, settled: false)).first, "Closed")
    }

    func testOfflineAndTooOld() throws {
        let nothing = try card("2027-01-11T22:03:00Z", nil, nil, online: false)
        XCTAssertEqual(words(nothing), ["Snowlight can’t reach its data right now."])
        let kept = try XCTUnwrap(try card("2027-01-11T22:03:00Z", try closings("2027-01-11T22:02:00Z"), try evening(0.41)).memory)
        let near = try card("2027-01-11T22:30:00Z", nil, nil, memory: kept, online: false)
        XCTAssertEqual(words(near), ["41", "%", "Chance of no school Tuesday", "Offline · Updated 5:02 PM"])
        // It changes by itself when the number is 90 minutes old, and then has no ring.
        let turn = try XCTUnwrap(near.nextChange)
        XCTAssertEqual(turn, try at("2027-01-11T23:32:00Z") + 1)
        let old = try card("2027-01-11T23:33:00Z", nil, nil, memory: kept, online: false)
        XCTAssertEqual(words(old), ["41% at 5:02 PM", "Chance of no school Tuesday", "Offline"])
        XCTAssertEqual(words(try card("2027-01-11T23:33:00Z", nil, nil, memory: kept)), ["41% at 5:02 PM", "Chance of no school Tuesday", "Snowlight can’t reach its data right now."])
        // The closings came and the chances did not: that nothing is on file does not take the number's place.
        let half = try card("2027-01-11T23:33:00Z", try closings("2027-01-11T23:32:00Z"), nil, memory: kept)
        XCTAssertEqual(words(half).first, "41% at 5:02 PM")
        // An old predictions file gives no chance, even held in the app's hands.
        XCTAssertEqual(words(try card("2027-01-11T23:33:00Z", try closings("2027-01-11T23:32:00Z"), try evening(0.41))).first, "No closing or delay on file")
        // On another day the time has its day.
        XCTAssertEqual(words(try card("2027-01-12T11:00:00Z", nil, nil, memory: kept, online: false)).first, "41% at Mon, Jan 11, 5:02 PM")
        // What is held of before a long time away does not say that nothing is on file.
        XCTAssertEqual(try card("2027-01-12T15:00:00Z", try closings("2027-01-12T10:00:00Z"), nil, saysNothing: false).memory, nil)
    }

    func testNoSchoolThatDayAndAChanceNotMadeYet() throws {
        let saturday = "2027-01-16"
        // Friday evening, a card of Saturday: the file has it as no school day.
        let off = try card("2027-01-15T22:00:00Z", try closings("2027-01-15T21:59:00Z"), try chances("2027-01-15T21:50:00Z", "2027-01-15", nil, nil), day: saturday)
        XCTAssertEqual(words(off), ["No closing or delay on file", "Saturday, January 16", "Live · 4:59 PM"])
        // Friday evening, a card of the next school day (Monday 18 is Martin Luther King Jr. Day).
        let next = try XCTUnwrap(nextChance("2027-01-15"))
        let waits = try card("2027-01-15T22:00:00Z", try closings("2027-01-15T21:59:00Z"), try chances("2027-01-15T21:50:00Z", "2027-01-15", nil, nil), day: next.day)
        let line = try SiteFormat.waiting(today: "2027-01-15", schoolToday: true, next: next).drawnString
        XCTAssertEqual(words(waits), [line, "Live · 4:59 PM"])
        XCTAssertTrue(line.contains("chance of no school shows up here"))
        XCTAssertEqual(waits.memory?.word.kind, .waiting)
    }

    func testASchoolNoLongerListed() throws {
        let gone = try card("2027-01-11T22:03:00Z", try closings("2027-01-11T22:02:00Z"), try evening(0.41), isMissing: true)
        XCTAssertEqual(words(gone), ["Maple Street School is no longer listed."])
        XCTAssertNil(gone.memory)
    }

    // After the day ---------------------------------------------------------------------------

    /// The day over, it stays at its last true word with the day, and asks for nothing: also where only the kept word
    /// has the school's clock.
    func testTheDayIsOver() throws {
        let row = try closings("2027-01-12T10:49:00Z", status: 0, ago: 7)
        let closed = try XCTUnwrap(try card("2027-01-12T10:50:00Z", row, try chances("2027-01-12T10:30:00Z", tuesday, 0.71, 0.2)).memory)
        let noClock = try XCTUnwrap(try card("2027-01-12T10:50:00Z", row, nil).memory)
        let chance = try XCTUnwrap(try card("2027-01-12T01:15:00Z", try closings("2027-01-12T01:14:00Z"), try evening(0.64, made: "2027-01-12T01:10:00Z")).memory)
        let quiet = try XCTUnwrap(try card("2027-01-12T15:00:00Z", try closings("2027-01-12T14:59:00Z"), try chances("2027-01-12T14:50:00Z", tuesday, 0.41, 0.88)).memory)
        // 11:59 PM on Tuesday is still the day; at midnight it is over.
        XCTAssertFalse(try card("2027-01-13T04:59:00Z", nil, nil, memory: closed).isOver)
        XCTAssertTrue(try card("2027-01-13T05:00:00Z", nil, nil, memory: closed).isOver)
        // Where the school's clock is not known it waits until the day is over everywhere.
        XCTAssertFalse(try card("2027-01-13T05:00:00Z", nil, nil, memory: noClock).isOver)
        XCTAssertTrue(try card("2027-01-13T14:00:00Z", nil, nil, memory: noClock).isOver)
        for hasRecord in [true, false] {
            let after = try card("2027-01-13T14:00:00Z", nil, nil, memory: closed, hasRecord: hasRecord)
            XCTAssertTrue(after.isOver)
            XCTAssertNil(after.nextChange)
            XCTAssertNil(after.memory)
            XCTAssertEqual(words(after), ["Closed", "Tuesday, January 12", "Posted Tue, Jan 12, 5:42 AM"])
        }
        XCTAssertEqual(
            words(try card("2027-01-13T14:00:00Z", nil, nil, memory: chance)),
            ["64% at Mon, Jan 11, 8:10 PM", "Chance of no school Tuesday", "That day is over."]
        )
        XCTAssertEqual(words(try card("2027-01-13T14:00:00Z", nil, nil, memory: quiet)), ["No closing or delay on file", "Tuesday, January 12", "That day is over."])
        XCTAssertEqual(words(try card("2027-01-13T14:00:00Z", nil, nil)), ["Tuesday, January 12", "That day is over."])
        // Nor does a file still held change it.
        let held = try card("2027-01-13T14:00:00Z", try closings("2027-01-13T13:59:00Z", status: 0), nil)
        XCTAssertEqual(words(held), ["Tuesday, January 12", "That day is over."])
    }

    // What is kept ----------------------------------------------------------------------------

    func testWhatIsKeptComesBackWhole() throws {
        let name = "LiveCardTests.kept"
        let store = try XCTUnwrap(UserDefaults(suiteName: name))
        store.removePersistentDomain(forName: name)
        defer { store.removePersistentDomain(forName: name) }
        let link = try self.link()
        XCTAssertNil(CardMemory.kept(of: link, in: store))
        let row = StatusRow(status: .delayed, reason: nil, announcedAt: 1_800_000_000_000, shiftMinutes: 120, clockMinute: 600, manual: false, details: [])
        for kind in [CardWord.Kind.chance(0.41), .chance(0), .chance(1), .posted(row), .nothing, .waiting] {
            let memory = CardMemory(word: CardWord(kind: kind, made: 1_800_000_060_000), name: "Maple Street School", campus: nil, zone: eastern)
            memory.keep(of: link, in: store)
            XCTAssertEqual(CardMemory.kept(of: link, in: store), memory, "\(kind)")
        }
        // Another day of the school is another card.
        XCTAssertNil(CardMemory.kept(of: try self.link("2027-01-13"), in: store))
        // No more than the most are kept, those of the latest days.
        let memory = CardMemory(word: CardWord(kind: .nothing, made: 0), name: nil, campus: nil, zone: nil)
        var day = "2027-02-01"
        for _ in 0..<(CardMemory.most + 5) {
            memory.keep(of: try self.link(day), in: store)
            day = try XCTUnwrap(siteNextDay(day))
        }
        XCTAssertEqual(store.dictionary(forKey: CardMemory.storeKey)?.count, CardMemory.most)
        XCTAssertNil(CardMemory.kept(of: link, in: store))
        // What this build does not know is nothing kept.
        for entry: [String: Any] in [[:], ["made": 1], ["made": 1, "status": 9], ["made": 1, "chance": 1.5], ["chance": 0.4]] {
            store.set([tuesday + " 000000000002": entry], forKey: CardMemory.storeKey)
            XCTAssertNil(CardMemory.kept(of: link, in: store), "\(entry)")
        }
    }

    // The address -----------------------------------------------------------------------------

    func testTheAddressIsTheSitesLinkAndReadsBack() throws {
        let link = try self.link()
        let whole = link.address.absoluteString
        let page = try XCTUnwrap(SchoolLink(school: "000000000002")).text
        XCTAssertEqual(whole, page + "&card=1&day=2027-01-12")
        XCTAssertEqual(CardLink(message: link.address), link)
        XCTAssertEqual(CardLink(sent: whole), link)
        XCTAssertNil(CardLink(school: HomeSchool(id: "000000000002"), day: "2027-02-30"))
        XCTAssertNil(CardLink(school: HomeSchool(id: "no school"), day: tuesday))
        // The site's plain link, another scheme, another site, another form of the card, something after the day or
        // before the school, no real id, no real day and no day.
        for other in [
            page, whole.replacingOccurrences(of: "https", with: "http"), whole.replacingOccurrences(of: "snowlightmap.com", with: "example.com"),
            whole.replacingOccurrences(of: "card=1", with: "card=2"), whole + "&at=1", whole.replacingOccurrences(of: "?school", with: "?zip=1&school"),
            whole.replacingOccurrences(of: "000000000002", with: "../x"), whole.replacingOccurrences(of: "01-12", with: "02-30"), page + "&card=1&day=",
        ] {
            XCTAssertNotEqual(other, whole)
            XCTAssertNil(CardLink(sent: other), other)
        }
        XCTAssertEqual(words(LiveCard.unreadable), ["Update Snowlight to see this."])
        XCTAssertTrue(LiveCard.unreadable.isOver)
        // A bubble iOS never told of its message names no school and reads nothing.
        XCTAssertEqual(words(LiveCard.untold), ["Tap to see this."])
        XCTAssertTrue(LiveCard.untold.isOver)
        XCTAssertNil(LiveCard.untold.school)
    }

    /// A tap on the card opens its school in the app, by an address any app may send: only a school's id is read out of it.
    func testTheTapOpensTheSchoolInTheApp() throws {
        let link = try self.link()
        let address = try XCTUnwrap(link.inApp)
        XCTAssertEqual([address.scheme, address.host, address.path], ["snowlight", "school", "/000000000002"])
        XCTAssertEqual(CardLink.school(opened: address), link.school)
        let whole = address.absoluteString
        for (old, new) in [
            ("000000000002", ""), ("000000000002", "../x"), ("000000000002", "000000000002/x"), ("000000000002", "000000000002?day=1"),
            ("000000000002", "%20000000000002"), ("school", "other"), ("snowlight", "https"), (whole, link.address.absoluteString),
        ] {
            let other = whole.replacingOccurrences(of: old, with: new)
            XCTAssertNotEqual(other, whole)
            XCTAssertNil(CardLink.school(opened: other), other)
        }
    }

    // The ring --------------------------------------------------------------------------------

    private func chance(_ fraction: Double) throws -> LiveCard.Says {
        return try card("2027-01-11T22:03:00Z", try closings("2027-01-11T22:02:00Z"), try evening(fraction)).says
    }

    func testTheRingGoesFromTheLastNumberToTheNew() throws {
        let one = try chance(0.41)
        let two = try chance(0.64)
        let closed = try card("2027-01-12T10:50:00Z", try closings("2027-01-12T10:49:00Z", status: 0), nil).says
        let late = try card("2027-01-12T10:50:00Z", try closings("2027-01-12T10:49:00Z", status: 1), nil).says

        // The first thing drawn, the same again and Reduce Motion move nothing.
        for steps in [cardSteps(from: nil, to: two, isStill: false), cardSteps(from: two, to: two, isStill: false), cardSteps(from: one, to: two, isStill: true)] {
            XCTAssertEqual(steps, [CardStep(ring: 0.64, isClosing: false, saysIt: true, seconds: 0)])
        }
        XCTAssertEqual(cardSteps(from: two, to: closed, isStill: true), [CardStep(ring: nil, isClosing: false, saysIt: true, seconds: 0)])

        // On, and back: one step, slower for a longer way.
        let on = cardSteps(from: one, to: two, isStill: false)
        let back = cardSteps(from: two, to: one, isStill: false)
        XCTAssertEqual(on.map { $0.ring }, [0.64])
        XCTAssertEqual(back.map { $0.ring }, [0.41])
        XCTAssertEqual(on.first?.seconds, back.first?.seconds)
        XCTAssertGreaterThan(try XCTUnwrap(on.first?.seconds), 1)

        // To a closing: full, in the closing's blue and with no number, and then the word.
        let shut = cardSteps(from: two, to: closed, isStill: false)
        XCTAssertEqual(shut.map { $0.ring }, [1, nil])
        XCTAssertEqual(shut.map { $0.isClosing }, [true, false])
        XCTAssertEqual(shut.map { $0.saysIt }, [false, true])
        // And back from one.
        let open = cardSteps(from: closed, to: one, isStill: false)
        XCTAssertEqual(open.map { $0.ring }, [1, 0.41])
        XCTAssertEqual(open.map { $0.isClosing }, [true, false])
        XCTAssertEqual(open.map { $0.saysIt }, [false, true])

        // The highest chance the file can hold leaves a gap, though its number is the one given.
        let most = try chance(0.99)
        XCTAssertEqual(cardSteps(from: one, to: most, isStill: false).map { $0.ring }, [0.95])
        XCTAssertEqual(cardSteps(from: nil, to: most, isStill: true).map { $0.ring }, [0.95])
        XCTAssertEqual(cardSteps(from: closed, to: most, isStill: false).map { $0.ring }, [1, 0.95])

        // Nothing but a closing ever fills it.
        for (from, to) in [(two, late), (late, two), (late, closed), (one, LiveCard.Says.loading), (LiveCard.Says.loading, one)] {
            XCTAssertFalse(cardSteps(from: from, to: to, isStill: false).contains { $0.ring == 1 || $0.isClosing })
        }
    }

    /// The faces a card's height is measured by are all there, and of the longest day.
    func testTheTallestFaces() throws {
        let all = LiveCard.tallest.map(words)
        XCTAssertEqual(all.count, 6)
        XCTAssertEqual(all.first, [">99", "%", "Chance of no school Wednesday", "Offline · Updated 12:00 PM"])
        XCTAssertEqual(all.dropLast().map { $0.first ?? "" }, [">99", "Closed", "Delayed start", "Remote learning", "Early dismissal"])
        XCTAssertEqual(all.last?.first, "Most schools are out for the summer. Chances of no school are back Wednesday, Sep 30.")
        for posted in all.dropFirst().dropLast() {
            XCTAssertEqual(posted.suffix(3), ["Wednesday, September 30", "Posted Wed, Sep 30, 12:00 PM", "Offline · Updated 12:00 PM"])
        }
    }

    // The text that is sent --------------------------------------------------------------------

    private func page(_ now: String, _ closings: ClosingsFile?, _ chances: PredictionsFile?, viewer: String = "America/New_York") throws -> MySchoolModel {
        let record = try self.record()
        return mySchoolModel(MySchoolInput(
            closings: closings, predictions: chances, season: nil, school: record.index, record: record, schoolZone: toldSchoolZone(chances, record: record),
            viewerZone: viewer, now: try at(now)
        ))
    }

    func testTheTextSaysTheNumberAndItsTime() throws {
        XCTAssertEqual(LiveText.button.drawnString, "Text a live update")
        let model = try page("2027-01-11T22:03:00Z", try closings("2027-01-11T22:02:00Z"), try evening(0.41))
        let text = try XCTUnwrap(model.text)
        XCTAssertEqual(text.link, try link())
        XCTAssertEqual(plain(text.line), "Maple Street School: 41% chance of no school Tuesday")
        XCTAssertEqual(plain(text.latest), "As of 5:02 PM. Latest at snowlightmap.com")
        XCTAssertEqual(plain(text.summary), "Maple Street School: 41% chance of no school Tuesday. As of 5:02 PM.")
        // The picture is the live card's own, with its time and the number once.
        XCTAssertEqual(words(text.card), ["41", "%", "Chance of no school Tuesday", "As of 5:02 PM"])
        XCTAssertEqual(text.card.school?.drawnString, "Maple Street School")
        // The page draws none of it.
        XCTAssertFalse(shownTexts(in: model).contains(text.line))
        // On a phone in another zone the school's clock is named, for who gets it.
        let away = try XCTUnwrap(try page("2027-01-11T22:03:00Z", try closings("2027-01-11T22:02:00Z"), try evening(0.41), viewer: "America/Los_Angeles").text)
        XCTAssertEqual(plain(away.latest), "As of 5:02 PM ET. Latest at snowlightmap.com")
    }

    /// A phone without the app may show the words and not the picture: they name the school and the day by themselves, and a
    /// late start's time of posting never reads as when school starts.
    func testTheTextOfEachPostedStatusNamesItsDay() throws {
        for (code, word) in [0: "Closed", 1: "Delayed start", 2: "Remote learning", 3: "Early dismissal"] {
            let text = try XCTUnwrap(try page("2027-01-12T10:50:00Z", try closings("2027-01-12T10:49:00Z", status: code, ago: 7), try chances("2027-01-12T10:30:00Z", tuesday, 0.71, 0.2)).text)
            XCTAssertEqual(plain(text.line), "Maple Street School: \(word) Tue, Jan 12")
            XCTAssertEqual(plain(text.latest), "Posted 5:42 AM. Latest at snowlightmap.com")
            XCTAssertEqual(plain(text.summary), "Maple Street School: \(word) Tue, Jan 12. Posted 5:42 AM.")
            XCTAssertEqual(words(text.card).last, "Posted 5:42 AM")
            XCTAssertFalse([text.line, text.latest, text.summary].contains { plain($0).contains(" at 5:42") })
        }
    }

    func testTheTextIsOfTheDayThePageLeadsWith() throws {
        let row = try closings("2027-01-12T10:49:00Z", status: 0, ago: 7)
        let closed = try XCTUnwrap(try page("2027-01-12T10:50:00Z", row, try chances("2027-01-12T10:30:00Z", tuesday, 0.71, 0.2)).text)
        XCTAssertEqual(closed.link, try link())
        XCTAssertEqual(plain(closed.line), "Maple Street School: Closed Tue, Jan 12")
        XCTAssertEqual(words(closed.card), ["Closed", "Tuesday, January 12", "Posted 5:42 AM"])
        // Posted the evening before: the other day leads, and the card is of it.
        let eve = try XCTUnwrap(try page("2027-01-11T17:00:00Z", try closings("2027-01-11T16:59:00Z", status: 0), nil).text)
        XCTAssertEqual(eve.link, try link())
        // Nothing on file on a Saturday: the next school day's, whose chance shows up in the card.
        let saturday = try XCTUnwrap(try page("2027-01-16T15:12:00Z", try closings("2027-01-16T15:07:00Z"), try chances("2027-01-16T15:00:00Z", "2027-01-16", nil, nil)).text)
        XCTAssertEqual(saturday.link, try link(try XCTUnwrap(nextChance("2027-01-16")).day))
        // Its picture never changes, so it promises nothing that is still to come.
        XCTAssertEqual(plain(saturday.line), "Maple Street School: No closing or delay on file · Mon, Jan 18")
        XCTAssertEqual(plain(saturday.latest), "As of 10:07 AM. Latest at snowlightmap.com")
        XCTAssertEqual(words(saturday.card), ["No closing or delay on file", "Monday, January 18", "As of 10:07 AM"])
        // Nothing said, nothing to text.
        XCTAssertNil(try page("2027-01-12T10:50:00Z", nil, nil).text)
    }
}
