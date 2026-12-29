// The season card of My School's panel (approved draft 3: myschool-closed-light.html:36,
// :39, :58-59 and :98-100).
//
// A card rounded 20, filled `fill`, 13 in from its top, 16 from its sides and 14 from its
// bottom (H:36). Its key, "This school year", is shown in capitals in `ink3` (H:39); the
// line sits 8 under it (H:58). The line is one text in two runs, as the draft draws it
// (H:100): the counts, "2 closed · 1 delayed " with the space before "since" in the same
// run, semibold in `ink`, then "since Oct 27" regular in `ink2`. Remote and early
// dismissal days follow in the same run, and with no since the counts stand alone. Too long for the
// card, the line breaks between its parts and never inside one ("since Oct 27" whole on the second
// line), but at the accessibility text sizes, where a part can be wider than the card.
//
// A school with no such day has a plain sentence in the counts' place, "No closed, late or remote days found since Oct
// 26", all of it regular, over a strip with no pin in it.
//
// Under the line stands the draft's strip of school days with its months, as the Closed screen's renders
// draw it, 6 below (MySchool/SeasonStripView.swift), where the season file says on which days it counted;
// with a file of counts only the card ends at its line and is 54 points shorter (RD-10). The card sits
// 17 below the day row, or 14 below the details line (H:36, :38): SchoolDay gives the gap.
//
// In the dark look a thin light line runs inside the card's top edge (H:12, lead ruling R21,
// B3): Shadows.card, drawn as the panel draws its own inset lines, the card's shape less
// itself moved down by the line's offset.
//
// VoiceOver reads the card as one element: its key, then its line with plain spaces (M1 6.1). The strip is a drawing of
// that line's own counts and is not read. The key is drawn in capitals, so its label is set to the
// model's own word as written, whatever the system would make of the capitals the card draws (CardKey).

import SnowlightCore
import SwiftUI

struct SeasonCard: View {
    let season: MySchoolModel.Season
    /// The days the line counts, one by one; nil where they are not known.
    var strip: SeasonStrip?

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardKey(word: season.key)
            line(tight: !textSize.isAccessibilitySize)
                .typeStyle(.counts)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityLabel(line(tight: false))
                .padding(.top, CGFloat(Bands.length(Band.countsGap)))
            if let days = strip {
                SeasonStripView(strip: days)
                    .padding(.top, CGFloat(ClosedBands.stripGap))
            }
        }
        .modifier(PanelCard())
    }

    /// The card's line: the counts and since as two runs of one text.
    private func line(tight: Bool) -> Text {
        // A school with none has a sentence, which no weight needs to hold together; it breaks at any space.
        let counts: Text = (tight && !season.isNone ? season.counts.tight : season.counts).text.fontWeight(season.isNone ? .regular : nil)
        guard let since = season.since else {
            return counts
        }
        return counts + (tight ? since.tight : since).text.fontWeight(.regular).foregroundStyle(Color.token(.ink2))
    }
}

/// A card of the panel (H:36): its padding, its ground across the column, and its words read as
/// one element. The season card's, the other days' (MySchool/DayCards.swift) and the one of the schools
/// around (MySchool/NearbyCard.swift). On the open iPhone Duo's glass panel a card is a denser layer over
/// the glass and runs a little past the column, to Apple's 16 from the panel's edge.
struct PanelCard: ViewModifier {
    /// Whether all it holds is one element. Not where it holds a button, which could not be reached then. Nil where it is itself what a
    /// button shows, which reads its words as one by itself: joined here too, they were now and then an element of their own in the
    /// button's place, and what was found there was that and not the button.
    var joins: Bool? = true

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.onGlass) private var onGlass

    @ViewBuilder func body(content: Content) -> some View {
        let card = content
            .padding(.top, CGFloat(Bands.length(Band.cardTop)))
            .padding(.horizontal, CGFloat(Bands.length(Band.cardSide)))
            .padding(.bottom, CGFloat(Bands.length(Band.cardBottom)))
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                CardGround(look: colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light, onGlass: onGlass)
            }
            .padding(.horizontal, onGlass ? -CGFloat(FloatingPlace.cardReach) : 0)
        if let joins = joins {
            card
                .accessibilityElement(children: joins ? AccessibilityChildBehavior.combine : AccessibilityChildBehavior.contain)
        } else {
            card
        }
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
