// frames.swift <film> <folder> <seconds from> <to> <step>: the pictures of a film, each step of the way.
import AVFoundation
import ImageIO
import UniformTypeIdentifiers

let given = CommandLine.arguments
let making = AVAssetImageGenerator(asset: AVURLAsset(url: URL(fileURLWithPath: given[1])))
making.requestedTimeToleranceBefore = .zero
making.requestedTimeToleranceAfter = .zero
for at in stride(from: Double(given[3])!, through: Double(given[4])!, by: Double(given[5])!) {
    guard let image = try? making.copyCGImage(at: CMTime(seconds: at, preferredTimescale: 600), actualTime: nil) else { continue }
    let to = URL(fileURLWithPath: given[2]).appendingPathComponent(String(format: "move-%06.2f.png", at))
    let file = CGImageDestinationCreateWithURL(to as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(file, image, nil)
    CGImageDestinationFinalize(file)
}
