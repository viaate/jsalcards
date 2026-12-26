// The night hour by hour under the chance (HC:28-35, app.js `snowChart`): from now, a dot, to 7 AM
// on the chance's day, a dashed rule, along a dashed line; a bar for each hour of new snow, taller
// and stronger in color the more falls in it; and under it the time now, the hour the snow
// starts, where it fits, and 7 AM. Where the bars are and how tall is the model's (ChanceDetails.Night, 0 to 1);
// no bar says an amount, as in the draft.
//
// The draft's rule is "the bus hour"; no school's own bus time is known, so it is the 7 AM the site's own
// chart ends at, with a bus before it: the same hour for every school, as the Why page says. An hour of a short night is wider than the draft's half hours, so a bar has a
// widest size and stands in the middle of its hour.
//
// VoiceOver reads the chart as one element, in the site's own sentence.

import SnowlightCore
import SwiftUI

struct ChanceChart: View {
    let night: ChanceDetails.Night

    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.onGlass) private var onGlass

    var body: some View {
        VStack(alignment: .leading, spacing: CGFloat(ChanceBands.tickGap)) {
            GeometryReader { room in
                plot(width: room.size.width)
            }
            .frame(height: CGFloat(ChanceBands.chartHeight + ChanceBands.chartFoot))
            times
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(night.spoken.text)
    }

    private func plot(width: CGFloat) -> some View {
        let start = CGFloat(ChanceBands.chartStart)
        let height = CGFloat(ChanceBands.chartHeight)
        let end = width - CGFloat(ChanceBands.lineWidth) / 2
        return ZStack(alignment: .topLeading) {
            Path { path in
                path.move(to: CGPoint(x: CGFloat(ChanceBands.baseFrom), y: height))
                path.addLine(to: CGPoint(x: end - CGFloat(ChanceBands.baseTo), y: height))
            }
            .stroke(Color.token(.ink).opacity(0.22), style: ChanceChart.dashed(ChanceBands.baseDash))
            ForEach(night.bars.indices, id: \.self) { index in
                bar(night.bars[index], start: start, length: end - start, height: height)
            }
            Path { path in
                path.move(to: CGPoint(x: end, y: 0))
                path.addLine(to: CGPoint(x: end, y: height + CGFloat(ChanceBands.endFoot)))
            }
            .stroke(Color.token(.ink).opacity(0.5), style: ChanceChart.dashed(ChanceBands.endDash))
            Circle()
                .fill(Color.panelGround(onGlass: onGlass))
                .frame(width: CGFloat(ChanceBands.nowRing), height: CGFloat(ChanceBands.nowRing))
                .position(x: start, y: height)
            Circle()
                .fill(Color.token(.ink))
                .frame(width: CGFloat(ChanceBands.nowDot), height: CGFloat(ChanceBands.nowDot))
                .position(x: start, y: height)
        }
    }

    /// One hour's bar, in the middle of its hour.
    private func bar(_ bar: ChanceDetails.Bar, start: CGFloat, length: CGFloat, height: CGFloat) -> some View {
        let from = start + CGFloat(bar.from) * length
        let to = start + CGFloat(bar.to) * length
        let wide = max(CGFloat(ChanceBands.barRadius), min(CGFloat(ChanceBands.barMost), to - from - CGFloat(ChanceBands.barGap)))
        let tall = max(CGFloat(ChanceBands.barLeast), CGFloat(bar.height) * height)
        return NightBar(height: bar.height, radius: CGFloat(ChanceBands.barRadius))
            .frame(width: wide, height: tall)
            .position(x: (from + to) / 2, y: height - tall / 2)
    }

    static func dashed(_ dash: [Double]) -> StrokeStyle {
        StrokeStyle(lineWidth: CGFloat(ChanceBands.lineWidth), dash: dash.map { part in CGFloat(part) })
    }

    /// Now, where the snow starts, and 7 AM: the hour of the snow only where it fits between the
    /// other two, and never at the accessibility text sizes.
    @ViewBuilder private var times: some View {
        if let snow = night.snow, !textSize.isAccessibilitySize {
            ChartTimes(place: CGFloat(snow.place)) {
                time(night.now, Color.token(.ink))
                BusHourTime(time: night.end, style: TypeStyle.tick)
                ViewThatFits(in: Axis.Set.horizontal) {
                    time(snow.label, Color.token(.ink3))
                    Color.clear
                        .frame(width: 0, height: 0)
                }
            }
        } else {
            HStack(alignment: .top, spacing: CGFloat(ChanceBands.rowRoom)) {
                time(night.now, Color.token(.ink))
                Spacer(minLength: 0)
                BusHourTime(time: night.end, style: TypeStyle.tick)
            }
        }
    }

    private func time(_ said: ShownText, _ color: Color) -> some View {
        ShownLabel(said)
            .typeStyle(.tick)
            .foregroundStyle(color)
    }
}

/// 7 AM at a night's end with the bus before it, in ink.
struct BusHourTime: View {
    let time: ShownText
    let style: TypeStyle
    var weight: Font.Weight = Font.Weight.medium

    @ScaledMetric(relativeTo: .footnote) private var sign: CGFloat = CGFloat(ChanceBands.busSign)

    init(time: ShownText, style: TypeStyle, weight: Font.Weight = Font.Weight.medium) {
        self.time = time
        self.style = style
        self.weight = weight
    }

    var body: some View {
        HStack(alignment: .center, spacing: CGFloat(ChanceBands.busSignGap)) {
            SymbolName.bus.image
                .resizable()
                .scaledToFit()
                .frame(width: sign, height: sign)
            time.text
                .fontWeight(weight)
                .typeStyle(style)
        }
        .foregroundStyle(Color.token(.ink))
    }
}

/// An hour of new snow: the ramp's lowest color, and over it the chance's as strongly as the hour is
/// heavy (JS:257, a mix by height). It fills the room it is given.
struct NightBar: View {
    /// How heavy, over 0 to 1.
    let height: Double
    let radius: CGFloat

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: RoundedCornerStyle.circular)
        ZStack {
            shape.fill(Color.token(.chanceLo))
            shape.fill(Color.token(.chance).opacity(height))
        }
    }
}

/// Lays out the chart's times: the first at its start, the second at its end, and the third from
/// its own place on the chart, in the room there is between it and the second (none where the
/// first reaches it), in which it draws itself or nothing.
private struct ChartTimes: Layout {
    /// The third's place, 0 at the chart's start to 1 at its end.
    let place: CGFloat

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
        guard subviews.count == 3 else {
            return
        }
        let gap = CGFloat(ChanceBands.rowRoom)
        let start = CGFloat(ChanceBands.chartStart)
        let first = subviews[0].sizeThatFits(ProposedViewSize.unspecified)
        let last = subviews[1].sizeThatFits(ProposedViewSize.unspecified)
        let from = start + place * (bounds.width - start)
        let room = from < first.width + gap ? 0 : max(0, bounds.width - last.width - gap - from)
        subviews[0].place(
            at: CGPoint(x: bounds.minX, y: bounds.minY),
            anchor: UnitPoint.topLeading,
            proposal: ProposedViewSize(first)
        )
        subviews[1].place(
            at: CGPoint(x: bounds.maxX - last.width, y: bounds.minY),
            anchor: UnitPoint.topLeading,
            proposal: ProposedViewSize(last)
        )
        subviews[2].place(
            at: CGPoint(x: bounds.minX + from, y: bounds.minY),
            anchor: UnitPoint.topLeading,
            proposal: ProposedViewSize(width: room, height: bounds.height)
        )
    }
}
