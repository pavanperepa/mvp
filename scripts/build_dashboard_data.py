"""Build the anonymized static data bundle consumed by the Next.js dashboard."""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from lead_pipeline import DEFAULT_WORKBOOK, WorkbookData, load_workbook_data, normalize_email, normalize_phone

if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))

from drive_time_bands import (
    CATCHMENT_MINUTES,
    MAX_MODELED_MINUTES,
    band_for,
    band_metadata,
    weight_for,
)

DEMOGRAPHICS_PATH = ROOT / "data" / "census_market_demographics.csv"
GEOJSON_PATH = ROOT / "data" / "austin_zcta.geojson"
DRIVE_TIMES_PATH = ROOT / "data" / "facility_drive_times.csv"
ISOCHRONES_PATH = ROOT / "data" / "facility_isochrones.geojson"
DEFAULT_OUTPUT = ROOT / "public" / "data" / "dashboard.json"

FACILITIES = (
    {
        "id": "leander",
        "name": "Prime 22 Yards — Leander",
        "shortName": "Leander",
        "address": "15901 Ronald Reagan Blvd, Leander, TX 78641",
        "latitude": 30.567825923437,
        "longitude": -97.802037675885,
    },
    {
        "id": "pflugerville",
        "name": "Prime 22 Yards — Pflugerville",
        "shortName": "Pflugerville",
        "address": "21423 Martin Ln, Pflugerville, TX 78660",
        "latitude": 30.489525283475,
        "longitude": -97.556180674148,
    },
)

ZIP_LABELS = {
    "76511": "Bartlett",
    "76527": "Florence",
    "76530": "Granger",
    "76537": "Jarrell",
    "76573": "Thrall",
    "76574": "Taylor",
    "76578": "Thorndale",
    "78605": "Bertram",
    "78608": "Briggs",
    "78615": "Coupland",
    "78617": "Del Valle",
    "78621": "Elgin",
    "78633": "Georgetown",
    "78674": "Weir",
    "78701": "Downtown Austin",
    "78702": "East Austin",
    "78703": "West Austin / Tarrytown",
    "78704": "South Austin / Bouldin",
    "78705": "UT / West Campus",
    "78712": "UT campus",
    "78719": "Airport / Southeast Austin",
    "78721": "East Austin",
    "78722": "East Austin / Cherrywood",
    "78723": "Northeast Austin / Windsor Park",
    "78724": "Northeast Austin",
    "78725": "East Austin / Hornsby Bend",
    "78726": "NW Austin / Four Points",
    "78730": "NW Austin / River Place",
    "78731": "Northwest Hills",
    "78732": "Steiner Ranch",
    "78733": "West Lake Hills",
    "78734": "Lakeway",
    "78735": "SW Austin / Barton Creek",
    "78736": "SW Austin / Oak Hill",
    "78738": "Bee Cave",
    "78741": "Southeast Austin / Riverside",
    "78742": "Southeast Austin",
    "78746": "West Lake Hills",
    "78750": "NW Austin / Anderson Mill",
    "78751": "Hyde Park",
    "78752": "North Austin / St. Johns",
    "78756": "Central Austin / Rosedale",
    "78757": "North Austin / Crestview",
    "78610": "Buda",
    "78613": "Cedar Park",
    "78626": "Georgetown",
    "78628": "Georgetown",
    "78634": "Hutto",
    "78640": "Kyle",
    "78641": "Leander",
    "78642": "Liberty Hill",
    "78645": "Lago Vista",
    "78653": "Manor",
    "78660": "Pflugerville",
    "78664": "Round Rock",
    "78665": "Round Rock",
    "78681": "Round Rock",
    "78717": "NW Austin / Avery Ranch",
    "78727": "North Austin",
    "78728": "North Austin / Wells Branch",
    "78729": "NW Austin",
    "78744": "Southeast Austin",
    "78745": "South Austin",
    "78748": "South Austin",
    "78749": "Southwest Austin",
    "78753": "North Austin",
    "78754": "Northeast Austin",
    "78758": "North Austin",
    "78759": "Northwest Austin",
}

