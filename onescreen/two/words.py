#!/usr/bin/env python3
"""The tour's word files for one screen (PLAN.md step 5 and section 6, B).

    python3 -I words.py <repository>            says what it would change, and changes nothing
    python3 -I words.py <repository> --write    changes it
    then, in the repository: node ios/tools/sync-fixtures.mjs   (the core tests' copies)

What it does, in ios/tools/tour-words/:
  1. drops the word files of the four pictures that go;
  2. takes line 2 out where line 1 is "My School" and line 2 is exactly "Map": the bar has three tabs. A "Map" further
     down is the card of the schools nearby, and stays;
  3. puts the row's words before the map's label, which stays the last line: name, gray line, big word, one to a line,
     nothing for one the row does not have. The row is written whether the picture shows it or not (a list or a card may
     lie over it), as My School's file holds its Why page;
  4. puts the row's words after the page's in the two pictures of a map moved behind My School, which have no label;
  5. says "the names in the bar" in the notes that counted four.

It stops, with nothing changed, at a file it has no rule for: one with the map's label whose row is not in ROWS below, or
one that starts like a screen and has another second line. Run twice, the second run finds nothing to do."""

import os
import sys

LABEL = "Map of weather school closings"
TABS = ["My School", "Map", "Call it", "Settings"]

# The four pictures that go (PLAN section 4, "Tour pictures").
GONE = {
    "light-map-saved-open.txt": "the open Duo has no list",
    "light-myschool.txt": "the same screen as light-map",
    "dark-myschool.txt": "the same screen as dark-map",
    "dark-map-from-myschool.txt": "one map over two tabs: there is one tab now",
}

# The rows, by what the launch puts on the map. Worked out from the fixtures by the table of PLAN 2.4 and held to
# SnowlightCore's own models by two/RowWordsTests.swift.
NOBODY = ["Pick your school"]
CLOSED = ["Synthetic Middle School B", "Tuesday, January 12", "Closed"]
# The storm's school is of a directory of 430 schools and the quiet file of one of 1, so the day can't be said of it: its town.
# A launch that gives it the quiet file's directory has "No closing or delay on file" here instead.
QUIET = ["Synthetic Middle School B", "Sampleton, MI"]
POSTED = ["Synthetic Middle School B", "Posted 5:42\u00a0AM", "Closed"]

ROWS = {
    "dark-map-national-quiet.txt": (NOBODY, "no lights, no school"),
    "dark-map-state.txt": (NOBODY, "no lights, no school"),
    "ui/dark-map-national-quiet.txt": (NOBODY, "no lights, no school"),
    "light-map-moved.txt": (NOBODY, "-tour.lights country"),
    "light-map-open.txt": (NOBODY, "-tour.lights country"),
    "dark-map-unreached-open.txt": (NOBODY, "-tour.lights unreached"),
    "light-map-card.txt": (CLOSED, "-tour.lights storm"),
    "duo/light-map-saved.txt": (CLOSED, "-tour.lights storm"),
}
for look in ("light", "dark"):
    ROWS[look + "-map.txt"] = (NOBODY, "-tour.lights country")
    for why in ("offline", "updated", "unreached"):
        ROWS[f"{look}-map-{why}.txt"] = (NOBODY, "-tour.lights " + why)
    for what in ("lights", "saved", "now-saved"):
        ROWS[f"{look}-map-{what}.txt"] = (CLOSED, "-tour.lights storm")
    ROWS[look + "-map-chance.txt"] = (CLOSED, "-tour.lights chance: the page still tells today")
    ROWS[look + "-map-quiet.txt"] = (QUIET, "-tour.lights quiet")

# Written after the page's words: these two have no map label (Tour.swift, finishMap, the town's page).
MOVED = {
    "light-myschool-moved.txt": (POSTED, "-tour.fixture tour-closed-next, moved"),
    "dark-myschool-away.txt": (POSTED, "-tour.fixture tour-closed-next, moved"),
}

NOTES = (("The four names in the bar", "The names in the bar"), ("the four names in the bar", "the names in the bar"))


def read(root):
    files = {}
    for folder in ("", "duo", "ui", "system"):
        for name in sorted(os.listdir(os.path.join(root, folder))):
            path = os.path.join(root, folder, name)
            if os.path.isfile(path) and name.endswith(".txt"):
                with open(path, encoding="utf-8", newline="") as file:
                    files[os.path.join(folder, name)] = file.read()
    return files


