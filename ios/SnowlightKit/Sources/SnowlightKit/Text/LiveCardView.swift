// The live update's card, as the bubble in Messages holds it and as the picture that is sent with it shows it: the snow hill
// of the Home Screen's widget (Hill/HillDrawing.swift), a little higher, with the school's name over it. The snowflake is lit as far
// as the chance; a posted closing makes it whole under a blue sky. What it says stands in the snow.
//
// Messages lays the app's icon on the top left corner of every bubble an app fills, over what the app drew there. So
// the card leaves that corner to it and sets the name beside it. The picture has the icon drawn in the same place, a
// hair smaller, for whatever shows it without Messages' own.
//
// The card keeps one height through all it says, for the text size the phone is set to: Messages asks for its size
// once, when the chat opens, and a bubble must not jump as its words change. Messages also keeps the height a bubble once
// had, so where the phone's text was made larger since, the card takes the largest text it has room for there. Where everything
// stands is SnowlightCore's to say (State/CardPlan.swift); how broad a word is, is asked of the font here.
//
// How the light moves is SnowlightCore's too (State/CardLight.swift): one move with its length, and what is drawn at each
// moment of it. With Reduce Motion there is none. The figures of a number give way to the next one's, and no number
// between the two is ever drawn. A move that has begun ends before the next begins.
//
// It looks the same in a light and in a dark chat: the sky says what is so. VoiceOver reads the card as one element, in one line of
// SnowlightCore's (`LiveCard.spoken`).
//
// The app draws it for the picture it sends (Text/CardMessage.swift) and the app's part in Messages for the bubble
// (ios/Card, which compiles this same file). Every word is the model's.

import SnowlightCore
import SwiftUI
import UIKit

struct LiveCardView: View {
    let card: LiveCard
    /// Whether it stands where Messages lays no icon on it, and draws the icon itself: the picture that is sent with the
    /// message, and the card opened over the chat.
    var isPicture = false

    /// How much larger than usual the phone's text is, times a hundred, since iOS rounds what it gives.
    @ScaledMetric(relativeTo: .subheadline) var setting: CGFloat = 100

    var body: some View {
        GeometryReader { room in
            let plan = CardPlan(width: Double(room.size.width), height: Double(room.size.height), grown: Double(setting) / 100, hasRows: card.hill.isTwoRows)
            if CardPlan.isLow(Double(room.size.height)) {
                LowCard(hill: card.hill)
                    .overlay(alignment: .topLeading) {
                        if isPicture {
                            icon(1)
                        }
                    }
            } else {
                CardFace(hill: card.hill, plan: plan)
                    .overlay(alignment: .topLeading) {
                        if isPicture {
                            icon(CGFloat(plan.iconShare))
                        }
                    }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(card.spoken.text)
    }

    /// Under Messages' own icon, which is 31 by 24 points at 5 and 6.
    private func icon(_ share: CGFloat) -> some View {
        GlyphName.appIcon.decorative
            .resizable()
            .scaledToFill()
            .frame(width: 29 * share, height: 22 * share)
            .clipShape(Capsule(style: .continuous))
            .padding(.leading, 6 * share)
            .padding(.top, 7 * share)
    }

    /// The size it asks for in a room this wide, with text this much larger than usual; never none.
    static func size(in width: CGFloat, grown: CGFloat, hasRows: Bool = false) -> CGSize {
        let own: Double = CardPlan.width(in: Double(width), grown: Double(grown))
        return CGSize(width: CGFloat(own), height: CGFloat(CardPlan.height(width: own, grown: Double(grown), hasRows: hasRows)).rounded(.up))
    }
}

/// The card in a bubble Messages keeps too low for the hill: its words alone, in the sky, beside Messages' icon.
private struct LowCard: View {
    let hill: CardHill

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                ForEach(hill.few.big.indices, id: \.self) { at in
                    ShownLabel(hill.few.big[at])
                }
                if let day = hill.day {
                    ShownLabel(day)
                        .padding(.leading, 5)
                }
            }
            .font(Font.system(size: 15, weight: Font.Weight.bold))
            .lineLimit(2)
            if let small = hill.few.small {
                ShownLabel(small)
                    .font(Font.system(size: 12, weight: Font.Weight.semibold))
                    .lineLimit(1)
            }
        }
        .minimumScaleFactor(0.6)
        .foregroundStyle(Color.fixed(CardPlan.name(hill.light)))
        .padding(.leading, 43)
        .padding(.trailing, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(Color.fixed(HillInk.of(hill.light).sky[0]))
    }
}

/// The card where it stands, and its move from what it last said.
private struct CardFace: View {
    let hill: CardHill
    let plan: CardPlan

    @Environment(\.accessibilityReduceMotion) private var isStill

