#!/usr/bin/env python3
"""Pull Grokathon bridge data, parse inspection findings, embed a single-page desk.

Re-run from the repo root:
  python3 scripts/build_desk.py
  python3 scripts/build_desk.py --data /path/to/data/bridges

The script reads public files from Enlaye/Grokathon (data/bridges). It does not
upload anything. Output: desk.html (self-contained) and src/desk-data.json.
"""

from __future__ import annotations

import argparse
import csv
import sys
import html
import json
import re
import statistics
import subprocess
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CACHE = ROOT / "data" / "cache" / "bridges"
REPO_URL = "https://github.com/Enlaye/Grokathon.git"
AS_OF = "2026-12-05"
AS_OF_D = date(2026, 12, 5)

# Work-type vocabulary is exactly the WORK_TYPE strings in SIMULATED_work_orders.csv.
# The keyword map is an assumption (see CONTRIBUTING). The page can edit it.
PATCH = "Patch potholes on bridge deck"
SEAL = "Seal deck cracks"
JOINT = "Reseal deck joint"
RAIL = "Repair guardrail / bridge railing after collision"
DEBRIS = "Remove debris at piers / upstream face"
PAINT = "Spot-paint corroded steel"
BEAR = "Clean and lubricate bearings"
SIGN = "Install / replace signs (clearance, posting, object markers)"

# Leading element phrase decides the work type. Words later in the sentence
# ("debris-filled", "leaking onto bearings") must not pull in a second type.
ELEMENTS = [
    "Wearing surface",
    "Beams/girders",
    "Map cracking",
    "Joints",
    "Railing",
    "Bearings",
    "Diaphragms",
    "Abutments",
    "Piers",
    "Wingwalls",
    "Wingwall",
    "Drainage",
    "Deck",
    "Channel",
    "Scour",
    "Culvert",
    "Signs",
    "Sign",
]

# Town -> (county name as NOAA prints it on CZ_TYPE=C rows, NWS zone name on CZ_TYPE=Z rows).
# Matched on those names. COUNTY_CODE_003 and CZ_FIPS are never used as join keys.
TOWN_PLACE = {
    "Boston": ("SUFFOLK", "SUFFOLK"),
    "Cambridge": ("MIDDLESEX", "SOUTHEAST MIDDLESEX"),
    "Somerville": ("MIDDLESEX", "SOUTHEAST MIDDLESEX"),
    "Ashfield": ("FRANKLIN", "WESTERN FRANKLIN"),
    "Conway": ("FRANKLIN", "WESTERN FRANKLIN"),
    "Buckland": ("FRANKLIN", "WESTERN FRANKLIN"),
    "Charlemont": ("FRANKLIN", "WESTERN FRANKLIN"),
    "Colrain": ("FRANKLIN", "WESTERN FRANKLIN"),
    "Heath": ("FRANKLIN", "WESTERN FRANKLIN"),
    "Adams": ("BERKSHIRE", "NORTHERN BERKSHIRE"),
    "Cheshire": ("BERKSHIRE", "NORTHERN BERKSHIRE"),
    "Clarksburg": ("BERKSHIRE", "NORTHERN BERKSHIRE"),
    "New Ashford": ("BERKSHIRE", "NORTHERN BERKSHIRE"),
    "North Adams": ("BERKSHIRE", "NORTHERN BERKSHIRE"),
    "Williamstown": ("BERKSHIRE", "NORTHERN BERKSHIRE"),
    "Becket": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Dalton": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Great Barrington": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Hancock": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "New Marlborough": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Pittsfield": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Sandisfield": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Sheffield": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Stockbridge": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Washington": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "West Stockbridge": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
    "Windsor": ("BERKSHIRE", "SOUTHERN BERKSHIRE"),
}

OWNER_LABEL = {
    "01": "State highway agency",
    "02": "County highway agency",
    "03": "Town or township",
    "04": "City or municipal",
    "11": "State park or forest",
    "21": "Other state agency",
    "25": "Other local agency",
    "26": "Private",
    "31": "State toll authority",
    "32": "Local toll authority",
}

# Chapter 90 FY27 figures copied from the A&F report appendix cited in the
# analysis. Cambridge was garbled there, so it is intentionally absent.
CHAPTER_90 = {
    "Boston": 17722133.29,
    "Ashfield": 526259.90,
    "Somerville": 1528295.41,
    "Pittsfield": 1965327.17,
    "Stockbridge": 334375.12,
}

