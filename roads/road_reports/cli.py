"""The commands."""

from __future__ import annotations

import argparse
import datetime as dt
import sqlite3
import sys
import time
import urllib.robotparser
from collections.abc import Sequence
from pathlib import Path

from road_reports import collector, export, look
from road_reports.net import USER_AGENT, SourceError, Web
from road_reports.sources import ALL, chosen
from road_reports.sources.base import Source
from road_reports.store import Store


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="collect.py", description="Collects official winter road reports. See README.md."
    )
    commands = parser.add_subparsers(dest="command", required=True)

    def command(name: str, text: str, folder: bool = True) -> argparse.ArgumentParser:
        made = commands.add_parser(name, help=text, description=text)
        made.add_argument(
            "--to", type=Path, required=folder, metavar="FOLDER", help="where the history is kept"
        )
        made.add_argument("--only", default="", metavar="A,B", help="only these sources")
        made.add_argument(
            "--also", default="", metavar="A,B", help="these too, though they are switched off"
        )
        return made

    command("once", "Ask every source that is due, once.")
    command("run", "Go on for ever. Ctrl-C stops it.")
    show = command("show", "A short table: how the roads are, and how old the reports are.")
    show.add_argument(
        "--area", default="kansas-city", help="kansas-city, two letters of a state, or all"
    )
    show.add_argument("--at", metavar="TIME", help="a past moment, such as 2027-01-05T11:00Z")
    command("check", "Are the sources answering? Asks each one now and stores nothing.", False)
    made = command("export", "One packed file per day.")
    made.add_argument("--out", type=Path, required=True, metavar="FOLDER")
    made.add_argument("--day", help="only this day, such as 2027-01-05")
    made.add_argument(
        "--own-use", action="store_true", help="with the sources that must not be handed on"
    )
    commands.add_parser("sources", help="Every source, with its credit, licence and pace.")
    return parser


def _moment(text: str | None) -> int:
    if not text:
        return int(time.time())
    try:
        moment = dt.datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError(f"{text} is not a time. Write it like 2027-01-05T11:00Z.") from None
    if moment.tzinfo is None:
        raise ValueError(f"{text} has no time zone. End it with Z for UTC, or with -06:00.")
    return int(moment.timestamp())


def _robots(web: Web, host: str) -> str:
    try:
        text = web.text(f"https://{host}/robots.txt")
    except SourceError as error:
        return "no robots.txt" if "404" in str(error) else f"robots.txt: {error}"
    rules = urllib.robotparser.RobotFileParser()
    rules.parse(text.splitlines())
    return (
        "robots.txt read"
        if rules.can_fetch(USER_AGENT, f"https://{host}/")
        else ("robots.txt closes parts of it, look again")
    )


def _check(sources: Sequence[Source], web: Web) -> int:
    bad = 0
    robots: dict[str, str] = {}
    for source in sources:
        for host in source.hosts:
            if host not in robots:
                robots[host] = _robots(web, host)
        started, before = time.monotonic(), web.received
        try:
            reading = source.read(web, set(), False, int(time.time()))
            found = len(reading.reports) or len(reading.counts)
            told = f"answers, {found} rows"
            if not found:
                told = "answers, empty" + (" (normal)" if source.may_be_empty else "")
        except SourceError as error:
            bad += 1
            told = f"{error.outcome.upper()}: {error}"
        took, size = time.monotonic() - started, (web.received - before) / 1000
        rules = ", ".join(robots[host] for host in source.hosts)
        print(f"{source.name:<20} {told}, {took:.0f} s, {size:.0f} kB; {rules}", flush=True)
    return 1 if bad else 0


def _describe() -> None:
    for source in ALL:
        print(f"{source.name} [{'on' if source.on else 'OFF'}] {source.title}")
        if source.why:
            print(f"    {source.why}")
        print(f"    every {look.ago(source.every)}; {source.licence}; {source.terms}")
        print(f'    credit: "{source.credit}"')


def _collect(args: argparse.Namespace, sources: list[Source]) -> int:
    try:
        with collector.only_one(args.to):
            collector.write_log(args.to)
            store = Store(args.to, write=True)
            try:
                worker = collector.Collector(store, sources)
                worker.listen()
                if args.command == "once":
                    print("\n".join(worker.once()))
                else:
                    print(f"Collecting into {args.to}. Ctrl-C stops it. Log: {collector.LOG}")
                    worker.run()
                    print("Stopped.")
            finally:
                store.close()
    except collector.BusyError as error:
        who = f" (process {error})" if str(error) else ""
        print(f"Another copy already collects into this folder{who}. This one ends.")
        return 3
    return 0


def _run(args: argparse.Namespace) -> int:
    if args.command == "sources":
        _describe()
        return 0
    only, also = ([n for n in text.split(",") if n] for text in (args.only, args.also))
    sources = chosen(only, also)
    if args.command in ("once", "run"):
        return _collect(args, sources)
    if args.command == "check":
        if args.to:
            running = "is running" if collector.is_running(args.to) else "is NOT running"
            store = Store(args.to)
            print(f"The collector {running}.")
            print("\n".join(look.health(store, sources, int(time.time()))))
            store.close()
            return 0
        return _check(sources, Web())
    store = Store(args.to)
    # Reading back, a source that was collected counts even when it is switched off today.
    held = [s for s in (sources if only else ALL) if store.last_span(s.name)]
    try:
        if args.command == "show":
            print(look.table(store, held, _moment(args.at), args.area))
            return 0
        kept_back = [s.name for s in held if s.own_use and not args.own_use]
        given = [s for s in held if s.name not in kept_back]
        for path in export.export(store, given, args.out, int(time.time()), args.day):
            print(f"{path} ({path.stat().st_size / 1000:.0f} kB)")
        if kept_back:
            print(f"Left out, for our own use only: {', '.join(kept_back)}.")
        return 0
    finally:
        store.close()


def main(arguments: Sequence[str] | None = None) -> int:
    args = _parser().parse_args(arguments)
    try:
        return _run(args)
    except (ValueError, FileNotFoundError) as error:
        print(error, file=sys.stderr)
        return 2
    except BrokenPipeError:
        return 0
    except (OSError, sqlite3.Error) as error:
        print(f"The folder can't be used right now: {error}", file=sys.stderr)
        return 2
