"""Command-line entry point for the pipeline."""

import argparse
from collections.abc import Callable, Sequence

from snowlight import __version__
from snowlight.competitor import cli as competitor_cli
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


def build_parser() -> argparse.ArgumentParser:
    """Return the top-level argument parser."""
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
    competitor_cli.register(commands)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """Run the CLI and return a process exit code.

    Each command sets a ``handler`` default that takes the parsed arguments and
    returns the exit code; with no command the help text is printed.
    """
    parser = build_parser()
    args = parser.parse_args(argv)
    handler: Callable[[argparse.Namespace], int] | None = getattr(args, "handler", None)
    if handler is None:
        parser.print_help()
        return 0
    return handler(args)