FORBIDDEN_FRONTEND_KEYS = {
    "accessToken",
    "access_token",
    "full_name",
    "parent_name",
    "student_name",
    "email_norm",
    "phone_norm",
    "address_raw",
    "notes",
    "source_row",
    "token",
    "medical_information",
}


# The selectable market denominators, in dropdown order. "cricket" is the default
# because it is the market the academy sells into; "all" is kept last so the full
# child population stays available as a comparison rather than the headline.
AUDIENCES = (
    {
        "id": "cricket",
        "label": "Cricket-affinity market",
        "shortLabel": "Cricket-affinity",
        "description": "South Asian heritage plus UK, Australia/NZ, Caribbean and Southern/East African families.",
    },
    {
        "id": "southAsian",
        "label": "South Asian heritage",
        "shortLabel": "South Asian",
        "description": "Indian, Pakistani, Bangladeshi, Sri Lankan, Nepalese, Bhutanese, Sikh and Afghan.",
    },
    {
        "id": "indian",
        "label": "Asian Indian",
        "shortLabel": "Indian",
        "description": "ACS detailed group B02018021.",
    },
    {
        "id": "pakistani",
        "label": "Pakistani",
        "shortLabel": "Pakistani",
        "description": "ACS detailed group B02018025.",
    },
    {
        "id": "bangladeshi",
        "label": "Bangladeshi",
        "shortLabel": "Bangladeshi",
        "description": "ACS detailed group B02018022.",
    },
    {
        "id": "sriLankan",
        "label": "Sri Lankan",
        "shortLabel": "Sri Lankan",
        "description": "ACS detailed group B02018027.",
    },
    {
        "id": "otherCricketNations",
        "label": "Other cricket nations",
        "shortLabel": "Other cricket nations",
        "description": "UK, Australia/NZ, Caribbean and Southern/East Africa, counted by place of birth. Small counts with wide margins.",
    },
    {
        "id": "all",
        "label": "All children 5-13",
        "shortLabel": "All children",
        "description": "Every child in the catchment, regardless of background. Comparison baseline.",
    },
)
DEFAULT_AUDIENCE = "cricket"


def _age_band(age: float) -> str | None:
    if 5 <= age < 8:
        return "5_7"
    if 8 <= age < 11:
        return "8_10"
    if 11 <= age < 14:
        return "11_13"
    return None


