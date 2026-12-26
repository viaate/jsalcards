import Foundation
import XCTest
@testable import SnowlightCore

/// The Map model (Screens/MapModel.swift), its first part (M3 SPEC r6 4.4): its home view,
/// zoom limits and area box are map-view's for each window of the family; its nearest allowed
/// camera is map-view's for every view; its look is `mapLook(for:pairing:)`'s for each
/// appearance and pairing; its label is the site's `copy.map.label`; and the label is the
/// only word it offers.
final class MapModelTests: XCTestCase {
    private func model(_ layout: MapLayout, _ appearance: ResolvedAppearance = .dark, _ pairing: Pairing = Pairing.standard) -> MapModel {
        return mapModel(MapInput(appearance: appearance, pairing: pairing, layout: layout))
    }

    func testHomeLimitsAndAreaAreTheSitesForEachWindow() throws {
        let family = try MapViewFamily.read()
        XCTAssertFalse(family.windows.isEmpty, "map-view holds no window.")
        for (index, window) in family.windows.enumerated() {
            let shown = model(window.layout)
            XCTAssertEqual(MapViewFamily.golden(shown.home), window.limits.at(["home"]), "window \(index): the home view")
            XCTAssertEqual(GoldenValue.number(MapViewFamily.rounded(shown.limits.minZoom, MapViewFamily.degreeScale)), window.limits.at(["minZoom"]), "window \(index): the widest zoom")
            XCTAssertEqual(GoldenValue.number(MapViewFamily.rounded(shown.limits.maxZoom, MapViewFamily.degreeScale)), window.limits.at(["maxZoom"]), "window \(index): the deepest zoom")
            XCTAssertEqual(MapViewFamily.golden(world: shown.area), window.limits.at(["area"]), "window \(index): the area box")
            XCTAssertEqual(MapViewFamily.golden(degrees: shown.area), window.limits.at(["areaDegrees"]), "window \(index): the area box's edges")
        }
        let differences = Differences()
        for one in family.views where one.window >= 0 && one.window < family.windows.count {
            let answer = MapViewFamily.golden(model(family.windows[one.window].layout).constrained(one.view))
            if answer != one.answer {
                differences.note("window \(one.window), \(one.view): the site says \(one.answer), the model \(answer)")
            }
            differences.compared()
        }
        differences.report("the model's nearest allowed camera")
    }

    func testTheMapOpensAroundTheChosenSchool() throws {
        for (index, window) in try MapViewFamily.read().windows.enumerated() {
            let shown = model(window.layout)
            let place = MapPlace(lat: 41.9, lon: -87.6)
            XCTAssertEqual(shown.home(near: place), homeNear(viewLimits(window.layout), place), "window \(index)")
            XCTAssertEqual(shown.home(near: place).zoom, 10)
            // Off the continental US the map opens on the whole of it.
            XCTAssertEqual(shown.home(near: MapPlace(lat: 61.25, lon: -150)), shown.home)
            // Behind My School's panel the school stands where the marker does.
            let behind = shown.placing(place, x: 175, y: 147)
            let scale = 512 * pow(2, behind.zoom)
            XCTAssertEqual((mercatorXFromLng(place.lon) - mercatorXFromLng(behind.lon)) * scale + window.layout.width / 2, 175, accuracy: 1e-6)
            XCTAssertEqual((mercatorYFromLat(place.lat) - mercatorYFromLat(behind.lat)) * scale + window.layout.height / 2, 147, accuracy: 1e-6)
        }
    }

