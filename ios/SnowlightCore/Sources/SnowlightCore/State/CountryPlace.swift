// Where the whole country stands on the map beside a panel that floats over it, and what is
// written over it there: "Pick your school" and Search on the open iPhone Duo (lead ruling R36f).
//
// The map fills the window behind the panel, as on every page there. The country is framed in free
// room, never under the panel nor the system's side controls. There are two such rooms, and it takes
// the one it is larger in: beside the panel, or, while the panel is short (nothing is found yet), all
// the width under it, so that the display is never left empty below a short panel. Either way it
// stands under the line or lines at the top (the wordmark on Pick, then the day pill), which are
// always beside the panel, and over the key at the foot, on the middle of the country's own room.
// Under the key, in the room it keeps from the window's foot or the keyboard, stands the map's credit, at the
// trailing end of the room beside the panel: no pin, no name, no card and no panel ever comes there.
// The lines' and the key's heights are the drawing's of the map on the open Duo
// (duo/html/land-map-light.html).
//
// The open display's corners are about 54 round (Apple's panel, 8 in from the edges with corners
// of 46, follows them), and nothing written touches them: the lines start beside the panel and end
// at the side controls, both far wider than a corner, and the key stands on a middle
// (CountryPlaceTests).

/// The country's place beside or under a floating panel, in points from the window's top leading
/// corner.
public struct CountryPlace: Equatable, Sendable {
    /// The leading edge and the width of the room the country is in: its key keeps inside it.
    public let leading: Double
    public let width: Double
    /// The same of the room beside the panel: the lines over the map keep inside it.
    public let linesLeading: Double
    public let linesWidth: Double
    /// The top of the first line over the map.
    public let top: Double
    /// The key's bottom edge.
    public let foot: Double
    /// The window, and as its insets everything around the room the country is fitted into.
    public let layout: MapLayout

    /// The top of the map's credit, `creditHeight` high: as far under the key as over what is below it.
    public var creditTop: Double {
        return foot + CountryPlace.creditGap
    }

    /// The room's trailing edge.
    public var trailing: Double {
        leading + width
    }

    /// The first line's top and the key's foot, from the window's edges (land-map-light.html: the
    /// pill from y 14 and the key down to 645 of 669).
    public static let lineTop: Double = 14.0
    public static let keyFoot: Double = 24.0
    /// The room under the key that the map's credit has, and what it keeps clear of over and under it.
    static let creditGap = 2.0
    public static let creditHeight: Double = keyFoot - 2 * creditGap
    /// The wordmark's line, the drawing's 30 (onboarding-pick-light.html `.brand`), and the room
    /// under it before the pill.
    public static let wordmark: Double = 30.0
    public static let wordmarkGap: Double = 10.0
    /// The least the side controls take of a window that has them, whatever safe area it reports:
    /// the closed display's 84, into which the open one's controls fall too (from x 870 of 951).
    static let controls = 84.0
    /// How much farther in the country must be seen under the panel to stand there, in zoom: a
    /// seventh wider than beside it. For less it stays beside the panel, as it does under a list.
    static let worthMoving = 0.2
}

extension PanelPlace {
    /// The window behind this panel, whose insets leave the country the room beside it: where the map
    /// behind a school's page stands on the open iPhone Duo until the school's place is known.
    public func countryLayout(windowWidth: Double, windowHeight: Double) -> MapLayout {
        return MapLayout(
            width: windowWidth,
            height: windowHeight,
            top: FloatingPlace.beside,
            leading: calloutFrom,
            bottom: FloatingPlace.beside,
            trailing: windowWidth - calloutTo
        )
    }
}

/// The room of My School's map, for the country and all that is measured by it: the window less the system's bar or
/// side controls, less the panel at the window's foot, whose top edge is at `sheetTop`, or the panel that floats at
/// the left and ends at `panelEnd`. Beside a panel the country keeps as far from it and from the side controls
/// as behind Pick and Search.
public func mapTabLayout(windowWidth: Double, windowHeight: Double, top: Double, leading: Double, bottom: Double, trailing: Double,
                         panelEnd: Double?, sheetTop: Double?) -> MapLayout {
    return MapLayout(
        width: windowWidth,
        height: windowHeight,
        top: top,
        leading: panelEnd.map { $0 + FloatingPlace.beside } ?? leading,
        bottom: sheetTop.map { windowHeight - $0 } ?? bottom,
        trailing: panelEnd == nil ? trailing : max(trailing, CountryPlace.controls) + FloatingPlace.beside
    )
}

/// The country's place in a window with a panel at `floating` that ends at `panelFoot`, whose safe
/// area is the insets given, `bottom` with the keyboard while it is up; `wordmark` where the app's
/// name stands over the map.
public func countryPlace(beside floating: FloatingPlace, panelFoot: Double, windowWidth: Double, windowHeight: Double, top: Double,
                         bottom: Double, trailing: Double, wordmark: Bool) -> CountryPlace {
    let leading = floating.end + FloatingPlace.beside
    let after = max(trailing, CountryPlace.controls) + FloatingPlace.beside
    let line = top + CountryPlace.lineTop
    let foot = windowHeight - bottom - CountryPlace.keyFoot
    let pill = wordmark ? line + CountryPlace.wordmark + CountryPlace.wordmarkGap : line
    let underLines = pill + MapBands.length(MapBand.pillHeight) + FloatingPlace.beside

    /// The country in a room that starts at `from` across and `down` from the window's top.
    func place(from: Double, down: Double) -> CountryPlace {
        let layout = MapLayout(
            width: windowWidth,
            height: windowHeight,
            top: down,
            leading: from,
            bottom: windowHeight - foot + MapBands.length(MapBand.keyHeight) + FloatingPlace.beside,
            trailing: after
        )
        return CountryPlace(
            leading: from,
            width: max(0, windowWidth - after - from),
            linesLeading: leading,
            linesWidth: max(0, windowWidth - after - leading),
            top: line,
            foot: foot,
            layout: layout
        )
    }
    let beside = place(from: leading, down: underLines)
    let under = place(from: floating.x + FloatingPlace.beside, down: max(underLines, panelFoot + FloatingPlace.beside))
    if under.layout.top + under.layout.bottom >= windowHeight {
        return beside
    }
    let nearer = viewLimits(under.layout).home.zoom - viewLimits(beside.layout).home.zoom
    return nearer >= CountryPlace.worthMoving ? under : beside
}
