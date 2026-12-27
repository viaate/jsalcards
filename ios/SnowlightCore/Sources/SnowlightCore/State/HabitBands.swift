// The lengths of "How cooked are you", in points: the site's own block (web/src/ui/HabitCard.svelte), whose hill grows with its
// width (State/HabitLook.swift). The kit's MySchool/HabitCard.swift reads them and holds none of its own.

public enum HabitBands {
    /// Over the block, and its corner.
    public static let gap: Double = 20
    public static let corner: Double = 24
    /// The night's margins, at the block's top and sides, and from the phrase to the counts.
    public static let skyTop: Double = 20
    public static let skySide: Double = 18
    public static let proofGap: Double = 10
    /// The two ends of the scale: from the hill, from the sides of the snow, and to the button.
    public static let endsTop: Double = 3
    public static let endsSide: Double = 20
    public static let endsFoot: Double = 14
    /// The button, and the two it turns into: around them, their height and the room between them.
    public static let snowSide: Double = 16
    public static let snowFoot: Double = 16
    public static let button: Double = 46
    public static let buttonGap: Double = 8
    public static let buttonSide: Double = 12
    /// The column under which a phrase of two lines is set smaller, so that it keeps to two.
    public static let narrow: Double = 345
}
