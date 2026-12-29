// A try, on one branch only: an app that stands still under a finger, and a saved row that has no Delete. What it does is asked by a file
// of the Mac the simulator runs on, a word and a number: "once 2000" stands still for so many milliseconds as a finger goes down, "each 400"
// as it goes down and at each of its moves, "keeps 0" leaves a saved row no Delete.

#if DEBUG

import Foundation

enum FlickTry {
    private static func asked() -> (word: String, number: Double) {
        let said = ((try? String(contentsOfFile: "/tmp/flick-try", encoding: String.Encoding.utf8)) ?? "").split(whereSeparator: { $0 == " " || $0 == "\n" })
        return said.count == 2 ? (String(said[0]), Double(said[1]) ?? 0) : ("", 0)
    }

    static var keeps: Bool {
        asked().word == "keeps"
    }

    static func hold(isDown: Bool) {
        let (word, number) = asked()
        if word == "each" || (word == "once" && isDown) {
            Thread.sleep(forTimeInterval: number / 1000)
        }
    }
}

#endif
