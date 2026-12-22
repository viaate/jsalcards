import Foundation
import XCTest
@testable import SnowlightCore

/// The whole country behind "Pick your school" and Search on the open iPhone Duo: where it stands
/// beside the panel, what is written over it, and the pins of the schools found. The window is the
/// owner's open Duo's, 951 x 669, with the safe area Apple gives and with none at the top.
final class CountryPlaceTests: XCTestCase {
    private let window = (width: 951.0, height: 669.0)

    private func panel(top: Double) throws -> FloatingPlace {
        return try XCTUnwrap(
            floatingPlace(widthClass: .regular, windowWidth: window.width, windowHeight: window.height, top: top, leading: 0, trailing: 84)
        )
    }

    private func place(top: Double = 0, bottom: Double = 0, trailing: Double = 84, wordmark: Bool = true) throws -> CountryPlace {
        return countryPlace(beside: try panel(top: top), windowWidth: window.width, windowHeight: window.height, top: top, bottom: bottom,
                            trailing: trailing, wordmark: wordmark)
    }

    func testTheCountryStandsInTheFreeRoom() throws {
        let pick = try place()
        // Between the panel's 408 and the side controls' 867, 16 clear of each.
        XCTAssertEqual(pick.leading, 424)
        XCTAssertEqual(pick.trailing, 851)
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
    func testNoPartOfTheCountryIsUnderAnything() throws {
        for place in [try place(), try place(top: 24, bottom: 21), try place(wordmark: false)] {
            let view = mapModel(MapInput(appearance: .light, pairing: Pairing.standard, layout: place.layout)).home
            let bounds = MapGeography.usBounds
            let west = pointOf(MapPlace(lat: bounds[1], lon: bounds[0]), in: view, width: window.width, height: window.height)
            let east = pointOf(MapPlace(lat: bounds[3], lon: bounds[2]), in: view, width: window.width, height: window.height)
            XCTAssertEqual(west.x, place.leading, accuracy: 1e-6)
            XCTAssertEqual(east.x, place.trailing, accuracy: 1e-6)
            XCTAssertGreaterThan(east.y, place.layout.top)
            XCTAssertLessThan(west.y, window.height - place.layout.bottom)
            // In the middle of the room between the lines at the top and the key.
            XCTAssertEqual((east.y + west.y) / 2, (place.layout.top + window.height - place.layout.bottom) / 2, accuracy: 1e-6)
        }
    }

    /// With the keyboard up (its top at 391 on the open Duo) the whole of it stands above the keys.
    func testTheCountryStandsAboveTheKeyboard() throws {
        let place = try place(bottom: window.height - 391)
        XCTAssertEqual(place.foot, 367)
        let view = viewLimits(place.layout).home
        let bounds = MapGeography.usBounds
        let west = pointOf(MapPlace(lat: bounds[1], lon: bounds[0]), in: view, width: window.width, height: window.height)
        let east = pointOf(MapPlace(lat: bounds[3], lon: bounds[2]), in: view, width: window.width, height: window.height)
        XCTAssertEqual(east.y, 106, accuracy: 1e-6)
        XCTAssertEqual(west.y, 367 - 36 - 16, accuracy: 1e-6)
        XCTAssertGreaterThan(west.x, place.leading)
        XCTAssertLessThan(east.x, place.trailing)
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
        state.answer(rows, to: number)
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
        let placeless = PickRow(school: HomeSchool(id: "000000000006"), name: far.name, place: nil)
        XCTAssertNil(PickMap(state([placeless], picked: placeless), on: place).picked)
    }

    /// The search's rows hold the index's own place, for these pins alone.
    func testTheRowsHoldTheirPlaces() throws {
        let engine = try SearchTests.engine()
        var query = SearchQuery()
        query.typed = "brackenfell"
        let rows = engine.schools(for: query)
        XCTAssertEqual(rows.count, 4)
        for one in rows {
            let spot = try XCTUnwrap(one.spot)
            XCTAssertTrue(nearUs(spot), one.whole.drawnString)
        }
    }
}
