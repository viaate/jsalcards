import Foundation
import XCTest
@testable import SnowlightCore

/// The Home Screen widget's other two looks (Screens/HomeLook.swift, State/HillPlan.swift, HillInk.swift, BeamGround.swift,
/// SharedLooks.swift), of made-up schools at made-up places: that they say the night map's own words, that only a posted closing
/// makes the snowflake whole, and where the low camera sees the schools of a quiet place, a crowded one and a town's edge.
final class LookTests: XCTestCase {
    private let school = HomeSchool(id: "000000000002")
    private let home = MapPlace(lat: 41.5, lon: -99.5)

    private func ground(_ others: [MapPlace]) throws -> NightGround {
        let places = [home] + others
        let points = SchoolPoints(
            directory: DirectoryStamp(generatedOn: "2026-09-24", schools: places.count, districts: 1), longitudes: places.map { Int32(($0.lon * 1e6).rounded()) },
            latitudes: places.map { Int32(($0.lat * 1e6).rounded()) }, districts: Array(repeating: -1, count: places.count)
        )
        return try XCTUnwrap(NightGround(of: school, at: 0, points: points))
    }

    private func plain(_ text: ShownText?) -> String {
        return (text?.drawnString ?? "-").replacingOccurrences(of: "\u{a0}", with: " ")
    }

    private func night(_ light: Night.Light, _ word: String, small: ([String], [String]), wide: ([String], [String])? = nil, sign: String? = nil, count: String? = nil) -> Night {
        func lines(_ two: ([String], [String])) -> Night.Lines {
            return Night.Lines(first: two.0.map { ShownText($0) }, second: two.1.map { ShownText($0) })
        }
        var made = Night(light: light, word: ShownText(word), sign: sign.map { ShownText($0) }, small: lines(small), wide: lines(wide ?? small))
        made.count = count.map { ShownText($0) }
        return made
    }

    // The words ---------------------------------------------------------------------------------------

    func testTheNamesAndWhatTheGallerySays() {
        XCTAssertEqual(HomeLook.allCases.map { plain($0.name) }, ["Night map", "Snow hill", "Light beams"])
        XCTAssertEqual(plain(HomeLook.what), "Look")
        XCTAssertEqual(HomeLook.allCases.map { HomeLook.chosen(Data(plain($0.name).utf8)) }, HomeLook.allCases)
        XCTAssertNil(HomeLook.chosen(Data("hill".utf8)))
        // Whose map it is stands with the two that show one, and with no other.
        XCTAssertEqual(HomeLook.allCases.map { plain($0.about).hasSuffix(" Map © OpenStreetMap contributors.") }, [true, false, true])
        XCTAssertEqual(Set(HomeLook.allCases.map { plain($0.about) }).count, 3)
    }

    /// The one line in the snow is made of the night map's own words, the longest form first.
    func testTheLineInTheSnow() {
        let chance = night(.chance(0.41), "41", small: (["Chance of no school"], ["Tomorrow"]), sign: "%")
        XCTAssertEqual(chance.foot(isWide: false).map(plain), ["Chance of no school"])
        XCTAssertEqual(chance.foot(isWide: true).map(plain), ["Chance of no school tomorrow"])
        XCTAssertEqual(plain(chance.day), "Tomorrow")
        let friday = night(.chance(0.41), "41", small: (["Chance of no school"], ["Friday"]), sign: "%")
        XCTAssertEqual(friday.foot(isWide: true).map(plain), ["Chance of no school Friday"])
        let closed = night(
            .posted(.closed, isNew: true), "Closed", small: (["Today"], ["Posted 5:42 AM"]), wide: (["Today · Posted 5:42 AM", "Today"], ["66 of 96 nearby schools"]), count: "66 of 96 nearby schools"
        )
        XCTAssertEqual(closed.foot(isWide: false).map(plain), ["Today · Posted 5:42 AM"])
        XCTAssertEqual(closed.foot(isWide: true).map(plain), ["Today · Posted 5:42 AM"])
        XCTAssertNil(closed.day)
        let none = night(.plain, "Not posted", small: (["Today"], ["No closing on file"]), wide: (["Today"], ["No closing or delay on file"]))
        XCTAssertEqual(none.foot(isWide: false).map(plain), ["Today · No closing on file"])
        XCTAssertEqual(none.foot(isWide: true).map(plain), ["Today · No closing or delay on file", "Today · No closing on file"])
        let out = night(.out, "No update", small: (["Since 6:00 PM"], []))
        XCTAssertEqual(out.foot(isWide: true).map(plain), ["Since 6:00 PM"])
    }

