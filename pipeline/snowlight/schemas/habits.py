"""predictions/habits/<k>.json: how easily each district closes beside the districts around it.

A school's page reads the one file its district is in (or its own, for a private school): ``k``
from 0 to 126, by the rule of the chance parts (``predictions/parts/<k>.json``). All 127 files are
there, the empty ones too, so a page never asks for one that is missing. ``predictions/latest.json``
names them by their ``habits`` stamp; with no stamp there are none and the page says nothing.

A row is there only where the pipeline is sure enough (docs/predict.md, "How easily a school
closes"); no row, no word on the page. The page holds no limit and works out no tier.
"""

from itertools import pairwise
from typing import Annotated, Final, Literal, Self

from pydantic import BeforeValidator, Field, model_validator

from snowlight.schemas.base import EXACT_INT, CompactModel, exact_int
from snowlight.schemas.predictions import PARTS
from snowlight.schemas.scalars import LocalDate, SchemaVersion

SEALED_FIPS: Final = frozenset({"54", "35"})
"""West Virginia and New Mexico, by the first two digits of a district's id: no row, ever, until
the lead lifts it."""
MIN_STORMS: Final = 6
MIDDLE: Final = 3
_DISTRICT_ID: Final = 7

type HabitStamp = Annotated[str, Field(pattern=r"^[0-9a-f]{12}$")]
type HabitDays = Annotated[int, Field(ge=0, le=9999)]

type DistrictHabit = tuple[
    Annotated[str, Field(pattern=r"^[0-9]{7}$", title="id")],
    Annotated[int, Field(ge=1, le=5, title="tier")],
    Annotated[HabitDays, Field(title="days")],
    Annotated[HabitDays, Field(title="none")],
    Annotated[HabitDays, Field(title="home")],
    Annotated[HabitDays, Field(title="near")],
    Annotated[HabitDays, Field(title="storms")],
    Annotated[HabitDays, Field(title="winters")],
    Annotated[int, Field(ge=0, le=1, title="all")],
]
"""[district id, tier (1 closes least easily, 3 like the rest, 5 most easily), storm days compared,
of them days with no school, days taught at home among those, days the districts nearby had no
school on those same days (rounded), storms, winters, 1 when judged from all its schools (a charter
district; 0: its charter schools are left out)]."""

type SchoolHabit = tuple[
    Annotated[str, Field(pattern=r"^[0-9A-Z]{8}$", title="id")],
    Annotated[int, Field(ge=1, le=5, title="tier")],
    Annotated[HabitDays, Field(title="days")],
    Annotated[HabitDays, Field(title="none")],
    Annotated[HabitDays, Field(title="home")],
    Annotated[HabitDays, Field(title="near")],
    Annotated[HabitDays, Field(title="storms")],
    Annotated[HabitDays, Field(title="winters")],
    Annotated[int, Field(ge=0, le=1, title="all")],
]
"""The same of a private school with days of its own, by its own id."""


def borne_out(tier: int, days: int, none: int, near: int) -> bool:
    """Whether a tier is carried by the counts its own sentence shows: 1 and 5 by 2 days or more,
    2 and 4 by one, and 3 by no more than the rule's small step (a day, or 15% of the days) and
    what rounding ``near`` can add. The rule never finds a tier these refuse; one the page said
    before can be."""
    more = none - near
    if tier == MIDDLE:
        return abs(more) < max(1.0, 0.15 * days) + 0.5
    least = 2 if tier in {1, 5} else 1
    return (more if tier > MIDDLE else -more) >= least


def _check_row(row: DistrictHabit | SchoolHabit) -> None:
    """One row's counts add up and bear its tier out."""
    _id, tier, days, none, home, near, storms, winters, whole = row
    if not (home <= none <= days and near <= days and storms <= days):
        raise ValueError("habits: a row that does not add up")
    if storms < MIN_STORMS or winters < 1:
        raise ValueError("habits: a row that rests on too little")
    if not borne_out(tier, days, none, near):
        raise ValueError("habits: a tier its own counts do not bear out")
    if whole and tier < MIDDLE:
        raise ValueError("habits: no charter district is called strict")


class HabitFile(CompactModel):
    """predictions/habits/<k>.json (see the module docstring)."""

    schema_version: SchemaVersion
    part: Annotated[int, Field(ge=0, lt=PARTS, description="Which file this is.")]
    parts: Annotated[Literal[127], BeforeValidator(exact_int), EXACT_INT]
    stamp: HabitStamp
    rule: Annotated[int, Field(ge=1, description="The version of the rule the tiers are by.")]
    made_on: LocalDate
    districts: tuple[DistrictHabit, ...]
    schools: tuple[SchoolHabit, ...]

    @model_validator(mode="after")
    def _check(self) -> Self:
        for rows in (self.districts, self.schools):
            if any(b[0] <= a[0] for a, b in pairwise(rows)):
                raise ValueError("habits: rows are sorted and unique")
            for row in rows:
                base = 10 if len(row[0]) == _DISTRICT_ID else 36
                if int(row[0], base) % PARTS != self.part:
                    raise ValueError("habits: a row of another part")
                _check_row(row)
        if any(row[0][:2] in SEALED_FIPS for row in self.districts):
            raise ValueError("habits: no row of a sealed state")
        return self
