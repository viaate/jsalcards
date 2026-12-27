// The parts of the Call it page (CallIt/CallItPage.swift): the title with the "?" and the two chips, the card with the last
// pick's result or the question to the person in its place, the question with its tiles and what stands under them, the
// two lines where there is no pick, a pick of the list, and the app's own marks (the flake coin; the closed and open marks).
//
// Nothing here flashes: the tile picked turns black in one quick step and the amounts slide in under it; the percents roll
// when the chance moves. With Reduce Motion none of it moves. A tap that picks a side, and flakes going on, are felt.
//
// At the largest text sizes what sits side by side is stacked: the chips go under the title, the tiles one per row, the
// amounts of flakes two in a row, what a pick brought under its day.

import SnowlightCore
import SwiftUI

/// "Call it" with the "?", the flakes and the streak.
struct CallItHead: View {
    let model: CallItModel
    /// Called at a tap on the "?".
    let help: () -> Void

    var body: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(spacing: CallItLength.headGap) {
                title
                Spacer(minLength: 0)
                chips
            }
            VStack(alignment: .leading, spacing: CallItLength.headGap) {
                title
                chips
            }
        }
    }

    private var title: some View {
        HStack(spacing: CallItLength.headGap) {
            ShownLabel(model.title)
                .typeStyle(.titlePage)
                .foregroundStyle(Color.token(.ink))
                .fixedSize()
                .accessibilityAddTraits(.isHeader)
            Button {
                help()
            } label: {
                HelpMark()
            }
            .buttonStyle(.plain)
            .accessibilityLabel(model.howItWorks.title.text)
            .padding(-HelpMark.reach)
        }
    }

    private var chips: some View {
        HStack(spacing: CallItLength.headGap) {
            if let flakes = model.flakes {
                CountChip(count: flakes) {
                    FlakeCoin()
                }
            }
            if let streak = model.streak {
                CountChip(count: streak) {
                    GlyphName.flame.decorative
                        .resizable()
                        .foregroundStyle(Color.token(.flame))
                }
            }
        }
    }
}

/// The "?" as it is drawn, with a finger's reach around it, which whatever holds it takes back.
struct HelpMark: View {
    @Environment(\.onGlass) private var onGlass

    static let reach: CGFloat = (CallItLength.reach - CallItLength.help) / 2

    var body: some View {
        SymbolName.question.image
            .font(.system(size: CallItLength.helpMark, weight: .bold))
            .foregroundStyle(Color.token(.ink2))
            .frame(width: CallItLength.help, height: CallItLength.help)
            .background {
                Circle()
                    .fill(Color.panelFill(onGlass: onGlass))
            }
            .padding(HelpMark.reach)
            .contentShape(Rectangle())
    }
}

/// A number in a pill with its mark. VoiceOver reads "1,240 flakes", "Streak 4".
private struct CountChip<Mark: View>: View {
    let count: CallItModel.Count
    let mark: Mark

    @Environment(\.onGlass) private var onGlass

    init(count: CallItModel.Count, @ViewBuilder mark: () -> Mark) {
        self.count = count
        self.mark = mark()
    }

    var body: some View {
        HStack(spacing: CallItLength.chipGap) {
            mark
                .frame(width: CallItLength.chipMark, height: CallItLength.chipMark)
            ShownLabel(count.number)
                .modifier(CallItType(16, Font.Weight.semibold, growsWith: Font.TextStyle.subheadline))
                .foregroundStyle(Color.token(.ink))
                .lineLimit(1)
                .fixedSize()
        }
        .padding(.leading, CallItLength.chipLeading)
        .padding(.trailing, CallItLength.chipTrailing)
        .frame(minHeight: CallItLength.chip)
        .background {
            Capsule()
                .fill(Color.panelFill(onGlass: onGlass))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(count.spoken.text)
    }
}

/// How the school's last pick went: "You were right" and "+56", with the button that sends it to a friend. A tap on the
/// card opens what was posted or found, when the next pick shows, and the button that sets a wrong Closed aside, dimmed once
/// all of a school year's are used; VoiceOver is told all of it on the card itself, but for a button that does nothing.
struct CallItResult: View {
    let result: CallItModel.Result
    let sayClosed: () -> Void

