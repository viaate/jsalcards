// Where the Map tab's "Saved schools" sheet stands, from the room the window gives and nothing about the
// device: at the window's foot under the tab bar, as approved draft 3 draws it (premium/d3t/map-light.html)
// and as the closed iPhone Duo's drawing does (duo/html/closed-map-light.html).
//
// The drawing has the title and two schools over the tab bar, and "Add a school" under it. iOS draws its bar
// as glass, so a row under it shows through, doubled and unreadable (version 4's first Mac run). So, at rest:
//   - every row in view is whole, "Add a school" as the schools, and ends `tail` over the bar;
//   - no other row is in view: from where the last one ends down to the window's foot lies the sheet's own
//     color (`cover`), under which the rest scroll up;
//   - as many are in view as leave the map half of the window; two of them even where that leaves it less, as
//     long as the sheet stays clear of the map's round buttons and the key.
// With two or three saved, all of it is in view on every iPhone from 844 high and on the closed Duo. The rows'
// heights are the real ones: a long name or a long line makes its row taller. A first row too tall to stand
// whole under the buttons (the largest text on a small phone) starts there and is scrolled through.
//
// It has two heights, by the rules of every panel over the map (PanelHeights.swift): there, or let down
// until only its title stands where the rows ended and the map is free. The map's own room ends at the higher
// one, whichever it is at, so lowering the sheet uncovers map and moves none. The key stands on the
// sheet's top edge and goes with it.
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
    /// How far up from the window's foot the rows end, at either height: under that only the sheet's own color
    /// is seen. The last row of a scrolled list ends there too.
    public let cover: Double
    /// How far down the window the map's own room goes.
    public let mapFoot: Double

    /// The title's part: 22 above it, its line, 41 as iOS sets it, and 4 under it. MAP:41, :66; CSS:272.
    public static let head: Double = 67.0
    /// A school's row. MAP:28.
    public static let row: Double = 62.0
    /// Over the cover its color fades in, in the room a row leaves under its words.
    public static let fade: Double = 8.0
    /// The room under the last row in view, to the tab bar's top. MAP:40 (791 less 586, less the rest).
    static let tail = 15.0
    /// From the key's bottom to the sheet's top edge. MAP:18, :40 (586 less 532 less 36).
    public static let keyAbove: Double = 18.0
}

/// The sheet's place, whose title's part is `head` high and whose rows, "Add a school" the last of them where
/// there is room for one more, are as high as `rows` says. `buttonsFoot` is the lowest edge of what stands at
/// the top of the map. `low` is where the sheet's top edge is once it is let down: My School's one row (`PanelHeights.lowered`),
/// else the title alone.
public func mapSheetPlace(shape: PanelShape, windowWidth: Double, windowHeight: Double, bottom: Double, trailing: Double,
                          head: Double, rows: [Double], buttonsFoot: Double, low: Double? = nil) -> MapSheetPlace {
    // The closed Duo's drawing ends its rows over the window's own foot (PanelPlace.swift has it so too).
    let foot = shape == PanelShape.bottomBar ? windowHeight - bottom : windowHeight
    let end = foot - MapSheetPlace.tail
    let clear = buttonsFoot + MapCardPlace.gap + MapBands.length(MapBand.keyHeight) + MapSheetPlace.keyAbove
    let title = end - whole(head)
    var top = title
    for (at, row) in rows.enumerated() {
        let next = top - whole(row)
        if next < (at < 2 ? clear : max(clear, windowHeight / 2)) {
            break
        }
        top = next
    }
    // Not one row fits: the sheet has all the room there is.
    if top == title && !rows.isEmpty {
        top = clear
    }
    let isBeside = shape == PanelShape.outsideBeside
    let margin = Bands.length(shape == PanelShape.bottomBar ? Band.marginBottomBar : Band.marginOutside)
    return MapSheetPlace(
        heights: PanelHeights(highest: top, others: [low ?? title]),
        width: isBeside ? windowWidth - trailing : windowWidth,
        margin: margin,
        trailing: isBeside ? margin : trailing + margin,
        cover: windowHeight - end,
        mapFoot: top
    )
}

/// A height as whole points hold it: text is as tall as its font says, a part of a point more or less.
private func whole(_ height: Double) -> Double {
    return (height - 0.01).rounded(.up)
}
