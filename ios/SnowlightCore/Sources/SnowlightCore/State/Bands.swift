// Every length of My School's drawing, in points, as approved draft 3 draws it.
//
// This table is the only place such a length is written. The views read it, and
// PanelPlace.swift builds the panel's place from it; no view holds a length of its own.
//
// The values are approved draft 3's: its My School page (design/app/premium/d3t/
// myschool-closed-light.html, "H" below; the details form "HD" is H with one more line),
// its style sheet (d3t/app.css, "CSS") and script (d3t/app.js, "JS"), and the iPhone Duo
// mock-ups drawn from it (design/app/duo/html/closed-myschool-light.html "DUO",
// closed-details-light.html "DUOD", closed-myschool-under-light.html "DUOB", duo.js "DJS"),
// each with its line beside it. The chance (route step 6) is approved draft 3's "My School,
// chance" (design/app/premium/d3t/myschool-chance-light.html, "HC") as sheet D's D1 and D1b
// draw it (design/app/sheet-d/html/d1-chance-light.html "D1", d1b-chance-delay-light.html
// "D1B"; the Duo's: duo/html/closed-chance-light.html "DUOC"), with the approved draft's own
// marker and chip of the chance (CSS and JS). The first read and the update line (route step
// 8) are sheet D's D5 and D6 (d5-loading-light.html "D5", d5-cant-reach-light.html "D5R",
// d6-live-light.html "D6"), which copy the approved closed page. The other statuses and nothing
// posted (route step 9) are its D2 and D3 (d2-delayed-light.html "D2", alt-d3-balanced-light.html
// "D3"), which copy it too, and the other days (step 12) its D1c and D4
// (d1c-closed-with-chance-card-light.html, the approved page's own card; d4a-today-and-tomorrow-light.html
// "D4", d4c-evening-after-closed-light.html "D4C"). The draft's full content heights are summed from those
// lines by the build spec's bands.mjs (bands.out). Only what M1 draws is here: the parts
// the build spec leaves out (the map picture, the snowfall, the crests) bring their lengths when
// they are drawn; those of the weather, the next day's night, the season strip and the schools
// around are in ClosedBands.swift, the share button's in ChanceBands.swift. Type sizes and tracking are the kit's type styles; a line's height (its CSS line
// box) is here, since the bands are stacked from it. The shadows' lengths stay with the
// shadows, in Shadows.swift.

/// The names of the lengths.
public enum Band: Equatable, Hashable, Sendable, CaseIterable {
    // The map window.

    /// The fade at the window's top: 90 high, the full width. CSS:219.
    case topFade
    /// The school marker's core: 16 round. CSS:226.
    case markerCore
    /// The school's dot, from the window's leading edge, on every shape. H:156, DUO:174, DUOB:187.
    case markerX
    /// The stem's width. CSS:228.
    case stemWidth
    /// How far above the dot the stem starts and the callout's bottom sits (`lift: 30`). JS:158, :166, :185.
    case calloutLift
    /// Where the stem stops above the dot in the light look. JS:165.
    case stemEndLight
    /// Where the stem stops above the dot in the dark look. JS:165.
    case stemEndDark
    /// The callout's height. CSS:240.
    case calloutHeight
    /// The callout's corner radius. CSS:240.
    case calloutRadius
    /// The gap between the callout's name and its chip. CSS:240.
    case calloutGap
    /// The callout's leading padding with no crest. JS:178.
    case calloutLeading
    /// The callout's trailing padding. CSS:240.
    case calloutTrailing
    /// The padding after the name in the callout. CSS:243.
    case calloutNameTrailing
    /// The callout's trailing padding with no chip. JS:177.
    case calloutTrailingNoChip
    /// The chip's height. CSS:244.
    case chipHeight
    /// The chip's corner radius. CSS:244.
    case chipRadius
    /// The chip's padding on each side. CSS:244.
    case chipPadding
    /// How far the callout is kept from the edges of the map's area. JS:183; DJS:155-164.
    case calloutEdge
    /// The chance's ring under the school's dot: 34 round. CSS:227, JS:163.
    case chanceGauge
    /// The ring's stroke in the light look. JS:163.
    case chanceGaugeStrokeLight
    /// The ring's stroke in the dark look. JS:163.
    case chanceGaugeStrokeDark
    /// How far inside half its stroke the ring's circle runs. JS:44.
    case chanceGaugeInset
    /// The chance marker's core in the light look: 12 round (the dark look keeps the 16 of
    /// `markerCore`). CSS:236.
    case chanceCoreLight
    /// Where the stem stops above the dot under the chance, in both looks. JS:165.
    case chanceStemEnd
    /// The chance chip's leading padding. CSS:246.
    case chipChanceLeading
    /// The chance chip's pie: 14 round. CSS:248, JS:174.
    case chipPie
    /// The gap between the pie and the chip's word. CSS:244.
    case chipPieGap
    /// How far inside its box the pie's disc runs. JS:51.
    case chipPieInset
    /// The chance chip's ring, inside its edge. CSS:246.
    case chipRing

