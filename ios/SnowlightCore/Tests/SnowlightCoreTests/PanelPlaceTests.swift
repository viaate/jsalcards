import XCTest
@testable import SnowlightCore

/// The panel's shape for each phone and pose, and its place on the two measured rooms: the
/// iPhone 17 Pro (874 high, a bottom inset of 83 where the tab bar runs, 402 wide) and the
/// closed iPhone Duo (678 high, a bottom inset of 34, a safe area 382 wide on the simulator
/// and 373 on the mock-up), as approved draft 3 and its Duo mock-ups draw them (build spec
/// 2.0 and geometry-r2.out). Written cases.
final class PanelPlaceTests: XCTestCase {
    func testTheShapeOfEachPhoneAndPose() {
        XCTAssertEqual(PanelShape.allCases, [.bottomBar, .outsideBeside, .outsideUnder])
        // An iPhone: no outside screen.
        XCTAssertEqual(panelShape(outsideScreen: nil, widthClass: .compact), .bottomBar)
        XCTAssertEqual(panelShape(outsideScreen: nil, widthClass: .regular), .bottomBar)
        // The closed Duo, each layout.
        XCTAssertEqual(panelShape(outsideScreen: .besideTheMap, widthClass: .compact), .outsideBeside)
        XCTAssertEqual(panelShape(outsideScreen: .underTheControls, widthClass: .compact), .outsideUnder)
        // The open Duo, whichever layout is kept.
        for kept in OutsideScreenChoice.allCases {
            XCTAssertEqual(panelShape(outsideScreen: kept, widthClass: .regular), .bottomBar, "\(kept)")
        }
    }

    func testTheIPhoneRestsWhereTheDraftDrawsIt() {
        // Status only: H:14 (260), H:156 with DY 4 (151); H:16 (20); CSS:221 (183 + 18); JS:183.
        XCTAssertEqual(
            panelPlace(shape: .bottomBar, rest: .statusOnly, windowHeight: 874, bottomInset: 83, safeWidth: 402),
            PanelPlace(rest: 260, markerX: 175, markerY: 151, margin: 20, trailing: 20, grabberCentre: 201,
                       calloutFrom: 16, calloutTo: 386)
        )
        // Details known: H:15 (240), H:156 with DY -7 (140).
        XCTAssertEqual(
            panelPlace(shape: .bottomBar, rest: .details, windowHeight: 874, bottomInset: 83, safeWidth: 402),
            PanelPlace(rest: 240, markerX: 175, markerY: 140, margin: 20, trailing: 20, grabberCentre: 201,
                       calloutFrom: 16, calloutTo: 386)
        )
    }

    /// The map's credit has the callout's whole width on an iPhone, under the marker; on the closed Duo, whose
    /// marker is as near the panel as 30, it stands beside it.
    func testTheRoomOfTheMapsCredit() throws {
        for rest in [MySchoolModel.PanelRest.statusOnly, .details, .chance] {
            let phone = try XCTUnwrap(panelPlace(shape: .bottomBar, rest: rest, windowHeight: 874, bottomInset: 83, safeWidth: 402))
            XCTAssertEqual(phone.creditRoom, 370, "\(rest)")
            XCTAssertEqual(phone.creditLineRoom, 370, "\(rest)")
            for shape in [PanelShape.outsideBeside, .outsideUnder] {
                let duo = try XCTUnwrap(panelPlace(shape: shape, rest: rest, windowHeight: 678, bottomInset: 34, safeWidth: 382))
                XCTAssertEqual(duo.creditRoom, 170, "\(rest) \(shape)")
                XCTAssertLessThan(duo.markerX + 17, duo.calloutTo - duo.creditRoom, "\(rest) \(shape)")
                // One line stands under the marker where the page rests low enough for it.
                let fits: Bool = duo.rest - duo.markerY >= 49
                XCTAssertEqual(duo.creditLineRoom, fits ? 350 : 170, "\(rest) \(shape)")
            }
        }
    }

