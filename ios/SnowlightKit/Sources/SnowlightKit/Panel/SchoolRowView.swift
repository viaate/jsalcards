// The one row My School's panel shows once it is let down over the map: the school's name, one gray line under it and, where there
// is one, the big word at the right (the lead's picture of the one screen, Dec 27, 2026). What it says is SnowlightCore's
// (Screens/SchoolRow.swift), and so is how high it stands (`PanelRow`).
//
// The whole row is one button, from under the grabber's own down: it brings the page back. At the accessibility text sizes the word goes
// under the line, and all three may take two lines.

import SnowlightCore
import SwiftUI

struct SchoolRowView: View {
    let row: SchoolRow
    /// Whether the panel's grabber stands over it.
    var hasGrabber = true
    /// Whether it opens a screen, as "Why 41%" and "Map" do, and has their arrow at its end.
    var goesOnward = false
    /// From the window's edges to the words.
    let leading: CGFloat
    let trailing: CGFloat
    let tapped: () -> Void
    /// Called with the height the words need, each time that changes.
    let measures: (CGFloat) -> Void

    @Environment(\.dynamicTypeSize) private var typeSize
    /// The clock's side, which grows with the line it stands before.
    @ScaledMetric(relativeTo: .footnote) private var clock: CGFloat = 14

    @Environment(\.partIsAway) private var isAway

    var body: some View {
        // The room it needs is known before it is seen: the panel stops by it. Hidden from VoiceOver alone, a button that is
        // out of sight from the first frame was still found.
        ZStack(alignment: .topLeading) {
            words
                .onGeometryChange(for: CGFloat.self) { part in
                    part.size.height
                } action: { tall in
                    measures(tall)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.leading, leading)
                .padding(.trailing, trailing)
                .hidden()
            if !isAway {
                button
                    .transition(.identity)
            }
        }
    }

    private var button: some View {
        Button(action: tapped) {
            words
                .frame(maxWidth: .infinity, minHeight: CGFloat(PanelRow.box), alignment: .leading)
                .padding(.leading, leading)
                .padding(.trailing, trailing)
                .contentShape(UnderGrabber(over: hasGrabber ? CGFloat(PanelRow.tap - PanelRow.above) : 0))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(row.spoken.text)
        .padding(.top, CGFloat(PanelRow.above))
    }

    @ViewBuilder private var words: some View {
        if goesOnward {
            HStack(alignment: .center, spacing: 12) {
                told
                    .frame(maxWidth: .infinity, alignment: .leading)
                OnwardArrow()
            }
        } else {
            told
        }
    }

    @ViewBuilder private var told: some View {
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: CGFloat(PanelRow.gap)) {
                said
                word
            }
        } else {
            HStack(alignment: .center, spacing: 12) {
                said
                    .frame(maxWidth: .infinity, alignment: .leading)
                word
                    .fixedSize()
            }
        }
    }

    private var said: some View {
        VStack(alignment: .leading, spacing: CGFloat(PanelRow.gap)) {
            ShownLabel(row.name)
                .typeStyle(.textStrong)
                .foregroundStyle(Color.token(.ink))
                .lineLimit(lines)
            if let line = row.line {
                HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.postedGap))) {
                    if row.clock {
                        GlyphName.clock.decorative
                            .resizable()
                            .frame(width: clock, height: clock)
                            .accessibilityHidden(true)
                    }
                    ShownLabel(line)
                        .typeStyle(.cardNote)
                        .lineLimit(lines)
                }
                .foregroundStyle(Color.token(.ink2))
            }
        }
        .multilineTextAlignment(.leading)
    }

    @ViewBuilder private var word: some View {
        if let word = row.word {
            ShownLabel(word)
                .typeStyle(.schoolName)
                .foregroundStyle(Color.token(row.status?.inkToken ?? Token.ink))
                .lineLimit(lines)
        }
    }

    private var lines: Int {
        typeSize.isAccessibilitySize ? 2 : 1
    }
}

/// The row less what of it lies under the grabber's own button.
private struct UnderGrabber: Shape {
    let over: CGFloat

    func path(in rect: CGRect) -> Path {
        Path(CGRect(x: rect.minX, y: rect.minY + over, width: rect.width, height: max(0, rect.height - over)))
    }
}
