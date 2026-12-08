"""Command-line entry point for the pipeline."""

import argparse
import sys
from collections.abc import Callable, Sequence
from typing import Final

from snowlight import __version__
from snowlight.directory import cli as directory_cli
from snowlight.elevation import cli as elevation_cli
from snowlight.flights import cli as flights_cli
from snowlight.listed import cli as listed_cli
from snowlight.live import cli as live_cli
from snowlight.mirror import cli as mirror_cli
from snowlight.notify import cli as notify_cli
from snowlight.places import cli as places_cli
from snowlight.predict import cli as predict_cli
from snowlight.replays import cli as replays_cli
from snowlight.social import cli as social_cli
from snowlight.sources.nces import cli as nces_cli
from snowlight.sources.stations import cli as stations_cli
from snowlight.weather import cli as alerts_cli

COMPETITOR: Final = "competitor"
COMPETITOR_HELP: Final = "our competitor's formula beside our chances, at every ZIP code"


def build_parser(*, competitor: bool = False) -> argparse.ArgumentParser:
    """Return the top-level argument parser.

    The competitor comparison's package is imported only with ``competitor``, which
    :func:`main` sets for a ``snowlight competitor`` command alone: no other command (``predict``
    among them) loads it, so nothing in it can slow or break one. Without it a stand-in with no
    options lists the command and its help line.
    """
    parser = argparse.ArgumentParser(
        prog="snowlight",
        description="Build the static files the Snowlight map reads.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    commands = parser.add_subparsers(title="commands", metavar="<command>")
    places_cli.register(commands)
    directory_cli.register(commands)
    alerts_cli.register(commands)
    stations_cli.register(commands)
    listed_cli.register(commands)
    replays_cli.register(commands)
    live_cli.register(commands)
    predict_cli.register(commands)
    notify_cli.register(commands)
    mirror_cli.register(commands)
    nces_cli.register(commands)
    elevation_cli.register(commands)
    social_cli.register(commands)
    flights_cli.register(commands)
    if competitor:
        from snowlight.competitor import cli as competitor_cli  # noqa: PLC0415 - its commands only

        competitor_cli.register(commands, COMPETITOR, COMPETITOR_HELP)
    else:
        commands.add_parser(COMPETITOR, help=COMPETITOR_HELP)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """Run the CLI and return a process exit code.

    Each command sets a ``handler`` default that takes the parsed arguments and
    returns the exit code; with no command the help text is printed. The competitor
    comparison is loaded only when the command is ``competitor`` (:func:`build_parser`).
    """
    words = sys.argv[1:] if argv is None else list(argv)
    parser = build_parser(competitor=words[:1] == [COMPETITOR])
    args = parser.parse_args(words)
    handler: Callable[[argparse.Namespace], int] | None = getattr(args, "handler", None)
    if handler is None:
        parser.print_help()
        return 0
    return handler(args)
