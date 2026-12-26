// The storm card: what the Lock Screen, the Dynamic Island, a watch and a car show from 5 AM on a snowy morning until the school
// has said something (a Live Activity). The server's sender starts it, changes it and ends it through Apple; nothing here
// asks for anything. What it says is SnowlightCore's (Screens/StormFace.swift), and so are its measures (State/StormPlan.swift).
//
// It is the snow hill of the Home Screen's widget (SnowlightKit's Hill/HillDrawing.swift): the snowflake fills with the chance, only a
// posted closing makes it whole, and the snow holds the four stops of the night. A tap opens the school. There is no
// button on it, and nothing moves by itself. The school's name is all it says of anybody.

import ActivityKit
import SnowlightCore
import SwiftUI
import WidgetKit

struct StormWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: StormMorning.self) { card in
            let face = StormFace(card.attributes, card.state, isStale: card.isStale)
            StormCard(face: face)
                .activityBackgroundTint(Color.fixed(HillInk.of(face.light).sky[1]))
                .activitySystemActionForegroundColor(Color.white)
                .widgetURL(card.attributes.page)
        } dynamicIsland: { card in
            let face = StormFace(card.attributes, card.state, isStale: card.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    StormFlake(face: face, height: 34)
                        .padding(.leading, StormIsland.side)
                        .padding(.top, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    StormBig(face: face, size: 28, isShort: true)
                        .padding(.trailing, StormIsland.side)
                }
                DynamicIslandExpandedRegion(.center) {
                    StormName(face: face, size: 15, color: Color.white, under: Color.white.opacity(0.7))
                        .multilineTextAlignment(.center)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    StormStops(face: face, grown: 1, ink: Color.white, small: Color.white.opacity(0.7))
                        // At its own height: with less, its words would shrink.
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 6)
                        .padding(.horizontal, StormIsland.side)
                        .padding(.bottom, StormIsland.foot)
                }
            } compactLeading: {
                StormFlake(face: face, height: 17)
            } compactTrailing: {
                StormTrailing(face: face)
            } minimal: {
                StormFlake(face: face, height: 15)
            }
            .widgetURL(card.attributes.page)
            .keylineTint(StormInk.light(face))
        }
        .supplementalActivityFamilies([.small])
    }
}

/// What stands in the opened island keeps clear of its round corners.
private enum StormIsland {
    static let side: CGFloat = 12
    static let foot: CGFloat = 8
    /// iOS gives what stands at the right of the closed island no more than this, and cuts what is wider.
    static let word: CGFloat = 44
}

/// Its colors in the black of the Dynamic Island.
private enum StormInk {
    static func light(_ face: StormFace) -> Color {
        Color.fixed(HillInk.of(face.light).light[0])
    }

    static func big(_ face: StormFace) -> Color {
        Color.fixed(HillInk.of(face.light).big)
    }
}

/// The card on the Lock Screen, and the smaller one of a watch and a car.
struct StormCard: View {
    let face: StormFace
    @Environment(\.activityFamily) private var family

    var body: some View {
        Group {
            if family == ActivityFamily.small {
                StormSmall(face: face)
            } else {
                StormLarge(face: face)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(face.spoken.text)
    }
}

private struct StormLarge: View {
    let face: StormFace

    @ScaledMetric(relativeTo: .footnote) private var setting: CGFloat = 1
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        GeometryReader { room in
            let hill = HillScene(HillPlan(storm: Double(room.size.width)), unit: 1, side: CGFloat(StormPlan.side), share: face.level)
            ZStack(alignment: .topLeading) {
                HillFull(hill: hill, light: face.light, hasSky: true, skyEnd: 0.7)
                sky
                    .frame(width: max(0, room.size.width - CGFloat(StormPlan.side + StormPlan.flakeRoom)), alignment: .leading)
                    .padding(.leading, CGFloat(StormPlan.side))
                    .padding(.top, 13)
                StormStops(face: face, grown: min(grown, 1.1), ink: Color.fixed(ink.ink), small: Color.fixed(ink.small))
                    .padding(.horizontal, CGFloat(StormPlan.side))
                    .padding(.top, CGFloat(StormPlan.stops))
            }
        }
        .frame(height: CGFloat(StormPlan.height))
    }

    /// The largest text sizes have no room for the line under the number.
    private var isLarge: Bool {
        textSize.isAccessibilitySize
    }

    private var grown: CGFloat {
        CGFloat(StormPlan.grown(Double(setting)))
    }

    private var ink: HillInk {
        HillInk.of(face.light)
    }

    private var sky: some View {
        VStack(alignment: .leading, spacing: 0) {
            StormName(face: face, size: (isLarge ? 17 : 15) * grown, color: Color.fixed(ink.name), under: Color.fixed(ink.name).opacity(0.85))
            StormBig(face: face, size: isLarge ? 54 : 44, isShort: false)
                .frame(height: isLarge ? 58 : 44, alignment: .leading)
            if let note = face.note, !isLarge {
                ShownLabel(note)
                    .font(Font.system(size: 12 * grown, weight: Font.Weight.medium))
                    .foregroundStyle(Color.fixed(ink.name))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            }
        }
    }
}

/// The school, and since when.
private struct StormName: View {
    let face: StormFace
    let size: CGFloat
    let color: Color
    let under: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            ShownLabel(face.name)
                .font(Font.system(size: size, weight: Font.Weight.semibold))
                .foregroundStyle(color)
            ShownLabel(face.line)
                .font(Font.system(size: size * 0.8, weight: Font.Weight.medium))
                .foregroundStyle(under)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.75)
    }
}

