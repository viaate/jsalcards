import XCTest
import Foundation
@testable import SnowlightCore

/// The app's one-pass read of a file's JSON (Files/JSONReader.swift, LEAD-RULINGS R30) gives
/// what JSONDecoder gave, the read it replaced, kept here alone as the judge: the same value,
/// every number to the bit and every text to the byte, or a refusal where that refused. Over
/// every golden family, every fixture, a predictions file of today's size, files made from a
/// seed and those files and the fixtures mutated, and numbers of every length. Exact ties
/// between two Doubles written with zeros after them, and numbers next to such ties of every
/// count of significant digits from 20 to 801, are each held to the Double worked out here;
/// those Swift's own `Double(_:)` is not handed (LEAD-RULINGS R33: more than 19 significant
/// digits, or below 1e-307) the reader works out itself. A table of the edge cases says what
/// each reads as, and the reader is held to it alone; the judge is held to it apart
/// (`testJSONDecoderStillReadsTheEdgeCasesAsTheTableSays`), so a change in the runner's
/// Foundation shows there as that. Where the site's own read differs, the table says so; the
/// app keeps the read it had.
final class JSONReadTests: XCTestCase {
    /// Every golden family, read whole by both.
    func testEveryGoldenFamilyReadsAsJSONDecoderReadIt() throws {
        let folder = try XCTUnwrap(GoldenFile.folder(), "the golden files are not in the test bundle")
        let names = try GoldenFile.familyNames()
        XCTAssertGreaterThanOrEqual(names.count, 26)
        var sizes = 0
        for name in names {
            let data = try Data(contentsOf: folder.appendingPathComponent(name + ".json", isDirectory: false))
            sizes += data.count
            let judged = try XCTUnwrap(JSONDecoderRead.read(data), "\(name).json")
            XCTAssertTrue(sameRead(JSONValue.read(data), judged), "\(name).json reads differently")
        }
        XCTAssertGreaterThan(sizes, 3_000_000)
        let rules = try FixtureFile.data("rules-version.json")
        XCTAssertTrue(sameRead(JSONValue.read(rules), try XCTUnwrap(JSONDecoderRead.read(rules))))
    }

    /// Every copy of the pipeline's files and every tour fixture, read by both, and what the app
    /// makes of them: the same checked file, and from a tour fixture the same input and model.
    func testEveryFixtureReadsAsJSONDecoderReadItWithTheSameModel() throws {
        let site = try FixtureFiles.paths(under: "site")
        let tour = try FixtureFiles.paths(under: "tour")
        XCTAssertGreaterThanOrEqual(site.count, 10)
        XCTAssertGreaterThanOrEqual(tour.count, 4)
        var predictions = 0
        var closings = 0
        for path in site + tour {
            let data = try FixtureFile.data(path)
            let judged = try XCTUnwrap(JSONDecoderRead.read(data), path)
            let read = JSONValue.read(data)
            XCTAssertTrue(sameRead(read, judged), "\(path) reads differently")
            if let file = parsePredictions(judged) {
                predictions += 1
                XCTAssertEqual(parsePredictions(read), file, path)
            }
            if let file = parseClosings(judged) {
                closings += 1
                XCTAssertEqual(parseClosings(read), file, path)
            }
            XCTAssertEqual(parseSeason(read), parseSeason(judged), path)
        }
        XCTAssertGreaterThanOrEqual(predictions, 2)
        XCTAssertGreaterThanOrEqual(closings, 3)
        for path in tour where path == "tour/tour-map-lights.json" {
            // The map's fixture is read into the map's input, not My School's.
            let data = try FixtureFile.data(path)
            let made = try XCTUnwrap(MapLiveInput.decode(data), path)
            let judged = try XCTUnwrap(MapLiveInput.decode(read: JSONDecoderRead.read(data)), path)
            XCTAssertEqual(mapLive(made), mapLive(judged), path)
            XCTAssertFalse(mapLive(made).lights.isEmpty, path)
        }
        for path in tour where path == "tour/tour-map-shard.json" {
            // The schools a tap on that map opens: a shard of the school details.
            let data = try FixtureFile.data(path)
            let made = try XCTUnwrap(parseShard(JSONValue.read(data)), path)
            XCTAssertEqual(made, parseShard(JSONDecoderRead.read(data)), path)
        }
        // A group of friends (Tour/TourFriends.swift) is no school's file: each is read as the book it is.
        for path in tour where path.hasPrefix("tour/tour-friends-") {
            XCTAssertNotNil(FriendsBook.decode(try FixtureFile.data(path)), path)
        }
        // Nor is what is made up of how easily schools close: one file for each place of the scale.
        let habits = try FixtureFile.data("tour/tour-habits.json")
        XCTAssertEqual(JSONValue.read(habits), JSONDecoderRead.read(habits))
        for path in tour where !path.hasPrefix("tour/tour-map-") && !path.hasPrefix("tour/tour-friends-") && path != "tour/tour-habits.json" {
            let data = try FixtureFile.data(path)
            let made = try XCTUnwrap(MySchoolInput.decode(data, viewerZone: nil), path)
            let judged = try XCTUnwrap(MySchoolInput.decode(read: JSONDecoderRead.read(data), viewerZone: nil), path)
            XCTAssertTrue(sameInput(made, judged), path)
            XCTAssertEqual(mySchoolModel(made), mySchoolModel(judged), path)
        }
    }

    /// A predictions file of today's size, built from tour-chance as the tour's measure builds
    /// it (TodaysFile), read by both: the same value, the same checked file of 18,227 districts,
    /// and the same model, which has the fixture's chance (the file was taken).
    func testAFileOfTodaysSizeReadsAsJSONDecoderReadIt() throws {
        let built = try XCTUnwrap(TodaysFile.build(from: try FixtureFile.data("tour/tour-chance.json")))
        XCTAssertEqual(built.districts, 18_227)
        XCTAssertGreaterThan(built.fileBytes, 4_300_000)
        XCTAssertLessThan(built.fileBytes, 4_450_000)
        let judged = try XCTUnwrap(JSONDecoderRead.read(built.fixture))
        let read = try XCTUnwrap(JSONValue.read(built.fixture))
        XCTAssertTrue(sameRead(read, judged))
        let file = try XCTUnwrap(parsePredictions(judged.fields?["predictions"]))
        XCTAssertEqual(file.districts.count, 18_227)
        XCTAssertEqual(parsePredictions(read.fields?["predictions"]), file)
        let made = try XCTUnwrap(MySchoolInput.decode(built.fixture, viewerZone: nil))
        let fromJudged = try XCTUnwrap(MySchoolInput.decode(read: judged, viewerZone: nil))
        XCTAssertTrue(sameInput(made, fromJudged))
        let model = mySchoolModel(made)
        XCTAssertNotNil(model.chance)
        XCTAssertEqual(model, mySchoolModel(fromJudged))
    }

    /// Files made from a seed: every kind of value, numbers of every form (a minus zero, too large,
    /// rounding to zero, below the smallest normal, more digits than a Double holds, long ones
    /// whose whole part, fraction's leading zeros, fraction digits, zeros or nines after those and
    /// exponent's leading zeros each have up to 1,100 digits, exact ties between two Doubles with
    /// zeros after them to 700 to 1,100 bytes, malformed), text with every escape, surrogate pairs
    /// and lone halves, UTF-8 of every length and bytes that are not UTF-8, keys that repeat or
    /// that Unicode deems equal, space of every kind, a comma after a last item, a byte order mark,
    /// UTF-16 and UTF-32.
    func testMadeFilesReadAsJSONDecoderReadThem() {
        var maker = MadeFiles(seed: 0x5EED_2026_1213)
        var taken = 0
        var refused = 0
        var differ: [String] = []
        for _ in 0..<20_000 {
            let bytes = maker.file()
            let judged = JSONDecoderRead.read(Data(bytes))
            if judged == nil {
                refused += 1
            } else {
                taken += 1
            }
            if sameRead(JSONValue.read(Data(bytes)), judged) == false {
                differ.append(shown(bytes))
            }
        }
        XCTAssertEqual(differ, [], "\(differ.count) of 20,000 made files read differently")
        // The made files hold both kinds, many of each, and many exact ties.
        XCTAssertGreaterThan(taken, 15_000)
        XCTAssertGreaterThan(refused, 4_000)
        XCTAssertGreaterThan(maker.ties, 60)
    }

    /// The fixtures and made files cut short at each place (every place in a file of up to
    /// 1,500 bytes, 200 places in a longer one) and changed by one byte, inserted, removed,
    /// swapped or repeated, from an alphabet of the bytes JSON turns on: always the same value
    /// or the same refusal.
    func testMutatedFilesReadAsJSONDecoderReadThem() throws {
        var seeds: [[UInt8]] = []
        for path in try FixtureFiles.paths(under: "site") + FixtureFiles.paths(under: "tour") {
            seeds.append([UInt8](try FixtureFile.data(path)))
        }
        var maker = MadeFiles(seed: 0x0A17_E4ED)
        while seeds.count < 64 {
            let made = maker.file()
            if JSONDecoderRead.read(Data(made)) != nil {
                seeds.append(made)
            }
        }
        var mutator = Seeded(0xC0FFEE)
        var files = 0
        var taken = 0
        var differ: [String] = []
        func judge(_ bytes: [UInt8]) {
            files += 1
            let judged = JSONDecoderRead.read(Data(bytes))
            if judged != nil {
                taken += 1
            }
            if sameRead(JSONValue.read(Data(bytes)), judged) == false, differ.count < 10 {
                differ.append(shown(bytes))
            }
        }
        for seed in seeds {
            let cuts = seed.count <= 1_500 ? Array(0..<seed.count) : (0..<200).map { $0 * seed.count / 200 }
            for cut in cuts {
                judge(Array(seed[0..<cut]))
            }
            for _ in 0..<250 {
                judge(mutator.mutated(seed))
            }
        }
        XCTAssertEqual(differ, [], "mutated files read differently")
        XCTAssertGreaterThan(files, 20_000)
        XCTAssertGreaterThan(taken, 500)
    }

    /// Numbers of every length, made from a seed, read by both: whole parts and fractions of
    /// up to 20,000 digits, zeros leading a fraction or trailing it, an exponent of every size
    /// or none, so that most fall in a Double's reach, some past it and some rounding to zero.
    /// JSONDecoder hands any length to strtod; the reader works out any of more than 19
    /// significant digits itself, keeping 800 of them and whether any after those is not 0.
    func testNumbersOfEveryLengthReadAsJSONDecoderReadThem() {
        var seeded = Seeded(0x0104_6E06)
        var long = 0
        var past = 0
        var taken = 0
        var differ: [String] = []
        for _ in 0..<600 {
            let number = LongNumbers.made(&seeded)
            if number.count > 768 {
                long += 1
            }
            if number.count > 16_384 {
                past += 1
            }
            let data = Data([0x5B] + number + [0x5D])
            let judged = JSONDecoderRead.read(data)
            if judged != nil {
                taken += 1
            }
            if sameRead(JSONValue.read(data), judged) == false, differ.count < 10 {
                differ.append(String(decoding: number.prefix(60), as: UTF8.self) + "... (\(number.count) bytes)")
            }
        }
        XCTAssertEqual(differ, [], "numbers read differently")
        // Most past 768 bytes, many past 16,384; most taken, some refused.
        XCTAssertGreaterThan(long, 300)
        XCTAssertGreaterThan(past, 100)
        XCTAssertGreaterThan(taken, 450)
        XCTAssertLessThan(taken, 580)
    }

