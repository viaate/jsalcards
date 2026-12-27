import XCTest
@testable import SnowlightCore

/// What floats over the map lands where the approved draft-3 map draws it on the iPhone 17 Pro
/// (402 by 874, the safe area from 62 to 791): design/app/premium/d3t/map-full-light.html, each
/// place with its line.
final class MapBandsTests: XCTestCase {
    private func at(_ band: MapBand) -> Double {
        return MapBands.length(band)
    }

    func testEveryPlaceIsTheDrawings() {
        let pill = MapBands.pillTop(safeTop: 62)
        XCTAssertEqual(pill, 58) // :11 .dayline { top: 58px; }
        XCTAssertEqual(pill + at(.pillHeight), 94) // :11 height: 36px
        let first = pill + at(.buttonsBelowPill)
        XCTAssertEqual(first, 110) // :31 .mbtn style="top:110px"
        XCTAssertEqual(first + at(.button) + at(.buttonGap), 164) // :32 top:164px
        XCTAssertEqual(MapBands.arrowTop(under: first), 164)
        let keyBottom = 791 - at(.keyAboveBar)
        XCTAssertEqual(keyBottom - at(.keyHeight), 722) // :18 .legend { top: 722px; }
        // Over My School's panel let down to its row, in the picture of the one screen.
        XCTAssertEqual(697 - at(.keyAbovePanel), 670)
        XCTAssertEqual(697 - at(.creditAbovePanel), 676)
        // A screen with no bar at its top (the closed Duo) keeps the pill off the edge.
        XCTAssertEqual(MapBands.pillTop(safeTop: 0), 8)
        XCTAssertEqual(MapBands.pillTop(safeTop: 20), 28, "clear of the dots of an iPad's window")
        XCTAssertEqual(MapBands.pillTop(safeTop: 47), 43, "the smallest top of a phone with a notch")
    }

    func testEveryLengthIsTheDrawings() {
        let written: [(MapBand, Double)] = [
            (.topFade, 100), // :8 .mapfade { height: 100px; }
            (.bottomFade, 190), // :9 .mapfade2 { height: 190px; }
            (.pillCorner, 18), // :11 border-radius: 18px
            (.pillLeading, 14), // :11 padding: 0 15px 0 14px
            (.pillTrailing, 15), // :11
            (.pillGap, 9), // :11 gap: 9px
            (.liveDot, 8), // :13 .live { width: 8px; }
            (.liveRing, 18), // :15 .live s { width: 18px; }
            (.liveRingLine, 1.5), // :15 border: 1.5px
            (.buttonGlyph, 21), // :17 .mbtn i { width: 21px; }
            (.edge, 16), // :16 .mbtn { right: 16px; }
            (.keyCorner, 18), // :18 border-radius: 18px
            (.keySide, 14), // :18 padding: 0 14px
            (.keyGap, 12), // :18 gap: 12px
            (.keyItemGap, 5), // :19 .legend .k { gap: 5px; }
            (.mark, 9), // :20 .legend .k i { width: 9px; }
        ]
        for (band, length) in written {
            XCTAssertEqual(MapBands.length(band), length, "\(band)")
        }
        XCTAssertEqual(MapBands.quiet, 0.7) // :20 opacity: .7
        XCTAssertEqual(MapBands.liveRing, 0.45) // :15 opacity: .45
        XCTAssertEqual(MapBands.bottomFadeDark * 0.7, 0.55, accuracy: 1e-9) // :10 rgba(0,0,0,.55)
        for band in MapBand.allCases {
            XCTAssertGreaterThan(MapBands.length(band), 0, "\(band)")
        }
    }
}
