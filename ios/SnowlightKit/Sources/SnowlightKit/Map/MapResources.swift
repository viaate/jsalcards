// The map's bundled files (M3 2.2 row 15, 2.4) and its credit's links: the one kit file that
// may name Bundle and URL, and the one that may turn a file into text, in exactly one form
// (ios/tools/check-ios.mjs, rule map.resources). No other way to the file system, the network
// or text is open to it.
//
// The styles name each bundled file by a placeholder, snowlight-resource:/Styles/<file>,
// because MapLibre's asset:// reads the app's main bundle and the kit's files live in the
// package's own bundle (Bundle.module), where .copy("Map/Styles") keeps the folder by name.
// Here a style's text is read from that bundle and the placeholder is replaced by the
// bundle's resource folder as a file:// URL, which the engine's local file source reads
// (with ranges for the archives).

import Foundation

enum MapResources {
    /// The bundle's resource folder, as a folder's URL, so its text ends with a slash before a
    /// file's path; nil when the bundle has none.
    private static func folder() -> URL? {
        guard let resources = Bundle.module.resourceURL else {
            return nil
        }
        return URL(fileURLWithPath: resources.path, isDirectory: true)
    }

    /// The text of a style of the kit's bundle, by its path below Map/ (MapNames), with every
    /// snowlight-resource:/ placeholder replaced by the bundle's resource folder as a file://
    /// URL. Nil when the bundle has no resource folder or the file does not read.
    static func styleText(at path: String) -> String? {
        guard let folder = MapResources.folder() else {
            return nil
        }
        let file = folder.appendingPathComponent(path, isDirectory: false)
        guard let text = try? String(contentsOf: file, encoding: .utf8) else {
            return nil
        }
        return text.replacingOccurrences(of: MapNames.resource, with: folder.absoluteString)
    }

    /// A bundled file's file:// address, by its path below Map/.
    static func address(of path: String) -> String? {
        MapResources.folder()?.appendingPathComponent(path, isDirectory: false).absoluteString
    }

    /// No license, as the page that shows one starts.
    static let noLicense: URL? = nil

    /// The licenses that travel with the app: the map engine's, in the app's own bundle, and the map's letters', in the kit's.
    static var licenses: [URL] {
        let engine: [URL] = Bundle.main.urls(forResourcesWithExtension: AppFileKind.license, subdirectory: nil) ?? []
        let letters: URL? = MapResources.folder()?.appendingPathComponent(MapNames.lettersLicense, isDirectory: false)
        return engine + [letters].compactMap { file in file }
    }

    /// One of the credit's links (MapNames), as an address a person can open.
    static func link(_ address: String) -> URL? {
        URL(string: address)
    }
}
