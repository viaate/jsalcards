import Foundation
import XCTest
@testable import SnowlightCore

/// What the phone's copies may say of a school that is not the home school (State/KeptPages.swift; lead ruling
/// R40): its row, its card and its page, by My School's own rules and always with the copy's age. The home school
/// is Synthetic Middle School B, the other saved one Synthetic Elementary School A of the same shard.
final class KeptPagesTests: XCTestCase {
    typealias World = LiveRunTests.World
    typealias Reply = LiveRunTests.Reply
    private let fixtures = RunFiles()
    private let home = HomeSchool(id: "000000000002")
    private let other = HomeSchool(id: "000000000001")

    private func closings(_ at: String, _ places: [Int], edition: LiveRunTests.Object = LiveRunTests.edition) -> Data {
        let gaps = places.enumerated().map { $0.offset == 0 ? $0.element : $0.element - places[$0.offset - 1] }
        let day: LiveRunTests.Object = [
            "day": "2027-01-12", "gaps": gaps, "statuses": places.map { _ in 0 }, "announced": places.map { _ in 68 }, "reasons": places.map { _ in NSNull() },
            "shifts": [Any](), "clocks": [Any](),
        ]
        return fixtures.bytes(["schema_version": 1, "generated_at": at, "directory": edition, "days": places.isEmpty ? [] : [day]])
    }

    private func chances(_ at: String) throws -> Data {
        var file = try fixtures.tour("tour-chance", "predictions")
        file["generated_at"] = at
        file["directory"] = LiveRunTests.edition
        return fixtures.bytes(file)
    }

    private func record(_ edition: LiveRunTests.Object = LiveRunTests.edition) throws -> SchoolRecord {
        return try XCTUnwrap(try XCTUnwrap(parseShard(JSONValue.read(fixtures.shard(edition)))).record(of: other.id))
    }

    /// The phone after a launch that read these files.
    private func phone(closings file: Data, predictions: Data? = nil) throws -> LiveRunTests.Phone {
        let phone = LiveRunTests.Phone()
        let world = try fixtures.closedWorld()
        world.phone = phone
        world.replies["closings"] = Reply(says: .file(file))
        world.replies["predictions"] = predictions.map { Reply(says: .file($0)) }
        world.show(home)
        world.run.front(true)
        world.run(until: 1_000)
        return phone
    }

    /// The next launch, a minute later, with no network.
    private func launch(_ phone: LiveRunTests.Phone) throws -> World {
        let world = try fixtures.closedWorld()
        world.phone = phone
        world.wallFrom += 60_000
        world.replies = [:]
        world.show(home)
        world.run.front(true)
        return world
    }

    private var saved: ChosenSchools {
        var all = ChosenSchools()
        all.add(home)
        all.add(other)
        return all
    }

    private func row(_ world: World, _ record: SchoolRecord) throws -> [String] {
        let days = try XCTUnwrap(savedDays(saved, records: [other: record], isOut: { _ in false }, world.fed().forRows))
        return shownTexts(in: try XCTUnwrap(days.others.first)).map { $0.drawnString }
    }

    private func page(_ world: World, _ record: SchoolRecord, online: Bool = true) throws -> MySchoolModel {
        return try XCTUnwrap(schoolPage(other, row: nil, record: record, isMissing: false, isOut: false, in: saved, world.fed(online: online)).model)
    }

    private func words(_ card: MapCard) -> [String] {
        return shownTexts(in: card.says).map { $0.drawnString }
    }