MONTHS = {m: i for i, m in enumerate(
    ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"], 1)}

WORD_RE = re.compile(
    r'<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">(.*?)</word>',
    re.S,
)
ROW_TAIL = re.compile(
    r"(\d+(?:\.\d+)?)\s+(SF|LF|EA|CY|TON|FT|SY|LB)\s+"
    r"(Minor|Moderate|Severe|Critical)\s+(Schedule|Prioritize|ASAP|Immediate)\b",
    re.I,
)


def ensure_data(path: Path) -> Path:
    marker = path / "DERIVED_bridges.csv"
    if marker.exists():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    if not (path / ".git").exists() and not marker.exists():
        print(f"Cloning bridge data into {path} …")
        if path.exists():
            # sparse checkout into an empty dir
            pass
        subprocess.check_call(
            ["git", "clone", "--depth", "1", "--filter=blob:none", "--sparse", REPO_URL, str(path)]
        )
        subprocess.check_call(["git", "sparse-checkout", "set", "data/bridges"], cwd=path)
    bridges = path / "data" / "bridges"
    if (bridges / "DERIVED_bridges.csv").exists():
        return bridges
    if marker.exists():
        return path
    raise SystemExit(f"Bridge data not found at {path}. Pass --data.")


def read_csv(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8", errors="replace") as f:
        return list(csv.DictReader(f))


def num(value: str):
    try:
        if value is None or value == "" or value == "N":
            return None
        return float(value)
    except ValueError:
        return None


def inum(value: str):
    n = num(value)
    if n is None:
        return None
    return int(n)


def parse_mmyy(value: str):
    s = (value or "").strip()
    if not s.isdigit():
        return None
    if len(s) >= 4:
        month, yy = int(s[:-2]), int(s[-2:])
    elif len(s) == 3:
        month, yy = int(s[0]), int(s[1:])
    else:
        return None
    if not 1 <= month <= 12:
        return None
    year = 2000 + yy if yy <= 40 else 1900 + yy
    return f"{year:04d}-{month:02d}-01"


def parse_noaa(value: str):
    m = re.match(r"(\d{1,2})-([A-Za-z]{3})-(\d{2})", (value or "").strip())
    if not m:
        return None
    yy = int(m.group(3))
    year = 2000 + yy if yy <= 40 else 1900 + yy
    month = MONTHS[m.group(2).upper()]
    return date(year, month, int(m.group(1))).isoformat()


def parse_report_date(text: str):
    m = re.search(r"\b([A-Z]{3})\s+(\d{1,2}),\s+(\d{4})\b", text)
    if not m or m.group(1) not in MONTHS:
        return None
    return date(int(m.group(3)), MONTHS[m.group(1)], int(m.group(2))).isoformat()


def pdf_pages(path: Path) -> list[list[str]]:
    raw = subprocess.check_output(["pdftotext", "-bbox-layout", str(path), "-"], text=True, errors="replace")
    pages = []
    for chunk in raw.split("<page ")[1:]:
        words = []
        for m in WORD_RE.finditer(chunk):
            xmin, ymin, xmax, ymax, text = m.groups()
            height = float(ymax) - float(ymin)
            if height > 14 or float(xmin) < 20:
                continue
            words.append((round(float(ymin), 0), float(xmin), html.unescape(re.sub(r"\s+", " ", text))))
        lines_map = defaultdict(list)
        for y, x, text in words:
            lines_map[y].append((x, text))
        lines = []
        for y in sorted(lines_map):
            lines.append(" ".join(t for _, t in sorted(lines_map[y])))
        pages.append(lines)
    return pages


def split_element(desc: str) -> tuple[str, str]:
    for el in ELEMENTS:
        if desc.lower().startswith(el.lower()):
            return el, desc[len(el):].strip(" -:")
    return "", desc.strip()


def map_work_types(component: str, desc: str) -> list[str]:
    """Assumption D6. Element phrase wins; trailing words do not add types."""
    el, rest = split_element(desc)
    blob = f"{el} {rest}".lower()
    rest_l = rest.lower()
    el_l = el.lower()
    comp = (component or "").upper()
    if el_l == "joints" or blob.startswith("joint"):
        return [JOINT]
    if el_l == "railing" or "railing" in el_l or "guardrail" in blob and el_l in ("railing", ""):
        return [RAIL]
    if el_l == "bearings":
        # Replacement and jacking are contract work. Lubrication is the logged work type.
        if any(w in rest_l for w in ("replace", "jack", "replacement")):
            return []
        return [BEAR]
    if el_l in ("signs", "sign"):
        return [SIGN]
    if "paint" in rest_l or "paint system" in blob:
        return [PAINT]
    if el_l == "wearing surface" or "pothole" in blob:
        return [PATCH]
    if comp == "DECK" and any(w in blob for w in ("partial-depth", "delaminat", "spall")):
        return [PATCH]
    if "spall" in blob and (el_l in ("deck", "wearing surface") or (comp == "DECK" and el_l in ("deck", ""))):
        return [PATCH]
    if "map cracking" in blob or (comp == "DECK" and "crack" in rest_l and el_l in ("deck", "map cracking", "")):
        return [SEAL]
    if "debris" in rest_l and el_l in ("channel", "culvert", "drainage", ""):
        return [DEBRIS]
    return []


def parse_report(path: Path, kind: str) -> dict | None:
    pages = pdf_pages(path)
    flat = []
    for i, lines in enumerate(pages, 1):
        for line in lines:
            flat.append((i, line))
    text_lines = [ln for _, ln in flat]
    header = " ".join(text_lines[:25])
    bdept = bin_ = structure = town = insp = dist = None
    m = re.search(
        r"\b([A-Z]-\d{2}-\d{3})\s+([A-Z0-9]{3})\s+([A-Z][A-Z .'-]*?)\s+"
        r"([A-Z0-9]{9,}?NBI)\s+([A-Z]{3}\s+\d{1,2},\s+\d{4})\s+(\d{2})\b",
        header,
    )
    if m:
        bdept, bin_, town, structure, insp_raw, dist = m.groups()
        town = town.strip().title()
        insp = parse_report_date(insp_raw)
    else:
        # Filename fallback: A-13-001_0KB_Ashfield_special_2026-08-07.pdf
        fm = re.match(
            r"([A-Z]-\d{2}-\d{3})_([A-Z0-9]{3})_([A-Za-z_]+?)_(routine|special|post-flood)_(\d{4}-\d{2}-\d{2})",
            path.name,
            re.I,
        )
        if not fm:
            return None
        bdept, bin_, town, _itype, insp = fm.groups()
        town = town.replace("_", " ").title()
        structure = None
    itype = "special" if re.search(r"SPECIAL|POST-FLOOD", header) else "routine"
    if "post-flood" in path.name.lower() or "POST-FLOOD" in header:
        itype = "post-flood"
    elif "special" in path.name.lower():
        itype = "special"

    # Deficiency table
    start = next((i for i, (_, ln) in enumerate(flat) if "DEFICIENCY SUMMARY" in ln), None)
    if start is None:
        return {"file": path.name, "findings": [], "error": "no deficiency table", "bdept": bdept}
    section = []
    page = flat[start][0]
    for p, ln in flat[start + 1:]:
        if ln.startswith("Severity:") or ln.startswith("REMARKS") or ln.startswith("RECOMMENDATIONS"):
            break
        if ln.startswith("# ") or "COMPONENT" in ln and "URGENCY" in ln:
            continue
        if ln.startswith("SIMULATED report") or ln.startswith("PAGE "):
            continue
        section.append((p, ln))
        page = p
    findings = []
    cur = None

    def finish(cur):
        if not cur:
            return
        # Quantity often sits on the first line; wrapped words come after it.
        tail_at = None
        tail_m = None
        for i, part in enumerate(cur["parts"]):
            matches = list(ROW_TAIL.finditer(part))
            if matches:
                tail_at, tail_m = i, matches[-1]
                break
        if not tail_m:
            return
        bits = [p.strip() for p in cur["parts"][:tail_at]]
        bits.append(cur["parts"][tail_at][: tail_m.start()].strip())
        bits.extend(p.strip() for p in cur["parts"][tail_at + 1 :])
        desc = re.sub(r"\s+", " ", " ".join(b for b in bits if b)).strip(" -")
        el, _detail = split_element(desc)
        urg = tail_m.group(4)
        urg = "ASAP" if urg.lower() == "asap" else urg.title()
        findings.append({
            "item": cur["n"],
            "page": cur["page"],
            "component": cur["comp"],
            "element": el,
            "desc": desc,
            "qty": float(tail_m.group(1)),
            "unit": tail_m.group(2).upper(),
            "severity": tail_m.group(3).title(),
            "urgency": urg,
        })

    for p, ln in section:
        mnew = re.match(r"^(\d+)\s+([A-Z]+)\s*/\s*(.*)$", ln)
        if mnew:
            finish(cur)
            cur = {"n": int(mnew.group(1)), "comp": mnew.group(2), "page": p, "parts": [mnew.group(3)]}
        elif cur is not None:
            cur["parts"].append(ln)
            cur["page"] = cur["page"] or p
    finish(cur)

    recs = []
    capturing = False
    for _, ln in flat:
        if ln.startswith("RECOMMENDATIONS"):
            capturing = True
            continue
        if capturing:
            if ln.startswith("PHOTO") or ln.startswith("SKETCH") or ln.startswith("SIMULATED report"):
                break
            if ln.startswith("•") or ln.startswith("-"):
                recs.append(ln.lstrip("•- "))
    return {
        "file": path.name,
        "folder": path.parent.name,
        "kind": kind,
        "bdept": bdept,
        "bin": bin_,
        "town": town,
        "structure_pdf": structure,
        "insp": insp,
        "dist": dist,
        "itype": itype,
        "findings": findings,
        "recs": " ".join(recs)[:500],
    }


def lowest_of(row: dict):
    vals = []
    for col in ("DECK_COND_058", "SUPERSTRUCTURE_COND_059", "SUBSTRUCTURE_COND_060", "CULVERT_COND_062"):
        v = inum(row.get(col, ""))
        if v is not None:
            vals.append(v)
    return min(vals) if vals else None


def rating_history(rows: list[dict]) -> dict:
    by = defaultdict(dict)
    for row in rows:
        key = row["CURRENT_STRUCTURE_NUMBER_008"]
        year = inum(row["NBI_YEAR"])
        if year is None:
            continue
        low = lowest_of(row)
        if low is None:
            continue
        by[key][year] = low
    out = {}
    pairs = same = drops = rises = 0
    for key, years in by.items():
        ys = sorted(years)
        series = [[y, years[y]] for y in ys]
        flat = 0
        if ys:
            last = years[ys[-1]]
            y = ys[-1]
            while y in years and years[y] == last:
                flat += 1
                y -= 1
        drop = None
        # latest consecutive pair
        for a, b in zip(ys, ys[1:]):
            if b != a + 1:
                continue
            if a < 1997:
                continue
            pairs += 1
            if years[b] == years[a]:
                same += 1
            elif years[b] < years[a]:
                drops += 1
            else:
                rises += 1
        latest_drop = None
        if len(ys) >= 2:
            # walk from the end
            for a, b in zip(ys, ys[1:]):
                if b == a + 1 and years[b] < years[a]:
                    latest_drop = {"year": b, "prev": years[a], "low": years[b], "delta": years[b] - years[a]}
                elif b == a + 1:
                    latest_drop = None
        # poor streak ending at max year if that year is 2025 and poor
        streak = 0
        if ys and ys[-1] == 2025 and years[2025] <= 4:
            y = 2025
            while y in years and years[y] <= 4:
                streak += 1
                y -= 1
        out[key] = {"series": series, "drop": latest_drop, "poorYears": streak, "flatYears": flat, "low2025": years.get(2025)}
    summary = {
        "pairs": pairs,
        "same": same,
        "drops": drops,
        "rises": rises,
        "pctSame": round(100 * same / pairs, 1) if pairs else None,
        "dropToRise": round(drops / rises, 2) if rises else None,
        "source": "data/DERIVED_rating_history.csv",
        "join": "CURRENT_STRUCTURE_NUMBER_008",
    }
    return {"by": out, "summary": summary}


def load_storms(path: Path) -> list[dict]:
    events = []
    with path.open(newline="", encoding="utf-8", errors="replace") as f:
        for row in csv.DictReader(f):
            if row["EVENT_TYPE"] not in ("Flood", "Flash Flood", "Coastal Flood", "Heavy Rain"):
                continue
            d = parse_noaa(row["BEGIN_DATE_TIME"])
            if not d:
                continue
            events.append({
                "date": d,
                "type": row["EVENT_TYPE"],
                "czType": row["CZ_TYPE"],
                "name": (row["CZ_NAME"] or "").upper(),
                "where": (row["BEGIN_LOCATION"] or "").strip(),
            })
    events.sort(key=lambda e: e["date"])
    return events


def storms_for_town(events, town: str) -> list[dict]:
    place = TOWN_PLACE.get(town)
    if not place:
        return []
    county, zone = place
    kept = []
    for ev in events:
        name = ev["name"].upper()
        if ev["czType"] == "Z" and name == zone:
            kept.append(ev)
        elif ev["czType"] == "C" and name == county:
            kept.append(ev)
    # keep the latest 8, floods preferred in the stored list by being complete
    return kept[-8:]


def median(values: list[float]):
    return round(statistics.median(values), 1) if values else None


def days_between(a: str, b: str):
    if not a or not b:
        return None
    da, db = date.fromisoformat(a[:10]), date.fromisoformat(b[:10])
    return (db - da).days


FINDING_FIELDS = [
    "id", "file", "folder", "page", "simulated", "ocr", "bdept", "bin", "structure", "town",
    "inspType", "inspDate", "component", "element", "desc", "qty", "unit", "severity", "urgency",
    "repeated", "recs", "sourceUrl",
]
EDITABLE_FIELDS = ["component", "element", "desc", "qty", "unit", "severity", "urgency", "page"]


def stage_dir(n: str) -> Path:
    return ROOT / "stages" / n / "output"


def write_csv(path: Path, rows: list[dict], fields: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        for row in rows:
            w.writerow({k: row.get(k, "") for k in fields})


def read_finding_csv(path: Path) -> list[dict]:
    out = []
    with path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            row["page"] = int(float(row["page"])) if row.get("page") else None
            row["qty"] = float(row["qty"]) if row.get("qty") else None
            row["simulated"] = str(row.get("simulated", "")).lower() in ("true", "1", "yes")
            row["ocr"] = str(row.get("ocr", "")).lower() in ("true", "1", "yes")
            row["repeated"] = str(row.get("repeated", "")).lower() in ("true", "1", "yes")
            out.append(row)
    return out


def rematch_all(findings: list[dict], wo_by: dict) -> None:
    for f in findings:
        types = map_work_types(f.get("component") or "", f.get("desc") or "")
        f["mappedTypes"] = types
        insp = f.get("inspDate") or "9999"
        rows = wo_by.get(f.get("structure") or "", [])
        typed = [w for w in rows if w["DATE_OPENED"] >= insp and w["WORK_TYPE"] in types] if types else []
        typed.sort(key=lambda w: w["DATE_OPENED"])
        f["matchedWoIds"] = [w["WORK_ORDER_ID"] for w in typed]
        def _within(w):
            d = days_between(insp, w["DATE_OPENED"])
            return d is not None and 0 <= d <= 90
        f["matchedWithin90"] = bool(insp and any(_within(w) for w in typed))
        f["anyWoAfter"] = any(w["DATE_OPENED"] >= insp for w in rows)


def _forecast_for(doc: dict, structure: str):
    link = (doc.get("bridges") or {}).get(structure)
    if not link:
        return None
    cell = (doc.get("cells") or {}).get(link.get("cell"))
    if not cell or not cell.get("ok"):
        return None
    days = cell.get("days") or []
    return {
        "asOf": doc.get("fetchedAt"),
        "source": cell.get("forecastUrl") or doc.get("source"),
        "cell": link.get("cell"),
        "days": days,
        "workable7": cell.get("workable7"),
    }


def load_ocr_findings(base: Path, by_key9: dict, wo_by: dict) -> list[dict]:
    """Scanned reports. Uses the committed CSV, or regenerates it when the PDFs are present."""
    csv_path = ROOT / "stages" / "02-extract" / "output" / "ocr-findings.csv"
    scan_dir = base / "docs" / "SIMULATED_scanned"
    if not csv_path.exists() and scan_dir.exists():
        sys.path.insert(0, str(ROOT / "scripts"))
        import ocr_scans
        rows = ocr_scans.extract_all(scan_dir, csv_path.parent / "ocr-text")
        csv_path.parent.mkdir(parents=True, exist_ok=True)
        fields = ["id", "file", "folder", "page", "bdept", "bin", "town", "inspType", "inspDate",
                  "component", "element", "desc", "qty", "unit", "severity", "urgency", "sourceUrl", "note"]
        with csv_path.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
            w.writeheader()
            w.writerows(rows)
    if not csv_path.exists():
        return []
    out = []
    with csv_path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            row["page"] = int(float(row["page"])) if row.get("page") else 2
            row["qty"] = float(row["qty"]) if row.get("qty") else None
            row["simulated"] = True
            row["ocr"] = True
            row["repeated"] = False
            row["recs"] = ""
            key = (row.get("bdept") or "").replace("-", "") + (row.get("bin") or "")
            bridge = by_key9.get(key)
            row["structure"] = bridge["STRUCTURE_NUMBER_008"] if bridge else ""
            row["town"] = bridge["TOWN"] if bridge else row.get("town")
            row["matchedWoIds"] = []
            row["mappedTypes"] = []
            out.append(row)
    rematch_all(out, wo_by)
    return out


def apply_verify_edits(findings: list[dict], edited: list[dict]) -> list[dict]:
    """Stage 03 is the edit surface. Rows there replace the extract, including deletions and additions."""
    by_id = {f["id"]: f for f in findings}
    merged = []
    for row in edited:
        base = dict(by_id.get(row["id"], {}))
        base.update(row)
        if "mappedTypes" not in base:
            base["mappedTypes"] = []
        if "matchedWoIds" not in base:
            base["matchedWoIds"] = []
        merged.append(base)
    return merged


def publish_stages(base: Path, data: dict, extracted: list[dict], findings: list[dict], current, prior, write_verify: bool) -> None:
    """Write each stage's plain-text output. Stage 03 is not overwritten unless write_verify."""
    ingest = stage_dir("01-ingest")
    ingest.mkdir(parents=True, exist_ok=True)
    rows = []
    docs = base / "docs"
    for folder, kind, parsed in (
        ("SIMULATED_inspection_reports", "current-text", True),
        ("SIMULATED_inspection_reports_prior", "prior-text", True),
        ("SIMULATED_scanned", "scanned-image", False),
        ("PUBLIC_inspection_reports", "public-text", False),
    ):
        for pdf in sorted((docs / folder).glob("*.pdf")):
            rows.append({
                "folder": f"docs/{folder}",
                "file": pdf.name,
                "kind": kind,
                "extracted_this_run": "yes" if parsed else "no",
                "note": "" if parsed else "Listed only. Text extract does not cover this folder yet.",
            })
    write_csv(ingest / "manifest.csv", rows, ["folder", "file", "kind", "extracted_this_run", "note"])
    (ingest / "manifest.md").write_text(
        "# Ingest manifest\n\n"
        f"Source tree: `{base}`\n\n"
        f"Reports listed: {len(rows)}. Text reports extracted this run: "
        f"{sum(1 for r in rows if r['extracted_this_run']=='yes')}.\n\n"
        "The PDF bytes stay in the Grokathon checkout. This file is the handoff.\n\n"
        "See `manifest.csv`.\n"
    )

    write_csv(stage_dir("02-extract") / "findings.csv", extracted, FINDING_FIELDS)
    (stage_dir("02-extract") / "findings.md").write_text(
        f"# Extract\n\n{len(extracted)} findings from clean simulated text reports. "
        "OCR was not used. `ocr` is false on every row. Scanned PDFs are in the ingest manifest only.\n"
    )

    if write_verify:
        write_csv(stage_dir("03-verify") / "findings.csv", findings, FINDING_FIELDS)
        print("Seeded stages/03-verify/output/findings.csv")
    else:
        print("Left stages/03-verify/output/findings.csv unchanged")

    match_fields = FINDING_FIELDS + ["mappedTypes", "matchedWoIds", "matchedWithin90", "anyWoAfter"]
    match_rows = []
    for f in findings:
        row = dict(f)
        row["mappedTypes"] = "; ".join(f.get("mappedTypes") or [])
        row["matchedWoIds"] = "; ".join(f.get("matchedWoIds") or [])
        match_rows.append(row)
    write_csv(stage_dir("04-match") / "matched.csv", match_rows, match_fields)
    no_wo = sum(1 for f in findings if not f.get("matchedWoIds"))
    (stage_dir("04-match") / "matched.md").write_text(
        f"# Match\n\n{no_wo} of {len(findings)} findings have no work order of a mapped type "
        "opened on or after the inspection date.\n\n"
        "Work types come from `reference/work-type-map.md`. "
        "A blank `mappedTypes` cell means the finding is outside the work-order vocabulary (contract).\n"
    )

    score_rows = []
    for f in findings:
        score_rows.append({
            "id": f["id"],
            "structure": f["structure"],
            "town": f.get("town", ""),
            "severity": f["severity"],
            "urgency": f["urgency"],
            "noWorkOrder": "yes" if not f.get("matchedWoIds") else "no",
            "mappedTypes": "; ".join(f.get("mappedTypes") or []),
        })
    triage_path = stage_dir("06-triage") / "triage.json"
    stage_dir("05-score").mkdir(parents=True, exist_ok=True)
    (stage_dir("05-score") / "summary.md").write_text(
        "# Score summary\n\n"
        f"Findings: {data['kpis']['findings']}\n\n"
        f"No matching work order: {data['kpis']['noWorkOrder']} ({data['kpis']['pctNoWorkOrder']}%)\n\n"
        f"NBI year-pairs unchanged, 1997–2025: {data['kpis']['rating']['pctSame']}% "
        f"({data['kpis']['rating']['drops']} drops, {data['kpis']['rating']['rises']} rises)\n\n"
        f"Poor bridges stuck 5+ years: {data['kpis']['poorStuck5']}\n\n"
        "Formula and budget defaults: `reference/scoring-rules.md`, `reference/budgets.md`.\n"
        "Per-card score is computed in the desk from these inputs. It is not frozen here, "
        "so an edited verify file changes the next run.\n"
    )
    write_csv(stage_dir("05-score") / "findings.csv", score_rows, ["id", "structure", "town", "severity", "urgency", "noWorkOrder", "mappedTypes"])

    triage_path.parent.mkdir(parents=True, exist_ok=True)
    triage_path.write_text(json.dumps(data, indent=2))
    (stage_dir("06-triage") / "triage.md").write_text(
        "# Triage stack\n\n"
        "`triage.json` is the bundle the desk embeds: bridges, findings, crews, prices, budgets, and the headline counts.\n\n"
        "The card order is not baked in. `src/engine.js` sorts Raised cards when the page opens.\n"
        "Demo case to look for first: A-13-001 item 5, Ashfield scour, 7 Aug 2026.\n"
    )
    dispatch = stage_dir("07-dispatch")
    dispatch.mkdir(parents=True, exist_ok=True)
    approved = dispatch / "approved.csv"
    if not approved.exists():
        write_csv(approved, [], ["wo_id", "finding_id", "bdept", "approved_by", "role", "approved_at", "as_of", "hours", "crew", "slot_date", "cost", "reason"])
    (dispatch / "approved.md").write_text(
        "# Dispatch\n\n"
        "Empty until a person approves a card. The desk does not write this file by itself "
        "(it sends nothing). Export the decision log from the page and save it here if you "
        "want the next run to see who approved what.\n\n"
        "`approved.csv` is the engineer queue on disk. The page keeps the same queue in this browser.\n"
    )
    run = ROOT / "runs" / "2026-12-05-demo"
    run.mkdir(parents=True, exist_ok=True)
    (run / "RUN.md").write_text(
        "# Run 2026-12-05 demo\n\n"
        f"As-of date: {AS_OF}\n\n"
        f"Findings in the triage stack: {data['kpis']['findings']}\n\n"
        f"No matching work order: {data['kpis']['noWorkOrder']}\n\n"
        "This file is the run record. The editable products are under `stages/*/output/`.\n"
        "The double-click demo is `app/index.html`, built from stage 06 in this run.\n"
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, default=None, help="Path to data/bridges or a Grokathon checkout")
    ap.add_argument("--refresh-verify", action="store_true", help="Overwrite stages/03-verify/output from the extract")
    args = ap.parse_args()
    raw = args.data
    if raw is None:
        # Prefer an already cloned tree (local dev) then the cache.
        for candidate in (Path("/tmp/grokathon/data/bridges"), DEFAULT_CACHE / "data" / "bridges", DEFAULT_CACHE):
            if (candidate / "DERIVED_bridges.csv").exists():
                raw = candidate
                break
        if raw is None:
            raw = ensure_data(DEFAULT_CACHE)
    else:
        raw = ensure_data(raw)
    if (raw / "data" / "bridges" / "DERIVED_bridges.csv").exists():
        base = raw / "data" / "bridges"
    else:
        base = raw
    print(f"Using {base}")

    bridges = read_csv(base / "DERIVED_bridges.csv")
    by_struct = {r["STRUCTURE_NUMBER_008"]: r for r in bridges}
    by_key9 = {}
    for r in bridges:
        by_key9[r["STRUCTURE_NUMBER_008"][:9]] = r

    hist_path = ROOT / "data" / "DERIVED_rating_history.csv"
    if not hist_path.exists():
        hist_path = base / "DERIVED_rating_history.csv"
    hist = rating_history(read_csv(hist_path))
    print("Rating pairs", hist["summary"])

    wos = read_csv(base / "SIMULATED_work_orders.csv")
    wo_by = defaultdict(list)
    hours_by_type = defaultdict(list)
    for w in wos:
        wo_by[w["STRUCTURE_NUMBER_008"]].append(w)
        if w["EST_HOURS"]:
            hours_by_type[w["WORK_TYPE"]].append(float(w["EST_HOURS"]))
    hour_med = {t: median(vs) for t, vs in hours_by_type.items()}

    crews_raw = read_csv(base / "SIMULATED_crews_calendar.csv")
    backlog = defaultdict(float)
    backlog_n = defaultdict(int)
    for w in wos:
        if w["STATUS"] in ("Open", "Scheduled", "Deferred - winter"):
            backlog[w["CREW"]] += float(w["EST_HOURS"] or 0)
            backlog_n[w["CREW"]] += 1
    crews = []
    known = set()
    for c in crews_raw:
        dist = "01" if c["DISTRICT"].startswith("District 1") else "06" if c["DISTRICT"].startswith("District 6") else ""
        known.add(c["CREW"])
        crews.append({
            "id": c["CREW"],
            "district": dist,
            "districtLabel": c["DISTRICT"],
            "size": int(float(c["CREW_SIZE"])),
            "hoursPerWeek": float(c["HOURS_PER_WEEK_AVAILABLE"]),
            "canDo": c["CAN_DO"],
            "cannotDo": c["CANNOT_DO"],
            "winter": c["WINTER_RESTRICTION"],
            "bookedThrough": c["BOOKED_THROUGH"],
            "source": "SIMULATED",
            "persona": {"D1-BRG1": "Keanu Reeves", "D1-BRG2": "Sandra Bullock", "D6-BRG1": "Idris Elba", "D6-BRG2": "Meryl Streep", "D6-BRG3": "Demo crew", "D1-CONTRACTOR": "Demo contractor", "D6-CONTRACTOR": "Demo contractor"}.get(c["CREW"], "Demo crew"),
            "personaDemo": True,
            "bookable": True,
            "backlogHours": round(backlog[c["CREW"]], 1),
            "backlogOrders": backlog_n[c["CREW"]],
        })
    for crew, hours in sorted(backlog.items()):
        if crew not in known:
            crews.append({
                "id": crew,
                "district": "01" if crew.startswith("D1") else "06" if crew.startswith("D6") else "",
                "districtLabel": "No calendar row",
                "size": None,
                "hoursPerWeek": None,
                "canDo": "",
                "cannotDo": "",
                "winter": "",
                "bookedThrough": None,
                "source": "SIMULATED",
                "bookable": False,
                "backlogHours": round(hours, 1),
                "backlogOrders": backlog_n[crew],
                "note": "Work orders name this crew, but SIMULATED_crews_calendar.csv has no row. The desk will not book it.",
            })

    storms = load_storms(base / "PUBLIC_storm_events.csv")

    # Unit prices: median of avg_other_bids_unit by item_no
    costs = read_csv(base / "DERIVED_unit_costs.csv")
    by_item = defaultdict(list)
    item_name = {}
    item_unit = {}
    for row in costs:
        key = row["item_no"].strip().rstrip(".")
        price = num(row["avg_other_bids_unit"])
        if price is None:
            continue
        by_item[key].append(price)
        item_name[key] = row["item_description"]
        item_unit[key] = row["unit"]
    def item_price(item_no):
        vs = by_item.get(item_no, [])
        return {
            "item": item_no,
            "name": item_name.get(item_no, ""),
            "unit": item_unit.get(item_no, ""),
            "price": median(vs),
            "n": len(vs),
            "file": "DERIVED_unit_costs.csv",
            "column": "avg_other_bids_unit",
        }
    prices = {
        "hmaPatch": item_price("451"),
        "deckExcavation": item_price("127.41"),
        "jointSeal": item_price("482.31"),
        "guardrail": item_price("620.13"),
        "riprap": item_price("983.12"),
        "steel": item_price("107.97"),
        "bearingBolt": item_price("913.21"),
        "shoring": item_price("950.11"),
        "flagger": item_price("850.41"),
    }

    projects = read_csv(base / "DERIVED_projects.csv")

    def project_for(bdept: str, town: str):
        token = bdept.replace("-", "")
        for p in projects:
            blob = f"{p.get('description','')} {p.get('location','')}".upper()
            if bdept in blob or token in blob.replace("-", "").replace(" ", ""):
                return {
                    "id": p["project_id"],
                    "description": p["description"][:180],
                    "status": p["project_status"],
                    "file": "DERIVED_projects.csv",
                }
        return None

    reports = []
    for folder, kind in (
        ("SIMULATED_inspection_reports", "current"),
        ("SIMULATED_inspection_reports_prior", "prior"),
    ):
        for pdf in sorted((base / "docs" / folder).glob("*.pdf")):
            parsed = parse_report(pdf, kind)
            if parsed:
                reports.append(parsed)
            else:
                print("UNPARSED", pdf.name)

    # Resolve structures and build finding records
    def attach(rep):
        key = ((rep.get("bdept") or "").replace("-", "") + (rep.get("bin") or ""))
        bridge = None
        if rep.get("structure_pdf") and rep["structure_pdf"] in by_struct:
            bridge = by_struct[rep["structure_pdf"]]
        elif key in by_key9:
            bridge = by_key9[key]
        return bridge

    current = [r for r in reports if r["kind"] == "current" and r.get("findings") is not None]
    prior = [r for r in reports if r["kind"] == "prior"]
    def _norm(value):
        return re.sub(r"\s+", " ", str(value or "").lower()).strip()

    prior_items = defaultdict(list)
    prior_bridges = set()
    for rep in prior:
        bridge = attach(rep)
        if not bridge:
            continue
        sn = bridge["STRUCTURE_NUMBER_008"]
        prior_bridges.add(sn)
        for f in rep["findings"]:
            prior_items[sn].append(f)

    def reconcile_label(sn, finding):
        if sn not in prior_bridges:
            return "prior resolution unknown"
        comp, desc = _norm(finding.get("component")), _norm(finding.get("desc"))
        same = [p for p in prior_items[sn] if _norm(p.get("component")) == comp and _norm(p.get("desc")) == desc]
        if not same:
            return "newly documented"
        prior = same[0]
        same_qty = (prior.get("qty") or None) == (finding.get("qty") or None)
        if same_qty and _norm(prior.get("severity")) == _norm(finding.get("severity")) and _norm(prior.get("urgency")) == _norm(finding.get("urgency")):
            return "repeated"
        return "changed"

    findings = []
    unmatched_bridges = []
    for rep in current:
        bridge = attach(rep)
        if not bridge:
            unmatched_bridges.append(rep["file"])
            continue
        sn = bridge["STRUCTURE_NUMBER_008"]
        insp = rep["insp"]
        for f in rep["findings"]:
            types = map_work_types(f["component"], f["desc"])
            later = []
            for w in wo_by.get(sn, []):
                if w["DATE_OPENED"] >= (insp or "9999"):
                    later.append(w)
            typed = [w for w in later if w["WORK_TYPE"] in types] if types else []
            typed.sort(key=lambda w: w["DATE_OPENED"])
            within90 = []
            if insp and typed:
                within90 = [w for w in typed if 0 <= days_between(insp, w["DATE_OPENED"]) <= 90]
            f_reconcile = reconcile_label(sn, f)
            repeated = f_reconcile == "repeated"
            fid = f"{rep['bdept']}#{f['item']}"
            findings.append({
                "id": fid,
                "file": rep["file"],
                "folder": "docs/SIMULATED_inspection_reports",
                "page": f["page"],
                "simulated": True,
                "ocr": False,
                "town": bridge["TOWN"],
                "bdept": rep["bdept"],
                "bin": rep["bin"],
                "structure": sn,
                "inspType": rep["itype"],
                "inspDate": insp,
                "component": f["component"],
                "element": f["element"],
                "desc": f["desc"],
                "qty": f["qty"],
                "unit": f["unit"],
                "severity": f["severity"],
                "urgency": f["urgency"],
                "mappedTypes": types,
                "matchedWoIds": [w["WORK_ORDER_ID"] for w in typed],
                "matchedWithin90": bool(within90),
                "anyWoAfter": bool(later),
                "repeated": repeated,
                "reconcile": f_reconcile,
                "recs": rep["recs"],
                "sourceUrl": "https://github.com/Enlaye/Grokathon/blob/main/data/bridges/docs/SIMULATED_inspection_reports/" + rep["file"],
            })

    extracted = [dict(f) for f in findings]
    verify_path = stage_dir("03-verify") / "findings.csv"
    if verify_path.exists() and not args.refresh_verify:
        print(f"Stage 03 kept (edit surface): {verify_path}")
        findings = apply_verify_edits(extracted, read_finding_csv(verify_path))
        rematch_all(findings, wo_by)
    else:
        findings = extracted

    no_wo = [f for f in findings if not f["matchedWoIds"]]
    mappable = [f for f in findings if f["mappedTypes"]]
    mappable_gap = [f for f in mappable if not f["matchedWoIds"]]
    urgent = [f for f in findings if f["urgency"] in ("Immediate", "ASAP") or f["severity"] in ("Severe", "Critical")]
    urgent_gap = [f for f in urgent if not f["matchedWoIds"]]
    print(f"Findings {len(findings)} no-WO {len(no_wo)} ({round(100*len(no_wo)/len(findings),1) if findings else 0}%)")
    print(f"Unparsed bridge joins: {unmatched_bridges}")
    print(f"Mappable {len(mappable)} of which unmatched {len(mappable_gap)}; urgent gap {len(urgent_gap)}/{len(urgent)}")

    # Time-to metrics
    to_wo = []
    for f in findings:
        if f["matchedWoIds"] and f["inspDate"]:
            # first matched date from wo list
            sn = f["structure"]
            ids = set(f["matchedWoIds"])
            dates = [w["DATE_OPENED"] for w in wo_by[sn] if w["WORK_ORDER_ID"] in ids]
            if dates:
                to_wo.append(days_between(f["inspDate"], min(dates)))
    close_days = []
    open_ages = []
    stale_open = 0
    open_n = 0
    for w in wos:
        if w["STATUS"] == "Closed" and w["DATE_CLOSED"] and w["DATE_OPENED"]:
            close_days.append(days_between(w["DATE_OPENED"], w["DATE_CLOSED"]))
        if w["STATUS"] in ("Open", "Scheduled"):
            open_n += 1
            age = days_between(w["DATE_OPENED"], AS_OF)
            if age is not None:
                open_ages.append(age)
                if w["STATUS"] == "Open" and age > 180:
                    stale_open += 1
    open_only = [w for w in wos if w["STATUS"] == "Open"]

    # Bridge cards
    def money_thousands(value):
        n = num(value)
        if n is None:
            return None
        return int(round(n * 1000))

    forecast_path = ROOT / "stages" / "08-weather" / "output" / "forecast.json"
    forecast_doc = json.loads(forecast_path.read_text()) if forecast_path.exists() else {}
    bridge_out = {}
    poor_stuck = []
    need_all = 0
    need_poor = 0
    for r in bridges:
        sn = r["STRUCTURE_NUMBER_008"]
        h = hist["by"].get(sn, {})
        town = r["TOWN"]
        place = TOWN_PLACE.get(town, (None, None))
        span_m = num(r["MAX_SPAN_LEN_MT_048"])
        span_ft = round(span_m * 3.280839895, 2) if span_m is not None else None
        owner = r["OWNER_022"].zfill(2) if r["OWNER_022"] else ""
        grant = owner in ("03", "04") and span_ft is not None and 10 <= span_ft <= 20.05
        orders = wo_by.get(sn, [])
        closed = [w for w in orders if w["STATUS"] == "Closed" and w["DATE_CLOSED"]]
        closed.sort(key=lambda w: w["DATE_CLOSED"])
        opened = [w for w in orders if w["STATUS"] != "Closed"]
        opened.sort(key=lambda w: w["DATE_OPENED"])
        last_closed = None
        if closed:
            w = closed[-1]
            last_closed = {"id": w["WORK_ORDER_ID"], "date": w["DATE_CLOSED"], "opened": w["DATE_OPENED"], "type": w["WORK_TYPE"], "crew": w["CREW"], "source": "SIMULATED"}
        last_open = None
        if opened:
            w = opened[-1]
            last_open = {"id": w["WORK_ORDER_ID"], "date": w["DATE_OPENED"], "type": w["WORK_TYPE"], "status": w["STATUS"], "crew": w["CREW"], "hours": num(w["EST_HOURS"]), "source": "SIMULATED"}
        imp = money_thousands(r["TOTAL_IMP_COST_096"])
        if imp:
            need_all += imp
            if r["BRIDGE_CONDITION"] == "P":
                need_poor += imp
        scour = r["SCOUR_CRITICAL_113"]
        scour_n = inum(scour) if scour not in ("", "N") else None
        floods = storms_for_town(storms, town)
        flood_only = [e for e in floods if "Flood" in e["type"]]
        obj = {
            "structure": sn,
            "bdept": sn[0] + "-" + sn[1:3] + "-" + sn[3:6] if len(sn) >= 6 else r.get("BDEPT"),
            "town": town,
            "district": r["HIGHWAY_DISTRICT_002"],
            "cluster": r["CLUSTER"],
            "owner": owner,
            "ownerLabel": OWNER_LABEL.get(owner, "Owner " + owner),
            "facility": (r["FACILITY_CARRIED_007"] or "").strip(),
            "feature": (r["FEATURES_DESC_006A"] or "").strip(),
            "yearBuilt": inum(r["YEAR_BUILT_027"]),
            "adt": inum(r["ADT_029"]),
            "adtYear": r["YEAR_ADT_030"],
            "detourKm": num(r["DETOUR_KILOS_019"]),
            "lowest": inum(r["LOWEST_RATING"]) if (r.get("LOWEST_RATING") or "").isdigit() else h.get("low2025"),
            "condition": r["BRIDGE_CONDITION"],
            "deck": r["DECK_COND_058"],
            "super": r["SUPERSTRUCTURE_COND_059"],
            "sub": r["SUBSTRUCTURE_COND_060"],
            "culvert": r["CULVERT_COND_062"],
            "channel": r["CHANNEL_COND_061"],
            "scour113": scour_n if scour_n is not None else scour,
            "posted": r["OPEN_CLOSED_POSTED_041"],
            "spanM": span_m,
            "spanFt": span_ft,
            "grantEligible": grant,
            "insp090": parse_mmyy(r["DATE_OF_INSPECT_090"]),
            "insp090Raw": r["DATE_OF_INSPECT_090"],
            "impCost": imp,
            "trend": h.get("series", []),
            "flatYears": h.get("flatYears", 0),
            "drop": h.get("drop"),
            "poorYears": h.get("poorYears", 0),
            "lastClosed": last_closed,
            "lastOpen": last_open,
            "project": project_for(sn[:6], town),
            "floods": flood_only[-4:],
            "forecast": _forecast_for(forecast_doc, sn),
            "countyName": place[0],
            "zoneName": place[1],
        }
        # bdept with hyphen from structure: char0, 1-2, 3-5 is wrong for letters.
        # STRUCTURE A130010KBDOTNBI -> A-13-001. Pattern: 1 letter, 2 digits, 3 digits.
        bm = re.match(r"([A-Z])(\d{2})(\d{3})", sn)
        if bm:
            obj["bdept"] = f"{bm.group(1)}-{bm.group(2)}-{bm.group(3)}"
        bridge_out[sn] = obj
        if obj["poorYears"] >= 5:
            poor_stuck.append({
                "structure": sn,
                "bdept": obj["bdept"],
                "town": town,
                "years": obj["poorYears"],
                "lowest": obj["lowest"],
                "adt": obj["adt"],
                "impCost": imp,
            })
    poor_stuck.sort(key=lambda r: (-r["years"], r["town"]))

    # Compact work orders for bridges that have findings (so the page can remap)
    wo_compact = {}
    for f in findings:
        sn = f["structure"]
        if sn in wo_compact:
            continue
        wo_compact[sn] = [{
            "id": w["WORK_ORDER_ID"],
            "date": w["DATE_OPENED"],
            "closed": w["DATE_CLOSED"],
            "type": w["WORK_TYPE"],
            "status": w["STATUS"],
            "crew": w["CREW"],
            "hours": num(w["EST_HOURS"]),
        } for w in wo_by.get(sn, [])]

    on_prior_bridge = [f for f in findings if f["structure"] in prior_bridges]
    repeats = [f for f in on_prior_bridge if f["repeated"]]

    # Top ranked preview uses the same formula as the engine (kept in sync in engine.js).
    kpis = {
        "findings": len(findings),
        "noWorkOrder": len(no_wo),
        "pctNoWorkOrder": round(100 * len(no_wo) / len(findings), 1) if findings else None,
        "mappable": len(mappable),
        "mappableUnmatched": len(mappable_gap),
        "noType": len(findings) - len(mappable),
        "matched": len(findings) - len(no_wo),
        "matchedWithin90": sum(1 for f in findings if f["matchedWithin90"]),
        "urgent": len(urgent),
        "urgentNoWorkOrder": len(urgent_gap),
        "medianDaysFindingToWorkOrder": median([d for d in to_wo if d is not None and d >= 0]),
        "medianDaysWorkOrderToClose": median([d for d in close_days if d is not None and d >= 0]),
        "openOrScheduled": open_n,
        "medianAgeOpenOrScheduledDays": median(open_ages),
        "openOrders": len(open_only),
        "openOlderThan180": sum(1 for w in open_only if (days_between(w["DATE_OPENED"], AS_OF) or 0) > 180),
        "staleOpen": stale_open,
        "rating": hist["summary"],
        "poorBridges": sum(1 for r in bridges if r["BRIDGE_CONDITION"] == "P"),
        "poorStuck5": len(poor_stuck),
        "poorStuck10": sum(1 for p in poor_stuck if p["years"] >= 10),
        "needAll": need_all,
        "needPoor": need_poor,
        "bridges": len(bridges),
        "repeatFindings": len(repeats),
        "findingsOnBridgesWithPrior": len(on_prior_bridge),
        "scour113Critical": sum(1 for b in bridge_out.values() if isinstance(b["scour113"], int) and b["scour113"] <= 3),
        "grantEligible": sum(1 for b in bridge_out.values() if b["grantEligible"]),
        "reportsParsed": len(current),
        "priorReportsParsed": len(prior),
    }
    print("KPIs", json.dumps(kpis, indent=2)[:1500])
    print("Poor stuck", kpis["poorStuck5"], "grant", kpis["grantEligible"])

    ocr_rows = load_ocr_findings(base, by_key9, wo_by)
    findings.extend(ocr_rows)
    public_path = ROOT / "stages" / "02-extract" / "output" / "public-findings.csv"
    if public_path.exists():
        with public_path.open(newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                row["page"] = int(float(row["page"])) if row.get("page") else None
                row["needsReview"] = str(row.get("needsReview", "")).lower() in ("true", "1", "yes")
                row["publicReport"] = True
                row["simulated"] = False
                row["ocr"] = False
                row["matchedWoIds"] = []
                row["mappedTypes"] = []
                row["repeated"] = False
                row["reconcile"] = "prior resolution unknown"
                if not row.get("quote"):
                    row["quote"] = row.get("desc") or ""
                page = row.get("page") or 1
                if row.get("file") == "ashfield_apple_valley_upper_clesson_brook_2025.pdf":
                    row["sourceUrl"] = "reports/ashfield_apple_valley_upper_clesson_brook_2025.pdf#page=" + str(page)
                findings.append(row)
        print("Public report findings", sum(1 for f in findings if f.get("publicReport")))
    for f in findings:
        if not f.get("quote"):
            f["quote"] = f.get("desc") or ""
        if not f.get("reconcile"):
            f["reconcile"] = reconcile_label(f.get("structure") or "", f)
    kpis["ocrFindings"] = len(ocr_rows)
    kpis["ocrNoWorkOrder"] = sum(1 for f in ocr_rows if not f.get("matchedWoIds"))
    print(f"OCR findings {len(ocr_rows)} no-WO {kpis['ocrNoWorkOrder']}")

    rules = [
        {"id": "joint", "label": "Joint seal", "element": "Joints", "types": [JOINT], "winter": "joint", "hoursFrom": JOINT},
        {"id": "rail", "label": "Railing", "element": "Railing", "types": [RAIL], "winter": None, "hoursFrom": RAIL},
        {"id": "bearing", "label": "Frozen or tipped bearings (lubricate, not replace)", "element": "Bearings", "types": [BEAR], "winter": None, "hoursFrom": BEAR},
        {"id": "sign", "label": "Signs", "element": "Signs", "types": [SIGN], "winter": None, "hoursFrom": SIGN},
        {"id": "paint", "label": "Failed paint", "keywords": ["paint"], "types": [PAINT], "winter": None, "hoursFrom": PAINT},
        {"id": "pothole", "label": "Wearing surface or deck spalls / potholes", "keywords": ["pothole", "spall"], "component": "DECK", "types": [PATCH], "winter": "concrete", "hoursFrom": PATCH},
        {"id": "crack", "label": "Deck map cracking", "keywords": ["map cracking", "crack"], "component": "DECK", "types": [SEAL], "winter": "concrete", "hoursFrom": SEAL},
        {"id": "debris", "label": "Channel debris", "keywords": ["debris"], "element": "Channel", "types": [DEBRIS], "winter": None, "hoursFrom": DEBRIS},
    ]

    data = {
        "meta": {
            "builtFrom": "https://github.com/Enlaye/Grokathon/tree/main/data/bridges",
            "asOfDefault": AS_OF,
            "title": "Bridge Follow-up Desk",
            "disclaimer": "Hackathon exercise. Inspection findings, work orders, and crew calendars are SIMULATED. NBI ratings, storms, bid prices, and published budgets are public records. This page stores decisions in this browser only. It sends nothing.",
        },
        "kpis": kpis,
        "rules": rules,
        "hourMedians": hour_med,
        "prices": prices,
        "crews": crews,
        "budgets": {
            "bridgeProgram5yr": 7_111_000_000,
            "bridgeProgramAnnual": 1_422_200_000,
            "bridgeProgramNote": "Simple average of $7.111 billion FY27–31 Bridge Program (arithmetic, not a published annual appropriation). Statewide, not a district crew budget.",
            "bridgeProgramUrl": "https://www.mass.gov/doc/fy27-31-capital-investment-plan-development-presented-to-the-massdot-board-on-april-15-2026/download",
            "districtMaintenance": {
                "01": {"amount": 366819, "project": "612069", "label": "District 1 systematic bridge maintenance, FY2026 STIP"},
                "06": {"amount": 1914947, "project": "612082", "label": "District 6 systematic bridge maintenance, FY2026 STIP"},
            },
            "districtMaintenanceUrl": "https://www.mass.gov/doc/ffy-2022-2026-bil-projects/download",
            "smallBridge5yr": 75_000_000,
            "smallBridgeAnnual": 15_000_000,
            "smallBridgeNote": "Municipal Small Bridge Program, $75 million FY27–31. $15 million a year is an average, not a published annual cap.",
            "smallBridgeUrl": "https://www.massdottracker.com/tracker-2025-production/closer-looks---investing-in-local-bridge-culvert-resilience",
            "smallBridgeCap": 500000,
            "smallBridgeCapNote": "rules/DERIVED_small_bridge_program.md says Phase 2 construction grants are capped at $500,000. A 19 May 2026 decision letter awarded Merrimac $3,000,000 (Mill Street over Cobblers Brook). The cap is editable.",
            "smallBridgeCapUrl": "https://townofmerrimac.com/wp-content/uploads/2026/06/Merrimac-FY26-Small-Bridge-Program-Decision-Letter.pdf",
            "chapter90": CHAPTER_90,
            "chapter90Note": "FY27 Chapter 90 apportionment from the October 2026 A&F report appendix. Verify against the mass.gov spreadsheet. Cambridge was not readable in that extract, so it has no default.",
            "chapter90Url": "https://www.mass.gov/info-details/chapter-90-apportionment",
            "flaggerNote": "DERIVED_unit_costs.csv item 850.41 ROADWAY FLAGGER is a contract pay item, not a district crew loaded rate. The desk does not use it as the labor rate.",
            "laborRate": 43.05,
            "laborWage": 28.70,
            "laborFactor": 1.5,
            "laborLabel": "estimate, adjustable",
            "laborBasis": "BLS OEWS May 2023 mean hourly wage for Highway Maintenance Workers (SOC 47-4051) in Massachusetts is $28.70. https://www.bls.gov/oes/2023/may/oes_ma.htm The desk multiplies by 1.50 as an assumption for benefits and overhead. That factor is not a MassDOT burden rate.",
        },
        "bridges": bridge_out,
        "findings": findings,
        "workOrders": wo_compact,
        "poorStuck": poor_stuck,
    }

    publish_stages(base, data, extracted, findings, current, prior, args.refresh_verify or not verify_path.exists())

    template = (ROOT / "src" / "template.html").read_text()
    extract = (ROOT / "src" / "report_extract.js").read_text()
    engine = (ROOT / "src" / "engine.js").read_text()
    app = (ROOT / "src" / "app.js").read_text()
    payload = json.dumps(data, separators=(",", ":"))
    html_out = template.replace("/*__DATA__*/", payload)
    html_out = html_out.replace("/*__EXTRACT__*/", extract)
    html_out = html_out.replace("/*__ENGINE__*/", engine)
    html_out = html_out.replace("/*__APP__*/", app)
    desk = ROOT / "app" / "index.html"
    desk.parent.mkdir(parents=True, exist_ok=True)
    desk.write_text(html_out)
    print(f"Wrote {desk} ({desk.stat().st_size} bytes)")

    # Hard checks against the published analysis, so a parser drift fails the build.
    problems = []
    core = [f for f in findings if not f.get("ocr") and not f.get("publicReport")]
    core_gap = [f for f in core if not f.get("matchedWoIds")]
    if len(core) != 307:
        problems.append(f"expected 307 text findings, parsed {len(core)}")
    if len(core_gap) != 235:
        problems.append(f"expected 235 text findings with no matching work order, got {len(core_gap)}")
    if hist["summary"]["pairs"] != 4488:
        problems.append(f"expected 4488 rating pairs, got {hist['summary']['pairs']}")
    if abs((hist["summary"]["pctSame"] or 0) - 93.0) > 0.15:
        problems.append(f"rating unchanged percent {hist['summary']['pctSame']} not ~93")
    if kpis["poorStuck5"] != 27:
        problems.append(f"expected 27 poor bridges stuck 5+ years, got {kpis['poorStuck5']}")
    demo = next((f for f in core if f["id"] == "A-13-001#5"), None)
    if not demo or demo["severity"] != "Critical" or demo["matchedWoIds"]:
        problems.append("demo finding A-13-001#5 missing, not Critical, or has a work order")
    if problems:
        raise SystemExit("BUILD CHECK FAILED:\n- " + "\n- ".join(problems))
    print("Build checks passed.")


if __name__ == "__main__":
    main()
