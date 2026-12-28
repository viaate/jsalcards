// "Why 64%?", the page a tap on "Why 64%" opens over My School (R36, lane CHANCE): approved
// draft 3's Why page (premium/d3t/why-chance-light.html, "WHY"), as far as the site has the
// facts today, and on the closed iPhone Duo its Duo page (duo/html/closed-why-light.html).
//
// Top to bottom:
// - the bar: the button that goes back, and the school's name over the day (WHY:15-21). It is the
//   system's own navigation bar (LEAD-RULINGS R15: no bar of the app's own anywhere), so the
//   button is the system's glass circle at the top on an iPhone, and on the closed Duo the
//   system puts it where its side controls are, as the Duo page draws it;
// - the day's alert in a card over the map's ground (WHY:24-42, :60-68), on a day with one;
// - the panel: "Why 64%?", the chance's line, what the chance was at the run before, the badge
//   from 50%, and the first sentence of the one plain reason (WHY:45-51, :72-76);
// - the timeline (WHY:54-66, :78-85): now, when the snow starts, its heaviest hours, the cold at
//   the bus stop, and the day's own call, "Not posted yet";
// - what the chance adds up to: the start and each part that moved it, each with its amount,
//   and the total, as rows of the page's last kind (WHY:67-71). The draft draws one such row,
//   "On nights like this", which the site says from a file the app does not read; the sum is
//   what the site's own "Why 64%" shows, and all a calm day has to say.
//
// Few words stand open: a row is its title, its number and at most one short line. The rest of the reason, a
// part's sentence and what the bus hour is open with a tap on their row, which has a small arrow (WhyFold). The
// words are the site's own, none left out.
//
// Its ground is the map's own color; the map itself is My School's. The page is laid out as My
// School is: over the whole window, its words inside the safe area, its panel's ground on to the
// bottom edge, and on the closed Duo up to the side controls or on under them, as the kept
// Outside screen choice says (PanelShape). It scrolls under the bar where it is longer than the
// window. On a wide window its words keep to the readable width.
//
// On the open Duo, whose panel floats over the map, the page is pushed inside that panel instead
// (WhyPanel; design/app/duo/NOTES.md, "Open display: the other tabs"): the same words, the button
// that goes back in the panel's corner, and the alert's card on the map beside the panel, in glass.
//
// VoiceOver: the button is "Back" (the site's own word), each row is one element, and the
// two-finger scrub goes back too. Every word is the model's (ChanceDetails.Why), every length
// a band of SnowlightCore's ChanceBands.swift.

import SnowlightCore
import SwiftUI

struct WhyPage: View {
    let why: ChanceDetails.Why
    let chance: MySchoolModel.Chance
    /// How far the page is scrolled, kept over a fold.
    let kept: KeptScroll
    /// Called when the window has grown wide enough for the page's place in the panel that floats
    /// over the map: an iPhone Duo opened with the page up.
    let widened: () -> Void
    let close: () -> Void

    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// The height of all that is over the panel: the bar's room, the alert's card and its own.
    @State private var topHeight: CGFloat = 0

