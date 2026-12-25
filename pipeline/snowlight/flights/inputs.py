"""The live inputs other than the forecast: FAA programs, NWS alerts and the weather now.

Each reader takes the bytes as downloaded and returns what it found, or raises
:class:`InputError` when the bytes cannot be read (the live job then publishes that part as not
read, never as "none in effect"; D7).

* FAA airport status (``https://nasstatus.faa.gov/api/airport-status-information``, XML): ground
  stops, ground delay programs, general departure and arrival delays, airport closures and
  deicing, with the time the FAA wrote it. A closure counts only when it closes the airport to
  airline flights now (:func:`closes_to_airlines`): a closure to one kind of traffic ("CLSD TO
  V-22 VTOL", "CLSD TO NON SKED TRANSIENT GA ACFT") or outside its own dates and hours is left
  out, and an airport closed by several notices is one program.
* NWS active alerts (``https://api.weather.gov/alerts/active``, GeoJSON): the alerts of
  :class:`~snowlight.schemas.flights.FlightsAlert` in effect at an airport's forecast zone or
  county.
* The latest weather reports (``https://aviationweather.gov/data/cache/metars.cache.csv.gz``).
* The weather that came before the runs (the observed-before inputs of the chances): the IEM
  archive's routine reports over the 49 hours before them, the same request and reduction as
  the history's (:mod:`snowlight.flights.obs`).
"""

import csv
import gzip
import io
import json
import math
import re
import xml.etree.ElementTree as ET
from collections import Counter
from collections.abc import Iterable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Final

import polars as pl

from snowlight.flights.obs import OBSERVED_HOURS, ReportsError, reduce_bytes
from snowlight.schemas.flights import FlightsAlert, FlightsKind, FlightsProgram, FlightsProgramWhy

FAA_URL: Final = "https://nasstatus.faa.gov/api/airport-status-information"
ALERTS_URL: Final = "https://api.weather.gov/alerts/active?status=actual"
METARS_URL: Final = "https://aviationweather.gov/data/cache/metars.cache.csv.gz"

WHY_LENGTH: Final = 80


class InputError(ValueError):
    """Bytes that cannot be read as the input they should be."""


@dataclass(frozen=True, slots=True)
class Program:
    """One FAA program at an airport."""

    code: str
    program: FlightsProgram
    minutes: int | None
    until: datetime | None
    why: str
    """The FAA's reason as it wrote it (screened): for the archive only."""

    @property
    def kind(self) -> FlightsProgramWhy:
        """The kind of the reason, what the live file publishes."""
        return why_kind(self.why)


_DURATION = re.compile(r"(?:(\d+)\s*hours?)?(?:\s*and\s*)?(?:(\d+)\s*minutes?)?")

