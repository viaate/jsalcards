// Few lights, seen from far out (State/GlowFew.swift): what each is told of the others, and what the app makes of it at a zoom.
// The tour's own storm is such a day: 291 made-up lights in four parts of the country (Fixtures/tour/tour-map-lights.json). What
// it looks like is in ios/README.md; here are the rules, and that a storm of thousands has none of them.

import XCTest
@testable import SnowlightCore

final class GlowFewTests: XCTestCase {
    /// Thousands of lights, and everything close in: the site's own, to the last bit.
    func testAStormAndTheStreetsAreTheSitesOwn() throws {
        let storm = field(80, 0.06)
        let sheet = lit(storm)
        XCTAssertEqual(sheet.few, [SIMD4<Float>](repeating: SIMD4(0, 0, 1, 1), count: 6400))
        XCTAssertEqual(sheet.calm, 0)
        XCTAssertFalse(sheet.hasFew)
        for look in [MapLook.dark, .pale] {
            for zoom in stride(from: 2.0, through: 18, by: 0.1) {
                let site = frame(zoom, look, calm: 0)
                XCTAssertTrue(site.lift.gain == 1 && site.lift.knee == 1)
                let few = frame(zoom, look, calm: 1)
                let isOver = zoom >= (look == .dark ? 5.5 : 8.6)
                XCTAssertEqual(few.few.share == SIMD4<Float>(0, 0, 0, 0), isOver, "\(look) \(zoom)")
                if isOver {
                    XCTAssertTrue(few.lift.gain == 1 && few.lift.knee == 1)
                    XCTAssertEqual([few.blurring(down: false), few.blurring(down: true)], [site.blurring(down: false), site.blurring(down: true)])
                }
            }
        }
    }

    /// Tomorrow's chances: by day few of them are dots, just as few closings are; by night they are as they were, however few, or a
    /// low one would be as strong as a high one. Thousands of them are a storm's.
    func testFewChancesAreDotsByDayAndAsTheyWereByNight() {
        let places = field(12, 0.4)
        let (chances, closings) = (lit(places, .chances), lit(places))
        XCTAssertTrue(chances.hasFew)
        XCTAssertEqual(chances.few, closings.few.map { SIMD4($0.x, 0, $0.z, $0.w) })
        XCTAssertTrue(chances.few.allSatisfy { $0.x == 1 && $0.y == 0 })
        XCTAssertTrue(closings.few.contains { $0.y > 0 })
        XCTAssertEqual(chances.calm, 0, "nor is the lift of the whole map more than it was")
        let storm = lit(field(80, 0.06), .chances)
        XCTAssertEqual(storm.few, [SIMD4<Float>](repeating: SIMD4(0, 0, 1, 1), count: 6400))
        XCTAssertFalse(storm.hasFew)
    }

    /// One lone school is as strong as the site has it, by night and by day, whether it is the only one or a storm is far off.
    func testALoneSchoolIsAsStrongAsTheSiteHasIt() {
        XCTAssertEqual(lit([MapPlace(lat: 41, lon: -100)]).few, [SIMD4(1, 0, 0, 1)])
        let far = lit(field(80, 0.06) + [MapPlace(lat: 34, lon: -118)])
        XCTAssertTrue(far.hasFew)
        XCTAssertEqual(far.few.last, SIMD4(1, 0, 0, 1))
        XCTAssertEqual(far.calm, 0, "the lift of the whole map stays a storm's")
        // The shader's `floored`, for a light as strong as the lone school's own peak.
        func peak(_ frame: GlowFrame) -> Double {
            let floor = frame.blurring(down: true).floor
            return Double(floor.y) / pow(1 + pow(1 / (GlowNumbers.floorRoom * Double(floor.z) / Double(self.frame(frame.view.zoom, .dark, calm: 0).blurring(down: true).floor.z)), 8), 0.125)
        }
        for zoom in stride(from: 2.0, through: 6, by: 0.25) {
            XCTAssertEqual(peak(frame(zoom, .dark, calm: 1)) / peak(frame(zoom, .dark, calm: 0)), 1, accuracy: 1e-5, "\(zoom)")
        }
    }

