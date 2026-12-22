import XCTest
@testable import SnowlightCore

/// Where the Map tab's sheet of saved schools stands (State/MapSheetPlace.swift).
final class MapSheetPlaceTests: XCTestCase {
    /// `buttons` is the foot of the round buttons, 152 under the pill's top.
    private func place(_ shape: PanelShape = .bottomBar, width: Double = 402, height: Double = 874, bottom: Double = 83, trailing: Double = 0,
                       rows: Int = 2, scale: Double = 1, buttons: Double = 210) -> MapSheetPlace {
        return mapSheetPlace(shape: shape, windowWidth: width, windowHeight: height, bottom: bottom, trailing: trailing, rows: rows,
                             head: MapSheetPlace.head * scale, row: MapSheetPlace.row * scale, buttonsFoot: buttons)
    }

    func testTheDrawnPlaces() {
        let phone = place()
        XCTAssertEqual(phone.heights.tops, [586, 719], "as map-light.html draws it, and with the title alone")
        XCTAssertEqual(phone.mapFoot, 586)
        XCTAssertEqual(phone.width, 402)
        XCTAssertEqual(phone.margin, 20)
        XCTAssertEqual(phone.foot, 83)
        // The closed Duo, 457 x 678 with 84 at the side, in both layouts: its drawing has it at 474.
        let beside = place(.outsideBeside, width: 457, height: 678, bottom: 21, trailing: 84, buttons: 180)
        XCTAssertEqual(beside.heights.tops, [473, 585])
        XCTAssertEqual(beside.width, 373)
        XCTAssertEqual(beside.margin, 16)
        let under = place(.outsideUnder, width: 457, height: 678, bottom: 21, trailing: 84, buttons: 180)
        XCTAssertEqual(under.heights, beside.heights)
        XCTAssertEqual(under.width, 457)
        XCTAssertEqual([phone.trailing, beside.trailing, under.trailing], [20, 16, 100], "the rows never run under the side controls")
    }

    /// Three answers with no tap: a third row in view, and no more than three.
    func testAThirdSchoolIsInView() {
        XCTAssertEqual(place(rows: 3).heights.highest, 524)
        XCTAssertEqual(place(rows: 5).heights.highest, 524)
        XCTAssertEqual(place(rows: 5).heights.lowest, 719)
        let small = place(width: 375, height: 667, bottom: 49, rows: 5, buttons: 168)
        XCTAssertEqual(small.heights.tops, [351, 546])
        XCTAssertGreaterThan(small.heights.highest - 168, 150, "map and key over it on a small phone")
    }

    /// The largest text: under the buttons and the key, whatever the rows ask for, and never off the window.
    func testTheLargestText() {
        for (width, height, bottom, buttons) in [(402.0, 874.0, 83.0, 220.0), (375, 667, 49, 180), (457, 678, 21, 190)] {
            for scale in [1.4, 2.2, 3.1] {
                let shown = place(width: width, height: height, bottom: bottom, rows: 5, scale: scale, buttons: buttons)
                XCTAssertGreaterThanOrEqual(shown.heights.highest, buttons + 12 + 36 + 18, "\(height) \(scale)")
                XCTAssertLessThan(shown.heights.highest, height - bottom, "\(height) \(scale)")
                XCTAssertEqual(shown.mapFoot, shown.heights.highest)
                if shown.heights.moves {
                    XCTAssertGreaterThanOrEqual(shown.heights.lowest - shown.heights.highest, 60)
                }
            }
        }
    }
}
