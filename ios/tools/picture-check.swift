// The driver of tools/picture-check.sh. `make` writes the photos, `cut` cuts each and looks at what came back: two runs, so
// that what making them took is not counted.

import CoreGraphics
import Darwin
import Foundation
import ImageIO
import UniformTypeIdentifiers

let folder = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
let space = CGColorSpace(name: CGColorSpace.sRGB)!

func stop(_ why: String) -> Never {
    print("::error::picture-check: \(why)")
    exit(1)
}

/// A photo red at its left, green in its middle and blue at its right, with the upper half of the middle white.
func photo(width: Int, height: Int, turned: Int, to name: String) {
    let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: 5)!
    let side = min(width, height)
    let from = (width - side) / 2
    context.setFillColor(CGColor(srgbRed: 1, green: 0, blue: 0, alpha: 1))
    context.fill([CGRect(x: 0, y: 0, width: from, height: height)])
    context.setFillColor(CGColor(srgbRed: 0, green: 1, blue: 0, alpha: 1))
    context.fill([CGRect(x: from, y: 0, width: side, height: height)])
    context.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1))
    context.fill([CGRect(x: from, y: height / 2, width: side, height: height - height / 2)])
    context.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 1, alpha: 1))
    context.fill([CGRect(x: from + side, y: 0, width: width - from - side, height: height)])
    let target = CGImageDestinationCreateWithURL(folder.appendingPathComponent(name) as CFURL, UTType.jpeg.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(target, context.makeImage()!, [kCGImagePropertyOrientation: turned] as CFDictionary)
    if !CGImageDestinationFinalize(target) { stop("\(name) was not written") }
}

/// The colors of a picture at four places: near its left, right, upper and lower edges.
func colors(_ file: Data, _ name: String) -> [[Int]] {
    guard let source = CGImageSourceCreateWithData(file as CFData, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        stop("\(name): what came back cannot be read")
    }
    if image.width != 256 || image.height != 256 { stop("\(name): \(image.width) by \(image.height)") }
    var bytes = [UInt8](repeating: 0, count: 256 * 256 * 4)
    let context = CGContext(data: &bytes, width: 256, height: 256, bitsPerComponent: 8, bytesPerRow: 1024, space: space, bitmapInfo: 5)!
    context.draw(image, in: CGRect(x: 0, y: 0, width: 256, height: 256))
    return [(6, 200), (250, 200), (128, 20), (128, 236)].map { x, y in (0 ..< 3).map { Int(bytes[y * 1024 + x * 4 + $0]) } }
}

if CommandLine.arguments[1] == "make" {
    photo(width: 8_192, height: 6_144, turned: 1, to: "lying.jpg")
    photo(width: 8_192, height: 6_144, turned: 6, to: "upright.jpg")
    // Its edges stand on those of a JPEG's blocks of 16: inside a block the file itself smears one color into the next.
    photo(width: 96, height: 64, turned: 1, to: "small.jpg")
    exit(0)
}

let green = [0, 255, 0]
let white = [255, 255, 255]
// Held upright, the photo's upper half is at the right.
let wanted: [(String, [[Int]])] = [
    ("lying.jpg", [green, green, white, green]), ("upright.jpg", [green, white, green, green]), ("small.jpg", [green, green, white, green]),
]
for (name, want) in wanted {
    let file = try! Data(contentsOf: folder.appendingPathComponent(name))
    guard let cut = PictureCutter.picture(of: file) else { stop("\(name): nothing came back") }
    let got = colors(cut, name)
    if name == "upright.jpg" {
        // Its middle is where the halves meet: only the sides tell.
        if !near(got[0], want[0]) || !near(got[1], want[1]) { stop("\(name): \(got)") }
    } else if !zip(got, want).allSatisfy({ near($0, $1) }) {
        stop("\(name): \(got)")
    }
    print("picture-check: \(name), \(file.count) bytes, gives its middle in \(cut.count) bytes")
}
func near(_ one: [Int], _ other: [Int]) -> Bool {
    zip(one, other).allSatisfy { abs($0 - $1) < 24 }
}
let whole = try! Data(contentsOf: folder.appendingPathComponent("lying.jpg"))
for broken in [Data(), Data("not a photo".utf8), whole.prefix(200)] where PictureCutter.picture(of: broken) != nil {
    stop("a broken file of \(broken.count) bytes gave a picture")
}
var used = rusage()
getrusage(RUSAGE_SELF, &used)
let most = used.ru_maxrss / 1_048_576
print("picture-check: \(most) MB at most, for a photo that takes 192 MB whole")
if most > 130 { stop("the photo was opened whole") }
