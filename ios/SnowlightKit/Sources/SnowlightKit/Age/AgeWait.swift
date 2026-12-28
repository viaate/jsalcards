// Whether something of iOS's own stands over the app, as while iOS asks for a person's age (AgeSheet.swift): a screen over the
// app's own ones, or a question that takes the app out of the front.
//
// tools/check-ios.mjs lets this file read the app's own object for that, in this one form (rule phone.age).

import UIKit

@MainActor struct AgeWait {
    private let before: Int = AgeWait.depth

    var isCovered: Bool {
        AgeWait.depth > before || UIApplication.shared.applicationState != UIApplication.State.active
    }

    /// How many screens stand one over the other in the app's window.
    private static var depth: Int {
        let scenes: [UIWindowScene] = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        var top: UIViewController? = scenes.compactMap(\.keyWindow).first?.rootViewController
        var count: Int = 0
        while let next = top?.presentedViewController {
            top = next
            count += 1
        }
        return count
    }
}
