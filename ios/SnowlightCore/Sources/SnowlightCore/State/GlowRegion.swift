import Foundation

// Where the light is, so that the blend's blur runs only there: the site's sums (web/src/map/glow/region.ts), held to its
// answers by the golden family map-glow. A box is a range of pixels, both ends in it, counted from the lower left corner.

public struct GlowBox: Equatable, Sendable {
    var x0: Int
    var y0: Int
    var x1: Int
    var y1: Int

    static let none = GlowBox(x0: 0, y0: 0, x1: -1, y1: -1)

    public var isEmpty: Bool {
        return x0 > x1 || y0 > y1
    }

    /// The same as a corner and a size, counted from the upper left corner of a picture so high.
    public func cut(height: Int) -> (x: Int, y: Int, width: Int, height: Int) {
        return (x0, height - 1 - y1, x1 - x0 + 1, y1 - y0 + 1)
    }

    /// The pixels within `reach` of `bounds` (the lights' west, north, east and south on the world, 0 to 1), as `matrix` and
    /// `scale` lay the world on a picture of `size`; nil where that cannot be told.
    static func lit(_ bounds: SIMD4<Double>, by matrix: GlowMatrix, scale: SIMD2<Double>, size: (width: Int, height: Int), reach: Double) -> GlowBox? {
        var low = SIMD2<Double>(repeating: .infinity)
        var high = SIMD2<Double>(repeating: -.infinity)
        for x in [bounds.x, bounds.z] {
            for y in [bounds.y, bounds.w] {
                let clip = matrix.x * x + matrix.y * y + matrix.w
                guard clip.w > 0 else {
                    return nil
                }
                let at = (SIMD2(clip.x, clip.y) / clip.w * scale * 0.5 + 0.5) * SIMD2(Double(size.width), Double(size.height))
                low = pointwiseMin(low, at)
                high = pointwiseMax(high, at)
            }
        }
        // Two pixels more, for the shader's shorter numbers.
        let around = reach + 2
        return clamped((low - around).rounded(.down), (high + around).rounded(.up), size)
    }

    /// The pixels of the next, halved picture that this box of a picture lights.
    func halved(from: (width: Int, height: Int), to: (width: Int, height: Int)) -> GlowBox? {
        if isEmpty {
            return self
        }
        let ratio = SIMD2(Double(from.width) / Double(to.width), Double(from.height) / Double(to.height))
        return GlowBox.clamped(
            (SIMD2(Double(x0), Double(y0)) / ratio).rounded(.down) - 2,
            (SIMD2(Double(x1), Double(y1)) / ratio).rounded(.up) + 2,
            to
        )
    }

    /// Where the blur's second pass adds light, and where its first has to run for the second to read it.
    func blurred(size: (width: Int, height: Int), radius: Int) -> (across: GlowBox, down: GlowBox)? {
        if isEmpty {
            return (self, self)
        }
        let r = Double(radius + 2)
        let low = SIMD2(Double(x0), Double(y0))
        let high = SIMD2(Double(x1), Double(y1))
        guard let down = GlowBox.clamped(low - SIMD2(r + 1, r), high + SIMD2(r + 1, r), size),
              let across = GlowBox.clamped(low - SIMD2(r + 2, 2 * r), high + SIMD2(r + 2, 2 * r), size) else {
            return nil
        }
        return (across, down)
    }

    private static func clamped(_ low: SIMD2<Double>, _ high: SIMD2<Double>, _ size: (width: Int, height: Int)) -> GlowBox? {
        let from = pointwiseMax(low, SIMD2(0, 0))
        let to = pointwiseMin(high, SIMD2(Double(size.width - 1), Double(size.height - 1)))
        guard from.x.isFinite, from.y.isFinite, to.x.isFinite, to.y.isFinite else {
            return nil
        }
        return from.x > to.x || from.y > to.y ? none : GlowBox(x0: Int(from.x), y0: Int(from.y), x1: Int(to.x), y1: Int(to.y))
    }
}

/// What lays the world (0 to 1, east and south) on the picture, column by column, in whole numbers' precision.
public struct GlowMatrix: Equatable, Sendable {
    public var x: SIMD4<Double>
    public var y: SIMD4<Double>
    public var z: SIMD4<Double>
    public var w: SIMD4<Double>

    public init(x: SIMD4<Double>, y: SIMD4<Double>, z: SIMD4<Double>, w: SIMD4<Double>) {
        self.x = x
        self.y = y
        self.z = z
        self.w = w
    }

    /// The engine's own, which lays pixels of the world at `zoom` on the picture, for the world from 0 to 1.
    public func ofTheWorld(zoom: Double) -> GlowMatrix {
        let size = 512 * pow(2, zoom)
        return GlowMatrix(x: x * size, y: y * size, z: z, w: w)
    }

    /// The same for places told from `origin`: near the camera the numbers are then so small that a shader's are exact.
    func from(_ origin: SIMD2<Float>) -> GlowMatrix {
        return GlowMatrix(x: x, y: y, z: z, w: x * Double(origin.x) + y * Double(origin.y) + w)
    }
}
