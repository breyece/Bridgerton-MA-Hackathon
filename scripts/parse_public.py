#!/usr/bin/env python3
"""Pull real sentences from the nine town inspection reports.

These PDFs already have a text layer. Quotes come from that layer.
Items without a coded severity are marked needs-review.
"""

from __future__ import annotations

import csv
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEXT_DIR = ROOT / "stages" / "02-extract" / "output" / "public-pdftotext"
PDF_DIR_NAME = "PUBLIC_inspection_reports"
OUT = ROOT / "stages" / "02-extract" / "output" / "public-findings.csv"
BRIDGES = Path("/tmp/grokathon/data/bridges/DERIVED_bridges.csv")

ITEM = re.compile(r"^Item\s+([0-9]+(?:\.[0-9]+)*(?:\.[a-z])?)\s+-\s+(.+?)\s*$")
PAGE = re.compile(r"PAGE\s+(\d+)\s+OF", re.I)
BDEPT = re.compile(r"\b([A-Z]-\d{2}-\d{3})\b")
SKIP_BODY = re.compile(r"^(see remarks|see sketch|refer to item)\b", re.I)


def bridges_by_bdept() -> dict:
    out = {}
    if not BRIDGES.exists():
        return out
    for row in csv.DictReader(BRIDGES.open(newline="", encoding="utf-8", errors="replace")):
        sn = row.get("STRUCTURE_NUMBER_008") or ""
        if len(sn) < 6:
            continue
        bdept = sn[0] + "-" + sn[1:3] + "-" + sn[3:6]
        out[bdept] = row
    return out


def sentences(text: str) -> list[dict]:
    page = 1
    in_remarks = False
    items = []
    current = None

    def flush():
        nonlocal current
        if not current:
            return
        body = re.sub(r"\s+", " ", " ".join(current["lines"])).strip(" -")
        current = None
        if len(body) < 40 or SKIP_BODY.match(body):
            return
        items.append({
            "page": current_page[0],
            "code": code[0],
            "element": element[0],
            "quote": body,
        })

    current_page = [1]
    code = [""]
    element = [""]

    def flush_safe():
        nonlocal current
        if not current:
            return
        body = re.sub(r"\s+", " ", " ".join(current["lines"])).strip(" -")
        saved_page = current["page"]
        saved_code = current["code"]
        saved_el = current["element"]
        current = None
        if len(body) < 40 or SKIP_BODY.match(body):
            return
        items.append({"page": saved_page, "code": saved_code, "element": saved_el, "quote": body})

    for raw in text.splitlines():
        line = raw.strip()
        mpage = PAGE.search(line)
        if mpage:
            page = int(mpage.group(1))
            current_page[0] = page
        if re.search(r"DEFICIENCY REPORTING GUIDE", line):
            flush_safe()
            in_remarks = False
            continue
        if line == "REMARKS":
            flush_safe()
            in_remarks = True
            continue
        if not in_remarks:
            continue
        if line.startswith("ITEM ") or line.startswith("REMARKS"):
            flush_safe()
            continue
        hit = ITEM.match(line)
        if hit:
            flush_safe()
            current = {"page": page, "code": hit.group(1), "element": hit.group(2).strip(), "lines": []}
            continue
        if current is None:
            continue
        if not line or line.startswith("CITY/TOWN") or line.startswith("REM."):
            continue
        if BDEPT.search(line) and "INSPECTION DATE" in line:
            continue
        current["lines"].append(line)
    flush_safe()
    return items


def main():
    by_bdept = bridges_by_bdept()
    rows = []
    for path in sorted(TEXT_DIR.glob("*.txt")):
        text = path.read_text(encoding="utf-8", errors="replace")
        depts = BDEPT.findall(text)
        bdept = depts[0] if depts else ""
        bridge = by_bdept.get(bdept, {})
        sn = bridge.get("STRUCTURE_NUMBER_008", "")
        town = bridge.get("TOWN") or ""
        if not town:
            mt = re.search(r"\n\s*([A-Z][A-Z .'-]+)\s+\n", text)
            town = (mt.group(1).strip().title() if mt else "")
        found = sentences(text)
        if not found:
            body = re.sub(r"\s+", " ", text)[:500].strip()
            if len(body) > 80:
                found = [{"page": 1, "code": "summary", "element": "Report summary", "quote": body}]
        for i, item in enumerate(found, start=1):
            rows.append({
                "id": f"PUB-{bdept}#{i}",
                "file": path.stem + ".pdf",
                "folder": "docs/PUBLIC_inspection_reports",
                "page": item["page"],
                "quote": item["quote"],
                "desc": item["quote"],
                "component": "Item " + item["code"],
                "element": item["element"],
                "bdept": bdept,
                "structure": sn,
                "town": town,
                "severity": "Unclassified",
                "urgency": "",
                "needsReview": True,
                "publicReport": True,
                "simulated": False,
                "ocr": False,
                "sourceUrl": "https://github.com/Enlaye/Grokathon/blob/main/data/bridges/docs/PUBLIC_inspection_reports/" + path.stem + ".pdf",
                "note": "Public town report. Severity was not coded on this sentence, so it needs review.",
            })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    fields = list(rows[0].keys()) if rows else ["id"]
    with OUT.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    from collections import Counter
    print("findings", len(rows), "files", len(list(TEXT_DIR.glob('*.txt'))))
    print(Counter(r["file"] for r in rows))
    scour = [r for r in rows if r["bdept"] == "A-13-020" and "cour" in r["element"].lower()]
    print("A-13-020 scour", len(scour))
    if scour:
        print(scour[0]["page"], scour[0]["quote"][:180])


if __name__ == "__main__":
    main()
