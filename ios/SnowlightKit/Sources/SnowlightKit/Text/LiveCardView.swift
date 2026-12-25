// The live update's card, as the bubble in Messages holds it and as the picture that is sent with it shows it: the
// app's name with the school's under it, the ring with its number, what the number is of, and the quiet line that says
// how fresh it is; or the posted status with its day and when it was posted; or one plain line.
//
// Messages lays the app's icon on the top left corner of every bubble an app fills, over what the app drew there. So
// the card leaves that corner to it and sets the names beside it. The picture has the icon drawn in the same place, a
// hair smaller, for whatever shows it without Messages' own.
//
// The card keeps one height through all of them, for the text size the phone is set to: Messages asks for its size
// once, when the chat opens, and a bubble must not jump as its words change. That height is the most any of its faces
// needs (`heightOfAll(width:size:)`, by SnowlightCore's `LiveCard.tallest`): every text here keeps the height it asks
// for, and what is left over is the two gaps'. The ring grows with the text up to a point, and the text to iOS's second
// accessibility size: the bubble is no broader for a larger one.
//
// Messages keeps the height a bubble once had, so where the phone's text was made larger since, the bubble is too low
// for it. There the card takes the largest text size that every face has room for, and nothing is cut off.
//
// How the ring moves is SnowlightCore's to say (State/CardRing.swift): this file draws the steps one after another.
// With Reduce Motion there are none. The number turns into the next one where the figures differ, and no number
// between the two is ever drawn.
//
// VoiceOver reads the card as one element, in one line of SnowlightCore's (`LiveCard.spoken`).
//
// The app draws it for the picture it sends (Text/CardMessage.swift) and the app's part in Messages for the bubble
// (ios/Card, which compiles this same file). Every word is the model's.

import SnowlightCore
import SwiftUI

struct LiveCardView: View {
    let card: LiveCard
    /// Whether it stands where Messages lays no icon on it, and draws the icon itself: the picture that is sent with the
    /// message, and the card opened over the chat.
    var isPicture = false

    /// The card's breadth, and its height in the picture, both at the standard text size.
    static let width: CGFloat = 240
    static let height: CGFloat = 252
    private static let largest = DynamicTypeSize.accessibility2

    @Environment(\.dynamicTypeSize) private var size
    /// The largest text a bubble has room for; nil until its room is known, and wherever the card has the room it asks for.
    @State private var fitting: DynamicTypeSize?

    /// A bubble's room, and the text size it is to hold.
    private struct Room: Equatable, Sendable {
        let width: CGFloat
        let height: CGFloat
        let size: DynamicTypeSize
    }

    var body: some View {
        let asked: DynamicTypeSize = min(size, LiveCardView.largest)
        CardFace(card: card, isPicture: isPicture)
            .dynamicTypeSize(...(fitting ?? LiveCardView.largest))
            // The bubble's own room, also where the face is higher than it: that is what is measured.
            .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity)
            .onGeometryChange(for: Room.self) { place in
                Room(width: place.size.width, height: place.size.height, size: asked)
            } action: { room in
                fitting = isPicture ? nil : LiveCardView.sizeThatFits(room)
            }
    }

    /// The largest text size, no larger than the phone's, at which every face has room.
    @MainActor
    private static func sizeThatFits(_ room: Room) -> DynamicTypeSize? {
        guard room.width > 0, room.height > 0, room.size > .large else {
            return nil
        }
        let sizes: [DynamicTypeSize] = DynamicTypeSize.allCases.filter { $0 > .large && $0 <= room.size }.sorted(by: >)
        // A point to spare: Messages rounds the height it is given.
        return sizes.first { heightOfAll(width: room.width, size: $0) <= room.height + 1 } ?? .large
    }

    /// The height that holds every face at a breadth and a text size.
    @MainActor
    static func heightOfAll(width: CGFloat, size: DynamicTypeSize) -> CGFloat {
        let needed: [CGFloat] = LiveCard.tallest.map { card in
            let face = CardFace(card: card, isPicture: false)
                .frame(width: width)
                .fixedSize(horizontal: false, vertical: true)
                .dynamicTypeSize(min(size, largest))
            let host = UIHostingController(rootView: face)
            host.safeAreaRegions = []
            return host.sizeThatFits(in: CGSize(width: width, height: CGFloat.greatestFiniteMagnitude)).height
        }
        return max(height, (needed.max() ?? height).rounded(.up))
    }
}

