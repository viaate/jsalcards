import Foundation
import XCTest
@testable import SnowlightCore

/// The site's search (web/src/search/), for every case of search.json: the app reads the made-up
/// index the site's own builder wrote, gives back every record of it, answers every text as the
/// site's engine does (which records, in which order, how they matched and where), draws the
/// rows' words as the site's list does, and refuses each broken file the site's reader refuses.
final class SearchTests: XCTestCase {
    private static func cases(_ kind: String) throws -> [[GoldenValue]] {
        return try GoldenFile.family("search").cases.compactMap { kindOf($0) }.filter { $0.kind == kind }.map { $0.entries }
    }

    /// The made-up index's bytes, inflated.
    static func index() throws -> Data {
        let entries = try XCTUnwrap(try cases("index").first, "search.json holds no index.")
        return try XCTUnwrap(entries[1].text.flatMap { Data(base64Encoded: $0) }, "the index is not base64.")
    }

    static func engine() throws -> SearchEngine {
        return try XCTUnwrap(SearchEngine(index: try index()), "the app does not read the site's index.")
    }

    private func golden(_ ranges: [Range<Int>]) -> GoldenValue {
        return .array(ranges.map { .array([.number(Double($0.lowerBound)), .number(Double($0.upperBound))]) })
    }

    private func golden(_ hits: [SearchHit]) -> GoldenValue {
        return .array(hits.map { hit in
            .array([
                .string(hit.record.id),
                .number(Double(hit.record.kind.rawValue)),
                .number(Double(hit.match.rawValue)),
                golden(hit.highlight),
                hit.record.shown == nil ? .null : golden(hit.shownHighlight),
            ])
        })
    }

    func testEveryRecordReadsAsTheSiteReadsIt() throws {
        let index = try SearchTests.engine().index
        let cases = try SearchTests.cases("record")
        XCTAssertEqual(index.recordCount, cases.count)
        let differences = Differences()
        for (file, entries) in cases.enumerated() {
            differences.compared()
            guard let record = index.record(file) else {
                differences.note("record \(file): the app reads none")
                continue
            }
            let mine: [GoldenValue] = [
                .string("record"), .number(Double(file)), .string(record.id), .number(Double(record.kind.rawValue)), .string(record.name),
                SnowlightCoreTests.golden(record.shown), .string(record.sub), .string(record.state), .number(record.latitude), .number(record.longitude),
            ]
            if mine != entries {
                differences.note("record \(file): the site \(entries), the app \(mine)")
            }
        }
        differences.report("search: records")
    }

    func testEveryTextAsTheSiteAnswersIt() throws {
        let engine = try SearchTests.engine()
        let differences = Differences()
        for entries in try SearchTests.cases("search") {
            differences.compared()
            guard entries.count == 8, let text = entries[1].text, let limit = entries[2].numeric else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            var near: NearView?
            if let place = entries[3].entries?.compactMap({ $0.numeric }), place.count == 3 {
                near = NearView(latitude: place[0], longitude: place[1], kilometres: place[2])
            }
            // Twice: what the engine keeps from one question changes no answer.
            for _ in 0..<2 {
                let found = engine.search(text, limit: Int(limit), near: near)
                let mine = [golden(found.schools), golden(found.cities), golden(found.zips), .array(found.order.map { .number(Double($0.rawValue)) })]
                if mine != Array(entries[4...]) {
                    differences.note("\"\(text)\": the site \(entries[4...]), the app \(mine)")
                }
            }
        }
        differences.report("search: answers")
        XCTAssertGreaterThan(differences.checked, 130)
    }

    func testRowsReadAsTheSitesListDoes() throws {
        let engine = try SearchTests.engine()
        let differences = Differences()
        for entries in try SearchTests.cases("rows") {
            guard entries.count == 3, let text = entries[1].text, let rows = entries[2].entries else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            let hits = engine.search(text, limit: 16).schools
            for row in rows {
                differences.compared()
                guard let want = row.entries, let hit = hits.first(where: { $0.record.id == want[0].text }) else {
                    differences.note("\"\(text)\": the app finds no \(row)")
                    continue
                }
                let mine: [GoldenValue] = [
                    .string(hit.record.id),
                    .array(PickLines.name(hit).map { .array([.string($0.text.drawnString), .bool($0.strong)]) }),
                    .string(PickLines.place(hit.record)?.drawnString ?? ""),
                ]
                // The site's page draws a run of spaces as one; the app's text holds one.
                let runs = want[1].entries?.map { run -> GoldenValue in
                    guard let parts = run.entries, let text = parts[0].text else {
                        return run
                    }
                    return .array([.string(text.replacingOccurrences(of: "  ", with: " ")), parts[1]])
                }
                if mine != [want[0], .array(runs ?? []), want[2]] {
                    differences.note("\"\(text)\": the site \(want), the app \(mine)")
                }
            }
        }
        differences.report("search: rows")
    }