    /// The move that is drawn now; nil until the first card is, which is drawn at once.
    @State private var drawn: CardMove?
    /// How many moves there were, and how many are over: the part between is how far the last one is.
    @State private var count: Int = 0
    @State private var over: Double = 0
    /// What the card says by now, where a move is still under way.
    @State private var wanted: CardHill?
    @State private var moving: Task<Void, Never>?

    var body: some View {
        MovingHill(
            move: drawn ?? first, plan: plan, hill: HillScene(plan.hill, unit: CGFloat(plan.unit), side: CGFloat(plan.side / plan.unit), share: 0), start: Double(count - 1), over: over
        )
        .onChange(of: hill) { _, next in
            move(to: next)
        }
        .onAppear {
            if drawn == nil {
                drawn = first
            }
        }
        .onDisappear {
            // Put away half way to a closing, it comes back at the closing and not at a whole snowflake with no word.
            moving?.cancel()
            moving = nil
            drawn = nil
        }
    }

    private var first: CardMove {
        CardMove(still: hill)
    }

    private func move(to next: CardHill) {
        wanted = next
        guard moving == nil else {
            return
        }
        moving = Task { @MainActor in
            while let to = wanted, to != drawn?.next {
                let way = CardMove(from: drawn?.next, to: to, isStill: isStill)
                count += 1
                drawn = way
                if way.seconds > 0 {
                    withAnimation(.linear(duration: way.seconds)) {
                        over = Double(count)
                    }
                    do {
                        try await Task.sleep(for: .seconds(way.seconds))
                    } catch {
                        return
                    }
                } else {
                    over = Double(count)
                }
            }
            moving = nil
        }
    }
}

/// One moment of a move. SwiftUI asks for each as it draws it, so the light keeps the screen's own pace.
private struct MovingHill: View, Animatable {
    let move: CardMove
    let plan: CardPlan
    let hill: HillScene
    let start: Double
    var over: Double

    nonisolated var animatableData: Double {
        get { over }
        set { over = newValue }
    }

    var body: some View {
        let frame: CardFrame = move.frame(at: over - start)
        ZStack(alignment: .topLeading) {
            if let under = frame.under, let last = move.last {
                scene(under, level: last.level, closing: 0)
            }
            scene(frame.light, level: frame.level, closing: frame.closing)
                .opacity(frame.shown)
            name(frame)
            words(frame)
        }
        .clipped()
    }

    private func scene(_ light: Night.Light, level: Double, closing: Double) -> some View {
        var lit: HillScene = hill
        lit.share = level
        return HillFull(hill: lit, light: light, hasSky: true, skyEnd: CGFloat(plan.skyEnd), closing: closing)
    }

    /// Beside Messages' icon, in up to two lines.
    private func name(_ frame: CardFrame) -> some View {
        let own: TokenColor = CardPlan.name(frame.under ?? frame.light).turned(to: CardPlan.name(frame.light), frame.shown)
        return ShownLabel(named)
            .font(Font.system(size: CGFloat(plan.nameSize), weight: Font.Weight.medium))
            .foregroundStyle(Color.fixed(own.turned(to: CardPlan.name(CardPlan.closing), frame.closing)))
            .lineLimit(2)
            // Larger text gives way before a long name loses its end.
            .minimumScaleFactor(min(1, 9.8 / CGFloat(plan.nameSize)))
            .multilineTextAlignment(.leading)
            .padding(.vertical, 3)
            .frame(width: CGFloat(plan.nameTo - plan.nameFrom), alignment: .leading)
            .frame(minHeight: CGFloat(2 * plan.nameAt), maxHeight: CGFloat(plan.nameRoom))
            .fixedSize(horizontal: false, vertical: true)
            .padding(.leading, CGFloat(plan.nameFrom))
    }

    /// The school and its campus one under the other where they do not fit beside each other.
    private var named: ShownText {
        let font: UIFont = UIFont.systemFont(ofSize: CGFloat(plan.nameSize), weight: UIFont.Weight.medium)
        let room: CGFloat = CGFloat(plan.nameTo - plan.nameFrom)
        let own: ShownText = move.next.name
        let isBroken: Bool = own.width(in: font, tracking: 0) > room && own.parts.count == 2 && own.parts.allSatisfy { $0.width(in: font, tracking: 0) <= room }
        return isBroken ? own.stacked : own
    }

    @ViewBuilder private func words(_ frame: CardFrame) -> some View {
        if let turned = frame.turned, let last = move.last {
            turning(CardText(hill: last, plan: plan), CardText(hill: move.next, plan: plan), turned)
        } else {
            if let last = move.last, frame.last > 0 {
                CardWords(text: CardText(hill: last, plan: plan))
                    .opacity(frame.last)
            }
            if frame.next > 0 {
                CardWords(text: CardText(hill: move.next, plan: plan))
                    .opacity(frame.next)
            }
        }
    }