    /// A town closed alone is one place from far out: by day its dots are as big and as strong as a lone school's and lie on each
    /// other, and by night its many are bright without help. Its neighbors closing too make it a part of what is lit on the
    /// whole map step by step.
    func testATownClosedAloneIsOnePlace() {
        let small = lit(field(9, 0.01))
        XCTAssertTrue(small.few.allSatisfy { $0.x == 1 && $0.z < 0.2 && $0.w > 0.95 })
        let town = field(31, 0.005)
        let alone = lit(town)
        XCTAssertTrue(alone.few.allSatisfy { $0.x > 0.95 && $0.y == 0 && $0.z < 0.2 }, "more than nine hundred, and no flat light by day")
        XCTAssertEqual(alone.calm, 0, "by night the town's own light")
        var last = alone
        for more in 1...20 {
            let now = lit(town + (0..<more).map { MapPlace(lat: 38 + Double($0 % 5) * 0.6, lon: -94.5 + Double($0 / 5) * 0.6) })
            XCTAssertLessThan(last.few[0].x - now.few[0].x, 0.13, "\(more)")
            last = now
        }
        XCTAssertEqual(Double(last.few[0].x), GlowFewness.calm(981), accuracy: 0.001)
    }

    /// As more and more of a city closes, all its lights together never give much less than they did: the more there are, the less each
    /// is helped, and the help must not end before their number has made up for it.
    func testACityThatClosesMoreAndMoreNeverGetsDimmer() {
        let zooms = [2.3, 3, 4, 5]
        var most = zooms.map { _ in 0.0 }
        for count in stride(from: 5, through: 1000, by: 10) {
            // Within some 25 kilometers, in no order.
            let sheet = lit((0..<count).map { MapPlace(lat: 41 + Double($0 * 37 % 101) / 101 * 0.4, lon: -88 + Double($0 * 53 % 97) / 97 * 0.5) })
            let more = sheet.few.reduce(0.0) { $0 + Double($1.y) }
            for (at, zoom) in zooms.enumerated() {
                let light = Double(count) + Double(frame(zoom, .dark, calm: 1).few.share.x) * more
                most[at] = max(most[at], light)
                XCTAssertGreaterThan(light / most[at], 0.88, "\(count) at \(zoom)")
            }
        }
    }

    /// A storm of thousands is the site's to its thin ends, however wide it lies; a group far from it is one of few by itself.
    func testAWideStormHasNoFewAndAGroupFarFromItHas() {
        // Three thousand from the plains to the coast, ever fewer to the west.
        let belt = (0..<3000).map { (at: Int) -> MapPlace in
            let along = pow(Double(at) / 2999, 0.6)
            return MapPlace(lat: 37 + along * 5 + Double(at % 13) * 0.12, lon: -100 + along * 28)
        }
        XCTAssertEqual(lit(belt).few, [SIMD4<Float>](repeating: SIMD4(0, 0, 1, 1), count: 3000))
        let group = (0..<50).map { MapPlace(lat: 45 + Double($0 / 10) * 0.3, lon: -122 + Double($0 % 10) * 0.3) }
        let both = lit(belt + group)
        XCTAssertEqual(both.few.prefix(3000).filter { $0.x > 0 }.count, 0)
        XCTAssertTrue(both.few.suffix(50).allSatisfy { $0.x == 1 && $0.y > 0.5 })
        XCTAssertEqual(both.calm, 0)
        // A storm's own rule: so many on the whole map, wherever they are.
        XCTAssertEqual(GlowFewness.calm(400), 1)
        XCTAssertEqual(GlowFewness.calm(2000), 0)
    }

