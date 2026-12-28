import Foundation
import XCTest
@testable import SnowlightCore

/// Which record of a school besides the home school is read next (State/RecordRun.swift), on a fake clock
/// and with made-up files.
final class RecordRunTests: XCTestCase {
    typealias Object = [String: Any]

    private static let edition: Object = ["generated_on": "2026-09-24", "schools": 600, "districts": 2]
    private static let nextEdition: Object = ["generated_on": "2026-12-01", "schools": 600, "districts": 2]
    private static let lastEdition: Object = ["generated_on": "2026-12-20", "schools": 600, "districts": 2]
    private let a = HomeSchool(id: "010000000001")
    private let b = HomeSchool(id: "010000000002")
    /// In the second shard.
    private let c = HomeSchool(id: "020000000001")
    private let absent = HomeSchool(id: "010000000009")

    private var run = RecordRun()
    private var clock: Int64 = 0
    /// The addresses asked for, in order, by their last part; "list" and "list anew" for the site's list.
    private var asked: [String] = []
    /// Whether the directory has the school that is `absent` from it.
    private var isBack = false

    override func setUp() {
        super.setUp()
        run = RecordRun()
        clock = 0
        asked = []
        isBack = false
    }

    private var now: LiveMoment {
        return LiveMoment(wall: LiveRunTests.start + clock, monotonic: clock)
    }

    private func stamp(_ edition: Object) -> DirectoryStamp {
        return DirectoryStamp(generatedOn: edition["generated_on"] as? String ?? "", schools: 600, districts: 2)
    }

    private func bytes(_ file: Object) -> Data {
        return (try? JSONSerialization.data(withJSONObject: file)) ?? Data()
    }

