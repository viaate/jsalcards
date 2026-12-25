"""A row whose NAME gives one part of its district lights none of its schools (SYNTHETIC)."""

from collections.abc import Sequence
from dataclasses import replace

import pytest

from live.world import World, accepted, at, directory, district_schools, lit, row
from snowlight.live.ledger import SeenRow
from snowlight.live.parts import NamePart, grades_of, name_part
from snowlight.live.resolve import LiveDirectory, f5_reader

UNIFIED = "SYNTHETIC Foxmere Area School District"
ELEMENTARY = "SYNTHETIC Oakby School District 5"
HIGH = "SYNTHETIC Oakby Union District"
DAY = "2026-11-17"

ALL_GRADES = ((0, 5), (6, 8), (9, 12))
PROGRAM = [
    "{} 4K",
    "{} - 4K",
    "{} (4K)",
    "{}, 4-K",
    "4K - {}",
    "4K {}",
    "4 K {}",
    "{} 3K/4K",
    "{} (4K Program)",
    "{} (Preschool)",
    "{} (Pre\u2011K)",
    "{} (PK)",
    "{} (AM/PM Pre-School)",
    "{} (Early Childhood)",
    "{} - Early Learning",
    "{} (Early Learning Center)",
]
GRADES = [
    "{} (High School)",
    "{} (HS)",
    "{} (Middle Schools)",
    "{} (Elem.)",
    "{} (Elementary & Middle)",
    "{} (Jr/Sr High)",
    "{} (Kindergarten)",
    "{} (K-5)",
    "{} (K\u20138)",
    "{} (PreK-5)",
    "{} K-8",
    "K-6 {}",
    "{} 9-12",
    "{} (Gr. 9-12)",
    "{} (PreK & High School)",  # the two, not all between them
    "{} (PreK, High School)",
    "{} (PreK-Middle School)",
]
WHOLE = [
    "{}",
    "{} (K-12)",
    "{} (PK-12)",
    "{} (4K-12)",
    "{} PreK-12",
    "{} (PreK-High School)",
    "{} (Preschool - High School)",
    "{} (Pre-K\u2013High School)",
    "{} (PK-HS)",
    "{} - PreK-High School",
    "{} - Closed",
    "{} (Foxmere)",
    "{} (MS)",  # Mississippi
    "{} 02-3",  # a South Dakota district's number
    "{} (1-5)",  # January 5
    "{} No. 4",
]


@pytest.mark.parametrize("form", PROGRAM)
def test_a_name_that_says_the_preschool(form: str) -> None:
    assert name_part(form.format("Foxmere SD"), UNIFIED, ALL_GRADES) is NamePart.PROGRAM


@pytest.mark.parametrize("form", GRADES)
def test_a_name_that_says_some_grades(form: str) -> None:
    assert name_part(form.format("Foxmere SD"), UNIFIED, ALL_GRADES) is NamePart.GRADES


@pytest.mark.parametrize("form", WHOLE)
def test_a_name_that_says_the_whole_district(form: str) -> None:
    assert name_part(form.format("Foxmere SD"), UNIFIED, ALL_GRADES) is None


@pytest.mark.parametrize(
    ("name", "record", "schools"),
    [
        ("Oakby SD 5 (K-8)", ELEMENTARY, ((0, 5), (6, 8))),
        ("Oakby SD 5 K-8", ELEMENTARY, ((0, 5), (6, 8), None)),
        ("Oakby SD 5 (Elementary)", ELEMENTARY, ((0, 5), (6, 8))),
        ("Oakby (High School)", HIGH, ((9, 12),)),
        ("Oakby (9-12)", HIGH, ((9, 12), (11, 12))),
        # Words the district's own name holds say nothing of a part.
        ("Oakby (Elementary)", "SYNTHETIC Oakby Elementary District", ALL_GRADES),
        ("Oakby Early Learning Center", "SYNTHETIC Oakby Early Learning Center", ALL_GRADES),
        ("Deerby 5-8", "SYNTHETIC Deerby Area 05-8", ALL_GRADES),
        # Nor do these words anywhere but apart from its name.
        ("Oakby Elementary School District", UNIFIED, ALL_GRADES),
        ("Oakby High School District 4", UNIFIED, ALL_GRADES),
        ("Oakby-McKinby Pk", UNIFIED, ALL_GRADES),
    ],
)
def test_a_part_that_is_all_the_district_has_is_the_district(
    name: str, record: str, schools: Sequence[tuple[int, int] | None]
) -> None:
    assert name_part(name, record, schools) is None


def test_grades_from_the_directory_s_codes() -> None:
    assert grades_of("PK", "05") == (0, 5)
    assert grades_of("09", "13") == (9, 12)
    assert grades_of(None, "08") == (8, 8)
    assert grades_of("UG", None) is None


GRADES_RUN = (("KG", "05"), ("06", "08"), ("09", "12"))
SCHOOLS = tuple(
    replace(made, record=replace(made.record, grade_low=low, grade_high=high))
    for made, (low, high) in zip(district_schools("2000009", 3, 20), GRADES_RUN, strict=True)
)


def _publish(rows: Sequence[SeenRow], made: LiveDirectory) -> dict[tuple[int, str], str]:
    world = World(reader=f5_reader(), dir=made)
    for name in {entry.name for entry in rows}:
        ids = tuple(school.record.id for school in SCHOOLS if school.record.id in made.schools)
        world.matcher.table[name] = replace(accepted(via=ids), best_name=UNIFIED)
    world.read(at("2026-11-17 02:00"), [])
    world.read(at("2026-11-17 11:00"), [])
    world.read(at("2026-11-17 11:05"), rows)
    return lit(world.publish(at("2026-11-17 11:06")))


def test_a_row_for_one_part_of_a_district_lights_none_of_its_schools() -> None:
    made = directory(SCHOOLS)
    closed = {(20, DAY): "CLOSED", (21, DAY): "CLOSED", (22, DAY): "CLOSED"}
    assert _publish([row(UNIFIED, "Closed")], made) == closed
    assert _publish([row(f"{UNIFIED} (K-12)", "Closed")], made) == closed
    for part in ("4K", "(High School)", "(Preschool)", "(K-5)", "- Early Learning"):
        assert _publish([row(f"{UNIFIED} {part}", "Closed")], made) == {}, part


def test_the_preschool_s_row_leaves_the_district_s_own_standing() -> None:
    """The pre-K program keeps its own hours; a level's row stands against the district's."""
    made = directory(SCHOOLS)
    delayed = {(20, DAY): "DELAYED", (21, DAY): "DELAYED", (22, DAY): "DELAYED"}
    late = row(UNIFIED, "2 Hour Delay")
    assert _publish([late, row(f"{UNIFIED} 4K", "Closed")], made) == delayed
    assert _publish([late, row(f"{UNIFIED} 4K", "Closed, no 4K")], made) == delayed
    assert _publish([late, row(f"{UNIFIED} (High School)", "Closed")], made) == {}


def test_an_elementary_district_s_k_8_row_lights_it() -> None:
    made = directory(SCHOOLS[:2])
    assert _publish([row(f"{UNIFIED} (K-8)", "Closed")], made) == {
        (20, DAY): "CLOSED",
        (21, DAY): "CLOSED",
    }
