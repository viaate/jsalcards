"""The blend reader for the competitor's fields: the ``.idx`` pick, the decode, the cycle plan,
the window's valid times and the hourly assembly. Every file here is synthetic."""

from collections.abc import Mapping, Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any

import numpy as np
import pytest

from competitor.fakes import FakeReader
from competitor.grib_fake import message
from snowlight.competitor import blend, mapping
from snowlight.competitor.blend import Field
from snowlight.predict import nbm

CYCLE = datetime(2026, 1, 26, 1, tzinfo=UTC)
HOUR = timedelta(hours=1)


def _idx(lines: Sequence[str], cycle: datetime = CYCLE) -> bytes:
    stamp = f"d={cycle:%Y%m%d%H}"
    rows = [f"{k + 1}:{k * 100}:{stamp}:{text}" for k, text in enumerate(lines)]
    return ("\n".join(rows) + "\n").encode()


def test_each_field_s_line_is_found_with_or_without_the_probability_suffix() -> None:
    hour = 6
    lines = [
        "APCP:surface:5-6 hour acc fcst:prob >0.254:prob fcst 255/255",
        "APCP:surface:0-6 hour acc fcst:prob >0.254:prob fcst 255/255",
        "PTYPE:surface:6 hour fcst:prob >=5 <7",
        "ASNOW:surface:5-6 hour acc fcst:",
        "ASNOW:surface:5-6 hour acc@(fcst,dt=1 hour),missing=0:10% level",
        "TMP:2 m above ground:6 hour fcst:",
    ]
    idx = _idx(lines)
    assert blend.locate(idx, Field.POP, hour) == (0, 100)
    assert blend.locate(idx, Field.SNOW_TYPE, hour) == (200, 100)
    assert blend.locate(idx, Field.SNOW, hour) == (300, 100)
    assert blend.locate(idx, Field.TEMP, hour, size=900) == (500, 400)
    assert blend.locate(idx, Field.ICE, hour) is None


def test_a_doubled_line_or_a_bad_offset_does_not_read() -> None:
    doubled = _idx(["TMP:2 m above ground:3 hour fcst:", "TMP:2 m above ground:3 hour fcst:"])
    with pytest.raises(blend.BlendError, match="2 lines"):
        blend.locate(doubled, Field.TEMP, 3)
    last = _idx(["APCP:surface:2-3 hour acc fcst:", "TMP:2 m above ground:3 hour fcst:"])
    assert blend.locate(last, Field.TEMP, 3) == (100, None)
    with pytest.raises(blend.BlendError, match="no length"):
        blend.locate(last, Field.TEMP, 3, size=100)
    bad = b"1:x:d=2026012601:TMP:2 m above ground:3 hour fcst:\n"
    with pytest.raises(blend.BlendError, match="offset"):
        blend.locate(bad, Field.TEMP, 3)


def test_decode_flips_odd_rows_and_checks_the_grid() -> None:
    true = np.zeros((nbm.NY, nbm.NX))
    true[1, 0] = 0.05
    grid = blend.decode(message(CYCLE, 4, true.reshape(-1)))
    assert grid[1, 0] == pytest.approx(0.05, abs=1e-5)
    assert grid[1, nbm.NX - 1] == pytest.approx(0.0, abs=1e-5)
    with pytest.raises(blend.BlendError, match="not one GRIB"):
        blend.decode(b"GRIB....")
    with pytest.raises(blend.BlendError, match="Nx"):
        blend.decode(message(CYCLE, 4, 0.0, grid={"Nx": nbm.NX - 1}))


def test_units() -> None:
    one = np.array([1.0])
    assert blend.in_units(Field.SNOW, np.array([0.0254])) == pytest.approx([1.0])
    assert blend.in_units(Field.ICE, np.array([25.4])) == pytest.approx([1.0])
    assert blend.in_units(Field.PRECIP, np.array([12.7])) == pytest.approx([0.5])
    assert blend.in_units(Field.TEMP, np.array([273.15])) == pytest.approx([32.0])
    assert blend.in_units(Field.POP, one) is one
    assert blend.megabytes(12_345_678) == 12.3


