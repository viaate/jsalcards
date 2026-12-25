"""The live inputs' readers, the polite fetcher, and the hourly reports' weather kinds."""

import gzip
import json
import time
from datetime import UTC, date, datetime
from pathlib import Path

import httpx
import polars as pl
import pytest

from snowlight.flights import fetch, inputs, obs
from snowlight.schemas.flights import (
    FlightsAlert,
    FlightsKind,
    FlightsProgram,
    FlightsProgramNow,
    FlightsProgramWhy,
    FlightsWeatherNow,
)

NOW = datetime(2026, 11, 21, 22, 30, tzinfo=UTC)

FAA = b"""<AIRPORT_STATUS_INFORMATION><Update_Time>Sat Nov 21 22:24:16 2026 GMT</Update_Time>
<Delay_type><Name>Ground Delay Programs</Name><Ground_Delay_List><Ground_Delay><ARPT>AAA</ARPT>
<Reason>low ceilings</Reason><Avg>1 hour and 6 minutes</Avg><Max>2 hours</Max></Ground_Delay>
</Ground_Delay_List></Delay_type>
<Delay_type><Name>Ground Stop Programs</Name><Ground_Stop_List><Program><ARPT>BBB</ARPT>
<Reason>thunderstorms</Reason><End_Time>2215 UTC</End_Time></Program><Program><ARPT>TOOLONG</ARPT>
</Program></Ground_Stop_List></Delay_type>
<Delay_type><Name>General Arrival/Departure Delay Info</Name><Arrival_Departure_Delay_List><Delay>
<ARPT>CCC</ARPT><Reason>WX:Snow</Reason><Arrival_Departure Type="Arrival"><Min>15 minutes</Min>
<Max>45 minutes</Max></Arrival_Departure><Arrival_Departure Type="Departure"><Min>1 minute</Min>
<Max>16 minutes</Max></Arrival_Departure></Delay></Arrival_Departure_Delay_List></Delay_type>
<Delay_type><Name>Airport Closures</Name><Airport_Closure_List><Airport><ARPT>AAA</ARPT>
<Reason>!AAA 05/277 AAA AD AP CLSD TO NON SKED TRANSIENT GA ACFT</Reason></Airport><Airport>
<ARPT>DDD</ARPT><Reason>!DDD 11/001 DDD AD AP CLSD</Reason></Airport></Airport_Closure_List>
</Delay_type><Delay_type><Name>Deicing</Name><Deicing_List><Airport><ARPT>EEE</ARPT>
<Reason>deicing</Reason></Airport></Deicing_List></Delay_type></AIRPORT_STATUS_INFORMATION>"""


def test_faa_programs_are_read_and_closures_to_others_left_out() -> None:
    at, programs = inputs.read_faa(FAA, NOW)
    assert at == datetime(2026, 11, 21, 22, 24, 16, tzinfo=UTC)
    found = {(p.code, p.program): p for p in programs}
    assert found[("AAA", FlightsProgram.GROUND_DELAY)].minutes == 66
    stop = found[("BBB", FlightsProgram.GROUND_STOP)]
    # 2215 UTC, read at 22:30: just past, kept as written, never moved to the next day.
    assert stop.until == datetime(2026, 11, 21, 22, 15, tzinfo=UTC)
    assert stop.kind == FlightsProgramWhy.WEATHER
    assert found[("CCC", FlightsProgram.ARRIVAL_DELAY)].minutes == 45
    assert found[("CCC", FlightsProgram.DEPARTURE_DELAY)].minutes == 16
    assert ("DDD", FlightsProgram.CLOSED) in found
    assert ("AAA", FlightsProgram.CLOSED) not in found
    assert ("EEE", FlightsProgram.DEICING) in found


# The closure list's own shapes, from the FAA's status of Nov 30 and Dec 5 2026 (phone numbers and
# operators' names cut): HNL closed only to two military aircraft types, LAX, SAN and LAS closed
# only to non-scheduled transient general aviation. None closes the airport to airline flights.
REAL_CLOSURES = b"""<AIRPORT_STATUS_INFORMATION>
<Update_Time>Sat Dec 5 17:38:27 2026 GMT</Update_Time>
<Delay_type><Name>Airport Closures</Name><Airport_Closure_List><Airport><ARPT>LAX</ARPT>
<Reason>!LAX 05/277 LAX AD AP CLSD TO NON SKED TRANSIENT GA ACFT EXC 24HR PPR 2605271826-2705281600
</Reason><Start>May 27 at 18:26 UTC.</Start><Reopen>May 28 at 16:00 UTC.</Reopen></Airport>
<Airport><ARPT>HNL</ARPT><Reason>!HNL 11/427 HNL AD AP CLSD TO V-22 VTOL 2611261248-2712291800
</Reason><Start>Nov 26 at 12:48 UTC.</Start><Reopen>Dec 29 at 18:00 UTC.</Reopen></Airport>
<Airport><ARPT>SAN</ARPT><Reason>!SAN 10/004 SAN AD AP CLSD TO NON SKED TRANSIENT GA ACFT EXC PPR
2610011633-2701010800</Reason></Airport><Airport><ARPT>LAS</ARPT>
<Reason>!LAS 10/160 LAS AD AP CLSD TO NON SKED TRANSIENT GA ACFT EXC 24HR PPR 2610281926-2701272300
</Reason></Airport><Airport><ARPT>HNL</ARPT>
<Reason>!HNL 11/428 HNL AD AP CLSD TO F-35 VTOL 2611261248-2712291800</Reason></Airport>
</Airport_Closure_List></Delay_type></AIRPORT_STATUS_INFORMATION>"""

DEC_5 = datetime(2026, 12, 5, 17, 40, tzinfo=UTC)


def test_closures_to_one_kind_of_traffic_are_not_airport_closures() -> None:
    _, programs = inputs.read_faa(REAL_CLOSURES, DEC_5)
    assert programs == []


