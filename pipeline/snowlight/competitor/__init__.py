"""Our competitor's snow-day formula, run beside our chances at every ZIP code (docs/competitor.md).

Nothing here moves a chance we publish: it is a yardstick, scored against the real closings.

* :mod:`~snowlight.competitor.formula`: the competitor's published-calculator formula, exactly
  as reconstructed (its temperature table, its display and its bands).
* :mod:`~snowlight.competitor.mapping`: the automatic mapping from an hourly forecast to the
  formula's inputs (storm hours, storm type, chance, 7 AM temperature).
* :mod:`~snowlight.competitor.blend`: those hourly forecasts from NOAA's National Blend of
  Models on AWS (free, no key), read by range at every ZIP code at once.
* :mod:`~snowlight.competitor.places`: the ZIP codes (Census ZCTA points) and which ZIP code
  each school of the site's directory is in.
* :mod:`~snowlight.competitor.truth`: what each district did, from the live host's day
  timelines.
* :mod:`~snowlight.competitor.score`: Brier, log loss, calibration, AUC and the breakdowns.
* :mod:`~snowlight.competitor.cli`: ``snowlight competitor``.
"""
