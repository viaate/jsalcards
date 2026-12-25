// The strip of days in the season card, as the Closed screen's renders draw it: a short tick for each
// weekday, a tall pin with a head for each day the season file counts for the school, in its status's
// color, and today's own mark at the end, in the color of what is posted for it. Under them stand the
// months' names and "Today". Where each stands is the model's (SnowlightCore's Screens/SeasonStrip.swift, 0
// to 1), and the lengths are ClosedBands'.
//
// A late start's or an early dismissal's head is a ring, as its light on the map and its shape in the cards
// are. The strip has no month's name where two would touch, or where one would reach "Today".
//
// VoiceOver does not read it: the line above it says the same days in words.

import SnowlightCore
import SwiftUI

struct SeasonStripView: View {
    let strip: SeasonStrip

    /// How wide a month's name is at the text size, with its letters at 13 points: "Nov", the widest, is
    /// under 26.
    @ScaledMetric(relativeTo: .footnote) private var nameWidth: CGFloat = 26
    /// The room "Today" keeps free at the text size.
    @ScaledMetric(relativeTo: .footnote) private var clear = CGFloat(ClosedBands.stripNameClear)
    /// The names' line box.
    @ScaledMetric(relativeTo: .footnote) private var line = CGFloat(ClosedBands.stripNameLine)

    var body: some View {
        GeometryReader { room in
            let run = max(0, room.size.width - 2 * CGFloat(ClosedBands.stripSide))
            ZStack(alignment: .topLeading) {
                marks(run: run)
                names(run: run)
                    .padding(.top, CGFloat(ClosedBands.stripFoot + ClosedBands.stripNameGap))
            }
        }
        .frame(height: CGFloat(ClosedBands.stripFoot + ClosedBands.stripNameGap) + line)
        .accessibilityHidden(true)
    }

    /// The middle of a mark at a place of the strip.
    private func middle(_ place: Double, _ run: CGFloat) -> CGFloat {
        CGFloat(ClosedBands.stripSide) + CGFloat(place) * run
    }

    // The marks -------------------------------------------------------------------------------

    private func marks(run: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            Path { path in
                let wide = CGFloat(strip.tick(in: Double(run)))
                for place in strip.ticks {
                    path.addPath(SeasonStripView.standing(at: middle(place, run), wide: wide, tall: ClosedBands.stripTickHeight))
                }
            }
            .fill(SeasonStripView.quiet)
            ForEach(strip.pins.indices, id: \.self) { index in
                pin(strip.pins[index].status, at: middle(strip.pins[index].place, run))
            }
            SeasonStripView.standing(at: middle(1, run), wide: CGFloat(ClosedBands.stripToday), tall: ClosedBands.stripTodayHeight)
                .fill(Color.token(strip.today?.markToken ?? Token.ink4))
        }
    }

    private func pin(_ status: StatusKey, at x: CGFloat) -> some View {
        let color = Color.token(status.markToken)
        let y = CGFloat(ClosedBands.stripFoot - ClosedBands.stripHeadUp)
        let isRing = status == .delayed || status == .earlyDismissal
        let ring = CGFloat(ClosedBands.stripRing)
        // A ring's stem ends at the ring, whose middle is empty.
        let tall = isRing
            ? min(ClosedBands.stripPinHeight, ClosedBands.stripHeadUp - ClosedBands.stripRing / 2)
            : ClosedBands.stripPinHeight
        return ZStack(alignment: .topLeading) {
            SeasonStripView.standing(at: x, wide: CGFloat(ClosedBands.stripPin), tall: tall)
                .fill(color)
            if isRing {
                Circle()
                    .stroke(color, lineWidth: CGFloat(ClosedBands.stripRingStroke))
                    .frame(width: ring, height: ring)
                    .position(x: x, y: y)
            } else {
                Circle()
                    .fill(color)
                    .frame(width: CGFloat(ClosedBands.stripHead), height: CGFloat(ClosedBands.stripHead))
                    .position(x: x, y: y)
            }
        }
    }

    /// A mark on the strip's foot, round at its ends.
    private static func standing(at x: CGFloat, wide: CGFloat, tall: Double) -> Path {
        let high = CGFloat(tall)
        let box = CGRect(x: x - wide / 2, y: CGFloat(ClosedBands.stripFoot) - high, width: wide, height: high)
        return Path(roundedRect: box, cornerRadius: wide / 2, style: RoundedCornerStyle.circular)
    }

    /// The ticks' color: the renders' own, which is the ring's in the light look and the tick's in the dark.
    private static let quiet = Color.following(light: Tokens.pair(.ring).light, dark: Tokens.pair(.tick).dark)

    // The names -------------------------------------------------------------------------------

    private func names(run: CGFloat) -> some View {
        let shown = strip.months(
            in: Double(run),
            apart: Double(nameWidth) + ClosedBands.stripNameRoom,
            clear: Double(clear)
        )
        return ZStack(alignment: .topLeading) {
            ForEach(shown.indices, id: \.self) { index in
                ShownLabel(shown[index].name)
                    .typeStyle(.markName)
                    .foregroundStyle(Color.token(.ink3))
                    .fixedSize()
                    .padding(.leading, middle(shown[index].place, run) - CGFloat(ClosedBands.stripTick) / 2)
            }
            strip.end.text
                .fontWeight(.semibold)
                .typeStyle(.markName)
                .foregroundStyle(Color.token(.ink))
                .fixedSize()
                .frame(maxWidth: .infinity, alignment: .trailing)
        }
    }
}
