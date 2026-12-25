// The copies the phone keeps of public files (lead ruling R39, which lifts LR-7): the one file of the
// app that touches the disk. It moves bytes and decides nothing: what is kept, when a copy may speak and
// what it may say are SnowlightCore's (State/KeptRules.swift), and so are a copy's form and its name
// (State/KeptFile.swift).
//
//   - The copies are in one folder of the app's own, below Application Support, which is left out of the
//     phone's backup. A widget's are in one like it in the folder the two share (Net/SharedPlace.swift): the app
//     writes no copy there, so none is written by two at once.
//   - A copy is written whole or not at all, to a file beside it that then takes its place. Where it
//     cannot be written the old one goes: what is no longer the newest had is not kept.
//   - One that does not read is deleted, and is as none. So is a file of the folder that is no copy, when the
//     folder is listed: iOS may end the app while a copy is written, and leave the part of it that was.
//   - What is asked for is done in that order, one thing after another, off the main thread, so an older
//     copy never lands on a newer one and none is deleted that was written since it was read.
//
// What a copy holds is a public file's own bytes, as they came and passed SnowlightCore's check, with
// their tag, their root and the moment they were first had: no list of schools, no place and nothing a
// person did (tools/check-ios.mjs, rule net.kept). Net/LiveSchool.swift alone makes one, and has it keep the
// other saved schools' records too, which Net/SchoolRecords.swift reads. It reads copies only
// for a school chosen, and writes what its reads bring: with no school chosen, the closings and predictions
// files of the country's map behind Pick on the open iPhone Duo. A launch of the picture tour or a UI test
// makes no read and has no school of its own here, so it reads and writes nothing.

import Foundation
import SnowlightCore

@MainActor
final class KeptFiles {
    /// Whose folder it is: the app's own, or the one it shares with its widgets, where a widget alone keeps copies.
    enum Place: Sendable {
        case own
        case shared
    }

    private let place: Place

    init(in place: Place = Place.own) {
        self.place = place
    }

    /// The last thing asked for of each folder: the next waits for it, whichever keeper asks (each card in Messages has
    /// one, and all of them the one folder).
    private static var lasts: [Place: Task<Void, Never>] = [:]
    private var last: Task<Void, Never>? {
        get {
            KeptFiles.lasts[place]
        }
        set {
            KeptFiles.lasts[place] = newValue
        }
    }

    /// Reads a copy, checked; nil where there is none that reads.
    func read(_ item: KeptItem) -> Task<KeptBrought?, Never> {
        let before: Task<Void, Never>? = last
        let place: Place = self.place
        let reading = Task<KeptBrought?, Never>.detached(priority: .userInitiated) {
            await before?.value
            return KeptFiles.taken(item, in: place)
        }
        last = Task<Void, Never>.detached(priority: .userInitiated) {
            _ = await reading.value
        }
        return reading
    }

    /// Keeps a copy, in the place of the one before it.
    func write(_ copy: KeptCopy) {
        let place: Place = self.place
        next {
            KeptFiles.put(copy, in: place)
        }
    }

    /// Deletes a copy, where there is one.
    func erase(_ item: KeptItem) {
        let place: Place = self.place
        next {
            KeptFiles.drop([item], in: place)
        }
    }

    /// Deletes the records of the schools no longer saved, and what is no copy.
    func keepOnly(_ saved: [HomeSchool]) {
        let place: Place = self.place
        next {
            KeptFiles.drop(keptLeftOver(KeptFiles.onPhone(in: place), saved: saved), in: place)
        }
    }

    /// Waits until all that was asked for is done: iOS may stop a widget's part of the app as soon as it has its faces.
    func finished() async {
        await last?.value
    }

    private func next(_ work: @escaping @Sendable () -> Void) {
        let before: Task<Void, Never>? = last
        last = Task<Void, Never>.detached(priority: .utility) {
            await before?.value
            work()
        }
    }

    // The disk, off the main thread ---------------------------------------------------------------

    private nonisolated static func folder(_ place: Place) -> URL? {
        if place == Place.shared {
            return SharedPlace.folder().map { KeptItem.folder(in: $0) }
        }
        let supports: [URL] = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)
        return supports.first.map { KeptItem.folder(in: $0) }
    }

    private nonisolated static func taken(_ item: KeptItem, in place: Place) -> KeptBrought? {
        guard let folder = KeptFiles.folder(place), let data = try? Data(contentsOf: item.file(in: folder)) else {
            return nil
        }
        guard let brought = KeptCopy.open(data, as: item)?.decode() else {
            KeptFiles.drop([item], in: place)
            return nil
        }
        return brought
    }

    private nonisolated static func put(_ copy: KeptCopy, in place: Place) {
        guard var folder = KeptFiles.folder(place) else {
            return
        }
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try folder.setResourceValues(values)
            try copy.sealed().write(to: copy.item.file(in: folder), options: .atomic)
        } catch {
            KeptFiles.drop([copy.item], in: place)
        }
    }

    private nonisolated static func drop(_ items: [KeptItem], in place: Place) {
        guard let folder = KeptFiles.folder(place) else {
            return
        }
        for item in items {
            try? FileManager.default.removeItem(at: item.file(in: folder))
        }
    }

    /// The copies in the folder. A file there that is none is a part of one, left by an app ended as it wrote:
    /// none is being written now, one thing being done after another, so it is deleted.
    private nonisolated static func onPhone(in place: Place) -> [KeptItem] {
        guard let folder = KeptFiles.folder(place),
              let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else {
            return []
        }
        var items: [KeptItem] = []
        for file in files {
            guard let item = KeptItem(file: file) else {
                try? FileManager.default.removeItem(at: file)
                continue
            }
            items.append(item)
        }
        return items
    }
}
