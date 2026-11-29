"""The wind probe's config comment fix (SCHOOLS-WIND W1c): words only, no setting or hash moves."""

from pathlib import Path

import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.predict.config import (
    CONFIG_PATH,
    EACH_SCHOOL_SHA256,
    LIVE_SCORE_SHA256,
    PredictConfig,
    each_school_sha256,
    live_score_sha256,
)

FIXED = (
    "  station_min_captures: 5     # a station with fewer populated captures in the archive: its "
    "populated lists do not count; its empty lists still do (they can only say open)\n"
)
BEFORE = (
    "  station_min_captures: 5     # a station with fewer populated captures in the archive never "
    "reads a district\n"
)


def test_the_thin_station_comment_says_what_the_code_does() -> None:
    lines = CONFIG_PATH.read_text(encoding="utf-8").splitlines(keepends=True)
    assert lines[12] == FIXED  # line 13
    assert "never reads a district" not in "".join(lines)


def test_the_comment_fix_leaves_the_parsed_config_and_every_hash_as_they_were(
    tmp_path: Path,
) -> None:
    text = CONFIG_PATH.read_text(encoding="utf-8")
    assert text.count(FIXED) == 1
    old = tmp_path / "predict.yaml"
    old.write_text(text.replace(FIXED, BEFORE), encoding="utf-8")
    assert yaml.safe_load(old.read_text(encoding="utf-8")) == yaml.safe_load(text)
    now, was = PredictConfig.load(), PredictConfig.load(old)
    assert now.model_dump(mode="json") == was.model_dump(mode="json")
    assert live_score_sha256(now) == live_score_sha256(was) == LIVE_SCORE_SHA256
    assert each_school_sha256(now) == each_school_sha256(was) == EACH_SCHOOL_SHA256
    assert now.labels.station_min_captures == 5