    /// Exact ties, the points halfway between two Doubles next to each other (normal and
    /// subnormal, of either sign, the named edges among them), written with zeros after their
    /// digits to 700 to 1,100 bytes: each reads as the even one of the two Doubles, as strtod
    /// rounds it, and is refused where that is 0 or past the largest Double, as JSONDecoder
    /// refused both. The answers are worked out here, not by the runner's Foundation. Swift
    /// 6.4.3's own `Double(_:)` rounds a tie written with more than 768 digits, the zeros
    /// counted, away from zero, so it misreads those whose even Double is the one nearer zero;
    /// the reader hands it none of more than 19 significant digits (`JSONReader.handedToSwift`).
    func testExactTiesWithZerosAfterThemReadAsTheEvenDouble() {
        var seeded = Seeded(0x7E57_0768)
        var differ: [String] = []
        var atMost768Bytes = 0
        var turnedBySwift64 = 0
        var pastAKilobyte = 0
        var negative = 0
        var subnormal = 0
        var refused = 0
        for _ in 0..<600 {
            let tie = ExactTies.made(&seeded)
            let bytes = Array(tie.text.utf8)
            if bytes.count <= 768 {
                atMost768Bytes += 1
            }
            // Those Swift 6.4.3's `Double(_:)` reads wrongly as written: past 768 digits, where
            // the even one is the nearer to zero (the farther one it reads is right otherwise).
            if tie.digits > 768, tie.evenIsNearerZero {
                turnedBySwift64 += 1
            }
            if bytes.count > 1_024 {
                pastAKilobyte += 1
            }
            if bytes.first == 0x2D {
                negative += 1
            }
            if tie.subnormal {
                subnormal += 1
            }
            if tie.reads == nil {
                refused += 1
            }
            if sameRead(JSONValue.read(Data(bytes)), tie.reads.map { JSONValue.number($0) }) == false, differ.count < 10 {
                differ.append(String(decoding: bytes.prefix(60), as: UTF8.self) + "... (\(bytes.count) bytes, \(tie.digits) digits)")
            }
        }
        XCTAssertEqual(differ, [], "ties read otherwise than to the even Double")
        // Every side of the bounds, both signs, both kinds, and some refused.
        XCTAssertGreaterThan(atMost768Bytes, 30)
        XCTAssertGreaterThan(turnedBySwift64, 150)
        XCTAssertGreaterThan(pastAKilobyte, 50)
        XCTAssertGreaterThan(negative, 200)
        XCTAssertGreaterThan(subnormal, 80)
        XCTAssertGreaterThan(refused, 5)
    }

    /// An exponent too large for a Double whose low digits would come back into a Double's
    /// reach were it held modulo a large number (10^9 + 7, 2^31, 2^32, 2^63 or 2^64, as a parse
    /// that wraps would hold it: so 1,000,000,012 would be 5, and 18,446,744,073,709,551,611
    /// would be -5 in 64 bits), on numbers of more than 19 significant digits, which the reader
    /// works out itself from the exponent it parsed, and on short ones: refused, as JSONDecoder
    /// refused it (past the largest Double, or rounding to 0 from digits not all 0), or 0 where
    /// every digit is 0.
    func testAnExponentThatWouldWrapReadsAsJSONDecoderReadIt() {
        let exponents = [
            "1000000012", "1000000307", "2000000019", "1000000007", "2147483653", "2147483948",
            "4294967301", "4294967596", "4294967291", "9223372036854775813", "9223372036854776108",
            "18446744073709551621", "18446744073709551916", "18446744073709551611", "18446744073709551286",
            "36893488147419103237",
        ]
        let long = [
            "0." + String(repeating: "1", count: 800),
            "-" + String(repeating: "9", count: 900) + "." + String(repeating: "9", count: 200),
            "0." + String(repeating: "0", count: 2_000) + "1",
            "1." + String(repeating: "0", count: 1_100) + "1",
        ]
        let zero = "-0." + String(repeating: "0", count: 800)
        var cases = 0
        var differ: [String] = []
        for exponent in exponents {
            for sign in ["", "+", "-"] {
                for mantissa in long + [zero, "1", "-2.5", "0"] {
                    let number = mantissa + "e" + sign + exponent
                    // Every digit 0 reads as a zero (with its sign); any other is refused.
                    let isZero = mantissa == zero || mantissa == "0"
                    let expected: JSONValue? = isZero ? .number(mantissa == zero ? -0.0 : 0) : nil
                    let data = Data(("[" + number + "]").utf8)
                    let read = JSONValue.read(data)
                    cases += 1
                    if sameRead(read, JSONDecoderRead.read(data)) == false || sameRead(read, expected.map { .array([$0]) }) == false {
                        differ.append(String(mantissa.prefix(12)) + "...e" + sign + exponent)
                    }
                }
            }
        }
        XCTAssertEqual(differ, [], "exponents past a wrap read otherwise than JSONDecoder read them")
        XCTAssertEqual(cases, 16 * 3 * 8)
    }

    /// The reader keeps more significant digits than any point halfway between two Doubles has
    /// (`JSONReader.keptDigits`), so a number it cuts short lies on the same side of each such
    /// point as the whole number. Such a point is an odd whole number below 2^54 times 2 to some
    /// power: from 2^0 up it is a whole number below 2^1024, of at most 309 digits; below that,
    /// times 2^-k, its digits are those of the odd number times 5^k, with k at most 1,075, so it
    /// has at most as many as (2^54 - 1) x 5^1075, worked out here digit by digit: 768, as does
    /// the point halfway from the largest subnormal to the smallest normal, (2^53 - 1) x 2^-1075.
    func testTheReaderKeepsMoreDigitsThanAnyTieHas() {
        let most = Written.exactDigits((UInt64(1) << 54) - 1, fives: 1_075).utf8.count
        XCTAssertEqual(most, 768)
        XCTAssertEqual(Written.exactDigits((UInt64(1) << 53) - 1, fives: 1_075).utf8.count, 768)
        XCTAssertEqual(Written.exactDigits((UInt64(1) << 54) - 1, twos: 970).utf8.count, 309)
        XCTAssertGreaterThan(JSONReader.keptDigits, most)
        XCTAssertEqual(JSONReader.keptDigits, 800)
    }

    /// Swift's `Double(_:)` is handed only numbers of at most 19 significant digits whose first
    /// is in the place of 1e-307 or more (LEAD-RULINGS R33): there Swift 6.4.3's parser was found
    /// right on every number tried (ios/README.md), and nowhere else. 19 nines fit one UInt64;
    /// 1e-307 is above 2^-1020, so no number handed rounds into the two lowest binades of normal
    /// Doubles, where 6.4.3 misreads some of those that round to 2^-1021. Every other number the
    /// reader works out itself; either side of each bound reads right.
    func testSwiftsDoubleIsHandedOnlyNumbersOfAtMost19DigitsFrom1eMinus307() {
        XCTAssertEqual(JSONReader.swiftDigits, 19)
        XCTAssertEqual(JSONReader.swiftLeast, -307)
        XCTAssertEqual(UInt64("9999999999999999999"), 9_999_999_999_999_999_999)
        XCTAssertGreaterThan(1e-307, Double(sign: .plus, exponent: -1_020, significand: 1))
        for (digits, lead, handed) in [
            (1, 0, true), (19, 0, true), (19, -307, true), (19, 308, true), (1, -307, true),
            (20, 0, false), (20, -307, false), (19, -308, false), (1, -308, false), (800, 0, false), (20, 308, false),
        ] {
            XCTAssertEqual(JSONReader.handedToSwift(digits: digits, lead: lead), handed, "\(digits) digits from 10^\(lead)")
        }
    }

    /// Numbers next to the points halfway between two Doubles, of every count of significant
    /// digits from 20 to 801 (`NearTies`): each point itself, with zeros after it to that many
    /// digits, read as the even Double, and numbers just above and just below it, of that many
    /// digits, read as the Double above and the one below; normal and subnormal, near the
    /// smallest normal, the largest Double and 1, and named edges, a kind for each count in
    /// turn and every kind from 790 digits on, about the 800 the reader keeps; of either sign,
    /// in four forms. The answers come from how each number is made, not from any parser. All
    /// but a few have more than 19 significant digits or lie below 1e-307, so the reader works
    /// them out itself.
    func testNearTiesOfEveryDigitCountReadAsTheirDouble() {
        var seeded = Seeded(0x0EA2_7E5D)
        let pool = NearTies.pool(&seeded)
        var differ: [String] = []
        var made = 0
        var sides = [0, 0, 0]
        var byKind = [Int](repeating: 0, count: NearTies.kinds)
        var ownPath = 0
        var cutShort = 0
        var pastTies = 0
        var negative = 0
        var refused = 0
        for count in 20...801 {
            var numbers: [NearTie] = []
            for kind in count >= 790 ? Array(0..<NearTies.kinds) : [count % NearTies.kinds] {
                numbers += NearTies.made(&seeded, pool: pool, count: count, kind: kind)
            }
            for near in numbers {
                made += 1
                sides[near.side + 1] += 1
                byKind[near.kind] += 1
                if !JSONReader.handedToSwift(digits: near.digits, lead: near.lead) {
                    ownPath += 1
                }
                if near.digits > JSONReader.keptDigits {
                    cutShort += 1
                }
                if near.digits > 768 {
                    pastTies += 1
                }
                if near.text.hasPrefix("-") {
                    negative += 1
                }
                if near.reads == nil {
                    refused += 1
                }
                let read = JSONValue.read(Data(("[" + near.text + "]").utf8))
                if sameRead(read, near.reads.map { .array([.number($0)]) }) == false, differ.count < 10 {
                    differ.append(String(near.text.prefix(60)) + "... (\(near.text.utf8.count) bytes, \(near.digits) digits)")
                }
            }
        }
        XCTAssertEqual(differ, [], "numbers next to a tie read otherwise than as their Double")
        // Every kind, each side, both signs, past the digits kept and the digits of any tie.
        XCTAssertGreaterThan(made, 2_000)
        XCTAssertGreaterThan(sides[0], 800)
        XCTAssertGreaterThan(sides[1], 350)
        XCTAssertGreaterThan(sides[2], 800)
        XCTAssertGreaterThan(byKind.min() ?? 0, 250)
        XCTAssertGreaterThan(ownPath, 2_000)
        XCTAssertGreaterThan(cutShort, 10)
        XCTAssertGreaterThan(pastTies, 150)
        XCTAssertGreaterThan(negative, 950)
        XCTAssertGreaterThan(refused, 150)
    }

    /// The edge cases, each read by the app as the table says. The table is the reader's own,
    /// whatever the runner's Foundation: a change here is a change in what the app reads.
    func testTheEdgeCasesReadAsTheTableSays() {
        let cases = EdgeCases.all()
        XCTAssertGreaterThan(cases.count, 120)
        for (name, bytes, expected) in cases {
            XCTAssertTrue(sameRead(JSONValue.read(Data(bytes)), expected), "the app: \(name)")
        }
    }

