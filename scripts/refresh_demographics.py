"""Refresh the privacy-safe market snapshot used by the executive dashboard.

Sources:
- ACS table B09001 for current child counts by age bracket.
- 2020 Decennial DHC table PCT12 for the single-year age shape used to split
  those brackets into the 5-7, 8-10, and 11-13 coaching bands.
- ACS table B02018 for selected South Asian group context.
- County Population Estimates for an optional forward projection (needs a key).
- 2024 Census Gazetteer and TIGERweb for ZCTA centroids, land area, and shapes.

The ACS supplies the level and the decennial only the shape. ZIP-level age is
never published more recently than the latest ACS 5-year release, so the newest
obtainable vintage is used and labeled rather than approximated.

The large Texas DHC archive is accessed with HTTP range requests. Only the
geography header and PCT12 segment are decompressed; the 868 MB archive is not
downloaded in full.
"""

from __future__ import annotations

import io
import json
import math
import os
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import requests
from remotezip import RemoteZip


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
MARKET_OUTPUT = DATA_DIR / "census_market_demographics.csv"
GEOJSON_OUTPUT = DATA_DIR / "austin_zcta.geojson"

USER_AGENT = "Prime22YardsAustinDashboard/2.0 contact@22yardsaustin.com"
CENSUS_REPORTER_URL = "https://api.censusreporter.org/1.0/data/show/latest"
DHC_ARCHIVE_URL = (
    "https://www2.census.gov/programs-surveys/decennial/2020/data/"
    "demographic-and-housing-characteristics-file/Texas/tx2020.dhc.zip"
)
GAZETTEER_URL = (
    "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/"
    "2024_Gazetteer/2024_Gaz_zcta_national.zip"
)
PEP_URL = "https://api.census.gov/data/2025/pep/charagegroups"
# Austin-Round Rock-San Marcos metro: Travis, Williamson, Hays, Bastrop, Caldwell.
AUSTIN_METRO_COUNTY_FIPS = ("453", "491", "209", "021", "055")
TIGERWEB_QUERY_URL = (
    "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/"
    "PUMA_TAD_TAZ_UGA_ZCTA/MapServer/7/query"
)

TEXAS_ZCTA_GEOLOGY = "860|04000US48"
SOUTH_ASIAN_VARIABLES = tuple(f"B02018{index:03d}" for index in range(21, 29))

# B02018 "Asian alone or in any combination by selected groups", per group rather
# than as one South Asian lump. Splitting them is what lets the dashboard price a
# single audience: the Pakistani market is not the Asian Indian market, and the
# board is asked to fund one campaign at a time.
#
# Census Reporter names these B02018021; the api.census.gov form of the same
# variable is B02018_021E. This pipeline stays on Census Reporter because it
# needs no key.
SOUTH_ASIAN_GROUPS = {
    "indian": "B02018021",
    "bangladeshi": "B02018022",
    "bhutanese": "B02018023",
    "nepalese": "B02018024",
    "pakistani": "B02018025",
    "sikh": "B02018026",
    "sri_lankan": "B02018027",
    "other_south_asian": "B02018028",
    "afghan": "B02018029",
}
GROUPS_TALLIED = "B02018001"

# B01001D "Sex by age (Asian alone)". Supplies the age structure of the Asian
# population itself, so a group's children are counted at that community's own
# child rate instead of the general population's.
ASIAN_AGE_5_9 = ("B01001D004", "B01001D018")
ASIAN_AGE_10_14 = ("B01001D005", "B01001D019")
ASIAN_ALONE_TOTAL = "B01001D001"
# Ages 5-13 are the whole 5-9 bracket plus four fifths of 10-14.
AGE_10_14_TO_10_13 = 0.8

# B05006 place of birth. The cricket nations outside South Asia leave no trace in
# the race tables, so they are counted as foreign-born instead. At ZIP level these
# counts are small and their margins routinely exceed the estimate, which is why
# they are carried as their own low-confidence audience rather than folded
# silently into the core.
CRICKET_BIRTHPLACES = {
    "uk": ("B05006009", "B05006010", "B05006011"),
    "australia_nz": ("B05006132", "B05006133"),
    "southern_east_africa": ("B05006117", "B05006103", "B05006099"),
    "caribbean": ("B05006142", "B05006148", "B05006151", "B05006152", "B05006171"),
}
# Foreign-born adults understate a community that also contains US-born children
# and spouses. ACS nativity splits for these small groups are not publishable at
# ZCTA, so one metro-level multiplier is applied and labeled as an assumption.
FOREIGN_BORN_TO_COMMUNITY = 1.3

