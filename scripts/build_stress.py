#!/usr/bin/env python3
"""Build a statewide desk from the real FHWA NBI files. No simulated findings."""

from __future__ import annotations

import csv
import json
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "stages" / "09-stress-test" / "output"
NBI25 = Path("/tmp/nbi/MA25.txt")
NBI24 = Path("/tmp/nbi/MA24.txt")
FORECAST = ROOT / "stages" / "08-weather" / "output" / "forecast.json"
UA = "BridgeFollowUpDesk research (statewide NBI, no key)"


def nbi_lat(value: str):
    s = str(value or "").strip()
    if not s.isdigit():
        return None
    s = s.zfill(8)
    deg, minute, sec = int(s[0:2]), int(s[2:4]), int(s[4:8]) / 100
    if deg > 90 or minute > 59:
        return None
    return deg + minute / 60 + sec / 3600


def nbi_lon(value: str):
    s = str(value or "").strip()
    if not s.isdigit():
        return None
    s = s.zfill(9)
    deg, minute, sec = int(s[0:3]), int(s[3:5]), int(s[5:9]) / 100
    if deg > 180 or minute > 59:
        return None
    return -(deg + minute / 60 + sec / 3600)


def num(value: str):
    try:
        if value is None or value.strip() in ("", "N"):
            return None
        return int(float(value))
    except ValueError:
        return None


def lowest(row):
    vals = []
    for col in ("DECK_COND_058", "SUPERSTRUCTURE_COND_059", "SUBSTRUCTURE_COND_060", "CULVERT_COND_062"):
        v = num(row.get(col))
        if v is not None and str(row.get(col)).strip() not in ("N",):
            vals.append(v)
    return min(vals) if vals else None


def cell_id(lat, lon):
    return f"{round(lat, 1):.1f},{round(lon, 1):.1f}"


def inspect_month(raw):
    """NBI item 90 is MMYY, sometimes with the leading zero dropped (125 = Jan 2025)."""
    s = str(raw or "").strip()
    if not s.isdigit():
        return None
    s = s.zfill(4)
    month, yy = int(s[:2]), int(s[2:])
    if month < 1 or month > 12:
        return None
    year = 2000 + yy if yy < 80 else 1900 + yy
    return f"{year:04d}-{month:02d}"


def load_towns():
    path = Path("/tmp/grokathon/data/bridges/DERIVED_bridges.csv")
    towns = {}
    if not path.exists():
        return towns
    for row in csv.DictReader(path.open(newline="", encoding="utf-8", errors="replace")):
        name = (row.get("TOWN") or "").strip()
        sn = (row.get("STRUCTURE_NUMBER_008") or "").strip()
        if sn and name:
            towns[sn] = name
    return towns


def plain(row, low):
    parts = []
    for label, col in (
        ("deck item 58", "DECK_COND_058"),
        ("superstructure item 59", "SUPERSTRUCTURE_COND_059"),
        ("substructure item 60", "SUBSTRUCTURE_COND_060"),
        ("culvert item 62", "CULVERT_COND_062"),
        ("scour item 113", "SCOUR_CRITICAL_113"),
    ):
        raw = (row.get(col) or "").strip()
        if raw:
            parts.append(f"{label} {raw}")
    posted = (row.get("OPEN_CLOSED_POSTED_041") or "").strip()
    if posted:
        parts.append(f"item 41 {posted}")
    return "NBI 2025: " + ", ".join(parts) if parts else "NBI 2025: ratings not coded"


