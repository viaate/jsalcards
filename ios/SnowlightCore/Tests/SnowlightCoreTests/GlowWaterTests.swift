// The white map's lights as water (State/GlowWater.swift): what the shader is handed at every zoom, and what it makes of it. The sums
// of Map/Glow/glow.msl's `water` are done here once more, on made-up schools (`Pool` below): where there is water, how deep it is, of
// which kind. What it looks like is in ios/README.md.

import XCTest
@testable import SnowlightCore

final class GlowWaterTests: XCTestCase {
    private let zooms = [2.0, 2.3, 2.7, 3, 3.5, 4, 5, 6, 7, 8, 9, 10.7]

    /// One school closed alone is found at first glance at every zoom: a whole round bead, never as wide as a group is.
    func testASchoolAloneIsABead() {
        for zoom in zooms {
            let pool = Pool(zoom, [(at: .zero, kind: 0)])
            var shore = 0.0
            while pool.seen(SIMD2(shore, 0)).inside > 0.5 {
                shore += 0.05
            }
            XCTAssertGreaterThan(shore, zoom < 4 ? 2.6 : 3.7, "zoom \(zoom)")
            XCTAssertLessThan(shore, 5, "zoom \(zoom)")
            for turn in 0..<8 {
                let way = SIMD2(cos(Double(turn) * .pi / 4), sin(Double(turn) * .pi / 4))
                XCTAssertEqual(pool.seen(way * (shore - 0.4)).inside, 1, accuracy: 0.01)
                XCTAssertEqual(pool.seen(way * (shore + 0.4)).inside, 0, accuracy: 0.01)
            }
            let middle = pool.seen(.zero)
            XCTAssertEqual(middle.depth, Double(pool.look.depth.y), accuracy: 0.001, "as deep as one alone")
            XCTAssertEqual(middle.kind, SIMD4(1, 0, 0, 0))
            XCTAssertEqual(middle.near.x, 1, accuracy: 1e-6)
            XCTAssertEqual(middle.wide.x, 1, accuracy: 1e-6)
        }
        // At zoom 11 its bead is what its round mark is by then, and the mark takes over without a step.
        let frame = GlowFrame(view(11), look: GlowLook(.pale, .lights))
        XCTAssertEqual(Double(frame.water?.shape.y ?? 0), frame.style.glyphRadius, accuracy: 0.6)
    }

    /// Two that lie as near as their beads are wide are one water, and four times as far each is a bead of its own.
    func testNearSchoolsRunTogether() {
        for zoom in zooms {
            let half = Double(GlowFrame(view(zoom), look: GlowLook(.pale, .lights)).water?.shape.y ?? 0)
            XCTAssertEqual(Pool(zoom, [(at: SIMD2(-half, 0), kind: 0), (at: SIMD2(half, 0), kind: 0)]).seen(.zero).inside, 1, accuracy: 0.01, "zoom \(zoom)")
            XCTAssertEqual(Pool(zoom, [(at: SIMD2(-2 * half, 0), kind: 0), (at: SIMD2(2 * half, 0), kind: 0)]).seen(.zero).inside, 0, "zoom \(zoom)")
        }
    }

    /// The truth of it: no closed school is dry, in a storm or at its thin ends, of whichever kind; no water lies farther than 12
    /// points from a school; and the ground between two groups stays dry.
    func testWaterIsWhereSchoolsAreClosedAndNowhereElse() {
        for zoom in zooms {
            // A dense heart, thinner and thinner outward, and forty points to the right a group of nine.
            let storm = scattered(500, 26) + scattered(9, 7).map { (at: $0.at + SIMD2(64, 0), kind: $0.kind) }
            let pool = Pool(zoom, storm)
            for drop in storm {
                XCTAssertGreaterThan(pool.seen(drop.at).inside, 0.99, "a dry school at zoom \(zoom)")
            }
            var dry = 0
            for x in stride(from: -50.0, through: 90, by: 2) {
                for y in stride(from: -44.0, through: 44, by: 4) {
                    let at = SIMD2(x, y)
                    let nearest = storm.map { length($0.at - at) }.min() ?? 0
                    let inside = pool.seen(at).inside
                    if nearest > 11 {
                        XCTAssertEqual(inside, 0, "water \(nearest) points from a school at zoom \(zoom)")
                    }
                    dry += inside == 0 ? 1 : 0
                }
            }
            XCTAssertGreaterThan(dry, 700, "the ground round the groups, zoom \(zoom)")
            XCTAssertTrue(stride(from: -40.0, through: 40, by: 4).allSatisfy { pool.seen(SIMD2(44, $0)).inside == 0 }, "between the groups, zoom \(zoom)")
        }
    }