# ACS table B09001 "population under 18 years by age". These four brackets cover
# ages 5-14; the coaching bands 5-7, 8-10, and 11-13 straddle them.
ACS_CHILD_BRACKETS = {
    "age_5": "B09001005",
    "age_6_8": "B09001006",
    "age_9_11": "B09001007",
    "age_12_14": "B09001008",
}
ACS_BRACKET_AGES = {
    "age_5": (5,),
    "age_6_8": (6, 7, 8),
    "age_9_11": (9, 10, 11),
    "age_12_14": (12, 13, 14),
}


def _get_json(url: str, params: dict[str, str], timeout: int = 120) -> dict:
    response = requests.get(url, params=params, headers={"User-Agent": USER_AGENT}, timeout=timeout)
    response.raise_for_status()
    return response.json()


def _number(value: object) -> float:
    try:
        result = float(value)
        return result if math.isfinite(result) and result >= 0 else math.nan
    except (TypeError, ValueError):
        return math.nan


def _table_value(tables: dict, table: str, collection: str, variable: str) -> float:
    return _number(tables.get(table, {}).get(collection, {}).get(variable))


def _confidence(estimate: float, moe: float) -> str:
    relative = moe / estimate if estimate > 0 else math.inf
    return "High" if relative <= 0.30 else "Medium" if relative <= 0.60 else "Low"


def fetch_acs_context() -> tuple[pd.DataFrame, dict[str, str]]:
    """Fetch population, detailed Asian groups, Asian age structure, and birthplace.

    All four tables come from one Census Reporter call so they share a release.
    B02018 is kept per group rather than summed, and B01001D and B05006 are new:
    together they turn a group's population share into a count of that group's
    children, which is what the market is actually made of.
    """
    payload = _get_json(
        CENSUS_REPORTER_URL,
        {
            "table_ids": "B01003,B02018,B01001D,B05006",
            "geo_ids": TEXAS_ZCTA_GEOLOGY,
        },
    )
    rows: list[dict[str, float | str]] = []
    for geo_id, tables in payload["data"].items():
        total_population = _table_value(tables, "B01003", "estimate", "B01003001")
        record: dict[str, float | str] = {
            "zip_code": geo_id[-5:],
            "total_population": total_population,
        }

        # Detailed Asian groups, each carried separately so one can be selected.
        for name, variable in SOUTH_ASIAN_GROUPS.items():
            record[f"group_{name}"] = _table_value(tables, "B02018", "estimate", variable)
            record[f"group_{name}_moe"] = _table_value(tables, "B02018", "error", variable)
        record["groups_tallied"] = _table_value(tables, "B02018", "estimate", GROUPS_TALLIED)

        selected_estimates = [
            _table_value(tables, "B02018", "estimate", variable)
            for variable in SOUTH_ASIAN_VARIABLES
        ]
        selected_moes = [
            _table_value(tables, "B02018", "error", variable)
            for variable in SOUTH_ASIAN_VARIABLES
        ]
        selected_estimate = sum(value for value in selected_estimates if pd.notna(value))
        selected_moe = math.sqrt(sum(value**2 for value in selected_moes if pd.notna(value)))
        indian_estimate = record["group_indian"]
        record.update(
            {
                "asian_indian_estimate": indian_estimate,
                "asian_indian_moe": record["group_indian_moe"],
                "asian_indian_share": indian_estimate / total_population if total_population else math.nan,
                "selected_south_asian_estimate": selected_estimate,
                "selected_south_asian_moe": selected_moe,
                "selected_south_asian_share": selected_estimate / total_population if total_population else math.nan,
                "community_confidence": _confidence(selected_estimate, selected_moe),
            }
        )

        # Age structure of the Asian population itself.
        age_5_9 = sum(_table_value(tables, "B01001D", "estimate", column) for column in ASIAN_AGE_5_9)
        age_10_14 = sum(_table_value(tables, "B01001D", "estimate", column) for column in ASIAN_AGE_10_14)
        moe_5_9 = math.sqrt(
            sum(_table_value(tables, "B01001D", "error", column) ** 2 for column in ASIAN_AGE_5_9)
        )
        moe_10_14 = math.sqrt(
            sum(_table_value(tables, "B01001D", "error", column) ** 2 for column in ASIAN_AGE_10_14)
        )
        asian_children = age_5_9 + AGE_10_14_TO_10_13 * age_10_14
        record["asian_alone_population"] = _table_value(tables, "B01001D", "estimate", ASIAN_ALONE_TOTAL)
        record["asian_children_5_13"] = asian_children
        record["asian_children_5_13_moe"] = math.sqrt(
            moe_5_9**2 + (AGE_10_14_TO_10_13 * moe_10_14) ** 2
        )

        # Cricket nations outside South Asia, counted by place of birth.
        for name, columns in CRICKET_BIRTHPLACES.items():
            record[f"born_{name}"] = sum(
                _table_value(tables, "B05006", "estimate", column) for column in columns
            )
            record[f"born_{name}_moe"] = math.sqrt(
                sum(_table_value(tables, "B05006", "error", column) ** 2 for column in columns)
            )
        rows.append(record)

    release = payload.get("release", {})
    return pd.DataFrame(rows), {
        "release_name": str(release.get("name", "ACS 2024 5-year")),
        "release_years": str(release.get("years", "2020-2024")),
    }