    /// The same table read by the judge: JSONDecoder read every edge case as the app does. Where
    /// this fails and nothing of the app changed, the runner's Foundation reads otherwise than
    /// it did (ios/README.md, "How a file's bytes are read", says what to do). On Apple's
    /// platforms the rows that stop Apple's own strtod, and with it this process, are handed to
    /// JSONDecoder in a child process instead (`JSONReadTestsAppleStops`): no row is left out.
    func testJSONDecoderStillReadsTheEdgeCasesAsTheTableSays() {
        let here = EdgeCases.judgedHere()
        XCTAssertEqual(here.count, EdgeCases.all().count - (judgeReadsNumbersWithApplesStrtod ? EdgeCases.stopApplesStrtod().count : 0))
        for (name, bytes, expected) in here {
            XCTAssertTrue(sameRead(JSONDecoderRead.read(Data(bytes)), expected), "JSONDecoder: \(name)")
        }
    }

    /// At most 512 lists and objects one inside another, as JSONDecoder allowed; far deeper is
    /// refused, never a crash: the reader keeps what is open in arrays of its own.
    func testNestingIsReadTo512AndRefusedBeyondWithNoCrash() {
        for (depth, reads) in [(511, true), (512, true), (513, false)] {
            let lists = Data((String(repeating: "[", count: depth) + String(repeating: "]", count: depth)).utf8)
            let objects = Data((String(repeating: "{\"a\":", count: depth) + "1" + String(repeating: "}", count: depth)).utf8)
            let mixed = Data((String(repeating: "[{\"a\":", count: depth / 2) + String(repeating: "[", count: depth % 2) + "0" + String(repeating: "]", count: depth % 2) + String(repeating: "}]", count: depth / 2)).utf8)
            // In the value of a repeated key, which is read too, the object around it counts.
            let repeated = Data(("{\"a\":1,\"a\":" + String(repeating: "[{\"b\":", count: (depth - 1) / 2) + String(repeating: "[", count: (depth - 1) % 2) + "0" + String(repeating: "]", count: (depth - 1) % 2) + String(repeating: "}]", count: (depth - 1) / 2) + "}").utf8)
            for (kind, data) in [("lists", lists), ("objects", objects), ("both", mixed), ("a repeated key's value", repeated)] {
                let judged = JSONDecoderRead.read(data)
                XCTAssertEqual(judged != nil, reads, "JSONDecoder: \(depth) \(kind)")
                XCTAssertTrue(sameRead(JSONValue.read(data), judged), "\(depth) \(kind)")
            }
        }
        for depth in [100_000, 1_000_000] {
            XCTAssertNil(JSONValue.read(Data((String(repeating: "[", count: depth) + String(repeating: "]", count: depth)).utf8)))
            XCTAssertNil(JSONValue.read(Data(String(repeating: "{\"a\":[", count: depth).utf8)))
            XCTAssertNil(JSONValue.read(Data(("{\"a\":1,\"a\":" + String(repeating: "[", count: depth) + String(repeating: "]", count: depth) + "}").utf8)))
        }
    }

    /// The slow read cannot come back unseen: SnowlightCore's JSONValue is not Decodable, so no
    /// JSONDecoder can make one there (JSONDecoderRead, below, is the tests' own).
    func testTheAppsJSONValueIsNotDecodable() {
        let kind: Any.Type = JSONValue.self
        XCTAssertFalse(kind is Decodable.Type)
    }
}

// MARK: - The judge, and the comparison

/// The read the app had until route step 3's measure (LEAD-RULINGS R30): JSONDecoder, trying
/// a null, a Bool, a Double, a String, a list and an object in turn on every value. Kept here
/// alone, as the judge of the one-pass read.
struct JSONDecoderRead: Decodable {
    let value: JSONValue

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            value = .null
        } else if let made = try? container.decode(Bool.self) {
            value = .bool(made)
        } else if let made = try? container.decode(Double.self) {
            value = .number(made)
        } else if let made = try? container.decode(String.self) {
            value = .string(made)
        } else if let made = try? container.decode([JSONDecoderRead].self) {
            value = .array(made.map { $0.value })
        } else {
            value = .object(try container.decode([String: JSONDecoderRead].self).mapValues { $0.value })
        }
    }

    /// A file read by JSONDecoder as swift-foundation's read it to its 6.2 releases, on every
    /// Foundation: with a key strategy other than the default, every `[String: X]` is read by
    /// decoding each of its values, a repeated key's later one too, and keeping the first, as
    /// 6.2 read it with any strategy. From 6.3, the default strategy passes that later value
    /// over unread (swift-foundation 97b4581). The strategy turns no key here, since a
    /// JSONDecoderRead has no keyed fields, and it hands back the key it is given.
    static func read(_ data: Data) -> JSONValue? {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .custom { path in path.last ?? JudgeKey(stringValue: "") }
        return (try? decoder.decode(JSONDecoderRead.self, from: data))?.value
    }
}

/// A key of the judge's own, for its key strategy.
private struct JudgeKey: CodingKey {
    let stringValue: String

    var intValue: Int? {
        return nil
    }

    init(stringValue: String) {
        self.stringValue = stringValue
    }

    init?(intValue: Int) {
        return nil
    }
}

/// Whether two reads are the same: both refused, or the same kinds throughout, every number
/// the same to the bit (a minus zero is not a zero), every text and key the same UTF-8 bytes
/// (Swift's own `==` calls text equal that Unicode deems equal).
func sameRead(_ one: JSONValue?, _ other: JSONValue?) -> Bool {
    switch (one, other) {
    case (.none, .none):
        return true
    case (.some(let left), .some(let right)):
        return sameValue(left, right)
    default:
        return false
    }
}

private func sameValue(_ one: JSONValue, _ other: JSONValue) -> Bool {
    switch (one, other) {
    case (.null, .null):
        return true
    case (.bool(let left), .bool(let right)):
        return left == right
    case (.number(let left), .number(let right)):
        return left.bitPattern == right.bitPattern
    case (.string(let left), .string(let right)):
        return left.utf8.elementsEqual(right.utf8)
    case (.array(let left), .array(let right)):
        guard left.count == right.count else {
            return false
        }
        for (item, match) in zip(left, right) where sameValue(item, match) == false {
            return false
        }
        return true
    case (.object(let left), .object(let right)):
        guard left.count == right.count else {
            return false
        }
        var byBytes: [[UInt8]: JSONValue] = [:]
        for (key, value) in right {
            byBytes[Array(key.utf8)] = value
        }
        for (key, value) in left {
            guard let match = byBytes[Array(key.utf8)], sameValue(value, match) else {
                return false
            }
        }
        return true
    default:
        return false
    }
}

/// Whether two inputs hold the same files, school, record, clocks and moment.
private func sameInput(_ one: MySchoolInput, _ other: MySchoolInput) -> Bool {
    return one.closings == other.closings && one.predictions == other.predictions && one.season == other.season
        && one.school == other.school && one.record == other.record && one.schoolZone == other.schoolZone
        && one.viewerZone == other.viewerZone && one.now == other.now
}

/// A file's bytes as a failure says them: the first 160, as Swift escapes them.
private func shown(_ bytes: [UInt8]) -> String {
    return String(decoding: bytes.prefix(160), as: UTF8.self).debugDescription + " (\(bytes.count) bytes: \(bytes.prefix(24).map { String($0, radix: 16) }.joined(separator: " ")))"
}

// MARK: - The edge cases

/// The edge cases, each with what the app reads, and JSONDecoder read (in its name, where the
/// site's `response.json()` reads otherwise; ios/README.md has the whole list of those).
enum EdgeCases {
    static func all() -> [(String, [UInt8], JSONValue?)] {
        return short() + numbersInFull() + stopApplesStrtod()
    }

    /// The rows JSONDecoder is handed in the tests' own process: every one, but on Apple's
    /// platforms those that stop Apple's strtod, which `JSONReadTestsAppleStops` hands it in a
    /// child process.
    static func judgedHere() -> [(String, [UInt8], JSONValue?)] {
        return judgeReadsNumbersWithApplesStrtod ? short() + numbersInFull() : all()
    }