    // The panel.

    /// The panel's top corner radius. CSS:220.
    case panelCorner
    /// How far down the dark panel's gradient runs, from its top color to `sheet`. CSS:222.
    case sheetGradient
    /// The grabber's width. CSS:221.
    case grabberWidth
    /// The grabber's height. CSS:221.
    case grabberHeight
    /// The grabber's corner radius. CSS:221.
    case grabberRadius
    /// The grabber's distance below the panel's top. CSS:221.
    case grabberTop
    /// The content's inset from the panel's top. H:16.
    case contentTop
    /// The content's leading and trailing inset where the tab bar runs along the bottom. H:16.
    case marginBottomBar
    /// The content's leading and trailing inset on the closed Duo, both layouts. DUO:76; DUOD:81; DUOB:82, :86.
    case marginOutside
    /// The top row's height, kept with nothing in it to set it. H:17, CSS:292 (the 36 round
    /// button sets it in the draft); DUO:71.
    case topRow
    /// The district line's line box. CSS:277.
    case districtLine
    /// The gap above the school's name. H:20.
    case nameGap
    /// The school name's line box. CSS:276.
    case nameLine
    /// The gap above the hero row. H:21.
    case heroGap
    /// The status word's line box. H:22.
    case statusLine
    /// The status word's leading offset from the content's edge. H:22.
    case statusLeading
    /// The gap above the day row. H:27.
    case dayGap
    /// The day's line box. H:28.
    case dayLine
    /// The clock glyph's size. H:30.
    case clock
    /// The gap between the clock and Posted. H:29.
    case postedGap
    /// Posted's line box. H:29.
    case postedLine
    /// How far the clock-and-Posted pair's centre sits above the day's baseline: half the
    /// clock, whose bottom edge is on the baseline. H:30.
    case postedBaseline
    /// The gap above the details line. H:33.
    case detailsGap
    /// The details line's line box. H:33.
    case detailsLine
    /// The gap above the season card, under the day row. H:36.
    case cardGap
    /// The gap above the season card, under the details line. H:38.
    case cardGapAfterDetails
    /// The season card's corner radius. H:36.
    case cardRadius
    /// The season card's top padding. H:36.
    case cardTop
    /// The season card's padding on each side. H:36.
    case cardSide
    /// The season card's bottom padding. H:36.
    case cardBottom
    /// The card key's line box. H:39.
    case keyLine
    /// The gap above the counts line. H:58.
    case countsGap
    /// The counts line's line box. H:58.
    case countsLine

    // The chance (route step 6: sheet D's D1 and D1b, the approved chance page's hero).

