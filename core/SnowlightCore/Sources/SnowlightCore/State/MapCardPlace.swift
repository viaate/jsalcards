// Where the card of a school tapped on the map stands (lead R37): at the foot of the map, over the
// tab bar, in the place of the key, as wide as the map's free room up to the width of the panel that
// floats on the open iPhone Duo. It never covers what stands above it, the map's two round buttons
// on the Map tab or the school's own marker behind My School's panel: it is no taller than the room
// under them, and longer words scroll inside it. The system's side controls on an iPhone Duo and the
// panel on the open one are outside its room.

/// The card's place, in points from the window's top leading corner.
public struct MapCardPlace: Equatable, Sendable {
    /// The leading edge and the width of the room the card is centred in.
    public let leading: Double
    public let room: Double
    /// The card's own width.
    public let width: Double
    /// Its bottom edge.
    public let foot: Double
    /// The tallest it may be.
    public let most: Double

    /// The card's corner, its padding inside, and the gap from what is around it.
    public static let corner: Double = 28
    public static let padding: Double = 16
    static let gap = 12.0
    /// The close button's side, large enough for a finger, and its glyph's round.
    public static let close: Double = 44
    public static let closeRound: Double = 30
    /// The least height of an action.
    public static let action: Double = 44
    /// How far above the card its school's light is kept.
    public static let clear: Double = 28
    /// The gap between two lines of words that are not of one thing, and what stands at the card's
    /// foot under them.
    public static let section: Double = 12
}

/// The card's place in a window whose safe area is the insets given; `panelEnd` where a panel floats
/// at the leading side, `under` the lowest edge of what the card must not cover.
public func mapCardPlace(windowWidth: Double, windowHeight: Double, leading: Double, bottom: Double, trailing: Double,
                         panelEnd: Double?, under: Double) -> MapCardPlace {
    let edge = MapBands.length(MapBand.edge)
    let from = max(leading, panelEnd ?? 0) + edge
    let room = max(0, windowWidth - trailing - edge - from)
    // Over the tab bar; where none is at the window's foot, as far from it as the key.
    let foot = windowHeight - max(bottom + MapCardPlace.gap, CountryPlace.keyFoot)
    return MapCardPlace(
        leading: from,
        room: room,
        width: min(room, FloatingPlace.panelWidth),
        foot: foot,
        most: max(0, foot - under - MapCardPlace.gap)
    )
}
