// The parts of the Call it page (CallIt/CallItPage.swift): the title with the two chips, the last
// pick's result, the question with its bar and its tiles, "Send to a friend" in its two forms, a pick of the
// list, and the three drawings of the draft's own (the flake coin, d3t/app.js:63; the closed and open marks, :109-110).
//
// At the largest text sizes what sits side by side is stacked: the chips go under the title, the
// result's mark over its words and its two buttons one under the other, the bar's two shares over each
// other, the tiles one per row, what a pick brought under its day.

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

/// How the school's last pick went, on a card of a tile's fill and corners (ours, the draft has none): the
/// mark of the side picked and the words, and under them the button that sets a wrong Closed aside and the one
/// that sends how it went to a friend, side by side where both fit. A pick that does not count has neither.
/// VoiceOver reads the words, then the buttons.
struct CallItResult: View {
    let result: CallItModel.Result
    let sayClosed: () -> Void

    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.onGlass) private var onGlass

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

    private var hasButtons: Bool {
        result.saysClosed != nil || result.send != nil
    }

    @ViewBuilder private var buttons: some View {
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

    private var told: some View {
        let stacked: Bool = typeSize.isAccessibilitySize
        let layout: AnyLayout = stacked
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: CallItLength.markGap))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: CallItLength.markGap))
        return layout {
            PickMark(side: result.side, onSolid: false)
                .frame(width: CallItLength.mark, height: CallItLength.mark)
            ShownLabel(result.words)
                .typeStyle(.panelLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// A button on the result's card as it is drawn: a chip's height and ends, a finger's reach around it.
private struct CardPill: View {
    let words: ShownText
    let symbol: SymbolName?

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
        .frame(minHeight: CallItLength.chip)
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

/// The question, its chance as a bar cut in two, its two tiles, the fine print (C:70-77), and under it, once a
/// pick is made, the row that sends it to a friend.
struct CallItQuestion: View {
    let question: CallItModel.Question
    let pick: (CallSide) -> Void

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
            ShownLabel(question.fine)
                .modifier(CallItType(13.5, Font.Weight.regular, growsWith: Font.TextStyle.footnote))
                .foregroundStyle(Color.token(.ink2))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, CallItLength.fineGap)
            if let send = question.send {
                SendToAFriend(send: send) {
                    sendRow(send)
                }
            }
        }
        .sensoryFeedback(SensoryFeedback.selection, trigger: picked)
    }

    private var picked: CallSide? {
        question.tiles.first { tile in tile.isPicked }?.side
    }

    /// The row as the Friends pictures draw it, one of the list's rows (`CallItRow`) with the share mark in its
    /// disc; all of it can be tapped.
    private func sendRow(_ send: PickShare) -> some View {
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
                if question.canPick {
                    Button {
                        pick(tile.side)
                    } label: {
                        PickTile(tile: tile, asTall: !stacked)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(tile.isPicked ? .isSelected : [])
                } else {
                    // Picks have closed: the tiles are read, not tapped, the other one fainter.
                    PickTile(tile: tile, asTall: !stacked)
                        .opacity(tile.isPicked ? 1 : 0.5)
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

/// One side to pick: its mark, its word and what it wins; the picked one solid, with a tick
/// (C:38-49, :75-76).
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
                ShownLabel(tile.pays)
                    .modifier(CallItType(13.5, Font.Weight.medium, growsWith: Font.TextStyle.footnote))
                    .foregroundStyle(Color.token(tile.isPicked ? Token.solid2 : Token.ink2))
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
