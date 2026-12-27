// What stands in for iOS's own answer about age on a launch of the picture tour. Debug builds only.
//
//     -tour.age <name>   never: iOS leaves the question without an answer; young or old: it answers after ten seconds; closed: it
//                        has no answer to give. Without it iOS is not asked, and the app asks at once.

#if DEBUG

import Foundation
import SnowlightCore

@MainActor
enum TourAge {
    static var tool: (any AgeTool)? {
        switch UserDefaults.standard.string(forKey: "tour.age") {
        case "never":
            return Standing(answer: AgeAnswer.unknown, seconds: 86_400)
        case "young":
            return Standing(answer: AgeAnswer.young, seconds: 10)
        case "old":
            return Standing(answer: AgeAnswer.old, seconds: 10)
        case "closed":
            return Standing(answer: AgeAnswer.unknown, seconds: 0)
        default:
            return nil
        }
    }

    private struct Standing: AgeTool {
        let answer: AgeAnswer
        let seconds: Int

        @MainActor func ask() async -> AgeAnswer {
            try? await Task.sleep(for: .seconds(seconds))
            return answer
        }
    }
}

#endif
