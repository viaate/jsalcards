import Foundation
import XCTest
@testable import SnowlightCore

/// The whole country behind "Pick your school" and Search on the open iPhone Duo: where it stands
/// beside the panel or under a short one, what is written over it, and the pins of the schools
/// found. The window is the owner's open Duo's, 951 x 669, with the safe area Apple gives and with
/// none at the top.
final class CountryPlaceTests: XCTestCase {
    private let window = (width: 951.0, height: 669.0)

    private func panel(top: Double) throws -> FloatingPlace {
        return try XCTUnwrap(
            floatingPlace(widthClass: .regular, windowWidth: window.width, windowHeight: window.height, top: top, leading: 0, trailing: 84)
        )
    }

    /// What Pick's panel holds at the standard text size with nothing found (24 to the title, 41, 3
    /// and 22 for its line, 14 and 46 for the field, 52 for "Use my location", 16 under it), and what
    /// Search's does; and what one school found adds, and each one more.
    private let pickHolds = 218.0
    private let searchHolds = 86.0
    private let oneRow = 101.0
    private let nextRow = 58.0

    /// `holds` is the height of what the panel holds; without it the panel is as long as it may be.
    private func place(holds: Double = 653, top: Double = 0, bottom: Double = 0, trailing: Double = 84,
                       wordmark: Bool = true) throws -> CountryPlace {
        let floating = try panel(top: top)
        return countryPlace(beside: floating, panelFoot: floating.foot(of: holds), windowWidth: window.width, windowHeight: window.height,
                            top: top, bottom: bottom, trailing: trailing, wordmark: wordmark)
    }

    /// The country's own edges in the window, at its place.
    private func edges(_ place: CountryPlace) -> (west: Double, north: Double, east: Double, south: Double) {
        let view = mapModel(MapInput(appearance: .light, pairing: Pairing.standard, layout: place.layout)).home
        let bounds = MapGeography.usBounds
        let low = pointOf(MapPlace(lat: bounds[1], lon: bounds[0]), in: view, width: window.width, height: window.height)
        let high = pointOf(MapPlace(lat: bounds[3], lon: bounds[2]), in: view, width: window.width, height: window.height)
        return (low.x, high.y, high.x, low.y)
    }

    func testTheCountryStandsInTheFreeRoom() throws {
        let pick = try place()
        // Between the panel's 408 and the side controls' 867, 16 clear of each.
        XCTAssertEqual(pick.leading, 424)
        XCTAssertEqual(pick.trailing, 851)
        XCTAssertEqual(pick.linesLeading, 424)
        XCTAssertEqual(pick.linesWidth, 427)
        XCTAssertEqual(pick.top, 14)
        XCTAssertEqual(pick.foot, 645)
        XCTAssertEqual(pick.layout, MapLayout(width: 951, height: 669, top: 106, leading: 424, bottom: 76, trailing: 100))
        // Search has no wordmark there: its pill is the first line, where the drawing's is.
        XCTAssertEqual(try place(wordmark: false).layout, MapLayout(width: 951, height: 669, top: 66, leading: 424, bottom: 76, trailing: 100))
        // A window whose safe area says nothing of the side controls keeps clear of them too.
        XCTAssertEqual(try place(trailing: 0), pick)
        // Behind a school's page there is nothing over the map: the country has all of the room beside
        // the panel, and the school's own place in the window is what it was.
        let page = PanelPlace(floating: try panel(top: 0), windowWidth: window.width, windowHeight: window.height, trailing: 84)
        let layout = page.countryLayout(windowWidth: window.width, windowHeight: window.height)
        XCTAssertEqual(layout, MapLayout(width: 951, height: 669, top: 16, leading: 424, bottom: 16, trailing: 100))
        let bare = MapLayout(width: 951, height: 669, top: 0, leading: 0, bottom: 0, trailing: 0)
        let school = MapPlace(lat: 41.5, lon: -84.25)
        let stands = [layout, bare].map { one in
            mapModel(MapInput(appearance: .light, pairing: Pairing.standard, layout: one)).placing(school, x: page.markerX, y: page.markerY)
        }
        XCTAssertEqual(stands[0], stands[1])
        // A top inset takes all of it down, the panel with it; one at the foot takes the key up.
        let lower = try place(top: 24, bottom: 21)
        XCTAssertEqual(lower.top, 38)
        XCTAssertEqual(lower.foot, 624)
        XCTAssertEqual(lower.layout.top, 130)
        XCTAssertEqual(lower.layout.bottom, 97)
    }

