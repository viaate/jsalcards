// The parts of the Call it page (CallIt/CallItPage.swift): the title with the two chips, the card with the last
// pick's result or the question to the person in its place, the question with its bar and its tiles, the card under them
// with the flakes on the pick, "Send to a friend" in its two forms, a pick of the
// list, and the three drawings of the draft's own (the flake coin, d3t/app.js:63; the closed and open marks, :109-110).
//
// At the largest text sizes what sits side by side is stacked: the chips go under the title, the
// result's mark over its words and its two buttons one under the other, the bar's two shares over each
// other, the tiles one per row, the amounts of flakes two in a row, what a pick brought under its day.

import SnowlightCore
import SwiftUI

/// "Call it", the flakes and the streak (C:62-66).
struct CallItHead: View {
    let model: CallItModel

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
        ShownLabel(model.title)
            .typeStyle(.titlePage)
            .foregroundStyle(Color.token(.ink))
            .fixedSize()
            .accessibilityAddTraits(.isHeader)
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

/// A number in a pill with its mark (C:26-27). VoiceOver reads "1,240 flakes", "Streak 4".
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
                .modifier(CallItType(15, Font.Weight.bold, growsWith: Font.TextStyle.subheadline))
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

/// A card under the title, of a tile's fill and corners (ours, the draft has none): the mark of the side picked and the
/// words, and under them its buttons, side by side where they fit. VoiceOver reads the words, then the buttons.
private struct NewsCard<Buttons: View>: View {
    private let side: CallSide
    private let words: ShownText
    private let hasButtons: Bool
    private let buttons: Buttons

    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.onGlass) private var onGlass

