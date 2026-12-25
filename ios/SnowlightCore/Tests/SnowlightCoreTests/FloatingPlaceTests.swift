import XCTest
@testable import SnowlightCore

/// The panel over the map on a wide window: Apple Maps' own numbers on the open iPhone Duo
/// (951 x 669, measured on the owner's phone) as the approved drawing has them, and no such
/// panel on any other phone or pose. Written cases.
final class FloatingPlaceTests: XCTestCase {
    /// The open Duo on its side, whose side controls take 84.
    private func open(trailing: Double = 84) -> FloatingPlace? {
        floatingPlace(widthClass: .regular, windowWidth: 951, windowHeight: 669, top: 0, leading: 0, trailing: trailing)
    }

    func testTheOpenDuoHasAppleMapsPanel() throws {
        let place = try XCTUnwrap(open())
        XCTAssertEqual(place, FloatingPlace(x: 8, y: 8, width: 400, most: 653))
        XCTAssertEqual(place.end, 408)
        // The marker in the middle of the map beside it (the drawing's 680, 335), its callout
        // clear of the panel and of the side controls.
        let panel = PanelPlace(floating: place, windowWidth: 951, windowHeight: 669, trailing: 84)
        XCTAssertEqual(panel, PanelPlace(rest: 8, markerX: 679.5, markerY: 334.5, margin: 20, trailing: 20, grabberCentre: 200,
                                         calloutFrom: 424, calloutTo: 851, floating: place))
        // The drawn callout, 276 wide and centred on the marker, is moved by neither.
        XCTAssertGreaterThan(panel.markerX - 138, panel.calloutFrom)
        XCTAssertLessThan(panel.markerX + 138, panel.calloutTo)
        // Pick's room starts at the window's top edge and stops at the side controls: the same place;
        // and while a name is typed, the panel ends 8 above the keyboard.
        XCTAssertEqual(floatingPlace(widthClass: .regular, windowWidth: 867, windowHeight: 669, top: 0, leading: 0, trailing: 0), place)
        XCTAssertEqual(floatingPlace(widthClass: .regular, windowWidth: 867, windowHeight: 400, top: 0, leading: 0, trailing: 0)?.most, 384)
        // The column is the drawing's 360, a card Apple's 368.
        XCTAssertEqual(place.width - 2 * panel.margin, 360)
        XCTAssertEqual(place.width - 2 * panel.margin + 2 * FloatingPlace.cardReach, 368)
    }

    func testNoOtherWindowFloatsThePanel() {
        // Every iPhone and the closed Duo: a compact width, whatever the room.
        for (width, height) in [(402.0, 874.0), (375, 667), (466, 678), (874, 402), (951, 669)] {
            XCTAssertNil(floatingPlace(widthClass: .compact, windowWidth: width, windowHeight: height, top: 0, leading: 0, trailing: 0))
        }
        // The open Duo upright, or half of it beside another app: no room for the name on the map.
        XCTAssertNil(floatingPlace(widthClass: .regular, windowWidth: 669, windowHeight: 951, top: 0, leading: 0, trailing: 0))
        XCTAssertNil(floatingPlace(widthClass: .regular, windowWidth: 475, windowHeight: 669, top: 0, leading: 0, trailing: 0))
        XCTAssertNotNil(floatingPlace(widthClass: .regular, windowWidth: 716, windowHeight: 669, top: 0, leading: 0, trailing: 0))
        XCTAssertNil(floatingPlace(widthClass: .regular, windowWidth: 715, windowHeight: 669, top: 0, leading: 0, trailing: 0))
        // A window not measured yet.
        XCTAssertNil(floatingPlace(widthClass: .regular, windowWidth: 0, windowHeight: 0, top: 0, leading: 0, trailing: 0))
    }

    func testThePanelKeepsClearOfTheSafeAreasTopAndLeadingEdge() throws {
        let place = try XCTUnwrap(
            floatingPlace(widthClass: .regular, windowWidth: 951, windowHeight: 669, top: 24, leading: 30, trailing: 0)
        )
        XCTAssertEqual(place, FloatingPlace(x: 38, y: 32, width: 400, most: 629))
        // Its foot stays 8 above the window's.
        XCTAssertEqual(place.y + place.most, 661)
    }

    /// The same windows asked for in turn give the same places in turn: a fold and an unfold bring
    /// each pose its own place back.
    func testAFoldAndAnUnfoldGiveEachPoseItsPlaceBack() throws {
        let closed = panelPlace(shape: .outsideBeside, rest: .chance, windowHeight: 678, bottomInset: 34, safeWidth: 382)
        XCTAssertNil(try XCTUnwrap(closed).floating)
        XCTAssertEqual(open(), open())
        XCTAssertEqual(open(trailing: 0), open())
        XCTAssertEqual(closed, panelPlace(shape: .outsideBeside, rest: .chance, windowHeight: 678, bottomInset: 34, safeWidth: 382))
    }

    /// The Map tab's map opens in the room beside the panel: with the panel counted as the window's
    /// leading inset, the chosen school stands in the middle between the panel and the side controls.
    func testTheMapTabOpensBesideThePanel() throws {
        let place = try XCTUnwrap(open())
        let layout = MapLayout(width: 951, height: 669, top: 0, leading: place.end, bottom: 0, trailing: 84)
        let model = mapModel(MapInput(appearance: ResolvedAppearance.light, pairing: Pairing.standard, layout: layout))
        let school = MapPlace(lat: 41, lon: -84)
        let home = model.home(near: school)
        // The school's point right of the window's middle, in points: 512 a world tile at zoom 0.
        let right = (school.lon - home.lon) / 360 * 512 * pow(2, home.zoom)
        XCTAssertEqual(951 / 2 + right, (408 + 867) / 2, accuracy: 1)
        XCTAssertEqual(model.constrained(home), home)
    }

    func testTheGlassPanelsColorsAreTheDrawings() {
        XCTAssertEqual(Shadows.glassCard(in: .light), TokenColor(0xFFFFFF, alpha: 153))
        XCTAssertEqual(Shadows.glassCard(in: .dark), TokenColor(0xFFFFFF, alpha: 20))
        XCTAssertEqual(Shadows.glassGround(in: .light), TokenColor(0xF3F6FA))
        XCTAssertEqual(Shadows.glassGround(in: .dark), TokenColor(0x161616))
        XCTAssertEqual(Shadows.glassGrabber(in: .light), TokenColor(0x0D0E12, alpha: 46))
        XCTAssertEqual(Shadows.glassGrabber(in: .dark), TokenColor(0xFFFFFF, alpha: 84))
    }
}
