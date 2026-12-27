// The picture of "How cooked are you", for a story or a group chat: SnowlightCore says where every letter and shape goes, as on the
// site's own (Words/HabitPicture.swift), and this draws them in iOS's own face, one point a pixel, away from the main thread. It is
// the same in light and dark and at every text size: a picture follows nobody's setting. Nothing is read, sent or kept for it.

import SnowlightCore
import UIKit

enum HabitDrawing {
    /// One picture on its way.
    static func task(_ share: HabitShare, _ kind: HabitKind) -> Task<UIImage, Never> {
        Task<UIImage, Never>.detached(priority: .userInitiated) {
            HabitDrawing.image(share, kind)
        }
    }

    /// Where all of it goes, by the widths of iOS's own face.
    static func plan(_ share: HabitShare, _ kind: HabitKind) -> HabitPicture {
        share.picture(kind, face: { text, weight in text.box(in: font(100, weight)) })
    }

    static func image(_ share: HabitShare, _ kind: HabitKind) -> UIImage {
        let plan: HabitPicture = HabitDrawing.plan(share, kind)
        let size = CGSize(width: HabitPicture.width, height: plan.height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        format.preferredRange = UIGraphicsImageRendererFormat.Range.standard
        return UIGraphicsImageRenderer(size: size, format: format).image { drawing in
            let page: CGContext = drawing.cgContext
            night(plan, on: page, size)
            snowflake(plan, on: page)
            snow(plan, on: page, size)
            for one in plan.letters {
                let ink = UIColor(red: CGFloat(one.color.red), green: CGFloat(one.color.green), blue: CGFloat(one.color.blue), alpha: 1)
                one.letter.draw(font(one.size, one.weight), ink, at: CGPoint(x: one.x, y: one.y))
            }
        }
    }

    /// The sky, the falling snow and the snowflake's light.
    private static func night(_ plan: HabitPicture, on page: CGContext, _ size: CGSize) {
        fade(plan.sky.map { (UIColor.fixed($0), 1) }, at: [0, 1], on: page) { sky in
            page.drawLinearGradient(sky, start: CGPoint.zero, end: CGPoint(x: 0, y: plan.crest), options: CGGradientDrawingOptions.drawsAfterEndLocation)
        }
        for flake in plan.falling {
            page.setFillColor(UIColor.white.withAlphaComponent(CGFloat(flake.opacity)).cgColor)
            page.fillEllipse(in: round(flake.x, flake.y, flake.r))
        }
        let glow = UIColor.fixed(plan.glow)
        let middle = CGPoint(x: plan.x, y: plan.y)
        fade([(glow, 0.45), (glow, 0.13), (glow, 0)], at: [0, 0.45, 1], on: page) { light in
            page.drawRadialGradient(light, startCenter: middle, startRadius: 0, endCenter: middle, endRadius: CGFloat(plan.arm * 2.1), options: [])
        }
    }

    /// The snowflake, cut a little over the snow, as the icon's is.
    private static func snowflake(_ plan: HabitPicture, on page: CGContext) {
        page.saveGState()
        page.addPath(hill(plan, lift: plan.gap, to: 0))
        page.clip()
        page.setShadow(offset: CGSize.zero, blur: CGFloat(plan.arm * 0.22), color: UIColor.fixed(plan.glow).withAlphaComponent(0.6).cgColor)
        page.setFillColor(UIColor.fixed(plan.flake).cgColor)
        for arm in plan.arms {
            page.addLines(between: arm.map { CGPoint(x: $0.x, y: $0.y) })
            page.closePath()
        }
        page.fillPath()
        page.restoreGState()
    }

    /// The snow, and the five places along it.
    private static func snow(_ plan: HabitPicture, on page: CGContext, _ size: CGSize) {
        page.saveGState()
        page.addPath(hill(plan, lift: 0, to: plan.height))
        page.clip()
        fade(HabitLook.snow.map { (UIColor.fixed($0), 1) }, at: [0, 0.4, 1], on: page) { white in
            page.drawLinearGradient(white, start: CGPoint(x: 0, y: plan.crest), end: CGPoint(x: 0, y: size.height), options: [])
        }
        page.restoreGState()
        for mark in plan.marks {
            page.setFillColor(UIColor.fixed(mark.isOwn ? HabitLook.own : HabitLook.rest).cgColor)
            page.fillEllipse(in: round(mark.x, mark.y, mark.r))
        }
    }

    private static func fade(_ colors: [(UIColor, CGFloat)], at places: [CGFloat], on page: CGContext, _ draw: (CGGradient) -> Void) {
        let inks = colors.map { color, share in color.withAlphaComponent(share).cgColor }
        if let space = CGColorSpace(name: CGColorSpace.sRGB), let made = CGGradient(colorsSpace: space, colors: inks as CFArray, locations: places) {
            draw(made)
        }
    }

    private static func round(_ x: Double, _ y: Double, _ r: Double) -> CGRect {
        CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)
    }

    /// All between the hill's edge, raised by `lift`, and a level.
    private static func hill(_ plan: HabitPicture, lift: Double, to level: Double) -> CGPath {
        let edge = plan.edge(lift: lift)
        let path = CGMutablePath()
        path.move(to: CGPoint(x: 0, y: edge.side))
        path.addQuadCurve(to: CGPoint(x: HabitPicture.width, y: edge.side), control: CGPoint(x: HabitPicture.width / 2, y: edge.bend))
        path.addLine(to: CGPoint(x: HabitPicture.width, y: level))
        path.addLine(to: CGPoint(x: 0, y: level))
        path.closeSubpath()
        return path
    }

    /// The system's face in one of the picture's weights.
    private static func font(_ size: Int, _ weight: CardWeight) -> UIFont {
        let looks: [CardWeight: UIFont.Weight] = [.medium: UIFont.Weight.medium, .semibold: UIFont.Weight.semibold]
        return UIFont.systemFont(ofSize: CGFloat(size), weight: looks[weight] ?? UIFont.Weight.bold)
    }
}