/// The card, at the text size it is given.
private struct CardFace: View {
    let card: LiveCard
    let isPicture: Bool

    @Environment(\.accessibilityReduceMotion) private var isStill
    @Environment(\.dynamicTypeSize) private var size
    @ScaledMetric(relativeTo: .subheadline) private var scale: CGFloat = 1

    /// What is drawn now; nil until the first is, which is drawn at once.
    @State private var drawn: Drawn?
    @State private var moving: Task<Void, Never>?

    /// A step on the way: the words of the card before, until the new one's are drawn.
    private struct Drawn: Equatable {
        var says: LiveCard.Says
        var step: CardStep
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            Spacer(minLength: 4)
            middle(drawn ?? first)
            Spacer(minLength: 4)
            foot
        }
        .padding(.horizontal, 14)
        .padding(.top, 10)
        .padding(.bottom, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .overlay(alignment: .topLeading) {
            if isPicture {
                icon
            }
        }
        .background(Color.token(.fill))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(card.spoken.text)
        .onChange(of: card.says) { _, next in
            move(to: next)
        }
        .onAppear {
            if drawn == nil {
                drawn = first
            }
        }
        .onDisappear {
            // Put away half way to a closing, it comes back at the closing and not at a full ring with no word.
            moving?.cancel()
            drawn = nil
        }
    }

    private var first: Drawn {
        Drawn(says: card.says, step: cardSteps(from: nil, to: card.says, isStill: true)[0])
    }

    private func move(to next: LiveCard.Says) {
        moving?.cancel()
        let steps: [CardStep] = cardSteps(from: drawn?.says, to: next, isStill: isStill)
        moving = Task { @MainActor in
            for step in steps {
                let to = Drawn(says: step.saysIt ? next : (drawn?.says ?? next), step: step)
                if step.seconds > 0 {
                    withAnimation(.easeInOut(duration: step.seconds)) {
                        drawn = to
                    }
                    do {
                        try await Task.sleep(for: .seconds(step.seconds))
                    } catch {
                        return
                    }
                } else {
                    drawn = to
                }
            }
        }
    }

    // The parts -----------------------------------------------------------------------------------

