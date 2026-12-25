import XCTest
@testable import SnowlightCore

/// data/files.json (route step 7, S1): the four files the app reads, each by its plain name,
/// a published path taken only where it is that name with or without a content hash, and
/// everything that is not the list refused. The list here is made up; its form is the site
/// build's own (route-to-phone.md part 3).
final class SiteFilesTests: XCTestCase {
    private let stamp = #"{"generated_on": "2026-09-24", "schools": 6, "districts": 2}"#

    /// A list with these entries under "files".
    private func list(_ files: String, version: String = "1") -> Data {
        let live = #"{"root": "live", "fallback": null}"#
        return Data(#"{"schema_version": \#(version), "directory": \#(stamp), "files": {\#(files)}, "live": \#(live)}"#.utf8)
    }

    /// The path of a file's address after the site's data folder; nil for one outside it.
    private func path(_ file: SiteFileName?) -> String? {
        guard let address = file?.address.absoluteString, let found = address.range(of: "snowlightmap.com/data/") else {
            return nil
        }
        return String(address[found.upperBound...])
    }

    func testTheListNamesTheFourFilesByTheirPublishedNames() throws {
        let read = try XCTUnwrap(SiteFiles.decode(list("""
        "schools/details/index.json": "schools/details/index.0123456789.json",
        "schools/edition.json": "schools/edition.json",
        "schools/points.bin": "schools/points.abcdef0123.bin",
        "schools/schools.pmtiles": "schools/schools.9876543210.pmtiles",
        "search-index.bin": "search-index.ffffffffff.bin"
        """)))
        XCTAssertEqual(path(read.detailsIndex), "schools/details/index.0123456789.json")
        XCTAssertEqual(path(read.points), "schools/points.abcdef0123.bin")
        XCTAssertEqual(path(read.schoolTiles), "schools/schools.9876543210.pmtiles")
        XCTAssertEqual(path(read.searchIndex), "search-index.ffffffffff.bin")
        XCTAssertEqual(read.directory, DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2))
        XCTAssertEqual(path(SiteFiles.list), "files.json")
        XCTAssertEqual(SiteFiles.list?.address.scheme, "https")
    }

    func testAPathThatIsNotTheFilesOwnIsHadAsNone() throws {
        // Every one of these stands under the plain name "schools/points.bin".
        let refused = [
            "schools/points.012345678.bin", "schools/points.01234567890.bin", "schools/points.012345678G.bin",
            "schools/points.ABCDEF0123.bin", "schools/points.0123456789.json", "schools/points.0123456789bin",
            "schools/meta.0123456789.json", "../schools/points.bin", "/" + "schools/points.bin", "schools//points.bin",
            "schools/points.0123456789.bin?x=1", "schools/points.0123456789.bin#a", " schools/points.bin",
            "schools/points.0123456789.bin\\n", "//example.com/schools/points.bin", "schools/points%2E.bin", "",
            "schools/points.\u{FF10}123456789.bin",
        ]
        for published in refused {
            let read = try XCTUnwrap(SiteFiles.decode(list(#""schools/points.bin": "\#(published)", "search-index.bin": "search-index.bin""#)), published)
            XCTAssertNil(read.points, published)
            // The rest of the list stands.
            XCTAssertEqual(path(read.searchIndex), "search-index.bin", published)
        }
        XCTAssertNil(SiteFiles.decode(list(#""schools/points.bin": 3"#))?.points)
        XCTAssertNil(SiteFiles.decode(list(""))?.detailsIndex)
    }

    func testWhatIsNotTheListIsRefused() {
        let whole = list(#""search-index.bin": "search-index.bin""#)
        XCTAssertNotNil(SiteFiles.decode(whole))
        // Half a file, at every length, is no list.
        for length in 0..<whole.count {
            XCTAssertNil(SiteFiles.decode(whole.prefix(length)))
        }
        XCTAssertNil(SiteFiles.decode(list("", version: "2")))
        XCTAssertNil(SiteFiles.decode(Data("<!doctype html><title>Not found</title>".utf8)))
        XCTAssertNil(SiteFiles.decode(Data(#"{"schema_version": 1, "directory": null, "files": {}}"#.utf8)))
        XCTAssertNil(SiteFiles.decode(Data(#"{"schema_version": 1, "directory": \#(stamp), "files": []}"#.utf8)))
    }

    func testAShardsNameIsTheSitesPattern() {
        XCTAssertEqual(path(SiteFileName(shard: "12.0123456789.json")), "schools/details/12.0123456789.json")
        XCTAssertEqual(path(SiteFileName(shard: "0.json")), "schools/details/0.json")
        for name in ["", ".json", "a.json", "12", "12.json\n", "12.012345678.json", "12.0123456789json", "12..json", "../0.json", "0.0123456789.json.json", "\u{0661}.json", "0/1.json"] {
            XCTAssertNil(SiteFileName(shard: name), name)
        }
    }
}