    /// How many are closed is seen from above on the medium light beams, so it is said on the large one alone.
    func testTheLinesOfTheLightBeams() {
        let closed = night(
            .posted(.closed, isNew: true), "Closed", small: (["Today"], ["Posted 5:42 AM"]), wide: (["Today · Posted 5:42 AM", "Today"], ["66 of 96 nearby schools"]), count: "66 of 96 nearby schools"
        )
        XCTAssertEqual(NightSize.allCases.map { plain(closed.beamLines($0).first.first) }, ["Today", "Today", "Today · Posted 5:42 AM"])
        XCTAssertEqual(NightSize.allCases.map { plain(closed.beamLines($0).second.first) }, ["Posted 5:42 AM", "Posted 5:42 AM", "66 of 96 nearby schools"])
    }

    // The snow hill -----------------------------------------------------------------------------------

    /// Only a posted closing that is not old lights all of it; a chance never does, and every other status none.
    func testHowMuchOfTheSnowflakeIsLit() {
        func share(_ light: Night.Light) -> Double {
            return night(light, "x", small: ([], [])).share
        }
        XCTAssertEqual(share(.chance(0.41)), 0.41)
        XCTAssertEqual(share(.posted(.closed, isNew: true)), 1)
        for light in [Night.Light.posted(.closed, isNew: false), .posted(.delayed, isNew: true), .posted(.remote, isNew: true), .posted(.earlyDismissal, isNew: true), .plain, .out, .pick] {
            XCTAssertEqual(share(light), 0)
        }
        for size in NightSize.allCases {
            let plan = HillPlan(size, width: size.width, side: 16)
            XCTAssertLessThan(plan.level(1), 0)
            // The highest chance leaves a tip that is dark: some points of it, not a hair.
            XCTAssertGreaterThan(plan.level(0.95), plan.top + 4.5)
            XCTAssertGreaterThan(plan.level(0.8), plan.level(0.95))
            XCTAssertEqual(plan.level(0), plan.foot)
            XCTAssertEqual(plan.level(0.5), (plan.foot + plan.top) / 2, accuracy: 1e-9)
        }
    }

    /// The whole snowflake is inside the widget, and over the hill; every line is inside it too, on a narrow phone as on a wide one.
    func testTheHillHoldsItAll() {
        for size in NightSize.allCases {
            for width in [size.width * 0.92, size.width, size.width * 1.1] {
                let plan = HillPlan(size, width: width, side: 16)
                XCTAssertGreaterThan(plan.top, 5)
                XCTAssertLessThan(plan.foot, plan.crest)
                let half = 400 * plan.scale
                XCTAssertGreaterThan(plan.middle - half, 8)
                XCTAssertLessThan(plan.middle + half, width - 8)
                XCTAssertEqual(plan.hill(at: plan.middle), plan.crest)
                XCTAssertGreaterThan(plan.hill(at: 0), plan.crest)
                XCTAssertGreaterThan(plan.hill(at: width), plan.crest)
                for line in [plan.number, plan.word, plan.first, plan.only, plan.second, plan.name, plan.two?.word, plan.two?.first, plan.two?.second].compactMap({ $0 }) {
                    XCTAssertLessThan(line.at, plan.height - 12)
                    XCTAssertGreaterThan(line.at - line.size, 8)
                    XCTAssertGreaterThan(line.room, 100)
                    XCTAssertLessThanOrEqual(line.room, width - 32)
                }
                // What is written in the snow is under the hill's whole edge at that side.
                if plan.isInSnow {
                    XCTAssertGreaterThan(plan.number.at - plan.number.size * 0.72, plan.hill(at: 16))
                    if let word = plan.two?.word {
                        XCTAssertGreaterThan(word.at - word.size * 0.72, plan.hill(at: 16))
                    }
                }
            }
        }
    }