# The FAA's closure list holds NOTAM text. Only the words that close the airport itself count
# ("AD AP CLSD", "AP CLSD", "AIRPORT CLOSED", or every runway: "RWY ALL CLSD"): one runway's or a
# taxiway's closing is not the airport's. What follows them says to whom (closes_to_airlines).
_AIRPORT_CLOSED = re.compile(
    r"\b(?:AD\s+AP|AD|AP|ARPT|AIRPORT|ALL\s+RWYS?|RWYS?\s+ALL)\s+(?:IS\s+|ARE\s+)?(?:CLSD|CLOSED)\b"
    r"(?P<rest>.*)",
    re.I | re.S,
)
# "CLSD TO <traffic>": closed to that traffic alone, up to its exceptions ("EXC", "EXCEPT",
# "EXCEPTING", "WITH THE EXCEPTION OF", "WITH EXCEPTION OF", "WITH THE FOLLOWING EXCEPTIONS"), what
# it includes ("TO ALL ACFT INCLUDING HEL" is every flight, whatever it includes), its reason ("DUE
# SNOW", "FOR SNOW REMOVAL"; never what the flights come for, "FOR TNG", "FOR PARKING", "FOR
# HIRE", which is the traffic's own kind: _FOR_TRAFFIC), whom to call ("CTC AMGR"), its work
# ("WIP"), a clearance ("WITHOUT PPR", "WITHOUT PRIOR APPROVAL", "WITHOUT AMGR APPROVAL", which are
# "EXC PPR" in other words), its hours, its dates, or the sentence's end ("TO ALL ACFT SNOW
# REMOVAL. TRANSIENT ACFT CTC FBO" is every flight). "WITH NO EXCEPTIONS" is no exception, and
# goes.
_EXC = (
    r"(?:EXC(?:EPT(?:ING)?)?|EXCL(?:UDING)?|"
    r"(?:WITH\s+(?:THE\s+(?:FOLLOWING\s+)?)?)?EXCEPTIONS?(?:\s+OF)?)"
)
_NO_EXCEPTIONS = re.compile(r"[\s,.;]*\b(?:WITH\s+)?NO\s+EXC(?:EPTIONS?)?\b\.?", re.I)
# A clearance asked in advance: "PPR", "24 HR PPR", "LESS THAN 24 HR PPR", "PRIOR PERMISSION",
# "PRIOR APPROVAL", "AMGR APPROVAL", "FAA APPROVAL", "PRIOR PERMISSION FROM AMGR".
_CLEARANCE = (
    r"(?:(?:LESS\s+THAN\s+)?\d+\s*(?:HRS?|MIN)\s+)?(?:PPR|(?:PRIOR\s+)?"
    r"(?:(?:AMGR|AP\s+MGR|ARPT\s+MGR|AIRPORT\s+MANAGER|MGR|ATCT?|TWR|OWNER|FAA)\s+)?"
    r"(?:PERMISSION|APPROVAL|AUTH(?:ORIZATION)?))"
)
_WITHOUT_PPR = rf"(?:WITHOUT|WO|W/O)\s+{_CLEARANCE}"
_FLIGHT_WORD = r"(?:ACFT|AIRCRAFT|TFC|TRAFFIC|OPS|OPERATIONS|FLTS?|FLIGHTS?)"
_ARR = r"(?:ARR(?:IVALS?|IVING)?|INBOUND)"
_DEP = r"(?:DEP(?:ARTURES?|ARTING)?|OUTBOUND)"
_TKOF = r"(?:TKOF|TAKEOFFS?)"
_LDG = r"(?:LDG|LANDINGS?)"
_HOW = rf"(?:{_ARR}|{_DEP}|{_TKOF}|{_LDG}|IFR|VFR)"
# What flights come for, after "FOR", is a kind of traffic, not the closure's reason: training,
# practice and pattern work, parking, and flights for hire, with at most a word for the flights or
# their work after it ("FOR TNG FLTS", "FOR PATTERN WORK", "FOR BANNER TOWING", "FOR STUDENT
# SOLO"), several joined ("FOR TNG AND PATTERN WORK"). It is their kind only where it ends the
# traffic: at the notice's end or a sentence's, or before an exception, a clearance, what the
# traffic includes, a reason, whom to call, work, hours or dates ("FOR TNG EXC SKED ACR", "FOR TNG
# DLY 0200-1000"). Any other words after it make it the closure's reason: "FOR TRAINING EXERCISE",
# "FOR PRACTICE AIRSHOW", "FOR PARKING APRON REHABILITATION", "FOR PARKING LOT CONSTRUCTION".
_FOR_KIND = (
    r"(?:TNG|TRAINING|PRACTICE|STUDENT|TOUCH\s+AND\s+GO|TGL|PATTERN|AEROBATIC\w*|BANNER\w*|"
    r"(?:OVERNIGHT\s+)?PARKING|HIRE(?:\s+OR\s+REWARD)?)"
)
_FOR_ONE = (
    rf"{_FOR_KIND}(?:\s+(?:{_FLIGHT_WORD}|{_HOW}|APCH|APPROACH(?:ES)?|WORK|TOWING|SOLO|"
    r"PURPOSES?))?"
)
_FOR_ENDS = (
    rf"(?=[\s.,;]*$|\s*[.;]|[\s,]*(?:(?:{_EXC}|{_WITHOUT_PPR}|INCL(?:UDING)?|DLY|DAILY|DUE|CTC|"
    r"WIP|AND\s+TO)\b|\d))"
)
_FOR_TRAFFIC = rf"{_FOR_ONE}(?:\s*(?:\bAND\b|\bOR\b|/|&)\s*{_FOR_ONE})*{_FOR_ENDS}"
_TRAFFIC_END = (
    rf"(?:{_EXC}|{_WITHOUT_PPR}|INCL(?:UDING)?|DLY|DAILY|DUE|FOR(?!\s+{_FOR_TRAFFIC})|CTC|WIP)\b"
)
_TRAFFIC = (
    rf"(?P<traffic>.*?)(?=\s+{_TRAFFIC_END}|\s+\d{{4}}-\d{{4}}\b|\s+\d{{10}}\b|"
    r"\s*[.;](?:\s|$)|\s*$)"
)
_CLOSED_TO = re.compile(rf"^\s*TO\s+{_TRAFFIC}", re.I | re.S)
# A notice that names its traffic with no "TO" ("AD AP CLSD TRANSIENT ACFT", "AD AP CLSD FOR HEL
# OPS", "AD AP CLSD ACFT MORE THAN 12500 LBS"): read as "CLSD TO" it, where its words name
# aircraft (_AIRCRAFT) of a narrower kind or a size; any other words after "CLSD" ("FOR SNOW
# REMOVAL", "SNOW REMOVAL OPS", "FOR MIL EXERCISE") are its reason, and leave it closed.
_CLOSED_NAMED = re.compile(rf"^\s+(?:FOR\s+)?(?!TO\s|{_TRAFFIC_END})(?=\w){_TRAFFIC}", re.I | re.S)
# Its words end, as after "TO", at the sentence's end ("AD AP CLSD SNOW REMOVAL. ACFT OVER 12500
# LBS PPR"), and at its first comma ("AD AP CLSD SNOW REMOVAL, GA ACFT CTC FBO" is closed for snow
# removal; never inside a number, "12,500"), unless the words before the comma are kinds alone,
# the first of a list ("AD AP CLSD TRANSIENT, GA AND MIL ACFT").
_COMMA = re.compile(r",\s")
_KINDS_ALONE = re.compile(r"(?:\s|,|&|/|\bALL\b|\bAND\b)*", re.I)
# And they name the traffic only when they end with the aircraft: nothing after the last word
# for them, or only a size, how they fly or what they come for ("TRANSIENT ACFT", "ACFT MORE
# THAN 12500 LBS", "GA ACFT ARR AND DEP", "TRANSIENT ACFT FOR PARKING"). Any other words after
# them make the aircraft part of the closure's reason: "HEL CRASH ON RWY", "FOR HEL ACCIDENT
# INVESTIGATION", "MIL ACFT ACTIVITY", "FOR MIL ACFT EXERCISE", and "MEDEVAC HEL ONLY", which
# leaves only those flying, are closed.
_NAMED_TAIL = re.compile(
    rf"\s*(?:{_HOW}(?:\s*(?:\bAND\b|/|&)\s*{_HOW})*)?\s*(?:(?:FOR\s+)?{_FOR_TRAFFIC})?\s*", re.I
)
# The items of the traffic, each closed: "TO ALL CIV AND MIL ACFT" is closed to every civil flight
# and every military one ("TOUCH AND GO" is one).
_TO_ITEMS = re.compile(r"\s*&\s*|\s+AND(?!\s+GO\b)\s+", re.I)
# A later item that is only a word for flights, or for how they fly (arriving, departing, taking
# off, landing, IFR), takes the kind before it: "TO ALL TRANSIENT ACFT AND OPS" is transient
# operations, "TO MIL ARR AND DEP" military departures, "TO TRANSIENT VFR AND IFR ACFT" transient
# IFR flights, never every one; "TO ARR AND DEP" and "TO VFR AND IFR ACFT" have no kind before
# them, and are every departure and every IFR flight. One with its own "ALL" is its own: "TO HEL
# AND ALL ACFT" is every flight.
_ONLY_FLIGHTS = re.compile(
    rf"(?!ALL\b)(?:{_HOW}(?:\s+(?:OF\s+)?{_FLIGHT_WORD})?|{_FLIGHT_WORD})", re.I
)
# The words of the item before that go: its word for how they fly, and its words for flights
# ("TRANSIENT ACFT ARR" is "TRANSIENT", "VFR ARR" is "VFR", "TRANSIENT VFR" is "TRANSIENT").
_HOW_LAST = re.compile(rf"(?:(?:^|\s+){_HOW})?(?:(?:^|\s+){_FLIGHT_WORD})*$", re.I)
# Traffic that starts with words for every flight: "TO ALL", "TO ALL ACFT", "TO ALL TFC", "TO
# ACFT", every flight of a class airline flights belong to ("TO CIV ACFT", "TO NON MIL ACFT", "TO
# ALL FIXED WING ACFT", "TO JET ACFT", "TO DOMESTIC OPS"), every arrival or departure ("TO ARR",
# "TO ARR AND DEP", "TO ARR/DEP", "TO ALL TKOF AND LDG", "TO ALL INBOUND ACFT", "TO DEPARTING
# ACFT", as "TO ARR" and "TO DEP" are) and every IFR flight, which every airline flight is ("TO
# IFR OPS", "TO ALL IFR/VFR OPS"). What follows ("AND VEH", "SNOW REMOVAL") leaves it every
# flight unless it narrows it: a narrower kind (_NARROW_TRAFFIC), a size, weight, type or
# condition (_SIZE), or, after "ALL", words for a kind of aircraft before the word for them ("TO
# ALL BUSINESS JET ACFT", "TO ALL PART 91 OPS": as "TO BUSINESS JET ACFT" is, that kind).
_JOINED = r"\s*(?:\bAND\b|/|&)\s*"
_EVERY_CLASS = (
    r"(?:CIV(?:IL(?:IAN)?)?|NON[\s-]*MIL(?:ITARY)?|FIXED[\s-]*WING|(?:TURBO)?JETS?|DOMESTIC)"
)
_EVERY_CRAFT = (
    rf"(?:{_FLIGHT_WORD}|"
    rf"{_ARR}(?:{_JOINED}{_DEP})?|{_DEP}(?:{_JOINED}{_ARR})?|"
    rf"{_TKOF}(?:{_JOINED}{_LDG})?|{_LDG}(?:{_JOINED}{_TKOF})?|"
    rf"IFR(?:{_JOINED}VFR)?|VFR{_JOINED}IFR)"
)
# "TO NON PPR ACFT" is every flight not cleared in advance: "WITHOUT PPR" in other words. Words
# before the word for flights that leave none out are every flight too: "TO ALL AIR TRAFFIC", "TO
# ALL CIV AIR TRAFFIC", "TO ALL AERONAUTICAL OPS", "TO ALL TYPES OF ACFT", "TO ALL NON-EMERGENCY
# ACFT" or "TO NON-ESSENTIAL ACFT", as every airline flight is, and "TO GA AND ALL OTHER ACFT".
_EVERY_KIND = (
    r"(?:AIR|AERONAUTICAL|AVIATION|(?:TYPES|KINDS)\s+OF|NON[\s-]*EMERG\w*|NON[\s-]*ESSENTIAL|"
    r"OTHER)"
)
_EVERY_TRAFFIC = re.compile(
    rf"^(?:ALL\s+)?(?:NON[\s-]*PPR\s+)?(?:{_EVERY_CLASS}\s+)?(?:{_EVERY_KIND}\s+)?"
    rf"(?:{_EVERY_CLASS}\s+)?{_EVERY_CRAFT}\b"
    r"(?:\s+OPS\b)?"
    r"(?P<after>.*)$"
    r"|^ALL\b(?P<kind>.*)$",
    re.I | re.S,
)
# A class by itself ("TO CIV", "TO ALL FIXED WING") is every flight of it. Before "AND" it takes
# the words the last item names its aircraft with: "TO CIV AND MIL ACFT" is civil aircraft and
# military ones, "TO FIXED WING AND ROTARY WING ACFT" fixed-wing aircraft and rotorcraft, "TO ALL
# CIV AND MIL HEL" civil helicopters and military ones.
_BARE_CLASS = re.compile(rf"(?:ALL\s+)?{_EVERY_CLASS}", re.I)
_FIRST_KIND = re.compile(r"^(?:ALL\s+)?(?:(?:FIXED|ROTARY)[\s-]*WING|NON[\s-]*\w+|\S+)\s*", re.I)
_CRAFT = re.compile(rf"\b{_EVERY_CRAFT}\b", re.I)
# Words after every flight that leave only some of it: a size or weight ("ACFT WINGSPAN MORE
# THAN 118FT", "ACFT 12500LBS AND ABV", "ACFT GTR THAN 12500LBS", "ACFT MAX GW 12500LBS", "ALL
# HEAVY ACFT", "ALL ADG V ACFT"), a type ("ALL A380 ACFT", "ALL F-35 OPS", "ACFT TYPE B747"; never
# a taxiway's or a runway's name, "TWY B12", "RWY09") or a condition ("ACFT WITH", "ACFT
# WITHOUT"; never "IN CONJUNCTION WITH", "COORD WITH" or "WITH PPR", which _NOT_CONDITION says).
_SIZE = re.compile(
    r"\b(?:WITH|WITHOUT|MORE|LESS|OVER|UNDER|GREATER|GTR|ABOVE|ABV|BELOW|BLW|EXCEED\w*|EXCESS|"
    r"LARGER|SMALLER|WINGSPANS?|WING\s+SPANS?|WT|WEIGHT|GW|MTOW|MGTOW|MAX\w*|LBS?|KGS?|LENGTH|"
    r"HEIGHT|INDEX|HEAVY|LARGE|SMALL|LIGHT|MEDIUM|SUPER|WIDE[\s-]*BODY|ADG|GROUP|TYPE)\b"
    r"|\d[\d,.]*\s*(?:LBS?|KGS?|FT|M|TONS?)\b"
    r"|(?<!TWY )(?<!RWY )\b(?!(?:RWY|TWY|RY)\d)[A-Z]{1,3}-?\d{2,4}[A-Z]?\b",
    re.I,
)
# "WITH" in words that are no condition of the aircraft: "IN CONJUNCTION WITH VIP MOVEMENT",
# "COORD WITH AMGR", "IN ACCORDANCE WITH" (IAW), and a clearance ("WITH PPR", "WITH PRIOR
# APPROVAL", "EXC PPR" in other words); nor is a type or size of any or every kind ("OF ANY
# TYPE", "OF ALL TYPES").
_NOT_CONDITION = re.compile(
    r"\b(?:IN\s+CONJUNCTION|COORD\w*|(?:IN\s+)?ACCORDANCE|COMPLIANCE)\s+WITH\b"
    rf"|\bWITH\s+{_CLEARANCE}\b"
    r"|\bOF\s+(?:ANY|ALL|EVERY)\s+(?:TYPES?|KINDS?|SIZES?)\b",
    re.I,
)
# Something out of service is the closure's reason, not a size: "TO ALL ACFT RWY EDGE LIGHT OTS",
# "TO ALL ACFT ARFF INDEX NOT AVBL".
_OUT_OF_SERVICE = re.compile(
    r"\b(?:LIGHTS?|LIGHTING|INDEX)\s+(?:NOT\s+(?:AVBL|AVAILABLE)|UNAVBL|UNAVAILABLE|OTS|U/S|"
    r"INOP\w*|OUT\s+OF\s+SERVICE)(?!\w)",
    re.I,
)
# A fire and rescue index of A or B (or higher) is nearly every airline flight, not a size.
_EVERY_INDEX = re.compile(
    r"\bARFF\s+INDEX\s+[AB]\b(?:\s+OR\s+(?:HIGHER|ABOVE|GREATER|MORE))?", re.I
)
# So is a count of passenger seats from 31 or fewer up ("WITH MORE THAN 30 PSGR SEATS", "WITH 10
# OR MORE PAX SEATS"): the counts the FAA's own rules for airline flights use; a larger count is
# a size.
_EVERY_SEATS = re.compile(
    r"\b(?:WITH\s+)?(?:(?:MORE|GREATER)\s+THAN\s+|OVER\s+|ABOVE\s+|ABV\s+)?"
    r"(?:[1-9]|[12]\d|3[01])\s+(?:OR\s+MORE\s+)?(?:PSGR|PASSENGER|PAX)\s+SEATS?\b"
    r"(?:\s+OR\s+MORE\b)?",
    re.I,
)
# Traffic words that name airline flights: scheduled (never "NON SKED", "UNSKED", "UN SKED" or
# "UN-SKED"), air carrier and passenger flights.
_NOT_SCHEDULED_BEFORE = r"(?<!NON )(?<!NON-)(?<!UN )(?<!UN-)"
_AIRLINE_TRAFFIC = re.compile(
    rf"{_NOT_SCHEDULED_BEFORE}\b(?:SKED|SCHEDULED)\b|\bACR\b|\bAIR\s*CARRIERS?\b|"
    r"\bPART\s*121\b|\bPSGR\b|\bPASSENGER\b|\bPAX\b|\bAIRLINES?\b",
    re.I,
)
# A whole airline flights belong to, as an exception names it ("EXC CIV ACFT", "EXC NON MIL
# ACFT", "EXC IFR OPS"): the flights it leaves flying are airline flights too. The item must be
# that whole and nothing more ("EXC CIV MEDEVAC", "EXC CIVIL AIR PATROL", "EXC IFR MEDEVAC", "EXC
# JET FUEL DELIVERY" and "EXC CIV ACFT WITH PPR" leave some of it alone), once its tail is cut:
# the notice's span or hours, or its daily word, after it, or the runway it is on ("EXC LDG AND
# TKOF ON RWY 09/27") (_ITEM_TAIL).
_AIRLINE_WHOLE = re.compile(rf"(?:ALL\s+)?(?:{_EVERY_CLASS}|IFR)(?:\s+{_FLIGHT_WORD})?", re.I)
_ITEM_TAIL = re.compile(r"\s+(?:\d|DLY\b|DAILY\b|ON\s+(?:RWYS?|RY)\b).*$", re.I | re.S)
# Scheduled by itself, beside non-scheduled ("SKED NON SKED", "SKED AND UNSKED"): SKED is airline
# flights whatever non-scheduled ones are beside it.
_SCHEDULED = re.compile(rf"{_NOT_SCHEDULED_BEFORE}(?<!UN)\b(?:SKED|SCHEDULED)\b", re.I)
_NON_SCHEDULED = re.compile(r"\b(?:NON|UN)[\s-]*(?:SKED|SCHEDULED)\b", re.I)
# Traffic words that name one kind of flight that is never an airline's scheduled one: the
# non-scheduled (NON SKED ACR, NON PART 121, ACFT NOT AIR CARRIER, ACFT NOT ENGAGED IN SKED ACR
# OPS), transient, general aviation, charter, private, corporate, business and air taxi, Part 91,
# cargo, international, military (never "NON MIL", which is every civil flight), rotorcraft and
# other craft, piston, turboprop and single-engine aircraft, those with no radio, VFR alone (never
# "IFR AND VFR" or "IFR/VFR"), parachute jumping, training and pattern work, parking, flights
# diverted from elsewhere ("ACR DIV": a full ramp in a storm; the airport's own flights go), and
# flights for hire (charter and air taxi work, as such a notice means it; read either way, it is
# left open, as a wrong "Airport closed" costs more than a missed one).
# An item with any of them is that traffic alone, whatever else it names (TO ALL NON SKED ACFT, TO
# TRANSIENT PSGR CHARTER); an exception with one in an item does not let airline flights in, save
# for diverted flights (_DIVERTED).
_NARROW_TRAFFIC = re.compile(
    r"\b(?:NON|NOT(?:\s+ENGAGED\s+IN)?|OTHER\s+THAN)[\s-]*"
    r"(?:SKED|SCHEDULED|ACR|AIR\s*CARRIERS?|PART\s*121)\b|"
    r"\bUN[\s-]*(?:SKED|SCHEDULED)\b|\bTRANSIENT\b|\bGA\b|\bGENERAL\s+AVIATION\b|\bCHARTERS?\b|"
    r"\bPRIVATE\b|\bCORPORATE\b|\bBUSINESS\b|\bAIR\s+TAXI\b|\bPART\s*91\b|\bCARGO\b|\bINTL\b|"
    r"\bINTERNATIONAL\b|(?<!NON )(?<!NON-)\bMIL(?:ITARY)?\b|\bHEL\b|\bHELICOPTERS?\b|"
    r"\bROTORCRAFT\b|\bROTARY[\s-]*WING\b|\bVTOL\b|\bUAS\b|\bDRONES?\b|\bUNMANNED\b|"
    r"\bPISTONS?\b|\bRECIP\w*|\bTURBOPROPS?\b|\bSINGLE[\s-]*ENG\w*|\bNORDO\b|"
    r"(?<!IFR AND )(?<!IFR/)(?<!IFR / )(?<!IFR & )(?<!IFR&)\bVFR\b(?!\s*(?:AND\b|/|&)\s*IFR\b)|"
    r"\bPJE\b|\bPARACHUTE\b|\bTNG\b|\bTRAINING\b|\bPRACTICE\b|\bSTUDENT\b|\bTOUCH\s+AND\s+GO\b|"
    r"\bTGL\b|\bPATTERN\b|\bAEROBATIC\w*|\bBANNER\b|\bGLIDERS?\b|\bBALLOONS?\b|\bSEAPLANES?\b|"
    r"\bULTRALIGHTS?\b|\bPARKING\b|\bHIRE\b|\bTOURS?\b|"
    r"\bDIV\b|\bDIVERSIONS?\b|\bDIVERT(?:S|ED|ING)?\b",
    re.I,
)
# Diverted flights named beside the airline flights an exception lets in ("EXC SKED ACR NO DIV",
# "EXC SKED ACR DIV PPR", "EXC ACR DIV") say no more of those: the airport is open to them.
_DIVERTED = re.compile(r"\bDIV\b|\bDIVERSIONS?\b|\bDIVERT(?:S|ED|ING)?\b", re.I)
_EXCEPT = re.compile(rf"\b{_EXC}\b(?P<what>.*)", re.I | re.S)
# A sentence's end: a full stop or semicolon before a space or the end ("12.5 TONS" is no end).
_SENTENCE_END = re.compile(r"\s*[.;](?:\s|$)")
# The items of an exception: "EXC SKED ACR AND MIL" is two ("TOUCH AND GO" is one).
_ITEMS = re.compile(r"\s*(?:,|;|/|\bAND\b(?!\s+GO\b)|\bOR\b)\s*", re.I)
# An exception that keeps a runway open ("RWY ALL CLSD EXC RWY 09/27"): the airport is open.
_OPEN_RUNWAY = re.compile(r"^RWYS?\s+\d", re.I)
# One way of a whole airline flights belong to, in an exception ("EXC ARR", "EXC IFR DEP", "EXC
# ALL CIV TKOF"): with the other way beside it ("EXC IFR ARR AND DEP", "EXC IFR ARR/DEP", "EXC
# LDG AND TKOF") it lets airline flights in, as "EXC IFR OPS" does; one way alone leaves them
# closed the other way, as "CLSD TO DEP" is. A way alone after "AND" takes the kind before it
# ("EXC MIL ARR AND DEP" is military flights alone).
_ONE_WAY = re.compile(
    rf"(?P<whole>(?:ALL\s+)?(?:(?:{_EVERY_CLASS}|IFR)\s+)?(?:{_FLIGHT_WORD}\s+)?)"
    rf"(?:(?P<arr>{_ARR}|{_LDG})|{_DEP}|{_TKOF})(?:\s+(?:OF\s+)?{_FLIGHT_WORD})?",
    re.I,
)
# A word for aircraft: a notice with no "TO" names its traffic only with one (_CLOSED_NAMED). Air
# carriers are aircraft too ("AD AP CLSD NON SKED ACR").
_AIRCRAFT = re.compile(
    rf"\b(?:{_FLIGHT_WORD}|HEL|HELICOPTERS?|ROTORCRAFT|GLIDERS?|BALLOONS?|SEAPLANES?|"
    r"ULTRALIGHTS?|UAS|DRONES?|VTOL|ACR|AIR\s*CARRIERS?)\b",
    re.I,
)
# The notice's own span, YYMMDDHHMM to YYMMDDHHMM (an end may be estimated, "EST", or "PERM").
_SPAN = re.compile(r"\b(\d{10})-(\d{10}|PERM)(?:EST)?\b", re.I)
# Hours of the day in UTC, "0500-1300" (never a part of the span's 10-digit times).
_HOURS = re.compile(r"(?<![\d-])(\d{4})-(\d{4})(?!\d)")
# Hours each day: "DLY 0500-1300", "0500-1300 DLY" or "DAILY 0500-1300"; hours without a word
# for each day, or any other schedule (weekdays, sunrise, night), are not read.
_DAILY = re.compile(r"\b(?:DLY|DAILY)\b", re.I)
_SCHEDULE = re.compile(
    r"\b(?:MON|TUE|WED|THU|FRI|SAT|SUN|SR|SS|EVERY|WKEND|WEEKDAYS?|NGT|NIGHT)\b", re.I
)


