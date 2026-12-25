// The Home Screen's widgets, three designs: 1 the night map, 2 the snow hill, 3 lights over the town. Each draws to
// the widget's edges, so the configuration has the system's margins off. Every number and school is made up.
import SwiftUI
import WidgetKit

enum HomeWay: String, CaseIterable { case night, hill, beams }

struct HomeState: Identifiable {
    let id: String
    let says: String
    init(_ id: String, _ says: String) { self.id = id; self.says = says }
    /// What each picture is of, in the order of the sheet.
    static let all = [
        HomeState("s41", "41% tomorrow"), HomeState("s82", "82%, heavy snow"), HomeState("closed-today", "Closed today"), HomeState("delayed", "2-hour delay"),
        HomeState("no-school", "No school that day"), HomeState("old", "Old data"), HomeState("waiting", "Morning, nothing posted"),
        HomeState("s9", "9%, a plain night"), HomeState("s2", "2%"), HomeState("closed-tomorrow", "Closed tomorrow"), HomeState("long-name", "Longest name"),
    ]
    static func face(_ id: String) -> Face {
        switch id {
        case "s9": return Face.quietDay
        case "s2": return Face.quietest
        case "s82": return Face.heavySnow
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
        case .night: NightMap(face: NightFace.named(state), size: size)
        case .hill: SnowHill(face: HomeState.face(state))
        case .beams: BeamMap(face: NightFace.named(state), size: size)
        }
    }
}

/// What stands behind it: the system takes this away on tinted and clear Home Screens.
struct HomeGround: View {
    let way: HomeWay
    let state: String
    var body: some View {
        if way == .hill { HillSky(kind: HomeState.face(state).kind) } else { Color.black }
    }
}
