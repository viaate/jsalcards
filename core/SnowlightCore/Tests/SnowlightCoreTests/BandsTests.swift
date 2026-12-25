import XCTest
@testable import SnowlightCore

/// Every length of My School's drawing is approved draft 3's, and the draft's content
/// heights are the sums of its bands.
final class BandsTests: XCTestCase {
    /// The design's lengths, written out a second time, each with the file and line it is
    /// read from (H: design/app/premium/d3t/myschool-closed-light.html; CSS and JS: d3t/
    /// app.css and app.js; DUO, DUOD, DUOB: design/app/duo/html/closed-myschool-light.html,
    /// closed-details-light.html, closed-myschool-under-light.html; DJS: duo.js; bands.out:
    /// the build spec's sums of the draft's bands; route step 6: HC
    /// design/app/premium/d3t/myschool-chance-light.html, D1 and D1B sheet D's
    /// html/d1-chance-light.html and d1b-chance-delay-light.html, DUOC
    /// duo/html/closed-chance-light.html; route step 8: D5, D5R and D6 sheet D's
    /// html/d5-loading-light.html, d5-cant-reach-light.html and d6-live-light.html; route step 9:
    /// D2 and D3 sheet D's html/d2-delayed-light.html and alt-d3-balanced-light.html; step 12: D4
    /// and D4C its html/d4a-today-and-tomorrow-light.html and d4c-evening-after-closed-light.html).
    private let written: [(Band, Double)] = [
        (.topFade, 90), // CSS:219 .mapfade { height: 90px; }
        (.markerCore, 16), // CSS:226 .mk .core { width: 16px; height: 16px; }
        (.markerX, 175), // H:156 pin({ x: 175, ... }); DUO:174, DUOB:187 pinIn({ x: 175, ... })
        (.stemWidth, 1), // CSS:228 .mk .stem { width: 1px; }
        (.calloutLift, 30), // JS:158 lift: 30
        (.stemEndLight, 11.5), // JS:165 (DARK ? 11 : 11.5)
        (.stemEndDark, 11), // JS:165
        (.calloutHeight, 38), // CSS:240 height: 38px
        (.calloutRadius, 19), // CSS:240 border-radius: 19px
        (.calloutGap, 8), // CSS:240 gap: 8px
        (.calloutLeading, 14), // JS:178 paddingLeft = '14px'
        (.calloutTrailing, 5), // CSS:240 padding: 0 5px 0 5px
        (.calloutNameTrailing, 1), // CSS:243 .callout .nm { padding-right: 1px; }
        (.calloutTrailingNoChip, 14), // JS:177 if (!chip) co.style.paddingRight = '14px'
        (.chipHeight, 26), // CSS:244 .chip { height: 26px; }
        (.chipRadius, 13), // CSS:244 border-radius: 13px
        (.chipPadding, 10), // CSS:244 padding: 0 10px
        (.calloutEdge, 16), // JS:183 Math.max(16, Math.min(402 - 16 - w, left)); DJS:155-164
        (.chanceGauge, 34), // CSS:227 .mk .gauge { width: 34px; height: 34px; }
        (.chanceGaugeStrokeLight, 4), // JS:163 sw: 4
        (.chanceGaugeStrokeDark, 3), // JS:163 sw: 3
        (.chanceGaugeInset, 0.3), // JS:44 R = c - o.sw / 2 - 0.3
        (.chanceCoreLight, 12), // CSS:236 .mk.chance .core { width: 12px; height: 12px; }
        (.chanceStemEnd, 17), // JS:165 o.kind === 'chance' ? 17
        (.chipChanceLeading, 7), // CSS:246 padding: 0 10px 0 7px
        (.chipPie, 14), // CSS:248 .chip.chance i { width: 14px; height: 14px; }
        (.chipPieGap, 5), // CSS:244 gap: 5px
        (.chipPieInset, 0.4), // JS:51 R = c - 0.4
        (.chipRing, 1.2), // CSS:246 inset 0 0 0 1.2px
        (.panelCorner, 38), // CSS:220 border-radius: 38px 38px 0 0
        (.sheetGradient, 120), // CSS:222 var(--sheet) 120px
        (.grabberWidth, 36), // CSS:221 width: 36px
        (.grabberHeight, 5), // CSS:221 height: 5px
        (.grabberRadius, 3), // CSS:221 border-radius: 3px
        (.grabberTop, 7), // CSS:221 top: 7px
        (.contentTop, 22), // H:16 .inner { padding: 22px 20px 0; }
        (.marginBottomBar, 20), // H:16
        (.marginOutside, 16), // DUO:76 .inner { padding-left: 16px; padding-right: 16px; }; DUOD:81; DUOB:82, :86
        (.topRow, 36), // H:17, CSS:292 .btn-round { height: 36px; }; DUO:71 .toprow { min-height: 36px; }
        (.districtLine, 20), // CSS:277 .meta { font: 400 15px/20px ... }
        (.nameGap, 9), // H:20 .schoolname { margin-top: 9px; }
        (.nameLine, 27), // CSS:276 .schoolname { font: 700 22px/27px ... }
        (.heroGap, 8), // H:21 .hero { ... margin-top: 8px; }
        (.statusLine, 66), // H:22 .status { font: 700 68px/66px ... }
        (.statusLeading, -3), // H:22 margin-left: -3px
        (.dayGap, 5), // H:27 .dayrow { ... margin-top: 5px; }
        (.dayLine, 25), // H:28 .day { font: 600 20px/25px ... }
        (.clock, 14), // H:30 .posted i { width: 14px; height: 14px; }
        (.postedGap, 5), // H:29 .posted { ... gap: 5px; }
        (.postedLine, 20), // H:29 font: 400 15px/20px
        (.postedBaseline, 7), // H:30, half of 14
        (.detailsGap, 6), // H:33 .details { margin-top: 6px; }
        (.detailsLine, 20), // H:33 font: 400 15px/20px
        (.cardGap, 17), // H:36 .mod { margin-top: 17px; }
        (.cardGapAfterDetails, 14), // H:38 body.known .details + .mod { margin-top: 14px; }
        (.cardRadius, 20), // H:36 border-radius: 20px
        (.cardTop, 13), // H:36 padding: 13px 16px 14px
        (.cardSide, 16), // H:36
        (.cardBottom, 14), // H:36
        (.keyLine, 15), // H:39 .mod .k { font: 600 12px/15px ... }
        (.countsGap, 8), // H:58 .yr { margin-top: 8px; }
        (.countsLine, 22), // H:58 font: 600 17px/22px
        (.chanceHeroGap, 12), // HC:15, D1:18 .hero { margin-top: 12px; }
        (.chancePillRow, 26), // HC:53, D1:60 the hidden badge's line: .hero at 394, .big at 430 less its 10, measured
        (.chanceNumberGap, 10), // HC:16, D1:19 .big { margin: 10px 0 0 -3px; }
        (.chanceNumberLine, 68), // HC:16, D1:19 font: 800 82px/68px
        (.chanceNumberLeading, -3), // HC:16, D1:19 margin-left: -3px
        (.percentLine, 36), // HC:17, D1:20 .big small { font: 700 36px/36px; }
        (.percentTop, 1), // HC:17, D1:20 margin: 1px 0 0 4px
        (.percentGap, 4), // HC:17, D1:20
        (.chanceLineGap, 8), // HC:22, D1:25 .lead { margin-top: 8px; }
        (.chanceLine, 25), // HC:22, D1:25 font: 600 20px/25px
        (.delayGap, 12), // HC:24, D1B:27 .status { margin-top: 12px; }
        (.delayLine, 20), // HC:24, D1B:27 font: 400 15px/20px
        (.boneRadius, 6), // D5:71 .bone { border-radius: 6px; }
        (.boneShortHeight, 18), // D5:72 .bone.short { height: 18px; }
        (.boneNameHeight, 26), // D5:73 .bone.name { height: 26px; }
        (.cantReachLine, 40), // CSS:272 .title { font: 700 34px/40px; }, D5R:80
        (.updateGap, 17), // D6:74 .live { margin-top: 17px; }
        (.updateLine, 15), // D6:74 font: 500 12px/15px
        (.factGap, 5), // D2:78 .fact { margin-top: 5px; }
        (.factLine, 25), // D2:78 font: 600 20px/25px
        (.nothingLine, 40), // CSS:272 .title { font: 700 34px/40px; }, D3:96
        (.keyGap, 6), // H:39 .mod .k { gap: 6px }
        (.keyMark, 13), // H:40 .mod .k i { width: 13px; height: 13px }
        (.cardLineGap, 6), // H:43 .wed { margin-top: 6px }; D4:74 .other
        (.cardLine, 21), // H:47, D4:75 font: 600 17px/21px
        (.cardNoteLine, 18), // H:48, D4:76 font: 400 14px/18px
        (.cardNumberLine, 42), // H:44 .wed .n { font: 700 44px/42px }
        (.cardPercentLine, 22), // H:45 font: 700 22px/22px
        (.cardPercentTop, 2), // H:45 margin: 2px 0 0 2px
        (.cardPercentGap, 2), // H:45
        (.cardTextGap, 12), // H:46 .wed .l { margin-left: 12px }
        (.cardTextBottom, 3), // H:46 padding-bottom: 3px
        (.bandLine, 18), // D4C:53 .today { font: 600 14px/18px }
        (.bandGap, 6), // D4C:53 gap: 6px
        (.bandMark, 9), // D4C:54 .today i { width: 9px; height: 9px }
        (.shapeBox, 12), // JS:102 S('0 0 12 12', ...)
        (.shapeDot, 10), // JS:102 circle r="5"
        (.shapeRing, 8.2), // JS:103, :105 circle r="4.1"
        (.shapeRingStroke, 1.9), // JS:103, :105 stroke-width="1.9"
        (.shapeDiamond, 10.4), // JS:104 M6 .8 11.2 6 6 11.2.8 6z
        (.draftChanceCard, 166), // bands.out chance: 166
        (.draftSeasonCard, 126), // bands.out season: 126
        (.draftCardToCard, 10), // H:37 .mod + .mod { margin-top: 10px; }
        (.draftContentStatusOnly, 517), // bands.out statusOnly: 517
        (.draftContentDetails, 540), // bands.out details: 540
        (.gapBottomBarStatusOnly, 14), // H:14 .sheet { top: 260px; }; bands.out gap 14
        (.gapBottomBarDetails, 11), // H:15 body.known .sheet { top: 240px; }; bands.out gap 11
        (.gapBesideStatusOnly, 21), // DUO:68 .sheet { top: 140px; }; bands.out 21
        (.gapBesideDetails, 24), // DUOD:77 body.known .sheet { top: 114px; }; bands.out 24
        (.gapUnderStatusOnly, 27), // DUOB:72 .sheet { top: 134px; }; bands.out 27
        (.markerAboveRestBottomBarStatusOnly, 109), // H:14 260; H:108 DY = 4, H:156 y: 147 + DY
        (.markerAboveRestBottomBarDetails, 100), // H:15 240; H:108 DY = -7, H:156
        (.markerAboveRestBesideStatusOnly, 53), // DUO:68 140; DUO:125 PY = 87
        (.markerAboveRestBesideDetails, 30), // DUOD:77 114; DUOD:131 PY = 84
        (.markerAboveRestUnderStatusOnly, 49), // DUOB:72 134; DUOB:135 PY = 85
        (.chanceRestAboveBottomBar, 503), // HC:9, D1:12 .sheet { top: 288px; }; 791 - 288
        (.markerAboveRestBottomBarChance, 141), // HC:83, D1:70 pin({ y: 147 }); 288 - 147
    ]

