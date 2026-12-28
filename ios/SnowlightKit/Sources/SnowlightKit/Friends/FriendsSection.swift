// Settings' last section, on the group of friends: by which name they know the person, "Change name", and "Leave the group", as
// at the foot of the friends on the Call it page. Without a group it is not there.

import SnowlightCore
import SwiftUI

struct FriendsSection: View {
    @ObservedObject private var friends = FriendsStore.shared
    @State private var asksLeave = false
    @State private var changesName = false

    private let asks = FriendsAsks()

    var body: some View {
        if let seen = friends.book.seenAs {
            VStack(alignment: .leading, spacing: 0) {
                SectionHeading(title: asks.title, aside: nil)
                    .padding(.top, 24)
                ShownLabel(seen)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)
                row(asks.changeName) {
                    changesName = true
                }
                .sheet(isPresented: $changesName) {
                    FriendsNameSheet()
                }
                row(asks.leave) {
                    asksLeave = true
                }
                .modifier(AsksToLeave(isAsking: $asksLeave))
            }
            .padding(.horizontal, 20)
            #if DEBUG
            .onAppear {
                changesName = TourFriends.changesName
            }
            #endif
        }
    }

    private func row(_ words: ShownText, act: @escaping () -> Void) -> some View {
        Button(action: act) {
            ShownLabel(words)
                .typeStyle(.counts)
                .foregroundStyle(Color.token(.ink))
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