    var body: some View {
        NavigationStack {
            // It keeps to the safe area, so it is told the safe area's insets, the bar's with
            // them; what is in it is laid out over the whole window.
            GeometryReader { room in
                let floats: Bool = isWide(room: room.size, insets: room.safeAreaInsets)
                page(room: room.size, insets: room.safeAreaInsets)
                    .ignoresSafeArea()
                    .onChange(of: floats) {
                        if floats {
                            widened()
                        }
                    }
            }
            .background {
                Color.token(.mapBg)
                    .ignoresSafeArea()
                    .accessibilityHidden(true)
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button(action: close) {
                        SymbolName.back.image
                    }
                    .accessibilityLabel(why.back.text)
                }
                ToolbarItem(placement: .principal) {
                    WhyTitle(why: why, ink: Token.mapInk, ink2: Token.mapInk2)
                }
            }
        }
        .tint(Color.token(.mapInk))
        .accessibilityAction(.escape) {
            close()
        }
    }

    /// True in a window where My School's panel floats over the map (Panel/WindowRoom.swift).
    private func isWide(room: CGSize, insets: EdgeInsets) -> Bool {
        let window = CGSize(
            width: insets.leading + room.width + insets.trailing,
            height: insets.top + room.height + insets.bottom
        )
        return floatingPanel(sizeClass: sizeClass, window: window, insets: insets) != nil
    }

    /// How the panel meets the system's controls: the phone's own rule (SnowlightCore's PanelShape).
    private var shape: PanelShape {
        panelShape(
            outsideScreen: outsideScreen,
            widthClass: sizeClass == .regular ? WidthClass.regular : WidthClass.compact
        )
    }

    /// The page over the whole window, whose safe area is `room` big and `insets` in from it.
    private func page(room: CGSize, insets: EdgeInsets) -> some View {
        // The panel's ground stops at the side controls Beside the map, and runs on under them
        // everywhere else; its words keep inside the safe area either way.
        let under: CGFloat = shape == PanelShape.outsideBeside ? 0 : insets.trailing
        let safeTrailing: CGFloat = insets.leading + room.width
        let windowHeight: CGFloat = insets.top + room.height + insets.bottom
        return ZStack(alignment: .bottomLeading) {
            // The panel's ground at the window's foot, for a scroll past the panel's end.
            Color.token(.sheet)
                .frame(width: safeTrailing + under, height: CGFloat(ChanceBands.footGround))
                .accessibilityHidden(true)
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 0) {
                    card(insets: insets, width: safeTrailing)
                    Panel(
                        width: safeTrailing + under,
                        minHeight: max(0, windowHeight - topHeight),
                        // The page has one height, so there is nothing to drag.
                        grip: nil
                    ) {
                        inset(insets: insets, under: under)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .topLeading)
            }
            .scrollBounceBehavior(.basedOnSize)
            // iOS 27 draws a hard band with a line under the bar by itself; iOS 26 fades, as this asks for.
            .scrollEdgeEffectStyle(.soft, for: .top)
            .modifier(KeepsScroll(kept))
            // The map's color stays behind the bar, down to under the title's second line.
            .modifier(ClockVeil(.mapBg, inset: insets.top, whole: 0.85))
            .ignoresSafeArea()
        }
    }

    /// The bar's room, the day's alert and the room under it, or the bar's room alone.
    private func card(insets: EdgeInsets, width: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let alert = why.alert {
                WhyAlert(alert: alert, fraction: chance.fraction, onMap: false)
                    .padding(.horizontal, CGFloat(ChanceBands.pageSide))
                    .padding(.bottom, CGFloat(ChanceBands.alertToPanel))
            }
        }
        .padding(.top, insets.top + CGFloat(ChanceBands.barToCard))
        .padding(.leading, insets.leading)
        .frame(width: width, alignment: .topLeading)
        .onGeometryChange(for: CGFloat.self) { part in
            part.size.height
        } action: { height in
            topHeight = height
        }
    }

    /// The panel's words, in from its edges and out of the safe area's insets.
    private func inset(insets: EdgeInsets, under: CGFloat) -> some View {
        let margin = CGFloat(Bands.length(shape == PanelShape.bottomBar ? Band.marginBottomBar : Band.marginOutside))
        return WhyContent(why: why, chance: chance)
            .padding(.top, CGFloat(ChanceBands.pageTop))
            .padding(.leading, insets.leading + margin)
            .padding(.trailing, under + margin)
            .padding(.bottom, insets.bottom + CGFloat(ChanceBands.pageBottom))
    }
}

/// The school's name over the day: one line each, so a long name ends in an ellipsis (it is
/// whole on My School), and no larger than the bar has room for.
private struct WhyTitle: View {
    let why: ChanceDetails.Why
    let ink: Token
    let ink2: Token