    @Environment(\.onGlass) private var onGlass
    @State private var isOpen: Bool

    init(result: CallItModel.Result, isOpen: Bool, sayClosed: @escaping () -> Void) {
        self.result = result
        self.sayClosed = sayClosed
        _isOpen = State(initialValue: isOpen)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: CallItLength.rowGap) {
                Button {
                    isOpen.toggle()
                } label: {
                    head
                }
                .buttonStyle(.plain)
                .accessibilityLabel(result.words.text)
                .spokenValue(result.next)
                .accessibilityActions {
                    if let closed = result.saysClosed {
                        Button {
                            sayClosed()
                        } label: {
                            ShownLabel(closed)
                        }
                    }
                }
                if let send = result.send {
                    SendToAFriend(send: send) {
                        ShareDisc()
                    }
                }
            }
            if isOpen {
                detail
                    .padding(.top, CallItLength.detailGap)
            }
        }
        .padding(CallItLength.cardSide)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: CallItLength.radius, style: RoundedCornerStyle.continuous)
                .fill(result.isRight ? Color.token(.closed).opacity(0.1) : Color.panelFill(onGlass: onGlass))
        }
        // Another day's result, or the same one set aside, begins closed again.
        .onChange(of: result.words) {
            isOpen = false
        }
    }

    private var head: some View {
        VStack(alignment: .leading, spacing: CallItLength.cardCut) {
            HStack(alignment: .firstTextBaseline, spacing: CallItLength.chipGap) {
                ShownLabel(result.title)
                    .typeStyle(.counts)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                SymbolName.unfold.image
                    .modifier(CallItType(12, Font.Weight.semibold, growsWith: Font.TextStyle.headline))
                    .foregroundStyle(Color.token(.ink2))
                    .rotationEffect(.degrees(isOpen ? 180 : 0))
            }
            if let change = result.change {
                ShownLabel(change)
                    .modifier(CallItType(40, Font.Weight.bold, tracking: -1.2, growsWith: Font.TextStyle.largeTitle))
                    .foregroundStyle(Color.token(result.isRight ? Token.closedInk : Token.ink))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
        }
        .foregroundStyle(Color.token(.ink))
        .frame(maxWidth: .infinity, minHeight: CallItLength.reach, alignment: .leading)
        .contentShape(Rectangle())
    }

    private var detail: some View {
        VStack(alignment: .leading, spacing: CallItLength.headGap) {
            ShownLabel(result.words)
                .typeStyle(.panelLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                // On the card already.
                .accessibilityHidden(true)
            if let next = result.next {
                ShownLabel(next)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityHidden(true)
            }
            if let closed = result.saysClosed {
                Button {
                    sayClosed()
                } label: {
                    CardPill(words: closed)
                }
                .buttonStyle(.plain)
                .padding(.top, CallItLength.cardCut)
            } else if let used = result.usedClosed {
                // The same pill in its place, to be read and not tapped.
                Button {
                } label: {
                    CardPill(words: used, isOut: true)
                }
                .buttonStyle(AsDrawnButtonStyle())
                .disabled(true)
                .padding(.top, CallItLength.cardCut)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The question to the person, where nothing was found for the day of a pick with flakes on it: it stands in the
/// result's place until it is answered.
struct CallItAsks: View {
    let asks: CallItModel.Ask
    /// Called with the question as it stood under the finger, and whether their school was closed or remote.
    let answer: (CallItModel.Ask, Bool) -> Void

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        VStack(alignment: .leading, spacing: CallItLength.detailGap) {
            ShownLabel(asks.words.shown)
                .typeStyle(.titleSection)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityLabel(asks.words.spoken.text)
            HStack(spacing: CallItLength.amountCut) {
                button(asks.yes, noSchool: true)
                button(asks.no, noSchool: false)
            }
        }
        .padding(CallItLength.cardSide)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: CallItLength.radius, style: RoundedCornerStyle.continuous)
                .fill(Color.panelFill(onGlass: onGlass))
        }
    }

    private func button(_ words: ShownText, noSchool: Bool) -> some View {
        Button {
            answer(asks, noSchool)
        } label: {
            CardPill(words: words, isWide: true)
        }
        .buttonStyle(.plain)
    }
}

/// A button on a card as it is drawn: an amount's height and ends, the panel's own color.
struct CardPill: View {
    let words: ShownText
    /// Whether it takes its share of the card's width, or no more than its words.
    var isWide = false
    /// Whether it takes no tap: its words in grey, still to be read, as on Pick's Continue while it waits.
    var isOut = false

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        ShownLabel(words)
            .typeStyle(.counts)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .foregroundStyle(Color.token(isOut ? Token.ink3 : Token.ink))
            .padding(.horizontal, CallItLength.tileSide)
            .padding(.vertical, CallItLength.chipGap)
            .frame(maxWidth: isWide ? CGFloat.infinity : nil, minHeight: CallItLength.amount)
            .background {
                RoundedRectangle(cornerRadius: CallItLength.amount / 2, style: RoundedCornerStyle.circular)
                    .fill(Color.panelGround(onGlass: onGlass))
            }
            .contentShape(Rectangle())
    }
}

/// "Send to a friend" as a share mark alone: the phone's own share sheet over the text SnowlightCore made. The words are
/// VoiceOver's, and the text itself is its hint, so that it is heard before it is sent.
private struct SendToAFriend<Label: View>: View {
    private let send: PickShare
    private let label: Label

    init(send: PickShare, @ViewBuilder label: () -> Label) {
        self.send = send
        self.label = label()
    }

    var body: some View {
        ShareSheetButton(send) {
            label
        }
        .buttonStyle(.plain)
        .accessibilityLabel(send.button.text)
        .accessibilityHint(send.text.text)
    }
}

/// The share mark in its disc, on the card of a result.
private struct ShareDisc: View {
    @Environment(\.onGlass) private var onGlass

    var body: some View {
        // Raised to look centred in the disc, as on My School's share button.
        SymbolName.share.image
            .font(.system(size: CallItLength.shareMark, weight: .semibold))
            .foregroundStyle(Color.token(.ink))
            .offset(y: -1)
            .frame(width: CallItLength.share, height: CallItLength.share)
            .background {
                Circle()
                    .fill(Color.panelGround(onGlass: onGlass))
            }
            .contentShape(Circle())
    }
}

/// The question, its two tiles, what stands under them for a side picked, and one short line. The share mark comes
/// beside the question with a pick, where nothing moves for it.
struct CallItQuestion: View {
    let question: CallItModel.Question
    /// The page's scroll, which is told where all of it ends.
    let kept: KeptScroll
    let pick: (CallSide) -> Void
    /// Called with the amount that was chosen, and not yet put on.
    let choose: (PickAmount) -> Void
    let put: (CallItModel.Put) -> Void
    let sell: (CallItModel.Sale) -> Void

    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: CallItLength.headGap) {
                asks
                Spacer(minLength: 0)
                if let send = question.send {
                    SendToAFriend(send: send) {
                        sendMark
                    }
                    .padding(-sendReach)
                }
            }
            tiles
                .padding(.top, CallItLength.tilesGap)
            if let card = question.card {
                // Under the tiles, so that they stay where they are as it comes, grows and goes.
                CallItFlakes(card: card, choose: choose, put: put, sell: sell)
                    .transition(slides)
            }
            if let fine = question.fine {
                line(fine)
                    .padding(.top, CallItLength.fineGap)
            }
        }
        // Where it ends, for the page to go up to where a tap brought something, or made it longer, under the tab bar.
        .onGeometryChange(for: CGFloat.self) { room in
            room.frame(in: .named(PanelPage.whole)).maxY
        } action: { end in
            kept.foot = question.card == nil ? 0 : end + CallItLength.tileCut
        }
        .onChange(of: question.card == nil) { _, isGone in
            if isGone {
                kept.foot = 0
            }
        }
        .onDisappear {
            kept.foot = 0
        }
        .sensoryFeedback(SensoryFeedback.selection, trigger: picked) { _, now in
            now != nil
        }
        .sensoryFeedback(SensoryFeedback.impact(weight: .light), trigger: question.card?.stake != nil) { before, now in
            !before && now
        }
    }

    private var picked: CallSide? {
        question.tiles.first { tile in tile.isPicked }?.side
    }

    /// The question. What the page leaves to the "?" of when picks close is said with it.
    private var asks: some View {
        ShownLabel(question.asks)
            .modifier(CallItType(24, Font.Weight.bold, tracking: -0.6, growsWith: Font.TextStyle.title2))
            .foregroundStyle(Color.token(.ink))
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
            .spokenValue(question.unshown)
    }

    private var sendReach: CGFloat {
        (CallItLength.reach - CallItLength.send) / 2
    }

    private var sendMark: some View {
        SymbolName.share.image
            .font(.system(size: CallItLength.sendMark, weight: .semibold))
            .foregroundStyle(Color.token(.ink2))
            .frame(width: CallItLength.send, height: CallItLength.send)
            .padding(sendReach)
            .contentShape(Rectangle())
    }

    /// The amounts slide in from under the tiles, and go at once.
    private var slides: AnyTransition {
        guard !reduceMotion else {
            return AnyTransition.identity
        }
        let comes = AnyTransition.offset(y: -CallItLength.slide).combined(with: AnyTransition.opacity)
        return AnyTransition.asymmetric(insertion: comes.animation(Animation.snappy(duration: 0.25)), removal: AnyTransition.identity)
    }

    /// "Picks close at 9 PM", or the one line there is in its place, after a lock once they have closed.
    private func line(_ fine: CallItLine) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: CallItLength.chipGap) {
            if question.isLocked {
                SymbolName.lock.image
                    .modifier(CallItType(CallItLength.lockMark, Font.Weight.semibold, growsWith: Font.TextStyle.subheadline))
            }
            ShownLabel(fine.shown)
                .typeStyle(.panelLine)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(Color.token(.ink2))
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(fine.spoken.text)
    }

    private var tiles: some View {
        let stacked: Bool = typeSize.isAccessibilitySize
        let layout: AnyLayout = stacked
            ? AnyLayout(VStackLayout(spacing: CallItLength.tileCut))
            : AnyLayout(HStackLayout(spacing: CallItLength.tileCut))
        return layout {
            ForEach(question.tiles, id: \.side) { tile in
                if tile.canTap {
                    Button {
                        pick(tile.side)
                    } label: {
                        PickTile(tile: tile, fills: !stacked)
                    }
                    .buttonStyle(.plain)
                    .modifier(SaysTile(tile: tile))
                } else {
                    // Picks have closed, or flakes are on the pick: the tiles are read, not tapped, the other one dimmed.
                    PickTile(tile: tile, fills: !stacked)
                        .opacity(tile.isPicked ? 1 : CallItLength.outOpacity)
                        .accessibilityElement(children: .ignore)
                        .modifier(SaysTile(tile: tile))
                }
            }
        }
        // As high as the higher one: on a narrow phone at a larger text one word may draw smaller than the other.
        .fixedSize(horizontal: false, vertical: true)
        .animation(reduceMotion ? nil : Animation.snappy(duration: 0.15), value: picked)
    }
}

