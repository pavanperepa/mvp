from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import BinaryIO, Iterable

import pandas as pd
from dateutil import parser as date_parser
from openpyxl import load_workbook


DEFAULT_WORKBOOK = Path("22Yards Austin Cricket Registration (Responses).xlsx")

POSITIVE_STAGES = {"Joined", "Trial", "Interested"}
UNREACHABLE_STATUSES = {
    "Not answered",
    "Final Call Not Answered",
    "SMS/Whatsapp sent",
}
NEGATIVE_STATUSES = {"Not Interested", "Not coming", "Do not call", "Wrong Number"}

FORM_AGE_COLUMNS = (7, 22, 31, 36, 42, 48, 55, 61, 68)
FORM_PHONE_COLUMNS = (5, 13, 19, 24, 29, 34, 40, 46, 53, 59, 66, 72)
FORM_PARENT_COLUMNS = (4, 12, 18, 23, 28, 33, 39, 45, 52, 58, 65, 71)
FORM_STUDENT_COLUMNS = (6, 21, 30, 35, 41, 47, 54, 60, 67)
FORM_EXPERIENCE_COLUMNS = (8, 51)


@dataclass
class WorkbookData:
    sm_leads: pd.DataFrame
    registrations: pd.DataFrame
    sheet_inventory: pd.DataFrame
    data_quality: dict[str, int | float]


def clean_text(value: object) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip()


def normalize_email(value: object) -> str:
    text = clean_text(value).lower().replace(" ", "")
    match = re.search(r"[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}", text)
    return match.group(0) if match else ""


def normalize_phone(value: object) -> str:
    text = clean_text(value)
    if text.endswith(".0"):
        text = text[:-2]
    digits = re.sub(r"\D", "", text)
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    return digits if len(digits) == 10 else ""


def extract_zip(value: object) -> str:
    text = clean_text(value)
    match = re.search(r"(?<!\d)(\d{5})(?:-\d{4})?(?!\d)", text)
    return match.group(1) if match else ""


def parse_lead_datetime(value: object) -> pd.Timestamp | pd.NaT:
    if value in (None, ""):
        return pd.NaT
    try:
        parsed = value if isinstance(value, datetime) else date_parser.parse(clean_text(value), fuzzy=True)
        stamp = pd.Timestamp(parsed)
        if stamp.tzinfo is not None:
            stamp = stamp.tz_convert("America/Chicago").tz_localize(None)
        return stamp
    except (ValueError, TypeError, OverflowError):
        return pd.NaT


def infer_campaign_location(value: object) -> str:
    campaign = clean_text(value).lower()
    if "pfl" in campaign:
        return "Pflugerville"
    if any(token in campaign for token in ("austin", "leander", "leader", "hpc", "u7 campaign")):
        return "Leander / Austin"
    return "Unspecified"


def infer_offer(value: object) -> str:
    campaign = clean_text(value).lower()
    if "summer" in campaign:
        return "Summer camp"
    if "lane" in campaign:
        return "Lane rental"
    if "little strikers" in campaign:
        return "Little Strikers"
    if any(token in campaign for token in ("clinic", "meet", "event", "masterclass", "ian")):
        return "Clinic / event"
    if any(token in campaign for token in ("academy", "kids", "u7", "batting", "bowling", "hpc", "train with")):
        return "Academy / coaching"
    return "Other"


def stage_bucket(status: object) -> str:
    current = clean_text(status)
    if current == "Joined":
        return "Joined"
    if current in {"Trial Session Scheduled", "Trial Session Completed"}:
        return "Trial"
    if current in {"Interested", "Negotiation"}:
        return "Interested"
    if current in UNREACHABLE_STATUSES:
        return "Unreachable / pending"
    if current in NEGATIVE_STATUSES:
        return "Negative / disqualified"
    if current == "Miscellaneous":
        return "Miscellaneous"
    return "Status missing"


def joined_evidence(status: object, notes: object) -> bool:
    if clean_text(status) == "Joined":
        return True
    text = clean_text(notes)
    evidence = (
        r"\balready registered\b",
        r"\bkid enrolled\b",
        r"\bjoined the (?:academy|facility)\b",
        r"\bparent joined the academy\b",
        r"(?:^|\|)\s*registered\s*(?:\||$)",
    )
    return any(re.search(pattern, text, re.IGNORECASE) for pattern in evidence)


