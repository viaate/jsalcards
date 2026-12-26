// The pictures a person added to their schools, as the pages draw them: each read once from the folder the app shares with
// its widgets (`SharedPlace.picture(of:)`), and drawn anew on every page as one is added or removed. A file that is not such
// a picture is as none (SnowlightCore's OwnPicture).
//
// `SchoolPicture` is what a page puts beside a school's name. Without a picture it is nothing and keeps no room.

import Combine
import SnowlightCore
import SwiftUI

@MainActor
final class SchoolPictures: ObservableObject {
    static let shared = SchoolPictures()

    /// The pictures read so far: a school with none is there with nil. No view hears of a read, which is made as one draws.
    private var read: [HomeSchool: Data?] = [:]
    /// How often one was added or removed: what the views hear.
    @Published private var changes = 0

    /// Whether this build has the folder the pictures are kept in: with none, none can be added.
    private(set) lazy var canKeep: Bool = SharedPlace.folder() != nil

    private init() {}

    func picture(of school: HomeSchool) -> Data? {
        if let had = read[school] {
            return had
        }
        let file: Data? = OwnPicture.checked(SharedPlace.picture(of: school))
        read[school] = .some(file)
        return file
    }

    /// Keeps a school's picture, or with nil deletes it; false where the phone did not take it.
    @discardableResult
    func put(_ picture: Data?, of school: HomeSchool) -> Bool {
        guard SharedPlace.put(picture: picture, of: school) else {
            return false
        }
        read[school] = .some(picture)
        changes += 1
        return true
    }

    /// The schools taken off the list: their pictures go with them.
    func forget(_ gone: [HomeSchool]) {
        for school in gone {
            put(nil, of: school)
        }
    }

    #if DEBUG
    /// A made-up picture for the tour, which keeps none on the phone (Tour/TourPicture.swift).
    func show(_ picture: Data, of school: HomeSchool) {
        read[school] = .some(picture)
        canKeep = true
        changes += 1
    }
    #endif
}

/// A person's own picture of a school and the gap after it, before the school's name; nothing at all where there is none.
struct SchoolPicture: View {
    /// Nil for a school that is not picked yet.
    let school: HomeSchool?
    let size: CGFloat
    let gap: CGFloat

    @ObservedObject private var pictures = SchoolPictures.shared

    init(school: HomeSchool?, size: CGFloat, gap: CGFloat) {
        self.school = school
        self.size = size
        self.gap = gap
    }

    var body: some View {
        if let picture = school.flatMap({ one in pictures.picture(of: one) }) {
            SchoolPictureView(picture: picture, size: size)
                .padding(.trailing, gap)
        }
    }
}