    /// The day this was made for: each of the lights has a heart by night, and by day all of a group are one size and one strength.
    func testTheToursDayWithFewClosings() throws {
        let input = try XCTUnwrap(MapLiveInput.decode(read: try FixtureFile.json("tour/tour-map-lights.json")))
        let sheet = lit(mapLive(input).lights.flatMap { $0.places })
        XCTAssertEqual(sheet.count, 291)
        XCTAssertEqual(sheet.calm, 1)
        XCTAssertTrue(sheet.few.allSatisfy { $0.x == 1 }, "none of them is a storm's")
        let strong = sheet.few.map { 1 + Double(frame(2.3, .dark, calm: 1).few.share.x) * Double($0.y) }.sorted()
        XCTAssertGreaterThan(strong[29], 3, "nine of ten shine more than three times a lone school's light")
        XCTAssertLessThanOrEqual(strong[290], 6)
        // By day each is a dot and nothing else.
        for zoom in [2.0, 2.3, 2.7, 3, 4, 5] {
            let day = frame(zoom, .pale, calm: 1).few
            XCTAssertEqual(day.share, SIMD4(0, 1, 1, 1))
            XCTAssertLessThanOrEqual(day.turn.y, 1)
            XCTAssertLessThanOrEqual(day.turn.w, 1)
        }
        let grouped = sheet.few.filter { $0.z == 1 }
        XCTAssertGreaterThan(grouped.count, 270)
        let tones = grouped.map { $0.w }
        XCTAssertLessThan(try XCTUnwrap(tones.max()) - (try XCTUnwrap(tones.min())), 0.13, "one strength")
        // Over the greens of the chances none is pale.
        XCTAssertEqual(GlowFrame(view(3), look: GlowLook(.pale, .lights, overChances: true)).few.dot.y, 1)
        XCTAssertEqual(frame(3, .pale, calm: 1).few.dot.y, 0)
        XCTAssertTrue(frame(3, .pale, calm: 1).fewRims.dot.w == 1 && frame(3, .pale, calm: 1).few.dot.w == 0)
    }

    /// Closings come in one by one, from the first to the thousandth, looked at in a hundred places on the way: no light already
    /// there ever jumps because of one more.
    func testOneMoreClosingNeverMakesAJump() throws {
        let input = try XCTUnwrap(MapLiveInput.decode(read: try FixtureFile.json("tour/tour-map-lights.json")))
        let tour = mapLive(input).lights.flatMap { $0.places }
        var places = [MapPlace]()
        for at in 0..<1001 {
            let one = tour[at * 101 % tour.count]
            let turn = Double(at / tour.count)
            places.append(MapPlace(lat: one.lat + 0.21 * turn, lon: one.lon - 0.17 * turn))
        }
        var most = SIMD4<Float>(0, 0, 0, 0)
        var calmer = 0.0
        for step in 1...100 {
            let count = max(step, Int((pow(Double(step) / 100, 2) * 1000).rounded()))
            let before = lit(Array(places.prefix(count))), after = lit(Array(places.prefix(count + 1)))
            for (one, other) in zip(before.few, after.few) {
                let far = pointwiseMax(one - other, other - one)
                most = pointwiseMax(most, far)
            }
            calmer = max(calmer, abs(before.calm - after.calm))
        }
        XCTAssertLessThan(most.x, 0.003, "one of few or of a storm")
        XCTAssertLessThan(most.y, 0.15, "the night's strength")
        XCTAssertLessThan(most.z, 0.15, "a dot's size")
        XCTAssertLessThan(most.w, 0.04, "its color")
        XCTAssertLessThan(calmer, 0.01)
    }

