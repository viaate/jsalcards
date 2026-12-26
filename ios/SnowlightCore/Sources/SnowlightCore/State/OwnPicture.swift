// A person's own picture of a school, from the photo they choose to the file the app keeps (State/SharedPictures.swift):
// the square in the middle of the photo, 256 by 256. The kit draws it (SnowlightKit's Picture/PictureCutter.swift); what
// it draws, and whether a file it finds is such a picture, is said here, so both are held by the tests on every machine.
//
// A photo of a new iPhone has 48 million pixels, which would take 190 MB to open whole. It is never opened whole: iOS is
// asked for a small copy whose short side still has the 256 (`copySide`).

import Foundation

/// The square cut from the middle of a picture, in its own pixels.
public struct PictureSquare: Equatable, Sendable {
    public let x: Int
    public let y: Int
    public let side: Int
}

public enum OwnPicture {
    /// The longest a small copy's long side may be: a panorama 32 times as long as it is high still gives the whole 256.
    static let longest = 8_192

    /// How long the long side of the small copy is to be, so that its short side has the picture's 256; nil for a photo
    /// with no size. A photo smaller than that is asked for as it is: a copy is never larger than what it is made of.
    public static func copySide(width: Int, height: Int) -> Int? {
        let long = max(width, height)
        let short = min(width, height)
        guard short > 0 else {
            return nil
        }
        // Rounded up. A file may say any size, so nothing here may run over.
        let (whole, over) = SharedPictures.side.multipliedReportingOverflow(by: long)
        guard !over else {
            return min(long, longest)
        }
        let needed = whole / short + (whole % short == 0 ? 0 : 1)
        return min(long, needed, longest)
    }

    /// The square in the middle of a picture; nil for one with no size.
    public static func square(width: Int, height: Int) -> PictureSquare? {
        let side = min(width, height)
        guard side > 0 else {
            return nil
        }
        return PictureSquare(x: (width - side) / 2, y: (height - side) / 2, side: side)
    }

    /// The file's picture where it is one the app put there: a PNG of 256 by 256, whole to its last bytes. Nil for no file
    /// and for a broken one, and then the school is drawn as one with no picture.
    public static func checked(_ file: Data?) -> Data? {
        guard let bytes = file, bytes.count > start.count + end.count, bytes.starts(with: start), bytes.suffix(end.count).elementsEqual(end) else {
            return nil
        }
        return bytes
    }

    /// How every PNG of that size begins: the mark of the format, then its first part with the width and the height.
    private static let start: [UInt8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52] + four(SharedPictures.side) + four(SharedPictures.side)
    /// And how it ends.
    private static let end: [UInt8] = [0, 0, 0, 0, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82]

    /// A number in four bytes, the largest first.
    private static func four(_ number: Int) -> [UInt8] {
        return [24, 16, 8, 0].map { shift in UInt8((number >> shift) & 0xFF) }
    }
}
