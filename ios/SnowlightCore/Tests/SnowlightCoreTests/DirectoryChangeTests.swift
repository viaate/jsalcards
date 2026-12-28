import Foundation
import XCTest
@testable import SnowlightCore

/// While the site's school directory changes: the live files are of the new one minutes before a school's record can
/// be, and the predictions file comes last. A day the phone knows to be posted stays on every screen all the while
/// (State/KeptRules.swift, rules 12 and 13). The home school is Synthetic Middle School B, the other saved one
/// Synthetic Elementary School A. The new directory has a school before them, so each has the place the next one had: a
/// file told by the wrong directory would give one the other's day.
final class DirectoryChangeTests: XCTestCase {
    typealias World = LiveRunTests.World
    typealias Reply = LiveRunTests.Reply
    typealias Object = LiveRunTests.Object
    private let fixtures = RunFiles()
    private let home = HomeSchool(id: "000000000002")
    private let other = HomeSchool(id: "000000000001")
    private static let minute: Int64 = 60_000

    /// Where the two schools stand in a directory.
    private enum Place {
        static let before = (home: 1, other: 0)
        static let after = (home: 2, other: 1)
    }

    /// A row of a closings file: a day of a school, by its place, and its status (0 closed, 1 delayed).
    private struct Row {
        let day: String
        let place: Int
        var status = 0
    }

    private func closings(_ at: String, _ edition: Object, _ rows: [Row] = []) -> Data {
        let days = Set(rows.map { $0.day }).sorted().map { day -> Object in
            let own = rows.filter { $0.day == day }.sorted { $0.place < $1.place }
            let gaps = own.indices.map { $0 == 0 ? own[0].place : own[$0].place - own[$0 - 1].place - 1 }
            let shifted = own.filter { $0.status == 1 }
            return [
                "day": day, "gaps": gaps, "statuses": own.map { $0.status }, "announced": own.map { _ in 5 }, "reasons": own.map { _ in NSNull() },
                "shifts": shifted.map { _ in 120 }, "clocks": shifted.map { _ in NSNull() },
            ]
        }
        return fixtures.bytes(["schema_version": 1, "generated_at": at, "directory": edition, "days": days])
    }

    private func chances(_ at: String, _ edition: Object) throws -> Data {
        var file = try fixtures.tour("tour-chance", "predictions")
        file["generated_at"] = at
        file["directory"] = edition
        return fixtures.bytes(file)
    }

    private func shard(_ edition: Object) -> Data {
        let isNew = edition["generated_on"] as? String == LiveRunTests.nextEdition["generated_on"] as? String
        return fixtures.shard(edition, ids: (isNew ? ["000000000000"] : []) + [other.id, home.id])
    }

    private func record(_ school: HomeSchool, _ edition: Object) throws -> SchoolRecord {
        return try XCTUnwrap(try XCTUnwrap(parseShard(JSONValue.read(shard(edition)))).record(of: school.id))
    }

    /// The site's own files, which a record is read from, are of this directory from now on.
    private func site(_ world: World, is edition: Object) {
        world.replies["list"] = Reply(says: .file(fixtures.list(edition)))
        world.replies["index"] = Reply(says: .file(fixtures.index(edition)))
        world.replies["shard " + home.id] = Reply(says: .file(shard(edition)))
    }

    /// The app opened at an instant, with the site and these files of the old directory.
    private func launch(_ at: String, closings: Data?, predictions: Data?, on phone: LiveRunTests.Phone? = nil) throws -> World {
        let world = World()
        world.wallFrom = try XCTUnwrap(parseInstant(at))
        world.phone = phone
        site(world, is: LiveRunTests.edition)
        world.replies["closings"] = closings.map { Reply(says: .file($0)) }
        world.replies["predictions"] = predictions.map { Reply(says: .file($0)) }
        world.show(home)
        world.run.front(true)
        return world
    }

    /// What a page leads with, in a word or two, with the lines beside it.
    private static func said(_ model: MySchoolModel?) -> String {
        guard let model = model else {
            return "no page"
        }
        let bands = model.bands.map { ", " + $0.line.drawnString }.joined()
        switch model.lead {
        case .posted(let shown):
            return shown.word.drawnString + " " + shown.day.drawnString
        case .other(let shown):
            return "small: " + shown.line.drawnString
        case .chance:
            return "chance " + (model.chance?.number.drawnString ?? "") + bands
        case .nothing(let shown):
            return shown.line.drawnString
        case .loading:
            return "loading"
        case .cantReach:
            return "can't reach"
        case .held:
            return "unsaid"
        }
    }

