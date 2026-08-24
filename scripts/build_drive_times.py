"""Compute facility drive times and isochrone rings for the Austin market.

Straight-line distance is a poor proxy around these two sites: the mile-to-minute
relationship is strongly anisotropic, so a ZIP 10 miles away through Austin
traffic can cost more driving time than one 20 miles out along a toll corridor.
This script replaces that proxy with routed durations.

Sources (both keyless):
- OSRM public router for centroid-to-facility driving durations.
- FOSSGIS Valhalla for isochrone polygons drawn on the map.

Durations are free-flow. They do not model weekday evening congestion, which is
exactly when practice happens, so treat them as a floor rather than a promise.
"""

from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))

from drive_time_bands import band_for  # noqa: E402

DATA_DIR = ROOT / "data"
DEMOGRAPHICS_PATH = DATA_DIR / "census_market_demographics.csv"
DRIVE_TIME_OUTPUT = DATA_DIR / "facility_drive_times.csv"
ISOCHRONE_OUTPUT = DATA_DIR / "facility_isochrones.geojson"

USER_AGENT = "Prime22YardsAustinDashboard/2.1 contact@22yardsaustin.com"
OSRM_TABLE_URL = "https://router.project-osrm.org/table/v1/driving/"
VALHALLA_ISOCHRONE_URL = "https://valhalla1.openstreetmap.de/isochrone"

# Facility coordinates mirror scripts/build_dashboard_data.py.
FACILITIES = (
    {"id": "leander", "shortName": "Leander", "latitude": 30.567825923437, "longitude": -97.802037675885},
    {"id": "pflugerville", "shortName": "Pflugerville", "latitude": 30.489525283475, "longitude": -97.556180674148},
)

ISOCHRONE_MINUTES = (15, 30, 45)
# Prefilter radius. Generous enough that no plausible 45-minute ZIP is excluded
# before routing, small enough to keep the routing job modest.
PREFILTER_MILES = 60.0
OSRM_CHUNK = 60
REQUEST_PAUSE_SECONDS = 1.0


def _haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    earth_radius = 3958.7613
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    delta_lat, delta_lon = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    value = math.sin(delta_lat / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lon / 2) ** 2
    return 2 * earth_radius * math.asin(math.sqrt(value))


def _request_json(url: str, *, params: dict | None = None, attempts: int = 4) -> dict:
    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            response = requests.get(url, params=params, headers={"User-Agent": USER_AGENT}, timeout=120)
            response.raise_for_status()
            return response.json()
        except Exception as error:  # noqa: BLE001 - retry any transport or decode failure
            last_error = error
            time.sleep(2**attempt)
    raise RuntimeError(f"Request failed after {attempts} attempts: {url}") from last_error


def candidate_centroids(demographics_path: Path = DEMOGRAPHICS_PATH) -> pd.DataFrame:
    frame = pd.read_csv(demographics_path, dtype={"zip_code": "string"})
    frame = frame.dropna(subset=["latitude", "longitude"]).copy()
    frame["zip_code"] = frame["zip_code"].str.zfill(5)
    nearest = frame.apply(
        lambda row: min(
            _haversine_miles(row["latitude"], row["longitude"], site["latitude"], site["longitude"])
            for site in FACILITIES
        ),
        axis=1,
    )
    return frame.loc[nearest <= PREFILTER_MILES, ["zip_code", "latitude", "longitude"]].reset_index(drop=True)