def test_the_window_is_noon_to_noon_local_and_follows_daylight_time() -> None:
    winter = blend.window_valid(date(2026, 1, 26), "America/Chicago")
    assert len(winter) == mapping.WINDOW_HOURS
    assert winter[0] == datetime(2026, 1, 25, 19, tzinfo=UTC)  # 1 PM CST
    assert winter[-1] == datetime(2026, 1, 26, 18, tzinfo=UTC)  # noon CST
    fall = blend.window_valid(date(2026, 10, 28), "America/New_York")
    assert fall[0] == datetime(2026, 10, 27, 17, tzinfo=UTC)  # 1 PM EDT
    assert blend.bus_valid(date(2026, 1, 26), "America/Los_Angeles") == datetime(
        2026, 1, 26, 15, tzinfo=UTC
    )


def test_the_plan_takes_the_newest_cycle_and_older_cycles_for_hours_gone() -> None:
    issued = datetime(2026, 1, 26, 3, tzinfo=UTC)
    valid = [datetime(2026, 1, 25, 18, tzinfo=UTC) + k * HOUR for k in range(27)]
    found = blend.plan(issued, valid)
    assert found.newest == CYCLE
    assert found.hours[datetime(2026, 1, 26, 2, tzinfo=UTC)] == (CYCLE, 1)
    assert found.hours[datetime(2026, 1, 26, 20, tzinfo=UTC)] == (CYCLE, 19)
    # 01Z itself and earlier come from the 13Z cycle the day before.
    older = CYCLE - 12 * HOUR
    assert found.hours[CYCLE] == (older, 12)
    assert found.hours[datetime(2026, 1, 25, 18, tzinfo=UTC)] == (older, 5)
    assert found.reads()[older] == list(range(5, 13))
    named = blend.plan(issued, [CYCLE + HOUR], newest=CYCLE - HOUR)
    assert named.hours[CYCLE + HOUR] == (CYCLE - HOUR, 2)
    with pytest.raises(blend.BlendError, match="past f036"):
        blend.plan(issued, [CYCLE + 40 * HOUR])


def test_the_frozen_share_and_the_ice_stand_in() -> None:
    assert blend.frozen_share(None, None, None) is None
    share = blend.frozen_share(np.array([70.0, np.nan]), np.array([40.0, 5.0]), None)
    assert share is not None
    assert share.tolist() == [100.0, 5.0]
    ice = {Field.ICE: np.array([0.1])}
    assert blend.ice_of(ice) is ice[Field.ICE]
    stand_in = blend.ice_of({Field.PRECIP: np.array([0.2]), Field.FREEZING_TYPE: np.array([50.0])})
    assert stand_in is not None
    assert stand_in.tolist() == pytest.approx([0.1])
    assert blend.ice_of({Field.PRECIP: np.array([0.2])}) is None


class _Bucket:
    """Core files of one cycle hour: an ``.idx`` and its messages, served by range."""

    def __init__(self, cycle: datetime, hour: int, fields: Mapping[Field, float]) -> None:
        stamp = f"d={cycle:%Y%m%d%H}"
        body = b""
        lines: list[str] = []
        for k, (field, value) in enumerate(fields.items()):
            raw = message(cycle, hour, value)
            lines.append(f"{k + 1}:{len(body)}:{stamp}:{blend.idx_line(field, hour)}")
            body += raw
        self.url = blend.core_url(cycle)(hour)
        self.idx = ("\n".join(lines) + "\n").encode()
        self.body = body
        self.asked: list[str] = []

    def get(self, url: str) -> bytes:
        self.asked.append(url)
        assert url == self.url + ".idx"
        return self.idx

    def get_range(self, url: str, offset: int, length: int | None) -> bytes:
        self.asked.append(f"{url}[{offset}]")
        assert url == self.url
        return self.body[offset:] if length is None else self.body[offset : offset + length]


def test_the_reader_samples_each_field_and_skips_the_stand_in_when_ice_is_there() -> None:
    lat, lon = np.array([40.0, 44.5]), np.array([-90.0, -73.2])
    bucket = _Bucket(
        CYCLE, 3, {Field.POP: 80.0, Field.ICE: 2.54, Field.PRECIP: 5.0, Field.TEMP: 268.15}
    )
    reader = blend.Reader(bucket.get, bucket.get_range, nbm.cells(lat, lon), workers=2)
    found = reader.read({(CYCLE, 3): [Field.POP, Field.ICE, Field.PRECIP, Field.TEMP, Field.SNOW]})
    values = found[(CYCLE, 3)]
    assert values[Field.POP] == pytest.approx([80.0, 80.0], abs=1e-3)
    assert values[Field.ICE] == pytest.approx([0.1, 0.1], abs=1e-4)
    assert values[Field.TEMP] == pytest.approx([23.0, 23.0], abs=1e-3)
    assert values[Field.SNOW] is None
    assert Field.PRECIP not in values
    assert reader.requests == 4
    assert reader.bytes_read > 0


