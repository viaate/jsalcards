#!/usr/bin/env python3
"""Puts README-step6.txt into ios/README.md.

    python3 -I readme.py <ios/README.md>            says what it would change, changes nothing
    python3 -I readme.py <ios/README.md> --write    changes it

Each piece must stand in the file exactly once. Where one does not (another lane changed its words), nothing is written and the
piece is named: mend its first half in README-step6.txt. What waits for the Mac, in [[ ]], is listed at the end.
"""
import os
import re
import sys


def pieces(text):
    found = []
    for name, body in re.findall(r'^@@ ([^\n]+)\n(.*?)^@@end$', text, re.S | re.M):
        old, _, new = body.partition('==>\n')
        found.append((name, old[:-1], new[:-1]))
    return found


def main(words):
    if not words or words[1:] not in ([], ['--write']):
        print(__doc__)
        return 3
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'README-step6.txt'), encoding='utf-8') as file:
        changes = pieces(file.read())
    with open(words[0], encoding='utf-8') as file:
        text = before = file.read()
    lost = 0
    for name, old, new in changes:
        times = text.count(old)
        if times != 1:
            print(f'NOT PUT IN  {name}: its words stand {times} times')
            lost += 1
            continue
        line = text[:text.index(old)].count('\n') + 1
        print(f'line {line:5}  {name}')
        text = text.replace(old, new)
    for at, line in enumerate(text.split('\n'), 1):
        for mark in re.findall(r'\[\[.*?\]\]', line):
            print(f'waits for the Mac, line {at}: {mark}')
        if re.search(r'Map tab|both maps|two maps|MapScreen|MapSheet\.swift|MapHomeName|MapNameRoom|four tab', line, re.I):
            print(f'still speaks of the old map, line {at}: {line.strip()[:150]}')
    print(f'{len(changes) - lost} of {len(changes)} pieces; {before.count(chr(10))} lines before, {text.count(chr(10))} after')
    if lost:
        print('nothing written')
        return 1
    if words[1:]:
        with open(words[0], 'w', encoding='utf-8') as file:
            file.write(text)
        print('written')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
