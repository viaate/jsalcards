import XCTest
@testable import SnowlightCore

/// Where the Map tab's sheet of saved schools stands (State/MapSheetPlace.swift).
final class MapSheetPlaceTests: XCTestCase {
    /// The phones the app runs on, held upright, each with its tab bar's inset, or the closed Duo's own and its
    /// side controls'; and the top of its safe area.
    struct Phone {
        let shape: PanelShape
        let width: Double
        let height: Double
        let top: Double
        let bottom: Double
        var trailing: Double = 0
        /// How many rows are in view at the least.
        var least = 3

        /// The foot of the round buttons, 206 under the pill's top.
        var buttons: Double {
            return MapBands.pillTop(safeTop: top) + 206
        }
    }

    static let phones: [Phone] = [
        Phone(shape: .bottomBar, width: 375, height: 667, top: 20, bottom: 49),
        // The smallest, if its tab bar takes as much as the others'.
        Phone(shape: .bottomBar, width: 375, height: 667, top: 20, bottom: 83, least: 2),
        Phone(shape: .bottomBar, width: 375, height: 812, top: 50, bottom: 83),
        Phone(shape: .bottomBar, width: 390, height: 844, top: 47, bottom: 83),
        Phone(shape: .bottomBar, width: 393, height: 852, top: 59, bottom: 83),
        Phone(shape: .bottomBar, width: 402, height: 874, top: 62, bottom: 83),
        Phone(shape: .bottomBar, width: 420, height: 912, top: 68, bottom: 83),
        Phone(shape: .bottomBar, width: 430, height: 932, top: 59, bottom: 83),
        Phone(shape: .bottomBar, width: 440, height: 956, top: 62, bottom: 83),
        Phone(shape: .outsideBeside, width: 457, height: 678, top: 0, bottom: 21, trailing: 84),
        Phone(shape: .outsideUnder, width: 457, height: 678, top: 0, bottom: 21, trailing: 84),
        Phone(shape: .outsideBeside, width: 466, height: 678, top: 0, bottom: 34, trailing: 84),
        Phone(shape: .outsideUnder, width: 466, height: 678, top: 0, bottom: 34, trailing: 84),
    ]

    private func place(on phone: Phone, head: Double = MapSheetPlace.head, rows: [Double], low: Double? = nil) -> MapSheetPlace {
        return mapSheetPlace(shape: phone.shape, windowWidth: phone.width, windowHeight: phone.height, bottom: phone.bottom,
                             trailing: phone.trailing, head: head, rows: rows, buttonsFoot: phone.buttons, low: low)
    }

    /// My School's list, let down to its one row and not to its title.
    private func placeOverRow(on phone: Phone, schools: Int) -> MapSheetPlace {
        let low = PanelHeights.lowered(row: PanelRow.height(box: 0), windowHeight: phone.height, bottomInset: phone.bottom)
        return place(on: phone, rows: rows(schools), low: low)
    }

    /// The rows of so many saved schools: "Add a school" too, until there are five.
    private func rows(_ schools: Int, high: Double = MapSheetPlace.row) -> [Double] {
        return Array(repeating: high, count: schools < 5 ? schools + 1 : 5)
    }

    /// How many rows are in view, each of them whole; nil where one is cut, or lies under the tab bar.
    private func wholeRows(_ rows: [Double], in place: MapSheetPlace, on phone: Phone, head: Double = MapSheetPlace.head) -> Int? {
        let end = phone.height - place.cover
        var y = place.heights.highest + head
        var seen = 0
        for row in rows {
            if y + row <= end + 0.001 {
                seen += 1
            } else if y < end - 0.001 {
                return nil
            }
            y += row
        }
        return seen
    }

    func testTheUsualPhone() {
        let phone = MapSheetPlaceTests.phones[5]
        let three = place(on: phone, rows: rows(3))
        XCTAssertEqual(three.heights.tops, [461, 709], "three schools and Add a school, and the title alone")
        XCTAssertEqual(three.mapFoot, 461)
        XCTAssertEqual(three.width, 402)
        XCTAssertEqual(three.margin, 20)
        XCTAssertEqual(three.cover, 98, "the tab bar's 83 and the drawing's 15 over it")
        XCTAssertEqual(place(on: phone, rows: rows(2)).heights.tops, [523, 709])
        XCTAssertEqual(place(on: phone, rows: rows(5)).heights.tops, [461, 709], "four of five, and the fifth is scrolled to")
        let overRow = placeOverRow(on: phone, schools: 3)
        XCTAssertEqual(overRow.heights.tops, [461, 697], "the same list, let down to My School's one row")
        XCTAssertEqual([overRow.mapFoot, overRow.cover], [461, 98])
        XCTAssertEqual(placeOverRow(on: phone, schools: 2).heights.tops, [523, 697])
    }