    /// Zooming in, the app's own goes over into the site's without a jump: a hundredth of a zoom changes nothing by more than a fiftieth.
    func testZoomingGoesOverSmoothly() {
        for look in [MapLook.dark, .pale] {
            for calm in [0.0, 0.5, 1] {
                var last = frame(2, look, calm: calm)
                for step in 1...600 {
                    let now = frame(2 + Double(step) / 100, look, calm: calm)
                    let whole = Double(max(frame(2, look, calm: calm).few.share.x, 1))
                    for (one, other) in [(last.few.share.x, now.few.share.x), (last.few.share.y, now.few.share.y), (last.few.share.z, now.few.share.z), (last.few.share.w, now.few.share.w), (last.few.dot.x, now.few.dot.x), (last.few.dot.z, now.few.dot.z)] {
                        XCTAssertLessThan(abs(Double(one - other)) / whole, 0.02)
                    }
                    XCTAssertEqual(now.lift.knee, last.lift.knee, accuracy: 0.05)
                    last = now
                }
            }
        }
    }

    /// By day a dot is solid until it is as small as the light's own point, and only then gives way to it: a dot that goes pale
    /// while it is bigger is a ring with a speck in it. And it goes where there is light all round, not for one neighbor.
    func testADotStaysSolidUntilTheLightsOwnPointTakesItsPlace() {
        for zoom in stride(from: 2.0, through: 18, by: 0.05) {
            let day = frame(zoom, .pale, calm: 1).few
            if day.share.w < 1 {
                XCTAssertEqual(day.dot.z, frame(18, .pale, calm: 1).few.dot.z, "\(zoom)")
            } else {
                XCTAssertLessThan(zoom, 8.01)
            }
            XCTAssertTrue(day.kept.x > 1 && day.kept.y > day.kept.x)
        }
        XCTAssertLessThan(frame(18, .pale, calm: 1).few.dot.z, 0.6)
    }

    /// One more light never counts for more than one, and none beyond the reach counts.
    func testTheCrowdRoundALightIsSoft() {
        let here = SIMD2(0.25, 0.375)
        var last = 0.0
        for step in stride(from: 80, through: 0, by: -1) {
            let crowd = GlowCrowd([here + SIMD2(Double(step) / 4000, 0)], across: 256, reach: 0.0147).round(here)
            XCTAssertTrue(crowd >= last && crowd <= 1)
            last = crowd
        }
        XCTAssertEqual(last, 1)
        XCTAssertEqual(GlowCrowd([here + SIMD2(0.02, 0)], across: 256, reach: 0.0147).round(here), 0)
        XCTAssertEqual(GlowCrowd.spots([here, here, here + 0.1], across: 1024), [here, here + 0.1])
        XCTAssertEqual(GlowCrowd([SIMD2(0, 1)], across: 256, reach: 0.0147).round(SIMD2(0, 1)), 1, "the world has an end")
    }

    // What is asked ----------------------------------------------------------------------------------------------------------------

    private func lit(_ places: [MapPlace], _ kind: GlowSheet.Kind = .lights) -> GlowSheet {
        return GlowSheet(kind, [MapLive.Drawn(light: 0, near: 0, places: places, schools: Array(places.indices))], known: nil, now: 0)
    }

    private func field(_ across: Int, _ apart: Double) -> [MapPlace] {
        return (0..<across * across).map { (at: Int) -> MapPlace in
            let (north, east) = at.quotientAndRemainder(dividingBy: across)
            return MapPlace(lat: 38 + Double(north) * apart, lon: -96 + Double(east) * apart)
        }
    }

    private func view(_ zoom: Double) -> GlowView {
        let flat = GlowMatrix(x: SIMD4(1, 0, 0, 0), y: SIMD4(0, 1, 0, 0), z: SIMD4(0, 0, 1, 0), w: SIMD4(0, 0, 0, 1))
        return GlowView(size: SIMD2(402, 874), ratio: 3, zoom: zoom, matrix: flat, center: MapPlace(lat: 40, lon: -90))
    }

    private func frame(_ zoom: Double, _ look: MapLook, calm: Double) -> GlowFrame {
        return GlowFrame(view(zoom), look: GlowLook(look, .lights), calm: calm)
    }
}
