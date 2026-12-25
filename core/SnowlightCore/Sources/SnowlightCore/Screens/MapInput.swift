// What the Map tab is made from (M3 SPEC r6 4.1), its first part: the resolved look's inputs
// (the appearance and the pairing, read through `mapLook(for:pairing:)`) and the window the map
// is laid out in, with its insets. All passed in; nothing is read from the device (PLAN 2.1).
// Part 2 adds the closings file, the directory, the zones, the two tables, the moment, the
// viewer's zone and the first gesture.

/// The input of the Map model.
public struct MapInput: Equatable, Sendable {
    /// The app's look, resolved (State/AppearanceChoice.swift).
    public let appearance: ResolvedAppearance
    /// How the map is paired with the app's look (State/MapLook.swift).
    public let pairing: Pairing
    /// The window and the insets of the frame the national view fits into, in points.
    public let layout: MapLayout

    public init(appearance: ResolvedAppearance, pairing: Pairing, layout: MapLayout) {
        self.appearance = appearance
        self.pairing = pairing
        self.layout = layout
    }
}
