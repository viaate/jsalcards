// A person's own picture of a school, in a rounded square, wherever the school's name has room for one beside it. It is
// drawn where the person added one in Settings (Picture/PicturePicker.swift) and nowhere else: without one this is no view
// at all and keeps no room. There is no letter, no badge and no stand-in in its place.
//
// The picture says nothing the name beside it does not, so VoiceOver passes it over.

import SnowlightCore
import SwiftUI
import UIKit

struct SchoolPictureView: View {
    /// The picture's file, whole (`SharedPlace.picture(of:)`); nil for none.
    let picture: Data?
    /// Its side, in points.
    let size: CGFloat

    var body: some View {
        if let image = picture.flatMap({ bytes in UIImage(data: bytes) }) {
            Image(uiImage: image)
                .resizable()
                .scaledToFill()
                .frame(width: size, height: size)
                .clipShape(RoundedRectangle(cornerRadius: size * 0.22, style: .continuous))
                .accessibilityHidden(true)
        }
    }
}
