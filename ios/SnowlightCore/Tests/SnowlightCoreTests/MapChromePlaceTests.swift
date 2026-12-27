import XCTest
@testable import SnowlightCore

/// What stands on My School's map once its panel is let down (State/MapChromePlace.swift), against the picture of the
/// one screen, and on every window the app runs in.
final class MapChromePlaceTests: XCTestCase {
    private typealias Phone = MapSheetPlaceTests.Phone

    private func place(on phone: Phone, pill: Double = 36) -> MapChromePlace {
        return mapChromePlace(windowWidth: phone.width, windowHeight: phone.height, top: phone.top, leading: 0, bottom: phone.bottom,
                              trailing: phone.trailing, pill: pill, panelEnd: nil)
    }

    /// The open iPhone Duo, its panel at the left: the display 951 by 669, 21 at its foot, the side controls 84.
    private func open(pill: Double = 36, trailing: Double = 84) throws -> MapChromePlace {
        let panel = try XCTUnwrap(floatingPlace(widthClass: .regular, windowWidth: 951, windowHeight: 669, top: 0, leading: 0, trailing: 84))
        return mapChromePlace(windowWidth: 951, windowHeight: 669, top: 0, leading: 0, bottom: 21, trailing: trailing, pill: pill, panelEnd: panel.end)
    }

    /// The panel's top edges it is seen over: the row, and the list of two schools or five where one is there.
    private func panels(on phone: Phone, under foot: Double) -> [Double] {
        let low = PanelHeights.lowered(row: PanelRow.height(box: 38), windowHeight: phone.height, bottomInset: phone.bottom)
        let lists = [3, 5].map { rows in
            mapSheetPlace(shape: phone.shape, windowWidth: phone.width, windowHeight: phone.height, bottom: phone.bottom, trailing: phone.trailing,
                          head: MapSheetPlace.head, rows: Array(repeating: MapSheetPlace.row, count: rows), buttonsFoot: foot, low: low).heights.highest
        }
        return [low] + lists
    }

    func testTheUsualPhone() {
        let place = place(on: MapSheetPlaceTests.phones[5])
        XCTAssertEqual([place.leading, place.room, place.trailing], [16, 370, 386])
        XCTAssertEqual(place.pillTop, 58)
        XCTAssertEqual(place.buttonLeading, 340)
        XCTAssertEqual([place.layersTop, place.arrowTop, place.arrowFoot], [110, 164, 210])
        XCTAssertEqual([place.keyFoot(over: 697), place.creditTop(over: 697)], [670, 676])
        XCTAssertEqual([place.keyFoot(over: 461), place.creditTop(over: 461)], [434, 440], "and with it at the list")
        XCTAssertEqual(place.keyFoot(over: 697) + place.creditTap, 697, "the credit's touch ends where the panel begins")
    }

    func testTheClosedDuo() {
        let place = place(on: MapSheetPlaceTests.phones[9])
        XCTAssertEqual([place.leading, place.room, place.trailing], [16, 341, 357])
        XCTAssertEqual(place.pillTop, 8)
        XCTAssertEqual(place.buttonLeading, 311)
        XCTAssertEqual([place.layersTop, place.arrowTop, place.arrowFoot], [60, 114, 160])
        XCTAssertEqual([place.keyFoot(over: 563), place.creditTop(over: 563)], [536, 542])
    }

    /// On the open Duo they stand on the free part of the map, at the lines of that phone's drawing, wherever the panel is.
    func testTheOpenDuo() throws {
        let place = try open()
        XCTAssertEqual([place.leading, place.room, place.trailing], [424, 427, 851])
        XCTAssertEqual(place.pillTop, CountryPlace.lineTop)
        XCTAssertEqual(place.buttonLeading, 805)
        XCTAssertEqual([place.layersTop, place.arrowTop, place.arrowFoot], [66, 120, 166])
        for panel in [8.0, 300, 551] {
            XCTAssertEqual([place.keyFoot(over: panel), place.creditTop(over: panel)], [624, 626])
        }
        XCTAssertEqual(place.keyFoot(over: 551) + place.creditTap, 648, "and no further than the display's own foot")
        XCTAssertEqual(try open(trailing: 0), place, "a safe area that says nothing of the side controls")
        // As far from its edges as the key behind Pick.
        let panel = try XCTUnwrap(floatingPlace(widthClass: .regular, windowWidth: 951, windowHeight: 669, top: 0, leading: 0, trailing: 84))
        let pick = countryPlace(beside: panel, panelFoot: panel.foot(of: 653), windowWidth: 951, windowHeight: 669, top: 0, bottom: 21, trailing: 84, wordmark: true)
        XCTAssertEqual([place.pillTop, place.keyFoot(over: 8), place.leading, place.trailing], [pick.top, pick.foot, pick.leading, pick.trailing])
    }