    /// Every edge of the country is in its room, and it fills it from one side to the other.
    /// The Map tab beside its panel: the country keeps as clear of it and of the side controls as behind Pick.
    func testTheMapTabsCountryKeepsClearOfThePanel() throws {
        func layout(trailing: Double = 84, panelEnd: Double?, sheetTop: Double? = nil) -> MapLayout {
            return mapTabLayout(windowWidth: window.width, windowHeight: window.height, top: 0, leading: 0, bottom: 21, trailing: trailing,
                                panelEnd: panelEnd, sheetTop: sheetTop)
        }
        let beside = layout(panelEnd: try panel(top: 0).end)
        let pick = try place().layout
        XCTAssertEqual([beside.leading, beside.trailing], [pick.leading, pick.trailing])
        XCTAssertEqual([beside.leading, beside.trailing], [424, 100])
        XCTAssertEqual([beside.top, beside.bottom], [0, 21])
        XCTAssertEqual(layout(trailing: 0, panelEnd: 408), beside, "a safe area that says nothing of the side controls")
        // With no panel, an iPhone and the closed Duo: the safe area's own, and the sheet at the foot.
        XCTAssertEqual(layout(panelEnd: nil), MapLayout(width: 951, height: 669, top: 0, leading: 0, bottom: 21, trailing: 84))
        XCTAssertEqual(layout(panelEnd: nil, sheetTop: 410), MapLayout(width: 951, height: 669, top: 0, leading: 0, bottom: 259, trailing: 84))
    }

    func testNoPartOfTheCountryIsUnderAnything() throws {
        for place in [try place(), try place(top: 24, bottom: 21), try place(wordmark: false)] {
            let country = edges(place)
            XCTAssertEqual(country.west, place.leading, accuracy: 1e-6)
            XCTAssertEqual(country.east, place.trailing, accuracy: 1e-6)
            XCTAssertGreaterThan(country.north, place.layout.top)
            XCTAssertLessThan(country.south, window.height - place.layout.bottom)
            // In the middle of the room between the lines at the top and the key.
            XCTAssertEqual(
                (country.north + country.south) / 2,
                (place.layout.top + window.height - place.layout.bottom) / 2,
                accuracy: 1e-6
            )
        }
    }

    /// With nothing found the panel is short, and the display under it is not left empty: the country
    /// takes its width there, half as wide again as beside it on Pick and near twice on Search.
    func testTheCountryTakesTheRoomUnderAShortPanel() throws {
        let long = edges(try place())
        for (holds, wordmark, wider) in [(pickHolds, true, 1.45), (searchHolds, false, 1.9)] {
            for top in [0.0, 24.0] {
                let place = try place(holds: holds, top: top, wordmark: wordmark)
                XCTAssertEqual(place.leading, 24)
                XCTAssertEqual(place.trailing, 851)
                // 16 under the panel and under the lines beside it, which stand where they stood.
                XCTAssertEqual(place.layout.top, max(top + 8 + holds + 16, top + (wordmark ? 106 : 66)))
                XCTAssertEqual(place.linesLeading, 424)
                XCTAssertEqual(place.linesWidth, 427)
                XCTAssertEqual(place.top, top + 14)
                XCTAssertEqual(place.foot, 645)
                let country = edges(place)
                XCTAssertGreaterThanOrEqual(country.north, place.layout.top - 1e-6)
                XCTAssertLessThanOrEqual(country.south, window.height - place.layout.bottom + 1e-6)
                XCTAssertGreaterThanOrEqual(country.west, place.leading - 1e-6)
                XCTAssertLessThanOrEqual(country.east, place.trailing + 1e-6)
                XCTAssertEqual((country.west + country.east) / 2, (place.leading + place.trailing) / 2, accuracy: 1e-6)
                if top == 0 {
                    XCTAssertGreaterThan((country.east - country.west) / (long.east - long.west), wider)
                }
            }
        }
    }

    /// The schools found make the panel longer, and the country then stands beside it, where it is the
    /// larger or near enough; so it does above the keyboard, with no room under the panel at all.
    func testTheCountryStandsBesideALongPanel() throws {
        for rows in 0..<8 {
            XCTAssertEqual(try place(holds: pickHolds + oneRow + Double(rows) * nextRow), try place())
        }
        for rows in 0..<8 {
            let found = try place(holds: searchHolds + oneRow + Double(rows) * nextRow, wordmark: false)
            XCTAssertEqual(found.leading, rows < 2 ? 24 : 424, "\(rows + 1) schools in Search")
        }
        XCTAssertEqual(try place(holds: pickHolds, bottom: window.height - 391), try place(bottom: window.height - 391))
        XCTAssertEqual(
            try place(holds: searchHolds, bottom: window.height - 391, wordmark: false),
            try place(bottom: window.height - 391, wordmark: false)
        )
    }

