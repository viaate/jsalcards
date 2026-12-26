import Foundation
import XCTest
@testable import SnowlightCore

/// The reads behind a widget (State/RootedRun.swift, `LiveReader`), on the fake clock and network of LiveRunTests: a
/// school's own part of the chances in the place of the country's file, no season file, the copies kept in the folder the
/// app and the widget share, and what is said when a read fails.
final class GlanceReadsTests: XCTestCase {
    private let files = RunFiles()

    /// The world of LiveRunTests, read for a widget: its predictions file answers as the school's part of it.
    private func world(_ phone: LiveRunTests.Phone? = nil) throws -> LiveRunTests.World {
        let world = try files.closedWorld()
        world.run = RootedRun(pair: LiveRootPair(first: LiveRoot.first, second: nil), for: .widget)
        world.phone = phone
        guard case .file(let whole)? = world.replies["predictions"]?.says else {
            throw NoFile()
        }
        world.replies["predictions"]?.says = .file(try part(of: whole, number: try home().number))
        return world
    }

    /// The world has no predictions file: the test's own fault.
    private struct NoFile: Error {}

    private func home() throws -> (school: HomeSchool, number: Int) {
        let school = try files.school("000000000002")
        return (school: school, number: try XCTUnwrap(LivePart(of: school)).number)
    }

    private func part(of whole: Data, number: Int, parts: Int = 127) throws -> Data {
        var file = try XCTUnwrap(try JSONSerialization.jsonObject(with: whole) as? [String: Any])
        file["part"] = number
        file["parts"] = parts
        return try JSONSerialization.data(withJSONObject: file)
    }

    private func plan(_ world: LiveRunTests.World, online: Bool = true) throws -> GlancePlan {
        return world.run.glances(of: try home().school, online: online, at: world.moment, zone: world.zone)
    }

    private func start(_ world: LiveRunTests.World) throws {
        world.show(try home().school)
        world.run.front(true)
        world.run(until: 1_000)
    }

    /// web/src/data/open-address.ts `partOf`.
    func testThePartOfASchool() throws {
        for (id, number) in [("000000100002", 1), ("360007712345", 3_600_077 % 127), ("A0100000", Int("A0100000", radix: 36).map { $0 % 127 } ?? -1), ("00000000", 0)] {
            XCTAssertEqual(LivePart(of: HomeSchool(id: id))?.number, number, id)
        }
        for id in ["", "12345", "00000A000002", "1234567890123"] {
            XCTAssertNil(LivePart(of: HomeSchool(id: id)), id)
        }
        XCTAssertNil(LivePart(number: 127))
        XCTAssertNil(LivePart(number: -1))
        let part = try XCTUnwrap(LivePart(number: 17))
        let whole = try XCTUnwrap(LiveAddress(.predictions, at: LiveRoot.first)).address.absoluteString
        XCTAssertEqual(LiveAddress(.part(part), at: LiveRoot.first)?.address.absoluteString, whole.replacingOccurrences(of: "latest.json", with: "parts/17.json"))
    }

    /// It reads four small files and the school's part, never the country's chances nor the season.
    func testWhatIsRead() throws {
        let world = try world()
        try start(world)
        XCTAssertEqual(Set(world.asked.map { $0.name }), ["closings", "predictions", "list", "index", "shard 000000000002"])
        XCTAssertTrue(world.run.filesSettled)
        let glance = try XCTUnwrap(plan(world).entries.first?.glance)
        XCTAssertEqual(glance.kind, .posted(.closed, isOld: false))
        XCTAssertEqual(glance.round.ring, 1)
        XCTAssertEqual(glance.school?.drawnString, "Synthetic Middle School B")
    }

    /// The app asks for the whole files, and after them for the weather outside; the widget and the card for the part.
    func testTheFilesAsked() throws {
        let one = try home()
        for reader in [LiveReader.widget, .card, .app] {
            var run = RootedRun(pair: LiveRootPair.built, for: reader)
            run.show(one.school)
            run.front(true)
            let step = run.step(at: LiveMoment(wall: LiveRunTests.start, monotonic: 0), zone: LiveRunTests.newYork)
            let asked = step.requests.compactMap { request -> LiveFile? in
                if case .live(let file, _) = request.source {
                    return file
                }
                return nil
            }
            XCTAssertEqual(asked, reader == .app ? [.closings, .predictions, .season, .weatherNow] : [.closings, .part(try XCTUnwrap(LivePart(number: one.number)))])
        }
    }

