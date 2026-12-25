import Foundation

// In which sizes the look "Light beams" stands on this phone's Home Screen: the widget leaves it in the shared folder each time iOS asks
// it for its faces, since only the widget can read what its owner chose in its editor. The app draws that look's map for
// those sizes and no other, and throws it away where there is none (the kit's Map/NightPictures.swift). No school is in it.

public enum SharedLooks {
    /// The file's place in the shared folder.
    public static func file(in shared: URL) -> URL {
        return shared.appendingPathComponent("beams")
    }

    public static func bytes(of sizes: Set<NightSize>) -> Data {
        return (try? JSONEncoder().encode(sizes.sorted { $0.rawValue < $1.rawValue })) ?? Data()
    }

    /// The sizes in it; none in what does not read.
    public static func read(_ data: Data?) -> Set<NightSize> {
        return Set(data.flatMap { try? JSONDecoder().decode([NightSize].self, from: $0) } ?? [])
    }
}