    func testEveryBandIsInTheWrittenTableOnce() {
        XCTAssertEqual(written.map { $0.0 }, Band.allCases)
        XCTAssertEqual(written.count, 119)
    }

    func testEveryLengthIsTheDrafts() {
        for (band, length) in written {
            XCTAssertEqual(Bands.length(band), length, "\(band)")
        }
    }

    func testTheStemStopsWhereEachLookDrawsIt() {
        XCTAssertEqual(Bands.stemEnd(in: .light), 11.5)
        XCTAssertEqual(Bands.stemEnd(in: .dark), 11)
    }

    /// The build spec's sums (2.7, bands.out), from the lengths above: the bands above the
    /// cards, the draft's two contents, and the season card M1 draws (no strip).
    func testTheDraftsContentIsTheSumOfItsBands() {
        let above = [Band.contentTop, .topRow, .nameGap, .nameLine, .heroGap, .statusLine, .dayGap, .dayLine]
            .map { Bands.length($0) }
            .reduce(0, +)
        XCTAssertEqual(above, 198)
        let statusOnly = above + Bands.length(.cardGap) + Bands.length(.draftChanceCard)
            + Bands.length(.draftCardToCard) + Bands.length(.draftSeasonCard)
        XCTAssertEqual(statusOnly, Bands.length(.draftContentStatusOnly))
        let details = statusOnly + Bands.length(.detailsGap) + Bands.length(.detailsLine)
            - Bands.length(.cardGap) + Bands.length(.cardGapAfterDetails)
        XCTAssertEqual(details, Bands.length(.draftContentDetails))
        let seasonCard = [Band.cardTop, .keyLine, .countsGap, .countsLine, .cardBottom]
            .map { Bands.length($0) }
            .reduce(0, +)
        XCTAssertEqual(seasonCard, 72)
        // Without the chance card and the strip: 287 and 310 (2.7).
        XCTAssertEqual(above + Bands.length(.cardGap) + seasonCard, 287)
        XCTAssertEqual(above + Bands.length(.detailsGap) + Bands.length(.detailsLine)
            + Bands.length(.cardGapAfterDetails) + seasonCard, 310)
    }