def note_signal(notes: object, signal: str) -> bool:
    patterns = {
        "no_answer": r"didn.?t pick|did not pick|no response|not answered|voicemail|voice mail|couldn.?t connect|could not connect|call forwarded",
        "visit_trial": r"\bvisit|\btrial|\btrail|coming for|show up",
        "whatsapp": r"whatsapp|text message|left a text|message sent",
        "price": r"expensive|prices?.{0,25}(?:high|higher)|cheap options|fee.{0,20}(?:high|expensive)|afford|budget",
        "distance": r"too far|far away|location.{0,25}far|distance|far for",
        "schedule": r"schedule|timing|time slot|working on the days|school around 7|saturday sunday",
        "age_fit": r"18\s*months|kid.{0,20}(?:3|3\.5|4)\s*(?:yr|year)|turns? 4|too young",
    }
    return bool(re.search(patterns[signal], clean_text(notes), re.IGNORECASE))


def _assign_contact_ids(frame: pd.DataFrame) -> pd.Series:
    if frame.empty:
        return pd.Series(dtype="string")

    parent = list(range(len(frame)))

    def find(index: int) -> int:
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    def union(left: int, right: int) -> None:
        left_root, right_root = find(left), find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    for column in ("email_norm", "phone_norm"):
        seen: dict[str, int] = {}
        for index, token in enumerate(frame[column].fillna("")):
            if not token:
                continue
            if token in seen:
                union(index, seen[token])
            else:
                seen[token] = index

    component_tokens: dict[int, set[str]] = {}
    for index, row in frame.reset_index(drop=True).iterrows():
        root = find(index)
        component_tokens.setdefault(root, set())
        if row["email_norm"]:
            component_tokens[root].add(f"e:{row['email_norm']}")
        if row["phone_norm"]:
            component_tokens[root].add(f"p:{row['phone_norm']}")
        if not component_tokens[root]:
            component_tokens[root].add(f"r:{index}")

    component_ids = {
        root: "C-" + hashlib.sha1("|".join(sorted(tokens)).encode("utf-8")).hexdigest()[:10]
        for root, tokens in component_tokens.items()
    }
    return pd.Series([component_ids[find(index)] for index in range(len(frame))], index=frame.index, dtype="string")


def _first_value(sheet, row: int, columns: Iterable[int]) -> object:
    for column in columns:
        value = sheet.cell(row, column).value
        if value not in (None, ""):
            return value
    return None


def _read_sm_leads(sheet) -> pd.DataFrame:
    records: list[dict[str, object]] = []
    for row in range(2, sheet.max_row + 1):
        if not any(sheet.cell(row, column).value not in (None, "") for column in range(1, 20)):
            continue
        notes = " | ".join(
            clean_text(sheet.cell(row, column).value)
            for column in range(10, 19)
            if clean_text(sheet.cell(row, column).value)
        )
        status = clean_text(sheet.cell(row, 9).value)
        campaign = clean_text(sheet.cell(row, 3).value)
        address = clean_text(sheet.cell(row, 7).value)
        record = {
            "source_row": row,
            "lead_created_at": parse_lead_datetime(sheet.cell(row, 1).value),
            "platform": clean_text(sheet.cell(row, 2).value),
            "campaign": campaign,
            "campaign_location": infer_campaign_location(campaign),
            "offer": infer_offer(campaign),
            "full_name": clean_text(sheet.cell(row, 4).value),
            "email_norm": normalize_email(sheet.cell(row, 5).value),
            "phone_norm": normalize_phone(sheet.cell(row, 6).value),
            "address_raw": address,
            "zip_code": extract_zip(address),
            "otp_verified": clean_text(sheet.cell(row, 8).value),
            "status": status,
            "stage": stage_bucket(status),
            "notes": notes,
            "is_manual_entry": "manual" in campaign.lower(),
            "has_activity": any(sheet.cell(row, column).value not in (None, "") for column in range(11, 19)),
            "has_status": bool(status),
            "has_valid_contact": bool(
                normalize_email(sheet.cell(row, 5).value) or normalize_phone(sheet.cell(row, 6).value)
            ),
            "joined_evidence": joined_evidence(status, notes),
        }
        for signal in ("no_answer", "visit_trial", "whatsapp", "price", "distance", "schedule", "age_fit"):
            record[f"signal_{signal}"] = note_signal(notes, signal)
        records.append(record)

    frame = pd.DataFrame(records)
    frame["contact_id"] = _assign_contact_ids(frame)
    frame["repeat_contact"] = frame.duplicated("contact_id", keep=False)
    frame["positive_signal"] = frame["stage"].isin(POSITIVE_STAGES) | frame["joined_evidence"]
    return frame