    /// A school a little off a big town that is closed too is not dry, though the many beside it hold their own shore back. It has its
    /// drop, as big as another's, and where dry land lies between the two it is round to 0.7 points. And the town's
    /// water ends where it has to, also that of 500 schools in one spot, which is the middle of New York.
    func testASchoolBesideABigTownIsNotDry() {
        for zoom in zooms {
            for (count, wide) in [(60, 3.0), (300, 8.0)] {
                let town = scattered(count, wide).map { (at: $0.at, kind: 0) }
                for far in stride(from: 4.0, through: 22, by: 2) {
                    let place = SIMD2(wide + far, 0)
                    let pool = Pool(zoom, town + [(at: place, kind: 0)])
                    let what = "\(far) points off a town of \(count) within \(wide), zoom \(zoom)"
                    XCTAssertGreaterThan(pool.seen(place).inside, 0.99, what)
                    let away = pool.reach(from: place, SIMD2(1, 0)), along = pool.reach(from: place, SIMD2(0, 1))
                    XCTAssertGreaterThan(min(away, along), 0.8 * pool.half, what)
                    if pool.reach(from: place, SIMD2(-1, 0)) < far - 1 {
                        XCTAssertEqual(away, along, accuracy: 0.7, "round, " + what)
                    }
                }
            }
            for (count, wide) in [(60, 3.0), (500, 2.0), (1500, 8.0)] {
                let pool = Pool(zoom, scattered(count, wide))
                XCTAssertLessThan(pool.reach(from: SIMD2(-wide, 0), SIMD2(-1, 0)), 12, "a town of \(count) within \(wide), zoom \(zoom)")
            }
        }
    }

    /// Where more are closed the water is deeper, up to a storm's heart; and one alone is well seen, but not deep.
    func testMoreSchoolsAreDeeperWater() {
        for zoom in zooms {
            let look = Pool(zoom, []).look
            var last = 0.0
            for count in [1, 3, 10, 40, 160, 640] {
                let depth = Pool(zoom, scattered(count, 9).map { (at: $0.at, kind: 0) }).seen(.zero).depth
                XCTAssertGreaterThan(depth, last + (count == 1 ? 0.5 : last < 1 ? 0.004 : -0.001), "\(count) at zoom \(zoom)")
                last = depth
            }
            XCTAssertLessThan(Double(look.depth.y), 0.75)
            XCTAssertGreaterThan(last, zoom < 3 ? 0.85 : 0.95, "a storm's heart at zoom \(zoom)")
            XCTAssertLessThanOrEqual(last, 1)
        }
    }

    /// Four kinds are four colors: each school alone has its own, and a delayed group in the middle of a storm is found from zoom 5.
    func testEachKindKeepsItsColor() {
        for zoom in zooms {
            for kind in 0..<4 {
                XCTAssertEqual(Pool(zoom, [(at: .zero, kind: kind)]).seen(.zero).kind[kind], 1)
            }
            // Between two groups there are the two and never a third.
            let pool = Pool(zoom, scattered(60, 8).map { (at: $0.at - SIMD2(10, 0), kind: 0) } + scattered(60, 8).map { (at: $0.at + SIMD2(10, 0), kind: 1) })
            for x in stride(from: -16.0, through: 16, by: 1) {
                let kind = pool.seen(SIMD2(x, 0)).kind
                XCTAssertEqual(kind.x + kind.y, 1, accuracy: 0.03)
            }
            XCTAssertGreaterThan(pool.seen(SIMD2(-10, 0)).kind.x, 0.97)
            XCTAssertGreaterThan(pool.seen(SIMD2(10, 0)).kind.y, 0.97)
        }
        // One of another kind among many comes in as the map comes closer, over a sixth of a zoom or more, and is whole from then on.
        let among = scattered(300, 30).filter { length($0.at) > 7 }.map { (at: $0.at, kind: 0) } + [(at: .zero, kind: 1)]
        let seen = stride(from: 2.3, through: 9, by: 0.05).map { zoom in
            // Closer in the schools lie farther apart.
            return Pool(zoom, among.map { (at: $0.at * pow(2, zoom - 5), kind: $0.kind) }.filter { length($0.at) < 40 }).seen(.zero).kind.y
        }
        XCTAssertGreaterThan(seen.last ?? 0, 0.95)
        for (before, after) in zip(seen, seen.dropFirst()) {
            XCTAssertTrue(after >= before && after - before < 0.33, "a spot that pops, \(before) to \(after)")
        }
    }

