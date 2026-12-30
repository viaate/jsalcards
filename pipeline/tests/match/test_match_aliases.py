"""config/aliases.yaml: loading, validation and lookups."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from snowlight.match import (
    Aliases,
    Directory,
    Matcher,
    alias_key,
    load_aliases,
    load_directory,
)
from snowlight.match.aliases import DEFAULT_ALIASES_PATH, AliasFile
from snowlight.match.index import haversine_km
from snowlight.sources.stations.registry import load_registry

PIPELINE = Path(__file__).resolve().parents[2]
DIRECTORY = PIPELINE / "out" / "internal" / "directory"


PINNED = {
    "00929246": ("NOTRE DAME HIGH SCHOOL", "NY"),
    "0638770": ("Tahoe-Truckee Unified", "CA"),
    "2003450": ("Arkansas City", "KS"),
    "2004830": ("North Jackson", "KS"),
    "2006420": ("Gardner Edgerton", "KS"),
    "2006930": ("Southern Lyon County", "KS"),
    "2009990": ("Nickerson", "KS"),
    "2010680": ("Piper-Kansas City", "KS"),
    "2302610": ("Auburn Public Schools", "ME"),
    "2305280": ("East Millinocket Public Schools", "ME"),
    "2307530": ("Lisbon Public Schools", "ME"),
    "2308160": ("Medway Public Schools", "ME"),
    "2603870": ("Bangor Public Schools (Van Buren)", "MI"),
    "2611910": ("Delton Kellogg Schools", "MI"),
    "2629220": ("North Central Area Schools", "MI"),
    "2921540": ("MOUNTAIN VIEW-BIRCH TREE R-III", "MO"),
    "320048000224": ("INCLINE ELEMENTARY", "NV"),
    "4025470": ("CANEY VALLEY", "OK"),
    "A1903466": ("NOTRE DAME", "OH"),
    "A9501753": ("INDIANA CHRISTIAN ACADEMY", "IN"),
    "SN000073": ("NOTRE DAME HIGH SCHOOL", "MO"),
}
"""Every NCES id the shipped alias file pins, with the record's NCES name and state,
checked against the file everywhere and against the directory where it is built."""

NAMESAKES = {
    "00929246": "SN000170",
    "A1903466": "SN000269",
    "A9501753": "SN000183",
    "SN000073": "SN000211",
}
"""The pins that settle a namesake just past a market's counties, and that namesake."""

FAR_APART_KM = 140.0
"""How far a pinned school and its namesake past the counties must lie apart."""

PINNED_KIND = {"320048000224": "school", **dict.fromkeys(NAMESAKES, "school")}
"""The pins that name a school; every other pin names a district."""


def test_the_shipped_alias_file_loads_and_holds_only_checked_entries() -> None:
    aliases = load_aliases()
    assert DEFAULT_ALIASES_PATH.name == "aliases.yaml"
    # 18 entries come from a listing seen in a market of the registry; the others
    # settle a namesake just past the counties (:data:`NAMESAKES`).
    assert len(aliases) == 54
    settled = [i for table in aliases.table.values() for ids in table.values() for i in ids]
    assert sum(i in NAMESAKES for i in settled) == 36
    stations = load_registry(PIPELINE / "config" / "sources").stations
    assert set(aliases.table) <= set(stations)
    # Each names a record checked by hand (:data:`PINNED`), of its market's states.
    pinned = {
        (market, record_id)
        for market, entries in aliases.table.items()
        for ids in entries.values()
        for record_id in ids
    }
    assert {record_id for _, record_id in pinned} == set(PINNED)
    for market, record_id in pinned:
        assert PINNED[record_id][1] in stations[market].states


@pytest.mark.skipif(
    not (DIRECTORY / "districts.parquet").exists(), reason="the NCES directory is not built here"
)
def test_the_shipped_aliases_name_records_of_the_directory() -> None:
    aliases = load_aliases()
    directory = load_directory(DIRECTORY)
    assert aliases.problems(directory) == []
    for record_id, (name, state) in PINNED.items():
        record = directory[record_id]
        kind = PINNED_KIND.get(record_id, "district")
        assert (record.name, record.state, record.kind) == (name, state, kind)


