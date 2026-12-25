// The day row of My School's panel: the day leading, and the clock and Posted trailing on its
// baseline (approved draft 3: myschool-closed-light.html:27-30), as the big status draws it and,
// under another day's line, sheet D's D4d (MySchool/StatusBlock.swift says how, and what it does
// at the largest text sizes, LEAD-RULINGS R24 X1 and X3).

import SnowlightCore
import SwiftUI

struct DayRow: View {
    let day: ShownText
    /// "Posted 5:42 AM", or nil where the row has no time.
    let posted: ShownText?
    /// The clock's side: 14 at the standard size (H:30), growing with Posted's text (R24 X3).
    @ScaledMetric private var clockSide: CGFloat

    init(day: ShownText, posted: ShownText?) {
        self.day = day
        self.posted = posted
        _clockSide = ScaledMetric(wrappedValue: CGFloat(Bands.length(Band.clock)), relativeTo: TypeStyle.panelLine.growsWith)
    }

    var body: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                dayLabel
                Spacer(minLength: 0)
                if let time = posted {
                    postedPair(time)
                        .alignmentGuide(.firstTextBaseline) { pair in
                            // Half the clock: 7 at the standard size (M1 2.6).
                            pair[VerticalAlignment.center]
                                + CGFloat(Bands.length(Band.postedBaseline)) * clockSide / CGFloat(Bands.length(Band.clock))
                        }
                }
            }
            VStack(alignment: .leading, spacing: 0) {
                dayLabel
                    .fixedSize(horizontal: false, vertical: true)
                if let time = posted {
                    postedPair(time)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    /// The day, in its own type style.
    private var dayLabel: some View {
        ShownLabel(day)
            .typeStyle(.day)
            .foregroundStyle(Color.token(.ink))
    }

    /// The clock and Posted, centred on each other, 5 apart (H:29-30).
    private func postedPair(_ time: ShownText) -> some View {
        HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.postedGap))) {
            GlyphName.clock.decorative
                .resizable()
                .frame(width: clockSide, height: clockSide)
                .accessibilityHidden(true)
            ShownLabel(time)
                .typeStyle(.panelLine)
        }
        .foregroundStyle(Color.token(.ink2))
    }
}
