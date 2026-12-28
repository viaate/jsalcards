// Call it while no school is picked: what the tab will show, and the way to pick one.
//
// It is laid out as Apple's own view for a page with nothing on it (ContentUnavailableView): the tab's
// glyph, large and quiet, the tab's name, one line and one button, in the middle of the free room. Drawn
// here and not by that view, whose symbol, type and button are the system's and not the app's. Where the
// words have grown past the room, it scrolls. Where they fit there is no scroll view, over which iOS would
// draw the tab bar's glass lighter.
//
// A person meets it after "Not now" on Pick, which else lies over the whole window until there is a home school,
// and comes back when none of the saved ones is left (RootView.showsPick). Its button opens Pick. My School has
// the map of the whole country then (MySchool/NoSchoolMap.swift). A tab with a school picked and no room for its panel is EmptyTab.

import SnowlightCore
import SwiftUI

struct NoSchoolTab: View {
    let model: PlainScreenModel
    let glyph: GlyphName
    /// Opens Pick.
    let pick: () -> Void

    /// The glyph's side: about what the system draws such a page's symbol at.
    @ScaledMetric(relativeTo: .title3) private var side: CGFloat = 56

    var body: some View {
        ZStack {
            Color.token(.page)
                .ignoresSafeArea()
            ViewThatFits(in: Axis.Set.vertical) {
                content
                ScrollView {
                    content
                }
                .modifier(ClockVeil(.page))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private var content: some View {
        VStack(spacing: 0) {
            glyph.decorative
                .resizable()
                .scaledToFit()
                .frame(width: side, height: side)
                .foregroundStyle(Color.token(.ink3))
            ShownLabel(model.title)
                .typeStyle(.titleSection)
                .foregroundStyle(Color.token(.ink))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
                .padding(.top, 12)
            if let line = model.line {
                ShownLabel(line)
                    .typeStyle(.meta)
                    .foregroundStyle(Color.token(.ink2))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 4)
            }
            Button(action: pick) {
                ShownLabel(model.pick)
                    .typeStyle(.textStrong)
                    .foregroundStyle(Color.token(.onSolid))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 24)
                    .padding(.vertical, 8)
                    .frame(minHeight: 48)
                    .background {
                        Capsule()
                            .fill(Color.token(.solid))
                    }
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .padding(.top, 20)
        }
        .padding(.horizontal, 32)
        .padding(.vertical, 20)
        .frame(maxWidth: CGFloat(ContentLayout.readableLimit))
        .frame(maxWidth: .infinity)
    }
}