def _read_registrations(sheet) -> pd.DataFrame:
    records: list[dict[str, object]] = []
    for row in range(2, sheet.max_row + 1):
        if sheet.cell(row, 1).value in (None, ""):
            continue
        raw_ages: list[float] = []
        for column in FORM_AGE_COLUMNS:
            value = sheet.cell(row, column).value
            try:
                age = float(value)
                if math.isfinite(age):
                    raw_ages.append(age)
            except (TypeError, ValueError):
                pass
        valid_age = next((age for age in raw_ages if 1 <= age <= 99), math.nan)
        program = clean_text(sheet.cell(row, 3).value)
        notes = " | ".join(
            clean_text(sheet.cell(row, column).value)
            for column in range(79, 85)
            if clean_text(sheet.cell(row, column).value)
        )
        records.append(
            {
                "source_row": row,
                "submitted_at": parse_lead_datetime(sheet.cell(row, 1).value),
                "email_norm": normalize_email(sheet.cell(row, 2).value),
                "phone_norm": normalize_phone(_first_value(sheet, row, FORM_PHONE_COLUMNS)),
                "parent_name": clean_text(_first_value(sheet, row, FORM_PARENT_COLUMNS)),
                "student_name": clean_text(_first_value(sheet, row, FORM_STUDENT_COLUMNS)),
                "student_age": valid_age,
                "student_age_is_plausible": bool(not math.isnan(valid_age) and 3 <= valid_age <= 18),
                "experience": clean_text(_first_value(sheet, row, FORM_EXPERIENCE_COLUMNS)),
                "program": program,
                "program_location": infer_campaign_location(program),
                "offer": infer_offer(program),
                "heard_about_us": clean_text(sheet.cell(row, 11).value),
                "notes": notes,
                "has_followup_note": bool(notes),
            }
        )
    frame = pd.DataFrame(records)
    frame["contact_id"] = _assign_contact_ids(frame)
    return frame


def _inventory(workbook) -> pd.DataFrame:
    rows: list[dict[str, object]] = []
    for sheet in workbook.worksheets:
        nonempty_rows = 0
        nonempty_cells = 0
        for row in sheet.iter_rows():
            row_has_data = False
            for cell in row:
                if cell.value not in (None, ""):
                    nonempty_cells += 1
                    row_has_data = True
            nonempty_rows += int(row_has_data)
        rows.append(
            {
                "sheet": sheet.title,
                "nonempty_rows": nonempty_rows,
                "nonempty_cells": nonempty_cells,
                "max_columns": sheet.max_column,
            }
        )
    return pd.DataFrame(rows)


def load_workbook_data(source: str | Path | BinaryIO = DEFAULT_WORKBOOK) -> WorkbookData:
    workbook = load_workbook(source, data_only=True, read_only=False)
    if "SM Leads" not in workbook.sheetnames or "Form Responses 1" not in workbook.sheetnames:
        raise ValueError("Workbook must contain 'SM Leads' and 'Form Responses 1' sheets.")

    sm_leads = _read_sm_leads(workbook["SM Leads"])
    registrations = _read_registrations(workbook["Form Responses 1"])
    inventory = _inventory(workbook)

    invalid_address = sm_leads["address_raw"].ne("") & sm_leads["zip_code"].eq("")
    quality = {
        "sm_lead_events": int(len(sm_leads)),
        "sm_unique_contacts": int(sm_leads["contact_id"].nunique()),
        "registration_rows": int(len(registrations)),
        "registration_contacts": int(registrations["contact_id"].nunique()),
        "status_missing": int((~sm_leads["has_status"]).sum()),
        "status_missing_with_activity": int(((~sm_leads["has_status"]) & sm_leads["has_activity"]).sum()),
        "no_status_no_activity": int(((~sm_leads["has_status"]) & (~sm_leads["has_activity"])).sum()),
        "zip_present": int(sm_leads["zip_code"].ne("").sum()),
        "zip_missing_or_unusable": int(sm_leads["zip_code"].eq("").sum()),
        "address_nonempty_unusable": int(invalid_address.sum()),
        "gender_in_address_field": int(sm_leads["address_raw"].str.lower().isin({"male", "female"}).sum()),
        "joined_status": int(sm_leads["status"].eq("Joined").sum()),
        "joined_evidence": int(sm_leads["joined_evidence"].sum()),
        "ever_no_answer_signal": int(sm_leads["signal_no_answer"].sum()),
        "any_activity": int(sm_leads["has_activity"].sum()),
        "manual_entries": int(sm_leads["is_manual_entry"].sum()),
    }
    return WorkbookData(sm_leads, registrations, inventory, quality)