    init(side: CallSide, words: ShownText, hasButtons: Bool, @ViewBuilder buttons: () -> Buttons) {
        self.side = side
        self.words = words
        self.hasButtons = hasButtons
        self.buttons = buttons()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: CallItLength.resultCut) {
            told
            if hasButtons {
                ViewThatFits(in: Axis.Set.horizontal) {
                    HStack(spacing: CallItLength.headGap) {
                        buttons
                    }
                    VStack(alignment: .leading, spacing: 0) {
                        buttons
                    }
                }
            }
        }
        .padding(.horizontal, CallItLength.tileSide)
        .padding(.top, CallItLength.tileSide)
        .padding(.bottom, hasButtons ? CallItLength.resultFoot : CallItLength.tileSide)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: CallItLength.tileRadius, style: RoundedCornerStyle.circular)
                .fill(Color.panelFill(onGlass: onGlass))
        }
    }

    private var told: some View {
        let stacked: Bool = typeSize.isAccessibilitySize
        let layout: AnyLayout = stacked
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: CallItLength.markGap))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: CallItLength.markGap))
        return layout {
            PickMark(side: side, onSolid: false)
                .frame(width: CallItLength.mark, height: CallItLength.mark)
            ShownLabel(words)
                .typeStyle(.panelLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// How the school's last pick went, with the button that sets a wrong Closed aside and the one that sends how it went to a
/// friend. A pick that does not count has neither.
struct CallItResult: View {
    let result: CallItModel.Result
    let sayClosed: () -> Void

    var body: some View {
        NewsCard(side: result.side, words: result.words, hasButtons: result.saysClosed != nil || result.send != nil) {
            if let closed = result.saysClosed {
                Button {
                    sayClosed()
                } label: {
                    CardPill(words: closed, symbol: nil)
                }
                .buttonStyle(.plain)
            }
            if let send = result.send {
                SendToAFriend(send: send) {
                    CardPill(words: send.button, symbol: SymbolName.share)
                }
            }
        }
    }
}

/// The question to the person, where nothing was found for the day of a pick with flakes on it: it stands in the
/// result's place until it is answered.
struct CallItAsks: View {
    let asks: CallItModel.Ask
    /// Called with the question as it stood under the finger, and whether their school was closed or remote.
    let answer: (CallItModel.Ask, Bool) -> Void

    var body: some View {
        NewsCard(side: asks.side, words: asks.words, hasButtons: true) {
            button(asks.yes, noSchool: true)
            button(asks.no, noSchool: false)
        }
    }

    private func button(_ words: ShownText, noSchool: Bool) -> some View {
        Button {
            answer(asks, noSchool)
        } label: {
            CardPill(words: words, symbol: nil, width: CallItLength.answer)
        }
        .buttonStyle(.plain)
    }
}

/// A button on such a card as it is drawn: a chip's height and ends, a finger's reach around it.
struct CardPill: View {
    let words: ShownText
    let symbol: SymbolName?
    /// The least it is wide, for a word as short as "No"; nil for as wide as its words.
    var width: CGFloat?

    var body: some View {
        HStack(spacing: CallItLength.chipGap) {
            if let symbol {
                symbol.image
                    .modifier(CallItType(CallItLength.pillMark, Font.Weight.semibold, growsWith: Font.TextStyle.footnote))
                    .accessibilityHidden(true)
            }
            ShownLabel(words)
                .typeStyle(.subStrong)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(Color.token(.ink))
        .padding(.horizontal, CallItLength.chipTrailing)
        .padding(.vertical, CallItLength.chipGap)
        .frame(minWidth: width, minHeight: CallItLength.chip)
        .background {
            RoundedRectangle(cornerRadius: CallItLength.chip / 2, style: RoundedCornerStyle.circular)
                .fill(Color.token(.fill2))
        }
        // A finger's height, past the drawing.
        .frame(minHeight: CallItLength.reach)
        .contentShape(Rectangle())
    }
}

/// "Send to a friend", the row under the fine print and the button on the result's card: the phone's own share
/// sheet over the text SnowlightCore made. The text itself is VoiceOver's hint, so that it is heard before it is
/// sent, and the two are told apart where both stand.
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

/// "Send to a friend" under the question, as the Friends pictures draw it: one of the list's rows (`CallItRow`) with the share
/// mark in its disc; all of it can be tapped.
struct SendRow: View {
    let send: PickShare

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        SendToAFriend(send: send) {
            HStack(spacing: CallItLength.rowGap) {
                // Raised to look centred in the disc, as on My School's share button.
                SymbolName.share.image
                    .font(.system(size: CallItLength.sendMark, weight: .semibold))
                    .offset(y: -1)
                    .frame(width: CallItLength.rowMark, height: CallItLength.rowMark)
                    .background {
                        Circle()
                            .fill(Color.panelFill(onGlass: onGlass))
                    }
                    .accessibilityHidden(true)
                ShownLabel(send.button)
                    .typeStyle(.counts)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(Color.token(.ink))
            .frame(maxWidth: .infinity, minHeight: CallItLength.row, alignment: .leading)
            .contentShape(Rectangle())
        }
    }
}

/// The question, its chance as a bar cut in two, its two tiles, the card with the flakes where there is one, the fine
/// print (C:70-77).
struct CallItQuestion: View {
    let question: CallItModel.Question
    /// The page's scroll, which is told where the card ends.
    let kept: KeptScroll
    let pick: (CallSide) -> Void
    /// Called with the amount that was chosen, and not yet put on.
    let choose: (PickAmount) -> Void
    let put: (CallItModel.Put) -> Void
    let sell: (CallItModel.Sale) -> Void

    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.onGlass) private var onGlass

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(question.asks)
                .typeStyle(.schoolName)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
                .padding(.top, CallItLength.askGap)
            if let split = question.split {
                SplitBar(fraction: split.fraction)
                    .padding(.top, CallItLength.barGap)
                shares(split)
                    .padding(.top, CallItLength.shareGap)
            }
            tiles
                .padding(.top, CallItLength.tilesGap)
            if let card = question.card {
                // Under the tiles, so that they stay where they are as it comes, grows and goes.
                CallItFlakes(card: card, kept: kept, choose: choose, put: put, sell: sell)
                    .padding(.top, CallItLength.tileCut)
            }
            ShownLabel(question.fine)
                .modifier(CallItType(13.5, Font.Weight.regular, growsWith: Font.TextStyle.footnote))
                .foregroundStyle(Color.token(.ink2))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, CallItLength.fineGap)
        }
        .sensoryFeedback(SensoryFeedback.selection, trigger: picked)
    }

    private var picked: CallSide? {
        question.tiles.first { tile in tile.isPicked }?.side
    }

    /// "64% chance of no school" and "36% open" under the bar's two parts (C:73).
    private func shares(_ split: CallItModel.Split) -> some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                share(split.closed, Token.chanceInk)
                Spacer(minLength: CallItLength.tileCut)
                share(split.open, Token.ink2)
            }
            VStack(alignment: .leading, spacing: 0) {
                share(split.closed, Token.chanceInk)
                    .fixedSize(horizontal: false, vertical: true)
                share(split.open, Token.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func share(_ words: ShownText, _ color: Token) -> some View {
        ShownLabel(words)
            .typeStyle(.subStrong)
            .foregroundStyle(Color.token(color))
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
                        PickTile(tile: tile, asTall: !stacked)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(tile.isPicked ? .isSelected : [])
                } else {
                    // Picks have closed, or flakes are on the pick: the tiles are read, not tapped, the other one
                    // fainter. Where it says how the side can be changed after all, only its word is.
                    PickTile(tile: tile, asTall: !stacked)
                        .opacity(tile.isPicked || tile.pays != nil ? 1 : 0.5)
                        .accessibilityElement(children: .combine)
                        .accessibilityAddTraits(tile.isPicked ? .isSelected : [])
                }
            }
        }
        // Side by side, the two are as tall as the taller, whose words may take another line.
        .fixedSize(horizontal: false, vertical: true)
        .animation(Animation.snappy(duration: 0.25), value: picked)
    }
}

