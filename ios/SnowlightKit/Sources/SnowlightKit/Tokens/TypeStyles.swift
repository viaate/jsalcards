// The type styles of the design, as numbers.
//
// Each style is a size, a weight and, at 20 points and above and for `meta`, a tracking set
// by hand, the draft's own: the design is tighter than the system at display sizes. Every style grows with the reader's
// text size setting, anchored to one of the system's text styles.
//
// The My School styles (M1) are approved draft 3's, each with its line: the size, weight
// and tracking of its CSS rule, and its CSS line box. A line box is laid out as a browser
// lays it out: the line is that high at the standard text size, and the font's own height
// (its ascender to its descender) sits in its middle, so the baseline falls where the
// draft's does. The box grows with the text, in proportion. Text that wraps keeps the box
// between its lines. The figures are the draft's own: every My School line sets the CSS
// `font` shorthand, which resets the page's tabular-nums (CSS:117), so the draft's renderer
// computes font-variant-numeric `normal` for each of them and draws proportional figures
// (lead ruling R22, F1), and so does the app. The system font
// turns to its display cut at 20 points and up by itself, as the draft's two families do
// (CSS:59-60). Each style grows with the system style the build spec anchors it to (M1 6.2).
//
// The tracking of My School's styles is measured, not the CSS's number (lead ruling R21, B1).
// The draft was drawn in the static SF Pro Text and Display files through Chromium, which adds
// no tracking of its own, so there the CSS letter-spacing is the whole of it. iOS's system
// font adds its own tracking and optical size for each size, and .tracking() goes on top. So
// each style's tracking is the one value that makes its lines' ink as wide as the draft's: the
// draft's width from its own HTML rendered with the same words through the same renderer
// (premium/render.cjs, 402 x 874 at 3x, in Playwright 1.63.0's Chromium, the build that draws
// draft 3's pictures pixel for pixel), the app's from the simulator (iOS app run 43666798391,
// iPhone 17 Pro), measured on the fixture's words and on two more strings each, and the
// value that makes the worst width error smallest taken. The CSS value stays beside
// each one. The three styles whose lines carry figures (day, panelLine, counts) were fitted
// again with proportional figures (R22, F1): the simulator's lines of iOS app runs
// 43671333560 and 43675526799, the R21 strings and R22's own ("Posted 5:42 AM", "Posted
// 4:10 PM", "Tuesday, January 12", "Wednesday, January 13", "2 closed · 1 delayed ",
// "since Oct 27", and two-digit counts); the other five carry no figure and keep R21's
// values. At 20 and 22 points the letters, spaces and figures of the system font still
// differ one by one from the static Display cut once the whole line matches: the system's
// font, a ruled difference (R21).
//
// The chance's three styles (route step 6, sheet D's D1 and D1b: the approved chance page's
// hero, myschool-chance-light.html "HC") are not fitted yet: no simulator has drawn them. Each
// tracking below is the CSS's value moved by what the measured style nearest in size and
// weight moved (the day, 20 points semibold: CSS -0.25, measured -0.69; the status word, 68
// points bold: CSS -2.6, measured -2.72), until the first macos-26 run's pictures give the
// app's own ink to fit by R21 B1's method. The late start's line is `panelLine`, fitted.
//
// The two styles of route step 8 (sheet D's D5 and D6) are not fitted either, the same way:
// the line that says the data cannot be reached is draft 3's page title (CSS:272, 34 points
// bold, CSS -0.45), moved as the school's name moved (22 points bold: CSS -0.3, measured
// -0.56), the measured bold style nearest in size; the update line is draft 3's tick type
// (500 12/15, whose letter-spacing the draft's renderer computes as the page's -0.41, which
// the `font` shorthand does not reset), moved as the card's key moved (12 points: CSS 0.6,
// measured 0.61), the measured style of its size. Both wait for the first macos-26 pictures.
//
// The five styles of the other days' cards and lines (route step 12, sheet D's D1c and D4) take
// a measured style's value where size, weight and CSS agree, and else its move, until a macos-26
// run's pictures fit them.
//
// The two of the Closed screen's renders (the drawing made for the app's own panel on Dec 25, 2026) are
// not fitted either: the forecast beside the big word, 27 points bold, CSS -0.6, has what the system adds of
// its own at 27 (+0.29) taken off; the names under a card's drawing have the chart's times' value.

import SnowlightCore
import SwiftUI
import UIKit