    private static func short() -> [(String, [UInt8], JSONValue?)] {
        let cases: [(String, [UInt8], JSONValue?)] = [
            // Numbers: whole, decimal, exponent, minus zero, rounding.
            ("a whole number", Array("1".utf8), .number(1)),
            ("a minus zero keeps its sign", Array("-0".utf8), .number(-0.0)),
            ("a minus zero with an exponent", Array("-0e1".utf8), .number(-0.0)),
            ("a zero with a huge exponent", Array("0.000e-999".utf8), .number(0)),
            // JSONDecoder's check of a zero (isTrueZero) reads its last one to three bytes last to
            // first: where a digit 1 to 9 after the `e` falls there, the zero was refused.
            ("a zero with exponent 0", Array("0e0".utf8), .number(0)),
            ("a zero with exponent 1 (the site: 0)", Array("0e1".utf8), nil),
            ("a zero with a point and exponent 5", Array("0.0e5".utf8), .number(0)),
            ("a zero with two places and exponent 5 (the site: 0)", Array("0.00e5".utf8), nil),
            ("a minus zero with a point and exponent 5 (the site: -0)", Array("-0.0e5".utf8), nil),
            ("a zero with exponent 1 in a list", Array("[0e1]".utf8), nil),
            ("a decimal", Array("0.1".utf8), .number(0.1)),
            ("an exponent, either case, either sign", Array("[1E2,1e+2,1e-2]".utf8), .array([.number(100), .number(100), .number(0.01)])),
            ("past 2^53, rounded to even", Array("9007199254740993".utf8), .number(9_007_199_254_740_992)),
            ("16 digits and a point, their digits past 2^53: not one division", Array("91399620.84340797".utf8), .number(91_399_620.843_407_97)),
            ("another, negative", Array("-944608837.2433843".utf8), .number(-944_608_837.243_384_3)),
            ("more digits than a Double holds", Array("123456789012345678901234567890".utf8), .number(1.2345678901234568e29)),
            ("the largest Double", Array("1.7976931348623157e308".utf8), .number(Double.greatestFiniteMagnitude)),
            ("below the smallest normal", Array("4.9e-324".utf8), .number(Double.leastNonzeroMagnitude)),
            // The site reads these as Infinity and 0; JSONDecoder refused the whole file.
            ("too large (the site: Infinity)", Array("1e400".utf8), nil),
            ("too large, rounding up to infinity", Array("1.7976931348623159e308".utf8), nil),
            ("too large and negative", Array("-1e400".utf8), nil),
            ("rounding to zero (the site: 0)", Array("1e-400".utf8), nil),
            ("rounding to zero below the smallest", Array("2e-324".utf8), nil),
            ("a value too large in a part not read", Array("{\"a\":1,\"why\":[1e400]}".utf8), nil),
            ("a leading zero", Array("01".utf8), nil),
            ("a point with no digit after", Array("1.".utf8), nil),
            ("a point with no digit before", Array(".5".utf8), nil),
            ("a plus", Array("+1".utf8), nil),
            ("an exponent with no digit", Array("1e".utf8), nil),
            ("a point before an exponent", Array("1.e5".utf8), nil),
            ("a minus alone", Array("-".utf8), nil),
            ("hex", Array("0x10".utf8), nil),
            ("Infinity", Array("Infinity".utf8), nil),
            ("NaN", Array("NaN".utf8), nil),
            // Text: escapes, UTF-8, surrogates.
            ("every short escape", Array("\"\\\"\\\\\\/\\b\\f\\n\\r\\t\"".utf8), .string("\"\\/\u{08}\u{0C}\n\r\t")),
            ("a \\u escape, either case", Array("[\"\\u00e9\",\"\\u00E9\"]".utf8), .array([.string("\u{00E9}"), .string("\u{00E9}")])),
            ("a surrogate pair", Array("\"\\ud83d\\ude00\"".utf8), .string("\u{1F600}")),
            ("an escaped zero", Array("\"\\u0000\"".utf8), .string("\u{0000}")),
            ("UTF-8 of every length", Array("\"a\u{00E9}\u{20AC}\u{1F600}\"".utf8), .string("a\u{00E9}\u{20AC}\u{1F600}")),
            ("a decomposed letter kept as it is", Array("\"e\u{0301}\"".utf8), .string("e\u{0301}")),
            ("a delete byte, which is no control character", [0x22, 0x7F, 0x22], .string("\u{7F}")),
            // The site keeps a lone surrogate, and reads bytes that are not UTF-8 as U+FFFD.
            ("a lone high surrogate (the site keeps it)", Array("\"\\ud800\"".utf8), nil),
            ("a lone low surrogate", Array("\"\\udc00\"".utf8), nil),
            ("a high surrogate before a letter", Array("\"\\ud800a\"".utf8), nil),
            ("a high surrogate before an escaped letter", Array("\"\\ud800\\u0041\"".utf8), nil),
            ("a byte that is not UTF-8 (the site: U+FFFD)", [0x22, 0xFF, 0x22], nil),
            ("an overlong form", [0x22, 0xC0, 0xAF, 0x22], nil),
            ("a surrogate written in UTF-8", [0x22, 0xED, 0xA0, 0x80, 0x22], nil),
            ("a sequence cut short", [0x22, 0xE2, 0x82, 0x22], nil),
            ("a control character", [0x22, 0x1F, 0x22], nil),
            ("a raw line feed", [0x22, 0x0A, 0x22], nil),
            ("an escape JSON has not", Array("\"\\a\"".utf8), nil),
            ("a \\u escape with a letter that is no hex digit", Array("\"\\u12G4\"".utf8), nil),
            ("a \\u escape cut short", Array("\"\\u12\"".utf8), nil),
            // Keys: null against no key; the first of two same keys (the site: the last).
            ("a null is kept apart from no key", Array("{\"a\":null}".utf8), .object(["a": .null])),
            ("an empty key", Array("{\"\":1}".utf8), .object(["": .number(1)])),
            ("two same keys: the first (the site: the last)", Array("{\"a\":1,\"a\":2}".utf8), .object(["a": .number(1)])),
            ("two same keys, the second null", Array("{\"a\":1,\"a\":null}".utf8), .object(["a": .number(1)])),
            ("two same keys, the second another kind", Array("{\"a\":1,\"a\":\"x\"}".utf8), .object(["a": .number(1)])),
            ("an escaped key the same as another", Array("{\"a\":1,\"\\u0061\":2}".utf8), .object(["a": .number(1)])),
            ("two same keys, the second with a comma after its last item", Array("{\"a\":1,\"a\":[1,],}".utf8), .object(["a": .number(1)])),
            // The later one's value is read as any other: one the app refuses anywhere refuses the
            // file. (From swift-foundation 6.3, JSONDecoder with its default keys passed it over
            // unread, and took all of these but the last six.)
            ("two same keys, the second too large (the site: Infinity)", Array("{\"a\":1,\"a\":1e400}".utf8), nil),
            ("two same keys, the first too large", Array("{\"a\":1e400,\"a\":1}".utf8), nil),
            ("two same keys, the second a zero JSONDecoder's check misread", Array("{\"a\":1,\"a\":0e1}".utf8), nil),
            ("two same keys, the second a lone surrogate (the site keeps it)", Array("{\"a\":1,\"a\":\"\\ud800\"}".utf8), nil),
            ("two same keys, the second not UTF-8 (the site: U+FFFD)", [0x7B, 0x22, 0x61, 0x22, 0x3A, 0x31, 0x2C, 0x22, 0x61, 0x22, 0x3A, 0x22, 0xFF, 0x22, 0x7D], nil),
            ("two same keys, the second an escape JSON has not", Array("{\"a\":1,\"a\":\"\\x\"}".utf8), nil),
            ("two same keys, the second a control character", [0x7B, 0x22, 0x61, 0x22, 0x3A, 0x31, 0x2C, 0x22, 0x61, 0x22, 0x3A, 0x22, 0x01, 0x22, 0x7D], nil),
            ("two same keys, the second a leading zero", Array("{\"a\":1,\"a\":01}".utf8), nil),
            ("two same keys, the second a minus alone", Array("{\"a\":1,\"a\":-}".utf8), nil),
            ("two same keys, the second two points", Array("{\"a\":1,\"a\":1.2.3e+-}".utf8), nil),
            ("two same keys, the second a list of all that", Array("{\"a\":1,\"a\":[1.e5,\"\\x\",{\"\\ud800\":0e1,\"b\":2,\"b\":-},[]],\"c\":0}".utf8), nil),
            ("two same keys, the second a \\u cut by a quote", Array("{\"a\":1,\"a\":\"\\u12\"}".utf8), nil),
            ("two same keys, the second a word cut short", Array("{\"a\":1,\"a\":tru}".utf8), nil),
            ("two same keys, the second a list left open", Array("{\"a\":1,\"a\":[1,}".utf8), nil),
            ("two same keys, the second a key with no colon", Array("{\"a\":1,\"a\":{\"b\" 1}}".utf8), nil),
            ("two same keys, the second something after a number", Array("{\"a\":1,\"a\":1x}".utf8), nil),
            ("a later key not UTF-8 is read and refused", [0x7B, 0x22, 0x61, 0x22, 0x3A, 0x31, 0x2C, 0x22, 0xFF, 0x22, 0x3A, 0x31, 0x7D], nil),
            ("keys Unicode deems equal: one (the site: two)", Array("{\"\u{00E9}\":1,\"e\u{0301}\":2}".utf8), .object(["\u{00E9}": .number(1)])),
            ("K and the Kelvin sign: one", Array("{\"K\":1,\"\u{212A}\":2}".utf8), .object(["K": .number(1)])),
            // Commas, space, the top.
            ("a comma after a list's last item (the site refuses)", Array("[1,]".utf8), .array([.number(1)])),
            ("a comma after an object's last field (the site refuses)", Array("{\"a\":1 , }".utf8), .object(["a": .number(1)])),
            ("two commas", Array("[1,,]".utf8), nil),
            ("a comma first", Array("[,1]".utf8), nil),
            ("an object of a comma", Array("{,}".utf8), nil),
            ("a comma after the top", Array("1,".utf8), nil),
            ("JSON's four spaces", Array(" \t\r\n{ \"a\" : [ 1 , true , false , null ] } \t\r\n".utf8), .object(["a": .array([.number(1), .bool(true), .bool(false), .null])])),
            ("a vertical tab is no space", [0x0B, 0x31], nil),
            ("a no-break space is no space", [0xC2, 0xA0, 0x31], nil),
            ("text at the top", Array("\"x\"".utf8), .string("x")),
            ("null at the top", Array("null".utf8), .null),
            ("empty lists and objects", Array("[[],{},[{}]]".utf8), .array([.array([]), .object([:]), .array([.object([:])])])),
            ("nothing", [], nil),
            ("only space", Array("  ".utf8), nil),
            ("two values", Array("1 2".utf8), nil),
            ("something after the top", Array("{} x".utf8), nil),
            ("a word cut short", Array("tru".utf8), nil),
            ("a word in capitals", Array("TRUE".utf8), nil),
            ("a comment", Array("/*x*/1".utf8), nil),
            ("single quotes", Array("'a'".utf8), nil),
            ("a key with no quotes", Array("{a:1}".utf8), nil),
            ("a key that is a number", Array("{1:1}".utf8), nil),
            ("no colon", Array("{\"a\" 1}".utf8), nil),
            ("a file cut short", Array("{\"a\":[1,2".utf8), nil),
            ("text cut short", Array("\"abc".utf8), nil),
            ("text cut short after a backslash", Array("\"abc\\".utf8), nil),
            // The encoding, from the first four bytes (the site reads UTF-8 alone).
            ("a UTF-8 byte order mark", [0xEF, 0xBB, 0xBF] + Array("{\"a\":1}".utf8), .object(["a": .number(1)])),
            ("two UTF-8 byte order marks", [0xEF, 0xBB, 0xBF, 0xEF, 0xBB, 0xBF] + Array("1".utf8), nil),
            ("UTF-16, little end first, with its mark (the site refuses)", [0xFF, 0xFE, 0x31, 0x00], .number(1)),
            ("UTF-16, big end first, with no mark", [0x00, 0x7B, 0x00, 0x7D], .object([:])),
            ("UTF-16, little end first, with no mark", [0x7B, 0x00, 0x7D, 0x00], .object([:])),
            ("UTF-16, one digit", [0x31, 0x00], .number(1)),
            ("UTF-32, little end first", [0x31, 0x00, 0x00, 0x00], .number(1)),
            ("UTF-32, big end first, with its mark", [0x00, 0x00, 0xFE, 0xFF, 0x00, 0x00, 0x00, 0x31], .number(1)),
        ]
        return cases
    }