    /// Another part, the whole file, or the word that a part could not be cut say nothing of the school.
    func testOnlyTheSchoolsOwnPartIsTaken() throws {
        let whole = try files.closedWorld()
        guard case .file(let data)? = whole.replies["predictions"]?.says else {
            return XCTFail("no file")
        }
        let number = try home().number
        for wrong in [data, try part(of: data, number: number + 1), try part(of: data, number: number, parts: 128), Data(#"{"schema_version":1,"gone":true}"#.utf8)] {
            let world = try world()
            world.replies["predictions"]?.says = .file(wrong)
            try start(world)
            XCTAssertNil(world.run.predictions)
            XCTAssertNotNil(world.run.closings)
        }
    }

    /// A card's world: what the chances file said to each request for it, and which file each request was for.
    private func card(_ part: LiveRunTests.Reply.Says, phone: LiveRunTests.Phone? = nil) throws -> (world: LiveRunTests.World, files: () -> [LiveFile]) {
        let whole = try files.closedWorld()
        guard let all = whole.replies["predictions"] else {
            throw NoFile()
        }
        let world = try world(phone)
        world.run = RootedRun(pair: LiveRootPair(first: LiveRoot.first, second: nil), for: .card)
        world.replies["predictions"]?.says = part
        var asked: [LiveFile] = []
        world.watch = { world in
            for request in world.step.requests {
                guard case .live(let file, _) = request.source, file != .closings else {
                    continue
                }
                asked.append(file)
                if file == .predictions {
                    world.replies["predictions"] = all
                }
            }
        }
        return (world: world, files: { asked })
    }

    /// A card in Messages reads the school's part, again and again while it is on the screen, and nothing larger.
    func testACardReadsItsSchoolsPart() throws {
        guard case .file(let data)? = try world().replies["predictions"]?.says else {
            return XCTFail("no file")
        }
        let own = LiveFile.part(try XCTUnwrap(LivePart(number: try home().number)))
        let phone = LiveRunTests.Phone()
        let card = try card(.file(data), phone: phone)
        try start(card.world)
        XCTAssertEqual(card.files(), [own])
        XCTAssertNotNil(card.world.run.predictions)
        XCTAssertEqual(Set(phone.files.keys), [.live(.closings), .live(own), .record(try home().school)])
        card.world.run(until: 11 * minuteMs)
        XCTAssertEqual(card.files(), [own, own, own])
    }

    /// Where the host has no such part, or the word that none could be cut, a card asks for the whole file at once and
    /// goes by it from then on; it keeps no copy of it. A widget never does.
    func testACardWithoutItsPart() throws {
        let own = LiveFile.part(try XCTUnwrap(LivePart(number: try home().number)))
        for says in [LiveRunTests.Reply.Says.error(404), .error(410), .file(Data(#"{"schema_version":1,"gone":true}"#.utf8))] {
            let phone = LiveRunTests.Phone()
            let card = try card(says, phone: phone)
            try start(card.world)
            XCTAssertEqual(card.files(), [own, .predictions])
            XCTAssertNotNil(card.world.run.predictions)
            XCTAssertTrue(card.world.run.filesSettled)
            XCTAssertEqual(Set(phone.files.keys), [.live(.closings), .record(try home().school)])
            card.world.run(until: 11 * minuteMs)
            XCTAssertEqual(card.files(), [own, .predictions, .predictions, .predictions])
            XCTAssertFalse(card.world.tagged.contains { $0.name == "predictions" && $0.at < 1_000 }, "the tag of one is not sent for the other")

            let widget = try world()
            widget.replies["predictions"]?.says = says
            var asked: [String] = []
            widget.watch = { world in
                asked += world.step.requests.compactMap { request in
                    guard case .live(let file, let address) = request.source, file != .closings else {
                        return nil
                    }
                    return address.address.lastPathComponent
                }
            }
            try start(widget)
            XCTAssertFalse(asked.isEmpty)
            XCTAssertFalse(asked.contains("latest.json"))
        }
    }

    /// A read that fails on its way says nothing of the part: the part is asked for again, not the country's file.
    func testACardWhoseReadFails() throws {
        let own = LiveFile.part(try XCTUnwrap(LivePart(number: try home().number)))
        for says in [LiveRunTests.Reply.Says.error(503), .tooMany, .nothing, .half, .blocked] {
            let card = try card(says)
            try start(card.world)
            card.world.run(until: 11 * minuteMs)
            XCTAssertGreaterThan(card.files().count, 1)
            XCTAssertEqual(Set(card.files()), [own])
            XCTAssertNil(card.world.run.predictions)
        }
    }

    /// What one reading brought is there for the next, and a reading that fails shows it with its true time.
    func testTheCopiesOutliveAReading() throws {
        let phone = LiveRunTests.Phone()
        let one = try home()
        try start(try world(phone))
        XCTAssertEqual(Set(phone.files.keys), [.live(.closings), .live(.part(try XCTUnwrap(LivePart(number: one.number)))), .record(one.school)])

        let offline = try world(phone)
        for name in offline.replies.keys {
            offline.replies[name] = LiveRunTests.Reply(says: .nothing)
        }
        try start(offline)
        let now = try XCTUnwrap(plan(offline, online: false).entries.first?.glance)
        XCTAssertEqual(now.kind, .posted(.closed, isOld: false))
        XCTAssertEqual(now.school?.drawnString, "Synthetic Middle School B")

        // Three hours on it is still the closing, and no longer as if new.
        let later = try world(phone)
        later.wallFrom += 3 * hourMs
        for name in later.replies.keys {
            later.replies[name] = LiveRunTests.Reply(says: .nothing)
        }
        try start(later)
        let glance = try XCTUnwrap(plan(later, online: false).entries.first?.glance)
        XCTAssertEqual(glance.kind, .posted(.closed, isOld: true))
        XCTAssertNil(glance.round.ring)
        XCTAssertTrue(try XCTUnwrap(glance.lines.second.first).drawnString.hasPrefix("Updated "))

        // And with nothing kept and nothing read, no word of the day at all.
        let bare = try world(LiveRunTests.Phone())
        for name in bare.replies.keys {
            bare.replies[name] = LiveRunTests.Reply(says: .nothing)
        }
        try start(bare)
        XCTAssertEqual(try plan(bare).entries.map { $0.glance.kind }, [.old])
    }

    /// The word that nothing changed keeps the copy, by its tag.
    func testAnUnchangedFileIsNotReadAgain() throws {
        let phone = LiveRunTests.Phone()
        let first = try world(phone)
        first.tags = ["closings": Data(#""c1""#.utf8), "predictions": Data(#""p1""#.utf8)]
        try start(first)
        let next = try world(phone)
        next.wallFrom += 10 * minuteMs
        next.replies["closings"] = LiveRunTests.Reply(says: .unchanged)
        next.replies["predictions"] = LiveRunTests.Reply(says: .unchanged)
        try start(next)
        XCTAssertEqual(Set(next.tagged.map { $0.name }), ["closings", "predictions"])
        XCTAssertNotNil(next.run.predictions)
        XCTAssertEqual(try plan(next).entries.first?.glance.kind, .posted(.closed, isOld: false))
        XCTAssertFalse(next.asked.contains { $0.name.hasPrefix("shard") })
    }

    /// Another school's part and record leave the folder with it.
    func testWhatTheFolderKeeps() throws {
        let one = try home()
        let mine = KeptItem.live(.part(try XCTUnwrap(LivePart(number: one.number))))
        let other = KeptItem.live(.part(try XCTUnwrap(LivePart(number: one.number + 1))))
        let gone = KeptItem.record(try files.school("000000000003"))
        XCTAssertEqual(keptLeftOver([.live(.closings), mine, other, .record(one.school), gone], saved: [one.school]), [other, gone])
        for item in [mine, other] {
            XCTAssertEqual(KeptItem(file: item.file(in: URL(fileURLWithPath: "Kept", isDirectory: true))), item)
        }
        for name in ["part-", "part-127", "part-01", "part-x"] {
            XCTAssertNil(KeptItem(file: URL(fileURLWithPath: "Kept", isDirectory: true).appendingPathComponent(name)), name)
        }
    }

    /// The home school, as the app leaves it for the widget.
    func testTheHomeSchoolInTheSharedFolder() throws {
        let school = try home().school
        XCTAssertEqual(SharedHome(SharedHome.bytes(of: school), isThere: true), .school(school))
        XCTAssertEqual(SharedHome(nil, isThere: false), .nobody)
        // One that is there and does not read, as before a phone just started is first unlocked, is not said to be none.
        XCTAssertEqual(SharedHome(nil, isThere: true), .unreadable)
        XCTAssertEqual(SharedHome(Data("x".utf8), isThere: true), .unreadable)
        XCTAssertEqual(SharedHome.nobody.plan(at: 5)?.entries.map { $0.glance.kind }, [.pick])
        XCTAssertNil(SharedHome.nobody.plan(at: 5)?.askAgain)
        XCTAssertEqual(SharedHome.unreadable.plan(at: 5)?.entries.map { $0.glance.kind }, [.old])
        XCTAssertEqual(SharedHome.unreadable.plan(at: 5)?.askAgain, 5 + 20 * minuteMs)
        XCTAssertNil(SharedHome.school(school).plan(at: 5))
        XCTAssertEqual(CardLink.page(of: school).flatMap { CardLink.school(opened: $0) }, school)
    }
}