@pytest.mark.parametrize(
    ("reason", "closed"),
    [
        # Closed to one kind of traffic: that traffic alone, never the airlines.
        ("!HNL 11/427 HNL AD AP CLSD TO V-22 VTOL 2611261248-2712291800", False),
        ("!HNL 11/428 HNL AD AP CLSD TO F-35 VTOL 2611261248-2712291800", False),
        ("!LAX 05/277 LAX AD AP CLSD TO NON SKED TRANSIENT GA ACFT EXC 24HR PPR", False),
        ("!AAA 05/277 AAA AD AP CLSD TO NON SKED TRANSIENT GA ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO TRANSIENT ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO HEL", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT WINGSPAN MORE THAN 171FT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO NON-SKED ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO UNSKED ACFT", False),
        # "ALL" with a narrower kind is that kind alone, as is airline-sounding traffic with one.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL TRANSIENT ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL GA ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL NON SKED ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL HEL", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ROTORCRAFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL UAS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL TNG OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL TOUCH AND GO OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL PRACTICE APCH", False),
        ("!AAA 01/001 AAA AD AP CLSD TO NON SKED ACR OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO NON SKED PART 121 OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO NON PART 121 OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT NOT AIR CARRIER", False),
        ("!AAA 01/001 AAA AD AP CLSD TO TRANSIENT PSGR CHARTER", False),
        ("!AAA 01/001 AAA AD AP CLSD TO NON-SCHEDULED ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO MIL ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO SEAPLANES", False),
        ("!AAA 01/001 AAA AD AP CLSD TO PART 135", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT WT MORE THAN 100000LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT MORE THAN 12500LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT WITH WINGSPAN OVER 118FT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT REQUIRING ARFF INDEX C OR HIGHER", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL VFR OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL INTL ARR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL CARGO OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL PJE", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL HEAVY ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL WIDEBODY ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ADG V ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL PRIVATE ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL AIR TAXI OPS", False),
        # Closed to diverted flights alone: the airport's own flights still go.
        ("!AAA 01/001 AAA AD AP CLSD TO DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO DIV ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO DIV INTL ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACR DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO DIV ACR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACR DIV EXC EMERG", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACR DIV EXC PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO AIR CARRIER DIV ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACR DIV DUE TO RAMP FULL", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL DIVERSIONS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACR DIVERSIONS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL INBOUND DIVERSIONS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO DIVERTED SKED ACR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACR DIVERTING FM OTHER AIRPORTS", False),
        ("!AAA 01/001 AAA AD AP CLSD DIV ACFT", False),
        # Diversions as the reason, the exception or one kind beside every flight: closed.
        ("!AAA 01/001 AAA AD AP CLSD DUE DIV", True),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT DUE DIV", True),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT DUE TO DIVERSIONS", True),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC DIV", True),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC ACR DIV", True),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC EMERG DIV", True),
        ("!AAA 01/001 AAA AD AP CLSD EXC DIV ACFT", True),
        ("!AAA 01/001 AAA AD AP CLSD EXC NON SKED ACR DIV", True),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT AND DIV", True),
        # A word on diversions beside the airlines an exception lets in: they still go.
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR NO DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC SKED ACR NO DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR - NO DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR DIV NOT ACCEPTED", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR DIV PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR INCL DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR INCLUDING DIVERSIONS", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR NO DIVERTING ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR DIV WITH PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR DIV ONLY PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR NOT DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR EXC DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC DIV PPR", True),
        ("!AAA 01/001 AAA AD AP CLSD EXC GA NO DIV", True),
        ("!AAA 01/001 AAA AD AP CLSD EXC SKED ACR AND DIV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC ACR NO DIVERSIONS", False),
        # A type, size or weight after "ALL" or "ACFT", however written, is some flights alone.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL F-35 OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL V-22 OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL MV-22 AND F-35B OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL C-130 OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL A380 ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL B747-8 AND A380 ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT TYPE A380", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT ABV 12500LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT 12500LBS AND ABV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT 120000LBS AND ABV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT 12,500LBS AND ABV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT GTR THAN 12500LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT EXCEEDS 12500LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT IN EXCESS OF 12500LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT MAX GW 12500LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT WINGSPANS 171FT AND ABV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT ABV 120000LBS GW", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT WITH MORE THAN 300 PSGR SEATS", False),
        # As are kinds of flight: Part 91, piston, turboprop, single-engine, no radio, unmanned,
        # touch and go, pattern work, business, parking.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL PART 91 OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL PART 91 AND 135 OPS EXC PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL TURBOPROP ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL PISTON ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL SINGLE ENGINE ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL NORDO ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL UNMANNED ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL TGL", False),
        ("!AAA 01/001 AAA AD AP CLSD TO TFC PATTERN WORK", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL BUSINESS JET ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT OVERNIGHT PARKING", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT NOT ENGAGED IN SKED ACR OPS EXC PPR", False),
        # What flights come for, after "FOR", is their kind, not the closure's reason: training,
        # parking, and flights for hire (charter work, read either way: left open).
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TNG", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TRAINING", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT FOR TOUCH AND GO OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR PARKING", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT FOR OVERNIGHT PARKING", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR HIRE", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR HIRE OR REWARD", False),
        # With a word for the flights or their work after it, several joined, and up to an
        # exception, a clearance, whom to call, hours, or the sentence's end.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR PATTERN WORK", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR BANNER TOWING", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR STUDENT SOLO", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TNG FLTS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TRAINING PURPOSES", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TOUCH AND GO LDG", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TNG AND PATTERN WORK", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TRAINING AND TO TRANSIENT ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT FOR HIRE EXC MEDEVAC", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TNG WITHOUT PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TNG, CTC AMGR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TNG DLY 0200-1000", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT FOR TNG. CTC AMGR 555-1212", False),
        # Air tours are a kind of flight, and air carriers named with no "TO" are aircraft.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL AIR TOURS", False),
        # Every-flight words with a narrower kind, or without "ALL" before a later item, are
        # still that kind alone.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL MIL AIR TRAFFIC", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL OTHER TRANSIENT ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO HEL AND ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO TRANSIENT ACFT WITHOUT FAA APPROVAL", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL LIGHT ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD NON SKED ACR", False),
        ("!AAA 01/001 AAA AD AP CLSD NON SKED AIR CARRIER OPS", False),
        # An exception for landings and takeoffs on a runway lets airline flights in, as "EXC
        # LDG AND TKOF" does.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC LDG AND TKOF ON RWY 09/27", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC CIV ACFT ON RWY 09/27", False),
        # Unscheduled, however it is written, is not scheduled.
        ("!AAA 01/001 AAA AD AP CLSD TO UN-SKED ACR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO UN SKED ACFT", False),
        # Traffic named with no "TO" is read as after "TO": a narrower kind or a size alone.
        ("!AAA 01/001 AAA AD AP CLSD TRANSIENT ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD FOR TRANSIENT ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD FOR HEL OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD ACFT MORE THAN 12500 LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD FOR ACFT WITH WINGSPAN MORE THAN 118FT", False),
        ("!AAA 01/001 AAA AD AP CLSD NON SKED TRANSIENT GA ACFT EXC PPR", False),
        # Up to how they fly or what they come for after the aircraft, and a list of kinds
        # before a comma.
        ("!AAA 01/001 AAA AD AP CLSD GA ACFT ARR AND DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TRANSIENT ACFT FOR PARKING", False),
        ("!AAA 01/001 AAA AD AP CLSD FOR ACFT PARKING", False),
        ("!AAA 01/001 AAA AD AP CLSD TRANSIENT, GA AND MIL ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD GA ACFT, SNOW REMOVAL", False),
        ("!AAA 01/001 AAA AD AP CLSD ACFT OVER 12,500 LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT OVER 12.5 TONS", False),
        # The traffic ends at the sentence's end, after "TO" too.
        ("!AAA 01/001 AAA AD AP CLSD TO TRANSIENT ACFT. SNOW REMOVAL IN PROGRESS", False),
        # One kind's takeoffs or landings are that kind's alone.
        ("!AAA 01/001 AAA AD AP CLSD TO VFR TKOF", False),
        ("!AAA 01/001 AAA AD AP CLSD TO MIL LDG", False),
        # Each item narrowed is still that kind alone; a word for flights after one takes its kind.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL NON SKED AND TRANSIENT ACFT EXC PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL TRANSIENT ACFT AND OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL HEAVY AND SUPER ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO NON SKED TRANSIENT GA ACFT WITHOUT PPR", False),
        # Airline flights of a size are some airline flights alone, as are those with more than
        # 31 passenger seats: regional ones with fewer still fly.
        ("!AAA 01/001 AAA AD AP CLSD TO ACR ACFT WITH WINGSPAN GREATER THAN 171FT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO SKED ACR ACFT 120000LBS AND ABV", False),
        ("!AAA 01/001 AAA AD AP CLSD TO SKED ACR WITH MORE THAN 50 PSGR SEATS", False),
        # Arrivals and departures, takeoffs and landings, or VFR and IFR flights of one kind are
        # that kind's alone: a word for how they fly after "AND" takes the kind before it.
        ("!AAA 01/001 AAA AD AP CLSD TO TRANSIENT ACFT ARR AND DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TO VFR ARR AND DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TO HEL ARR AND DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TO MIL ARR & DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TO MIL TKOF AND LDG", False),
        ("!AAA 01/001 AAA AD AP CLSD TO GA ARR AND DEP EXC PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO NON SKED ARR AND DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TO NON SKED ACR ARR AND DEP WITHOUT PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO INTL ARR AND DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TO CARGO ARR AND DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TO VFR ARR ACFT AND DEP ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO TRANSIENT VFR AND IFR ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO GA VFR AND IFR TFC", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL TRANSIENT INBOUND ACFT", False),
        # A size, weight or type anywhere in the items is every item's.
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT ARR AND DEP WITH WINGSPAN MORE THAN 118FT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ARR AND DEP ACFT MORE THAN 12500LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO TKOF AND LDG OF ACFT MORE THAN 100000 LBS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT OVER 12500LBS ARR AND DEP", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ACFT MORE THAN 75000 LBS TKOF AND LDG", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL CIV AND MIL ACFT OVER 12500LBS", False),
        (
            "!AAA 01/001 AAA AD AP CLSD TO ALL SKED AND NON SKED ACFT WITH WINGSPAN MORE THAN "
            "118FT",
            False,
        ),
        # A class by itself before "AND" takes the last item's aircraft: here, helicopters.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL CIV AND MIL HEL", False),
        ("!AAA 01/001 AAA AD AP CLSD TO CIV AND MIL HEL OPS", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ROTARY WING ACFT", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ROTARY-WING ACFT", False),
        # The FAA's own closures today (Dec 5 2026), with their phone numbers: none to airlines.
        (
            "!LAX 05/277 LAX AD AP CLSD TO NON SKED TRANSIENT GA ACFT EXC 24HR PPR CTC ATLANTIC "
            "AVIATION 310-258-9884 OR SIGNATURE AVIATION 310-410-9605 2605271826-2705281600",
            False,
        ),
        (
            "!SAN 10/004 SAN AD AP CLSD TO NON SKED TRANSIENT GA ACFT EXC PPR 619-298-7704 "
            "2610011633-2701010800",
            False,
        ),
        (
            "!LAS 10/160 LAS AD AP CLSD TO NON SKED TRANSIENT GA ACFT EXC 24HR PPR 702-261-7775 "
            "2610281926-2701272300",
            False,
        ),
        # The airport itself, closed to every flight.
        ("!DDD 11/001 DDD AD AP CLSD", True),
        ("!DDD 11/001 DDD AP CLSD", True),
        ("!DDD 11/001 DDD AD CLSD", True),
        ("!DDD 11/001 DDD AD AP CLSD 2612051200-2612061200", True),
        ("!DDD 11/001 DDD AD AP CLSD 2612051200-2612061200EST", True),
        ("!DDD 11/001 DDD AD AP CLSD 2612051200-PERM", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL TFC 2612051200-2612061200", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO CIV ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL FIXED WING ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO JET ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT DUE TO SNOW", True),
        # Every flight, then what the notice goes on with: its reason, whom to call, its work.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT FOR SNOW REMOVAL 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT SNOW REMOVAL 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WIP 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT AND VEH 2612051000-2612052300", True),
        (
            "!DDD 11/001 DDD AD AP CLSD TO ALL ACFT CTC AMGR 907-555-1212 2612051000-2612052300",
            True,
        ),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL TFC FOR SNOW REMOVAL CTC AMGR 907-555-1212", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ACFT REQUIRING PPR", True),
        # A reason after "FOR" stays a reason, as anything with no "TO" that names no aircraft of
        # a kind or a size does.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT FOR ARFF TRAINING", True),
        ("!DDD 11/001 DDD AD AP CLSD FOR SNOW REMOVAL", True),
        ("!DDD 11/001 DDD AD AP CLSD SNOW REMOVAL OPS", True),
        ("!DDD 11/001 DDD AD AP CLSD FOR MIL EXERCISE", True),
        ("!DDD 11/001 DDD AD AP CLSD ALL ACFT AND HEL", True),
        # What flights come for is their kind only where it ends the traffic; with other words
        # after it, it is the closure's reason.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT FOR TRAINING EXERCISE", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT FOR TRAINING FIRE", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT FOR PRACTICE AIRSHOW", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT FOR PARKING APRON REHABILITATION", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT FOR PARKING LOT CONSTRUCTION", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT FOR TRAINING AND SNOW REMOVAL", True),
        # With no "TO", aircraft named after the sentence's end or a comma, or with other words
        # after them, are not its traffic but part of what it says: the airport stays closed.
        ("!DDD 11/001 DDD AD AP CLSD SNOW REMOVAL IN PROGRESS, TRANSIENT ACFT CTC FBO", True),
        ("!DDD 11/001 DDD AD AP CLSD SNOW REMOVAL, GA ACFT CTC FBO", True),
        ("!DDD 11/001 DDD AD AP CLSD SNOW REMOVAL. ACFT OVER 12500 LBS PPR", True),
        ("!DDD 11/001 DDD AD AP CLSD SNOW REMOVAL. ACFT MORE THAN 12500 LBS USE CAUTION", True),
        ("!DDD 11/001 DDD AD AP CLSD MIL EXERCISE IN PROGRESS, CIV ACFT CTC TWR", True),
        ("!DDD 11/001 DDD AD AP CLSD AIRSHOW. HEL RIDES AVBL", True),
        ("!DDD 11/001 DDD AD AP CLSD MEDEVAC HEL ONLY", True),
        ("!DDD 11/001 DDD AD AP CLSD HEL CRASH ON RWY", True),
        ("!DDD 11/001 DDD AD AP CLSD FOR HEL ACCIDENT INVESTIGATION", True),
        ("!DDD 11/001 DDD AD AP CLSD FOR MIL ACFT EXERCISE", True),
        ("!DDD 11/001 DDD AD AP CLSD MIL ACFT ACTIVITY", True),
        # After "TO", the traffic ends at the sentence's end too.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT SNOW REMOVAL. TRANSIENT ACFT CTC FBO", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT; TRANSIENT ACFT CTC FBO", True),
        # Every flight in other words: air traffic, every type, every one but emergencies.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL AIR TRAFFIC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL AERONAUTICAL OPS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL TYPES OF ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT OF ANY TYPE", True),
        ("!DDD 11/001 DDD AD AP CLSD TO NON-EMERGENCY ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL NON EMERG TFC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO NON-ESSENTIAL ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL CIV AIR TRAFFIC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO GA AND ALL OTHER ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD ALL ACFT OVER 12500 LBS AND ALL HEL AND ALL OTHER ACFT", True),
        # A later item with its own "ALL" is its own, not the kind before it.
        ("!DDD 11/001 DDD AD AP CLSD TO HEL AND ALL ACFT", True),
        # Something out of service is a reason, not a size.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT RWY EDGE LIGHT OTS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT ARFF INDEX NOT AVBL", True),
        # One runway or one way alone in an exception leaves airline flights closed.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC LDG ON RWY 09/27", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC MEDEVAC ON RWY 09/27", True),
        # No exceptions is no exception.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH NO EXCEPTIONS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT, NO EXCEPTIONS", True),
        # "WITH" that is no condition of the aircraft, and a runway written with no space, leave
        # it every flight.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT IN CONJUNCTION WITH VIP MOVEMENT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT COORD WITH AMGR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT IN ACCORDANCE WITH TFR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT ON RWY09", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT ON TWY B12", True),
        # What it includes leaves it every flight, whatever that is.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT INCLUDING A380", True),
        # Every arrival and departure is every flight.
        ("!DDD 11/001 DDD AD AP CLSD TO ARR AND DEP 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ARR AND DEP 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL TKOF AND LDG 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO LDG AND TKOF 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL IFR AND VFR OPS 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO VFR AND IFR ACFT", True),
        # Every civil flight: "NON MIL" (or "NONMIL") is not military.
        ("!DDD 11/001 DDD AD AP CLSD TO NON MIL ACFT 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL NONMIL ACFT 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL NON-MIL ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL CIV ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO CIVILIAN ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL TURBOJET ACFT", True),
        # Every flight with a narrower kind beside it, or included, is still every flight: each
        # item is closed.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL CIV AND MIL ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL FIXED WING AND HEL OPS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL FIXED WING AND ROTORCRAFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT INCLUDING HEL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL TFC INCL MIL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL SKED AND UNSKED OPS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL INTL AND DOMESTIC OPS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL CARGO AND PSGR OPS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO SKED AND NON SKED ACFT/ACR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO SKED/NON SKED ACR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO TRANSIENT AND SKED ACR", True),
        # A class by itself is every flight of it, and before "AND" it takes the last item's
        # aircraft ("CIV AND MIL ACFT" is civil aircraft and military aircraft).
        ("!DDD 11/001 DDD AD AP CLSD TO CIV AND MIL ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO CIV AND MIL ACFT SNOW REMOVAL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO FIXED WING AND ROTARY WING ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO FIXED-WING AND ROTARY-WING ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL FIXED WING AND HEL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL DOMESTIC AND INTL ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO JET AND TURBOPROP ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO CIV AND MIL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO CIV", True),
        # Every arrival, departure or IFR flight, written with a slash or alone.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL IFR/VFR OPS 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ARR/DEP 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ARR & DEP 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ARR 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO IFR OPS 2612051000-2612052300", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ARRIVING AND DEPARTING ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL INBOUND ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO DEPARTING ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL OUTBOUND ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ARR AND MIL DEP", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ARR AND DEP OPS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO VFR AND IFR", True),
        # Every takeoff, or every landing, is every departure or every arrival, as "TO ARR" is.
        ("!DDD 11/001 DDD AD AP CLSD TO TKOF", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL LDG", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT TKOF", True),
        # "WITHOUT PPR" is "EXC PPR" in other words.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITHOUT PPR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ACFT WO PPR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ACFT W/O 24HR PPR", True),
        # As is a clearance in other words.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITHOUT PRIOR APPROVAL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITHOUT AMGR APPROVAL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITHOUT PRIOR PERMISSION FROM AMGR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT AND VEH WITHOUT AMGR APPROVAL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH LESS THAN 24 HR PPR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITHOUT FAA APPROVAL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITHOUT ATC APPROVAL", True),
        # As are "NON PPR" and "WITH PPR".
        ("!DDD 11/001 DDD AD AP CLSD TO NON PPR ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO NON-PPR TFC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH PPR REQUIRED", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH 24 HR PPR", True),
        # Aircraft needing a fire index of B or more are nearly every airline flight.
        ("!DDD 11/001 DDD AD AP CLSD TO ACFT REQUIRING ARFF INDEX B OR HIGHER", True),
        ("Airport closed due to weather", True),
        # Every runway closed is the airport closed.
        ("!DDD 01/045 DDD RWY ALL CLSD", True),
        ("!DDD 01/045 DDD ALL RWY CLSD 2612051200-2612061200", True),
        # Closed to airline flights by name.
        ("!DDD 11/001 DDD AD AP CLSD TO ACR OPS WITH MORE THAN 30 PSGR SEATS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO SKED ACFT", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ACFT WITH MORE THAN 9 PSGR SEATS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ACFT WITH 10 OR MORE PAX SEATS", True),
        ("!DDD 11/001 DDD AD AP CLSD TO SKED ACR OPS EXC NON SKED", True),
        # Exceptions: one that lets airline flights in leaves them flying; any other does not.
        ("!DDD 11/001 DDD AD AP CLSD EXC PPR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC LIFEGUARD AND EMERG", True),
        ("!DDD 11/001 DDD AD AP CLSD EXC SKED ACR OPS", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC AIR CARRIER", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXCEPT SKED ACR", False),
        ("!DDD 11/001 DDD AD AP CLSD EXC SKED ACR AND MIL", False),
        # Scheduled flights named in an exception let airlines in, whatever non-scheduled ones
        # are beside them; scheduled military flights do not.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC SKED NON SKED AND MIL ACFT", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC SKED/NON SKED ACR", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC SKED MIL ACFT", True),
        # An exception for non-scheduled airline flights leaves the scheduled ones out.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC NON SKED ACR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC UN-SKED ACR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC UN SKED ACR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL TFC EXC HEL", True),
        # An exception in other words is an exception.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH THE EXCEPTION OF LIFEGUARD", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH THE EXCEPTION OF SKED ACR", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXCLUDING SKED ACR", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH EXCEPTION OF MEDEVAC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH EXCEPTION OF SKED ACR", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH THE FOLLOWING EXCEPTIONS: MEDEVAC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT WITH THE FOLLOWING EXCEPTIONS: SKED ACR", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXCEPTING MEDEVAC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXCEPTING SKED ACR", False),
        # An exception for a whole airline flights belong to lets them in; military does not.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC NON MIL ACFT", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC CIV ACFT", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC IFR OPS", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC MIL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC CIV HEL", True),
        # Both ways of such a whole let them in, as "EXC IFR OPS" does; one way alone leaves them
        # closed the other way, as "TO DEP" is, and one kind's both ways leave them out.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC IFR ARR AND DEP", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC IFR ARR/DEP", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC LDG AND TKOF", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC IFR ARR", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC LDG", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC MIL ARR AND DEP", True),
        # The whole and nothing more, once the notice's span and hours are cut off: an exception
        # for some of it ("CIV MEDEVAC", "JET FUEL DELIVERY", "CIV ACFT WITH PPR") does not let
        # airline flights in.
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC IFR OPS 2612051000-2612060200", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC CIV ACFT DLY 1700-1800", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC CIV AND MIL ACFT", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC ALL CIV ACFT.", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC MIL AND CIV MEDEVAC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC CIVIL AIR PATROL", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC FIXED WING MEDEVAC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC IFR MEDEVAC", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC JET FUEL DELIVERY", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT EXC CIV ACFT WITH PPR", True),
        # Every runway closed but one is the airport open.
        ("!DDD 11/001 DDD RWY ALL CLSD EXC RWY 09/27", False),
        # Outside its own span or its daily hours: not closed now.
        ("!DDD 11/001 DDD AD AP CLSD 2612061200-2612071200", False),
        ("!DDD 11/001 DDD AD AP CLSD 2612011200-2612041200", False),
        ("!DDD 11/001 DDD AD AP CLSD DLY 0500-1300 2612011200-2612311200", False),
        ("!DDD 11/001 DDD AD AP CLSD DLY 1700-1800 2612011200-2612311200", True),
        ("!DDD 11/001 DDD AD AP CLSD DLY 2200-1800", True),
        ("!DDD 11/001 DDD AD AP CLSD DLY 1800-0500", False),
        ("!DDD 11/001 DDD AD AP CLSD 0500-1300 DLY 2612011200-2612311200", False),
        ("!DDD 11/001 DDD AD AP CLSD DAILY 0500-1300 2612011200-2612311200", False),
        ("!DDD 11/001 DDD AD AP CLSD 1700-1800 DLY 2612011200-2612311200", True),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL ACFT DAILY 1700-1800", True),
        ("!DDD 11/001 DDD AD AP CLSD DLY 0500-1300 EXC PPR 2612011200-2612311200", False),
        # A schedule that cannot be read against now is never said as now.
        ("!DDD 11/001 DDD AD AP CLSD MON-FRI 0500-1300", False),
        ("!DDD 11/001 DDD AD AP CLSD SS-SR", False),
        ("!DDD 11/001 DDD AD AP CLSD TO ALL NGT OPS", False),
        # Dec 5 is a Saturday, but weekday lists and ranges are not read.
        ("!DDD 11/001 DDD AD AP CLSD SAT SUN 1700-1800 2612011200-2612311200", False),
        # Hours with no word for each day, or several, even ones that hold now (Dec 5 is a
        # Saturday: "DLY ... MON-FRI" is not now either).
        ("!DDD 11/001 DDD AD AP CLSD 0500-1300 2612011200-2612311200", False),
        ("!DDD 11/001 DDD AD AP CLSD 1700-1800 2612011200-2612311200", False),
        ("!DDD 11/001 DDD AD AP CLSD DLY 0500-0600 1700-1800", False),
        ("!DDD 11/001 DDD AD AP CLSD DLY 1700-1800 MON-FRI", False),
        # An exception ends at its sentence's end, as the traffic does.
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC SKED ACR. GA ACFT CTC FBO", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC IFR ARR AND DEP. VFR ACFT PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC SKED ACR; GA ACFT PPR", False),
        ("!AAA 01/001 AAA AD AP CLSD EXC MEDEVAC. SKED ACR CTC AMGR", True),
        ("!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC LIFEGUARD; SKED ACR CTC AMGR", True),
        # Runs of spaces or line breaks read as one space.
        ("!AAA 01/001 AAA AD AP CLSD   TO ALL\nACFT   EXC SKED   ACR", False),
        ("!AAA 01/001 AAA AD AP\nCLSD  TO  ALL  ACFT", True),
        # Not the airport: a runway or a taxiway, or no closure at all.
        ("!DDD 11/001 DDD RWY 04L/22R CLSD", False),
        ("!DDD 11/001 DDD TWY A CLSD", False),
        ("!DDD 11/001 DDD AD AP OPEN", False),
        ("", False),
        (None, False),
    ],
)
def test_a_closure_counts_only_when_it_closes_the_airport_to_airlines_now(
    reason: str | None, closed: bool
) -> None:
    assert inputs.closes_to_airlines(reason, DEC_5) is closed