def _haversine_miles(latitude: float, longitude: float, site: dict[str, Any]) -> float:
    earth_radius = 3958.7613
    lat1, lon1 = math.radians(latitude), math.radians(longitude)
    lat2, lon2 = math.radians(site["latitude"]), math.radians(site["longitude"])
    delta_lat, delta_lon = lat2 - lat1, lon2 - lon1
    value = math.sin(delta_lat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    return 2 * earth_radius * math.asin(math.sqrt(value))


def _contact_lookup(data: WorkbookData) -> dict[str, set[str]]:
    lookup: dict[str, set[str]] = defaultdict(set)
    for row in data.sm_leads.itertuples(index=False):
        for token in (row.email_norm, row.phone_norm):
            if token:
                lookup[token].add(str(row.contact_id))
    return lookup


def _matches(lookup: dict[str, set[str]], email: object, phone: object) -> set[str]:
    identifiers = (normalize_email(email), normalize_phone(phone))
    matched: set[str] = set()
    for identifier in identifiers:
        if identifier:
            matched.update(lookup.get(identifier, set()))
    return matched


def _supplemental_enrichment(
    workbook_path: Path,
    data: WorkbookData,
) -> tuple[dict[str, set[str]], dict[str, set[str]], set[str], dict[str, Any]]:
    lookup = _contact_lookup(data)
    exact_age_bands: dict[str, set[str]] = defaultdict(set)
    exact_age_contacts: set[str] = set()
    registration_age_counts: Counter[str] = Counter()

    for row in data.registrations.itertuples(index=False):
        matched = _matches(lookup, row.email_norm, row.phone_norm)
        if row.student_age_is_plausible:
            age = float(row.student_age)
            band = _age_band(age)
            if band:
                registration_age_counts[band] += 1
            if matched:
                exact_age_contacts.update(matched)
                if band:
                    for contact_id in matched:
                        exact_age_bands[contact_id].add(band)

    workbook = load_workbook(workbook_path, data_only=True, read_only=False)
    whatsapp_contacts: set[str] = set()
    whatsapp_rows = 0
    if "Whatsapp" in workbook.sheetnames:
        sheet = workbook["Whatsapp"]
        for row_index in range(2, sheet.max_row + 1):
            if not any(sheet.cell(row_index, column).value not in (None, "") for column in range(1, 6)):
                continue
            whatsapp_rows += 1
            whatsapp_contacts.update(
                _matches(lookup, sheet.cell(row_index, 2).value, sheet.cell(row_index, 3).value)
            )

    pflugerville_labels: dict[str, set[str]] = defaultdict(set)
    pflugerville_rows = 0
    if "Pfluegerville" in workbook.sheetnames:
        sheet = workbook["Pfluegerville"]
        for row_index in range(2, sheet.max_row + 1):
            if not any(sheet.cell(row_index, column).value not in (None, "") for column in range(1, 10)):
                continue
            pflugerville_rows += 1
            label = str(sheet.cell(row_index, 5).value or "").strip()
            matched = _matches(lookup, sheet.cell(row_index, 6).value, sheet.cell(row_index, 4).value)
            if label:
                for contact_id in matched:
                    pflugerville_labels[contact_id].add(label)

    enrichment_quality = {
        "exactAgeMatchedContacts": len(exact_age_contacts),
        "whatsappRows": whatsapp_rows,
        "whatsappMatchedContacts": len(whatsapp_contacts),
        "pflugervilleRows": pflugerville_rows,
        "pflugervilleMatchedContacts": len(pflugerville_labels),
        "pflugervilleAgeLabelsValidated": False,
        "registrationAgeCounts": {
            "5_7": registration_age_counts["5_7"],
            "8_10": registration_age_counts["8_10"],
            "11_13": registration_age_counts["11_13"],
        },
    }
    return exact_age_bands, pflugerville_labels, whatsapp_contacts, enrichment_quality


def _geojson_zip(feature: dict[str, Any]) -> str:
    properties = feature.get("properties", {})
    value = properties.get("ZCTA5") or properties.get("BASENAME") or properties.get("GEOID") or ""
    digits = "".join(character for character in str(value) if character.isdigit())
    return digits[-5:] if len(digits) >= 5 else ""


def _json_value(value: Any) -> Any:
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_json_value(item) for item in value]
    if isinstance(value, (pd.Timestamp, datetime)):
        return value.isoformat()
    if pd.isna(value):
        return None
    if hasattr(value, "item"):
        return value.item()
    return value


def _audience_estimates(row: Any, weight: float) -> dict[str, dict[str, Any]]:
    """Per-audience child counts for one ZIP, each weighted by its drive band.

    Every audience carries its own margin and confidence, because they are not
    equally solid: the Asian Indian count is a large ACS estimate, while
    Sri Lankan or Australian counts in a single ZIP can have a margin wider than
    the estimate itself. Surfacing that per audience is what stops a dropdown
    from turning noise into a target.
    """
    estimates: dict[str, dict[str, Any]] = {}
    for audience in AUDIENCES:
        audience_id = audience["id"]
        children = getattr(row, f"audience_{audience_id}_children", None)
        moe = getattr(row, f"audience_{audience_id}_moe", None)
        confidence = getattr(row, f"audience_{audience_id}_confidence", None)
        has_value = children is not None and pd.notna(children)
        estimates[audience_id] = {
            "children": float(children) if has_value else None,
            "moe": float(moe) if moe is not None and pd.notna(moe) else None,
            "confidence": str(confidence) if confidence is not None and pd.notna(confidence) else None,
            "reachableChildren": round(float(children) * weight) if has_value else None,
        }
    return estimates