    /// The chance's hero (route step 6) lands where sheet D's D1 and D1b draw it, from the rest
    /// and the lengths of Bands, against the boxes the draft's renderer gives (Playwright
    /// 1.63.0's Chromium, the pages with the fixtures' words, the route step 6 notes): the
    /// school's name ends at 382, the number's line box is 430 to
    /// 498, its sign's starts at 431, the chance's line is 506 to
    /// 531 and the late start's 543 to 563, on the iPhone (the
    /// panel at 288) and 148 higher on the closed Duo (at 140).
    func testTheChanceLandsWhereTheDraftDrawsIt() {
        let sum = { (bands: [Band]) -> Double in bands.map { Bands.length($0) }.reduce(0, +) }
        for (rest, shift) in [(288.0, 0.0), (140.0, 148.0)] {
            let name = rest + sum([.contentTop, .topRow, .nameGap, .nameLine])
            let number = name + sum([.chanceHeroGap, .chancePillRow, .chanceNumberGap])
            let line = number + sum([.chanceNumberLine, .chanceLineGap])
            let delay = line + sum([.chanceLine, .delayGap])
            XCTAssertEqual(name, 382 - shift, "the name's bottom, rest \(rest)")
            XCTAssertEqual(number, 430 - shift, "the number's top, rest \(rest)")
            XCTAssertEqual(number + Bands.length(.chanceNumberLine), 498 - shift, "the number's bottom, rest \(rest)")
            XCTAssertEqual(number + Bands.length(.percentTop), 431 - shift, "the sign's top, rest \(rest)")
            XCTAssertEqual(line, 506 - shift, "the line's top, rest \(rest)")
            XCTAssertEqual(line + Bands.length(.chanceLine), 531 - shift, "the line's bottom, rest \(rest)")
            XCTAssertEqual(delay, 543 - shift, "the late start's top, rest \(rest)")
            XCTAssertEqual(delay + Bands.length(.delayLine), 563 - shift, "the late start's bottom, rest \(rest)")
            // The line that says nothing is posted yet and how new that is (lead R39) stands in the late
            // start's place, or right under it, in the same type: where pixels.swift looks for it.
            let fresh = delay + Bands.length(.delayLine) + ChanceBands.freshnessGap
            XCTAssertEqual(fresh, 567 - shift, "the line under the late start, rest \(rest)")
        }
    }

