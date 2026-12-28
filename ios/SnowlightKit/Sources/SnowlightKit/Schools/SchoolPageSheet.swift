// The whole page of any school (lead ruling R39): from a saved school's row, a school found in Search, or
// the card of one tapped on the map. No app drawing has it, so it is the simplest form of what the app
// draws already: My School's own content (MySchool/SchoolDay.swift) in the system's sheet, with the map
// card's two actions at the foot, and no map behind it. The home school stays the home school until a person
// taps the first of them.
//
// Close stands at the sheet's top corner and the share button beside it, two rounds of one size on one line,
// which they share with the district line; they stay as the page scrolls. The page starts under them where its
// first line needs the whole width: at the accessibility text sizes, under a line that stands over the school,
// and where the page has only a line to say.
//
// On the open iPhone Duo the same is in the panel that floats over the map, in place of what that panel
// held, with the Why page's round button that goes back (Panel/GlassPanel.swift). A fold with a page open
// moves it from the one to the other (Schools/SchoolDays.swift).
//
// The chance's Why opens inside it: in the sheet the Why page as it covers My School, in the panel the one
// pushed into My School's (MySchool/WhyPage.swift), with the day's alert under it, since the map beside the
// panel may be another page's.
//
// Every word is the model's (SnowlightCore's Screens/SchoolPage.swift).

import SnowlightCore
import SwiftUI

/// The page that may be open, and what is asked of the app from it and to open it.
struct SchoolPages {
    let days: SchoolDays
    /// Opens a saved school's page, or My School for the home school.
    let open: (HomeSchool) -> Void
    /// Opens My School.
    let openHome: () -> Void
    /// Makes a school the home school, which opens My School.
    let makeHome: (PickRow) -> Void
    /// Saves a school.
    let save: (PickRow) -> Void
}

private struct SchoolPagesKey: EnvironmentKey {
    static let defaultValue: SchoolPages? = nil
}

extension EnvironmentValues {
    /// The page of any school, and what opens one; nil where no page opens: on Pick, and on a page itself.
    var schoolPages: SchoolPages? {
        get { self[SchoolPagesKey.self] }
        set { self[SchoolPagesKey.self] = newValue }
    }
}

private struct SchoolPageIsOpenKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    /// Whether the page of a school is open, in the sheet or in a panel. My School's own Why makes way for
    /// it: its alert stands on the map beside the panel, where it would be read as the other school's, and
    /// a fold can cover the screen with one page only.
    var schoolPageIsOpen: Bool {
        get { self[SchoolPageIsOpenKey.self] }
        set { self[SchoolPageIsOpenKey.self] = newValue }
    }
}

/// Shows the open page in the system's sheet, wherever no panel over the map holds it, and tells the tabs
/// under it that one is open.
struct SchoolPageCover: ViewModifier {
    @ObservedObject var days: SchoolDays
    let pages: SchoolPages

    func body(content: Content) -> some View {
        content
            .environment(\.schoolPageIsOpen, days.isOpen)
            .sheet(isPresented: covers) {
                SchoolPageSheet(days: days, pages: pages)
                    .presentationDetents([.large])
                    .presentationDragIndicator(.hidden)
                    .presentationBackground(Color.token(.sheet))
            }
    }

    /// A fold takes the sheet away without closing the page.
    private var covers: Binding<Bool> {
        Binding(
            get: { days.isOpen && days.panels == 0 },
            set: { shown in
                if !shown && days.panels == 0 {
                    days.close()
                }
            }
        )
    }
}

private struct SchoolPageSheet: View {
    @ObservedObject var days: SchoolDays
    let pages: SchoolPages

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        let gap = CGFloat(ChanceBands.shareGap)
        let top = CGFloat(Bands.length(Band.contentTop))
        let margin = CGFloat(Bands.length(Band.marginBottomBar))
        // The room of the buttons, with the gap before each.
        let corner: CGFloat = (TopRowRound.side + gap) * (share == nil ? 1 : 2)
        if let why = days.why {
            WhyPage(why: why.page, chance: why.chance, kept: days.keptWhy, widened: {}, close: { days.closeWhy() })
        } else {
            ZStack(alignment: .topTrailing) {
                ScrollView(.vertical) {
                    SchoolPageColumn(days: days, pages: pages, corner: isBeside ? corner : 0)
                        .readableColumn()
                        .padding(.horizontal, margin)
                        .padding(.top, isBeside ? top : top + TopRowRound.side + gap)
                        .padding(.bottom, 24)
                        .frame(maxWidth: .infinity)
                }
                .scrollBounceBehavior(.basedOnSize)
                .modifier(KeepsScroll(days.kept))
                // What scrolls up fades out before it can lie under the two buttons.
                .modifier(ClockVeil(.sheet, inset: top + TopRowRound.side, whole: 0.85))
                HStack(spacing: gap) {
                    if let handed = share {
                        ShareButton(share: handed)
                    }
                    Button {
                        days.close()
                    } label: {
                        TopRowRound(symbol: SymbolName.close, size: 15)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(SchoolPage.close.text)
                    .padding(-TopRowRound.reach)
                }
                .padding(.top, top)
                .padding(.trailing, margin)
                // Read before the page they stand over.
                .accessibilityElement(children: .contain)
                .accessibilitySortPriority(1)
            }
            .accessibilityAction(.escape) {
                days.close()
            }
        }
    }

