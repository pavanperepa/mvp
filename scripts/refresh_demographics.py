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


def fetch_acs_context() -> tuple[pd.DataFrame, dict[str, str]]:
    payload = _get_json(
        CENSUS_REPORTER_URL,
        {"table_ids": "B01003,B02018", "geo_ids": TEXAS_ZCTA_GEOLOGY},
    )
    rows: list[dict[str, float | str]] = []
    for geo_id, tables in payload["data"].items():
        total_population = _table_value(tables, "B01003", "estimate", "B01003001")
        indian_estimate = _table_value(tables, "B02018", "estimate", "B02018021")
        indian_moe = _table_value(tables, "B02018", "error", "B02018021")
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
        relative_moe = selected_moe / selected_estimate if selected_estimate > 0 else math.inf
        confidence = "High" if relative_moe <= 0.30 else "Medium" if relative_moe <= 0.60 else "Low"
        rows.append(
            {
                "zip_code": geo_id[-5:],
                "total_population": total_population,
                "asian_indian_estimate": indian_estimate,
                "asian_indian_moe": indian_moe,
                "asian_indian_share": indian_estimate / total_population if total_population else math.nan,
                "selected_south_asian_estimate": selected_estimate,
                "selected_south_asian_moe": selected_moe,
                "selected_south_asian_share": selected_estimate / total_population if total_population else math.nan,
                "community_confidence": confidence,
            }
        )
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