    func testTheClosedDuoRestsWhereTheMockUpsDrawIt() {
        // Beside the map, status only: DUO:68 (140), DUO:125 (87); DUO:76 (16); DCSS:18; DJS pinIn.
        XCTAssertEqual(
            panelPlace(shape: .outsideBeside, rest: .statusOnly, windowHeight: 678, bottomInset: 34, safeWidth: 382),
            PanelPlace(rest: 140, markerX: 175, markerY: 87, margin: 16, trailing: 16, grabberCentre: 191,
                       calloutFrom: 16, calloutTo: 366)
        )
        // Beside the map, details known: DUOD:77 (114), DUOD:131 (84).
        XCTAssertEqual(
            panelPlace(shape: .outsideBeside, rest: .details, windowHeight: 678, bottomInset: 34, safeWidth: 382),
            PanelPlace(rest: 114, markerX: 175, markerY: 84, margin: 16, trailing: 16, grabberCentre: 191,
                       calloutFrom: 16, calloutTo: 366)
        )
        // Under the controls, status only: DUOB:72 (134), DUOB:135 (85); DUOB:81, :82, :86.
        XCTAssertEqual(
            panelPlace(shape: .outsideUnder, rest: .statusOnly, windowHeight: 678, bottomInset: 34, safeWidth: 382),
            PanelPlace(rest: 134, markerX: 175, markerY: 85, margin: 16, trailing: 16, grabberCentre: 191,
                       calloutFrom: 16, calloutTo: 366)
        )
        // On the mock-up's 373 pt: the grabber 168.5 to 204.5 (DUOB:81), the callout kept to
        // 16 to 357 (pinIn(..., 0, 373)).
        let mockUp = panelPlace(shape: .outsideUnder, rest: .statusOnly, windowHeight: 678, bottomInset: 34, safeWidth: 373)
        XCTAssertEqual(mockUp?.grabberCentre, 186.5)
        XCTAssertEqual(mockUp?.calloutTo, 357)
    }

    /// Under the chance (route step 6), the panel rests where sheet D's D1 and D1b draw it, the
    /// approved chance page's place: on the iPhone at 288 with the dot at 147 (HC:9, :83; D1:12,
    /// :70), 503 above the tab bar's top, which moves it as it moves the others; on the closed
    /// Duo where the status-only page rests, Beside the map at 140 with the dot at 87 (DUOC:43,
    /// :97; sheet D's duo-d1-chance) and Under the controls at 134 with the dot at 85 (sheet D's
    /// duo-b-d1-chance, the B mock-up's own place, DUOB:72, :135).
    func testTheChanceRestsWhereSheetDDrawsIt() {
        XCTAssertEqual(
            panelPlace(shape: .bottomBar, rest: .chance, windowHeight: 874, bottomInset: 83, safeWidth: 402),
            PanelPlace(rest: 288, markerX: 175, markerY: 147, margin: 20, trailing: 20, grabberCentre: 201,
                       calloutFrom: 16, calloutTo: 386)
        )
        XCTAssertEqual(panelPlace(shape: .bottomBar, rest: .chance, windowHeight: 874, bottomInset: 93, safeWidth: 402)?.rest, 278)
        XCTAssertEqual(
            panelPlace(shape: .outsideBeside, rest: .chance, windowHeight: 678, bottomInset: 34, safeWidth: 382),
            panelPlace(shape: .outsideBeside, rest: .statusOnly, windowHeight: 678, bottomInset: 34, safeWidth: 382)
        )
        XCTAssertEqual(
            panelPlace(shape: .outsideBeside, rest: .chance, windowHeight: 678, bottomInset: 34, safeWidth: 382),
            PanelPlace(rest: 140, markerX: 175, markerY: 87, margin: 16, trailing: 16, grabberCentre: 191,
                       calloutFrom: 16, calloutTo: 366)
        )
        XCTAssertEqual(
            panelPlace(shape: .outsideUnder, rest: .chance, windowHeight: 678, bottomInset: 34, safeWidth: 382),
            PanelPlace(rest: 134, markerX: 175, markerY: 85, margin: 16, trailing: 16, grabberCentre: 191,
                       calloutFrom: 16, calloutTo: 366)
        )
    }

