// The grabber of a panel over the map: what VoiceOver says a double tap on it does. A finger drags
// it or taps it; where the panel then goes is State/PanelHeights.swift's.

/// The grabber's words.
public enum PanelGrip {
    /// For a panel whose next place is down, or up from its lowest one.
    public static func label(lowers: Bool) -> ShownText {
        return lowers ? AppWords.lowerThePanel : AppWords.raiseThePanel
    }
}