/// A tile to VoiceOver: "Closed", with "64% chance of no school." for its value, and whether it is picked.
private struct SaysTile: ViewModifier {
    let tile: CallItModel.Tile

    func body(content: Content) -> some View {
        content
            .accessibilityLabel(tile.word.text)
            .spokenValue(tile.spoken)
            .accessibilityAddTraits(tile.isPicked ? .isSelected : [])
    }
}

/// One side to pick: its mark and its word, and under them its percent, the number and its sign of one size on one line; the
/// picked one solid, with a tick. The percent rolls when the chance moves.
private struct PickTile: View {
    let tile: CallItModel.Tile
    /// Whether it takes all the height it is given: beside the other one, not over it.
    let fills: Bool

    @Environment(\.onGlass) private var onGlass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(alignment: .leading, spacing: CallItLength.percentGap) {
            HStack(spacing: CallItLength.markGap) {
                PickMark(side: tile.side, onSolid: tile.isPicked)
                    .frame(width: CallItLength.mark, height: CallItLength.mark)
                // One word, never broken: at the largest text two tiles still share a line at, it draws smaller where a
                // narrow phone has not the room.
                ShownLabel(tile.word)
                    .modifier(CallItType(16, Font.Weight.semibold, growsWith: Font.TextStyle.headline))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                // The tick's room, so that the word never runs under it.
                Spacer(minLength: CallItLength.tick)
            }
            if let number = tile.number, let sign = tile.percent {
                HStack(alignment: .firstTextBaseline, spacing: CallItLength.signGap) {
                    ShownLabel(number)
                        .contentTransition(reduceMotion ? ContentTransition.identity : ContentTransition.numericText(value: Double(tile.share ?? 0)))
                    ShownLabel(sign)
                }
                .modifier(CallItType(32, Font.Weight.semibold, tracking: -0.9, growsWith: Font.TextStyle.largeTitle))
                .fixedSize()
                .animation(reduceMotion ? nil : Animation.snappy(duration: 0.5), value: tile.share)
            }
        }
        .foregroundStyle(Color.token(tile.isPicked ? Token.onSolid : Token.ink))
        .padding(.horizontal, CallItLength.tileSide)
        .padding(.vertical, CallItLength.tileTop)
        .frame(
            maxWidth: .infinity,
            minHeight: tile.number == nil ? CallItLength.bareTile : CallItLength.tile,
            maxHeight: fills ? CGFloat.infinity : nil,
            alignment: .leading
        )
        .background {
            RoundedRectangle(cornerRadius: CallItLength.tileRadius, style: RoundedCornerStyle.continuous)
                .fill(tile.isPicked ? Color.token(.solid) : Color.panelFill(onGlass: onGlass))
        }
        .overlay(alignment: .topTrailing) {
            if tile.isPicked {
                SymbolName.tick.image
                    .font(.system(size: CallItLength.tickMark, weight: .heavy))
                    .foregroundStyle(Color.token(.solid))
                    .frame(width: CallItLength.tick, height: CallItLength.tick)
                    .background {
                        Circle()
                            .fill(Color.token(.onSolid))
                    }
                    .padding(CallItLength.tickSide)
            }
        }
        .contentShape(Rectangle())
    }
}

