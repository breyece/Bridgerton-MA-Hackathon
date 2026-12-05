"""Cross-report regressions use multiple independent real MassDOT PDFs."""
import copy
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_tools"))
import bridge
from extraction import ReviewError, classify_public, extract, narrative_findings, public_classifications, verify_evidence


@unittest.skipUnless(shutil.which("pdftotext"), "Poppler is required")
class PublicRecordTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = {}
        cls.unsupported = {}
        inventory = bridge.rows("DERIVED_bridges.csv")
        for path in sorted((bridge.DATA / "docs/PUBLIC_inspection_reports").glob("*.pdf")):
            try:
                record, _ = extract(path, inventory)
                verify_evidence(record, path)
                cls.records[path.name] = (path, record)
            except ReviewError as exc:
                cls.unsupported[path.name] = str(exc)

    def record(self, prefix):
        return next(value for name, value in self.records.items() if name.startswith(prefix))

    def test_all_nine_public_files_have_an_explained_outcome(self):
        self.assertEqual(len(self.records), 6)
        self.assertEqual(set(self.unsupported), {
            "pittsfield_P-10-023_routine_epa693676.pdf",
            "plymouth_brook_rd_condition_assessment_2010.pdf",
            "plymouth_brook_rd_routine_2020-08-10.pdf"})
        self.assertTrue(all("inventory bridge" in reason for reason in self.unsupported.values()))

    def test_source_classifications_across_five_independent_reports(self):
        cases = [
            ("ashfield_A-13-015", "58.4", "Severe", "Prioritize"),
            ("ashfield_A-13-015", "59.4", "Severe", "Prioritize"),
            ("ashfield_A-13-023", "59.9", "Severe", "ASAP"),
            ("ashfield_A-13-023", "60.1.a", "Severe", "ASAP"),
            ("ashfield_A-13-024", "60.1.a", "Severe", "ASAP"),
            ("ashfield_A-13-025", "58.8", "Severe", "ASAP"),
            ("ashfield_A-13-025", "58.2", "Minor", "Prioritize"),
            ("ashfield_apple", "60.1.j", "Severe", "ASAP"),
        ]
        from extraction import component_key
        for prefix, item, severity, urgency in cases:
            with self.subTest(report=prefix, item=item):
                _, record = self.record(prefix)
                findings = [f for f in record["findings"] if component_key(f["component"]) == item]
                self.assertTrue(findings)
                for finding in findings:
                    self.assertEqual((finding["severity"], finding["urgency"]), (severity, urgency))
                    self.assertTrue(finding["classification_evidence"])
                    self.assertTrue(all(s["item"] == item for s in finding["classification_evidence"]))

    def test_blank_def_cells_and_adjacent_rows_stay_unclassified(self):
        _, watson = self.record("ashfield_A-13-028")
        self.assertTrue(all(f["severity"] == "Unclassified" for f in watson["findings"]))
        for prefix in ("ashfield_A-13-025", "ashfield_apple"):
            path, _ = self.record(prefix)
            table = public_classifications(path)
            self.assertNotIn("60.1.i", table)  # Piles sit immediately above Scour.
            self.assertNotIn("60.1.a", table)  # Pedestals sit above Bridge Seats.
        _, special = self.record("ashfield_A-13-024")
        self.assertEqual(special["inspection_date"], "2025-07-08")
        bearing = next(f for f in special["findings"] if "Bearing Devices" in f["component"])
        self.assertEqual(bearing["severity"], "Unclassified")
        self.assertIn("severely undermined", bearing["description"])

    def test_valid_quote_from_another_component_cannot_supply_severity(self):
        path, original = self.record("ashfield_A-13-025")
        changed = copy.deepcopy(original)
        severe = next(f for f in changed["findings"] if f["severity"] == "Severe")
        minor = next(f for f in changed["findings"] if f["severity"] == "Minor")
        minor["classification_evidence"] = severe["classification_evidence"]
        minor.update(severity="Severe", urgency="ASAP")
        with self.assertRaisesRegex(ReviewError, "classification evidence"):
            verify_evidence(changed, path)

    def test_urgent_codes_escalate_in_complete_reviews_for_multiple_public_bridges(self):
        with tempfile.TemporaryDirectory() as directory:
            for index, (path, _) in enumerate(self.records.values()):
                with self.subTest(report=path.name):
                    run = bridge.initialize(path, f"public-{index}", "2026-12-05", runs_dir=Path(directory))
                    for stage in range(3):
                        bridge.execute_stage(run, stage)
                    proposal = bridge.require_stage(run, 2)
                    for action in proposal["actions"]:
                        if action["severity"] in {"Severe", "Critical"} or action["urgency"] in {"ASAP", "Immediate"}:
                            self.assertEqual(action["route"], "engineer-escalation")
                            self.assertEqual(action["candidates"], [])
                    self.assertFalse(proposal["dispatch_permitted"])

    def test_explicit_critical_codes_and_conflicts_do_not_use_defect_adjectives(self):
        for code in ("C-S-I", "C-H/A", "S/P", "M-P"):
            f = narrative_findings([f"REMARKS\nItem 58.8 - Railing\n\nDEF={code}: Broken rail."])[0]
            self.assertEqual(f["classification"], "report-stated")
        finding = {"component": "Item 58.8 - Railing", "description": "DEF S-A: broken rail", "evidence": {"page": 3, "quote": "DEF S-A: broken rail"},
                   "severity": "Unclassified", "urgency": "Unclassified", "classification": "requires-engineer"}
        classify_public(finding, {"58.8": [{"item": "58.8", "code": "M-P", "page": 1, "quote": "8. Railing M-P"}]})
        self.assertEqual(finding["severity"], "Unclassified")
        self.assertIn("Conflicting", finding["classification_note"])


if __name__ == "__main__":
    unittest.main()
