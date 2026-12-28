// Where the Pick screen's sheet rests over the map's ground, from the room the window gives
// (README rule 10), as approved draft 3 draws it: its top 302 points down a window 874 high
// (onboarding-pick-light.html `.sheet`), and on the closed iPhone Duo 200 down one 678 high
// (duo/html/closed-pick-light.html). While a name is typed the keyboard takes the lower part of
// the window, so the sheet rises to the top of the safe area and the results have the room
// between the field and the keyboard; the drawing shows no keyboard.

/// The Pick screen's sheet, from its window's top edge.
public enum PickPlace {
    /// The sheet's height below its top, as drawn: 874 - 302.
    static let sheetHeight = 572.0
    /// The same on the closed iPhone Duo: 678 - 200.
    static let sheetHeightOutside = 478.0
    /// What the wordmark needs above the sheet at least: its 30 points, 6 above and 14 below.
    static let wordmarkRoom = 50.0
    /// The gap above the sheet while a name is typed.
    public static let typingGap: Double = 6.0

    /// The sheet's top for a window `windowHeight` high whose safe area starts `topInset` down.
    public static func rest(windowHeight: Double, topInset: Double, outside: Bool, typing: Bool) -> Double {
        if typing {
            return topInset + typingGap
        }
        let height = outside ? sheetHeightOutside : sheetHeight
        return max(topInset + wordmarkRoom, windowHeight - height)
    }
}