/// The styles the shell uses. More arrive with the screens that need them.
enum TypeStyle {
    /// A page's title: 34 points, bold, tracking -0.45.
    case titlePage
    /// A section's heading: 20 points, bold, tracking -0.3.
    case titleSection
    /// Small supporting text: 15 points, regular, tracking -0.2 (draft 3's `.meta` and its
    /// section heading's grey line).
    case meta
    /// A row's second line, and a tile's label: 14 points, regular.
    case sub
    /// The same, stronger: 14 points, semibold.
    case subStrong

    // My School (M1): approved draft 3's styles, each with its line.

    /// The big status word: 68 points, bold, CSS tracking -2.6, line box 66 (H:22).
    case statusWord
    /// The school's name in the panel: 22 points, bold, CSS tracking -0.3, line box 27 (CSS:276).
    case schoolName
    /// The status day: 20 points, semibold, CSS tracking -0.25, line box 25 (H:28).
    case day
    /// A grey line of the panel: the district line (CSS:277), Posted (H:29) and the details
    /// line (H:33), each 15 points, regular, CSS tracking -0.2, line box 20.
    case panelLine
    /// A card's key, shown in capitals: 12 points, semibold, CSS tracking 0.6, line box 15 (H:39).
    case cardKey
    /// The season card's line: 17 points, semibold, CSS tracking -0.41, line box 22 (H:58).
    case counts
    /// The school's name in the callout over the map: 15 points, semibold, CSS tracking -0.24
    /// (CSS:240); its line box is the capsule's.
    case calloutName
    /// The callout's status chip: 13.5 points, bold, CSS tracking -0.1 (CSS:244); its line box
    /// is the chip's.
    case chip

    // My School's chance (route step 6): the approved chance page's hero, as sheet D draws it.

    /// The big number: 82 points, heavy, CSS tracking -3.2, line box 68 (HC:16).
    case chanceNumber
    /// Its sign: 36 points, bold, CSS tracking -0.6, line box 36 (HC:17).
    case chancePercent
    /// The chance's line, "Chance of no school Tuesday": 20 points, semibold, CSS tracking
    /// -0.3, line box 25 (HC:22).
    case chanceLine

    // My School's first read and update line (route step 8): sheet D's D5 and D6.

    /// The line that says the data cannot be reached, and the line that nothing is posted (route
    /// step 9, D3): draft 3's page title, 34 points, bold, CSS tracking -0.45, line box 40
    /// (CSS:272, D5R:80).
    case cantReach
    /// The update line: draft 3's tick type, 12 points, medium, CSS tracking -0.41 (the
    /// page's, inherited), line box 15 (D6:74).
    case updateLine

    // My School's other days (route step 12): sheet D's D1c and D4.

    /// The line of another day under the school's name: 14 points, semibold, CSS tracking -0.15,
    /// line box 18 (D4C:53).
    case dayBand
    /// A card's line: 17 points, semibold, CSS tracking -0.41, line box 21 (H:47, D4:75).
    case cardLine
    /// The grey lines under it: 14 points, regular, CSS tracking -0.15, line box 18 (H:48, D4:76).
    case cardNote
    /// The chance's number in a card: 44 points, bold, CSS tracking -1.4, line box 42 (H:44).
    case cardNumber
    /// Its sign: 22 points, bold, CSS tracking -0.3, line box 22 (H:45).
    case cardPercent
    // Pick, Search and Settings' saved schools (lane PICK): approved draft 3's
    // onboarding-pick-light.html ("P") and settings-light.html ("S"). Not fitted: the two of 17
    // points take what the season card's line of 17 points measured (`counts`, 0.04 for the
    // CSS's -0.41), and the wordmark what the system adds of its own at 19 (-0.45) taken off.

    /// The line under the title, the field, and a school's name where it did not match: 17
    /// points, regular, CSS tracking -0.41, line box 22 (P:18, :21, :36).
    case text
    /// "Use my location", Continue and a saved school's name: the same, semibold (P:26, :41; S:17).
    case textStrong
    /// The wordmark over the map: 19 points, bold, CSS tracking -0.3 (P:13).
    case wordmark

    // The chance's details and its Why page (R36, lane CHANCE): draft 3's, not fitted yet.

    /// The badge, shown in capitals: 12.5 points, bold, CSS tracking 0.5 (CSS:298); its line box
    /// is the badge's.
    case badge
    /// How cold it feels, beside the number: 34 points, bold, CSS tracking -0.8, line box 36 (HC:19).
    case coldValue
    /// The chart's times: 13 points, medium, CSS tracking -0.05, line box 18 (HC:29).
    case tick
    /// The alert's title in its card: 18 points, bold, CSS tracking -0.4, line box 23 (WHY:37).
    case alertTitle

