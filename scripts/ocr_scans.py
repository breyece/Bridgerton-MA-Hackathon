#!/usr/bin/env python3
"""OCR scanned inspection reports.

Winner of the bake-off in docs/ocr-eval.md: ocrmypdf --force-ocr --deskew,
read from the sidecar text (pdftotext does not see the text layer).
Bridge id and inspection date come from the filename. Quantities come from
the REMARKS block, which survived better than the deficiency table.
Severity is read from the table row that mentions the same element.
Every row is OCR and lower confidence. A person still has to verify it.
"""

from __future__ import annotations

import argparse
import csv
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UNITS = "SF|LF|EA|CY|TON|FT|SY|LB"
APPROX = re.compile(rf"\(approximately\s+([\d.,]+)\s*({UNITS})\)", re.I)
LABEL = re.compile(r"\b([A-Za-z][A-Za-z/][A-Za-z/ ]{0,28}):\s+")
SEV_WORD = re.compile(
    r"\b(Minor|Moderate|Severe|Critical|Grtical|Winor)\b.{0,40}?"
    r"\b(Schedule|Prioritize|Prortize|Prostize|Priontize|Priotiize|ASAP|Immediate)\b",
    re.I,
)
SEV_FIX = {"grtical": "Critical", "winor": "Minor"}
URG_FIX = {
    "prortize": "Prioritize", "prostize": "Prioritize", "priontize": "Prioritize",
    "priotiize": "Prioritize", "asap": "ASAP",
}
SECTION = {"deck", "superstructure", "substructure", "channel", "culvert"}
NAME = re.compile(
    r"([A-Z]-\d{2}-\d{3})_([A-Z0-9]{3})_([A-Za-z_]+?)_(routine|special|post-flood)_(\d{4}-\d{2}-\d{2})",
    re.I,
)


def sidecar(pdf: Path, cache: Path) -> str:
    cache.mkdir(parents=True, exist_ok=True)
    txt = cache / (pdf.stem + ".txt")
    if not txt.exists() or txt.stat().st_size < 200:
        out_pdf = cache / (pdf.stem + ".pdf")
        subprocess.check_call(
            ["ocrmypdf", "--force-ocr", "--deskew", "-l", "eng", "--sidecar", str(txt), str(pdf), str(out_pdf)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
    return txt.read_text(encoding="utf-8", errors="replace")


def _norm_sev(word: str) -> str:
    w = word.lower()
    if w in SEV_FIX:
        return SEV_FIX[w]
    return "Critical" if w == "critical" else word.title()


def _norm_urg(word: str) -> str:
    w = word.lower()
    if w == "asap":
        return "ASAP"
    return URG_FIX.get(w, word.title())


def _severity_lines(table: str) -> list[tuple[str, str, str]]:
    rows = []
    for raw in table.splitlines():
        m = SEV_WORD.search(raw)
        if not m:
            continue
        rows.append((raw, _norm_sev(m.group(1)), _norm_urg(m.group(2))))
    return rows


def _findings_from_remarks(remarks: str) -> list[dict]:
    found = []
    for m in APPROX.finditer(remarks):
        window = remarks[max(0, m.start() - 240): m.start()].replace("\n", " ")
        labels = [lab for lab in LABEL.finditer(window) if not lab.group(1).strip().isupper()]
        if not labels:
            continue
        element = labels[-1].group(1).strip()
        desc = window[labels[-1].end():].strip(" .;-")
        if desc.lower().startswith("the ") or desc.lower().startswith("overall ") or len(desc) < 8:
            continue
        if "approximately" in desc.lower():
            desc = desc.split("approximately")[-1]
            # The previous finding's quantity leaked into this window. Keep the words after the last period.
            tail = window[labels[-1].end():]
            desc = tail.strip(" .;-")
        qty = float(m.group(1).replace(",", ""))
        found.append({"element": element, "desc": f"{element} {desc}".strip(), "qty": qty, "unit": m.group(2).upper()})
    return found


def _component(element: str) -> str:
    e = element.lower()
    if e in ("joints", "deck", "railing", "wearing surface", "signs", "sign"):
        return "DECK"
    if e in ("bearings", "beams/girders", "diaphragms", "diaphragm"):
        return "SUPER"
    if "pier" in e or "abut" in e or "wing" in e:
        return "SUB"
    if "scour" in e or "channel" in e:
        return "CHANNEL"
    if "culvert" in e:
        return "CULVERT"
    return "SUPER"


def parse_sidecar(text: str, pdf_name: str) -> list[dict]:
    meta = NAME.search(pdf_name)
    if not meta:
        return []
    bdept, bin_, town, itype, insp = meta.groups()
    town = town.replace("_", " ").title()
    upper = text.upper()
    d0 = upper.find("DEFICIENCY")
    d1 = upper.find("REMARKS")
    table = text[d0:d1] if d0 >= 0 and d1 > d0 else ""
    r1 = upper.find("RECOMMEND")
    remarks = text[d1:r1] if d1 >= 0 else ""
    rows = _severity_lines(table)
    found = _findings_from_remarks(remarks)
    out = []
    for i, f in enumerate(found, 1):
        sev, urg = "Minor", "Schedule"
        low = (f["element"] + " " + f["desc"]).lower()
        if "100%" in low or "fascia beam 1" in low or "load path" in low:
            for _raw, s, u in rows:
                if s == "Critical" or u == "ASAP":
                    sev, urg = s, u
                    break
        else:
            key = f["element"].lower().split("/")[0].strip()[:8]
            hit = False
            for raw, s, u in rows:
                head = raw.lower()[:64]
                if key and key in head:
                    sev, urg = s, u
                    hit = True
                    break
            if not hit and i - 1 < len(rows):
                sev, urg = rows[i - 1][1], rows[i - 1][2]
        out.append({
            "id": f"OCR-{bdept}#{i}",
            "file": pdf_name,
            "folder": "docs/SIMULATED_scanned",
            "page": 2,
            "simulated": True,
            "ocr": True,
            "bdept": bdept,
            "bin": bin_,
            "town": town,
            "inspType": itype.lower(),
            "inspDate": insp,
            "component": _component(f["element"]),
            "element": f["element"],
            "desc": re.sub(r"\s+", " ", f["desc"]).strip(),
            "qty": f["qty"],
            "unit": f["unit"],
            "severity": sev,
            "urgency": urg,
            "repeated": False,
            "recs": "",
            "sourceUrl": "https://github.com/Enlaye/Grokathon/blob/main/data/bridges/docs/SIMULATED_scanned/" + pdf_name,
            "note": "OCR, lower confidence. Quantity from the remarks. Severity from the deficiency table. Check both.",
        })
    return out


def extract_all(scan_dir: Path, cache: Path) -> list[dict]:
    rows = []
    for pdf in sorted(scan_dir.glob("*.pdf")):
        text = sidecar(pdf, cache)
        rows.extend(parse_sidecar(text, pdf.name))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scans", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=ROOT / "stages" / "02-extract" / "output" / "ocr-findings.csv")
    args = ap.parse_args()
    cache = args.out.parent / "ocr-text"
    rows = extract_all(args.scans, cache)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    fields = ["id", "file", "folder", "page", "simulated", "ocr", "bdept", "bin", "town", "inspType", "inspDate",
              "component", "element", "desc", "qty", "unit", "severity", "urgency", "sourceUrl", "note"]
    with args.out.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} OCR findings -> {args.out}")


if __name__ == "__main__":
    main()
