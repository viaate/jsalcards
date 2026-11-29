// The model of the Map tab (M3 SPEC r6 4.2), its first part: which style the map draws,
// where it opens, how far it zooms and pans, and the map view's VoiceOver label. The home
// view, the zoom limits, the area box and the nearest allowed camera are the site's
// viewLimits and constrainView for the window (Screens/MapView.swift).
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes and
// makes no ShownText: the one word is the site's, from Words/. `shownTexts(in:)` reads the
// fields in their order; part 1's only word is `mapLabel`. Part 2 adds the lights, the dust,
// the state names, the home cut, the key, the pill, the buttons, the credit and `nextChange`.

/// What the Map tab shows.
public struct MapModel: Equatable, Sendable {
    /// Which style the map draws: the dark map or the pale one.
    public let look: MapLook
    /// The camera's home view: where the Map tab opens and goes back to.
    public let home: MapView
    /// How far the map zooms out and in.
    public let limits: ZoomLimits
    /// The rectangle the window stays inside, in world units; its edges in degrees too.
    public let area: MapBox
    /// The map view's VoiceOver label: the site's `copy.map.label`.
    public let mapLabel: ShownText
    /// The window's limits, which `constrained(_:)` holds a camera to.
    let window: ViewLimits

    /// The allowed camera nearest `view`: `view` itself when it is allowed, else the nearest
    /// zoom the limits allow and, at that zoom, the nearest allowed center.
    public func constrained(_ view: MapView) -> MapView {
        return constrainView(window, view)
    }
}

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
