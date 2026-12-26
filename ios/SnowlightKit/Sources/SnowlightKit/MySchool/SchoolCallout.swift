// The callout over the school's marker: the school's name and its status chip, in a capsule
// of the system's own glass (approved draft 3: d3t/app.css:240-245, app.js:170-186; RD-13,
// as the lead ruled: the system's Liquid Glass, not the draft's imitation of it).
//
// The capsule is 38 high and rounded 19, its two words 8 apart, with 14 before the name
// (the draft's own form with no crest, JS:178; with a picture a person added in Settings, that 26 high, 7 in and 8 before
// the name), 1 after it (CSS:243) and 5 after the chip
// (CSS:240). The name is drawn in `mapInk` (CSS:175). The chip is 26 high, rounded 13, 10
// in from each side, its word in `closedOn` on `closedChip` (CSS:244-245). Neither word
// wraps (`white-space: nowrap`). A delay, remote learning and an early dismissal have the same chip
// with the word in the status's ink on its tint (lead R39: Shadows.statusChip).
//
// Where the chance leads (route step 6, sheet D's D1: draft 3's `chip: 'chance'`, JS:174),
// the chip is the chance's: "62%" (the site's `format.chance`) after a 14 point pie of the
// chance, 5 apart (CSS:244, :248), 7 in on the leading side and 10 on the trailing (CSS:246),
// on the chance's tint with a 1.2 point ring inside its edge, its word in `chanceInk` by day
// and the CSS's own lighter teal at night (CSS:246-247). The pie is a soft disc of the
// chance's color with a solid sector over it from 12 o'clock, clockwise, as far round as the
// chance (JS:49-55, `pie`).
//
// Where nothing lights the school (route step 9, sheet D's D3), there is no chip, and the name
// ends 14 from the capsule's end (JS:177).
//
// VoiceOver reads it as one element: the name, then what the chip says of the day, "Closed today" or
// "62% chance of no school Tuesday" (`Callout.said`), for the chip's color and pie are not read. It is
// not a button in M1.
//
// At the largest text sizes, which the draft does not draw (lead ruling R24 X2): its text
// stops growing at the largest size that is not an accessibility size (xxxLarge), the cap
// the system puts on its own map and bar controls (the whole name is in the panel below, at
// full size); the capsule's 38 is its least height, so it grows with its text up to that
// cap; and when the callout is wider than the room it is kept in, the name stays one line
// and ends in an ellipsis, so the chip is always whole and on screen. VoiceOver still reads
// the whole name and what the chip says. At the standard size nothing of this shows: the
// callout is drawn at its own width, in the draft's own form.
//
// Its place (JS:181-185): centred over the dot, its bottom 30 above the dot, and kept
// inside the map's area, 16 from its edges (SnowlightCore's PanelPlace: calloutFrom and
// calloutTo), which needs its width: CalloutPlacement below measures it and places it.

import SnowlightCore
import SwiftUI

struct SchoolCallout: View {
    let callout: MySchoolModel.Callout

    @ObservedObject private var pictures = SchoolPictures.shared

    /// The side of a person's own picture of the school in the capsule, whose round end its corners keep clear of.
    static let picture: CGFloat = 26

    init(callout: MySchoolModel.Callout) {
        self.callout = callout
    }

    private var hasPicture: Bool {
        callout.school.flatMap { school in pictures.picture(of: school) } != nil
    }

    var body: some View {
        // At its own width the first form is drawn, the draft's: neither word wraps
        // (`white-space: nowrap`). Only when the callout is given less than its own width
        // (CalloutPlacement, at the largest text sizes) is the second drawn, whose name ends
        // in an ellipsis and which takes exactly the width it is given (R24 X2).
        ViewThatFits(in: Axis.Set.horizontal) {
            capsule(narrowed: false)
            capsule(narrowed: true)
        }
        .accessibilityElement(children: .combine)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }

    /// The chip: the status's, or the chance's with its pie.
    @ViewBuilder private var chip: some View {
        let radius = CGFloat(Bands.length(Band.chipRadius))
        switch callout.form {
        case .status(let status):
            let light = Shadows.statusChip(status, in: ResolvedAppearance.light)
            let dark = Shadows.statusChip(status, in: ResolvedAppearance.dark)
            if let word = callout.chip {
                ShownLabel(word)
                    .typeStyle(.chip)
                    .foregroundStyle(Color.following(light: light.word, dark: dark.word))
                    .lineLimit(1)
                    .fixedSize()
                    .accessibilityLabel((callout.said ?? word).text)
                    .padding(.horizontal, CGFloat(Bands.length(Band.chipPadding)))
                    .frame(height: CGFloat(Bands.length(Band.chipHeight)))
                    .background {
                        RoundedRectangle(cornerRadius: radius, style: RoundedCornerStyle.circular)
                            .fill(Color.following(light: light.ground, dark: dark.ground))
                    }
            }
        case .chance(let fraction):
            let light = Shadows.chanceChip(in: ResolvedAppearance.light)
            let dark = Shadows.chanceChip(in: ResolvedAppearance.dark)
            HStack(spacing: CGFloat(Bands.length(Band.chipPieGap))) {
                ChancePie(fraction: fraction)
                    .frame(width: CGFloat(Bands.length(Band.chipPie)), height: CGFloat(Bands.length(Band.chipPie)))
                if let word = callout.chip {
                    ShownLabel(word)
                        .typeStyle(.chip)
                        .foregroundStyle(Color.following(light: light.word, dark: dark.word))
                        .lineLimit(1)
                        .fixedSize()
                        .accessibilityLabel((callout.said ?? word).text)
                }
            }
            .padding(.leading, CGFloat(Bands.length(Band.chipChanceLeading)))
            .padding(.trailing, CGFloat(Bands.length(Band.chipPadding)))
            .frame(height: CGFloat(Bands.length(Band.chipHeight)))
            .background {
                RoundedRectangle(cornerRadius: radius, style: RoundedCornerStyle.circular)
                    .fill(Color.following(light: light.ground, dark: dark.ground))
                RoundedRectangle(cornerRadius: radius, style: RoundedCornerStyle.circular)
                    .strokeBorder(Color.following(light: light.ring, dark: dark.ring), lineWidth: CGFloat(Bands.length(Band.chipRing)))
            }
        case .unlit:
            EmptyView()
        }
    }

