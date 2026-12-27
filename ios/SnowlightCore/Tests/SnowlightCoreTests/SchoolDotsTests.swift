import Foundation
import XCTest
@testable import SnowlightCore

/// The dot every school has on the map at every zoom (the kit's Map/SchoolDots.swift): the places it is made of, and
/// the made-up country of the tour's pictures of them.
final class SchoolDotsTests: XCTestCase {
    private func points(_ places: [(Int32, Int32)]) -> SchoolPoints {
        return SchoolPoints(directory: DirectoryStamp(generatedOn: "2027-01-10", schools: places.count, districts: 0),
                            longitudes: places.map { $0.0 }, latitudes: places.map { $0.1 },
                            districts: Array(repeating: -1, count: places.count))
    }

    private func madeUp() throws -> SchoolPoints {
        return try XCTUnwrap(SchoolPoints.decode(madeUp: try FixtureFile.data("tour/tour-map-schools.bin")))
    }

    /// Schools under one roof are one dot; the same numbers the other way about, or below zero, are another place.
    func testEveryPlaceIsOneDot() throws {
        let held = points([(-93_265_000, 44_977_800), (-78_878_000, 42_886_000), (-93_265_000, 44_977_800),
                           (-93_265_000, 44_977_801), (42_886_000, -78_878_000), (-1, 0), (0, -1), (-78_878_000, 42_886_000)])
        XCTAssertEqual(held.places, try [0, 1, 3, 4, 5, 6].map { try XCTUnwrap(held.place(of: $0)) })
        XCTAssertEqual(points([]).places, [])
    }

    /// Each dot stands where the school does, to the last bit: a light drawn over it covers it.
    func testADotStandsWhereTheSchoolDoes() throws {
        let country = try madeUp()
        let places = country.places
        XCTAssertGreaterThan(places.count, 30_000)
        XCTAssertLessThan(places.count, country.count)
        var at = 0
        for school in 0..<country.count {
            let place = try XCTUnwrap(country.place(of: school))
            if at < places.count, places[at] == place {
                at += 1
            }
        }
        XCTAssertEqual(at, places.count, "every dot is a school's own place, in the directory's order")
    }

    /// The bytes of a made-up country: the corners of its box, and one place to the number.
    func testAMadeUpCountryReads() throws {
        let read = try XCTUnwrap(SchoolPoints.decode(madeUp: Data([0, 0, 0, 0, 255, 255, 255, 255, 1, 0, 0, 1])))
        XCTAssertEqual(read.longitudes, [-125_000_000, -66_000_000, -124_999_100])
        XCTAssertEqual(read.latitudes, [24_000_000, 50_000_000, 24_101_564])
        XCTAssertEqual(read.directory, DirectoryStamp(generatedOn: "2027-01-10", schools: 3, districts: 0))
        for bytes in [Data(), Data([0]), Data([0, 0, 0]), Data([0, 0, 0, 0, 0])] {
            XCTAssertNil(SchoolPoints.decode(madeUp: bytes), "\(bytes.count) bytes")
        }
        // A piece of a longer file reads as the piece does alone.
        XCTAssertEqual(SchoolPoints.decode(madeUp: Data([9, 9, 0, 0, 0, 0]).dropFirst(2))?.longitudes, [-125_000_000])
    }

    /// The tour's own: thirty thousand, all in the country, and enough of them round the made-up town for its picture.
    func testTheToursCountryHasATownFullOfSchools() throws {
        let country = try madeUp()
        XCTAssertEqual(country.count, 30_120)
        XCTAssertTrue(zip(country.longitudes, country.latitudes).allSatisfy { ($0 > -124_900_000 && $0 < -66_900_000) && ($1 > 24_400_000 && $1 < 49_500_000) })
        let around = country.places.filter { abs($0.lon + 83.15) < 0.069 && abs($0.lat - 32.55) < 0.058 }
        XCTAssertGreaterThan(around.count, 25, "as many as a window at zoom 11 shows there")
    }

    /// The quiet day of that town: the page of tour-nothing over the town's map, on which no school is lit.
    func testTheQuietTownHasNoLight() throws {
        let town = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-nothing-town.json"), viewerZone: nil))
        let plain = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-nothing.json"), viewerZone: nil))
        XCTAssertEqual(shownTexts(in: mySchoolModel(town)), shownTexts(in: mySchoolModel(plain)), "the same page")
        let map = mapLive(try XCTUnwrap(MapLiveInput.around(town, town: try FixtureFile.data("tour/tour-map-town.json"))))
        XCTAssertEqual(map.lights.map { $0.places.count }.reduce(0, +), 0)
        XCTAssertNotNil(map.school, "and the school stands on it")
    }
}