    /// With the keyboard up (its top at 391 on the open Duo) the whole of it stands above the keys.
    func testTheCountryStandsAboveTheKeyboard() throws {
        let place = try place(bottom: window.height - 391)
        XCTAssertEqual(place.foot, 367)
        let country = edges(place)
        XCTAssertEqual(country.north, 106, accuracy: 1e-6)
        XCTAssertEqual(country.south, 367 - 36 - 16, accuracy: 1e-6)
        XCTAssertGreaterThan(country.west, place.leading)
        XCTAssertLessThan(country.east, place.trailing)
    }

    /// The credit is between the key and what is under it, and beside the panel: at the window's foot, over a
    /// bar and over the keyboard, with a short panel and a long one. The pins and the picked school's marker
    /// keep to the country's room, which ends over the key.
    func testTheCreditStandsUnderTheKeyAndClearOfAll() throws {
        for bottom in [0.0, 21.0, window.height - 391] {
            for holds in [pickHolds, 653] {
                let place = try place(holds: holds, bottom: bottom)
                XCTAssertGreaterThan(place.creditTop, place.foot)
                XCTAssertEqual(place.creditTop - place.foot, 2)
                XCTAssertEqual(place.creditTop + CountryPlace.creditHeight, window.height - bottom - 2)
                XCTAssertEqual(place.linesLeading, 424, "16 clear of the panel")
                XCTAssertEqual(place.linesLeading + place.linesWidth, 851, "and of the side controls")
                let lowest = window.height - place.layout.bottom + PickMap.pin / 2 + PickMap.pinRing
                XCTAssertLessThan(lowest, place.foot - MapBands.length(.keyHeight))
            }
        }
        // The card of a school stands as far down as the key, or farther over the keyboard: it takes the place
        // of both, so both give way to it.
        let card = mapCardPlace(windowWidth: window.width, windowHeight: window.height, leading: 0, bottom: 0, trailing: 84, panelEnd: 408, under: 90)
        XCTAssertEqual(card.foot, try place().foot)
    }

    /// The open display's corners are about 54 round (duo/ref/CHROME-OPEN.md: Apple's panel, 8 in with
    /// corners of 46.7, follows them); Apple's smooth ones begin about half as far again along each side.
    func testNothingTouchesTheDisplaysCorners() throws {
        let corner = 54.0
        /// How far inside the display's outline a point near a corner is.
        func inside(_ x: Double, _ y: Double) -> Double {
            let dx = max(corner - x, x - (window.width - corner), 0)
            let dy = max(corner - y, y - (window.height - corner), 0)
            return corner - (dx * dx + dy * dy).squareRoot()
        }
        XCTAssertLessThan(inside(4, 4), 0, "a point the display cuts off")
        for top in [0.0, 24.0] {
            let floating = try panel(top: top)
            let place = try place(top: top)
            // The panel's round corners, each at its middle, keep the panel's 8 from the display's edge.
            let step = FloatingPlace.corner * (1 - 0.5.squareRoot())
            let foot = floating.y + floating.most
            for (x, y) in [(floating.x + step, floating.y + step), (floating.x + step, foot - step)] {
                XCTAssertGreaterThanOrEqual(inside(x, y), FloatingPlace.inset - 1e-9)
            }
            // Its title's first letter, and its last row's, are farther in than the glass.
            XCTAssertGreaterThan(inside(floating.x + 20, floating.y + 24), FloatingPlace.inset)
            XCTAssertGreaterThan(inside(floating.x + 20, foot - FloatingPlace.foot), FloatingPlace.inset)
            // The lines and the key are no nearer to a side than a smooth corner reaches.
            XCTAssertGreaterThan(place.leading, 1.6 * corner)
            XCTAssertGreaterThan(window.width - place.trailing, 1.6 * corner)
            XCTAssertGreaterThanOrEqual(place.top, 14)
            XCTAssertLessThanOrEqual(place.foot, window.height - 24)
            // Under a short panel the country itself runs near the leading side, and its room's own
            // corners are inside the display's by more than the panel is.
            for (holds, wordmark) in [(pickHolds, true), (searchHolds, false)] {
                let under = try self.place(holds: holds, top: top, wordmark: wordmark)
                XCTAssertGreaterThan(inside(under.leading, under.layout.top), FloatingPlace.inset)
                XCTAssertGreaterThan(inside(under.leading, window.height - under.layout.bottom), FloatingPlace.inset)
                // Its key, some 380 wide, is on the middle, and the lines are where they were.
                XCTAssertGreaterThan((under.leading + under.trailing) / 2 - 200, 1.6 * corner)
                XCTAssertGreaterThan(under.linesLeading, 1.6 * corner)
            }
        }
    }