/// Under the tiles, on an evening when flakes can go on the pick or did: the amounts, the chosen one ringed, and its
/// button, "Put 100, get 156"; or what is on it, how its chance has moved, and "Sell for 123".
private struct CallItFlakes: View {
    let card: CallItModel.Card
    let choose: (PickAmount) -> Void
    let put: (CallItModel.Put) -> Void
    let sell: (CallItModel.Sale) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !card.amounts.isEmpty {
                amounts
                    .padding(.top, CallItLength.amountsGap)
            }
            if let chosen = card.put {
                CardButton(shown: chosen.button.shown, spoken: chosen.button.spoken) {
                    put(chosen)
                }
                .padding(.top, CallItLength.buttonGap)
            }
            if let stake = card.stake {
                self.stake(stake)
                    .padding(.top, CallItLength.stakeGap)
            }
            if let sale = card.sale {
                CardButton(shown: sale.button, spoken: sale.button) {
                    sell(sale)
                }
                .padding(.top, CallItLength.buttonGap)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// "100 on Closed" and "64% → 79%", on one line where they fit.
    private func stake(_ stake: CallItModel.Stake) -> some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: CallItLength.rowGap) {
                stakeWords(stake)
                Spacer(minLength: 0)
                stakeMove(stake)
            }
            VStack(alignment: .leading, spacing: CallItLength.cardCut) {
                stakeWords(stake)
                stakeMove(stake)
            }
        }
        .modifier(CallItType(18, Font.Weight.semibold, growsWith: Font.TextStyle.headline))
    }

    private func stakeWords(_ stake: CallItModel.Stake) -> some View {
        ShownLabel(stake.words)
            .foregroundStyle(Color.token(.ink))
            .fixedSize()
    }

    @ViewBuilder private func stakeMove(_ stake: CallItModel.Stake) -> some View {
        if let move = stake.move {
            ShownLabel(move.shown)
                .foregroundStyle(Color.token(.chanceInk))
                .fixedSize()
                .accessibilityLabel(move.spoken.text)
        } else if let wins = stake.wins {
            ShownLabel(wins)
                .foregroundStyle(Color.token(.ink2))
                .fixedSize()
        }
    }

    /// The amounts in one row, or two in a row where they do not fit.
    private var amounts: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(spacing: CallItLength.amountCut) {
                ForEach(card.amounts, id: \.flakes) { amount in
                    pill(amount)
                }
            }
            Grid(horizontalSpacing: CallItLength.amountCut, verticalSpacing: CallItLength.amountCut) {
                GridRow {
                    ForEach(card.amounts.prefix(2), id: \.flakes) { amount in
                        pill(amount)
                    }
                }
                GridRow {
                    ForEach(card.amounts.dropFirst(2), id: \.flakes) { amount in
                        pill(amount)
                    }
                }
            }
        }
    }

    private func pill(_ amount: PickAmount) -> some View {
        let isChosen: Bool = card.put?.flakes == amount.flakes
        return Button {
            choose(amount)
        } label: {
            AmountPill(number: amount.number, isChosen: isChosen)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(amount.spoken.text)
        .accessibilityAddTraits(isChosen ? .isSelected : [])
    }
}

