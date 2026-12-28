// What the tour says of itself on a launch of a UI test that taps or drags, kept in a file: such a test
// runs in a process of its own and hears nothing the app writes. Debug builds only.
//
// Every such launch has a name that starts "ui-". Its notes (Tour.note) are added, after the launch's
// name, to Documents/tour-notes.txt, which tools/ui-test.sh prints where a test has failed: what room
// the window was given, where a panel can stand, how a finger let it go. They hold made-up schools and
// lengths alone.

#if DEBUG

import Foundation

enum TourNotes {
    private static let launch: String = UserDefaults.standard.string(forKey: "tour.name") ?? ""

    /// The file, open at its end; nil on every other launch.
    private static let file: FileHandle? = {
        let files = FileManager.default
        guard launch.hasPrefix("ui-"), let folder = files.urls(for: .documentDirectory, in: .userDomainMask).first else {
            return nil
        }
        let place = folder.appendingPathComponent("tour-notes.txt")
        if !files.fileExists(atPath: place.path) {
            _ = files.createFile(atPath: place.path, contents: nil)
        }
        guard let open = try? FileHandle(forWritingTo: place), (try? open.seekToEnd()) != nil else {
            return nil
        }
        return open
    }()

    static func keep(_ message: String) {
        try? file?.write(contentsOf: Data((launch + "\t" + message + "\n").utf8))
    }
}

#endif