    /// Every page of the home school in turn, each once, and when it came.
    private final class Pages {
        private(set) var all: [(at: Int64, said: String, model: MySchoolModel?)] = []

        init(_ world: World) {
            world.watch = { [unowned self] world in
                let said = DirectoryChangeTests.said(world.step.model)
                if said != self.all.last?.said {
                    self.all.append((world.now, said, world.step.model))
                }
            }
        }

        var said: [String] {
            return all.map { $0.said }
        }
    }

    private func age(_ world: World) -> String? {
        return world.step.model?.update?.drawnString.replacingOccurrences(of: "\u{A0}", with: " ")
    }

    // My School ----------------------------------------------------------------------------------

    /// The evening before a closing: tomorrow is posted closed, and the directory changes. "Closed" stays big all the way: while
    /// the site has no record of the new directory yet, once it has, though no predictions file of it tells the school's
    /// clock, and when that one comes. Its line never says "Live" of the older file.
    func testAnEveningWithAClosingForTomorrow() throws {
        let day = "2027-01-13"
        let world = try launch("2027-01-12T22:55:00Z", closings: closings("2027-01-12T22:50:00Z", LiveRunTests.edition, [Row(day: day, place: Place.before.home)]),
                               predictions: chances("2027-01-12T22:40:00Z", LiveRunTests.edition))
        let pages = Pages(world)
        world.run(until: 30_000)
        XCTAssertEqual(age(world), "Live \u{b7} 5:50 PM")
        // The other school's delay stands at the place that was the home school's.
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T22:55:30Z", LiveRunTests.nextEdition, [
            Row(day: day, place: Place.after.home), Row(day: day, place: Place.after.other, status: 1),
        ])))
        world.run(until: 5 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.closings?.directory.generatedOn, "2026-12-01")
        XCTAssertEqual(world.run.record?.directory.generatedOn, "2026-09-24")
        XCTAssertEqual(age(world), "Updated 5:50 PM")
        site(world, is: LiveRunTests.nextEdition)
        world.run(until: 12 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.record?.index, Place.after.home)
        XCTAssertEqual(world.run.predictions?.directory.generatedOn, "2026-09-24")
        XCTAssertEqual(age(world), "Live \u{b7} 5:55 PM")
        world.replies["predictions"] = Reply(says: .file(try chances("2027-01-12T23:06:00Z", LiveRunTests.nextEdition)))
        world.run(until: 40 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.predictions?.directory.generatedOn, "2026-12-01")
        XCTAssertEqual(pages.said, ["loading", "Closed Wednesday, January 13"])
    }

    /// A school with nothing posted keeps its chance while the directory changes, and nothing is said to be posted or
    /// not from the file before.
    func testASchoolWithNothingPostedKeepsItsChance() throws {
        let day = "2027-01-13"
        let world = try launch("2027-01-12T22:55:00Z", closings: closings("2027-01-12T22:50:00Z", LiveRunTests.edition, [Row(day: day, place: Place.before.other)]),
                               predictions: chances("2027-01-12T22:40:00Z", LiveRunTests.edition))
        let pages = Pages(world)
        world.run(until: 30_000)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T22:55:30Z", LiveRunTests.nextEdition, [Row(day: day, place: Place.after.other)])))
        world.run(until: 20 * DirectoryChangeTests.minute)
        XCTAssertEqual(pages.said, ["loading", "chance 22"])
        XCTAssertNil(world.step.model?.update)
        XCTAssertNil(world.step.model?.posting, "not \"Not posted yet\"")
        // The new directory's own files say it as ever.
        site(world, is: LiveRunTests.nextEdition)
        world.replies["predictions"] = Reply(says: .file(try chances("2027-01-12T23:10:00Z", LiveRunTests.nextEdition)))
        world.run(until: 40 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.record?.index, Place.after.home)
        XCTAssertEqual(pages.said.last, "chance 22")
        XCTAssertFalse(pages.said.contains { $0.hasPrefix("Closed") }, "\(pages.said)")
    }

    /// A closing for tomorrow while today has none, in the morning: the chance of today, which is of no posted day,
    /// leads with the closing beside it, and once today's buses have left the closing leads. No chance for
    /// tomorrow is told at any moment.
    func testAMorningWithAClosingForTomorrow() throws {
        let day = "2027-01-13"
        let world = try launch("2027-01-12T12:55:00Z", closings: closings("2027-01-12T12:50:00Z", LiveRunTests.edition, [Row(day: day, place: Place.before.home)]),
                               predictions: chances("2027-01-12T12:40:00Z", LiveRunTests.edition))
        let pages = Pages(world)
        world.run(until: 30_000)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T12:55:30Z", LiveRunTests.nextEdition, [Row(day: day, place: Place.after.home)])))
        world.run(until: 90 * DirectoryChangeTests.minute)
        XCTAssertEqual(pages.said, ["loading", "chance 62, Closed tomorrow", "small: Closed tomorrow"])
        XCTAssertEqual(pages.all.last?.at, 5 * DirectoryChangeTests.minute, "7:00 AM on the school's clock")
    }

    /// The day runs out while the directory changes: at midnight on the school's own clock its closing is gone from every page, and
    /// tomorrow's own stays, now today's.
    func testTheDayRunsOutWhileTheDirectoryChanges() throws {
        for isTomorrowPosted in [false, true] {
            let rows = [Row(day: "2027-01-12", place: Place.before.home)] + (isTomorrowPosted ? [Row(day: "2027-01-13", place: Place.before.home)] : [])
            // 11:30 PM in Chicago, where the school is.
            let world = try launch("2027-01-13T05:30:00Z", closings: closings("2027-01-13T05:25:00Z", LiveRunTests.edition, rows),
                                   predictions: chances("2027-01-13T05:20:00Z", LiveRunTests.edition))
            let pages = Pages(world)
            world.run(until: 30_000)
            world.replies["closings"] = Reply(says: .file(closings("2027-01-13T05:30:30Z", LiveRunTests.nextEdition)))
            world.run(until: 60 * DirectoryChangeTests.minute)
            if isTomorrowPosted {
                XCTAssertEqual(pages.said, ["loading", "Closed Wednesday, January 13"])
                XCTAssertEqual(world.step.model?.cards.count, 0, "today's own card is gone")
            } else {
                XCTAssertEqual(pages.said, ["loading", "chance 22, Closed today", "chance 22"])
                XCTAssertEqual(pages.all.last?.at, 30 * DirectoryChangeTests.minute, "midnight there")
            }
            // Offline into the next evening, nothing of it comes back.
            world.replies = [:]
            world.run.online(false)
            world.run(until: 26 * 60 * DirectoryChangeTests.minute)
            XCTAssertEqual(pages.said.last, "can't reach")
        }
    }

    /// A newer file of the same directory clears a closing that was taken back, at once and with nothing of it left; one
    /// taken back while the directory changes stays, with its age, until the school's record of the new directory is had.
    func testAClosingTakenBack() throws {
        let day = "2027-01-12"
        let posted = closings("2027-01-12T11:50:00Z", LiveRunTests.edition, [Row(day: day, place: Place.before.home)])
        let world = try launch("2027-01-12T11:55:00Z", closings: posted, predictions: chances("2027-01-12T11:40:00Z", LiveRunTests.edition))
        let pages = Pages(world)
        world.run(until: 30_000)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z", LiveRunTests.edition)))
        world.run(until: 2 * DirectoryChangeTests.minute)
        XCTAssertEqual(pages.said, ["loading", "Closed Tuesday, January 12", "chance 62"])
        XCTAssertEqual(pages.all.last?.at, 60_100)
        XCTAssertNil(world.run.keptPages)

        let changing = try launch("2027-01-12T11:55:00Z", closings: posted, predictions: chances("2027-01-12T11:40:00Z", LiveRunTests.edition))
        let others = Pages(changing)
        changing.run(until: 30_000)
        changing.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z", LiveRunTests.nextEdition)))
        changing.run(until: 5 * DirectoryChangeTests.minute)
        XCTAssertEqual(others.said, ["loading", "Closed Tuesday, January 12"])
        XCTAssertEqual(age(changing), "Updated 6:50 AM")
        site(changing, is: LiveRunTests.nextEdition)
        changing.run(until: 12 * DirectoryChangeTests.minute)
        XCTAssertEqual(others.said, ["loading", "Closed Tuesday, January 12", "No closing or delay on file"])
        XCTAssertEqual(age(changing), "Live \u{b7} 6:55 AM")
    }

    /// The predictions file is the first of the new directory, and the record comes before a closings file of it: the
    /// one held tells the closing by the place the school had, with its age, until the next one comes.
    func testTheRecordComesBeforeTheClosingsFile() throws {
        let day = "2027-01-12"
        let world = try launch("2027-01-12T11:55:00Z", closings: closings("2027-01-12T11:50:00Z", LiveRunTests.edition, [
            Row(day: day, place: Place.before.home), Row(day: day, place: Place.after.home, status: 1),
        ]), predictions: chances("2027-01-12T11:40:00Z", LiveRunTests.edition))
        let pages = Pages(world)
        world.run(until: 30_000)
        world.replies["predictions"] = Reply(says: .file(try chances("2027-01-12T11:56:00Z", LiveRunTests.nextEdition)))
        site(world, is: LiveRunTests.nextEdition)
        world.run(until: 6 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.record?.index, Place.after.home)
        XCTAssertEqual(world.run.closings?.directory.generatedOn, "2026-09-24")
        XCTAssertEqual(age(world), "Updated 6:50 AM")
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T12:00:30Z", LiveRunTests.nextEdition, [Row(day: day, place: Place.after.home)])))
        world.run(until: 8 * DirectoryChangeTests.minute)
        XCTAssertEqual(age(world), "Live \u{b7} 7:00 AM")
        XCTAssertEqual(pages.said, ["loading", "Closed Tuesday, January 12"])
    }

    /// Where the phone's zone has no clock here, the older file's age cannot be told, and so no status; but no chance is
    /// told for the day it has posted either.
    func testWithNoAgeNoChanceLeadsEither() throws {
        let day = "2027-01-12"
        let world = try launch("2027-01-12T11:55:00Z", closings: closings("2027-01-12T11:50:00Z", LiveRunTests.edition, [Row(day: day, place: Place.before.home)]),
                               predictions: chances("2027-01-12T11:40:00Z", LiveRunTests.edition))
        world.zone = Data("Mars/Olympus".utf8)
        let pages = Pages(world)
        world.run(until: 30_000)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T11:55:30Z", LiveRunTests.nextEdition, [Row(day: day, place: Place.after.home)])))
        world.run(until: 5 * DirectoryChangeTests.minute)
        XCTAssertEqual(pages.said, ["loading", "Closed Tuesday, January 12", "can't reach"])
        XCTAssertNotNil(world.step.model?.header?.name)
    }

    // The other schools --------------------------------------------------------------------------

    /// Another saved school closed for tomorrow, in its row, on its card and on its page: the same rules and the same words, while its
    /// record is of the old directory, once it is of the new one, and by its own place in each.
    func testARowACardAndAPageWhileTheDirectoryChanges() throws {
        let day = "2027-01-13"
        let world = try launch("2027-01-12T22:55:00Z", closings: closings("2027-01-12T22:50:00Z", LiveRunTests.edition, [Row(day: day, place: Place.before.other)]),
                               predictions: chances("2027-01-12T22:40:00Z", LiveRunTests.edition))
        world.run(until: 30_000)
        let old = try record(other, LiveRunTests.edition)
        XCTAssertEqual(try row(world, old), ["Synthetic Elementary School A", "Closed tomorrow", " \u{b7} Posted 5:45 PM"])
        // The home school's delay stands at the place after the one it had.
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T22:55:30Z", LiveRunTests.nextEdition, [
            Row(day: day, place: Place.after.other), Row(day: day, place: Place.after.home, status: 1),
        ])))
        world.run(until: 5 * DirectoryChangeTests.minute)
        XCTAssertEqual(try row(world, old), ["Synthetic Elementary School A", "Closed tomorrow", " \u{b7} Posted 5:45 PM \u{b7} Updated 5:50 PM"])
        XCTAssertEqual(try card(world, old), ["Closed tomorrow", "Wednesday, January 13 \u{b7} Posted 5:45 PM \u{b7} Updated 5:50 PM"])
        let page = try self.page(world, old)
        XCTAssertEqual(DirectoryChangeTests.said(page), "Closed Wednesday, January 13")
        XCTAssertEqual(page.update?.drawnString, "Updated 5:50\u{A0}PM")
        // A school with nothing in the older file has its chance, as before.
        XCTAssertEqual(DirectoryChangeTests.said(try self.page(world, try record(home, LiveRunTests.edition))), "chance 22")
        // Its record of the new directory, which knows where it stood: the new file tells it, by the clock told so far.
        let new = try record(other, LiveRunTests.nextEdition).following(old)
        XCTAssertEqual(try row(world, new), ["Synthetic Elementary School A", "Closed tomorrow", " \u{b7} Posted 5:50 PM"])
        XCTAssertEqual(try card(world, new), ["Closed tomorrow", "Wednesday, January 13 \u{b7} Posted 5:50 PM"])
        XCTAssertEqual(DirectoryChangeTests.said(try self.page(world, new)), "Closed Wednesday, January 13")
        XCTAssertEqual(try self.page(world, new).update?.drawnString, "Live \u{b7} 5:55\u{A0}PM")
        // The predictions file of the new directory, while a record of the old one is still had: its clock is the old file's.
        world.replies["predictions"] = Reply(says: .file(try chances("2027-01-12T23:00:30Z", LiveRunTests.nextEdition)))
        world.run(until: 11 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.predictions?.directory.generatedOn, "2026-12-01")
        XCTAssertEqual(DirectoryChangeTests.said(try self.page(world, old)), "Closed Wednesday, January 13")
        XCTAssertEqual(DirectoryChangeTests.said(try self.page(world, new)), "Closed Wednesday, January 13")
    }

    private var saved: ChosenSchools {
        var all = ChosenSchools()
        all.add(home)
        all.add(other)
        return all
    }

    private func row(_ world: World, _ record: SchoolRecord) throws -> [String] {
        let days = try XCTUnwrap(savedDays(saved, records: [other: record], isOut: { _ in false }, world.fed().forRows))
        return shownTexts(in: try XCTUnwrap(days.others.first)).map { $0.drawnString.replacingOccurrences(of: "\u{A0}", with: " ") }
    }

    private func card(_ world: World, _ record: SchoolRecord) throws -> [String] {
        let card = mapCard(record, at: MapPlace(lat: 41, lon: -84), world.fed().forRows)
        return shownTexts(in: card.says).map { $0.drawnString.replacingOccurrences(of: "\u{A0}", with: " ") }
    }

    private func page(_ world: World, _ record: SchoolRecord) throws -> MySchoolModel {
        return try XCTUnwrap(schoolPage(HomeSchool(id: record.id), row: nil, record: record, isMissing: false, isOut: true, in: saved, world.fed()).model)
    }

    /// The reads of the other schools' records keep where each school stood, whichever read brought the record, and a
    /// record that is only old is not taken from another directory before a live file is of that one.
    func testTheRecordsOfTheOthers() throws {
        let old = try record(other, LiveRunTests.edition)
        let new = try record(other, LiveRunTests.nextEdition)
        var run = RecordRun()
        run.took(old)
        run.took(new)
        let had = try XCTUnwrap(run.record(of: other))
        XCTAssertEqual(had.index, Place.after.other)
        XCTAssertEqual(had.place(in: old.directory)?.school, Place.before.other)
        XCTAssertEqual(had.standing(in: old.directory)?.index, Place.before.other)
        XCTAssertEqual(had.standing(in: old.directory)?.directory, old.directory)
        XCTAssertNil(old.standing(in: new.directory))
        // A record that knows more than the one had, as the home school's own read may, loses none of it.
        var second = RecordRun()
        second.took(new)
        second.took(new.following(old))
        XCTAssertEqual(second.record(of: other)?.place(in: old.directory)?.school, Place.before.other)
        // Another school's record gives none of its places.
        XCTAssertNil(new.following(try record(home, LiveRunTests.edition)).place(in: old.directory))
        // Two directories before are kept, and no more.
        var record = old
        for day in ["2026-12-01", "2026-12-15", "2027-01-05"] {
            record = try self.record(other, ["generated_on": day, "schools": 7, "districts": 2]).following(record)
        }
        XCTAssertNotNil(record.place(in: DirectoryStamp(generatedOn: "2026-12-01", schools: 7, districts: 2)))
        XCTAssertNil(record.place(in: old.directory))
    }

    // The phone's copies --------------------------------------------------------------------------

    /// A host that gives a file its tag and answers "not changed" to it.
    private final class Host {
        var files: [String: (tag: Data, body: Data)] = [:]
        private(set) var tags: [(name: String, tag: Data?)] = []

        func answer(_ name: String, _ tag: Data?) -> Reply {
            if ["closings", "predictions"].contains(name) {
                tags.append((name, tag))
            }
            guard let file = files[name.replacingOccurrences(of: " again", with: "")] else {
                return Reply(says: .nothing)
            }
            return Reply(says: tag == file.tag ? .unchanged : .file(file.body), tag: file.tag)
        }
    }

    private func put(_ host: Host, site edition: Object) {
        host.files["list"] = (Data(), fixtures.list(edition))
        host.files["index"] = (Data(), fixtures.index(edition))
        host.files["shard " + home.id] = (Data(), shard(edition))
    }

    private func launch(_ at: String, _ host: Host, _ phone: LiveRunTests.Phone) throws -> World {
        let world = try launch(at, closings: nil, predictions: nil, on: phone)
        world.network = { host.answer($0, $1) }
        return world
    }

    private func kept(_ phone: LiveRunTests.Phone) -> (closings: String?, record: String?) {
        return (phone.read(.live(.closings))?.directory?.generatedOn, phone.read(.record(home))?.directory?.generatedOn)
    }

    /// The app ended and opened again while the directory changes: the phone still has the closings file that goes with
    /// the record it has, so a launch with no network says "Closed" with its age, and so does one that reads the new file.
    /// Once the record of the new directory is had the phone gets that directory's file with it, though its host
    /// has said "not changed" of it since.
    func testANewLaunchWhileTheDirectoryChanges() throws {
        let day = "2027-01-13"
        let phone = LiveRunTests.Phone()
        let host = Host()
        put(host, site: LiveRunTests.edition)
        let first = Data("\"1\"".utf8)
        let next = Data("\"2\"".utf8)
        host.files["closings"] = (first, closings("2027-01-12T22:50:00Z", LiveRunTests.edition, [Row(day: day, place: Place.before.home)]))
        host.files["predictions"] = (Data("\"p\"".utf8), try chances("2027-01-12T22:40:00Z", LiveRunTests.edition))
        let evening = try launch("2027-01-12T22:55:00Z", host, phone)
        evening.run(until: 30_000)
        host.files["closings"] = (next, closings("2027-01-12T22:55:30Z", LiveRunTests.nextEdition, [
            Row(day: day, place: Place.after.home), Row(day: day, place: Place.after.other, status: 1),
        ]))
        evening.run(until: 3 * DirectoryChangeTests.minute)
        XCTAssertEqual(evening.run.closings?.directory.generatedOn, "2026-12-01")
        XCTAssertEqual(kept(phone).closings, "2026-09-24")
        XCTAssertEqual(phone.read(.live(.closings))?.copy.tag?.value, first, "a copy goes with its own tag")

        // With no network.
        let offline = try launch("2027-01-12T23:00:00Z", Host(), phone)
        let offlinePages = Pages(offline)
        offline.run(until: 5 * DirectoryChangeTests.minute)
        XCTAssertEqual(offlinePages.said, ["loading", "Closed Wednesday, January 13"])
        XCTAssertEqual(age(offline), "Updated 5:50 PM")

        // With one: the older file's tag brings the new file whole, and the closing stays through the record's coming.
        let launchTags = host.tags.count
        let online = try launch("2027-01-12T23:00:00Z", host, phone)
        let pages = Pages(online)
        online.run(until: 3 * DirectoryChangeTests.minute)
        XCTAssertEqual(host.tags.dropFirst(launchTags).filter { $0.name == "closings" }.map { $0.tag }, [first, next, next])
        XCTAssertEqual(age(online), "Updated 5:50 PM")
        XCTAssertEqual(kept(phone).closings, "2026-09-24")
        put(host, site: LiveRunTests.nextEdition)
        let siteTags = host.tags.count
        online.run(until: 12 * DirectoryChangeTests.minute)
        XCTAssertEqual(age(online), "Live \u{b7} 5:55 PM")
        XCTAssertEqual(pages.said, ["loading", "Closed Wednesday, January 13"])
        XCTAssertEqual(kept(phone).closings, "2026-12-01")
        XCTAssertEqual(kept(phone).record, "2026-12-01")
        XCTAssertEqual(phone.read(.live(.closings))?.copy.tag?.value, next)
        // It came whole once, with the record, and is asked for by its tag again.
        let since = host.tags.dropFirst(siteTags).filter { $0.name == "closings" }.map { $0.tag }
        XCTAssertEqual(since.filter { $0 == nil }.count, 1, "\(since.count)")
        XCTAssertEqual(since.last, next)

        // And the pair speaks for itself, by its own places.
        let last = try launch("2027-01-12T23:14:00Z", Host(), phone)
        last.run(until: 5_000)
        XCTAssertEqual(last.step.model?.update?.drawnString, "Updated 5:55\u{A0}PM")
        XCTAssertTrue(DirectoryChangeTests.said(last.step.model).contains("Closed"), DirectoryChangeTests.said(last.step.model))
    }

    /// The same for the predictions file: the phone goes on with the one that goes with its record, which tells the
    /// school's clock, until it has the record of the new directory.
    func testThePredictionsFileOnThePhoneStaysWithTheRecord() throws {
        let phone = LiveRunTests.Phone()
        let host = Host()
        put(host, site: LiveRunTests.edition)
        host.files["closings"] = (Data("\"1\"".utf8), closings("2027-01-12T11:50:00Z", LiveRunTests.edition))
        host.files["predictions"] = (Data("\"p\"".utf8), try chances("2027-01-12T11:40:00Z", LiveRunTests.edition))
        let world = try launch("2027-01-12T11:55:00Z", host, phone)
        world.run(until: 30_000)
        host.files["predictions"] = (Data("\"q\"".utf8), try chances("2027-01-12T11:58:00Z", LiveRunTests.nextEdition))
        world.run(until: 7 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.predictions?.directory.generatedOn, "2026-12-01")
        XCTAssertEqual(phone.read(.live(.predictions))?.directory?.generatedOn, "2026-09-24")
        put(host, site: LiveRunTests.nextEdition)
        host.files["closings"] = (Data("\"2\"".utf8), closings("2027-01-12T12:02:30Z", LiveRunTests.nextEdition))
        world.run(until: 16 * DirectoryChangeTests.minute)
        XCTAssertEqual(phone.read(.live(.predictions))?.directory?.generatedOn, "2026-12-01")
        XCTAssertEqual(kept(phone).closings, "2026-12-01")
        XCTAssertEqual(kept(phone).record, "2026-12-01")
    }

    /// A record read again only because it is a week old: the site's own list is of the new directory already and no
    /// live file is. The record had goes with those, so it stays, and the closing with it, live as before; the first live
    /// file of the new directory has it read at once.
    func testAnOldRecordStaysWithTheFilesItGoesWith() throws {
        let day = "2027-01-12"
        let phone = LiveRunTests.Phone()
        let body = shard(LiveRunTests.edition)
        let held = try XCTUnwrap(parseInstant("2027-01-04T12:00:00Z"))
        phone.files[.record(home)] = KeptCopy(item: .record(home), held: held, made: nil, tag: nil, body: body).sealed()
        let world = try launch("2027-01-12T11:55:00Z", closings: closings("2027-01-12T11:50:00Z", LiveRunTests.edition, [Row(day: day, place: Place.before.home)]),
                               predictions: chances("2027-01-12T11:40:00Z", LiveRunTests.edition), on: phone)
        site(world, is: LiveRunTests.nextEdition)
        let pages = Pages(world)
        world.run(until: 10 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.record?.index, Place.before.home)
        XCTAssertEqual(age(world), "Live \u{b7} 6:50 AM")
        XCTAssertLessThanOrEqual(world.asked.filter { $0.name.hasPrefix("list") }.count, 5)
        world.replies["closings"] = Reply(says: .file(closings("2027-01-12T12:04:30Z", LiveRunTests.nextEdition, [Row(day: day, place: Place.after.home)])))
        world.run(until: 12 * DirectoryChangeTests.minute)
        XCTAssertEqual(world.run.record?.index, Place.after.home)
        XCTAssertEqual(age(world), "Live \u{b7} 7:04 AM")
        XCTAssertEqual(pages.said, ["loading", "Closed Tuesday, January 12"])
        XCTAssertEqual(phone.read(.record(home))?.directory?.generatedOn, "2026-12-01")
    }
}
