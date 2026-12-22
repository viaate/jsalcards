// The top of My School's panel: the district line in a row of its own, then the school's
// name (approved draft 3: myschool-closed-light.html:17-20 and :72-77; d3t/app.css:276-277).
//
// The draft's row holds the school's crest, the district line and the share button; the
// row is 36 high, set by the round share button (CSS:292), 9 after the line (H:17). The crest is
// left out (RD-4, as the lead ruled on SPEC r4: the line starts at the content's edge). The share
// button came with lead R39: round on `fill`, in the dark look with the card's thin light line inside
// its top edge (CSS:292-294), Apple's own share drawing in `ink`. It takes a finger 44 wide and high
// and opens the system's share sheet over the site's card text and link (Shell/Shown.swift,
// SnowlightCore's SchoolShare). VoiceOver says "Share". The line is centred on the row (align-items: center), in `ink2`, and wraps if
// it must. The name sits 9 below the row, in `ink`; VoiceOver reads it as a heading.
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

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.onGlass) private var onGlass

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: CGFloat(ChanceBands.shareGap)) {
                ShownLabel(header.districtLine)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if let handed = share {
                    shareButton(handed)
                }
            }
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

    private func shareButton(_ handed: SchoolShare) -> some View {
        let side = CGFloat(ChanceBands.shareSide)
        let reach = CGFloat(ChanceBands.shareReach)
        return ShareSchool(handed) {
            SymbolName.share.image
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(Color.token(.ink))
                // The drawing's box stands higher than it is broad: raised to look centred in the round.
                .offset(y: -1)
                .frame(width: side, height: side)
                .background {
                    CardGround(look: colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light, onGlass: onGlass, radius: side / 2)
                }
                .padding(reach)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(SchoolShare.button.text)
        // The finger's reach is past the button's own round; the row keeps its 36.
        .padding(-reach)
    }
}
