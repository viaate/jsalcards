// The chance on My School's panel, where it leads (route step 6): the big number and its
// sign, the chance's line under it and, where the site gives one, the chance of a late start
// under that, as sheet D's D1 and D1b draw them (design/app/sheet-d/html/d1-chance-light.html,
// d1b-chance-delay-light.html), which copy approved draft 3's "My School, chance"
// (premium/d3t/myschool-chance-light.html, "HC") with what this route cannot fill left out.
// The owner approved both (LEAD-RULINGS R28).
//
// - The hero row sits 12 below the school's name (HC:15). It keeps the "High chance" badge's
//   row with nothing in it, so the number sits where the draft draws it: the badge waits
//   for owner question 6 (route part 2, "Waits"), and its 26 point box sets a line of its
//   own (HC:53, CSS:298), measured in the draft's renderer (`chancePillRow`).
// - The number sits 10 below that row, 3 left of the content's edge, in `ink` (HC:16); its
//   sign 4 to its right, the sign's line box 1 below the number's top (HC:17, the row's
//   `align-items: flex-start`). The weather beside them in the draft is left out (RD-3).
// - The chance's line sits 8 below the number (HC:22), in `ink`, wrapping if it must.
// - The late start's line (D1B:67), the draft's grey line under the meaning (HC:24, its
//   countdown and Why waiting for the rest of M2), sits 12 below it, in `ink2`.
//
// VoiceOver reads the block as one element: "62%" (the site's own reading of the number and
// its sign, ui/ChanceSection.svelte:129-133) in place of the two, then the line and the late
// start. Every word is the model's (MySchoolModel.Chance), every length a band of
// SnowlightCore's Bands.swift.

import SnowlightCore
import SwiftUI

struct ChanceBlock: View {
    let chance: MySchoolModel.Chance

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // The badge's row, kept empty (sheet D): a drawing of nothing.
            Color.clear
                .frame(height: CGFloat(Bands.length(Band.chancePillRow)))
                .accessibilityHidden(true)
            HStack(alignment: .top, spacing: 0) {
                // Read as "62%", the number and its sign as one (the site's reading), as the
                // status word is read as its line (StatusBlock); the sign itself is not read.
                ShownLabel(chance.number)
                    .typeStyle(.chanceNumber)
                    .fixedSize()
                    .accessibilityLabel(chance.spoken.text)
                ShownLabel(chance.percent)
                    .typeStyle(.chancePercent)
                    .fixedSize()
                    .padding(.top, CGFloat(Bands.length(Band.percentTop)))
                    .padding(.leading, CGFloat(Bands.length(Band.percentGap)))
                    .accessibilityHidden(true)
            }
            .foregroundStyle(Color.token(.ink))
            .padding(.top, CGFloat(Bands.length(Band.chanceNumberGap)))
            .padding(.leading, CGFloat(Bands.length(Band.chanceNumberLeading)))
            ShownLabel(chance.meaning)
                .typeStyle(.chanceLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, CGFloat(Bands.length(Band.chanceLineGap)))
            if let delay = chance.delay {
                ShownLabel(delay)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.delayGap)))
            }
        }
        .padding(.top, CGFloat(Bands.length(Band.chanceHeroGap)))
        .accessibilityElement(children: .combine)
    }
}
