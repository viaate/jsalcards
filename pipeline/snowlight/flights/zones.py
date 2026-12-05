"""Each airport's NWS public forecast zone and county, read from the NWS itself.

The live pass matches each active alert's UGC codes against these two codes
(:func:`snowlight.flights.inputs.read_alerts`), so a zone the NWS has retired, a fire weather
zone or a marine zone never matches a land alert, and the alert is missed (OME and BET under
Alaska winter alerts on Nov 30 2026, with 123 of the 359 airports so off). The IEM station
tables the airports table was built from carry such old zones; this reads the current ones from
the NWS (api.weather.gov), the same codes the alerts name:

1. the public forecast zone the airport's point lies in
   (``/zones?type=public&point={lat},{lon}``: public zones only, never fire or marine ones);
2. where no public zone holds the point (an airport on a spit, such as Kotzebue's), the zone the
   NWS gives the airport's own weather station (``/stations/{icao}``), when that zone is public
   (``/zones/forecast/{id}``);
3. the county from the point lookup (``/points/{lat},{lon}``).

Run from ``pipeline/`` (one request at a time, a plain User-Agent, about 5 minutes)::

    uv run python -m snowlight.flights.zones --write

It rewrites ``pipeline/data/flights/airports.json`` with each airport's zone and county as the
NWS gives them now, and prints every code it changed. Without ``--write`` it only prints. An
airport the NWS gives no public zone for keeps its codes, and is printed as such.
"""

import argparse
import json
import re
import sys
import time
from collections.abc import Callable, Sequence
from dataclasses import replace
from pathlib import Path
from typing import Final

from snowlight.flights.airports import AIRPORTS_FILE, Airport, dump, load
from snowlight.flights.fetch import FetchError, client, get_bytes

API: Final = "https://api.weather.gov"

ZONE: Final = re.compile(r"^[A-Z]{2}Z\d{3}$")
"""A forecast zone's UGC code. Fire weather and marine zones have the same shape, so the zone's
own type says which it is; only public ones are kept."""
COUNTY: Final = re.compile(r"^[A-Z]{2}C\d{3}$")

PAUSE_SECONDS: Final = 0.3
"""Between requests: one at a time, well under the NWS's own limits."""

type Get = Callable[[str], bytes | None]


def public_zones_url(lat: float, lon: float) -> str:
    """The public forecast zones holding a point."""
    return f"{API}/zones?type=public&point={lat:.4f},{lon:.4f}"


def point_url(lat: float, lon: float) -> str:
    """The NWS's point lookup."""
    return f"{API}/points/{lat:.4f},{lon:.4f}"


def station_url(icao: str) -> str:
    """A weather station's own record."""
    return f"{API}/stations/{icao}"


def zone_url(zone: str) -> str:
    """A forecast zone's own record."""
    return f"{API}/zones/forecast/{zone}"


def _props(body: bytes | None) -> dict[str, object]:
    if body is None:
        return {}
    try:
        props = json.loads(body).get("properties")
    except (ValueError, AttributeError):
        return {}
    return props if isinstance(props, dict) else {}


def _code_at(link: object, kind: str, shape: re.Pattern[str]) -> str | None:
    """The code a zone link ends with, when it links to a zone of ``kind`` and has ``shape``."""
    if not isinstance(link, str):
        return None
    match = re.search(rf"/zones/{kind}/([A-Z]{{2}}[CZ]\d{{3}})$", link)
    return match.group(1) if match and shape.match(match.group(1)) else None


def read_public_zones(body: bytes | None) -> list[str]:
    """The ids of the public zones a ``/zones?type=public&point=`` body lists."""
    if body is None:
        return []
    try:
        features = json.loads(body).get("features") or []
    except (ValueError, AttributeError):
        return []
    found: list[str] = []
    for feature in features:
        props = feature.get("properties") if isinstance(feature, dict) else None
        if not isinstance(props, dict) or props.get("type") != "public":
            continue
        zone = props.get("id")
        if isinstance(zone, str) and ZONE.match(zone) and zone not in found:
            found.append(zone)
    return found


def read_county(body: bytes | None) -> str | None:
    """The county of a point lookup's (or a station's) body."""
    return _code_at(_props(body).get("county"), "county", COUNTY)


def read_station_zone(body: bytes | None) -> str | None:
    """The forecast zone the NWS gives a weather station (its fire zone is never read)."""
    return _code_at(_props(body).get("forecast"), "forecast", ZONE)


def is_public(body: bytes | None) -> bool:
    """Whether a ``/zones/forecast/{id}`` body is a public zone's (not a marine or fire one)."""
    return _props(body).get("type") == "public"


def zone_of(airport: Airport, get: Get) -> str | None:
    """The airport's public forecast zone as the NWS gives it now, or ``None`` for none."""
    zones = read_public_zones(get(public_zones_url(airport.lat, airport.lon)))
    if len(zones) == 1:
        return zones[0]
    station = read_station_zone(get(station_url(airport.icao)))
    if station is not None and station in zones:
        return station
    if zones:
        return zones[0]
    if station is not None and is_public(get(zone_url(station))):
        return station
    return None


def refresh(airports: Sequence[Airport], get: Get) -> tuple[list[Airport], list[str]]:
    """Each airport with its zone and county as the NWS (``get``: a URL's body, or ``None``)
    gives them, and a line for each code changed or not found."""
    out: list[Airport] = []
    said: list[str] = []
    for airport in airports:
        zone = zone_of(airport, get)
        county = read_county(get(point_url(airport.lat, airport.lon)))
        if zone is None:
            said.append(f"{airport.code}: no public forecast zone, kept {airport.zone}")
        elif zone != airport.zone:
            said.append(f"{airport.code}: zone {airport.zone} -> {zone}")
        if county is not None and county != airport.county:
            said.append(f"{airport.code}: county {airport.county or '-'} -> {county}")
        out.append(replace(airport, zone=zone or airport.zone, county=county or airport.county))
    return out, said


def main(argv: Sequence[str] | None = None) -> int:  # pragma: no cover - the network
    """Read every airport's codes from the NWS and print, or with ``--write`` keep, them."""
    parser = argparse.ArgumentParser(prog="python -m snowlight.flights.zones")
    parser.add_argument("--airports", type=Path, default=AIRPORTS_FILE)
    parser.add_argument("--write", action="store_true", help="rewrite the airports file")
    args = parser.parse_args(argv)
    airports = load(args.airports)
    with client(timeout=30.0) as http:

        def get(url: str) -> bytes | None:
            time.sleep(PAUSE_SECONDS)
            try:
                return get_bytes(http, url)
            except FetchError as error:
                sys.stderr.write(f"{error}\n")
                return None

        out, said = refresh(airports, get)
    sys.stdout.write("".join(f"{line}\n" for line in said))
    if args.write:
        dump(out, args.airports)
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
