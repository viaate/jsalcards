// Nothing posted on My School's panel (route step 9), where the file has no row for the
// school's day and no chance leads, as sheet D's D3 draws it (design/app/sheet-d/html/
// alt-d3-balanced-light.html, the even break the lead chose, LEAD-RULINGS R27 Q6), which copies
// approved draft 3's "My School, closed". The owner approved it and its words (R28).
//
// - The line stands in the big word's place, 8 below the name (H:21), in the draft's page title
//   (CSS:272, 700 34/40), in `ink`, its lines broken as evenly as they go (`text-wrap: balance`),
//   so no word is left alone: EvenLines below.
// - At its right, where the line keeps to two lines beside it, stands what is outside the school now, where that is
//   known; else it goes under the day (MySchool/WeatherBlock.swift).
// - The day sits 5 below it, as it does under the big word (H:27-28), with no Posted.
// - Where the site says when the next chance shows (its `waitLine`), that line sits under the
//   day in the draft's grey line there (H:33, `.details`: 400 15/20, `ink2`, 6 below).
//
// VoiceOver reads the block as one element: the line, what is outside now, the day, and the next chance's line.
// Every word is the model's (MySchoolModel.Nothing).

import SnowlightCore
import SwiftUI

struct NothingBlock: View {
    let nothing: MySchoolModel.Nothing

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            LineBesideNow(weather: nothing.weather) {
                EvenLines {
                    ShownLabel(nothing.line)
                        .typeStyle(.cantReach)
                        .foregroundStyle(Color.token(.ink))
                }
            } under: {
                ShownLabel(nothing.day)
                    .typeStyle(.day)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.dayGap)))
            }
            if let wait = nothing.wait {
                ShownLabel(wait)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.detailsGap)))
            }
        }
        .padding(.top, CGFloat(Bands.length(Band.heroGap)))
        .accessibilityElement(children: .combine)
    }
}

/// Gives its one text the narrowest width that keeps it on as many lines as it takes in the
/// whole room, so its lines are as even as they go (the CSS's `text-wrap: balance`). On one line
/// it changes nothing.
struct EvenLines: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let text = subviews.first else {
            return CGSize.zero
        }
        return text.sizeThatFits(ProposedViewSize(width: EvenLines.width(of: text, in: proposal.width), height: nil))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let text = subviews.first else {
            return
        }
        let width = EvenLines.width(of: text, in: proposal.width ?? bounds.width)
        text.place(
            at: CGPoint(x: bounds.minX, y: bounds.minY),
            anchor: UnitPoint.topLeading,
            proposal: ProposedViewSize(width: width, height: nil)
        )
    }

    /// The narrowest width, to within a thousandth of the widest line, at which the text is no
    /// taller than in the room; nil for no room given.
    private static func width(of text: LayoutSubview, in room: CGFloat?) -> CGFloat? {
        guard let offered = room, offered > 0, offered.isFinite else {
            return room
        }
        let whole = text.sizeThatFits(ProposedViewSize(width: offered, height: nil))
        var narrow: CGFloat = 0
        var wide: CGFloat = whole.width
        for _ in 0..<10 {
            let middle = (narrow + wide) / 2
            let size = text.sizeThatFits(ProposedViewSize(width: middle, height: nil))
            if size.height <= whole.height + 0.5 && size.width <= middle + 0.5 {
                wide = middle
            } else {
                narrow = middle
            }
        }
        return wide
    }
}
