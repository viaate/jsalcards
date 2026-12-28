// The lengths of the chance's details and of its Why page, in points, as approved draft 3 draws
// them (design/app/premium/d3t/myschool-chance-light.html "HC", why-chance-light.html "WHY",
// app.css "CSS", app.js "JS"), each beside its line. The chance's hero (its number, its line)
// keeps its lengths in Bands.swift; the views read both, and hold no length of their own.

public enum ChanceBands {
    // The badge. CSS:298-299 .pill { height: 26px; gap: 6px; padding: 0 10px 0 8px; border-radius: 7px } i { width: 15px }
    public static let badgeHeight: Double = 26
    public static let badgeGap: Double = 6
    public static let badgeLeading: Double = 8
    public static let badgeTrailing: Double = 10
    public static let badgeRadius: Double = 7
    public static let badgePie: Double = 15

    // The cold beside the number.
    /// HC:18 .right { padding-bottom: 1px }
    public static let coldBottom: Double = 1
    /// HC:21 .cap { margin-top: 2px }
    public static let coldCaptionGap: Double = 2
    /// The least room between the number and the cold beside it.
    public static let coldRoom: Double = 12
    /// Between the late start's line and the one that says whether the day is posted and how new the file is.
    public static let freshnessGap: Double = 4

    // The share button at the end of the page's top row.
    /// CSS:292 .btn-round { width: 36px; height: 36px }
    public static let shareSide: Double = 36
    /// H:17 .toprow { gap: 9px }
    public static let shareGap: Double = 9
    /// How far a tap reaches past the round on every side: 44 in all.
    public static let shareReach: Double = 4

    // The line with Why at its end, and the chart.
    /// HC:24 .status { margin-top: 12px }
    public static let statusGap: Double = 12
    /// HC:26 .why { gap: 5px }
    public static let whyGap: Double = 5
    /// How far a tap reaches over and under the Why link's own line: 44 high in all.
    public static let whyReach: Double = 12
    /// HC:28 .chart { margin-top: 12px }
    public static let chartGap: Double = 12
    /// HC:78 snowChart({ h: 30, x0: 5 }); the dot's middle sits at the chart's start.
    public static let chartHeight: Double = 30
    public static let chartStart: Double = 5
    /// JS:241 H = baseY + 8
    public static let chartFoot: Double = 8
    /// JS:235 gap: 3, minH: 3.5, radius: 2
    public static let barGap: Double = 3
    public static let barLeast: Double = 3.5
    public static let barRadius: Double = 2
    /// The widest bar: an hour of a short night is wider than the draft's half hour, so its bar
    /// stands in the middle of its hour.
    public static let barMost: Double = 27
    /// JS:249 x1 = x0 + 9, x2 = the end less 3, stroke-dasharray 2 3
    public static let baseFrom: Double = 14
    public static let baseTo: Double = 3
    public static let baseDash: [Double] = [2, 3]
    /// JS:261 stroke-dasharray 2.5 2.5, down to 4 under the foot
    public static let endDash: [Double] = [2.5, 2.5]
    public static let endFoot: Double = 4
    /// JS:262 r = 5, a ring of 2 round it
    public static let nowDot: Double = 10
    public static let nowRing: Double = 14
    public static let lineWidth: Double = 1
    /// The bus before the bus hour, and the room between them.
    public static let busSign: Double = 13
    public static let busSignGap: Double = 4
    /// HC:29 .ticks { margin-top: 1px }
    public static let tickGap: Double = 1

    // The rows. HC:36-37 .rows { margin-top: 14px } .drow { min-height: 56px; padding: 6px 0 }
    public static let rowsGap: Double = 14
    public static let rowHeight: Double = 56
    public static let rowPadding: Double = 6
    /// CSS:318-320 .drow { gap: 12px } .ic { width: 22px }, its line from 34 on
    public static let rowGap: Double = 12
    public static let rowIcon: Double = 22
    public static let rowLineStart: Double = 34
    public static let hairline: Double = 0.5
    /// The room kept between a row's words and its value.
    public static let rowRoom: Double = 8

    // The Why page's top, under the system's own bar.
    /// WHY:24 .alert { left: 16px; right: 16px }
    public static let pageSide: Double = 16
    /// From the bar's foot to the card, or to the panel on a day with no alert. WHY:15, :24: the
    /// draft's card starts 14 under its round button, which stands inside the system's bar.
    public static let barToCard: Double = 8
    /// The panel's color at the window's foot: over the home indicator's room.
    public static let footGround: Double = 70

    // The alert's card. WHY:24, :35-42
    public static let alertRadius: Double = 22
    public static let alertTop: Double = 14
    public static let alertSide: Double = 16
    public static let alertBottom: Double = 13
    public static let alertIcon: Double = 28
    public static let alertGap: Double = 10
    public static let alertLineGap: Double = 2
    public static let alertRuleTop: Double = 11
    public static let alertRuleBottom: Double = 10
    public static let alertRuleStart: Double = 38
    public static let alertPie: Double = 20
    /// From the card's bottom to the panel's top: 290 - 247. WHY:44
    public static let alertToPanel: Double = 43

    // The page's panel. WHY:45-51
    public static let pageTop: Double = 24
    public static let pageBottom: Double = 24
    public static let subGap: Double = 2
    public static let subLineGap: Double = 1
    public static let pageBadgeGap: Double = 14
    public static let sentenceGap: Double = 9

    // The timeline. WHY:54-72
    public static let timelineGap: Double = 10
    public static let railCentre: Double = 14
    public static let railWidth: Double = 2
    public static let railTop: Double = 20
    public static let railBottom: Double = 34
    public static let momentStart: Double = 40
    public static let momentHeight: Double = 52
    public static let nowHeight: Double = 36
    public static let callHeight: Double = 58
    public static let callGap: Double = 6
    public static let node: Double = 14
    public static let nodeLine: Double = 2.5
    /// CSS:306 .hl::after { left: -12px; right: -12px; border-radius: 16px }
    public static let callReach: Double = 12
    public static let callRadius: Double = 16

    // The sum: rows as the page's last one (WHY:67-71 .reason), the total's after a line of its own.
    public static let sumGap: Double = 8
    public static let partPadding: Double = 10
    public static let pieceGap: Double = 4
    /// The least height of a part's row, all of it a button where it opens.
    public static let partHeight: Double = 44
    /// From a row's title to the arrow that says it opens.
    public static let arrowGap: Double = 6
}
