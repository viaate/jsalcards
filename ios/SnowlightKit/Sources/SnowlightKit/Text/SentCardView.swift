// The picture that goes with a live update, for a phone without the app: the snow hill (Hill/HillDrawing.swift) with the school, the
// day, what was so and when beside the snowflake, and one button in the snow. The button is drawn and is none: a tap anywhere on a
// message is Messages' own, and it does what the button says (ios/README.md, "On a phone without the app").
//
// Where everything stands is SnowlightCore's to say (State/SentPlan.swift), and every word (Screens/SentCard.swift); how broad a
// word is, is asked of the font here. It is drawn once, as a picture, at the standard text size, and moves nothing.

import SnowlightCore
import SwiftUI
import UIKit

struct SentCardView: View {
    let card: SentCard

    private let plan = SentPlan()

    var body: some View {
        ZStack(alignment: .topLeading) {
            HillFull(hill: HillScene(plan.hill, unit: 1, side: CGFloat(plan.side), share: card.level), light: card.light, hasSky: true, skyEnd: CGFloat(plan.skyEnd))
            icon
            name
            ForEach(lines.indices, id: \.self) { at in
                HillWords(line: lines[at])
            }
            button
        }
        .frame(width: CGFloat(plan.width), height: CGFloat(plan.height))
        .clipped()
    }

    private var icon: some View {
        GlyphName.appIcon.decorative
            .resizable()
            .scaledToFill()
            .frame(width: CGFloat(plan.icon.width), height: CGFloat(plan.icon.height))
            .clipShape(Capsule(style: .continuous))
            .padding(.leading, CGFloat(plan.icon.x))
            .padding(.top, CGFloat(plan.icon.y))
    }

    /// Beside the icon, in up to two lines, the first of them level with it.
    private var name: some View {
        ShownLabel(named)
            .font(Font.system(size: CGFloat(plan.nameSize), weight: Font.Weight.medium))
            .foregroundStyle(Color.fixed(CardPlan.name(card.light)))
            .lineLimit(2)
            .minimumScaleFactor(0.78)
            .multilineTextAlignment(.leading)
            .frame(width: CGFloat(plan.nameTo - plan.nameFrom), alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.leading, CGFloat(plan.nameFrom))
            .padding(.top, CGFloat(plan.nameAt - plan.nameStep / 2))
    }

    /// The school and its campus one under the other where they do not fit beside each other.
    private var named: ShownText {
        let font: UIFont = UIFont.systemFont(ofSize: CGFloat(plan.nameSize), weight: UIFont.Weight.medium)
        let room: CGFloat = CGFloat(plan.nameTo - plan.nameFrom)
        let isBroken: Bool = card.name.width(in: font, tracking: 0) > room && card.name.parts.count == 2 && card.name.parts.allSatisfy { $0.width(in: font, tracking: 0) <= room }
        return isBroken ? card.name.stacked : card.name
    }

    /// The day, the number or the word, and the lines under it, each as large as it has room for.
    private var lines: [HillLine] {
        let ink = HillInk.of(card.light)
        let start: CGFloat = CGFloat(plan.side)
        let small: CGFloat = CGFloat(plan.lineSize)
        var all: [HillLine] = [line(card.day, small, at: plan.dayAt, ink.name)]
        if let sign = card.sign {
            // The sign's top is level with the number's: a capital is 0.705 of its size high.
            let size: CGFloat = CGFloat(plan.numberSize)
            let figures: CGFloat = width(card.word, size, isBold: true, tracking: -0.045)
            let high: CGFloat = CGFloat(plan.bigAt) - 0.705 * 0.54 * size
            all.append(HillLine(words: card.word, size: size, isBold: true, tracking: -0.045 * size, at: CGPoint(x: start - 0.03 * size, y: CGFloat(plan.bigAt)), color: ink.big, isInSnow: false))
            all.append(HillLine(words: sign, size: 0.46 * size, isBold: true, tracking: 0, at: CGPoint(x: start + figures, y: high), color: ink.big, isInSnow: false))
        } else {
            let usual: CGFloat = CGFloat(plan.wordSize * HillPlan.share(of: card.light))
            let size: CGFloat = min(usual, usual * CGFloat(plan.room) / max(width(card.word, usual, isBold: true, tracking: -0.034), 1))
            all.append(HillLine(words: card.word, size: size, isBold: true, tracking: -0.034 * size, at: CGPoint(x: start - 0.03 * size, y: CGFloat(plan.bigAt)), color: ink.big, isInSnow: false))
        }
        for (words, at) in zip(card.lines, plan.linesAt) {
            all.append(line(words, small, at: at, ink.name))
        }
        return all
    }

    private func line(_ words: ShownText, _ usual: CGFloat, at: Double, _ color: TokenColor) -> HillLine {
        let size: CGFloat = min(usual, usual * CGFloat(plan.room) / max(width(words, usual, isBold: false), 1))
        return HillLine(words: words, size: size, isBold: false, tracking: 0, at: CGPoint(x: CGFloat(plan.side), y: CGFloat(at)), color: color, isInSnow: false)
    }

    private func width(_ words: ShownText, _ size: CGFloat, isBold: Bool, tracking: CGFloat = 0) -> CGFloat {
        words.width(in: UIFont.systemFont(ofSize: size, weight: isBold ? UIFont.Weight.bold : UIFont.Weight.semibold), tracking: tracking * size)
    }

    private var button: some View {
        ShownLabel(card.button)
            .font(Font.system(size: CGFloat(plan.buttonSize), weight: Font.Weight.semibold))
            .foregroundStyle(Color.white)
            .lineLimit(1)
            .frame(width: CGFloat(plan.button.width), height: CGFloat(plan.button.height))
            .background(Color.fixed(SentPlan.button(card.light)), in: Capsule(style: .continuous))
            .padding(.leading, CGFloat(plan.button.x))
            .padding(.top, CGFloat(plan.button.y))
    }
}