/// An amount of flakes as it is drawn: a grey capsule, the chosen one the panel's own color with a ring of ink, so that the
/// one filled thing under the tiles is the button.
private struct AmountPill: View {
    let number: ShownText
    let isChosen: Bool

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        ShownLabel(number)
            .typeStyle(.counts)
            .foregroundStyle(Color.token(.ink))
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, CallItLength.chipTrailing)
            .padding(.vertical, CallItLength.chipGap)
            .frame(maxWidth: .infinity, minHeight: CallItLength.amount)
            .background {
                Capsule()
                    .fill(isChosen ? Color.panelGround(onGlass: onGlass) : Color.panelFill(onGlass: onGlass))
            }
            .overlay {
                if isChosen {
                    Capsule()
                        .strokeBorder(Color.token(.ink), lineWidth: CallItLength.ring)
                }
            }
            .contentShape(Rectangle())
    }
}

/// The page's one filled button, as wide as the page.
struct CardButton: View {
    let shown: ShownText
    let spoken: ShownText
    let act: () -> Void

    var body: some View {
        Button {
            act()
        } label: {
            CardButtonLabel(words: shown)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(spoken.text)
    }
}

/// That button as it is drawn, for the share sheet's own too.
struct CardButtonLabel: View {
    let words: ShownText

