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
stem = "        .frame(width: CGFloat(Bands.length(Band.stemWidth)), height: SchoolStem.height(in: look, chance: chance))\n"
put(kit / "MySchool/SchoolMarker.swift", stem, stem + "        .overlay(JoinSpot())\n")
days = "            .onChange(of: selection, initial: true) {\n                days.show(selection)\n            }\n"
put(kit / "Shell/RootView.swift", days, days + "            .task {\n                if JoinProbe.tab {\n                    try? await Task.sleep(for: .seconds(12))\n                    selection = ScreenID.map\n                    try? await Task.sleep(for: .seconds(8))\n                    await JoinProbe.moveCountry()\n                }\n            }\n")
shutil.copy(here / "JoinProbe.swift", kit / "Map/JoinProbe.swift")
shutil.copy(here / "project-join.yml", root / "ios/project-join.yml")
