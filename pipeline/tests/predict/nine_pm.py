"""The forecast from each day's 9 PM snapshot alone, as the code before Dec 20, 2026 served it, put
back over today's code for the tests that hold bytes written with the older code
(``golden/stage1_trial_off.json``) and for the ones that say what the rule since then changes
(docs/predict.md, "The forecast from the day's first pass")."""

from collections.abc import Sequence
from datetime import date, datetime
from typing import Any

import pytest

from snowlight.predict import cli, forecast_adjust, frozen, serve
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import ServeModel


def put_back(patch: pytest.MonkeyPatch) -> None:
    """Until ``patch`` is undone, a pass reads no day before its snapshot in a district's zone, an
    alert day then says so (``fc`` 0), and so does its frozen row (``fr`` before)."""
    read, made, adjusted, row = (
        cli._forecasts,
        serve.forecast_file,
        serve._adjusted,
        frozen._row,
    )
    now: list[datetime] = []

    def waits(model: ServeModel, index: int, day: date, at: datetime) -> bool:
        return at < forecast_adjust.snapshot(day, model.time_zone[index])

    def forecasts(run: Any, model: ServeModel, days: tuple[date, ...], at: datetime) -> Forecasts:
        found = read(run, model, days, at)
        held = {
            day: {i: item for i, item in mine.items() if not waits(model, i, day, at)}
            for day, mine in found.by_day.items()
        }
        return Forecasts(held, found.problems, found.unread)

    def file(
        model: ServeModel, classes: Any, days: Sequence[date], at: datetime, **rest: Any
    ) -> Any:
        now[:] = [at]
        return made(model, classes, days, at, **rest)

    def adjust(model: ServeModel, index: int, k: int, day: date, *rest: Any) -> Any:
        found = adjusted(model, index, k, day, *rest)
        if found[1] is not None and waits(model, index, day, now[0]):
            return None, False, serve.Read(fc=0)
        return found

    def frozen_row(inputs: Any, i: int, d: int, day: date, *rest: Any) -> dict[str, object]:
        found = row(inputs, i, d, day, *rest)
        if found.get("fr") == "none" and waits(inputs.model, i, day, inputs.made.generated_at):
            found["fr"] = "before"
        return found

    patch.setattr(cli, "_forecasts", forecasts)
    patch.setattr(cli, "forecast_file", file)
    patch.setattr(serve, "_adjusted", adjust)
    patch.setattr(frozen, "_row", frozen_row)