    /// The gap above the hero row, under the school's name. HC:15, D1:18.
    case chanceHeroGap
    /// The row of the "High chance" badge, where there is one (from 50%): the line its 26 pt
    /// box sets, measured in the draft's renderer. HC:53, D1:60, CSS:298.
    case chancePillRow
    /// The gap above the big number. HC:16, D1:19.
    case chanceNumberGap
    /// The big number's line box. HC:16, D1:19.
    case chanceNumberLine
    /// The big number's leading offset from the content's edge. HC:16, D1:19.
    case chanceNumberLeading
    /// The sign's line box, its top at the number's. HC:17, D1:20.
    case percentLine
    /// The sign's top below the number's line box's top. HC:17, D1:20.
    case percentTop
    /// The gap between the number and its sign. HC:17, D1:20.
    case percentGap
    /// The gap above the chance's line. HC:22, D1:25.
    case chanceLineGap
    /// The chance's line's line box. HC:22, D1:25.
    case chanceLine
    /// The gap above the late start's line. HC:24, D1B:27.
    case delayGap
    /// The late start's line box. HC:24, D1B:27.
    case delayLine

    // The first read and the update line (route step 8, sheet D's D5 and D6).

    /// The loading bones' corner radius. D5:71 .bone { border-radius: 6px }.
    case boneRadius
    /// The district line's bone, centred in the top row. D5:72 .bone.short { height: 18px }.
    case boneShortHeight
    /// The name's bone, in the name's place. D5:73 .bone.name { height: 26px }.
    case boneNameHeight
    /// The line that says the data cannot be reached: its line box. CSS:272 .title { font: 700 34px/40px }, D5R:80.
    case cantReachLine
    /// The gap above the update line. D6:74 .live { margin-top: 17px }.
    case updateGap
    /// The update line's line box. D6:74 font: 500 12px/15px.
    case updateLine

    // The other statuses and nothing posted (route step 9, sheet D's D2 and D3).

    /// The gap above the fact line of a late start or an early dismissal. D2:78 .fact { margin-top: 5px }.
    case factGap
    /// The fact line's line box. D2:78 font: 600 20px/25px.
    case factLine
    /// The line that nothing is posted, in the big word's place: its line box. CSS:272 .title
    /// { font: 700 34px/40px }, D3:96.
    case nothingLine

    // The other days' cards and lines (route step 12, sheet D's D1c and D4).

    /// The gap between a card's key and the mark before it. H:39 .mod .k { gap: 6px }.
    case keyGap
    /// The mark before a card's key: a status's shape, or the chance's pie. H:40 .mod .k i { width: 13px; height: 13px }.
    case keyMark
    /// The gap above a card's line, or its number, under the key. H:43 .wed { margin-top: 6px }; D4:74 .other.
    case cardLineGap
    /// A card's line's line box. H:47, D4:75 font: 600 17px/21px.
    case cardLine
    /// The line box of the grey lines under it. H:48, D4:76 font: 400 14px/18px.
    case cardNoteLine
    /// The chance's number in a card: its line box. H:44 .wed .n { font: 700 44px/42px }.
    case cardNumberLine
    /// Its sign's line box. H:45 font: 700 22px/22px.
    case cardPercentLine
    /// The sign's top below the number's line box's top. H:45 margin: 2px 0 0 2px.
    case cardPercentTop
    /// The gap between the number and its sign. H:45.
    case cardPercentGap
    /// The gap between the number and the words beside it. H:46 .wed .l { margin-left: 12px }.
    case cardTextGap
    /// How far the words' foot sits above the number's. H:46 padding-bottom: 3px.
    case cardTextBottom
    /// The line of another day under the school's name: its line box. D4C:53 .today { font: 600 14px/18px }.
    case bandLine
    /// The gap between its mark and its words. D4C:53 gap: 6px.
    case bandGap
    /// Its mark. D4C:54 .today i { width: 9px; height: 9px }.
    case bandMark
    /// The box a status's shape is drawn in. JS:102 S('0 0 12 12', ...)
    case shapeBox
    /// A closing's shape in it: a disc, across. JS:102 circle r="5".
    case shapeDot
    /// A delay's, and an early dismissal's: a ring, across the middle of its stroke. JS:103, :105 circle r="4.1".
    case shapeRing
    /// The ring's stroke. JS:103, :105 stroke-width="1.9".
    case shapeRingStroke
    /// Remote learning's: a diamond, from point to point. JS:104 M6 .8 11.2 6 6 11.2.8 6z.
    case shapeDiamond

