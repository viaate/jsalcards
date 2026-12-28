// The picture that goes with a live update, for a phone without the app: the snow hill as the Home Screen's medium widget has
// it (State/HillPlan.swift), the big word in the sky beside the snowflake, and nothing in the snow but one button.
//
// Messages draws a sent picture 280 points wide and lets a whole bubble be 293 high, words and all (measured in the simulator's
// Messages, iOS 26.5 and 27.2). What is over is cut off above and below, as much at each end: so a picture higher than what the
// words leave of that loses its top and its foot. Four lines of words leave 204 at the standard text size, 176 two sizes larger and
// some 160 at the largest of the usual ones. This one is 184 high, and all that is read in it keeps 12 from both edges.
// Of the accessibility sizes the words alone nearly fill a bubble, and any picture is a strip over them.
//
// Messages lays the app's own icon on the top left corner, 32 by 24 points at 6 and 6; the school's name begins beside it.

public struct SentPlan: Sendable {
    public let width: Double = 280
    public let height: Double = 184

    public let hill: HillPlan = HillPlan(sent: 280, height: 184)
    /// Where the sky has its lower color, as a part of the whole: a little under the hill's top, so that the lines in it stand on
    /// the darker part.
    public let skyEnd: Double = 0.85

    /// The app's own icon, where whoever shows the picture lays none on it: smaller than Messages' and inside it.
    public let icon: Box = Box(x: 10.5, y: 11.5, width: 23, height: 17)
    /// The name: where it begins and ends, its size, the middle of it, and how far apart the two lines of a long one are.
    public let nameFrom: Double = 43
    public let nameTo: Double = 266
    public let nameSize: Double = 12.6
    public let nameAt: Double = 19
    public let nameStep: Double = 15

    /// Where the words in the sky begin, and how wide they may be: to the snowflake.
    public let side: Double = 17
    public let room: Double = 130
    /// The day over the big thing, and the lines under it; one alone stands lower, clear of the letters that hang down in a word.
    public let lineSize: Double = 12.6
    public let dayAt: Double = 50.5
    public let linesAt: [Double] = [99, 114]
    public let lineAloneAt: Double = 102.5
    /// The big thing: its baseline, and the number's and the word's largest sizes.
    public let bigAt: Double = 83
    public let numberSize: Double = 38
    public let wordSize: Double = 36

    /// The button in the snow, and the size of its words.
    public let button: Box = Box(x: 14, y: 133, width: 252, height: 34)
    public let buttonSize: Double = 16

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
        foot = 115
        scale = 0.14
        crest = 121
        drop = 8
        left = 210
        right = 70
        edge = medium.edge * 0.14 / medium.scale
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
