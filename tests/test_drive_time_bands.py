"""Tests for drive-time banding and the ACS child-age re-level."""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
for candidate in (ROOT, ROOT / "scripts"):
    if str(candidate) not in sys.path:
        sys.path.insert(0, str(candidate))

from drive_time_bands import CATCHMENT_MINUTES, band_for, band_metadata, weight_for  # noqa: E402
from refresh_demographics import _split_bracket, rebalance_child_ages  # noqa: E402


class TestBands:
    @pytest.mark.parametrize(
        ("minutes", "expected"),
        [(0, "core"), (15, "core"), (15.1, "comfortable"), (30, "comfortable"),
         (31, "stretch"), (45, "stretch"), (46, "outside"), (None, "unknown")],
    )
    def test_boundaries_are_inclusive_of_the_upper_bound(self, minutes, expected):
        assert band_for(minutes) == expected

    def test_weights_decrease_with_distance(self):
        weights = [weight_for(value) for value in (10, 25, 40, 60)]
        assert weights == sorted(weights, reverse=True)
        assert weights[-1] == 0.0

    def test_unknown_drive_time_never_counts_toward_market(self):
        assert weight_for(None) == 0.0

    def test_catchment_matches_a_declared_band_edge(self):
        edges = {band["maxMinutes"] for band in band_metadata()}
        assert CATCHMENT_MINUTES in edges


class TestBracketSplit:
    def test_split_follows_the_supplied_shape(self):
        assert _split_bracket(90, [1, 1, 1]) == [30, 30, 30]
        assert _split_bracket(100, [1, 0, 1]) == [50, 0, 50]

    def test_split_preserves_the_bracket_total(self):
        values = _split_bracket(1_234, [17, 4, 9])
        assert sum(values) == pytest.approx(1_234)

    def test_split_falls_back_to_even_when_shape_is_empty(self):
        assert _split_bracket(60, [0, 0, 0]) == [20, 20, 20]

    def test_split_of_a_missing_bracket_is_zero(self):
        assert _split_bracket(float("nan"), [1, 2, 3]) == [0.0, 0.0, 0.0]


class TestRebalance:
    def _frame(self) -> pd.DataFrame:
        row = {
            "zip_code": "78641",
            "acs_age_5": 1_000.0,
            "acs_age_5_moe": 100.0,
            "acs_age_6_8": 3_000.0,
            "acs_age_6_8_moe": 200.0,
            "acs_age_9_11": 3_000.0,
            "acs_age_9_11_moe": 200.0,
            "acs_age_12_14": 3_000.0,
            "acs_age_12_14_moe": 300.0,
        }
        for age in range(5, 15):
            row[f"shape_age_{age}"] = 100
        return pd.DataFrame([row])

    def test_bands_sum_to_the_five_to_thirteen_total(self):
        result = rebalance_child_ages(self._frame())
        assert (
            result["children_5_7"].iloc[0]
            + result["children_8_10"].iloc[0]
            + result["children_11_13"].iloc[0]
        ) == result["children_5_13"].iloc[0]

    def test_only_two_thirds_of_the_twelve_to_fourteen_bracket_is_used(self):
        # An even shape means ages 12 and 13 take 2/3 of that bracket, and
        # age 14 is discarded because it is outside the coaching range.
        result = rebalance_child_ages(self._frame())
        assert result["children_5_13"].iloc[0] == pytest.approx(1_000 + 3_000 + 3_000 + 2_000, abs=1)

    def test_shape_columns_do_not_leak_into_the_output(self):
        result = rebalance_child_ages(self._frame())
        assert not [column for column in result.columns if column.startswith("shape_age_")]

    def test_margin_of_error_is_reported_and_positive(self):
        result = rebalance_child_ages(self._frame())
        assert result["children_5_13_moe"].iloc[0] > 0
        assert result["children_confidence"].iloc[0] in {"High", "Medium", "Low"}
