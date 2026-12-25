// Made by tools/sketch.py: where the made-up schools stand on each picture, in points from its top left corner,
// the nearest to the home school first. The real app saves the same with the picture it draws.
import CoreGraphics

extension NightPlace {
    static let small = NightPlace(picture: "night-small", size: CGSize(width: 170, height: 170), home: CGPoint(x: 126, y: 45), others: [
        CGPoint(x: 158.2, y: 37.9), CGPoint(x: 144.1, y: 21.9), CGPoint(x: 107.8, y: 23.1), CGPoint(x: 158.1, y: 79.3), CGPoint(x: 111.2, y: 12.1), CGPoint(x: 152.3, y: 93.0),
        CGPoint(x: 161.0, y: 100.5), CGPoint(x: 152.3, y: 110.0), CGPoint(x: 153.5, y: 121.4),
    ])
    static let medium = NightPlace(picture: "night-medium", size: CGSize(width: 364, height: 170), home: CGPoint(x: 240, y: 65), others: [
        CGPoint(x: 258.0, y: 89.1), CGPoint(x: 268.6, y: 88.8), CGPoint(x: 253.9, y: 99.0), CGPoint(x: 275.6, y: 71.1), CGPoint(x: 217.4, y: 87.0), CGPoint(x: 265.8, y: 44.8),
        CGPoint(x: 274.9, y: 51.6), CGPoint(x: 281.3, y: 64.5), CGPoint(x: 264.5, y: 103.1), CGPoint(x: 254.7, y: 107.5), CGPoint(x: 246.4, y: 111.1), CGPoint(x: 211.7, y: 97.0),
        CGPoint(x: 279.4, y: 43.3), CGPoint(x: 290.2, y: 51.1), CGPoint(x: 282.3, y: 32.8), CGPoint(x: 290.5, y: 41.2), CGPoint(x: 254.0, y: 16.4), CGPoint(x: 272.0, y: 121.4),
        CGPoint(x: 276.9, y: 23.4), CGPoint(x: 264.0, y: 13.2), CGPoint(x: 248.5, y: 9.8), CGPoint(x: 294.9, y: 32.6), CGPoint(x: 287.0, y: 23.8), CGPoint(x: 303.8, y: 43.7),
        CGPoint(x: 273.1, y: 11.1), CGPoint(x: 281.6, y: 128.4), CGPoint(x: 298.2, y: 21.6), CGPoint(x: 325.8, y: 33.1), CGPoint(x: 331.1, y: 19.9), CGPoint(x: 341.5, y: 14.8),
    ])
    static let large = NightPlace(picture: "night-large", size: CGSize(width: 364, height: 382), home: CGPoint(x: 232, y: 150), others: [
        CGPoint(x: 230.1, y: 178.9), CGPoint(x: 241.5, y: 180.7), CGPoint(x: 260.8, y: 168.2), CGPoint(x: 253.5, y: 177.2), CGPoint(x: 267.2, y: 149.4), CGPoint(x: 210.4, y: 175.2),
        CGPoint(x: 261.9, y: 182.1), CGPoint(x: 225.2, y: 191.1), CGPoint(x: 251.6, y: 192.1), CGPoint(x: 276.3, y: 147.2), CGPoint(x: 213.6, y: 121.6), CGPoint(x: 267.6, y: 190.6),
        CGPoint(x: 285.1, y: 157.2), CGPoint(x: 273.1, y: 122.6), CGPoint(x: 254.3, y: 202.7), CGPoint(x: 288.8, y: 142.6), CGPoint(x: 286.1, y: 133.2), CGPoint(x: 226.1, y: 99.5),
        CGPoint(x: 203.0, y: 107.8), CGPoint(x: 265.4, y: 209.7), CGPoint(x: 278.1, y: 201.8), CGPoint(x: 217.6, y: 95.3), CGPoint(x: 194.7, y: 102.5), CGPoint(x: 274.8, y: 215.5),
        CGPoint(x: 260.3, y: 89.6), CGPoint(x: 228.7, y: 86.5), CGPoint(x: 285.5, y: 209.0), CGPoint(x: 242.7, y: 227.6), CGPoint(x: 205.4, y: 87.6), CGPoint(x: 280.5, y: 92.8),
        CGPoint(x: 269.6, y: 85.4), CGPoint(x: 262.2, y: 229.6), CGPoint(x: 308.2, y: 122.1), CGPoint(x: 283.6, y: 222.2), CGPoint(x: 264.6, y: 77.4), CGPoint(x: 204.3, y: 76.6),
        CGPoint(x: 279.5, y: 79.7), CGPoint(x: 317.1, y: 116.3), CGPoint(x: 180.2, y: 87.9), CGPoint(x: 213.9, y: 69.2), CGPoint(x: 184.8, y: 76.9), CGPoint(x: 200.4, y: 61.0),
        CGPoint(x: 324.2, y: 101.1), CGPoint(x: 327.0, y: 89.4), CGPoint(x: 285.7, y: 54.1), CGPoint(x: 342.2, y: 101.3), CGPoint(x: 246.1, y: 36.6), CGPoint(x: 341.5, y: 91.7),
        CGPoint(x: 306.1, y: 52.0), CGPoint(x: 200.3, y: 35.7), CGPoint(x: 329.3, y: 65.7), CGPoint(x: 319.4, y: 55.8), CGPoint(x: 332.5, y: 56.9), CGPoint(x: 191.6, y: 24.6),
        CGPoint(x: 247.1, y: 16.2), CGPoint(x: 283.2, y: 19.5), CGPoint(x: 255.1, y: 11.9), CGPoint(x: 272.1, y: 14.5), CGPoint(x: 188.1, y: 10.7), CGPoint(x: 60.6, y: 168.0),
        CGPoint(x: 64.3, y: 115.9), CGPoint(x: 61.9, y: 187.5), CGPoint(x: 63.2, y: 106.0), CGPoint(x: 62.1, y: 206.8), CGPoint(x: 55.0, y: 125.5), CGPoint(x: 52.2, y: 105.0),
        CGPoint(x: 45.6, y: 113.9), CGPoint(x: 40.1, y: 104.6), CGPoint(x: 37.1, y: 200.6), CGPoint(x: 34.2, y: 191.3), CGPoint(x: 29.8, y: 118.7), CGPoint(x: 26.4, y: 209.6),
        CGPoint(x: 31.0, y: 76.0), CGPoint(x: 24.7, y: 69.0),
    ])
}
