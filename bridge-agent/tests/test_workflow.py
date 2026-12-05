"""Behavioral checks for evidence, gating and review decisions on supplied data."""
import copy
import json
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_tools"))
import bridge
from extraction import ReviewError, extract, identify, verify_evidence


@unittest.skipUnless(shutil.which("pdftotext"), "Poppler pdftotext is required")
class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.runs = Path(self.temp.name)
        self.report = bridge.DATA / "docs" / bridge.DEMO_REPORTS[0][1]
        self.rules = bridge.read_json(bridge.ROOT / "_shared" / "rules.json")

    def tearDown(self):
        self.temp.cleanup()

    def new(self, label="review", report=None, prior=None):
        return bridge.initialize(report or self.report, label, "2026-12-05", prior=prior, runs_dir=self.runs)

    def complete(self, run):
        for index in range(3):
            bridge.execute_stage(run, index)
        return bridge.require_stage(run, 2)

    def test_critical_evidence_and_prior_change(self):
        run = self.new()
        proposal = self.complete(run)
        extraction = bridge.require_stage(run, 0)
        self.assertEqual(extraction["current"]["structure_number"], "B160614RMDOTNBI")
        self.assertEqual(len(extraction["current"]["findings"]), 5)
        critical = next(f for f in extraction["current"]["findings"] if f["severity"] == "Critical")
        self.assertIn("100% section loss", critical["description"])
        verify_evidence(extraction["current"], self.report)
        action = next(a for a in proposal["actions"] if a["finding_id"] == critical["id"])
        self.assertEqual(action["route"], "engineer-escalation")
        self.assertEqual(action["change"], "newly-documented")
        self.assertEqual(action["candidates"], [])
        self.assertFalse(proposal["dispatch_permitted"])
        self.assertEqual(proposal["provenance"], "SIMULATED")
        self.assertEqual(bridge.status(run), "awaiting-engineer-review")
        self.assertIsNone(proposal["estimated_cost"])
        weather = proposal["weather"]
        self.assertEqual(weather["source"]["sha256"], bridge.digest(bridge.DATA / "PUBLIC_storm_events.csv"))
        self.assertEqual(weather["source"]["provenance"], "PUBLIC")
        self.assertGreater(weather["matched_count"], 0)
        proof = bridge.read_json(run / "03_recommend/output/check.json")
        self.assertTrue(any(k.endswith("PUBLIC_storm_events.csv") for k in proof["dependencies"]))

    def test_fabricated_quote_rejected(self):
        extraction, _ = extract(self.report, bridge.rows("DERIVED_bridges.csv"))
        extraction["findings"][0]["evidence"]["quote"] = "Invented structural finding"
        with self.assertRaisesRegex(ReviewError, "Unverifiable"):
            verify_evidence(extraction, self.report)

    def test_public_report_preserves_cited_component_codes_and_urgent_routing(self):
        report = bridge.DATA / "docs" / bridge.DEMO_REPORTS[-1][1]
        run = self.new(report=report)
        proposal = self.complete(run)
        extraction = bridge.require_stage(run, 0)["current"]
        self.assertEqual(extraction["provenance"], "PUBLIC")
        self.assertGreater(len(extraction["findings"]), 10)
        railing = [f for f in extraction["findings"] if f["component"] == "Item 58.8 - Railing"]
        self.assertEqual(len(railing), 4)
        self.assertTrue(all((f["severity"], f["urgency"]) == ("Severe", "ASAP") for f in railing))
        self.assertTrue(all(f["classification_evidence"][0]["code"] == "S-A" for f in railing))
        self.assertTrue(all(f["quantity"] is None for f in extraction["findings"]))
        self.assertEqual(sum(a["route"] == "engineer-escalation" for a in proposal["actions"]), 4)
        self.assertTrue(any(f["severity"] == "Unclassified" for f in extraction["findings"]))
        verify_evidence(extraction, report)

    def test_missing_predecessor_blocks_pipeline_and_records_failure(self):
        run = self.new()
        with self.assertRaisesRegex(ReviewError, "no passing check"):
            bridge.execute_stage(run, 1)
        self.assertTrue((run / "02_reconcile/output/check.md").read_text().startswith("fail:"))
        self.assertFalse((run / "03_recommend/output/proposal.json").exists())
        self.assertTrue(bridge.status(run).startswith("blocked:"))

    def test_edited_artifact_blocks_downstream_and_clears_old_proposal(self):
        run = self.new()
        self.complete(run)
        artifact = run / "01_extract/output/findings.json"
        record = bridge.read_json(artifact)
        record["current"]["findings"][0]["severity"] = "Critical"
        bridge.write_json(artifact, record)
        with self.assertRaisesRegex(ReviewError, "stale"):
            bridge.execute_stage(run, 1)
        self.assertFalse((run / "03_recommend/output/proposal.json").exists())
        self.assertTrue(bridge.status(run).startswith("blocked:"))

    def test_edited_human_view_cannot_be_approved(self):
        run = self.new()
        self.complete(run)
        view = run / "03_recommend/output/proposal.md"
        view.write_text(view.read_text() + "\nChanged presentation\n")
        with self.assertRaisesRegex(ReviewError, "stale"):
            bridge.decision(run, "Test reviewer", "approved", "Test-only attestation")

    def test_source_change_invalidates_packet(self):
        report = self.runs / self.report.name
        shutil.copyfile(self.report, report)
        run = self.new(report=report)
        self.complete(run)
        report.write_bytes(report.read_bytes() + b"\nchanged\n")
        with self.assertRaisesRegex(ReviewError, "Source changed"):
            bridge.require_stage(run, 2)

    def test_changed_weather_source_invalidates_recommendation(self):
        data = self.runs / "data"
        data.mkdir()
        for name in ("DERIVED_bridges.csv", "DERIVED_rating_history.csv", "SIMULATED_work_orders.csv",
                     "SIMULATED_crews_calendar.csv", "PUBLIC_storm_events.csv", "SOURCES.csv"):
            shutil.copyfile(bridge.DATA / name, data / name)
        with patch.object(bridge, "DATA", data):
            run = self.new()
            self.complete(run)
            storms = data / "PUBLIC_storm_events.csv"
            storms.write_bytes(storms.read_bytes() + b"\n")
            with self.assertRaisesRegex(ReviewError, "stale"):
                bridge.require_stage(run, 2)

    def test_review_bound_to_packet_and_cannot_be_overwritten(self):
        run = self.new()
        self.complete(run)
        bridge.decision(run, "Test-only reviewer", "changes-requested", "Fixture only: revise scope")
        self.assertEqual(bridge.status(run), "changes-requested")
        decision = bridge.read_json(run / "03_recommend/output/decision.json")
        self.assertEqual(decision["packet_sha256"], bridge.packet_digest(run))
        self.assertFalse(decision["dispatch_permitted"])
        with self.assertRaisesRegex(ReviewError, "already exists"):
            bridge.decision(run, "Someone else", "approved", "Overwrite attempt")
        with self.assertRaisesRegex(ReviewError, "recorded decision"):
            bridge.execute_stage(run, 0)

    def test_ambiguous_identity_and_mismatched_prior_stop(self):
        inventory = bridge.rows("DERIVED_bridges.csv")
        with self.assertRaisesRegex(ReviewError, "found 2"):
            identify([inventory[0]["STRUCTURE_NUMBER_008"] + " " + inventory[1]["STRUCTURE_NUMBER_008"]], inventory)
        wrong_prior = bridge.DATA / "docs" / bridge.DEMO_REPORTS[3][1]
        with self.assertRaisesRegex(ReviewError, "same bridge"):
            self.new(prior=wrong_prior)
        self.assertFalse((self.runs / "review").exists())

    def test_missing_prior_finding_never_implies_resolution(self):
        run = self.new()
        bridge.execute_stage(run, 0)
        extraction = copy.deepcopy(bridge.require_stage(run, 0))
        extraction["current"]["findings"] = extraction["current"]["findings"][:1]
        reconciled = bridge.reconcile_record(extraction, bridge.read_json(run / "inventory.json"), [], [], "2026-12-05", self.rules)
        self.assertGreater(len(reconciled["not_mentioned"]), 0)
        self.assertTrue(all(f["state"] == "not-mentioned-resolution-unknown" for f in reconciled["not_mentioned"]))

    def test_winter_and_bookings_are_lower_bounds_not_dispatch(self):
        crews = [c for c in bridge.rows("SIMULATED_crews_calendar.csv") if c["CREW"].startswith("D6-")]
        finding = {"component": "DECK / Joints", "description": "Joint seal torn", "severity": "Minor", "urgency": "Schedule", "classification": "report-stated"}
        action = bridge.recommend_action(finding, crews, "2026-12-05", self.rules, True)
        self.assertEqual(len(action["candidates"]), 3)
        self.assertTrue(all(c["not_before"] == "2027-04-01" for c in action["candidates"]))
        self.assertIn("not appointments", action["constraint"])
        finding.update(component="DECK / Railing", description="Railing posts loose")
        action = bridge.recommend_action(finding, crews, "2026-12-05", self.rules, True)
        self.assertTrue(all(c["not_before"] == "2027-01-16" for c in action["candidates"]))
        town_action = bridge.recommend_action(finding, crews, "2026-12-05", self.rules, False)
        self.assertEqual(town_action["candidates"], [])
        self.assertEqual(town_action["route"], "owner-scope-review")

    def test_ocr_failure_stops_without_initializing_a_review(self):
        scanned = bridge.DATA / "docs/SIMULATED_scanned/B-16-061_4RM_Boston_routine_2024-03-20_SCANNED.pdf"
        with patch("extraction.read_pdf", side_effect=ReviewError("OCR could not read this PDF")):
            with self.assertRaisesRegex(ReviewError, "OCR"):
                self.new(report=scanned)
        self.assertEqual(list(self.runs.iterdir()), [])

    def test_existing_run_and_path_traversal_rejected(self):
        self.new()
        with self.assertRaisesRegex(ReviewError, "already exists"):
            self.new()
        with self.assertRaisesRegex(ReviewError, "Run ID"):
            self.new(label="../../escape")

    def test_context_contains_one_finding_and_stays_bounded(self):
        run = self.new()
        self.complete(run)
        rendered = bridge.finding_context(run, "F005")
        context = json.loads(rendered)
        self.assertEqual(context["finding"]["id"], "F005")
        self.assertNotIn("findings", context)
        self.assertLess(len(rendered.encode()), 24000)


if __name__ == "__main__":
    unittest.main()
