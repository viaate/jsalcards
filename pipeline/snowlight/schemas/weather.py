"""weather/now.json and weather/bus-hour.json: the weather beside the school, for the iPhone app.

One file for every phone: each holds a value for every school, in the order of
``live/closings.json`` (the directory's own), so no phone says which school it asks about. A file
made for another ``directory`` is not used.

The values are packed as base64 text, which can spell any short name by chance, so these two are
not :class:`~snowlight.schemas.base.PublishedModel` documents (its scan of every text would drop a
good file now and then) and are not in the registry: the site reads neither. They are as strict:
no extra key, no coercion, every length checked.
"""

import base64
import binascii
from datetime import timedelta
from itertools import pairwise
from typing import Annotated, ClassVar, Final, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from snowlight.output import dumps_json
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.scalars import LocalDate, SchemaVersion, UtcInstant

TEMP_OFFSET: Final = 100
"""A temperature's byte is its whole degrees Fahrenheit plus this."""
TEMP_NONE: Final = 255
"""The byte of a school with no temperature."""
MAX_BUS_DAYS: Final = 2


def _unpacked(text: str, name: str, size: int) -> bytes:
    try:
        found = base64.b64decode(text, validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError(f"{name} is not base64") from error
    if len(found) != size:
        raise ValueError(f"{name} holds {len(found)} bytes, not {size}")
    return found


class _WeatherModel(BaseModel):
    model_config: ClassVar[ConfigDict] = ConfigDict(extra="forbid", frozen=True, strict=True)


class WeatherNow(_WeatherModel):
    """The temperature outside, and where snow is seen falling."""

    schema_version: SchemaVersion
    generated_at: UtcInstant
    directory: DirectoryStamp
    at: UtcInstant
    """The temperature map's time."""
    temp: str
    """One byte a school: whole degrees Fahrenheit + 100, 255 for none."""
    snow_at: UtcInstant | None
    """The radar picture's time; null: snow was not read."""
    snow: str
    """One bit a school, lowest bit first: snow is seen falling. A bit not set says nothing: it
    never means that no snow falls. Empty when ``snow_at`` is null."""

    @model_validator(mode="after")
    def _lengths(self) -> Self:
        schools = self.directory.schools
        _unpacked(self.temp, "temp", schools)
        bits = _unpacked(self.snow, "snow", (schools + 7) // 8 if self.snow_at is not None else 0)
        if schools % 8 and bits and bits[-1] >> (schools % 8):
            raise ValueError("snow sets a bit past the last school")
        return self

    def to_json_bytes(self) -> bytes:
        """The file: compact, key-sorted UTF-8."""
        return dumps_json(self.model_dump(mode="json"))


class BusHourDay(_WeatherModel):
    """One day's temperature at 7 AM on each school's own clock."""

    day: LocalDate
    temp: str
    """As :attr:`WeatherNow.temp`."""


class BusHour(_WeatherModel):
    """The forecast temperature at 7 AM, for the days a chance is given for."""

    schema_version: SchemaVersion
    generated_at: UtcInstant
    directory: DirectoryStamp
    run_at: UtcInstant
    """When the forecast was issued."""
    days: Annotated[tuple[BusHourDay, ...], Field(min_length=1, max_length=MAX_BUS_DAYS)]

    @model_validator(mode="after")
    def _lengths(self) -> Self:
        for entry in self.days:
            _unpacked(entry.temp, "temp", self.directory.schools)
        for earlier, later in pairwise(self.days):
            if later.day - earlier.day < timedelta(days=1):
                raise ValueError("days must be in order, each once")
        return self

    def to_json_bytes(self) -> bytes:
        """The file: compact, key-sorted UTF-8."""
        return dumps_json(self.model_dump(mode="json"))
