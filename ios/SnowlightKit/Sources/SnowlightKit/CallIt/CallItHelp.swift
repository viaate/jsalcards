// What the "?" on the Call it page opens (December 26, 2026): a sheet about half as high as the window with four short
// lines, a mark before each, that flakes have no cash value, and "All rules". A tap on that turns the same sheet to the full
// rules, as high as it goes, with the way back in its corner. It never opens by itself.
//
// The first page is as high as its lines, so that none of them is under its end on a small iPhone; at the largest text sizes
// it is as high as it goes. Both pages scroll. Every word is the model's (SnowlightCore's `CallItModel.HowItWorks`).

import SnowlightCore
import SwiftUI

/// The two pages of the sheet.
enum CallItHelpPage {
    case steps
    case rules
}

/// Shows the sheet over the page while it has something to show.
struct CallItHelpSheet: ViewModifier {
    let works: CallItModel.HowItWorks
    @Binding var page: CallItHelpPage?

    func body(content: Content) -> some View {
        content.sheet(isPresented: isShown) {
            CallItHelp(works: works, page: $page)
        }
    }

    private var isShown: Binding<Bool> {
        Binding(
            get: { page != nil },
            set: { shown in
                if !shown {
                    page = nil
                }
            }
        )
    }
}

private struct CallItHelp: View {
    let works: CallItModel.HowItWorks
    @Binding var page: CallItHelpPage?

    @Environment(\.dynamicTypeSize) private var typeSize
    /// How high the first page is: what its lines come to at the standard text size, until they are laid out.
    @State private var height: CGFloat = CallItHelp.top + CallItHelp.disc + 4 * CallItHelp.row + 2 * CallItHelp.footGap + CallItLength.reach

    var body: some View {
        // As the sheet goes, `page` is nil a moment before it is gone.
        Group {
            if page == CallItHelpPage.rules {
                rules
            } else {
                steps
            }
        }
        .presentationDetents(page == CallItHelpPage.rules || typeSize.isAccessibilitySize ? [.large] : [.height(height)])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.token(.sheet))
        .presentationCornerRadius(CallItHelp.corner)
    }

    private static let corner: CGFloat = 36
    private static let side: CGFloat = 26
    private static let top: CGFloat = 34
    private static let row: CGFloat = 66
    /// Over and under a line that is higher than its row, so that two of them do not read as one.
    private static let rowEdge: CGFloat = 12
    private static let disc: CGFloat = 42
    private static let rowGap: CGFloat = 16
    private static let footGap: CGFloat = 14

    // The four lines -----------------------------------------------------------------------------

    private var steps: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 0) {
                title(works.title)
                    .padding(.bottom, CallItLength.headGap)
                ForEach(works.steps.indices, id: \.self) { index in
                    HStack(spacing: CallItHelp.rowGap) {
                        mark(index)
                            .frame(width: CallItHelp.disc, height: CallItHelp.disc)
                            .background {
                                Circle()
                                    .fill(Color.token(.fill))
                            }
                            .accessibilityHidden(true)
                        ShownLabel(works.steps[index])
                            .modifier(CallItType(18, Font.Weight.medium, growsWith: Font.TextStyle.headline))
                            .foregroundStyle(Color.token(.ink))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.vertical, CallItHelp.rowEdge)
                    .frame(minHeight: CallItHelp.row)
                }
                foot
                    .padding(.top, CallItHelp.footGap)
            }
            .padding(.horizontal, CallItHelp.side)
            .padding(.top, CallItHelp.top)
            .padding(.bottom, CallItHelp.footGap)
            .readableColumn()
            .frame(maxWidth: .infinity)
            .onGeometryChange(for: CGFloat.self) { room in
                room.size.height
            } action: { now in
                height = now
            }
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    /// A side's dot, the coin, two arrows and the flame: one to a line, in the order of the lines.
    @ViewBuilder private func mark(_ index: Int) -> some View {
        switch index {
        case 0:
            PickMark(side: CallSide.closed, onSolid: false)
                .frame(width: 17, height: 17)
        case 1:
            FlakeCoin()
                .frame(width: 24, height: 24)
        case 2:
            SymbolName.swap.image
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(Color.token(.ink))
        default:
            GlyphName.flame.decorative
                .resizable()
                .frame(width: 22, height: 22)
                .foregroundStyle(Color.token(.flame))
        }
    }

    /// "Flakes have no cash value. All rules", on one line where they fit.
    private var foot: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: CallItLength.cardCut) {
                cash
                    .fixedSize()
                all
            }
            VStack(spacing: 0) {
                cash
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                all
            }
        }
        .frame(maxWidth: .infinity)
    }

    private var cash: some View {
        ShownLabel(works.cash)
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
    }

    private var all: some View {
        Button {
            page = CallItHelpPage.rules
        } label: {
            ShownLabel(works.allRules)
                .modifier(CallItType(15, Font.Weight.semibold, growsWith: Font.TextStyle.subheadline))
                .foregroundStyle(Color.token(.ink))
                .fixedSize()
                .frame(minWidth: CallItLength.reach, minHeight: CallItLength.reach)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // All rules -------------------------------------------------------------------------------

    private var rules: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: CallItLength.tilesGap) {
                Button {
                    page = CallItHelpPage.steps
                } label: {
                    TopRowRound(symbol: SymbolName.back, size: 15)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(SchoolPage.back.text)
                .padding(-TopRowRound.reach)
                title(works.allRules)
                ForEach(works.rules.indices, id: \.self) { index in
                    ShownLabel(works.rules[index])
                        .typeStyle(.text)
                        .foregroundStyle(Color.token(.ink))
                        .fixedSize(horizontal: false, vertical: true)
                }
                ForEach(works.record.indices, id: \.self) { index in
                    ShownLabel(works.record[index])
                        .typeStyle(.counts)
                        .foregroundStyle(Color.token(.ink))
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.horizontal, CallItHelp.side)
            .padding(.top, CallItHelp.side)
            .padding(.bottom, CallItHelp.side)
            .readableColumn()
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    private func title(_ words: ShownText) -> some View {
        ShownLabel(words)
            .modifier(CallItType(28, Font.Weight.bold, tracking: -0.8, growsWith: Font.TextStyle.title))
            .foregroundStyle(Color.token(.ink))
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }
}
