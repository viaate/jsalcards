// The night map's files, in the folder the app shares with its widgets (Net/SharedPlace.swift): for each saved school the
// other schools' places on it, and a picture of the roads for each size (SnowlightCore's NightGround says which and by what
// name). The app writes them (Map/NightPictures.swift) and the Home Screen's widget reads them. A picture holds roads and
// water alone.

import Foundation
import SnowlightCore

enum NightFiles {
    private static func folder() -> URL? {
        SharedPlace.folder().map { NightGround.folder(in: $0) }
    }

    /// A school's ground; nil until the app has made it.
    static func ground(of school: HomeSchool) -> NightGround? {
        guard let folder = NightFiles.folder(),
              let ground = NightGround.decode(try? Data(contentsOf: NightGround.file(of: school, in: folder))), ground.isOf(school) else {
            return nil
        }
        return ground
    }

    /// A picture's bytes; nil until the app has drawn it. A phone's own has two or three dots a point.
    static func picture(_ place: NightGround.Place, of ground: NightGround) -> Data? {
        guard let folder = NightFiles.folder() else {
            return nil
        }
        for scale in [3, 2] {
            if let data = try? Data(contentsOf: ground.picture(place, scale: scale, in: folder)) {
                return data
            }
        }
        return nil
    }

    /// The same for the look "Light beams".
    static func picture(_ place: NightGround.Beams, of ground: NightGround) -> Data? {
        guard let folder = NightFiles.folder() else {
            return nil
        }
        for scale in [3, 2] {
            if let data = try? Data(contentsOf: ground.picture(place, scale: scale, in: folder)) {
                return data
            }
        }
        return nil
    }

    static func has(_ place: NightGround.Beams, of ground: NightGround, scale: Int) -> Bool {
        guard let folder = NightFiles.folder() else {
            return false
        }
        return FileManager.default.fileExists(atPath: ground.picture(place, scale: scale, in: folder).path)
    }

    static func has(_ place: NightGround.Place, of ground: NightGround, scale: Int) -> Bool {
        guard let folder = NightFiles.folder() else {
            return false
        }
        return FileManager.default.fileExists(atPath: ground.picture(place, scale: scale, in: folder).path)
    }

    // The app's own ------------------------------------------------------------------------------

    static func keep(_ ground: NightGround, of school: HomeSchool) {
        guard let folder = NightFiles.folder(), let bytes = ground.bytes() else {
            return
        }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? bytes.write(to: NightGround.file(of: school, in: folder), options: .atomic)
    }

    static func keep(_ picture: Data, _ place: NightGround.Place, of ground: NightGround, scale: Int) {
        if let folder = NightFiles.folder() {
            try? picture.write(to: ground.picture(place, scale: scale, in: folder), options: .atomic)
        }
    }

    static func keep(_ picture: Data, _ place: NightGround.Beams, of ground: NightGround, scale: Int) {
        if let folder = NightFiles.folder() {
            try? picture.write(to: ground.picture(place, scale: scale, in: folder), options: .atomic)
        }
    }

    /// The grounds of the schools a widget still shows that are no longer among these.
    static func unsaved(_ schools: [HomeSchool]) -> [NightGround] {
        SharedPlace.asked().filter { !schools.contains($0) }.compactMap { NightFiles.ground(of: $0) }
    }

    /// Deletes every file but those of these grounds, and of a school no longer saved that a widget still shows. Of the look "Light beams" the
    /// sizes in use stay alone.
    static func keepOnly(_ grounds: [NightGround], of schools: [HomeSchool], beams: Set<NightSize>, scale: Int) {
        guard let folder = NightFiles.folder(),
              let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else {
            return
        }
        let others: [HomeSchool] = SharedPlace.asked().filter { !schools.contains($0) }
        let all: [NightGround] = grounds + NightFiles.unsaved(schools)
        let maps: [URL] = all.flatMap { ground in NightSize.allCases.compactMap { ground.place($0) }.map { ground.picture($0, scale: scale, in: folder) } }
        let low: [URL] = all.flatMap { ground in beams.compactMap { ground.beams($0) }.map { ground.picture($0, scale: scale, in: folder) } }
        let pictures: [URL] = maps + low
        let kept = Set((pictures + (schools + others).map { NightGround.file(of: $0, in: folder) }).map { $0.lastPathComponent })
        for file in files where !kept.contains(file.lastPathComponent) {
            try? FileManager.default.removeItem(at: file)
        }
    }

    /// The style's text as a file, which is all the map engine's picture maker takes; the same one each time.
    static func style(_ text: String) -> URL? {
        let file: URL = NightGround.style(in: FileManager.default.temporaryDirectory)
        return (try? Data(text.utf8).write(to: file, options: .atomic)).map { file }
    }
}
