// The model of the map (M3 SPEC r6 4.2), its first part: which style the map draws,
// where it opens, how far it zooms and pans, and the map view's VoiceOver label. The home
// view, the zoom limits, the area box and the nearest allowed camera are the site's
// viewLimits and constrainView for the window (Screens/MapView.swift).
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes and
// makes no ShownText: the one word is the site's, from Words/. `shownTexts(in:)` reads the
// fields in their order; this model's only word is `mapLabel`. What the live files put on the
// map, and the words of the controls over it, are models of their own (Screens/MapLive.swift).

/// What the map shows.
public struct MapModel: Equatable, Sendable {
    /// Which style the map draws: the dark map or the pale one.
    public let look: MapLook
    /// The camera's home view: where the map opens with no school picked, and goes back to.
    public let home: MapView
    /// How far the map zooms out and in.
    public let limits: ZoomLimits
    /// The rectangle the window stays inside, in world units; its edges in degrees too.
    public let area: MapBox
    /// The map view's VoiceOver label: the site's `copy.map.label`.
    public let mapLabel: ShownText
    /// The window's limits, which `constrained(_:)` holds a camera to.
    let window: ViewLimits

    /// Where the map opens with a chosen school, and goes back to: the area around it, as the
    /// site opens around a visitor who said where they are; the national view for a school off
    /// the continental US.
    public func home(near place: MapPlace) -> MapView {
        return homeNear(window, place)
    }

    /// The camera that puts a school at a point of the window (from its top leading corner, in
    /// points): the map behind My School's panel, whose marker stands at that point.
    ///
    /// On one column, an iPhone and the closed Duo, the map is a strip over the panel, and it shows the
    /// towns around, so that the schools near this one stand in it with their lights (7 to 8 miles
    /// from side to side). Beside a floating panel, on the open Duo, it has a whole window's room.
    public func placing(_ place: MapPlace, x: Double, y: Double, columns: Columns = Columns.two) -> MapView {
        let zoom = columns == Columns.one ? stripZoom : schoolZoom
        return viewPlacing(place, dx: x - window.width / 2, dy: y - window.height / 2, zoom: zoom)
    }

    /// The allowed camera nearest `view`: `view` itself when it is allowed, else the nearest
    /// zoom the limits allow and, at that zoom, the nearest allowed center.
    public func constrained(_ view: MapView) -> MapView {
        return constrainView(window, view)
    }

    /// Whether a camera has the whole country in view: all of the continental US inside the room the home
    /// view fits it in, clear of what stands over the map. So at the home view and further out, and not once
    /// the map is moved or zoomed in so that a side of the country leaves that room.
    public func showsWholeCountry(_ view: MapView) -> Bool {
        return holdsCountry(window, view, slack: wholeSlack)
    }
}

/// Points a side of the country may stand past its room and still count as in view: what the map engine
/// rounds, and a nudge nobody sees.
private let wholeSlack = 4.0

/// The zoom of the map behind My School, as the drawing shows it: a town, with its roads and
/// the schools around (d3t/myschool-closed-light.html).
private let schoolZoom = 12.5
/// The same over a panel on one column: a zoom and a half further out.
private let stripZoom = 11.0

/// The Map model for a look and a window.
public func mapModel(_ input: MapInput) -> MapModel {
    let limits = viewLimits(input.layout)
    return MapModel(
        look: mapLook(for: input.appearance, pairing: input.pairing),
        home: limits.home,
        limits: ZoomLimits(minZoom: limits.minZoom, maxZoom: limits.maxZoom),
        area: limits.area,
        mapLabel: SiteWords.mapLabel,
        window: limits
    )
}
