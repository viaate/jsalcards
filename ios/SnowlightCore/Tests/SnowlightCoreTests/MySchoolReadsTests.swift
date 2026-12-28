import Foundation
import XCTest
@testable import SnowlightCore

/// My School's first read, its update line and the line that says the data cannot be reached
/// (route step 8, sheet D's D5 and D6), on fake clocks (State/LiveHold.swift): nothing of the
/// school leads before the first read of both the closings and the predictions file has ended
/// (the site's `settled`), with the closings file answering first and the predictions file late
/// or never; with nothing come by then the screen says it cannot reach its data; a read that
/// fails after a file came keeps it, and the update line goes from "Live" to "Updated" at the
/// moment the site's does (by the file's age, or by how long the app has held it, whatever the
/// wall clock says), or says "Offline"; the screen is woken for the next read, the model's next
/// change and the first reads' timeouts; and with no school, nothing is read (LR-17).
final class MySchoolReadsTests: XCTestCase {
    /// tour-closed: Synthetic Middle School B closed on Tuesday, its closings file made at
    /// 11:50Z (6:50 AM in New York), read at 11:55Z (6:55 AM).
    private func closedInput() throws -> MySchoolInput {
        return try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil), "tour-closed does not decode")
    }

    /// The examples predictions file (tour-chance's).
    private func examples() throws -> PredictionsFile {
        return try XCTUnwrap(parsePredictions(FixtureFile.json("tour/tour-chance.json").fields?["predictions"]))
    }

    /// 2027-01-12T11:55:00Z, tour-closed's moment.
    private let start: Int64 = parseInstant("2027-01-12T11:55:00Z") ?? 0

    /// `ms` after 11:55:00Z on both clocks, the forward one started at 0.
    private func at(_ ms: Int64) -> LiveMoment {
        return LiveMoment(wall: start + ms, monotonic: ms)
    }

    private func words(_ model: MySchoolModel) -> [String] {
        return shownTexts(in: model).map { $0.drawnString }
    }

    private let tabs = ["My School", "Map", "Call it", "Settings"]

    /// The same input with no reads: the fixture as it is, for the next change it has alone.
    private func unread(_ input: MySchoolInput) -> MySchoolInput {
        var plain = input
        plain.reads = nil
        return plain
    }

    /// Before the first reads end, nothing of the school leads or is handed: the tabs alone,
    /// D5's loading at the status page's rest, nothing held and no change of its own.
    func testNothingOfTheSchoolBeforeTheFirstReadsEnd() throws {
        let input = try closedInput().reading(LiveReads(settled: false, online: true, closingsHeldMs: 0))
        let model = mySchoolModel(input)
        XCTAssertEqual(model.lead, .loading)
        // What VoiceOver says for its shapes; no field of the model, since nothing draws it.
        XCTAssertEqual(MySchoolModel.loading, ShownText("Loading"))
        XCTAssertNil(model.header)
        XCTAssertNil(model.callout)
        XCTAssertNil(model.chance)
        XCTAssertNil(model.season)
        XCTAssertNil(model.update)
        XCTAssertEqual(model.held, [])
        XCTAssertEqual(model.rest, .statusOnly)
        XCTAssertNil(model.nextChange)
        XCTAssertEqual(words(model), tabs)
        // The same with no file at all, and with the chance's files: still nothing.
        XCTAssertEqual(mySchoolModel(input.withNoLiveFile()).lead, .loading)
        let chance = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-chance.json"), viewerZone: nil))
        XCTAssertEqual(words(mySchoolModel(chance.reading(LiveReads(settled: false, online: true, closingsHeldMs: 0)))), tabs)
    }

    /// A fixture as it is (no reads) is had whole and settled, and tells no update line: the
    /// pictures of M1 and route step 6 keep their words.
    func testAFixtureAsItIsTellsNoUpdateLine() throws {
        let model = mySchoolModel(try closedInput())
        XCTAssertNil(model.update)
        XCTAssertEqual(model.held, [])
        XCTAssertFalse(words(model).contains { $0.hasPrefix("Live") })
    }

    /// The first reads, the closings file answering first and the predictions file late: the
    /// screen leads with loading until the predictions file's answer, then with the status and
    /// its update line, and the chance beside it in its card.
    func testTheClosingsFileFirstAndThePredictionsFileLate() throws {
        let own = try closedInput()
        let closings = try XCTUnwrap(own.closings)
        var hold = LiveHold()
        for file in LiveFile.always {
            hold.began(file, at: at(0))
        }
        XCTAssertFalse(hold.settled(at: at(0)))
        XCTAssertEqual(hold.untilSettled(at: at(0)), 60_000, "the predictions file's timeout is the longer")
        XCTAssertTrue(hold.take(closings: closings, at: at(1_000)))
        hold.ended(.closings)
        for ms: Int64 in [1_000, 20_000, 44_999] {
            let model = mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(ms)))
            XCTAssertEqual(model.lead, .loading, "at \(ms) ms the predictions file has not answered")
            XCTAssertEqual(words(model), tabs)
        }
        XCTAssertEqual(hold.untilSettled(at: at(1_000)), 59_000)
        XCTAssertTrue(hold.take(predictions: try examples()))
        hold.ended(.predictions)
        XCTAssertTrue(hold.settled(at: at(45_000)))
        XCTAssertEqual(hold.untilSettled(at: at(45_000)), 0)
        let input = hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(45_000))
        XCTAssertEqual(input.schoolZone, "America/Chicago", "the zone the panel tells from the file")
        let model = mySchoolModel(input)
        guard case .posted(let posted) = model.lead else {
            XCTFail("the status leads once the first reads have ended: \(model.lead)")
            return
        }
        XCTAssertEqual(posted.status, .closed)
        XCTAssertEqual(model.update?.drawnString, "Live · 6:50\u{00A0}AM")
        XCTAssertEqual(model.held, [])
        XCTAssertEqual(model.chanceCard?.weekday.drawnString, "Wednesday", "Wednesday's chance in its card under Tuesday's status")
        XCTAssertEqual(model.chance?.delay?.drawnString, "31% chance of a late start instead")
        XCTAssertEqual(model.header?.name?.drawnString, "Synthetic Middle School B")
    }

    /// The predictions file never answers: the first reads settle when its 60 s are up, by
    /// either clock, and the status leads with no chance.
    func testThePredictionsFileNeverAnswers() throws {
        let own = try closedInput()
        var hold = LiveHold()
        hold.began(.closings, at: at(0))
        hold.began(.predictions, at: at(0))
        hold.take(closings: try XCTUnwrap(own.closings), at: at(500))
        hold.ended(.closings)
        hold.take(season: try XCTUnwrap(own.season))
        XCTAssertFalse(hold.settled(at: at(59_999)))
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(59_999))).lead, .loading)
        XCTAssertTrue(hold.settled(at: at(60_000)))
        // The wall clock set back does not hold the timeout off: the forward clock counts it.
        XCTAssertTrue(hold.settled(at: LiveMoment(wall: start - 3_600_000, monotonic: 60_000)))
        // A wall clock that jumped ahead (a sleep) counts too.
        XCTAssertTrue(hold.settled(at: LiveMoment(wall: start + 61_000, monotonic: 2_000)))
        let model = mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(60_000)))
        XCTAssertEqual(model.posted?.status, .closed)
        XCTAssertNil(model.chance)
        XCTAssertEqual(model.held, [])
        XCTAssertEqual(model.update?.drawnString, "Live · 6:50\u{00A0}AM")
        // Its words are the fixture's own (the school's day told by the unread zone, as with no
        // predictions file read, MySchoolChanceTests) and the update line, at the panel's foot.
        XCTAssertEqual(words(model), words(mySchoolModel(own)) + ["Live · 6:50\u{00A0}AM"])
    }

    /// The screen settles once (the site's `settled` is set once, school.ts:1524-1525): first
    /// reads seen past their timeouts by a wall clock that jumped ahead stay given up when the
    /// wall clock is set back, so the loading does not come back; and a first read given up so
    /// while the other's was still on its way counts when that one ends.
    func testTheScreenSettlesOnceWhateverTheWallClockDoesAfter() throws {
        let own = try closedInput()
        var hold = LiveHold()
        hold.began(.closings, at: at(0))
        hold.began(.predictions, at: at(0))
        hold.take(closings: try XCTUnwrap(own.closings), at: at(500))
        hold.ended(.closings)
        // The wall clock jumps ahead past the predictions file's 60 s: settled, the status leads.
        let ahead = LiveMoment(wall: start + 61_000, monotonic: 2_000)
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: ahead)).posted?.status, .closed)
        // Then it is set back: still settled, the status still leads.
        let back = LiveMoment(wall: start + 3_000, monotonic: 3_000)
        XCTAssertTrue(hold.settled(at: back))
        XCTAssertEqual(hold.untilSettled(at: back), 0)
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: back)).posted?.status, .closed, "the loading does not come back")
        // The closings file's first read given up by a wall clock that jumped past its 20 s, the
        // predictions file's still on its way: loading. Set back, the predictions read then
        // ends with nothing: settled, and nothing came, so the data cannot be reached.
        var other = LiveHold()
        other.began(.closings, at: at(0))
        other.began(.predictions, at: at(0))
        let jumped = LiveMoment(wall: start + 21_000, monotonic: 1_000)
        XCTAssertEqual(mySchoolModel(other.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: jumped)).lead, .loading)
        other.ended(.predictions)
        let setBack = LiveMoment(wall: start + 2_000, monotonic: 2_000)
        XCTAssertTrue(other.settled(at: setBack))
        XCTAssertEqual(mySchoolModel(other.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: setBack)).lead, .cantReach(AppWords.cantReach))
    }

    /// Nothing came: both first reads failed. The screen says it cannot reach its data and
    /// hands nothing else, until a read brings a file.
    func testNothingCameSoTheDataCannotBeReached() throws {
        let own = try closedInput()
        var hold = LiveHold()
        hold.began(.closings, at: at(0))
        hold.began(.predictions, at: at(0))
        hold.ended(.closings)
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(20_000))).lead, .loading)
        hold.ended(.predictions)
        let model = mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(60_000)))
        XCTAssertEqual(model.lead, .cantReach(AppWords.cantReach))
        XCTAssertEqual(words(model), tabs + ["Snowlight can’t reach its data right now."])
        XCTAssertNil(model.header)
        XCTAssertNil(model.callout)
        XCTAssertNil(model.update)
        XCTAssertEqual(model.rest, .statusOnly)
        XCTAssertEqual(model, mySchoolModel(own.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))), "the tour's form of it")
        // Offline, the same.
        hold.online = false
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(60_000))).lead, .cantReach(AppWords.cantReach))
        // The next read brings the file: the status leads.
        hold.online = true
        hold.take(closings: try XCTUnwrap(own.closings), at: at(61_000))
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(61_000))).posted?.status, .closed)
    }

    /// A predictions file came and the closings file did not: no chance leads, since the day may well be
    /// called off (the site's `unheard`), and the screen says it cannot reach its data. Once a closings
    /// file has come, of another directory too, the chance leads where it can (D1, with no update line). A read that brings an older predictions file, or the same
    /// one again, takes nothing (`newerPredictions`).
    func testNoChanceLeadsUntilAClosingsFileHasCome() throws {
        let chance = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-chance.json"), viewerZone: nil))
        var hold = LiveHold()
        hold.began(.closings, at: at(0))
        hold.began(.predictions, at: at(0))
        hold.ended(.closings)
        let shown = try XCTUnwrap(chance.predictions)
        XCTAssertTrue(hold.take(predictions: shown))
        hold.ended(.predictions)
        let older = PredictionsFile(generatedAt: "2027-01-12T11:45:00Z", generatedAtMs: shown.generatedAtMs - 5 * 60_000, directory: shown.directory, days: shown.days, districts: [], schools: [], outlooks: [], zones: shown.zones, raw: shown.raw)
        XCTAssertFalse(hold.take(predictions: older), "an older file is not taken")
        XCTAssertFalse(hold.take(predictions: shown), "nor the same file again")
        XCTAssertEqual(hold.predictions, shown)
        let model = mySchoolModel(hold.input(school: chance.school, record: chance.record, viewerZone: chance.viewerZone, at: at(3_000)))
        XCTAssertEqual(model.lead, .cantReach(AppWords.cantReach), "the day may well be called off")
        XCTAssertNil(model.chance)
        // One of another directory says nothing of the school, but the site has answered: the chance leads.
        let own = try XCTUnwrap(chance.closings)
        let other = ClosingsFile(generatedAt: own.generatedAt, generatedAtMs: own.generatedAtMs, directory: DirectoryStamp(generatedOn: "2026-01-01", schools: 10, districts: 5), days: own.days)
        XCTAssertTrue(hold.take(closings: other, at: at(2_000)))
        let told = mySchoolModel(hold.input(school: chance.school, record: chance.record, viewerZone: chance.viewerZone, at: at(3_000)))
        XCTAssertEqual(told.lead, .chance)
        XCTAssertNil(told.update)
        XCTAssertEqual(told.chance?.number.drawnString, "62")
        // On Thursday the file gives neither today nor tomorrow: no chance, and nothing to say.
        let late = LiveMoment(wall: start + 54 * 3_600_000, monotonic: 54 * 3_600_000)
        let none = mySchoolModel(hold.input(school: chance.school, record: chance.record, viewerZone: chance.viewerZone, at: late))
        XCTAssertNil(none.chance)
        XCTAssertEqual(none.lead, .cantReach(AppWords.cantReach))
    }

    /// A read that fails after the closings file came keeps it: the status stays, and its
    /// update line says "Live" up to twenty minutes after the file was made, then "Updated",
    /// from one millisecond on, the model's next change; offline, "Offline · Updated". A read
    /// that brings an older file, or the same one again, takes nothing: the file shown and when
    /// it was first taken stay (`newerClosings`).
    func testAReadThatFailsAfterTheFileCameKeepsIt() throws {
        let own = try closedInput()
        var hold = LiveHold()
        hold.began(.closings, at: at(0))
        hold.began(.predictions, at: at(0))
        hold.take(closings: try XCTUnwrap(own.closings), at: at(0))
        hold.ended(.closings)
        hold.ended(.predictions)
        let turnAt = try XCTUnwrap(parseInstant("2027-01-12T12:10:00Z")) + 1
        let firstInput = hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(0))
        let first = mySchoolModel(firstInput)
        XCTAssertEqual(first.update?.drawnString, "Live · 6:50\u{00A0}AM")
        XCTAssertEqual(first.nextChange, earlier(mySchoolModel(unread(firstInput)).nextChange, turnAt), "shown again when the line stops calling the file live")
        // Every read after it fails: nothing is taken, the file stays.
        for minute: Int64 in 1...14 {
            hold.began(.closings, at: at(minute * 60_000))
            hold.ended(.closings)
            let model = mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(minute * 60_000)))
            XCTAssertEqual(model.posted?.status, .closed, "minute \(minute)")
            XCTAssertEqual(model.update?.drawnString, "Live · 6:50\u{00A0}AM", "minute \(minute)")
        }
        let shown = try XCTUnwrap(own.closings)
        let older = ClosingsFile(generatedAt: "2027-01-12T11:45:00Z", generatedAtMs: shown.generatedAtMs - 5 * 60_000, directory: shown.directory, days: shown.days)
        XCTAssertFalse(hold.take(closings: older, at: at(14 * 60_000)), "an older file is not taken")
        XCTAssertFalse(hold.take(closings: shown, at: at(14 * 60_000)), "nor the same file again")
        XCTAssertEqual(hold.closings, shown)
        XCTAssertEqual(hold.closingsHeld(at: at(14 * 60_000)), 14 * 60_000, "held since it was first taken")
        let edge = mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(15 * 60_000)))
        XCTAssertEqual(edge.update?.drawnString, "Live · 6:50\u{00A0}AM", "twenty minutes old to the millisecond is still live")
        let pastInput = hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(15 * 60_000 + 1))
        let past = mySchoolModel(pastInput)
        XCTAssertEqual(past.update?.drawnString, "Updated 6:50\u{00A0}AM")
        XCTAssertEqual(past.posted?.status, .closed)
        XCTAssertEqual(past.nextChange, mySchoolModel(unread(pastInput)).nextChange, "no live line, no turn of its own")
        hold.online = false
        let offline = mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(60_000)))
        XCTAssertEqual(offline.update?.drawnString, "Offline · Updated 6:50\u{00A0}AM")
        XCTAssertEqual(offline.posted?.status, .closed)
    }

    /// The file held twenty minutes by the forward clock is no longer called live, though the
    /// wall clock, set back, says it is young (freshness.ts `heldFor`); and the model's next
    /// change is the moment the hold runs out when that comes first.
    func testAFileHeldTooLongIsNotLiveWhateverTheWallClockSays() throws {
        let own = try closedInput()
        var hold = LiveHold()
        hold.began(.closings, at: at(0))
        hold.began(.predictions, at: at(0))
        hold.take(closings: try XCTUnwrap(own.closings), at: at(0))
        hold.ended(.closings)
        hold.ended(.predictions)
        let setBack = LiveMoment(wall: start + 5 * 60_000, monotonic: 20 * 60_000 + 1)
        XCTAssertEqual(hold.closingsHeld(at: setBack), 20 * 60_000 + 1)
        let model = mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: setBack))
        XCTAssertEqual(model.update?.drawnString, "Updated 6:50\u{00A0}AM")
        // Held 19 minutes by the forward clock, the wall clock set back 10: live, and the next
        // change is when the hold reaches twenty minutes, sooner than the file's age says.
        let young = LiveMoment(wall: start + 9 * 60_000, monotonic: 19 * 60_000)
        let youngInput = hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: young)
        let live = mySchoolModel(youngInput)
        XCTAssertEqual(live.update?.drawnString, "Live · 6:50\u{00A0}AM")
        XCTAssertEqual(live.nextChange, earlier(mySchoolModel(unread(youngInput)).nextChange, young.wall + 60_000 + 1))
    }

    /// A newer closings file starts a hold of its own (freshness.ts `heldSince`, kept for each
    /// file's `generated_at`, :118-128): file A taken at 11:55Z, a newer file B, made at 12:08Z,
    /// at 12:13Z; at 12:20Z B has been held 7 minutes, the line says "Live" with B's time, and
    /// the model's next change is when B stops being live, by its own stamp (12:28Z).
    func testANewerClosingsFileStartsAHoldOfItsOwn() throws {
        let own = try closedInput()
        let fileA = try XCTUnwrap(own.closings)
        let madeB = try XCTUnwrap(parseInstant("2027-01-12T12:08:00Z"))
        let fileB = ClosingsFile(generatedAt: "2027-01-12T12:08:00Z", generatedAtMs: madeB, directory: fileA.directory, days: fileA.days)
        var hold = LiveHold()
        hold.began(.closings, at: at(0))
        hold.began(.predictions, at: at(0))
        XCTAssertTrue(hold.take(closings: fileA, at: at(0)))
        hold.ended(.closings)
        hold.ended(.predictions)
        XCTAssertTrue(hold.take(closings: fileB, at: at(18 * 60_000)), "a newer file is taken")
        XCTAssertEqual(hold.closings, fileB)
        XCTAssertEqual(hold.closingsHeld(at: at(25 * 60_000)), 7 * 60_000, "held since B was taken, not since A was")
        let input = hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(25 * 60_000))
        let model = mySchoolModel(input)
        XCTAssertEqual(model.posted?.status, .closed)
        XCTAssertEqual(model.update?.drawnString, "Live · 7:08\u{00A0}AM")
        XCTAssertEqual(model.nextChange, earlier(mySchoolModel(unread(input)).nextChange, madeB + 20 * 60_000 + 1))
    }

    /// Under the chance the update line says first that nothing is posted yet (lead R39), and the
    /// season card alone is held; with no viewer's clock it is not told at all.
    func testTheUpdateLineUnderTheChanceAndWithNoViewersClock() throws {
        let chance = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-chance.json"), viewerZone: nil))
        let read = mySchoolModel(chance.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
        XCTAssertEqual(read.lead, .chance)
        XCTAssertEqual(read.update?.drawnString, "Live · 6:50\u{00A0}AM")
        XCTAssertEqual(read.held, [.season])
        XCTAssertEqual(read.freshness?.drawnString, "Not posted yet · Live · 6:50\u{00A0}AM")
        XCTAssertEqual(words(read).suffix(2), ["Not posted yet", "Live · 6:50\u{00A0}AM"], "the two parts of that line last")
        // The words before it are the fixture's own, and on the Why page the day's own call.
        let call = ["Tuesday’s call", "Synthetic District One", "Not posted yet"]
        let before = Array(words(read).dropLast(2))
        let place = try XCTUnwrap(before.firstIndex(of: "Not posted yet"))
        XCTAssertEqual(Array(before[(place - 2)...place]), call)
        XCTAssertEqual(Array(before[..<(place - 2)] + before[(place + 1)...]), words(mySchoolModel(chance)))
        let own = try closedInput()
        let noClock = MySchoolInput(closings: own.closings, predictions: nil, season: own.season, school: own.school, record: own.record, schoolZone: own.schoolZone, viewerZone: nil, now: own.now)
        let model = mySchoolModel(noClock.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
        XCTAssertEqual(model.posted?.status, .closed)
        XCTAssertNil(model.update)
        XCTAssertNil(model.posted?.posted, "no Posted either")
    }

    /// The update line stands at the panel's foot on every page that draws the school (R36:
    /// every part real data can reach is drawn; the owner's answer to question 15): on D6's own
    /// page, on the details form, on the tomorrow form (after 3:30 PM) and where nothing is
    /// posted, its words last, after the fixture's own; and its turn is the model's where it
    /// comes first. A day nothing can be said of has it too, on the school's page with no
    /// status: no lead but the loading's and the can't-reach line's leaves the name out.
    func testTheUpdateLineOnEveryPageThatDrawsTheSchool() throws {
        let settled = LiveReads(settled: true, online: true, closingsHeldMs: 0)
        let own = try closedInput()
        let page = mySchoolModel(own.reading(settled))
        XCTAssertEqual(page.update?.drawnString, "Live · 6:50\u{00A0}AM", "D6's own page")
        XCTAssertEqual(page.held, [])
        for (name, line) in [("tour-details", "Live · 6:50\u{00A0}AM"), ("tour-tomorrow", "Live · 4:12\u{00A0}PM"), ("tour-delayed", "Live · 6:50\u{00A0}AM"), ("tour-nothing", "Live · 10:07\u{00A0}AM")] {
            let fixture = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), "\(name) does not decode")
            let plain = mySchoolModel(fixture)
            let read = mySchoolModel(fixture.reading(settled))
            XCTAssertEqual(read.lead, plain.lead, "\(name): the lead is the fixture's own")
            XCTAssertEqual(read.update?.drawnString, line, name)
            XCTAssertEqual(read.held, plain.held, "\(name): the line is drawn, not held")
            XCTAssertEqual(read.rest, plain.rest, name)
            XCTAssertEqual(words(read), words(plain) + [line], "\(name): the fixture's own words, then the update line")
            let made = try XCTUnwrap(fixture.closings).generatedAtMs
            XCTAssertEqual(read.nextChange, earlier(plain.nextChange, made + 20 * 60_000 + 1), "\(name): shown again when the line stops calling the file live")
        }
        let details = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-details.json"), viewerZone: nil))
        XCTAssertNotNil(mySchoolModel(details).posted?.details, "the details form")
        // Thursday, with Tuesday's file: nothing posted for the day, the line told as "Updated".
        let thursday = MySchoolInput(closings: own.closings, predictions: nil, season: own.season, school: own.school, record: own.record, schoolZone: own.schoolZone, viewerZone: own.viewerZone, now: start + 48 * 3_600_000)
        let quiet = mySchoolModel(thursday.reading(settled))
        guard case .nothing(let shown) = quiet.lead else {
            XCTFail("nothing is posted for Thursday: \(quiet.lead)")
            return
        }
        XCTAssertEqual(shown.day.drawnString, "Thursday, January 14")
        XCTAssertEqual(quiet.update?.drawnString, "Updated Tue, Jan 12, 6:50\u{00A0}AM")
        // The school has no today by any clock (its zone is not known): nothing can be said.
        let nowhere = MySchoolInput(closings: own.closings, predictions: nil, season: own.season, school: own.school, record: own.record, schoolZone: unknownZone, viewerZone: own.viewerZone, now: own.now)
        let unsaid = mySchoolModel(nowhere.reading(settled))
        XCTAssertEqual(unsaid.lead, .held(.unsaid))
        XCTAssertEqual(unsaid.callout, MySchoolModel.Callout(name: ShownText("Synthetic Middle School B"), chip: nil, form: .unlit, school: HomeSchool(id: own.record.id)))
        XCTAssertEqual(words(unsaid), tabs + [
            "Synthetic Middle School B", "Synthetic District One · Grades\u{00A0}6–8", "Synthetic Middle School B",
            "This school year", "2 closed · 1 delayed ", "since Oct 27", "Live · 6:50\u{00A0}AM",
        ], "the school's page, with nothing said of its day")
        // The closings file of another edition of the directory than the record's: the same.
        let edition = MySchoolInput(closings: own.closings, predictions: nil, season: own.season, school: own.school, record: try XCTUnwrap(recordOf(FixtureFile.json("tour/tour-closed.json").fields?["record"]?.fields?["row"], index: own.school, directory: DirectoryStamp(generatedOn: "2026-10-01", schools: 6, districts: 2), shown: "Synthetic Middle School B", districtShown: nil)), schoolZone: own.schoolZone, viewerZone: own.viewerZone, now: own.now)
        XCTAssertEqual(mySchoolModel(edition.reading(settled)).lead, .held(.unsaid), "never that nothing is posted")
    }

    /// The tour's three launches of route step 8 (`-tour.read`): their words, as the words
    /// files hold them.
    func testTheTourReadsWords() throws {
        let own = try closedInput()
        XCTAssertEqual(words(mySchoolModel(own.reading(LiveReads(settled: false, online: true, closingsHeldMs: 0)))), tabs)
        XCTAssertEqual(words(mySchoolModel(own.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))), tabs + ["Snowlight can’t reach its data right now."])
        let live = mySchoolModel(own.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
        XCTAssertEqual(words(live), ["My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "Closed", "Synthetic District One · Grades\u{00A0}6–8", "Synthetic Middle School B", "Closed", "Tuesday, January 12", "Posted 5:42\u{00A0}AM", "Closed today", "This school year", "2 closed · 1 delayed ", "since Oct 27", "Live · 6:50\u{00A0}AM"])
        XCTAssertEqual(live.held, [])
        XCTAssertEqual(live.rest, .statusOnly)
    }

    /// The pace with the first reads (route step 1c's schedule): the screen is woken for the
    /// first reads' timeout, then each minute for the closings file, and once more a quarter
    /// second after the update line stops calling the file live, where it says "Updated".
    func testTheWakesFromTheFirstReadToUpdated() throws {
        let own = try closedInput()
        var schedule = LiveSchedule()
        var hold = LiveHold()
        XCTAssertEqual(schedule.reads(at: at(0)), [.closings, .predictions, .season])
        for file in schedule.reads(at: at(0)) {
            schedule.begin(file, at: at(0))
            hold.began(file, at: at(0))
        }
        hold.take(closings: try XCTUnwrap(own.closings), at: at(1_000))
        hold.ended(.closings)
        schedule.end(.closings, .newer)
        // The predictions file has not answered: woken at the closings file's minute, and the
        // predictions file's 60 s are up then too.
        XCTAssertEqual(hold.nextWake(schedule, nextChange: nil, now: at(1_000)), 59_000)
        XCTAssertEqual(hold.untilSettled(at: at(1_000)), 59_000)
        // Back online at 30 s, the closings file is read again at once, so its next read is at
        // 90 s; the screen still wakes at 60 s, when the predictions file's first read is up.
        var again = schedule
        var held = hold
        again.online()
        for file in again.reads(at: at(30_000)) {
            again.begin(file, at: at(30_000))
            held.began(file, at: at(30_000))
            again.end(file, .unchanged)
            held.ended(file)
        }
        XCTAssertEqual(again.nextWake(nextChange: nil, now: at(30_000)), 60_000, "the closings file's next read")
        XCTAssertEqual(held.nextWake(again, nextChange: nil, now: at(30_000)), 30_000, "the first reads settle first")
        XCTAssertFalse(held.settled(at: at(59_999)))
        XCTAssertTrue(held.settled(at: at(60_000)))
        // The fetcher gives the predictions read up at its 60 s.
        hold.ended(.predictions)
        schedule.end(.predictions, .failed)
        var now: Int64 = 60_000
        var lines: [String] = []
        var wakes: [Int64] = []
        while now <= 16 * 60_000 {
            for file in schedule.reads(at: at(now)) {
                schedule.begin(file, at: at(now))
                hold.began(file, at: at(now))
                hold.ended(file)
                schedule.end(file, .failed)
            }
            let model = mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(now)))
            lines.append(model.update?.drawnString ?? "none")
            let wait = hold.nextWake(schedule, nextChange: model.nextChange, now: at(now))
            XCTAssertGreaterThan(wait, 0)
            now += wait
            wakes.append(now)
        }
        // Woken each minute to 12:10:00, then 251 ms later for the line, then at 12:11:00.
        XCTAssertEqual(Array(wakes.prefix(14)), (2...15).map { Int64($0) * 60_000 })
        XCTAssertEqual(wakes[14], 15 * 60_000 + 251)
        XCTAssertEqual(wakes[15], 16 * 60_000)
        XCTAssertTrue(wakes.contains(15 * 60_000 + 251), "woken just after the line stops calling the file live: \(wakes)")
        XCTAssertEqual(lines.first, "Live · 6:50\u{00A0}AM")
        XCTAssertTrue(lines.contains("Updated 6:50\u{00A0}AM"))
        XCTAssertEqual(lines.firstIndex(of: "Updated 6:50\u{00A0}AM"), wakes.firstIndex(of: 15 * 60_000 + 251).map { $0 + 1 }, "the first line after that wake says Updated")
    }

    /// A file's read that begins again before its first read has ended (the closings file
    /// read again at once when the phone comes back online, which renews a read still on its
    /// way) does not move the first read's timeout: the screen settles 20 s after the first
    /// began, not 20 s after the second (LEAD-RULINGS R35).
    func testAReadBegunAgainDoesNotMoveTheFirstReadsTimeout() throws {
        let own = try closedInput()
        var schedule = LiveSchedule()
        var hold = LiveHold()
        for file in schedule.reads(at: at(0)) {
            schedule.begin(file, at: at(0))
            hold.began(file, at: at(0))
        }
        hold.ended(.predictions)
        schedule.end(.predictions, .failed)
        schedule.online()
        XCTAssertEqual(schedule.reads(at: at(15_000)), [.closings])
        schedule.begin(.closings, at: at(15_000))
        hold.began(.closings, at: at(15_000))
        XCTAssertEqual(hold.firstBegan[.closings], at(0), "only the first read's beginning is kept")
        XCTAssertFalse(hold.settled(at: at(19_999)))
        XCTAssertEqual(hold.untilSettled(at: at(15_000)), 5_000)
        XCTAssertEqual(schedule.nextWake(nextChange: nil, now: at(15_000)), 60_000, "the renewed read's next is a minute on")
        XCTAssertEqual(hold.nextWake(schedule, nextChange: nil, now: at(15_000)), 5_000, "woken when the first read's 20 s are up")
        XCTAssertTrue(hold.settled(at: at(20_000)), "settled at the first read's timeout")
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(19_999))).lead, .loading)
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(20_000))).lead, .cantReach(AppWords.cantReach), "nothing came by then")
        // The renewed read then brings the file: the status leads.
        hold.take(closings: try XCTUnwrap(own.closings), at: at(21_000))
        hold.ended(.closings)
        XCTAssertEqual(mySchoolModel(hold.input(school: own.school, record: own.record, viewerZone: own.viewerZone, at: at(21_000))).posted?.status, .closed)
    }

    /// LR-17's id check: with no value, an empty one, spaces, bytes that are not UTF-8, or an
    /// id the site's check refuses (`parseSchoolId`), there is no school; an id the check takes
    /// is kept as the check gives it back. (The plain tab and no read with none are the kit's:
    /// README, route step 8; this test holds the check alone.)
    func testTheSchoolIsTakenOnlyAsTheSitesIdCheckTakesIt() throws {
        XCTAssertNil(HomeSchool.from(nil))
        XCTAssertNil(HomeSchool.from(Data()))
        XCTAssertNil(HomeSchool.from(Data("   ".utf8)))
        XCTAssertNil(HomeSchool.from(Data([0xFF, 0xFE, 0x30])))
        XCTAssertNil(HomeSchool.from(Data("A1B2C3D".utf8)))
        XCTAssertNil(HomeSchool.from(Data("00000000000".utf8)))
        XCTAssertNil(HomeSchool.from(Data("A1B2-C3D".utf8)))
        XCTAssertEqual(HomeSchool.from(Data("000000000000".utf8))?.id, "000000000000")
        XCTAssertEqual(HomeSchool.from(Data(" a1b2c3d4 ".utf8))?.id, "A1B2C3D4")
    }
}