def _notam_time(text: str) -> datetime | None:
    try:
        return datetime.strptime(text, "%y%m%d%H%M").replace(tzinfo=UTC)
    except ValueError:
        return None


def _in_daily(start: str, end: str, now: datetime) -> bool | None:
    """Whether ``now`` (UTC) is within the daily hours ``start``-``end`` (HHMM, either may run
    past midnight); ``None`` when they are not clock times."""
    first, last = int(start), int(end)
    if first % 100 > 59 or last % 100 > 59 or first > 2400 or last > 2400:  # noqa: PLR2004
        return None
    at = now.hour * 100 + now.minute
    return first <= at < last if first <= last else (at >= first or at < last)


def closes_to_airlines(reason: str | None, now: datetime) -> bool:
    """Whether an FAA closure notice closes the airport to airline flights at ``now``.

    The airport must be closed in words ("AD AP CLSD", "AP CLSD", "AIRPORT CLOSED"; a runway
    closing is not the airport's), and then:

    * "CLSD TO <traffic>" closes it to that traffic alone, the traffic ending at its exception,
      what it includes ("INCLUDING"), its reason ("DUE", "FOR"; never what flights come for
      where it ends the traffic: "TO ALL ACFT FOR TNG", "FOR PARKING" or "FOR HIRE" is that
      traffic alone, "FOR TRAINING EXERCISE" or "FOR PARKING LOT CONSTRUCTION" a reason), whom to
      call ("CTC"), its work ("WIP"), a clearance ("WITHOUT PPR", "WITHOUT PRIOR APPROVAL",
      "WITHOUT AMGR APPROVAL", "WITHOUT FAA APPROVAL", as "EXC PPR"), its hours, its dates or
      the sentence's end.
      Traffic named with no "TO" ("CLSD TRANSIENT ACFT", "CLSD FOR HEL OPS", "CLSD ACFT MORE THAN
      12500 LBS") is read as after "TO" where it names aircraft of a narrower kind or a size and
      ends with them, before its first comma; any other words there are the closure's reason
      ("CLSD FOR SNOW REMOVAL", "CLSD SNOW REMOVAL, GA ACFT CTC FBO", "CLSD HEL CRASH ON RWY",
      "CLSD MEDEVAC HEL ONLY"); air carriers are aircraft ("CLSD NON SKED ACR"). Its items
      ("AND", "&") are each closed, and it counts when one of them is every flight or airline
      flights (scheduled, air carrier, passenger) and names no narrower kind ("TO ALL CIV AND MIL
      ACFT", "TO SKED AND NON SKED ACFT"). A later item that is only a word for flights or for
      how they fly takes the kind before it ("TO MIL ARR AND DEP", "TO TRANSIENT VFR AND IFR
      ACFT" are military and transient flights alone; "TO HEL AND ALL ACFT", with its own "ALL",
      is every flight), a class by itself before "AND" the last
      item's aircraft ("TO CIV AND MIL ACFT" is every civil aircraft, "TO ALL CIV AND MIL HEL"
      helicopters alone), and a size after the last item is every item's ("TO ALL CIV AND MIL ACFT
      OVER 12500LBS", "TO ARR AND DEP ACFT MORE THAN 12500LBS" do not count). Every flight is an
      item that starts with words for it ("TO ALL", "TO ALL ACFT", "TO ACFT", "TO CIV", "TO CIV
      ACFT", "TO NON MIL ACFT", "TO JET ACFT", "TO NON PPR ACFT", "TO ARR", "TO ALL INBOUND
      ACFT", "TO DEPARTING ACFT", "TO ARR/DEP", "TO ALL TKOF AND LDG", "TO IFR OPS", "TO ALL
      IFR/VFR OPS", "TO ALL AIR TRAFFIC", "TO ALL CIV AIR TRAFFIC", "TO ALL TYPES OF ACFT", "TO
      NON-EMERGENCY ACFT", "TO GA AND ALL OTHER ACFT") and goes on with nothing that narrows it
      ("TO ALL ACFT AND VEH", "TO ALL ACFT SNOW REMOVAL", "TO ALL ACFT COORD WITH AMGR", "TO ALL
      ACFT OF ANY TYPE", "TO ALL ACFT RWY EDGE LIGHT OTS", "TO ALL ACFT ARFF INDEX NOT AVBL" are
      every flight: something out of service is no size). Every takeoff
      or every landing is every departure or arrival ("TO TKOF", "TO ALL LDG"), as "TO DEP" and
      "TO ARR" are. "TO V-22 VTOL", "TO ALL
      TRANSIENT ACFT", "TO ALL HEL", "TO ROTARY WING ACFT", "TO ALL PART 91 OPS", "TO NON SKED ACR
      OPS", "TO ALL AIR TOURS" or "TO TRANSIENT PSGR CHARTER" do not count, nor does a closure to
      aircraft of a size,
      weight, type or condition ("TO ACFT WINGSPAN MORE THAN 118FT", "TO ACFT 12500LBS AND ABV",
      "TO ALL A380 ACFT", "TO ACR ACFT WITH WINGSPAN GREATER THAN 171FT", "TO SKED ACR WITH MORE
      THAN 50 PSGR SEATS"): some airline flights may still fly. Passenger seats from 31 or fewer
      up ("WITH MORE THAN 30 PSGR SEATS") are airline flights, not a size.
    * An exception for airline flights ("EXC SKED", "EXC ACR", "EXC SKED NON SKED AND MIL
      ACFT"), for a whole they belong to and nothing more ("EXC CIV ACFT", "EXC NON MIL ACFT",
      "EXC IFR OPS"; never "EXC CIV MEDEVAC" or "EXC CIV ACFT WITH PPR"), for both ways of such a
      whole ("EXC IFR ARR AND DEP", "EXC LDG AND TKOF", on a runway too, "EXC LDG AND TKOF ON RWY
      09/27"; one way alone, "EXC IFR ARR", leaves the other closed) or for a runway ("RWY ALL
      CLSD EXC RWY 09/27") leaves them flying: not
      counted. Any other exception keeps it closed to them: "CLSD EXC PPR" is closed to every
      flight not cleared in advance, and airline schedules do not fly on such a clearance; nor do
      they on "EXC LIFEGUARD", "EXC EMERG", "EXC NON SKED ACR" or "EXC UN-SKED ACR". "WITH NO
      EXCEPTIONS" is none. An exception ends at its sentence's end ("EXC SKED ACR. GA ACFT CTC
      FBO" lets scheduled carriers in), and any run of spaces reads as one.
    * Its own span (YYMMDDHHMM-YYMMDDHHMM) must hold ``now``, and its daily hours ("DLY
      0500-1300", "0500-1300 DLY", UTC) too. Only those are read: hours without a word for each
      day, several hours, and weekday lists and ranges ("SAT SUN", "MON-FRI"), sunrise or night
      are not, and a closure that cannot be placed in time is never said as now.
    """
    # One space for any run of them: the readers' lookaheads are slow on long runs.
    closed = _AIRPORT_CLOSED.search(re.sub(r"\s+", " ", reason or ""))
    if closed is None:
        return False
    rest = closed.group("rest")
    return _to_airlines(rest) and _in_force(rest, now)