    // Where the panel rests (build spec 2.0 and 2.7; RD-11 as ruled).

    /// The draft's chance card, all of it. bands.out (H:43-55, :88-96).
    case draftChanceCard
    /// The draft's season card with its strip and month names. bands.out (H:36, :39, :58-62, :98-103).
    case draftSeasonCard
    /// The gap between the draft's two cards. H:37.
    case draftCardToCard
    /// The draft's content, status only. bands.out.
    case draftContentStatusOnly
    /// The draft's content, details known. bands.out.
    case draftContentDetails
    /// The gap the draft leaves under its content above the tab bar, status only: 791 - 260 - 517. H:14.
    case gapBottomBarStatusOnly
    /// The same, details known: 791 - 240 - 540. H:15.
    case gapBottomBarDetails
    /// The gap above the closed Duo's bottom edge, Beside the map, status only: 678 - 140 - 517. DUO:68.
    case gapBesideStatusOnly
    /// The same, details known: 678 - 114 - 540. DUOD:77.
    case gapBesideDetails
    /// The gap above the closed Duo's bottom edge, Under the controls, status only: 678 - 134 - 517. DUOB:72.
    case gapUnderStatusOnly
    /// The school's dot above the panel's rest, tab bar along the bottom, status only: 260 - 151. H:14, :108, :156.
    case markerAboveRestBottomBarStatusOnly
    /// The same, details known: 240 - 140. H:15, :108, :156.
    case markerAboveRestBottomBarDetails
    /// The same on the closed Duo, Beside the map, status only: 140 - 87. DUO:68, :125.
    case markerAboveRestBesideStatusOnly
    /// The same, details known: 114 - 84. DUOD:77, :131.
    case markerAboveRestBesideDetails
    /// The same, Under the controls, status only: 134 - 85. DUOB:72, :135.
    case markerAboveRestUnderStatusOnly
    /// Under the chance, the panel's rest above the tab bar's top: 791 - 288. HC:9, D1:12
    /// (the content runs on under the tab bar, so the drawn rest is the band). On the closed
    /// Duo the chance rests where the status does: DUOC:43 (140), D1 Duo B 134.
    case chanceRestAboveBottomBar
    /// The school's dot above the panel's rest under the chance: 288 - 147. HC:83, D1:70
    /// (DUOC:97 PY = 87, the status-only place on the closed Duo).
    case markerAboveRestBottomBarChance
}

