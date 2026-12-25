// The season card of My School's panel (approved draft 3: myschool-closed-light.html:36,
// :39, :58-59 and :98-100).
//
// A card rounded 20, filled `fill`, 13 in from its top, 16 from its sides and 14 from its
// bottom (H:36). Its key, "This school year", is shown in capitals in `ink3` (H:39); the
// line sits 8 under it (H:58). The line is one text in two runs, as the draft draws it
// (H:100): the counts, "2 closed · 1 delayed " with the space before "since" in the same
// run, semibold in `ink`, then "since Oct 27" regular in `ink2`. Where the season takes the
// site's own line (RD-10, as the lead ruled), the rest of that line is drawn in the line's
// own style, semibold in `ink`, wrapping if it must, as sheet D's D7 draws it (route step 14:
// design/app/sheet-d/html/d7-season-site-form-light.html; approved, LEAD-RULINGS R28).
//
// The draft's strip of school days and its month names are left out: the season file has
// counts only (RD-10), so the card is 54 points shorter. The card sits 17 below the day row,
// or 14 below the details line (H:36, :38): SchoolDay gives the gap.
//
// In the dark look a thin light line runs inside the card's top edge (H:12, lead ruling R21,
// B3): Shadows.card, drawn as the panel draws its own inset lines, the card's shape less
// itself moved down by the line's offset.
//
// VoiceOver reads the card as one element: its key, then its line (M1 6.1). The key is
// drawn in capitals, so its label is set to the model's own word as written, whatever the
// system would make of the capitals the card draws.

import SnowlightCore
import SwiftUI

struct SeasonCard: View {
    let season: MySchoolModel.Season

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(key)
                .typeStyle(.cardKey)
                .textCase(.uppercase)
                .foregroundStyle(Color.token(.ink3))
                .accessibilityLabel(key.text)
            line
                .typeStyle(.counts)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, CGFloat(Bands.length(Band.countsGap)))
        }
        .modifier(PanelCard())
    }

    private var key: ShownText {
        switch season {
        case .drawn(let key, _, _):
            return key
        case .site(let key, _):
            return key
        }
    }

    /// The card's line: the counts and since as two runs of one text, or the site's rest.
    private var line: Text {
        switch season {
        case .drawn(_, let counts, let since):
            return counts.text + since.text.fontWeight(.regular).foregroundStyle(Color.token(.ink2))
        case .site(_, let rest):
            return rest.text
        }
    }
}

/// A card of the panel (H:36): its padding, its ground across the column, and its words read as
/// one element. The season card's, and the other days' (MySchool/DayCards.swift). On the open
/// iPhone Duo's glass panel a card is a denser layer over the glass and runs a little past the
/// column, to Apple's 16 from the panel's edge.
struct PanelCard: ViewModifier {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.onGlass) private var onGlass

    func body(content: Content) -> some View {
        content
            .padding(.top, CGFloat(Bands.length(Band.cardTop)))
            .padding(.horizontal, CGFloat(Bands.length(Band.cardSide)))
            .padding(.bottom, CGFloat(Bands.length(Band.cardBottom)))
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                CardGround(look: colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light, onGlass: onGlass)
            }
            .padding(.horizontal, onGlass ? -CGFloat(FloatingPlace.cardReach) : 0)
            .accessibilityElement(children: .combine)
    }
}

/// The card's ground, `fill` or the glass panel's denser layer, and the shadow drawn inside its top edge in the look given.
struct CardGround: View {
    let look: ResolvedAppearance
    let onGlass: Bool
    /// The round share button's is half its side.
    var radius: CGFloat = CGFloat(Bands.length(Band.cardRadius))

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: RoundedCornerStyle.circular)
        let inner: [DrawnShadow] = DrawnShadow.layers(Shadows.card(in: look)).filter { layer in layer.inset }
        ZStack {
            shape.fill(Color.panelFill(onGlass: onGlass))
            ForEach(inner.indices, id: \.self) { index in
                shape
                    .subtracting(shape.offset(x: inner[index].x, y: inner[index].y))
                    .fill(inner[index].color)
            }
        }
        .accessibilityHidden(true)
    }
}