    /// The other statuses and nothing posted (route step 9) land where sheet D's D2 and D3 draw
    /// them, from the rest and the lengths of Bands, against the boxes the draft's renderer gives
    /// (the pages with the fixtures' words) on the iPhone, the panel at 260: the fact line 433 to
    /// 458 under "Delayed" and 499 to 524 under the two lines of "Early dismissal", the season
    /// card 505 and 571; nothing posted's two lines 362 to 442, its day 447, the grey line's two
    /// lines 478 to 518 and the season card 14 under them.
    func testTheOtherStatesLandWhereSheetDDrawsThem() {
        let sum = { (bands: [Band]) -> Double in bands.map { Bands.length($0) }.reduce(0, +) }
        let word = 260 + sum([.contentTop, .topRow, .nameGap, .nameLine, .heroGap])
        XCTAssertEqual(word, 362)
        for (lines, fact, card) in [(1.0, 433.0, 505.0), (2.0, 499.0, 571.0)] {
            let top = word + lines * Bands.length(.statusLine) + Bands.length(.factGap)
            XCTAssertEqual(top, fact, "\(lines) lines")
            XCTAssertEqual(top + sum([.factLine, .dayGap, .dayLine, .cardGap]), card, "\(lines) lines")
        }
        let day = word + 2 * Bands.length(.nothingLine) + Bands.length(.dayGap)
        XCTAssertEqual(day, 447)
        let wait = day + sum([.dayLine, .detailsGap])
        XCTAssertEqual(wait, 478)
        XCTAssertEqual(wait + 2 * Bands.length(.detailsLine) + Bands.length(.cardGapAfterDetails), 532)
    }

