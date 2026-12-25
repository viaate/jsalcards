// The list of the country's schools, for the Pick screen and the Search tab: the site's own
// search index (about 2.5 MB), read when one of them opens and never before, and SnowlightCore's
// search over it. Reading it, taking it apart and every search run in this actor, never on the
// main thread, so typing never waits for any of them.
//
// The engine over the list takes some tens of megabytes, so it is let go when neither screen is
// open. The file as it came stays in memory for the run of the app, so opening a screen again
// reads nothing while the site's list still names it; it is never written to the phone.
//
// The file is gzip inside: SnowlightCore takes the header and trailer off (`gzipBody`) and
// Foundation inflates the rest; SnowlightCore then checks all of it as it reads it, and a file
// that does not read is asked for again. After a try that brought nothing the site's list of its
// files is read anew too, never the one kept: it may name no index, or one a newer deploy took
// away.

import Foundation
import SnowlightCore

actor SchoolList {
    /// The one reader of the site's files; nil only for a made-up list, which reads nothing.
    private let site: SiteFetcher?
    /// The file as the site sent it, and its published name.
    private var file: Data?
    private var named: SiteFileName?
    private var finder: SchoolFinder?
    /// How many screens are open.
    private var open = 0
    /// A screen has opened: a read that ends once every screen has closed again keeps no engine.
    private var wasOpened = false
    /// The read on its way, which every asker meanwhile waits for.
    private var reading: Task<Bool, Never>?
    /// Whether the last try brought nothing.
    private var isAnother = false

    /// How long the file may take, in seconds: no other the app reads is as large, and a phone
    /// slowed down by its plan (128 kbit/s) needs two minutes and a half for it. With the usual
    /// minute it would be cut off and begun again for ever.
    private static let longest = 180.0

    init(site: SiteFetcher) {
        self.site = site
    }

    #if DEBUG
    /// The made-up list of a UI test (Tour/TourSchools.swift): its bytes stand for the file as it
    /// came, and it has no reader, so it makes no request.
    init(madeUp bytes: Data) {
        site = nil
        file = bytes
    }
    #endif

    /// A screen that searches opened.
    func opened() {
        open += 1
        wasOpened = true
    }

    /// It closed: the last one lets the engine go; and `givingUp`, it also ends a read on its way, which is of no
    /// use to a person who goes on without a school, and would hold up what the map reads on a slow phone.
    func closed(givingUp: Bool = false) {
        open = max(0, open - 1)
        if open == 0 {
            finder = nil
            if givingUp {
                reading?.cancel()
                reading = nil
            }
        }
    }

    /// True once the list is there to search; false where a try to read it failed.
    func load() async -> Bool {
        if finder != nil {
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
        if task.isCancelled {
            // Given up: no try that failed, and another may be on its way.
            return false
        }
        reading = nil
        isAnother = !done
        return done
    }

    private func read() async -> Bool {
        // The list kept is asked first, and costs no read: a newer deploy it was read again for
        // (an edition change, State/LiveRun.swift) names another index.
        if let reader = site, let files = await reader.files(again: isAnother), let name = files.searchIndex, name != named,
           let data = await reader.read(name, within: SchoolList.longest) {
            file = data
            named = name
        }
        guard let data = file else {
            return false
        }
        guard let made = SchoolList.finder(over: data) else {
            file = nil
            named = nil
            return false
        }
        if open > 0 || !wasOpened {
            finder = made
        }
        return true
    }

    private static func finder(over data: Data) -> SchoolFinder? {
        guard isGzip(data) else {
            return SchoolFinder(index: data)
        }
        guard let body = gzipBody(data), let bytes = try? (body as NSData).decompressed(using: .zlib) else {
            return nil
        }
        return SchoolFinder(index: bytes as Data)
    }

    /// The schools for what is typed, those around the phone's place first, or with none around the
    /// home school's, as the list has it; nil where the question was given up or the list let go.
    func schools(for query: SearchQuery, near place: PhonePlace?, home: HomeSchool?) -> PickList? {
        guard !Task.isCancelled, let finder = self.finder else {
            return nil
        }
        return finder.schools(for: query, near: place ?? home.flatMap { school in finder.place(of: school) })
    }

    /// The schools nearest the phone, ranked here, on the phone.
    func schools(near place: PhonePlace) -> PickList? {
        if Task.isCancelled {
            return nil
        }
        return finder?.schools(near: place)
    }
}