    // What the Closed screen's renders add (SnowlightCore's State/ClosedBands.swift).

    /// The forecast beside the big word, "5 to 8 in": 27 points, bold, CSS tracking -0.6, line box 36.
    case weatherValue
    /// The hours and the months under a card's drawing: 13 points, medium, line box 16.
    case markName

    // "How cooked are you" (MySchool/HabitCard.swift): the site's own block (web/src/ui/HabitCard.svelte), not fitted.

    /// The phrase: 34 points, bold, CSS tracking -0.035em, line box 36; one of a few words 42 and 44; on the narrowest column 30 and 32.
    case habitPhrase
    case habitShort
    case habitNarrow
    /// The counts: 14 points, medium, line box 20.
    case habitProof
    /// "Closes less", "Closes more": 13 points, semibold, line box 18.
    case habitEnd
    /// Its buttons: 16 points, semibold, line box 20.
    case habitButton

    var size: CGFloat {
        switch self {
        case .titlePage:
            return 34
        case .titleSection:
            return 20
        case .meta:
            return 15
        case .sub, .subStrong:
            return 14
        case .statusWord:
            return 68 // H:22 font: 700 68px/66px
        case .schoolName:
            return 22 // CSS:276 font: 700 22px/27px
        case .day:
            return 20 // H:28 font: 600 20px/25px
        case .panelLine:
            return 15 // CSS:277, H:29, H:33 font: 400 15px/20px
        case .cardKey:
            return 12 // H:39 font: 600 12px/15px
        case .counts:
            return 17 // H:58 font: 600 17px/22px
        case .calloutName:
            return 15 // CSS:240 font: 600 15px/1
        case .chip:
            return 13.5 // CSS:244 font: 700 13.5px/1
        case .chanceNumber:
            return 82 // HC:16 font: 800 82px/68px
        case .chancePercent:
            return 36 // HC:17 font: 700 36px/36px
        case .chanceLine:
            return 20 // HC:22 font: 600 20px/25px
        case .cantReach:
            return 34 // CSS:272 font: 700 34px/40px
        case .updateLine:
            return 12 // D6:74 font: 500 12px/15px
        case .dayBand:
            return 14 // D4C:53 font: 600 14px/18px
        case .cardLine:
            return 17 // H:47 font: 600 17px/21px
        case .cardNote:
            return 14 // H:48 font: 400 14px/18px
        case .cardNumber:
            return 44 // H:44 font: 700 44px/42px
        case .cardPercent:
            return 22 // H:45 font: 700 22px/22px
        case .text, .textStrong:
            return 17 // P:18, :26 font: 400 or 600 17px/22px
        case .wordmark:
            return 19 // P:13 font: 700 19px/1
        case .badge:
            return 12.5 // CSS:298 font: 700 12.5px/1
        case .coldValue:
            return 34 // HC:19 font: 700 34px/36px
        case .tick:
            return 13 // HC:29 font: 500 13px/18px
        case .alertTitle:
            return 18 // WHY:37 font: 700 18px/23px
        case .weatherValue:
            return 27
        case .markName:
            return 13
        case .habitPhrase:
            return 34
        case .habitShort:
            return 42
        case .habitNarrow:
            return 30
        case .habitProof:
            return 14
        case .habitEnd:
            return 13
        case .habitButton:
            return 16
        }
    }

    var weight: Font.Weight {
        switch self {
        case .titlePage, .titleSection:
            return .bold
        case .meta, .sub:
            return .regular
        case .subStrong:
            return .semibold
        case .statusWord, .schoolName, .chip, .chancePercent, .cantReach, .badge, .coldValue, .alertTitle,
             .weatherValue:
            return .bold
        case .day, .cardKey, .counts, .calloutName, .chanceLine:
            return .semibold
        case .panelLine:
            return .regular
        case .chanceNumber:
            return .heavy // HC:16 font-weight 800
        case .updateLine, .tick, .markName:
            return .medium // D6:74, HC:29 font-weight 500
        case .dayBand:
            return .semibold // D4C:53 font: 600 14px/18px
        case .cardLine:
            return .semibold // H:47 font: 600 17px/21px
        case .cardNote:
            return .regular // H:48 font: 400 14px/18px
        case .cardNumber:
            return .bold // H:44 font: 700 44px/42px
        case .cardPercent:
            return .bold // H:45 font: 700 22px/22px
        case .text:
            return .regular
        case .textStrong:
            return .semibold
        case .wordmark:
            return .bold
        case .habitPhrase, .habitShort, .habitNarrow:
            return .bold
        case .habitProof:
            return .medium
        case .habitEnd, .habitButton:
            return .semibold
        }
    }