@pytest.mark.skipif(
    not (DIRECTORY / "districts.parquet").exists(), reason="the NCES directory is not built here"
)
def test_a_namesake_is_pinned_only_where_the_market_holds_one_school_of_the_name() -> None:
    aliases = load_aliases()
    directory = load_directory(DIRECTORY)
    unpinned = Matcher(directory)
    stations = load_registry(PIPELINE / "config" / "sources").stations
    for market, entries in aliases.table.items():
        station = stations[market]
        for text, ids in entries.items():
            if ids[0] not in NAMESAKES:
                continue
            record_id = ids[0]
            assert len(ids) == 1
            assert station.counties is not None
            counties = station.counties.fips
            school, other = directory[record_id], directory[NAMESAKES[record_id]]
            assert school.county_fips in counties, (market, text)
            assert other.county_fips not in counties, (market, text)
            assert school.point is not None
            assert other.point is not None
            assert haversine_km(school.point, other.point) > FAR_APART_KM
            # Without the namesake's county the name is the school's: only the
            # namesake holds it back.
            found = unpinned.match(text, states=station.states, counties=counties)
            assert found.target is None, (market, text)
            assert found.best is not None
            assert found.best.record.id == record_id
            assert found.runners_up[0].record.id == other.id
            assert "just past them" in found.detail


def test_alias_key_ignores_spacing_and_case() -> None:
    assert alias_key("  Lancaster   SCHOOLS\t") == "lancaster schools"
    assert alias_key("Café Academy") == alias_key("Café academy")
    assert alias_key("Lancaster Schools") != alias_key("Lancaster School")


def test_lookup_is_per_market(tmp_path: Path, handmade_directory: Directory) -> None:
    path = tmp_path / "aliases.yaml"
    path.write_text(
        "schema_version: 1\n"
        "markets:\n"
        "  wxyz:\n"
        '    "FCPS": "SYN-VA-FAIR"\n'
        '    "Old Name Academy": "SYN-GONE"\n'
        "  kabc-tv:\n"
        '    "FCPS": "SYN-PA-LANSD"\n',
        encoding="utf-8",
    )
    aliases = load_aliases(path)
    assert len(aliases) == 3
    assert aliases.lookup("wxyz", "fcps ") == ("SYN-VA-FAIR",)
    assert aliases.lookup("kabc-tv", "FCPS") == ("SYN-PA-LANSD",)
    assert aliases.lookup("other", "FCPS") is None
    assert aliases.lookup(None, "FCPS") is None
    assert aliases.lookup("wxyz", "FCPS Schools") is None
    assert aliases.problems(handmade_directory) == [
        "wxyz: 'old name academy' maps to SYN-GONE, which is not in the directory"
    ]
    assert Aliases().lookup("wxyz", "FCPS") is None


def test_a_listing_may_be_pinned_to_several_records(
    tmp_path: Path, handmade_directory: Directory
) -> None:
    path = tmp_path / "aliases.yaml"
    path.write_text(
        "schema_version: 1\n"
        "markets:\n"
        "  wxyz:\n"
        '    "Kellby Pub. Schs.": ["SYN-MT-KELE", "SYN-MT-GLAH"]\n'
        '    "Brackley Schools":\n'
        '      - "SYN-MT-KELE"\n'
        '      - "SYN-GONE"\n',
        encoding="utf-8",
    )
    aliases = load_aliases(path)
    assert len(aliases) == 2
    assert aliases.lookup("wxyz", "KELLBY PUB.  SCHS.") == ("SYN-MT-KELE", "SYN-MT-GLAH")
    assert aliases.problems(handmade_directory) == [
        "wxyz: 'brackley schools' maps to SYN-GONE, which is not in the directory"
    ]


@pytest.mark.parametrize(
    ("raw", "message"),
    [
        ({"schema_version": 1, "markets": {"wxyz": {"A": []}}}, "no NCES id"),
        ({"schema_version": 1, "markets": {"wxyz": {"A": ["0100005", "0100005"]}}}, "twice"),
        ({"schema_version": 1, "markets": {"wxyz": {"A": ["0100005", "01 5"]}}}, "not an NCES"),
        ({"schema_version": 1, "markets": {"wxyz": {"A": 100005}}}, "valid string"),
        ({"schema_version": 2, "markets": {}}, "schema_version"),
        ({"schema_version": 1}, "markets"),
        ({"schema_version": 1, "markets": {}, "extra": 1}, "extra"),
        ({"schema_version": 1, "markets": {"WXYZ": {}}}, "market id"),
        ({"schema_version": 1, "markets": {"wxyz": {"  ": "0100005"}}}, "empty listing"),
        ({"schema_version": 1, "markets": {"wxyz": {"A": "01 00005"}}}, "not an NCES id"),
        (
            {"schema_version": 1, "markets": {"wxyz": {"Lancaster SD": "1", "lancaster  sd": "2"}}},
            "same listing",
        ),
    ],
)
def test_bad_alias_files_are_refused(raw: object, message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        AliasFile.model_validate(raw)
