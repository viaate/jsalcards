import Foundation
import XCTest
@testable import SnowlightCore

/// Where the home school's name may stand on the Map tab (Screens/MapNameRoom.swift), and which name it is.
final class MapNameRoomTests: XCTestCase {
    /// An iPhone 17 Pro's map: the name is whole, under the day pill and over the key, wherever a hand has the map.
    func testTheNameStandsClearOfWhatFloatsOverTheMap() {
        let room = MapNameRoom(windowWidth: 402, windowHeight: 874, safeTop: 62, leading: 0, bottom: 83, trailing: 0, panelEnd: nil, sheetTop: nil)
        XCTAssertEqual(room.from, 16)
        XCTAssertEqual(room.to, 386)
        XCTAssertTrue(room.holds(x: 201, y: 437))
        // The pill ends at 94: 16 under it the name's 38, and 30 more to the school.
        XCTAssertTrue(room.holds(x: 201, y: 178))
        XCTAssertFalse(room.holds(x: 201, y: 177))
        // The key begins at 722.
        XCTAssertTrue(room.holds(x: 201, y: 706))
        XCTAssertFalse(room.holds(x: 201, y: 707))
        // Out of the window at either side the name is gone with its school.
        for x in [-300.0, 0, 15, 387, 402, 900] {
            XCTAssertFalse(room.holds(x: x, y: 437), "\(x)")
        }
    }

    /// Over the sheet of saved schools, and beside the open iPhone Duo's panel.
    func testBesideASheetAndAPanel() {
        let sheet = MapNameRoom(windowWidth: 402, windowHeight: 874, safeTop: 62, leading: 0, bottom: 83, trailing: 0, panelEnd: nil, sheetTop: 586)
        XCTAssertTrue(sheet.holds(x: 201, y: 516))
        XCTAssertFalse(sheet.holds(x: 201, y: 517))
        let open = MapNameRoom(windowWidth: 951, windowHeight: 669, safeTop: 0, leading: 0, bottom: 0, trailing: 84, panelEnd: 390, sheetTop: nil)
        XCTAssertEqual(open.from, 406)
        XCTAssertEqual(open.to, 851)
        XCTAssertTrue(open.holds(x: 620, y: 334))
        XCTAssertFalse(open.holds(x: 380, y: 334))
        XCTAssertFalse(open.holds(x: 860, y: 334))
    }

    /// The made-up storm's own school has its name and what the map lights it with, as My School's callout does.
    func testTheStormsSchoolHasItsName() throws {
        let storm = try XCTUnwrap(MapLiveInput.decode(read: try FixtureFile.json("tour/tour-map-lights.json")))
        let name = try XCTUnwrap(storm.homeName)
        XCTAssertEqual(name.name.drawnString, "Synthetic Middle School B")
        let light = try XCTUnwrap(mapLive(storm).school?.status)
        XCTAssertEqual(name.form, .status(light))
        XCTAssertNotNil(name.chip)
        XCTAssertNil(storm.ofTheCountry.homeName)
    }
}
