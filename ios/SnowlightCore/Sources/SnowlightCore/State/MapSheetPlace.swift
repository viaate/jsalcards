// Where the Map tab's "Saved schools" sheet stands, from the room the window gives and nothing about the
// device: at the window's foot under the tab bar, as approved draft 3 draws it (premium/d3t/map-light.html:
// its top at 586 of 874, 205 over the tab bar, the title and two schools in view, "Add a school" just under
// the bar) and as the closed iPhone Duo's drawing does (duo/html/closed-map-light.html: at 474 of 678).
// Where three or more schools are saved it stands one row higher, so three answers are seen with no tap;
// what it holds besides scrolls inside it.
//
// It has two heights, by the rules of every panel over the map (PanelHeights.swift): there, or let down
// until only its title stands over the tab bar and the map is free. The map's own room ends at the higher
// one, whichever it is at, so lowering the sheet uncovers map and moves none. The key stands on the
// sheet's top edge and goes with it. In a window so short, or with text so large, that the sheet would reach
// the map's round buttons, it stands under them and the key.
//
// On a window wide enough for a panel to float over the map (the open iPhone Duo) the schools are in that
// panel instead (FloatingPlace.swift).

public struct MapSheetPlace: Equatable, Sendable {
    public let heights: PanelHeights
    /// How far across its ground reaches, from the window's leading edge: to the system's side controls on
    /// the closed iPhone Duo Beside the map, and under them everywhere else.
    public let width: Double
    /// The rows' inset from the safe area on the leading side, and from the ground's own edge on the other.
    public let margin: Double
    public let trailing: Double
    /// The room its foot leaves for what the system draws over it: the tab bar, or the phone's own.
    public let foot: Double
    /// How far down the window the map's own room goes.
    public let mapFoot: Double

    /// The title's part: 22 above it, its line of 40, and 4 under it. MAP:41, :66; CSS:272.
    public static let head: Double = 66.0
    /// A school's row. MAP:28.
    public static let row: Double = 62.0
    /// The room under the last row in view, to the tab bar's top. MAP:40 (791 less 586, less the rest).
    static let tail = 15.0
    /// What of the title's part shows when the sheet is let down, over the tab bar.
    static let peek = 6.0
    /// From the key's bottom to the sheet's top edge. MAP:18, :40 (586 less 532 less 36).
    public static let keyAbove: Double = 18.0
}

/// The sheet's place for `rows` saved schools, whose title's part and rows are `head` and `row` high at the
/// reader's text size. `buttonsFoot` is the lowest edge of what stands at the top of the map.
public func mapSheetPlace(shape: PanelShape, windowWidth: Double, windowHeight: Double, bottom: Double, trailing: Double,
                          rows: Int, head: Double, row: Double, buttonsFoot: Double) -> MapSheetPlace {
    let foot = windowHeight - bottom
    let shown = Double(min(max(rows, 2), 3))
    // The closed Duo's drawing ends its rows over the window's own foot (PanelPlace.swift has it so too).
    let room = shape == PanelShape.bottomBar ? foot : windowHeight
    let low = foot - head - MapSheetPlace.peek
    let drawn = room - head - shown * row - MapSheetPlace.tail
    let under = buttonsFoot + MapCardPlace.gap + MapBands.length(MapBand.keyHeight) + MapSheetPlace.keyAbove
    let top = min(max(drawn, under), max(low, under))
    let heights = PanelHeights(highest: top, others: [low])
    let isBeside = shape == PanelShape.outsideBeside
    let margin = Bands.length(shape == PanelShape.bottomBar ? Band.marginBottomBar : Band.marginOutside)
    return MapSheetPlace(
        heights: heights,
        width: isBeside ? windowWidth - trailing : windowWidth,
        margin: margin,
        trailing: isBeside ? margin : trailing + margin,
        foot: bottom,
        mapFoot: top
    )
}
