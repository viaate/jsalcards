// The heights a panel over the map can stand at, and what a finger that drags it does to it: all of
// it arithmetic on the panel's top edge, counted down from the window's top. The kit moves the panel
// (Panel/PanelDrag.swift) and decides nothing.
//
//   - A panel's place is one of a few tops. The highest is as far up as it goes, the lowest as far
//     down, and a finger never takes it past either, so it never leaves the screen.
//   - Let go, it settles on the top nearest to where it is; thrown, on the next one the way it was
//     thrown (`settled`). A finger that stood still before it let go has thrown nothing (`thrown`).
//   - A drag is the panel's or its content's, never both, and that is known when it begins
//     (`takes`). Down is the panel's where the content is at its own top; everything else is the
//     content's where it has more to show than its room. By the panel's top edge, where the grabber
//     is, a drag is always the panel's. Begun on the grabber itself it is so also where the panel can
//     go no farther that way: it stays where it is, and the finger has not tapped the grabber.
//   - A panel with one place has no grabber to draw (`moves`).
//
// My School's panel over the one map has up to three places (`onMap`): its page, the saved schools where there are
// two or more, and one row over the tab bar (`PanelStop`, `PanelRow`). There a hard throw up passes the list
// (`hurl`), and a pull up in the list scrolls it until its last row is in view, and then lifts the panel. What it
// shows changes with its top edge alone (`shown`).
//
// On a phone, My School's and Call it's panel is the window's own scroll view from its drawn rest
// up (Panel/PanelStage.swift): there the content's scroll is what lifts it, and only where that
// scroll comes to a stop is decided here (`landing`), and where the page itself scrolls to when a tap has
// brought something that would stand under the tab bar (`showing`).

/// Where My School's panel stands over the map: what it shows there.
public enum PanelStop: Equatable, Hashable, Sendable, CaseIterable {
    /// The school's page, at its rest.
    case page
    /// The saved schools and their days; there only from two of them on.
    case list
    /// One row over the tab bar, with the map free above it.
    case row
}

/// The one row a panel let down over the map shows (Screens/SchoolRow.swift), in points from the panel's top edge.
/// Its two sides keep the page's own margins (`PanelPlace.margin`, `trailing`).
public enum PanelRow {
    /// From the panel's top edge to the box its name, its line and its word are centred in.
    public static let above: Double = 20.0
    /// That box's least height.
    public static let box: Double = 62.0
    /// Under the box, to the tab bar.
    public static let below: Double = 12.0
    /// Between the name and the gray line under it.
    public static let gap: Double = 2.0
    /// Where a tap on the row begins: under the grabber's own button.
    public static let tap: Double = PanelHeights.handle

    /// How high the row stands over the tab bar with its words `measured` points high: the drawing's 94, or as many whole
    /// points as they need.
    public static func height(box measured: Double) -> Double {
        return above + max(box, measured.isFinite ? measured.rounded(.up) : box) + below
    }
}

/// The places of one panel's top edge, from the window's top.
public struct PanelHeights: Equatable, Sendable {
    /// The places, the highest first; at least one.
    public let tops: [Double]

    /// What a panel at its lowest shows over what lies at the window's foot: its content's first
    /// row and the school's name (22, 36 and 36 of the drawn column) and 16 under them. At the
    /// standard text size; the kit makes it larger with the text.
    public static let peek: Double = 110.0
    /// How near the panel's top edge a drag is always the panel's: a finger's own 44.
    public static let grip: Double = 44.0
    /// How far down from the panel's top edge the grabber itself is a button.
    public static let handle: Double = 24.0
    /// Two places nearer to each other than this are one: nobody would see the panel move.
    static let least = 60.0
    /// Over how many points before a lower place what My School's panel shows there comes, and what it showed goes.
    static let fade = 60.0
    /// A finger faster than this throws the panel, in points a second.
    static let flick = 300.0
    /// One thrown up faster than this passes the place between, to the highest: on My School past the list, to the page.
    static let hurl = 1200.0
    /// A finger that has stood still for longer than this throws nothing when it lets go, in seconds: one
    /// that moves is heard of every hundredth of a second or so.
    static let still = 0.1
    /// The same for a scroll, by how far past the finger it would run on: at the system's own rate a
    /// scroll runs on by half of a second's way.
    static let runOn = 150.0