def test_the_forecast_assembles_each_point_s_own_window_and_7_am() -> None:
    fake = FakeReader(2)
    zones = ("America/New_York", "America/Los_Angeles")
    day = date(2026, 1, 26)
    hourly, plan_of = blend.forecast(fake, day, zones, datetime(2026, 1, 26, 3, tzinfo=UTC))  # type: ignore[arg-type]
    assert plan_of.newest == CYCLE
    assert hourly.pop.shape == (2, mapping.WINDOW_HOURS)
    # 7 AM is 12Z in New York and 15Z in Los Angeles.
    assert hourly.temp7.tolist() == [12.0, 15.0]
    # The storm is 04Z to 10Z (valid times): in New York the hours from 10 PM to 5 AM.
    found = mapping.inputs_of(hourly)
    assert (found.s[0], found.f[0]) == (-2.0, 5.0)
    assert (found.s[1], found.f[1]) == (-5.0, 2.0)
    assert found.snow.tolist() == pytest.approx([3.5, 3.5])
    # The temperature is read only where a 7 AM falls, from the newest cycle.
    temps = [key for key, fields in fake.asked.items() if Field.TEMP in fields]
    assert sorted(hour for _cycle, hour in temps) == [11, 14]
    window = blend.window_of(day, zones)
    assert window.valid.shape == (2, mapping.WINDOW_HOURS)


def test_a_read_of_some_fields_asks_only_for_them_and_gives_the_same_snow_ice_and_7_am() -> None:
    zones = ("America/New_York", "America/Los_Angeles")
    day, issued = date(2026, 1, 26), datetime(2026, 1, 26, 3, tzinfo=UTC)
    every, _ = blend.forecast(FakeReader(2), day, zones, issued)  # type: ignore[arg-type]
    fake = FakeReader(2)
    some = (Field.FREEZING_TYPE, Field.SNOW, Field.ICE, Field.PRECIP, Field.TEMP)
    part, plan_of = blend.forecast(fake, day, zones, issued, CYCLE - HOUR, fields=some)  # type: ignore[arg-type]
    assert plan_of.newest == CYCLE - HOUR
    assert {f for fields in fake.asked.values() for f in fields} == set(some)
    temps = [key for key, fields in fake.asked.items() if Field.TEMP in fields]
    assert len(temps) == 2  # each 7 AM only
    for name in ("snow", "ice", "temp7"):
        np.testing.assert_array_equal(getattr(part, name), getattr(every, name))
    assert np.isnan(part.pop).all()
    # Without the temperature none is read.
    blend.forecast(fake, day, zones, issued, fields=(Field.SNOW,))  # type: ignore[arg-type]
    assert {f for fields in fake.asked.values() for f in fields} == {Field.SNOW}


class _Missing(FakeReader):
    """A reader whose newest cycles' files are missing."""

    def __init__(self, points: int, missing: int) -> None:
        super().__init__(points)
        self.missing = missing

    def read(
        self, wanted: Mapping[tuple[datetime, int], Sequence[Field]]
    ) -> dict[tuple[datetime, int], dict[Field, np.ndarray | None]]:
        if self.missing > 0:
            self.missing -= 1
            raise blend.MissingFileError("not in the bucket")
        return super().read(wanted)


def test_a_missing_cycle_steps_back_an_hour_at_a_time() -> None:
    zones = ("America/Chicago",)
    issued = datetime(2026, 1, 26, 3, tzinfo=UTC)
    _hourly, found = blend.forecast_or_older(_Missing(1, 2), date(2026, 1, 26), zones, issued)  # type: ignore[arg-type]
    assert found.newest == CYCLE - 2 * HOUR
    with pytest.raises(blend.MissingFileError):
        blend.forecast_or_older(_Missing(1, 9), date(2026, 1, 26), zones, issued)  # type: ignore[arg-type]
    # From a newest cycle given, it steps back from that one.
    older = CYCLE - 5 * HOUR
    missing: Any = _Missing(1, 1)
    _hourly, found = blend.forecast_or_older(missing, date(2026, 1, 26), zones, issued, older)
    assert found.newest == older - HOUR
