// Every length of what floats over the map, in points, as the approved draft-3 map draws it
// (design/app/premium/d3t/map-full-light.html, "MF" below, and d3t/app.css, "CSS"). The map
// itself has its own sizes in its styles (ios/tools/export-style.mjs row 6). The views read
// this table; none holds a length of its own. My School's lengths are Bands.swift's. Where each of them stands
// over the one map of My School is MapChromePlace.swift's.

/// The names of the lengths.
public enum MapBand: Equatable, Hashable, Sendable, CaseIterable {
    /// The fade at the window's top, behind the system's time and the pill. MF:8.
    case topFade
    /// The fade at the window's bottom, behind the key and the tab bar. MF:9.
    case bottomFade
    /// How far above the safe area's top the pill starts on a phone with an island: 58 from the
    /// window's top, where the safe area starts at 62. MF:11.
    case pillAboveSafeTop
    /// The least distance of the pill from the window's top, on a screen with no bar there.
    case pillLeastTop
    /// The pill's height on one line. MF:11.
    case pillHeight
    /// The pill's corner. MF:11.
    case pillCorner
    /// The pill's padding before the dot. MF:11.
    case pillLeading
    /// The pill's padding after its words. MF:11.
    case pillTrailing
    /// The gap between the dot and the words. MF:11.
    case pillGap
    /// The live dot. MF:13.
    case liveDot
    /// The ring around it. MF:15.
    case liveRing
    /// That ring's line. MF:15.
    case liveRingLine
    /// The two lines of a pill whose words need them: the padding above and below.
    case pillTwoLinePadding
    /// A round button. MF:16.
    case button
    /// Its glyph. MF:17.
    case buttonGlyph
    /// The buttons' distance from the safe area's edge, and the pill's and the key's least. MF:16.
    case edge
    /// The first button's top, from the pill's top: 110 less 58. MF:31.
    case buttonsBelowPill
    /// The gap between two buttons: 164 less 110 less 46. MF:32.
    case buttonGap
    /// The key's bottom, above the tab bar's top: 791 less 758. MF:18.
    case keyAboveBar
    /// The key's height on one line. MF:18.
    case keyHeight
    /// The key's corner. MF:18.
    case keyCorner
    /// The key's padding on each side. MF:18.
    case keySide
    /// The gap between two statuses. MF:18.
    case keyGap
    /// The gap between a mark, its name and its count. MF:19.
    case keyItemGap
    /// The gap between the key's two lines, where it needs two.
    case keyLineGap
    /// A status's mark. MF:20.
    case mark
    /// The key's bottom, above the top edge of My School's panel let down: 697 less 670, in the picture of the one screen.
    case keyAbovePanel
    /// The top of the map's credit, on one line, above that edge: 697 less 676.
    case creditAbovePanel
}

/// The table.
public enum MapBands {
    /// The opacity of a status none of the lit schools has: its mark and its count. MF:20-21.
    public static let quiet: Double = 0.7
    /// How much of the fade's color the bottom fade keeps at night: 0.55 of black, where the top
    /// one ends in 0.7. MF:10.
    public static let bottomFadeDark: Double = 0.55 / 0.7
    /// The opacity of the live dot's ring. MF:15.
    public static let liveRing: Double = 0.45

    /// A length, in points.
    public static func length(_ band: MapBand) -> Double {
        switch band {
        case .topFade:
            return 100
        case .bottomFade:
            return 190
        case .pillAboveSafeTop:
            return 4
        case .pillLeastTop:
            return 8
        case .pillHeight:
            return 36
        case .pillCorner:
            return 18
        case .pillLeading:
            return 14
        case .pillTrailing:
            return 15
        case .pillGap:
            return 9
        case .liveDot:
            return 8
        case .liveRing:
            return 18
        case .liveRingLine:
            return 1.5
        case .pillTwoLinePadding:
            return 9
        case .button:
            return 46
        case .buttonGlyph:
            return 21
        case .edge:
            return 16
        case .buttonsBelowPill:
            return 52
        case .buttonGap:
            return 8
        case .keyAboveBar:
            return 33
        case .keyHeight:
            return 36
        case .keyCorner:
            return 18
        case .keySide:
            return 14
        case .keyGap:
            return 12
        case .keyItemGap:
            return 5
        case .keyLineGap:
            return 6
        case .mark:
            return 9
        case .keyAbovePanel:
            return 27
        case .creditAbovePanel:
            return 21
        }
    }

    /// The top of the second round button, the arrow back to the school, under the layers button at `layers`.
    public static func arrowTop(under layers: Double) -> Double {
        return layers + length(MapBand.button) + length(MapBand.buttonGap)
    }

    /// The pill's top, from the window's top, where the safe area starts at `safeTop`. Where that is a mere bar, 20 on a
    /// phone with a Home button and about that in an iPad's window, whose three dots hang a little under it, the pill
    /// stands as far under it as My School's callout.
    public static func pillTop(safeTop: Double) -> Double {
        if safeTop > 0 && safeTop < 40 {
            return safeTop + length(MapBand.pillLeastTop)
        }
        return max(length(MapBand.pillLeastTop), safeTop - length(MapBand.pillAboveSafeTop))
    }
}
