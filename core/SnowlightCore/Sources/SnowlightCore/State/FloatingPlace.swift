// Where a screen's panel floats over the map on a wide window: the open iPhone Duo on its side.
//
// The owner's ruling (the Duo's round 6b): the open Duo is Apple Maps' own layout with Apple's
// dimensions. The map runs over the whole display and the screen's panel floats over it at the
// left, 400 wide, 8 in from the edges, its corner 46, no taller than its content and never
// nearer than 8 to the window's foot; the school's marker stands in the middle of the map that
// is left beside it. The numbers were measured on the owner's own open Duo (951 x 669) and are
// the approved drawing's (design/app/duo/html/land-*.html, duo.css `.gpanel`).
//
// It is asked of the window's size and the system's width class alone, never of the device: a
// window that is not wide enough to leave the map room for the school's name beside the panel
// (every iPhone, the closed Duo, the open one held upright or shared with another app) has none,
// and its panel rests at the foot of the window as it always has (PanelPlace.swift).

/// A panel's place over the map on a wide window, in points from the window's top leading corner.
public struct FloatingPlace: Equatable, Hashable, Sendable {
    /// The panel's leading edge.
    public let x: Double
    /// The panel's top edge.
    public let y: Double
    public let width: Double
    /// The tallest the panel may be: a longer content scrolls inside it.
    public let most: Double

    /// The panel's trailing edge: where the free map begins.
    public var end: Double {
        x + width
    }

    /// Where the panel ends, from the window's top, with `tall` points of content in it.
    public func foot(of tall: Double) -> Double {
        y + min(tall, most)
    }

    /// Apple Maps' panel (ref/open-b-panel.md 1: x 24 to 1224 px and y 24 to 1983 px at 3x).
    static let inset = 8.0
    static let panelWidth = 400.0
    /// The map a panel must leave beside it: the drawing's callout, 276 wide, and its 16 each side.
    static let leastMap = 308.0

    /// The panel's corner, on all four sides.
    public static let corner: Double = 46.0
    /// Apple's grabber: 60 x 4, 5 below the panel's top (open-b-panel.md 1).
    public static let grabberWidth: Double = 60.0
    public static let grabberHeight: Double = 4.0
    public static let grabberTop: Double = 5.0
    /// A round button in a corner of the panel: 48, 16 in from the panel's top and side.
    public static let button: Double = 48.0
    public static let buttonInset: Double = 16.0
    /// How far a card runs past the column on each side: Apple's 16 from the panel's edge, where
    /// the column's margin is 20 (duo.css `.gpanel .mod`).
    public static let cardReach: Double = 4.0
    /// The room under the last band (the content-height rule: 16).
    public static let foot: Double = 16.0
    /// What stands on the map beside the panel keeps this far from it, and from the window's top.
    public static let beside: Double = 16.0
}

/// The place on a wide window, or nil where the window is not one. The insets are the safe area's.
public func floatingPlace(widthClass: WidthClass, windowWidth: Double, windowHeight: Double, top: Double, leading: Double,
                          trailing: Double) -> FloatingPlace? {
    guard widthClass == WidthClass.regular else {
        return nil
    }
    let place = FloatingPlace(
        x: leading + FloatingPlace.inset,
        y: top + FloatingPlace.inset,
        width: FloatingPlace.panelWidth,
        most: windowHeight - top - 2 * FloatingPlace.inset
    )
    guard windowWidth - trailing - place.end >= FloatingPlace.leastMap, place.most > 0 else {
        return nil
    }
    return place
}

extension PanelPlace {
    /// The places over the map of a panel that floats: the school's marker in the middle of the
    /// map beside the panel (the drawing's 680, 335 on the open Duo), its callout kept between the
    /// panel and the system's side controls.
    public init(floating: FloatingPlace, windowWidth: Double, windowHeight: Double, trailing: Double) {
        let edge = Bands.length(Band.calloutEdge)
        let margin = Bands.length(Band.marginBottomBar)
        self.init(
            rest: floating.y,
            markerX: (floating.end + windowWidth) / 2,
            markerY: windowHeight / 2,
            margin: margin,
            trailing: margin,
            grabberCentre: floating.width / 2,
            calloutFrom: floating.end + edge,
            calloutTo: windowWidth - trailing - edge,
            floating: floating
        )
    }
}
