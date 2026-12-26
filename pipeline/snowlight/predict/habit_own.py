"""Each district's own part for the tiers (:class:`snowlight.predict.habit_tiers.OwnPart`): the
one place that says which own part is used. :data:`OWN_PART` is what everything reads, so another
own part (the one the chance reads) comes in by that one line.

**The own part of Dec 26, 2026** (:func:`grid_part`): on a day when a share ``s`` of the districts
around it had no school, a district has none with chance
``sigmoid(pull x logit(s) + theta + u)``. ``u`` is one draw a storm (normal, spread 1), since the
days of one storm are one look at a habit; ``theta`` is normal around 0 with spread 1, so few
storms leave it near 0. The middle, the spread and the sureness are read off a grid of ``theta``
from -4 to 4. ``pull`` is a state's (:data:`PULL`): counted there once, never fitted in a pass.
"""

from collections.abc import Callable
from typing import Final

import numpy as np

from snowlight.predict.habit_tiers import Compared, OwnPart

GRID: Final = np.linspace(-4.0, 4.0, 161)
SPREAD: Final = 1.0
"""How far apart the districts' own parts are."""
STORM_SPREAD: Final = 1.0
NODES: Final = 7
"""The points the storm's draw is summed over."""
PULL: Final = {"mo": 1.8}
"""How strongly a district follows the districts around it, by state."""


def grid_part(found: Compared, state: str) -> OwnPart:
    """The own part of every unit of a state (see the module).

    Raises:
        KeyError: a state whose ``pull`` was never counted.
    """
    nodes, weight = np.polynomial.hermite_e.hermegauss(NODES)
    weight /= weight.sum()
    tilt = PULL[state] * found.tilt
    storms, at = np.unique(found.storm, return_inverse=True)
    days = np.zeros((len(storms), len(GRID), NODES))
    sign = np.where(found.none, 1.0, -1.0)
    odds = tilt[:, None, None] + GRID[None, :, None] + STORM_SPREAD * nodes[None, None, :]
    np.add.at(days, at, -np.logaddexp(0.0, -sign[:, None, None] * odds))
    whose = np.zeros(len(storms), dtype=np.int64)
    whose[at] = found.unit
    likely = np.zeros((len(found.units), len(GRID)))
    np.add.at(likely, whose, np.log(np.exp(days) @ weight))
    prior = -(GRID**2) / 2 / SPREAD**2
    curve = np.exp(likely + prior - np.log(np.exp(prior).sum()))
    curve /= curve.sum(axis=1, keepdims=True)
    middle = curve @ GRID
    spread = np.sqrt(curve @ GRID**2 - middle**2)
    zero = np.abs(GRID) < 1e-9  # noqa: PLR2004 - the grid's own middle point
    above = curve[:, (GRID > 0) & ~zero].sum(axis=1) + curve[:, zero].sum(axis=1) / 2
    return OwnPart(
        dict(zip(found.units, middle.tolist(), strict=True)),
        dict(zip(found.units, spread.tolist(), strict=True)),
        dict(zip(found.units, above.tolist(), strict=True)),
    )


OWN_PART: Final[Callable[[Compared, str], OwnPart]] = grid_part
"""The own part every tier is made from."""
