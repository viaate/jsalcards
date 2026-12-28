import Foundation
import XCTest
@testable import SnowlightCore

/// How many lights stand round each light of the map (State/LightCrowd.swift), at made-up places.
final class LightCrowdTests: XCTestCase {
    private func near(_ places: [MapPlace]) -> [Int] {
        LightCrowd.near([places]).flatMap { $0 }
    }

    func testOneAloneHasNoOther() {
        XCTAssertEqual(LightCrowd.near([]), [])
        XCTAssertEqual(LightCrowd.near([[], []]), [[], []])
        // Wherever in a square of the net it stands, and at the world's edges too.
        for step in 0..<200 {
            XCTAssertEqual(near([MapPlace(lat: 39 + Double(step) * 0.0137, lon: -98 + Double(step) * 0.0091)]), [0])
        }
        for place in [MapPlace(lat: 90, lon: 180), MapPlace(lat: -90, lon: -180), MapPlace(lat: 0, lon: 2_147), MapPlace(lat: -2_147, lon: -2_147)] {
            XCTAssertEqual(near([place]), [0])
        }
        // Two schools some 150 kilometers from each other are each alone.
        XCTAssertEqual(near([MapPlace(lat: 40, lon: -98), MapPlace(lat: 40, lon: -96.2)]), [0, 0])
    }

    func testTwiceAsManyIsTwoMore() {
        for (count, number) in [(2, 2), (3, 3), (4, 4), (8, 6), (64, 12), (1_024, 20), (4_096, 24), (9_000, 24)] {
            let town = [MapPlace](repeating: MapPlace(lat: 40.123, lon: -98.456), count: count)
            XCTAssertEqual(near(town), [Int](repeating: number, count: count), "\(count) at one place")
        }
        XCTAssertEqual(LightCrowd.most, 24)
    }

    /// The same town has the same number wherever it stands, or one more or less.
    func testATownIsTheSameAnywhere() {
        let offsets = (0..<40).map { (lat: Double($0 % 7) * 0.011, lon: Double($0 % 6) * 0.013) }
        var seen = Set<Int>()
        for step in 0..<300 {
            let corner = MapPlace(lat: 40 + Double(step) * 0.0031, lon: -90 + Double(step) * 0.0057)
            let town = offsets.map { MapPlace(lat: corner.lat + $0.lat, lon: corner.lon + $0.lon) }
            seen.formUnion(near(town))
        }
        XCTAssertTrue(seen.isSubset(of: [10, 11]), "\(seen)")
    }

    /// A closed city alone is no storm: as many schools to the mile have a much higher number where they go on for hundreds of
    /// miles. The styles draw a city's lights wide by it and a storm's narrow (ios/tools/export-style.mjs, `FAR`).
    func testACityAloneIsNoStorm() {
        func field(_ across: Int) -> [MapPlace] {
            (0..<across * across).map { MapPlace(lat: 40 + Double($0 / across) * 0.03, lon: -90 + Double($0 % across) * 0.04) }
        }
        let city = near(field(9))
        XCTAssertTrue(city.allSatisfy { $0 <= 13 }, "\(city.max() ?? 0)")
        let storm = near(field(120))
        XCTAssertGreaterThanOrEqual(storm[60 * 120 + 60], 17)
    }

    /// Every list counts for every other: a delayed school in a closed town is one of many.
    func testTheListsCountTogether() {
        // Each list with its type said: in one line, Swift 6.3 on GitHub's Macs gives up on it.
        let town: [MapPlace] = [MapPlace](repeating: MapPlace(lat: 41, lon: -80), count: 7)
        let delayed: [MapPlace] = [MapPlace(lat: 41, lon: -80), MapPlace(lat: 35, lon: -100)]
        let expected: [[Int]] = [[6, 6, 6, 6, 6, 6, 6], [6, 0]]
        XCTAssertEqual(LightCrowd.near([town, delayed]), expected)
    }

    /// The whole country at once, as a map of chances can be: the kit asks for it off the main thread, and the test
    /// holds the answer, not a time.
    func testTheWholeCountryAtOnce() {
        let places = (0..<120_000).map { at in
            MapPlace(lat: 26 + Double((at * 7_919) % 22_000) / 1_000, lon: -124 + Double((at * 104_729) % 56_000) / 1_000)
        }
        let numbers = near(places)
        XCTAssertEqual(numbers.count, places.count)
        XCTAssertTrue(numbers.allSatisfy { $0 >= 0 && $0 <= LightCrowd.most })
    }
}
