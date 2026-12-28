// "How cooked are you" on My School and on a school's page (web/src/ui/HabitCard.svelte): right under the day's answer, a phrase as
// large as a title, the two counts it comes from, the hill with the snowflake on the school's place between "Closes less" and
// "Closes more" (Hill/HabitScene.swift), and "Show a friend". The same in light and dark, as the widget's hill is.
//
// The button turns into the two shapes of its picture, "Story" and "Group chat". Both pictures are drawn as it does, off the main
// thread (Share/HabitDrawing.swift), so the tap on one opens the system's share sheet at once. A sheet put away says nothing.
//
// VoiceOver reads all above the button as one: the phrase, the counts and the place on the scale; then the button. Every word is the
// model's (HabitBlock), every length State/HabitBands.swift's.

import SnowlightCore
import SwiftUI

struct HabitCard: View {
    let habit: HabitBlock

    @Environment(\.dynamicTypeSize) private var textSize
    /// Whether the two shapes stand in the button's place.
    @State private var isOpen = false
    @State private var isNarrow = false
    @State private var pictures = HabitPictures()
    /// VoiceOver goes on from the first of the two, since the button it stood on is gone.
    @AccessibilityFocusState private var isFirstRead: Bool

    var body: some View {
        let outline = RoundedRectangle(cornerRadius: CGFloat(HabitBands.corner), style: RoundedCornerStyle.continuous)
        VStack(spacing: 0) {
            words
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(habit.spoken.text)
                // The snowflake's light falls behind them.
                .zIndex(1)
            HabitScene(plan: habit.scene)
                // One white with the snow under it, with no line of night between them.
                .padding(.bottom, -1)
            VStack(spacing: 0) {
                ends
                    // Read with the words.
                    .accessibilityHidden(true)
                buttons
            }
            .background(HabitCard.snow)
        }
        .frame(maxWidth: .infinity)
        .background {
            LinearGradient(colors: habit.scene.look.night.map { Color.fixed($0) }, startPoint: UnitPoint.top, endPoint: UnitPoint(x: 0.5, y: 0.62))
        }
        .clipShape(outline)
        // The night's edge against a black panel.
        .overlay {
            outline
                .strokeBorder(Color.white.opacity(0.09), lineWidth: 1)
                .accessibilityHidden(true)
        }
        .onGeometryChange(for: Bool.self) { card in
            card.size.width < CGFloat(HabitBands.narrow)
        } action: { narrow in
            isNarrow = narrow
        }
        .onChange(of: habit) {
            // Another school, or another row: its pictures are others.
            isOpen = false
            pictures = HabitPictures()
        }
        #if DEBUG
        .onAppear {
            if Tour.opensHabit {
                isOpen = true
            }
        }
        #endif
    }

    // In the night ---------------------------------------------------------------------------

