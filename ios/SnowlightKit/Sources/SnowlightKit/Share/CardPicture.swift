// The share card's picture, drawn on the phone when the share button is tapped: SnowlightCore says where every letter and
// shape goes, as on the site's own card (Words/ShareCardLayout.swift), and this draws them in iOS's own face, one point a
// pixel. It is the same in light and dark and at every text size: a picture follows nobody's setting. Nothing is read, sent
// or kept for it.

import SnowlightCore
import UIKit

@MainActor
enum CardPicture {
    /// The card in one shape; nil where the page offers none, or its words do not stand on one.
    static func image(of share: SchoolShare, _ shape: ShareShape) -> UIImage? {
        guard let plan = share.plan(shape, face: { text, weight in text.box(in: font(100, weight)) }) else {
            return nil
        }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        format.preferredRange = UIGraphicsImageRendererFormat.Range.standard
        let size = CGSize(width: plan.width, height: plan.height)
        return UIGraphicsImageRenderer(size: size, format: format).image { drawing in
            color(plan.field).setFill()
            drawing.fill(CGRect(origin: CGPoint.zero, size: size))
            for figure in plan.figures {
                color(figure.color).setFill()
                outline(figure).fill()
            }
            for one in plan.letters {
                one.letter.draw(font(one.size, one.weight), color(one.color), at: CGPoint(x: one.x, y: one.y))
            }
        }
    }

    private static func outline(_ figure: CardFigure) -> UIBezierPath {
        let path = UIBezierPath()
        for step in figure.steps {
            switch step {
            case .move(let x, let y):
                path.move(to: CGPoint(x: x, y: y))
            case .line(let x, let y):
                path.addLine(to: CGPoint(x: x, y: y))
            case .curve(let byX, let byY, let x, let y):
                path.addQuadCurve(to: CGPoint(x: x, y: y), controlPoint: CGPoint(x: byX, y: byY))
            }
        }
        path.close()
        return path
    }

    private static func color(_ one: CardColor) -> UIColor {
        UIColor(red: CGFloat(one.red), green: CGFloat(one.green), blue: CGFloat(one.blue), alpha: 1)
    }

    /// The system's face in one of the card's three weights.
    private static func font(_ size: Int, _ weight: CardWeight) -> UIFont {
        let looks: [CardWeight: UIFont.Weight] = [.medium: UIFont.Weight.medium, .semibold: UIFont.Weight.semibold]
        return UIFont.systemFont(ofSize: CGFloat(size), weight: looks[weight] ?? UIFont.Weight.bold)
    }
}