def fetch_exact_child_ages() -> pd.DataFrame:
    """Extract PCT12 single-year ages 5-14 for Texas ZCTAs from DHC segment 21.

    These 2020 counts are no longer used as the level of the market. They supply
    the single-year age *shape* used to redistribute the coarser ACS brackets,
    which is the one thing a decennial count still does better than the ACS.
    """
    archive = RemoteZip(DHC_ARCHIVE_URL, headers={"User-Agent": USER_AGENT})
    logrec_to_zip: dict[str, str] = {}
    with archive.open("txgeo2020.dhc") as source:
        for raw_line in source:
            fields = raw_line.decode("latin-1").rstrip("\r\n").split("|")
            if len(fields) > 9 and fields[2] == "871":
                logrec_to_zip[fields[7]] = fields[9][-5:]

    rows: list[dict[str, int | str]] = []
    with archive.open("tx000212020.dhc") as source:
        for raw_line in source:
            fields = raw_line.decode("latin-1").rstrip("\r\n").split("|")
            if len(fields) < 126 or fields[4] not in logrec_to_zip:
                continue
            row: dict[str, int | str] = {"zip_code": logrec_to_zip[fields[4]]}
            for age in range(5, 15):
                male_index = age + 7
                female_index = age + 111
                row[f"shape_age_{age}"] = int(fields[male_index] or 0) + int(fields[female_index] or 0)
            row["children_5_13_2020"] = sum(int(row[f"shape_age_{age}"]) for age in range(5, 14))
            rows.append(row)
    return pd.DataFrame(rows)


def fetch_acs_child_ages() -> tuple[pd.DataFrame, dict[str, str]]:
    """Fetch ACS table B09001 (population under 18 by age) for Texas ZCTAs.

    B09001 is the finest age detail the ACS publishes at ZCTA level:
    age 5, ages 6-8, 9-11, and 12-14. It is the most recent ZIP-level age data
    that exists; single-year ZIP age is only ever published by the decennial.
    """
    payload = _get_json(
        CENSUS_REPORTER_URL,
        {"table_ids": "B09001", "geo_ids": TEXAS_ZCTA_GEOLOGY},
    )
    rows: list[dict[str, float | str]] = []
    for geo_id, tables in payload["data"].items():
        record: dict[str, float | str] = {"zip_code": geo_id[-5:]}
        for label, variable in ACS_CHILD_BRACKETS.items():
            record[f"acs_{label}"] = _table_value(tables, "B09001", "estimate", variable)
            record[f"acs_{label}_moe"] = _table_value(tables, "B09001", "error", variable)
        rows.append(record)
    release = payload.get("release", {})
    return pd.DataFrame(rows), {
        "release_name": str(release.get("name", "ACS 2024 5-year")),
        "release_years": str(release.get("years", "2020-2024")),
    }


def _split_bracket(total: float, shape: list[float]) -> list[float]:
    """Split an ACS bracket total across single years using a 2020 shape.

    Falls back to an even split when the 2020 shape carries no signal, which
    happens in sparsely populated ZCTAs.
    """
    if not math.isfinite(total) or total <= 0:
        return [0.0] * len(shape)
    weight_total = sum(value for value in shape if value > 0)
    if weight_total <= 0:
        return [total / len(shape)] * len(shape)
    return [total * (max(value, 0.0) / weight_total) for value in shape]


