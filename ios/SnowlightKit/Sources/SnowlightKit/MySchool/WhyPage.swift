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
//   from 50%, and the one plain reason (WHY:45-51, :72-76);
// - the timeline (WHY:54-66, :78-85): now, when the snow starts, its heaviest hours, the cold at
//   the bus stop, and the day's own call, "Not posted yet";
// - what the chance adds up to: the start and each part that moved it, each with its amount,
//   and the total, as rows of the page's last kind (WHY:67-71). The draft draws one such row,
//   "On nights like this", which the site says from a file the app does not read; the sum is
//   what the site's own "Why 64%" shows, and all a calm day has to say.
//
// Its ground is the map's own color; the map itself is My School's. The page is laid out as My
// School is: over the whole window, its words inside the safe area, its panel's ground on to the
// bottom edge, and on the closed Duo up to the side controls or on under them, as the kept
// Outside screen choice says (PanelShape). It scrolls under the bar where it is longer than the
// window. On a wide window its words keep to the readable width.
//
// VoiceOver: the button is "Back" (the site's own word), each row is one element, and the
// two-finger scrub goes back too. Every word is the model's (ChanceDetails.Why), every length
// a band of SnowlightCore's ChanceBands.swift.

import SnowlightCore
import SwiftUI

struct WhyPage: View {
    let why: ChanceDetails.Why
    let chance: MySchoolModel.Chance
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
                page(room: room.size, insets: room.safeAreaInsets)
                    .ignoresSafeArea()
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
                    title
                }
            }
        }
        .tint(Color.token(.mapInk))
        .accessibilityAction(.escape) {
            close()
        }
    }

    /// The school's name over the day, in the bar: one line each, so a long name ends in an
    /// ellipsis (it is whole on My School), and no larger than the bar has room for.
    private var title: some View {
        VStack(alignment: .center, spacing: 0) {
            if let school = why.school {
                ShownLabel(school)
                    .typeStyle(.counts)
                    .foregroundStyle(Color.token(.mapInk))
                    .lineLimit(1)
            }
            why.day.text
                .fontWeight(.regular)
                .typeStyle(.tick)
                .foregroundStyle(Color.token(.mapInk2))
                .lineLimit(1)
        }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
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
                        grabberCentre: insets.leading + room.width / 2
                    ) {
                        inset(insets: insets, under: under)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .topLeading)
            }
            .scrollBounceBehavior(.basedOnSize)
            .ignoresSafeArea()
        }
    }

    /// The bar's room, the day's alert and the room under it, or the bar's room alone.
    private func card(insets: EdgeInsets, width: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let alert = why.alert {
                WhyAlert(alert: alert, fraction: chance.fraction)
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

    // The panel ---------------------------------------------------------------------------------

    /// The panel's words, in from its edges and out of the safe area's insets.
    private func inset(insets: EdgeInsets, under: CGFloat) -> some View {
        let margin = CGFloat(Bands.length(shape == PanelShape.bottomBar ? Band.marginBottomBar : Band.marginOutside))
        return content
            .padding(.top, CGFloat(ChanceBands.pageTop))
            .padding(.leading, insets.leading + margin)
            .padding(.trailing, under + margin)
            .padding(.bottom, insets.bottom + CGFloat(ChanceBands.pageBottom))
    }

    private var content: some View {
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
                sentence.text
                    .fontWeight(.medium)
                    .typeStyle(.counts)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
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
private struct WhyAlert: View {
    let alert: ChanceDetails.Alert
    let fraction: Double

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
            shape
                .fill(Color.token(.sheet))
                .shadow(color: Color.black.opacity(colorScheme == .dark ? 0.5 : 0.16), radius: 14, x: 0, y: 10)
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

    var body: some View {
        WordsAndValue(alignment: VerticalAlignment.center) {
            WhyWords(title: moment.title, line: moment.line, quiet: moment.kind == ChanceDetails.MomentKind.present)
        } value: {
            if let value = moment.value {
                value.text
                    .fontWeight(moment.kind == ChanceDetails.MomentKind.call ? Font.Weight.medium : Font.Weight.bold)
                    .typeStyle(.panelLine)
                    .foregroundStyle(moment.kind == ChanceDetails.MomentKind.call ? Color.token(.ink2) : Color.token(.chanceInk))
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
                    .fill(Color.token(.fill))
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
                .fill(Color.token(.sheet))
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
    /// The row of now: grey and smaller (WHY:62).
    var quiet: Bool = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if quiet {
                title.text
                    .fontWeight(.semibold)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                ShownLabel(title)
                    .typeStyle(.counts)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let said = line {
                ShownLabel(said)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// What the chance adds up to: each part a row, its amount at the end, then the total, and the
/// quiet line for what did not move it.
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
            if let still = why.still {
                ShownLabel(still)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(ChanceBands.stillGap))
            }
        }
    }
}

private struct WhyPart: View {
    let part: ChanceDetails.Part
    /// The total's row.
    let whole: Bool

    var body: some View {
        WordsAndValue(alignment: VerticalAlignment.top) {
            VStack(alignment: .leading, spacing: CGFloat(ChanceBands.pieceGap)) {
                WhyWords(title: part.title, line: part.line)
                ForEach(part.pieces.indices, id: \.self) { index in
                    HStack(alignment: .firstTextBaseline, spacing: CGFloat(ChanceBands.rowRoom)) {
                        ShownLabel(part.pieces[index].title)
                        Spacer(minLength: 0)
                        ShownLabel(part.pieces[index].value)
                    }
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                }
            }
        } value: {
            ShownLabel(part.value)
                .typeStyle(.counts)
                .foregroundStyle(whole || part.lowers ? Color.token(.ink) : Color.token(.chanceInk))
        }
        .padding(.vertical, CGFloat(ChanceBands.partPadding))
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}