def aggregate_zip_metrics(leads: pd.DataFrame) -> pd.DataFrame:
    located = leads[leads["zip_code"].ne("")].copy()
    if located.empty:
        return pd.DataFrame(
            columns=[
                "zip_code",
                "unique_leads",
                "lead_events",
                "positive_leads",
                "joined_evidence",
                "unreachable_only",
                "negative_only",
                "status_missing",
            ]
        )

    contact_zip = (
        located.groupby(["zip_code", "contact_id"], as_index=False)
        .agg(
            lead_events=("source_row", "size"),
            positive_signal=("positive_signal", "max"),
            joined_evidence=("joined_evidence", "max"),
            any_unreachable=("stage", lambda values: any(value == "Unreachable / pending" for value in values)),
            any_negative=("stage", lambda values: any(value == "Negative / disqualified" for value in values)),
            all_status_missing=("stage", lambda values: all(value == "Status missing" for value in values)),
        )
    )
    contact_zip["unreachable_only"] = contact_zip["any_unreachable"] & ~contact_zip["positive_signal"]
    contact_zip["negative_only"] = contact_zip["any_negative"] & ~contact_zip["positive_signal"]

    metrics = (
        contact_zip.groupby("zip_code", as_index=False)
        .agg(
            unique_leads=("contact_id", "nunique"),
            lead_events=("lead_events", "sum"),
            positive_leads=("positive_signal", "sum"),
            joined_evidence=("joined_evidence", "sum"),
            unreachable_only=("unreachable_only", "sum"),
            negative_only=("negative_only", "sum"),
            status_missing=("all_status_missing", "sum"),
        )
    )
    for numerator, output in (
        ("positive_leads", "positive_rate"),
        ("joined_evidence", "joined_signal_rate"),
        ("unreachable_only", "unreachable_rate"),
    ):
        metrics[output] = metrics[numerator] / metrics["unique_leads"].replace(0, pd.NA)
    return metrics


def aggregate_campaign_metrics(leads: pd.DataFrame) -> pd.DataFrame:
    if leads.empty:
        return pd.DataFrame()
    grouped = (
        leads.groupby(["campaign", "campaign_location", "offer"], dropna=False)
        .agg(
            lead_events=("source_row", "size"),
            unique_contacts=("contact_id", "nunique"),
            positive=("positive_signal", "sum"),
            joined_evidence=("joined_evidence", "sum"),
            unreachable=("stage", lambda values: sum(value == "Unreachable / pending" for value in values)),
            negative=("stage", lambda values: sum(value == "Negative / disqualified" for value in values)),
            status_missing=("stage", lambda values: sum(value == "Status missing" for value in values)),
            zip_present=("zip_code", lambda values: sum(bool(value) for value in values)),
        )
        .reset_index()
    )
    grouped["positive_rate"] = grouped["positive"] / grouped["lead_events"].replace(0, pd.NA)
    grouped["status_completeness"] = 1 - grouped["status_missing"] / grouped["lead_events"].replace(0, pd.NA)
    grouped["zip_completeness"] = grouped["zip_present"] / grouped["lead_events"].replace(0, pd.NA)
    grouped["confidence"] = grouped.apply(
        lambda row: "High"
        if row["lead_events"] >= 20 and row["status_completeness"] >= 0.9
        else "Medium"
        if row["lead_events"] >= 10 and row["status_completeness"] >= 0.7
        else "Low",
        axis=1,
    )
    return grouped.sort_values(["lead_events", "campaign"], ascending=[False, True]).reset_index(drop=True)


def age_band(age: float) -> str:
    if pd.isna(age) or not 3 <= age <= 18:
        return "Missing / implausible"
    if age <= 5:
        return "3–5"
    if age <= 8:
        return "6–8"
    if age <= 11:
        return "9–11"
    return "12–18"
