from __future__ import annotations

import unittest
from pathlib import Path

from lead_pipeline import aggregate_campaign_metrics, aggregate_zip_metrics, load_workbook_data
from scripts.build_dashboard_data import assert_privacy, build_dashboard_bundle


class LeadPipelineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = load_workbook_data()

    def test_required_data_is_loaded(self):
        self.assertGreater(len(self.data.sm_leads), 0)
        self.assertGreater(len(self.data.registrations), 0)
        self.assertTrue(self.data.sm_leads["contact_id"].notna().all())
        self.assertTrue(self.data.registrations["contact_id"].notna().all())

    def test_contact_deduplication_is_bounded(self):
        self.assertLessEqual(self.data.sm_leads["contact_id"].nunique(), len(self.data.sm_leads))
        self.assertLessEqual(self.data.registrations["contact_id"].nunique(), len(self.data.registrations))

    def test_join_evidence_contains_joined_status(self):
        quality = self.data.data_quality
        self.assertGreaterEqual(quality["joined_evidence"], quality["joined_status"])

    def test_zip_aggregation_is_contact_based(self):
        metrics = aggregate_zip_metrics(self.data.sm_leads)
        self.assertTrue(metrics["zip_code"].str.fullmatch(r"\d{5}").all())
        self.assertTrue((metrics["unique_leads"] <= metrics["lead_events"]).all())

    def test_campaign_confidence_is_defined(self):
        metrics = aggregate_campaign_metrics(self.data.sm_leads)
        self.assertTrue(metrics["confidence"].isin({"High", "Medium", "Low"}).all())

    def test_current_workbook_baseline(self):
        quality = self.data.data_quality
        self.assertEqual(quality["sm_lead_events"], 350)
        self.assertEqual(quality["sm_unique_contacts"], 328)
        self.assertEqual(quality["zip_present"], 294)
        self.assertEqual(quality["manual_entries"], 23)
        self.assertEqual(quality["joined_status"], 12)
        self.assertEqual(quality["joined_evidence"], 17)

    def test_dashboard_bundle_is_anonymized_and_enriched(self):
        bundle = build_dashboard_bundle()
        assert_privacy(bundle, self.data)
        self.assertEqual(len(bundle["leadFacts"]), 350)
        self.assertEqual(len({row["contactId"] for row in bundle["leadFacts"]}), 328)
        self.assertEqual(bundle["quality"]["exactAgeMatchedContacts"], 8)
        self.assertGreater(bundle["quality"]["whatsappMatchedContacts"], 0)
        self.assertGreater(bundle["quality"]["pflugervilleMatchedContacts"], 0)
        self.assertFalse(bundle["quality"]["pflugervilleAgeLabelsValidated"])
        self.assertTrue(all(row["contactId"].startswith("H") for row in bundle["leadFacts"]))

    def test_exact_age_bands_are_additive(self):
        bundle = build_dashboard_bundle()
        for market in bundle["zipMarkets"]:
            children = market["children"]
            if children["5_13"] is not None:
                self.assertEqual(children["5_13"], children["5_7"] + children["8_10"] + children["11_13"])

    def test_required_static_sources_exist(self):
        self.assertTrue(Path("data/census_market_demographics.csv").exists())
        self.assertTrue(Path("data/austin_zcta.geojson").exists())


if __name__ == "__main__":
    unittest.main()
