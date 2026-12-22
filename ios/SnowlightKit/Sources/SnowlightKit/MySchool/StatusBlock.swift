// The big status of My School's panel: the status word, what is known of a late start or an
// early dismissal, the day row under it and, when the school posted any, the details line
// (approved draft 3: myschool-closed-light.html:21-33 and :78-86;
// myschool-closed-details-light.html:86; the delay, remote learning and the early dismissal:
// sheet D's D2, d2-delayed-light.html, d2-remote-light.html and d2-early-light.html, approved in
// LEAD-RULINGS R28).
//
// - The word sits 8 below the name, 3 left of the content's edge, in `closedHero`, or the
//   status's own ink (H:21-22, D2:72-73; MySchool/StatusLook.swift).
//   The weather beside it in the draft is left out: the app has no weather (RD-3); the row
//   keeps the word's 66 point line box, so nothing else moves. "Early dismissal" is wider than
//   the column, so its two words stand one under the other, each in its 66 point line box, as D2
//   draws it: the line box is lower than the font, and a text that wraps by itself would set
//   its lines at the font's own height. Where the two fit on one line, they stand on one.
// - The fact line (D2:78), where the site has one ("2-hour delay · Starts at 10:00 AM"), sits 5
//   below the word, in the day's type and the status's ink.
// - The day row sits 5 below it (H:27): the day leading, the clock and Posted trailing, on
//   the day's baseline (align-items: baseline). The clock (14 x 14, `ink2`, H:30) and
//   Posted are centred on each other, 5 apart (H:29-30), and the pair sits with the clock's
//   bottom edge on the day's baseline: its centre half the clock above it (M1 2.6, as
//   measured on the approved pictures). The clock is the draft's own glyph, a decorative
//   image, so VoiceOver never reads a name for it.
// - The details line, when there is one, sits 6 below the day row, the content's full
//   width, in `ink2`, wrapping if it must (H:33).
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
//
// VoiceOver reads the whole block as one element: the site's own line for the status
// ("Closed today", the model's `spoken`) in place of the word, then the fact line, the day,
// Posted and the details (M1 6.1).

import SnowlightCore
import SwiftUI

struct StatusBlock: View {
    let posted: MySchoolModel.Posted
    /// The clock's side: 14 at the standard size (H:30), growing with Posted's text (R24 X3).
    @ScaledMetric private var clockSide: CGFloat

    init(posted: MySchoolModel.Posted) {
        self.posted = posted
        _clockSide = ScaledMetric(wrappedValue: CGFloat(Bands.length(Band.clock)), relativeTo: TypeStyle.panelLine.growsWith)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            word
                .foregroundStyle(Color.token(posted.status.wordToken))
                .padding(.leading, CGFloat(Bands.length(Band.statusLeading)))
            if let fact = posted.fact {
                ShownLabel(fact)
                    .typeStyle(.day)
                    .foregroundStyle(Color.token(posted.status.inkToken))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.factGap)))
            }
            ViewThatFits(in: Axis.Set.horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    day
                    Spacer(minLength: 0)
                    if let time = posted.posted {
                        postedPair(time)
                            .alignmentGuide(.firstTextBaseline) { pair in
                                // Half the clock: 7 at the standard size (M1 2.6).
                                pair[VerticalAlignment.center]
                                    + CGFloat(Bands.length(Band.postedBaseline)) * clockSide / CGFloat(Bands.length(Band.clock))
                            }
                    }
                }
                VStack(alignment: .leading, spacing: 0) {
                    day
                        .fixedSize(horizontal: false, vertical: true)
                    if let time = posted.posted {
                        postedPair(time)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            .padding(.top, CGFloat(Bands.length(Band.dayGap)))
            if let details = posted.details {
                ShownLabel(details)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.detailsGap)))
            }
        }
        .padding(.top, CGFloat(Bands.length(Band.heroGap)))
        .accessibilityElement(children: .combine)
    }

    /// The status word: one text, or the two words of "Early dismissal" one under the other
    /// where they do not fit side by side. Read once, as the site's line.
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
                            ShownLabel(words[index])
                                .typeStyle(.statusWord)
                                .accessibilityLabel(posted.spoken.text)
                        } else {
                            ShownLabel(words[index])
                                .typeStyle(.statusWord)
                                .accessibilityHidden(true)
                        }
                    }
                }
            }
        } else {
            ShownLabel(posted.word)
                .typeStyle(.statusWord)
                .accessibilityLabel(posted.spoken.text)
        }
    }

    /// The day, in its own type style.
    private var day: some View {
        ShownLabel(posted.day)
            .typeStyle(.day)
            .foregroundStyle(Color.token(.ink))
    }

    /// The clock and Posted, centred on each other, 5 apart (H:29-30).
    private func postedPair(_ time: ShownText) -> some View {
        HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.postedGap))) {
            GlyphName.clock.decorative
                .resizable()
                .frame(width: clockSide, height: clockSide)
                .accessibilityHidden(true)
            ShownLabel(time)
                .typeStyle(.panelLine)
        }
        .foregroundStyle(Color.token(.ink2))
    }
}