    /// Tomorrow's chances: deeper is a higher chance, and never more schools.
    func testAHigherChanceIsDeeperWater() {
        for zoom in zooms {
            var last = 0.0
            for step in ChanceStep.allCases {
                let one = Pool(zoom, [(at: .zero, kind: step.rawValue)], .chances).seen(.zero)
                let many = Pool(zoom, scattered(400, 12).map { (at: $0.at, kind: step.rawValue) }, .chances).seen(.zero)
                XCTAssertEqual(one.depth, many.depth, accuracy: 1e-6)
                XCTAssertGreaterThan(one.depth, last + 0.19)
                last = one.depth
            }
        }
        let look = Pool(3, [], .chances).look
        XCTAssertEqual([look.middle0, look.middle1, look.middle2, look.middle3], [SIMD4<Float>](repeating: look.middle0, count: 4), "one water")
    }

    /// Closings come in one by one: where one more is far off nothing changes, and near it the water that is there only grows.
    func testOneMoreClosingNeverMakesAJump() {
        for zoom in zooms {
            let all = scattered(240, 40)
            for count in [1, 2, 5, 12, 30, 80, 239] {
                let (before, after) = (Pool(zoom, Array(all.prefix(count))), Pool(zoom, Array(all.prefix(count + 1))))
                for x in stride(from: -40.0, through: 40, by: 5) {
                    for y in stride(from: -40.0, through: 40, by: 5) {
                        let at = SIMD2(x, y)
                        let (one, other) = (before.seen(at), after.seen(at))
                        if length(all[count].at - at) > 22 {
                            XCTAssertEqual(one.inside, other.inside, accuracy: 0.01)
                            XCTAssertEqual(one.depth, other.depth, accuracy: 0.01)
                        } else if one.inside == 1 {
                            XCTAssertGreaterThan(other.inside, 0.75, "\(count) at zoom \(zoom), \(at)")
                        }
                    }
                }
            }
        }
    }

    /// Zooming in, nothing the shader is handed jumps: a hundredth of a zoom changes no number by more than a thirtieth of itself.
    func testZoomingGoesOverSmoothly() throws {
        for kind in [GlowSheet.Kind.lights, .chances] {
            var last = try numbers(2, kind)
            for step in 1...900 {
                let now = try numbers(2 + Double(step) / 100, kind)
                for (at, (one, other)) in zip(last, now).enumerated() {
                    // Number 11 is how much of it is left: it goes as the round marks come, whose curve is the site's.
                    XCTAssertLessThan(abs(one - other), at == 11 ? 0.0301 : max(0.012, abs(one) * 0.033), "number \(at) at zoom \(2 + Double(step) / 100)")
                }
                last = now
            }
        }
    }

    private func numbers(_ zoom: Double, _ kind: GlowSheet.Kind) throws -> [Float] {
        let water = try XCTUnwrap(GlowFrame(view(zoom), look: GlowLook(.pale, kind)).water)
        return [water.shape, water.shore, water.depth, water.beside].flatMap { four in (0..<4).map { four[$0] } }
    }

    /// The wide sum is the narrow one halved and blurred once, and has to come out as wide as is asked, with one alone at 1.
    func testTheWideSumIsWhatIsAskedFor() {
        for ratio in [2.0, 3] {
            for zoom in stride(from: 2.0, through: 11, by: 0.25) {
                let frame = GlowFrame(GlowView(size: SIMD2(402, 874), ratio: ratio, zoom: zoom, matrix: flat, center: MapPlace(lat: 40, lon: -90)), look: GlowLook(.pale, .lights))
                XCTAssertTrue(frame.pictures.halved == 1 && frame.pictures.aside == 1)
                let (along, down, water) = (frame.waterBlurring(down: false), frame.waterBlurring(down: true), frame.water)
                let texel = 2 / frame.target
                let (narrow, wide) = (Double(water?.shape.x ?? 0), Double(water?.shape.z ?? 0))
                XCTAssertEqual((pow(Double(along.step.z) * texel, 2) + narrow * narrow + 0.3125 * texel * texel).squareRoot(), wide, accuracy: 1e-4)
                XCTAssertEqual(Double(down.floor.x), wide * wide / (narrow * narrow), accuracy: 1e-4)
                XCTAssertEqual([along.floor, down.floor].map { [$0.y, $0.z, $0.w] }, [[1, 1, 0], [1, 1, 0]], "nothing is lifted")
                XCTAssertEqual(along.floor.x, 1)
                XCTAssertTrue(along.step.y == 0 && down.step.x == 0 && along.step.x > 0 && down.step.y > 0 && along.step.z == down.step.z)
                XCTAssertTrue(along.step.w >= 4 * along.step.z - 0.001 && along.step.w <= 32, "\(along.step.w) pixels each way")
                // A drop is drawn as far as it is seen: a four hundredth of its middle is far under the level of any shore.
                XCTAssertEqual(Double(frame.gathering.core.x), GlowFrame.dropReach * narrow * frame.target, accuracy: 1e-3)
                XCTAssertLessThan(exp(-frame.gathering.core.y), 1e-4)
                XCTAssertEqual(frame.waterHalving.step, SIMD4(1 / Float(frame.width), 1 / Float(frame.height), 0, 1))
            }
        }
        let night = GlowFrame(view(3), look: GlowLook(.dark, .lights))
        XCTAssertNil(night.water)
        XCTAssertEqual(night.gathering, night.light, "by night the site's light")
        XCTAssertTrue(night.pictures.halved == night.steps && night.pictures.aside == night.blurStep)
    }