def _narrow(words: str) -> bool:
    """Whether words name a kind of flight narrower than airline flights (_NARROW_TRAFFIC);
    scheduled ones by themselves are not narrowed by the non-scheduled beside them ("SKED NON
    SKED", "SKED AND UNSKED"), but are by any other kind ("SKED MIL")."""
    if _SCHEDULED.search(words):
        words = _NON_SCHEDULED.sub(" ", words)
    return _NARROW_TRAFFIC.search(words) is not None


def _sized(words: str) -> bool:
    """Whether words leave aircraft of a size, weight, type or condition alone (_SIZE): a fire
    index of A or B, or passenger seats from 31 or fewer up, are nearly every airline flight, and
    "WITH" that is no condition (_NOT_CONDITION) is none."""
    for every in (_EVERY_INDEX, _EVERY_SEATS, _NOT_CONDITION, _OUT_OF_SERVICE):
        words = every.sub(" ", words)
    return _SIZE.search(words) is not None


def _lets_airlines_in(what: str) -> bool:
    """Whether an exception's words let airline flights in: one of its items names them, or is
    wholly a whole they belong to, and names no narrower kind ("SKED ACR", "AIR CARRIER", "SKED
    NON SKED", "CIV ACFT", "NON MIL ACFT"; never "NON SKED ACR", "SKED MIL" or "CIV MEDEVAC"), its
    items are both ways of such a whole ("IFR ARR AND DEP", "LDG AND TKOF": _ONE_WAY), or it keeps
    a runway open. Diverted flights beside airline ones narrow nothing here (_DIVERTED)."""
    arrivals = departures = False
    # Whether the item before was one way of a whole, whose kind a way alone after it takes.
    whole_before = True
    for words in _ITEMS.split(re.sub(r"\s+", " ", what).strip()):
        item = words.strip(" .:;,-")
        if _OPEN_RUNWAY.match(item):
            return True
        cut = _ITEM_TAIL.sub("", item).strip(" .:;,-")
        whole = _AIRLINE_WHOLE.fullmatch(cut)
        # "X" and not a space: "NON DIV ACR" is no "NON ACR".
        kinds = _DIVERTED.sub("X", item)
        if (_AIRLINE_TRAFFIC.search(item) or whole) is not None and not _narrow(kinds):
            return True
        way = _ONE_WAY.fullmatch(cut)
        whole_before = way is not None and (way.group("whole") != "" or whole_before)
        if whole_before and way is not None:
            arrivals |= way.group("arr") is not None
            departures |= way.group("arr") is None
    return arrivals and departures