    /// Beside Messages' icon, which ends 36 points from the edge at every text size. At the accessibility sizes the
    /// school has the room of both: the icon says whose card it is, and VoiceOver.
    private var header: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !size.isAccessibilitySize || card.school == nil {
                ShownLabel(LiveCard.app)
                    .font(.system(.footnote, weight: .semibold))
                    .foregroundStyle(Color.token(.ink))
                    .lineLimit(1)
            }
            if let name = card.school {
                ShownLabel(name)
                    .font(.system(.caption))
                    .foregroundStyle(Color.token(.ink2))
                    .lineLimit(2)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, 44 - 14)
    }

    /// Under Messages' own icon, which is 31 by 24 points at 5 and 6.
    private var icon: some View {
        GlyphName.appIcon.decorative
            .resizable()
            .scaledToFill()
            .frame(width: 29, height: 22)
            .clipShape(Capsule(style: .continuous))
            .padding(.leading, 6)
            .padding(.top, 7)
    }

    @ViewBuilder private func middle(_ shown: Drawn) -> some View {
        if let part = shown.step.ring {
            chance(shown, part: part)
                .transition(.opacity)
        } else {
            switch shown.says {
            case .posted(let posted):
                PostedCard(posted: posted, grown: grown)
                    .transition(.opacity)
            case .plain(let line, let about):
                plain(line, about: about)
                    .transition(.opacity)
            case .loading, .chance:
                // The shape of the ring that is on its way.
                ring(part: 0, color: Color.clear)
                    .transition(.opacity)
            }
        }
    }

    private func chance(_ shown: Drawn, part: Double) -> some View {
        var told: LiveCard.Chance?
        if case .chance(let chance) = shown.says {
            told = chance
        }
        let isOld: Bool = told?.isOld ?? false
        let color: Token = shown.step.isClosing ? Token.closed : isOld ? Token.ink4 : Token.chance
        return VStack(spacing: 11 * grown) {
            ZStack {
                ring(part: part, color: Color.token(color))
                if let chance = told {
                    HStack(alignment: .top, spacing: 1) {
                        ShownLabel(chance.number)
                            .font(.system(size: 42 * grown, weight: .heavy))
                            .tracking(-1.6)
                            .contentTransition(.numericText())
                        ShownLabel(chance.percent)
                            .font(.system(size: 18 * grown, weight: .bold))
                            .padding(.top, 5 * grown)
                    }
                    .foregroundStyle(Color.token(isOld ? .ink3 : .ink))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .padding(.horizontal, 14 * grown)
                    .opacity(shown.step.saysIt ? 1 : 0)
                }
            }
            if let chance = told {
                ShownLabel(chance.meaning)
                    .font(.system(.subheadline, weight: .semibold))
                    .foregroundStyle(Color.token(.ink))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .opacity(shown.step.saysIt ? 1 : 0)
            }
        }
    }

    private func ring(part: Double, color: Color) -> some View {
        let line: CGFloat = 10 * grown
        return ZStack {
            Circle()
                .stroke(Color.token(.rail), lineWidth: line)
            Circle()
                .trim(from: 0, to: CGFloat(part))
                .stroke(color, style: StrokeStyle(lineWidth: line, lineCap: part > 0 ? .round : .butt))
                .rotationEffect(Angle.degrees(-90))
        }
        .padding(line / 2)
        .frame(width: 122 * grown, height: 122 * grown)
    }

    private func plain(_ line: ShownText, about: ShownText?) -> some View {
        VStack(spacing: 6) {
            ShownLabel(line)
                .font(.system(.title3, weight: .bold))
                .foregroundStyle(Color.token(.ink))
            if let words = about {
                ShownLabel(words)
                    .font(.system(.subheadline))
                    .foregroundStyle(Color.token(.ink2))
            }
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private var foot: some View {
        if let line = card.foot {
            ShownLabel(line)
                .font(.system(.caption))
                .foregroundStyle(Color.token(.ink2))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// How much the ring grows with the text: no further than the bubble's breadth lets them.
    private var grown: CGFloat {
        min(max(scale, 0.9), 1.45)
    }
}

/// A posted status on the card.
private struct PostedCard: View {
    let posted: LiveCard.Posted
    let grown: CGFloat

    private var words: [ShownText] {
        posted.word.words
    }

    var body: some View {
        VStack(spacing: 5) {
            // "Closed" is the one big thing; two words stand one over the other, each a little smaller.
            VStack(spacing: -4 * grown) {
                ForEach(words.indices, id: \.self) { index in
                    ShownLabel(words[index])
                        .font(.system(size: (words.count == 1 ? 50 : 36) * grown, weight: .bold))
                        .tracking(-1.4)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                }
            }
            .foregroundStyle(Color.token(posted.status.wordToken))
            if let fact = posted.fact {
                ShownLabel(fact)
                    .font(.system(.footnote, weight: .semibold))
                    .foregroundStyle(Color.token(posted.status.inkToken))
            }
            ShownLabel(posted.day)
                .font(.system(.subheadline, weight: .semibold))
                .foregroundStyle(Color.token(.ink))
            if let when = posted.posted {
                HStack(spacing: 5) {
                    GlyphName.clock.decorative
                        .resizable()
                        .frame(width: 13 * grown, height: 13 * grown)
                    ShownLabel(when)
                        .font(.system(.footnote))
                }
                .foregroundStyle(Color.token(.ink2))
            }
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
    }
}
