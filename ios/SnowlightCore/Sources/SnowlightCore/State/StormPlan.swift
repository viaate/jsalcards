// The measures of the storm card (Screens/StormFace.swift), in points: the snow hill on the Lock Screen, where iOS gives it the
// width and at most 160 points of height, and the snowflake by itself in the Dynamic Island.

public enum StormPlan {
    public static let height: Double = 158
    public static let side: Double = 16
    /// The words in the sky end this far before the snowflake's side of the card.
    public static let flakeRoom: Double = 152
    /// Where the four stops begin, in the snow.
    public static let stops: Double = 122
    /// How much larger than usual its lines may be; the card itself can grow no higher.
    public static func grown(_ setting: Double) -> Double {
        return min(max(setting, 1), 1.2)
    }
}

extension HillPlan {
    /// The storm card's hill, this wide: the snowflake at the right, the snow low enough for the words beside it.
    public init(storm width: Double) {
        self.init(flake: 0.15, middle: width - 78, foot: 104, width: width, height: StormPlan.height, crest: 109, drop: 12, left: width - 78, right: 78, edge: 4.4)
    }

    /// The snowflake alone, this high, with its foot at the bottom.
    public init(mark height: Double) {
        let scale = height / (HillPlan.tall + 12)
        let width = 820 * scale
        self.init(flake: scale, middle: width / 2, foot: height, width: width, height: height, crest: height, drop: 0, left: width, right: width, edge: max(2.4, 32 * scale))
    }

    /// One whose words are laid out by themselves.
    private init(flake: Double, middle: Double, foot: Double, width: Double, height: Double, crest: Double, drop: Double, left: Double, right: Double, edge: Double) {
        let none = Line(size: 0, at: 0, room: 0)
        self.height = height
        self.width = width
        self.middle = middle
        self.foot = foot
        scale = flake
        self.crest = crest
        self.drop = drop
        self.left = left
        self.right = right
        self.edge = edge
        isInSnow = false
        number = none
        word = none
        first = none
        second = nil
        only = none
        two = nil
        day = 0
        name = nil
    }
}