def rebalance_child_ages(frame: pd.DataFrame) -> pd.DataFrame:
    """Re-level child counts onto ACS brackets while keeping single-year detail.

    ACS brackets (5, 6-8, 9-11, 12-14) do not align with the coaching age bands
    (5-7, 8-10, 11-13), so the brackets are redistributed to single years using
    the 2020 shape and then re-aggregated. Only ages 5-13 survive; age 14 exists
    solely to make the 12-14 bracket splittable.
    """
    single_years: dict[int, list[float]] = {age: [] for age in range(5, 15)}
    moe_5_13: list[float] = []

    for row in frame.itertuples(index=False):
        shaped: dict[int, float] = {5: _number(getattr(row, "acs_age_5"))}
        if not math.isfinite(shaped[5]):
            shaped[5] = 0.0
        for label, ages in ACS_BRACKET_AGES.items():
            if len(ages) == 1:
                continue
            shape = [float(getattr(row, f"shape_age_{age}") or 0) for age in ages]
            values = _split_bracket(_number(getattr(row, f"acs_{label}")), shape)
            for age, value in zip(ages, values, strict=True):
                shaped[age] = value
        for age in range(5, 15):
            single_years[age].append(shaped.get(age, 0.0))

        # Ages 5-13 draw on the full 6-8 and 9-11 brackets but only part of
        # 12-14, so its error is combined in quadrature with that share.
        share_12_13 = 0.0
        bracket_12_14 = _number(getattr(row, "acs_age_12_14"))
        if bracket_12_14 > 0:
            share_12_13 = (shaped.get(12, 0.0) + shaped.get(13, 0.0)) / bracket_12_14
        components = [
            _number(getattr(row, "acs_age_5_moe")),
            _number(getattr(row, "acs_age_6_8_moe")),
            _number(getattr(row, "acs_age_9_11_moe")),
            _number(getattr(row, "acs_age_12_14_moe")) * share_12_13,
        ]
        moe_5_13.append(math.sqrt(sum(value**2 for value in components if math.isfinite(value))))

    result = frame.copy()
    for age in range(5, 15):
        result[f"age_{age}"] = single_years[age]
    result["children_5_7"] = sum(result[f"age_{age}"] for age in range(5, 8)).round(0)
    result["children_8_10"] = sum(result[f"age_{age}"] for age in range(8, 11)).round(0)
    result["children_11_13"] = sum(result[f"age_{age}"] for age in range(11, 14)).round(0)
    result["children_5_13"] = (
        result["children_5_7"] + result["children_8_10"] + result["children_11_13"]
    )
    result["children_5_13_moe"] = pd.Series(moe_5_13).round(1)
    relative_moe = result["children_5_13_moe"] / result["children_5_13"].replace(0, pd.NA)
    result["children_confidence"] = pd.cut(
        relative_moe.fillna(1.0),
        bins=[-0.01, 0.15, 0.35, float("inf")],
        labels=["High", "Medium", "Low"],
    ).astype("string")
    return result.drop(columns=[column for column in result.columns if column.startswith("shape_age_")])


def fetch_gazetteer() -> pd.DataFrame:
    response = requests.get(GAZETTEER_URL, headers={"User-Agent": USER_AGENT}, timeout=120)
    response.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        text_name = next(name for name in archive.namelist() if name.lower().endswith(".txt"))
        with archive.open(text_name) as source:
            frame = pd.read_csv(source, sep="\t", dtype={"GEOID": "string"})
    frame.columns = [column.strip() for column in frame.columns]
    return frame.rename(
        columns={
            "GEOID": "zip_code",
            "ALAND_SQMI": "land_sq_miles",
            "INTPTLAT": "latitude",
            "INTPTLONG": "longitude",
        }
    )[["zip_code", "land_sq_miles", "latitude", "longitude"]]


def fetch_austin_geojson() -> dict:
    params = {
        "where": "1=1",
        "geometry": "-98.75,29.55,-96.80,31.25",
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "outFields": "GEOID,ZCTA5,BASENAME,NAME",
        "returnGeometry": "true",
        "outSR": "4326",
        "maxAllowableOffset": "0.00035",
        "geometryPrecision": "5",
        "f": "geojson",
    }
    return _get_json(TIGERWEB_QUERY_URL, params, timeout=180)