def _every_flight(traffic: str) -> bool:
    """Whether one item of "CLSD TO <traffic>" is every flight: it starts with words for every
    flight, and what follows names no size, weight, type or condition, nor, after a bare "ALL",
    a kind of aircraft before the word for them ("ALL BUSINESS JET ACFT")."""
    if _BARE_CLASS.fullmatch(traffic):
        return True
    every = _EVERY_TRAFFIC.match(traffic)
    if every is None:
        return False
    after = every.group("after")
    if after is None:
        after = every.group("kind")
        if _CRAFT.search(after):
            return False
    return not _sized(after)


def _closes_item(item: str) -> bool:
    """Whether one item of "CLSD TO <traffic>" closes the airport to airline flights: it names
    no narrower kind, and is every flight or names airline flights of no size."""
    if _narrow(item):
        return False
    return _every_flight(item) or (_AIRLINE_TRAFFIC.search(item) is not None and not _sized(item))


def _items(traffic: str) -> list[str]:
    """The items of "CLSD TO <traffic>" ("AND", "&"), each in full: a later item that is only a
    word for flights or for how they fly takes the kind before it (_ONLY_FLIGHTS: "TO MIL ARR AND
    DEP" is military arrivals and military departures), and a class by itself before "AND" the
    words the last item names its aircraft with (_BARE_CLASS: "TO CIV AND MIL ACFT" is civil
    aircraft and military aircraft)."""
    items = _TO_ITEMS.split(traffic)
    whole: list[str] = []
    for index, item in enumerate(items):
        if index > 0 and _ONLY_FLIGHTS.fullmatch(item):
            whole.append(f"{_HOW_LAST.sub('', whole[-1])} {item}".strip())
        elif index < len(items) - 1 and _BARE_CLASS.fullmatch(item):
            whole.append(f"{item} {_FIRST_KIND.sub('', items[-1], count=1)}".strip())
        else:
            whole.append(item)
    return whole


