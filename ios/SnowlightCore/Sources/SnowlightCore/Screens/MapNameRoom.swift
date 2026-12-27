// The home school's name over its marker on the Map tab, as My School's own map has it: the callout with its chip, on its
// stem (the kit's Map/MapHomeName.swift). There a hand moves the map, and the name goes with its school; so this says
// where it may stand: whole, clear of what floats over the map, and not at all where the school has gone out of the room.
//
// The room is the window less the panel that floats at its left or the side controls at its right, under the day pill, and
// over the key or the sheet of saved schools. Beside the round buttons it ends before them, and it slides there and back as
// the map moves, so it never jumps.

/// Where the home school's name may stand on the Map tab, in points from the window's top leading corner.
public struct MapNameRoom: Equatable, Sendable {
    /// What the name is kept between, across.
    public let from: Double
    private let to: Double
    /// The highest a name's top edge may be, and the lowest a school's middle.
    let top: Double
    let foot: Double
    /// The buttons' upper and lower edge, and how much of the room's end they take.
    private let buttonsTop: Double
    private let buttonsFoot: Double
    private let taken: Double

    /// The way a name goes up or down while it slides clear of the buttons.
    private static let slide = 44.0

    /// `safeTop`, `leading`, `bottom` and `trailing` are the system's insets; `panelEnd` is where a panel over the map ends,
    /// `sheetTop` the upper edge of the sheet of saved schools, `buttonsFoot` the lower edge of the round buttons.
    public init(windowWidth: Double, windowHeight: Double, safeTop: Double, leading: Double, bottom: Double, trailing: Double,
                panelEnd: Double?, sheetTop: Double?, buttonsFoot: Double) {
        let edge = Bands.length(Band.calloutEdge)
        from = (panelEnd ?? leading) + edge
        to = windowWidth - trailing - edge
        let pill = panelEnd == nil ? MapBands.pillTop(safeTop: safeTop) : safeTop + CountryPlace.lineTop
        buttonsTop = pill + MapBands.length(MapBand.buttonsBelowPill)
        self.buttonsFoot = buttonsFoot
        taken = MapBands.length(MapBand.button) + MapCardPlace.gap
        top = pill + MapBands.length(MapBand.pillHeight) + FloatingPlace.beside
        let key = MapBands.length(MapBand.keyHeight) + FloatingPlace.beside
        let above = panelEnd == nil ? MapBands.length(MapBand.keyAboveBar) : CountryPlace.keyFoot
        foot = (sheetTop.map { $0 - MapSheetPlace.keyAbove } ?? windowHeight - bottom - above) - key
    }

    /// Where a name over a school at that height ends at the latest.
    public func end(y: Double) -> Double {
        let bottom = y - Bands.length(Band.calloutLift)
        let away = max(buttonsTop - bottom, bottom - Bands.length(Band.calloutHeight) - buttonsFoot, 0)
        return to - taken * max(0, 1 - max(0, away - MapCardPlace.gap) / MapNameRoom.slide)
    }

    /// How wide a name of that width is over a school at that height, and where it starts: over the middle of its school,
    /// moved in from the room's ends.
    public func name(width: Double, x: Double, y: Double) -> (width: Double, start: Double) {
        let end = self.end(y: y)
        let whole = min(width, max(0, end - from))
        return (width: whole, start: max(from, min(end - whole, x - whole / 2)))
    }

    /// Whether a school at that point has its name over it.
    public func holds(x: Double, y: Double) -> Bool {
        let over = Bands.length(Band.calloutLift) + Bands.length(Band.calloutHeight)
        return x >= from && x <= end(y: y) && y - over >= top && y <= foot
    }
}
