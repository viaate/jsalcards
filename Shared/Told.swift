// What the real widgets are told to show, "night:s41": kept in the group both share, and in a plain file on
// the Mac for a simulator that does not give the group.
import Foundation

enum Told {
    static var places: [URL] {
        [FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.snowlightmap.mock")?.appendingPathComponent("told.txt"),
         URL(fileURLWithPath: "/tmp/snowlight-mock-told.txt")].compactMap { $0 }
    }
    static func write(_ s: String) { for p in places { try? s.write(to: p, atomically: true, encoding: .utf8) } }
    static func read() -> (way: HomeWay, state: String, from: String) {
        for p in places {
            guard let s = try? String(contentsOf: p, encoding: .utf8) else { continue }
            let a = s.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: ":").map(String.init)
            if a.count == 2 { return (HomeWay(rawValue: a[0]) ?? .night, a[1], s) }
        }
        return (.night, "s41", "nothing")
    }
}