    var body: some View {
        VStack(alignment: .center, spacing: 0) {
            if let school = why.school {
                ShownLabel(school)
                    .typeStyle(.counts)
                    .foregroundStyle(Color.token(ink))
                    .lineLimit(1)
            }
            why.day.text
                .fontWeight(.regular)
                .typeStyle(.tick)
                .foregroundStyle(Color.token(ink2))
                .lineLimit(1)
        }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// The page inside the panel that floats over the map: its bar's button and name in the panel's
/// top row, Apple's 48 round button 16 in from the corner, and the page's words under them.
struct WhyPanel: View {
    let why: ChanceDetails.Why
    let chance: MySchoolModel.Chance
    let close: () -> Void

    var body: some View {
        let button = CGFloat(FloatingPlace.button)
        let inset = CGFloat(FloatingPlace.buttonInset)
        VStack(alignment: .leading, spacing: 0) {
            ZStack(alignment: .leading) {
                WhyTitle(why: why, ink: Token.ink, ink2: Token.ink2)
                    .frame(maxWidth: .infinity)
                    .padding(.horizontal, button)
                Button(action: close) {
                    SymbolName.back.image
                        .font(.system(size: 19, weight: .medium))
                        .foregroundStyle(Color.token(.ink))
                        .frame(width: button, height: button)
                        .background {
                            Circle()
                                .fill(Color.panelFill(onGlass: true))
                        }
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(why.back.text)
                // The panel's column is 20 in from its sides and 22 from its top.
                .padding(.leading, inset - CGFloat(Bands.length(Band.marginBottomBar)))
            }
            .padding(.top, inset - CGFloat(Bands.length(Band.contentTop)))
            WhyContent(why: why, chance: chance)
                .padding(.top, inset)
        }
        .accessibilityAction(.escape) {
            close()
        }
    }
}

/// The page's words, from its question to what the chance adds up to.
private struct WhyContent: View {
    let why: ChanceDetails.Why
    let chance: MySchoolModel.Chance

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(why.title)
                .typeStyle(.cantReach)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            ShownLabel(chance.meaning)
                .typeStyle(.counts)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, CGFloat(ChanceBands.subGap))
            if let moved = chance.details?.moved {
                ShownLabel(moved)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(ChanceBands.subLineGap))
            }
            if let badge = chance.details?.badge {
                ChanceBadge(word: badge, fraction: chance.fraction)
                    .padding(.top, CGFloat(ChanceBands.pageBadgeGap))
            }
            if let sentence = why.sentence {
                WhyFold(more: why.rest) { arrow in
                    HStack(alignment: .firstTextBaseline, spacing: CGFloat(ChanceBands.arrowGap)) {
                        sentence.text
                            .fontWeight(.medium)
                            .typeStyle(.counts)
                            .foregroundStyle(Color.token(.ink))
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        arrow
                    }
                } rest: {
                    WhyRest(words: why.rest)
                }
                .padding(.top, CGFloat(ChanceBands.sentenceGap))
            }
            if !why.moments.isEmpty {
                WhyTimeline(moments: why.moments)
                    .padding(.top, CGFloat(ChanceBands.timelineGap))
            }
            WhySum(why: why)
                .padding(.top, CGFloat(ChanceBands.sumGap))
        }
        .readableColumn()
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }
}

/// The day's alert over the map's ground (WHY:24-42): its title in the alert's color, who gave
/// it, and under a hairline that it counts toward the chance, with the chance's pie.
struct WhyAlert: View {
    let alert: ChanceDetails.Alert
    let fraction: Double
    /// True beside the panel that floats over the map: the card is then glass, as all that
    /// floats on the map is.
    let onMap: Bool

    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: CGFloat(ChanceBands.alertGap)) {
                SymbolName.alertRound.image
                    .font(.system(size: 21, weight: .semibold))
                    .foregroundStyle(Color.token(.alert))
                    .frame(width: CGFloat(ChanceBands.alertIcon))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: CGFloat(ChanceBands.alertLineGap)) {
                    ShownLabel(alert.title)
                        .typeStyle(.alertTitle)
                        .foregroundStyle(Color.token(.alertInk))
                        .fixedSize(horizontal: false, vertical: true)
                    ShownLabel(alert.line)
                        .typeStyle(.panelLine)
                        .foregroundStyle(Color.token(.ink2))
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            ChanceRule()
                .padding(.leading, CGFloat(ChanceBands.alertRuleStart))
                .padding(.top, CGFloat(ChanceBands.alertRuleTop))
                .padding(.bottom, CGFloat(ChanceBands.alertRuleBottom))
            HStack(alignment: .center, spacing: CGFloat(ChanceBands.alertGap)) {
                ChancePie(fraction: fraction)
                    .frame(width: CGFloat(ChanceBands.alertPie), height: CGFloat(ChanceBands.alertPie))
                    .frame(width: CGFloat(ChanceBands.alertIcon))
                alert.counts.text
                    .fontWeight(.semibold)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.top, CGFloat(ChanceBands.alertTop))
        .padding(.horizontal, CGFloat(ChanceBands.alertSide))
        .padding(.bottom, CGFloat(ChanceBands.alertBottom))
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            let shape = RoundedRectangle(cornerRadius: CGFloat(ChanceBands.alertRadius), style: RoundedCornerStyle.circular)
            if onMap {
                Color.clear
                    .glassEffect(Glass.regular, in: shape)
            } else {
                shape
                    .fill(Color.token(.sheet))
                    .shadow(color: Color.black.opacity(colorScheme == .dark ? 0.5 : 0.16), radius: 14, x: 0, y: 10)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// What comes, first to last, along a rail (WHY:54-66): a dot for now, a ring for what the
/// forecast has ahead, and the day's own call on a tinted ground.
private struct WhyTimeline: View {
    let moments: [ChanceDetails.Moment]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(moments.indices, id: \.self) { index in
                WhyMoment(moment: moments[index])
            }
        }
        .background(alignment: .topLeading) {
            if moments.count > 1 {
                RoundedRectangle(cornerRadius: CGFloat(ChanceBands.railWidth) / 2, style: RoundedCornerStyle.circular)
                    .fill(Color.token(.rail))
                    .frame(width: CGFloat(ChanceBands.railWidth))
                    .padding(.top, CGFloat(ChanceBands.railTop))
                    .padding(.bottom, CGFloat(ChanceBands.railBottom))
                    .padding(.leading, CGFloat(ChanceBands.railCentre) - CGFloat(ChanceBands.railWidth) / 2)
                    .accessibilityHidden(true)
            }
        }
    }
}

