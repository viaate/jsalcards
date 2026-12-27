#!/usr/bin/env python3
"""The stand-in for the Swift in pixels.patch: the same boxes, the same numbers, on this machine.

    python3 -I tab_glyph.py --check S/cooked          the bars sorted by eye: good ones must pass, bad ones must fail
    python3 -I tab_glyph.py [--x 67] PICTURES...       the ratio of each, and ok or WRONG
    python3 -I tab_glyph.py --find PICTURES...         where the icons of the bar stand, for the one number to measure

What it measures: how far the chosen tab's icon stands out from the glass on each side of it, as WCAG counts contrast,
and the worse side counts. A quarter of the icon's box must reach it, so a letter or a card's edge under the glass that
crosses the box cannot stand in for an icon that has gone.
"""
import os
import sys

import numpy as np
from PIL import Image

LEAST = 3.0
# In points, on a picture 402 points wide. The one number to measure again is X, the middle of the icon.
X, TOP, BOTTOM = 67.0, 806.0, 824.0
HALF, GAP, STRIP = 10.0, 2.0, 6.0
SHARE = 0.25


def light(shades):
    part = shades.astype(float) / 255
    part = np.where(part <= 0.04045, part / 12.92, ((part + 0.055) / 1.055) ** 2.4)
    return part @ np.array([0.2126, 0.7152, 0.0722])


def half_up(value):
    return int(np.floor(value + 0.5))