def fetch_metro_growth_factor() -> tuple[float, str]:
    """Growth in the metro under-18 population between the ACS midpoint and 2025.

    The ACS 5-year estimate is centered on 2022, so it lags a fast-growing metro
    by roughly three years. County Population Estimates close part of that gap.
    They are only published at county level, so the factor is metro-wide: it
    corrects the overall market size without pretending to know which ZIPs grew.

    Requires a Census API key. Without one the snapshot stays on unadjusted ACS
    values, which is the honest default rather than a silent guess.
    """
    api_key = os.environ.get("CENSUS_API_KEY", "").strip()
    if not api_key:
        return 1.0, "No CENSUS_API_KEY set; ACS values used unadjusted."
    try:
        counties = ",".join(AUSTIN_METRO_COUNTY_FIPS)
        payload = _get_json(
            PEP_URL,
            {
                "get": "POP_2022,POP_2025",
                "AGEGROUP": "31",
                "for": f"county:{counties}",
                "in": "state:48",
                "key": api_key,
            },
        )
        header, *rows = payload
        pop_2022 = sum(float(row[header.index("POP_2022")]) for row in rows)
        pop_2025 = sum(float(row[header.index("POP_2025")]) for row in rows)
        if pop_2022 <= 0 or pop_2025 <= 0:
            return 1.0, "County estimates returned no usable population; ACS used unadjusted."
        factor = pop_2025 / pop_2022
        return factor, f"Scaled by {factor:.4f} from Vintage 2025 county under-18 estimates."
    except Exception as error:  # noqa: BLE001 - a projection must never break the build
        return 1.0, f"County estimates unavailable ({type(error).__name__}); ACS used unadjusted."


def apply_forward_projection(frame: pd.DataFrame) -> pd.DataFrame:
    factor, note = fetch_metro_growth_factor()
    result = frame.copy()
    if factor != 1.0:
        for column in ("children_5_7", "children_8_10", "children_11_13", "children_5_13"):
            result[column] = (result[column] * factor).round(0)
        result["children_5_13_moe"] = (result["children_5_13_moe"] * factor).round(1)
    result["age_projection_factor"] = factor
    result["age_projection_note"] = note
    result["age_projected_to"] = 2025 if factor != 1.0 else 2022
    return result


# Audiences the dashboard can price. Each is a set of B02018 groups, a set of
# B05006 birthplaces, or both. "cricket" is the default denominator: the market
# the academy actually sells into, as opposed to every child in the catchment.
AUDIENCES: dict[str, dict[str, object]] = {
    "cricket": {
        "label": "Cricket-affinity total",
        "groups": tuple(SOUTH_ASIAN_GROUPS),
        "birthplaces": tuple(CRICKET_BIRTHPLACES),
    },
    "southAsian": {
        "label": "South Asian heritage",
        "groups": tuple(SOUTH_ASIAN_GROUPS),
        "birthplaces": (),
    },
    "indian": {"label": "Asian Indian", "groups": ("indian",), "birthplaces": ()},
    "pakistani": {"label": "Pakistani", "groups": ("pakistani",), "birthplaces": ()},
    "bangladeshi": {"label": "Bangladeshi", "groups": ("bangladeshi",), "birthplaces": ()},
    "sriLankan": {"label": "Sri Lankan", "groups": ("sri_lankan",), "birthplaces": ()},
    "otherCricketNations": {
        "label": "UK, Australia/NZ, Caribbean, Southern & East Africa",
        "groups": (),
        "birthplaces": tuple(CRICKET_BIRTHPLACES),
    },
    "all": {"label": "All children 5-13", "groups": (), "birthplaces": ()},
}


def _relative(estimate: float, moe: float) -> float:
    """Relative margin of error, treated as total uncertainty when the count is 0."""
    if not math.isfinite(estimate) or estimate <= 0:
        return 1.0
    if not math.isfinite(moe):
        return 1.0
    return moe / estimate


