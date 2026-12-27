// Where everything stands that floats over My School's map once its panel is let down: the day's pill at the top, the
// two round buttons under it at the trailing edge, and over the panel's top edge the key and the map's credit (the
// lead's picture of the one screen, Dec 27, 2026). On the open iPhone Duo, whose panel floats at the left, they
// stand on the free part of the map, where that phone's drawing has them (CountryPlace.swift).
//
// The pill and the buttons never move. The key and the credit go with the panel's top edge, at the row, at the
// saved schools and under a finger between the two; on the open Duo they stand at the window's foot. A pill of two
// lines takes the buttons down with it, and nothing else. A tapped school's card stands between `arrowFoot` and
// the tab bar (MapCardPlace.swift), the saved schools under `arrowFoot` (MapSheetPlace.swift).

/// The places of what floats over the map, in points from the window's top leading corner.
public struct MapChromePlace: Equatable, Sendable {
    /// The leading edge and the width of the room the pill and the key are centred in and keep inside.
    public let leading: Double
    public let room: Double
    /// The top edge of the day's pill, or of the note that stands in its place.
    public let pillTop: Double
    /// The leading edge of both round buttons.
    public let buttonLeading: Double
    /// The top edge of the layers button.
    public let layersTop: Double
    /// The top edge of the button under it: the arrow back to the school, or with no school the globe.
    public let arrowTop: Double
    /// The lowest edge of the buttons: what a card stands clear of (`mapCardPlace`'s `under`), and the saved schools' list
    /// (`mapSheetPlace`'s `buttonsFoot`).
    public let arrowFoot: Double
    /// The key's bottom edge where the panel floats, and the key does not go with it; nil elsewhere.
    let standingKey: Double?

    /// The trailing edge of that room: the credit's one line ends there.
    public var trailing: Double {
        return leading + room
    }

    /// The key's bottom edge over a panel whose top edge is at `panel`.
    public func keyFoot(over panel: Double) -> Double {
        return standingKey ?? panel - MapBands.length(MapBand.keyAbovePanel)
    }

    /// The top edge of the credit's one line over the same panel.
    public func creditTop(over panel: Double) -> Double {
        guard let foot = standingKey else {
            return panel - MapBands.length(MapBand.creditAbovePanel)
        }
        return foot + CountryPlace.creditGap
    }

    /// How high what a finger may tap of the credit is, from the key's bottom edge down: to the panel's top edge, or to the
    /// window's foot, so that it lies on neither.
    public var creditTap: Double {
        return standingKey == nil ? MapBands.length(MapBand.keyAbovePanel) : CountryPlace.keyFoot
    }
}

/// Where it all stands in a window whose safe area is the insets given, `pill` the pill's own height once it is laid out (0 for
/// none), and `panelEnd` the trailing edge of a panel that floats at the left; nil where it stands at the window's foot.
public func mapChromePlace(windowWidth: Double, windowHeight: Double, top: Double, leading: Double, bottom: Double, trailing: Double,
                           pill: Double, panelEnd: Double?) -> MapChromePlace {
    let edge = MapBands.length(MapBand.edge)
    let from = max(leading, panelEnd ?? 0) + edge
    // A wide window keeps clear of the open Duo's side controls, whatever safe area it reports.
    let to = windowWidth - (panelEnd == nil ? trailing : max(trailing, CountryPlace.controls)) - edge
    let pillTop = panelEnd == nil ? MapBands.pillTop(safeTop: top) : top + CountryPlace.lineTop
    let line = MapBands.length(MapBand.pillHeight)
    // As far under a pill of two lines as under one of one line, and with no pill where they stand under that.
    let layers = pillTop + max(line, pill) + MapBands.length(MapBand.buttonsBelowPill) - line
    let arrow = MapBands.arrowTop(under: layers)
    return MapChromePlace(
        leading: from,
        room: max(0, to - from),
        pillTop: pillTop,
        buttonLeading: to - MapBands.length(MapBand.button),
        layersTop: layers,
        arrowTop: arrow,
        arrowFoot: arrow + MapBands.length(MapBand.button),
        standingKey: panelEnd == nil ? nil : windowHeight - bottom - CountryPlace.keyFoot
    )
}