    /// The largest text a pill grows to, on two lines: the buttons go down with it, and nothing else moves.
    func testAPillOfTwoLines() throws {
        let phone = MapSheetPlaceTests.phones[5]
        let one = place(on: phone)
        let two = place(on: phone, pill: 75)
        XCTAssertEqual(two.pillTop, 58)
        XCTAssertEqual([two.layersTop, two.arrowTop, two.arrowFoot], [149, 203, 249])
        XCTAssertEqual(two.layersTop - (two.pillTop + 75), 16)
        XCTAssertEqual([two.keyFoot(over: 697), two.creditTop(over: 697)], [one.keyFoot(over: 697), one.creditTop(over: 697)])
        // One lower than the drawing's line, and none yet: the buttons where the picture has them.
        XCTAssertEqual(place(on: phone, pill: 31), one)
        XCTAssertEqual(place(on: phone, pill: 0), one)
        XCTAssertEqual(try open(pill: 75).layersTop, 105)
    }

    /// On every phone, at the row and at the list, with a quiet map's key and one of four statuses, and either pill.
    func testNothingTouchesAnother() {
        for phone in MapSheetPlaceTests.phones {
            for pill in [36.0, 75] {
                let place = place(on: phone, pill: pill)
                for panel in panels(on: phone, under: place.arrowFoot) {
                    for key in [36.0, 55] {
                        let what = "\(phone.width) x \(phone.height), \(phone.shape), a pill of \(pill), a key of \(key), the panel at \(panel)"
                        XCTAssertGreaterThanOrEqual(place.pillTop, 8, what)
                        XCTAssertGreaterThanOrEqual(place.layersTop - place.pillTop - pill, 16, what)
                        XCTAssertGreaterThanOrEqual(place.arrowTop - place.layersTop - 46, 8, what)
                        let foot = place.keyFoot(over: panel)
                        XCTAssertGreaterThanOrEqual(foot - key, place.arrowFoot + 8, what + ": the key under the buttons")
                        XCTAssertGreaterThanOrEqual(place.creditTop(over: panel) - foot, 6, what)
                        XCTAssertLessThanOrEqual(place.creditTop(over: panel) + CountryPlace.creditHeight, panel, what)
                        XCTAssertLessThanOrEqual(foot + place.creditTap, panel, what)
                        XCTAssertLessThanOrEqual(place.trailing, phone.width - phone.trailing - 16, what)
                        XCTAssertGreaterThanOrEqual(place.buttonLeading, place.leading, what)
                    }
                }
            }
        }
    }

    func testNothingTouchesAnotherOnTheOpenDuo() throws {
        for pill in [36.0, 75] {
            let place = try open(pill: pill)
            XCTAssertGreaterThanOrEqual(place.leading, 408 + 16)
            XCTAssertLessThanOrEqual(place.trailing, 951 - 84 - 16)
            XCTAssertGreaterThanOrEqual(place.layersTop, place.pillTop + pill + 16)
            XCTAssertGreaterThanOrEqual(place.keyFoot(over: 8) - 55, place.arrowFoot)
            XCTAssertGreaterThanOrEqual(place.creditTop(over: 8), place.keyFoot(over: 8))
            XCTAssertLessThanOrEqual(place.creditTop(over: 8) + CountryPlace.creditHeight, 669 - 21)
        }
    }

    /// A tapped school's card has all the room from the arrow to the tab bar, over the lowered panel.
    func testACardStandsUnderTheArrow() {
        let phone = MapSheetPlaceTests.phones[5]
        let place = place(on: phone)
        let card = mapCardPlace(windowWidth: 402, windowHeight: 874, leading: 0, bottom: 83, trailing: 0, panelEnd: nil, under: place.arrowFoot)
        XCTAssertEqual(card.foot, 779)
        XCTAssertEqual(card.most, 779 - 210 - 12)
        XCTAssertEqual([card.leading, card.room], [place.leading, place.room])
        let lower = self.place(on: phone, pill: 75)
        XCTAssertEqual(mapCardPlace(windowWidth: 402, windowHeight: 874, leading: 0, bottom: 83, trailing: 0, panelEnd: nil, under: lower.arrowFoot).most,
                       card.most - 39)
    }
}