    func testAFileOutOfFormIsRefused() throws {
        let good = try SearchTests.index()
        let cases = try SearchTests.cases("refused")
        XCTAssertGreaterThan(cases.count, 10)
        for entries in cases {
            var bytes = [UInt8](good)
            for change in entries[2].entries ?? [] {
                let pair = change.entries?.compactMap { $0.numeric } ?? []
                XCTAssertEqual(pair.count, 2)
                bytes[Int(pair[0])] = UInt8(pair[1])
            }
            if let kept = entries[3].numeric {
                bytes = Array(bytes.prefix(Int(kept)))
            }
            XCTAssertNil(SearchEngine(index: Data(bytes)), "the app takes an index with \(entries[1])")
        }
    }

    /// No byte of the file, changed or cut away, stops the app: it reads the file or refuses it,
    /// and what it reads answers.
    func testABrokenFileNeverStopsTheApp() throws {
        let good = [UInt8](try SearchTests.index())
        var read = 0
        var refused = 0
        for at in stride(from: 0, to: good.count, by: 3) {
            var bytes = good
            bytes[at] = bytes[at] ^ (at % 2 == 0 ? 0xFF : 0x01)
            if let engine = SearchEngine(index: Data(bytes)) {
                read += 1
                _ = engine.search("wrenwood high", limit: 16)
                _ = engine.search("st ann 00001", limit: 50)
                for file in stride(from: 0, to: engine.index.recordCount, by: 7) {
                    _ = engine.index.record(file)
                }
            } else {
                refused += 1
            }
        }
        for length in stride(from: 0, to: good.count, by: 101) where SearchEngine(index: Data(good.prefix(length))) != nil {
            XCTFail("the app takes the first \(length) bytes of the file")
        }
        XCTAssertGreaterThan(read, 0)
        XCTAssertGreaterThan(refused, 0)
    }

    func testTheGzipHeaderAndTrailerComeOff() throws {
        let body: [UInt8] = [1, 2, 3, 4, 5]
        let trailer: [UInt8] = [9, 9, 9, 9, 5, 0, 0, 0]
        let plain: [UInt8] = [0x1F, 0x8B, 8, 0, 0, 0, 0, 0, 2, 3]
        XCTAssertEqual(gzipBody(Data(plain + body + trailer)), Data(body))
        // A slice whose first place is not 0.
        XCTAssertEqual(gzipBody(Data([7] + plain + body + trailer).dropFirst()), Data(body))
        // Every optional part: an extra field of 2 bytes, a name, a comment and a header checksum.
        let all: [UInt8] = [0x1F, 0x8B, 8, 0x1E, 0, 0, 0, 0, 2, 3, 2, 0, 7, 7, 0x61, 0, 0x62, 0x63, 0, 8, 8]
        XCTAssertEqual(gzipBody(Data(all + body + trailer)), Data(body))
        XCTAssertTrue(isGzip(Data(plain)))
        XCTAssertFalse(isGzip(Data([0x1F])))
        XCTAssertFalse(isGzip(try SearchTests.index()))
        for wrong: [UInt8] in [
            [],
            plain,
            plain + trailer,
            [0x1F, 0x8C] + plain.dropFirst(2) + body + trailer,
            [0x1F, 0x8B, 7] + plain.dropFirst(3) + body + trailer,
            [0x1F, 0x8B, 8, 0x20] + plain.dropFirst(4) + body + trailer,
            [0x1F, 0x8B, 8, 0x04, 0, 0, 0, 0, 2, 3, 0xFF, 0xFF] + body + trailer,
            [0x1F, 0x8B, 8, 0x08, 0, 0, 0, 0, 2, 3, 0x61, 0x61, 0x61] + trailer,
        ] {
            XCTAssertNil(gzipBody(Data(wrong)), "taken: \(wrong)")
        }
    }
}