/// The chance as a bar cut in two (C:71).
private struct SplitBar: View {
    let fraction: Double

    var body: some View {
        GeometryReader { room in
            let whole = max(0, room.size.width - CallItLength.barCut)
            let share = CGFloat(min(1, max(0, fraction)))
            HStack(spacing: CallItLength.barCut) {
                RoundedRectangle(cornerRadius: CallItLength.barRadius, style: RoundedCornerStyle.circular)
                    .fill(Color.token(.chance))
                    .frame(width: whole * share)
                RoundedRectangle(cornerRadius: CallItLength.barRadius, style: RoundedCornerStyle.circular)
                    .fill(Color.token(.fill2))
            }
        }
        .frame(height: CallItLength.bar)
        .accessibilityHidden(true)
    }
}

/// The card under the tiles, of their fill and corners, on an evening when flakes can go on the pick or did (the pictures
/// with flakes, December 25, 2026): what it is about, the amounts with the chosen one ringed, and one filled button, "Put 100
/// on Closed" or "Sell for 123"; or one sentence. No coins, no colors, nothing that moves.
struct CallItFlakes: View {
    let card: CallItModel.Card
    let kept: KeptScroll
    let choose: (PickAmount) -> Void
    let put: (CallItModel.Put) -> Void
    let sell: (CallItModel.Sale) -> Void

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let title = card.title {
                ShownLabel(title)
                    .typeStyle(.counts)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let line = card.line {
                ShownLabel(line)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, card.title == nil ? 0 : CallItLength.payGap)
            }
            if !card.amounts.isEmpty {
                amounts
                    .padding(.top, CallItLength.amountsGap - reach)
                    .padding(.bottom, -reach)
            }
            if let chosen = card.put {
                CardButton(words: chosen.button) {
                    put(chosen)
                }
                .padding(.top, CallItLength.goGap)
                ShownLabel(chosen.loses)
                    .modifier(CallItType(13.5, Font.Weight.regular, growsWith: Font.TextStyle.footnote))
                    .foregroundStyle(Color.token(.ink2))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity)
                    .padding(.top, CallItLength.losesGap)
            }
            if let sale = card.sale {
                CardButton(words: sale.button) {
                    sell(sale)
                }
                .padding(.top, CallItLength.goGap)
            }
        }
        .padding(.horizontal, CallItLength.tileSide)
        .padding(.vertical, CallItLength.cardSide)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: CallItLength.tileRadius, style: RoundedCornerStyle.circular)
                .fill(Color.panelFill(onGlass: onGlass))
        }
        // Where it ends, for the page to go up to where a tap brought it, or made it longer, under the tab bar.
        .onGeometryChange(for: CGFloat.self) { room in
            room.frame(in: .named(PanelPage.whole)).maxY
        } action: { end in
            kept.foot = end + CallItLength.tileCut
        }
        .onDisappear {
            kept.foot = 0
        }
    }

    /// How far a finger's reach goes past an amount as it is drawn, above and below: the lengths are the drawing's.
    private var reach: CGFloat {
        (CallItLength.reach - CallItLength.amount) / 2
    }

    /// The amounts in one row, or two in a row where they do not fit.
    private var amounts: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(spacing: CallItLength.amountCut) {
                ForEach(card.amounts, id: \.flakes) { amount in
                    pill(amount)
                }
            }
            Grid(horizontalSpacing: CallItLength.amountCut, verticalSpacing: CallItLength.amountCut - 2 * reach) {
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
/// one filled thing on the card is its button.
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
                    .fill(isChosen ? Color.panelGround(onGlass: onGlass) : Color.token(.fill2))
            }
            .overlay {
                if isChosen {
                    Capsule()
                        .strokeBorder(Color.token(.ink), lineWidth: CallItLength.ring)
                }
            }
            // A finger's height, past the drawing.
            .frame(minHeight: CallItLength.reach)
            .contentShape(Rectangle())
    }
}

/// The card's one button, filled and as wide as the card.
struct CardButton: View {
    let words: ShownText
    let act: () -> Void

    var body: some View {
        Button {
            act()
        } label: {
            CardButtonLabel(words: words)
        }
        .buttonStyle(.plain)
    }
}

/// That button as it is drawn, for the share sheet's own too.
struct CardButtonLabel: View {
    let words: ShownText