    /// The highest place, and the others it may have; one too near the one above it is left out,
    /// and so is one that is no number.
    init(highest: Double, others: [Double]) {
        var places = [highest]
        for top in others.sorted() where top.isFinite && top - (places.last ?? highest) >= PanelHeights.least {
            places.append(top)
        }
        tops = places
    }

    /// A panel that rests at the window's foot (PanelPlace.rest), drawn there or let down: then its
    /// `peek` stands over the window's bottom inset, the tab bar's or the phone's own.
    public static func resting(at rest: Double, windowHeight: Double, bottomInset: Double, peek: Double) -> PanelHeights {
        return PanelHeights(highest: rest, others: [windowHeight - bottomInset - peek])
    }

    /// A panel that floats over the map (FloatingPlace.swift) with `tall` points of content: whole at
    /// the window's top, or let down until its `peek` stands at the panel's lowest foot.
    public static func floating(_ place: FloatingPlace, holds tall: Double, peek: Double) -> PanelHeights {
        guard min(tall, place.most) - peek >= least else {
            return PanelHeights(highest: place.y, others: [])
        }
        return PanelHeights(highest: place.y, others: [place.y + place.most - peek])
    }

    /// The top edge of a panel let down to one row, `row` high (`PanelRow.height`), over the window's bottom inset; never
    /// above half the window, whose upper half is the map's however large the text is.
    public static func lowered(row: Double, windowHeight: Double, bottomInset: Double) -> Double {
        return max(windowHeight / 2, windowHeight - bottomInset - row)
    }

    /// My School's panel over the one map: its page's `rest`, the saved schools' `list` (`mapSheetPlace`'s highest; nil with fewer than two), and
    /// the row (`lowered`). The row is never left out, or the panel could not be let down: with a low rest and very large text on a small
    /// phone it stands `least` under the page, in whole points, and its last words may then lie under the tab bar; but never lower than the
    /// bar's own top, where nothing of it would be seen. A list too near to the page or to the row to be a place of its own is left out.
    public static func onMap(rest: Double, list: Double?, row: Double, windowHeight: Double, bottomInset: Double) -> PanelHeights {
        let under = min((rest + least).rounded(.up), windowHeight - bottomInset)
        let low = max(lowered(row: row, windowHeight: windowHeight, bottomInset: bottomInset), under)
        let between = list.flatMap { low - $0 >= least ? $0 : nil }
        return PanelHeights(highest: rest, others: [between, low].compactMap { $0 })
    }

    /// The Pick screen's sheet: where it is drawn, and up at the top of the window, where it stands
    /// while a name is typed (PickPlace.swift); drawn alone in a window so short that the two are
    /// one.
    public static func picking(windowHeight: Double, topInset: Double, outside: Bool) -> PanelHeights {
        let up = PickPlace.rest(windowHeight: windowHeight, topInset: topInset, outside: outside, typing: true)
        let drawn = PickPlace.rest(windowHeight: windowHeight, topInset: topInset, outside: outside, typing: false)
        return drawn - up < least ? PanelHeights(highest: drawn, others: []) : PanelHeights(highest: up, others: [drawn])
    }

    public var highest: Double {
        return tops[0]
    }

    public var lowest: Double {
        return tops[tops.count - 1]
    }

    /// Whether the panel can be moved at all; a grabber is drawn only where it can.
    public var moves: Bool {
        return tops.count > 1
    }

    /// The top edge under a finger that has taken it to `top`: there, but never past the first or
    /// the last place.
    public func held(_ top: Double) -> Double {
        guard top.isFinite else {
            return highest
        }
        return min(max(top, highest), lowest)
    }

    /// The speed a finger lets go with. A pan may tell the speed of the finger's last move, however long
    /// ago that was: after `stood` seconds with no move it counts only where the finger was still on its
    /// way.
    public static func thrown(at speed: Double, stood seconds: Double) -> Double {
        return speed.isFinite && seconds <= still ? speed : 0
    }