def _empty_audience_estimates() -> dict[str, dict[str, Any]]:
    """Placeholder for ZIPs observed in the workbook but absent from the snapshot."""
    return {
        audience["id"]: {
            "children": None,
            "moe": None,
            "confidence": None,
            "reachableChildren": None,
        }
        for audience in AUDIENCES
    }


def _market_records(
    demographics: pd.DataFrame,
    drive_times: pd.DataFrame,
    observed_zips: set[str],
) -> tuple[list[dict[str, Any]], set[str]]:
    """Assemble per-ZIP market records keyed on routed drive time.

    ZIPs beyond the modeled range are kept whenever leads were actually observed
    there, so nothing a campaign produced ever vanishes from the dashboard.
    """
    drive_lookup = {
        str(row.zip_code).zfill(5): row for row in drive_times.itertuples(index=False)
    }
    records: list[dict[str, Any]] = []
    included: set[str] = set()
    for row in demographics.itertuples(index=False):
        zip_code = str(row.zip_code).zfill(5)
        if pd.isna(row.latitude) or pd.isna(row.longitude):
            continue
        distances = {
            facility["id"]: _haversine_miles(float(row.latitude), float(row.longitude), facility)
            for facility in FACILITIES
        }
        nearest_id = min(distances, key=distances.get)

        routed = drive_lookup.get(zip_code)
        drive_minutes = {
            facility["id"]: (
                float(getattr(routed, f"drive_minutes_{facility['id']}"))
                if routed is not None and pd.notna(getattr(routed, f"drive_minutes_{facility['id']}"))
                else None
            )
            for facility in FACILITIES
        }
        routed_values = [value for value in drive_minutes.values() if value is not None]
        nearest_minutes = min(routed_values) if routed_values else None
        nearest_by_drive = (
            min(
                (key for key, value in drive_minutes.items() if value is not None),
                key=lambda key: drive_minutes[key],
            )
            if routed_values
            else None
        )
        band = band_for(nearest_minutes)
        weight = weight_for(nearest_minutes)

        beyond_model = nearest_minutes is None or nearest_minutes > MAX_MODELED_MINUTES
        if beyond_model and zip_code not in observed_zips:
            continue
        included.add(zip_code)
        records.append(
            {
                "zipCode": zip_code,
                "area": ZIP_LABELS.get(zip_code, "Austin-region ZIP"),
                "latitude": row.latitude,
                "longitude": row.longitude,
                "landSquareMiles": row.land_sq_miles,
                "totalPopulation": row.total_population,
                "children": {
                    "5_7": row.children_5_7,
                    "8_10": row.children_8_10,
                    "11_13": row.children_11_13,
                    "5_13": row.children_5_13,
                },
                "childrenMoe": getattr(row, "children_5_13_moe", None),
                "childrenConfidence": getattr(row, "children_confidence", None),
                "audiences": _audience_estimates(row, weight),
                "reachableChildren": (
                    round(float(row.children_5_13) * weight)
                    if pd.notna(row.children_5_13)
                    else None
                ),
                "childDensity": {
                    "5_7": row.children_5_7_density,
                    "8_10": row.children_8_10_density,
                    "11_13": row.children_11_13_density,
                    "5_13": row.children_5_13_density,
                },
                "community": {
                    "asianIndianEstimate": row.asian_indian_estimate,
                    "asianIndianMoe": row.asian_indian_moe,
                    "asianIndianShare": row.asian_indian_share,
                    "selectedSouthAsianEstimate": row.selected_south_asian_estimate,
                    "selectedSouthAsianMoe": row.selected_south_asian_moe,
                    "selectedSouthAsianShare": row.selected_south_asian_share,
                    "confidence": row.community_confidence,
                },
                "distances": distances,
                "nearestFacilityId": nearest_id,
                "nearestFacilityMiles": distances[nearest_id],
                "driveMinutes": drive_minutes,
                "nearestDriveMinutes": nearest_minutes,
                "nearestFacilityByDrive": nearest_by_drive,
                "driveBand": band,
                "driveWeight": weight,
            }
        )

    missing_observed = observed_zips - included
    for zip_code in sorted(missing_observed):
        records.append(
            {
                "zipCode": zip_code,
                "area": ZIP_LABELS.get(zip_code, "Observed ZIP outside demographic snapshot"),
                "latitude": None,
                "longitude": None,
                "landSquareMiles": None,
                "totalPopulation": None,
                "children": {"5_7": None, "8_10": None, "11_13": None, "5_13": None},
                "childrenMoe": None,
                "childrenConfidence": None,
                "audiences": _empty_audience_estimates(),
                "reachableChildren": None,
                "childDensity": {"5_7": None, "8_10": None, "11_13": None, "5_13": None},
                "community": {
                    "asianIndianEstimate": None,
                    "asianIndianMoe": None,
                    "asianIndianShare": None,
                    "selectedSouthAsianEstimate": None,
                    "selectedSouthAsianMoe": None,
                    "selectedSouthAsianShare": None,
                    "confidence": "Unavailable",
                },
                "distances": {"leander": None, "pflugerville": None},
                "nearestFacilityId": None,
                "nearestFacilityMiles": None,
                "driveMinutes": {"leander": None, "pflugerville": None},
                "nearestDriveMinutes": None,
                "nearestFacilityByDrive": None,
                "driveBand": "unknown",
                "driveWeight": 0.0,
            }
        )
    return records, included | missing_observed


