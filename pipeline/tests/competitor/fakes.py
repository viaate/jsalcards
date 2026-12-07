"""Made-up stand-ins for the competitor's tests: a blend reader that hands back values."""

from collections.abc import Mapping, Sequence
from datetime import datetime, timedelta

import numpy as np

from snowlight.competitor.blend import Field

HOUR = timedelta(hours=1)


class FakeReader:
    """A reader that hands back made-up values for every (cycle, hour) asked."""

    def __init__(self, points: int) -> None:
        self.points = points
        self.asked: dict[tuple[datetime, int], list[Field]] = {}

    def read(
        self, wanted: Mapping[tuple[datetime, int], Sequence[Field]]
    ) -> dict[tuple[datetime, int], dict[Field, np.ndarray | None]]:
        self.asked = {key: list(value) for key, value in wanted.items()}
        found: dict[tuple[datetime, int], dict[Field, np.ndarray | None]] = {}
        for (cycle, hour), fields in wanted.items():
            valid = cycle + hour * HOUR
            values: dict[Field, np.ndarray | None] = {}
            for field in fields:
                if field is Field.TEMP:
                    values[field] = np.full(self.points, float(valid.hour))
                elif field is Field.POP:
                    values[field] = np.full(self.points, 90.0 if 4 <= valid.hour <= 10 else 0.0)
                elif field is Field.SNOW_TYPE:
                    values[field] = np.full(self.points, 100.0)
                elif field is Field.SNOW:
                    values[field] = np.full(self.points, 0.5 if 4 <= valid.hour <= 10 else 0.0)
                elif field is Field.ICE:
                    values[field] = None
                else:
                    values[field] = np.zeros(self.points)
            found[(cycle, hour)] = values
        return found