    private var words: some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(habit.phrase)
                .typeStyle(phraseStyle)
                .foregroundStyle(Color.white)
                .fixedSize(horizontal: false, vertical: true)
            ForEach(habit.proof.indices, id: \.self) { index in
                sentence(habit.proof[index])
                    .typeStyle(.habitProof)
                    .foregroundStyle(Color.fixed(HabitLook.quiet))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, index == 0 ? CGFloat(HabitBands.proofGap) : 0)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, CGFloat(HabitBands.skyTop))
        .padding(.horizontal, CGFloat(HabitBands.skySide))
    }

    private var phraseStyle: TypeStyle {
        if habit.isShort {
            return TypeStyle.habitShort
        }
        return isNarrow ? TypeStyle.habitNarrow : TypeStyle.habitPhrase
    }

    /// Its counts white and bold, so the eye finds them, each on one line but at the accessibility text sizes, where it may be wider than
    /// the block.
    private func sentence(_ pieces: [HabitBlock.Piece]) -> Text {
        let holds: Bool = !textSize.isAccessibilitySize
        let runs: [Text] = pieces.map { piece in
            piece.isCount ? (holds ? piece.text.tight : piece.text).text.fontWeight(.semibold).foregroundStyle(Color.white) : piece.text.text
        }
        return runs.dropFirst().reduce(runs[0]) { whole, run in whole + run }
    }

    // In the snow ----------------------------------------------------------------------------

    private var ends: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(spacing: 0) {
                end(habit.less)
                    .fixedSize()
                Spacer(minLength: CGFloat(HabitBands.buttonGap))
                end(habit.more)
                    .fixedSize()
            }
            // At the largest text sizes each keeps to its side, on lines of its own.
            HStack(alignment: .top, spacing: CGFloat(HabitBands.buttonGap)) {
                end(habit.less)
                    .frame(maxWidth: .infinity, alignment: .leading)
                end(habit.more)
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
        .padding(.top, CGFloat(HabitBands.endsTop))
        .padding(.horizontal, CGFloat(HabitBands.endsSide))
        .padding(.bottom, CGFloat(HabitBands.endsFoot))
    }

    private func end(_ words: ShownText) -> some View {
        ShownLabel(words)
            .typeStyle(.habitEnd)
            .foregroundStyle(Color.fixed(HabitLook.small))
    }

    @ViewBuilder private var buttons: some View {
        Group {
            if isOpen {
                shapes
            } else {
                Button {
                    isOpen = true
                    pictures.make(of: habit.share)
                    Task { @MainActor in
                        isFirstRead = true
                    }
                } label: {
                    HabitPill(words: habit.button, symbol: SymbolName.share)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, CGFloat(HabitBands.snowSide))
        .padding(.bottom, CGFloat(HabitBands.snowFoot))
    }

    /// Side by side, one under the other at the accessibility text sizes.
    private var shapes: some View {
        let isTall: Bool = textSize.isAccessibilitySize
        let row = isTall ? AnyLayout(VStackLayout(spacing: CGFloat(HabitBands.buttonGap))) : AnyLayout(HStackLayout(spacing: CGFloat(HabitBands.buttonGap)))
        return row {
            shape(HabitKind.story, habit.story)
                .accessibilityFocused($isFirstRead)
            shape(HabitKind.chat, habit.chat)
        }
    }

    private func shape(_ kind: HabitKind, _ name: ShownText) -> some View {
        SharePictureButton(habit.share, picture: { await pictures.picture(kind, of: habit.share) }) {
            HabitPill(words: name, symbol: nil)
        }
        .buttonStyle(.plain)
    }

    /// The snow from the hill's foot down.
    private static var snow: LinearGradient {
        let colors: [Color] = HabitLook.snow.map { Color.fixed($0) }
        let stops: [Gradient.Stop] = [
            Gradient.Stop(color: colors[0], location: 0), Gradient.Stop(color: colors[1], location: 0.4), Gradient.Stop(color: colors[2], location: 1),
        ]
        return LinearGradient(stops: stops, startPoint: UnitPoint.top, endPoint: UnitPoint.bottom)
    }
}

/// One of the block's buttons: white words on the night.
private struct HabitPill: View {
    let words: ShownText
    let symbol: SymbolName?

    var body: some View {
        HStack(spacing: CGFloat(HabitBands.buttonGap)) {
            if let mark = symbol {
                mark.image
                    .font(.system(size: 15, weight: .semibold))
                    // Its box stands higher than it is broad: raised to look centred beside the words.
                    .offset(y: -1)
                    .accessibilityHidden(true)
            }
            ShownLabel(words)
                .typeStyle(.habitButton)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(Color.white)
        .padding(.horizontal, CGFloat(HabitBands.buttonSide))
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: CGFloat(HabitBands.button))
        .background {
            Capsule()
                .fill(Color.fixed(HabitLook.big))
        }
        .contentShape(Capsule())
    }
}

/// The two pictures of one school, each drawn once.
@MainActor private final class HabitPictures {
    private var made: [HabitKind: Task<UIImage, Never>] = [:]

    func make(of share: HabitShare) {
        for kind in HabitKind.allCases where made[kind] == nil {
            made[kind] = HabitDrawing.task(share, kind)
        }
    }

    func picture(_ kind: HabitKind, of share: HabitShare) async -> UIImage {
        make(of: share)
        return await (made[kind] ?? HabitDrawing.task(share, kind)).value
    }
}