def _scope_summary(zip_markets: list[dict[str, Any]]) -> dict[str, Any]:
    """Summarize addressable market by drive-time band.

    The headline number is the population inside the catchment the business
    actually believes in, rather than everything a wide radius happens to touch.
    """
    per_band: dict[str, dict[str, Any]] = {}
    for band in band_metadata():
        per_band[band["id"]] = {**band, "zipCount": 0, "children": 0, "reachableChildren": 0}
    per_band["unknown"] = {
        "id": "unknown",
        "label": "Drive time unavailable",
        "maxMinutes": None,
        "weight": 0.0,
        "zipCount": 0,
        "children": 0,
        "reachableChildren": 0,
    }

    for market in zip_markets:
        bucket = per_band.get(market.get("driveBand") or "unknown", per_band["unknown"])
        bucket["zipCount"] += 1
        children = market["children"].get("5_13")
        if children is not None and pd.notna(children):
            bucket["children"] += int(children)
            bucket["reachableChildren"] += int(market.get("reachableChildren") or 0)

    within_catchment = sum(
        bucket["children"]
        for bucket in per_band.values()
        if bucket["maxMinutes"] is not None and bucket["maxMinutes"] <= CATCHMENT_MINUTES
    )
    # "unknown" holds observed out-of-region lead ZIPs (Dallas, Houston, out of
    # state). They are kept as records so their leads stay visible, but their
    # population is not part of any Austin market total.
    modeled = [bucket for band_id, bucket in per_band.items() if band_id != "unknown"]
    return {
        "catchmentMinutes": CATCHMENT_MINUTES,
        "childrenWithinCatchment": within_catchment,
        "childrenAllBands": sum(bucket["children"] for bucket in modeled),
        "reachableChildren": sum(bucket["reachableChildren"] for bucket in modeled),
        "bands": list(per_band.values()),
    }