def _some_flights(traffic: str) -> bool:
    """Whether "CLSD TO <traffic>" leaves airline flights flying: a size after its last item is
    every item's ("TO ALL CIV AND MIL ACFT OVER 12500LBS", "TO ARR AND DEP ACFT MORE THAN
    12500LBS"), and otherwise no item of it closes the airport to them."""
    items = _items(re.sub(r"\s+", " ", traffic).strip())
    if len(items) > 1 and _sized(items[-1]):
        return True
    return not any(_closes_item(item) for item in items)


def _named_traffic(words: str) -> str:
    """The words after "CLSD" with no "TO" that may name its traffic: up to the first comma
    (_COMMA), unless the words before it are kinds alone ("TRANSIENT, GA AND MIL ACFT" is one
    list)."""
    clauses = _COMMA.split(words)
    traffic = clauses[0]
    for clause in clauses[1:]:
        if not _narrow(traffic) or not _KINDS_ALONE.fullmatch(_NARROW_TRAFFIC.sub(" ", traffic)):
            break
        traffic = f"{traffic}, {clause}"
    return traffic


def _ends_with_aircraft(words: str) -> bool:
    """Whether words name aircraft and end with them: after the last word for them, nothing, or
    only a size, how they fly or what they come for (_NAMED_TAIL)."""
    ends = [found.end() for found in _AIRCRAFT.finditer(words)]
    if not ends:
        return False
    tail = words[ends[-1] :]
    return _NAMED_TAIL.fullmatch(tail) is not None or _sized(tail)


def _to_airlines(rest: str) -> bool:
    """Whether the words after "CLSD" leave the airport closed to airline flights."""
    rest = _NO_EXCEPTIONS.sub(" ", rest)
    to = _CLOSED_TO.match(rest)
    if to is not None:
        if _some_flights(to.group("traffic")):
            return False
    else:
        # Traffic named with no "TO": aircraft of a narrower kind or a size are that traffic
        # alone, as after "TO"; any other words are the closure's reason.
        named = _CLOSED_NAMED.match(rest)
        traffic = "" if named is None else _named_traffic(named.group("traffic"))
        if (
            _ends_with_aircraft(traffic)
            and (_narrow(traffic) or _sized(traffic))
            and _some_flights(traffic)
        ):
            return False
    exception = _EXCEPT.search(rest)
    # The exception ends at its sentence's end, as the traffic does ("EXC SKED ACR. GA ACFT CTC
    # FBO" lets scheduled carriers in alone).
    return exception is None or not _lets_airlines_in(
        _SENTENCE_END.split(exception.group("what"), maxsplit=1)[0]
    )


def _in_force(rest: str, now: datetime) -> bool:
    """Whether the closure's own span and daily hours hold ``now``; any other schedule cannot be
    read against now, and is never said as now."""
    span = _SPAN.search(rest)
    if span is not None:
        start = _notam_time(span.group(1))
        end = None if span.group(2).upper() == "PERM" else _notam_time(span.group(2))
        if start is None or now < start or (end is not None and now >= end):
            return False
    if _SCHEDULE.search(rest):
        return False
    hours = _HOURS.findall(rest)
    if not hours:
        return True
    if len(hours) > 1 or _DAILY.search(rest) is None:
        return False
    first, last = hours[0]
    return _in_daily(first, last, now) is True


MINUTES_MAX: Final = 1440
"""The longest delay published (a day); a longer one is not believed and not read."""
VISIBILITY_MAX: Final = 100.0
"""Miles: a report's visibility beyond this (or below 0) is not believed and not read."""
GUST_MAX: Final = 200
"""Knots: a gust or wind beyond this (or below 0) is not believed and not read."""

CEILING_MAX: Final = 100_000.0
"""Feet: a cloud base beyond this (or below 0) is not read."""
_CEILINGS: Final = ("BKN", "OVC", "OVX", "VV")


CLOCK_BEHIND: Final = timedelta(days=7)
CLOCK_AHEAD: Final = timedelta(minutes=10)
"""A source's time is read only from :data:`CLOCK_BEHIND` before the pass's clock to this
after it (:func:`on_clock`): a time after the pass is no report yet, and would show as current
what is not."""

_DROPPED: ContextVar["Counter[str] | None"] = ContextVar("dropped", default=None)


@contextmanager
def counting() -> Iterator["Counter[str]"]:
    """Count, while inside, the values read as none for being out of range (``values``) and the
    times dropped for being off the pass's clock (``times``): the source's warning line."""
    counts: Counter[str] = Counter()
    token = _DROPPED.set(counts)
    try:
        yield counts
    finally:
        _DROPPED.reset(token)


def _dropped(what: str, count: int = 1) -> None:
    counts = _DROPPED.get()
    if counts is not None and count:
        counts[what] += count


def within(value: float | None, high: float) -> float | None:
    """``value`` when it lies in 0 to ``high``, else ``None`` (and counted, :func:`counting`): a
    number out of the published range is read as no number, never as a wrong one, and never
    stops the pass."""
    if value is None:
        return None
    if 0 <= value <= high:
        return value
    _dropped("values")
    return None


def on_clock(at: datetime | None, now: datetime) -> datetime | None:
    """``at`` when it lies from :data:`CLOCK_BEHIND` before ``now`` to :data:`CLOCK_AHEAD`
    after it, else ``None`` (and counted, :func:`counting`)."""
    if at is None:
        return None
    if now - CLOCK_BEHIND <= at <= now + CLOCK_AHEAD:
        return at
    _dropped("times")
    return None


def minutes_of(text: str | None) -> int | None:
    """``1 hour and 16 minutes`` as 76; ``None`` when there is no duration or it is longer than
    :data:`MINUTES_MAX`."""
    if not text:
        return None
    match = _DURATION.search(text.strip())
    if match is None or not any(match.groups()):
        return None
    hours, minutes = match.groups()
    total = int(hours or 0) * 60 + int(minutes or 0)
    return int(value) if (value := within(total, MINUTES_MAX)) is not None else None


def _plain(reason: str | None) -> str:
    text = re.sub(r"\s+", " ", reason or "").strip()
    text = re.sub(r"[^A-Za-z0-9 /:().,-]", "", text)
    return text[:WHY_LENGTH]


_WHY_WORDS: Final = (
    (
        FlightsProgramWhy.WEATHER,
        re.compile(
            r"\bWX\b|WEATHER|SNOW|ICE|ICING|THUNDER|\bTSTM|\bTS\b|WIND|FOG|CEILING|\bCIG|VISIB|"
            r"\bLOW\b|RAIN|STORM|HURRICANE|DEICING",
            re.IGNORECASE,
        ),
    ),
    (FlightsProgramWhy.RUNWAY, re.compile(r"RUNWAY|\bRWY|CONSTRUCTION|\bCONST\b", re.I)),
    (FlightsProgramWhy.EQUIPMENT, re.compile(r"EQUIPMENT|\bEQUIP|OUTAGE|\bEQ\b", re.I)),
    (FlightsProgramWhy.VOLUME, re.compile(r"VOLUME|\bVOL\b|DEMAND|\bTM INITIATIVES", re.I)),
)