    /// Under the controls with a details line, which no draft draws (RD-19), rests where the
    /// status-only page rests there (route step 13), and every shape has a place for every rest.
    func testUnderTheControlsWithDetailsRestsAsTheStatusAlone() {
        XCTAssertEqual(
            panelPlace(shape: .outsideUnder, rest: .details, windowHeight: 678, bottomInset: 34, safeWidth: 382),
            PanelPlace(rest: 134, markerX: 175, markerY: 85, margin: 16, trailing: 16, grabberCentre: 191,
                       calloutFrom: 16, calloutTo: 366)
        )
        for shape in PanelShape.allCases {
            for rest in [MySchoolModel.PanelRest.statusOnly, .details, .chance] {
                XCTAssertNotNil(panelPlace(shape: shape, rest: rest, windowHeight: 678, bottomInset: 34, safeWidth: 382), "\(shape), \(rest)")
            }
        }
    }

    func testOnlyTheBottomBarsRoomEndsAtTheBottomInset() {
        // The tab bar's top moves the panel with it.
        let higher = panelPlace(shape: .bottomBar, rest: .statusOnly, windowHeight: 874, bottomInset: 93, safeWidth: 402)
        XCTAssertEqual(higher?.rest, 250)
        XCTAssertEqual(higher?.markerY, 141)
        // On the closed Duo the room ends at the window's bottom, whatever the inset.
        for inset in [0.0, 21, 34] {
            XCTAssertEqual(
                panelPlace(shape: .outsideBeside, rest: .statusOnly, windowHeight: 678, bottomInset: inset, safeWidth: 382)?.rest,
                140, "inset \(inset)"
            )
            XCTAssertEqual(
                panelPlace(shape: .outsideUnder, rest: .statusOnly, windowHeight: 678, bottomInset: inset, safeWidth: 382)?.rest,
                134, "inset \(inset)"
            )
        }
    }

    /// A window with room for the drawn rest keeps it: the iPhone 17 Pro (62 at its top) and the
    /// closed Duo (0), at every rest. A shorter one has the dot lower, by what the callout (38
    /// high, 30 over the dot) needs under the top, and the panel only where less than 100 of map would be left under the dot: the open Duo on its side, where the dot would
    /// stand above the window, and a small iPhone, where the callout would reach the time.
    func testAShortWindowHasTheCalloutClearAndThePanelNoLowerThanItMustBe() throws {
        let rests = [MySchoolModel.PanelRest.statusOnly, .details, .chance]
        for rest in rests {
            let phone = try XCTUnwrap(panelPlace(shape: .bottomBar, rest: rest, windowHeight: 874, bottomInset: 83, safeWidth: 402))
            XCTAssertEqual(phone.clear(ofTop: 62), phone, "\(rest)")
            for shape in [PanelShape.outsideBeside, .outsideUnder] {
                if let closed = panelPlace(shape: shape, rest: rest, windowHeight: 678, bottomInset: 34, safeWidth: 382) {
                    XCTAssertEqual(closed.clear(ofTop: 0), closed, "\(shape), \(rest)")
                }
            }
        }
        let open = try XCTUnwrap(panelPlace(shape: .bottomBar, rest: .chance, windowHeight: 669, bottomInset: 21, safeWidth: 867))
        XCTAssertEqual(open.markerY, 4)
        XCTAssertEqual(
            open.clear(ofTop: 0),
            PanelPlace(rest: 176, markerX: 175, markerY: 76, margin: 20, trailing: 20, grabberCentre: 433.5,
                       calloutFrom: 16, calloutTo: 851)
        )
        for (height, top, bottom) in [(812.0, 50.0, 83.0), (667, 20, 49), (669, 24, 83)] {
            for rest in rests {
                let drawn = try XCTUnwrap(panelPlace(shape: .bottomBar, rest: rest, windowHeight: height, bottomInset: bottom, safeWidth: 375))
                let kept = drawn.clear(ofTop: top)
                XCTAssertGreaterThanOrEqual(kept.markerY - 30 - 38, top + 8, "\(height), \(rest)")
                XCTAssertGreaterThanOrEqual(kept.rest - kept.markerY, 100, "\(height), \(rest)")
                XCTAssertGreaterThanOrEqual(kept.rest, drawn.rest, "\(height), \(rest)")
                XCTAssertTrue(kept.rest == drawn.rest || kept.rest - kept.markerY == 100, "\(height), \(rest)")
                XCTAssertLessThan(kept.rest, height / 2, "\(height), \(rest)")
            }
        }
        // On the smallest iPhone the phrase of "How cooked are you" is over the tab bar on a storm evening.
        let small = try XCTUnwrap(panelPlace(shape: .bottomBar, rest: .chance, windowHeight: 667, bottomInset: 49, safeWidth: 375))
        XCTAssertEqual(small.clear(ofTop: 20).rest, 196)
    }

