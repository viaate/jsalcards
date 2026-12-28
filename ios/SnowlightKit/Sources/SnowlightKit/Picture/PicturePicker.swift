// Where a person adds a picture of their own to a saved school: a small menu on its row in Settings, and nowhere else in
// the app. It says where the picture stays, opens iOS's own photo picker, which shows the app nothing but the one photo
// chosen and so asks for no permission, and takes a picture away again. The picture itself leads the row, once there is
// one; a row with none begins with the school's name, as it does everywhere.
//
// The photo is cut off the main thread (PictureCutter.swift). While it is, or is still coming from iCloud, a small wheel
// stands in the menu's place. A build with no folder to keep a picture in has no such menu.

import PhotosUI
import SnowlightCore
import SwiftUI

/// The picture at the start of the row, where there is one.
struct RowPicture: View {
    let school: HomeSchool

    /// As large as the plus of "Add a school" under it, and larger with the text.
    @ScaledMetric(relativeTo: .headline) private var side: CGFloat = 34

    var body: some View {
        SchoolPicture(school: school, size: side, gap: 12)
    }
}

/// The menu.
struct PicturePicker: View {
    /// The row's school.
    let school: HomeSchool

    @ObservedObject private var pictures = SchoolPictures.shared
    @State private var chooses = false
    @State private var photo: PhotosPickerItem?
    @State private var isBusy = false
    @State private var hasFailed = false

    init(school: HomeSchool) {
        self.school = school
    }

    var body: some View {
        if pictures.canKeep {
            menu(PictureMenu(hasPicture: pictures.picture(of: school) != nil))
        }
    }

    private func menu(_ words: PictureMenu) -> some View {
        Menu {
            Section {
                Button {
                    chooses = true
                } label: {
                    Label {
                        ShownLabel(words.choose)
                    } icon: {
                        SymbolName.photo.image
                    }
                }
                if let remove = words.remove {
                    Button(role: .destructive) {
                        pictures.put(nil, of: school)
                    } label: {
                        Label {
                            ShownLabel(remove)
                        } icon: {
                            SymbolName.trash.image
                        }
                    }
                }
            } header: {
                ShownLabel(words.note)
            }
        } label: {
            ZStack {
                if isBusy {
                    ProgressView()
                } else {
                    SymbolName.more.image
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Color.token(.ink2))
                }
            }
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
        }
        .disabled(isBusy)
        .accessibilityLabel(words.title.text)
        .photosPicker(isPresented: $chooses, selection: $photo, matching: .images)
        .onChange(of: photo) {
            if let chosen = photo {
                photo = nil
                take(chosen)
            }
        }
        .alert(words.failed.text, isPresented: $hasFailed) {
            Button {
                hasFailed = false
            } label: {
                ShownLabel(words.closes)
            }
        }
    }

    private func take(_ chosen: PhotosPickerItem) {
        isBusy = true
        Task {
            let bytes: Data? = try? await chosen.loadTransferable(type: Data.self)
            let cut: Data? = await Task.detached(priority: .userInitiated) {
                bytes.flatMap { photo in PictureCutter.picture(of: photo) }
            }.value
            isBusy = false
            if let picture = cut, pictures.put(picture, of: school) {
                return
            }
            hasFailed = true
        }
    }
}