    func testTheClosedDuo() {
        let beside = place(on: MapSheetPlaceTests.phones[9], rows: rows(2))
        XCTAssertEqual(beside.heights.tops, [410, 596])
        XCTAssertEqual(beside.width, 373)
        XCTAssertEqual(beside.margin, 16)
        XCTAssertEqual(beside.cover, 15, "its rows end over the window's own foot, as drawn")
        XCTAssertEqual(placeOverRow(on: MapSheetPlaceTests.phones[9], schools: 2).heights.tops, [410, 563])
        XCTAssertEqual(placeOverRow(on: MapSheetPlaceTests.phones[11], schools: 2).heights.tops, [410, 550])
        XCTAssertEqual(placeOverRow(on: MapSheetPlaceTests.phones[11], schools: 2).cover, beside.cover)
        let under = place(on: MapSheetPlaceTests.phones[10], rows: rows(2))
        XCTAssertEqual(under.heights, beside.heights)
        XCTAssertEqual(under.width, 457)
        let phone = place(on: MapSheetPlaceTests.phones[5], rows: rows(2))
        XCTAssertEqual([phone.trailing, beside.trailing, under.trailing], [20, 16, 100], "the rows never run under the side controls")
    }

    /// No row is ever cut or shows through the tab bar, and the map keeps its half: on every phone, for every
    /// number of saved schools. (Before this rule "Add a school" began right at the bar with two schools or three.)
    func testEveryRowIsWholeOrNotInView() {
        for phone in MapSheetPlaceTests.phones {
            for schools in 0...5 {
                let what = "\(phone.width) x \(phone.height), \(phone.shape), \(schools) saved"
                let all = rows(schools)
                let shown = place(on: phone, rows: all)
                guard let seen = wholeRows(all, in: shown, on: phone) else {
                    XCTFail(what + ": a row is cut, or under the tab bar")
                    continue
                }
                XCTAssertGreaterThanOrEqual(seen, min(all.count, phone.least), what)
                XCTAssertGreaterThanOrEqual(shown.heights.highest, phone.height / 2, what)
                XCTAssertGreaterThanOrEqual(shown.heights.highest - phone.buttons, 12 + 36 + 18, what + ": clear of the buttons and the key")
                XCTAssertGreaterThanOrEqual(shown.cover, phone.shape == .bottomBar ? phone.bottom + 15 : 15, what)
                if (schools == 2 && phone.least == 3) || (schools == 3 && (phone.height >= 844 || phone.shape != .bottomBar)) {
                    XCTAssertEqual(seen, all.count, what + ": all of it is in view, Add a school too")
                }
                XCTAssertEqual(shown.heights.lowest + MapSheetPlace.head, phone.height - shown.cover, what + ": let down, the title alone")
                XCTAssertTrue(shown.heights.moves, what)
                XCTAssertEqual(shown.mapFoot, shown.heights.highest, what)
            }
        }
        let small = MapSheetPlaceTests.phones[0]
        XCTAssertGreaterThan(place(on: small, rows: rows(5)).heights.highest - MapBands.pillTop(safeTop: small.top), 302,
                             "map and key over it on a small phone, as much as before the layers button took a part of the map's side")
    }

    /// Rows of the height their words need: a name on two lines, a day on two lines, a part of a point.
    func testRowsAsTallAsTheirWords() {
        for phone in MapSheetPlaceTests.phones {
            for all in [[62.0, 84.5, 62], [101.3, 62, 62, 62], [84.4, 84.4, 84.4, 84.4, 84.4], [62, 62, 118, 62]] {
                let shown = place(on: phone, head: 66.6, rows: all)
                let end = phone.height - shown.cover
                // What is in view, in the whole points the place counts in.
                var y = shown.heights.highest + 67
                var seen = 0
                for row in all where y < end {
                    y += row.rounded(.up)
                    seen += 1
                }
                XCTAssertEqual(y, end, "\(phone.height) \(all): the last row in view is whole")
                XCTAssertGreaterThanOrEqual(seen, 2, "\(phone.height) \(all)")
            }
        }
    }

    /// The largest text: as many whole rows as fit under the buttons and the key, and where not one does the
    /// sheet has all the room there is; never off the window.
    func testTheLargestText() {
        for phone in MapSheetPlaceTests.phones {
            for scale in [1.4, 2.2, 3.1] {
                let all = rows(5, high: MapSheetPlace.row * scale)
                let head = MapSheetPlace.head * scale
                let what = "\(phone.width) x \(phone.height) at \(scale)"
                let shown = place(on: phone, head: head, rows: all)
                let clear = phone.buttons + 12 + 36 + 18
                XCTAssertGreaterThanOrEqual(shown.heights.highest, clear, what)
                XCTAssertLessThan(shown.heights.highest, phone.height - phone.bottom, what)
                XCTAssertEqual(shown.mapFoot, shown.heights.highest, what)
                let room = phone.height - shown.cover - shown.heights.highest - head
                if shown.heights.highest > clear {
                    XCTAssertGreaterThanOrEqual(room, all[0], what + ": a whole row")
                    XCTAssertEqual((room / all[0]).rounded(), room / all[0], accuracy: 0.02, what + ": and no part of one")
                }
                if shown.heights.moves {
                    XCTAssertGreaterThanOrEqual(shown.heights.lowest - shown.heights.highest, 60, what)
                }
            }
        }
    }
}