@pytest.mark.parametrize(
    "notice",
    [
        "!AAA 01/001 AAA AD AP CLSD TO ALL ACFT{spaces}FOR SNOW REMOVAL",
        "!AAA 01/001 AAA AD AP CLSD{spaces}TRANSIENT ACFT",
        "!AAA 01/001 AAA AD AP CLSD TO ALL ACFT EXC{spaces}SKED ACR",
    ],
)
def test_a_notice_with_a_long_run_of_spaces_is_read_in_time_linear_in_its_length_speed(
    notice: str,
) -> None:
    def took(length: int) -> float:
        reason = notice.format(spaces=" " * length)
        best = float("inf")
        for _ in range(3):
            began = time.perf_counter()
            inputs.closes_to_airlines(reason, DEC_5)
            best = min(best, time.perf_counter() - began)
        return best

    # four times as many spaces takes about four times as long, never the sixteen a reading over
    # each run's every start would
    assert took(4000) < 9 * took(1000) + 0.002  # linear, with room for noise
    assert inputs.closes_to_airlines(notice.format(spaces=" " * 4000), DEC_5) is (
        inputs.closes_to_airlines(notice.format(spaces=" "), DEC_5)
    )


def test_an_airport_closed_by_two_notices_is_one_program() -> None:
    data = b"""<AIRPORT_STATUS_INFORMATION><Update_Time>Sat Dec 5 17:38:27 2026 GMT</Update_Time>
<Delay_type><Name>Airport Closures</Name><Airport_Closure_List><Airport><ARPT>DDD</ARPT>
<Reason>!DDD 11/001 DDD AD AP CLSD</Reason></Airport><Airport><ARPT>DDD</ARPT>
<Reason>!DDD 11/002 DDD AD AP CLSD TO ALL ACFT</Reason></Airport><Airport><ARPT>HNL</ARPT>
<Reason>!HNL 11/427 HNL AD AP CLSD TO V-22 VTOL</Reason></Airport></Airport_Closure_List>
</Delay_type></AIRPORT_STATUS_INFORMATION>"""
    _, programs = inputs.read_faa(data, DEC_5)
    assert [(p.code, p.program) for p in programs] == [("DDD", FlightsProgram.CLOSED)]


