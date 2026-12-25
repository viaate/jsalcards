"""Writes tests/fixtures/video/big-districts.json: every big district a "get ready" video could
tell on its own, by the name it would be given, for tests/district-names.test.ts.

Which ones and by what name is the chance posts' own code (snowlight/social/chance.py): at least
DISTRICT_MIN public schools, a name that may be said, and no more than DISTRICT_NAME_WORDS words.
Of each state with one whose name is too long for a caption it also holds every district's name as
the directory writes it, so the test can tell a short form that is another district's name.

Names only: it reads the published school directory (snowlightmap.com/data/files.json names the two
files) and no closing and no chance. Run it again when the directory is a new one:

    uv run --project ../pipeline python scripts/big-districts.py --files DIR

with meta.json and points.bin in DIR.
"""

import argparse
import json
from collections import Counter
from pathlib import Path

from snowlight.directory.points import NO_DISTRICT
from snowlight.social.chance import DISTRICT_MIN, ChanceStory, District
from snowlight.social.picture import STATES
from snowlight.social.render import directory_of
from snowlight.social.storm import (
    DISTRICT_NAME_WORDS,
    anchors,
    cities_of,
    clear_name,
    district_name,
    district_state,
    nameable,
    raw_name,
    short_names,
    state_shapes,
    words,
)

WEB = Path(__file__).resolve().parents[1]
OUT = WEB / "tests" / "fixtures" / "video" / "big-districts.json"
CAPTION = 34
"""phrases.ts LONGEST; the caption is "for <name>,"."""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--files", type=Path, required=True)
    folder = parser.parse_args().files
    directory = directory_of(
        (folder / "meta.json").read_bytes(), (folder / "points.bin").read_bytes()
    )
    cities = anchors(cities_of(WEB.parent), state_shapes(WEB.parent))
    size = Counter(
        int(owner) for owner in directory.points.district.tolist() if owner != NO_DISTRICT
    )
    big: dict[str, dict[str, str]] = {}
    long: set[str] = set()
    for owner in sorted(nameable(directory)):
        code = district_state(directory, owner)
        whole = district_name(raw_name(directory, owner), code)
        if size[owner] < DISTRICT_MIN or words(whole) > DISTRICT_NAME_WORDS:
            continue
        name = clear_name(short_names(directory, [owner], cities)[owner])
        # A chance is of no matter here: the story only puts the name into the post's words.
        told = District(name=name, chance=1, schools=size[owner])
        place = ChanceStory.model_construct(kind="d", state=STATES[code], named=(told,)).place
        big.setdefault(STATES[code], {})[place] = directory.district_names[owner]
        if len(f"for {place.removesuffix(f', {STATES[code]}')},") > CAPTION:
            long.add(STATES[code])
    every: dict[str, list[str]] = {state: [] for state in sorted(long)}
    for index, name in enumerate(directory.district_names):
        state = STATES.get(district_state(directory, index), "")
        if state in every:
            every[state].append(name)
    made = {"directory": directory.stamp(), "big": dict(sorted(big.items())), "every": every}
    OUT.write_text(json.dumps(made, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