    var body: some View {
        ShownLabel(words)
            .modifier(CallItType(18, Font.Weight.semibold, growsWith: Font.TextStyle.headline))
            .foregroundStyle(Color.token(.onSolid))
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, CallItLength.tileSide)
            .padding(.vertical, CallItLength.chipGap)
            .frame(maxWidth: .infinity, minHeight: CallItLength.button)
            .background {
                RoundedRectangle(cornerRadius: CallItLength.button / 2, style: RoundedCornerStyle.circular)
                    .fill(Color.token(.solid))
            }
            .contentShape(Rectangle())
    }
}

/// Where no pick can be made: "No pick tonight" and when to come back, or one line alone.
struct CallItRest: View {
    let title: CallItLine?
    let line: CallItLine?

    var body: some View {
        VStack(spacing: CallItLength.restCut) {
            if let title {
                ShownLabel(title.shown)
                    .modifier(CallItType(28, Font.Weight.bold, tracking: -0.8, growsWith: Font.TextStyle.title))
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityLabel(title.spoken.text)
                    .accessibilityAddTraits(.isHeader)
            }
            if let line {
                ShownLabel(line.shown)
                    .typeStyle(.text)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityLabel(line.spoken.text)
            }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
    }
}

/// "Your picks", and how many were right on its line.
struct CallItListHead: View {
    let title: ShownText
    let record: ShownText?