    /// The box the blur is cut to holds all of the water there is.
    func testTheBlurIsCutToWhereThereIsWater() throws {
        let sheet = GlowSheet(.lights, [MapLive.Drawn(light: 0, near: 0, places: [MapPlace(lat: 40, lon: -90)], schools: [0])], known: nil, now: 0)
        for zoom in zooms {
            let world = 512 * pow(2, zoom)
            let at = SIMD2(mercatorXFromLng(-90), mercatorYFromLat(40)) * world
            let matrix = GlowMatrix(x: SIMD4(2 * world / 402, 0, 0, 0), y: SIMD4(0, -2 * world / 874, 0, 0), z: SIMD4(0, 0, 1, 0), w: SIMD4(-at.x * 2 / 402, at.y * 2 / 874, 0, 1))
            let frame = GlowFrame(GlowView(size: SIMD2(402, 874), ratio: 3, zoom: zoom, matrix: matrix, center: MapPlace(lat: 40, lon: -90)), look: GlowLook(.pale, .lights))
            let box = try XCTUnwrap(frame.blurred(sheet))
            let size = frame.size(1)
            let reach = Int((GlowFrame.dropReach * frame.dropSigma * frame.target / 2).rounded(.down))
            for part in [box.across, box.down] {
                XCTAssertLessThanOrEqual(part.x0, size.width / 2 - reach - Int(frame.waterBlurring(down: false).step.w))
                XCTAssertGreaterThanOrEqual(part.x1, size.width / 2 + reach + Int(frame.waterBlurring(down: false).step.w))
            }
            XCTAssertLessThanOrEqual(box.down.y0, size.height / 2 - reach - Int(frame.waterBlurring(down: true).step.w))
            XCTAssertLessThan(box.down.x1 - box.down.x0, size.width, "and not all of the picture")
        }
    }

    /// The colors, what is left of the chances under what is posted, and how the water gives way to the round marks.
    func testWhatTheWaterIsHanded() throws {
        func water(_ zoom: Double, _ kind: GlowSheet.Kind = .lights, under: Bool = false) throws -> GlowWater {
            return try XCTUnwrap(GlowFrame(view(zoom), look: GlowLook(.pale, kind, overChances: false, underPosted: under)).water)
        }
        func rgb(_ hex: UInt32) -> SIMD4<Float> {
            return SIMD4(SIMD3<Float>(GlowColor(hex).display), 1)
        }
        let closings = try water(3)
        XCTAssertEqual([closings.pale0, closings.middle0, closings.deep0], [rgb(0xA4D8F5), rgb(0x2A8DD6), rgb(0x053C74)])
        XCTAssertEqual([closings.middle1, closings.middle2, closings.middle3], [rgb(0xEC961A), rgb(0x8A69EA), rgb(0x20A36D)])
        XCTAssertTrue(closings.beside.z == 0 && closings.depth.w == 1)
        let chances = try water(3, .chances)
        XCTAssertEqual([chances.pale0, chances.middle0, chances.deep0], [rgb(0xB0E9DE), rgb(0x1FAE9B), rgb(0x045A50)])
        XCTAssertTrue(chances.beside.z == 1 && chances.depth.w == 1)
        XCTAssertEqual(try water(3, .chances, under: true).depth.w, 0.7)
        XCTAssertEqual(try water(3, under: true).depth.w, 1, "what is posted is never weaker")
        XCTAssertFalse(GlowLook(.dark, .chances, underPosted: true).pool != nil)
        // Darker from the shore to the heart, each kind.
        let luma = SIMD3<Double>(GlowNumbers.luma[0], GlowNumbers.luma[1], GlowNumbers.luma[2])
        for pool in [GlowPool.lights, .chances] {
            for kind in pool.pale.indices {
                let light = [pool.pale, pool.middle, pool.deep].map { ($0[kind].light * luma).sum() }
                XCTAssertTrue(light[0] > 1.6 * light[1] && light[1] > 1.6 * light[2])
            }
        }
        let going = try water(10.75)
        XCTAssertEqual(Double(going.depth.w), 1 - GlowFrame(view(10.75), look: GlowLook(.pale, .lights)).style.glyphOpacity, accuracy: 1e-6)
        XCTAssertTrue(going.depth.w > 0 && going.depth.w < 1)
    }

