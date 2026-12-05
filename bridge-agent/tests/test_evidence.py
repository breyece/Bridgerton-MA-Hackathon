"""Coordinate-level checks against real PDF pages in the provided data pack."""
import shutil
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_tools"))
import bridge
from evidence import locate_quote, render_page


@unittest.skipUnless(shutil.which("pdftotext"), "Poppler is required")
class EvidenceTests(unittest.TestCase):
    def records(self):
        for label, _ in bridge.DEMO_REPORTS:
            run = bridge.run_path("demo-" + label)
            manifest = bridge.read_json(run / "input.json")
            extracted = bridge.read_json(run / "01_extract/output/findings.json")
            yield run, manifest, extracted

    def test_all_46_demo_quotes_resolve_to_valid_page_regions(self):
        count = 0
        for run, manifest, extracted in self.records():
            ref = manifest["report"]
            path = (run / ref["path"]).resolve()
            for finding in extracted["current"]["findings"]:
                with self.subTest(review=run.name, finding=finding["id"]):
                    location = locate_quote(path, ref["sha256"], finding["evidence"])
                    self.assertTrue(location["located"], location["reason"])
                    self.assertEqual(location["quote"], finding["evidence"]["quote"])
                    self.assertEqual(location["page"], finding["evidence"]["page"])
                    for x0, y0, x1, y1 in location["boxes"]:
                        self.assertTrue(0 <= x0 < x1 <= location["page_width"])
                        self.assertTrue(0 <= y0 < y1 <= location["page_height"])
                    count += 1
        self.assertEqual(count, 46)

    def test_ambiguous_and_missing_text_do_not_get_guessed_highlights(self):
        run, manifest, _ = next(self.records())
        ref = manifest["report"]
        path = (run / ref["path"]).resolve()
        ambiguous = locate_quote(path, ref["sha256"], {"page": 1, "quote": "Beams/girders"})
        self.assertFalse(ambiguous["located"])
        self.assertGreater(ambiguous["match_count"], 1)
        self.assertEqual(ambiguous["boxes"], [])
        missing = locate_quote(path, ref["sha256"], {"page": 1, "quote": "This passage does not exist in the report."})
        self.assertFalse(missing["located"])
        self.assertEqual(missing["boxes"], [])

    def test_saved_region_must_match_its_quote(self):
        run, manifest, extracted = next(self.records())
        ref = manifest["report"]
        evidence = {**extracted["current"]["findings"][0]["evidence"], "quote": "A different passage"}
        location = locate_quote((run / ref["path"]).resolve(), ref["sha256"], evidence)
        self.assertFalse(location["located"])
        self.assertEqual(location["boxes"], [])

    @unittest.skipUnless(shutil.which("pdftoppm"), "Poppler image renderer is required")
    def test_rendered_page_keeps_the_coordinate_aspect_ratio(self):
        run, manifest, extracted = next(self.records())
        ref = manifest["report"]
        path = str((run / ref["path"]).resolve())
        evidence = extracted["current"]["findings"][0]["evidence"]
        location = locate_quote(path, ref["sha256"], evidence)
        png = render_page(path, ref["sha256"], evidence["page"])
        self.assertTrue(png.startswith(b"\x89PNG\r\n\x1a\n"))
        width, height = struct.unpack(">II", png[16:24])
        self.assertLessEqual(max(width, height), 1800)
        self.assertAlmostEqual(width / height, location["page_width"] / location["page_height"], delta=.002)


if __name__ == "__main__":
    unittest.main()
