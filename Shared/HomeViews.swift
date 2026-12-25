// The Home Screen's widgets, three designs: 1 the night map, 2 the school in the snow, 3 tonight. Each draws to
// the widget's edges, so the configuration has the system's margins off. Every number and school is made up.
import SwiftUI
import WidgetKit

enum HomeWay: String, CaseIterable { case night, hill, tonight }

struct HomeState: Identifiable {
    let id: String
    let says: String
    init(_ id: String, _ says: String) { self.id = id; self.says = says }
    /// What each picture is of, in the order of the sheet.
    static let all = [
        HomeState("s41", "41% tomorrow"), HomeState("s82", "82%, heavy snow"), HomeState("closed-today", "Closed today"), HomeState("delayed", "2-hour delay"),
        HomeState("no-school", "No school that day"), HomeState("old", "Old data"), HomeState("waiting", "Morning, nothing posted"),
        HomeState("closed-tomorrow", "Closed tomorrow"), HomeState("long-name", "Longest name"),
    ]
    static func face(_ way: HomeWay, _ id: String) -> Face {
        switch id {
        case "s8": return Face.quietDay
        case "s82": return Face.heavySnow
        case "s41-late": return TonightFaces.late
        case "delayed" where way == .tonight: return TonightFaces.delay
        default: return Face.named(id)
        }
    }
}

struct HomeInside: View {
    let way: HomeWay
    let size: NightSize
    let state: String
    var body: some View {
        switch way {
        case .night: NightMap(face: NightFace.named(state).at(size), size: size)
        case .hill: SnowHillHome(face: HomeState.face(way, state))
        case .tonight: TonightHome(wide: size != .small, face: HomeState.face(way, state))
        }
    }
}

/// What stands behind it: the system takes this away on tinted and clear Home Screens.
struct HomeGround: View {
    let way: HomeWay
    let size: NightSize
    let state: String
    var body: some View {
        switch way {
        case .night: Color.black
        case .hill: SnowHillSky(face: HomeState.face(way, state))
        case .tonight: TonightGround(wide: size != .small, face: HomeState.face(way, state))
        }
    }
}
