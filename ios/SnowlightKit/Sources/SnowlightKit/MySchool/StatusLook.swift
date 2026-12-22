// The colors of each status on My School's panel, by the draft's own tokens (approved draft 3:
// d3t/app.css:30-40 light, :84-94 dark; :279-282, `.c-closed` and the rest).
//
// The big word of a closing has a tint of its own (`closedHero`, CSS:32). The draft gives the
// other three none, so sheet D's D2 draws their word in the status's text token, as it draws
// their fact line (d2-delayed-light.html:72-78; the owner approved it, LEAD-RULINGS R28).

import SnowlightCore

extension StatusKey {
    /// The big word's color.
    var wordToken: Token {
        switch self {
        case .closed:
            return Token.closedHero
        case .delayed, .remote, .earlyDismissal:
            return inkToken
        }
    }

    /// The color of the status's other text on the panel: its fact line.
    var inkToken: Token {
        switch self {
        case .closed:
            return Token.closedInk
        case .delayed:
            return Token.delayedInk
        case .remote:
            return Token.remoteInk
        case .earlyDismissal:
            return Token.earlyInk
        }
    }
}