    /// The name and the chip in the capsule of glass.
    private func capsule(narrowed: Bool) -> some View {
        HStack(spacing: 0) {
            SchoolPicture(school: callout.school, size: SchoolCallout.picture, gap: 8)
            words(narrowed: narrowed)
        }
        .padding(.leading, hasPicture ? 7 : CGFloat(Bands.length(Band.calloutLeading)))
        .padding(.trailing, CGFloat(Bands.length(callout.chip == nil ? Band.calloutTrailingNoChip : Band.calloutTrailing)))
        .frame(minHeight: CGFloat(Bands.length(Band.calloutHeight)))
        .glassEffect(
            Glass.regular,
            in: RoundedRectangle(cornerRadius: CGFloat(Bands.length(Band.calloutRadius)), style: RoundedCornerStyle.circular)
        )
    }

    private func words(narrowed: Bool) -> some View {
        HStack(spacing: CGFloat(Bands.length(Band.calloutGap))) {
            if narrowed {
                ShownLabel(callout.name)
                    .typeStyle(.calloutName)
                    .foregroundStyle(Color.token(.mapInk))
                    .lineLimit(1)
                    .truncationMode(Text.TruncationMode.tail)
                    .padding(.trailing, CGFloat(Bands.length(Band.calloutNameTrailing)))
                    .frame(maxWidth: CGFloat.infinity, alignment: Alignment.leading)
            } else {
                ShownLabel(callout.name)
                    .typeStyle(.calloutName)
                    .foregroundStyle(Color.token(.mapInk))
                    .lineLimit(1)
                    .fixedSize()
                    .padding(.trailing, CGFloat(Bands.length(Band.calloutNameTrailing)))
            }
            chip
        }
    }
}

/// The chance's pie (JS:49-55): a disc of the chance's color at 0.3, the box less 0.4 all
/// round, and over it a solid sector of the same color from 12 o'clock, clockwise, as far round
/// as the chance. A drawing only, hidden from VoiceOver: the chip's word says the chance.
struct ChancePie: View {
    let fraction: Double

    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let look = colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light
        let pie = Shadows.chancePie(in: look)
        let share = min(1, max(0, fraction))
        GeometryReader { box in
            let inset = CGFloat(Bands.length(Band.chipPieInset))
            let radius = min(box.size.width, box.size.height) / 2 - inset
            let centre = CGPoint(x: box.size.width / 2, y: box.size.height / 2)
            ZStack {
                Circle()
                    .fill(Color.fixed(pie.disc))
                    .frame(width: 2 * radius, height: 2 * radius)
                    .position(centre)
                Path { path in
                    path.move(to: centre)
                    path.addArc(
                        center: centre,
                        radius: radius,
                        startAngle: Angle.radians(-Double.pi / 2),
                        endAngle: Angle.radians(-Double.pi / 2 + 2 * Double.pi * share),
                        clockwise: false
                    )
                    path.closeSubpath()
                }
                .fill(Color.fixed(pie.sector))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Places one view, the callout, at its own size: centred on `centreX`, its bottom at
/// `bottomY`, and moved in so that it stays between `from` and `to` (all from the leading
/// and top edges of the room it is given), as the draft's script places it (JS:181-185).
/// When its own width is more than `to - from` (the largest text sizes, R24 X2), it is
/// given exactly that width and placed at `from`. It takes the whole room it is offered and
/// draws nothing of its own.
struct CalloutPlacement: Layout {
    let centreX: CGFloat
    let bottomY: CGFloat
    let from: CGFloat
    let to: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions()
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for subview in subviews {
            var size = subview.sizeThatFits(ProposedViewSize.unspecified)
            if size.width > to - from {
                size = subview.sizeThatFits(ProposedViewSize(width: to - from, height: nil))
            }
            let left = max(from, min(to - size.width, centreX - size.width / 2))
            subview.place(
                at: CGPoint(x: bounds.minX + left, y: bounds.minY + bottomY - size.height),
                anchor: UnitPoint.topLeading,
                proposal: ProposedViewSize(size)
            )
        }
    }
}
