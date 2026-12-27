// Puts the try's eyes into the kit's own files, on the Mac alone.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
const MAP = 'ios/SnowlightKit/Sources/SnowlightKit/Map/';
copyFileSync('proof/dots/DotsProof.swift', `${MAP}DotsProof.swift`);
let text = readFileSync(`${MAP}MapHost.swift`, 'utf8');
const put = (from, to) => {
  if (text.split(from).length !== 2) throw new Error(`not once: ${from}`);
  text = text.replace(from, () => to);
};
put('        dotting = Task { @MainActor [weak self] in\n            let source = await SchoolDots.source(of: points)\n', '        dotting = Task { @MainActor [weak self] in\n            if DotsProof.late {\n                try? await Task.sleep(for: .seconds(6))\n                guard !Task.isCancelled else {\n                    return\n                }\n            }\n            DotsProof.asks(self?.map, points)\n            if DotsProof.bare {\n                return\n            }\n            let source = DotsProof.naive ? await DotsProof.each(points) : await SchoolDots.source(of: points)\n            DotsProof.made()\n');
put('            SchoolDots.put(source, in: style)\n', '            let before = DotsProof.now()\n            SchoolDots.put(source, in: style)\n            DotsProof.put(DotsProof.now() - before)\n');
put('    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {\n', '    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {\n        MainActor.assumeIsolated { DotsProof.idle(mapView) }\n');
writeFileSync(`${MAP}MapHost.swift`, text);

const ROOT = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/RootView.swift';
text = readFileSync(ROOT, 'utf8');
put('            .onChange(of: selection, initial: true) {\n                days.show(selection)\n            }\n', '            .onChange(of: selection, initial: true) {\n                days.show(selection)\n            }\n            .task {\n                if DotsProof.both {\n                    try? await Task.sleep(for: .seconds(12))\n                    selection = ScreenID.map\n                }\n            }\n');
writeFileSync(ROOT, text);
