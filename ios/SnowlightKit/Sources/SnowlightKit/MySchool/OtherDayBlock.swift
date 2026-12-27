// The other of today and tomorrow where it leads My School's panel (route step 12): no row for the
// status day, no chance, and a row for the other day. It is sheet D's D4d (design/app/sheet-d/
// html/d4d-posted-early-light.html), "Closed tomorrow" posted before 3:30 PM, which the owner
// approved (LEAD-RULINGS R28, question 2d); at 3:30 PM it becomes the big status. The same block
// says "Closed today" in the evening after a closed day where there is no chance to lead.
//
// - The site's line stands in the big word's place, 8 below the name, in the draft's page title
//   (CSS:272, 700 34/40), in the status's ink (CSS:279-282).
// - Under it, as under the big word: the late start's or early dismissal's fact, the day and
//   Posted (MySchool/DayRow.swift), and in the draft's grey line the note and the details.
//
// VoiceOver reads the block as one element. Every word is the model's (MySchoolModel.OtherDay).

import SnowlightCore
import SwiftUI

struct OtherDayBlock: View {
    let other: MySchoolModel.OtherDay

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            LineBesideNow(weather: other.weather) {
                EvenLines {
                    ShownLabel(other.line)
                        .typeStyle(.cantReach)
                        .foregroundStyle(Color.token(other.status.inkToken))
                }
            } under: {
                day
            }
            GreyLines(first: other.note, second: other.details)
        }
        .padding(.top, CGFloat(Bands.length(Band.heroGap)))
        .accessibilityElement(children: .combine)
    }

    /// What is known of a late start or an early dismissal, then the day and when it was posted.
    private var day: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let fact = other.fact {
                ShownLabel(fact)
                    .typeStyle(.day)
                    .foregroundStyle(Color.token(other.status.inkToken))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.factGap)))
            }
            DayRow(day: other.day, posted: other.posted)
                .padding(.top, CGFloat(Bands.length(Band.dayGap)))
        }
    }
}

/// The grey lines under a day row (H:33, `.details`: 400 15/20, `ink2`), the first 6 below it
/// and the second straight under the first; nothing where there is neither.
/// Over them the day's own snow, where the temperature has its place beside the word.
struct GreyLines: View {
    var forecast: ShownText? = nil
    let first: ShownText?
    let second: ShownText?

    var body: some View {
        if forecast != nil || first != nil || second != nil {
            VStack(alignment: .leading, spacing: 0) {
                if let line = forecast {
                    GreyLines.line(line)
                        // "5 to 8 inches of snow".
                        .accessibilityLabel(line.aloud.text)
                }
                if let line = first {
                    GreyLines.line(line)
                }
                if let line = second {
                    GreyLines.line(line)
                }
            }
            .padding(.top, CGFloat(Bands.length(Band.detailsGap)))
        }
    }

    private static func line(_ text: ShownText) -> some View {
        ShownLabel(text)
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
            .fixedSize(horizontal: false, vertical: true)
    }
}
