// The folder the app shares with its widgets: the app group's (ios/Widget/AppGroup.entitlements). In it stand the home
// school's id and the list of the saved schools, which the app writes (Shell/LockWidgets.swift), the night map's pictures,
// which it draws (Net/NightFiles.swift), the sizes in which the look "Light beams" is in use, the schools chosen in a widget's editor, the copies a widget keeps of the public files it read (Net/KeptFiles.swift), and the pictures a person added to their schools,
// and nothing else.
//
// The group's name is in the Info.plist of the app and of the widgets alike, made from the app's own identifier, which
// is another one on a phone with a free Apple account. An app built without the widgets has no such line there, and so
// no shared folder: it then writes nothing of this and tells no widget anything.

import Foundation
import SnowlightCore

enum SharedPlace {
    /// Nil where the app was built, or signed, without the group.
    static func folder() -> URL? {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "SnowlightGroup") as? String else {
            return nil
        }
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    }

    /// The home school, as a widget finds it.
    static func home() -> SharedHome {
        guard let folder = SharedPlace.folder() else {
            return SharedHome.unreadable
        }
        let file: URL = SharedHome.file(in: folder)
        return SharedHome(try? Data(contentsOf: file), isThere: FileManager.default.fileExists(atPath: file.path))
    }

    /// Writes it, or takes it away with none picked; whether that was a change.
    static func put(_ home: HomeSchool?) -> Bool {
        guard let folder = SharedPlace.folder() else {
            return false
        }
        let next: SharedHome = home.map { SharedHome.school($0) } ?? SharedHome.nobody
        guard SharedPlace.home() != next else {
            return false
        }
        let file: URL = SharedHome.file(in: folder)
        if let school = home {
            try? SharedHome.bytes(of: school).write(to: file, options: .atomic)
        } else {
            try? FileManager.default.removeItem(at: file)
        }
        return true
    }

    /// The saved schools, for the editor of the Home Screen's widget.
    static func schools() -> [SharedSchool] {
        guard let folder = SharedPlace.folder() else {
            return []
        }
        return SharedSchools.read(try? Data(contentsOf: SharedSchools.file(in: folder)))
    }

    /// The lines of that editor.
    static func lines() -> [ShownText] {
        SharedPicked.lines(SharedPlace.schools())
    }

    /// The school the line chosen there means; nil for the home school. It is kept, for when the app has taken that school off its list.
    static func school(_ line: String?) -> HomeSchool? {
        guard let line, let folder = SharedPlace.folder() else {
            return nil
        }
        let file: URL = SharedPicked.file(in: folder)
        let kept: Data? = try? Data(contentsOf: file)
        guard let school = SharedPicked.school(Data(line.utf8), of: SharedPlace.schools(), kept: kept) else {
            return nil
        }
        try? SharedPicked.bytes(kept, Data(line.utf8), means: school)?.write(to: file, options: .atomic)
        return school
    }

    /// The schools a widget was asked for in the last week, saved or not.
    static func asked() -> [HomeSchool] {
        guard let folder = SharedPlace.folder() else {
            return []
        }
        return SharedAsked.read(try? Data(contentsOf: SharedAsked.file(in: folder)), at: DeviceClock.wall())
    }

    /// The schools whose copies stay as a widget reads this one: it, those saved and those asked for. Nil where that cannot
    /// be read, as before a phone just started is unlocked: then none goes.
    static func kept(with school: HomeSchool) -> [HomeSchool]? {
        guard let folder = SharedPlace.folder() else {
            return nil
        }
        let files: [URL] = [SharedSchools.file(in: folder), SharedAsked.file(in: folder)]
        let read: [Data?] = files.map { try? Data(contentsOf: $0) }
        guard !zip(files, read).contains(where: { $1 == nil && FileManager.default.fileExists(atPath: $0.path) }) else {
            return nil
        }
        let now: Int64 = DeviceClock.wall()
        try? SharedAsked.bytes(read[1], with: school, at: now)?.write(to: files[1], options: .atomic)
        return SharedSchools.read(read[0]).map { $0.school } + SharedAsked.read(read[1], at: now) + [school]
    }

    /// The sizes in which the look "Light beams" stands on the Home Screen, as a widget said last, and the widget's word of it.
    static func beams() -> Set<NightSize> {
        guard let folder = SharedPlace.folder() else {
            return []
        }
        return SharedLooks.read(try? Data(contentsOf: SharedLooks.file(in: folder)))
    }

    static func put(beams: Set<NightSize>) {
        guard let folder = SharedPlace.folder(), SharedPlace.beams() != beams else {
            return
        }
        try? SharedLooks.bytes(of: beams).write(to: SharedLooks.file(in: folder), options: .atomic)
    }

    /// A person's own picture of a school; nil for none, which is the normal case.
    static func picture(of school: HomeSchool) -> Data? {
        guard let folder = SharedPlace.folder() else {
            return nil
        }
        return try? Data(contentsOf: SharedPictures.file(of: school, in: folder))
    }

    /// Keeps one, a PNG of 256 by 256, or takes it away with nil; whether that was done.
    static func put(picture: Data?, of school: HomeSchool) -> Bool {
        guard let folder = SharedPlace.folder() else {
            return false
        }
        let file: URL = SharedPictures.file(of: school, in: folder)
        guard let bytes = picture else {
            try? FileManager.default.removeItem(at: file)
            return !FileManager.default.fileExists(atPath: file.path)
        }
        try? FileManager.default.createDirectory(at: SharedPictures.folder(in: folder), withIntermediateDirectories: true)
        return (try? bytes.write(to: file, options: .atomic)) != nil
    }

    /// Writes them, where they are others than those there.
    static func put(_ chosen: ChosenSchools) {
        guard let folder = SharedPlace.folder() else {
            return
        }
        let file: URL = SharedSchools.file(in: folder)
        let next: Data = SharedSchools.bytes(of: chosen)
        if (try? Data(contentsOf: file)) != next {
            try? next.write(to: file, options: .atomic)
        }
    }
}