def why_kind(reason: str | None) -> FlightsProgramWhy:
    """The kind of an FAA reason (``WX:Snow/Ice``, ``Volume:Volume``, ``TM Initiatives:MIT:WX``):
    the first kind whose words it names, weather first; ``OTHER`` for none (the raw text is kept
    in the archive only, never published)."""
    text = reason or ""
    for kind, words in _WHY_WORDS:
        if words.search(text):
            return kind
    return FlightsProgramWhy.OTHER


_ZONE_HOURS: Final = {
    "EST": -5,
    "EDT": -4,
    "CST": -6,
    "CDT": -5,
    "MST": -7,
    "MDT": -6,
    "PST": -8,
    "PDT": -7,
    "AKST": -9,
    "AKDT": -8,
    "HST": -10,
    "AST": -4,
    "UTC": 0,
    "GMT": 0,
    "Z": 0,
}
_LOCAL_CLOCK = re.compile(r"\b(\d{1,2})(?::(\d{2}))?\s*([AaPp])\.?\s*[Mm]\.?\s*([A-Z]{1,4})\b")
_UTC_CLOCK = re.compile(r"\b(\d{1,2}):?(\d{2})\s*(UTC|GMT|Z)\b")


def _next_at(now: datetime, hour: int, minute: int, offset: int) -> datetime:
    """The moment nearest ``now`` (within 12 hours either way) whose clock at UTC ``offset``
    hours reads ``hour:minute``: a program's end is hours away at most, and one just past is
    kept as written, never moved to the next day."""
    local = now.astimezone(UTC) + timedelta(hours=offset)
    moment = local.replace(hour=hour, minute=minute, second=0, microsecond=0) - timedelta(
        hours=offset
    )
    half = timedelta(hours=12)
    while moment - now > half:
        moment -= timedelta(days=1)
    while now - moment > half:
        moment += timedelta(days=1)
    return moment


def _when(text: str | None, now: datetime) -> datetime | None:
    """An FAA end time as an instant: ``8:00 pm EST`` (a 12-hour clock in a US zone, as the FAA
    writes it), ``2230 UTC`` or ``Nov 21 at 22:30 UTC.``: the clock time nearest ``now``
    (:func:`_next_at`). ``None`` for any other form: a time that cannot be read is never
    guessed."""
    if not text:
        return None
    local = _LOCAL_CLOCK.search(text)
    if local is not None:
        hour, minute = int(local.group(1)), int(local.group(2) or 0)
        zone = _ZONE_HOURS.get(local.group(4).upper())
        if zone is None or not 1 <= hour <= 12 or minute > 59:  # noqa: PLR2004 - a 12-hour clock
            return None
        hour = hour % 12 + (12 if local.group(3).lower() == "p" else 0)
        return _next_at(now, hour, minute, zone)
    clock = _UTC_CLOCK.search(text)
    if clock is None:
        return None
    hour, minute = int(clock.group(1)), int(clock.group(2))
    if hour > 23 or minute > 59:  # noqa: PLR2004 - a clock
        return None
    return _next_at(now, hour, minute, 0)


def read_faa(data: bytes, now: datetime) -> tuple[datetime, list[Program]]:  # noqa: PLR0912
    """The FAA status: when the FAA wrote it, and its programs at airports.

    Raises:
        InputError: the bytes are not the status XML.
    """
    try:
        root = ET.fromstring(data)  # noqa: S314 - see the import
    except ET.ParseError as error:
        raise InputError(f"FAA status: {error}") from error
    if root.tag != "AIRPORT_STATUS_INFORMATION":
        raise InputError(f"FAA status: unexpected root {root.tag}")
    written = root.findtext("Update_Time")
    try:
        at = datetime.strptime(written or "", "%a %b %d %H:%M:%S %Y GMT").replace(tzinfo=UTC)
    except ValueError as error:
        raise InputError(f"FAA status: no update time ({written!r})") from error
    if on_clock(at, now) is None:
        raise InputError(f"FAA status: its update time {at:%Y-%m-%dT%H:%M:%SZ} is off the clock")
    programs: list[Program] = []
    closed: set[tuple[str, FlightsProgram]] = set()
    for kind in root.findall("Delay_type"):
        name = (kind.findtext("Name") or "").lower()
        for item in (element for group in kind if group.tag != "Name" for element in group):
            code = (item.findtext("ARPT") or "").strip().upper()
            if not re.fullmatch(r"[A-Z0-9]{3}", code):
                continue
            reason = item.findtext("Reason")
            if "ground stop" in name:
                programs.append(
                    Program(
                        code,
                        FlightsProgram.GROUND_STOP,
                        None,
                        _when(item.findtext("End_Time"), now),
                        _plain(reason),
                    )
                )
            elif "ground delay" in name:
                programs.append(
                    Program(
                        code,
                        FlightsProgram.GROUND_DELAY,
                        minutes_of(item.findtext("Avg")),
                        None,
                        _plain(reason),
                    )
                )
            elif "arrival/departure" in name:
                for leg in item.findall("Arrival_Departure"):
                    program = (
                        FlightsProgram.ARRIVAL_DELAY
                        if leg.get("Type", "").lower().startswith("arr")
                        else FlightsProgram.DEPARTURE_DELAY
                    )
                    programs.append(
                        Program(
                            code, program, minutes_of(leg.findtext("Max")), None, _plain(reason)
                        )
                    )
            elif "closure" in name:
                # One closed airport is one program, however many notices close it.
                if not closes_to_airlines(reason, now) or (code, FlightsProgram.CLOSED) in closed:
                    continue
                closed.add((code, FlightsProgram.CLOSED))
                programs.append(Program(code, FlightsProgram.CLOSED, None, None, ""))
            elif "deicing" in name:
                programs.append(Program(code, FlightsProgram.DEICING, None, None, _plain(reason)))
    return at, programs


ALERT_EVENTS: Final[dict[str, FlightsAlert]] = {
    "Winter Storm Warning": FlightsAlert.WINTER_STORM,
    "Lake Effect Snow Warning": FlightsAlert.WINTER_STORM,
    "Blizzard Warning": FlightsAlert.BLIZZARD,
    "Ice Storm Warning": FlightsAlert.ICE_STORM,
    "Winter Weather Advisory": FlightsAlert.WINTER_WEATHER,
    "Severe Thunderstorm Warning": FlightsAlert.SEVERE_THUNDERSTORM,
    "Tornado Warning": FlightsAlert.TORNADO,
    "High Wind Warning": FlightsAlert.HIGH_WIND,
    "Dense Fog Advisory": FlightsAlert.DENSE_FOG,
    "Hurricane Warning": FlightsAlert.HURRICANE,
    "Tropical Storm Warning": FlightsAlert.TROPICAL_STORM,
    "Extreme Cold Warning": FlightsAlert.EXTREME_COLD,
}


def _instant(text: object) -> datetime | None:
    if not isinstance(text, str):
        return None
    try:
        return datetime.fromisoformat(text).astimezone(UTC)
    except ValueError:
        return None