    var body: some View {
        ShownLabel(words)
            .typeStyle(.counts)
            .foregroundStyle(Color.token(.onSolid))
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, CallItLength.chipTrailing)
            .padding(.vertical, CallItLength.chipGap)
            .frame(maxWidth: .infinity, minHeight: CallItLength.go)
            .background {
                RoundedRectangle(cornerRadius: CallItLength.go / 2, style: RoundedCornerStyle.circular)
                    .fill(Color.token(.solid))
            }
            .contentShape(Rectangle())
    }
}

/// One side to pick: its mark, its word and, under it, what it wins or how it can be picked, where the page says either;
/// the picked one solid, with a tick (C:38-49, :75-76).
private struct PickTile: View {
    let tile: CallItModel.Tile
    /// True beside the other tile: it then fills the height the two are given.
    let asTall: Bool

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        HStack(spacing: CallItLength.tileInside) {
            VStack(alignment: .leading, spacing: CallItLength.payGap) {
                HStack(spacing: CallItLength.markGap) {
                    PickMark(side: tile.side, onSolid: tile.isPicked)
                        .frame(width: CallItLength.mark, height: CallItLength.mark)
                    // One word, never broken: at the largest text two tiles still share a line
                    // at, it draws smaller where a narrow phone has not the room.
                    ShownLabel(tile.word)
                        .modifier(CallItType(18, Font.Weight.bold, growsWith: Font.TextStyle.headline))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .foregroundStyle(Color.token(tile.isPicked ? Token.onSolid : Token.ink))
                }
                .opacity(isOut ? CallItLength.outOpacity : 1)
                if let pays = tile.pays {
                    ShownLabel(pays)
                        .modifier(CallItType(13.5, Font.Weight.medium, growsWith: Font.TextStyle.footnote))
                        .foregroundStyle(Color.token(tile.isPicked ? Token.solid2 : Token.ink2))
                }
            }
            Spacer(minLength: 0)
            if tile.isPicked {
                SymbolName.tick.image
                    .font(.system(size: CallItLength.tickMark, weight: .heavy))
                    .foregroundStyle(Color.token(.solid))
                    .frame(width: CallItLength.tick, height: CallItLength.tick)
                    .background {
                        Circle()
                            .fill(Color.token(.onSolid))
                    }
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, CallItLength.tileSide)
        .padding(.vertical, CallItLength.tileInside)
        .frame(maxWidth: .infinity, minHeight: CallItLength.tile, maxHeight: asTall ? CGFloat.infinity : nil, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: CallItLength.tileRadius, style: RoundedCornerStyle.circular)
                .fill(tile.isPicked ? Color.token(.solid) : Color.panelFill(onGlass: onGlass))
        }
        .contentShape(Rectangle())
    }

    /// The other side while flakes are on the pick: "Sell to switch".
    private var isOut: Bool {
        !tile.isPicked && !tile.canTap && tile.pays != nil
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

/// A pick of the list, in the draft's row of a friend (C:53-64): its side's mark, its day,
/// "Picked Closed", and what it brought.
struct CallItRow: View {
    let row: CallItModel.Row
    /// True under another row: a hairline from the words' edge.
    let ruled: Bool

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        HStack(spacing: CallItLength.rowGap) {
            PickMark(side: row.side, onSolid: false)
                .frame(width: CallItLength.mark, height: CallItLength.mark)
                .frame(width: CallItLength.rowMark, height: CallItLength.rowMark)
                .background {
                    Circle()
                        .fill(Color.panelFill(onGlass: onGlass))
                }
            // At the accessibility text sizes what it brought goes under its words, as in the
            // chance's rows (MySchool/ChanceBlock.swift), so neither breaks inside a word.
            WordsAndValue(alignment: VerticalAlignment.center) {
                VStack(alignment: .leading, spacing: 0) {
                    ShownLabel(row.day)
                        .typeStyle(.counts)
                        .foregroundStyle(Color.token(.ink))
                    line
                        .typeStyle(.sub)
                        .foregroundStyle(Color.token(.ink2))
                }
                .fixedSize(horizontal: false, vertical: true)
            } value: {
                if let end = row.end {
                    ShownLabel(end)
                        .typeStyle(.counts)
                        .foregroundStyle(Color.token(row.isWon ? Token.ink : Token.ink2))
                }
            }
        }
        .frame(minHeight: CallItLength.row)
        .overlay(alignment: .top) {
            if ruled {
                Rectangle()
                    .fill(Color.token(.line))
                    .frame(height: CallItLength.rule)
                    .padding(.leading, CallItLength.rowMark + CallItLength.rowGap)
                    .accessibilityHidden(true)
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// "Picked Closed", the side's word stronger, Closed in its blue.
    private var line: Text {
        let color: Token = row.side == CallSide.closed ? Token.closedInk : Token.ink2
        return row.picked.text + row.word.text.fontWeight(.semibold).foregroundStyle(Color.token(color))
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