# Cut from the FAA's own status (Nov 22 2026, 00:15Z): its ground stop end as it writes it.
REAL_STOP = b"""<AIRPORT_STATUS_INFORMATION><Update_Time>Sun Nov 22 00:15:02 2026 GMT</Update_Time>
<Delay_type><Name>Ground Stop Programs</Name><Ground_Stop_List><Program><ARPT>AAA</ARPT>
<Reason>TM Initiatives:MIT:WX</Reason><End_Time>8:00 pm EST</End_Time></Program>
</Ground_Stop_List></Delay_type></AIRPORT_STATUS_INFORMATION>"""


def test_a_ground_stop_end_in_a_us_zone_reads_as_its_true_instant() -> None:
    now = datetime(2026, 11, 22, 0, 16, tzinfo=UTC)
    _, programs = inputs.read_faa(REAL_STOP, now)
    (stop,) = programs
    # 8:00 pm EST on Nov 21 is 01:00Z on Nov 22, not 08:00Z.
    assert stop.until == datetime(2026, 11, 22, 1, 0, tzinfo=UTC)
    assert stop.kind == FlightsProgramWhy.WEATHER


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("8:00 pm EST", datetime(2026, 11, 22, 1, 0, tzinfo=UTC)),
        ("7:30 PM CST", datetime(2026, 11, 22, 1, 30, tzinfo=UTC)),
        ("11:15 p.m. PDT", datetime(2026, 11, 22, 6, 15, tzinfo=UTC)),
        ("12:00 am EST", datetime(2026, 11, 22, 5, 0, tzinfo=UTC)),
        ("12:30 pm HST", datetime(2026, 11, 21, 22, 30, tzinfo=UTC)),
        ("6:45 pm AKST", datetime(2026, 11, 22, 3, 45, tzinfo=UTC)),
        ("0130 UTC", datetime(2026, 11, 22, 1, 30, tzinfo=UTC)),
        ("Nov 22 at 02:00 UTC.", datetime(2026, 11, 22, 2, 0, tzinfo=UTC)),
        ("8:00 pm XYZ", None),
        ("13:00 pm EST", None),
        ("2215", None),
        ("soon", None),
        ("", None),
    ],
)
def test_faa_end_times(text: str, expected: datetime | None) -> None:
    assert inputs._when(text, datetime(2026, 11, 22, 0, 16, tzinfo=UTC)) == expected