    /// The key's marks have the colors of the water they stand for, are seen on the key's white at least as well as before, and by night
    /// are what they were.
    func testTheKeysMarksAreTheWatersColors() {
        func light(_ color: SIMD3<Double>) -> Double {
            return SIMD3(GlowColor.linear(color.x), GlowColor.linear(color.y), GlowColor.linear(color.z)).dot(SIMD3(0.2126, 0.7152, 0.0722))
        }
        func shown(_ color: TokenColor) -> SIMD3<Double> {
            return SIMD3(Double(color.red), Double(color.green), Double(color.blue)) / 255
        }
        let marks: [(mark: TokenPair, token: Token)] = [
            (MapKeyColors.mark(StatusKey.closed), .closed), (MapKeyColors.mark(StatusKey.delayed), .delayed), (MapKeyColors.mark(StatusKey.remote), .remote),
            (MapKeyColors.mark(StatusKey.earlyDismissal), .early), (MapKeyColors.mark(ChanceStep.some), .chanceLo), (MapKeyColors.mark(ChanceStep.more), .chance),
            (MapKeyColors.mark(ChanceStep.most), .chanceInk),
        ]
        for (mark, token) in marks {
            XCTAssertEqual(mark.dark, Tokens.color(token, in: .dark))
            XCTAssertLessThanOrEqual(light(shown(mark.light)), light(shown(Tokens.color(token, in: .light))), "\(token) on white")
        }
        XCTAssertEqual(marks[0].mark.light, TokenColor(0x2A8DD6))
        // A step's mark is as deep as its water.
        for step in ChanceStep.allCases {
            let water = Pool(3, [(at: .zero, kind: step.rawValue)], .chances).seen(.zero).depth
            XCTAssertEqual(water, MapKeyColors.depths[step.rawValue], accuracy: 1e-9)
            let far = shown(MapKeyColors.mark(step).light) - GlowPool.chances.color(0, deep: water)
            XCTAssertLessThan(max(far.max(), -far.min()), 13 / 255.0, "\(step)")
        }
        let steps = marks.suffix(3).map { light(shown($0.mark.light)) }
        XCTAssertTrue(steps[0] > 1.6 * steps[1] && steps[1] > 1.6 * steps[2])
    }

    /// A pool ends at the sea, and at a lake from where the map has lakes on: both for as long as they can be told from the land, and
    /// going over slowly. Over the rivers it does not end, or each would cut it.
    func testAPoolEndsAtTheSeaAndAtALake() throws {
        func shores(_ zoom: Double) throws -> (sea: SIMD4<Float>, lake: SIMD4<Float>) {
            let water = try XCTUnwrap(GlowFrame(view(zoom), look: GlowLook(.pale, .lights)).water)
            return (sea: water.beyond, lake: water.lake)
        }
        func rgb(_ hex: UInt32, _ share: Float) -> SIMD4<Float> {
            return SIMD4(SIMD3<Float>(GlowColor(hex).display), share)
        }
        func apart(_ one: SIMD4<Float>, _ other: SIMD4<Float>) -> Float {
            let far = one - other
            return max(far.x, -far.x, far.y, -far.y, far.z, -far.z) * 255
        }
        for zoom in [2, 4, 6.99, 7] {
            XCTAssertEqual(try shores(zoom).sea, rgb(0xE9ECEF, 1), "the sea at zoom \(zoom)")
        }
        XCTAssertEqual(try shores(6.99).lake.w, 0)
        // The map's lakes come in from nothing at zoom 7: there they have the sea's own color still.
        XCTAssertLessThan(apart(try shores(7).lake, rgb(0xE9ECEF, 1)), 0.001)
        for zoom in [7.5, 8, 8.6, 9, 12] {
            XCTAssertLessThan(apart(try shores(zoom).lake, rgb(0xD7E0E9, 1)), 0.001)
            XCTAssertLessThan(try shores(zoom).sea.x, 0, "no sea to be told from the land")
        }
        for (zoom, share) in [(7, 1), (8.6, 1), (8.8, 0.5), (9, 0)] as [(Double, Float)] {
            XCTAssertEqual(try shores(zoom).lake.w, share, accuracy: 1e-5)
        }
        // Never is the land itself taken for a shore: the shader takes what lies within 0.75 and 1.5 steps of the screen.
        let land = rgb(0xEEF0F2, 1)
        for zoom in stride(from: 2.0, through: 9, by: 0.01) {
            let (sea, lake) = try shores(zoom)
            XCTAssertTrue(sea.w == 0 || apart(sea, land) > 1.75, "the sea at zoom \(zoom)")
            XCTAssertTrue(lake.w == 0 || apart(lake, land) > 2.5, "a lake at zoom \(zoom)")
        }
    }

