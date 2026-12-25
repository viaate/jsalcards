// The Home Screen widget "lights over the town", small and medium: the same night map, seen from low over the ground.
// A light stands on the home school, as high as the chance; the dots over it show how high it can go. On a morning of
// closings every closed school throws its light up into the dark, and the home school's has no end. From back to front:
//   1. the map picture as a tilted camera draws it, black at the far end and where the type stands,
//   2. the other schools and their lights, the farthest first,
//   3. the home school's light and its mark on the ground,
//   4. the type.
import SwiftUI
import WidgetKit

struct BeamPlace {
    let picture: String
    let size: CGSize
    let home: CGPoint
    /// How high the light of a sure thing would stand, in points.
    let tall: CGFloat
    let dots: [Double]
    struct Dot { let at: CGPoint, near: CGFloat, says: Int, seen: Double, tall: CGFloat }
    var others: [Dot] {
        var out: [Dot] = []
        for i in stride(from: 0, to: dots.count - 5, by: 6) {
            let at = CGPoint(x: dots[i], y: dots[i + 1])
            out.append(Dot(at: at, near: CGFloat(dots[i + 2]), says: Int(dots[i + 3]), seen: dots[i + 4], tall: CGFloat(dots[i + 5])))
        }
        return out
    }
}

struct BeamMap: View {
    @Environment(\.widgetRenderingMode) private var mode
    let face: NightFace
    let size: NightSize

    var body: some View {
        let one = mode != .fullColor, place: BeamPlace = size == .small ? .small : .medium
        NightStage(picture: place.picture, field: place.size, size: size, one: one, old: face.kind == .old,
                   words: { NightType(face: face, says: size == .small ? face.small : face.plain, look: .beam(size), scale: $0, one: one) }) {
            TownLights(face: face, place: place, one: one)
                .blendMode(one ? .normal : .screen)
                .id(face.id).transition(.opacity)
            HomeBeam(face: face, place: place, one: one)
                .mask { BeamFade(on: face.posted) }
                .blendMode(one ? .normal : .screen)
                .id(face.id + "-home").transition(.opacity)
            HomeMark(kind: face.kind, one: one).position(place.home)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: face.spoken))
    }
}

/// A light with no end grows a little fainter on its way out of the picture.
private struct BeamFade: View {
    let on: Bool
    var body: some View {
        LinearGradient(stops: [.init(color: .black.opacity(on ? 0.5 : 1), location: 0), .init(color: .black, location: 0.5)], startPoint: .top, endPoint: .bottom)
    }
}

/// The other schools: plain dots, or a light on the ground with a beam over it, each by its own status.
private struct TownLights: View {
    let face: NightFace
    let place: BeamPlace
    let one: Bool

    var body: some View {
        Canvas { context, _ in
            var layer = context
            layer.blendMode = .screen
            let ctx = layer
            func shine(_ p: CGPoint, _ r: CGFloat, _ color: Color, _ strength: Double, _ fall: Double) {
                ctx.fill(circle(p, r), with: .radialGradient(glow(one ? Color.white : color, one ? strength * 0.45 : strength, fall), center: p, startRadius: 0, endRadius: r))
            }
            /// Half an oval of light standing on the ground, thin and tall.
            func beam(_ p: CGPoint, _ wide: CGFloat, _ tall: CGFloat, _ color: Color, _ strength: Double) {
                var up = ctx
                up.translateBy(x: p.x, y: p.y)
                up.scaleBy(x: wide, y: tall)
                up.fill(Path(CGRect(x: -1, y: -1, width: 2, height: 1)),
                        with: .radialGradient(glow(one ? Color.white : color, one ? strength * 0.6 : strength, 2.2), center: .zero, startRadius: 0, endRadius: 1))
            }
            for d in place.others {
                let k = d.near
                guard face.posted, d.says > 0 else {
                    ctx.fill(circle(d.at, 0.95 * k), with: .color((one ? Color.white : NightInk.dot).opacity((face.kind == .old ? 0.35 : 0.85) * d.seen)))
                    continue
                }
                let (core, deep) = NightInk.light(d.says, face.kind)
                shine(d.at, 13 * k, deep, 0.75 * d.seen, 3)
                shine(d.at, 6.5 * k, core, 0.9 * d.seen, 2.6)
                let late = face.kind == .delayed && d.says == 2, tall = d.tall * (late ? 0.6 : 1)
                if tall > 6 {
                    beam(d.at, 10 * k, tall, deep, 0.46 * d.seen)
                    beam(d.at, 3.8 * k, tall, core, 0.74 * d.seen)
                    beam(d.at, 1.3 * k, tall, .white, 0.83 * d.seen)
                }
                ctx.fill(circle(d.at, 1.3 * k), with: .color((one ? Color.white : hex(0xF0FAFF)).opacity(d.seen)))
            }
        }
        .frame(width: place.size.width, height: place.size.height)
    }
}