/// The table.
public enum Bands {
    /// The length, in points.
    public static func length(_ band: Band) -> Double {
        switch band {
        case .topFade:
            return 90 // CSS:219 .mapfade { height: 90px }
        case .markerCore:
            return 16 // CSS:226 .mk .core { width: 16px; height: 16px; border-radius: 8px }
        case .markerX:
            return 175 // H:156 pin({ x: 175 }); DUO:174, DUOB:187 pinIn({ x: 175 })
        case .stemWidth:
            return 1 // CSS:228 .mk .stem { width: 1px }
        case .calloutLift:
            return 30 // JS:158 lift: 30; the stem from -o.lift (JS:166), the callout at o.y - o.lift - h (JS:185)
        case .stemEndLight:
            return 11.5 // JS:165 stemFrom = DARK ? 11 : 11.5
        case .stemEndDark:
            return 11 // JS:165
        case .calloutHeight:
            return 38 // CSS:240 .callout { height: 38px }
        case .calloutRadius:
            return 19 // CSS:240 border-radius: 19px
        case .calloutGap:
            return 8 // CSS:240 gap: 8px
        case .calloutLeading:
            return 14 // JS:178 if (!o.crestOn) co.style.paddingLeft = '14px'
        case .calloutTrailing:
            return 5 // CSS:240 padding: 0 5px 0 5px
        case .calloutNameTrailing:
            return 1 // CSS:243 .callout .nm { padding-right: 1px }
        case .calloutTrailingNoChip:
            return 14 // JS:177 if (!chip) co.style.paddingRight = '14px'
        case .chipHeight:
            return 26 // CSS:244 .chip { height: 26px }
        case .chipRadius:
            return 13 // CSS:244 border-radius: 13px
        case .chipPadding:
            return 10 // CSS:244 padding: 0 10px
        case .calloutEdge:
            return 16 // JS:183 Math.max(16, Math.min(402 - 16 - w, left)); DJS:155-164 pinIn
        case .chanceGauge:
            return 34 // CSS:227 .mk .gauge { width: 34px; height: 34px }; JS:163 size: 34
        case .chanceGaugeStrokeLight:
            return 4 // JS:163 gauge(o.pct, { size: 34, sw: 4, ... })
        case .chanceGaugeStrokeDark:
            return 3 // JS:163 DARK ? gauge(o.pct, { size: 34, sw: 3, ... })
        case .chanceGaugeInset:
            return 0.3 // JS:44 R = c - o.sw / 2 - 0.3
        case .chanceCoreLight:
            return 12 // CSS:236 html[data-theme="light"] .mk.chance .core { width: 12px; height: 12px }
        case .chanceStemEnd:
            return 17 // JS:165 stemFrom = o.kind === 'chance' ? 17 : ...
        case .chipChanceLeading:
            return 7 // CSS:246 .chip.chance { padding: 0 10px 0 7px }
        case .chipPie:
            return 14 // CSS:248 .chip.chance i { width: 14px; height: 14px }; JS:174 size: 14
        case .chipPieGap:
            return 5 // CSS:244 .chip { gap: 5px }
        case .chipPieInset:
            return 0.4 // JS:51 R = c - 0.4
        case .chipRing:
            return 1.2 // CSS:246 box-shadow: inset 0 0 0 1.2px
        case .panelCorner:
            return 38 // CSS:220 .sheet { border-radius: 38px 38px 0 0 }
        case .sheetGradient:
            return 120 // CSS:222 linear-gradient(180deg, #202127 0, var(--sheet) 120px)
        case .grabberWidth:
            return 36 // CSS:221 .sheet .grab { width: 36px }
        case .grabberHeight:
            return 5 // CSS:221 height: 5px
        case .grabberRadius:
            return 3 // CSS:221 border-radius: 3px
        case .grabberTop:
            return 7 // CSS:221 top: 7px
        case .contentTop:
            return 22 // H:16 .inner { padding: 22px 20px 0 }
        case .marginBottomBar:
            return 20 // H:16
        case .marginOutside:
            return 16 // DUO:76 .inner { padding-left: 16px; padding-right: 16px }; DUOD:81; DUOB:82 (S + 16px), :86
        case .topRow:
            return 36 // H:17 .toprow, set by CSS:292 .btn-round { height: 36px }; DUO:71 .toprow { min-height: 36px }
        case .districtLine:
            return 20 // CSS:277 .meta { font: 400 15px/20px }
        case .nameGap:
            return 9 // H:20 .schoolname { margin-top: 9px }
        case .nameLine:
            return 27 // CSS:276 .schoolname { font: 700 22px/27px }
        case .heroGap:
            return 8 // H:21 .hero { margin-top: 8px }
        case .statusLine:
            return 66 // H:22 .status { font: 700 68px/66px }
        case .statusLeading:
            return -3 // H:22 margin-left: -3px
        case .dayGap:
            return 5 // H:27 .dayrow { margin-top: 5px }
        case .dayLine:
            return 25 // H:28 .day { font: 600 20px/25px }
        case .clock:
            return 14 // H:30 .posted i { width: 14px; height: 14px }
        case .postedGap:
            return 5 // H:29 .posted { gap: 5px }
        case .postedLine:
            return 20 // H:29 font: 400 15px/20px
        case .postedBaseline:
            return 7 // H:30: half of the clock's 14
        case .detailsGap:
            return 6 // H:33 .details { margin-top: 6px }
        case .detailsLine:
            return 20 // H:33 font: 400 15px/20px
        case .cardGap:
            return 17 // H:36 .mod { margin-top: 17px }
        case .cardGapAfterDetails:
            return 14 // H:38 body.known .details + .mod { margin-top: 14px }
        case .cardRadius:
            return 20 // H:36 border-radius: 20px
        case .cardTop:
            return 13 // H:36 padding: 13px 16px 14px
        case .cardSide:
            return 16 // H:36
        case .cardBottom:
            return 14 // H:36
        case .keyLine:
            return 15 // H:39 .mod .k { font: 600 12px/15px }
        case .countsGap:
            return 8 // H:58 .yr { margin-top: 8px }
        case .countsLine:
            return 22 // H:58 font: 600 17px/22px
        case .chanceHeroGap:
            return 12 // HC:15, D1:18 .hero { margin-top: 12px }
        case .chancePillRow:
            return 26 // HC:53, D1:60 the hidden badge's line, its 26 pt box (CSS:298 .pill { height: 26px }): .hero at 394, .big at 430 less its 10, measured in the draft's renderer
        case .chanceNumberGap:
            return 10 // HC:16, D1:19 .big { margin: 10px 0 0 -3px }
        case .chanceNumberLine:
            return 68 // HC:16, D1:19 .big { font: 800 82px/68px }
        case .chanceNumberLeading:
            return -3 // HC:16, D1:19 margin-left: -3px
        case .percentLine:
            return 36 // HC:17, D1:20 .big small { font: 700 36px/36px }
        case .percentTop:
            return 1 // HC:17, D1:20 margin: 1px 0 0 4px (.big { align-items: flex-start })
        case .percentGap:
            return 4 // HC:17, D1:20 margin-left: 4px
        case .chanceLineGap:
            return 8 // HC:22, D1:25 .lead { margin-top: 8px }
        case .chanceLine:
            return 25 // HC:22, D1:25 .lead { font: 600 20px/25px }
        case .delayGap:
            return 12 // HC:24, D1B:27 .status { margin-top: 12px }
        case .delayLine:
            return 20 // HC:24, D1B:27 font: 400 15px/20px
        case .boneRadius:
            return 6 // D5:71 .bone { border-radius: 6px }
        case .boneShortHeight:
            return 18 // D5:72 .bone.short { height: 18px }
        case .boneNameHeight:
            return 26 // D5:73 .bone.name { height: 26px }
        case .cantReachLine:
            return 40 // CSS:272 .title { font: 700 34px/40px }; D5R:80 <div class="title">
        case .updateGap:
            return 17 // D6:74 .live { margin-top: 17px }
        case .updateLine:
            return 15 // D6:74 font: 500 12px/15px
        case .factGap:
            return 5 // D2:78 .fact { margin-top: 5px }
        case .factLine:
            return 25 // D2:78 font: 600 20px/25px
        case .nothingLine:
            return 40 // CSS:272 .title { font: 700 34px/40px }; D3:96 <div class="title">
        case .keyGap:
            return 6 // H:39 .mod .k { gap: 6px }
        case .keyMark:
            return 13 // H:40 .mod .k i { width: 13px; height: 13px }
        case .cardLineGap:
            return 6 // H:43 .wed { margin-top: 6px }; D4:74 .other
        case .cardLine:
            return 21 // H:47, D4:75 font: 600 17px/21px
        case .cardNoteLine:
            return 18 // H:48, D4:76 font: 400 14px/18px
        case .cardNumberLine:
            return 42 // H:44 .wed .n { font: 700 44px/42px }
        case .cardPercentLine:
            return 22 // H:45 font: 700 22px/22px
        case .cardPercentTop:
            return 2 // H:45 margin: 2px 0 0 2px
        case .cardPercentGap:
            return 2 // H:45
        case .cardTextGap:
            return 12 // H:46 .wed .l { margin-left: 12px }
        case .cardTextBottom:
            return 3 // H:46 padding-bottom: 3px
        case .bandLine:
            return 18 // D4C:53 .today { font: 600 14px/18px }
        case .bandGap:
            return 6 // D4C:53 gap: 6px
        case .bandMark:
            return 9 // D4C:54 .today i { width: 9px; height: 9px }
        case .shapeBox:
            return 12 // JS:102 S('0 0 12 12', ...)
        case .shapeDot:
            return 10 // JS:102 circle r="5"
        case .shapeRing:
            return 8.2 // JS:103, :105 circle r="4.1"
        case .shapeRingStroke:
            return 1.9 // JS:103, :105 stroke-width="1.9"
        case .shapeDiamond:
            return 10.4 // JS:104 M6 .8 11.2 6 6 11.2.8 6z
        case .draftChanceCard:
            return 166 // bands.out chance: 166
        case .draftSeasonCard:
            return 126 // bands.out season: 126
        case .draftCardToCard:
            return 10 // H:37 .mod + .mod { margin-top: 10px }
        case .draftContentStatusOnly:
            return 517 // bands.out statusOnly: 517
        case .draftContentDetails:
            return 540 // bands.out details: 540
        case .gapBottomBarStatusOnly:
            return 14 // H:14 .sheet { top: 260px }: 791 - 260 - 517
        case .gapBottomBarDetails:
            return 11 // H:15 body.known .sheet { top: 240px }: 791 - 240 - 540
        case .gapBesideStatusOnly:
            return 21 // DUO:68 .sheet { top: 140px }: 678 - 140 - 517
        case .gapBesideDetails:
            return 24 // DUOD:77 body.known .sheet { top: 114px }: 678 - 114 - 540
        case .gapUnderStatusOnly:
            return 27 // DUOB:72 .sheet { top: 134px }: 678 - 134 - 517
        case .markerAboveRestBottomBarStatusOnly:
            return 109 // H:14 (260), H:108 and :156 (147 + 4 = 151)
        case .markerAboveRestBottomBarDetails:
            return 100 // H:15 (240), H:108 and :156 (147 - 7 = 140)
        case .markerAboveRestBesideStatusOnly:
            return 53 // DUO:68 (140), DUO:125 (PY = 87)
        case .markerAboveRestBesideDetails:
            return 30 // DUOD:77 (114), DUOD:131 (PY = 84)
        case .markerAboveRestUnderStatusOnly:
            return 49 // DUOB:72 (134), DUOB:135 (PY = 85)
        case .chanceRestAboveBottomBar:
            return 503 // HC:9, D1:12 .sheet { top: 288px }: 791 - 288
        case .markerAboveRestBottomBarChance:
            return 141 // HC:9 (288), HC:83 and D1:70 pin({ y: 147 })
        }
    }

    /// A share of the content's width, 0 to 1: the loading bones' widths, which the draft
    /// gives as shares of the column, not as lengths.
    public static func share(_ share: BandShare) -> Double {
        switch share {
        case .boneShort:
            return 0.3 // D5:72 .bone.short { width: 30% }
        case .boneName:
            return 0.8 // D5:73 .bone.name { width: 80% }
        }
    }

    /// Where the stem stops above the dot in a look. JS:165.
    public static func stemEnd(in look: ResolvedAppearance) -> Double {
        switch look {
        case .light:
            return Bands.length(Band.stemEndLight)
        case .dark:
            return Bands.length(Band.stemEndDark)
        }
    }
}

/// The widths My School's drawing gives as shares of the content's width (route step 8).
public enum BandShare: Equatable, Hashable, Sendable, CaseIterable {
    /// The district line's bone. D5:72.
    case boneShort
    /// The name's bone. D5:73.
    case boneName
}