    /// One chance turns into another: its figures one by one, and only what differs of the rest.
    private func turning(_ last: CardText, _ next: CardText, _ part: Double) -> some View {
        let stays: Bool = move.last?.day == move.next.day && move.last?.line == move.next.line
        return ZStack(alignment: .topLeading) {
            if stays {
                lines(next.lines)
            } else {
                lines(last.lines).opacity(1 - part)
                lines(next.lines).opacity(part)
            }
            TurningNumber(last: last, next: next, part: CGFloat(part))
        }
    }

    private func lines(_ all: [HillLine]) -> some View {
        ForEach(all.indices, id: \.self) { at in
            HillWords(line: all[at])
        }
    }
}

/// The words of a card at rest.
private struct CardWords: View {
    let text: CardText

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(text.big.indices, id: \.self) { at in
                HillWords(line: text.big[at])
            }
            ForEach(text.lines.indices, id: \.self) { at in
                HillWords(line: text.lines[at])
            }
            if let words = text.hill.sentence {
                ShownLabel(words)
                    .font(Font.system(size: CGFloat(1.35 * text.plan.lineSize), weight: Font.Weight.bold))
                    .foregroundStyle(Color.fixed(text.ink.ink))
                    .lineLimit(3)
                    .minimumScaleFactor(0.6)
                    .multilineTextAlignment(.leading)
                    .frame(width: text.most, height: text.room, alignment: .leading)
                    .padding(.leading, CGFloat(text.plan.side))
                    .padding(.top, text.top)
            }
        }
    }
}

/// A number on its way to another. As the light climbs, each figure that differs rises a little and is gone, and then the new one
/// comes from under its place; as it sinks, the other way about. No figure is ever cut, and no two are read at once.
private struct TurningNumber: View {
    let last: CardText
    let next: CardText
    let part: CGFloat

    /// A figure of the two numbers, counted from the last one: ones over ones, tens over tens.
    private struct Place: Identifiable {
        let id: Int
        let old: HillLine?
        let new: HillLine?
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(places) { place in
                figure(place)
            }
            if let one = last.big.last, let two = next.big.last {
                HillWords(line: mixed(one, two))
            }
        }
    }

    private var places: [Place] {
        let old: [HillLine] = last.figures.reversed()
        let new: [HillLine] = next.figures.reversed()
        return (0 ..< max(old.count, new.count)).map { at in
            Place(id: at, old: at < old.count ? old[at] : nil, new: at < new.count ? new[at] : nil)
        }
    }

    @ViewBuilder private func figure(_ place: Place) -> some View {
        let up: CGFloat = next.hill.level >= last.hill.level ? 1 : -1
        if let one = place.old, let two = place.new, one.words == two.words {
            HillWords(line: mixed(one, two))
        } else {
            if let one = place.old, part < 0.5 {
                HillWords(line: one)
                    .offset(y: -up * one.size * 0.12 * part / 0.5)
                    .opacity(1 - Double(part / 0.5))
            }
            if let two = place.new, part > 0.5 {
                HillWords(line: two)
                    .offset(y: up * two.size * 0.12 * (1 - part) / 0.5)
                    .opacity(Double((part - 0.5) / 0.5))
            }
        }
    }

    /// What stays goes to its new place while the figures beside it are faint.
    private func mixed(_ one: HillLine, _ two: HillLine) -> HillLine {
        HillLine(
            words: two.words, size: between(one.size, two.size), isBold: two.isBold, tracking: between(one.tracking, two.tracking),
            at: CGPoint(x: between(one.at.x, two.at.x), y: between(one.at.y, two.at.y)), color: two.color, isInSnow: true
        )
    }

    private func between(_ one: CGFloat, _ two: CGFloat) -> CGFloat {
        one + (two - one) * min(1, max(0, (part - 0.3) / 0.4))
    }
}

/// Where the words of a card stand, by their breadth.
private struct CardText {
    let hill: CardHill
    let plan: CardPlan
    /// The number and its sign, or the word; none under a sentence.
    let big: [HillLine]
    /// The number's figures, each where it stands in the number.
    let figures: [HillLine]
    /// The day beside the number, and what stands under it.
    let lines: [HillLine]