    /// "Closed today" from the phone's copy, in the row, on the card and on the page: not while the first read may
    /// still take it back, and then with its age in the same words, never as live. The page's share text says of when.
    func testAStatusFromACopy() throws {
        let world = try launch(try phone(closings: closings("2027-01-12T11:50:00Z", [0, 1])))
        world.replies["closings"] = Reply(says: .never)
        let record = try self.record()
        world.run(until: 4_009)
        XCTAssertEqual(try row(world, record), ["Synthetic Elementary School A"])
        XCTAssertEqual(try page(world, record).lead, .loading)
        XCTAssertEqual(try page(world, record).header?.name?.drawnString, "Synthetic Elementary School A")
        XCTAssertEqual(mapCard(record, at: MapPlace(lat: 41, lon: -84), world.fed().forRows).says, .loading)
        world.run(until: 4_010)
        XCTAssertEqual(try row(world, record), ["Synthetic Elementary School A", "Closed today", " \u{B7} Posted 5:42\u{A0}AM \u{B7} Updated 6:50\u{A0}AM"])
        XCTAssertEqual(words(mapCard(record, at: MapPlace(lat: 41, lon: -84), world.fed().forRows)),
                       ["Closed today", "Tuesday, January 12 \u{B7} Posted 5:42\u{A0}AM \u{B7} Updated 6:50\u{A0}AM"])
        let shown = try page(world, record)
        XCTAssertEqual(shown.posted?.status, .closed)
        XCTAssertEqual(shown.update?.drawnString, "Updated 6:50\u{A0}AM")
        let share = try XCTUnwrap(shown.share?.text.drawnString)
        XCTAssertTrue(share.contains("As of 6:50\u{A0}AM"), share)
        // What the map and the game are given is still nothing.
        XCTAssertNil(world.run.closings)
        world.run.online(false)
        world.run(until: 4_020)
        XCTAssertEqual(try page(world, record, online: false).update?.drawnString, "Offline \u{B7} Updated 6:50\u{A0}AM")
        XCTAssertEqual(try row(world, record).last, " \u{B7} Posted 5:42\u{A0}AM \u{B7} Offline \u{B7} Updated 6:50\u{A0}AM")
    }

    /// While no closings file has come and the phone has no copy of one, no row, card or page gives a chance: the day
    /// may well be called off. Once one has come, each gives it.
    func testNoChanceBeforeAClosingsFile() throws {
        let record = try self.record()
        let place = MapPlace(lat: 41, lon: -84)
        for answered in [false, true] {
            let world = try fixtures.closedWorld()
            world.replies = ["predictions": Reply(says: .file(try chances("2027-01-12T11:50:00Z")))]
            if answered {
                world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:50:00Z", [])))
            }
            world.show(home)
            world.run.front(true)
            world.run(until: 60_000)
            let shown = try page(world, record)
            let card = mapCard(record, at: place, world.fed().forRows).says
            let line = try row(world, record).joined()
            if answered {
                XCTAssertEqual(shown.lead, .chance)
                XCTAssertTrue(line.contains("%"), line)
                guard case .chance = card else {
                    XCTFail("\(card)")
                    continue
                }
            } else {
                XCTAssertNotNil(world.run.predictions)
                XCTAssertEqual(shown.lead, .cantReach(AppWords.cantReach))
                XCTAssertNil(shown.chance)
                XCTAssertFalse(line.contains("%"), line)
                XCTAssertEqual(card, .cantReach(AppWords.cantReach))
            }
        }
    }

    /// A read that fails lets the copy speak at once, and one that brings a newer file with nothing in it
    /// clears it with no word of it before.
    func testTheReadsEnd() throws {
        let kept = try phone(closings: closings("2027-01-12T11:50:00Z", [0, 1]))
        let record = try self.record()
        let failed = try launch(kept)
        failed.run(until: 110)
        XCTAssertEqual(try row(failed, record).dropFirst().first, "Closed today")
        let cleared = try launch(kept)
        cleared.replies["closings"] = Reply(after: 3_000, says: .file(closings("2027-01-12T11:55:30Z", [])))
        cleared.watch = { world in
            XCTAssertFalse(((try? self.row(world, record)) ?? []).contains("Closed today"), "\(world.now)")
        }
        cleared.run(until: 60_000)
        XCTAssertNil(cleared.run.keptPages, "the network has answered for both")
        XCTAssertEqual(try row(cleared, record).last, "No closing or delay on file")
    }

