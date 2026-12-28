import XCTest
@testable import SnowlightCore

/// Where a panel over the map stands, and what a drag does to it (State/PanelHeights.swift).
final class PanelHeightsTests: XCTestCase {
    /// My School's panel on the iPhone 17 Pro, drawn at 260 over a tab bar 83 high.
    private let phone = PanelHeights.resting(at: 260, windowHeight: 874, bottomInset: 83, peek: PanelHeights.peek)

    /// The open iPhone Duo's panel with a page of 533 in it.
    private func open(_ tall: Double) throws -> PanelHeights {
        let place = try XCTUnwrap(
            floatingPlace(widthClass: .regular, windowWidth: 951, windowHeight: 669, top: 0, leading: 0, trailing: 84)
        )
        return PanelHeights.floating(place, holds: tall, peek: PanelHeights.peek)
    }

    func testEachPanelsPlaces() throws {
        XCTAssertEqual(phone.tops, [260, 681])
        // A small phone, whose panel already rests lower, and the closed Duo in both layouts.
        XCTAssertEqual(PanelHeights.resting(at: 240, windowHeight: 667, bottomInset: 49, peek: 110).tops, [240, 508])
        XCTAssertEqual(PanelHeights.resting(at: 140, windowHeight: 678, bottomInset: 34, peek: 110).tops, [140, 534])
        // The open Duo: a page as tall as the panel can be, one shorter, and the saved schools
        // alone: the same low place.
        for tall in [900.0, 533, 268] {
            XCTAssertEqual(try open(tall).tops, [8, 551])
        }
        // Pick: as drawn, and where it stands while a name is typed.
        XCTAssertEqual(PanelHeights.picking(windowHeight: 874, topInset: 62, outside: false).tops, [68, 302])
        XCTAssertEqual(PanelHeights.picking(windowHeight: 667, topInset: 20, outside: false).tops, [26, 95])
        XCTAssertEqual(PanelHeights.picking(windowHeight: 678, topInset: 0, outside: true).tops, [6, 200])
    }

    /// A panel with nowhere to go has one place, and so no grabber.
    func testAPanelWithOnePlaceHasNoGrabber() throws {
        XCTAssertTrue(phone.moves)
        XCTAssertFalse(try open(150).moves)
        XCTAssertFalse(try open(0).moves)
        // Text so large that what it shows at its lowest is all there is room for.
        XCTAssertFalse(PanelHeights.resting(at: 260, windowHeight: 874, bottomInset: 83, peek: 480).moves)
        XCTAssertFalse(PanelHeights.resting(at: 260, windowHeight: 874, bottomInset: 83, peek: 900).moves)
        // A window so short that Pick's drawn place is the top one: it stands as drawn.
        XCTAssertEqual(PanelHeights.picking(windowHeight: 640, topInset: 60, outside: false).tops, [110])
        XCTAssertEqual(PanelHeights(highest: 10, others: [.nan, .infinity, 40, 200, 230]).tops, [10, 200])
    }

    /// Under a finger the panel is where the finger is, and never past its places.
    func testAFingerNeverTakesItOffTheScreen() {
        XCTAssertEqual(phone.held(400), 400)
        XCTAssertEqual(phone.held(-900), 260)
        XCTAssertEqual(phone.held(5_000), 681)
        XCTAssertEqual(phone.held(.nan), 260)
    }

    func testLetGoItSettlesOnTheNearest() {
        XCTAssertEqual(phone.settled(300, speed: 0), 260)
        XCTAssertEqual(phone.settled(470, speed: 100), 260)
        XCTAssertEqual(phone.settled(471, speed: -100), 681)
        XCTAssertEqual(phone.settled(9_999, speed: 0), 681)
        let three = PanelHeights(highest: 60, others: [300, 700])
        XCTAssertEqual([60, 170, 190, 480, 520, 700].map { three.settled($0, speed: 0) }, [60, 60, 300, 300, 700, 700])
    }

