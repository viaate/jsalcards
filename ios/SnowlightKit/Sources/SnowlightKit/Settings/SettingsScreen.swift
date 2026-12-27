// The Settings screen: its title, the Saved schools section once a school is picked
// (Settings/SavedSchools.swift) and before that a row in its place that opens Pick, the Appearance
// section and, on an iPhone Duo only, the Outside screen section right under it. The section on alerts stands after the
// schools (Alerts/AlertsSection.swift) and the one on friends last (Friends/FriendsSection.swift). It scrolls where it is
// taller than its room.
//
// Every word on it is a field of the screen's model. Its content keeps to the readable
// column (Layout/ReadableColumn.swift). The Outside screen section is drawn as Appearance
// is: the same heading and grey line beside it, the same tiles, ring and tick. It exists
// only when the model has it, so on any other iPhone Settings is as it was.
//
// At its foot are when this copy of the app stops opening and the drawing's last row
// (Settings/SettingsFootView.swift): at the page's own foot, where the drawing has it, and after the
// last section where the page is longer than its room or is in the open Duo's panel, which is only as
// tall as what it holds.
//
// On the open iPhone Duo the page is in the panel that floats over the map, over My School's own
// map with the school's marker (duo/html/land-settings-light.html; Panel/GlassPanel.swift).

import SnowlightCore
import SwiftUI

struct SettingsScreen: View {
    let model: SettingsModel
    /// Called with the appearance tile that was tapped.
    let choose: (AppearanceChoice) -> Void
    /// Called with the Outside screen tile that was tapped.
    let chooseOutsideScreen: (OutsideScreenChoice) -> Void
    /// What the Saved schools section asks for.
    let schools: SavedSchoolsActions
    /// My School's day, for the map behind the panel on the open iPhone Duo; nil with no school.
    let behind: MySchoolModel?

    @Environment(\.horizontalSizeClass) private var sizeClass
    /// How far the page is scrolled, kept over a fold.
    @State private var kept = KeptScroll()

    var body: some View {
        if sizeClass == .regular {
            WindowRoom { size, insets in
                if let place = floatingPanel(sizeClass: sizeClass, window: size, insets: insets) {
                    floats(place: place)
                } else {
                    page
                        .safeAreaPadding(insets)
                }
            }
        } else {
            page
        }
    }

    /// The page in the panel over the map.
    private func floats(place: PanelPlace) -> some View {
        ZStack(alignment: .topLeading) {
            MapWindow(place: place, callout: behind?.callout, marker: behind?.marker)
            if let floating = place.floating {
                GlassPanel(floating: floating, kept: kept) {
                    // The title's line starts 14 down the panel, clear of the grabber, as drawn.
                    VStack(alignment: .leading, spacing: 0) {
                        content(model.savedSchools)
                        SettingsFootView()
                            .padding(.top, 20)
                    }
                    .padding(.top, 6)
                    .padding(.bottom, CGFloat(FloatingPlace.foot))
                }
            }
        }
    }

    /// The page over the whole window.
    private var page: some View {
        ZStack(alignment: .topLeading) {
            Color.token(.page)
                .ignoresSafeArea()
            GeometryReader { room in
                ScrollView(.vertical) {
                    VStack(alignment: .leading, spacing: 0) {
                        content(model.savedSchools)
                        Spacer(minLength: 20)
                        SettingsFootView()
                    }
                    .frame(maxWidth: .infinity, minHeight: room.size.height, alignment: .topLeading)
                }
                .scrollBounceBehavior(.basedOnSize)
                .modifier(KeepsScroll(kept))
            }
        }
    }

    private func content(_ saved: SavedSchoolsSection?) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            PageTitle(model.title)
            if let section = saved {
                SavedSchoolsList(section: section, actions: schools)
            } else if let pick = model.pick {
                AddSchoolRow(title: pick, left: nil, height: 52, isUnderRows: false, add: schools.pick)
                    .padding(.horizontal, 20)
                    .padding(.top, 12)
            }
            AlertsSection()
            SectionHeading(title: model.heading, aside: model.followsPhone)
                .padding(.horizontal, 20)
                .padding(.top, saved == nil && model.pick == nil ? 24 : 13)
            AppearanceTiles(options: model.options, choose: choose)
                .padding(.horizontal, 20)
                .padding(.top, 16)
            if let row = model.outsideScreen {
                // Draft 3's gap between two sections (13 points), then the same
                // heading and tiles as Appearance.
                SectionHeading(title: row.heading, aside: row.aside)
                    .padding(.horizontal, 20)
                    .padding(.top, 13)
                OutsideScreenTiles(options: row.options, choose: chooseOutsideScreen)
                    .padding(.horizontal, 20)
                    .padding(.top, 16)
            }
            FriendsSection()
        }
        .readableColumn()
    }
}

/// A section's heading and, when there is one, the grey line beside it, at the right, on
/// one line as the draft draws them, both at full size: the line in the `meta` style, with
/// the draft's -0.2 tracking. The gap between the two is at least 12 points and otherwise
/// whatever is left, as the draft's row spreads them apart. (Run 43192616125 broke the
/// Outside screen row's line in two on the closed Duo: the stack's own spacing then stood
/// on both sides of the spacer, 24 points, and the line had no tracking.) The line is
/// never made smaller; if it ever does not fit, it ends in an ellipsis on one line, for a
/// person to see in the pictures. At the accessibility text sizes, where a line holds a word or
/// two, it goes whole under the heading.
struct SectionHeading: View {
    let title: ShownText
    let aside: ShownText?

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        if textSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 0) {
                heading
                line
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                heading
                    .layoutPriority(1)
                Spacer(minLength: 12)
                line
                    .lineLimit(1)
            }
        }
    }

    private var heading: some View {
        ShownLabel(title)
            .typeStyle(.titleSection)
            .foregroundStyle(Color.token(.ink))
            .accessibilityAddTraits(.isHeader)
    }

    @ViewBuilder private var line: some View {
        if let said = aside {
            ShownLabel(said)
                .typeStyle(.meta)
                .foregroundStyle(Color.token(.ink2))
        }
    }
}