    /// The snowflake is the icon's: as wide and as high as its arms, not the sky around it; its foot is along the hill.
    func testTheSnowflakeIsTheIcons() {
        for size in NightSize.allCases {
            for width in [size.width * 0.92, size.width, size.width * 1.1] {
                let plan = HillPlan(size, width: width, side: 16)
                let flake = plan.flake
                func area(_ spots: [NightSpot]) -> Double {
                    return zip(spots, spots.dropFirst() + spots.prefix(1)).map { $0.x * $1.y - $1.x * $0.y }.reduce(0, +) / 2
                }
                XCTAssertEqual(flake.map { $0.y }.min() ?? 0, plan.top, accuracy: 0.01)
                XCTAssertEqual((flake.map { $0.x }.max() ?? 0) - plan.middle, 410.2 * plan.scale, accuracy: 0.5)
                XCTAssertEqual(plan.middle - (flake.map { $0.x }.min() ?? 0), 410.2 * plan.scale, accuracy: 0.5)
                XCTAssertTrue(flake.allSatisfy { $0.y <= plan.hill(at: $0.x) - (plan.crest - plan.foot) + 0.01 })
                XCTAssertGreaterThan(flake.filter { abs($0.y - plan.hill(at: $0.x) + (plan.crest - plan.foot)) < 0.01 }.count, 10)
                // A third of the room it stands in, and one outline that never turns back.
                let box = 820.4 * 518 * plan.scale * plan.scale
                XCTAssertGreaterThan(area(flake), box * 0.28)
                XCTAssertLessThan(area(flake), box * 0.5)
            }
        }
    }

    /// A child reads it at a glance, and so does one who sees badly: words on what they stand on, 4.5 to 1.
    func testTheWordsCanBeRead() {
        func bright(_ color: TokenColor) -> Double {
            func one(_ part: Double) -> Double {
                return part <= 0.04045 ? part / 12.92 : pow((part + 0.055) / 1.055, 2.4)
            }
            return 0.2126 * one(Double(color.red) / 255) + 0.7152 * one(Double(color.green) / 255) + 0.0722 * one(Double(color.blue) / 255)
        }
        func apart(_ one: TokenColor, _ other: TokenColor) -> Double {
            let (a, b) = (bright(one), bright(other))
            return (max(a, b) + 0.05) / (min(a, b) + 0.05)
        }
        let all: [Night.Light] = [.chance(0.5), .plain, .out, .pick] + [StatusKey.closed, .delayed, .remote, .earlyDismissal].flatMap { [.posted($0, isNew: true), .posted($0, isNew: false)] }
        for light in all {
            let ink = HillInk.of(light)
            XCTAssertGreaterThan(apart(ink.small, ink.snow[2]), 4.5, "\(light), the small lines")
            XCTAssertGreaterThan(apart(ink.ink, ink.snow[1]), 3, "\(light), the big word in the snow")
            XCTAssertGreaterThan(apart(ink.big, ink.sky[1]), 3, "\(light), the big word in the sky")
            XCTAssertGreaterThan(apart(ink.name, ink.sky[0]), 4.5, "\(light), the name")
            XCTAssertGreaterThan(apart(ink.light[0], ink.dim), 1.2, "\(light), what is lit")
        }
    }

    // The light beams ----------------------------------------------------------------------------------

    /// It looks to where the schools are: the town stands before the school whichever side it is on.
    func testItLooksAtTheTown() throws {
        for (east, north) in [(1.0, 0.0), (0, 1), (-1, 0), (0, -1)] {
            var town: [MapPlace] = []
            for row in 0 ..< 8 {
                for column in 0 ..< 8 {
                    let ahead = 0.04 + Double(row) * 0.012, aside = (Double(column) - 3.5) * 0.012
                    town.append(MapPlace(lat: home.lat + (north * ahead + east * aside) * 0.75, lon: home.lon + east * ahead + north * aside))
                }
            }
            let made = try ground(town)
            for size in NightSize.allCases {
                let place = try XCTUnwrap(made.beams(size))
                let view = size.beams
                XCTAssertGreaterThan(place.dots.count, 10, "\(size) \(east) \(north)")
                XCTAssertGreaterThan(place.dots.filter { $0.y < view.home.y }.count * 2, place.dots.count, "\(size) \(east) \(north)")
                XCTAssertEqual(place.dots.map { $0.y }, place.dots.map { $0.y }.sorted())
            }
        }
    }