    // The pins -----------------------------------------------------------------------------------

    private func row(_ at: Int, _ lat: Double, _ lon: Double) -> PickRow {
        return PickRow(
            school: HomeSchool(id: "00000000000\(at)"),
            name: [NameRun(text: ShownText("Synthetic"), strong: true), NameRun(text: ShownText(" School \(at)"), strong: false)],
            place: nil,
            spot: MapPlace(lat: lat, lon: lon)
        )
    }

    private func state(_ rows: [PickRow], picked: PickRow? = nil) -> PickState {
        var state = PickState()
        let number = state.ask()
        state.answer(PickList(rows: rows, isWhole: true), to: number)
        if let row = picked {
            state.choose(row)
        }
        return state
    }

    func testThePinsStandWhereTheSchoolsAre() throws {
        let place = try place()
        let rows = [row(1, 41.5, -84.25), row(2, 41.5, -84.2), row(3, 39.5, -98.35), row(4, 61.2, -149.9), row(5, 21.3, -157.8)]
        let found = PickMap(state(rows), on: place)
        // The second is in the first one's town; the fourth and fifth are off this map.
        XCTAssertEqual(found.pins.count, 2)
        XCTAssertNil(found.picked)
        XCTAssertNil(found.callout)
        let view = viewLimits(place.layout).home
        let first = pointOf(MapPlace(lat: 41.5, lon: -84.25), in: view, width: window.width, height: window.height)
        XCTAssertEqual(found.pins.first, PickMap.Point(x: first.x, y: first.y))
        XCTAssertEqual(PickMap(PickState(), on: place), PickMap(state([]), on: place))
        XCTAssertEqual(PickMap(PickState(), on: place).pins, [])
    }

    func testThePickedSchoolHasItsNameAndNoPinUnderIt() throws {
        let place = try place()
        let rows = [row(1, 41.5, -84.25), row(2, 41.5, -84.2), row(3, 39.5, -98.35)]
        let shown = PickMap(state(rows, picked: rows[1]), on: place)
        XCTAssertEqual(shown.callout?.name.drawnString, "Synthetic School 2")
        XCTAssertNil(shown.callout?.chip)
        XCTAssertEqual(shown.callout?.form, .unlit)
        let view = viewLimits(place.layout).home
        let at = pointOf(MapPlace(lat: 41.5, lon: -84.2), in: view, width: window.width, height: window.height)
        XCTAssertEqual(shown.picked, PickMap.Point(x: at.x, y: at.y))
        // Its neighbour's pin would lie under it; the far one stays.
        XCTAssertEqual(shown.pins.count, 1)
        // One picked off this map, or whose place the row does not hold, has no marker and no name.
        let far = row(4, 61.2, -149.9)
        XCTAssertNil(PickMap(state([far], picked: far), on: place).callout)
        // One right under the lines over the map, with the keyboard up, has its marker and no name.
        let north = row(5, 48.9, -97.5)
        let above = try self.place(bottom: window.height - 391)
        XCTAssertNotNil(PickMap(state([north], picked: north), on: above).picked)
        XCTAssertNil(PickMap(state([north], picked: north), on: above).callout)
        XCTAssertNotNil(PickMap(state([north], picked: north), on: place).callout)
        XCTAssertNotNil(PickMap(state(rows, picked: rows[2]), on: above).callout)
        let placeless = PickRow(school: HomeSchool(id: "000000000006"), name: far.name, place: nil)
        XCTAssertNil(PickMap(state([placeless], picked: placeless), on: place).picked)
    }

    /// The search's rows hold the index's own place, for these pins alone.
    func testTheRowsHoldTheirPlaces() throws {
        var query = SearchQuery()
        query.typed = "brackenfell"
        let rows = SchoolFinder(try SearchTests.engine()).schools(for: query).rows
        XCTAssertEqual(rows.count, 4)
        for one in rows {
            let spot = try XCTUnwrap(one.spot)
            XCTAssertTrue(nearUs(spot), one.whole.drawnString)
        }
    }
}
