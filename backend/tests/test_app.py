import json
import os
import sys
import time
import unittest

os.environ["LOCAL_MODE"] = "1"
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import app  # noqa: E402


def invoke(method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
    event = {"httpMethod": method, "path": path}
    if body is not None:
        event["body"] = json.dumps(body)
    res = app.lambda_handler(event)
    return res["statusCode"], json.loads(res["body"])


class FrostRouteBackendTests(unittest.TestCase):
    def setUp(self):
        invoke("POST", "/demo/reset")

    def test_decay_half_life_math(self):
        now = int(time.time())
        hazard = {"type": "black_ice", "confirmations": 4, "cleared": False, "updatedAt": now}
        c_now = app.compute_confidence(hazard, now)
        c_half = app.compute_confidence(hazard, now + app.DECAY_HALF_LIFE_SEC)
        self.assertEqual(c_now, 1.0)
        self.assertAlmostEqual(c_half, 0.5, delta=0.01)

    def test_cleared_hazard_has_zero_confidence(self):
        now = int(time.time())
        hazard = {"type": "black_ice", "confirmations": 5, "cleared": True, "updatedAt": now}
        breakdown = app.compute_confidence_breakdown(hazard, now)
        self.assertEqual(breakdown["confidence"], 0.0)
        self.assertEqual(breakdown["decayFactor"], 0.0)

    def test_confirmation_boost_and_clear_lifecycle(self):
        status, created = invoke("POST", "/hazards", {"type": "unshoveled", "x": 1, "y": 1, "label": "Deep drift"})
        self.assertEqual(status, 201)
        hz = created["hazard"]
        self.assertEqual(hz["confirmations"], 1)
        self.assertAlmostEqual(hz["confirmationBoost"], 0.55, delta=0.01)

        status, confirmed = invoke("POST", f"/hazards/{hz['id']}/confirm")
        self.assertEqual(status, 200)
        self.assertEqual(confirmed["hazard"]["confirmations"], 2)
        self.assertGreater(confirmed["hazard"]["confidence"], hz["confidence"])

        status, cleared = invoke("POST", f"/hazards/{hz['id']}/clear")
        self.assertEqual(status, 200)
        self.assertTrue(cleared["hazard"]["cleared"])
        self.assertEqual(cleared["hazard"]["confidence"], 0.0)

    def test_default_route_avoids_black_ice_and_explains_detour(self):
        status, data = invoke("POST", "/route", {"start": [0, 0], "end": [4, 4], "profile": "standard"})
        self.assertEqual(status, 200)
        self.assertGreater(data["safest"]["safetyScore"], data["fastest"]["safetyScore"])
        self.assertGreater(data["fastest"]["hazardsEncountered"], 0)
        self.assertEqual(data["safest"]["hazardsEncountered"], 0)
        self.assertGreater(len(data["comparison"]["avoidedHazards"]), 0)
        self.assertGreater(data["comparison"]["safetyGainPts"], 0)
        self.assertGreater(len(data["safest"]["directions"]), 1)

    def test_clearing_ice_updates_fastest_route_safety(self):
        _, before = invoke("POST", "/route", {"start": [0, 0], "end": [4, 4]})
        invoke("POST", "/hazards/hz-101/clear")
        _, after = invoke("POST", "/route", {"start": [0, 0], "end": [4, 4]})
        self.assertGreater(after["fastest"]["safetyScore"], before["fastest"]["safetyScore"])

    def test_time_offset_decays_hazards_without_mutation(self):
        _, now_res = invoke("GET", "/hazards?offsetSec=0")
        _, later_res = invoke("GET", "/hazards?offsetSec=5400")
        _, check_now = invoke("GET", "/hazards?offsetSec=0")
        top_now = now_res["hazards"][0]["confidence"]
        top_later = later_res["hazards"][0]["confidence"]
        self.assertLess(top_later, top_now)
        self.assertEqual(check_now["hazards"][0]["confidence"], top_now)

    def test_geo_radius_filters_far_hazards(self):
        _, all_res = invoke("GET", "/hazards")
        _, near_res = invoke("GET", "/hazards?nearLat=43.656&nearLon=-79.386&radiusM=600")
        self.assertLess(len(near_res["hazards"]), len(all_res["hazards"]))
        for h in near_res["hazards"]:
            self.assertLessEqual(h["distanceMeters"], 600)

    def test_input_validation_rejects_invalid_payloads(self):
        status, _ = invoke("POST", "/hazards", {"type": "volcano", "x": 1, "y": 1})
        self.assertEqual(status, 400)
        status, _ = invoke("POST", "/hazards", {"type": "black_ice", "x": 99, "y": 1})
        self.assertEqual(status, 400)
        status, _ = invoke("POST", "/route", {"start": [0, 0], "end": [10, 10]})
        self.assertEqual(status, 400)
        status, _ = invoke("POST", "/ask", {"question": "   "})
        self.assertEqual(status, 400)

    def test_bad_query_params_do_not_crash(self):
        status, data = invoke("GET", "/hazards?offsetSec=abc&nearLat=bad&radiusM=xyz")
        self.assertEqual(status, 200)
        self.assertIn("hazards", data)

    def test_demo_scenarios_load_expected_counts(self):
        for scenario, expected in [
            ("market_rush", 5),
            ("black_ice_storm", 5),
            ("after_dark_outage", 4),
            ("all_cleared", 2),
        ]:
            status, data = invoke("POST", "/demo/scenario", {"scenario": scenario})
            self.assertEqual(status, 200)
            self.assertEqual(len(data["hazards"]), expected)

    def test_walk_assistant_cites_steps_and_profile(self):
        status, data = invoke(
            "POST",
            "/ask",
            {"question": "Is it safe with a stroller?", "start": [0, 0], "end": [4, 4], "profile": "stroller"},
        )
        self.assertEqual(status, 200)
        self.assertIn("stroller", data["answer"].lower())
        self.assertIn("8 blocks", data["answer"])
        self.assertIn("poweredBy", data)

    def test_options_cors_preflight(self):
        res = app.lambda_handler({"httpMethod": "OPTIONS", "path": "/hazards"})
        self.assertEqual(res["statusCode"], 200)
        self.assertEqual(res["headers"]["Access-Control-Allow-Origin"], "*")

    def test_storage_mode_and_geo_engine_metadata(self):
        status, data = invoke("GET", "/hazards")
        self.assertEqual(status, 200)
        self.assertEqual(data["storageMode"], "local_memory")
        self.assertEqual(data["geoEngine"], "haversine_in_lambda")

    def test_label_sanitization_truncates_oversized_input(self):
        long_label = "  " + ("ice " * 80) + "  "
        status, created = invoke("POST", "/hazards", {"type": "black_ice", "x": 1, "y": 1, "label": long_label})
        self.assertEqual(status, 201)
        self.assertLessEqual(len(created["hazard"]["label"]), 140)
        self.assertFalse(created["hazard"]["label"].startswith(" "))

    def test_missing_hazard_returns_404(self):
        status, _ = invoke("POST", "/hazards/hz-does-not-exist/confirm")
        self.assertEqual(status, 404)
        status, _ = invoke("POST", "/hazards/hz-does-not-exist/clear")
        self.assertEqual(status, 404)

    def test_invalid_json_returns_400(self):
        res = app.lambda_handler({"httpMethod": "POST", "path": "/hazards", "body": "{not valid json"})
        self.assertEqual(res["statusCode"], 400)

    def test_same_start_and_end_returns_zero_steps(self):
        status, data = invoke("POST", "/route", {"start": [2, 2], "end": [2, 2]})
        self.assertEqual(status, 200)
        self.assertEqual(data["safest"]["steps"], 0)
        self.assertEqual(len(data["safest"]["directions"]), 1)

    def test_after_dark_profile_penalizes_unlit_streets(self):
        invoke("POST", "/demo/scenario", {"scenario": "after_dark_outage"})
        _, std_route = invoke("POST", "/route", {"start": [0, 0], "end": [4, 4], "profile": "standard"})
        _, night_route = invoke("POST", "/route", {"start": [0, 0], "end": [4, 4], "profile": "senior_night"})
        self.assertGreaterEqual(night_route["safest"]["lightingPct"], std_route["safest"]["lightingPct"])
        self.assertGreater(night_route["safest"]["estimatedMinutes"], std_route["safest"]["estimatedMinutes"])

    def test_unknown_route_returns_404(self):
        status, _ = invoke("GET", "/nonexistent-endpoint")
        self.assertEqual(status, 404)

    def test_municipal_priority_and_environment_telemetry(self):
        status, data = invoke("GET", "/hazards")
        self.assertEqual(status, 200)
        self.assertIn("environment", data)
        self.assertIn("tempC", data["environment"])
        self.assertIn("refreezeRisk", data["environment"])
        top = data["hazards"][0]
        self.assertGreaterEqual(top["priorityScore"], 45)
        self.assertIn(top["priorityTier"], ("P1", "P2", "P3"))

        invoke("POST", "/demo/scenario", {"scenario": "black_ice_storm"})
        _, storm = invoke("GET", "/hazards")
        self.assertEqual(storm["environment"]["refreezeRisk"], "Severe")

    def test_three_distinct_routes_on_market_rush(self):
        invoke("POST", "/demo/scenario", {"scenario": "market_rush"})
        paths = {}
        for prof in ("standard", "stroller", "senior_night"):
            _, res = invoke("POST", "/route", {"start": [0, 0], "end": [4, 4], "profile": prof})
            paths[prof] = res["safest"]["path"]
        self.assertEqual(len({json.dumps(p) for p in paths.values()}), 3)

    def test_analytics_endpoint_returns_profile_matrix(self):
        invoke("POST", "/demo/scenario", {"scenario": "market_rush"})
        status, data = invoke("GET", "/analytics?sx=0&sy=0&ex=4&ey=4")
        self.assertEqual(status, 200)
        self.assertGreaterEqual(data["activeCount"], 1)
        self.assertIn("black_ice", data["byType"])
        self.assertIn("P1", data["byTier"])
        self.assertEqual(set(data["profiles"].keys()), {"standard", "stroller", "senior_night"})
        self.assertGreater(data["profiles"]["standard"]["safetyScore"], data["fastest"]["safetyScore"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
