import Foundation
import XCTest
@testable import SnowlightCore

/// A copy as it is written on the phone (State/KeptFile.swift): what comes back is what was kept, and
/// anything else is no copy at all.
final class KeptFileTests: XCTestCase {
    private func school(_ id: String) throws -> HomeSchool {
        return try XCTUnwrap(HomeSchool.from(Data(id.utf8)))
    }

    private func copy(_ item: KeptItem = .live(.closings), tag: String? = "W/\"0123-ab\"", body: String = "{\"a\":1}\nb\n") -> KeptCopy {
        return KeptCopy(item: item, held: 1_800_000_000_000, made: 1_799_999_999_000, tag: tag.flatMap { KeptTag(Data($0.utf8), from: .second) }, body: Data(body.utf8))
    }

    func testACopyComesBackAsItWasKept() throws {
        let items: [KeptItem] = [.live(.closings), .live(.predictions), .live(.season), .record(try school("000000000002"))]
        for item in items {
            for one in [copy(item), copy(item, tag: nil), copy(item, body: "")] {
                let back = try XCTUnwrap(KeptCopy.open(one.sealed(), as: item))
                XCTAssertEqual(back, one)
                XCTAssertEqual(back.tag?.root, one.tag == nil ? nil : .second)
            }
        }
        let shard = KeptCopy(item: items[3], held: 5, made: nil, tag: nil, body: Data("x".utf8))
        XCTAssertEqual(KeptCopy.open(shard.sealed(), as: items[3]), shard)
    }

    /// Cut short anywhere, with any one byte turned, with anything after it, or kept as another file's:
    /// none of them is a copy.
    func testACopyThatIsNotWholeIsNone() throws {
        let whole = copy().sealed()
        for length in 0..<whole.count {
            XCTAssertNil(KeptCopy.open(whole.prefix(length), as: .live(.closings)), "cut at \(length)")
        }
        for at in 0..<whole.count {
            for bit: UInt8 in [0x01, 0x80] {
                var turned = whole
                turned[at] ^= bit
                XCTAssertNil(KeptCopy.open(turned, as: .live(.closings)), "byte \(at)")
            }
        }
        XCTAssertNil(KeptCopy.open(whole + Data([0x20]), as: .live(.closings)))
        XCTAssertNil(KeptCopy.open(whole, as: .live(.season)))
        XCTAssertNil(KeptCopy.open(Data(), as: .live(.closings)))
        XCTAssertNil(KeptCopy.open(Data(repeating: 0x41, count: 9_000), as: .live(.closings)))
        // A slice of a larger body of bytes, as Data hands one: the same copy.
        XCTAssertEqual(KeptCopy.open((Data([1, 2, 3]) + whole).suffix(from: 3), as: .live(.closings)), copy())
    }

    /// A tag is a host's own text: nothing that could begin another header, and nothing long.
    func testWhatATagMayBe() {
        for good in ["\"a\"", "W/\"65a-11a\"", "x"] {
            XCTAssertNotNil(KeptTag(Data(good.utf8), from: .first), good)
        }
        for bad in ["", "a b", "\"a\"\r\nCookie: b", "\"\u{e9}\"", String(repeating: "a", count: 257), "a\u{7f}"] {
            XCTAssertNil(KeptTag(Data(bad.utf8), from: .first), bad)
        }
    }

    /// Each copy has a name of its own in the one folder, made of nothing but which file it is, and a file
    /// of the folder is a copy only by that very name.
    func testTheNamesOfTheCopies() throws {
        let support = URL(fileURLWithPath: "Support", isDirectory: true)
        let folder = KeptItem.folder(in: support)
        XCTAssertEqual(folder.lastPathComponent, "Kept")
        let items: [KeptItem] = [.live(.closings), .live(.predictions), .live(.season), .record(try school("000000000002")), .record(try school("A0000001"))]
        let files = items.map { $0.file(in: folder) }
        XCTAssertEqual(files.map { $0.lastPathComponent }, ["closings", "predictions", "season", "record-000000000002", "record-A0000001"])
        XCTAssertEqual(files.map { KeptItem(file: $0) }, items)
        XCTAssertTrue(files.allSatisfy { $0.deletingLastPathComponent().lastPathComponent == "Kept" })
        for other in ["record-", "record-1", "record-a0000001", "closings.json", ".DS_Store", "schools", "Closings", "record-000000000002.x", ".dat.nosync1f4.Xk29bT"] {
            XCTAssertNil(KeptItem(file: folder.appendingPathComponent(other)), other)
        }
    }

    /// The bytes of a copy are read by the reader each file has, and by no other.
    func testWhatACopyBrings() throws {
        let fixtures = RunFiles()
        let id = try school("000000000002")
        let shard = KeptCopy(item: .record(id), held: 5, made: nil, tag: nil, body: fixtures.shard())
        guard case .record(let record)? = shard.decode()?.what else {
            return XCTFail("a record")
        }
        XCTAssertEqual(record.id, "000000000002")
        XCTAssertEqual(record.index, 1)
        XCTAssertNil(KeptCopy(item: .record(try school("000000000005")), held: 5, made: nil, tag: nil, body: fixtures.shard()).decode())
        XCTAssertNil(KeptCopy(item: .record(id), held: 5, made: nil, tag: nil, body: fixtures.bytes(try fixtures.tour("tour-closed", "closings"))).decode())
        for (file, name) in [(LiveFile.closings, "closings"), (LiveFile.predictions, "predictions"), (LiveFile.season, "season")] {
            let body = fixtures.bytes(try fixtures.tour(name == "predictions" ? "tour-chance" : "tour-closed", name))
            for other in LiveFile.allCases {
                let brought = KeptCopy(item: .live(other), held: 5, made: 4, tag: nil, body: body).decode()
                XCTAssertEqual(brought != nil, other == file, "\(name) as \(other)")
            }
        }
    }
}
