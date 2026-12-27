// The photo a person chose, made into the picture the app keeps: the square in its middle, 256 by 256, a PNG
// (SnowlightCore's OwnPicture says which square, and how small a copy of the photo is enough). Drawn anew, so nothing
// else of the photo is kept, not where or when it was taken.
//
// It imports nothing that draws on a screen, so a Mac runs it as it is (tools/picture-check.sh, with a photo of 50 million
// pixels). It runs off the main thread.

import CoreGraphics
import Foundation
import ImageIO
import SnowlightCore
import UniformTypeIdentifiers

enum PictureCutter {
    /// The picture of a photo's file; nil for one that cannot be read.
    static func picture(of photo: Data) -> Data? {
        // The photo is not kept opened.
        let unkept = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithData(photo as CFData, unkept),
              let facts = CGImageSourceCopyPropertiesAtIndex(source, 0, unkept) as? [CFString: Any],
              let width = facts[kCGImagePropertyPixelWidth] as? Int,
              let height = facts[kCGImagePropertyPixelHeight] as? Int,
              let longest = OwnPicture.copySide(width: width, height: height) else {
            return nil
        }
        // The small copy, turned the way the photo was held.
        let small = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: longest,
        ] as [CFString: Any] as CFDictionary
        guard let copy = CGImageSourceCreateThumbnailAtIndex(source, 0, small),
              let square = OwnPicture.square(width: copy.width, height: copy.height),
              let cut = copy.cropping(to: CGRect(x: square.x, y: square.y, width: square.side, height: square.side)) else {
            return nil
        }
        return drawn(cut)
    }

    /// Three colors and a byte that counts for nothing: `CGImageAlphaInfo.noneSkipLast`.
    private static let opaque: UInt32 = 5

    /// The square, drawn at the picture's size over white, as a PNG.
    private static func drawn(_ square: CGImage) -> Data? {
        let side: Int = SharedPictures.side
        let whole = CGRect(x: 0, y: 0, width: side, height: side)
        guard let colors = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(
                  data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0, space: colors,
                  bitmapInfo: opaque
              ) else {
            return nil
        }
        context.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1))
        context.fill([whole])
        context.interpolationQuality = CGInterpolationQuality.high
        context.draw(square, in: whole)
        let file = NSMutableData()
        guard let picture = context.makeImage(),
              let target = CGImageDestinationCreateWithData(file as CFMutableData, UTType.png.identifier as CFString, 1, nil) else {
            return nil
        }
        CGImageDestinationAddImage(target, picture, nil)
        guard CGImageDestinationFinalize(target) else {
            return nil
        }
        return OwnPicture.checked(file as Data)
    }
}