    init(hill: CardHill, plan: CardPlan) {
        self.hill = hill
        self.plan = plan
        let ink = HillInk.of(hill.light)
        let side: CGFloat = CGFloat(plan.side)
        let edge: CGFloat = CGFloat(plan.hill.width * plan.unit - plan.side)
        let baseline: CGFloat = CGFloat(plan.bigAt)
        var big: [HillLine] = []
        var figures: [HillLine] = []
        var lines: [HillLine] = []
        if let word = hill.word, let sign = hill.sign {
            let tight: CGFloat = -0.045
            let usual: CGFloat = CGFloat(plan.numberSize)
            // All of it is as broad as its size, so what one point of it needs says how large it can be.
            let digits: CGFloat = CardText.width(word, usual, isBold: true, tracking: tight) / usual - 0.03
            let whole: CGFloat = digits + 0.02 + CardText.width(sign, usual, isBold: true) * 0.46 / usual
            // The picture that is sent has two rows and the day here all the same: it is the only place that says which day it is.
            let beside: ShownText? = plan.hasRows && !hill.isTwoRows ? nil : hill.day
            var size: CGFloat = min(usual, (edge - side) / whole)
            if let day = beside {
                let full: CGFloat = CGFloat(plan.daySize)
                // Beside a number that has to be smaller for it, the day is smaller too: it stays clear of the sign over it.
                let fits: Bool = digits * size + 0.4 * full + CardText.width(day, full, isBold: false) <= edge - side
                let most: CGFloat = fits ? full : 0.86 * full
                let needs: CGFloat = CardText.width(day, most, isBold: false)
                size = min(size, max(usual * 0.6, (edge - side - needs - 0.4 * most) / digits))
                let room: CGFloat = edge - side - digits * size - 0.4 * most
                let own: CGFloat = min(most, most * room / needs)
                lines.append(CardText.line(day, own, x: edge - CardText.width(day, own, isBold: false), at: baseline, ink.small))
            }
            let small: CGFloat = size * 0.46
            let start: CGFloat = side - size * 0.03
            big = [
                CardText.line(word, size, x: start, at: baseline, ink.ink, isBold: true, tracking: tight),
                // Its top is level with the number's: a capital is 0.705 of its size high.
                CardText.line(sign, small, x: side + (digits + 0.02) * size, at: baseline - 0.705 * (size - small), ink.ink, isBold: true),
            ]
            figures = word.figures.map { figure in
                let end: CGFloat = CardText.width(figure.upTo, size, isBold: true, tracking: tight)
                let x: CGFloat = start + end - CardText.width(figure.own, size, isBold: true, tracking: tight)
                return CardText.line(figure.own, size, x: x, at: baseline, ink.ink, isBold: true, tracking: tight)
            }
        } else if let word = hill.word {
            let tight: CGFloat = -0.034
            let usual: CGFloat = CGFloat(plan.wordSize * HillPlan.share(of: hill.light))
            let size: CGFloat = min(usual, usual * (edge - side) / max(CardText.width(word, usual, isBold: true, tracking: tight), 1))
            big = [CardText.line(word, size, x: side - size * 0.03, at: baseline, ink.ink, isBold: true, tracking: tight)]
        }
        let rows: [[ShownText]] = plan.hasRows ? hill.rows : [hill.line]
        for (at, forms) in rows.enumerated() {
            if let fits = CardText.fitting(forms, CGFloat(plan.lineSize), edge - side) {
                lines.append(CardText.line(fits.words, fits.size, x: side, at: CGFloat(plan.lineAt + Double(at) * plan.lineStep), ink.small))
            }
        }
        self.big = big
        self.figures = figures
        self.lines = lines
    }

    var ink: HillInk {
        HillInk.of(hill.light)
    }

    /// The room of a sentence: the snow under the hill's crest.
    var most: CGFloat {
        CGFloat(plan.hill.width * plan.unit - 2 * plan.side)
    }

    var top: CGFloat {
        CGFloat((plan.hill.crest + 9) * plan.unit)
    }

    var room: CGFloat {
        CGFloat(plan.lineAt + plan.lineStep) - top
    }

    private static func line(_ words: ShownText, _ size: CGFloat, x: CGFloat, at: CGFloat, _ color: TokenColor, isBold: Bool = false, tracking: CGFloat = 0) -> HillLine {
        HillLine(words: words, size: size, isBold: isBold, tracking: tracking * size, at: CGPoint(x: x, y: at), color: color, isInSnow: true)
    }

    private static func width(_ words: ShownText, _ size: CGFloat, isBold: Bool, tracking: CGFloat = 0) -> CGFloat {
        words.width(in: UIFont.systemFont(ofSize: size, weight: isBold ? UIFont.Weight.bold : UIFont.Weight.semibold), tracking: tracking * size)
    }

    /// The longest form that fits without getting much smaller; else the shortest, as small as it takes.
    private static func fitting(_ forms: [ShownText], _ usual: CGFloat, _ most: CGFloat) -> (words: ShownText, size: CGFloat)? {
        var last: (words: ShownText, size: CGFloat)?
        for words in forms {
            let size: CGFloat = min(usual, usual * most / max(width(words, usual, isBold: false), 1))
            last = (words: words, size: size)
            if size >= usual * 0.76 {
                break
            }
        }
        return last
    }
}