def build_dashboard_bundle(
    workbook_path: Path = ROOT / DEFAULT_WORKBOOK,
    demographics_path: Path = DEMOGRAPHICS_PATH,
    geojson_path: Path = GEOJSON_PATH,
    drive_times_path: Path = DRIVE_TIMES_PATH,
    isochrones_path: Path = ISOCHRONES_PATH,
) -> dict[str, Any]:
    data = load_workbook_data(workbook_path)
    if not demographics_path.exists():
        raise FileNotFoundError(
            f"Missing {demographics_path}. Run 'python scripts/refresh_demographics.py' first."
        )

    exact_age_bands, pflugerville_labels, whatsapp_contacts, enrichment_quality = _supplemental_enrichment(
        workbook_path, data
    )
    internal_ids = sorted(data.sm_leads["contact_id"].astype(str).unique())
    anonymous_ids = {contact_id: f"H{index:04d}" for index, contact_id in enumerate(internal_ids, start=1)}

    lead_facts: list[dict[str, Any]] = []
    for index, row in enumerate(data.sm_leads.itertuples(index=False), start=1):
        internal_contact_id = str(row.contact_id)
        month = row.lead_created_at.strftime("%Y-%m") if pd.notna(row.lead_created_at) else ""
        lead_facts.append(
            {
                "eventId": f"L{index:04d}",
                "contactId": anonymous_ids[internal_contact_id],
                "month": month,
                "zipCode": str(row.zip_code),
                "campaign": str(row.campaign) or "Campaign missing",
                "campaignLocation": str(row.campaign_location),
                "offer": str(row.offer),
                "stage": str(row.stage),
                "positive": bool(row.positive_signal),
                "joinedSignal": bool(row.joined_evidence),
                "noAnswerSignal": bool(row.signal_no_answer),
                "hasWhatsappActivity": internal_contact_id in whatsapp_contacts,
                "manualEntry": bool(row.is_manual_entry),
                "knownAgeBands": sorted(exact_age_bands.get(internal_contact_id, set())),
                "unvalidatedPflugervilleAgeLabels": sorted(pflugerville_labels.get(internal_contact_id, set())),
            }
        )

    demographics = pd.read_csv(demographics_path, dtype={"zip_code": "string"})
    if not drive_times_path.exists():
        raise FileNotFoundError(
            f"Missing {drive_times_path}. Run 'python scripts/build_drive_times.py' first."
        )
    drive_times = pd.read_csv(drive_times_path, dtype={"zip_code": "string"})
    observed_zips = {fact["zipCode"] for fact in lead_facts if fact["zipCode"]}
    zip_markets, included_zips = _market_records(demographics, drive_times, observed_zips)

    source_geojson = json.loads(geojson_path.read_text(encoding="utf-8"))
    geometry_features = []
    for feature in source_geojson.get("features", []):
        zip_code = _geojson_zip(feature)
        if zip_code in included_zips:
            geometry_features.append(
                {
                    "type": "Feature",
                    "properties": {"zipCode": zip_code},
                    "geometry": feature.get("geometry"),
                }
            )

    isochrones = (
        json.loads(isochrones_path.read_text(encoding="utf-8"))
        if isochrones_path.exists()
        else {"type": "FeatureCollection", "features": []}
    )

    age_release = str(demographics["age_release"].dropna().iloc[0]) if len(demographics) else ""
    projection_note = (
        str(demographics["age_projection_note"].dropna().iloc[0])
        if "age_projection_note" in demographics and demographics["age_projection_note"].notna().any()
        else ""
    )
    scope = _scope_summary(zip_markets)

    months = sorted(fact["month"] for fact in lead_facts if fact["month"])
    quality = data.data_quality
    status_completeness = 1 - quality["status_missing"] / quality["sm_lead_events"]
    zip_completeness = quality["zip_present"] / quality["sm_lead_events"]
    activity_completeness = quality["any_activity"] / quality["sm_lead_events"]
    quality_score = round(100 * (status_completeness + zip_completeness + activity_completeness) / 3)
    warnings = [
        f"{quality['status_missing']:,} lead events have no structured status.",
        f"{quality['zip_missing_or_unusable']:,} lead events have no usable ZIP code.",
        "Only recorded calls and messages can be measured; unlogged outreach is not observable.",
        (
            f"Only {enrichment_quality['exactAgeMatchedContacts']:,} lead contacts match a plausible exact student age; "
            "age filters describe market population, not historical lead age."
        ),
        "Pflugerville U-age labels are preserved but excluded from exact age bands until business validation.",
    ]

    bundle = {
        "metadata": {
            "title": "Prime 22 Yards Austin Executive Dashboard",
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "sourceWorkbook": workbook_path.name,
            "monthStart": months[0] if months else "",
            "monthEnd": months[-1] if months else "",
            "ageRelease": age_release,
            "ageProjectionNote": projection_note,
            "communityRelease": "ACS 2024 5-year (2020-2024)",
            "defaultAudience": DEFAULT_AUDIENCE,
            "catchmentMinutes": CATCHMENT_MINUTES,
            "maxModeledMinutes": MAX_MODELED_MINUTES,
            "driveTimeSource": "OSRM free-flow driving times; evening congestion is not modeled.",
            "privacy": "Frontend bundle contains anonymized workbook facts and aggregate ZIP geometry only.",
        },
        "facilities": list(FACILITIES),
        "audiences": [dict(audience) for audience in AUDIENCES],
        "driveBands": band_metadata(),
        "scope": scope,
        "leadFacts": lead_facts,
        "zipMarkets": zip_markets,
        "geometry": {"type": "FeatureCollection", "features": geometry_features},
        "isochrones": isochrones,
        "campaigns": sorted({fact["campaign"] for fact in lead_facts}),
        "stages": [
            "Joined",
            "Trial",
            "Interested",
            "Unreachable / pending",
            "Negative / disqualified",
            "Miscellaneous",
            "Status missing",
        ],
        "quality": {
            "score": quality_score,
            "statusCompleteness": status_completeness,
            "zipCompleteness": zip_completeness,
            "activityCompleteness": activity_completeness,
            "leadEvents": quality["sm_lead_events"],
            "uniqueContacts": quality["sm_unique_contacts"],
            "manualEntries": quality["manual_entries"],
            "joinedStatus": quality["joined_status"],
            "joinedSignals": quality["joined_evidence"],
            "statusMissing": quality["status_missing"],
            "statusMissingWithActivity": quality["status_missing_with_activity"],
            "noStatusNoActivity": quality["no_status_no_activity"],
            "zipMissing": quality["zip_missing_or_unusable"],
            "recordedNoAnswerSignals": quality["ever_no_answer_signal"],
            **enrichment_quality,
            "warnings": warnings,
            "excludedSheets": [
                {"sheet": "Sheet8", "reason": "Duplicate registration rows and QR/link artifacts"},
                {"sheet": "Meet & Greet", "reason": "Unstructured free-form records"},
                {"sheet": "Austin-Leander", "reason": "Unstructured free-form records"},
                {"sheet": "Follow sheet", "reason": "No reliable header schema"},
            ],
            "sheetInventory": data.sheet_inventory.to_dict(orient="records"),
        },
        "methodology": {
            "leadEvent": "One row in SM Leads.",
            "uniqueLead": "A deduplicated parent/contact based on normalized phone or email.",
            "positiveIntent": "Interested, Negotiation, Trial, Joined, or explicit registration/join evidence.",
            "joinSignal": "A joined status or explicit notes-based evidence; it is not payment confirmation.",
            "unreachableOnly": "Recorded unreachable activity and no positive signal in the selected view.",
            "footprint": "Unique leads per 1,000 children ages 5-13.",
            "benchmarkGap": (
                "Directional leads needed to reach the 75th-percentile footprint among in-catchment ZIPs "
                "with at least 500 children ages 5-13 and observed leads."
            ),
            "driveBands": (
                "ZIPs are grouped by routed driving time to the nearer facility rather than straight-line "
                "distance, because the mile-to-minute relationship around these sites is highly uneven. "
                "No ZIP is excluded for being far: bands are weighted, not filtered."
            ),
            "driveTimeCaveat": (
                "Times are free-flow and do not model weekday evening traffic, so they understate the "
                "real trip during practice hours. One centroid per ZIP also averages over large ZIPs."
            ),
            "reachableChildren": (
                "Children ages 5-13 weighted by their drive-time band, used as the market-size term so "
                "distant population cannot inflate an opportunity score."
            ),
            "ageData": (
                "Child counts come from the latest ACS 5-year release at ZIP level, redistributed into "
                "coaching age bands using the 2020 Decennial single-year age shape. ZIP-level age is "
                "never published more recently than the current ACS 5-year vintage."
            ),
            "audience": (
                "The market denominator is a selectable audience, defaulting to the cricket-affinity market "
                "rather than every child in the catchment. Registration records are almost entirely South Asian "
                "families, so the full child population overstates the reachable market by more than an order "
                "of magnitude."
            ),
            "audienceMethod": (
                "Heritage audiences apply a group's share of the ACS detailed-group tally (B02018) to Asian "
                "children ages 5-13 from B01001D, so a community is counted at its own child rate instead of "
                "the county's. Cricket nations outside South Asia leave no trace in the race tables and are "
                "estimated from place of birth (B05006) scaled by the ZIP child rate."
            ),
            "audienceCaveat": (
                "Selecting a narrow audience changes the opportunity ranking, because market size is one of "
                "its two terms. Small audiences in a single ZIP can carry a margin of error wider than the "
                "estimate; each ZIP reports its own confidence for the selected audience."
            ),
            "community": (
                "Aggregate ACS selected-group reports. Categories can overlap and never identify an individual lead. "
                "Audience selection ranks ZIPs by estimated market size; it never classifies a lead."
            ),
        },
    }
    return _json_value(bundle)