def ratio(picture, x=X):
    """The contrast that a quarter of the icon's box has or passes, against the middle shade of the glass on its worse side."""
    scale = picture.shape[1] / 402

    def box(left, right):
        return light(picture[half_up(TOP * scale):half_up(BOTTOM * scale), half_up(left * scale):half_up(right * scale)].reshape(-1, 3))

    icon = box(x - HALF, x + HALF)
    found = []
    for left in (x - HALF - GAP - STRIP, x + HALF + GAP):
        glass = np.sort(box(left, left + STRIP))
        glass = glass[len(glass) // 2]
        steps = np.sort((np.maximum(icon, glass) + 0.05) / (np.minimum(icon, glass) + 0.05))[::-1]
        found.append(steps[int(len(steps) * SHARE)])
    return min(found)


def read(path):
    return np.array(Image.open(path).convert('RGB'))


def icons(picture):
    """The icons of the bar from the left, each with its first and last column and its middle, in points."""
    scale = picture.shape[1] / 402
    rows = picture[half_up(804 * scale):half_up(826 * scale)].astype(float).mean(axis=2)
    inked = np.where((np.abs(rows - np.median(rows, axis=0, keepdims=True)) > 60).any(axis=0))[0]
    runs = []
    for column in inked:
        if runs and column - runs[-1][1] <= 9:
            runs[-1][1] = column
        else:
            runs.append([column, column])
    return [(first / scale, (last + 1) / scale) for first, last in runs]


# Sorted by eye, each different bar of S/cooked once: can the chosen tab be read? Left out are the pictures with no bar, with
# another tab chosen or from iOS 27 (its icons stand elsewhere), and one on the line itself: try/usual/dark-label-back, a blue
# icon on pale glass, 2.98.
BAD = """
try/end-usual/: light-end-switch-again
try/usual/: dark-live-back dark-primary-back dark-proxy-back dark-scheme-back light-now-large light-primary-large
    light-scheme-large
try4/dark/: dark-now-7-rest dark-now-9-restback dark-now-b-restagain
try4/light/: light-end-3-again2 light-now-1-large light-now-3-again3 light-now-4-later light-now-6-back
usual/: ax5-largest-3 ax5-largest-shapes-3 dark-night-1-0 xxxl-night-1-0 xxxl-night-2-0 xxxl-night-3-0 xxxl-night-3-1
"""
GOOD = """
try/end-usual/: dark-end-back dark-end-large dark-end-largeup dark-end-up light-end-back light-end-large light-end-largeup
    light-end-up
try/end-usual/full/dark/: dark-myschool-cooked-1 dark-myschool-cooked-1-xxxl dark-myschool-cooked-5
    dark-myschool-cooked-closed
try/end-usual/full/light/: light-myschool-cooked-1-ax5 light-myschool-cooked-1-xxxl light-myschool-cooked-3
    light-myschool-cooked-5 light-myschool-cooked-closed light-myschool-cooked-show
try/usual/: dark-label-large dark-label-largeup dark-label-up dark-live-up dark-primary-large dark-primary-largeup
    dark-primary-up light-counts-1 light-counts-1-xxxl light-counts-3 light-counts-3-xxxl light-counts-4 light-counts-4-xxxl
    light-counts-5 light-counts-5-xxxl light-label-back light-label-large light-label-largeup light-label-up
    light-primary-back light-primary-largeup light-primary-up
try3/usual/: dark-end-switch-again-later
try3/usual/full/light/: light-myschool-cooked-1 light-myschool-cooked-1-xxxl
try4/dark/: dark-clear-b-restagain dark-item-1-large dark-item-3-again2 dark-item-5-up dark-item-7-rest dark-item-8-restup
    dark-item-b-restagain dark-now-1-large dark-now-5-up dark-now-8-restup
try4/light/: light-item-1-large light-item-5-up light-item-7-rest light-item-8-restup light-now-3-again1 light-now-3-again2
    light-now-5-up light-now-7-rest light-now-9-restback
usual/: ax5-largest-0 ax5-largest-1 ax5-largest-2 ax5-largest-4 ax5-largest-5 ax5-largest-shapes-2 ax5-largest-shapes-4
    ax5-largest-shapes-5 dark-closed-1-0 dark-closed-1-1 dark-closed-1-2 dark-night-1-1 dark-night-1-2 dark-night-3-0
    dark-night-3-1 dark-night-5-0 dark-night-5-1 dark-night-5-2 light-closed-1-0 light-closed-1-1 light-closed-1-2
    light-night-1-0 light-night-1-2 light-night-2-1 light-night-2-2 light-night-3-0 light-night-3-1 light-night-4-0
    light-night-4-1 light-night-4-2 light-night-5-0 light-night-5-1 light-shapes-0 light-shapes-1 xxxl-closed-1-0
    xxxl-closed-1-1 xxxl-closed-1-2 xxxl-night-1-1 xxxl-night-1-2 xxxl-night-2-1 xxxl-night-2-2 xxxl-night-3-2 xxxl-night-4-0
    xxxl-night-4-1 xxxl-night-4-2 xxxl-night-5-0 xxxl-night-5-1 xxxl-night-5-2 xxxl-shapes-1 xxxl-shapes-2
"""


def named(block):
    """The names of a block: a folder ends with "/:" and holds for the names after it."""
    folder = ''
    for word in block.split():
        if word.endswith('/:'):
            folder = word[:-1]
        else:
            yield folder + word


def main(words):
    if words[:1] == ['--check'] and len(words) == 2:
        wrong = 0
        for kind, names in (('good', GOOD), ('bad', BAD)):
            seen = []
            for name in named(names):
                value = ratio(read(os.path.join(words[1], name + '.png')))
                right = (value >= LEAST) == (kind == 'good')
                wrong += not right
                seen.append(value)
                print(f'{value:6.2f}  {kind:4}  {name}  {"held" if right else "NOT HELD"}')
            print(f'{len(seen)} {kind}: {min(seen):.2f} to {max(seen):.2f}\n')
        print('all held' if not wrong else f'{wrong} NOT HELD')
        return 1 if wrong else 0
    if words[:1] == ['--find']:
        for path in words[1:]:
            print(os.path.basename(path), ', '.join(f'{a:.2f} to {b:.2f} (middle {(a + b) / 2:.2f})' for a, b in icons(read(path))))
        return 0
    x = X
    if words[:1] == ['--x']:
        x, words = float(words[1]), words[2:]
    if not words:
        print(__doc__)
        return 3
    values = [(ratio(read(path), x), path) for path in words]
    for value, path in sorted(values):
        print(f'{value:6.2f}  {path}  {"ok" if value >= LEAST else "WRONG"}')
    return 0 if all(value >= LEAST for value, _ in values) else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
