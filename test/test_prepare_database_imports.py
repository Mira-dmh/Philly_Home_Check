"""Focused regression tests for the data-cleaning helpers."""

import unittest

from prepare_database_imports import (
    classify_violation,
    clean_date,
    clean_time,
    normalize_fixed_width_id,
    normalize_incident_id,
    normalized_address,
)


class CleaningHelperTests(unittest.TestCase):
    def test_normalizes_fixed_width_property_identifiers(self):
        self.assertEqual(normalize_fixed_width_id("123"), "000000123")
        self.assertEqual(normalize_fixed_width_id("123.000"), "000000123")
        self.assertEqual(normalize_fixed_width_id("001234567"), "001234567")
        self.assertEqual(normalize_fixed_width_id("not-an-id"), "")

    def test_normalizes_incident_identifiers_without_losing_precision(self):
        self.assertEqual(normalize_incident_id("202609025631.00000000"), "202609025631")
        self.assertEqual(normalize_incident_id("202609025631.5"), "202609025631.5")

    def test_normalizes_dates_times_and_addresses(self):
        self.assertEqual(clean_date("2026-06-18 16:18:09+00"), "2026-06-18")
        self.assertEqual(clean_time("04:07:00"), "04:07:00")
        self.assertEqual(normalized_address("  8136  Farnsworth\tSt  "), "8136 FARNSWORTH ST")

    def test_groups_violation_codes_into_app_categories(self):
        self.assertEqual(classify_violation("F-906.2", "FIRE EXTINGUISHERS"), "Fire Safety & Alarms")
        self.assertEqual(classify_violation("PM15-302.4", "EXTERIOR AREA WEEDS"), "Property Maintenance")
        self.assertEqual(classify_violation("A-301.1/65", "NEW USE"), "Administrative & Licensing")
        self.assertEqual(classify_violation("XX-1", "UNRECOGNIZED"), "Other")


if __name__ == "__main__":
    unittest.main()
