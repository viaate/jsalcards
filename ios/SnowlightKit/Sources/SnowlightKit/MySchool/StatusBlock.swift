// The big status of My School's panel: the status word, what is known of a late start or an
// early dismissal, the day row under it and, when the school posted any, the details line
// (approved draft 3: myschool-closed-light.html:21-33 and :78-86;
// myschool-closed-details-light.html:86; the delay, remote learning and the early dismissal:
// sheet D's D2, d2-delayed-light.html, d2-remote-light.html and d2-early-light.html, approved in
// LEAD-RULINGS R28).
//
// - The word sits 8 below the name, 3 left of the content's edge, in `closedHero`, or the
//   status's own ink (H:21-22, D2:72-73; MySchool/StatusLook.swift).
//   Beside it, in the middle of the word's 66 point line box and at the column's end, stands what is
//   outside now, for a status of today, or what was forecast for the day (MySchool/WeatherBlock.swift; the renders), so nothing moves where there is none
//   or where it comes later. The two are 12 apart at least; where the word leaves less, as "Delayed" may
//   and the largest text sizes do, the forecast goes under the day. "Early dismissal" is wider than
//   the column, so its two words stand one under the other, each in its 66 point line box, as D2
//   draws it: the line box is lower than the font, and a text that wraps by itself would set
//   its lines at the font's own height. Where the two fit on one line, they stand on one.
// - The fact line (D2:78), where the site has one ("2-hour delay · Starts at 10:00 AM"), sits 5
//   below the word, in the day's type and the status's ink.
// - The day row (MySchool/DayRow.swift) sits 5 below it (H:27): the day leading, the clock and Posted trailing, on
//   the day's baseline (align-items: baseline). The clock (14 x 14, `ink2`, H:30) and
//   Posted are centred on each other, 5 apart (H:29-30), and the pair sits with the clock's
//   bottom edge on the day's baseline: its centre half the clock above it (M1 2.6, as
//   measured on the approved pictures). The clock is the draft's own glyph, a decorative
//   image, so VoiceOver never reads a name for it.
// - The details line, when there is one, sits 6 below the day row, the content's full
//   width, in `ink2`, wrapping if it must (H:33): the day's snow first, "5 to 8 in of snow forecast today.",
//   where what is outside now has its place beside the word; from route step 13 the rest of the site's note
//   first ("Confirmed by our team · Winter storm", sheet D's D8 in its details form,
//   d8b-full-details-light.html), then, on a line of its own, the details the school posted.
//
// At the largest text sizes, which the draft does not draw (lead ruling R24, Apple's own
// Dynamic Type rule: side by side becomes stacked, no word is broken, nothing is cut):
// - X1: the day row is side by side whenever it fits on one line, exactly as above; when it
//   does not, Posted (the clock and its time) goes on its own line under the day, left
//   aligned, its line box straight under the day's, the line-box rule (M1 2.2) every
//   wrapped line of the row already uses (about 2 points between the lines at the standard
//   size). The day wraps only at its spaces, so no word is broken.
// - X3: the clock grows with Posted's text (the same system style, subheadline), and stays
//   14 at the standard size; its centre stays half the clock above the day's baseline.
// - The big word is never broken inside itself: "Delayed", "Remote" and "dismissal" are wider than
//   "Closed", and at the largest sizes wider than an iPhone's column, so such a word is drawn as
//   wide as the column. At the standard size every one of them fits, and nothing changes.
//
// VoiceOver reads the whole block as one element: the site's own line for the status
// ("Closed today", the model's `spoken`) in place of the word, then the forecast, where it stands
// beside it, the fact line, the day, Posted, the forecast, where it stands under them, the note and the
// details (M1 6.1).

import SnowlightCore
import SwiftUI

struct StatusBlock: View {
    let posted: MySchoolModel.Posted

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let weather = posted.weather {
                ViewThatFits(in: Axis.Set.horizontal) {
                    beside(weather, isShort: false)
                    if weather.short != nil {
                        beside(weather, isShort: true)
                    }
                    under(weather)
                }
            } else {
                inked(word)
                day
            }
            GreyLines(forecast: posted.forecast, first: posted.note, second: posted.details)
        }
        .padding(.top, CGFloat(Bands.length(Band.heroGap)))
        .accessibilityElement(children: .combine)
    }

    /// The word with the forecast at its right, and the day under them. Only the first row says how much
    /// room this needs: the day's own lines wrap in whatever there is.
    private func beside(_ weather: MySchoolModel.Weather, isShort: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 0) {
                inked(
                    ShownLabel(posted.word)
                        .typeStyle(.statusWord)
                        .fixedSize()
                        .accessibilityLabel(posted.spoken.text)
                )
                Spacer(minLength: CGFloat(ClosedBands.weatherRoom))
                WeatherBlock(weather: weather, isBeside: true, isShort: isShort)
                    .fixedSize()
            }
            day
                .frame(minWidth: 0, idealWidth: 0, maxWidth: .infinity, alignment: .leading)
        }
    }

    /// The word alone, the day under it, and the forecast under that.
    private func under(_ weather: MySchoolModel.Weather) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            inked(word)
            day
            WeatherBlock(weather: weather, isBeside: false)
                .padding(.top, CGFloat(Bands.length(Band.dayGap)))
        }
    }

    /// The word in its color, at its place.
    private func inked<Word: View>(_ drawn: Word) -> some View {
        drawn
            .foregroundStyle(Color.token(posted.status.wordToken))
            .padding(.leading, CGFloat(Bands.length(Band.statusLeading)))
    }

    /// What is known of a late start or an early dismissal, then the day and when it was posted.
    private var day: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let fact = posted.fact {
                ShownLabel(fact)
                    .typeStyle(.day)
                    .foregroundStyle(Color.token(posted.status.inkToken))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.factGap)))
            }
            DayRow(day: posted.day, posted: posted.posted)
                .padding(.top, CGFloat(Bands.length(Band.dayGap)))
        }
    }

    /// The status word: one text, or the two words of "Early dismissal" one under the other
    /// where they do not fit side by side, both at one size (up to the size at which the longer
    /// one still fits an iPhone's column). Read once, as the site's line.
    @ViewBuilder private var word: some View {
        let words: [ShownText] = posted.word.words
        if words.count > 1 {
            ViewThatFits(in: Axis.Set.horizontal) {
                ShownLabel(posted.word)
                    .typeStyle(.statusWord)
                    .fixedSize()
                    .accessibilityLabel(posted.spoken.text)
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(words.indices, id: \.self) { index in
                        if index == 0 {
                            whole(words[index])
                                .accessibilityLabel(posted.spoken.text)
                        } else {
                            whole(words[index])
                                .accessibilityHidden(true)
                        }
                    }
                }
                .dynamicTypeSize(...DynamicTypeSize.accessibility1)
            }
        } else {
            whole(posted.word)
                .accessibilityLabel(posted.spoken.text)
        }
    }

    /// One word in the big word's type, on one line and never broken inside itself (R24): where
    /// the reader's text size makes it wider than the column, it is drawn as wide as the column.
    /// Its last letter is kept from the cut its close letters would give it; "Closed" ends in a straight one,
    /// which loses nothing, and stays as it was approved.
    private func whole(_ word: ShownText) -> some View {
        ShownLabel(posted.status == .closed ? word : word.whole)
            .typeStyle(.statusWord)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .fixedSize(horizontal: false, vertical: true)
    }
}
