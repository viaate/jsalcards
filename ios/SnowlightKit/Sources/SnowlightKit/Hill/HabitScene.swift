// The hill of "How cooked are you": the widget's own snowflake and snow (Hill/HillDrawing.swift) by night, the snowflake on the
// school's place along the hill, and the five places as marks in the snow. Every place, size and color is SnowlightCore's
// (State/HabitLook.swift), in units of a hill 360 wide; it is drawn as wide as it is given room.
//
// It is a drawing: what it says is read out with the block's words (MySchool/HabitCard.swift).

import SnowlightCore
import SwiftUI

struct HabitScene: View {
    let plan: HabitScenePlan

    var body: some View {
        // The snowflake's light reaches up among the words over it, so the drawing is higher than its place.
        let air: Double = 2 * plan.arm
        Color.clear
            .aspectRatio(CGFloat(HabitScenePlan.width / plan.height), contentMode: ContentMode.fit)
            .overlay(alignment: .bottom) {
                Canvas { drawing, size in
                    var scene = drawing
                    let unit: CGFloat = size.width / CGFloat(HabitScenePlan.width)
                    scene.scaleBy(x: unit, y: unit)
                    scene.translateBy(x: 0, y: CGFloat(air))
                    HabitScene.draw(plan, in: scene)
                }
                .aspectRatio(CGFloat(HabitScenePlan.width / (plan.height + air)), contentMode: ContentMode.fill)
            }
            .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private static func draw(_ plan: HabitScenePlan, in scene: GraphicsContext) {
        let middle = CGPoint(x: plan.x, y: plan.y)
        let glow = Color.fixed(plan.look.glow)
        let far = CGFloat(plan.arm * 2)
        let light = Gradient(stops: [
            Gradient.Stop(color: glow.opacity(0.42), location: 0),
            Gradient.Stop(color: glow.opacity(0.13), location: 0.45),
            Gradient.Stop(color: glow.opacity(0), location: 1),
        ])
        scene.fill(round(middle, far), with: GraphicsContext.Shading.radialGradient(light, center: middle, startRadius: 0, endRadius: far))
        for flake in plan.snow {
            scene.fill(round(CGPoint(x: flake.x, y: flake.y), CGFloat(flake.r)), with: GraphicsContext.Shading.color(Color.white.opacity(flake.opacity)))
        }

        // The snowflake is cut a little over the snow, as the icon's is.
        var over = scene
        over.clip(to: hill(plan, lift: plan.gap, to: -40))
        over.addFilter(GraphicsContext.Filter.shadow(color: glow.opacity(0.55), radius: 7))
        var flake = Path()
        for arm in plan.arms {
            flake.addLines(arm.map { CGPoint(x: $0.x, y: $0.y) })
            flake.closeSubpath()
        }
        over.fill(flake, with: GraphicsContext.Shading.color(Color.fixed(plan.look.flake)))

        // White to its foot: the snow under it goes on from there.
        scene.fill(hill(plan, lift: 0, to: plan.height + 1), with: GraphicsContext.Shading.color(Color.white))
        for mark in plan.marks {
            let color = Color.fixed(mark.isOwn ? HabitLook.own : HabitLook.rest)
            scene.fill(round(CGPoint(x: mark.x, y: mark.y), CGFloat(mark.r)), with: GraphicsContext.Shading.color(color))
        }
    }

    private static func round(_ middle: CGPoint, _ r: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: middle.x - r, y: middle.y - r, width: 2 * r, height: 2 * r))
    }

    /// All between the hill's edge, raised by `lift`, and a level.
    private static func hill(_ plan: HabitScenePlan, lift: Double, to level: Double) -> Path {
        let edge = plan.edge(lift: lift)
        let width = HabitScenePlan.width
        var path = Path()
        path.move(to: CGPoint(x: 0, y: edge.side))
        path.addQuadCurve(to: CGPoint(x: width, y: edge.side), control: CGPoint(x: width / 2, y: edge.bend))
        path.addLine(to: CGPoint(x: width, y: level))
        path.addLine(to: CGPoint(x: 0, y: level))
        path.closeSubpath()
        return path
    }
}
