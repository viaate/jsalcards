// The list of the country's schools, for the Pick screen and the Search tab: the site's own
// search index (about 2.5 MB), read when one of them opens and never before, and SnowlightCore's
// search over it. Reading it, taking it apart and every search run in this actor, never on the
// main thread, so typing never waits for any of them.
//
// The engine over the list takes some tens of megabytes, so it is let go when neither screen is
// open. The file as it came stays in memory for the run of the app, so opening a screen again
// reads nothing; it is never written to the phone.
//
// The file is gzip inside: SnowlightCore takes the header and trailer off (`gzipBody`) and
// Foundation inflates the rest; SnowlightCore then checks all of it as it reads it, and a file
// that does not read is asked for again.

import Foundation
import SnowlightCore

actor SchoolList {
    private let site: SiteFetcher
    /// The file as the site sent it.
    private var file: Data?
    private var engine: SearchEngine?
    /// How many screens are open.
    private var open = 0
    /// A screen has opened: a read that ends once every screen has closed again keeps no engine.
    private var wasOpened = false
    /// The read on its way, which every asker meanwhile waits for.
    private var reading: Task<Bool, Never>?

    init(site: SiteFetcher) {
        self.site = site
    }

    /// A screen that searches opened.
    func opened() {
        open += 1
        wasOpened = true
    }

    /// It closed: the last one lets the engine go.
    func closed() {
        open = max(0, open - 1)
        if open == 0 {
            engine = nil
        }
    }

    /// True once the list is there to search; false where a try to read it failed.
    func load() async -> Bool {
        if engine != nil {
            return true
        }
        if let onItsWay = reading {
            return await onItsWay.value
        }
        let task = Task<Bool, Never> {
            await self.read()
        }
        reading = task
        let done = await task.value
        reading = nil
        return done
    }

    private func read() async -> Bool {
        if file == nil {
            guard let files = await site.files(), let name = files.searchIndex else {
                return false
            }
            file = await site.read(name)
        }
        guard let data = file else {
            return false
        }
        guard let made = SchoolList.engine(over: data) else {
            file = nil
            return false
        }
        if open > 0 || !wasOpened {
            engine = made
        }
        return true
    }

    private static func engine(over data: Data) -> SearchEngine? {
        guard isGzip(data) else {
            return SearchEngine(index: data)
        }
        guard let body = gzipBody(data), let bytes = try? (body as NSData).decompressed(using: .zlib) else {
            return nil
        }
        return SearchEngine(index: bytes as Data)
    }

    /// The schools for what is typed; nil where the question was given up or the list let go.
    func schools(for query: SearchQuery) -> [PickRow]? {
        if Task.isCancelled {
            return nil
        }
        return engine?.schools(for: query)
    }

    /// The schools nearest the phone, ranked here, on the phone.
    func schools(near place: PhonePlace) -> [PickRow]? {
        if Task.isCancelled {
            return nil
        }
        return engine?.schools(near: place)
    }
}