    /// What the site sends for an ask, in an edition of its directory.
    private func sent(_ ask: RecordAsk, _ edition: Object) -> Data {
        guard case .site(let file) = ask.source else {
            return bytes(["schema_version": 1, "directory": edition, "files": ["schools/details/index.json": "schools/details/index.0123456789.json"]])
        }
        let name = file.address.lastPathComponent
        if name.hasPrefix("index") {
            return bytes(["schema_version": 1, "directory": edition, "shards": 2, "first_ids": ["010000000001", "020000000001"],
                          "files": ["0.0123456789.json", "1.0123456789.json"]])
        }
        let isFirst = name.hasPrefix("0")
        let ids = isFirst ? [a.id, b.id] + (isBack ? [absent.id] : []) : [c.id]
        let rows: [[Any]] = ids.map { id in
            [id, "Synthetic Middle School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any]()]
        }
        return bytes(["schema_version": 1, "directory": edition, "first": isFirst ? 0 : 256, "rows": rows,
                      "shown": ids.map { _ in ["Synthetic Middle School", "Synthetic District One"] }])
    }

    /// Steps and answers until there is nothing to start now; gives the wait it then says. `answers` false
    /// is a phone that reaches nothing, and `without` names a file that does not come.
    @discardableResult
    private func drive(_ edition: Object = edition, answers: Bool = true, without: String? = nil) -> Int64? {
        for _ in 0..<40 {
            let step = run.step(at: now)
            guard let ask = step.ask else {
                return step.wake
            }
            XCTAssertNil(step.wake)
            XCTAssertNil(run.step(at: now).ask, "one read at a time")
            switch ask.source {
            case .files(let again):
                asked.append(again ? "list anew" : "list")
            case .site(let file):
                asked.append(file.address.lastPathComponent)
            case .live:
                XCTFail("a live file is the home school's run's to read")
            }
            clock += 100
            run.ended(ask, answers && asked.last != without ? ask.decode(sent(ask, edition)) : nil, at: now)
        }
        XCTFail("the reads never end")
        return nil
    }

    private static let whole = ["list", "index.0123456789.json"]

    // -------------------------------------------------------------------------------------------

    /// The list, the index, and one read for the schools of one shard; then nothing more is read.
    func testOneReadServesTheSchoolsOfOneShard() throws {
        run.want([a, b, c])
        XCTAssertNil(drive(), "nothing is read behind another app")
        XCTAssertEqual(asked, [])
        run.front(true)
        XCTAssertNil(drive())
        XCTAssertEqual(asked, RecordRunTests.whole + ["0.0123456789.json", "1.0123456789.json"])
        XCTAssertEqual(Set(run.records.keys), [a, b, c])
        XCTAssertEqual(try XCTUnwrap(run.record(of: c)).index, 256)
        XCTAssertEqual(run.record(of: TappedSchool(index: 1, directory: stamp(RecordRunTests.edition), place: MapPlace(lat: 0, lon: 0)))?.id, b.id)
        XCTAssertNil(run.record(of: TappedSchool(index: 1, directory: stamp(RecordRunTests.nextEdition), place: MapPlace(lat: 0, lon: 0))))
        run.want([a])
        run.front(false)
        run.front(true)
        XCTAssertNil(drive())
        XCTAssertEqual(asked.count, 4, "a record had is read no more")
    }

    /// A person's tap has the next try made at once, and is over with it, whatever it brings.
    func testATryAskedForByHand() throws {
        run.want([a])
        run.front(true)
        XCTAssertEqual(drive(answers: false), 1_000)
        asked = []
        XCTAssertNotNil(drive(answers: false))
        XCTAssertEqual(asked, [], "it waits")
        XCTAssertFalse(run.isTrying)
        run.tryAgain()
        XCTAssertTrue(run.isTrying)
        XCTAssertNotNil(drive(answers: false))
        XCTAssertEqual(asked, ["list anew"])
        XCTAssertFalse(run.isTrying)
        asked = []
        run.tryAgain()
        XCTAssertNil(drive())
        XCTAssertEqual(asked, ["list anew", "index.0123456789.json", "0.0123456789.json"])
        XCTAssertNotNil(run.record(of: a))
        XCTAssertFalse(run.isTrying)
        run.tryAgain()
        XCTAssertNil(drive())
        XCTAssertEqual(asked.count, 3, "nothing is left to ask for")
        XCTAssertFalse(run.isTrying)
    }

    /// No school, no read; and none for one whose record another reader has brought.
    func testNothingIsReadThatIsNotAskedFor() throws {
        run.front(true)
        XCTAssertNil(drive())
        XCTAssertEqual(asked, [])
        var other = RecordRun()
        other.want([a])
        other.front(true)
        swap(&run, &other)
        drive()
        let record = try XCTUnwrap(run.record(of: a))
        asked = []
        swap(&run, &other)
        run.took(record)
        run.want([a])
        XCTAssertNil(drive())
        XCTAssertEqual(asked, [])
        XCTAssertEqual(run.record(of: a), record)
    }

    /// With no network: from the list anew at once, then 1, 2, 4 seconds and so on, at most 30.
    func testTriesGrowApart() {
        run.want([a])
        run.front(true)
        var waits: [Int64?] = [drive(answers: false)]
        XCTAssertEqual(asked, ["list", "list anew"])
        XCTAssertTrue(run.isOut(a))
        XCTAssertFalse(run.isMissing(a))
        for _ in 0..<6 {
            clock += waits.last.flatMap { $0 } ?? 0
            waits.append(drive(answers: false))
        }
        XCTAssertEqual(waits, [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000])
        XCTAssertEqual(asked.filter { $0 == "list anew" }.count, 7)
        // Back in front, or online, at once; and what it brings ends the waits.
        run.front(false)
        run.front(true)
        XCTAssertEqual(drive(answers: false), 1_000)
        run.online()
        XCTAssertNil(drive())
        XCTAssertNotNil(run.record(of: a))
        XCTAssertFalse(run.isOut(a))
    }

    /// An index kept since another school was asked for may name files a newer deploy has replaced.
    func testAKeptIndexThatFailsIsReadAnewAtOnce() {
        run.want([a])
        run.front(true)
        drive()
        asked = []
        run.want([a, c])
        let step = run.step(at: now)
        guard let ask = step.ask else {
            return XCTFail("the shard is asked for")
        }
        run.ended(ask, nil, at: now)
        XCTAssertNil(drive())
        XCTAssertEqual(asked, ["list anew", "index.0123456789.json", "1.0123456789.json"])
        XCTAssertNotNil(run.record(of: c))
    }

    /// A shard that does not come holds no other school back, and what is left is tried again from the list,
    /// each time later than the last, also where another school is asked for meanwhile.
    func testAShardThatDoesNotCome() throws {
        let bad = "0.0123456789.json"
        let good = "1.0123456789.json"
        let list = ["list anew", "index.0123456789.json"]
        run.want([a, absent, c])
        run.front(true)
        var waits: [Int64?] = [drive(without: bad)]
        XCTAssertEqual(asked, RecordRunTests.whole + [bad] + list + [bad, good], "one read for the two in the bad shard, then the other school's")
        XCTAssertNotNil(run.record(of: c))
        XCTAssertFalse(run.isOut(c))
        XCTAssertTrue(run.isOut(a))
        XCTAssertTrue(run.isOut(absent))
        XCTAssertFalse(run.isMissing(absent))
        asked = []
        for _ in 0..<2 {
            clock += waits.last.flatMap { $0 } ?? 0
            waits.append(drive(without: bad))
        }
        XCTAssertEqual(asked, list + [bad] + list + [bad], "a record had is not read again")
        run.lookAgain(for: c)
        waits.append(drive(without: bad))
        XCTAssertNotNil(run.record(of: c))
        XCTAssertTrue(run.isOut(a))
        XCTAssertEqual(waits, [1_000, 2_000, 4_000, 8_000])
        clock += 8_000
        XCTAssertNil(drive())
        XCTAssertNotNil(run.record(of: a))
        XCTAssertFalse(run.isOut(a))
        XCTAssertTrue(run.isMissing(absent))

        // Back online in the middle of a try: the shard that did not come is asked for with the others.
        run = RecordRun()
        run.want([a, c])
        run.live(of: [stamp(RecordRunTests.edition)])
        run.lookAgain(for: a)
        run.front(true)
        for name in ["list", "index", "the bad shard"] {
            let ask = try XCTUnwrap(run.step(at: now).ask, name)
            run.ended(ask, name == "the bad shard" ? nil : ask.decode(sent(ask, RecordRunTests.edition)), at: now)
        }
        XCTAssertNotNil(run.step(at: now).ask, "the other shard is on its way")
        run.online()
        asked = []
        XCTAssertNil(drive())
        XCTAssertEqual(asked, [bad, good])
        XCTAssertNotNil(run.record(of: a))
        XCTAssertNotNil(run.record(of: c))
    }

    /// A school the kept list does not have is missing only by a list read anew, and is then left alone
    /// until a live file is of another directory, or a person asks.
    func testAMissingSchool() {
        run.want([absent])
        run.front(true)
        XCTAssertNil(drive())
        XCTAssertEqual(asked, RecordRunTests.whole + ["0.0123456789.json", "list anew", "index.0123456789.json", "0.0123456789.json"])
        XCTAssertTrue(run.isMissing(absent))
        XCTAssertFalse(run.isOut(absent))
        run.live(of: [stamp(RecordRunTests.edition)])
        XCTAssertNil(drive())
        XCTAssertEqual(asked.count, 6)
        run.lookAgain(for: absent)
        XCTAssertFalse(run.isMissing(absent))
        XCTAssertNil(drive())
        XCTAssertEqual(asked.count, 9)
        XCTAssertTrue(run.isMissing(absent))
        run.live(of: [stamp(RecordRunTests.nextEdition)])
        XCTAssertNil(drive(RecordRunTests.nextEdition))
        XCTAssertEqual(asked.count, 12)
        XCTAssertTrue(run.isMissing(absent))
        // One that is had, and that the home school's run says is lost, is looked for all the same; found, that
        // is said until it is asked for once more.
        XCTAssertFalse(run.isFound(a))
        run.want([a])
        drive(RecordRunTests.nextEdition)
        XCTAssertFalse(run.isFound(a), "nobody asked for it again")
        run.lookAgain(for: a)
        XCTAssertNil(run.record(of: a))
        XCTAssertNil(drive(RecordRunTests.nextEdition))
        XCTAssertTrue(run.isFound(a))
        XCTAssertNotNil(run.record(of: a))
        // An id before every shard's first is in none, and costs no shard.
        let before = HomeSchool(id: "000000000001")
        asked = []
        run.want([before])
        XCTAssertNil(drive(RecordRunTests.nextEdition))
        XCTAssertEqual(asked, ["list anew", "index.0123456789.json"])
        XCTAssertTrue(run.isMissing(before))
    }

    /// A live file of another edition: the record is read again at once, and stands until then; while the
    /// site still serves the edition before, a minute later and twice as long each time.
    func testANewEdition() throws {
        run.want([a])
        run.front(true)
        drive()
        run.live(of: [stamp(RecordRunTests.edition), stamp(RecordRunTests.edition)])
        XCTAssertNil(drive())
        XCTAssertEqual(asked.count, 3)
        asked = []
        run.live(of: [stamp(RecordRunTests.nextEdition), stamp(RecordRunTests.edition)])
        var waits: [Int64?] = [drive()]
        XCTAssertEqual(asked, ["list anew"], "the list says it is still the edition before")
        XCTAssertNotNil(run.record(of: a), "the record had stands")
        for _ in 0..<5 {
            clock += waits.last.flatMap { $0 } ?? 0
            waits.append(drive())
        }
        XCTAssertEqual(waits, [60_000, 120_000, 240_000, 480_000, 600_000, 600_000])
        clock += 600_000
        asked = []
        run.live(of: [stamp(RecordRunTests.nextEdition)])
        XCTAssertNil(drive(RecordRunTests.nextEdition))
        XCTAssertEqual(asked, ["list anew", "index.0123456789.json", "0.0123456789.json"])
        XCTAssertEqual(try XCTUnwrap(run.record(of: a)).directory, stamp(RecordRunTests.nextEdition))
    }

    /// A record had of an edition before the live files' is out of reach once a look for the newer one has
    /// brought none, as My School says of its own (LiveRun.shown): by a try that fails, or by a list that is
    /// still of the edition had. A live file of a newer directory yet starts over; one of the same does not.
    func testAnOldRecordIsOutOnceANewerWasLookedFor() {
        for answers in [false, true] {
            run = RecordRun()
            run.want([a])
            run.front(true)
            drive()
            XCTAssertFalse(run.isOut(a))
            run.live(of: [stamp(RecordRunTests.edition)])
            drive()
            XCTAssertFalse(run.isOut(a))
            run.live(of: [stamp(RecordRunTests.nextEdition), stamp(RecordRunTests.edition)])
            XCTAssertFalse(run.isOut(a), "the newer record is on its way")
            var wait = drive(answers: answers)
            XCTAssertEqual(wait, 60_000)
            XCTAssertTrue(run.isOut(a))
            XCTAssertNotNil(run.record(of: a))
            run.live(of: [stamp(RecordRunTests.nextEdition), stamp(RecordRunTests.nextEdition)])
            XCTAssertTrue(run.isOut(a), "the second live file tells nothing new")
            for _ in 0..<3 {
                wait = drive(answers: answers)
                XCTAssertTrue(run.isOut(a))
                clock += wait ?? 0
            }
            run.live(of: [stamp(RecordRunTests.lastEdition)])
            XCTAssertFalse(run.isOut(a), "a directory not looked for yet")
            drive(answers: answers)
            XCTAssertTrue(run.isOut(a))
            clock += 60_000
            XCTAssertNil(drive(RecordRunTests.lastEdition))
            XCTAssertFalse(run.isOut(a), "had, it is as any other")
        }
    }

    /// A lost school found again by a person's asking is said to be once: told, or a later directory come, no
    /// more. A home school lost by that directory would else be home and lost by turns.
    func testFoundIsSaidOnce() {
        run.want([a])
        run.front(true)
        run.lookAgain(for: a)
        drive()
        XCTAssertTrue(run.isFound(a))
        run.told(a)
        XCTAssertFalse(run.isFound(a))
        XCTAssertNotNil(run.record(of: a))
        run.live(of: [stamp(RecordRunTests.edition)])
        run.lookAgain(for: a)
        drive()
        XCTAssertTrue(run.isFound(a), "asked for again, it is said again")
        run.want([])
        run.live(of: [stamp(RecordRunTests.nextEdition)])
        XCTAssertFalse(run.isFound(a))
    }

    /// A school this run found missing, still wanted as a later directory brings it again, is said to be found, once:
    /// its page open over that change shows its day, and the list would go on saying that it is no longer listed.
    func testAMissingSchoolThatIsBackIsSaidToBeFound() {
        run.want([absent])
        run.front(true)
        drive()
        XCTAssertTrue(run.isMissing(absent))
        XCTAssertFalse(run.isFound(absent))
        isBack = true
        run.live(of: [stamp(RecordRunTests.nextEdition)])
        // The first look fails at the shard: the next one says it all the same.
        drive(RecordRunTests.nextEdition, without: "0.0123456789.json")
        XCTAssertFalse(run.isFound(absent))
        clock += 1_000
        XCTAssertNil(drive(RecordRunTests.nextEdition))
        XCTAssertFalse(run.isMissing(absent))
        XCTAssertNotNil(run.record(of: absent))
        XCTAssertTrue(run.isFound(absent))
        run.told(absent)
        XCTAssertFalse(run.isFound(absent))
        // Lost by a third directory, it is not found by the word of the second.
        isBack = false
        run.live(of: [stamp(RecordRunTests.lastEdition)])
        drive(RecordRunTests.lastEdition)
        XCTAssertTrue(run.isMissing(absent))
        XCTAssertFalse(run.isFound(absent))
    }

    /// A school asked for while the site serves an older edition than the live files: its record is had in
    /// that one, and looked for again as the others are.
    func testASchoolAskedForBetweenTwoEditions() {
        run.live(of: [stamp(RecordRunTests.nextEdition)])
        run.want([a])
        run.front(true)
        XCTAssertEqual(drive(), 60_000)
        XCTAssertNotNil(run.record(of: a))
        run.want([a, c])
        XCTAssertNotNil(drive(), "another school does not wait for the newer edition")
        XCTAssertNotNil(run.record(of: c))
    }

    /// An answer that comes after the app was put away, or to another question, changes nothing; and a
    /// file that is not what was asked for brings nothing.
    func testLateAndWrongAnswers() throws {
        run.want([a])
        run.front(true)
        let first = try XCTUnwrap(run.step(at: now).ask)
        run.front(false)
        run.ended(first, first.decode(sent(first, RecordRunTests.edition)), at: now)
        XCTAssertNil(run.step(at: now).ask)
        run.front(true)
        let second = try XCTUnwrap(run.step(at: now).ask)
        XCTAssertEqual(second.source, .files(again: false), "one cut off is no try")
        XCTAssertNil(second.decode(Data("[]".utf8)))
        XCTAssertNil(second.decode(Data("<html>".utf8)))
        run.ended(second, second.decode(sent(second, RecordRunTests.edition)), at: now)
        let index = try XCTUnwrap(run.step(at: now).ask)
        run.ended(index, index.decode(sent(index, RecordRunTests.nextEdition)), at: now)
        XCTAssertNil(drive(), "an index of another directory than the list's is read anew")
        XCTAssertEqual(asked, ["list anew", "index.0123456789.json", "0.0123456789.json"])
    }

    // The phone's copies of the saved schools' records (lead ruling R40) ---------------------------

    /// The phone's copy of a school's record: its shard, first had this long ago.
    private func copy(_ school: HomeSchool, _ edition: Object = edition, ago: Int64 = 60_000) throws -> KeptBrought {
        let isFirst = school != c
        let rows: [[Any]] = (isFirst ? [a.id, b.id] : [c.id]).map { id in
            [id, "Synthetic Middle School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any]()]
        }
        let body = bytes(["schema_version": 1, "directory": edition, "first": isFirst ? 0 : 256, "rows": rows,
                          "shown": rows.map { _ in ["Synthetic Middle School", "Synthetic District One"] }])
        return try XCTUnwrap(KeptCopy(item: KeptItem.record(school), held: now.wall - ago, made: nil, tag: nil, body: body).decode())
    }

    /// The phone is asked first, once for each saved school, and the network not before it has spoken, or 2 s
    /// have passed; a school whose copy is had is not read, and one only looked at is not asked of the phone.
    func testTheCopiesAreAskedForFirst() throws {
        run.save([a, c])
        run.want([a, c])
        run.front(true)
        let first = run.step(at: now)
        XCTAssertEqual(first.opens, [a, c])
        XCTAssertNil(first.ask)
        XCTAssertEqual(first.wake, 2_000)
        XCTAssertFalse(run.isOut(a))
        run.opened(a, try copy(a), at: now)
        run.opened(c, try copy(c), at: now)
        XCTAssertNil(drive())
        XCTAssertEqual(asked, [])
        XCTAssertEqual(Set(run.records.keys), [a, c])
        // Another school's page: read from the network, and no copy made of what came for it.
        run.want([b, a, c])
        XCTAssertEqual(run.step(at: now).opens, [])
        run.front(true)
        XCTAssertNil(drive())
        XCTAssertEqual(asked, RecordRunTests.whole + ["0.0123456789.json"])
        // A phone that says nothing is waited for 2 s, and what it then gives stands behind what was read.
        run = RecordRun()
        asked = []
        run.save([a])
        run.want([a])
        run.front(true)
        XCTAssertEqual(run.step(at: now).opens, [a])
        clock += 1_999
        XCTAssertEqual(drive(), 1)
        clock += 1
        XCTAssertNil(drive(RecordRunTests.nextEdition))
        run.opened(a, try copy(a), at: now)
        XCTAssertEqual(run.record(of: a)?.directory.generatedOn, "2026-12-01")
        XCTAssertNil(drive(), "and it is not read again for it")
    }

    /// One read's bytes are kept for each saved school they brought the record of, and for no other; a phone
    /// with none has the record read and kept.
    func testWhatIsReadIsKept() throws {
        run.save([a, b])
        run.want([c, a, b])
        run.front(true)
        let first = run.step(at: now)
        XCTAssertEqual(first.opens, [a, b])
        var next = first.ask
        run.opened(a, nil, at: now)
        run.opened(b, nil, at: now)
        var kept: [KeptCopy] = []
        while let ask = next {
            let body = sent(ask, RecordRunTests.edition)
            clock += 100
            run.ended(ask, ask.decode(body), at: now)
            kept += run.copies(of: body, from: ask, at: now)
            next = run.step(at: now).ask
        }
        XCTAssertEqual(kept.map { $0.item }, [KeptItem.record(a), KeptItem.record(b)])
        for one in kept {
            let opened = try XCTUnwrap(KeptCopy.open(one.sealed(), as: one.item)?.decode())
            guard case .record(let record) = opened.what else {
                return XCTFail("no record")
            }
            XCTAssertEqual(record, run.record(of: HomeSchool(id: record.id)))
        }
    }

    /// A school saved from its page, its record read before: its shard is read once more, for the copy.
    func testASchoolSavedFromItsPage() throws {
        run.save([])
        run.want([a])
        run.front(true)
        drive()
        XCTAssertEqual(asked.count, 3)
        run.save([a])
        XCTAssertEqual(run.step(at: now).opens, [a])
        run.opened(a, nil, at: now)
        let ask = try XCTUnwrap(run.step(at: now).ask)
        XCTAssertNotNil(run.record(of: a), "it stands meanwhile")
        XCTAssertFalse(run.isOut(a))
        let body = sent(ask, RecordRunTests.edition)
        XCTAssertNotNil(ask.decode(body), "the shard, by the index in hand")
        run.ended(ask, ask.decode(body), at: now)
        XCTAssertEqual(run.copies(of: body, from: ask, at: now).map { $0.item }, [KeptItem.record(a)])
        XCTAssertNil(drive())
        XCTAssertEqual(asked.count, 3)
        // Taken off the list and put on it again: its copy is gone from the phone, so it is asked for and kept anew.
        run.save([])
        XCTAssertEqual(run.step(at: now).opens, [])
        run.save([a])
        XCTAssertEqual(run.step(at: now).opens, [a])
        run.opened(a, nil, at: now)
        XCTAssertNotNil(run.step(at: now).ask)
    }

    /// A copy a week old, or from a clock since set back, stands and is read again, and where that brings
    /// nothing it stands on; one of another directory than a live file's is read again too.
    func testAnOldCopyIsReadAgain() throws {
        for ago: Int64 in [7 * 86_400_000, -3_600_000] {
            run = RecordRun()
            asked = []
            run.save([a])
            run.want([a])
            run.front(true)
            _ = run.step(at: now)
            run.opened(a, try copy(a, ago: ago), at: now)
            XCTAssertEqual(drive(answers: false), 60_000)
            XCTAssertNotNil(run.record(of: a))
            XCTAssertFalse(run.isOut(a))
            clock += 60_000
            XCTAssertNil(drive())
            XCTAssertEqual(asked.suffix(3), ["list anew", "index.0123456789.json", "0.0123456789.json"])
        }
        run = RecordRun()
        asked = []
        run.save([a])
        run.want([a])
        run.live(of: [stamp(RecordRunTests.nextEdition)])
        run.front(true)
        _ = run.step(at: now)
        run.opened(a, try copy(a), at: now)
        XCTAssertNil(drive(RecordRunTests.nextEdition))
        XCTAssertEqual(run.record(of: a)?.directory.generatedOn, "2026-12-01")
    }

    /// A saved school the directory no longer has: its copy is to be deleted, once, and one that comes late
    /// does not bring it back. A school looked for by hand is looked for in the directory, not on the phone.
    func testTheCopyOfASchoolThatIsGone() throws {
        run.save([absent, a])
        run.want([absent, a])
        run.front(true)
        XCTAssertEqual(run.step(at: now).opens, [absent, a])
        clock += 2_000
        drive()
        XCTAssertTrue(run.isMissing(absent))
        XCTAssertEqual(run.takeDropped(), [absent])
        XCTAssertEqual(run.takeDropped(), [])
        let body = bytes(["schema_version": 1, "directory": RecordRunTests.edition, "first": 0,
                          "rows": [[absent.id, "Synthetic Middle School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any]()] as [Any]],
                          "shown": [["Synthetic Middle School", "Synthetic District One"]]])
        let late = try XCTUnwrap(KeptCopy(item: KeptItem.record(absent), held: now.wall, made: nil, tag: nil, body: body).decode())
        run.opened(absent, late, at: now)
        XCTAssertNil(run.record(of: absent))
        run.lookAgain(for: absent)
        let step = run.step(at: now)
        XCTAssertEqual(step.opens, [])
        XCTAssertNotNil(step.ask)
        run.opened(absent, late, at: now)
        XCTAssertNil(run.record(of: absent))
    }
}
