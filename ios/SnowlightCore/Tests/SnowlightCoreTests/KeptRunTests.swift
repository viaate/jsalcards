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
    /// closings file alone: no index, no shard, and the list once, after it, for the live roots it names.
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
        XCTAssertTrue(asked(world).allSatisfy { ["closings", "predictions", "season", "list"].contains($0) }, "\(asked(world))")
        XCTAssertEqual(world.times("list"), [110])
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
    /// then the new one. Until it comes the phone's own closings file, which goes with the record, tells the closing, with
    /// its age; and with none there the name stands over the shapes.
    func testANewDirectoryReplacesTheRecordKept() throws {
        for hasClosings in [true, false] {
            let phone = try usedPhone()
            if !hasClosings {
                phone.files[.live(.closings)] = nil
            }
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
            if hasClosings {
                XCTAssertEqual(world.step.model?.posted?.status, .closed)
                XCTAssertEqual(world.step.model?.age, "Updated 6:50 AM")
            } else {
                XCTAssertEqual(world.step.model?.lead, .loading)
            }
            XCTAssertEqual(name(world), "Synthetic Middle School B")
            world.run(until: 4_000)
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
            XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:55 AM")
            XCTAssertNotEqual(phone.files[.record(try school())], before)
            XCTAssertEqual(world.run.record?.directory.generatedOn, "2026-12-01")
        }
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
        XCTAssertFalse(asked(next).contains("index"))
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

    /// Home changed, while the app is open, to a school whose record is kept: the list was read this launch, so
    /// neither it nor the school's shard is read again.
    func testHomeChangedToASchoolWhoseRecordIsKept() throws {
        let phone = try usedPhone()
        try launch(phone, later: 60_000, "000000000001").run(until: 1_000)
        XCTAssertNotNil(phone.files[.record(try school("000000000001"))])
        phone.files[.record(try school())] = nil
        let world = try launch(phone, later: 120_000)
        world.run(until: 1_000)
        let before = asked(world).filter { $0.hasPrefix("list") || $0.hasPrefix("index") || $0.hasPrefix("shard") }
        XCTAssertEqual(before, ["list", "index", "shard 000000000002"])
        world.show(try school("000000000001"))
        world.run(until: 300_000)
        XCTAssertEqual(name(world), "Synthetic Elementary School A")
        XCTAssertEqual(asked(world).filter { $0.hasPrefix("list") || $0.hasPrefix("index") || $0.hasPrefix("shard") }, before)
        // Its directory is looked in for a school lost before, by the index in hand.
        world.replies["missing 000000000002"] = Reply(says: .file(fixtures.shard()))
        world.run.look(for: [try school()])
        world.run(until: 301_000)
        XCTAssertEqual(world.run.directory.found, [try school()])
        XCTAssertEqual(asked(world).filter { $0.hasPrefix("list") || $0.hasPrefix("index") }, ["list", "index"])
    }

    /// Home changed to a school the app has the record of, its page being open or its row seen, but the phone has no copy:
    /// its name and its day stand at once, by the record handed on, and its shard is read once more, for the copy.
    /// With no network from then on it stays as it is.
    func testHomeChangedToASchoolWhoseRecordTheAppHas() throws {
        let next = try school("000000000001")
        let record = try XCTUnwrap(try XCTUnwrap(parseShard(JSONValue.read(fixtures.shard()))).record(of: next.id))
        for hasNetwork in [true, false] {
            let phone = try usedPhone()
            let world = try launch(phone, later: 60_000)
            world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z", [closed("2027-01-12", 0)])))
            world.run(until: 1_000)
            let before = asked(world).count
            if !hasNetwork {
                world.replies = [:]
            }
            world.show(next, handed: record)
            world.look()
            XCTAssertEqual(name(world), "Synthetic Elementary School A")
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
            XCTAssertEqual(world.run.directory, DirectoryWord(), "a record handed on is no word of the directory's")
            world.run(until: 30_000)
            XCTAssertEqual(name(world), "Synthetic Elementary School A")
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
            XCTAssertEqual(asked(world).dropFirst(before).contains("shard " + next.id), hasNetwork)
            XCTAssertEqual(phone.files[.record(next)] != nil, hasNetwork)
            XCTAssertEqual(world.times("shard " + next.id).count, hasNetwork ? 1 : 0)
        }
        // One of another school is not taken, nor one of a school whose copy the phone gave first.
        let phone = try usedPhone()
        let world = try launch(phone, later: 60_000)
        world.run.handed(record)
        world.look()
        XCTAssertNil(name(world))
        world.run(until: 1_000)
        world.run.handed(record)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        // Where the phone has a copy that is not old, nothing is read again.
        try launch(phone, later: 60_000, next.id).run(until: 1_000)
        XCTAssertNotNil(phone.files[.record(next)])
        let kept = try launch(phone, later: 120_000)
        kept.run(until: 1_000)
        kept.show(next, handed: record)
        kept.run(until: 60_000)
        XCTAssertEqual(name(kept), "Synthetic Elementary School A")
        XCTAssertEqual(kept.times("shard " + next.id).count, 0)
    }

    /// A saved school the directory had lost is looked for at each launch, as with nothing kept: the look that
    /// failed before is made again, though the record of the school shown is the phone's own copy. Where none
    /// is lost, or the only one is the school shown, the index is not read.
    func testASchoolLostBeforeIsLookedForWithARecordKept() throws {
        let phone = try usedPhone()
        let lost = try school("000000000001")
        for (n, reply) in [Reply(says: .nothing), Reply(says: .file(fixtures.shard()))].enumerated() {
            let world = try launch(phone, later: Int64(n + 1) * 60_000)
            world.replies["missing 000000000001"] = reply
            world.run.look(for: [lost])
            world.run(until: 30_000)
            XCTAssertEqual(asked(world).filter { !["closings", "predictions", "season"].contains($0) }, ["list", "index", "missing 000000000001"])
            XCTAssertEqual(world.times("list"), [110], "after the closings file")
            XCTAssertEqual(world.run.directory.found, n == 0 ? [] : [lost])
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
        }
        for none in [[], [try school()]] {
            let world = try launch(phone, later: 180_000)
            world.run.look(for: none)
            world.run(until: 300_000)
            XCTAssertFalse(asked(world).contains("index"))
        }
        // An index that does not come is asked for again a minute later, from the list.
        let slow = try launch(phone, later: 240_000)
        slow.replies["index"] = Reply(says: .nothing)
        slow.replies["missing 000000000001"] = Reply(says: .file(fixtures.shard()))
        slow.run.look(for: [lost])
        slow.run(until: 1_000)
        XCTAssertEqual(slow.times("index"), [210])
        slow.replies["index"] = Reply(says: .file(fixtures.index()))
        slow.run(until: 120_000)
        XCTAssertEqual(slow.times("list again"), [60_310])
        XCTAssertEqual(slow.run.directory.found, [lost])
        // A list of another directory than the record's is no way to it: the live files tell of a new one.
        let other = try launch(phone, later: 300_000)
        other.replies["list"] = Reply(says: .file(fixtures.list(LiveRunTests.nextEdition)))
        other.run.look(for: [lost])
        other.run(until: 300_000)
        XCTAssertEqual(asked(other).filter { !["closings", "predictions", "season"].contains($0) }, ["list"])
    }

    /// A new directory met while the index of the one before is on its way, for a school lost before: the list is
    /// read again at once, and the school is looked for in the new one.
    func testANewDirectoryWhileALostSchoolIsLookedFor() throws {
        let phone = try usedPhone()
        let world = try launch(phone, later: 60_000)
        let next = LiveRunTests.nextEdition
        world.replies["predictions"] = Reply(after: 500, says: .file(try chances("2027-01-12T11:55:40Z", edition: next)))
        world.replies["closings"] = Reply(says: .nothing)
        world.replies["index"] = Reply(after: 1_000, says: .file(fixtures.index()))
        world.replies["missing 000000000001"] = Reply(says: .file(fixtures.shard(next)))
        world.run.look(for: [try school("000000000001")])
        world.run(until: 500)
        XCTAssertEqual(world.times("index"), [210])
        world.replies["list"] = Reply(says: .file(fixtures.list(next)))
        world.replies["index"] = Reply(says: .file(fixtures.index(next)))
        world.replies["shard 000000000002"] = Reply(says: .file(fixtures.shard(next)))
        world.run(until: 2_000)
        XCTAssertEqual(world.times("list") + world.times("list again"), [110, 510])
        XCTAssertEqual(world.run.record?.directory.generatedOn, "2026-12-01")
        XCTAssertEqual(world.run.directory.found, [try school(), try school("000000000001")])
    }

    // The closings and season files --------------------------------------------------------------

    /// A closings file of these days, made at this moment, for the made-up directory.
    private func closings(_ at: String, _ days: [LiveRunTests.Object] = [], edition: LiveRunTests.Object = LiveRunTests.edition) -> Data {
        return fixtures.bytes(["schema_version": 1, "generated_at": at, "directory": edition, "days": days])
    }

    /// The school shown closed on a day, or the one at another place in the directory, and no other.
    private func closed(_ day: String, _ place: Int = 1) -> LiveRunTests.Object {
        return ["day": day, "gaps": [place], "statuses": [0], "announced": [5], "reasons": [NSNull()], "shifts": [Any](), "clocks": [Any]()]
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
            XCTAssertEqual(next.step.model?.lead, .chance)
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
            let phone = try usedPhone()
            let world = try launch(phone, later: 60_000)
            world.replies["closings"] = Reply(says: .file(body))
            world.run(until: 200)
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
            // The copy on the phone, written again where the very file came, keeps the moment it was first had.
            let copy = KeptCopy.open(try XCTUnwrap(phone.files[KeptItem.live(.closings)]), as: KeptItem.live(.closings))
            XCTAssertEqual(copy?.held, LiveRunTests.start + 110)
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
        phone.files[.live(.predictions)] = nil
        let world = try launch(phone, later: 120_000)
        world.replies = [:]
        let pages = Pages(world)
        world.run(until: 120_000)
        XCTAssertTrue(isCantReach(world.step.model))
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        XCTAssertEqual(world.step.model?.age, "Updated 6:55 AM", "when Snowlight last got through")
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
        XCTAssertNil(world.step.model?.update)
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

    /// The clock set back since a file was had, the file itself made before now, and a host that lags one file
    /// behind: the phone's newer file stands, on the page and on the phone, and what it took back is not told as
    /// live.
    func testAClockSetBackAndAHostThatLags() throws {
        let phone = LiveRunTests.Phone()
        let first = try launch(phone, later: 3_600_000)
        first.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:52:00Z")))
        first.replies["predictions"] = Reply(says: .file(try chances("2027-01-12T11:52:00Z")))
        first.run(until: 1_000)
        XCTAssertEqual(first.run.predictions?.generatedAt, "2027-01-12T11:52:00Z")
        let kept = phone.files
        let world = try launch(phone)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:50:00Z", [closed("2027-01-12")])))
        world.replies["predictions"] = Reply(says: .file(try chances("2027-01-12T11:50:00Z")))
        let pages = Pages(world)
        world.run(until: 50_000)
        XCTAssertNil(pages.firstPosted)
        XCTAssertEqual(world.run.closings?.generatedAt, "2027-01-12T11:52:00Z")
        XCTAssertEqual(world.run.predictions?.generatedAt, "2027-01-12T11:52:00Z")
        XCTAssertEqual(phone.files[.live(.closings)], kept[.live(.closings)])
        XCTAssertEqual(phone.files[.live(.predictions)], kept[.live(.predictions)])
    }

    /// The made-up district's predictions file, made at this moment, of this directory.
    private func chances(_ at: String, edition: LiveRunTests.Object = LiveRunTests.edition) throws -> Data {
        var file = try fixtures.tour("tour-chance", "predictions")
        file["generated_at"] = at
        file["directory"] = edition
        return fixtures.bytes(file)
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
        XCTAssertFalse(asked(world).contains("index"))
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

    /// A clock set ahead opens nothing: the 4 s are the phone's own.
    func testTheFourSecondsAreTheReadsOwn() throws {
        let world = try launch(try usedPhone(), later: 60_000)
        for name in ["closings", "predictions", "season"] {
            world.replies[name] = Reply(says: .never)
        }
        world.run(until: 1_000)
        world.wallFrom += 10_000
        world.look()
        XCTAssertNil(world.step.model?.posted)
        // Nor does one set so far ahead that the read is given up for its time, and another begun.
        world.wallFrom += 21_000
        world.look()
        XCTAssertEqual(world.times("closings").count, 1)
        world.run(until: 3_900)
        XCTAssertGreaterThan(world.times("closings").count, 1)
        XCTAssertNil(world.step.model?.posted)
        world.run(until: 4_010)
        XCTAssertNotNil(world.step.model?.posted)
    }

    /// Put away and back before the 4 s are over, they start again with the read.
    func testTheFourSecondsStartAgainWithTheRead() throws {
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

    // The predictions file, the tags and the roots ------------------------------------------------

    /// The phone after a launch with nothing posted for the school and a chance for its day, each file with a
    /// tag, asked of both roots.
    private func chancePhone() throws -> LiveRunTests.Phone {
        let phone = LiveRunTests.Phone()
        try chanceLaunch(phone).run(until: 1_000)
        XCTAssertEqual(phone.files.count, 4)
        return phone
    }

    private func chanceLaunch(_ phone: LiveRunTests.Phone, later: Int64 = 0) throws -> World {
        let world = try fixtures.closedWorld()
        world.run = RootedRun(pair: LiveRootPair.built)
        world.phone = phone
        world.wallFrom += later
        world.tags = ["closings": Data("\"c\"".utf8), "predictions": Data("\"p\"".utf8), "season": Data("\"s\"".utf8)]
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:50:00Z")))
        world.show(try school())
        world.run.front(true)
        return world
    }

    /// A file the phone has goes to its host with its tag, once the phone has given it; the word that it has
    /// not changed is all it then costs, and makes the copy the file held.
    func testAnUnchangedFileCostsNothing() throws {
        let phone = try chancePhone()
        phone.opens = 400
        let world = try chanceLaunch(phone, later: 60_000)
        for name in ["closings", "predictions", "season"] {
            world.replies[name] = Reply(says: .unchanged)
        }
        world.run(until: 399)
        XCTAssertEqual(asked(world), [])
        world.run(until: 1_000)
        XCTAssertEqual(asked(world).sorted(), ["closings", "list", "predictions", "season"])
        XCTAssertEqual(world.tagged.count, 3)
        XCTAssertEqual(world.step.model?.lead, .chance)
        XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:50 AM")
        XCTAssertNotNil(world.run.predictions)
        XCTAssertNotNil(world.run.closings)
        XCTAssertNotNil(world.run.season)
        // Unchanged again a minute on, still by the same tag.
        world.run(until: 61_000)
        XCTAssertEqual(world.tagged.filter { $0.name == "closings" }.count, 2)
    }

    /// A copy's tag goes to the root that gave it and to no other; the file comes whole from any other, and
    /// from then on its tag is the one every read of it goes by.
    func testACopysTagGoesOnlyToItsOwnRoot() throws {
        let phone = LiveRunTests.Phone()
        let filtered = try chanceLaunch(phone)
        let bodies = filtered.replies
        for name in ["closings", "predictions", "season"] {
            filtered.second[name] = bodies[name]
            filtered.replies[name] = Reply(says: .blocked)
        }
        filtered.run(until: 5_000)
        XCTAssertEqual(phone.read(.live(.predictions))?.copy.tag?.root, .second)
        // The next launch on a good network asks the first root: no tag.
        let open = try chanceLaunch(phone, later: 60_000)
        open.run(until: 1_000)
        XCTAssertEqual(open.tagged.count, 0)
        XCTAssertEqual(phone.read(.live(.predictions))?.copy.tag?.root, .first)
        // And on the filtered one again: the first root's tag goes to the first alone.
        let again = try chanceLaunch(phone, later: 120_000)
        for name in ["closings", "predictions", "season"] {
            again.second[name] = bodies[name]
            again.replies[name] = Reply(says: .blocked)
        }
        again.run(until: 5_000)
        XCTAssertFalse(again.tagged.isEmpty)
        XCTAssertFalse(again.tagged.contains { $0.name.hasPrefix("second") }, "\(again.tagged)")
        XCTAssertEqual(phone.read(.live(.closings))?.copy.tag?.root, .second)
    }

    /// The live files moved to other roots since the last launch, and the old ones gone: the site's list, which a
    /// record kept on the phone gives no other reason to read, says where they are.
    func testRootsThatMovedAreFoundWithARecordKept() throws {
        let world = try chanceLaunch(try chancePhone(), later: 60_000)
        let live: LiveRunTests.Object = [
            "root": LiveRootsTests.web("live.snow.test/v1/"), "fallback": LiveRootsTests.web("status.snow.test/live/v1/"),
        ]
        var list = try XCTUnwrap(JSONSerialization.jsonObject(with: fixtures.list()) as? LiveRunTests.Object)
        list["live"] = live
        world.replies["list"] = Reply(says: .file(fixtures.bytes(list)))
        world.replies["closings"] = Reply(says: .nothing)
        world.run(until: 900)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z")))
        world.run(until: 5_000)
        XCTAssertEqual(world.hosts["closings"], ["viaate.github.io", "live.snow.test"])
        XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:55 AM")
    }

    /// With no network the chance is told from the copies, with their age, until 90 minutes after its file was
    /// made, 7:30:00 in New York, and by a clock set back not a moment longer.
    func testAChanceIsGoneNinetyMinutesAfterItsFile() throws {
        for back: Int64 in [0, 45 * 60_000] {
            let world = try chanceLaunch(try chancePhone(), later: 60_000)
            world.replies = [:]
            world.run.online(false)
            let pages = Pages(world)
            world.run(until: 60_000)
            XCTAssertEqual(world.step.model?.lead, .chance)
            XCTAssertEqual(world.step.model?.chance?.number.drawnString, "62")
            XCTAssertEqual(world.step.model?.age, "Offline \u{b7} Updated 6:50 AM")
            XCTAssertNil(world.run.predictions)
            XCTAssertEqual(pages.models.first { $0.model?.lead == .chance }?.at, 210, "both roots have failed")
            // The school's own day is under way at 8:30 in New York, long after.
            world.wallFrom -= back
            world.look()
            let end: Int64 = 34 * 60_000
            world.run(until: end)
            if back == 0 {
                XCTAssertEqual(world.step.model?.lead, .chance)
            }
            world.run(until: end + 1)
            XCTAssertTrue(isCantReach(world.step.model))
            XCTAssertNotNil(name(world))
        }
    }

    /// A launch with the phone's clock two hours ahead, then the clock right again: the copy is as none until the network
    /// answers, and then its chance is as old as its file, not as that clock said. So it is by the word that the
    /// file has not changed and by the same file sent again, for My School and for the other schools.
    func testACopyHadByAClockThatWasAhead() throws {
        for isUnchanged in [true, false] {
            let phone = LiveRunTests.Phone()
            try chanceLaunch(phone, later: 2 * 3_600_000).run(until: 1_000)
            let world = try chanceLaunch(phone, later: 60_000)
            if isUnchanged {
                for name in ["closings", "predictions", "season"] {
                    world.replies[name] = Reply(after: 1_000, says: .unchanged)
                }
            }
            if isUnchanged {
                world.run(until: 900)
                XCTAssertNotEqual(world.step.model?.lead, .chance)
            }
            world.run(until: 5_000)
            XCTAssertEqual(world.step.model?.lead, .chance)
            XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:50 AM")
            XCTAssertFalse(world.run.chanceIsOver)
            // And no longer than 90 minutes after its file was made.
            world.replies = [:]
            let end: Int64 = 34 * 60_000
            world.run(until: end)
            XCTAssertEqual(world.step.model?.lead, .chance)
            world.run(until: end + 1)
            XCTAssertNotEqual(world.step.model?.lead, .chance)
            XCTAssertTrue(world.run.chanceIsOver)
        }
    }

    /// The app opened with the phone's clock two hours ahead, which has every chance over, and the clock put right
    /// while it stays open: at the predictions file's next answer, five minutes on at most, the chance is there,
    /// as old as its file, whether the host says that the file has not changed or sends the same one again.
    func testAClockPutRightWhileTheAppIsOpen() throws {
        for isUnchanged in [true, false] {
            let world = try chanceLaunch(LiveRunTests.Phone(), later: 2 * 3_600_000)
            world.run(until: 5_000)
            XCTAssertNotEqual(world.step.model?.lead, .chance)
            XCTAssertTrue(world.run.chanceIsOver)
            world.wallFrom -= 2 * 3_600_000
            if isUnchanged {
                for name in ["closings", "predictions", "season"] {
                    world.replies[name] = Reply(says: .unchanged)
                }
            }
            world.run(until: 306_000)
            XCTAssertEqual(world.step.model?.lead, .chance)
            XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:50 AM")
            XCTAssertFalse(world.run.chanceIsOver)
            // And no longer than 90 minutes after its file was made.
            let end: Int64 = 35 * 60_000
            world.run(until: end)
            XCTAssertEqual(world.step.model?.lead, .chance)
            world.run(until: end + 1)
            XCTAssertNotEqual(world.step.model?.lead, .chance)
            XCTAssertTrue(world.run.chanceIsOver)
        }
    }

    /// A right clock set back by two hours while the app is open, and the network answering all along: the clock cannot be
    /// told from one that was ahead, but 90 minutes after the phone had the file its chance is over all the same.
    func testAClockSetBackKeepsNoChanceForLongerThanItWasHad() throws {
        let world = try chanceLaunch(LiveRunTests.Phone())
        world.run(until: 20 * 60_000)
        XCTAssertEqual(world.step.model?.lead, .chance)
        world.wallFrom -= 2 * 3_600_000
        world.run(until: 89 * 60_000)
        XCTAssertFalse(world.run.chanceIsOver)
        world.run(until: 91 * 60_000)
        XCTAssertTrue(world.run.chanceIsOver)
        XCTAssertNotEqual(world.step.model?.lead, .chance)
    }

    /// With the closings file just read and the predictions file on its way, the chance is told from the copy
    /// meanwhile, and the page is not called live for it; the word that the file has not changed makes it so.
    func testAChanceFromACopyBesideAFileJustRead() throws {
        let world = try chanceLaunch(try chancePhone(), later: 60_000)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z")))
        world.replies["predictions"] = Reply(after: 20_000, says: .unchanged)
        let pages = Pages(world)
        world.run(until: 5_000)
        XCTAssertEqual(pages.models.first { $0.model?.lead == .chance }?.at, 110)
        XCTAssertEqual(world.step.model?.age, "Updated 6:55 AM")
        world.run(until: 21_000)
        XCTAssertEqual(world.step.model?.lead, .chance)
        XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:55 AM")
        // Posted, by the file just read: live at once, with no card told from the copy beside it.
        let posted = try chanceLaunch(try chancePhone(), later: 60_000)
        posted.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z", [closed("2027-01-12")])))
        posted.replies["predictions"] = Reply(says: .never)
        posted.run(until: 5_000)
        XCTAssertEqual(posted.step.model?.age, "Live \u{b7} 6:55 AM")
        XCTAssertNotNil(posted.step.model?.posted)
        XCTAssertNil(posted.step.model?.chanceCard)
        // And a copy that gives no chance now has nothing said for it: the page waits for the file.
        let old = try chanceLaunch(try chancePhone(), later: 3 * 3_600_000)
        old.replies["closings"] = Reply(says: .file(closings("2027-01-12T14:54:30Z")))
        old.replies["predictions"] = Reply(says: .never)
        old.run(until: 5_000)
        XCTAssertEqual(old.step.model?.lead, .loading)
        XCTAssertNotNil(name(old))
    }

    /// What the game is told, as the root view tells it: whether this launch's own first reads have ended, whatever
    /// leads My School meanwhile.
    private func game(_ world: World) throws -> CallItModel {
        let reads = CallItReads(
            closings: world.run.closings, predictions: world.run.predictions, season: world.run.season, record: world.run.record, settled: world.run.settled,
            chanceIsOver: world.run.chanceIsOver, days: world.run.dayWords
        )
        return callItModel(CallItBook(), try XCTUnwrap(reads.input(phoneZone: world.zone, now: world.moment.wall, closingsHeldMs: world.run.closingsHeld(at: world.moment))))
    }

    /// While My School is told from a copy and a read of this launch is still on its way, the rest of the app is
    /// not told that the first reads have ended: the game asks nothing and says nothing, as with no copies at all.
    func testTheGameWaitsForThisLaunchsOwnReads() throws {
        for hasCopies in [true, false] {
            for isClosingsSlow in [false, true] {
                let phone = try chancePhone()
                if !hasCopies {
                    phone.files[.live(.closings)] = nil
                    phone.files[.live(.predictions)] = nil
                }
                let world = try chanceLaunch(phone, later: 60_000)
                world.replies["predictions"] = Reply(after: 30_000, says: .file(try chances("2027-01-12T11:55:30Z")))
                if isClosingsSlow {
                    world.replies["closings"] = Reply(after: 15_000, says: .file(closings("2027-01-12T11:55:30Z")))
                }
                world.watch = { world in
                    XCTAssertEqual(world.run.settled, world.run.closings != nil && world.run.predictions != nil, "\(world.now)")
                }
                world.run(until: 5_000)
                XCTAssertEqual(world.step.model?.lead == .chance, hasCopies)
                XCTAssertFalse(world.run.settled)
                XCTAssertNil(try game(world).question)
                XCTAssertNil(try game(world).line)
                world.run(until: 31_000)
                XCTAssertTrue(world.run.settled)
                // 5:55 AM at the school: Wednesday's pick comes once Tuesday's own chance is over.
                XCTAssertEqual(try game(world).line?.drawnString, "Your next pick shows up here later today.")
            }
        }
        // With both reads failed they have ended, though the page still has the copy's chance.
        let none = try chanceLaunch(try chancePhone(), later: 60_000)
        none.replies = [:]
        none.run(until: 5_000)
        XCTAssertEqual(none.step.model?.lead, .chance)
        XCTAssertTrue(none.run.settled)
        XCTAssertEqual(try game(none).line, AppWords.cantReach)
        // A status posted for the day waits for nothing of the chance on the page. The game does: it could name no
        // day for the next pick, and would ask for one as the chance's file comes.
        let posted = try chanceLaunch(try chancePhone(), later: 60_000)
        posted.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z", [closed("2027-01-12")])))
        posted.replies["predictions"] = Reply(says: .never)
        posted.run(until: 5_000)
        XCTAssertEqual(posted.step.model?.posted?.status, .closed)
        XCTAssertFalse(posted.run.settled)
        XCTAssertFalse(posted.run.filesSettled)
        XCTAssertNil(try game(posted).line)
        posted.run(until: 61_000)
        XCTAssertTrue(posted.run.settled, "the read is given up after its minute")
        XCTAssertTrue(posted.run.filesSettled)
        XCTAssertEqual(try game(posted).line?.drawnString, "Your next pick shows up here the day before school.")
        // With no record yet, or no school, no first reads have ended.
        let empty = try chanceLaunch(LiveRunTests.Phone())
        empty.replies["list"] = Reply(says: .never)
        empty.run(until: 5_000)
        XCTAssertFalse(empty.run.settled)
        posted.show(nil)
        posted.look()
        XCTAssertFalse(posted.run.settled)
    }

    /// Only the chance still to come: the name, how new the closings file is and nothing of the day; the page
    /// is looked at again when that line stops saying "Live".
    func testThePageWhileTheChanceIsOnItsWay() throws {
        let phone = try chancePhone()
        phone.files[.live(.predictions)] = nil
        let world = try chanceLaunch(phone, later: 60_000)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:36:02Z")))
        world.replies["predictions"] = Reply(after: 30_000, says: .file(fixtures.bytes(try fixtures.tour("tour-chance", "predictions"))))
        phone.files[.live(.closings)] = nil
        world.run(until: 100)
        XCTAssertNil(world.step.model?.update)
        world.run(until: 1_000)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        XCTAssertEqual(world.step.model?.age, "Live \u{b7} 6:36 AM")
        // The closings file has no row for the day and is live, and still "Not posted yet" waits (lead ruling
        // R40): the page that follows may have no chance to say it under.
        XCTAssertNil(world.step.model?.posting)
        XCTAssertNil(world.step.model?.callout)
        XCTAssertNil(world.step.model?.season)
        // Twenty minutes after 11:36:02 is 11:56:02, 2 s into this launch.
        world.run(until: 2_500)
        XCTAssertEqual(world.step.model?.age, "Updated 6:36 AM")
        world.run(until: 31_000)
        XCTAssertEqual(world.step.model?.lead, .chance)
        // With the closings file of another directory there is nothing to say how new it is of.
        let other = try chanceLaunch(phone, later: 60_000)
        other.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z", edition: LiveRunTests.nextEdition)))
        other.replies["predictions"] = Reply(says: .never)
        other.replies["list"] = Reply(says: .never)
        phone.files[.live(.predictions)] = nil
        other.run(until: 2_000)
        XCTAssertEqual(other.step.model?.lead, .loading)
        XCTAssertNil(other.step.model?.update)
    }

    /// No chance before the first read of the closings file has ended: a status it is about to bring may stand
    /// against it.
    func testNoChanceBeforeTheClosingsFile() throws {
        let world = try chanceLaunch(try chancePhone(), later: 60_000)
        world.replies["predictions"] = Reply(says: .never)
        world.replies["closings"] = Reply(after: 3_000, says: .file(closings("2027-01-12T11:55:30Z", [closed("2027-01-12")])))
        let pages = Pages(world)
        world.run(until: 10_000)
        XCTAssertFalse(pages.models.contains { $0.model?.lead == .chance })
        XCTAssertEqual(pages.firstPosted, 3_010)
    }

    /// A copy with nothing to say now is asked again the moment the day turns: what it has for the day after tomorrow
    /// is tomorrow's at midnight on the school's clock, and is on the page then, not at the next read.
    func testACopySpeaksAsItsDayComes() throws {
        let phone = try chancePhone()
        let evening = try chanceLaunch(phone, later: 60_000)
        evening.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z", [closed("2027-01-14")])))
        evening.run(until: 1_000)
        // 11:30:20 PM on the school's clock.
        let world = try chanceLaunch(phone, later: (parseInstant("2027-01-13T05:30:20Z") ?? 0) - LiveRunTests.start)
        world.replies = [:]
        world.run(until: 29 * 60_000)
        XCTAssertTrue(isCantReach(world.step.model))
        world.run(until: 29 * 60_000 + 40_300)
        guard case .other(let other)? = world.step.model?.lead else {
            return XCTFail("not told by midnight")
        }
        XCTAssertEqual(other.day.drawnString, "Thursday, January 14")
    }

    /// The school's own clock comes with the copy too: what is posted for tomorrow leads from 3:30 PM there,
    /// where without it the page could not say whose day it is.
    func testTheSchoolsClockComesWithTheCopy() throws {
        let phone = try chancePhone()
        // 10:45 PM in New York, 9:45 PM on the school's clock: not one day in the contiguous US for the map.
        for hasClock in [true, false] {
            if !hasClock {
                phone.files[.live(.predictions)] = nil
            }
            let world = try chanceLaunch(phone, later: 15 * 3_600_000 + 50 * 60_000)
            world.replies["closings"] = Reply(says: .file(closings("2027-01-13T03:44:30Z", [closed("2027-01-13")])))
            world.replies["predictions"] = Reply(says: .never)
            world.run(until: 1_000)
            XCTAssertEqual(world.step.model?.posted?.day.drawnString, hasClock ? "Wednesday, January 13" : nil)
        }
    }
}

extension MySchoolModel {
    /// The update line with plain spaces, or nil.
    fileprivate var age: String? {
        return update?.drawnString.replacingOccurrences(of: "\u{202f}", with: " ").replacingOccurrences(of: "\u{a0}", with: " ")
    }
}
