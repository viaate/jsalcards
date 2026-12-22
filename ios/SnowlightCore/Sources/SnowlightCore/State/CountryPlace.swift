// Where the whole country stands on the map beside a panel that floats over it, and what is
// written over it there: "Pick your school" and Search on the open iPhone Duo (lead ruling R36f).
//
// The map fills the window behind the panel, as on every page there. The country is framed in the
// free room between the panel and the system's side controls, never under either: under the line or
// lines at the room's top (the wordmark on Pick, then the day pill) and over the key at its foot.
// The two lines' heights are the drawing's of the open Duo's Map tab (duo/html/land-map-light.html),
// and all of it stands on the room's own middle, so it reads as one map with its name, its day and
// its key.
//
// The open display's corners are about 54 round (Apple's panel, 8 in from the edges with corners
// of 46, follows them), and nothing written touches them: the room starts beside the panel and ends
// at the side controls, both far wider than a corner (CountryPlaceTests).

/// The country's place beside a floating panel, in points from the window's top leading corner.
public struct CountryPlace: Equatable, Sendable {
    /// The free room's leading edge and its width: what is written over the map keeps inside it.
    public let leading: Double
    public let width: Double
    /// The top of the first line over the map.
    public let top: Double
    /// The key's bottom edge.
    public let foot: Double
    /// The window, and as its insets everything around the room the country is fitted into.
    public let layout: MapLayout

    /// The room's trailing edge.
    public var trailing: Double {
        leading + width
    }

    /// The first line's top and the key's foot, from the window's edges (land-map-light.html: the
    /// pill from y 14 and the key down to 645 of 669).
    public static let lineTop: Double = 14.0
    public static let keyFoot: Double = 24.0
    /// The wordmark's line, the drawing's 30 (onboarding-pick-light.html `.brand`), and the room
    /// under it before the pill.
    public static let wordmark: Double = 30.0
    public static let wordmarkGap: Double = 10.0
    /// The least the side controls take of a window that has them, whatever safe area it reports:
    /// the closed display's 84, into which the open one's controls fall too (from x 870 of 951).
    static let controls = 84.0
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

/// The country's place in a window with a panel at `floating`, whose safe area is the insets given;
/// `wordmark` where the app's name stands over the map.
public func countryPlace(beside floating: FloatingPlace, windowWidth: Double, windowHeight: Double, top: Double, bottom: Double,
                         trailing: Double, wordmark: Bool) -> CountryPlace {
    let leading = floating.end + FloatingPlace.beside
    let after = max(trailing, CountryPlace.controls) + FloatingPlace.beside
    let line = top + CountryPlace.lineTop
    let foot = windowHeight - bottom - CountryPlace.keyFoot
    let pill = wordmark ? line + CountryPlace.wordmark + CountryPlace.wordmarkGap : line
    let layout = MapLayout(
        width: windowWidth,
        height: windowHeight,
        top: pill + MapBands.length(MapBand.pillHeight) + FloatingPlace.beside,
        leading: leading,
        bottom: windowHeight - foot + MapBands.length(MapBand.keyHeight) + FloatingPlace.beside,
        trailing: after
    )
    return CountryPlace(leading: leading, width: max(0, windowWidth - after - leading), top: line, foot: foot, layout: layout)
}