    /// A crowded town some way off stays in the picture as the camera comes closer.
    func testATownSomeWayOff() throws {
        for away in [0.15, 0.2, 0.25, 0.3] {
            var places: [MapPlace] = []
            for row in 0 ..< 20 {
                for column in 0 ..< 20 {
                    places.append(MapPlace(lat: home.lat + (Double(row) - 9.5) * 0.004, lon: home.lon + away + (Double(column) - 9.5) * 0.005))
                }
            }
            let made = try ground(places)
            for size in NightSize.allCases {
                XCTAssertGreaterThan(try XCTUnwrap(made.beams(size)).dots.count, size.beams.most / 4, "\(size) \(away)")
            }
        }
    }

    func testACrowdedPlaceFromLow() throws {
        var places: [MapPlace] = []
        for row in -40 ... 40 {
            for column in -40 ... 40 where row != 0 || column != 0 {
                places.append(MapPlace(lat: home.lat + Double(row) * 0.009, lon: home.lon + Double(column) * 0.012))
            }
        }
        let made = try ground(places)
        for size in NightSize.allCases {
            let view = size.beams
            let place = try XCTUnwrap(made.beams(size))
            XCTAssertLessThanOrEqual(place.dots.count, view.most)
            XCTAssertGreaterThan(place.dots.count, view.most / 4)
            for (at, dot) in place.dots.enumerated() {
                XCTAssertGreaterThan(dot.y, view.far)
                XCTAssertGreaterThan(hypot(dot.x - view.home.x, (dot.y - view.home.y) * 1.6), 14.8)
                XCTAssertFalse(place.dots[..<at].contains { hypot($0.x - dot.x, $0.y - dot.y) < 2.4 })
                // No school stands at the name, and no light goes into the words.
                if let name = view.name {
                    XCTAssertFalse(dot.x < name.x && dot.y > name.y)
                }
                if dot.x < view.wordsEnd {
                    XCTAssertGreaterThanOrEqual(dot.y - view.rise(dot.x, dot.y), min(view.words, dot.y))
                }
            }
        }
    }

    /// No light stands on a line of words or touches one, and one under it ends below it; elsewhere all is as without words.
    func testTheWordsStandFree() {
        let line = BeamLine(left: 16, right: 100, top: 84, bottom: 98)
        for (x, y) in [(50.0, 90.0), (103, 90), (50, 101), (16, 84)] {
            XCTAssertEqual(BeamView.clear(x, y, of: [line]), 0, "\(x) \(y)")
        }
        XCTAssertEqual(BeamView.clear(108, 90, of: [line]), 0.5, accuracy: 1e-9)
        XCTAssertEqual(BeamView.clear(130, 90, of: [line]), 1)
        XCTAssertEqual(BeamView.clear(50, 90, of: []), 1)
        for size in NightSize.allCases {
            let view = size.beams
            let y = view.height - 20
            XCTAssertLessThanOrEqual(view.rise(50, y, under: [BeamLine(left: 16, right: 100, top: y - 20, bottom: y - 10)]), 6)
            XCTAssertEqual(view.rise(260, y, under: [line]), view.rise(260, y))
            XCTAssertEqual(view.rise(50, y, under: []), view.rise(50, y))
            // The plus of "Pick a school" is whole, and away from the edge.
            XCTAssertLessThanOrEqual(view.picking.home.x + 15 * view.mark, view.width - 15)
            XCTAssertEqual(view.picking.home.y, view.home.y)
        }
    }

