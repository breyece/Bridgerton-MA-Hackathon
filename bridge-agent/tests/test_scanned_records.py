"""OCR regression against independently supplied digital versions of all scans."""
import copy
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_tools"))
import bridge
from extraction import ReviewError, compact, extract, verify_evidence
from evidence import locate_quote
from pdf_source import local_ocr


class OCRAvailabilityTests(unittest.TestCase):
    def test_unsupported_platform_explains_required_ocr_without_guessing(self):
        with patch("pdf_source.sys.platform", "linux"):
            with self.assertRaisesRegex(ReviewError, "OCR requires macOS"):
                local_ocr(Path("not-opened.pdf"), "unused")


@unittest.skipUnless(sys.platform == "darwin" and shutil.which("swiftc") and shutil.which("pdftotext"), "Local macOS OCR tools are required")
class ScannedRecordTests(unittest.TestCase):
    def test_all_scans_either_match_digital_labels_or_explain_unreadable_identity_fields(self):
        inventory = bridge.rows("DERIVED_bridges.csv")
        scans = sorted((bridge.DATA / "docs/SIMULATED_scanned").glob("*.pdf"))
        self.assertEqual(len(scans), 10)
        for scan in scans:
            with self.subTest(report=scan.name):
                if scan.name.startswith("B-16-649"):
                    # Vision reads DEC as DEG. Never substitute the footer's
                    # Dec 5, 2026 date for the unreadable inspection-date cell.
                    with self.assertRaisesRegex(ReviewError, "inspection-date field"):
                        extract(scan, inventory)
                    continue
                digital = bridge.DATA / "docs/SIMULATED_inspection_reports" / scan.name.replace("_SCANNED", "")
                expected, _ = extract(digital, inventory)
                actual, _ = extract(scan, inventory)
                self.assertEqual(actual["structure_number"], expected["structure_number"])
                self.assertEqual(actual["inspection_date"], expected["inspection_date"])
                self.assertEqual(len(actual["findings"]), len(expected["findings"]))
                for recognized, native in zip(actual["findings"], expected["findings"]):
                    self.assertEqual((recognized["severity"], recognized["urgency"]), (native["severity"], native["urgency"]))
                    self.assertEqual(compact(recognized["quantity"]), compact(native["quantity"]))
                    location = locate_quote(scan, bridge.digest(scan), recognized["evidence"])
                    self.assertTrue(location["located"], location["reason"])
                verify_evidence(actual, scan)
                changed = copy.deepcopy(actual)
                changed["findings"][0]["severity"] = "Critical"
                with self.assertRaisesRegex(ReviewError, "OCR findings differ"):
                    verify_evidence(changed, scan)

    def test_scanned_review_retains_original_pdf_and_warns_about_ocr(self):
        scan = next((bridge.DATA / "docs/SIMULATED_scanned").glob("B-16-061*"))
        with tempfile.TemporaryDirectory() as directory:
            run = bridge.initialize(scan, "ocr-check", "2026-12-05", runs_dir=Path(directory))
            for stage in range(3):
                bridge.execute_stage(run, stage)
            manifest = bridge.read_json(run / "input.json")
            self.assertEqual(bridge.resolve_ref(manifest["report"], run), scan)
            proposal = bridge.require_stage(run, 2)
            self.assertEqual(proposal["actions"][0]["severity"], "Critical")
            self.assertEqual(proposal["actions"][0]["route"], "engineer-escalation")
            self.assertTrue(any("OCR" in warning for warning in proposal["warnings"]))
            self.assertFalse(proposal["dispatch_permitted"])
