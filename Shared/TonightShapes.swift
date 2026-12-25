// Written by make/tonight.py: where everything stands on the two pictures, in points. Do not edit by hand.
import CoreGraphics

extension TonightPlace {
    static let small = TonightPlace(
        name: "small", size: CGSize(width: 164.33, height: 164.33), ridge: 76, start: 16, step: 10.212, bar: 7.1, tall: 47,
        light: 111.7, home: CGPoint(x: 145, y: 100), bus: CGPoint(x: 133.8, y: 74.6),
        windows: [CGPoint(x: 45.5, y: 72.6), CGPoint(x: 140.9, y: 74.6), CGPoint(x: 142.7, y: 74.6)],
        schools: [
            CGPoint(x: 55.6, y: 87.1), CGPoint(x: 136, y: 95.2), CGPoint(x: 141.4, y: 91.4), CGPoint(x: 155.4, y: 88.5),
            CGPoint(x: 157.3, y: 108.6), CGPoint(x: 154.2, y: 115.2), CGPoint(x: 157.4, y: 129.6), CGPoint(x: 148.6, y: 141.9),
            CGPoint(x: 149.1, y: 152.5)
        ]
    )
    static let wide = TonightPlace(
        name: "wide", size: CGSize(width: 349.67, height: 164.33), ridge: 78, start: 16, step: 26.788, bar: 17, tall: 52,
        light: 251.8, home: CGPoint(x: 320, y: 117), bus: CGPoint(x: 312.7, y: 80.2),
        windows: [CGPoint(x: 78.5, y: 77), CGPoint(x: 198.5, y: 75.6), CGPoint(x: 320.9, y: 80.7), CGPoint(x: 323.1, y: 80.7)],
        schools: [
            CGPoint(x: 194.6, y: 91.5), CGPoint(x: 210.7, y: 89.4), CGPoint(x: 222.1, y: 88.4), CGPoint(x: 273.3, y: 102.6),
            CGPoint(x: 284.7, y: 105.6), CGPoint(x: 305.2, y: 102.4), CGPoint(x: 286.5, y: 107.2), CGPoint(x: 333, y: 108.7),
            CGPoint(x: 343.6, y: 119.8), CGPoint(x: 333.5, y: 133.5), CGPoint(x: 321.5, y: 136.7), CGPoint(x: 299.2, y: 117)
        ]
    )
}
