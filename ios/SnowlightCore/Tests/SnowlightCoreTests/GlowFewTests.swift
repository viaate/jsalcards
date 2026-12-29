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
                let isOver = zoom >= (look == .dark ? 6.5 : 8.6)
                XCTAssertEqual(few.few.share == SIMD4<Float>(0, 0, 0, 0), isOver, "\(look) \(zoom)")
                if isOver {
                    XCTAssertTrue(few.lift.gain == 1 && few.lift.knee == 1)
                    XCTAssertEqual([few.blurring(down: false), few.blurring(down: true)], [site.blurring(down: false), site.blurring(down: true)])
                }
            }
        }
    }

    /// Tomorrow's chances: few of them are dots by day and shine more by night, just as few closings do, but each only as much more as
    /// its step says. Thousands of them are a storm's, and so is a group beside them: how bright a step gets is one number a map.
    func testFewChancesAreToldOfTheOthersAsClosingsAre() {
        let places = field(12, 0.4)
        let closings = lit(places)
        XCTAssertTrue(closings.few.contains { $0.y > 0 })
        for step in ChanceStep.allCases {
            let chances = lit(places, .chances, light: 4 + step.rawValue)
            XCTAssertTrue(chances.hasFew)
            XCTAssertEqual(chances.calm, closings.calm)
            XCTAssertEqual(chances.few, closings.few.map { SIMD4($0.x, $0.y * GlowFewness.steps[step.rawValue], $0.z, $0.w) })
        }
        XCTAssertTrue(GlowFewness.steps[0] < GlowFewness.steps[1] && GlowFewness.steps[1] < GlowFewness.steps[2] && GlowFewness.steps[2] < 1)
        XCTAssertEqual(GlowFewness.steps.count, ChanceStep.allCases.count)
        let storm = field(80, 0.06)
        XCTAssertEqual(lit(storm, .chances, light: 6).few, [SIMD4<Float>](repeating: SIMD4(0, 0, 1, 1), count: 6400))
        XCTAssertFalse(lit(storm, .chances, light: 6).hasFew)
        let beside = lit(storm + field(5, 0.3).map { MapPlace(lat: $0.lat + 7, lon: $0.lon - 26) }, .chances, light: 6)
        XCTAssertTrue(beside.few.suffix(25).allSatisfy { $0.x == 1 && $0.y == 0 }, "dots by day, and by night as strong as the thousands")
    }

    /// By night a high chance is seen at one glance: brighter than a middle one and far brighter than a low one, one alone and in a
    /// group, and where five lie on each other, as a town's schools do far out. Until Dec 29, 2026 all were held at one brightness, and
    /// only their colors told them.
    func testAHigherChanceIsBrighterByNight() {
        for (count, places) in groups {
            let steps = ChanceStep.allCases.map { lit(places, .chances, light: 4 + $0.rawValue) }
            for zoom in stride(from: 2.3, through: 6.5, by: 0.1) {
                for close in [1.0, 2, 5] {
                    let seen = steps.enumerated().map { at, sheet in light(of: at, sheet, .chances, zoom, close: close) }
                    let shown = "\(count) lit, \(close) on one spot, zoom \(zoom): \(seen.map { bright($0) })"
                    // Alone the three are nearer to each other, so that the lowest is found, and so are the points they are close in.
                    let apart = zoom < 4.5 ? 1.3 : 1.2
                    XCTAssertGreaterThan(bright(seen[1]), bright(seen[0]) * (count == 1 ? 1.15 : apart), shown)
                    XCTAssertGreaterThan(bright(seen[2]), bright(seen[1]) * (count == 1 ? 1.1 : apart), shown)
                    XCTAssertGreaterThan(bright(seen[0]), 40, "a low one is seen: \(shown)")
                }
            }
        }
    }

    /// And wherever it is: one high chance far from a group of lower ones is brighter than the group, at its middle too, where many lie on
    /// each other. Told of the places round it, as a closing is, it had no strength at all, and was darker than sixty low ones.
    func testAHighChanceFarFromTheOthersIsBrighterThanAll() {
        let far = MapPlace(lat: 42, lon: -100)
        for places in [groups[1].places, groups[2].places, groups[4].places] {
            for (alone, group) in [(2, 0), (2, 1), (1, 0)] {
                let sheet = lit([(step: group, places: places), (step: alone, places: [far])])
                for zoom in stride(from: 2.3, through: 6.5, by: 0.1) {
                    let one = bright(light(of: alone, sheet, .chances, zoom, close: 1, own: sheet.few.last?.y))
                    // Close in a place of the group is a few schools, and not a whole town.
                    let many = bright(light(of: group, sheet, .chances, zoom, close: zoom < 4.5 ? 5 : 2))
                    XCTAssertGreaterThan(one, many * (alone == 2 ? 1.1 : 1.02), "step \(alone) far from \(places.count) of step \(group), zoom \(zoom): \(one) \(many)")
                }
            }
        }
    }

    /// A city with one low chance for all of its schools takes nothing from a high one elsewhere, and is itself never as bright as a
    /// closed school, however high its chance. Its many schools made the whole map one with a storm on it, where no step has more
    /// strength than another and each its own most.
    func testACitysChancesLeaveAHighOneItsLight() {
        func city(_ count: Int) -> [MapPlace] {
            return (0..<count).map { MapPlace(lat: 41.6 + Double($0 * 37 % 101) / 101 * 0.5, lon: -88 + Double($0 * 53 % 97) / 97 * 0.6) }
        }
        let town = (0..<4).map { MapPlace(lat: 40.1 + 0.02 * Double($0), lon: -85.2) }
        // Nine hundred with a middle chance are nearly a storm's thin end by themselves, and as bright as four with a high one.
        for (step, counts, more) in [(0, [100, 300, 600, 900], 1.15), (1, [100, 300, 600], 1.05)] {
            for count in counts {
                let sheet = lit([(step: step, places: city(count)), (step: 2, places: town)])
                for zoom in [2.3, 3, 4] {
                    let high = bright(light(of: 2, sheet, .chances, zoom, close: 4, own: sheet.few.last?.y))
                    let wide = bright(light(of: step, sheet, .chances, zoom, close: Double(count) / 4))
                    XCTAssertGreaterThan(high, wide * more, "\(count) of step \(step), zoom \(zoom): \(high) \(wide)")
                }
            }
        }
        for count in [100, 300, 600] {
            let (high, closed) = (lit([(step: 2, places: city(count))]), lit(city(count)))
            for zoom in stride(from: 2.3, through: 5, by: 0.1) {
                let (chance, closing) = (light(of: 2, high, .chances, zoom, close: Double(count) / 4), light(of: 0, closed, .lights, zoom, close: Double(count) / 4))
                XCTAssertLessThan(bright(chance), bright(closing) * 0.93, "\(count) high ones, zoom \(zoom)")
            }
        }
    }

    /// The highest step has the palest color of the three, and dim it was the grayest: a gray patch where the chance is highest. Now
    /// it is as deep as the middle one's where it is dim, and pale only where it is bright, with few lit and with thousands.
    func testAHighChanceIsNeverGrayByNight() {
        func gray(_ color: SIMD3<Double>) -> Double {
            return color.x / color.y
        }
        let middle = gray(GlowLook(.dark, .chances).lights[1])
        let crowds = groups + [(count: 6400, places: field(80, 0.06))]
        for (count, places) in crowds {
            for at in 0...2 {
                let sheet = lit(places, .chances, light: 4 + at)
                for zoom in stride(from: 2.3, through: 6.5, by: 0.1) {
                    for close in [1.0, 2, 5, 20] {
                        let seen = light(of: at, sheet, .chances, zoom, close: close)
                        XCTAssertTrue(seen.y > seen.z && seen.z > seen.x, "teal and never blue")
                        XCTAssertLessThan(gray(seen), 0.2, "nor white")
                        if at == 2, (seen * luma).sum() < 0.15 {
                            XCTAssertEqual(gray(seen), middle, accuracy: 0.001, "\(count) lit, \(close) on one spot, zoom \(zoom)")
                        }
                    }
                }
            }
        }
    }

    /// Tomorrow's chances are never as loud as today's closings: the highest of them stays under a closed school at the same places,
    /// one alone just under it, for there both are as faint as can be found.
    func testTheHighestChanceStaysUnderAClosing() {
        for (count, places) in groups {
            let (chances, closings) = (lit(places, .chances, light: 6), lit(places))
            for zoom in stride(from: 2.3, through: 6.5, by: 0.1) {
                for close in [1.0, 2, 5, 20] {
                    let (chance, closing) = (light(of: 2, chances, .chances, zoom, close: close), light(of: 0, closings, .lights, zoom, close: close))
                    XCTAssertLessThan(bright(chance), bright(closing) * (count == 1 ? 0.98 : 0.93), "\(count) lit, \(close) on one spot, zoom \(zoom)")
                }
            }
        }
    }

    /// What is handed to the graphics for closings, by night and by day, and for chances by day, knows nothing of the chances' night;
    /// and thousands of chances have the light and the most they had, with the high ones' teal added.
    func testClosingsTheDayAndThousandsOfChancesHaveWhatTheyHad() {
        for zoom in stride(from: 2.0, through: 12, by: 0.25) {
            for (look, kind) in [(MapLook.dark, GlowSheet.Kind.lights), (.pale, .lights), (.pale, .chances)] {
                let few = GlowFrame(view(zoom), look: GlowLook(look, kind), calm: 1).laying
                XCTAssertEqual(few, GlowFrame(view(zoom), look: GlowLook(look, kind), calm: 0).laying)
                XCTAssertEqual(few.deep, .zero)
            }
            let laying = GlowFrame(view(zoom), look: GlowLook(.dark, .chances), calm: 0).laying
            let own = [2 * GlowColor(0x1F5D57).light, GlowColor(0x36C9B3).light, GlowColor(0x5FE3CC).light, GlowColor(0x5FE3CC).light]
            let most: [Float] = [0.2, 0.5, 0.9, 0.9]
            for (at, light) in [laying.light0, laying.light1, laying.light2, laying.light3].enumerated() {
                XCTAssertEqual(light, SIMD4(SIMD3<Float>(own[at]), most[at]), "step \(at) at zoom \(zoom)")
            }
            XCTAssertTrue(laying.deep.w >= 1 && laying.deep.w <= 1.4)
        }
        // Close in, where the site's own light is back, few have it too.
        XCTAssertEqual(GlowFrame(view(8), look: GlowLook(.dark, .chances), calm: 1).laying, GlowFrame(view(8), look: GlowLook(.dark, .chances), calm: 0).laying)
    }

    /// And by night nothing of the chances jumps, neither while zooming nor as their number passes four hundred and two thousand.
    func testTheChancesNightGoesOverSmoothly() {
        for calm in [0.0, 0.5, 1] {
            var last = GlowFrame(view(2), look: GlowLook(.dark, .chances), calm: calm).laying
            for step in 1...700 {
                let now = GlowFrame(view(2 + Double(step) / 100), look: GlowLook(.dark, .chances), calm: calm).laying
                for (one, other) in [(last.light0, now.light0), (last.light1, now.light1), (last.light2, now.light2), (last.deep, now.deep)] {
                    let far = pointwiseMax(one - other, other - one)
                    XCTAssertLessThan(far.max(), 0.01, "\(calm) \(step)")
                }
                last = now
            }
        }
        // Over ten states, in no order.
        let places = (0..<2100).map { (at: Int) -> MapPlace in
            let north = Double(at * 37 % 1009) / 1009
            let east = Double(at * 53 % 997) / 997
            return MapPlace(lat: 36 + north * 9, lon: -96 + east * 20)
        }
        for (at, step) in [6, 5, 4].enumerated() {
            for count in [1, 11, 60, 399, 400, 410, 700, 1200, 1600, 1990, 1999, 2000, 2050] {
                let before = lit(Array(places.prefix(count)), .chances, light: step), after = lit(Array(places.prefix(count + 1)), .chances, light: step)
                for zoom in [2.3, 4, 6] {
                    let (one, other) = (light(of: 2 - at, before, .chances, zoom, close: 1), light(of: 2 - at, after, .chances, zoom, close: 1))
                    XCTAssertEqual(bright(one), bright(other), accuracy: count < 20 ? 12 : 1.5, "\(count) at \(zoom)")
                }
            }
        }
    }

    /// What is posted lies over the chances and keeps its colors there: few chances are brighter than they were, so more of them is
    /// hidden. Under a posted storm they are as faint as they were, and thousands of them are hidden as they were.
    func testWhatIsPostedKeepsItsColorsOverFewChances() {
        func scene(_ posted: [MapPlace], _ chances: [MapPlace]) -> (chances: GlowSheet, posted: GlowSheet) {
            var made = MapLive.empty
            made.tomorrow = MapLive.Tomorrow()
            made.chances = [MapLive.Chances(step: .most, places: chances, schools: Array(chances.indices))]
            let sheets = GlowScene(made.lighting([MapLive.Lights(status: .closed, places: posted, schools: posted.indices.map { 9000 + $0 })]), after: nil, now: 0).sheets
            XCTAssertEqual(sheets.map { $0.kind }, [.chances, .lights])
            return (chances: sheets[0], posted: sheets[1])
        }
        func laying(_ sheet: GlowSheet, _ zoom: Double, _ look: MapLook = .dark) -> GlowLaying {
            return GlowFrame(view(zoom), look: GlowLook(look, .lights, overChances: true), calm: sheet.calm, hides: sheet.hides).laying
        }
        for (count, places) in groups.dropFirst() {
            let (chances, posted) = scene(groups[1].places, places)
            XCTAssertEqual(posted.hides, chances.calm)
            for zoom in stride(from: 2.3, to: 4.5, by: 0.1) {
                let heart = light(of: 0, posted, .lights, zoom, close: 1).max()
                let hidden = 0.8 * (1.055 * pow(heart, 1 / 2.4) - 0.055)
                let chance = bright(light(of: 2, chances, .chances, zoom, close: 1))
                let through = chance * pow(1 - hidden, 1 + Double(laying(posted, zoom).steps.w))
                // So far out the brightest of few chances was 92 of 255.
                XCTAssertLessThan(through, 92 * (1 - hidden) + 8, "\(count) chances at zoom \(zoom)")
            }
            XCTAssertEqual(laying(posted, 6.5).steps.w, 0)
            XCTAssertEqual(laying(posted, 3, .pale).steps.w, 0, "by day a dot hides all of it already")
            XCTAssertEqual(GlowFrame(view(3), look: GlowLook(.dark, .lights), calm: posted.calm, hides: 1).laying.steps.w, 0, "nothing under it")
        }
        let storm = field(80, 0.06)
        let under = scene(storm, groups[2].places)
        XCTAssertEqual(under.chances.calm, 0)
        XCTAssertTrue(under.chances.few.allSatisfy { $0.x == 1 && $0.y == 0 }, "dots by day all the same")
        XCTAssertEqual(laying(under.posted, 3).steps.w, 0)
        XCTAssertEqual(laying(scene(groups[2].places, storm).posted, 3).steps.w, 0)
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
            let sheet = lit((0..<count).map { (at: Int) -> MapPlace in
                let north = Double(at * 37 % 101) / 101
                let east = Double(at * 53 % 97) / 97
                return MapPlace(lat: 41 + north * 0.4, lon: -88 + east * 0.5)
            })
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

    private func lit(_ places: [MapPlace], _ kind: GlowSheet.Kind = .lights, light: Int = 0) -> GlowSheet {
        return GlowSheet(kind, [MapLive.Drawn(light: light, near: 0, places: places, schools: Array(places.indices))], known: nil, now: 0)
    }

    /// Chances of several steps on one map.
    private func lit(_ steps: [(step: Int, places: [MapPlace])]) -> GlowSheet {
        return GlowSheet(.chances, steps.map { MapLive.Drawn(light: 4 + $0.step, near: 0, places: $0.places, schools: Array($0.places.indices)) }, known: nil, now: 0)
    }

    /// One alone, and groups over a few states, in no order.
    private var groups: [(count: Int, places: [MapPlace])] {
        return [1, 12, 60, 115, 300].map { count in
            (count: count, places: (0..<count).map { MapPlace(lat: 40 + Double($0 * 37 % 101) / 101 * 4, lon: -88 + Double($0 * 53 % 97) / 97 * 7) })
        }
    }

    private let luma = SIMD3<Double>(GlowNumbers.luma[0], GlowNumbers.luma[1], GlowNumbers.luma[2])

    /// How bright a color is on a screen, of 255.
    private func bright(_ light: SIMD3<Double>) -> Double {
        let lum = (light * luma).sum()
        return 255 * (lum <= 0.0031308 ? lum * 12.92 : 1.055 * pow(lum, 1 / 2.4) - 0.055)
    }

    /// The light in the middle of a place with `close` lights of one status or step on it, each as strong as the middle one of its
    /// sheet or as `own` says: gathered, lifted and toned as the shaders do it (`glow_light_vertex`, `floored` and `toned` in
    /// Map/Glow/glow.msl).
    private func light(of status: Int, _ sheet: GlowSheet, _ kind: GlowSheet.Kind, _ zoom: Double, close: Double, own: Float? = nil) -> SIMD3<Double> {
        let look = GlowLook(.dark, kind)
        let frame = GlowFrame(view(zoom), look: look, calm: sheet.calm)
        let own = own ?? sheet.few.map { $0.y }.sorted()[sheet.count / 2]
        let lights = close * (1 + Double(frame.few.share.x * own))
        // One lone light's own peak is what the site's lift begins at.
        let floor = SIMD4<Double>(frame.blurring(down: true).floor)
        let spread = lights * Double(GlowFrame(view(zoom), look: look).blurring(down: true).floor.z)
        let lifted = floor.z > 0 ? spread * max(1, floor.y / pow(1 + pow(spread / (GlowNumbers.floorRoom * floor.z), 8), 0.125)) : 0
        let laying = frame.laying
        let total = lifted + lights * Double(laying.dense.z * laying.bloom.w)
        let color = SIMD4<Double>([laying.light0, laying.light1, laying.light2, laying.light3][status])
        let light = SIMD3(color.x, color.y, color.z) * total
        let lum = (light * luma).sum()
        let mapped = lum / (1 + lum / color.w)
        guard laying.deep.w > 0, status == 2 else {
            return light * (mapped / lum)
        }
        let deep = SIMD4<Double>(laying.deep)
        let dim = 1 - GlowCurves.smooth(0.15, 0.45, mapped)
        let shown = light * (mapped / lum)
        return (shown + (SIMD3(deep.x, deep.y, deep.z) * mapped - shown) * dim) * (1 + (deep.w - 1) * dim)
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
