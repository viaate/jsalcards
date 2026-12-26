// Where a friend's invitation arrives (SnowlightCore's JoinLink), over the tabs and over Pick alike: the root view puts the
// one the app was opened with into `link`, and this asks the person about it and takes it out again. Nothing asks yet, so
// an invitation is let go.

import SnowlightCore
import SwiftUI

struct JoinPlace: ViewModifier {
    @Binding var link: JoinLink?

    func body(content: Content) -> some View {
        content
            .onChange(of: link) {
                link = nil
            }
    }
}
