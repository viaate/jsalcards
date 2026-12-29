// The schools around, the last of the page's cards: how many of the map's lights stand within 10 miles of the
// school and as what (SnowlightCore's Screens/Nearby.swift), "11 closed · 3 delayed within 10 miles", and under
// it a dot for each, in its status's color, a late start's and an early dismissal's a ring. More than
// one line holds are drawn as one bar, split as the counts are.
//
// "Map" stands at the end of the key's row, and a tap anywhere on the card lets the panel down from the map,
// which has the same lights, by name. No new page and no new map come of it.
//
// VoiceOver reads the card as one button, its key and its line, and says "Map" as what a tap opens. The dots
// are not read.

import SnowlightCore
import SwiftUI

struct NearbyCard: View {
    let nearby: Nearby
    /// Lets the panel down, so the map is to be seen.
    let openMap: () -> Void

    var body: some View {
        Button {
            openMap()
        } label: {
            VStack(alignment: .leading, spacing: 0) {
                CardKey(word: nearby.key)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .overlay(alignment: .trailing) {
                        // Taller than the key: beside it, it does not move the line under them.
                        Onward(words: nearby.map)
                            .fixedSize()
                            .accessibilityHidden(true)
                    }
                (nearby.counts.text + nearby.within.text.fontWeight(.regular).foregroundStyle(Color.token(.ink2)))
                    .typeStyle(.counts)
                    .foregroundStyle(Color.token(.ink))
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.countsGap)))
                GeometryReader { room in
                    if nearby.fits(in: Double(room.size.width)) {
                        dots
                    } else {
                        bar(width: room.size.width)
                    }
                }
                .frame(height: CGFloat(ClosedBands.nearbyLine))
                .padding(.top, CGFloat(ClosedBands.nearbyGap))
                .accessibilityHidden(true)
            }
            .modifier(PanelCard(joins: nil))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(nearby.map.text)
    }

    private var dots: some View {
        let side = CGFloat(ClosedBands.nearbyDot)
        let ring = CGFloat(ClosedBands.nearbyRing)
        return ZStack(alignment: .topLeading) {
            ForEach(nearby.dots.indices, id: \.self) { index in
                let status = nearby.dots[index]
                let color = Color.token(status.markToken)
                Group {
                    if status == .delayed || status == .earlyDismissal {
                        Circle()
                            .stroke(color, lineWidth: CGFloat(ClosedBands.nearbyRingStroke))
                            .frame(width: ring, height: ring)
                    } else {
                        Circle()
                            .fill(color)
                            .frame(width: side, height: side)
                    }
                }
                .position(
                    x: side / 2 + CGFloat(index) * CGFloat(ClosedBands.nearbyStep),
                    y: CGFloat(ClosedBands.nearbyLine) / 2
                )
            }
        }
    }

    private func bar(width: CGFloat) -> some View {
        let gap = CGFloat(ClosedBands.nearbyBarGap)
        let free = max(0, width - gap * CGFloat(nearby.parts.count - 1))
        return HStack(spacing: gap) {
            ForEach(nearby.parts.indices, id: \.self) { index in
                Capsule()
                    .fill(Color.token(nearby.parts[index].status.markToken))
                    .frame(width: free * CGFloat(nearby.parts[index].share), height: CGFloat(ClosedBands.nearbyBar))
            }
        }
        .frame(height: CGFloat(ClosedBands.nearbyLine))
    }
}
