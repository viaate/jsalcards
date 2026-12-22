// The copies the phone keeps of public files (lead ruling R39, which lifts LR-7): the one file of the
// app that touches the disk. It moves bytes and decides nothing: what is kept, when a copy may speak and
// what it may say are SnowlightCore's (State/KeptRules.swift), and so are a copy's form and its name
// (State/KeptFile.swift).
//
//   - The copies are in one folder of the app's own, below Application Support, which is left out of the
//     phone's backup.
//   - A copy is written whole or not at all, to a file beside it that then takes its place. Where it
//     cannot be written the old one goes: what is no longer the newest had is not kept.
//   - One that does not read is deleted, and is as none.
//   - What is asked for is done in that order, one thing after another, off the main thread, so an older
//     copy never lands on a newer one and none is deleted that was written since it was read.
//
// What a copy holds is a public file's own bytes, as they came and passed SnowlightCore's check, with
// their tag, their root and the moment they were first had: no list of schools, no place and nothing a
// person did (tools/check-ios.mjs, rule net.kept). Net/LiveSchool.swift alone makes one, and uses it for a
// school chosen alone, so a launch of the picture tour or a UI test reads and writes nothing.

import Foundation
import SnowlightCore

@MainActor
final class KeptFiles {
    /// The last thing asked for: the next waits for it.
    private var last: Task<Void, Never>?

    /// Reads a copy, checked; nil where there is none that reads.
    func read(_ item: KeptItem) -> Task<KeptBrought?, Never> {
        let before: Task<Void, Never>? = last
        let reading = Task<KeptBrought?, Never>.detached(priority: .userInitiated) {
            await before?.value
            return KeptFiles.taken(item)
        }
        last = Task<Void, Never>.detached(priority: .userInitiated) {
            _ = await reading.value
        }
        return reading
    }

    /// Keeps a copy, in the place of the one before it.
    func write(_ copy: KeptCopy) {
        next {
            KeptFiles.put(copy)
        }
    }

    /// Deletes a copy, where there is one.
    func erase(_ item: KeptItem) {
        next {
            KeptFiles.drop([item])
        }
    }

    /// Deletes the records of the schools no longer saved.
    func keepOnly(_ saved: [HomeSchool]) {
        next {
            KeptFiles.drop(keptLeftOver(KeptFiles.onPhone(), saved: saved))
        }
    }

    private func next(_ work: @escaping @Sendable () -> Void) {
        let before: Task<Void, Never>? = last
        last = Task<Void, Never>.detached(priority: .utility) {
            await before?.value
            work()
        }
    }

    // The disk, off the main thread ---------------------------------------------------------------

    private nonisolated static func folder() -> URL? {
        let supports: [URL] = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)
        return supports.first.map { KeptItem.folder(in: $0) }
    }

    private nonisolated static func taken(_ item: KeptItem) -> KeptBrought? {
        guard let folder = KeptFiles.folder(), let data = try? Data(contentsOf: item.file(in: folder)) else {
            return nil
        }
        guard let brought = KeptCopy.open(data, as: item)?.decode() else {
            KeptFiles.drop([item])
            return nil
        }
        return brought
    }

    private nonisolated static func put(_ copy: KeptCopy) {
        guard var folder = KeptFiles.folder() else {
            return
        }
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try folder.setResourceValues(values)
            try copy.sealed().write(to: copy.item.file(in: folder), options: .atomic)
        } catch {
            KeptFiles.drop([copy.item])
        }
    }

    private nonisolated static func drop(_ items: [KeptItem]) {
        guard let folder = KeptFiles.folder() else {
            return
        }
        for item in items {
            try? FileManager.default.removeItem(at: item.file(in: folder))
        }
    }

    private nonisolated static func onPhone() -> [KeptItem] {
        guard let folder = KeptFiles.folder(),
              let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else {
            return []
        }
        return files.compactMap { KeptItem(file: $0) }
    }
}
