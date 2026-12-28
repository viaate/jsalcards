// The two faces of the Lock Screen, as they were chosen: a closed ring with the number in it and the day under that,
// and three lines level on the left with no ground behind them. The Lock Screen takes every color away, so all of it is
// told by brightness, words and signs. Only a posted closing has the whole ring (SnowlightCore's Glance).
//
// The sizes are those the system gives both on every iPhone, less the few points it keeps free around each. The system
// gauge is not used: on the real Lock Screen it leaves a bright dot at the end of its arc, and a seam where it is full.

import SnowlightCore
import SwiftUI
import WidgetKit

struct LockFace: View {
    @Environment(\.widgetFamily) private var family
    let glance: Glance

    var body: some View {
        Group {
            if family == .accessoryCircular {
                RoundFace(glance: glance)
            } else {
                WideFace(glance: glance)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(glance.spoken.text)
        .widgetURL(glance.page)
        .containerBackground(for: .widget) {
            Color.clear
        }
    }
}

/// What a face is drawn with.
private enum LockLook {
    static let line: CGFloat = 5.8
    static let rail = Color.white.opacity(0.3)
    /// Opaque: a see-through white fades out on a light wallpaper.
    static let quiet = Color(white: 0.93)

    static func symbol(_ glance: Glance) -> SymbolName {
        switch glance.kind {
        case .chance, .posted(.closed, isOld: _), .loading:
            return SymbolName.snow
        case .posted(.remote, isOld: _):
            return SymbolName.house
        case .posted, .nothing:
            return SymbolName.clock
        case .off:
            return SymbolName.calendar
        case .old:
            return SymbolName.noCloud
        case .pick:
            return SymbolName.plus
        }
    }
}

/// The round one.
private struct RoundFace: View {
    let glance: Glance

    var body: some View {
        ZStack {
            if let part = glance.round.ring {
                LockRing(part: part)
            } else {
                AccessoryWidgetBackground()
                    .clipShape(Circle())
            }
            words
                .foregroundStyle(Color.white)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
    }

    @ViewBuilder private var words: some View {
        if let word = glance.round.word {
            if case .chance = glance.kind {
                VStack(spacing: -2) {
                    ShownLabel(word)
                        .font(Font.system(size: 16, weight: Font.Weight.semibold))
                        .tracking(-0.3)
                    tag
                }
                .offset(y: 0.5)
                .padding(.horizontal, 7)
            } else {
                VStack(spacing: -2) {
                    ShownLabel(word)
                        .font(Font.system(size: 12.5, weight: Font.Weight.semibold).width(Font.Width.condensed))
                    tag
                }
                .offset(y: 1.5)
                .padding(.horizontal, 7)
            }
        } else {
            VStack(spacing: 1) {
                LockLook.symbol(glance).image
                    .font(Font.system(size: 17, weight: Font.Weight.medium))
                if let under = glance.round.tag {
                    ShownLabel(under)
                        .font(Font.system(size: 11, weight: Font.Weight.semibold).width(isCondensed ? Font.Width.condensed : Font.Width.standard))
                }
            }
            .padding(.horizontal, 5)
        }
    }

    private var isCondensed: Bool {
        glance.kind == Glance.Kind.old || glance.kind == Glance.Kind.loading
    }

    @ViewBuilder private var tag: some View {
        if let day = glance.round.tag {
            ShownLabel(day)
                .font(Font.system(size: 11, weight: Font.Weight.semibold))
                .foregroundStyle(LockLook.quiet)
        }
    }
}

/// A closed ring: its rail, and over it the part that is filled, from the top.
private struct LockRing: View {
    let part: Double

    var body: some View {
        ZStack {
            Circle()
                .strokeBorder(LockLook.rail, lineWidth: LockLook.line)
            if part >= 1 {
                Circle()
                    .strokeBorder(Color.white, lineWidth: LockLook.line)
                    .widgetAccentable()
            } else {
                Circle()
                    .inset(by: LockLook.line / 2)
                    .trim(from: 0, to: part)
                    .stroke(Color.white, style: StrokeStyle(lineWidth: LockLook.line, lineCap: CGLineCap.round))
                    .rotationEffect(Angle.degrees(-90))
                    .widgetAccentable()
            }
        }
    }
}

/// The wide one. Each line is the first of its forms that fits, and the sign goes before a word is shortened.
private struct WideFace: View {
    let glance: Glance

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ViewThatFits(in: .horizontal) {
                ForEach(glance.lines.first.indices, id: \.self) { index in
                    HStack(spacing: 4) {
                        LockLook.symbol(glance).image
                            .font(Font.system(size: 14, weight: Font.Weight.semibold))
                        line(glance.lines.first[index])
                    }
                    line(glance.lines.first[index])
                }
                smallest(glance.lines.first)
            }
            .font(Font.system(size: 15, weight: Font.Weight.semibold))
            .widgetAccentable()
            lines(glance.lines.second)
            lines(glance.lines.third)
                .foregroundStyle(LockLook.quiet)
        }
        .font(Font.system(size: 14))
        .foregroundStyle(Color.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func lines(_ forms: [ShownText]) -> some View {
        ViewThatFits(in: .horizontal) {
            ForEach(forms.indices, id: \.self) { index in
                line(forms[index])
            }
            smallest(forms)
        }
    }

    private func line(_ words: ShownText) -> some View {
        ShownLabel(words)
            .lineLimit(1)
            .fixedSize()
    }

    /// Where no form fits, the shortest, drawn smaller.
    @ViewBuilder private func smallest(_ forms: [ShownText]) -> some View {
        if let words = forms.last {
            ShownLabel(words)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
    }
}