def derive_audience_children(frame: pd.DataFrame) -> pd.DataFrame:
    """Count children 5-13 for each selectable audience.

    Two different instruments, because the Census offers no single one:

    - Race groups (B02018) are counted compositionally. The group's share of the
      Asian tally is applied to *Asian* children from B01001D, not to all
      children. This matters because it counts the community at its own child
      rate; multiplying total children by a population share silently assumes an
      immigrant community has the same age structure as the county.
    - Birthplace groups (B05006) have no age table at this geography, so their
      children are estimated from the ZIP's general child rate and the
      foreign-born-to-community multiplier. This is the weaker of the two and is
      labeled Low confidence wherever it dominates an audience.
    """
    result = frame.copy()
    asian_children = result["asian_children_5_13"].fillna(0.0)
    asian_children_moe = result["asian_children_5_13_moe"].fillna(0.0)
    tally = result["groups_tallied"].fillna(0.0)
    total_population = result["total_population"].fillna(0.0)
    all_children = result["children_5_13"].fillna(0.0)
    # Share of this ZIP's population that is 5-13, used to age the birthplace counts.
    child_rate = (all_children / total_population.replace(0, pd.NA)).fillna(0.0)

    for audience_id, spec in AUDIENCES.items():
        if audience_id == "all":
            result["audience_all_children"] = all_children.round(0)
            result["audience_all_moe"] = result["children_5_13_moe"]
            result["audience_all_confidence"] = result["children_confidence"]
            continue

        groups = list(spec["groups"])  # type: ignore[arg-type]
        birthplaces = list(spec["birthplaces"])  # type: ignore[arg-type]

        group_estimate = sum(
            (result[f"group_{name}"].fillna(0.0) for name in groups),
            start=pd.Series(0.0, index=result.index),
        )
        group_moe = sum(
            (result[f"group_{name}_moe"].fillna(0.0) ** 2 for name in groups),
            start=pd.Series(0.0, index=result.index),
        ) ** 0.5
        group_share = (group_estimate / tally.replace(0, pd.NA)).fillna(0.0).clip(upper=1.0)
        heritage_children = asian_children * group_share
        # Share and child count are independent estimates, so combine relatively.
        heritage_relative = (
            (asian_children_moe / asian_children.replace(0, pd.NA)).fillna(1.0) ** 2
            + (group_moe / group_estimate.replace(0, pd.NA)).fillna(1.0) ** 2
        ) ** 0.5
        heritage_moe = heritage_children * heritage_relative

        born_estimate = sum(
            (result[f"born_{name}"].fillna(0.0) for name in birthplaces),
            start=pd.Series(0.0, index=result.index),
        )
        born_moe = sum(
            (result[f"born_{name}_moe"].fillna(0.0) ** 2 for name in birthplaces),
            start=pd.Series(0.0, index=result.index),
        ) ** 0.5
        born_children = born_estimate * FOREIGN_BORN_TO_COMMUNITY * child_rate
        born_children_moe = born_moe * FOREIGN_BORN_TO_COMMUNITY * child_rate

        children = heritage_children + born_children
        moe = (heritage_moe**2 + born_children_moe**2) ** 0.5
        result[f"audience_{audience_id}_children"] = children.round(0)
        result[f"audience_{audience_id}_moe"] = moe.round(1)
        result[f"audience_{audience_id}_confidence"] = [
            "High" if ratio <= 0.30 else "Medium" if ratio <= 0.60 else "Low"
            for ratio in (moe / children.replace(0, pd.NA)).fillna(1.0)
        ]
    return result


def build_market_snapshot() -> pd.DataFrame:
    shape = fetch_exact_child_ages()
    child_ages, age_release = fetch_acs_child_ages()
    acs, release = fetch_acs_context()
    gazetteer = fetch_gazetteer()
    frame = (
        shape.merge(child_ages, how="outer", on="zip_code")
        .merge(acs, how="left", on="zip_code")
        .merge(gazetteer, how="left", on="zip_code")
    )
    for age in range(5, 15):
        column = f"shape_age_{age}"
        if column not in frame:
            frame[column] = 0
        frame[column] = frame[column].fillna(0)
    frame = rebalance_child_ages(frame)
    frame = apply_forward_projection(frame)
    frame = derive_audience_children(frame)

    for band in ("5_7", "8_10", "11_13", "5_13"):
        frame[f"children_{band}_density"] = (
            frame[f"children_{band}"] / frame["land_sq_miles"].replace(0, pd.NA)
        )
    frame["age_release"] = (
        f"{age_release['release_name']} B09001, single-year shape from 2020 DHC PCT12"
    )
    frame["age_period"] = age_release["release_years"]
    frame["community_release"] = release["release_name"]
    frame["community_period"] = release["release_years"]
    frame["refreshed_at_utc"] = datetime.now(timezone.utc).isoformat()
    return frame.sort_values("zip_code").reset_index(drop=True)


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    market = build_market_snapshot()
    market.to_csv(MARKET_OUTPUT, index=False)
    geojson = fetch_austin_geojson()
    GEOJSON_OUTPUT.write_text(json.dumps(geojson, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {len(market):,} Texas ZCTA demographic rows to {MARKET_OUTPUT}")
    print(f"Wrote {len(geojson.get('features', [])):,} Austin-area polygons to {GEOJSON_OUTPUT}")


if __name__ == "__main__":
    main()
