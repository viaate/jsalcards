// The night in the next day's card (the Closed screen's renders; its lengths are SnowlightCore's
// State/ClosedBands.swift): a bar for each hour of new snow on a dashed line, taller and stronger in color
// the more falls in it, up to a dashed rule at 7 AM. Under it stand the hour the snow starts, the
// hour halfway and 7 AM. The bars are the ones of the chance's own page (ChanceChart.swift, NightBar), and no
// bar says an amount.
//
// The two hours before 7 AM are written only where they touch neither each other nor it, so at the largest
// text sizes fewer of them are left and none is cut.
//
// VoiceOver reads the night as one sentence, the site's own.

import SnowlightCore
import SwiftUI

struct CardNightChart: View {
    let night: ChanceDetails.CardNight

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            GeometryReader { room in
                plot(width: room.size.width)
            }
            .frame(height: CGFloat(ClosedBands.nightFoot + ClosedBands.nightEndFoot))
            hours
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(night.spoken.text)
    }

    private func plot(width: CGFloat) -> some View {
        let foot = CGFloat(ClosedBands.nightFoot)
        let half = CGFloat(ChanceBands.lineWidth) / 2
        let run = width - CGFloat(ClosedBands.nightEndGap)
        return ZStack(alignment: .topLeading) {
            Path { path in
                path.move(to: CGPoint(x: 0, y: foot))
                path.addLine(to: CGPoint(x: run, y: foot))
            }
            .stroke(Color.token(.ink).opacity(0.22), style: ChanceChart.dashed(ChanceBands.baseDash))
            ForEach(night.bars.indices, id: \.self) { index in
                bar(night.bars[index], run: run, foot: foot - half)
            }
            Path { path in
                path.move(to: CGPoint(x: width - half, y: 0))
                path.addLine(to: CGPoint(x: width - half, y: foot + CGFloat(ClosedBands.nightEndFoot)))
            }
            .stroke(Color.token(.ink).opacity(0.5), style: ChanceChart.dashed(ChanceBands.endDash))
        }
    }

    private func bar(_ bar: ChanceDetails.Bar, run: CGFloat, foot: CGFloat) -> some View {
        let radius = CGFloat(ClosedBands.nightBarRadius)
        let from = CGFloat(bar.from) * run
        let to = CGFloat(bar.to) * run
        let wide = max(radius, to - from - CGFloat(ClosedBands.nightBarGap))
        let tall = max(CGFloat(ClosedBands.nightBarLeast), CGFloat(ClosedBands.nightBarMost * bar.height))
        return NightBar(height: bar.height, radius: radius)
            .frame(width: wide, height: tall)
            .position(x: (from + to) / 2, y: foot - tall / 2)
    }

    private var hours: some View {
        let marks: [ChanceDetails.Mark] = [night.snow, night.middle].compactMap { mark in mark }
        return CardHours(places: marks.map { mark in CGFloat(mark.place) }) {
            night.end.text
                .fontWeight(.semibold)
                .typeStyle(.markName)
                .foregroundStyle(Color.token(.ink))
            ForEach(marks.indices, id: \.self) { index in
                ViewThatFits(in: Axis.Set.horizontal) {
                    ShownLabel(marks[index].label)
                        .typeStyle(.markName)
                        .foregroundStyle(Color.token(.ink3))
                    Color.clear
                        .frame(width: 0, height: 0)
                }
            }
        }
    }
}

/// Lays out the card's hours: the first at the end, and each of the others from its own place on, in the
/// room there is between the one before it and the first (none where that one reaches it), in which it
/// draws itself or nothing.
private struct CardHours: Layout {
    /// The others' places, rising, each 0 at the chart's start to 1 at its last hour's end.
    let places: [CGFloat]

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        var size = CGSize.zero
        for subview in subviews {
            let own = subview.sizeThatFits(ProposedViewSize.unspecified)
            size.width += own.width
            size.height = max(size.height, own.height)
        }
        return CGSize(width: proposal.width ?? size.width, height: size.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let last = subviews.first, subviews.count == places.count + 1 else {
            return
        }
        let gap = CGFloat(ChanceBands.rowRoom)
        let end = last.sizeThatFits(ProposedViewSize.unspecified)
        last.place(
            at: CGPoint(x: bounds.maxX - end.width, y: bounds.minY),
            anchor: UnitPoint.topLeading,
            proposal: ProposedViewSize(end)
        )
        var free: CGFloat = 0
        for (index, place) in places.enumerated() {
            let mark = subviews[index + 1]
            let own = mark.sizeThatFits(ProposedViewSize.unspecified)
            // Where the bar of its hour begins.
            let from = place * (bounds.width - CGFloat(ClosedBands.nightEndGap)) + CGFloat(ClosedBands.nightBarGap) / 2
            let room = from < free ? 0 : max(0, bounds.width - end.width - gap - from)
            mark.place(
                at: CGPoint(x: bounds.minX + from, y: bounds.minY),
                anchor: UnitPoint.topLeading,
                proposal: ProposedViewSize(width: room, height: bounds.height)
            )
            if own.width <= room {
                free = from + own.width + gap
            }
        }
    }
}
