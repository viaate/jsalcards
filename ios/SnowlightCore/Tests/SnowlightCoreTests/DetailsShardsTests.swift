import XCTest
@testable import SnowlightCore

/// The school details' index and shards (route step 7) are accepted or refused as the site does
/// it, a school's shard is found where the site finds it, and its record is the site's own, for
/// every case of the golden family details-shards.json; and S3's shown names, which the site
/// does not read here, are taken only where the column has an entry for every row.
final class DetailsShardsTests: XCTestCase {
    /// The family's cases of one kind, each with its entries.
    private func cases(_ kind: String, _ entries: Int, atLeast least: Int) throws -> [[GoldenValue]] {
        var found: [[GoldenValue]] = []
        for value in try GoldenFile.family("details-shards").cases {
            guard let read = kindOf(value) else {
                XCTFail("details-shards: a case this test cannot read: \(value)")
                continue
            }
            if read.kind == kind {
                XCTAssertEqual(read.entries.count, entries)
                found.append(read.entries)
            }
        }
        XCTAssertGreaterThanOrEqual(found.count, least)
        return found
    }

    private func base() throws -> JSONValue {
        return try XCTUnwrap(try cases("base", 2, atLeast: 1).first?[1].json)
    }

    /// A record as the site's own object (details.ts `SchoolRecord`), without S3's names.
    private func encoded(_ record: SchoolRecord?) -> GoldenValue {
        guard let one = record else {
            return .null
        }
        func stamp(_ value: DirectoryStamp) -> GoldenValue {
            return .object(["generated_on": .string(value.generatedOn), "schools": golden(value.schools), "districts": golden(value.districts)])
        }
        return .object([
            "id": .string(one.id),
            "index": golden(one.index),
            "name": .string(one.name),
            "private": .bool(one.isPrivate),
            "charter": .bool(one.charter),
            "virtual": .bool(one.virtual),
            "district": one.district.map { GoldenValue.object(["index": golden($0.index), "id": .string($0.id), "name": .string($0.name)]) } ?? .null,
            "street": golden(one.street),
            "city": golden(one.city),
            "state": .string(one.state),
            "zip": golden(one.zip),
            "county": golden(one.county),
            "grades": one.grades.map { GoldenValue.object(["low": .string($0.low), "high": .string($0.high)]) } ?? .null,
            "enrollment": one.enrollment.map { GoldenValue.number($0) } ?? .null,
            "phone": golden(one.phone),
            "nearby": .array(one.nearby.map { near in
                GoldenValue.object([
                    "index": golden(near.index), "id": .string(near.id), "name": .string(near.name),
                    "metres": .number(near.metres), "lon": .number(near.lon), "lat": .number(near.lat),
                ])
            }),
            "directory": stamp(one.directory),
        ])
    }

    func testAnIndexIsTakenOrRefusedAsTheSiteDoes() throws {
        let differences = Differences()
        for one in try cases("index", 4, atLeast: 24) {
            differences.compared()
            if (parseShardIndex(one[2].json) != nil) != one[3].flag {
                differences.note("\(one[1]): the site accepts \(one[3])")
            }
        }
        differences.report("the details index")
    }

    func testAShardIsTakenOrRefusedAsTheSiteDoes() throws {
        let shard = try base()
        let differences = Differences()
        for one in try cases("shard", 4, atLeast: 50) {
            differences.compared()
            let file = try XCTUnwrap(withChanges(shard, one[2]), "\(one[1])")
            if (parseShard(file) != nil) != one[3].flag {
                differences.note("\(one[1]): the site accepts \(one[3])")
            }
        }
        differences.report("the details shards")
    }

    func testASchoolsShardIsTheOneTheSiteReads() throws {
        let differences = Differences()
        for one in try cases("shardOf", 4, atLeast: 50) {
            differences.compared()
            let firsts = (one[1].entries ?? []).compactMap { $0.text }
            if golden(shardOf(firsts, one[2].text ?? "")) != one[3] {
                differences.note("\(one[1]) \(one[2]): the site says \(one[3])")
            }
        }
        for one in try cases("compare", 4, atLeast: 9) {
            differences.compared()
            if golden(compareSchoolIds(one[1].text ?? "", one[2].text ?? "")) != one[3] {
                differences.note("\(one[1]) and \(one[2]): the site says \(one[3])")
            }
        }
        differences.report("the order of the ids")
    }

    func testARecordIsTheSitesOwn() throws {
        let shardFile = try base()
        let index = try XCTUnwrap(try cases("index", 4, atLeast: 1).first?[2].json)
        let differences = Differences()
        var found = 0
        for one in try cases("get", 5, atLeast: 12) {
            differences.compared()
            let id = try XCTUnwrap(one[1].text)
            func stamped(_ file: JSONValue, _ stamp: GoldenValue) throws -> JSONValue {
                guard stamp != .null else {
                    return file
                }
                return try XCTUnwrap(withChanges(file, .array([.array([.array([.string("directory")]), stamp])])))
            }
            let list = try XCTUnwrap(parseShardIndex(try stamped(index, one[2])))
            let shard = try XCTUnwrap(parseShard(try stamped(shardFile, one[3])))
            var record: SchoolRecord?
            if list.shard(of: id) != nil, sameStamp(list.directory, shard.directory) {
                record = shard.record(of: id)
            }
            if encoded(record) != one[4] {
                differences.note("\(id): the site says \(one[4])")
            }
            found += record == nil ? 0 : 1
        }
        differences.report("the records")
        XCTAssertGreaterThanOrEqual(found, 7)
    }

    func testShownNamesAreTakenOnlyWithAnEntryForEveryRow() throws {
        let file = try base()
        let shard = try XCTUnwrap(parseShard(file))
        let first = try XCTUnwrap(shard.record(of: "000000000001"))
        XCTAssertEqual(first.shown, "Synthetic Elementary School A")
        XCTAssertEqual(first.districtShown, "Synthetic District One")
        let last = try XCTUnwrap(shard.record(of: "0000000B"))
        XCTAssertEqual(last.shown, "Synthetic Private School F")
        XCTAssertNil(last.districtShown)

        /// The shard with `shown` as given.
        func with(_ shown: JSONValue?) throws -> DetailsShard {
            var fields = try XCTUnwrap(file.fields)
            fields["shown"] = shown
            return try XCTUnwrap(parseShard(.object(fields)))
        }
        let one = JSONValue.array([.string("A"), .null])
        for column in [nil, JSONValue.null, .array([]), .array([one]), .array(Array(repeating: one, count: 7)), .object([:])] {
            let read = try with(column)
            XCTAssertNil(read.record(of: "000000000001")?.shown)
            // The school itself still reads.
            XCTAssertEqual(read.record(of: "000000000001")?.index, 0)
        }
        // One entry that does not read is that school's alone.
        let bad: [JSONValue] = [.array([.string(" "), .null]), .array([.string("A")]), .array([.number(1), .null]), .array([.string("A"), .number(1)]), .string("A"), one]
        let read = try with(.array(bad))
        XCTAssertNil(read.record(of: "000000000001")?.shown)
        XCTAssertNil(read.record(of: "0000000A")?.shown)
        XCTAssertEqual(read.record(of: "0000000B")?.shown, "A")
    }
}