    /// The camera's own rule: what stands in the picture's middle is what the map engine is told to look at.
    func testTheMiddleOfTheLowPicture() throws {
        let made = try ground([MapPlace(lat: 41.52, lon: -99.45)])
        for size in NightSize.allCases {
            let view = size.beams
            let place = try XCTUnwrap(made.beams(size))
            let middle = made.middle(place)
            let world = NightGround.world(place.zoom)
            func flat(_ one: MapPlace) -> (Double, Double) {
                let up = sin(one.lat * Double.pi / 180)
                return ((one.lon + 180) / 360 * world, (0.5 - log((1 + up) / (1 - up)) / (4 * Double.pi)) * world)
            }
            let (from, to) = (flat(home), flat(middle))
            let angle = -place.turn * Double.pi / 180
            let right = to.0 - from.0, down = to.1 - from.1
            let spot = try XCTUnwrap(view.spot(right: right * cos(angle) - down * sin(angle), down: right * sin(angle) + down * cos(angle)))
            XCTAssertEqual(spot.x, view.width / 2, accuracy: 0.01)
            XCTAssertEqual(spot.y, view.height / 2, accuracy: 0.01)
            let own = try XCTUnwrap(view.spot(right: 0, down: 0))
            XCTAssertEqual(own.x, view.home.x, accuracy: 1e-6)
            XCTAssertEqual(own.y, view.home.y, accuracy: 1e-6)
            XCTAssertEqual(view.near(view.height / 2), 1)
        }
    }

    /// A light at its highest stays in the picture, under its upper edge.
    func testTheHighestLightIsInThePicture() {
        for size in NightSize.allCases {
            XCTAssertGreaterThan(size.beams.home.y - size.beams.tall, 10)
        }
    }

    // The files ---------------------------------------------------------------------------------------

    /// A ground from before the light beams still has the night map's part, and is made anew.
    func testAGroundFromBeforeThem() throws {
        let made = try ground([MapPlace(lat: 41.52, lon: -99.45)])
        XCTAssertEqual(NightGround.decode(made.bytes()), made)
        var file = try XCTUnwrap(JSONSerialization.jsonObject(with: XCTUnwrap(made.bytes())) as? [String: Any])
        XCTAssertNotNil(file.removeValue(forKey: "beams"))
        let old = try XCTUnwrap(NightGround.decode(JSONSerialization.data(withJSONObject: file)))
        for size in NightSize.allCases {
            XCTAssertEqual(old.place(size), made.place(size))
            XCTAssertNil(old.beams(size))
            XCTAssertNotNil(made.beams(size))
        }
    }

    func testTheNamesOfTheLowPictures() throws {
        let made = try ground([MapPlace(lat: 41.52, lon: -99.45)])
        let folder = NightGround.folder(in: URL(fileURLWithPath: "shared", isDirectory: true))
        var names: Set<String> = []
        for size in NightSize.allCases {
            for scale in [2, 3] {
                names.insert(made.picture(try XCTUnwrap(made.beams(size)), scale: scale, in: folder).lastPathComponent)
                names.insert(made.picture(try XCTUnwrap(made.place(size)), scale: scale, in: folder).lastPathComponent)
            }
        }
        XCTAssertEqual(names.count, 12)
        XCTAssertTrue(names.allSatisfy { $0.hasPrefix("000000000002-") && $0.hasSuffix(".png") })
    }

    func testTheSizesInUse() {
        for sizes in [Set<NightSize>(), [.small], [.small, .medium, .large]] {
            XCTAssertEqual(SharedLooks.read(SharedLooks.bytes(of: sizes)), sizes)
        }
        XCTAssertEqual(SharedLooks.read(nil), [])
        XCTAssertEqual(SharedLooks.read(Data("no".utf8)), [])
    }

    /// The gallery's schools stand on the gallery's picture as a real one's would.
    func testTheExampleSchools() {
        for size in NightSize.allCases {
            let view = size.beams
            XCTAssertGreaterThan(size.exampleBeams.count, 20)
            for dot in size.exampleBeams {
                XCTAssertTrue((-8 ... view.width + 8).contains(dot.x) && (view.far ... view.height + 14).contains(dot.y), "\(size) \(dot)")
            }
        }
    }
}