    /// Where the panel comes to rest when it is let go at `top`, the finger moving down at `speed`
    /// points a second (up, below zero; `thrown`).
    public func settled(_ top: Double, speed: Double) -> Double {
        let now = held(top)
        if speed >= PanelHeights.flick, let below = tops.first(where: { $0 > now }) {
            return below
        }
        if speed < -PanelHeights.hurl {
            return highest
        }
        if speed <= -PanelHeights.flick, let above = tops.last(where: { $0 < now }) {
            return above
        }
        return tops.min { abs($0 - now) < abs($1 - now) } ?? highest
    }

    /// Where a tap on the grabber takes a panel at `top`: down, or from its lowest place up.
    public func turned(from top: Double) -> Double {
        return held(top) < lowest ? lowest : highest
    }

    /// Whether a drag that begins now moves the panel, whose top edge is at `top`, and not its content:
    /// `down` or up, `from` where the finger went down, with the content scrolled by `scrolled` and
    /// `more` points of it past its room.
    public func takes(down: Bool, from place: Double, at top: Double, scrolled: Double, more: Double) -> Bool {
        let now = held(top)
        guard down ? now < lowest : now > highest else {
            return moves && place <= now + PanelHeights.handle
        }
        if place <= now + PanelHeights.grip {
            return true
        }
        if down {
            return scrolled <= 0.5
        }
        // Let down to its lowest place, a panel shows none of its content to scroll through: it comes up.
        if now >= lowest {
            return scrolled <= 0.5
        }
        // Between the two its content scrolls while some of it is still under its foot, and lifts it from there.
        return more - scrolled <= 0.5
    }

    /// Which of My School's places (`onMap`) a panel at `top` is at, or nearest to.
    public func stop(at top: Double) -> PanelStop {
        let place = settled(top, speed: 0)
        if place <= highest {
            return PanelStop.page
        }
        return place < lowest ? PanelStop.list : PanelStop.row
    }

    /// The top edge at one of My School's places. A list that is not there, as after a fold or with one school left, is the row.
    public func top(of stop: PanelStop) -> Double {
        switch stop {
        case .page:
            return highest
        case .list:
            return tops.count > 2 ? tops[1] : lowest
        case .row:
            return lowest
        }
    }

    /// How much is seen of My School's page, its list and its row, 0 to 1, with the panel's top edge at `top`: the lower of two comes, and
    /// the upper goes, in the last points over the lower one's place. What is at 0 takes no touch and is not read out.
    public func shown(at top: Double) -> (page: Double, list: Double, row: Double) {
        let now = held(top)
        func come(_ place: Double) -> Double {
            return min(max((now - (place - PanelHeights.fade)) / PanelHeights.fade, 0), 1)
        }
        let row = moves ? come(lowest) : 0
        guard tops.count > 2 else {
            return (page: 1 - row, list: 0, row: row)
        }
        let list = come(tops[1])
        return (page: 1 - list, list: list - row, row: row)
    }

    /// Where a scroll that lifts a panel off its rest comes to a stop, as how far it is scrolled:
    /// `now` at the moment the finger leaves it, `next` where the system would let it run to, `top`
    /// how far the panel goes until it is at the top of the screen, or its content's end is in
    /// view. Between the two it settles as a dragged panel does; past `top` the content scrolls
    /// freely, and a scroll back stops there before the panel comes down.
    public static func landing(from now: Double, to next: Double, top: Double) -> Double {
        guard now.isFinite, next.isFinite, top.isFinite, top > 0 else {
            return next
        }
        if now >= top {
            return max(next, top)
        }
        if next - now >= runOn || next >= top {
            return top
        }
        if next - now <= -runOn || next < top / 2 {
            return 0
        }
        return top
    }

    /// How far a page is to be scrolled for what ends `foot` points down it to stand whole over the window's foot, `room`
    /// points down: nil where it does already, with the page `scrolled` as it is. A panel at its rest then goes up to the
    /// top of the screen, `top` as in `landing`, and to no place between.
    public static func showing(foot: Double, room: Double, scrolled: Double, top: Double) -> Double? {
        let least = foot - room
        guard least.isFinite, least - max(0, scrolled) > 0.5 else {
            return nil
        }
        return max(least, top)
    }
}