    /// Tracking set by hand, or zero to leave it to the system. My School's are measured
    /// (R21, B1; R22, F1 for the three with figures): the CSS's value is written beside each.
    var tracking: CGFloat {
        switch self {
        case .titlePage:
            return -0.45
        case .titleSection:
            return -0.3
        case .meta:
            return -0.2
        case .sub, .subStrong:
            return 0
        case .statusWord:
            return -2.72 // R21 measured; CSS -2.6 (H:22 letter-spacing: -2.6px)
        case .schoolName:
            return -0.56 // R21 measured; CSS -0.3 (CSS:276)
        case .day:
            return -0.69 // R22 measured, proportional figures (R21: -0.85); CSS -0.25 (H:28)
        case .panelLine:
            return 0.05 // R22 measured, proportional figures (R21: 0.04); CSS -0.2 (CSS:277, H:29, H:33)
        case .cardKey:
            return 0.61 // R21 measured; CSS 0.6 (H:39)
        case .counts:
            return 0.04 // R22 measured, proportional figures (R21: -0.12); CSS -0.41 (H:58)
        case .calloutName:
            return 0.00 // R21 measured; CSS -0.24 (CSS:240)
        case .chip:
            return -0.04 // R21 measured; CSS -0.1 (CSS:244)
        case .chanceNumber:
            return -3.34 // estimated, not fitted (the status word's move, -0.12 at 68, at 82); CSS -3.2 (HC:16)
        case .chancePercent:
            return -0.97 // estimated, not fitted (the system's own +0.37 at 36 taken off); CSS -0.6 (HC:17); one glyph, so no ink of it moves
        case .chanceLine:
            return -0.74 // estimated, not fitted (the day's move, -0.44, the same size and weight); CSS -0.3 (HC:22)
        case .cantReach:
            return -0.71 // estimated, not fitted (the school's name's move, -0.26, the nearest measured bold style); CSS -0.45 (CSS:272)
        case .updateLine:
            return -0.40 // estimated, not fitted (the card key's move, +0.01, the measured style of its size); CSS -0.41 (D6:74, the page's, inherited)
        case .dayBand:
            return 0.00 // estimated, not fitted (the callout name's move, which takes the CSS's own value off, at 15 semibold); CSS -0.15 (D4C:53)
        case .cardLine:
            return 0.04 // the counts' measured value, the same size, weight and CSS value; CSS -0.41 (H:47)
        case .cardNote:
            return 0.05 // estimated, not fitted (the grey line's measured 0.05, at 15 regular); CSS -0.15 (H:48)
        case .cardNumber:
            return -1.77 // estimated, not fitted (the big sign's move, -0.37 at 36 bold); CSS -1.4 (H:44)
        case .cardPercent:
            return -0.56 // the school's name's measured value, the same size, weight and CSS value; CSS -0.3 (H:45)
        case .text, .textStrong:
            return 0.04 // estimated, not fitted (the season card's line, the measured style of its size); CSS -0.41 (P:18, :26)
        case .wordmark:
            return 0.15 // estimated, not fitted (the system's own -0.45 at 19 taken off); CSS -0.3 (P:13)
        case .badge:
            return 0.51 // estimated, not fitted (the card key's move, +0.01); CSS 0.5 (CSS:298)
        case .coldValue:
            return -1.06 // estimated, not fitted (the page title's move, -0.26); CSS -0.8 (HC:19)
        case .tick:
            return 0 // estimated, not fitted (the update line's move, +0.01); CSS -0.05 (HC:29)
        case .alertTitle:
            return 0 // estimated, not fitted (the counts' move, +0.45, one point under it); CSS -0.4 (WHY:37)
        case .weatherValue:
            return -0.89 // estimated, not fitted (the system's own +0.29 at 27 taken off); CSS -0.6
        case .markName:
            return 0 // the chart's times' value, the same size and weight
        case .habitPhrase:
            return -1.45 // estimated, not fitted (the page title's move, -0.26, the same size and weight); CSS -1.19
        case .habitShort:
            return -2.14 // estimated, not fitted (the card number's move, -0.37, the nearest); CSS -1.76
        case .habitNarrow:
            return -1.34 // estimated, not fitted (the forecast's move, -0.29, the nearest); CSS -1.05
        case .habitProof, .habitEnd, .habitButton:
            return 0 // the site sets none
        }
    }

