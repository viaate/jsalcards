"""The published files as the rules read them: statuses and open statements by school id, and
each school's chance from its district or, for a private school, its own (S7-2). The files
are the schemas' SYNTHETIC examples."""

import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest

from snowlight.live.publish import blank_files
from snowlight.notify.rules import Shown
from snowlight.notify.sources import (
    emptied,
    fresh,
    open_days,
    outlooks,
    status_days,
    statuses,
    why_not_known,
)
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.live import ClosingsFile, OpensFile, SeasonFile
from snowlight.schemas.predictions import PredictionsFile
from snowlight.schemas.vocab import Status

EXAMPLES = Path(__file__).resolve().parents[1] / "schemas" / "examples"
IDS = ("000000000001", "000000000002", "000000000003", "000000000004", "A0000005", "A0000006")
DISTRICT_OF = (0, 0, 1, 1, None, None)
ALL = set(IDS)


def closings() -> ClosingsFile:
    return ClosingsFile.from_json_bytes((EXAMPLES / "synthetic-closings.json").read_bytes())


def predictions() -> PredictionsFile:
    return PredictionsFile.from_json_bytes((EXAMPLES / "synthetic-predictions.json").read_bytes())


def test_statuses_by_school_id_with_their_delay_and_time() -> None:
    found = statuses(closings(), IDS, ALL)
    jan12, jan13 = date(2027, 1, 12), date(2027, 1, 13)
    assert found["000000000001"] == {jan12: Shown(Status.CLOSED), jan13: Shown(Status.CLOSED)}
    assert found["000000000002"][jan12] == Shown(Status.DELAYED, shift=120, clock=600)
    assert found["000000000003"][jan12] == Shown(Status.DELAYED)
    assert found["000000000004"][jan12] == Shown(Status.REMOTE)
    assert found["A0000006"][jan12] == Shown(Status.EARLY_DISMISSAL, shift=180, clock=750)
    assert found["A0000005"] == {jan13: Shown(Status.CLOSED)}
    assert set(statuses(closings(), IDS, {"000000000002"})) == {"000000000002"}


def test_open_statements() -> None:
    opens = OpensFile.from_json_bytes((EXAMPLES / "synthetic-opens.json").read_bytes())
    assert open_days(opens, IDS, ALL) == {
        ("000000000003", date(2027, 1, 12)),
        ("A0000006", date(2027, 1, 13)),
    }
    assert open_days(None, IDS, ALL) == frozenset()


def test_chances_from_the_district_or_the_private_schools_own() -> None:
    found = outlooks(predictions(), IDS, DISTRICT_OF, ALL)
    jan12, jan13 = date(2027, 1, 12), date(2027, 1, 13)
    assert found["000000000001"].percent == {jan12: 62, jan13: 22}
    assert found["000000000001"].zone == "America/Chicago"
    assert found["000000000003"].percent == {jan12: None, jan13: 20}, "no_threat is no chance"
    assert found["A0000005"].percent == {jan12: 1, jan13: 20}
    assert found["A0000006"].percent == {jan12: None, jan13: 20}
    assert found["A0000006"].zone == "America/Chicago"
    assert "nobody" not in outlooks(predictions(), IDS, DISTRICT_OF, {"nobody"})


def test_a_school_the_file_left_out_gets_no_chance() -> None:
    file = predictions()
    left_out = file.model_copy(update={"districts": file.districts[:1]})
    assert set(outlooks(left_out, IDS, DISTRICT_OF, ALL)) == {
        "000000000001",
        "000000000002",
        "A0000005",
        "A0000006",
    }


def test_freshness() -> None:
    made = datetime(2027, 1, 12, 13, 5, tzinfo=UTC)
    assert fresh(made, made + timedelta(minutes=20))
    assert not fresh(made, made + timedelta(minutes=21))
    assert fresh(made, made - timedelta(seconds=60))
    assert not fresh(made, made - timedelta(seconds=61))


def test_a_blank_is_told_by_the_season_file_alone() -> None:
    """A blanked closings file is one of a quiet day to the byte; the season file beside it says
    which it is, also to a reader that does not know all its keys."""
    file = closings()
    stamp, made = file.directory, file.generated_at
    blank = blank_files(stamp, made, [date(2027, 1, 12)])
    quiet = ClosingsFile.encode((), generated_at=made, directory=stamp).to_json_bytes()
    assert blank["live/closings.json"] == quiet
    assert why_not_known(ClosingsFile.from_json_bytes(quiet), stamp, made) is None
    assert emptied(blank["live/season.json"])
    more = json.loads(blank["live/season.json"]) | {"x_later": 1}
    assert emptied(json.dumps(more).encode())
    assert not emptied((EXAMPLES / "synthetic-live-season.json").read_bytes())
    # No school counted yet: the reader's own first file of a school year.
    first = SeasonFile.encode(
        {},
        season="2026-2027",
        since=date(2026, 7, 1),
        through=date(2026, 7, 1),
        directory=stamp,
        content_sha256="0" * 64,
    )
    assert not emptied(first.to_json_bytes())
    assert not emptied(None), "a blank always writes one"
    for bad in (b"", b"[]", b"{}", b"null"):
        with pytest.raises((KeyError, TypeError, ValueError)):
            emptied(bad)


def test_status_days_only_from_a_current_file_of_this_directory() -> None:
    """Any other file says nothing of any school: ``None``, never "no school has one"."""
    file = closings()
    now = file.generated_at + timedelta(minutes=5)
    days = status_days(file, file.directory, IDS, ALL, now)
    assert days is not None
    assert ("000000000001", date(2027, 1, 13)) in days
    assert why_not_known(file, file.directory, now) is None
    none = file.model_copy(update={"days": ()})
    assert status_days(none, file.directory, IDS, ALL, now) == frozenset()
    other = DirectoryStamp(generated_on=date(2026, 9, 25), schools=6, districts=2)
    old = "is not from the last 20 minutes"
    for read, stamp, at, why in (
        (file, other, now, "is for another directory"),
        (file, file.directory, now + timedelta(hours=1), old),
        (file, file.directory, now - timedelta(hours=1), old),
        (None, file.directory, now, "is not there"),
    ):
        assert status_days(read, stamp, IDS, ALL, at) is None
        assert why_not_known(read, stamp, at) == why
