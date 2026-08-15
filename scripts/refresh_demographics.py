"""Refresh the privacy-safe market snapshot used by the executive dashboard.

Sources:
- 2020 Decennial DHC table PCT12 for exact single-year ages.
- 2020-2024 ACS table B02018 for selected South Asian group context.
- 2024 Census Gazetteer and TIGERweb for ZCTA centroids, land area, and shapes.

The large Texas DHC archive is accessed with HTTP range requests. Only the
geography header and PCT12 segment are decompressed; the 868 MB archive is not
downloaded in full.
"""

from __future__ import annotations

import io
import json
import math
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
TIGERWEB_QUERY_URL = (
    "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/"
    "PUMA_TAD_TAZ_UGA_ZCTA/MapServer/7/query"
)

TEXAS_ZCTA_GEOLOGY = "860|04000US48"
SOUTH_ASIAN_VARIABLES = tuple(f"B02018{index:03d}" for index in range(21, 29))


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
    """Extract PCT12 ages 5-13 for Texas ZCTAs from DHC segment 21."""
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
            if len(fields) < 125 or fields[4] not in logrec_to_zip:
                continue
            counts: dict[int, int] = {}
            for age in range(5, 14):
                male_index = age + 7
                female_index = age + 111
                counts[age] = int(fields[male_index] or 0) + int(fields[female_index] or 0)
            rows.append(
                {
                    "zip_code": logrec_to_zip[fields[4]],
                    "children_5_7": sum(counts[age] for age in range(5, 8)),
                    "children_8_10": sum(counts[age] for age in range(8, 11)),
                    "children_11_13": sum(counts[age] for age in range(11, 14)),
                    "children_5_13": sum(counts.values()),
                }
            )
    return pd.DataFrame(rows)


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


def build_market_snapshot() -> pd.DataFrame:
    ages = fetch_exact_child_ages()
    acs, release = fetch_acs_context()
    gazetteer = fetch_gazetteer()
    frame = ages.merge(acs, how="left", on="zip_code").merge(gazetteer, how="left", on="zip_code")
    for band in ("5_7", "8_10", "11_13", "5_13"):
        frame[f"children_{band}_density"] = (
            frame[f"children_{band}"] / frame["land_sq_miles"].replace(0, pd.NA)
        )
    frame["age_release"] = "2020 Decennial Census DHC PCT12"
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