    /// The other days (route step 12) land where sheet D's D1c and D4 draw them, as above: under
    /// "Closed" the first card's top 475, its key 488 to 503, its line 509 to 530 and a grey line
    /// to 548, its foot 562, the next card 10 under it at 572; the chance's card, its number 509 to
    /// 551 and its foot 565; under the name where the chance leads, the line 382 to 400 and the
    /// number 448 to 516; "Closed tomorrow" 362 to 402, its day 407 and the season card 449.
    func testTheOtherDaysLandWhereSheetDDrawsThem() {
        let sum = { (bands: [Band]) -> Double in bands.map { Bands.length($0) }.reduce(0, +) }
        let word = 260 + sum([.contentTop, .topRow, .nameGap, .nameLine, .heroGap])
        let card = word + sum([.statusLine, .dayGap, .dayLine, .cardGap])
        XCTAssertEqual(card, 475)
        let line = card + sum([.cardTop, .keyLine, .cardLineGap])
        XCTAssertEqual(line, 509)
        let foot = line + sum([.cardLine, .cardNoteLine, .cardBottom])
        XCTAssertEqual(foot, 562)
        XCTAssertEqual(foot + Bands.length(.draftCardToCard), 572)
        XCTAssertEqual(line + sum([.cardNumberLine, .cardBottom]), 565)
        // The words beside the number, with a late start under them, are as high as the number.
        XCTAssertEqual(sum([.cardLine, .cardNoteLine, .cardTextBottom]), Bands.length(.cardNumberLine))
        let name = 288 + sum([.contentTop, .topRow, .nameGap, .nameLine])
        XCTAssertEqual(name, 382)
        XCTAssertEqual(name + Bands.length(.bandLine), 400)
        XCTAssertEqual(name + sum([.bandLine, .chanceHeroGap, .chancePillRow, .chanceNumberGap]), 448)
        // D7 (route step 14): the season card with its line on two, 475 to 569.
        XCTAssertEqual(card + sum([.cardTop, .keyLine, .countsGap, .countsLine, .countsLine, .cardBottom]), 569)
        // D8 (route step 13), the panel at 240: the campus 334 to 354, so the big word 362 again;
        // the note 464 to 484 and the season card 498.
        let campus = 240 + sum([.contentTop, .topRow, .nameGap, .nameLine])
        XCTAssertEqual(campus, 334)
        let note = campus + sum([.districtLine, .heroGap, .statusLine, .dayGap, .dayLine, .detailsGap])
        XCTAssertEqual(note, 464)
        XCTAssertEqual(note + sum([.detailsLine, .cardGapAfterDetails]), 498)
        let day = word + sum([.nothingLine, .dayGap])
        XCTAssertEqual(day, 407)
        XCTAssertEqual(day + sum([.dayLine, .cardGap]), 449)
    }

