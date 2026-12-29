import Foundation
import XCTest
@testable import SnowlightCore

/// The lights' sums (State/GlowCurves.swift, GlowFrame.swift, GlowRegion.swift, GlowPoints.swift) against the site's own
/// (web/src/map/glow), for every case of map-glow.json, which has twelve digits of each number: the exponentials of two machines
/// may differ in the last ones, so a number is the same here when it is within a billionth.
final class GlowTests: XCTestCase {
    func testEveryPicturesNumbersAreTheSites() throws {
        let differences = Differences()
        for (kind, entries) in try cases() where kind == "frame" {
            let size = SIMD2(try number(entries[1]), try number(entries[2]))
            let view = GlowView(size: size, ratio: try number(entries[3]), zoom: try number(entries[4]), matrix: flat, center: MapPlace(lat: 40, lon: -90))
            let dark = GlowFrame(view, look: GlowLook(.dark, .lights))
            // By night the lights are laid over the state lines, and by day the site takes no account of them.
            let frame = entries[5] == .null ? GlowFrame(view, look: GlowLook(.pale, .lights)) : dark
            let style = frame.style
            let kernel = GlowKernel(style, target: frame.target)
            let blur = frame.bloom.blur
            let own: [(String, [Double]?)] = [
                ("target", [frame.target, Double(frame.width), Double(frame.height), frame.share.x, frame.share.y]),
                ("style", [style.sizeScale, style.coreSigma, style.coreFocus, style.coreShare, style.denseShare, style.gain, style.haloRadius, style.haloEnergy,
                           style.blend, style.blendSigma, style.floorGain, style.floorKnee, style.glyphOpacity, style.glyphRadius]),
                ("light", [kernel.radius, kernel.coreFalloff, kernel.coreWeight, kernel.haloFalloff, kernel.haloWeight, kernel.hole]),
                ("bloom", (0..<frame.steps).map { frame.weight($0 + 1) }),
                ("blur", blur.map { [Double($0.step), $0.sigma, Double($0.radius), $0.weight, $0.floorGain, $0.floorKnee] }),
            ]
            for (name, values) in own {
                same(entries[6].at([name]), values, "\(entries[1...5].map { $0.numeric ?? 0 }) \(name)", differences)
            }
            same(entries[6].at(["dense"]).map { .array([$0]) }, [frame.dense], "dense", differences)
            same(entries[6].at(["peaks"]), [style.fieldPeak, kernel.coreWeight * style.gain, 5 * style.blendSigma * frame.target], "peaks", differences)
        }
        differences.report("map-glow frames")
    }