/// The home school's light: a bright line in a soft column. Drawn as lines of growing width, so it has no seam at its ends.
private struct HomeBeam: View {
    let face: NightFace
    let place: BeamPlace
    let one: Bool

    var body: some View {
        Canvas { context, _ in
            var layer = context
            layer.blendMode = .screen
            let ctx = layer
            let foot = place.home, share = face.posted ? 1 : CGFloat(face.percent ?? 0) / 100
            guard share > 0 else { return }
            let head = CGPoint(x: foot.x, y: face.posted ? -40 : foot.y - place.tall * share)
            let line = Path { p in p.move(to: foot); p.addLine(to: head) }
            let (core, deep) = face.posted ? NightInk.light(2, face.kind) : (NightInk.teal, NightInk.deepTeal)
            func column(_ reach: CGFloat, _ color: Color, _ strength: Double, _ steps: Int) {
                for i in 0..<steps {
                    let t: Double = (Double(i) + 0.5) / Double(steps)
                    let fall: Double = exp(-6.36 * t * t)
                    let part: Double = strength * 12.7 * t * fall / Double(steps) * (one ? 0.5 : 1)
                    let ink: Color = one ? .white : color
                    ctx.stroke(line, with: .color(ink.opacity(part)), style: StrokeStyle(lineWidth: 2 * reach * CGFloat(t), lineCap: .round))
                }
            }
            if face.posted {
                ctx.fill(circle(foot, 70), with: .radialGradient(glow(one ? Color.white : deep, one ? 0.3 : 0.7, 3), center: foot, startRadius: 0, endRadius: 70))
            }
            column(44, deep, 0.42, 26)
            column(18.7, core, 0.5, 16)
            column(7.8, core, 0.75, 10)
            // The light itself is white at the school; one with no end takes its own color on the way up and thins out.
            func ray(_ width: CGFloat, _ strength: Double) {
                let near: Color = Color.white.opacity(strength), far: Color = one ? Color.white : core
                var stops: [Gradient.Stop] = [Gradient.Stop(color: near, location: 0)]
                if face.posted {
                    stops.append(Gradient.Stop(color: near, location: 0.3))
                    stops.append(Gradient.Stop(color: far.opacity(strength * 0.8), location: 0.72))
                    stops.append(Gradient.Stop(color: far.opacity(strength * 0.25), location: 1))
                } else {
                    stops.append(Gradient.Stop(color: near, location: 1))
                }
                let paint = Gradient(stops: stops), end = CGPoint(x: foot.x, y: 0)
                ctx.stroke(line, with: .linearGradient(paint, startPoint: foot, endPoint: end), style: StrokeStyle(lineWidth: width, lineCap: .round))
            }
            if !one && !face.posted { ctx.stroke(line, with: .color(core.opacity(0.6)), style: StrokeStyle(lineWidth: 3.8, lineCap: .round)) }
            ray(one ? 3 : 3.8, one ? 1 : 0.72)
            ray(1.6, 1)
            // How high it could go.
            let top = foot.y - place.tall
            if !face.posted, head.y - top > 9 {
                ctx.stroke(Path { p in p.move(to: CGPoint(x: foot.x, y: top)); p.addLine(to: CGPoint(x: foot.x, y: head.y - 6)) },
                           with: .color(.white.opacity(0.34)), style: StrokeStyle(lineWidth: 1.5, dash: [2.4, 2.6]))
            }
        }
        .frame(width: place.size.width, height: place.size.height)
    }
}

/// The home school's mark, lying on the ground.
private struct HomeMark: View {
    let kind: NightFace.Kind
    let one: Bool
    private var tint: Color? {
        switch kind {
        case .chance: return NightInk.teal
        case .closed: return NightInk.ice
        case .delayed: return NightInk.amber
        default: return nil
        }
    }
    var body: some View {
        ZStack {
            if kind == .old {
                Ellipse().stroke((one ? Color.white : NightInk.gone).opacity(0.9), lineWidth: 1.8).frame(width: 14.4, height: 7.5)
            } else {
                if let tint { Ellipse().fill((one ? Color.white : tint).opacity(0.3)).frame(width: 25, height: 13) }
                Ellipse().fill(.white).frame(width: 15.2, height: 7.9)
            }
        }
        .frame(width: 26, height: 14)
    }
}