    /// Numbers of any length, as the site reads them too (Swift's `Double(_:)` is handed none of
    /// more than 19 significant digits: from Swift 6.4 it reads at most 16,384 bytes, and 6.4.3
    /// rounds an exact tie of more than 768 digits away from zero); the points where rounding to
    /// a Double turns, written out in full, exactly (to the even one) and then just past them
    /// either way by a digit thousands of places on; two of those points with zeros after them
    /// to either side of 768 bytes and of 768 digits; the numbers Swift 6.4.3's `Double(_:)`
    /// reads as 2^-1022 for 2^-1021 (LEAD-RULINGS R33; those it stops the process on are in
    /// `stopApplesStrtod`), each read as its Double; a tie whose digit past halfway is dropped in
    /// a halving or doubling, or as the number is read (the 801st), which the reader keeps as
    /// `cut`; and numbers either side of the bounds of what Swift's `Double(_:)` is handed.
    private static func numbersInFull() -> [(String, [UInt8], JSONValue?)] {
        let ninth = JSONValue.number(1.0 / 9.0)
        let zeros = String(repeating: "0", count: 2_000)
        let nines = String(repeating: "9", count: 2_000)
        let exponent = String(repeating: "9", count: 20_000)
        // 1 + 2^-53, halfway from 1 to the Double after it.
        let halfOne = Written.exactDigits((UInt64(1) << 53) + 1, fives: 53)
        // 2^-1075, halfway from 0 to the smallest Double.
        let halfLowest = Written.exactDigits(1, fives: 1_075)
        // 2^-1022 - 2^-1075, halfway from the largest subnormal to the smallest normal.
        let halfNormal = Written.exactDigits((UInt64(1) << 53) - 1, fives: 1_075)
        // 2^1024 - 2^970, halfway from the largest Double to the next power of two.
        let halfTop = Written.exactDigits((UInt64(1) << 54) - 1, twos: 970)
        // 1 + 2^-53 written out (55 bytes, 54 digits), and 2^-1075 in its 752 digits with a
        // point after the first (753 bytes), each then given zeros: Swift 6.4.3's own
        // `Double(_:)` reads the first as 1.0000000000000002 from 769 digits (770 bytes) and the
        // second as 5e-324 from 769 digits (775 bytes, with `e-324`), not as the even one.
        let one = Written.point(halfOne, 53)
        let lowest = Written.point(halfLowest, 751)
        func zeroRun(_ count: Int) -> String {
            return String(repeating: "0", count: count)
        }
        // (2^54 - 1) x 2^-1075, halfway from the largest Double below 2^-1021 to 2^-1021.
        let halfCarry = Written.exactDigits((UInt64(1) << 54) - 1, fives: 1_075)
        let carry = JSONValue.number(Double(bitPattern: 0x0020_0000_0000_0000))
        let carryBelow = JSONValue.number(-Double(bitPattern: 0x0020_0000_0000_0000))
        let carrySci = String(halfCarry.prefix(1)) + "." + String(halfCarry.dropFirst())
        // 5 x 2^-1075, halfway from twice the smallest Double (even) to three times it, in 753
        // digits, then a 1 as its 800th digit, which a doubling drops, or as its 801st, which
        // the read drops: either way past halfway, to three times the smallest.
        let halfTwo = Written.point(Written.exactDigits(5, fives: 1_075), 1_075)
        let twoLowest = Double(bitPattern: 2)
        let threeLowest = Double(bitPattern: 3)
        // The Double nearest 1e-307 (0x0031FA182C40C60D), read from either side of the bounds.
        let nearLeast = JSONValue.number(Double(bitPattern: 0x0031_FA18_2C40_C60D))
        let cases: [(String, String, JSONValue?)] = [
            ("768 bytes: a ninth", "0." + String(repeating: "1", count: 766), ninth),
            ("769 bytes: a ninth", "0." + String(repeating: "1", count: 767), ninth),
            ("1,024 bytes: a ninth", "0." + String(repeating: "1", count: 1_022), ninth),
            ("1,025 bytes: a ninth", "0." + String(repeating: "1", count: 1_023), ninth),
            ("halfway from 1 up, then 713 zeros: 768 bytes, 767 digits, to the even one", one + zeroRun(713), .number(1)),
            ("halfway from 1 up, then 714 zeros: 769 bytes, 768 digits, to the even one", one + zeroRun(714), .number(1)),
            ("halfway from 1 up, then 715 zeros: 770 bytes, 769 digits, to the even one (Swift 6.4.3's Double(String) alone: the other)", one + zeroRun(715), .number(1)),
            ("halfway from 1 up, then 714 zeros and a 1: 770 bytes, past halfway", one + zeroRun(714) + "1", .number(Double(1).nextUp)),
            ("halfway from -1 down, then 715 zeros: 771 bytes, to the even one", "-" + one + zeroRun(715), .number(-1)),
            ("halfway from 0 to the smallest Double in 752 digits, 10 zeros and e-324: 768 bytes, refused (the site: 0)", lowest + zeroRun(10) + "e-324", nil),
            ("halfway from 0 to the smallest Double in 752 digits, 11 zeros and e-324: 769 bytes, refused (the site: 0)", lowest + zeroRun(11) + "e-324", nil),
            ("halfway from 0 to the smallest Double in 752 digits, 16 zeros and e-324: 774 bytes, 768 digits, refused (the site: 0)", lowest + zeroRun(16) + "e-324", nil),
            ("halfway from 0 to the smallest Double in 752 digits, 17 zeros and e-324: 775 bytes, 769 digits, refused (the site: 0; Swift 6.4.3's Double(String) alone: 5e-324)", lowest + zeroRun(17) + "e-324", nil),
            ("halfway from 0 to the smallest Double in 752 digits, 16 zeros, a 1 and e-324: past halfway", lowest + zeroRun(16) + "1e-324", .number(Double.leastNonzeroMagnitude)),
            ("16,384 bytes: a ninth", "0." + String(repeating: "1", count: 16_382), ninth),
            ("16,385 bytes: a ninth (Swift 6.4's Double(String) alone is nil)", "0." + String(repeating: "1", count: 16_383), ninth),
            // (A hundred thousand ones, not a million: a strtod that reads every digit it is
            // given, as the judge's may on the Mac, takes time that grows as their square.)
            ("a hundred thousand ones after the point, then e5", "0." + String(repeating: "1", count: 100_000) + "e5", .number(100_000.0 / 9.0)),
            ("a million zeros after the point", "0." + String(repeating: "0", count: 1_000_000), .number(0)),
            ("a minus and a million zeros after the point", "-0." + String(repeating: "0", count: 1_000_000), .number(-0.0)),
            ("a million zeros after the point and a 1 (the site: 0)", "0." + String(repeating: "0", count: 1_000_000) + "1", nil),
            ("20,000 digits, then e-19999", "1" + String(repeating: "0", count: 19_999) + "e-19999", .number(1)),
            ("an exponent of 20,000 zeros and a 1", "1e" + String(repeating: "0", count: 20_000) + "1", .number(10)),
            ("an exponent of 20,000 nines (the site: Infinity)", "1e" + exponent, nil),
            ("an exponent of minus 20,000 nines (the site: 0)", "1E-" + exponent, nil),
            ("a zero with an exponent of minus 20,000 nines", "0e-" + exponent, .number(0)),
            ("a minus zero with an exponent of 20,000 nines", "-0e+" + exponent, .number(-0.0)),
            ("halfway from 1 up, then zeros: to the even one", Written.point(halfOne, 53) + zeros, .number(1)),
            ("halfway from 1 up, then zeros and a 1", Written.point(halfOne, 53) + zeros + "1", .number(Double(1).nextUp)),
            ("just below halfway from 1 up, then nines", Written.point(Written.lessOne(halfOne), 53) + nines, .number(1)),
            ("halfway from 0 to the smallest Double: to 0, so refused (the site: 0)", Written.point(halfLowest, 1_075), nil),
            ("halfway from 0 to the smallest Double, then zeros and a 1", Written.point(halfLowest, 1_075) + zeros + "1", .number(Double.leastNonzeroMagnitude)),
            ("halfway to the smallest normal, in 768 digits and an exponent", halfNormal + "e-1075", .number(Double.leastNormalMagnitude)),
            ("halfway to the smallest normal, written out: to the even one", Written.point(halfNormal, 1_075), .number(Double.leastNormalMagnitude)),
            ("halfway to the smallest normal, then zeros and a 1", Written.point(halfNormal, 1_075) + zeros + "1", .number(Double.leastNormalMagnitude)),
            ("just below halfway to the smallest normal, then nines", Written.point(Written.lessOne(halfNormal), 1_075) + nines, .number(Double.leastNormalMagnitude.nextDown)),
            ("halfway past the largest Double, then zeros (the site: Infinity)", halfTop + "." + zeros, nil),
            ("just below halfway past the largest Double, then nines", Written.lessOne(halfTop) + "." + nines, .number(Double.greatestFiniteMagnitude)),
            ("the same, negative", "-" + Written.lessOne(halfTop) + "." + nines, .number(-Double.greatestFiniteMagnitude)),
            ("4.45014771701440252e-308, just past halfway below 2^-1021: 2^-1021 (Swift 6.4.3's Double(String) alone: 2^-1022)", "4.45014771701440252e-308", carry),
            ("the same, negative", "-4.45014771701440252e-308", carryBelow),
            ("445014771701440252e-325: 2^-1021 (Swift 6.4.3's Double(String) alone: 2^-1022)", "445014771701440252e-325", carry),
            ("the same, negative", "-445014771701440252e-325", carryBelow),
            ("halfway below 2^-1021 in its 768 digits written out: to the even one, 2^-1021 (Swift 6.4.3's Double(String) alone: 2^-1022)", Written.point(halfCarry, 1_075), carry),
            ("the same, negative", "-" + Written.point(halfCarry, 1_075), carryBelow),
            ("the same in scientific form, e-308", carrySci + "e-308", carry),
            ("the same in scientific form, negative", "-" + carrySci + "e-308", carryBelow),
            ("the same as 768 digits and e-1075", halfCarry + "e-1075", carry),
            ("the same as 768 digits and e-1075, negative", "-" + halfCarry + "e-1075", carryBelow),
            ("the same written out, then 2,000 zeros", Written.point(halfCarry, 1_075) + zeros, carry),
            ("the same written out, then 2,000 zeros, negative", "-" + Written.point(halfCarry, 1_075) + zeros, carryBelow),
            ("the same in scientific form with 100 zeros, E-308", carrySci + zeroRun(100) + "E-308", carry),
            ("the same in scientific form with 100 zeros, negative", "-" + carrySci + zeroRun(100) + "E-308", carryBelow),
            ("halfway from twice the smallest Double up, in 753 digits: to the even one, twice the smallest", halfTwo, .number(twoLowest)),
            ("the same, then zeros and a 1 as its 800th digit, which a doubling drops: past halfway", halfTwo + zeroRun(46) + "1", .number(threeLowest)),
            ("the same, then zeros and a 1 as its 801st digit, which the read drops: past halfway", halfTwo + zeroRun(47) + "1", .number(threeLowest)),
            ("the same 801 digits, negative", "-" + halfTwo + zeroRun(47) + "1", .number(-threeLowest)),
            ("19 digits from 1e-307, handed to Swift's Double(String)", "1000000000000000001e-325", nearLeast),
            ("20 digits from 1e-307, worked out by the reader", "10000000000000000001e-326", nearLeast),
            ("19 digits from just below 1e-307, worked out by the reader", "9999999999999999999e-326", nearLeast),
            ("19 digits from just below 1e-307, negative", "-9999999999999999999e-326", .number(-Double(bitPattern: 0x0031_FA18_2C40_C60D))),
        ]
        return cases.map { ($0.0, Array($0.1.utf8), $0.2) }
    }

