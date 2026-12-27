// The tour takes the pictures whose name fits ONLY alone, on the Mac alone.
import { readFileSync, writeFileSync } from 'node:fs';
const file = 'ios/tools/tour.sh';
let text = readFileSync(file, 'utf8');
const first = 'shoot() {  # shoot <light|dark> <picture name> <screen> <diff|nodiff> [more launch arguments]\n';
if (!text.includes(first)) throw new Error('shoot is not as it was');
text = text.replace(first, `${first}  if ! [[ "$2" =~ \${ONLY:-map-dots|myschool-dots|map-lights$|map-archive|myschool-map$} ]]; then return 0; fi\n`);
text = text.replace('check_facts() {\n', 'check_facts() {\n  if [ ! -f "$OUT/words/$1.facts.txt" ]; then return 0; fi\n');
text = text.replace('check_country() {\n', 'check_country() {\n  if [ ! -f "$OUT/words/$1.facts.txt" ]; then return 0; fi\n');
writeFileSync(file, text);
