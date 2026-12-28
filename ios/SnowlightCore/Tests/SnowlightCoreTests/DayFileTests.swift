import Foundation
import XCTest
@testable import SnowlightCore

/// Made-up day files (live/days/<day>.json), for these tests and those of the reads and the game.
enum MadeDay {
    static let edition: [String: Any] = ["generated_on": "2026-09-24", "schools": 6, "districts": 2]
    static let digest = String(repeating: "5", count: 64)

    /// A day's file: for each school, by its place, its changes as the minute of the day and the status from then on
    /// (0 closed, 1 delayed, 2 remote, 3 early dismissal), nil for one taken back.
    static func file(_ day: String, made: String, _ runs: [Int: [(minute: Int, status: Int?)]] = [:], edition: [String: Any] = edition, isFinal: Bool = false) -> [String: Any] {
        let schools = runs.keys.sorted()
        let flat = schools.flatMap { runs[$0] ?? [] }
        let shifted = flat.filter { $0.status == 1 || $0.status == 3 }
        return [
            "schema_version": 1, "day": day, "generated_at": made, "directory": edition, "content_sha256": digest, "final": isFinal,
            "gaps": zip(schools, [-1] + schools).map { $0 - $1 - 1 }, "counts": schools.map { runs[$0]?.count ?? 0 },
            "minutes": flat.map { $0.minute }, "statuses": flat.map { $0.status.map { $0 as Any } ?? NSNull() },
            "reasons": flat.map { $0.status == nil ? NSNull() : 0 as Any }, "shifts": shifted.map { _ in 120 }, "clocks": shifted.map { _ in NSNull() },
            "details": [Any](),
        ]
    }

    static func bytes(_ file: [String: Any]) throws -> Data {
        return try JSONSerialization.data(withJSONObject: file)
    }

    static func read(_ file: [String: Any]) throws -> DayFile {
        let day = try XCTUnwrap((file["day"] as? String).flatMap { LiveDay($0) })
        return try XCTUnwrap(DayFile.decode(try bytes(file), of: day), "the day's file does not read")
    }
}

/// A day's own file (Files/DayFile.swift): the pipeline's rule for what a school did, held to the pipeline's own
/// answers, and what is not read as one.
final class DayFileTests: XCTestCase {
    private func code(_ did: DayFile.Did?) -> Int? {
        guard case .status(let status)? = did else {
            return nil
        }
        return status.rawValue
    }

    /// Every entry of the pipeline's golden file: each of the 22 made-up days named after what it is for, and
    /// 120 drawn ones.
    func testWhatEachSchoolDidIsThePipelinesOwnAnswer() throws {
        let entries = try XCTUnwrap(SiteFixture.json("live/golden/day_statuses.json").items)
        XCTAssertGreaterThan(entries.count, 130)
        var told: [Int?: Int] = [:]
        for entry in entries {
            let name = try XCTUnwrap(entry.fields?["name"]?.text)
            let file = try XCTUnwrap(DayFile(entry.fields?["file"]), name)
            let says = try XCTUnwrap(entry.fields?["says"]?.fields, name)
            XCTAssertFalse(says.isEmpty, name)
            for school in 0..<file.directory.schools {
                guard let expected = says[String(school)] else {
                    XCTAssertNil(file.did(school), name)
                    continue
                }
                let status = expected.numeric.map { Int($0) }
                XCTAssertNotNil(file.did(school), name)
                XCTAssertEqual(code(file.did(school)), status, "\(name), school \(school)")
                if status == nil {
                    XCTAssertEqual(file.did(school), DayFile.Did.taken, name)
                }
                told[status, default: 0] += 1
            }
        }
        // Every answer there is, many times over.
        for status in [0, 1, 2, 3, nil] {
            XCTAssertGreaterThan(told[status] ?? 0, 20, "\(String(describing: status))")
        }
    }

