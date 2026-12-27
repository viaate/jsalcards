"""A try, on one branch only. dress.py <folder with ios/ in it>: puts the probe in the kit there."""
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


start = "    func mapViewWillStartRenderingFrame(_ mapView: MLNMapView) {\n"
put(kit / "Map/MapHost.swift", start, start + "        MarkProbe.drawn(mapView, at: place == MapHost.Place.tab ? live.school?.place : schoolAt)\n")
stem = "        .frame(width: CGFloat(Bands.length(Band.stemWidth)), height: SchoolStem.height(in: look, chance: chance))\n"
put(kit / "MySchool/SchoolMarker.swift", stem, stem + "        .overlay(MarkSpot())\n")
shutil.copy(here / "MarkProbe.swift", kit / "Map/MarkProbe.swift")
shutil.copy(here / "project-mark.yml", root / "ios/project-mark.yml")