    /// The rows Apple's own strtod stops the process on, with an assertion of its own in the
    /// division its slow path ends in (LEAD-RULINGS R34): Apple's JSONDecoder hands it the number,
    /// so it takes the tests down with it. Swift 6.4.3's `Double(_:)`, which has the same division,
    /// stops on them too (R33). Each is read by the app on every machine as any other row, and by
    /// JSONDecoder in this process where that is not Apple's (`judgedHere`), and in a child process
    /// everywhere, which on Apple's platforms must stop (`JSONReadTestsAppleStops`).
    static func stopApplesStrtod() -> [(String, [UInt8], JSONValue?)] {
        func zeroRun(_ count: Int) -> String {
            return String(repeating: "0", count: count)
        }
        // 87487863878712927455281152 with 138 zeros after it, a whole number of 164 digits.
        let crashWhole = "87487863878712927455281152." + zeroRun(138)
        let crashValue = JSONValue.number(Double(bitPattern: 0x4552_1791_A6AA_BC24))
        // The point halfway above 0x23B1F83EE4F2FF08 (369 digits), the even one below it.
        let crashDouble = Double(bitPattern: 0x23B1_F83E_E4F2_FF08)
        let crashTie = ExactTies.halfway(above: crashDouble)
        func tieText(_ form: Int, _ negative: Bool, _ length: Int) -> String {
            return ExactTies.written(crashTie.digits, crashTie.power, negative: negative, form: form, length: length)?.text ?? ""
        }
        let cases: [(String, String, JSONValue?)] = [
            ("a whole number, a point and 138 zeros, 165 bytes (Swift 6.4.3's Double(String) alone: stops the process)", crashWhole, crashValue),
            ("the same, negative", "-" + crashWhole, .number(-Double(bitPattern: 0x4552_1791_A6AA_BC24))),
            ("the same in 168 bytes, with e25 (Swift 6.4.3's Double(String) alone: stops the process)", "8.7487863878712927455281152" + zeroRun(138) + "e25", crashValue),
            ("the same in 168 bytes, negative", "-8.7487863878712927455281152" + zeroRun(138) + "e25", .number(-Double(bitPattern: 0x4552_1791_A6AA_BC24))),
            ("a tie of 369 digits, 267 zeros and e-137: 642 bytes, to the even one (Swift 6.4.3's Double(String) alone: stops the process)", tieText(0, false, 642), .number(crashDouble)),
            ("the same, negative: 643 bytes", tieText(0, true, 643), .number(-crashDouble)),
            ("the same tie written out with its 267 zeros: 774 bytes, to the even one", tieText(1, false, 774), .number(crashDouble)),
        ]
        return cases.map { ($0.0, Array($0.1.utf8), $0.2) }
    }
}

// MARK: - Numbers of every length

/// Numbers written out in full: whole numbers as exact decimal digits, and from them the points
/// where rounding to a Double turns.
enum Written {
    /// The exact decimal digits of `multiplier` (below 10^18) times 2 to the `twos` times 5 to
    /// the `fives`.
    static func exactDigits(_ multiplier: UInt64, twos: Int = 0, fives: Int = 0) -> String {
        // Least significant first, one decimal digit each. Each factor is below 10^18, so a
        // digit times it, and the carry (below the factor), stay below 2^64.
        var digits: [UInt64] = [1]
        func times(_ factor: UInt64) {
            var carry: UInt64 = 0
            for place in digits.indices {
                let made = digits[place] * factor + carry
                digits[place] = made % 10
                carry = made / 10
            }
            while carry > 0 {
                digits.append(carry % 10)
                carry /= 10
            }
        }
        var left = twos
        while left > 0 {
            let step = min(left, 59)
            times(UInt64(1) << UInt64(step))
            left -= step
        }
        left = fives
        while left > 0 {
            let step = min(left, 25)
            var factor: UInt64 = 1
            for _ in 0..<step {
                factor *= 5
            }
            times(factor)
            left -= step
        }
        times(multiplier)
        return String(decoding: digits.reversed().map { UInt8($0) + 0x30 }, as: UTF8.self)
    }

    /// A whole number's digits, less one (the number is not 0).
    static func lessOne(_ digits: String) -> String {
        var bytes = Array(digits.utf8)
        var place = bytes.count - 1
        while place >= 0 {
            if bytes[place] > 0x30 {
                bytes[place] -= 1
                break
            }
            bytes[place] = 0x39
            place -= 1
        }
        return String(decoding: bytes, as: UTF8.self)
    }

    /// A whole number's digits, plus one.
    static func plusOne(_ digits: String) -> String {
        var bytes = Array(digits.utf8)
        var place = bytes.count - 1
        while place >= 0 {
            if bytes[place] < 0x39 {
                bytes[place] += 1
                return String(decoding: bytes, as: UTF8.self)
            }
            bytes[place] = 0x30
            place -= 1
        }
        return "1" + String(decoding: bytes, as: UTF8.self)
    }

    /// A whole number's digits times 10 to the minus `places`, with a point.
    static func point(_ digits: String, _ places: Int) -> String {
        let count = digits.utf8.count
        if places >= count {
            return "0." + String(repeating: "0", count: places - count) + digits
        }
        return String(digits.prefix(count - places)) + "." + String(digits.suffix(places))
    }
}

/// One exact tie written out (`ExactTies`).
struct WrittenTie {
    let text: String
    /// Its significant digits, the zeros after them counted (the count Swift 6.4's parser goes by).
    let digits: Int
    /// What it reads as: the even Double, with the tie's sign; nil where that is 0 or past the
    /// largest Double, as JSONDecoder refused both (a tie has a digit that is not 0).
    let reads: Double?
    /// Whether the even Double is the one nearer to zero, which Swift 6.4.3's `Double(_:)` misses
    /// past 768 digits.
    let evenIsNearerZero: Bool
    /// Whether the Double below it is subnormal (or 0).
    let subnormal: Bool
}

/// Exact ties: the points halfway between two Doubles next to each other, normal and
/// subnormal, of either sign, written out with zeros after their digits.
enum ExactTies {
    /// The point halfway from `double`'s magnitude to the next Double away from zero: its digits
    /// and the power of ten of the last (below 1 the last digit is a 5; a whole number's digits,
    /// power 0, may end in zeros), and the even one of the two Doubles, which it rounds to
    /// (infinity past the largest Double).
    static func halfway(above double: Double) -> (digits: String, power: Int, even: Double, evenIsNearerZero: Bool) {
        let magnitude = double.magnitude
        let stored = Int(magnitude.bitPattern >> 52)
        let fraction = magnitude.bitPattern & ((UInt64(1) << 52) - 1)
        let whole = stored == 0 ? fraction : fraction | (UInt64(1) << 52)
        // The Double is `whole` times 2^(twos + 1), the next one `whole + 1` times that, and
        // the point halfway is 2 whole + 1, an odd number, times 2^twos.
        let twos = (stored == 0 ? -1_074 : stored - 1_075) - 1
        let next = magnitude == .greatestFiniteMagnitude ? Double.infinity : magnitude.nextUp
        let nearer = whole % 2 == 0
        let even = nearer ? magnitude : next
        if twos >= 0 {
            return (Written.exactDigits(2 * whole + 1, twos: twos), 0, even, nearer)
        }
        // An odd number times 2^-k is that number times 5^k, over 10^k.
        return (Written.exactDigits(2 * whole + 1, fives: -twos), twos, even, nearer)
    }

    /// A tie's digits (times 10 to `power`) written as `form` says, 0: d.ddd and an exponent,
    /// 1: the plain decimal, 2: the digits and an exponent with no point, with as many zeros
    /// after its digits as make it `length` bytes, and how many; nil where that form of it is
    /// longer than `length`.
    static func written(_ digits: String, _ power: Int, negative: Bool, form: Int, length: Int) -> (text: String, zeros: Int)? {
        let sign = negative ? "-" : ""
        let count = digits.utf8.count
        switch form {
        case 0:
            let exponent = "e" + String(power + count - 1)
            let zeros = length - sign.utf8.count - count - 1 - exponent.utf8.count
            guard zeros >= 0 else {
                return nil
            }
            return (sign + String(digits.prefix(1)) + "." + String(digits.dropFirst()) + String(repeating: "0", count: zeros) + exponent, zeros)
        case 1:
            // A whole tie needs a digit after its point.
            let plain = power < 0 ? Written.point(digits, -power) : digits + "."
            let zeros = length - sign.utf8.count - plain.utf8.count
            guard zeros >= (power < 0 ? 0 : 1) else {
                return nil
            }
            return (sign + plain + String(repeating: "0", count: zeros), zeros)
        default:
            // The exponent's length, its minus included, is 1 to 8.
            for width in 1...8 {
                let zeros = length - sign.utf8.count - count - 1 - width
                guard zeros >= 0 else {
                    return nil
                }
                let exponent = String(power - zeros)
                if exponent.utf8.count == width {
                    return (sign + digits + String(repeating: "0", count: zeros) + "e" + exponent, zeros)
                }
            }
            return nil
        }
    }

    /// One tie from a seed: of a Double near the smallest normal (ties of 767 and 768 digits),
    /// a subnormal one, one near 1, one of any size, or a named edge (halfway from 0 to the
    /// smallest Double, from 1 up, to the smallest normal, to 2^-1021 from the Double below it,
    /// past the largest); of either sign;
    /// written in a form picked from the seed to a length from 700 to 1,100 bytes, or in
    /// another where that form cannot be that long, or with no zeros where none can.
    static func made(_ seeded: inout Seeded) -> WrittenTie {
        let named: [Double] = [0, 1, Double.leastNormalMagnitude.nextDown, Double(bitPattern: 0x001F_FFFF_FFFF_FFFF), Double.greatestFiniteMagnitude]
        let fraction = UInt64(seeded.below(1 << 52))
        let double: Double
        switch seeded.below(10) {
        case 0:
            double = seeded.pick(named)
        case 1, 2:
            double = Double(bitPattern: fraction | UInt64(1 + seeded.below(3)) << 52)
        case 3, 4:
            double = Double(bitPattern: fraction)
        case 5, 6:
            double = Double(bitPattern: fraction | UInt64(1_000 + seeded.below(47)) << 52)
        default:
            double = Double(bitPattern: fraction | UInt64(1 + seeded.below(2_046)) << 52)
        }
        let negative = seeded.oneIn(2)
        let tie = halfway(above: double)
        let length = 700 + seeded.below(401)
        let first = seeded.below(3)
        var made = written(tie.digits, tie.power, negative: negative, form: first, length: length)
        for form in [0, 1, 2] where made == nil {
            made = written(tie.digits, tie.power, negative: negative, form: form, length: length)
        }
        let shortest = (text: (negative ? "-" : "") + String(tie.digits.prefix(1)) + "." + String(tie.digits.dropFirst()) + "e" + String(tie.power + tie.digits.utf8.count - 1), zeros: 0)
        let chosen = made ?? shortest
        let even = negative ? -tie.even : tie.even
        return WrittenTie(
            text: chosen.text, digits: tie.digits.utf8.count + chosen.zeros, reads: even.isFinite && even != 0 ? even : nil,
            evenIsNearerZero: tie.evenIsNearerZero, subnormal: double.magnitude < Double.leastNormalMagnitude)
    }
}

/// One number next to a point halfway between two Doubles (`NearTies`).
struct NearTie {
    let text: String
    /// Its significant digits, from the first that is not 0 to the last that is not 0.
    let digits: Int
    /// The place of its first significant digit: 10 to the `lead`.
    let lead: Int
    /// What it reads as, with its sign: nil where that is 0 or past the largest Double, as
    /// JSONDecoder refused both (its digits are not all 0).
    let reads: Double?
    /// -1 just below the point, 0 the point itself, 1 just above it.
    let side: Int
    /// The kind of Double the point is next to (`NearTies.kinds`).
    let kind: Int
}

