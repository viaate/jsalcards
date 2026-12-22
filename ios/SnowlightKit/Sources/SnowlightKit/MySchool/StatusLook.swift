// How each status looks on My School's panel: its colors and its shape, by the draft's own tokens (approved draft 3:
// d3t/app.css:30-40 light, :84-94 dark; :279-282, `.c-closed` and the rest).
//
// The big word of a closing has a tint of its own (`closedHero`, CSS:32). The draft gives the
// other three none, so sheet D's D2 draws their word in the status's text token, as it draws
// their fact line (d2-delayed-light.html:72-78; the owner approved it, LEAD-RULINGS R28).
//
// The shapes are the draft's own, the map legend's (d3t/app.js:101-105, `sClosed` and the rest),
// each drawn in a 12 point box: a disc for a closing, a ring for a delay, a diamond for remote
// learning, and a ring with its trailing half filled for an early dismissal. They mark the other
// days' cards and lines (sheet D's D4), in the status's own color.

import SnowlightCore
import SwiftUI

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

    /// The color of the status's shape: its dots, bars and arcs (CSS:30, :35, :37, :39).
    var markToken: Token {
        switch self {
        case .closed:
            return Token.closed
        case .delayed:
            return Token.delayed
        case .remote:
            return Token.remote
        case .earlyDismissal:
            return Token.early
        }
    }

    /// The color of the status's other text on the panel: its fact line, and its line where it
    /// is another day's.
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

/// A status's shape, in a box of the side given. A drawing only, hidden from VoiceOver: the words
/// beside it say the status.
struct StatusShape: View {
    let status: StatusKey
    let side: CGFloat

    var body: some View {
        let unit = side / CGFloat(Bands.length(Band.shapeBox))
        let ring = CGFloat(Bands.length(Band.shapeRing)) * unit
        let stroke = CGFloat(Bands.length(Band.shapeRingStroke)) * unit
        let color = Color.token(status.markToken)
        ZStack {
            switch status {
            case .closed:
                Circle()
                    .fill(color)
                    .frame(width: CGFloat(Bands.length(Band.shapeDot)) * unit, height: CGFloat(Bands.length(Band.shapeDot)) * unit)
            case .delayed:
                Circle()
                    .stroke(color, lineWidth: stroke)
                    .frame(width: ring, height: ring)
            case .remote:
                // A square turned on its corner: its side is the diamond's breadth over root 2.
                Rectangle()
                    .fill(color)
                    .frame(
                        width: CGFloat(Bands.length(Band.shapeDiamond)) * unit / CGFloat(2).squareRoot(),
                        height: CGFloat(Bands.length(Band.shapeDiamond)) * unit / CGFloat(2).squareRoot()
                    )
                    .rotationEffect(Angle.degrees(45))
            case .earlyDismissal:
                Circle()
                    .stroke(color, lineWidth: stroke)
                    .frame(width: ring, height: ring)
                Circle()
                    .trim(from: 0, to: 0.5)
                    .fill(color)
                    .rotationEffect(Angle.degrees(-90))
                    .frame(width: ring, height: ring)
            }
        }
        .frame(width: side, height: side)
        .accessibilityHidden(true)
    }
}
