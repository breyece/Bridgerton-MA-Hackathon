#!/usr/bin/env python3
"""Audit each supplied inspection PDF; report coverage without creating reviews."""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import bridge
from extraction import ReviewError, extract, verify_evidence

REPORT_FOLDERS = {"PUBLIC_inspection_reports", "SIMULATED_inspection_reports",
                  "SIMULATED_inspection_reports_prior", "SIMULATED_scanned"}


def audit(root=bridge.DATA):
    inventory = bridge.rows("DERIVED_bridges.csv")
    records = []
    for path in sorted(root.rglob("*.pdf")):
        entry = {"file": path.relative_to(root).as_posix(), "source_sha256": bridge.digest(path)}
        if path.parent.name not in REPORT_FOLDERS:
            entry.update(status="reference-only", reason="Reference material; not a single-bridge inspection report.")
        else:
            try:
                record, _ = extract(path, inventory)
                verify_evidence(record, path)
                entry.update(status="supported", structure_number=record["structure_number"],
                             inspection_date=record["inspection_date"], method=record["method"],
                             text_method=record["text_extraction"]["method"],
                             findings=len(record["findings"]),
                             classified=sum(f["classification"] == "report-stated" for f in record["findings"]),
                             severities=dict(Counter(f["severity"] for f in record["findings"])))
            except (ReviewError, OSError, ValueError) as exc:
                entry.update(status="needs-review", reason=str(exc))
        records.append(entry)
    return {"total_pdfs": len(records), "coverage": dict(Counter(r["status"] for r in records)),
            "limitation": "Supported means the adapter and source checks passed, not that extraction is exhaustive or that engineering approval was given. OCR can omit or misread text.",
            "records": records}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Save the JSON coverage results at this path")
    args = parser.parse_args()
    result = audit()
    text = json.dumps(result, indent=2, ensure_ascii=False) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text)
        print(json.dumps({"total_pdfs": result["total_pdfs"], "coverage": result["coverage"], "output": str(args.output)}))
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