/// Numbers next to the points halfway between two Doubles next to each other, with a given count of
/// significant digits: the point itself, with zeros after its digits to that count; and the numbers
/// of that many digits just above it and just below it (by one or two in the last place, never more
/// than 2 x 10^-19 of the point away, where the Doubles either side are at least 2^-54 of it away),
/// so each reads as the even Double, the one above or the one below.
enum NearTies {
    /// The kinds of Double: any normal one, a subnormal one, one near the smallest normal (the
    /// three lowest binades of normals and the highest subnormals, with 2^-1021's Double below
    /// it), one near the largest Double, one near 1, and a named edge (0, 1, the largest
    /// subnormal, 2^-1021's Double below it, the largest Double, twice the smallest).
    static let kinds = 6

    /// A point to be near: a positive Double, of a kind, and the point halfway from it to the
    /// next Double up, as its significant digits (the last not 0) and the power of ten of the
    /// last, with the even one of the two Doubles.
    struct Point {
        let double: Double
        let kind: Int
        let digits: String
        let power: Int
        let even: Double
    }

    /// Eight points of each kind, from a seed.
    static func pool(_ seeded: inout Seeded) -> [Point] {
        var points: [Point] = []
        for kind in 0..<kinds {
            for _ in 0..<8 {
                let fraction = UInt64(seeded.below(1 << 52))
                let bits: UInt64
                switch kind {
                case 0:
                    bits = UInt64(1 + seeded.below(2_046)) << 52 | fraction
                case 1:
                    bits = UInt64(1 + seeded.below((1 << 52) - 1))
                case 2:
                    let lowNormal = UInt64(1 + seeded.below(3)) << 52 | fraction
                    let highSubnormal = UInt64((1 << 52) - 1 - seeded.below(4))
                    bits = seeded.pick([lowNormal, highSubnormal, 0x001F_FFFF_FFFF_FFFF])
                case 3:
                    let highNormal = UInt64(2_045 + seeded.below(2)) << 52 | fraction
                    bits = seeded.pick([highNormal, 0x7FEF_FFFF_FFFF_FFFF, 0x7FEF_FFFF_FFFF_FFFE])
                case 4:
                    bits = UInt64(1_020 + seeded.below(7)) << 52 | fraction
                default:
                    bits = seeded.pick([0, 0x3FF0_0000_0000_0000, 0x000F_FFFF_FFFF_FFFF, 0x001F_FFFF_FFFF_FFFF, 0x7FEF_FFFF_FFFF_FFFF, 2])
                }
                let double = Double(bitPattern: bits)
                let tie = ExactTies.halfway(above: double)
                var digits = Array(tie.digits.utf8)
                var power = tie.power
                while digits.last == 0x30 {
                    digits.removeLast()
                    power += 1
                }
                points.append(Point(double: double, kind: kind, digits: String(decoding: digits, as: UTF8.self), power: power, even: tie.even))
            }
        }
        return points
    }

    /// The numbers of `count` significant digits next to a point of the pool of `kind`: the
    /// point itself where it has no more digits (with zeros after them to the count), then one
    /// just above it where it has fewer, and one just below it; each of either sign, written in
    /// one of four forms.
    static func made(_ seeded: inout Seeded, pool: [Point], count: Int, kind: Int) -> [NearTie] {
        let point = pool[kind * 8 + seeded.below(8)]
        let below = point.double
        let above = below == .greatestFiniteMagnitude ? Double.infinity : below.nextUp
        let length = point.digits.utf8.count
        // Each: its digits as written, the power of ten of the last, its significant digits,
        // what it reads as, and its side.
        var numbers: [(String, Int, Int, Double, Int)] = []
        if count >= length {
            let zeros = String(repeating: "0", count: count - length)
            let power = point.power - (count - length)
            numbers.append((point.digits + zeros, power, length, point.even, 0))
            if count > length {
                numbers.append((point.digits + String(zeros.dropLast()) + "1", power, count, above, 1))
            }
            var less = Written.lessOne(point.digits + zeros)
            if less.hasSuffix("0") {
                less = Written.lessOne(less)
            }
            numbers.append((less, power, less.utf8.count, below, -1))
        } else {
            let cut = String(point.digits.prefix(count))
            let power = point.power + (length - count)
            var more = Written.plusOne(cut)
            if more.hasSuffix("0") {
                more = Written.plusOne(more)
            }
            numbers.append((more, power, more.utf8.count, above, 1))
            let less = cut.hasSuffix("0") ? Written.lessOne(cut) : cut
            numbers.append((less, power, less.utf8.count, below, -1))
        }
        return numbers.map { number in
            let (written, power, digits, value, side) = number
            let negative = seeded.oneIn(2)
            let sign = negative ? "-" : ""
            let lead = power + written.utf8.count - 1
            let first = String(written.prefix(1)) + "." + String(written.dropFirst())
            let text: String
            switch seeded.below(4) {
            case 0:
                text = sign + first + "e" + String(lead)
            case 1:
                text = sign + (power >= 0 ? written + String(repeating: "0", count: power) + ".0" : Written.point(written, -power))
            case 2:
                text = sign + written + "e" + String(power)
            default:
                text = sign + first + "E" + (lead < 0 ? "-" : "+") + "00" + String(abs(lead))
            }
            let reads = negative ? -value : value
            return NearTie(text: text, digits: digits, lead: lead, reads: reads.isFinite && reads != 0 ? reads : nil, side: side, kind: kind)
        }
    }
}

/// Numbers of every length, made from a seed.
enum LongNumbers {
    /// One number: a whole part, a fraction with zeros leading it and zeros or nines trailing
    /// it, each part of up to `longest` digits, and for most an exponent that brings the number
    /// into a Double's reach (some past it, some to zero), written with zeros leading it at times.
    static func made(_ seeded: inout Seeded, longest: Int = 20_000) -> [UInt8] {
        let lengths = [1, 2, 16, 17, 300, 760, 800, 801, 1_000, 1_100, 5_000, 16_400, 20_000].filter { $0 <= longest }
        var made: [UInt8] = seeded.oneIn(3) ? [0x2D] : []
        let whole = seeded.oneIn(3) ? 0 : seeded.pick(lengths)
        if whole == 0 {
            made.append(0x30)
        } else {
            made.append(UInt8(0x31 + seeded.below(9)))
            for _ in 1..<whole {
                made.append(UInt8(0x30 + seeded.below(10)))
            }
        }
        var leading = 0
        if seeded.oneIn(4) == false {
            made.append(0x2E)
            leading = seeded.oneIn(3) ? seeded.pick(lengths) : 0
            made += [UInt8](repeating: 0x30, count: leading)
            for _ in 0..<seeded.pick(lengths) {
                made.append(UInt8(0x30 + seeded.below(10)))
            }
            if seeded.oneIn(4) {
                made += [UInt8](repeating: seeded.oneIn(2) ? 0x30 : 0x39, count: seeded.pick(lengths))
            }
        }
        // The place of the first digit that is not 0, near enough.
        let first = whole > 0 ? whole - 1 : -(leading + 1)
        if abs(first) > 300 || seeded.oneIn(2) {
            let wanted = seeded.oneIn(5) ? seeded.pick([-400, -325, -324, -323, 308, 309, 400, 5_000]) : seeded.below(640) - 330
            let power = wanted - first
            made.append(seeded.oneIn(2) ? 0x65 : 0x45)
            if power < 0 {
                made.append(0x2D)
            } else if seeded.oneIn(2) {
                made.append(0x2B)
            }
            if seeded.oneIn(8) {
                made += [UInt8](repeating: 0x30, count: seeded.pick(lengths))
            }
            made += Array(String(abs(power)).utf8)
        }
        return made
    }
}

// MARK: - The fixtures, and the file of today's size

/// The fixture files under a folder of Fixtures, as paths FixtureFile reads, sorted.
enum FixtureFiles {
    static func paths(under folder: String) throws -> [String] {
        let golden = try XCTUnwrap(GoldenFile.folder())
        let root = golden.deletingLastPathComponent().appendingPathComponent(folder, isDirectory: true)
        let found = try XCTUnwrap(FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil))
        var paths: [String] = []
        let start = root.standardizedFileURL.path.count + 1
        for case let url as URL in found where url.pathExtension == "json" {
            paths.append(folder + "/" + String(url.standardizedFileURL.path.dropFirst(start)))
        }
        return paths.sorted()
    }
}

/// The tour's measure's file of today's size (SnowlightKit Tour/TourMeasure.swift `build`,
/// written again here as it is there, since the tests cannot see the kit): tour-chance with a
/// predictions file of 18,227 districts in place of its own, the examples' two, copies of the
/// first (a chance on both days) and districts with nothing to forecast in seven US zones, as
/// many copies as bring the file to today's 4,379,213 bytes.
enum TodaysFile {
    static let todaysBytes = 4_379_213
    static let todaysDistricts = 18_227
    static let quietZones = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"]

    struct Built {
        let fixture: Data
        let fileBytes: Int
        let districts: Int
        let copies: Int
    }

    static func build(from base: Data) -> Built? {
        guard var outer = (try? JSONSerialization.jsonObject(with: base)) as? [String: Any],
              var file = outer["predictions"] as? [String: Any],
              let districts = file["districts"] as? [[String: Any]], districts.count == 2,
              let days = file["days"] as? [Any] else {
            return nil
        }
        outer["predictions"] = nil
        file["districts"] = nil
        var quietDays: [[String: Any]] = []
        for _ in days {
            quietDays.append(["state": "no_threat"])
        }
        guard let outerText = text(of: outer), let headText = text(of: file),
              let first = text(of: districts[0]), let second = text(of: districts[1]),
              let chance = rest(of: districts[0]) else {
            return nil
        }
        var quiet: [Data] = []
        for zone in quietZones {
            guard let made = rest(of: ["time_zone": zone, "days": quietDays]) else {
                return nil
            }
            quiet.append(made)
        }
        let added = todaysDistricts - 2
        var fixed = 14 + first.count + 1 + second.count + 2 + headText.count - 1
        for index in 0..<added {
            fixed += 14 + String(index + 2).utf8.count + quiet[index % quiet.count].count
        }
        let quietAverage = quiet.reduce(0) { $0 + $1.count } / quiet.count
        let step = max(chance.count - quietAverage, 1)
        let withChance = min(max((todaysBytes - fixed) / step, 0), added)
        var body = Data()
        body.reserveCapacity(todaysBytes + outerText.count + 4096)
        body.append(Data("{\"districts\":[".utf8))
        body.append(first)
        body.append(Data(",".utf8))
        body.append(second)
        for index in 0..<added {
            let district = index + 2
            let copies = (index + 1) * withChance / added
            let earlier = index * withChance / added
            body.append(Data((",{\"district\":" + String(district) + ",").utf8))
            body.append(copies > earlier ? chance : quiet[index % quiet.count])
        }
        body.append(Data("],".utf8))
        body.append(headText.dropFirst())
        let fileBytes = body.count
        var whole = Data()
        whole.reserveCapacity(outerText.count + fileBytes + 32)
        whole.append(outerText.dropLast())
        whole.append(Data(",\"predictions\":".utf8))
        whole.append(body)
        whole.append(Data("}".utf8))
        return Built(fixture: whole, fileBytes: fileBytes, districts: todaysDistricts, copies: withChance)
    }