/// The number with "no school", or what the school said.
private struct StormBig: View {
    let face: StormFace
    let size: CGFloat
    /// The number alone, or the one word.
    let isShort: Bool

    var body: some View {
        if let number = face.number {
            HStack(alignment: .firstTextBaseline, spacing: size * 0.02) {
                ShownLabel(number)
                    .font(Font.system(size: size, weight: Font.Weight.bold))
                    .tracking(size * -0.04)
                ShownLabel(face.percent)
                    .font(Font.system(size: size * 0.55, weight: Font.Weight.bold))
                if !isShort {
                    ShownLabel(face.meaning)
                        .font(Font.system(size: size * 0.38, weight: Font.Weight.semibold))
                        .foregroundStyle(Color.fixed(HillInk.of(face.light).name))
                        .padding(.leading, size * 0.1)
                }
            }
            .foregroundStyle(StormInk.big(face))
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        } else if let word = isShort ? face.short : face.word {
            ShownLabel(word)
                .font(Font.system(size: isShort ? size * 0.7 : size * 0.66, weight: Font.Weight.bold))
                .foregroundStyle(StormInk.big(face))
                .lineLimit(isShort ? 1 : 2)
                .minimumScaleFactor(0.55)
        } else if let word = face.word {
            // "Nothing posted", in the island's corner.
            ShownLabel(word)
                .font(Font.system(size: 13, weight: Font.Weight.semibold))
                .foregroundStyle(StormInk.big(face))
                .lineLimit(2)
                .multilineTextAlignment(.trailing)
        }
    }
}

/// Evening, Midnight, Now, School's call.
private struct StormStops: View {
    let face: StormFace
    let grown: CGFloat
    let ink: Color
    let small: Color

    var body: some View {
        HStack(alignment: .top, spacing: 4) {
            ForEach(face.stops.indices, id: \.self) { at in
                stop(face.stops[at])
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }

    private func stop(_ one: StormFace.Stop) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let value = one.value {
                ShownLabel(value)
                    .font(Font.system(size: 13 * grown, weight: one.isNow ? Font.Weight.heavy : Font.Weight.semibold))
                    .foregroundStyle(ink)
            } else {
                // Not known, or not yet.
                Capsule()
                    .fill(small.opacity(0.45))
                    .frame(width: 12, height: 2)
                    .frame(height: 15.5 * grown)
            }
            ShownLabel(one.name)
                .font(Font.system(size: 10.5 * grown, weight: one.isNow ? Font.Weight.bold : Font.Weight.medium))
                .foregroundStyle(one.isNow ? ink : small)
        }
    }
}

/// The snowflake by itself, lit as far as it is.
private struct StormFlake: View {
    let face: StormFace
    let height: CGFloat

    var body: some View {
        let plan = HillPlan(mark: Double(height))
        let hill = HillScene(plan, unit: 1, side: 0, share: face.level)
        let ink = HillInk.of(face.light)
        ZStack(alignment: .topLeading) {
            if isOutline(face.light) {
                hill.flake.stroke(Color.fixed(ink.light[0]), style: StrokeStyle(lineWidth: CGFloat(plan.edge), lineJoin: CGLineJoin.miter))
                    .clipShape(hill.flake)
            } else {
                hill.flake.fill(Color.fixed(ink.dim))
                hill.flake.fill(Color.fixed(ink.light[0]))
                    .clipShape(Below(level: hill.level))
            }
        }
        .frame(width: CGFloat(plan.width), height: height)
        .accessibilityLabel(face.spoken.text)
    }
}

/// The number at the right of the island, or the one word; a clock where nothing was posted. Where iOS has the island narrow
/// the snowflake stands alone.
private struct StormTrailing: View {
    let face: StormFace

    var body: some View {
        #if compiler(>=6.4)
        if #available(iOS 27.0, *) {
            StormNarrow(face: face)
        } else {
            StormWord(face: face)
        }
        #else
        StormWord(face: face)
        #endif
    }
}

#if compiler(>=6.4)
@available(iOS 27.0, *)
private struct StormNarrow: View {
    let face: StormFace
    @Environment(\.isDynamicIslandLimitedInWidth) private var isNarrow

    var body: some View {
        if !isNarrow {
            StormWord(face: face)
        }
    }
}
#endif

private struct StormWord: View {
    let face: StormFace

    var body: some View {
        Group {
            if let number = face.number {
                HStack(spacing: 0) {
                    ShownLabel(number)
                    ShownLabel(face.percent)
                }
            } else if let word = face.short {
                ShownLabel(word)
                    .font(Font.system(size: 13, weight: Font.Weight.semibold))
            } else {
                SymbolName.clock.image
            }
        }
        .font(Font.system(size: 14, weight: Font.Weight.semibold))
        .foregroundStyle(StormInk.big(face))
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .frame(maxWidth: StormIsland.word, alignment: .trailing)
        .accessibilityHidden(true)
    }
}

/// On a watch, and in a car.
private struct StormSmall: View {
    let face: StormFace

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            StormFlake(face: face, height: 26)
            VStack(alignment: .leading, spacing: 0) {
                ShownLabel(face.name)
                    .font(Font.system(.footnote, weight: Font.Weight.semibold))
                    .foregroundStyle(Color.fixed(HillInk.of(face.light).name))
                    .lineLimit(1)
                StormBig(face: face, size: 26, isShort: false)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
    }
}
