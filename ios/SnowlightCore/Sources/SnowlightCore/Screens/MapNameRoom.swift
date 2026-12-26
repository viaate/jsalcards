// The home school's name over its marker on the Map tab, as My School's own map has it: the callout with its chip, on its
// stem (the kit's Map/MapHomeName.swift). There a hand moves the map, and the name goes with its school; so this says
// where it may stand: whole, clear of what floats over the map, and not at all where the school has gone out of the room.
//
// The room is the window less the panel that floats at its left or the side controls at its right, under the day pill, and
// over the key or the sheet of saved schools.

/// Where the home school's name may stand on the Map tab, in points from the window's top leading corner.
public struct MapNameRoom: Equatable, Sendable {
    /// What the name is kept between, across.
    public let from: Double
    public let to: Double
    /// The highest a name's top edge may be, and the lowest a school's middle.
    let top: Double
    let foot: Double

    /// `safeTop`, `leading`, `bottom` and `trailing` are the system's insets; `panelEnd` is where a panel over the map ends,
    /// `sheetTop` the upper edge of the sheet of saved schools.
    public init(windowWidth: Double, windowHeight: Double, safeTop: Double, leading: Double, bottom: Double, trailing: Double,
                panelEnd: Double?, sheetTop: Double?) {
        let edge = Bands.length(Band.calloutEdge)
        from = (panelEnd ?? leading) + edge
        to = windowWidth - trailing - edge
        let pill = panelEnd == nil ? MapBands.pillTop(safeTop: safeTop) : safeTop + CountryPlace.lineTop
        top = pill + MapBands.length(MapBand.pillHeight) + FloatingPlace.beside
        let key = MapBands.length(MapBand.keyHeight) + FloatingPlace.beside
        let above = panelEnd == nil ? MapBands.length(MapBand.keyAboveBar) : CountryPlace.keyFoot
        foot = (sheetTop.map { $0 - MapSheetPlace.keyAbove } ?? windowHeight - bottom - above) - key
    }

    /// Whether a school at that point has its name over it.
    public func holds(x: Double, y: Double) -> Bool {
        let over = Bands.length(Band.calloutLift) + Bands.length(Band.calloutHeight)
        return x >= from && x <= to && y - over >= top && y <= foot
    }
}
