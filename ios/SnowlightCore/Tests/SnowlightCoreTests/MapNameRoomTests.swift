import Foundation
import XCTest
@testable import SnowlightCore

/// Where the home school's name may stand on the Map tab (Screens/MapNameRoom.swift), and which name it is.
final class MapNameRoomTests: XCTestCase {
    /// An iPhone 17 Pro's map: the name is whole, under the day pill and over the key, wherever a hand has the map.
    func testTheNameStandsClearOfWhatFloatsOverTheMap() {
        let room = MapNameRoom(windowWidth: 402, windowHeight: 874, safeTop: 62, leading: 0, bottom: 83, trailing: 0, panelEnd: nil, sheetTop: nil, buttonsFoot: 264)
        XCTAssertEqual(room.from, 16)
        XCTAssertEqual(room.end(y: 437), 386)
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

    /// The name is over the middle of its school, moved in from the room's ends; one wider than the room fills it.
    func testTheNameIsKeptBetweenTheRoomsEnds() {
        let room = MapNameRoom(windowWidth: 402, windowHeight: 874, safeTop: 62, leading: 0, bottom: 83, trailing: 0, panelEnd: nil, sheetTop: nil, buttonsFoot: 264)
        func start(_ width: Double, _ x: Double) -> [Double] {
            let name = room.name(width: width, x: x, y: 437)
            return [name.width, name.start]
        }
        XCTAssertEqual(start(200, 201), [200, 101])
        XCTAssertEqual(start(200, 60), [200, 16])
        XCTAssertEqual(start(200, 380), [200, 186])
        XCTAssertEqual(start(500, 201), [370, 16])
        // Beside the round buttons, at 128 to 264, the room ends 58 sooner.
        let beside = room.name(width: 200, x: 300, y: 220)
        XCTAssertEqual(beside.start, 128)
        XCTAssertEqual(beside.width, 200)
    }

    /// The closed iPhone Duo's map over its sheet, where the school stands beside the round buttons: the name ends before
    /// them, 12 clear, and slides back to the room's end under them, by at most a little more than the map moves.
    func testTheNameEndsBeforeTheButtons() {
        let room = MapNameRoom(windowWidth: 466, windowHeight: 678, safeTop: 0, leading: 0, bottom: 0, trailing: 84, panelEnd: nil, sheetTop: 348, buttonsFoot: 214)
        let end = 466.0 - 84 - 16
        XCTAssertEqual(room.end(y: 142), end - 46 - 12)
        XCTAssertTrue(room.holds(x: 267, y: 142))
        XCTAssertFalse(room.holds(x: end - 20, y: 142), "a school under a button has no name over it")
        XCTAssertEqual(room.end(y: 214 + 68 + 12), end - 58)
        XCTAssertEqual(room.end(y: 214 + 68 + 12 + 22), end - 29)
        XCTAssertEqual(room.end(y: 214 + 68 + 12 + 44), end)
        for y in 0..<600 {
            XCTAssertLessThan(abs(room.end(y: Double(y + 1)) - room.end(y: Double(y))), 1.5)
        }
    }

    /// Over the sheet of saved schools, and beside the open iPhone Duo's panel.
    func testBesideASheetAndAPanel() {
        let sheet = MapNameRoom(windowWidth: 402, windowHeight: 874, safeTop: 62, leading: 0, bottom: 83, trailing: 0, panelEnd: nil, sheetTop: 586, buttonsFoot: 264)
        XCTAssertTrue(sheet.holds(x: 201, y: 516))
        XCTAssertFalse(sheet.holds(x: 201, y: 517))
        let open = MapNameRoom(windowWidth: 951, windowHeight: 669, safeTop: 0, leading: 0, bottom: 0, trailing: 84, panelEnd: 390, sheetTop: nil, buttonsFoot: 170)
        XCTAssertEqual(open.from, 406)
        XCTAssertEqual(open.end(y: 334), 851)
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
