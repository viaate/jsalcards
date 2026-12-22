import Foundation
import XCTest
@testable import SnowlightCore

/// The run of the reads with the phone's own copies (State/LiveRun.swift, State/KeptRules.swift), over
/// several runs of the app: the world of LiveRunTests, one for each launch, with the phone's copies
/// handed on from one to the next.
final class KeptRunTests: XCTestCase {
    typealias World = LiveRunTests.World
    typealias Reply = LiveRunTests.Reply
    private let fixtures = RunFiles()

    private func school(_ id: String = "000000000002") throws -> HomeSchool {
        return try fixtures.school(id)
    }

    /// A launch with these copies on the phone, `later` after the usual start.
    private func launch(_ phone: LiveRunTests.Phone, later: Int64 = 0, _ id: String = "000000000002") throws -> World {
        let world = try fixtures.closedWorld()
        world.phone = phone
        world.wallFrom += later
        world.show(try school(id))
        world.run.front(true)
        return world
    }

    /// The phone after a day of the app.
    private func usedPhone() throws -> LiveRunTests.Phone {
        let phone = LiveRunTests.Phone()
        try launch(phone).run(until: 1_000)
        return phone
    }

    private func name(_ world: World) -> String? {
        return world.step.model?.header?.name?.drawnString
    }

    private func isCantReach(_ model: MySchoolModel?) -> Bool {
        if case .cantReach = model?.lead {
            return true
        }
        return false
    }

    private func asked(_ world: World) -> [String] {
        return world.asked.map { $0.name }
    }

    // The records -------------------------------------------------------------------------------

    /// With the school's record on the phone its name is there at once, and "Closed" waits for the
    /// closings file alone: no list, no index, no shard.
    func testARecordOnThePhoneNamesTheSchoolAtOnce() throws {
        let phone = try usedPhone()
        XCTAssertNotNil(phone.files[.record(try school())])
        let world = try launch(phone, later: 60_000)
        world.run(until: 10)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertNil(world.step.model?.callout)
        XCTAssertNil(world.step.model?.season)
        XCTAssertNil(world.step.model?.update)
        world.run(until: 200)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        world.run(until: 300_000)
        XCTAssertTrue(asked(world).allSatisfy { ["closings", "predictions", "season"].contains($0) }, "\(asked(world))")
        XCTAssertFalse(world.run.schoolGone)
    }

    /// The network's list is not asked for before the phone has said whether it has the record; a phone
    /// that does not say is waited for two seconds.
    func testTheListWaitsForThePhonesOwnWord() throws {
        let empty = LiveRunTests.Phone()
        empty.opens = 500
        let world = try launch(empty)
        world.run(until: 499)
        XCTAssertFalse(asked(world).contains("list"))
        world.run(until: 500)
        XCTAssertTrue(asked(world).contains("list"))
        let slow = try usedPhone()
        slow.opens = 9_000
        let other = try launch(slow, later: 60_000)
        other.run(until: 1_999)
        XCTAssertFalse(asked(other).contains("list"))
        other.run(until: 8_000)
        XCTAssertEqual(other.times("list"), [2_000])
        XCTAssertEqual(other.step.model?.posted?.status, .closed)
        // The copy comes after the record was read: it changes nothing.
        other.run(until: 10_000)
        XCTAssertEqual(other.step.model?.posted?.status, .closed)
        XCTAssertEqual(other.run.directory.found, [try school()])
    }

    /// No network at all: the school's name, and under it that the data cannot be reached.
    func testWithNoNetworkTheNameStandsOverTheLine() throws {
        let phone = try usedPhone()
        phone.files[.live(.closings)] = nil
        let world = try launch(phone, later: 60_000)
        world.replies = [:]
        world.run(until: 5_000)
        XCTAssertTrue(isCantReach(world.step.model))
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        XCTAssertNil(world.step.model?.update)
        XCTAssertNil(world.step.model?.callout)
    }