    /// At the very coast a drop on its own stays whole over the sea, be it one school's or that of three in one yard, and so do two that
    /// run together. A full pool ends there, and in the middle of a narrow sound with a full shore on both sides there is no water. From
    /// zoom 9 on the water ends at no shore (`testAPoolEndsAtTheSeaAndAtALake`).
    func testADropStaysWholeAtTheCoastAndAPoolEndsThere() {
        for zoom in zooms + [8.6, 8.9] where zoom < 9 {
            let half = Double(GlowFrame(view(zoom), look: GlowLook(.pale, .lights)).water?.shape.y ?? 0)
            for yard in [[SIMD2<Double>.zero], [.zero, SIMD2(0.3, 0), SIMD2(0, 0.3)]] {
                let pool = Pool(zoom, yard.map { (at: $0, kind: 0) })
                for x in stride(from: -8.0, through: 8, by: 0.5) {
                    for y in stride(from: -8.0, through: 8, by: 0.5) {
                        let here = pool.seen(SIMD2(x, y))
                        XCTAssertEqual(here.beyond, here.inside, accuracy: 0.05, "\(yard.count) schools at (\(x), \(y)), zoom \(zoom)")
                    }
                }
            }
            let two = Pool(zoom, [(at: SIMD2(-half, 0), kind: 0), (at: SIMD2(half, 0), kind: 0)])
            XCTAssertTrue(stride(from: -half, through: half, by: 0.25).allSatisfy { two.seen(SIMD2($0, 0)).beyond == 1 }, "a neck at zoom \(zoom)")
            var shores = [(at: SIMD2<Double>, kind: Int)]()
            for x in stride(from: -24.0, through: 24, by: 2) {
                for y in stride(from: 3.0, through: 21, by: 2) {
                    shores += [(at: SIMD2(x, y), kind: 0), (at: SIMD2(x + 1, -y), kind: 0)]
                }
            }
            let (one, sound) = (Pool(zoom, shores.filter { $0.at.y > 0 }), Pool(zoom, shores))
            XCTAssertEqual(sound.seen(SIMD2(0, 5)).inside, 1)
            for x in stride(from: -8.0, through: 8, by: 0.5) {
                for y in stride(from: -2.0, through: 2, by: 0.5) {
                    XCTAssertEqual(one.seen(SIMD2(x, y)).beyond, 0, "before a full shore at (\(x), \(y)), zoom \(zoom)")
                    XCTAssertEqual(sound.seen(SIMD2(x, y)).beyond, 0, "in a sound at (\(x), \(y)), zoom \(zoom)")
                }
            }
        }
    }

    // What is asked ----------------------------------------------------------------------------------------------------------------

    private let flat = GlowMatrix(x: SIMD4(1, 0, 0, 0), y: SIMD4(0, 1, 0, 0), z: SIMD4(0, 0, 1, 0), w: SIMD4(0, 0, 0, 1))

    private func view(_ zoom: Double) -> GlowView {
        return GlowView(size: SIMD2(402, 874), ratio: 3, zoom: zoom, matrix: flat, center: MapPlace(lat: 40, lon: -90))
    }

    /// So many schools within so many points, dense in the middle, in no order and of every kind.
    private func scattered(_ count: Int, _ wide: Double) -> [(at: SIMD2<Double>, kind: Int)] {
        return (0..<count).map { at in
            let turn = Double(at) * 2.39996
            let far = wide * pow((Double(at) + 0.5) / Double(count), 0.8)
            return (at: SIMD2(cos(turn), sin(turn)) * far, kind: at % 23 == 7 ? 1 : at % 41 == 11 ? 2 : at % 53 == 17 ? 3 : 0)
        }
    }
}

private extension SIMD3<Double> {
    func dot(_ other: SIMD3<Double>) -> Double {
        return (self * other).sum()
    }
}

private func length(_ way: SIMD2<Double>) -> Double {
    return (way.x * way.x + way.y * way.y).squareRoot()
}

/// Schools in points on a screen, and what `water` in Map/Glow/glow.msl makes of them: its sums, with the pictures it reads as what
/// they stand for. The marks of the light and the shade are left out, and how a pixel at the coast is shared.
private struct Pool {
    struct Seen {
        let near: SIMD4<Double>
        let wide: SIMD4<Double>
        /// How much of the place is water, 0 to 1.
        let inside: Double
        /// The same if the sea is there.
        let beyond: Double
        let depth: Double
        let kind: SIMD4<Double>
    }

    let look: GlowWater
    let drops: [(at: SIMD2<Double>, kind: Int)]
    private let isChances: Bool