def work(files):
    """Every file as it is to be (None: dropped), what was done to each, and the faults that stop it all."""
    new, done, faults = {}, {"gone": [], "tab": [], "row": [], "moved": [], "notes": []}, []
    for name, text in files.items():
        if name.startswith("system/"):
            said = text
            for old, now in NOTES:
                said = said.replace(old, now)
            if said != text:
                new[name] = said
                done["notes"].append(name)
            continue
        if name in GONE:
            new[name] = None
            done["gone"].append(name)
            continue
        if not text.endswith("\n") or "\r" in text:
            faults.append(f"{name}: does not end with a line feed, or has a carriage return")
            continue
        lines = text[:-1].split("\n")
        if lines[0] == TABS[0]:
            if lines[1:4] == TABS[1:]:
                del lines[1]
                done["tab"].append(name)
            elif lines[1:3] != TABS[2:]:
                faults.append(f"{name}: starts with {lines[:4]}, neither the four tabs nor the three")
        elif lines[:2].count("Map"):
            faults.append(f"{name}: has a Map at its start that is no tab")
        if (LABEL in lines) != (name in ROWS):
            faults.append(f"{name}: " + ("has the map's label, and ROWS has no row for it" if LABEL in lines else "is in ROWS and has no map label"))
        elif name in ROWS:
            row = ROWS[name][0]
            if lines.count(LABEL) != 1 or lines[-1] != LABEL:
                faults.append(f"{name}: the map's label is not its last line, once")
            elif lines[-1 - len(row):-1] != row:
                lines[-1:-1] = ["\t".join(row)] if name.startswith("ui/") else row
                done["row"].append(name)
        elif name in MOVED:
            row = MOVED[name][0]
            if lines[-len(row):] != row:
                lines += row
                done["moved"].append(name)
        said = "\n".join(lines) + "\n"
        if said != text:
            new[name] = said
    for name in list(ROWS) + list(MOVED):
        if name not in files:
            faults.append(f"{name}: is not here")
    return new, done, faults


def places(names):
    count = {"top": 0, "duo": 0, "ui": 0}
    for name in names:
        count[name.split("/")[0] if "/" in name else "top"] += 1
    return f"{count['top']} at the top, {count['duo']} of the Duo, {count['ui']} grouping files"


def main():
    if len(sys.argv) < 2 or sys.argv[2:] not in ([], ["--write"]):
        sys.exit(__doc__)
    root = os.path.join(sys.argv[1], "ios", "tools", "tour-words")
    files = read(root)
    new, done, faults = work(files)
    if faults:
        print("\n".join(["Nothing changed. No rule for:"] + faults))
        return 1
    screens = [name for name in files if not name.startswith("system/")]
    barred = [name for name in screens if files[name].startswith("My School\n")]
    others = [name for name in screens if name not in barred]
    print(f"{len(screens)} word files: {len(barred)} start with the bar, {len(others)} have none ({places(others)})")

    print(f"\n1. DROPPED, {len(done['gone'])}")
    for name in done["gone"]:
        print(f"   {name}: {GONE[name]}")

    before = [name for name in barred if files[name].split("\n")[1] == "Map"]
    print(f"\n2. LINE 2, \"Map\", OUT: {len(done['tab'])} files ({places(done['tab'])})")
    print(f"   Right, because {len(before)} files have it ({places(before)}) and {len(done['gone'])} of them are dropped whole.")
    kept = [name for name in done["tab"] if "Map" in new[name].split("\n")]
    print(f"   {len(kept)} of them keep a \"Map\", the last word of the card of the schools nearby:")
    for name in kept:
        lines = new[name].split("\n")
        at = lines.index("Map")
        sure = lines.count("Map") == 1 and lines[at - 1].startswith("within ")
        print(f"     {name}, line {at + 1}, after \"{lines[at - 1]}\"" + ("" if sure else "   LOOK AT THIS ONE"))
    print("   The other lines of every file are as they were:")
    for name in done["tab"]:
        print(f"     {name}")

    label = [name for name in screens if LABEL in files[name].split("\n")]
    gone = [name for name in done["gone"] if name in label]
    print(f"\n3. THE ROW BEFORE THE MAP'S LABEL: {len(done['row'])} files")
    print(f"   Right, because {len(label)} files have the label and {len(gone)} of them are dropped ({', '.join(gone)}).")
    for name in done["row"]:
        print(f"     {name}: {' | '.join(ROWS[name][0])}   ({ROWS[name][1]})")

    print(f"\n4. THE ROW AFTER THE PAGE: {len(done['moved'])} files, the two whose map a finger has moved")
    for name in done["moved"]:
        print(f"     {name}: {' | '.join(MOVED[name][0])}   ({MOVED[name][1]})")

    print(f"\n5. NOTES THAT COUNTED FOUR TABS: {len(done['notes'])}")
    for name in done["notes"]:
        print(f"     {name}")

    out = len(done["tab"])
    into = sum(1 if name.startswith("ui/") else len((ROWS.get(name) or MOVED[name])[0]) for name in done["row"] + done["moved"])
    lines = sum(files[name].count("\n") for name in done["gone"])
    print(f"\nIn all: {len(new)} files; {out} lines out, {into} in, {lines} with the dropped files; notes: {len(done['notes'])} lines changed.")
    if sys.argv[2:] == ["--write"]:
        for name, text in new.items():
            path = os.path.join(root, name)
            if text is None:
                os.remove(path)
            else:
                with open(path, "w", encoding="utf-8", newline="") as file:
                    file.write(text)
        print("Written. Now take dark-myschool.txt and light-myschool.txt out of TOUR_WORDS and run: node ios/tools/sync-fixtures.mjs")
    else:
        print("Nothing written: add --write.")
    return 0


sys.exit(main())
