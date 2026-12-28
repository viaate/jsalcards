// The lengths of what the Closed screen's renders add to approved draft 3's page, in points: the
// weather beside the big word, the night in the next day's card, the strip of days under the season
// card's counts, and the schools around. They are the ones of the drawing made for the app's own
// panel on Dec 25, 2026 (402 wide, a card's inside 330). A card's own padding, its key and its lines
// keep their lengths in Bands.swift; the views read both, and hold no length of their own.

public enum ClosedBands {
    // The weather, at the right of the big word: its sign and its value on one line, its title under it.
    public static let weatherLine: Double = 36
    public static let weatherSign: Double = 29
    public static let weatherSignGap: Double = 7
    public static let weatherTitleGap: Double = 2
    public static let weatherTitleLine: Double = 20
    /// The least room between the word and the weather; with less, the weather goes under the day.
    public static let weatherRoom: Double = 12
    /// The same at the end of a saved school's row (premium/d3t/map-light.html), its sign beside its value.
    public static let rowWeatherSign: Double = 20
    public static let rowWeatherSignGap: Double = 5

    // The night in the next day's card.
    public static let nightGap: Double = 12
    /// From the chart's top to the line the bars stand on.
    public static let nightFoot: Double = 38
    public static let nightBarMost: Double = 27
    public static let nightBarLeast: Double = 3
    public static let nightBarGap: Double = 3
    public static let nightBarRadius: Double = 2.4
    /// Kept free between the last hour and the line of the end.
    public static let nightEndGap: Double = 4
    /// How far the line of the end runs on under the bars' line.
    public static let nightEndFoot: Double = 4
    /// The hours' line box, under that.
    public static let nightHoursLine: Double = 16

    // The strip of days.
    public static let stripGap: Double = 6
    /// From the strip's top to the line all of its marks stand on.
    public static let stripFoot: Double = 34
    /// Kept free at both ends, so that no pin's head is cut.
    public static let stripSide: Double = 4.3
    public static let stripTick: Double = 2.1
    public static let stripTickHeight: Double = 13
    /// The most of a day's width a tick takes.
    public static let stripTickShare: Double = 0.6
    public static let stripPin: Double = 2.4
    public static let stripPinHeight: Double = 25
    /// A pin's head, across; its middle is `stripHeadUp` over the marks' line.
    public static let stripHead: Double = 8.6
    public static let stripHeadUp: Double = 28
    /// A delay's head is a ring: across the middle of its stroke, and the stroke.
    public static let stripRing: Double = 6.8
    public static let stripRingStroke: Double = 1.9
    public static let stripToday: Double = 2.8
    public static let stripTodayHeight: Double = 18
    /// The months' names under the marks, their line box, and the least room between two of them.
    public static let stripNameGap: Double = 4
    public static let stripNameLine: Double = 16
    public static let stripNameRoom: Double = 8
    /// How near the end a name can start: "Today" stands there.
    public static let stripNameClear: Double = 70

    // The schools around.
    public static let nearbyGap: Double = 10
    public static let nearbyLine: Double = 12
    public static let nearbyDot: Double = 8.2
    /// From one dot's middle to the next one's.
    public static let nearbyStep: Double = 12.2
    /// A delay's dot is a ring, as in the strip.
    public static let nearbyRing: Double = 6.6
    public static let nearbyRingStroke: Double = 1.9
    /// The most schools drawn a dot each: what a card's inside holds on one line.
    public static let nearbyMost: Int = 26
    /// The one bar for more, split by status.
    public static let nearbyBar: Double = 8
    public static let nearbyBarGap: Double = 2
}
