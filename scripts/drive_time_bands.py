"""Shared drive-time band definitions.

Bands replace the previous hard straight-line catchment. Nothing is silently
dropped: every band is retained in the bundle and labeled, so ZIPs beyond the
comfortable range stay visible instead of disappearing from the dashboard.

Weights express how much a child in each band counts toward addressable market.
They are planning judgments, stated openly in the UI, not measured propensities.
"""

from __future__ import annotations

from typing import Any

# (band id, label, inclusive upper bound in minutes, market weight)
DRIVE_BANDS: tuple[tuple[str, str, float, float], ...] = (
    ("core", "Core (≤15 min)", 15.0, 1.00),
    ("comfortable", "Comfortable (15–30 min)", 30.0, 0.60),
    ("stretch", "Stretch (30–45 min)", 45.0, 0.20),
    ("outside", "Outside (>45 min)", float("inf"), 0.00),
)

# Headline scope: the drive time the business believes families will accept.
CATCHMENT_MINUTES = 30.0

# ZIPs beyond this are only kept when leads were actually observed there.
MAX_MODELED_MINUTES = 45.0


def band_for(minutes: float | None) -> str:
    if minutes is None:
        return "unknown"
    for band_id, _label, upper, _weight in DRIVE_BANDS:
        if minutes <= upper:
            return band_id
    return "outside"


def weight_for(minutes: float | None) -> float:
    if minutes is None:
        return 0.0
    for _band_id, _label, upper, weight in DRIVE_BANDS:
        if minutes <= upper:
            return weight
    return 0.0


def band_metadata() -> list[dict[str, Any]]:
    return [
        {
            "id": band_id,
            "label": label,
            "maxMinutes": None if upper == float("inf") else upper,
            "weight": weight,
        }
        for band_id, label, upper, weight in DRIVE_BANDS
    ]
