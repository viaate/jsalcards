"""A's own readers of a file that may hold the trial's step, made total (DECISIONS2 S3).

The trial's step is read in A's own path on every pass, whatever ``switch.json`` says: the
kept lines and the regime (:func:`snowlight.predict.serve.forecast_file`), the frozen record's
rows and header (:mod:`snowlight.predict.frozen`, ``cli._record_frozen``), the adjustment's note
(:func:`snowlight.predict.forecast_adjust.shift_note`) and the outlook's record
(:func:`snowlight.predict.outlook_live.published_percent`). Each of those reads runs under
:func:`total`: on any exception it gives what the reader gives with no trial step (the day as
it is, no step, no day served C, no trial in the header), so the pass publishes and freezes
exactly what it would with no trial code, and the fault is kept.

The pass collects the faults (:func:`collecting`, around each serving pass) and hands them to
its run (:func:`taken`), which latches the trial off for the run and says each once. Outside a
pass (the drill, a test) a fault is said once, as it happens. Nothing here raises.
"""

import sys
from collections.abc import Callable, Iterator
from contextlib import contextmanager

_COLLECTING: list[list[str]] = []
"""The faults of each open :func:`collecting` (the innermost is the pass's)."""

_COUNT = [0]
"""Every fault taken in this process (a reader can tell whether one fell back, :func:`count`)."""

_SAID: set[str] = set()
"""The faults said outside a pass (each once a process)."""


def total[**P, T](
    where: str, fallback: T, call: Callable[P, T], /, *args: P.args, **kwargs: P.kwargs
) -> T:
    """``call(*args, **kwargs)``, or ``fallback`` (the reader's answer with no trial step) on any
    exception, the fault kept for the pass (``where``, the exception's type)."""
    try:
        return call(*args, **kwargs)
    except Exception as error:  # a reader of A never fails on the trial's step
        _taken(f"{where}: {type(error).__name__}")
        return fallback


def count() -> int:
    """How many faults this process has taken (compare two to see whether a reader fell back)."""
    return _COUNT[0]


@contextmanager
def collecting() -> Iterator[list[str]]:
    """Collect the faults taken inside (one pass), each once, in order."""
    found: list[str] = []
    _COLLECTING.append(found)
    try:
        yield found
    finally:
        _COLLECTING.remove(found)


def taken() -> tuple[str, ...]:
    """The faults the innermost :func:`collecting` holds, emptied (none outside one)."""
    if not _COLLECTING:
        return ()
    found = tuple(_COLLECTING[-1])
    _COLLECTING[-1].clear()
    return found


def _taken(said: str) -> None:
    _COUNT[0] += 1
    if not _COLLECTING:
        if said in _SAID:
            return
        _SAID.add(said)
        sys.stderr.write(f"::warning::predict: trial: {said}; read as A with no trial step\n")
        sys.stderr.flush()
        return
    if said not in _COLLECTING[-1]:
        _COLLECTING[-1].append(said)
