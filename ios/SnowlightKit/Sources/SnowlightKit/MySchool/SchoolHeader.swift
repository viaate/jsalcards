// The top of My School's panel: the district line in a row of its own, then the school's
// name (approved draft 3: myschool-closed-light.html:17-20 and :72-77; d3t/app.css:276-277).
//
// The draft's row holds the school's crest, the district line and the share button; the
// row is 36 high, set by the round share button (CSS:292), 9 after the line (H:17). The app has
// no crest and no badge in its place (RD-4, and the owner, Dec 26 2026): the line starts at the content's edge. Only a
// picture a person added in Settings stands before it (Picture/SchoolPictures.swift). The share
// button came with lead R39: round on `fill`, in the dark look with the card's thin light line inside
// its top edge (CSS:292-294), Apple's own share drawing in `ink`. It takes a finger 44 wide and high
// and opens the system's share sheet over the site's card, its text and link (Shell/Shown.swift,
// SnowlightCore's SchoolShare). VoiceOver says "Share". The line is centred on the row (align-items: center), in `ink2`, and wraps if
// it must, at the dot: "Grades 6–8" keeps together, but at the accessibility text sizes. The name sits 9
// below the row, in `ink`; VoiceOver reads it as a heading.
//
// At the accessibility text sizes the line needs the whole width, so the row has no button there: the button
// has a row of its own under what leads the page (SchoolDay.swift). On the page of a school in the system's sheet
// the button stands at the sheet's top corner, beside Close, and this row keeps clear of the two
// (Schools/SchoolPageSheet.swift).
//
// The campus the site cuts off the name (route step 13, sheet D's D8: d8b-full-details-light.html)
// stands on a line of its own straight under it, in the draft's grey line (CSS:277), as the site
// sets it (ui/DetailPanel.svelte:273).

import SnowlightCore
import SwiftUI

struct SchoolHeader: View {
    let header: MySchoolModel.Header
    /// What the share button hands over; nil for no button.
    let share: SchoolShare?
    /// The room kept free at the row's end for buttons another view has there.
    var corner: CGFloat = 0

    @Environment(\.dynamicTypeSize) private var textSize

    /// A person's own picture of the school: as tall as the page's drawing has it, and larger with the text.
    @ScaledMetric(relativeTo: .subheadline) private var pictureSide: CGFloat = 28

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                SchoolPicture(school: header.school, size: pictureSide, gap: 8)
                ShownLabel(textSize.isAccessibilitySize ? header.districtLine.loose : header.districtLine)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if let handed = share, !textSize.isAccessibilitySize {
                    ShareButton(share: handed)
                        .padding(.leading, CGFloat(ChanceBands.shareGap))
                }
            }
            .padding(.trailing, corner)
            .frame(minHeight: CGFloat(Bands.length(Band.topRow)))
            if let name = header.name {
                ShownLabel(name)
                    .typeStyle(.schoolName)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                    .padding(.top, CGFloat(Bands.length(Band.nameGap)))
            }
            if let campus = header.campus {
                ShownLabel(campus)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

}

/// The round share button.
struct ShareButton: View {
    let share: SchoolShare

    var body: some View {
        ShareCardButton(share, drawing: CardPicture.image(of:_:)) {
            // The drawing's box stands higher than it is broad: raised to look centred in the round.
            TopRowRound(symbol: SymbolName.share, size: 16, raised: 1)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(SchoolShare.button.text)
        .padding(-TopRowRound.reach)
    }
}

/// A round button of the top row as it is drawn, with a finger's reach around it: whatever holds it takes the
/// reach back, so that the row keeps its 36.
struct TopRowRound: View {
    let symbol: SymbolName
    let size: CGFloat
    var raised: CGFloat = 0

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.onGlass) private var onGlass

    static let side = CGFloat(ChanceBands.shareSide)
    static let reach = CGFloat(ChanceBands.shareReach)

    var body: some View {
        symbol.image
            .font(.system(size: size, weight: .semibold))
            .foregroundStyle(Color.token(.ink))
            .offset(y: -raised)
            .frame(width: TopRowRound.side, height: TopRowRound.side)
            .background {
                CardGround(
                    look: colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light,
                    onGlass: onGlass,
                    radius: TopRowRound.side / 2
                )
            }
            .padding(TopRowRound.reach)
            .contentShape(Rectangle())
    }
}