    /// The system text style this one grows with.
    var growsWith: Font.TextStyle {
        switch self {
        case .titlePage:
            return .largeTitle
        case .titleSection:
            return .title3
        case .meta:
            return .subheadline
        case .sub, .subStrong:
            return .footnote
        case .statusWord, .chanceNumber, .chancePercent, .cantReach, .coldValue, .weatherValue, .habitPhrase, .habitShort, .habitNarrow:
            return .largeTitle
        case .schoolName:
            return .title2
        case .day, .chanceLine:
            return .title3
        case .panelLine, .calloutName:
            return .subheadline
        case .cardKey, .updateLine:
            return .caption
        case .badge, .tick, .markName:
            return .footnote
        case .counts, .alertTitle:
            return .headline
        case .chip:
            return .footnote
        case .dayBand:
            return .footnote
        case .cardLine:
            return .headline
        case .cardNote:
            return .footnote
        case .cardNumber:
            return .largeTitle
        case .cardPercent:
            return .largeTitle
        case .text, .textStrong, .wordmark:
            return .headline
        case .habitProof, .habitEnd:
            return .footnote
        case .habitButton:
            return .headline
        }
    }

    /// The CSS line box at the standard text size, or nil where the style sets none of its
    /// own (the shell's styles, and the callout's two, whose capsule sets the height).
    var lineBox: CGFloat? {
        switch self {
        case .titlePage, .titleSection, .meta, .sub, .subStrong, .calloutName, .chip, .wordmark, .badge:
            return nil
        case .statusWord:
            return 66 // H:22
        case .schoolName:
            return 27 // CSS:276
        case .day:
            return 25 // H:28
        case .panelLine:
            return 20 // CSS:277, H:29, H:33
        case .cardKey:
            return 15 // H:39
        case .counts:
            return 22 // H:58
        case .chanceNumber:
            return 68 // HC:16
        case .chancePercent:
            return 36 // HC:17
        case .chanceLine:
            return 25 // HC:22
        case .cantReach:
            return 40 // CSS:272
        case .updateLine:
            return 15 // D6:74
        case .dayBand:
            return 18 // D4C:53 font: 600 14px/18px
        case .cardLine:
            return 21 // H:47 font: 600 17px/21px
        case .cardNote:
            return 18 // H:48 font: 400 14px/18px
        case .cardNumber:
            return 42 // H:44 font: 700 44px/42px
        case .cardPercent:
            return 22 // H:45 font: 700 22px/22px
        case .text, .textStrong:
            return 22 // P:18, :26
        case .coldValue:
            return 36 // HC:19
        case .tick:
            return 18 // HC:29
        case .alertTitle:
            return 23 // WHY:37
        case .weatherValue:
            return CGFloat(ClosedBands.weatherLine)
        case .markName:
            return CGFloat(ClosedBands.nightHoursLine)
        case .habitPhrase:
            return 36
        case .habitShort:
            return 44
        case .habitNarrow:
            return 32
        case .habitProof, .habitButton:
            return 20
        case .habitEnd:
            return 18
        }
    }

    /// The same weight, as UIKit names it, to read the font's height.
    var fontWeight: UIFont.Weight {
        switch weight {
        case .heavy:
            return UIFont.Weight.heavy
        case .bold:
            return UIFont.Weight.bold
        case .semibold:
            return UIFont.Weight.semibold
        case .medium:
            return UIFont.Weight.medium
        default:
            return UIFont.Weight.regular
        }
    }
}

/// Sets a type style on whatever text is inside.
struct TypeStyleModifier: ViewModifier {
    private let style: TypeStyle
    @ScaledMetric private var size: CGFloat

    init(_ style: TypeStyle) {
        self.style = style
        _size = ScaledMetric(wrappedValue: style.size, relativeTo: style.growsWith)
    }

    func body(content: Content) -> some View {
        if let box = style.lineBox {
            // The line box of the draft at this size: half of what the box has over the
            // font's own height above the line, half below, and the same between lines.
            let font = UIFont.systemFont(ofSize: size, weight: style.fontWeight)
            let extra = box * size / style.size - (font.ascender - font.descender)
            content
                .font(.system(size: size, weight: style.weight))
                .tracking(style.tracking)
                .lineSpacing(max(0, extra))
                .padding(.vertical, extra / 2)
        } else if style.tracking == 0 {
            content.font(.system(size: size, weight: style.weight))
        } else {
            content
                .font(.system(size: size, weight: style.weight))
                .tracking(style.tracking)
        }
    }
}

extension View {
    /// Draws the text inside in one of the design's type styles.
    func typeStyle(_ style: TypeStyle) -> some View {
        modifier(TypeStyleModifier(style))
    }
}