@pytest.mark.parametrize(
    ("reason", "kind"),
    [
        ("TM Initiatives:MIT:WX", FlightsProgramWhy.WEATHER),
        ("WX:Snow/Ice", FlightsProgramWhy.WEATHER),
        ("low ceilings", FlightsProgramWhy.WEATHER),
        ("Volume:Volume", FlightsProgramWhy.VOLUME),
        ("equipment / outage", FlightsProgramWhy.EQUIPMENT),
        ("RWY 17R closed", FlightsProgramWhy.RUNWAY),
        ("other", FlightsProgramWhy.OTHER),
        (None, FlightsProgramWhy.OTHER),
    ],
)
def test_faa_reasons_are_published_as_kinds(reason: str | None, kind: FlightsProgramWhy) -> None:
    assert inputs.why_kind(reason) == kind


@pytest.mark.parametrize(
    "data",
    [
        b"not xml",
        b"<OTHER/>",
        b"<AIRPORT_STATUS_INFORMATION><Update_Time>soon</Update_Time></AIRPORT_STATUS_INFORMATION>",
    ],
)
def test_faa_bytes_that_do_not_read_are_refused(data: bytes) -> None:
    with pytest.raises(inputs.InputError):
        inputs.read_faa(data, NOW)


def test_durations_and_clocks() -> None:
    assert inputs.minutes_of("2 hours") == 120
    assert inputs.minutes_of("") is None
    assert inputs.minutes_of("soon") is None
    assert inputs._when("Nov 21 at 23:00 UTC.", NOW) == datetime(2026, 11, 21, 23, 0, tzinfo=UTC)
    assert inputs._when("9999", NOW) is None
    assert inputs._when(None, NOW) is None
    assert inputs._when("no time", NOW) is None