    /// A copy never says that nothing is posted, of any school: where the home school is closed by the copy and
    /// the other has no row in it, the other's day cannot be reached. Nor does a page of it say "Not posted yet".
    func testACopyNeverSaysThatNothingIsPosted() throws {
        let record = try self.record()
        let world = try launch(try phone(closings: closings("2027-01-12T11:50:00Z", [1])))
        world.watch = { world in
            let said = (try? self.row(world, record)) ?? []
            XCTAssertFalse(said.contains("No closing or delay on file"), "\(world.now)")
        }
        world.run(until: 120_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(try row(world, record).last, "Snowlight can\u{2019}t reach its data right now.")
        guard case .cantReach = try page(world, record).lead else {
            return XCTFail("the page tells the day")
        }
        XCTAssertEqual(try page(world, record).header?.name?.drawnString, "Synthetic Elementary School A")
        // When Snowlight last got through is no word of the school's day.
        XCTAssertEqual(try page(world, record).update?.drawnString, "Updated 6:50\u{A0}AM")
        XCTAssertEqual(try page(world, record).retry?.next, AppWords.triesByItself)
    }

    /// The chance from the phone's copy, with its age, until 90 minutes after its file was made and not a moment
    /// longer; the run looks again at that moment and hands out another word, which is what the rows hear.
    func testAChanceFromACopy() throws {
        let record = try self.record()
        let world = try launch(try phone(closings: closings("2027-01-12T11:50:00Z", []), predictions: try chances("2027-01-12T11:50:00Z")))
        world.run(until: 1_000)
        let said = try row(world, record)
        XCTAssertEqual(said.count, 3)
        XCTAssertTrue(said[1].hasSuffix("%"), "\(said)")
        XCTAssertTrue(said[2].hasSuffix(" \u{B7} Updated 6:50\u{A0}AM"), "\(said)")
        let shown = try page(world, record)
        XCTAssertEqual(shown.lead, .chance)
        XCTAssertNil(shown.posting)
        XCTAssertFalse(try XCTUnwrap(shown.chance?.details?.why?.moments).contains { $0.kind == .call })
        var turns: [Int64] = []
        var last = world.run.keptPages
        world.watch = { world in
            if world.run.keptPages != last {
                last = world.run.keptPages
                turns.append(world.now)
            }
        }
        // 11:50 and 90 minutes is 13:20; the launch began at LiveRunTests.start and a minute.
        let over = try XCTUnwrap(parseInstant("2027-01-12T13:20:00Z")) - world.wallFrom
        world.run(until: over)
        XCTAssertTrue(try row(world, record).contains { $0.hasSuffix("%") })
        world.run(until: over + 1)
        XCTAssertEqual(try row(world, record).last, "Snowlight can\u{2019}t reach its data right now.")
        XCTAssertTrue(turns.contains(over + 1), "\(turns)")
    }

    /// With no record of the home school had, the other's may still be on the phone, and its day is told.
    func testTheHomeSchoolsRecordIsNotHad() throws {
        let kept = try phone(closings: closings("2027-01-12T11:50:00Z", [0, 1]))
        kept.files[.record(home)] = nil
        let world = try launch(kept)
        world.run(until: 1_000)
        XCTAssertNil(world.step.model?.header)
        XCTAssertEqual(try row(world, try record()).dropFirst().first, "Closed today")
    }

    /// Whether the first reads have ended is the files' own word for every other school. A home school posted
    /// closed does not say so while the predictions file is still on its way, and a new home school whose record is
    /// still to come takes nothing back.
    func testTheOtherSchoolsGoByTheFilesAlone() throws {
        let record = try self.record()
        let world = try fixtures.closedWorld()
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:50:00Z", [1])))
        world.replies["predictions"] = Reply(after: 30_000, says: .file(try chances("2027-01-12T11:50:00Z")))
        world.show(home)
        world.run.front(true)
        world.run(until: 29_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(try row(world, record), ["Synthetic Elementary School A"])
        XCTAssertEqual(try page(world, record).lead, .loading)
        world.run(until: 31_000)
        let told = try row(world, record)
        XCTAssertTrue(told.dropFirst().first?.hasSuffix("%") ?? false, "\(told)")
        for name in ["list", "index", "shard 000000000003"] {
            world.replies[name] = Reply(says: .never)
        }
        world.show(HomeSchool(id: "000000000003"))
        world.watch = { world in
            XCTAssertEqual(try? self.row(world, record), told, "\(world.now)")
        }
        world.run(until: 40_000)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertFalse(world.run.settled)
        XCTAssertEqual(try page(world, record).lead, .chance)
    }

    /// Back after a night with the files of the evening: a home school posted closed is shown at once, and of the
    /// other nothing is said until both first reads since have ended, also where the evening's last file was
    /// told of only now, so that it looks newer than what was held.
    func testLastNightsFilesDoNotSayThatNothingIsOnFile() throws {
        let record = try self.record()
        let world = try fixtures.closedWorld()
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:50:00Z", [1])))
        world.replies["predictions"] = Reply(says: .file(try chances("2027-01-12T11:50:00Z")))
        world.show(home)
        world.run.front(true)
        world.run(until: 5_000)
        var before = FilesFromBefore()
        before.front(true, at: LiveMoment(wall: world.moment.wall - 5_000, monotonic: 0))
        world.run.front(false)
        world.look()
        before.front(false, at: world.moment)
        world.sleep(2 * 3_600_000, forward: true)
        world.replies["closings"] = Reply(after: 3_000, says: .file(closings("2027-01-12T13:52:00Z", [1])))
        world.replies["predictions"] = Reply(after: 9_000, says: .unchanged)
        world.run.front(true)
        world.look()
        before.front(true, at: world.moment)
        before.hold(closings: world.run.closings, predictions: world.run.predictions)
        XCTAssertEqual(before.untilSaid(at: world.moment), 0, "by themselves the files look new")
        let back = world.now
        func says() throws -> [String] {
            let files = MapCardInput(
                closings: world.run.closings, predictions: world.run.predictions, zone: world.zone, now: world.moment.wall, settled: world.run.filesSettled,
                saysNothing: before.saysNothing(isFromBefore: world.run.isFromBefore, at: world.moment), chanceIsOver: world.run.chanceIsOver
            )
            let days = try XCTUnwrap(savedDays(saved, records: [other: record], isOut: { _ in false }, files))
            return shownTexts(in: try XCTUnwrap(days.others.first)).map { $0.drawnString }
        }
        XCTAssertTrue(world.run.filesSettled)
        XCTAssertTrue(world.run.isFromBefore)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(try says(), ["Synthetic Elementary School A"])
        // One of the two is no answer for both.
        world.run(until: back + 8_900)
        XCTAssertEqual(world.run.closings?.generatedAt, "2027-01-12T13:52:00Z")
        XCTAssertEqual(try says(), ["Synthetic Elementary School A"])
        world.run(until: back + 9_100)
        XCTAssertFalse(world.run.isFromBefore)
        XCTAssertEqual(try says().last, "No closing or delay on file")
    }

    /// A copy of another directory than the record's says nothing of the school.
    func testAnotherDirectory() throws {
        let world = try launch(try phone(closings: closings("2027-01-12T11:50:00Z", [0, 1])))
        world.run(until: 1_000)
        let record = try self.record(LiveRunTests.nextEdition)
        XCTAssertEqual(try row(world, record).last, "Snowlight can\u{2019}t reach its data right now.")
        XCTAssertNil(try page(world, record).posted)
    }
}

extension LiveRunTests.World {
    /// What the map feed hands the rows, the cards and the pages at this moment (the kit's Map/MapFeed.swift).
    func fed(online: Bool = true) -> SchoolPageInput {
        var isNothing = false
        if case .nothing = step.model?.lead {
            isNothing = true
        }
        let files = MapCardInput(
            closings: run.closings, predictions: run.predictions, zone: zone, now: moment.wall, settled: run.filesSettled, saysNothing: isNothing,
            kept: run.keptPages, forward: moment.monotonic, chanceIsOver: run.chanceIsOver
        )
        return SchoolPageInput(files: files, season: run.season, online: online, heldMs: run.closingsHeld(at: moment))
    }
}
