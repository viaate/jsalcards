import Foundation
import XCTest
@testable import SnowlightCore

/// The Home Screen's widget (Screens/Night.swift, Words/NightLines.swift, State/NightGround.swift), of made-up schools at
/// made-up places: each state's light and words, that a school around is lit by a posted row of that very day alone, and
/// where the ground puts the schools of a quiet place and of a crowded one.
final class NightTests: XCTestCase {
    private let monday = "2027-01-11"
    private let tuesday = "2027-01-12"
    private let school = HomeSchool(id: "000000000002")
    private let home = MapPlace(lat: 41.5, lon: -99.5)

    private func at(_ instant: String) throws -> Int64 {
        return try XCTUnwrap(parseInstant(instant), instant)
    }

    private func json(_ text: String) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(Data(text.utf8)), "the test's own file does not read: \(text)")
    }

    private func directory(_ schools: Int) -> DirectoryStamp {
        return DirectoryStamp(generatedOn: "2026-09-24", schools: schools, districts: 2)
    }

    private func points(_ places: [MapPlace]) -> SchoolPoints {
        return SchoolPoints(
            directory: directory(places.count), longitudes: places.map { Int32(($0.lon * 1e6).rounded()) }, latitudes: places.map { Int32(($0.lat * 1e6).rounded()) },
            districts: Array(repeating: -1, count: places.count)
        )
    }

    /// The school at 1; 0 and 2 to its right and above it, some five miles off; 3 to the left, beyond "nearby"; 4 in another part of the
    /// country; 5 on its own spot.
    private var six: [MapPlace] {
        return [
            MapPlace(lat: 41.5, lon: -99.4), home, MapPlace(lat: 41.57, lon: -99.5), MapPlace(lat: 41.45, lon: -99.85),
            MapPlace(lat: 35, lon: -90), home,
        ]
    }

    private func ground(_ places: [MapPlace]? = nil) throws -> NightGround {
        return try XCTUnwrap(NightGround(of: school, at: 1, points: points(places ?? six)))
    }

    private func record() throws -> SchoolRecord {
        let row = try json(#"["000000000002", "Maple Street School", 0, 0, "0000001", "Synthetic District One", null, null, "GA", null, null, "06", "08", null, null, []]"#)
        return try XCTUnwrap(recordOf(row, index: 1, directory: directory(6), shown: "Maple Street School", districtShown: "Synthetic District One"))
    }

    /// One day's rows: the school's position and its code, 0 closed, 1 delayed, 2 remote, 3 early.
    private func day(_ day: String, _ rows: [(Int, Int)], clock: String = "600", ago: Int = 10) -> String {
        var last = -1
        let gaps = rows.map { row -> Int in
            defer { last = row.0 }
            return row.0 - last - 1
        }
        func each(_ say: (Int) -> String) -> String {
            return rows.map { say($0.1) }.filter { !$0.isEmpty }.joined(separator: ",")
        }
        return #"{"day": "\#(day)", "gaps": \#(gaps), "statuses": \#(rows.map { $0.1 }), "announced": \#(rows.map { _ in ago }), "reasons": \#(rows.map { _ in 0 }), "shifts": [\#(each { $0 == 1 ? "120" : $0 == 3 ? "null" : "" })], "clocks": [\#(each { $0 == 1 ? clock : $0 == 3 ? "750" : "" })], "manual": [], "details": []}"#
    }

    private func closings(_ made: String, _ days: [String] = [], generated: String = "2026-09-24") throws -> ClosingsFile {
        return try XCTUnwrap(parseClosings(try json(
            #"{"schema_version": 1, "generated_at": "\#(made)", "directory": {"generated_on": "\#(generated)", "schools": 6, "districts": 2}, "days": [\#(days.joined(separator: ","))]}"#
        )))
    }

    private func chances(_ made: String, _ first: String, _ one: Double?, _ two: Double?, snow: Bool = false) throws -> PredictionsFile {
        let amount = snow ? #", "snow_cm": [12.7, 20.3]"# : ""
        let days = [one, two].map { chance in
            chance.map { #"{"state": "forecast", "p_no_school": \#($0), "p_delay": 0, "reasons": [0]\#(amount)}"# } ?? #"{"state": "no_threat"}"#
        }
        let second = try XCTUnwrap(siteNextDay(first))
        return try XCTUnwrap(parsePredictions(try json(
            #"{"schema_version": 1, "generated_at": "\#(made)", "directory": {"generated_on": "2026-09-24", "schools": 6, "districts": 2}, "days": ["\#(first)", "\#(second)"], "part": 1, "parts": 127, "school_rows": 0, "districts": [{"district": 0, "time_zone": "America/New_York", "neighbors": [], "days": [\#(days.joined(separator: ", "))]}]}"#
        )))
    }

    private func input(_ closings: ClosingsFile?, _ chances: PredictionsFile?, online: Bool = true, on ground: NightGround? = nil) throws -> GlanceInput {
        let own = try record()
        return GlanceInput(school: school, isGone: false, page: MySchoolInput(
            closings: closings, predictions: chances, season: nil, school: own.index, record: own,
            schoolZone: toldSchoolZone(chances, record: own), viewerZone: "America/New_York", now: 0
        ), postedAlone: false, online: online, ground: ground)
    }

    private func plain(_ text: ShownText?) -> String {
        return (text?.drawnString ?? "-").replacingOccurrences(of: "\u{a0}", with: " ")
    }

    private func light(_ light: Night.Light) -> String {
        switch light {
        case .chance(let part):
            return "ring " + String(Int((part * 100).rounded()))
        case .posted(let status, let isNew):
            return "\(status)" + (isNew ? "" : " old")
        case .plain:
            return "plain"
        case .out:
            return "out"
        case .pick:
            return "pick"
        }
    }

    /// A face as "light|word|small lines|wide lines", each line in its longest form.
    private func said(_ night: Night) -> String {
        let word = plain(night.word) + (night.sign.map(plain) ?? "")
        return [light(night.light), word, plain(night.small.first.first), plain(night.small.second.first), plain(night.wide.first.first), plain(night.wide.second.first)].joined(separator: "|")
    }

    private func faces(_ input: GlanceInput, _ now: String) throws -> [String] {
        return glancePlan(input, now: try at(now)).entries.map { said($0.glance.night) }
    }

    // The words of each state -----------------------------------------------------------------------

    func testTheChance() throws {
        let made = try input(closings("2027-01-11T23:00:00Z"), chances("2027-01-11T22:55:00Z", monday, nil, 0.41))
        XCTAssertEqual(try faces(made, "2027-01-11T23:02:00Z"), [
            "ring 41|41%|Chance of no school|Tomorrow|Chance of no school|Tomorrow",
            // The number goes with its 90 minutes, and the light after it.
            "plain|Not posted|Tomorrow|No closing on file|Tomorrow|No closing or delay on file",
            "out|No update|Since 6:00 PM|-|Since 6:00 PM|-",
            "out|No update|Since Mon 6:00 PM|-|Since Mon 6:00 PM|-",
        ])
        // However high, it never closes the ring.
        XCTAssertEqual(try faces(try input(closings("2027-01-11T23:00:00Z"), chances("2027-01-11T22:55:00Z", monday, nil, 0.99)), "2027-01-11T23:02:00Z").first?.hasPrefix("ring 95|99%|"), true)
    }

    func testAPostedClosing() throws {
        let made = try input(closings("2027-01-12T10:52:00Z", [day(tuesday, [(1, 0)])]), chances("2027-01-12T10:50:00Z", tuesday, 0.41, 0.07))
        XCTAssertEqual(try faces(made, "2027-01-12T10:55:00Z"), [
            "closed|Closed|Today|Posted 5:42 AM|Today|Posted 5:42 AM",
            // The Lock Screen's face changes here, and this one does not: its own second line is no chance.
            "closed|Closed|Today|Posted 5:42 AM|Today|Posted 5:42 AM",
            "closed old|Closed|Today|Updated 5:52 AM|Today|Updated 5:52 AM",
            "out|No update|Since Tue 5:52 AM|-|Since Tue 5:52 AM|-",
        ])
        let evening = try input(closings("2027-01-12T01:52:00Z", [day(tuesday, [(1, 0)])]), nil)
        XCTAssertEqual(try faces(evening, "2027-01-12T01:55:00Z").first, "closed|Closed|Tomorrow|Posted 8:42 PM|Tomorrow|Posted 8:42 PM")
    }

    func testTheOtherStatuses() throws {
        for (code, want) in [
            1: "delayed|Delayed|Today|Starts at 10:00 AM|Today|Starts at 10:00 AM",
            2: "remote|Remote|Today|Posted 5:42 AM|Today|Posted 5:42 AM",
            3: "earlyDismissal|Early|Today|Dismissal at 12:30 PM|Today|Dismissal at 12:30 PM",
        ] {
            XCTAssertEqual(try faces(try input(closings("2027-01-12T10:52:00Z", [day(tuesday, [(1, code)])]), nil), "2027-01-12T10:55:00Z").first, want)
        }
        XCTAssertEqual(
            try faces(try input(closings("2027-01-12T10:52:00Z", [day(tuesday, [(1, 1)], clock: "null")]), nil), "2027-01-12T10:55:00Z").first,
            "delayed|Delayed|Today|2-hour delay|Today|2-hour delay"
        )
    }

    func testADayWithNoSchool() throws {
        XCTAssertEqual(try faces(try input(closings("2027-01-16T14:00:00Z"), nil), "2027-01-16T14:05:00Z").first, "plain|No school|Saturday|Back Monday|Saturday|Back Monday")
        for (now, word) in [("2026-12-28T14:05:00Z", "Winter break"), ("2027-07-06T14:05:00Z", "Summer break"), ("2026-11-26T14:05:00Z", "Thanksgiving")] {
            let made = String(now.prefix(14)) + "00:00Z"
            let face = try XCTUnwrap(try faces(try input(closings(made), nil), now).first)
            XCTAssertTrue(face.hasPrefix("plain|\(word)|Most schools off|Back "), face)
        }
    }

    /// A posted day that is not today says so in the first line under the word, the bright one, on every size of every look, each
    /// of its forms; how many are closed never stands there.
    func testTheDayStandsRightUnderTheWord() throws {
        for (made, now, when) in [("2027-01-12T01:52:00Z", "2027-01-12T01:55:00Z", "Tomorrow"), ("2027-01-12T10:52:00Z", "2027-01-12T10:55:00Z", "Today")] {
            for code in 0 ... 3 {
                let input = try input(closings(made, [day(tuesday, [(0, 0), (1, code), (2, 0)])]), nil, on: ground())
                let glance = try XCTUnwrap(glancePlan(input, now: try at(now)).entries.first).glance
                let night = glance.night
                XCTAssertEqual(night.count != nil, code == 0)
                let lines = [night.small, night.wide] + NightSize.allCases.map { night.beamLines($0) }
                for first in lines.map({ $0.first }) + [night.foot(isWide: false), night.foot(isWide: true)] {
                    XCTAssertFalse(first.isEmpty)
                    XCTAssertTrue(first.allSatisfy { plain($0).hasPrefix(when) }, "\(code) \(first.map(plain))")
                }
                if let count = night.count {
                    XCTAssertEqual(night.wide.first.map(plain), [when + (when == "Today" ? " · Posted 5:42 AM" : " · Posted 8:42 PM"), when])
                    XCTAssertEqual(night.wide.second, [count])
                }
                XCTAssertTrue(plain(glance.nightSpoken).lowercased().contains(when.lowercased()), plain(glance.nightSpoken))
            }
        }
    }

    /// Every Saturday and Sunday is "No school", in a break too, on every size of every look, and VoiceOver says so.
    func testAWeekendIsNoSchool() throws {
        for (now, day, back) in [
            ("2027-01-16T14:05:00Z", "Saturday", "Back Monday"), ("2026-12-26T15:05:00Z", "Saturday", "Back Mon, Jan 4"), ("2026-12-27T15:05:00Z", "Sunday", "Back Mon, Jan 4"),
            ("2026-11-28T15:05:00Z", "Saturday", "Back Monday"),
        ] {
            let glance = try XCTUnwrap(glancePlan(try input(nil, nil), now: try at(now)).entries.first).glance
            let night = glance.night
            XCTAssertEqual(said(night), "plain|No school|\(day)|\(back)|\(day)|\(back)")
            XCTAssertEqual(NightSize.allCases.map { night.beamLines($0) }, [night.small, night.wide, night.wide])
            XCTAssertEqual([false, true].map { Set(night.foot(isWide: $0).map(plain)) }, [["\(day) · \(back)"], ["\(day) · \(back)"]])
            XCTAssertTrue(plain(glance.nightSpoken).hasPrefix("No school today, Next chance "), plain(glance.nightSpoken))
            XCTAssertEqual(plain(glance.lines.first.first), "No school today")
        }
        // In the summer too; and on the evening before, for tomorrow.
        let summer = try XCTUnwrap(glancePlan(try input(nil, nil), now: try at("2027-07-10T15:05:00Z")).entries.first).glance
        XCTAssertTrue(said(summer.night).hasPrefix("plain|No school|Saturday|Back "), said(summer.night))
        XCTAssertTrue(plain(summer.nightSpoken).hasPrefix("No school today, "), plain(summer.nightSpoken))
        let friday = try XCTUnwrap(glancePlan(try input(closings("2027-01-15T22:00:00Z"), chances("2027-01-15T22:00:00Z", "2027-01-15", nil, nil)), now: try at("2027-01-15T22:05:00Z")).entries.first).glance
        XCTAssertEqual(said(friday.night), "plain|No school|Saturday|Back Monday|Saturday|Back Monday")
        XCTAssertTrue(plain(friday.nightSpoken).hasPrefix("No school tomorrow, "), plain(friday.nightSpoken))
    }

    func testNothingKnown() throws {
        XCTAssertEqual(try faces(try input(nil, nil), "2027-01-12T10:55:00Z"), ["out|No data|Tap to open|-|Tap to open|-"])
        XCTAssertEqual(try faces(try input(nil, nil, online: false), "2027-01-12T10:55:00Z").first, "out|No data|Tap to open|Offline|Tap to open|Offline")
        let none = GlanceInput(school: nil, isGone: false, page: nil, postedAlone: false, online: true)
        XCTAssertEqual(try faces(none, "2027-01-12T10:55:00Z"), ["pick|Pick a school|Tap to pick|-|Tap to pick|-"])
    }

    // The schools around ----------------------------------------------------------------------------

    /// A light is a row of the very day the words are about; remote and early have none.
    func testOnlyAPostedSchoolIsLit() throws {
        let rows = [day(monday, [(3, 0)]), day(tuesday, [(0, 0), (1, 0), (2, 1), (3, 2), (4, 0)])]
        let made = try input(closings("2027-01-12T10:52:00Z", rows), nil, on: ground())
        let entries = glancePlan(made, now: try at("2027-01-12T10:55:00Z")).entries
        // The school itself is no dot, and one in another part of the country is on no picture.
        XCTAssertEqual(entries[0].glance.night.closed, [0])
        XCTAssertEqual(entries[0].glance.night.delayed, [2])
        XCTAssertEqual(said(entries[0].glance.night), "closed|Closed|Today|Posted 5:42 AM|Today · Posted 5:42 AM|2 of 4 nearby schools")
        // Once the file is old, every light around is out, and the count is gone.
        XCTAssertEqual(entries[1].glance.night.closed, [])
        XCTAssertEqual(entries[1].glance.night.delayed, [])
        XCTAssertEqual(said(entries[1].glance.night), "closed old|Closed|Today|Updated 5:52 AM|Today|Updated 5:52 AM")
    }

    /// Beside a chance of tomorrow, the lights are tomorrow's, not today's.
    func testTheLightsAreOfTheWordsOwnDay() throws {
        let rows = [day(monday, [(0, 0)]), day(tuesday, [(3, 0)])]
        let made = try input(closings("2027-01-11T23:00:00Z", rows), chances("2027-01-11T22:55:00Z", monday, nil, 0.41), on: ground())
        let night = try XCTUnwrap(glancePlan(made, now: try at("2027-01-11T23:02:00Z")).entries.first).glance.night
        XCTAssertEqual(light(night.light), "ring 41")
        XCTAssertEqual(night.closed, [3])
    }

    /// Positions of another edition of the directory name other schools: nothing is lit by them.
    func testAGroundOfAnotherDirectoryLightsNothing() throws {
        let file = try closings("2027-01-12T10:52:00Z", [day(tuesday, [(0, 0), (1, 0)])], generated: "2026-10-01")
        XCTAssertEqual(nightPosted(try ground(), file).count, 0)
        XCTAssertEqual(nightPosted(try ground(), try closings("2027-01-12T10:52:00Z", [day(tuesday, [(0, 0)])])).count, 1)
        XCTAssertEqual(nightPosted(nil, file).count, 0)
        XCTAssertEqual(nightPosted(try ground(), nil).count, 0)
    }

    // The ground --------------------------------------------------------------------------------------

    func testWhereTheSchoolsStand() throws {
        let made = try ground()
        XCTAssertEqual(made.near, [0, 2, 5])
        XCTAssertTrue(made.isOf(school))
        XCTAssertFalse(made.isOf(HomeSchool(id: "000000000003")))
        for size in NightSize.allCases {
            let place = try XCTUnwrap(made.place(size))
            XCTAssertEqual(place.zoom, size.farthest)
            let spots = Dictionary(uniqueKeysWithValues: place.dots.map { ($0.school, $0) })
            // One on the school's own mark is left out, as is one beyond the rim.
            XCTAssertNil(spots[5])
            XCTAssertNil(spots[4])
            let right = try XCTUnwrap(spots[0]), above = try XCTUnwrap(spots[2])
            XCTAssertEqual(right.y, size.home.y, accuracy: 0.11)
            XCTAssertEqual(right.x, size.home.x + 512 * pow(2, place.zoom) * 0.1 / 360, accuracy: 0.06)
            XCTAssertEqual(above.x, size.home.x, accuracy: 0.11)
            XCTAssertLessThan(above.y, size.home.y - 14)
            // The picture's middle is below the school, by as much as the school stands above it.
            let middle = made.middle(place)
            XCTAssertEqual((middle.lon - home.lon) / 360 * 512 * pow(2, place.zoom), size.width / 2 - size.home.x, accuracy: 0.01)
            XCTAssertLessThan(middle.lat, home.lat)
        }
        XCTAssertNil(NightGround(of: school, at: 6, points: points(six)))
    }

    /// Where schools stand thick, the map comes closer, no dot touches another, none is under the words, and the number of
    /// them stays what a picture has room for.
    func testACrowdedPlace() throws {
        var places = [MapPlace(lat: 41, lon: -99), home]
        for row in -40 ... 40 {
            for column in -40 ... 40 where row != 0 || column != 0 {
                places.append(MapPlace(lat: home.lat + Double(row) * 0.009, lon: home.lon + Double(column) * 0.012))
            }
        }
        let made = try ground(places)
        for size in NightSize.allCases {
            let place = try XCTUnwrap(made.place(size))
            XCTAssertGreaterThan(place.zoom, size.farthest)
            XCTAssertLessThanOrEqual(place.zoom, size.farthest + 3)
            XCTAssertLessThanOrEqual(place.dots.count, size.most)
            XCTAssertGreaterThan(place.dots.count, size.most / 3)
            for (at, dot) in place.dots.enumerated() {
                XCTAssertFalse(size.shades.contains { $0.dark(over: NightSpot(x: dot.x, y: dot.y)) > 0.56 })
                XCTAssertGreaterThan(hypot(dot.x - size.home.x, dot.y - size.home.y), 13.8)
                XCTAssertFalse(place.dots[..<at].contains { hypot($0.x - dot.x, $0.y - dot.y) < 3.3 })
            }
        }
    }

    /// It comes back from its file as it was; other bytes are none; and a picture's name follows what it is drawn by.
    func testTheFiles() throws {
        let made = try ground()
        XCTAssertEqual(NightGround.decode(made.bytes()), made)
        XCTAssertNil(NightGround.decode(Data("{}".utf8)))
        XCTAssertNil(NightGround.decode(nil))
        let folder = NightGround.folder(in: URL(fileURLWithPath: "shared", isDirectory: true))
        XCTAssertEqual(NightGround.file(of: school, in: folder).pathComponents.suffix(3), ["shared", "Night", "000000000002.json"])
        let small = try XCTUnwrap(made.place(.small))
        XCTAssertEqual(made.picture(small, scale: 3, in: folder).lastPathComponent, "000000000002-small_1_3_775_4150000_-9950000.png")
        let names = Set(try NightSize.allCases.flatMap { size in try [2, 3].map { made.picture(try XCTUnwrap(made.place(size)), scale: $0, in: folder).lastPathComponent } })
        XCTAssertEqual(names.count, 6)
    }

    /// A shade is black in its middle, by its strength, and gone at its rim.
    func testTheShades() {
        for shade in NightSize.allCases.flatMap({ $0.shades }) {
            XCTAssertEqual(shade.dark(at: 0), shade.strength, accuracy: 1e-9)
            XCTAssertEqual(shade.dark(at: 1), 0, accuracy: 1e-9)
            XCTAssertEqual(shade.dark(at: 1.4), 0, accuracy: 1e-9)
            XCTAssertGreaterThan(shade.dark(at: 0.4), shade.dark(at: 0.6))
        }
    }

    // The editor's list, and the name --------------------------------------------------------------------

    /// The line chosen in the widget's editor means one school, also once the app no longer lists it.
    func testTheLineChosen() throws {
        func school(_ id: String, _ name: String, _ place: String?) -> SharedSchool {
            SharedSchool(school: HomeSchool(id: id), name: ShownText(name), place: place.map { ShownText($0) })
        }
        let maple = school("000000000002", "Maple Street School", "Wrenwood, GA")
        let lake = school("A0100000", "Lakeside Elementary School", "Tarnby, MO")
        let other = school("000000000004", "Lakeside Elementary School", "Wrenwood, GA")
        XCTAssertEqual(SharedPicked.lines([maple, lake]).map { plain($0) }, ["My School", "Maple Street School", "Lakeside Elementary School"])
        XCTAssertEqual(SharedPicked.lines([maple, lake, other, other]).map { plain($0) }, [
            "My School", "Maple Street School", "Lakeside Elementary School, Tarnby, MO", "Lakeside Elementary School, Wrenwood, GA",
        ])
        XCTAssertNil(SharedPicked.school(Data("My School".utf8), of: [maple], kept: nil))
        // The first line's name in the builds before: a widget that has it kept stays with the home school.
        XCTAssertNil(SharedPicked.school(Data("Home school".utf8), of: [maple], kept: nil))
        XCTAssertNil(SharedPicked.school(Data("Lakeside Elementary School".utf8), of: [maple], kept: Data("no".utf8)))
        XCTAssertEqual(SharedPicked.school(Data("Lakeside Elementary School".utf8), of: [maple, lake], kept: nil), lake.school)
        let kept = try XCTUnwrap(SharedPicked.bytes(nil, Data("Lakeside Elementary School".utf8), means: lake.school))
        XCTAssertNil(SharedPicked.bytes(kept, Data("Lakeside Elementary School".utf8), means: lake.school))
        XCTAssertEqual(SharedPicked.school(Data("Lakeside Elementary School".utf8), of: [maple], kept: kept), lake.school)
        XCTAssertEqual(SharedPicked.school(Data("Lakeside Elementary School".utf8), of: [maple, lake, other], kept: kept), lake.school)
        XCTAssertEqual(SharedPicked.school(Data("Lakeside Elementary School, Wrenwood, GA".utf8), of: [maple, lake, other], kept: kept), other.school)
    }

    /// The saved schools that are listed, home first, with the names they were picked by.
    func testTheSharedList() throws {
        let store = try XCTUnwrap(UserDefaults(suiteName: "NightTests"))
        defer { store.removePersistentDomain(forName: "NightTests") }
        store.set(["000000000002", "A0100000", "000000000001"], forKey: ChosenSchools.storeKey)
        store.set(["000000000001"], forKey: ChosenSchools.goneKey)
        store.set(["000000000002": ["Maple Street School", "Wrenwood, GA"]], forKey: ChosenSchools.saidKey)
        let read = SharedSchools.read(SharedSchools.bytes(of: ChosenSchools.kept(in: store)))
        XCTAssertEqual(read.map { $0.school.id }, ["000000000002", "A0100000"])
        XCTAssertEqual(read.map { plain($0.name) }, ["Maple Street School", "Your school"])
        XCTAssertEqual(read.map { plain($0.place) }, ["Wrenwood, GA", "-"])
        XCTAssertEqual(SharedSchools.read(nil), [])
        XCTAssertEqual(SharedSchools.read(Data("no".utf8)), [])
    }

    /// What was read of a school stays for a week after a widget last asked for it, and no clock makes it stay longer.
    func testTheSchoolsAskedFor() throws {
        let one = HomeSchool(id: "000000000002")
        let other = HomeSchool(id: "A0100000")
        let first = try XCTUnwrap(SharedAsked.bytes(nil, with: one, at: 1_000))
        let both = try XCTUnwrap(SharedAsked.bytes(first, with: other, at: 1_000 + dayMs))
        XCTAssertEqual(Set(SharedAsked.read(both, at: 1_000 + dayMs)), [one, other])
        XCTAssertEqual(SharedAsked.read(both, at: 1_000 + 7 * dayMs), [other])
        XCTAssertEqual(SharedAsked.read(both, at: 1_000 + 8 * dayMs), [])
        let back = try XCTUnwrap(SharedAsked.bytes(both, with: one, at: 500))
        XCTAssertEqual(SharedAsked.read(back, at: 500 + 7 * dayMs), [])
        XCTAssertEqual(SharedAsked.read(Data("no".utf8), at: 0), [])
    }

    /// The gallery's face is not said to be loading.
    func testTheExampleIsSaidAsItLooks() {
        XCTAssertEqual(plain(Glance.example.nightSpoken), "41 percent chance of no school, Tomorrow")
    }

    func testALongNameIsCutBetweenWords() {
        let rows = Night.names(ShownText("Maple Street Science School")).map { $0.map(plain) }
        XCTAssertEqual(rows, [["Maple Street Science School"], ["Maple", "Street Science School"], ["Maple Street", "Science School"], ["Maple Street Science", "School"]])
        XCTAssertEqual(Night.names(ShownText("Maple")).count, 1)
        XCTAssertEqual(NightLines.beforeTail(ShownText("No update"))?.drawnString, "No u")
        XCTAssertNil(NightLines.beforeTail(ShownText("Closed")))
    }

    /// A ground is made by the school's record, of the same directory, and stands until either is another.
    func testAGroundByTheRecord() throws {
        let made = try XCTUnwrap(NightGround.made(of: record(), points: points(six)))
        XCTAssertEqual(made, try ground())
        XCTAssertTrue(made.stands(for: try record(), points: points(six)))
        XCTAssertFalse(made.stands(for: try record(), points: points(six + [home])))
        XCTAssertNil(NightGround.made(of: try record(), points: points(six + [home])))
        var moved = six
        moved[1] = MapPlace(lat: 41.6, lon: -99.5)
        XCTAssertFalse(made.stands(for: try record(), points: points(moved)))
    }
}