    /// What the share button hands over; nil until the school's day is told.
    private var share: SchoolShare? {
        days.page?.model?.share
    }

    /// Whether the page's first line stands beside the buttons: the district line, or its shape.
    private var isBeside: Bool {
        guard let page = days.page, let model = page.model else {
            return false
        }
        let startsShort: Bool = model.header != nil || model.lead == MySchoolModel.Lead.loading
        return startsShort && page.lost.isEmpty && !textSize.isAccessibilitySize
    }
}

/// The page inside the panel that floats over the map.
struct SchoolPagePanel: View {
    @ObservedObject var days: SchoolDays
    let pages: SchoolPages

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let why = days.why {
                WhyPanel(why: why.page, chance: why.chance, close: { days.closeWhy() })
                if let alert = why.page.alert {
                    WhyAlert(alert: alert, fraction: why.chance.fraction, onMap: false)
                        .padding(.top, CGFloat(FloatingPlace.buttonInset))
                }
            } else {
                PanelBackButton(label: SchoolPage.back) {
                    days.close()
                }
                // The panel's column is 20 in from its sides and 22 from its top.
                .padding(.leading, CGFloat(FloatingPlace.buttonInset) - CGFloat(Bands.length(Band.marginBottomBar)))
                .padding(.top, CGFloat(FloatingPlace.buttonInset) - CGFloat(Bands.length(Band.contentTop)))
                .padding(.bottom, 12)
                SchoolPageColumn(days: days, pages: pages)
            }
        }
        .padding(.top, CGFloat(Bands.length(Band.contentTop)))
        .padding(.horizontal, CGFloat(Bands.length(Band.marginBottomBar)))
        .padding(.bottom, CGFloat(FloatingPlace.foot))
        .accessibilityAction(.escape) {
            if days.why == nil {
                days.close()
            } else {
                days.closeWhy()
            }
        }
    }
}

/// The page's own content: the school's day, and what can be done with the school.
private struct SchoolPageColumn: View {
    @ObservedObject var days: SchoolDays
    let pages: SchoolPages
    /// The room kept free at the end of the top row; nil where the page has its share button itself.
    var corner: CGFloat?

    var body: some View {
        if let page = days.page {
            VStack(alignment: .leading, spacing: 0) {
                if let model = page.model {
                    SchoolDay(model: model, lost: page.lost, corner: corner) {
                        days.openWhy()
                    }
                    // A page lists no other schools.
                    .environment(\.schoolPages, nil)
                } else {
                    ForEach(page.lost.indices, id: \.self) { index in
                        ShownLabel(page.lost[index])
                            .typeStyle(.cardLine)
                            .foregroundStyle(Color.token(.ink))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                if let row = page.row {
                    SchoolActions(
                        offers: page.offers,
                        openHome: pages.openHome,
                        makeHome: { pages.makeHome(row) },
                        save: { pages.save(row) }
                    )
                    .padding(.top, 20)
                }
            }
            .frame(maxWidth: .infinity, alignment: .topLeading)
        }
    }
}

/// The round button that goes back, in the panel's corner: the Why page's own form there.
private struct PanelBackButton: View {
    let label: ShownText
    let act: () -> Void

    var body: some View {
        let side = CGFloat(FloatingPlace.button)
        Button(action: act) {
            SymbolName.back.image
                .font(.system(size: 19, weight: .medium))
                .foregroundStyle(Color.token(.ink))
                .frame(width: side, height: side)
                .background {
                    Circle()
                        .fill(Color.panelFill(onGlass: true))
                }
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label.text)
    }
}