def _alert(
    event: str, ugc: str, onset: str, ends: str, status: str = "Actual"
) -> dict[str, object]:
    return {
        "properties": {
            "event": event,
            "status": status,
            "onset": onset,
            "ends": ends,
            "geocode": {"UGC": [ugc]},
        }
    }


def test_alerts_in_effect_reach_their_airports() -> None:
    doc = {
        "updated": "2026-11-21T22:24:35+00:00",
        "features": [
            _alert(
                "Winter Storm Warning",
                "MOZ001",
                "2026-11-21T12:00:00-06:00",
                "2026-11-22T12:00:00-06:00",
            ),
            _alert(
                "Blizzard Warning",
                "MOC001",
                "2026-11-23T12:00:00-06:00",
                "2026-11-24T12:00:00-06:00",
            ),
            _alert(
                "High Surf Advisory",
                "MOZ001",
                "2026-11-21T12:00:00-06:00",
                "2026-11-22T12:00:00-06:00",
            ),
            _alert(
                "Dense Fog Advisory",
                "GAZ001",
                "2026-11-21T12:00:00-05:00",
                "2026-11-21T13:00:00-05:00",
            ),
            _alert(
                "Ice Storm Warning",
                "GAZ001",
                "2026-11-21T12:00:00-05:00",
                "2026-11-22T13:00:00-05:00",
                "Test",
            ),
            _alert(
                "Lake Effect Snow Warning",
                "GAZ002",
                "2026-11-21T12:00:00-05:00",
                "2026-11-22T13:00:00-05:00",
            ),
        ],
    }
    updated, found = inputs.read_alerts(
        json.dumps(doc).encode(),
        {"AAA": ("MOZ001", "MOC001"), "BBB": ("GAZ001", ""), "CCC": ("GAZ002", "")},
        NOW,
    )
    assert updated == datetime(2026, 11, 21, 22, 24, 35, tzinfo=UTC)
    # A lake effect snow warning is a winter storm at the airport too.
    assert found == {"AAA": [FlightsAlert.WINTER_STORM], "CCC": [FlightsAlert.WINTER_STORM]}


@pytest.mark.parametrize("data", [b"{", b"{}", b'{"features": [], "updated": "x"}'])
def test_alert_bytes_that_do_not_read_are_refused(data: bytes) -> None:
    with pytest.raises(inputs.InputError):
        inputs.read_alerts(data, {}, NOW)


METARS = """\
raw_text,station_id,observation_time,wind_speed_kt,wind_gust_kt,visibility_statute_mi,wx_string,sky_cover,cloud_base_ft_agl,sky_cover,cloud_base_ft_agl
"METAR KAAA",KAAA,2026-11-21T21:53:00.000Z,12,45,0.50,-FZRA SN,OVC,300,,
"METAR KAAA",KAAA,2026-11-21T20:53:00.000Z,5,,10+,,CLR,,,
"METAR KBBB",KBBB,2026-11-21T21:52:00.000Z,30,,10+,TSRA,BKN,4000,OVC,8000
short,row
"METAR KZZZ",KZZZ,2026-11-21T21:52:00.000Z,3,,10,,,,,
"""


def test_weather_reports_give_the_newest_per_airport() -> None:
    found = inputs.read_metars(gzip.compress(METARS.encode()), {"KAAA": "AAA", "KBBB": "BBB"}, NOW)
    assert set(found) == {"AAA", "BBB"}
    aaa = found["AAA"]
    assert aaa.at == datetime(2026, 11, 21, 21, 53, tzinfo=UTC)
    assert aaa.kinds == (
        FlightsKind.FREEZING_RAIN,
        FlightsKind.SNOW,
        FlightsKind.FOG,
        FlightsKind.WIND,
    )
    assert aaa.gust == 45
    assert found["BBB"].kinds == (FlightsKind.THUNDER, FlightsKind.WIND)
    assert found["BBB"].visibility == 10.0
    with pytest.raises(inputs.InputError):
        inputs.read_metars(b"plain", {}, NOW)
    with pytest.raises(inputs.InputError):
        inputs.read_metars(gzip.compress(b""), {}, NOW)


def test_tafs_keep_the_newest_text() -> None:
    xml = (
        b"<response><data><TAF><raw_text>TAF KAAA OLD</raw_text><station_id>KAAA</station_id>"
        b"<issue_time>2026-11-21T18:00:00Z</issue_time></TAF><TAF><raw_text>TAF KAAA NEW</raw_text>"
        b"<station_id>KAAA</station_id><issue_time>2026-11-21T21:00:00Z</issue_time></TAF>"
        b"<TAF><raw_text>TAF KZZZ</raw_text><station_id>KZZZ</station_id></TAF></data></response>"
    )
    assert inputs.read_tafs(gzip.compress(xml), {"KAAA": "AAA"}) == {"AAA": "TAF KAAA NEW"}
    with pytest.raises(inputs.InputError):
        inputs.read_tafs(b"x", {})