private struct WhyMoment: View {
    let moment: ChanceDetails.Moment

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        WhyFold(more: moment.more) { arrow in
            row(arrow)
        } rest: {
            WhyRest(words: moment.more)
                .padding(.leading, CGFloat(ChanceBands.momentStart))
                .padding(.bottom, CGFloat(ChanceBands.partPadding))
        }
    }

    private func row(_ arrow: WhyArrow?) -> some View {
        WordsAndValue(alignment: VerticalAlignment.center) {
            WhyWords(title: moment.title, line: moment.line, arrow: arrow, quiet: moment.kind == ChanceDetails.MomentKind.present, amounts: moment.kind == ChanceDetails.MomentKind.ahead)
        } value: {
            if let value = moment.value {
                value.text
                    .fontWeight(moment.kind == ChanceDetails.MomentKind.call ? Font.Weight.medium : Font.Weight.bold)
                    .typeStyle(.panelLine)
                    .foregroundStyle(moment.kind == ChanceDetails.MomentKind.call ? Color.token(.ink2) : Color.token(.chanceInk))
                    .accessibilityLabel(moment.kind == ChanceDetails.MomentKind.ahead ? value.aloud.text : value.text)
            }
        }
        .padding(.leading, CGFloat(ChanceBands.momentStart))
        .frame(maxWidth: .infinity, minHeight: height, alignment: .leading)
        .overlay(alignment: .leading) {
            mark
                .frame(width: 2 * CGFloat(ChanceBands.railCentre))
                .accessibilityHidden(true)
        }
        .background {
            if moment.kind == ChanceDetails.MomentKind.call {
                RoundedRectangle(cornerRadius: CGFloat(ChanceBands.callRadius), style: RoundedCornerStyle.circular)
                    .fill(Color.panelFill(onGlass: onGlass))
                    .padding(.horizontal, -CGFloat(ChanceBands.callReach))
            }
        }
        .padding(.top, moment.kind == ChanceDetails.MomentKind.call ? CGFloat(ChanceBands.callGap) : 0)
        .accessibilityElement(children: .combine)
    }

    private var height: CGFloat {
        switch moment.kind {
        case .present:
            return CGFloat(ChanceBands.nowHeight)
        case .ahead:
            return CGFloat(ChanceBands.momentHeight)
        case .call:
            return CGFloat(ChanceBands.callHeight)
        }
    }

    /// The dot of now, the ring of what is ahead, the building of the day's call (the draft's
    /// school badge waits with every other).
    @ViewBuilder private var mark: some View {
        switch moment.kind {
        case .present:
            Circle()
                .fill(Color.token(.ink))
                .frame(width: CGFloat(ChanceBands.nowDot), height: CGFloat(ChanceBands.nowDot))
        case .ahead:
            Circle()
                .fill(Color.panelGround(onGlass: onGlass))
                .overlay {
                    Circle()
                        .strokeBorder(Color.token(.ink4), lineWidth: CGFloat(ChanceBands.nodeLine))
                }
                .frame(width: CGFloat(ChanceBands.node), height: CGFloat(ChanceBands.node))
        case .call:
            GlyphName.schoolFill.decorative
                .resizable()
                .scaledToFit()
                .frame(width: CGFloat(ChanceBands.alertPie), height: CGFloat(ChanceBands.alertPie))
                .foregroundStyle(Color.token(.ink))
        }
    }
}

