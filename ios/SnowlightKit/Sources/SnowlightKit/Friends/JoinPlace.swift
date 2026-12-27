// Where a friend's invitation arrives (SnowlightCore's JoinLink), over the tabs and over Pick alike: the root view puts the
// one the app was opened with into `link`, and this asks for the person's age where it is not known, then whether to join, and
// takes the link out again. Somebody under 13 is told that friends are for older people, and nothing is sent.

import SnowlightCore
import SwiftUI

struct JoinPlace: ViewModifier {
    @Binding var link: JoinLink?

    @Environment(\.appDesk) private var desk
    @State private var asksAge = false
    @State private var opened: Invitation?
    @State private var saysTooYoung = false

    private let asks = FriendsAsks()

    /// The invitation whose sheet is open.
    private struct Invitation: Identifiable {
        let link: JoinLink
        let id: Int
    }

    func body(content: Content) -> some View {
        content
            .onChange(of: link, initial: true) {
                if link != nil {
                    // Another one takes the place of the one that is open.
                    opened = nil
                    asksAge = true
                }
            }
            .asksAge(isAsking: $asksAge) { answer in
                guard let invited = link else {
                    return
                }
                link = nil
                if answer == AgeAnswer.old {
                    opened = Invitation(link: invited, id: (opened?.id ?? 0) + 1)
                } else if answer == AgeAnswer.young {
                    saysTooYoung = true
                }
            }
            #if DEBUG
            .onAppear {
                if let invited = TourFriends.invitation {
                    opened = Invitation(link: invited, id: 0)
                }
            }
            #endif
            .sheet(item: $opened) { invitation in
                if let desk = desk {
                    FriendsJoinSheet(link: invitation.link, desk: desk)
                }
            }
            .alert(asks.title.text, isPresented: $saysTooYoung) {
                Button {
                } label: {
                    ShownLabel(asks.done)
                }
            } message: {
                ShownLabel(asks.tooYoung)
            }
    }
}