    /// With no school the map's button goes back to the whole country, and is there only while a side of it is
    /// out of view: in every window the home view has it all, as has any view further out; one moved a twentieth of
    /// the window aside, or zoomed in by a tenth, has not. What the engine rounds changes nothing.
    func testTheWholeCountryIsInViewAtHomeAndNotOnceTheMapIsMoved() throws {
        for (index, window) in try MapViewFamily.read().windows.enumerated() where window.layout.width >= 300 && window.layout.height >= 300 {
            let shown = model(window.layout)
            let home = shown.home
            let scale = 512 * pow(2, home.zoom)
            /// The home view, moved by points and zoomed by a factor.
            func seen(right: Double = 0, down: Double = 0, times: Double = 1) -> MapView {
                return MapView(
                    lat: latFromMercatorY(mercatorYFromLat(home.lat) + down / scale),
                    lon: lngFromMercatorX(mercatorXFromLng(home.lon) + right / scale),
                    zoom: home.zoom + log2(times)
                )
            }
            XCTAssertTrue(shown.showsWholeCountry(home), "window \(index): the home view")
            XCTAssertTrue(shown.showsWholeCountry(seen(right: 0.5, down: -0.5, times: 1.0001)), "window \(index): as the engine rounds it")
            XCTAssertTrue(shown.showsWholeCountry(seen(times: 0.9)), "window \(index): further out")
            // The country fills its room across or down, and there a small move takes a side of it out.
            let frame = viewLimits(window.layout).frame
            let isWide = frame.width / frame.height < (mercatorXFromLng(MapGeography.usBounds[2]) - mercatorXFromLng(MapGeography.usBounds[0]))
                / (mercatorYFromLat(MapGeography.usBounds[1]) - mercatorYFromLat(MapGeography.usBounds[3]))
            for way in [-1.0, 1.0] {
                let moved = isWide ? seen(right: way * max(6, frame.width / 20)) : seen(down: way * max(6, frame.height / 20))
                XCTAssertFalse(shown.showsWholeCountry(moved), "window \(index): moved")
            }
            XCTAssertFalse(shown.showsWholeCountry(seen(times: 1.1)), "window \(index): zoomed in")
            XCTAssertFalse(shown.showsWholeCountry(MapView(lat: 39, lon: -98, zoom: 10)), "window \(index): around a town")
            XCTAssertFalse(shown.showsWholeCountry(MapView(lat: Double.nan, lon: -98, zoom: home.zoom)), "window \(index): nowhere")
        }
    }

    /// Behind My School the school stands in the same spot at both zooms: the towns around on one
    /// column, and nearer beside a floating panel, which is what a page that says nothing gets.
    func testTheMapBehindMySchoolForEachWindow() throws {
        let shown = model(MapLayout(width: 402, height: 874, top: 59, leading: 0, bottom: 83, trailing: 0))
        let place = MapPlace(lat: 32.55, lon: -83.15)
        XCTAssertEqual(shown.placing(place, x: 175, y: 147, columns: Columns.one).zoom, 11)
        XCTAssertEqual(shown.placing(place, x: 175, y: 147, columns: Columns.two).zoom, 12.5)
        XCTAssertEqual(shown.placing(place, x: 175, y: 147), shown.placing(place, x: 175, y: 147, columns: Columns.two))
        for columns in [Columns.one, Columns.two] {
            let behind = shown.placing(place, x: 175, y: 147, columns: columns)
            let scale = 512 * pow(2, behind.zoom)
            XCTAssertEqual((mercatorXFromLng(place.lon) - mercatorXFromLng(behind.lon)) * scale + 201, 175, accuracy: 1e-6)
            XCTAssertEqual((mercatorYFromLat(place.lat) - mercatorYFromLat(behind.lat)) * scale + 437, 147, accuracy: 1e-6)
        }
    }

    func testTheLookIsMapLooksForEachAppearanceAndPairing() throws {
        let window = try XCTUnwrap(MapViewFamily.read().windows.first, "map-view holds no window.")
        for appearance in ResolvedAppearance.allCases {
            for pairing in Pairing.allCases {
                XCTAssertEqual(model(window.layout, appearance, pairing).look, mapLook(for: appearance, pairing: pairing), "\(appearance), \(pairing)")
            }
        }
    }

    func testTheLabelIsTheSitesMapLabel() throws {
        let file = try GoldenFile.family("copy")
        let first = try XCTUnwrap(file.cases.first, "copy.json holds no case.")
        let label = try XCTUnwrap(first.at(["copy", "map", "label"])?.text, "copy.json holds no copy.map.label.")
        let window = try XCTUnwrap(MapViewFamily.read().windows.first, "map-view holds no window.")
        XCTAssertEqual(model(window.layout).mapLabel.drawnString, label)
    }

    func testTheLabelIsTheOnlyWordTheModelOffers() throws {
        for window in try MapViewFamily.read().windows {
            for appearance in ResolvedAppearance.allCases {
                let shown = model(window.layout, appearance)
                XCTAssertEqual(shownTexts(in: shown), [shown.mapLabel])
                XCTAssertEqual(shownTexts(in: shown), [SiteWords.mapLabel])
            }
        }
    }
}