    /// The first read and the update line (route step 8) land where sheet D's D5 and D6 draw
    /// them, from the rest and the lengths of Bands, against the boxes the draft's renderer
    /// gives (Playwright 1.63.0's Chromium, the pages with tour-closed's words): on the iPhone
    /// (the panel at 260) the district line's bone 291 to 309, centred in its row, and the
    /// name's 327 to 353, 30% and 80% of the column; the line that says the data cannot be
    /// reached, two lines of 40 from 282 to 362; the update line 564 to 579, 17 under the
    /// season card; and 120 higher on the closed Duo (the panel at 140).
    func testTheFirstReadAndTheUpdateLineLandWhereTheDraftDrawsThem() {
        let sum = { (bands: [Band]) -> Double in bands.map { Bands.length($0) }.reduce(0, +) }
        XCTAssertEqual(Bands.share(.boneShort), 0.3)
        XCTAssertEqual(Bands.share(.boneName), 0.8)
        XCTAssertEqual(BandShare.allCases, [.boneShort, .boneName])
        XCTAssertEqual(Bands.share(.boneShort) * 362, 108.6, accuracy: 0.01, "D5's 108.594 on the iPhone's 362 column")
        XCTAssertEqual(Bands.share(.boneName) * 341, 272.8, accuracy: 0.01, "D5's 272.797 on the Duo mock-up's 341 column")
        for (rest, shift) in [(260.0, 0.0), (140.0, 120.0)] {
            let row = rest + Bands.length(.contentTop)
            let short = row + (Bands.length(.topRow) - Bands.length(.boneShortHeight)) / 2
            let name = row + sum([.topRow, .nameGap])
            XCTAssertEqual(short, 291 - shift, "the short bone's top, rest \(rest)")
            XCTAssertEqual(short + Bands.length(.boneShortHeight), 309 - shift, "rest \(rest)")
            XCTAssertEqual(name, 327 - shift, "the name's bone's top, rest \(rest)")
            XCTAssertEqual(name + Bands.length(.boneNameHeight), 353 - shift, "rest \(rest)")
            XCTAssertEqual(row + 2 * Bands.length(.cantReachLine), 362 - shift, "the line's two lines, rest \(rest)")
            let card = row + sum([.topRow, .nameGap, .nameLine, .heroGap, .statusLine, .dayGap, .dayLine, .cardGap])
            let cardBottom = card + sum([.cardTop, .keyLine, .countsGap, .countsLine, .cardBottom])
            XCTAssertEqual(card, 475 - shift, "the season card's top, rest \(rest)")
            XCTAssertEqual(cardBottom + Bands.length(.updateGap), 564 - shift, "the update line's top, rest \(rest)")
            XCTAssertEqual(cardBottom + sum([.updateGap, .updateLine]), 579 - shift, "the update line's bottom, rest \(rest)")
        }
    }
}
