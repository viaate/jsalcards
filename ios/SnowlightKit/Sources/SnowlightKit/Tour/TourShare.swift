// The share card's pictures, and a person's own picture of a school, in the picture tour. Debug builds only.
//
//     -tour.shared story   with -tour.fixture only: the card the share button makes of that page, alone on the screen, in the
//                          shape named: story or post. The words written are the card's own lines
//     -tour.picture made   the home school, or the school of the fixture, has a person's own picture: a made-up one drawn here,
//                          kept nowhere. On every other launch no school has one, as on nearly every phone

#if DEBUG

import SnowlightCore
import SwiftUI
import UIKit

extension Tour {
    /// The shape of the card a launch shows; nil on every other.
    static let cardShape: ShareShape? = {
        guard TourPlan.ofThisLaunch?.fixture != nil, let name = UserDefaults.standard.string(forKey: "tour.shared") else {
            return nil
        }
        guard name == "story" || name == "post" else {
            Tour.note("there is no tour card named " + name)
            return nil
        }
        return name == "story" ? ShareShape.story : ShareShape.post
    }()

    /// The lines of that card; nil on every other launch.
    static var cardWords: [String]? {
        Tour.cardShape == nil ? nil : Tour.school?.share?.cardWords.map { $0.drawnString }
    }

    /// Gives the school shown its made-up picture, on a launch that asks for one.
    @MainActor static func addPicture() {
        guard TourPlan.ofThisLaunch != nil, UserDefaults.standard.string(forKey: "tour.picture") == "made" else {
            return
        }
        guard let school = Tour.school?.header?.school ?? TourSchools.kept?.home, let picture = Tour.crest.pngData() else {
            Tour.note("there is no school to give the tour's picture")
            return
        }
        SchoolPictures.shared.show(picture, of: school)
    }

    /// A pine on a hill, in no school's colors.
    private static var crest: UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: CGSize(width: 256, height: 256), format: format).image { drawing in
            UIColor(red: 0.13, green: 0.35, blue: 0.29, alpha: 1).setFill()
            drawing.fill(CGRect(x: 0, y: 0, width: 256, height: 256))
            UIColor(red: 0.96, green: 0.93, blue: 0.84, alpha: 1).setFill()
            UIBezierPath(ovalIn: CGRect(x: -40, y: 184, width: 336, height: 190)).fill()
            for step in 0..<3 {
                let top = CGFloat(44 + step * 42)
                let half = CGFloat(34 + step * 16)
                let tree = UIBezierPath()
                tree.move(to: CGPoint(x: 128, y: top))
                tree.addLine(to: CGPoint(x: 128 + half, y: top + 58))
                tree.addLine(to: CGPoint(x: 128 - half, y: top + 58))
                tree.close()
                tree.fill()
            }
        }
    }
}

/// The card alone, as large as the screen lets it be.
struct TourShare: View {
    let shape: ShareShape

    var body: some View {
        if let share = Tour.school?.share, let image = CardPicture.image(of: share, shape) {
            Color.black
                .ignoresSafeArea()
                .overlay {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFit()
                }
        }
    }
}

#endif