def assert_privacy(bundle: dict[str, Any], data: WorkbookData | None = None) -> None:
    def walk(value: Any) -> None:
        if isinstance(value, dict):
            forbidden = FORBIDDEN_FRONTEND_KEYS.intersection(value)
            if forbidden:
                raise AssertionError(f"Forbidden frontend keys: {sorted(forbidden)}")
            for item in value.values():
                walk(item)
        elif isinstance(value, list):
            for item in value:
                walk(item)

    walk(bundle)
    serialized = json.dumps(bundle, ensure_ascii=False).lower()
    if data is not None:
        for token in data.sm_leads["email_norm"].dropna().astype(str):
            if token and token.lower() in serialized:
                raise AssertionError("A normalized lead email was found in the frontend bundle")
        for token in data.sm_leads["phone_norm"].dropna().astype(str):
            if token and token in serialized:
                raise AssertionError("A normalized lead phone was found in the frontend bundle")


def write_dashboard_bundle(bundle: dict[str, Any], output_path: Path = DEFAULT_OUTPUT) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(bundle, ensure_ascii=False, separators=(",", ":"), allow_nan=False),
        encoding="utf-8",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workbook", type=Path, default=ROOT / DEFAULT_WORKBOOK)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    arguments = parser.parse_args()
    bundle = build_dashboard_bundle(arguments.workbook)
    assert_privacy(bundle, load_workbook_data(arguments.workbook))
    write_dashboard_bundle(bundle, arguments.output)
    print(
        f"Wrote {len(bundle['leadFacts']):,} anonymized lead events, "
        f"{len(bundle['zipMarkets']):,} ZIP markets, and "
        f"{len(bundle['geometry']['features']):,} ZIP polygons to {arguments.output}"
    )


if __name__ == "__main__":
    main()
