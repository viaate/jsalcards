// The live card in Messages as the snow hill: the hill the Home Screen's widget has (State/HillPlan.swift, HillInk.swift), with the
// school's name over it and its words in the snow, for a breadth, a height and a text size.
//
// The card is 240 points wide and 262 high at the usual text size. It is the small widget with one of its points to 1.4605
// of the card's, and it stands 22 points lower, where the name is. All of it grows with the breadth; the name and the lines
// grow with the text too, and the card gets higher by what they need. The accessibility sizes have what is one line in the snow in
// two.

/// Where everything on a card stands, in points of the screen.
public struct CardPlan: Sendable {
    /// The card at the standard text size.
    public static let usualWidth: Double = 240
    public static let usualHeight: Double = 262
    /// The broadest a card gets for a larger text, to its usual breadth.
    public static let broadest: Double = 1.35

    /// The hill, in the widget's own points, and points of the screen to one of those.
    public let hill: HillPlan
    public let unit: Double
    /// Where the sky has its lower color, as a part of the whole.
    public let skyEnd: Double
    public let height: Double
    /// Whether the lines in the snow stand in two rows.
    public let hasRows: Bool
    /// The words keep this far from the sides.
    public let side: Double
    /// The name: where it begins, the size of its type, the middle of one line of it, and the room of two.
    public let nameFrom: Double
    public let nameTo: Double
    public let nameSize: Double
    public let nameAt: Double
    public let nameRoom: Double
    /// The app's icon beside it, to its usual size, where the card draws that itself: smaller where all of the card is.
    public let iconShare: Double
    /// The big thing's baseline, and the number's and the word's largest sizes.
    public let bigAt: Double
    public let numberSize: Double
    public let wordSize: Double
    /// The day beside the number.
    public let daySize: Double
    /// The first line under it, and how far under it the second stands.
    public let lineSize: Double
    public let lineAt: Double
    public let lineStep: Double

    /// The height a card asks for. `grown` is how much larger than usual the phone's text is; `hasRows` for a picture that
    /// has two lines at every size.
    public static func height(width: Double, grown: Double, hasRows: Bool = false) -> Double {
        let plan = CardPlan(width: width, grown: grown, hasRows: hasRows)
        return plan.height
    }

    /// The breadth a card asks for.
    public static func width(grown: Double) -> Double {
        return usualWidth * min(max(grown, 1), broadest)
    }

    /// The same in a room this wide. A room with no breadth yet, or one no card can be read in, is no room: iOS may ask before it
    /// knows the chat's, and a card that asked for nothing would be a bubble with no words.
    public static func width(in room: Double, grown: Double) -> Double {
        let own = width(grown: grown)
        return room >= usualWidth / 2 ? min(own, room) : own
    }

    /// Whether a room is so low that the words of a card in it could not be read: it then has a few of them alone (`CardHill.few`).
    /// A room of no height is none yet, and no low one.
    public static func isLow(_ height: Double) -> Bool {
        return height >= 1 && height < 100
    }

    /// The card in a room it is given. A bubble that is too low for the text the phone has now takes the largest it has
    /// room for, and one that is too low for the card itself has all of it smaller; one that is higher has more sky.
    /// With no room at all, as in a first layout, it is the usual card.
    public init(width: Double, height: Double, grown: Double, hasRows: Bool = false) {
        guard width >= 1, height >= 1 else {
            self.init(width: CardPlan.usualWidth, grown: 1, hasRows: hasRows)
            return
        }
        let steps = Int(((max(grown, 1) - 1) / 0.05).rounded(.up))
        // A point to spare: Messages rounds the height it is given.
        let text = (0 ... max(steps, 0)).lazy.map { max(1, max(grown, 1) - 0.05 * Double($0)) }.first {
            CardPlan.height(width: width, grown: $0, hasRows: hasRows) <= height + 1
        }
        if let fits = text {
            let needs = CardPlan.height(width: width, grown: fits, hasRows: hasRows)
            self.init(width: width, grown: fits, hasRows: hasRows, unit: width / CardPlan.usualWidth, sky: max(0, height - needs))
        } else {
            let usual = CardPlan.height(width: CardPlan.usualWidth, grown: 1, hasRows: hasRows)
            self.init(width: width, grown: 1, hasRows: hasRows, unit: height / usual, sky: 0)
        }
    }

    private init(width: Double, grown: Double, hasRows: Bool) {
        self.init(width: width, grown: grown, hasRows: hasRows, unit: width / CardPlan.usualWidth, sky: 0)
    }

    private init(width: Double, grown: Double, hasRows: Bool, unit u: Double, sky: Double) {
        let rows = hasRows || grown > 1.5
        // The text's own growth; on a card narrower than usual all of it is that much smaller first.
        func text(_ most: Double) -> Double {
            return u < 1 ? u * min(grown, most) : max(u, min(grown, most))
        }
        nameSize = 12.3 * text(1.9)
        nameRoom = max(36 * u, 2.43 * nameSize + 6 * min(1, u))
        let top = nameRoom - 36 * u + sky
        lineSize = 17.5 * (rows ? text(1.7) : u)
        lineStep = rows ? 1.22 * lineSize : 0
        height = CardPlan.usualHeight * u + top + lineStep
        unit = CardPlan.zoom * u
        skyEnd = (170.8 * u + top) / height
        self.hasRows = rows
        side = 23.4 * u
        // Beside Messages' own icon, which is no larger on a larger card.
        iconShare = min(1, u)
        nameFrom = 42.7 * iconShare
        nameTo = width - 14 * u
        nameAt = min(18, 18 * u)
        bigAt = 214 * u + top
        numberSize = 73 * u
        wordSize = 59.9 * u
        daySize = 18.3 * u
        lineAt = bigAt + 25.6 * u + (lineSize - 17.5 * u)
        hill = HillPlan(card: width / unit, height: height / unit, down: (22 * u + top) / unit)
    }

    /// A posted closing: what the light runs to.
    public static let closing: Night.Light = .posted(.closed, isNew: true)

    /// Points of the card to one of the small widget's.
    private static let zoom: Double = 1.4605

    /// The school's name in the sky, a touch quieter than on the widget: it stands beside Messages' own icon.
    public static func name(_ light: Night.Light) -> TokenColor {
        switch light {
        case .chance:
            return TokenColor(0xBED6D0)
        case closing:
            return TokenColor(0xEBF6FF)
        case .posted, .plain, .pick, .out:
            return HillInk.of(light).name
        }
    }
}

extension HillPlan {
    /// The small widget's hill on a card this wide and high, in the widget's points, all of it lower by `down`.
    init(card width: Double, height: Double, down: Double) {
        let small = HillPlan(NightSize.small, width: width, side: 16)
        func lower(_ line: Line) -> Line {
            return Line(size: line.size, at: line.at + down, room: line.room)
        }
        self.height = height
        self.width = width
        middle = small.middle
        foot = small.foot + down
        scale = small.scale
        crest = small.crest + down
        drop = small.drop
        left = small.left
        right = small.right
        edge = small.edge
        isInSnow = true
        number = lower(small.number)
        word = lower(small.word)
        first = lower(small.first)
        second = nil
        only = lower(small.only)
        two = nil
        day = small.day
        name = nil
    }
}
