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

    // My School's panel over the one map -------------------------------------------------------------------------------

    /// Its places on the usual phone with three saved schools and "Add a school": the page, the list, the row.
    private let mine = PanelHeights.onMap(rest: 260, list: 461, row: PanelRow.height(box: 38), windowHeight: 874, bottomInset: 83)

    func testMySchoolsPlacesOverTheMap() {
        func tops(_ rest: Double, _ list: Double?, _ height: Double = 874, _ bottom: Double = 83, box: Double = 38) -> [Double] {
            return PanelHeights.onMap(rest: rest, list: list, row: PanelRow.height(box: box), windowHeight: height, bottomInset: bottom).tops
        }
        XCTAssertEqual(PanelRow.height(box: 38), 94, "the drawing's, with room to spare")
        XCTAssertEqual(PanelRow.height(box: .nan), 94)
        XCTAssertEqual(PanelRow.height(box: 99.4), 132, "in whole points")
        XCTAssertEqual(tops(260, 461), [260, 461, 697])
        // The other two rests, and one saved school, which has no list.
        XCTAssertEqual(tops(240, 461), [240, 461, 697])
        XCTAssertEqual(tops(288, 523), [288, 523, 697])
        XCTAssertEqual(tops(260, nil), [260, 697])
        // The small phone, and the closed Duo with either inset at its foot.
        XCTAssertEqual(tops(240, nil, 667, 49), [240, 524])
        XCTAssertEqual(tops(140, 410, 678, 34), [140, 410, 550])
        XCTAssertEqual(tops(140, 410, 678, 21), [140, 410, 563])
        // Words taller than the drawing's take the row up with them, and never past the middle of the window.
        XCTAssertEqual(tops(260, 461, box: 100), [260, 461, 659])
        XCTAssertEqual(tops(260, nil, box: 700), [260, 437])
        // On every phone, whatever is saved and however large the text, the row can be come to and the list where it is a place.
        for phone in MapSheetPlaceTests.phones {
            for box in [38.0, 62, 90, 160, 320, 900] {
                let what = "\(phone.width) x \(phone.height), \(box)"
                let low = PanelHeights.lowered(row: PanelRow.height(box: box), windowHeight: phone.height, bottomInset: phone.bottom)
                XCTAssertGreaterThanOrEqual(low, phone.height / 2, what)
                for list in [nil, phone.height / 2, low - 60, low - 59, low + 20, 270] {
                    let all = PanelHeights.onMap(rest: 260, list: list, row: PanelRow.height(box: box), windowHeight: phone.height, bottomInset: phone.bottom)
                    XCTAssertEqual(all.lowest, low, what)
                    XCTAssertEqual(all.top(of: .row), low, what)
                    XCTAssertEqual(all.highest, 260, what)
                    XCTAssertEqual(all.tops.count, list.map { $0 - 260 >= 60 && low - $0 >= 60 } == true ? 3 : 2, what)
                }
            }
        }
    }

    /// The smallest iPhone with its display zoomed, and the largest text: under a rest of 237 the row would stand
    /// 47 lower, too near to be a place, and the panel could not be let down. It stands 60 under it instead.
    func testTheRowIsNeverLeftOut() throws {
        func onMap(_ rest: Double, list: Double? = nil, box: Double, _ height: Double = 568, _ bottom: Double = 49) -> PanelHeights {
            return PanelHeights.onMap(rest: rest, list: list, row: PanelRow.height(box: box), windowHeight: height, bottomInset: bottom)
        }
        // By the page's own place there.
        let rests = [MySchoolModel.PanelRest.statusOnly, .details, .chance].map {
            panelPlace(shape: .bottomBar, rest: $0, windowHeight: 568, bottomInset: 49, safeWidth: 320)?.clear(ofTop: 20).rest
        }
        // All three rest where the map under the dot has given way to its least (PanelPlace.clear), so none is as low as the 237 below.
        XCTAssertEqual(rests, [196, 196, 196])
        XCTAssertEqual([203, 260].map { PanelHeights.lowered(row: PanelRow.height(box: $0), windowHeight: 568, bottomInset: 49) }, [284, 284])
        for box in [203.0, 260] {
            for list: Double? in [nil, 260, 284, 290, 297, 350] {
                let all = onMap(237, list: list, box: box)
                XCTAssertEqual(all.tops, [237, 297], "\(box), \(String(describing: list))")
                XCTAssertTrue(all.moves)
                XCTAssertEqual(PanelStop.allCases.map { all.top(of: $0) }, [237, 297, 297])
                XCTAssertEqual([all.stop(at: 237), all.stop(at: 297)], [PanelStop.page, PanelStop.row])
                XCTAssertEqual([all.turned(from: 237), all.turned(from: 297)], [297, 237])
                let up = all.shown(at: 237)
                let down = all.shown(at: 297)
                XCTAssertEqual([up.page, up.row, down.page, down.row], [1, 0, 0, 1], "each whole at its own place")
            }
        }
        // Where the row has its room it stands as it did, and the list between.
        XCTAssertEqual(onMap(237, list: 300, box: 38).tops, [237, 300, 425])
        XCTAssertEqual(onMap(237, box: 190).tops, [237, 297])
        XCTAssertEqual(onMap(237, box: 189).tops, [237, 298])
        // In whole points, as its height is, and so never a hair too near.
        for rest in stride(from: 224.0, through: 290, by: 0.1) {
            let all = onMap(rest, box: 260)
            XCTAssertEqual(all.tops.count, 2, "\(rest)")
            XCTAssertEqual(all.lowest, max(284, (rest + 60).rounded(.up)), "\(rest)")
        }
        // Never under the tab bar's own top, where nothing of it would be seen: no window the app has is so short.
        XCTAssertEqual(onMap(455, box: 260).tops, [455, 515])
        XCTAssertEqual(onMap(459, box: 260).tops, [459, 519])
        XCTAssertEqual(onMap(470, box: 260).tops, [470])
        // On every phone, by the page's own three rests and however large the text, there is a row, and it is in the window.
        for phone in MapSheetPlaceTests.phones {
            for kind in [MySchoolModel.PanelRest.statusOnly, .details, .chance] {
                let rest = try XCTUnwrap(panelPlace(
                    shape: phone.shape, rest: kind, windowHeight: phone.height, bottomInset: phone.bottom, safeWidth: phone.width - phone.trailing
                )?.clear(ofTop: phone.top).rest)
                for box in stride(from: 38.0, through: 900, by: 7) {
                    let all = onMap(rest, box: box, phone.height, phone.bottom)
                    let what = "\(phone.width) x \(phone.height), \(kind), \(box)"
                    XCTAssertEqual(all.tops.count, 2, what)
                    XCTAssertGreaterThanOrEqual(all.lowest, rest + 60, what)
                    XCTAssertLessThanOrEqual(all.lowest, phone.height - phone.bottom - 94, what)
                }
            }
        }
    }

    /// Which place it is at; and after a fold, or with one school left, a list that is not there is the row.
    func testAMissingListIsTheRow() {
        let two = PanelHeights.onMap(rest: 260, list: nil, row: 94, windowHeight: 874, bottomInset: 83)
        XCTAssertEqual(PanelStop.allCases.map { mine.top(of: $0) }, [260, 461, 697])
        XCTAssertEqual(PanelStop.allCases.map { two.top(of: $0) }, [260, 697, 697])
        XCTAssertEqual(PanelStop.allCases.map { mine.stop(at: mine.top(of: $0)) }, PanelStop.allCases)
        XCTAssertEqual([260, 350, 461, 570, 590, 697, 900].map { mine.stop(at: $0) }, [.page, .page, .list, .list, .row, .row, .row])
        XCTAssertEqual([0, 260, 461, 697].map { two.stop(at: $0) }, [.page, .page, .page, .row])
        // One place alone is the page's.
        let one = PanelHeights(highest: 260, others: [])
        XCTAssertEqual(one.stop(at: 260), .page)
        XCTAssertEqual(PanelStop.allCases.map { one.top(of: $0) }, [260, 260, 260])
    }

    /// The page goes and what is under it comes in the last 60 points before its place: never two of them whole, and
    /// never less than one whole panel of words in sum.
    func testWhatItShowsGoesByItsTopEdge() {
        let two = PanelHeights.onMap(rest: 260, list: nil, row: 94, windowHeight: 874, bottomInset: 83)
        func shown(_ top: Double, _ heights: PanelHeights) -> [Double] {
            let part = heights.shown(at: top)
            return [part.page, part.list, part.row]
        }
        XCTAssertEqual([260, 401, 431, 461].map { shown($0, mine) }, [[1, 0, 0], [1, 0, 0], [0.5, 0.5, 0], [0, 1, 0]])
        XCTAssertEqual([637, 667, 697, 900].map { shown($0, mine) }, [[0, 1, 0], [0, 0.5, 0.5], [0, 0, 1], [0, 0, 1]])
        XCTAssertEqual([260, 461, 637, 667, 697].map { shown($0, two) }, [[1, 0, 0], [1, 0, 0], [1, 0, 0], [0.5, 0, 0.5], [0, 0, 1]])
        XCTAssertEqual(shown(260, PanelHeights(highest: 260, others: [])), [1, 0, 0], "one place: its page")
        for top in stride(from: 200.0, through: 760, by: 7) {
            for heights in [mine, two] {
                XCTAssertEqual(shown(top, heights).reduce(0, +), 1, accuracy: 1e-9, "\(top)")
                XCTAssertGreaterThanOrEqual(shown(top, heights).min() ?? -1, 0, "\(top)")
            }
        }
    }

    /// Up from the row it stops at the list, unless it is thrown hard: then the page comes at once. Down it stops at each.
    func testAHardThrowPassesTheList() {
        XCTAssertEqual([-400, -1_200, -1_500].map { mine.settled(697, speed: $0) }, [461, 461, 260])
        XCTAssertEqual([-400, -1_200, -1_500].map { mine.settled(461, speed: $0) }, [260, 260, 260])
        XCTAssertEqual(mine.settled(600, speed: -1_500), 260, "from wherever the finger let go")
        XCTAssertEqual([400, 1_500].map { mine.settled(260, speed: $0) }, [461, 461])
        XCTAssertEqual([mine.settled(560, speed: 0), mine.settled(600, speed: 0)], [461, 697], "a slow pull: the nearest")
        // A tap on the grabber passes the list too.
        XCTAssertEqual([260, 461, 697].map { mine.turned(from: $0) }, [697, 697, 260])
    }

    /// In the list a pull up brings the next school while one is still under its foot, and then lifts the panel.
    func testAPullInTheListScrollsItFirst() {
        func takes(down: Bool, scrolled: Double, more: Double, at top: Double = 461) -> Bool {
            return mine.takes(down: down, from: top + 200, at: top, scrolled: scrolled, more: more)
        }
        // Three schools and "Add a school" are all in view.
        XCTAssertTrue(takes(down: false, scrolled: 0, more: 0))
        XCTAssertTrue(takes(down: true, scrolled: 0, more: 0))
        // Of five the last is 62 under the foot.
        XCTAssertFalse(takes(down: false, scrolled: 0, more: 62), "the fifth school comes")
        XCTAssertFalse(takes(down: false, scrolled: 30, more: 62))
        XCTAssertTrue(takes(down: false, scrolled: 62, more: 62), "it is there: the panel goes up")
        XCTAssertFalse(takes(down: true, scrolled: 62, more: 62), "down the list scrolls back first")
        XCTAssertTrue(takes(down: true, scrolled: 0, more: 62))
        // By the grabber always the panel's; and from the row a pull anywhere lifts it, though there is a list to scroll.
        XCTAssertTrue(mine.takes(down: false, from: 480, at: 461, scrolled: 0, more: 62))
        XCTAssertTrue(mine.takes(down: false, from: 760, at: 697, scrolled: 0, more: 62))
    }

    func testTheGrabbersWords() {
        XCTAssertEqual(PanelGrip.label(lowers: true).drawnString, "Lower the panel")
        XCTAssertEqual(PanelGrip.label(lowers: false).drawnString, "Raise the panel")
    }
}
