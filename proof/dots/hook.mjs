// Puts the try's eyes into the kit's own files, on the Mac alone.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
const MAP = 'ios/SnowlightKit/Sources/SnowlightKit/Map/';
copyFileSync('proof/dots/DotsProof.swift', `${MAP}DotsProof.swift`);
let text = readFileSync(`${MAP}MapHost.swift`, 'utf8');
const put = (from, to) => {
  if (text.split(from).length !== 2) throw new Error(`not once: ${from}`);
  text = text.replace(from, () => to);
};
put('        dotting = Task { @MainActor [weak self] in\n            let source = await SchoolDots.source(of: points)\n', '        MainActor.assumeIsolated { DotsProof.asks(map, points) }\n        if DotsProof.bare {\n            return\n        }\n        dotting = Task { @MainActor [weak self] in\n            let source = await SchoolDots.source(of: points)\n            DotsProof.made()\n');
put('            SchoolDots.put(source, in: style)\n', '            let before = DotsProof.now()\n            SchoolDots.put(source, in: style)\n            DotsProof.put(DotsProof.now() - before)\n');
put('    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {\n', '    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {\n        MainActor.assumeIsolated { DotsProof.idle(mapView) }\n');
writeFileSync(`${MAP}MapHost.swift`, text);