    func testThePartsOfTheFile() throws {
        let file = try MadeDay.read(MadeDay.file("2027-01-12", made: "2027-01-12T21:35:00Z", [1: [(-300, 0)], 4: [(340, 1)]], isFinal: true))
        XCTAssertEqual(file.day, LiveDay("2027-01-12"))
        XCTAssertEqual(file.generatedAtMs, parseInstant("2027-01-12T21:35:00Z"))
        XCTAssertEqual(file.directory, DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2))
        XCTAssertTrue(file.isFinal)
        XCTAssertFalse(file.isEmptied)
        XCTAssertEqual(file.did(1), .status(.closed))
        XCTAssertEqual(file.did(4), .status(.delayed))
        for school in [-1, 0, 2, 3, 5, 6] {
            XCTAssertNil(file.did(school))
        }
        var emptied = MadeDay.file("2027-01-12", made: "2027-01-12T21:35:00Z")
        emptied["content_sha256"] = NSNull()
        XCTAssertTrue(try MadeDay.read(emptied).isEmptied)
        // A file from before there were details.
        emptied["details"] = nil
        XCTAssertNoThrow(try MadeDay.read(emptied))
    }

    /// One thing wrong with a file and it is not read at all.
    func testWhatIsNotADaysFile() throws {
        let day = try XCTUnwrap(LiveDay("2027-01-12"))
        let good = MadeDay.file("2027-01-12", made: "2027-01-12T21:35:00Z", [1: [(340, 0), (560, nil)], 4: [(340, 1)]])
        XCTAssertNotNil(DayFile.decode(try MadeDay.bytes(good), of: day))
        XCTAssertNil(DayFile.decode(try MadeDay.bytes(good), of: try XCTUnwrap(LiveDay("2027-01-13"))), "another day's")
        XCTAssertNil(DayFile.decode(Data("<html>".utf8), of: day))
        XCTAssertNil(DayFile.decode(try MadeDay.bytes(good).dropLast(9), of: day), "half of it")
        XCTAssertNil(DayFile.decode(try MadeDay.bytes(good) + Data(repeating: 0x20, count: DayFile.bytesMost), of: day), "too large")
        let wrong: [(String, Any?)] = [
            ("schema_version", 2), ("day", "2027-02-30"), ("day", nil), ("generated_at", "yesterday"), ("directory", nil), ("content_sha256", nil),
            ("content_sha256", "5"), ("content_sha256", NSNull()), ("final", 1), ("final", nil), ("gaps", [1]), ("gaps", [1, 4]), ("gaps", [1, -1]),
            ("counts", [3]), ("counts", [2, 2]), ("counts", [3, 0]), ("minutes", [340, 560]), ("minutes", [560, 340, 340]),
            ("minutes", [340, 2_880, 340]), ("minutes", [-10_081, 560, 340]), ("minutes", [340, 560.5, 340]), ("statuses", [0, NSNull(), 4]), ("statuses", [NSNull(), 0, 1]),
            ("statuses", [0, NSNull()]), ("statuses", [0, "1", 1]), ("reasons", [0, NSNull()]), ("shifts", [Any]()), ("clocks", [NSNull(), NSNull()]),
        ]
        for (key, value) in wrong {
            var file = good
            file[key] = value
            XCTAssertNil(DayFile.decode(try MadeDay.bytes(file), of: day), "\(key): \(value ?? "none")")
        }
    }

    /// The address of a day's file is made of a real day and of nothing else.
    func testTheAddress() throws {
        let day = try XCTUnwrap(LiveDay("2027-01-12"))
        XCTAssertEqual(LiveAddress(.day(day), at: .first)?.address.absoluteString, LiveRoot.first.text + "live/days/2027-01-12.json")
        XCTAssertEqual(LiveAddress(.day(day), at: .second)?.address.absoluteString, LiveRoot.second.text + "live/days/2027-01-12.json")
        XCTAssertNotNil(LiveDay("2028-02-29"))
        for text in ["", "2027-02-29", "2027-1-12", "2027-13-01", "2027-01-32", "2027-01-12/..", "../2027-01-12", "2027-01-12.json", " 2027-01-12", "２027-01-12"] {
            XCTAssertNil(LiveDay(text), text)
        }
    }
}