    /// The season card M1 draws (no chance card, no strip) lands where the build spec
    /// measured it (2.0's table, geometry-r2.out), from the rest and the lengths of Bands.
    func testTheSeasonCardLandsWhereTheSpecMeasuredIt() throws {
        let above = [Band.contentTop, .topRow, .nameGap, .nameLine, .heroGap, .statusLine, .dayGap, .dayLine]
            .map { Bands.length($0) }
            .reduce(0, +)
        let details = Bands.length(.detailsGap) + Bands.length(.detailsLine)
        let card = [Band.cardTop, .keyLine, .countsGap, .countsLine, .cardBottom]
            .map { Bands.length($0) }
            .reduce(0, +)
        let rooms: [(PanelShape, Bool, Double, Double, Double, Double, Double)] = [
            (.bottomBar, false, 874, 83, 402, 475, 547),
            (.bottomBar, true, 874, 83, 402, 478, 550),
            (.outsideBeside, false, 678, 34, 382, 355, 427),
            (.outsideBeside, true, 678, 34, 382, 352, 424),
            (.outsideUnder, false, 678, 34, 382, 349, 421),
        ]
        for (shape, known, height, inset, width, top, bottom) in rooms {
            let place = try XCTUnwrap(panelPlace(shape: shape, rest: known ? .details : .statusOnly, windowHeight: height, bottomInset: inset,
                                                 safeWidth: width))
            let gap = known ? details + Bands.length(.cardGapAfterDetails) : Bands.length(.cardGap)
            XCTAssertEqual(place.rest + above + gap, top, "\(shape), details \(known)")
            XCTAssertEqual(place.rest + above + gap + card, bottom, "\(shape), details \(known)")
        }
    }

    /// The map behind a panel at rest ends a little below the panel's top edge, far above where the panel
    /// stands when it is let down; from then on it is drawn to the window's foot.
    func testTheMapReachesTheFootOnceThePanelIsLetDown() throws {
        let phone = try XCTUnwrap(panelPlace(shape: .bottomBar, rest: .statusOnly, windowHeight: 874, bottomInset: 83, safeWidth: 402))
        let foot = try XCTUnwrap(phone.mapFoot(shape: .bottomBar, isFree: false))
        XCTAssertEqual(foot, phone.rest + 76)
        XCTAssertLessThan(foot, PanelHeights.resting(at: phone.rest, windowHeight: 874, bottomInset: 83, peek: PanelHeights.peek).lowest)
        XCTAssertNil(phone.mapFoot(shape: .bottomBar, isFree: true))
        // The closed Duo's two layouts, and the open one, where the panel floats.
        let closed = try XCTUnwrap(panelPlace(shape: .outsideUnder, rest: .statusOnly, windowHeight: 678, bottomInset: 34, safeWidth: 382))
        XCTAssertEqual(closed.mapFoot(shape: .outsideUnder, isFree: false), closed.rest + 76)
        XCTAssertNil(closed.mapFoot(shape: .outsideUnder, isFree: true))
        XCTAssertNil(closed.mapFoot(shape: .outsideBeside, isFree: false))
        let floating = try XCTUnwrap(floatingPlace(widthClass: .regular, windowWidth: 951, windowHeight: 669, top: 0, leading: 0, trailing: 84))
        XCTAssertNil(PanelPlace(floating: floating, windowWidth: 951, windowHeight: 669, trailing: 84).mapFoot(shape: .bottomBar, isFree: false))
    }
}
