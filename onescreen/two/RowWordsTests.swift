import XCTest
@testable import SnowlightCore

/// The row over the tab bar, as the tour's word files have it (`Tour.rowLines`): the page's own model of the school the
/// launch has, told by the made-up storm's files, and "Pick your school" with none. Each picture has it right before the
/// map's label, and the two whose map a finger has moved at their end.
final class RowWordsTests: XCTestCase {
    /// By what `-tour.lights` puts on the map.
    private static let closed = ["light-map-lights.txt", "light-map-chance.txt", "light-map-saved.txt", "light-map-now-saved.txt"]
    private static let quiet = ["light-map-quiet.txt"]
    private static let nobody = ["light-map.txt", "light-map-offline.txt", "light-map-updated.txt", "light-map-unreached.txt"]

    // STAND-IN for `schoolRow` (Screens/SchoolRow.swift), by the table of PLAN 2.4, for the leads these launches have.
    // With the real one here this function goes, and `row(of:)` below reads shownTexts(in: schoolRow(model, kept: kept, offline: nil)).
    private func standIn(_ model: MySchoolModel, kept: PickRow?) throws -> [String] {
        let name = try XCTUnwrap(model.header?.name)
        switch model.lead {
        case .posted(let said):
            return [name, said.fact ?? said.posted ?? said.day, CardLines.short(said.status)].map { $0.drawnString }
        case .nothing(let said):
            return [name, CardLines.nothing(said.line, off: said.off)].map { $0.drawnString }
        case .held:
            return [name, try XCTUnwrap(kept?.place)].map { $0.drawnString }
        default:
            XCTFail("\(model.lead)")
            return []
        }
    }

    private func row(of model: MySchoolModel, kept: PickRow? = nil) throws -> [String] {
        return try standIn(model, kept: kept)
    }

    private func hold(_ files: [String], end with: [String], line: UInt = #line) throws {
        for file in files {
            let words = String(decoding: try FixtureFile.data("tour-words/" + file), as: UTF8.self).split(separator: "\n").map { String($0) }
            XCTAssertEqual(Array(words.suffix(with.count)), with, file, line: line)
        }
    }

    func testTheRowOverTheTabBar() throws {
        let label = SiteWords.mapLabel.drawnString
        let storm = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let calm = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-quiet.json")))
        let home = try XCTUnwrap(SchoolRecord.made(in: try FixtureFile.data("tour/tour-map-shard.json"), at: [0]).first)
        let closed = try row(of: storm.forCard.told(of: home.record).model, kept: home.row)
        let quiet = try row(of: calm.forCard.told(of: home.record).model, kept: home.row)
        XCTAssertEqual(closed, ["Synthetic Middle School B", "Tuesday, January 12", "Closed"])
        // The quiet file is of a directory of one school and the record of the storm's 430: the day can't be said, so its town.
        XCTAssertEqual(quiet, ["Synthetic Middle School B", "Sampleton, MI"])
        try hold(Self.closed, end: closed + [label])
        try hold(Self.quiet, end: quiet + [label])
        try hold(Self.nobody, end: [AppWords.pickYourSchool.drawnString, label])
    }

    func testTheRowUnderAMovedMap() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed-next.json"), viewerZone: nil))
        XCTAssertEqual(try row(of: mySchoolModel(input)), ["Synthetic Middle School B", "Posted 5:42\u{00A0}AM", "Closed"])
    }
}
