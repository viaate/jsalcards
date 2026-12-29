"""programs.py <one text of the compiler> <the other> <a word>: which of the light's programs by night it left the same in both (run.sh)."""
import re
import sys
NAMES = re.compile('glow_(light|whole|halve|add|blur|night|mark|cover)_|shown_light|toned|tent|floored|eased|pulse|placed')
def functions(path):
    found, name = {}, None
    for line in open(path, errors='replace'):
        if line.startswith('define'):
            name = re.search(r'@"?([\w.$]+)', line)[1]
            found[name] = []
        if name:
            line = re.sub(r'!\w[\w.]* !\d+|!\d+|#\d+', '', line)
            found[name].append(re.sub(r'(%|^)[\w.]+', r'\1v', line).strip())
        if line.startswith('}'):
            name = None
    return found
one, other = functions(sys.argv[1]), functions(sys.argv[2])
for name in sorted(set(one) | set(other)):
    if NAMES.search(name):
        same = 'only in one' if name not in one or name not in other else 'the same' if one[name] == other[name] else 'ANOTHER'
        print(f'PROGRAM {sys.argv[3]} {name}: {same} ({len(one.get(name, []))} and {len(other.get(name, []))} lines)')