    private static func text(of object: [String: Any]) -> Data? {
        try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
    }

    private static func rest(of district: [String: Any]) -> Data? {
        var other = district
        other["district"] = nil
        guard let made = text(of: other), made.count > 2 else {
            return nil
        }
        return Data(made.dropFirst())
    }
}

// MARK: - Files made from a seed

/// A seeded stream of numbers (SplitMix64): the same files on every machine and every run.
struct Seeded {
    private var state: UInt64

    init(_ seed: UInt64) {
        state = seed
    }

    mutating func next() -> UInt64 {
        state = state &+ 0x9E37_79B9_7F4A_7C15
        var mixed = state
        mixed = (mixed ^ (mixed >> 30)) &* 0xBF58_476D_1CE4_E5B9
        mixed = (mixed ^ (mixed >> 27)) &* 0x94D0_49BB_1331_11EB
        return mixed ^ (mixed >> 31)
    }

    /// A whole number from 0 to `count` less one.
    mutating func below(_ count: Int) -> Int {
        return Int(next() % UInt64(max(count, 1)))
    }

    /// True one time in `times`.
    mutating func oneIn(_ times: Int) -> Bool {
        return below(times) == 0
    }

    mutating func pick<Item>(_ list: [Item]) -> Item {
        return list[below(list.count)]
    }

    /// `bytes` changed once: a byte replaced, inserted, removed, two swapped, or a stretch
    /// repeated.
    mutating func mutated(_ bytes: [UInt8]) -> [UInt8] {
        var changed = bytes
        let alphabet: [UInt8] = Array("{}[]\"\\,:019-+.eEtfnua ".utf8) + [0x09, 0x0A, 0x00, 0x1F, 0x7F, 0x80, 0xBF, 0xC3, 0xE2, 0xED, 0xEF, 0xF0, 0xFF]
        let place = below(changed.count + 1)
        switch below(5) {
        case 0 where place < changed.count:
            changed[place] = pick(alphabet)
        case 1:
            changed.insert(pick(alphabet), at: place)
        case 2 where place < changed.count:
            changed.remove(at: place)
        case 3 where changed.count > 1:
            changed.swapAt(below(changed.count), below(changed.count))
        default:
            let from = below(changed.count + 1)
            let to = min(changed.count, from + 1 + below(12))
            changed.insert(contentsOf: changed[from..<to], at: below(changed.count + 1))
        }
        return changed
    }
}

/// JSON files made from a seed, most of them JSON, some not.
struct MadeFiles {
    private var seeded: Seeded
    private var bytes: [UInt8] = []
    /// How many exact ties between two Doubles the files hold so far (`ExactTies`).
    private(set) var ties = 0

    init(seed: UInt64) {
        seeded = Seeded(seed)
    }

    /// Numbers at the edges of a Double, and forms JSON has not.
    private static let numbers = [
        "-0", "-0.0", "0e999", "-0E-0", "0.000000e-400", "4.9e-324", "5e-324", "2e-324", "3e-324", "2.4703282292062327e-324",
        "2.4703282292062328e-324", "2.2250738585072011e-308", "2.2250738585072014e-308", "1.7976931348623157e308",
        "1.7976931348623158e308", "1.7976931348623159e308", "1e308", "1e309", "-1e400", "1e-400", "9007199254740993",
        "123456789012345678901234567890", "0.1", "0.30000000000000004", "1.00000000000000011102230246251565404236316680908203125",
        "18446744073709551616", "-9223372036854775809",
    ]
    private static let notNumbers = ["01", "1.", ".5", "+1", "1e", "1.e5", "-", "--1", "0x1", "-.5", "1e+-5", "1.2.3", "1e5e5", "Infinity", "NaN", "-01"]
    /// Pieces of text: plain, escaped, UTF-8 of every length; then pieces that are not.
    private static let pieces = [
        "a", "Z", "0", " ", "snow", "\\\"", "\\\\", "\\/", "\\b", "\\f", "\\n", "\\r", "\\t", "\\u00e9", "\\u00E9",
        "\\u0000", "\\u001f", "\\u2028", "\\ud83d\\ude00", "\\uD83D\\uDE00", "\\udbff\\udfff", "\\u0041", "\u{00E9}",
        "\u{20AC}", "\u{1F600}", "\u{FFFD}", "e\u{0301}", "\u{212A}", "\u{7F}", "\u{2028}",
    ].map { Array($0.utf8) }
    private static let badPieces: [[UInt8]] = [
        Array("\\ud800".utf8), Array("\\udc00".utf8), Array("\\ud800\\u0041".utf8), Array("\\x".utf8), Array("\\u12G4".utf8),
        [0xFF], [0xC3], [0x80], [0xED, 0xA0, 0x80], [0x01], [0x1F], [0x0A], [0xC0, 0xAF], [0xF4, 0x90, 0x80, 0x80], [0xE2, 0x82],
    ]
    /// Keys, few enough to repeat, some that Unicode deems equal.
    private static let keys = ["a", "b", "state", "p_no_school", "days", "district", "\\u0061", "\u{00E9}", "e\u{0301}", "K", "\u{212A}", "", "a\\u0000"].map { Array($0.utf8) }

    /// One file.
    mutating func file() -> [UInt8] {
        bytes = []
        space()
        value(depth: 0)
        space()
        if seeded.oneIn(40) {
            bytes += seeded.pick([Array(",".utf8), Array("x".utf8), Array("1".utf8), [0x00], [0xFF]])
        }
        if seeded.oneIn(12) {
            return [0xEF, 0xBB, 0xBF] + bytes
        }
        if seeded.oneIn(15) {
            // UTF-16 or UTF-32, with or without its mark, where the bytes are UTF-8.
            let text = String(decoding: bytes, as: UTF8.self)
            guard text.utf8.elementsEqual(bytes) else {
                return bytes
            }
            var units: [UInt8] = []
            let big = seeded.oneIn(2)
            if seeded.oneIn(3) {
                for scalar in text.unicodeScalars {
                    let value = scalar.value
                    let four = [UInt8(value >> 24), UInt8((value >> 16) & 0xFF), UInt8((value >> 8) & 0xFF), UInt8(value & 0xFF)]
                    units += big ? four : four.reversed()
                }
                return seeded.oneIn(2) ? (big ? [0, 0, 0xFE, 0xFF] : [0xFE, 0xFF, 0, 0]) + units : units
            }
            for unit in text.utf16 {
                units += big ? [UInt8(unit >> 8), UInt8(unit & 0xFF)] : [UInt8(unit & 0xFF), UInt8(unit >> 8)]
            }
            return seeded.oneIn(2) ? (big ? [0xFE, 0xFF] : [0xFF, 0xFE]) + units : units
        }
        return bytes
    }

    private mutating func space() {
        switch seeded.below(10) {
        case 0:
            bytes += Array(" ".utf8)
        case 1:
            bytes += Array("\n".utf8)
        case 2:
            bytes += Array("\t".utf8)
        case 3:
            bytes += Array("\r\n  ".utf8)
        default:
            break
        }
    }

    private mutating func value(depth: Int) {
        switch seeded.below(depth >= 5 ? 5 : 8) {
        case 0:
            bytes += Array(seeded.pick(["true", "false", "null", "true", "false", "null", "tru", "nul", "True"]).utf8)
        case 1, 2:
            number()
        case 3, 4:
            text(seeded.oneIn(25) ? Self.badPieces : [])
        case 5:
            list(depth)
        default:
            object(depth)
        }
    }

    private mutating func digits(_ count: Int, first: Bool = false) -> String {
        var made = ""
        for place in 0..<count {
            made += String(place == 0 && first ? 1 + seeded.below(9) : seeded.below(10))
        }
        return made
    }

    private mutating func number() {
        if seeded.oneIn(150) {
            // Each part of up to 1,100 digits, about the 768 digits of the longest tie and the
            // 800 the reader keeps, and past them.
            let long = LongNumbers.made(&seeded, longest: 1_100)
            bytes += long
            return
        }
        if seeded.oneIn(150) {
            // An exact tie between two Doubles, with zeros after it to 700 to 1,100 bytes.
            bytes += Array(ExactTies.made(&seeded).text.utf8)
            ties += 1
            return
        }
        if seeded.oneIn(5) {
            bytes += Array(seeded.pick(Self.numbers).utf8)
            return
        }
        if seeded.oneIn(40) {
            bytes += Array(seeded.pick(Self.notNumbers).utf8)
            return
        }
        var made = seeded.oneIn(3) ? "-" : ""
        made += seeded.oneIn(4) ? "0" : digits(1 + seeded.below(seeded.oneIn(5) ? 30 : 8), first: true)
        if seeded.oneIn(2) {
            made += "." + (seeded.oneIn(6) ? String(repeating: "0", count: 1 + seeded.below(5)) : digits(1 + seeded.below(seeded.oneIn(5) ? 40 : 6)))
        }
        if seeded.oneIn(3) {
            made += seeded.pick(["e", "E"]) + seeded.pick(["", "+", "-"])
            made += seeded.oneIn(3) ? seeded.pick(["307", "308", "309", "320", "323", "324", "325", "330", "400", "0", "00", "999"]) : digits(1 + seeded.below(2))
        }
        bytes += Array(made.utf8)
    }

    private mutating func text(_ bad: [[UInt8]]) {
        bytes += Array("\"".utf8)
        for _ in 0..<seeded.below(6) {
            bytes += bad.isEmpty == false && seeded.oneIn(3) ? seeded.pick(bad) : seeded.pick(Self.pieces)
        }
        bytes += Array("\"".utf8)
    }

    private mutating func list(_ depth: Int) {
        bytes += Array("[".utf8)
        space()
        let count = seeded.below(5)
        for item in 0..<count {
            if item > 0 {
                bytes += Array(",".utf8)
                space()
            }
            value(depth: depth + 1)
            space()
        }
        if count > 0, seeded.oneIn(12) {
            bytes += Array(",".utf8)
            space()
        } else if seeded.oneIn(60) {
            bytes += Array(seeded.pick([",", ",,", ",1"]).utf8)
        }
        bytes += Array("]".utf8)
    }

    private mutating func object(_ depth: Int) {
        bytes += Array("{".utf8)
        space()
        let count = seeded.below(5)
        for field in 0..<count {
            if field > 0 {
                bytes += Array(",".utf8)
                space()
            }
            bytes += Array("\"".utf8) + seeded.pick(Self.keys) + Array("\"".utf8)
            space()
            bytes += Array(":".utf8)
            space()
            value(depth: depth + 1)
            space()
        }
        if count > 0, seeded.oneIn(12) {
            bytes += Array(",".utf8)
            space()
        } else if seeded.oneIn(60) {
            bytes += Array(seeded.pick([",", "\"a\"", "\"a\":", "1:2"]).utf8)
        }
        bytes += Array("}".utf8)
    }
}