def _client(statuses: list[int]) -> httpx.Client:
    answers = iter(statuses)

    def handler(request: httpx.Request) -> httpx.Response:
        status = next(answers)
        if status == 0:
            raise httpx.ConnectError("down", request=request)
        return httpx.Response(status, content=b"body")

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_the_fetcher_tries_again_and_says_what_is_not_there(tmp_path: Path) -> None:
    waits: list[float] = []
    assert fetch.get_bytes(_client([0, 500, 200]), "https://x/a", sleep=waits.append) == b"body"
    assert waits == [5.0, 10.0]
    assert fetch.get_bytes(_client([404]), "https://x/a", sleep=waits.append) is None
    with pytest.raises(fetch.FetchError, match="HTTP 503"):
        fetch.get_bytes(_client([503, 503]), "https://x/a", tries=2, sleep=waits.append)
    target = tmp_path / "f.bin"
    assert fetch.download(_client([200]), "https://x/a", target, sleep=waits.append)
    assert target.read_bytes() == b"body"
    assert fetch.download(_client([]), "https://x/a", target)  # kept: no request
    assert not fetch.download(_client([404]), "https://x/b", tmp_path / "g.bin")


REPORTS = """station,valid,sknt,gust,vsby,skyc1,skyc2,skyc3,skyl1,skyl2,skyl3,wxcodes
AAA,2026-01-05 12:53,10,M,0.25,OVC,M,M,200,M,M,+SN
AAA,2026-01-05 13:53,10,M,1.00,OVC,M,M,800,M,M,-SN
AAA,2026-01-05 14:53,35,M,10,FEW,M,M,4000,M,M,BLSN
AAA,2026-01-05 15:53,8,45,10,CLR,M,M,M,M,M,-FZRA
BBB,2026-01-05 20:53,10,M,10,BKN,M,M,3000,M,M,VCTS
BBB,bad,10,M,10,BKN,M,M,3000,M,M,
"""


def test_hourly_reports_become_flags_and_block_kinds(tmp_path: Path) -> None:
    path = tmp_path / "r.csv"
    path.write_text(REPORTS)
    flags = obs.reduce_csv(path)
    aaa = flags.filter(pl.col("station") == "AAA").sort("hour")
    assert aaa.get_column("snow").to_list() == [True, True, False, False]
    assert aaa.get_column("fog").to_list() == [True, False, False, False]
    assert aaa.get_column("wind").to_list() == [False, False, True, True]
    assert aaa.get_column("frz").to_list() == [False, False, False, True]
    zones = pl.DataFrame(
        {
            "station": ["AAA", "BBB"],
            "apt": ["AAA", "BBB"],
            "tz": ["America/Chicago", "America/New_York"],
        }
    )
    kinds = obs.block_kinds(flags.lazy(), zones).collect()
    early = kinds.filter((pl.col("apt") == "AAA") & (pl.col("block") == 0)).row(0, named=True)
    # 07:00 to 09:00 Central: two snow hours and freezing rain at 10 is in the morning block.
    assert early["day"] == date(2026, 1, 5)
    assert early["kind"] == int(obs.Kind.SNOW)
    morning = kinds.filter((pl.col("apt") == "AAA") & (pl.col("block") == 1)).row(0, named=True)
    assert morning["kind"] == int(obs.Kind.FRZ)
    bbb = kinds.filter(pl.col("apt") == "BBB").row(0, named=True)
    assert bbb["kind"] == int(obs.Kind.THUNDER)
    url = obs.request_url(["AAA", "BBB"], 2026, 12)
    assert "station=AAA&station=BBB" in url
    assert "year2=2027&month2=1" in url


def test_a_bad_number_in_a_weather_report_never_stops_the_reports() -> None:
    bad = METARS.replace("OVC,300", "OVC,nan").replace("BKN,4000", "BKN,12O0")
    bad += '"METAR KCCC",KCCC,2026-11-21T21:52:00.000Z,inf,nan,abc,,OVC,1e999,,\n'
    found = inputs.read_metars(
        gzip.compress(bad.encode()), {"KAAA": "AAA", "KBBB": "BBB", "KCCC": "CCC"}, NOW
    )
    assert set(found) == {"AAA", "BBB", "CCC"}
    assert FlightsKind.FREEZING_RAIN in found["AAA"].kinds
    assert found["CCC"].visibility is None
    assert found["CCC"].gust is None


def test_observed_reports_read_as_the_history_does() -> None:
    body = (
        b"station,valid,sknt,gust,vsby,skyc1,skyc2,skyc3,skyl1,skyl2,skyl3,wxcodes\n"
        b"AAA,2026-11-20 22:53,5,M,1,OVC,M,M,800,M,M,-SN\n"
        b"AAA,2026-11-20 23:53,5,M,1,OVC,M,M,800,M,M,SN\n"
    )
    run = datetime(2026, 11, 21, tzinfo=UTC)
    flags = inputs.read_observed(body, run)
    assert flags.get_column("snow").to_list() == [True, True]
    assert flags.equals(obs.reduce_bytes(body))
    with pytest.raises(inputs.InputError, match="too early"):
        inputs.read_observed(body, datetime(2026, 11, 22, tzinfo=UTC))
    with pytest.raises(inputs.InputError, match="not the table"):
        inputs.read_observed(b"#ERROR: server busy\n", run)
    with pytest.raises(inputs.InputError, match="none"):
        inputs.read_observed(body.splitlines(keepends=True)[0], run)
    start, end = inputs.observed_window([run, datetime(2026, 11, 20, tzinfo=UTC)])
    assert (start, end) == (datetime(2026, 11, 17, 23, tzinfo=UTC), run)
    url = obs.window_url(["AAA", "BBB"], start, end)
    assert "hour1=23" in url
    assert "day2=21" in url
    assert "hour2" not in url
    assert url == obs.window_url(["AAA", "BBB"], start, end)


def test_the_observed_hours_before_a_run_count_by_day() -> None:
    hours = [datetime(2026, 11, 19, h, tzinfo=UTC) for h in range(24)]
    hours += [datetime(2026, 11, 20, h, tzinfo=UTC) for h in range(24)]
    flags = pl.DataFrame(
        {
            "station": ["AAA"] * 48,
            "hour": hours,
            "frz": [h.day == 19 and h.hour < 3 for h in hours],
            "snow": [h.day == 20 and h.hour >= 14 for h in hours],
            "thunder": [False] * 48,
            "fog": [False] * 48,
            "wind": [False] * 48,
        }
    )
    runs = pl.DataFrame(
        {
            "apt": ["AAA", "AAA"],
            "run": [datetime(2026, 11, 21, tzinfo=UTC), datetime(2026, 11, 22, tzinfo=UTC)],
        }
    )
    stations = pl.DataFrame({"station": ["AAA"], "apt": ["AAA"]})
    found = obs.before_runs(flags.lazy(), stations, runs.lazy()).collect().sort("run")
    first, second = found.to_dicts()
    assert (first["obs_snow"], first["obs_snow_old"], first["obs_frz"]) == (10.0, 0.0, 3.0)
    assert (second["obs_snow"], second["obs_snow_old"], second["obs_frz"]) == (0.0, 10.0, 0.0)
    none = obs.with_observed(runs.lazy(), None, stations).collect()
    assert none.get_column("obs_snow").to_list() == [0.0, 0.0]


