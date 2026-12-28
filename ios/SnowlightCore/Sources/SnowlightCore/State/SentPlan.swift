// The picture that goes with a live update, for a phone without the app: the snow hill as the Home Screen's medium widget has
// it (State/HillPlan.swift), the big word in the sky beside the snowflake, and nothing in the snow but one button.
//
// Messages draws a sent picture 280 points wide and lets a whole bubble be 293 high, words and all (measured in the simulator's
// Messages, iOS 26.5 and 27.2, at the standard text size). What is over is cut off above and below, as much at each end: so a
// picture higher than what the words leave of that loses its top and its foot. This one is 200 high, which is there whole over
// four lines of words. A larger text on the phone that got it takes more: all that is read keeps far enough from both edges for that.
//
// Messages lays the app's own icon on the top left corner, 32 by 24 points at 6 and 6; the school's name begins beside it.

public struct SentPlan: Sendable {
    public let width: Double = 280
    public let height: Double = 200

    public let hill: HillPlan = HillPlan(sent: 280, height: 200)
    /// Where the sky has its lower color, as a part of the whole: a little under the hill's top, so that the lines in it stand on
    /// the darker part.
    public let skyEnd: Double = 0.85

    /// The app's own icon, where whoever shows the picture lays none on it: smaller than Messages' and inside it.
    public let icon: Box = Box(x: 9, y: 9.5, width: 26, height: 20)
    /// The name: where it begins and ends, its size, the middle of its first line and how far under that the second one stands.
    public let nameFrom: Double = 43
    public let nameTo: Double = 266
    public let nameSize: Double = 12.6
    public let nameAt: Double = 18
    public let nameStep: Double = 15

    /// Where the words in the sky begin, and how wide they may be: to the snowflake.
    public let side: Double = 17
    public let room: Double = 130
    /// The day over the big thing, and the lines under it.
    public let lineSize: Double = 12.6
    public let dayAt: Double = 52
    public let linesAt: [Double] = [102.5, 118.5]
    /// The big thing: its baseline, and the number's and the word's largest sizes.
    public let bigAt: Double = 84.5
    public let numberSize: Double = 41
    public let wordSize: Double = 37.5

    /// The button in the snow, and the size of its words.
    public let button: Box = Box(x: 14, y: 148, width: 252, height: 37)
    public let buttonSize: Double = 16.5

    public init() {}

    public struct Box: Sendable {
        public let x: Double
        public let y: Double
        public let width: Double
        public let height: Double
    }

    /// What the button is filled with: the sky's own color, the darker one of a closing's, so that white can be read on it.
    public static func button(_ light: Night.Light) -> TokenColor {
        let sky = HillInk.of(light).sky
        return light == CardPlan.closing ? sky[0] : sky[1]
    }
}

extension HillPlan {
    /// The medium widget's hill on the picture that is sent: the snowflake at the right, all of it over the button.
    init(sent width: Double, height: Double) {
        let medium = HillPlan(NightSize.medium, width: width, side: 17)
        self.height = height
        self.width = width
        middle = 210
        foot = 128
        scale = 0.15
        crest = 134
        drop = 8
        left = 210
        right = 70
        edge = medium.edge * 0.15 / medium.scale
        isInSnow = false
        number = medium.number
        word = medium.word
        first = medium.first
        second = nil
        only = medium.only
        two = nil
        day = 0
        name = medium.name
    }
}