def fetch_drive_minutes(centroids: pd.DataFrame) -> dict[str, dict[str, float]]:
    """Return {zip_code: {facility_id: minutes}} using OSRM duration tables."""
    minutes: dict[str, dict[str, float]] = {}
    for site in FACILITIES:
        for start in range(0, len(centroids), OSRM_CHUNK):
            chunk = centroids.iloc[start : start + OSRM_CHUNK]
            coordinates = ";".join(
                [f"{site['longitude']},{site['latitude']}"]
                + [f"{row.longitude},{row.latitude}" for row in chunk.itertuples(index=False)]
            )
            payload = _request_json(
                OSRM_TABLE_URL + coordinates,
                params={"sources": "0", "annotations": "duration"},
            )
            if payload.get("code") != "Ok":
                raise RuntimeError(f"OSRM returned {payload.get('code')}: {payload.get('message')}")
            durations = payload["durations"][0][1:]
            for row, seconds in zip(chunk.itertuples(index=False), durations, strict=True):
                if seconds is None:
                    continue
                minutes.setdefault(row.zip_code, {})[site["id"]] = seconds / 60.0
            time.sleep(REQUEST_PAUSE_SECONDS)
    return minutes


def build_drive_time_frame(centroids: pd.DataFrame, minutes: dict[str, dict[str, float]]) -> pd.DataFrame:
    rows: list[dict[str, object]] = []
    for zip_code in centroids["zip_code"]:
        per_site = minutes.get(zip_code, {})
        if not per_site:
            continue
        nearest_id = min(per_site, key=per_site.get)
        nearest_minutes = per_site[nearest_id]
        rows.append(
            {
                "zip_code": zip_code,
                "drive_minutes_leander": per_site.get("leander"),
                "drive_minutes_pflugerville": per_site.get("pflugerville"),
                "drive_minutes_nearest": nearest_minutes,
                "nearest_facility_by_drive": nearest_id,
                "drive_band": band_for(nearest_minutes),
            }
        )
    return pd.DataFrame(rows).sort_values("zip_code").reset_index(drop=True)


def fetch_isochrones() -> dict:
    features: list[dict] = []
    for site in FACILITIES:
        query = {
            "locations": [{"lat": site["latitude"], "lon": site["longitude"]}],
            "costing": "auto",
            "contours": [{"time": value} for value in ISOCHRONE_MINUTES],
            "polygons": True,
            # Raw contours follow individual roads and read as scribble at metro
            # zoom. Denoising drops detached slivers and generalizing smooths the
            # outline into a shape an executive can actually interpret.
            "denoise": 0.6,
            "generalize": 500,
        }
        # Compact separators matter: spaces encode as "+" and Valhalla's query
        # parser rejects the resulting payload.
        payload = _request_json(
            VALHALLA_ISOCHRONE_URL,
            params={"json": json.dumps(query, separators=(",", ":"))},
        )
        for feature in payload.get("features", []):
            contour = feature.get("properties", {}).get("contour")
            if contour is None:
                continue
            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "facilityId": site["id"],
                        "facilityName": site["shortName"],
                        "minutes": int(float(contour)),
                    },
                    "geometry": feature.get("geometry"),
                }
            )
        time.sleep(REQUEST_PAUSE_SECONDS)
    # Draw widest rings first so tighter contours stay visible on top.
    features.sort(key=lambda feature: -feature["properties"]["minutes"])
    return {"type": "FeatureCollection", "features": features}


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    centroids = candidate_centroids()
    print(f"Routing {len(centroids):,} ZIP centroids within {PREFILTER_MILES:.0f} straight-line miles")
    minutes = fetch_drive_minutes(centroids)
    frame = build_drive_time_frame(centroids, minutes)
    frame.to_csv(DRIVE_TIME_OUTPUT, index=False)
    isochrones = fetch_isochrones()
    ISOCHRONE_OUTPUT.write_text(json.dumps(isochrones, separators=(",", ":")), encoding="utf-8")

    summary = frame["drive_band"].value_counts().to_dict()
    print(f"Wrote {len(frame):,} routed ZIP drive times to {DRIVE_TIME_OUTPUT}")
    print(f"  bands: {summary}")
    print(f"Wrote {len(isochrones['features']):,} isochrone polygons to {ISOCHRONE_OUTPUT}")


if __name__ == "__main__":
    main()