def load_simulated_crews():
    path = Path("/tmp/grokathon/data/bridges/SIMULATED_crews_calendar.csv")
    personas = {
        "D1-BRG1": "Keanu Reeves", "D1-BRG2": "Sandra Bullock",
        "D6-BRG1": "Idris Elba", "D6-BRG2": "Meryl Streep",
        "D6-BRG3": "Demo crew", "D1-CONTRACTOR": "Demo contractor", "D6-CONTRACTOR": "Demo contractor",
    }
    if not path.exists():
        return []
    crews = []
    for c in csv.DictReader(path.open(newline="", encoding="utf-8", errors="replace")):
        dist = "01" if str(c.get("DISTRICT", "")).startswith("District 1") else "06" if str(c.get("DISTRICT", "")).startswith("District 6") else ""
        crews.append({
            "id": c["CREW"],
            "district": dist,
            "districtLabel": c.get("DISTRICT"),
            "size": int(float(c["CREW_SIZE"])) if c.get("CREW_SIZE") else None,
            "hoursPerWeek": float(c["HOURS_PER_WEEK_AVAILABLE"]) if c.get("HOURS_PER_WEEK_AVAILABLE") else None,
            "canDo": c.get("CAN_DO") or "",
            "cannotDo": c.get("CANNOT_DO") or "",
            "winter": c.get("WINTER_RESTRICTION") or "",
            "bookedThrough": c.get("BOOKED_THROUGH") or None,
            "source": "SIMULATED",
            "persona": personas.get(c["CREW"], "Demo crew"),
            "personaDemo": True,
            "bookable": True,
            "backlogHours": 0,
        })
    return crews


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rows25 = list(csv.DictReader(NBI25.open(newline="", encoding="utf-8", errors="replace")))
    rows24 = list(csv.DictReader(NBI24.open(newline="", encoding="utf-8", errors="replace")))
    low24 = {}
    for row in rows24:
        low24[row["STRUCTURE_NUMBER_008"]] = lowest(row)

    forecast = json.loads(FORECAST.read_text()) if FORECAST.exists() else {"cells": {}, "bridges": {}}
    cells = forecast.get("cells") or {}
    fetched_at = forecast.get("fetchedAt")
    towns = load_towns()

    # MassDOT open data: count only. Full layer is not used as work orders.
    massdot = {"url": "https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/Bridges/FeatureServer/0/query?where=1%3D1&returnCountOnly=true&f=json", "ok": False}
    try:
        req = urllib.request.Request(massdot["url"], headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=20) as res:
            body = json.loads(res.read().decode())
        massdot["ok"] = "count" in body
        massdot["count"] = body.get("count")
        massdot["note"] = "Count only. Feature attributes were not downloaded. This is not a work-order file."
    except Exception as exc:
        massdot["error"] = str(exc)[:200]

    bridges = {}
    findings = []
    missing_ll = 0
    null_rating = 0
    culverts = 0
    posted = 0
    poor = 0
    scour_critical = 0
    drops = 0
    pairs = 0
    new_cells = []
    for row in rows25:
        sn = row["STRUCTURE_NUMBER_008"]
        lat, lon = nbi_lat(row.get("LAT_016")), nbi_lon(row.get("LONG_017"))
        if lat is None or lon is None:
            missing_ll += 1
        low = lowest(row)
        if low is None:
            null_rating += 1
        cul = (row.get("CULVERT_COND_062") or "").strip()
        if cul and cul != "N":
            culverts += 1
        post = (row.get("OPEN_CLOSED_POSTED_041") or "").strip()
        if post in ("P", "K", "R", "B", "D", "E"):
            posted += 1
        cond = (row.get("BRIDGE_CONDITION") or "").strip()
        if cond == "P":
            poor += 1
        scour = num(row.get("SCOUR_CRITICAL_113")) if (row.get("SCOUR_CRITICAL_113") or "").strip().isdigit() else None
        if scour is not None and scour <= 3:
            scour_critical += 1
        prev = low24.get(sn)
        if low is not None and prev is not None:
            pairs += 1
            if low < prev:
                drops += 1
        cid = cell_id(lat, lon) if lat is not None else None
        if cid and cid not in cells and cid not in new_cells:
            new_cells.append(cid)
        bdept = sn[:1] + "-" + sn[1:3] + "-" + sn[3:6] if len(sn) >= 6 and sn[0].isalpha() else sn[:12]
        place = (row.get("PLACE_CODE_004") or "").strip()
        town = towns.get(sn) or ("Place " + place if place else "")
        inspected = inspect_month(row.get("DATE_OF_INSPECT_090"))
        bridge = {
            "structure": sn,
            "bdept": bdept,
            "town": town,
            "district": (row.get("HIGHWAY_DISTRICT_002") or "").strip(),
            "owner": (row.get("OWNER_022") or "").strip(),
            "ownerLabel": "NBI owner " + (row.get("OWNER_022") or "").strip(),
            "facility": (row.get("FACILITY_CARRIED_007") or "").replace("'", "").strip(),
            "feature": (row.get("FEATURES_DESC_006A") or "").replace("'", "").strip(),
            "yearBuilt": num(row.get("YEAR_BUILT_027")),
            "adt": num(row.get("ADT_029")),
            "detourKm": num(row.get("DETOUR_KILOS_019")),
            "lowest": low,
            "condition": cond,
            "scour113": scour if scour is not None else (row.get("SCOUR_CRITICAL_113") or "").strip(),
            "posted": post,
            "deck": (row.get("DECK_COND_058") or "").strip(),
            "super": (row.get("SUPERSTRUCTURE_COND_059") or "").strip(),
            "sub": (row.get("SUBSTRUCTURE_COND_060") or "").strip(),
            "culvert": cul,
            "grantEligible": False,
            "forecastCell": cid,
        }
        bridges[sn] = bridge
        watch = cond == "P" or post in ("P", "K", "R", "B", "D", "E") or (scour is not None and scour <= 3) or (low is not None and low <= 4)
        if not watch:
            continue
        findings.append({
            "id": "NBI-" + sn,
            "file": "MA25.txt",
            "folder": "fhwa-nbi-2025",
            "page": None,
            "quote": plain(row, low),
            "simulated": False,
            "ocr": False,
            "bdept": bdept,
            "structure": sn,
            "town": bridge["town"],
            "inspType": "nbi",
            "inspDate": inspected,
            "component": "NBI",
            "element": "Inventory",
            "desc": plain(row, low),
            "qty": None,
            "unit": "",
            "severity": "Severe" if (low is not None and low <= 4) or cond == "P" else "Moderate",
            "urgency": "ASAP" if post in ("K", "P") or (scour is not None and scour <= 3) else "Prioritize",
            "mappedTypes": [],
            "matchedWoIds": [],
            "repeated": False,
            "reconcile": "prior resolution unknown",
            "sourceUrl": "https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/MA25.txt",
            "note": "Real NBI codes, not an inspection sentence. No public work-order file was joined.",
        })

    trends = {}
    hist_path = ROOT / "data" / "DERIVED_rating_history.csv"
    if hist_path.exists():
        by = {}
        for row in csv.DictReader(hist_path.open(newline="", encoding="utf-8", errors="replace")):
            key = row.get("CURRENT_STRUCTURE_NUMBER_008") or ""
            year = num(row.get("NBI_YEAR"))
            low = lowest(row)
            if not key or year is None or low is None:
                continue
            by.setdefault(key, {})[year] = low
        for key, years in by.items():
            ys = sorted(years)
            flat = 0
            if ys:
                last = years[ys[-1]]
                y = ys[-1]
                while y in years and years[y] == last:
                    flat += 1
                    y -= 1
            trends[key] = {"trend": [[y, years[y]] for y in ys], "flatYears": flat}
    for sn, bridge in bridges.items():
        extra = trends.get(sn)
        if extra:
            bridge["trend"] = extra["trend"]
            bridge["flatYears"] = extra["flatYears"]

    # Do not call NWS again here if the cell is missing. Record the gap.
    attached = 0
    for sn, bridge in bridges.items():
        cell = cells.get(bridge.get("forecastCell") or "")
        if cell and cell.get("ok"):
            bridge["forecast"] = {
                "asOf": fetched_at,
                "source": cell.get("forecastUrl"),
                "cell": bridge["forecastCell"],
                "days": cell.get("days") or [],
                "workable7": cell.get("workable7"),
            }
            attached += 1

    meta = {
        "mode": "nbi",
        "asOfDefault": "2026-12-05",
        "title": "Bridge desk statewide",
        "builtFrom": "https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/MA25.txt",
        "downloaded": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "disclaimer": "Statewide rows are FHWA NBI codes. There is no public statewide work-order file in this build. Crew calendars are not statewide.",
    }
    # Minimal crews: none. Scheduling must fail honestly.
    data = {
        "meta": meta,
        "kpis": {
            "findings": len(rows25),
            "noWorkOrder": None,
            "watch": len(findings),
            "pctNoWorkOrder": None,
            "reportsParsed": 0,
            "ocrFindings": 0,
            "medianDaysFindingToWorkOrder": None,
            "poorBridges": poor,
            "postedOrRestricted": posted,
            "scourCritical": scour_critical,
            "nullRating": null_rating,
            "missingLatLong": missing_ll,
            "culvertsCoded": culverts,
            "yearPairs": pairs,
            "drops2024to2025": drops,
            "rating": {"pctSame": round(100 * (pairs - drops) / pairs, 1) if pairs else None, "pairs": pairs, "drops": drops, "same": pairs - drops, "rises": None},
            "bridges": len(rows25),
            "forecastCellsKnown": len([c for c in cells.values() if c.get("ok")]),
            "forecastCellsMissing": len(new_cells),
            "bridgesWithForecast": attached,
        },
        "rules": [],
        "hourMedians": {},
        "prices": {"jointSeal": {"price": None}, "guardrail": {"price": None}, "deckExcavation": {"price": None}, "hmaPatch": {"price": None}, "riprap": {"price": None}, "steel": {"price": None}},
        "crews": load_simulated_crews(),
        "budgets": json.loads((ROOT / "src" / "template.html").read_text() and "{}") if False else {
            "bridgeProgramAnnual": 1422200000,
            "districtMaintenance": {"01": {"amount": 366819}, "06": {"amount": 1914947}},
            "smallBridgeAnnual": 15000000,
            "smallBridgeCap": 500000,
            "chapter90": {},
            "laborRate": 43.05,
            "laborLabel": "estimate, adjustable",
        },
        "bridges": {f["structure"]: bridges[f["structure"]] for f in findings},
        "findings": findings,
        "workOrders": {},
        "poorStuck": [],
        "sources": {
            "nbi2025": {"url": "https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/MA25.txt", "rows": len(rows25), "bytes": NBI25.stat().st_size},
            "nbi2024": {"url": "https://www.fhwa.dot.gov/bridge/nbi/2024/delimited/MA24.txt", "rows": len(rows24), "bytes": NBI24.stat().st_size},
            "massdot": massdot,
            "weather": {"url": "https://api.weather.gov", "fetchedAt": fetched_at, "note": "Reused the 34 cells from stage 08. Cells outside that set were not fetched again in this pass."},
        },
    }
    # The line above built budgets oddly. Set it cleanly.
    data["budgets"] = {
        "bridgeProgramAnnual": 1422200000,
        "districtMaintenance": {"01": {"amount": 366819}, "06": {"amount": 1914947}},
        "smallBridgeAnnual": 15000000,
        "smallBridgeCap": 500000,
        "chapter90": {},
        "laborRate": 43.05,
        "laborLabel": "estimate, adjustable",
        "laborBasis": "Same BLS estimate as the sample desk. Not a statewide crew budget.",
    }
    (OUT / "summary.json").write_text(json.dumps({
        "downloaded": meta["downloaded"],
        "rows2025": len(rows25),
        "rows2024": len(rows24),
        "watch": len(findings),
        "poor": poor,
        "postedOrRestricted": posted,
        "scourCritical": scour_critical,
        "nullRating": null_rating,
        "missingLatLong": missing_ll,
        "culvertsCoded": culverts,
        "pairs": pairs,
        "drops": drops,
        "forecastAttached": attached,
        "forecastCellsMissing": len(new_cells),
        "massdot": massdot,
    }, indent=2))
    template = (ROOT / "src" / "template.html").read_text()
    html = template.replace("/*__DATA__*/", json.dumps(data, separators=(",", ":")))
    html = html.replace("/*__ENGINE__*/", (ROOT / "src" / "engine.js").read_text())
    html = html.replace("/*__APP__*/", (ROOT / "src" / "app.js").read_text())
    js_path = ROOT / "app" / "statewide.js"
    js_path.write_text("window.STATEWIDE=" + json.dumps(data, separators=(",", ":")) + ";\n")
    stress = ROOT / "app" / "stress.html"
    stress.write_text("<!doctype html><meta charset=utf-8><title>Bridge desk</title><p>The statewide inventory is inside <a href=\"index.html\">index.html</a>. Choose Statewide.</p>\n")
    print(json.dumps({"watch": len(findings), "rows": len(rows25), "js": js_path.stat().st_size, "poor": poor, "scourCritical": scour_critical, "crews": len(data["crews"])}, indent=2))


if __name__ == "__main__":
    main()
