import Foundation
import XCTest
@testable import SnowlightCore

/// A person's own picture of a school: the square cut from their photo, the check of the file found, and what a school
/// with and without one hands the pages (State/OwnPicture.swift, Screens/PictureMenu.swift).
final class OwnPictureTests: XCTestCase {
    /// The start and the end of a PNG of a size, with some bytes between.
    private func png(width: UInt8 = 1, height: UInt8 = 1, end: Bool = true) -> Data {
        let start: [UInt8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, width, 0, 0, 0, height, 0]
        let foot: [UInt8] = [0, 0, 0, 0, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82]
        return Data(start + [8, 2, 0, 0, 0] + [UInt8](repeating: 7, count: 40) + (end ? foot : []))
    }

    func testAPhotoOfFiftyMillionPixelsIsNeverOpenedWhole() throws {
        // 8,160 by 6,120: 50 million pixels, which would be 200 MB. The copy asked for has under a hundred thousand.
        let side = try XCTUnwrap(OwnPicture.copySide(width: 8_160, height: 6_120))
        XCTAssertEqual(side, 342)
        XCTAssertEqual(OwnPicture.copySide(width: 6_120, height: 8_160), 342, "the same held upright")
        XCTAssertEqual(OwnPicture.square(width: 342, height: 256), PictureSquare(x: 43, y: 0, side: 256))
        XCTAssertLessThan(side * side, 120_000)
    }

    func testTheCopysShortSideHasTheWholePicture() throws {
        for (width, height) in [(4_032, 3_024), (3_024, 4_032), (1_000, 1_000), (12_000, 1_000), (257, 256), (8_192, 256), (1_179, 2_556)] {
            let side = try XCTUnwrap(OwnPicture.copySide(width: width, height: height))
            let short = side * min(width, height) / max(width, height)
            XCTAssertGreaterThanOrEqual(short, 256, "\(width) by \(height)")
            XCTAssertLessThanOrEqual(side, max(width, height), "never larger than the photo")
        }
        XCTAssertEqual(OwnPicture.copySide(width: 100, height: 80), 100, "a small one is asked for as it is")
        XCTAssertEqual(OwnPicture.copySide(width: 1_000_000, height: 10), 8_192, "a thread of a picture stays small")
        XCTAssertEqual(OwnPicture.copySide(width: Int.max, height: 1), 8_192, "whatever size a file says")
        XCTAssertNil(OwnPicture.copySide(width: 0, height: 100))
        XCTAssertNil(OwnPicture.copySide(width: 100, height: -1))
    }

    func testTheSquareIsTheMiddleOfThePhoto() {
        XCTAssertEqual(OwnPicture.square(width: 400, height: 300), PictureSquare(x: 50, y: 0, side: 300))
        XCTAssertEqual(OwnPicture.square(width: 300, height: 401), PictureSquare(x: 0, y: 50, side: 300))
        XCTAssertEqual(OwnPicture.square(width: 256, height: 256), PictureSquare(x: 0, y: 0, side: 256))
        XCTAssertNil(OwnPicture.square(width: 0, height: 5))
    }

    func testAMissingOrABrokenFileIsNoPicture() {
        XCTAssertNil(OwnPicture.checked(nil))
        XCTAssertNil(OwnPicture.checked(Data()))
        XCTAssertNotNil(OwnPicture.checked(png()))
        XCTAssertNil(OwnPicture.checked(png(end: false)), "cut off on its way to the phone's disk")
        XCTAssertNil(OwnPicture.checked(png(width: 2)), "not the size the app makes")
        XCTAssertNil(OwnPicture.checked(png(height: 0)))
        XCTAssertNil(OwnPicture.checked(Data("<html>not a picture</html>".utf8)))
        XCTAssertNil(OwnPicture.checked(png().dropFirst()))
        XCTAssertNotNil(OwnPicture.checked((Data([0]) + png()).dropFirst()), "a slice is read from its own start")
    }

    func testTheMenuAsksForAPictureOrOffersToTakeItAway() {
        let none = PictureMenu(hasPicture: false)
        XCTAssertEqual(none.choose.drawnString, "Add a picture")
        XCTAssertNil(none.remove)
        XCTAssertEqual(none.note.drawnString, "Only on this iPhone. We never see it.")
        let one = PictureMenu(hasPicture: true)
        XCTAssertEqual(one.choose.drawnString, "Change picture")
        XCTAssertEqual(one.remove?.drawnString, "Remove picture")
        XCTAssertEqual(one.note, none.note)
    }

    /// The pages hand on whose name they draw, for the picture alone; the words of a school are the same with one and without.
    func testTheHeaderAndTheNameOnTheMapSayWhichSchoolTheyAreOf() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        let model = mySchoolModel(input)
        XCTAssertEqual(model.header?.school.id, input.record.id)
        XCTAssertEqual(model.callout?.school?.id, input.record.id)
        XCTAssertEqual(model.callout?.name.drawnString, model.header?.name?.drawnString)
    }

    /// Call it draws the same tag with no picture: a person's own stands on the school's page and its tag on the map alone.
    func testCallItHasNoPicture() throws {
        for name in ["tour-callit", "tour-callit-town", "tour-closed"] {
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil))
            let page = callItModel(CallItBook(), input)
            XCTAssertNotNil(page.callout, name)
            XCTAssertNil(page.callout?.school, name)
        }
    }
}