    /// A flick goes the way it was thrown, one place on, from wherever the finger left the panel.
    func testThrownItGoesTheWayItWasThrown() {
        XCTAssertEqual(phone.settled(290, speed: 900), 681)
        XCTAssertEqual(phone.settled(650, speed: -900), 260)
        XCTAssertEqual(phone.settled(681, speed: 900), 681)
        XCTAssertEqual(phone.settled(260, speed: -900), 260)
        let three = PanelHeights(highest: 60, others: [300, 700])
        XCTAssertEqual(three.settled(100, speed: 2_000), 300)
        XCTAssertEqual(three.settled(330, speed: 400), 700)
        XCTAssertEqual(three.settled(690, speed: -400), 300)
        XCTAssertEqual(three.settled(300, speed: -400), 60)
    }

    /// A finger that moves the panel, stops to look and lets go has not thrown it, whatever speed the
    /// pan still tells of its last move: the panel goes back to the nearest place.
    func testAFingerThatStoodStillThrowsNothing() {
        func letGo(_ top: Double, _ speed: Double, stood: Double) -> Double {
            return phone.settled(top, speed: PanelHeights.thrown(at: speed, stood: stood))
        }
        // Up by 60 and held for half a second, at a speed that would have thrown it.
        XCTAssertEqual(letGo(621, -750, stood: 0.5), 681)
        XCTAssertEqual(letGo(621, -750, stood: 0.01), 260)
        XCTAssertEqual(letGo(320, 750, stood: 0.5), 260)
        XCTAssertEqual(letGo(320, 750, stood: 0.01), 681)
        XCTAssertEqual(PanelHeights.thrown(at: -750, stood: 0), -750)
        XCTAssertEqual(PanelHeights.thrown(at: -750, stood: 0.1), -750)
        XCTAssertEqual(PanelHeights.thrown(at: -750, stood: 0.11), 0)
        XCTAssertEqual(PanelHeights.thrown(at: .infinity, stood: 0), 0)
        XCTAssertEqual(PanelHeights.thrown(at: 750, stood: .nan), 0)
    }

    func testATapTurnsItOver() {
        XCTAssertEqual(phone.turned(from: 260), 681)
        XCTAssertEqual(phone.turned(from: 681), 260)
        XCTAssertEqual(PanelHeights(highest: 60, others: []).turned(from: 60), 60)
    }

    /// Whose a drag is: a pull down at the content's top is the panel's, everything else the
    /// content's where it has more to show, and by the grabber always the panel's.
    func testADragIsThePanelsOrItsContents() throws {
        let pick = PanelHeights.picking(windowHeight: 874, topInset: 62, outside: false)
        func takes(down: Bool, from: Double = 500, at top: Double, scrolled: Double = 0, more: Double = 400) -> Bool {
            return pick.takes(down: down, from: from, at: top, scrolled: scrolled, more: more)
        }
        XCTAssertTrue(takes(down: true, at: 68), "a pull down at the list's own top")
        XCTAssertFalse(takes(down: true, at: 68, scrolled: 40), "the list scrolls back first")
        XCTAssertFalse(takes(down: false, at: 68), "up at the highest: the list scrolls")
        XCTAssertFalse(takes(down: true, at: 302), "nothing is lower")
        XCTAssertTrue(takes(down: false, from: 320, at: 302), "by its grabber it comes up")
        XCTAssertTrue(takes(down: true, from: 100, at: 68, scrolled: 40), "and goes down, wherever the list is")
        // With nowhere to go that way it is held where it is, and the touch ends as no tap; just under the
        // grabber the list scrolls.
        XCTAssertTrue(takes(down: true, from: 320, at: 302))
        XCTAssertTrue(takes(down: false, from: 90, at: 68))
        XCTAssertFalse(takes(down: false, from: 100, at: 68))
        XCTAssertEqual(pick.held(302 + 90), 302)
        XCTAssertEqual(pick.settled(302 + 90, speed: 900), 302)
        // At its lowest place there is no list to scroll through: a pull up anywhere raises it; and
        // between them only where the list has no more to show.
        XCTAssertTrue(takes(down: false, at: 302))
        let three = PanelHeights(highest: 60, others: [300, 700])
        XCTAssertFalse(three.takes(down: false, from: 500, at: 300, scrolled: 0, more: 400))
        XCTAssertTrue(three.takes(down: false, from: 500, at: 300, scrolled: 0, more: 0))
        // My School at its rest: up is the page's own scroll, down lets the panel down.
        XCTAssertFalse(phone.takes(down: false, from: 500, at: 260, scrolled: 0, more: 90))
        XCTAssertTrue(phone.takes(down: true, from: 500, at: 260, scrolled: 0, more: 90))
        XCTAssertFalse(phone.takes(down: true, from: 500, at: 260, scrolled: 90, more: 90))
        XCTAssertTrue(phone.takes(down: false, from: 700, at: 681, scrolled: 0, more: 90))
        XCTAssertTrue(phone.takes(down: true, from: 700, at: 681, scrolled: 0, more: 90))
        XCTAssertFalse(phone.takes(down: true, from: 740, at: 681, scrolled: 0, more: 90))
        // One with a single place takes nothing.
        XCTAssertFalse(try open(100).takes(down: true, from: 9, at: 8, scrolled: 0, more: 0))
    }