    var body: some View {
        WordsAndValue(alignment: VerticalAlignment.firstTextBaseline) {
            ShownLabel(title)
                .typeStyle(.titleSection)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
        } value: {
            if let record {
                ShownLabel(record)
                    .modifier(CallItType(16, Font.Weight.regular, growsWith: Font.TextStyle.subheadline))
                    .foregroundStyle(Color.token(.ink2))
            }
        }
        .padding(.bottom, CallItLength.listCut)
    }
}

/// A pick of the list on one line: its side's mark, its day and what it brought. VoiceOver says the side.
struct CallItRow: View {
    let row: CallItModel.Row

    var body: some View {
        HStack(spacing: CallItLength.rowGap) {
            PickMark(side: row.side, onSolid: false)
                .frame(width: CallItLength.mark, height: CallItLength.mark)
            // At the accessibility text sizes what it brought goes under its day, so neither breaks inside a word.
            WordsAndValue(alignment: VerticalAlignment.center) {
                ShownLabel(row.day)
                    .modifier(CallItType(17, Font.Weight.medium, growsWith: Font.TextStyle.headline))
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
            } value: {
                ShownLabel(row.end)
                    .typeStyle(.counts)
                    .foregroundStyle(Color.token(row.isWon ? Token.ink : Token.ink2))
            }
        }
        .frame(minHeight: CallItLength.row)
        .overlay(alignment: .bottom) {
            Rectangle()
                .fill(Color.token(.line))
                .frame(height: CallItLength.rule)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(row.spoken.text)
    }
}

/// A side's mark: Closed a blue dot, Open a ring (d3t/app.js:109-110, in a box 12 wide).
struct PickMark: View {
    let side: CallSide
    /// True on the picked tile, whose ground is the ink's: in the dark look that is a light
    /// ground, where the dot keeps the light look's blue (C:47).
    let onSolid: Bool

    var body: some View {
        GeometryReader { box in
            let unit = min(box.size.width, box.size.height) / 12
            ZStack {
                switch side {
                case .closed:
                    Circle()
                        .fill(onSolid ? Color.token(.closed, in: ResolvedAppearance.light) : Color.token(.closed))
                        .frame(width: 10 * unit, height: 10 * unit)
                case .open:
                    Circle()
                        .stroke(Color.token(onSolid ? Token.onSolid : Token.ink), lineWidth: 2.2 * unit)
                        .frame(width: 8 * unit, height: 8 * unit)
                }
            }
            .frame(width: box.size.width, height: box.size.height)
        }
        .accessibilityHidden(true)
    }
}

/// The flakes' coin (d3t/app.js:63, in a box 20 wide): a disc with a rim and the site's
/// six-armed flake struck in it (flakePath, :13-24, arms 4.9, branches 1.7 at 0.56 of an arm).
struct FlakeCoin: View {
    var body: some View {
        GeometryReader { box in
            let unit = min(box.size.width, box.size.height) / 20
            ZStack {
                Circle()
                    .fill(Color.token(.ink))
                    .frame(width: 18.4 * unit, height: 18.4 * unit)
                Circle()
                    .stroke(Color.token(.onSolid).opacity(0.32), lineWidth: 0.9 * unit)
                    .frame(width: 15 * unit, height: 15 * unit)
                Path { path in
                    let centre = CGPoint(x: box.size.width / 2, y: box.size.height / 2)
                    for arm in 0..<6 {
                        let angle = Double.pi / 3 * Double(arm) - Double.pi / 2
                        path.move(to: centre)
                        path.addLine(to: FlakeCoin.point(from: centre, angle: angle, length: 4.9 * unit))
                        let branch = FlakeCoin.point(from: centre, angle: angle, length: 4.9 * 0.56 * unit)
                        for turn in [-0.78, 0.78] {
                            path.move(to: branch)
                            path.addLine(to: FlakeCoin.point(from: branch, angle: angle + turn, length: 1.7 * unit))
                        }
                    }
                }
                .stroke(Color.token(.onSolid), style: StrokeStyle(lineWidth: 1.35 * unit, lineCap: CGLineCap.round))
            }
            .frame(width: box.size.width, height: box.size.height)
        }
        .accessibilityHidden(true)
    }

    private static func point(from: CGPoint, angle: Double, length: CGFloat) -> CGPoint {
        CGPoint(x: from.x + length * CGFloat(cos(angle)), y: from.y + length * CGFloat(sin(angle)))
    }
}
