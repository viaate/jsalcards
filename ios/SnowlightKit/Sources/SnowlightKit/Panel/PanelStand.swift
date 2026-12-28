// Where a page's panel stands over the map at the window's foot, and what it has over the map besides the page.
//
// My School is one screen with the map (the lead's design, Dec 27, 2026): its page is up, at its rest; or the panel is let
// down to one row over the tab bar, and the map is the whole window's, with the day's pill, the buttons and the key over it; and
// between the two, from two saved schools on, stand all of them with their days. A finger on the map lets the panel down in
// the same motion. A tap on the row, the arrow, the grabber or a pull brings the page back, and the map to the school with it: the page up
// always means the map at the school. Whoever leaves My School and comes back finds it so too.
//
// Call it's panel has a stand of its own, with its two places and no map to give back.
//
// The point the school stands at goes by how much the page leads with (PanelPlace). While the panel is down that may change with
// any file, and the map would jump under the finger: so the page it was let down from is kept (`rest`) until it is up again.
//
// The open iPhone Duo's panel floats at the map's side and has places of its own (GlassPanel.swift): there this only hears
// that it is to come up, or go down (`PanelAsk`).

import Combine
import SnowlightCore
import SwiftUI
import UIKit

@MainActor
final class PanelStand: ObservableObject {
    /// Which of its places the panel is at.
    @Published private(set) var stop = PanelStop.page
    /// Whether the map has the whole window: from the first time the panel leaves its rest, or a finger comes down on the map.
    @Published private(set) var isFree = false
    /// The rest the map's point goes by while the panel is down; nil while the page is up.
    @Published private(set) var rest: MySchoolModel.PanelRest?
    /// What a panel that floats is asked for.
    @Published private(set) var ask = PanelAsk()
    /// Counts the times the page, and the list of the saved schools, are taken back to their top.
    @Published private(set) var pageToTop = 0
    @Published private(set) var listToTop = 0

    /// The rest of the page as it is now.
    var now = MySchoolModel.PanelRest.statusOnly
    /// How far the page and that list are scrolled.
    weak var page: KeptScroll?
    let list = KeptScroll()
    /// The map behind it, which goes back to the school with the page; nil where the page leaves the map be.
    weak var host: MapHost?
    /// Whether the panel floats at the map's side, and whether its page is the one shown.
    var floats = false {
        didSet {
            tell()
        }
    }
    var isShown = true {
        didSet {
            tell()
        }
    }
    /// Hears when more or less of the map is seen.
    var changed: (() -> Void)?
    private var told = false

    /// Whether the map is more than the strip over the page.
    var opensMap: Bool {
        floats || stop != PanelStop.page
    }

    /// The same, on the page shown.
    var showsMap: Bool {
        isShown && opensMap
    }

    private func tell() {
        if showsMap != told {
            told = showsMap
            changed?()
        }
    }

    /// The map has the window from here on: at once, in no step of the panel's own way.
    func free() {
        guard !isFree else {
            return
        }
        var atOnce = Transaction()
        atOnce.disablesAnimations = true
        withTransaction(atOnce) {
            isFree = true
        }
    }

    /// Down to the one row; a panel that floats, to its first rows.
    func lower() {
        withAnimation(PanelStand.way) {
            if floats {
                ask.lowers += 1
            } else {
                settle(PanelStop.row)
            }
        }
    }

    /// The page again, and the map at the school.
    func raise() {
        withAnimation(PanelStand.way) {
            if floats {
                ask.raises += 1
            }
            settle(PanelStop.page)
        }
    }

    /// The panel comes to rest at one of its places, in the motion that is under way.
    func settle(_ next: PanelStop) {
        if next != PanelStop.page {
            free()
            if stop == PanelStop.page {
                rest = now
                if let page = page, page.offset > 0 {
                    pageToTop += 1
                }
            }
        }
        if stop == PanelStop.list && next != PanelStop.list && list.offset > 0 {
            listToTop += 1
        }
        if stop != next {
            stop = next
        }
        if next == PanelStop.page {
            rest = nil
            host?.goBack()
        }
        tell()
    }

    /// The page is left, or shown again: it is up, and the map at the school, with no motion of either.
    func reset() {
        var atOnce = Transaction()
        atOnce.disablesAnimations = true
        withTransaction(atOnce) {
            host?.forgetMove()
            ask.raises += 1
            if stop != PanelStop.page {
                settle(PanelStop.page)
            }
        }
    }

    private static var way: Animation? {
        MovesPanel.settling(UIAccessibility.isReduceMotionEnabled)
    }
}

/// How often a panel that floats has been asked to come up, and to go down.
struct PanelAsk: Equatable {
    var raises = 0
    var lowers = 0
}

private struct PanelAskKey: EnvironmentKey {
    static let defaultValue = PanelAsk()
}

extension EnvironmentValues {
    var panelAsk: PanelAsk {
        get { self[PanelAskKey.self] }
        set { self[PanelAskKey.self] = newValue }
    }
}

/// What My School has over the map besides its page.
struct OneScreen {
    let stand: PanelStand
    /// What the panel let down says.
    let row: SchoolRow
    /// The saved schools and their days, a place of the panel's own from two of them on. The page hears of every change of
    /// them, and hands on how they then are.
    let days: SchoolDays
    var saved: SavedDays?
    /// What the lights on the map are, for the pill and the key; nil where there are none to tell of.
    let live: MapLive?
    let layer: Binding<MapLayer>
    let hasRoads: Binding<Bool>
    /// Opens a saved school's page; and "Add a school".
    let open: (HomeSchool) -> Void
    let add: () -> Void
}

/// A part of what My School's panel shows, as much of it as its top edge says (SnowlightCore's `shown`): what is not seen
/// takes no touch and is not read out.
struct PanelPart: ViewModifier, Animatable {
    let heights: PanelHeights
    let part: PanelStop
    var top: CGFloat

    nonisolated var animatableData: CGFloat {
        get { top }
        set { top = newValue }
    }

    func body(content: Content) -> some View {
        let shown = heights.shown(at: Double(top))
        let much: Double = part == PanelStop.page ? shown.page : part == PanelStop.list ? shown.list : shown.row
        content
            .opacity(much)
            .allowsHitTesting(much > 0)
            .accessibilityHidden(true, isEnabled: much <= 0)
            .environment(\.partIsAway, much <= 0)
    }
}

extension EnvironmentValues {
    /// Whether the part of the panel a view is in is out of sight.
    @Entry var partIsAway = false
}