    init(_ zoom: Double, _ drops: [(at: SIMD2<Double>, kind: Int)], _ kind: GlowSheet.Kind = .lights) {
        let flat = GlowMatrix(x: SIMD4(1, 0, 0, 0), y: SIMD4(0, 1, 0, 0), z: SIMD4(0, 0, 1, 0), w: SIMD4(0, 0, 0, 1))
        let view = GlowView(size: SIMD2(402, 874), ratio: 3, zoom: zoom, matrix: flat, center: MapPlace(lat: 40, lon: -90))
        guard let water = GlowFrame(view, look: GlowLook(.pale, kind)).water else {
            fatalError("no water by day")
        }
        (look, self.drops, isChances) = (water, drops, kind == .chances)
    }

    private func n(_ number: Float) -> Double {
        return Double(number)
    }

    private func sums(_ at: SIMD2<Double>) -> (near: SIMD4<Double>, wide: SIMD4<Double>) {
        let (s, w) = (n(look.shape.x), n(look.shape.z))
        var near = SIMD4<Double>.zero, wide = SIMD4<Double>.zero
        for drop in drops {
            let way = drop.at - at
            let far = way.x * way.x + way.y * way.y
            if far < 16 * w * w {
                wide[drop.kind] += exp(-far / (2 * w * w))
                near[drop.kind] += far < pow(GlowFrame.dropReach * s, 2) ? exp(-far / (2 * s * s)) : 0
            }
        }
        return (near: near, wide: wide)
    }

    private func smooth(_ from: Double, _ to: Double, _ x: Double) -> Double {
        return GlowCurves.smooth(from, to, x)
    }

    private func many(_ a: Double, _ heart: Double) -> Double {
        return min(max((log(1 + a) - log(2)) / (log(1 + heart) - log(2)), 0), 1)
    }

    private func leads(_ near: SIMD4<Double>, _ wide: SIMD4<Double>) -> SIMD4<Double> {
        let v = wide.sum() + 1e-9
        let crowd = many(v, n(look.depth.x))
        let found = 1.15 / n(look.shore.x) + (n(look.shore.w) - 1.15 / n(look.shore.x)) * smooth(0.3, 0.5, crowd)
        var q = SIMD4<Double>.zero
        for kind in 0..<4 {
            let rest = 1 - wide[kind] / v
            q[kind] = log(wide[kind] + near[kind] * v * found * rest * rest + 1e-7) + [0, 0.16, 0.24, 0.32][kind] * (1 - smooth(0.2, 0.5, crowd))
        }
        var lead = SIMD4<Double>.zero
        for kind in 0..<4 {
            lead[kind] = q[kind] - ((0..<4).filter { $0 != kind }.map { q[$0] }.max() ?? 0)
        }
        return lead
    }

    /// A drop's half width beside others, points.
    var half: Double {
        return n(look.shape.y)
    }

    /// How far the water goes that way, points.
    func reach(from at: SIMD2<Double>, _ way: SIMD2<Double>) -> Double {
        var far = 0.0
        for step in [1, 0.1] {
            while far < 40, seen(at + way * (far + step)).inside > 0.5 {
                far += step
            }
        }
        return far
    }

    private struct Height {
        let near: SIMD4<Double>
        let wide: SIMD4<Double>
        /// How the narrow sum rises a point, in its own size, and the wide one.
        let rises: SIMD2<Double>
        let dv: SIMD2<Double>
        /// How far off the spot is, if all that is lit here is lit at one spot, and the shore's level there.
        let off: Double
        let low: Double
        let inner: Double
        let x: Double
        let closes: Double
        let held: Double
        let swells: Double
        /// More than nought in the water.
        let l: Double
    }

    private func height(_ at: SIMD2<Double>) -> Height {
        let here = sums(at)
        let (right, left) = (sums(at + SIMD2(0.5, 0)), sums(at - SIMD2(0.5, 0)))
        let (down, up) = (sums(at + SIMD2(0, 0.5)), sums(at - SIMD2(0, 0.5)))
        let (n0, v) = (here.near.sum() + 1e-9, here.wide.sum() + 1e-9)
        let dv = SIMD2((right.wide - left.wide).sum(), (down.wide - up.wide).sum())
        let inner = 1 - smooth(0.25, 1.3, length(dv) / v * n(look.shape.z))
        let (s, half) = (n(look.shape.x), n(look.shape.y))
        let rises = SIMD2((right.near - left.near).sum(), (down.near - up.near).sum()) / n0
        let off = (length(rises) + 1e-6) * s * s
        let round = sums(at + rises * s * s * min(2 * half / off, 1)).wide.sum()
        let low = n(look.shore.x) * (1 - n(look.shore.y) * (1 - smooth(1.05, 2.1, round)))
        let x = v / n(look.shore.z)
        let closes = 1 + inner * x / (1 + x / 16)
        let held = 0.12 * smooth(0, 3.4, off / half)
        let swells = 1 + held * max(v - 1, 0) / (1 + v / 14) * (1 - inner)
        return Height(
            near: here.near, wide: here.wide, rises: rises, dv: dv, off: off, low: low, inner: inner, x: x, closes: closes, held: held, swells: swells,
            l: log(n0 * closes / (low * swells))
        )
    }

