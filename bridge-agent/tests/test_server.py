"""HTTP integration tests use isolated review files; demo decisions are untouched."""
import json
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_tools"))
import bridge
from server import ReviewApp, handler_for


class WorkbenchTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.app = ReviewApp(Path(cls.temp.name))
        cls.fixture_run = bridge.initialize(bridge.DATA / "docs" / bridge.DEMO_REPORTS[0][1], "http-fixture", "2026-12-05", runs_dir=cls.app.runs)
        for index in range(3):
            bridge.execute_stage(cls.fixture_run, index)
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler_for(cls.app))
        cls.base = f"http://127.0.0.1:{cls.httpd.server_address[1]}"
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join()
        cls.temp.cleanup()

    def request(self, path, payload=None, extra=None):
        headers = {}
        if payload is not None:
            headers.update({"Content-Type": "application/json", "Origin": self.base, "X-Review-Token": self.app.token})
        headers.update(extra or {})
        request = Request(self.base + path, data=json.dumps(payload).encode() if payload is not None else None, headers=headers)
        try:
            with urlopen(request, timeout=20) as response:
                return response.status, response.headers, response.read()
        except HTTPError as exc:
            try:
                return exc.code, exc.headers, exc.read()
            finally:
                exc.close()

    def test_assets_and_catalog(self):
        code, headers, body = self.request("/")
        self.assertEqual(code, 200)
        self.assertIn(b"Bridge desk", body)
        self.assertIn("script-src 'self'", headers["Content-Security-Policy"])
        for asset in ("/app.js", "/styles.css", "/favicon.svg"):
            self.assertEqual(self.request(asset)[0], 200)
        code, _, body = self.request("/api/reports")
        self.assertEqual(code, 200)
        reports = json.loads(body)["reports"]
        self.assertEqual(len(reports), 109)
        self.assertEqual(sum(r["id"].startswith("SIMULATED_scanned/") for r in reports), 10)

    def test_bootstrap_and_verified_review(self):
        code, _, body = self.request("/api/bootstrap")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["csrf_token"], self.app.token)
        code, _, body = self.request("/api/reviews/http-fixture")
        self.assertEqual(code, 200)
        detail = json.loads(body)
        self.assertEqual(detail["review"]["finding_count"], 5)
        self.assertEqual(detail["review"]["urgent_count"], 1)
        self.assertTrue(detail["review"]["can_decide"])
        self.assertEqual(detail["proposal"]["actions"][0]["route"], "engineer-escalation")

    def test_source_pdf_and_byte_range(self):
        code, headers, body = self.request("/api/reviews/http-fixture/report", extra={"Range": "bytes=0-31"})
        self.assertEqual(code, 206)
        self.assertEqual(len(body), 32)
        self.assertTrue(body.startswith(b"%PDF"))
        self.assertIn("application/pdf", headers["Content-Type"])
        self.assertTrue(headers["Content-Range"].startswith("bytes 0-31/"))
        self.assertEqual(self.request("/api/reviews/http-fixture/report?source=prior")[0], 200)
        self.assertEqual(self.request("/api/reviews/http-fixture/report?source=secret")[0], 404)
        self.assertEqual(self.request("/api/reviews/http-fixture/report", extra={"Range": "bytes=999999999-"})[0], 416)

    def test_weather_source_row_is_exact_and_only_cited_events_are_available(self):
        weather = bridge.require_stage(self.fixture_run, 2)["weather"]
        event = weather["events"][0]
        code, _, body = self.request(f"/api/reviews/http-fixture/weather/{event['event_id']}")
        self.assertEqual(code, 200)
        evidence = json.loads(body)
        source_rows = bridge.rows("PUBLIC_storm_events.csv")
        self.assertEqual(evidence["event"]["source_row"], source_rows[event["record_number"] - 1])
        self.assertEqual(evidence["source"]["sha256"], bridge.digest(bridge.DATA / "PUBLIC_storm_events.csv"))
        self.assertEqual(self.request("/api/reviews/http-fixture/weather/999999999")[0], 404)

    def test_exact_source_location_and_rendered_page(self):
        code, _, body = self.request("/api/reviews/http-fixture/evidence/F005")
        self.assertEqual(code, 200)
        location = json.loads(body)
        self.assertTrue(location["located"])
        self.assertEqual(location["method"], "saved-report-coordinates")
        self.assertGreater(len(location["boxes"]), 0)
        self.assertIn("100% section loss", location["quote"])
        self.assertEqual(location["page"], 1)
        code, headers, png = self.request(location["image_url"])
        self.assertEqual(code, 200)
        self.assertEqual(headers["Content-Type"], "image/png")
        self.assertTrue(png.startswith(b"\x89PNG"))
        self.assertEqual(self.request("/api/reviews/http-fixture/evidence/F001?source=prior")[0], 200)
        self.assertEqual(self.request("/api/reviews/http-fixture/evidence/F999")[0], 404)
        self.assertEqual(self.request("/api/reviews/http-fixture/page/9999.png")[0], 404)
        self.assertEqual(self.request("/api/reviews/http-fixture/page/1.png?source=secret")[0], 404)
        code, _, body = self.request("/api/reviews/http-fixture/report-context?source=prior")
        self.assertEqual(code, 200)
        context = json.loads(body)
        self.assertEqual(context["source"], "prior")
        self.assertFalse(context["located"])
        self.assertEqual(context["boxes"], [])
        self.assertIn("without a highlight", context["reason"])

    def test_cross_origin_and_wrong_token_cannot_write(self):
        payload = {"report_id": self.app.reports()[0]["id"], "as_of": "2026-12-05"}
        self.assertEqual(self.request("/api/reviews", payload, {"Origin": "https://other.example"})[0], 403)
        self.assertEqual(self.request("/api/reviews", payload, {"X-Review-Token": "wrong"})[0], 403)
        self.assertEqual(self.request("/api/reviews", extra={"Host": "other.example"})[0], 403)

    def test_report_paths_and_static_traversal_are_rejected(self):
        self.assertEqual(self.request("/../_shared/rules.json")[0], 404)
        self.assertEqual(self.request("/api/reviews", {"report_id": "../../secret.pdf", "as_of": "2026-12-05"})[0], 409)
        self.assertEqual(self.request("/api/reviews/not-a-review")[0], 404)

    def test_review_creation_and_packet_bound_decision(self):
        # This run exists only under the temporary fixture root, never in demos.
        code, _, body = self.request("/api/reviews", {"report_id": bridge.DEMO_REPORTS[3][1], "as_of": "2026-12-05"})
        self.assertEqual(code, 201, body)
        detail = json.loads(body)
        run_id = detail["review"]["id"]
        payload = {"reviewer": "Test fixture reviewer", "decision": "changes-requested", "rationale": "Test fixture only: confirm scope", "acknowledged": True, "packet_sha256": "old-packet"}
        self.assertEqual(self.request(f"/api/reviews/{run_id}/decision", payload)[0], 409)
        payload["packet_sha256"] = detail["packet_sha256"]
        payload["acknowledged"] = False
        self.assertEqual(self.request(f"/api/reviews/{run_id}/decision", payload)[0], 409)
        payload["acknowledged"] = True
        code, _, body = self.request(f"/api/reviews/{run_id}/decision", payload)
        self.assertEqual(code, 200, body)
        saved = json.loads(body)
        self.assertEqual(saved["decision"]["decision"], "changes-requested")
        self.assertFalse(saved["review"]["can_decide"])
        self.assertFalse(saved["decision"]["dispatch_permitted"])
        self.assertEqual(self.request(f"/api/reviews/{run_id}/decision", payload)[0], 409)
        self.assertTrue((self.app.runs / run_id / "03_recommend/output/decision.json").exists())


if __name__ == "__main__":
    unittest.main()