    /// A live file of another directory has the record read again, as one read this launch is; the copy is
    /// then the new one. Until it comes the name stands over the shapes.
    func testANewDirectoryReplacesTheRecordKept() throws {
        let phone = try usedPhone()
        let before = phone.files[.record(try school())]
        let world = try launch(phone, later: 60_000)
        var closings = try fixtures.tour("tour-closed", "closings")
        closings["generated_at"] = "2027-01-12T11:55:30Z"
        closings["directory"] = LiveRunTests.nextEdition
        world.replies["closings"] = Reply(says: .file(fixtures.bytes(closings)))
        world.replies["predictions"] = Reply(says: .nothing)
        world.replies["list"] = Reply(says: .file(fixtures.list(LiveRunTests.nextEdition)))
        world.replies["index"] = Reply(says: .file(fixtures.index(LiveRunTests.nextEdition)))
        world.replies["shard 000000000002"] = Reply(after: 2_000, says: .file(fixtures.shard(LiveRunTests.nextEdition)))
        world.run(until: 1_000)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        world.run(until: 4_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertNotEqual(phone.files[.record(try school())], before)
        XCTAssertEqual(world.run.record?.directory.generatedOn, "2026-12-01")
    }

    /// A record had for a week is shown, and read again; the site's own edition being the same, it is the
    /// same record with a new week before it.
    func testAWeekOldRecordIsReadAgain() throws {
        let phone = try usedPhone()
        let week: Int64 = 7 * 86_400_000 + 60_000
        let world = try launch(phone, later: week)
        world.run(until: 10)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        world.run(until: 1_000)
        XCTAssertEqual(asked(world).filter { !["closings", "predictions", "season"].contains($0) }, ["list", "index", "shard 000000000002"])
        let next = try launch(phone, later: week + 60_000)
        next.run(until: 1_000)
        XCTAssertFalse(asked(next).contains("list"))
        // The week over again with no list to be had: the record stands, and the tries are a minute or more apart.
        let alone = try launch(phone, later: 2 * week + 120_000)
        alone.replies["list"] = Reply(says: .nothing)
        alone.run(until: 200_000)
        XCTAssertEqual(alone.times("list") + alone.times("list again"), [10, 60_110, 120_210])
        XCTAssertNotNil(name(alone))
    }

    /// A copy is no word of the directory's: a school marked as lost is not called found by it. And a
    /// school the directory is found not to have is lost for all its copy.
    func testACopyDoesNotBringALostSchoolBack() throws {
        let phone = try usedPhone()
        let world = try launch(phone, later: 60_000)
        world.run(until: 200)
        XCTAssertEqual(world.run.directory, DirectoryWord())
        let gone = try launch(phone, later: 8 * 86_400_000)
        gone.replies["shard 000000000002"] = Reply(says: .file(fixtures.shard(ids: ["000000000001"])))
        gone.run(until: 5_000)
        XCTAssertEqual(gone.run.directory.lost, try school())
        XCTAssertTrue(gone.run.schoolGone)
        XCTAssertNil(name(gone))
    }

    /// A copy that does not read is deleted, and the app starts as one that has none.
    func testARecordThatDoesNotReadIsAsNone() throws {
        let phone = try usedPhone()
        let item = KeptItem.record(try school())
        let whole = try XCTUnwrap(phone.files[item])
        phone.files[item] = whole.prefix(whole.count / 2)
        let world = try launch(phone, later: 60_000)
        world.run(until: 10)
        XCTAssertNil(phone.files[item])
        XCTAssertNil(name(world))
        world.run(until: 1_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(phone.read(item)?.what, KeptCopy.open(whole, as: item)?.decode()?.what)
    }

    /// Another saved school shown: its own copy, and none of the one before.
    func testAnotherSchoolHasItsOwnRecord() throws {
        let phone = try usedPhone()
        let world = try launch(phone, later: 60_000)
        world.run(until: 1_000)
        world.show(try school("000000000001"))
        world.look()
        XCTAssertNil(name(world))
        world.run(until: 2_000)
        XCTAssertEqual(name(world), "Synthetic Elementary School A")
        XCTAssertNotNil(phone.files[.record(try school("000000000001"))])
        world.show(try school())
        world.run(until: 2_010)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        // Its copy asked for, and the school changed before it came: it says nothing of the next one.
        phone.opens = 50
        world.show(try school("000000000001"))
        world.show(try school())
        world.look()
        world.run(until: 2_060)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
    }

    // The closings and season files --------------------------------------------------------------

    /// A closings file of these days, made at this moment, for the made-up directory.
    private func closings(_ at: String, _ days: [LiveRunTests.Object] = [], edition: LiveRunTests.Object = LiveRunTests.edition) -> Data {
        return fixtures.bytes(["schema_version": 1, "generated_at": at, "directory": edition, "days": days])
    }

    /// The school shown closed on a day, and no other.
    private func closed(_ day: String) -> LiveRunTests.Object {
        return ["day": day, "gaps": [1], "statuses": [0], "announced": [5], "reasons": [NSNull()], "shifts": [Any](), "clocks": [Any]()]
    }

    /// What each step of a world shows, as `watch` tells it.
    private final class Pages {
        var models: [(at: Int64, model: MySchoolModel?)] = []

        init(_ world: World) {
            world.watch = { [unowned self] in self.models.append(($0.now, $0.step.model)) }
        }

        var firstPosted: Int64? {
            return models.first { $0.model?.posted != nil }?.at
        }
    }

    /// PLAN 3.4, the first launch: a whole day of closings on the phone and a newer file with none on the
    /// network. No status is on the screen at any moment, however slow the answer below 4 s, and the phone's
    /// copy is the empty one from then on: the next launch, with no network, has none either.
    func testAnEmptiedFileIsNeverPrecededByWhatItTookBack() throws {
        for wait: Int64 in [50, 1_000, 3_999] {
            let phone = try usedPhone()
            let world = try launch(phone, later: 60_000)
            world.replies["closings"] = Reply(after: wait, says: .file(closings("2027-01-12T11:55:30Z")))
            let pages = Pages(world)
            world.run(until: 120_000)
            XCTAssertFalse(pages.models.isEmpty)
            XCTAssertNil(pages.firstPosted, "\(wait)")
            let next = try launch(phone, later: 240_000)
            next.replies = [:]
            let later = Pages(next)
            next.run(until: 120_000)
            XCTAssertNil(later.firstPosted)
            XCTAssertTrue(isCantReach(next.step.model))
        }
    }

    /// The second: the network silent. For 4 s nothing from the phone, then the status and its age in the
    /// same frame; and the read's answer, when it comes, takes its place.
    func testASilentNetworkIsWaitedForFourSeconds() throws {
        let world = try launch(try usedPhone(), later: 60_000)
        for name in ["closings", "predictions", "season"] {
            world.replies[name] = Reply(says: .never)
        }
        let pages = Pages(world)
        world.run(until: 3_999)
        XCTAssertNil(pages.firstPosted)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        world.run(until: 15_000)
        // The first read began when the phone had been asked, 10 ms in.
        XCTAssertEqual(pages.firstPosted, 4_010)
        for page in pages.models where page.model?.posted != nil {
            XCTAssertEqual(page.model?.age, "Updated 6:50 AM")
        }
        XCTAssertEqual(world.step.model?.posted?.spoken.drawnString, "Closed today")
        XCTAssertNil(world.run.closings, "the map and the game are handed no copy")

        let slow = try launch(try usedPhone(), later: 60_000)
        slow.replies["closings"] = Reply(after: 9_000, says: .file(closings("2027-01-12T11:55:30Z", [closed("2027-01-12")])))
        slow.run(until: 8_000)
        XCTAssertEqual(slow.step.model?.age, "Updated 6:50 AM")
        slow.run(until: 9_100)
        XCTAssertEqual(slow.step.model?.age, "Live \u{b7} 6:55 AM")
    }

    /// The third: the network failing at once. The same, at once.
    func testAFailedReadLetsThePhoneSpeakAtOnce() throws {
        let world = try launch(try usedPhone(), later: 60_000)
        world.replies = [:]
        world.run.online(false)
        let pages = Pages(world)
        world.run(until: 60_000)
        XCTAssertEqual(pages.firstPosted, 110)
        XCTAssertTrue(pages.models.filter { $0.model?.posted != nil }.allSatisfy { $0.model?.age == "Offline \u{b7} Updated 6:50 AM" })
        XCTAssertNotNil(world.step.model?.season)
        // Back online, the live file takes its place.
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:56:00Z")))
        world.replies["predictions"] = Reply(says: .file(fixtures.bytes(try fixtures.tour("tour-chance", "predictions"))))
        world.run.online(true)
        world.run(until: 62_000)
        XCTAssertEqual(world.step.model?.lead, .chance)
        XCTAssertNotNil(world.run.closings)
    }

    /// The very file the phone has, or an older one from a host that lags behind: the copy is held from then
    /// on as any file read is, from when the phone first had it, and only then may the page call it live.
    func testAnAnswerThatIsNoNewerMakesTheCopyTheFileHeld() throws {
        let older = closings("2027-01-12T11:40:00Z")
        for body in [fixtures.bytes(try fixtures.tour("tour-closed", "closings")), older] {
            let world = try launch(try usedPhone(), later: 60_000)
            world.replies["closings"] = Reply(says: .file(body))
            world.run(until: 200)
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
            XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:50 AM")
            XCTAssertEqual(world.run.closings?.generatedAt, "2027-01-12T11:50:00Z")
            // Had since 6:55:00 and a little, whatever this launch: twenty minutes on it is live no more. The file
            // itself is that old five minutes sooner.
            world.run(until: 14 * 60_000 - 1_000)
            XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:50 AM")
            world.run(until: 14 * 60_000 + 1_000)
            XCTAssertEqual(world.step.model?.age, "Updated 6:50 AM")
        }
    }

    /// A copy with nothing for the school's day never says so: the name, and that the data cannot be reached.
    func testACopyNeverSaysThatNothingIsPosted() throws {
        let phone = try usedPhone()
        let first = try launch(phone, later: 60_000)
        first.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z")))
        first.replies["predictions"] = Reply(says: .file(fixtures.bytes(try fixtures.tour("tour-chance", "predictions"))))
        first.run(until: 1_000)
        let world = try launch(phone, later: 120_000)
        world.replies = [:]
        let pages = Pages(world)
        world.run(until: 120_000)
        XCTAssertTrue(isCantReach(world.step.model))
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        for page in pages.models {
            if case .nothing = page.model?.lead {
                XCTFail("nothing posted, at \(page.at)")
            }
        }
        // With the chance of a file read this launch, the page leads with it, by the copy's age; and its Why
        // page does not say that the day's call is not posted yet, which it says beside a file just read.
        let chance = try launch(phone, later: 180_000)
        chance.replies["closings"] = Reply(says: .nothing)
        chance.run(until: 1_000)
        XCTAssertEqual(chance.step.model?.lead, .chance)
        XCTAssertEqual(chance.step.model?.age, "Updated 6:55 AM")
        let said = try XCTUnwrap(chance.step.model?.chance?.details?.why?.moments)
        XCTAssertFalse(said.isEmpty)
        XCTAssertFalse(said.contains { $0.kind == .call })
        let live = try launch(phone, later: 180_000)
        live.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:57:30Z")))
        live.run(until: 1_000)
        XCTAssertEqual(live.step.model?.chance?.details?.why?.moments.contains { $0.kind == .call }, true)
    }

    /// A status is of its day alone: with the app open and no network yesterday's "Closed today" is gone at
    /// midnight, and a launch in the morning has it not, but has what was posted for that very morning.
    func testANightBetween() throws {
        let phone = LiveRunTests.Phone()
        let evening = try launch(phone)
        evening.run(until: 1_000)
        // 11:58 PM in New York, 10:58 PM on the school's own clock, which only the predictions file tells:
        // here none is had, and the day is the one every clock of the contiguous US has.
        let hour: Int64 = 3_600_000
        let late = try launch(phone, later: 7 * hour)
        late.replies = [:]
        let pages = Pages(late)
        late.run(until: 24 * hour)
        XCTAssertEqual(pages.firstPosted, 110)
        XCTAssertEqual(late.step.model?.posted, nil)
        let last = try XCTUnwrap(pages.models.last { $0.model?.posted != nil })
        XCTAssertLessThanOrEqual(late.wallFrom + last.at, parseInstant("2027-01-13T05:00:00Z") ?? 0)
        let morning = try launch(phone, later: 24 * hour)
        morning.replies = [:]
        morning.run(until: 5_000)
        XCTAssertTrue(isCantReach(morning.step.model))
        XCTAssertNotNil(name(morning))
        // The evening's last file had the next day in it.
        let told = try launch(phone, later: 12 * hour)
        told.replies["closings"] = Reply(says: .file(closings("2027-01-12T23:50:00Z", [closed("2027-01-13")])))
        told.run(until: 1_000)
        let next = try launch(phone, later: 24 * hour)
        next.replies = [:]
        next.run(until: 5_000)
        XCTAssertEqual(next.step.model?.posted?.day.drawnString, "Wednesday, January 13")
        XCTAssertEqual(next.step.model?.age, "Updated Tue, Jan 12, 6:50 PM")
    }

    /// The clock set back since the copy was had, or ahead when it was: the copy is from later than now, and
    /// says nothing. A file read then takes its place, though it is made earlier.
    func testAClockSetBack() throws {
        let phone = try usedPhone()
        let world = try launch(phone, later: -3 * 3_600_000)
        world.replies = [:]
        let pages = Pages(world)
        world.run(until: 60_000)
        XCTAssertNil(pages.firstPosted)
        XCTAssertTrue(isCantReach(world.step.model))
        // Set back while the page stands.
        let open = try launch(phone, later: 60_000)
        open.replies = [:]
        open.run(until: 1_000)
        XCTAssertNotNil(open.step.model?.posted)
        open.wallFrom -= 3_600_000
        open.look()
        XCTAssertNil(open.step.model?.posted)
        // And a clock two minutes behind the one before is no clock set back.
        let near = try launch(phone, later: -110_000)
        near.replies = [:]
        near.run(until: 1_000)
        XCTAssertNotNil(near.step.model?.posted)

        let ahead = LiveRunTests.Phone()
        let first = try launch(ahead)
        first.replies["closings"] = Reply(says: .file(closings("2028-01-12T11:50:00Z", [closed("2027-01-12")])))
        first.run(until: 1_000)
        let after = try launch(ahead, later: 60_000)
        after.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z")))
        after.run(until: 1_000)
        XCTAssertNil(after.step.model?.posted)
        XCTAssertEqual(after.run.closings?.generatedAt, "2027-01-12T11:55:30Z")
        XCTAssertEqual(ahead.read(.live(.closings))?.copy.made, parseInstant("2027-01-12T11:55:30Z"))
    }

    /// A closings file kept from another directory than the record's says nothing of the school, and does not have
    /// the record read again: only a file read this launch does.
    func testACopyOfAnotherDirectorySaysNothing() throws {
        let phone = try usedPhone()
        let body = closings("2027-01-12T11:50:00Z", [closed("2027-01-12")], edition: LiveRunTests.nextEdition)
        phone.files[.live(.closings)] = KeptCopy(item: .live(.closings), held: LiveRunTests.start, made: parseInstant("2027-01-12T11:50:00Z"), tag: nil, body: body).sealed()
        let world = try launch(phone, later: 60_000)
        world.replies["closings"] = Reply(says: .nothing)
        world.replies["predictions"] = Reply(says: .nothing)
        world.run(until: 5_000)
        XCTAssertTrue(isCantReach(world.step.model))
        XCTAssertFalse(asked(world).contains("list"))
    }

    /// Where the phone's zone has no clock here, no age can be told, and so no status.
    func testWithNoAgeThereIsNoStatus() throws {
        let world = try launch(try usedPhone(), later: 60_000)
        world.zone = Data("Mars/Olympus".utf8)
        world.replies = [:]
        let pages = Pages(world)
        world.run(until: 5_000)
        XCTAssertNil(pages.firstPosted)
        XCTAssertTrue(isCantReach(world.step.model))
    }

    /// A phone slow to give its copies: the network is asked after 2 s, and what it sent is not undone by a
    /// copy that comes after.
    func testACopyThatComesAfterTheNetwork() throws {
        let phone = try usedPhone()
        phone.opens = 5_000
        let world = try launch(phone, later: 60_000)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z")))
        world.run(until: 20_000)
        XCTAssertEqual(world.times("closings").first, 2_000)
        XCTAssertNil(world.step.model?.posted)
        XCTAssertEqual(world.run.closings?.generatedAt, "2027-01-12T11:55:30Z")
    }

    /// A clock set ahead opens nothing: the 4 s are the phone's own. Put away and back before they are over,
    /// they start again with the read.
    func testTheFourSecondsAreTheReadsOwn() throws {
        let world = try launch(try usedPhone(), later: 60_000)
        for name in ["closings", "predictions", "season"] {
            world.replies[name] = Reply(says: .never)
        }
        world.run(until: 1_000)
        world.wallFrom += 10_000
        world.look()
        XCTAssertNil(world.step.model?.posted)
        world.run.front(false)
        world.look()
        world.sleep(1_800_000, forward: false)
        world.run.front(true)
        let pages = Pages(world)
        world.run(until: 4_900)
        XCTAssertNil(pages.firstPosted)
        world.run(until: 6_000)
        XCTAssertEqual(pages.firstPosted, 5_000)
    }
}

extension MySchoolModel {
    /// The update line with plain spaces, or nil.
    fileprivate var age: String? {
        return update?.drawnString.replacingOccurrences(of: "\u{202f}", with: " ").replacingOccurrences(of: "\u{a0}", with: " ")
    }
}
