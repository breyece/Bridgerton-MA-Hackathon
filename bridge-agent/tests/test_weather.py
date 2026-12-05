"""Check event eligibility, geographic uncertainty, and recommendation scope."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_tools"))
import bridge
from weather import nbi_coordinate, screen_weather


class WeatherTests(unittest.TestCase):
    def setUp(self):
        self.rules = bridge.read_json(bridge.ROOT / "_shared/rules.json")
        self.inventory = {"LAT_016": "42300000", "LONG_017": "072300000", "COUNTY_CODE_003": "011",
                          "FEATURES_DESC_006A": "WATER RIVER", "SCOUR_CRITICAL_113": "4"}
        self.event = {"EVENT_ID": "123", "EPISODE_ID": "12", "EVENT_TYPE": "Flash Flood",
                      "BEGIN_YEARMONTH": "202607", "BEGIN_DAY": "1", "END_YEARMONTH": "202607", "END_DAY": "1",
                      "BEGIN_LAT": "42.51", "BEGIN_LON": "-72.5", "CZ_TYPE": "C", "CZ_FIPS": "11",
                      "CZ_NAME": "FRANKLIN", "EVENT_NARRATIVE": "Road flooded."}

    def screen(self, events, inventory=None):
        return screen_weather(inventory or self.inventory, "2025-06-01", "2026-12-05", events, self.rules)

    def test_nearby_post_report_flood_is_cited_with_exact_row_and_water_scope(self):
        weather = self.screen([self.event])
        event = weather["events"][0]
        self.assertEqual(event["source_row"], self.event)
        self.assertAlmostEqual(event["distance_km"], 1.11, places=2)
        self.assertEqual(event["record_number"], 1)
        self.assertIn("id=123", event["noaa_url"])
        self.assertIn("scour", weather["recommendations"][0]["action"])
        self.assertIn("Later inspections", weather["limitation"])

    def test_far_future_pre_report_incomplete_and_other_weather_are_excluded(self):
        excluded = [dict(self.event, BEGIN_LAT="41.5"),
                    dict(self.event, BEGIN_YEARMONTH="202701", END_YEARMONTH="202701"),
                    dict(self.event, BEGIN_YEARMONTH="202506", END_YEARMONTH="202506"),
                    dict(self.event, END_YEARMONTH="202701"),
                    dict(self.event, BEGIN_YEARMONTH="bad"),
                    dict(self.event, EVENT_TYPE="Thunderstorm Wind")]
        weather = self.screen(excluded)
        self.assertEqual(weather["matched_count"], 0)
        self.assertEqual(weather["recommendations"], [])
        self.assertIn("does not establish that no flooding", weather["limitation"])

    def test_missing_coordinates_require_county_confirmation_never_guessed_distance(self):
        weather = self.screen([dict(self.event, BEGIN_LAT="", BEGIN_LON="")])
        self.assertEqual(weather["events"][0]["match"], "county-only")
        self.assertIsNone(weather["events"][0]["distance_km"])
        self.assertEqual(weather["recommendations"][0]["route"], "verify-weather-location")
        self.assertEqual(self.screen([dict(self.event, BEGIN_LAT="", CZ_TYPE="Z")])["matched_count"], 0)
        self.assertEqual(self.screen([dict(self.event, BEGIN_LAT="", CZ_FIPS="25")])["matched_count"], 0)

    def test_road_crossing_does_not_receive_scour_recommendation(self):
        inv = dict(self.inventory, FEATURES_DESC_006A="RR MBTA", SCOUR_CRITICAL_113="N")
        action = self.screen([self.event], inv)["recommendations"][0]["action"]
        self.assertIn("drainage", action)
        self.assertNotIn("scour", action)

    def test_nbi_coordinate_decoding_and_invalid_values(self):
        self.assertAlmostEqual(nbi_coordinate("42303775"), 42 + 30 / 60 + 37.75 / 3600)
        self.assertAlmostEqual(nbi_coordinate("072462586", True), -(72 + 46 / 60 + 25.86 / 3600))
        self.assertIsNone(nbi_coordinate("42990000"))


if __name__ == "__main__":
    unittest.main()