    /// The scroll that lifts My School's panel stops at its rest or at the top of the screen, and
    /// past that is free.
    func testAScrollStopsWhereThePanelStands() {
        func lands(_ now: Double, _ next: Double, _ top: Double = 180) -> Double {
            return PanelHeights.landing(from: now, to: next, top: top)
        }
        XCTAssertEqual(lands(30, 40), 0)
        XCTAssertEqual(lands(100, 100), 180)
        XCTAssertEqual(lands(20, 171), 180, "thrown up")
        XCTAssertEqual(lands(170, 10), 0, "thrown down")
        XCTAssertEqual(lands(20, 900), 180, "a throw from between the two stops at the top")
        XCTAssertEqual(lands(200, 640), 640, "past it the page scrolls freely")
        XCTAssertEqual(lands(400, -300), 180, "and back down it stops there first")
        XCTAssertEqual(lands(180, 180), 180)
        XCTAssertEqual(lands(0, 0, 0), 0, "nothing to lift it for")
        XCTAssertEqual(lands(0, 12, 20), 20)
        XCTAssertEqual(lands(0, 55, -4), 55)
    }

    /// What a tap brought on the page of an iPhone 17 Pro, whose tab bar begins 791 points down and whose panel is at the
    /// top of the screen 220 up: over the bar it stays, else the page goes up so far that it is.
    func testWhatATapBringsIsShownWhole() {
        func goes(_ foot: Double, _ scrolled: Double = 0, room: Double = 791, top: Double = 220) -> Double? {
            return PanelHeights.showing(foot: foot, room: room, scrolled: scrolled, top: top)
        }
        XCTAssertNil(goes(739))
        XCTAssertNil(goes(791))
        XCTAssertEqual(goes(861), 220, "to the top of the screen, never between")
        XCTAssertNil(goes(861, 220), "and there it stays")
        XCTAssertNil(goes(861, 70))
        XCTAssertEqual(goes(861, 40), 220)
        XCTAssertEqual(goes(1200), 409, "as far as it takes")
        XCTAssertEqual(goes(1200, 220), 409)
        XCTAssertNil(goes(1200, 640), "a page scrolled past it stays too")
        XCTAssertEqual(goes(861, top: 90), 90, "a short page goes to its end")
        XCTAssertEqual(goes(700, room: 653, top: 0), 47, "a panel that floats stands where it is")
        XCTAssertNil(goes(0), "nothing was brought")
        XCTAssertNil(goes(900, room: Double.infinity, top: 0), "a page that never asks")
    }

    func testTheGrabbersWords() {
        XCTAssertEqual(PanelGrip.label(lowers: true).drawnString, "Lower the panel")
        XCTAssertEqual(PanelGrip.label(lowers: false).drawnString, "Raise the panel")
    }
}