def read_alerts(
    data: bytes, places: Mapping[str, Iterable[str]], now: datetime
) -> tuple[datetime, dict[str, list[FlightsAlert]]]:
    """The alerts in effect now at each airport (``places``: airport code to its zone and county
    codes), and the time the list was updated.

    Raises:
        InputError: the bytes are not the alerts list.
    """
    try:
        document = json.loads(data)
        features = document["features"]
        updated = _instant(document.get("updated"))
    except (ValueError, KeyError, TypeError) as error:
        raise InputError(f"NWS alerts: {error}") from error
    if updated is None or not isinstance(features, list):
        raise InputError("NWS alerts: no update time")
    if on_clock(updated, now) is None:
        raise InputError(
            f"NWS alerts: their update time {updated:%Y-%m-%dT%H:%M:%SZ} is off the clock"
        )
    by_code: dict[str, set[str]] = {}
    for code, ugcs in places.items():
        for ugc in ugcs:
            if ugc:
                by_code.setdefault(ugc, set()).add(code)
    found: dict[str, set[FlightsAlert]] = {}
    for feature in features:
        props = feature.get("properties", {}) if isinstance(feature, dict) else {}
        alert = ALERT_EVENTS.get(str(props.get("event", "")))
        if alert is None or props.get("status") != "Actual":
            continue
        onset = _instant(props.get("onset")) or _instant(props.get("effective"))
        ends = _instant(props.get("ends")) or _instant(props.get("expires"))
        if (onset is not None and onset > now) or (ends is not None and ends <= now):
            continue
        for ugc in (props.get("geocode") or {}).get("UGC", []):
            for code in by_code.get(str(ugc), ()):
                found.setdefault(code, set()).add(alert)
    return updated, {code: sorted(alerts) for code, alerts in found.items()}


@dataclass(frozen=True, slots=True)
class Report:
    """An airport's latest weather report."""

    at: datetime
    kinds: tuple[FlightsKind, ...]
    visibility: float | None
    gust: int | None


def _kinds(
    wx: str, visibility: float | None, ceiling: int | None, wind: int | None, gust: int | None
) -> tuple[FlightsKind, ...]:
    kinds: list[FlightsKind] = []
    if re.search(r"FZRA|FZDZ|(^|\s)[-+]?PL", wx):
        kinds.append(FlightsKind.FREEZING_RAIN)
    if re.search(r"(^|\s)[-+]?(?:SH|TS)?(?:RA|DZ)?SN", wx):
        kinds.append(FlightsKind.SNOW)
    if "TS" in wx:
        kinds.append(FlightsKind.THUNDER)
    if (visibility is not None and visibility < 1) or (ceiling is not None and ceiling < 500):  # noqa: PLR2004
        kinds.append(FlightsKind.FOG)
    if (wind is not None and wind >= 30) or (gust is not None and gust >= 40):  # noqa: PLR2004
        kinds.append(FlightsKind.WIND)
    return tuple(kinds)


def _number(text: str | None) -> float | None:
    """A report's number; ``None`` when empty, not a number, or not finite (``nan``, ``inf``)."""
    if not text:
        return None
    try:
        value = float(text.rstrip("+"))
    except ValueError:
        return None
    if math.isfinite(value):
        return value
    _dropped("values")
    return None


def _whole(text: str | None) -> int | None:
    value = _number(text)
    return None if value is None else int(value)


def read_metars(data: bytes, stations: Mapping[str, str], now: datetime) -> dict[str, Report]:
    """The latest report of each airport (``stations``: report id, such as ``KMCI``, to code),
    of the reports on the pass's clock (:func:`on_clock`): one dated after the pass never hides
    the real newest one.

    Raises:
        InputError: the bytes are not the gzipped report table.
    """
    try:
        text = gzip.decompress(data).decode("utf-8", "replace")
    except (OSError, EOFError) as error:
        raise InputError(f"weather reports: {error}") from error
    reader = csv.reader(io.StringIO(text))
    header = next(reader, None)
    if header is None or "station_id" not in header:
        raise InputError("weather reports: no header")
    index = {name: header.index(name) for name in dict.fromkeys(header)}
    covers = [i for i, name in enumerate(header) if name == "sky_cover"]
    bases = [i for i, name in enumerate(header) if name == "cloud_base_ft_agl"]
    out: dict[str, Report] = {}
    for row in reader:
        if len(row) < len(header):
            continue
        code = stations.get(row[index["station_id"]])
        if code is None:
            continue
        at = on_clock(_instant(row[index["observation_time"]].replace(".000Z", "+00:00")), now)
        if at is None or (code in out and out[code].at >= at):
            continue
        ceiling = None
        for cover, base in zip(covers, bases, strict=False):
            base_ft = within(_number(row[base]), CEILING_MAX)
            value = int(base_ft) if base_ft is not None and row[cover] in _CEILINGS else None
            if value is not None:
                ceiling = value if ceiling is None else min(ceiling, value)
        visibility = within(_number(row[index["visibility_statute_mi"]]), VISIBILITY_MAX)
        wind = within(_number(row[index["wind_speed_kt"]]), GUST_MAX)
        gust = within(_number(row[index["wind_gust_kt"]]), GUST_MAX)
        out[code] = Report(
            at=at,
            kinds=_kinds(
                row[index["wx_string"]],
                visibility,
                ceiling,
                None if wind is None else int(wind),
                None if gust is None else int(gust),
            ),
            visibility=visibility,
            gust=None if gust is None else int(gust),
        )
    return out


OBSERVED_LAG_HOURS: Final = 3
"""The reports read for the observed-before inputs must reach this close to the newest run, or
they are not read (a late archive would count a storm's last hours as none)."""


def observed_window(runs: Sequence[datetime]) -> tuple[datetime, datetime]:
    """The span of reports the observed-before inputs of ``runs`` need: from 49 hours before the
    oldest (an hour counts for the hour after its report, so the hour before the 48 counts its
    last report) to the newest."""
    return min(runs) - timedelta(hours=OBSERVED_HOURS + 1), max(runs)


def read_observed(data: bytes, newest_run: datetime) -> pl.DataFrame:
    """The hourly report flags of a window request (:func:`snowlight.flights.obs.window_url`),
    read as the history's are, of the hours from :data:`CLOCK_BEHIND` before the newest run to
    the run: an hour after it was not known when the run was issued, and would mark a lagging
    station fresh (the others are counted, :func:`counting`).

    Raises:
        InputError: not the table of reports, or the reports end too long before the run.
    """
    try:
        every = reduce_bytes(data)
    except ReportsError as error:
        raise InputError(f"observed reports: {error}") from error
    flags = every.filter(pl.col("hour").is_between(newest_run - CLOCK_BEHIND, newest_run))
    _dropped("times", len(every) - len(flags))
    newest = flags.get_column("hour").max() if len(flags) else None
    if not isinstance(newest, datetime):
        raise InputError("observed reports: none")
    if newest < newest_run - timedelta(hours=OBSERVED_LAG_HOURS):
        raise InputError(f"observed reports: they end at {newest:%Y-%m-%dT%HZ}, too early")
    return flags


def fresh_stations(flags: pl.DataFrame, newest_run: datetime) -> frozenset[str]:
    """The stations whose own reports reach within :data:`OBSERVED_LAG_HOURS` of the newest
    run: a station missing or behind counts as not read (its airport shows the usual rate)."""
    if flags.is_empty():
        return frozenset()
    newest = flags.group_by("station").agg(pl.col("hour").max())
    cutoff = newest_run - timedelta(hours=OBSERVED_LAG_HOURS)
    return frozenset(newest.filter(pl.col("hour") >= cutoff).get_column("station").to_list())


TAFS_URL: Final = "https://aviationweather.gov/data/cache/tafs.cache.xml.gz"


def read_tafs(data: bytes, stations: Mapping[str, str]) -> dict[str, str]:
    """Each airport's newest TAF text (``stations``: TAF id to code), for the archive only.

    Raises:
        InputError: the bytes are not the gzipped TAF list.
    """
    try:
        root = ET.fromstring(gzip.decompress(data))  # noqa: S314 - see the import
    except (OSError, EOFError, ET.ParseError) as error:
        raise InputError(f"TAFs: {error}") from error
    out: dict[str, tuple[str, str]] = {}
    for taf in root.iter("TAF"):
        code = stations.get(taf.findtext("station_id") or "")
        text = (taf.findtext("raw_text") or "").strip()
        issued = taf.findtext("issue_time") or ""
        if code is None or not text:
            continue
        if code not in out or out[code][0] < issued:
            out[code] = (issued, text[:2000])
    return {code: text for code, (_, text) in out.items()}