/// A row's words: its title and, under it, its line.
private struct WhyWords: View {
    let title: ShownText
    let line: ShownText?
    /// The arrow of a row that opens, after its title.
    let arrow: WhyArrow?
    /// The row of now: grey and smaller (WHY:62).
    var quiet: Bool = false
    /// The line is an amount or a time to come, whose units VoiceOver reads whole.
    var amounts: Bool = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if quiet {
                title.text
                    .fontWeight(.semibold)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                HStack(alignment: .firstTextBaseline, spacing: CGFloat(ChanceBands.arrowGap)) {
                    ShownLabel(title)
                        .typeStyle(.counts)
                        .foregroundStyle(Color.token(.ink))
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    arrow
                }
            }
            if let said = line {
                ShownLabel(said)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityLabel(amounts ? said.aloud.text : said.text)
            }
        }
    }
}

/// What the chance adds up to: each part a row, its amount at the end, then the total. A tap on a row opens its sentence
/// and what a joined part adds together; on the total's, what did not move it.
private struct WhySum: View {
    let why: ChanceDetails.Why

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(why.parts.indices, id: \.self) { index in
                ChanceRule()
                WhyPart(part: why.parts[index], whole: false)
            }
            ChanceRule()
            WhyPart(part: why.total, whole: true)
        }
    }
}

private struct WhyPart: View {
    let part: ChanceDetails.Part
    /// The total's row.
    let whole: Bool

    var body: some View {
        WhyFold(more: part.line, opens: !part.pieces.isEmpty) { arrow in
            WordsAndValue(alignment: VerticalAlignment.firstTextBaseline) {
                WhyWords(title: part.title, line: nil, arrow: arrow)
            } value: {
                ShownLabel(part.value)
                    .typeStyle(.counts)
                    .foregroundStyle(whole || part.lowers ? Color.token(.ink) : Color.token(.chanceInk))
            }
            .padding(.vertical, CGFloat(ChanceBands.partPadding))
            .frame(maxWidth: .infinity, minHeight: CGFloat(ChanceBands.partHeight), alignment: .leading)
            .accessibilityElement(children: .combine)
        } rest: {
            VStack(alignment: .leading, spacing: CGFloat(ChanceBands.pieceGap)) {
                WhyRest(words: part.line)
                ForEach(part.pieces.indices, id: \.self) { index in
                    WordsAndValue(alignment: VerticalAlignment.firstTextBaseline) {
                        ShownLabel(part.pieces[index].title)
                    } value: {
                        ShownLabel(part.pieces[index].value)
                    }
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.bottom, CGFloat(ChanceBands.partPadding))
        }
    }
}

/// A row of the page that opens the rest of its words with a tap, where it has any: a button then, with an arrow, and any
/// other row as it is. VoiceOver says the rest after the row's own words, open or closed.
private struct WhyFold<Row: View, Rest: View>: View {
    private let more: ShownText?
    private let opens: Bool
    private let row: (WhyArrow?) -> Row
    private let rest: Rest

    @State private var isOpen: Bool

    init(more: ShownText?, opens: Bool = false, @ViewBuilder row: @escaping (WhyArrow?) -> Row, @ViewBuilder rest: () -> Rest) {
        self.more = more
        self.opens = opens || more != nil
        self.row = row
        self.rest = rest()
#if DEBUG
        _isOpen = State(initialValue: Tour.opensTheWhysRows)
#else
        _isOpen = State(initialValue: false)
#endif
    }

    var body: some View {
        if opens {
            VStack(alignment: .leading, spacing: 0) {
                Button {
                    isOpen.toggle()
                } label: {
                    row(WhyArrow(isOpen: isOpen))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .spokenValue(more)
                if isOpen {
                    rest
                }
            }
        } else {
            row(nil)
        }
    }
}

/// The small arrow of a row that opens: down, and up once it is open.
private struct WhyArrow: View {
    let isOpen: Bool

    var body: some View {
        SymbolName.unfold.image
            .font(.footnote.weight(.semibold))
            .foregroundStyle(Color.token(.ink2))
            .rotationEffect(.degrees(isOpen ? 180 : 0))
            .accessibilityHidden(true)
    }
}

/// The words a tap on a row opens, under it. A count in them stands on one line, but at the accessibility text sizes.
private struct WhyRest: View {
    let words: ShownText?

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        if let said = words {
            ShownLabel(textSize.isAccessibilitySize ? said : said.counted)
                .typeStyle(.sub)
                .foregroundStyle(Color.token(.ink2))
                .fixedSize(horizontal: false, vertical: true)
                // The row's own value already.
                .accessibilityHidden(true)
        }
    }
}