    /// The right sums are no light yet: each shader has to be handed them where it reads them, as the site's own draw calls do
    /// (GlowLayer.ts `setKernelUniforms`, `drawBloom`, `drawBlur`, `drawComposite`, `setDenseUniforms`, `drawGlyphs`).
    func testTheShadersAreHandedTheSitesNumbers() throws {
        let differences = Differences()
        func held(_ own: SIMD4<Float>, _ site: [Double], _ what: String) {
            differences.compared()
            for i in 0..<4 where abs(Double(own[i]) - site[i]) > 1e-6 * max(1e-3, abs(site[i])) {
                differences.note("\(what), number \(i): the site says \(site[i]), the app \(own[i])")
            }
        }
        for (kind, entries) in try cases() where kind == "frame" {
            func answers(_ name: String) throws -> [Double] {
                return try numbers(try XCTUnwrap(entries[6].at([name])))
            }
            let ratio: Double = try number(entries[3])
            let zoom: Double = try number(entries[4])
            let view = GlowView(size: SIMD2(try number(entries[1]), try number(entries[2])), ratio: ratio, zoom: zoom, matrix: flat, center: MapPlace(lat: 40, lon: -90))
            // As above: the cases with no gray are the day's.
            let isDay: Bool = entries[5] == .null
            let look: GlowNumbers.Look = isDay ? GlowNumbers.light : GlowNumbers.dark
            let frame = GlowFrame(view, look: GlowLook(isDay ? .pale : .dark, .lights))
            let at: String = "zoom \(zoom), \(ratio) pixels a point"
            let target: [Double] = try answers("target")
            let style: [Double] = try answers("style")
            let light: [Double] = try answers("light")
            let bloom: [Double] = try answers("bloom")
            let peaks: [Double] = try answers("peaks")

            held(frame.light.core, [light[0], light[1], light[2], light[5]], "\(at): a light's core")
            held(frame.light.halo, [light[3], light[4], style[5], 0], "\(at): a light's halo")

            var wide: Double = target[1]
            var high: Double = target[2]
            for (i, weight) in bloom.enumerated() {
                held(frame.halving(i + 1).step, [1 / wide, 1 / high, i == 0 ? 1 : 0, 1], "\(at): halving \(i + 1)")
                wide = (wide / 2).rounded(.up)
                high = (high / 2).rounded(.up)
                // The last step has only its own light, and each one before it is weighed as the next is added to it.
                held(frame.adding(i + 1).step, [1 / wide, 1 / high, 0, i + 1 == bloom.count ? weight : 1], "\(at): adding \(i + 1)")
            }

            if entries[6].at(["blur"]) != .null {
                let blur: [Double] = try answers("blur")
                let level = frame.size(Int(blur[0]))
                held(frame.blurring(down: false).step, [1 / Double(level.width), 0, blur[1], blur[2]], "\(at): the blur along")
                held(frame.blurring(down: false).floor, [1, 1, 1, 0], "\(at): the blur along lifts nothing")
                held(frame.blurring(down: true).step, [0, 1 / Double(level.height), blur[1], blur[2]], "\(at): the blur down")
                held(frame.blurring(down: true).floor, [blur[3], blur[4], blur[5], 0], "\(at): the blur down lifts one light alone")
            }

            let laying: GlowLaying = frame.laying
            let spread = frame.size(bloom.isEmpty ? 0 : 1)
            let whole: Double = bloom.count == 1 ? bloom[0] : bloom.isEmpty ? 0 : 1
            let grain: Double = isDay ? 0 : frame.dense
            let ink: Double = look.outlineWidth * ratio
            held(laying.place, [target[3], target[4], (1 - target[3]) / 2, (1 - target[4]) / 2], "\(at): the map's share")
            held(laying.bloom, [1 / Double(spread.width), 1 / Double(spread.height), whole, style[3]], "\(at): the light spread and sharp")
            held(laying.dense, [grain, GlowNumbers.denseCap, max(peaks[1], 1e-6), max(peaks[0], 1e-6)], "\(at): the grain")
            held(laying.gate, [GlowNumbers.denseGate.from, GlowNumbers.denseGate.to, GlowNumbers.denseField.from, GlowNumbers.denseField.to], "\(at): where there is any")
            held(laying.reach, [peaks[2] / target[1], peaks[2] / target[2], ink, 1 - style[12]], "\(at): how far it looks")
            held(laying.steps, GlowNumbers.steps + [0], "\(at): the day's steps")
            held(laying.tones, GlowNumbers.tones + [0], "\(at): their tones")
            let shown: [SIMD4<Float>] = [laying.color0, laying.color1, laying.color2, laying.color3]
            let given: [SIMD4<Float>] = [laying.light0, laying.light1, laying.light2, laying.light3]
            for (i, hex) in look.status.enumerated() {
                let color: [Double] = [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map { Double($0) / 255 }
                held(shown[i], color + [1], "\(at): the color of status \(i)")
                held(given[i], color.map { GlowColor.linear($0) } + [GlowNumbers.peak], "\(at): the light of status \(i)")
            }

            let mark: Double = style[13] * ratio
            held(frame.marks.shape, [mark, style[12], max(1.5 * ratio, 0.36 * mark), ink], "\(at): the marks")
        }
        differences.report("map-glow shaders")
    }


    func testWhereTheBlurRunsIsTheSites() throws {
        let differences = Differences()
        func size(_ value: GoldenValue) throws -> (width: Int, height: Int) {
            let both = try numbers(value)
            return (Int(both[0]), Int(both[1]))
        }
        func box(_ value: GoldenValue) throws -> GlowBox? {
            guard value != .null else { return nil }
            let ends = try numbers(value).map { Int($0) }
            return GlowBox(x0: ends[0], y0: ends[1], x1: ends[2], y1: ends[3])
        }
        func held(_ own: GlowBox?, _ site: GoldenValue, _ what: String) throws {
            differences.compared()
            if own != (try box(site)) {
                differences.note("\(what): the site says \(site), the app \(own.debugDescription)")
            }
        }
        for (kind, entries) in try cases() {
            switch kind {
            case "box":
                let m = try numbers(entries[1])
                let matrix = GlowMatrix(x: SIMD4(m[0], m[1], m[2], m[3]), y: SIMD4(m[4], m[5], m[6], m[7]), z: SIMD4(m[8], m[9], m[10], m[11]), w: SIMD4(m[12], m[13], m[14], m[15]))
                let bounds = try numbers(entries[2])
                let scale = try numbers(entries[3])
                let own = GlowBox.lit(SIMD4(bounds[0], bounds[1], bounds[2], bounds[3]), by: matrix, scale: SIMD2(scale[0], scale[1]), size: try size(entries[4]), reach: try number(entries[5]))
                try held(own, entries[6], kind)
            case "halved":
                try held(try box(entries[1])?.halved(from: try size(entries[2]), to: try size(entries[3])), entries[4], kind)
            case "blurred":
                let own = try box(entries[1])?.blurred(size: try size(entries[2]), radius: Int(try number(entries[3])))
                try held(own?.across, entries[4], "across")
                try held(own?.down, entries[5], "down")
            default:
                break
            }
        }
        differences.report("map-glow boxes")
        XCTAssertEqual(differences.checked, 6 + 15 + 10, "a camera with a corner of the lights behind it has no box to halve")
        // Metal counts from the top.
        let cut = GlowBox(x0: 2, y0: 3, x1: 11, y1: 7).cut(height: 100)
        XCTAssertEqual([cut.x, cut.y, cut.width, cut.height], [2, 92, 10, 5])
        XCTAssertTrue(GlowBox.none.isEmpty)
    }

    func testTheLightsArePackedAsTheSitePacksThem() throws {
        let entries = try XCTUnwrap(try cases().first { $0.kind == "pack" }?.entries)
        let given = try XCTUnwrap(entries[1].entries).map { try numbers($0) }
        let site = try XCTUnwrap(entries[2].entries).map { try numbers($0) }
        // The map has them by status, the last drawn on top.
        let groups = [3, 2, 1, 0].map { status -> MapLive.Drawn in
            let of = given.enumerated().filter { $0.element[2] == Double(status) }
            return MapLive.Drawn(light: status, near: 0, places: of.map { MapPlace(lat: $0.element[1], lon: $0.element[0]) }, schools: of.map { $0.offset })
        }
        let sheet = GlowSheet(.lights, groups, known: nil, now: 5)
        XCTAssertEqual(sheet.count, site.count)
        for (at, light) in site.enumerated() {
            let place = sheet.packed[2 * at]
            XCTAssertEqual(Double(place.x) + Double(place.z), light[0], accuracy: 1e-12)
            XCTAssertEqual(Double(place.y) + Double(place.w), light[1], accuracy: 1e-12)
            XCTAssertEqual(Double(sheet.packed[2 * at + 1].y), light[2])
            XCTAssertEqual(sheet.packed[2 * at + 1].x, Float(GlowSheet.always), "nothing pulses")
        }
        XCTAssertEqual(sheet.bounds, SIMD4(0, 0, 1, 1), accuracy: 0.002)
    }

    /// A storm's schools have company up to its edge, so that a mark there is pale; one alone has none, nor has a whole town.
    func testCompanyIsWhatIsLitRoundTheTown() {
        func company(_ places: [MapPlace]) -> [Float] {
            let sheet = GlowSheet(.lights, [MapLive.Drawn(light: 0, near: 0, places: places, schools: Array(places.indices))], known: nil, now: 0)
            return (0..<sheet.count).map { sheet.packed[2 * $0 + 1].z }
        }
        func field(_ across: Int, _ apart: Double) -> [MapPlace] {
            return (0..<across * across).map { (at: Int) -> MapPlace in
                let (north, east) = at.quotientAndRemainder(dividingBy: across)
                return MapPlace(lat: 41 + Double(north) * apart, lon: -100 + Double(east) * apart)
            }
        }
        XCTAssertEqual(company(field(1, 0)), [0])
        XCTAssertEqual(company(field(6, 0.02)), [Float](repeating: 0, count: 36), "a town closed alone is found by itself")
        XCTAssertEqual(company(field(10, 0.5)), [Float](repeating: 1, count: 100), "a storm is one up to its corners")
        let two = company([MapPlace(lat: 41, lon: -100), MapPlace(lat: 41, lon: -99)])
        XCTAssertEqual(two, [two[0], two[0]])
        XCTAssertTrue(two[0] > 0 && two[0] < 0.25, "one more school an hour away is no storm")
    }

    /// At street level a light stands within a hundredth of a pixel of its place, though a shader counts with 24 bits.
    func testALightStandsStillAtStreetLevel() {
        let center = MapPlace(lat: 44.97, lon: -93.26)
        let world = 512 * pow(2, 16.0)
        let at = SIMD2(mercatorXFromLng(center.lon), mercatorYFromLat(center.lat))
        let matrix = GlowMatrix(x: SIMD4(2 / 402, 0, 0, 0), y: SIMD4(0, -2 / 874, 0, 0), z: SIMD4(0, 0, 1, 0), w: SIMD4(-at.x * world * 2 / 402, at.y * world * 2 / 874, 0, 1))
        XCTAssertEqual(matrix.ofTheWorld(zoom: 16).x.x, world * 2 / 402, accuracy: 1e-3)
        let frame = GlowFrame(GlowView(size: SIMD2(402, 874), ratio: 3, zoom: 16, matrix: matrix.ofTheWorld(zoom: 16), center: center), look: GlowLook(.dark, .lights))
        let place = frame.laid(now: 0, pulses: true)
        for step in 0..<40 {
            let school = MapPlace(lat: center.lat + Double(step) * 0.00007, lon: center.lon - Double(step) * 0.00009)
            let sheet = GlowSheet(.lights, [MapLive.Drawn(light: 0, near: 0, places: [school], schools: [0])], known: nil, now: 0)
            let packed = sheet.packed[0]
            // What the shader does, in its own numbers.
            let x = (packed.x - place.origin.x) + packed.z
            let y = (packed.y - place.origin.y) + packed.w
            let clip = place.x * x + place.y * y + place.w
            let exact = SIMD2((mercatorXFromLng(school.lon) - at.x) * world, (mercatorYFromLat(school.lat) - at.y) * world)
            XCTAssertEqual(Double(clip.x) * 201, exact.x, accuracy: 0.01)
            XCTAssertEqual(Double(-clip.y) * 437, exact.y, accuracy: 0.01)
        }
    }

    /// Only a school that was not lit on the same map before comes in with a pulse.
    func testOnlyANewSchoolPulses() {
        func map(_ schools: [Int], tomorrow: Bool = false) -> MapLive {
            var made = MapLive.empty.lighting([MapLive.Lights(status: .closed, places: schools.map { MapPlace(lat: 40, lon: -90 - Double($0)) }, schools: schools)])
            made.tomorrow = tomorrow ? MapLive.Tomorrow() : nil
            return made
        }
        func born(_ scene: GlowScene) -> [Float] {
            return scene.sheets.flatMap { sheet in (0..<sheet.count).map { sheet.packed[2 * $0 + 1].x } }
        }
        let still = Float(GlowSheet.always)
        let first = GlowScene(map([1, 2]), after: nil, now: 3)
        XCTAssertEqual(born(first), [still, still], "the first lights of a map are just there")
        XCTAssertLessThan(first.stillFrom, 3)
        let second = GlowScene(map([1, 2, 5]), after: first.lit, now: 9)
        XCTAssertEqual(born(second).sorted(), [still, still, 9])
        XCTAssertEqual(second.stillFrom, 9 + GlowNumbers.pulseSeconds)
        XCTAssertEqual(born(GlowScene(map([5]), after: second.lit, now: 12)), [still])
        XCTAssertEqual(born(GlowScene(map([1, 8], tomorrow: true), after: second.lit, now: 12)), [still, still], "another map")
        XCTAssertEqual(born(GlowScene(map([4]), after: GlowScene.none.lit, now: 12)), [still], "nothing was lit before")
        XCTAssertTrue(GlowScene(map([]), after: second.lit, now: 1).sheets.isEmpty)
    }

    /// What is the app's own: the chances' colors, one school alone by day, and the ground over a lit school's plain dot.
    func testTheAppsOwn() throws {
        func frame(_ zoom: Double, _ look: MapLook, _ kind: GlowSheet.Kind = .lights) -> GlowFrame {
            return GlowFrame(GlowView(size: SIMD2(402, 874), ratio: 3, zoom: zoom, matrix: flat, center: MapPlace(lat: 40, lon: -90)), look: GlowLook(look, kind))
        }
        // By night the site's light shows one school alone, and by day a small mark does, until the light itself is as big.
        XCTAssertNil(frame(3, .dark).loneMarks)
        XCTAssertEqual(try XCTUnwrap(frame(3, .pale).loneMarks).shape.y, 1)
        let lone = try XCTUnwrap(frame(4, .pale).loneMarks)
        XCTAssertEqual(lone.kind.x, 1)
        XCTAssertEqual(lone.kind.y * 402, 2.9, accuracy: 0.001)
        XCTAssertEqual(lone.kind.z * 874, 2.9, accuracy: 0.001)
        XCTAssertEqual(try XCTUnwrap(frame(7, .pale).loneMarks).shape.y, 0.6, accuracy: 0.001)
        XCTAssertNil(frame(9, .pale).loneMarks)
        // The plain dots begin at zoom 5.
        XCTAssertNil(frame(4.9, .dark).covers)
        XCTAssertGreaterThan(try XCTUnwrap(frame(13, .dark).covers).shape.x, 3 * 3.1)
        XCTAssertEqual(try XCTUnwrap(frame(8, .pale).covers).color.x, Float(0xEE) / 255)
        // The marks come in from zoom 10.5, and by day the light has given way to them at 11.
        XCTAssertFalse(frame(10.5, .pale).hasMarks)
        XCTAssertTrue(frame(10.7, .pale).hasMarks && frame(10.7, .pale).hasLight)
        XCTAssertFalse(frame(11, .pale).hasLight)
        XCTAssertTrue(frame(11, .dark).hasLight)
        // Each step of a chance has its color of the key, and stays below the next one: one school's light, and a crowd's.
        let chances = GlowLook(.dark, .chances)
        XCTAssertEqual(chances.colors.first, GlowColor(0x1F5D57))
        XCTAssertTrue(chances.most.x < chances.most.y && chances.most.y < chances.most.z)
        let weights = SIMD3<Double>(GlowNumbers.luma[0], GlowNumbers.luma[1], GlowNumbers.luma[2])
        let one = chances.lights.map { ($0 * weights).sum() }
        XCTAssertTrue(one[0] < one[1] && one[1] < one[2])
        // By day only the color says the step: all reach as far as a closed school's.
        XCTAssertEqual(GlowLook(.pale, .chances).lights, [SIMD3<Double>](repeating: GlowLook(.pale, .lights).lights[0], count: 4))
        XCTAssertGreaterThan(GlowLook(.dark, .lights, overChances: true).lineGray, GlowLook(.dark, .lights).lineGray)
        // Posted closings hide the chances they are laid over.
        XCTAssertTrue(GlowLook(.dark, .lights, overChances: true).isOver && !GlowLook(.dark, .lights).isOver)
        XCTAssertGreaterThan(GlowLook(.pale, .lights, overChances: true).tones[0], GlowLook(.pale, .lights).tones[0])
        // The grain where lights pile up is the night's alone.
        XCTAssertEqual(frame(3, .pale).laying.dense.x, 0)
        XCTAssertGreaterThan(frame(3, .dark).laying.dense.x, 0)
    }

    /// The shaders read the structs as groups of four numbers with nothing between them.
    func testTheShadersStructsHaveNoGaps() {
        XCTAssertEqual(MemoryLayout<GlowPlace>.size, 6 * 16)
        XCTAssertEqual(MemoryLayout<GlowLight>.size, 2 * 16)
        XCTAssertEqual(MemoryLayout<GlowPass>.size, 2 * 16)
        XCTAssertEqual(MemoryLayout<GlowLaying>.size, 18 * 16)
        XCTAssertEqual(MemoryLayout<GlowMarks>.size, 7 * 16)
        XCTAssertEqual(MemoryLayout<GlowCover>.size, 2 * 16)
        XCTAssertEqual(MemoryLayout<GlowFew>.size, 5 * 16)
    }

    // Reading the family ---------------------------------------------------------------------------------------------------------

    private let flat = GlowMatrix(x: SIMD4(1, 0, 0, 0), y: SIMD4(0, 1, 0, 0), z: SIMD4(0, 0, 1, 0), w: SIMD4(0, 0, 0, 1))

    private func cases() throws -> [(kind: String, entries: [GoldenValue])] {
        let family = try GoldenFile.family("map-glow")
        XCTAssertGreaterThanOrEqual(family.cases.count, family.minCases)
        return try family.cases.map { try XCTUnwrap(kindOf($0)) }
    }

    private func number(_ value: GoldenValue) throws -> Double {
        return try XCTUnwrap(value.numeric)
    }

    private func numbers(_ value: GoldenValue) throws -> [Double] {
        return try XCTUnwrap(value.entries).map { try number($0) }
    }

    private func same(_ site: GoldenValue?, _ own: [Double]?, _ what: String, _ differences: Differences) {
        differences.compared()
        let list = site?.entries?.map { $0.numeric ?? .nan }
        let isSame = list == nil ? own == nil && site == .null : own.map { own in
            own.count == list?.count && zip(own, list ?? []).allSatisfy { abs($0 - $1) <= 1e-9 * max(1, abs($1)) }
        } ?? false
        if !isSame {
            differences.note("\(what): the site says \(String(describing: list)), the app \(String(describing: own))")
        }
    }
}

private func XCTAssertEqual(_ one: SIMD4<Double>, _ other: SIMD4<Double>, accuracy: Double, file: StaticString = #filePath, line: UInt = #line) {
    for i in 0..<4 {
        XCTAssertEqual(one[i], other[i], accuracy: accuracy, file: file, line: line)
    }
}
