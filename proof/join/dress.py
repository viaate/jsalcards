"""A try, on one branch only: puts the probe in the kit's own files, on the Mac alone. dress.py <folder with ios/ in it>"""
import pathlib
import shutil
import sys

root = pathlib.Path(sys.argv[1])
kit = root / "ios/SnowlightKit/Sources/SnowlightKit"
here = pathlib.Path(__file__).parent


def put(path, old, new):
    text = path.read_text()
    assert text.count(old) == 1, (str(path), text.count(old), old)
    path.write_text(text.replace(old, new))


host = kit / "Map/MapHost.swift"
start = "    func mapViewWillStartRenderingFrame(_ mapView: MLNMapView) {\n"
put(host, start, start + "        let isTab: Bool = place == MapHost.Place.tab\n        JoinProbe.drawn(mapView, at: isTab ? live.school?.place : schoolAt, isTab: isTab)\n")
put(host, "        map.addAnnotation(knot)\n", "        if !JoinProbe.loose {\n            map.addAnnotation(knot)\n        }\n")
put(host, "        dotting?.cancel()\n", "        dotting?.cancel()\n        if JoinProbe.bare {\n            return\n        }\n")
put(host, "        ears = map.gestureRecognizers ?? []\n", "        ears = map.gestureRecognizers ?? []\n        PaceProbe.ears = ears\n")
put(host, "        map.preferredFramesPerSecond = wanted\n", "        map.preferredFramesPerSecond = wanted\n        PaceProbe.say(\"pace \\(moves ? \"up\" : \"down\")\")\n")
put(host, "regionWillChangeWith reason: MLNCameraChangeReason, animated: Bool) {\n", "regionWillChangeWith reason: MLNCameraChangeReason, animated: Bool) {\n        PaceProbe.say(\"will \\(reason.rawValue)\")\n")
put(host, "        movedAt = DeviceClock.forward()\n        pace(mapView, moves: true)\n", "        movedAt = DeviceClock.forward()\n        PaceProbe.say(\"moves\")\n        PaceProbe.begins(mapView)\n        pace(mapView, moves: true)\n")
put(host, "        pace(mapView, moves: false)\n", "        PaceProbe.say(\"did \\(reason.rawValue)\")\n        if PaceProbe.rule != \"old\" {\n            pace(mapView, moves: false)\n        }\n")
idle = "    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {\n"
put(host, idle, idle + "        PaceProbe.say(\"idle\")\n        if PaceProbe.rule == \"old\" || (PaceProbe.rule == \"net\" && !PaceProbe.isHeld) {\n            pace(mapView, moves: false)\n        }\n")
stem = "        .frame(width: CGFloat(Bands.length(Band.stemWidth)), height: SchoolStem.height(in: look, chance: chance))\n"
put(kit / "MySchool/SchoolMarker.swift", stem, stem + "        .overlay(JoinSpot())\n")
days = "            .onChange(of: selection, initial: true) {\n                days.show(selection)\n            }\n"
put(kit / "Shell/RootView.swift", days, days + "            .onReceive(NotificationCenter.default.publisher(for: .joinTab)) { _ in\n                selection = ScreenID.settings\n            }\n")
shutil.copy(here / "JoinProbe.swift", kit / "Map/JoinProbe.swift")
shutil.copy(here / "PaceProbe.swift", kit / "Map/PaceProbe.swift")
shutil.copy(here / "project-join.yml", root / "ios/project-join.yml")