def test_a_request_stops_at_its_deadline_even_while_its_body_streams() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/a"
        return httpx.Response(200, content=iter([b"a", b"b", b"c"]))

    http = httpx.Client(transport=httpx.MockTransport(handler))
    assert fetch.get_bytes(http, "https://x/a", deadline=10.0, clock=lambda: 0.0) == b"abc"
    ticks = iter([0.0, 0.0, 11.0, 11.0])
    with pytest.raises(fetch.FetchError, match="out of time while reading"):
        fetch.get_bytes(http, "https://x/a", deadline=10.0, clock=lambda: next(ticks))
    with pytest.raises(fetch.FetchError, match="out of time"):
        fetch.get_bytes(http, "https://x/a", deadline=10.0, clock=lambda: 12.0)


def test_a_number_out_of_the_published_range_is_read_as_none() -> None:
    rows = METARS + (
        '"METAR KCCC",KCCC,2026-11-21T21:52:00.000Z,250,999,150,,OVC,-300,,\n'
        '"METAR KDDD",KDDD,2026-11-21T21:52:00.000Z,-5,99999999999,-1,,,,,\n'
        '"METAR KEEE",KEEE,2026-11-21T21:52:00.000Z,10,200,100,,,,,\n'
    )
    found = inputs.read_metars(
        gzip.compress(rows.encode()), {"KCCC": "CCC", "KDDD": "DDD", "KEEE": "EEE"}, NOW
    )
    for code in ("CCC", "DDD"):
        assert (found[code].visibility, found[code].gust) == (None, None)
        assert found[code].kinds == ()
    assert (found["EEE"].visibility, found["EEE"].gust) == (100.0, 200)
    assert inputs.minutes_of("24 hours") == inputs.MINUTES_MAX
    for text in ("25 hours", "1 hour and 2000 minutes", "99999999999999999999 minutes"):
        assert inputs.minutes_of(text) is None
    late = FAA.replace(b"<Max>16 minutes</Max>", b"<Max>25 hours</Max>")
    _, programs = inputs.read_faa(late, NOW)
    departure = [p for p in programs if p.program is FlightsProgram.DEPARTURE_DELAY]
    assert departure[0].minutes is None


def test_the_bounds_are_the_published_files_bounds() -> None:
    schema = FlightsWeatherNow.model_json_schema()["properties"]
    assert schema["visibility"]["anyOf"][0]["maximum"] == inputs.VISIBILITY_MAX
    assert schema["gust"]["anyOf"][0]["maximum"] == inputs.GUST_MAX
    minutes = FlightsProgramNow.model_json_schema()["properties"]["minutes"]
    assert minutes["anyOf"][0]["maximum"] == inputs.MINUTES_MAX


def test_a_report_off_the_pass_clock_never_hides_the_newest_real_one() -> None:
    rows = METARS + (
        '"METAR KAAA",KAAA,2026-11-29T04:00:00.000Z,5,,10,,,,,\n'
        '"METAR KAAA",KAAA,9999-12-31T23:59:59.000Z,5,,10,,,,,\n'
        '"METAR KBBB",KBBB,0001-01-01T00:00:00.000Z,5,,10,,,,,\n'
        '"METAR KBBB",KBBB,0999-06-01T00:00:00.000Z,5,,10,,,,,\n'
        '"METAR KCCC",KCCC,2026-11-01T00:00:00.000Z,5,,10,,,,,\n'
        '"METAR KDDD",KDDD,2026-11-21T22:39:00.000Z,5,,10,,,,,\n'
    )
    stations = {"KAAA": "AAA", "KBBB": "BBB", "KCCC": "CCC", "KDDD": "DDD"}
    with inputs.counting() as dropped:
        found = inputs.read_metars(gzip.compress(rows.encode()), stations, NOW)
    assert found["AAA"].at == datetime(2026, 11, 21, 21, 53, tzinfo=UTC)
    assert found["BBB"].at == datetime(2026, 11, 21, 21, 52, tzinfo=UTC)
    assert "CCC" not in found  # three weeks old: not a report of now
    assert found["DDD"].at == datetime(2026, 11, 21, 22, 39, tzinfo=UTC)  # within the minutes
    assert dropped["times"] == 5


def test_a_source_update_time_after_the_pass_is_not_read() -> None:
    ahead = FAA.replace(b"Sat Nov 21 22:24:16 2026", b"Sat Nov 21 23:32:54 2026")
    with pytest.raises(inputs.InputError, match="off the clock"):
        inputs.read_faa(ahead, NOW)
    old = FAA.replace(b"Sat Nov 21 22:24:16 2026", b"Sat Nov 01 22:24:16 2026")
    with pytest.raises(inputs.InputError, match="off the clock"):
        inputs.read_faa(old, NOW)
    for updated in ("2030-01-01T00:00:00+00:00", "0001-01-01T00:00:00+00:00"):
        doc: dict[str, object] = {"updated": updated, "features": []}
        with pytest.raises(inputs.InputError, match="off the clock"):
            inputs.read_alerts(json.dumps(doc).encode(), {}, NOW)


OBSERVED_HEAD = b"station,valid,sknt,gust,vsby,skyc1,skyc2,skyc3,skyl1,skyl2,skyl3,wxcodes\n"


def test_an_observed_hour_after_the_run_never_marks_a_station_fresh() -> None:
    run = datetime(2026, 11, 21, tzinfo=UTC)
    body = OBSERVED_HEAD + (
        b"AAA,2026-11-20 23:53,5,M,1,OVC,M,M,800,M,M,SN\n"
        b"BBB,2026-11-20 12:53,5,M,10,M,M,M,M,M,M,\n"
        b"BBB,2026-11-23 12:00,5,M,10,M,M,M,M,M,M,\n"
    )
    with inputs.counting() as dropped:
        flags = inputs.read_observed(body, run)
    assert flags.get_column("hour").max() == run
    assert dropped["times"] == 1
    assert inputs.fresh_stations(flags, run) == frozenset({"AAA"})


@pytest.mark.parametrize("valid", ["9999-12-31 23:59", "0001-01-01 00:00", "2026-11-22 99:99", "x"])
def test_one_observed_row_whose_time_does_not_read_is_that_rows_alone(valid: str) -> None:
    run = datetime(2026, 11, 21, tzinfo=UTC)
    body = OBSERVED_HEAD + (
        b"AAA,2026-11-20 23:53,5,M,1,OVC,M,M,800,M,M,SN\n"
        + f"BBB,{valid},5,M,10,M,M,M,M,M,M,\n".encode()
    )
    flags = inputs.read_observed(body, run)
    assert flags.get_column("station").to_list() == ["AAA"]
    assert flags.get_column("snow").to_list() == [True]


def test_values_out_of_range_are_counted_for_the_warning_line() -> None:
    rows = METARS + '"METAR KCCC",KCCC,2026-11-21T21:52:00.000Z,-5,nan,1e999,,OVC,-300,,\n'
    with inputs.counting() as dropped:
        inputs.read_metars(gzip.compress(rows.encode()), {"KCCC": "CCC"}, NOW)
        assert inputs.minutes_of("25 hours") is None
    assert dropped["values"] == 5
    assert inputs.within(-1.0, 1.0) is None  # outside counting(): nothing is counted, no error
