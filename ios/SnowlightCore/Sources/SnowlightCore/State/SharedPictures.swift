// A person's own picture of a school, as the app leaves it for the part that puts it in an alert: "pictures/<school id>.png",
// 256 by 256, in the folder the two share (SnowlightKit's Net/SharedPlace.swift). A person adds one in Settings, and it
// stays on the phone. Having none is the normal case: then nothing is drawn and no room is kept.

import Foundation

public enum SharedPictures {
    /// How many pixels each side has.
    public static let side: Int = 256

    /// The folder they are in.
    public static func folder(in shared: URL) -> URL {
        return shared.appendingPathComponent("pictures")
    }

    /// A school's picture.
    public static func file(of school: HomeSchool, in shared: URL) -> URL {
        return SharedPictures.folder(in: shared).appendingPathComponent(school.id + ".png")
    }
}