    private func fromShore(_ height: Double, _ slope: Double) -> Double {
        let s = n(look.shape.x)
        let a = slope * s * s
        return height > 0 ? (a * a + 2 * s * s * height).squareRoot() - a : height / slope
    }

    func seen(_ at: SIMD2<Double>) -> Seen {
        let (here, pixels) = (height(at), n(look.shape.w))
        let (n0, v) = (here.near.sum() + 1e-9, here.wide.sum() + 1e-9)
        guard n0 > 1e-4 else {
            return Seen(near: here.near, wide: here.wide, inside: 0, beyond: 0, depth: 0, kind: .zero)
        }
        let s = n(look.shape.x)
        var k = here.inner * here.x / v / pow(1 + here.x / 16, 2) / here.closes
        if v > 1 {
            k -= here.held * (15.0 / 14) / pow(1 + v / 14, 2) * (1 - here.inner) / here.swells
        }
        let way = here.rises + here.dv * k
        let slope = length(way) + 1e-6
        // Nought in the middle of a gap: the whole slope of the height, with what `inner` changes by. The shader asks the pixel at its side.
        let inward = SIMD2(height(at + SIMD2(1 / pixels, 0)).inner - here.inner, height(at + SIMD2(0, 1 / pixels)).inner - here.inner) * pixels
        let turn = length(way + inward * (here.x / (1 + here.x / 16) / here.closes + here.held * max(v - 1, 0) / (1 + v / 14) / here.swells)) * s
        let shore = fromShore(here.l, slope)
        let gap = smooth(0, 0.1, here.inner) * smooth(log(2), log(6), log(v))
        let fills = gap * min(max(1 + (here.l - turn * turn / 4.8) / 1.5, 0), 1)
        let film = smooth(0, 0.45, here.l) + (1 - smooth(0, 0.45, here.l)) * smooth(0.3, 0.95, turn)
        let inside = max(fills, min(max(shore * pixels + 0.5, 0), 1)) * (film + (1 - film) * gap)

        // Over the sea: a drop on its own is what it is on land, and all else ends but for a small bead.
        let (half, w) = (n(look.shape.y), n(look.shape.z))
        let (off, steep) = (here.off, here.off / (s * s))
        let more = v / (n0 * exp(0.5 * off * off * (1 / (s * s) - 1 / (w * w))))
        let alone = 1 - smooth(1.3, 2.1, more)
        let bead = min(fromShore(log(n0 / (here.low * 1.1)), steep), half * (0.5 + 0.6 * alone - smooth(2.1, 3.0, more)) - off)
        let beyond = min(max(max(bead, shore - 4 * half * (1 - alone)) * pixels + 0.5, 0), 1)

        guard !isChances else {
            let chance = (0.1 * here.near.x + 0.3 * here.near.y + 0.6 * (here.near.z + here.near.w)) / n0
            let depth = chance < 0.3 ? 0.2 + 0.32 * min(max((chance - 0.1) / 0.2, 0), 1) : 0.52 + 0.36 * min(max((chance - 0.3) / 0.3, 0), 1)
            return Seen(near: here.near, wide: here.wide, inside: inside, beyond: beyond, depth: depth, kind: .zero)
        }
        let big = smooth(0.2, 0.5, many(v, n(look.depth.x)))
        let lead = leads(here.near, here.wide)
        let sides = [SIMD2(0.5, 0), SIMD2(-0.5, 0), SIMD2(0, 0.5), SIMD2(0, -0.5)].map { (way: SIMD2<Double>) -> SIMD4<Double> in
            let there = sums(at + way)
            return leads(there.near, there.wide)
        }
        let least = (0.8 + (n(look.beside.w) - 0.8) * big) / s
        let bend = length(SIMD2(sides[0].max() - sides[1].max(), sides[2].max() - sides[3].max()))
        let sure = smooth(0.4, 1.3, bend * s)
        var kind = SIMD4<Double>.zero
        for at in 0..<4 {
            let width = max(length(SIMD2(sides[0][at] - sides[1][at], sides[2][at] - sides[3][at])), least)
            let part = min(max(0.5 + lead[at] / (1.6 * width), 0), 1)
            kind[at] = part + (part * part * (3 - 2 * part) - part) * sure
        }
        kind /= max(kind.sum(), 1e-6)
        var depth = n(look.depth.y)
        for at in 0..<4 {
            depth += (1 - n(look.depth.y)) * kind[at] * many(max(here.wide[at], here.near[at]), n(look.depth.x))
        }
        return Seen(near: here.near, wide: here.wide, inside: inside, beyond: beyond, depth: depth, kind: kind)
    }
}
