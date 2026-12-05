#!/usr/bin/env python3
"""Fetch NWS forecasts for bridge locations. No API key. Writes stage 08."""

from __future__ import annotations

import csv
import json
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "stages" / "08-weather" / "output"
UA = "BridgeFollowUpDesk hackathon (local build, educational, no automated resend)"
WET = ("rain", "shower", "storm", "snow", "sleet", "freezing", "ice", "drizzle", "flurr")
HEAVY = ("heavy rain", "flood", "thunderstorm", "excessive", "downpour", "flash")


def nbi_lat(value: str) -> float:
    s = str(value).strip().zfill(8)
    return int(s[0:2]) + int(s[2:4]) / 60 + int(s[4:8]) / 100 / 3600


def nbi_lon(value: str) -> float:
    s = str(value).strip().zfill(9)
    return -(int(s[0:3]) + int(s[3:5]) / 60 + int(s[5:9]) / 100 / 3600)


def cell_id(lat: float, lon: float) -> str:
    return f"{round(lat, 1):.1f},{round(lon, 1):.1f}"


def get_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/geo+json"})
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.loads(res.read().decode())


def summarize(periods: list[dict]) -> dict:
    by_date: dict[str, dict] = {}
    for p in periods:
        date = p["startTime"][:10]
        pop = (p.get("probabilityOfPrecipitation") or {}).get("value") or 0
        text = p.get("shortForecast") or ""
        low = text.lower()
        wet = pop >= 40 or any(w in low for w in WET)
        heavy = any(w in low for w in HEAVY) or (pop >= 60 and any(w in low for w in ("rain", "storm", "shower")))
        freezing = (p.get("temperature") or 99) <= 32 or any(w in low for w in ("snow", "sleet", "freezing", "ice", "flurr"))
        day = by_date.setdefault(date, {"date": date, "temp": None, "pop": 0, "text": "", "bad": False, "heavy": False})
        day["pop"] = max(day["pop"], pop)
        day["heavy"] = day["heavy"] or heavy
        if wet or freezing:
            day["bad"] = True
        if p.get("isDaytime"):
            day["temp"] = p.get("temperature")
            day["text"] = text
            if (p.get("temperature") or 99) <= 32:
                day["bad"] = True
        elif not day["text"]:
            day["text"] = text
        if wet and day["text"] and not any(w in day["text"].lower() for w in WET):
            day["text"] = day["text"] + ", then " + text.lower()
    days = [by_date[k] for k in sorted(by_date)][:7]
    return {"days": days, "workable7": sum(1 for d in days if not d["bad"] and (d["temp"] is None or d["temp"] > 35))}


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--bridges", type=Path, default=Path("/tmp/grokathon/data/bridges/DERIVED_bridges.csv"))
    args = ap.parse_args()
    rows = list(csv.DictReader(args.bridges.open()))
    bridges = {}
    cells = {}
    for r in rows:
        lat, lon = nbi_lat(r["LAT_016"]), nbi_lon(r["LONG_017"])
        cid = cell_id(lat, lon)
        bridges[r["STRUCTURE_NUMBER_008"]] = {"cell": cid, "lat": round(lat, 5), "lon": round(lon, 5)}
        cells.setdefault(cid, {"lat": round(lat, 2), "lon": round(lon, 2)})

    for cid, cell in cells.items():
        try:
            points = get_json(f"https://api.weather.gov/points/{cell['lat']},{cell['lon']}")
            forecast_url = points["properties"]["forecast"]
            time.sleep(0.2)
            forecast = get_json(forecast_url)
            summary = summarize(forecast["properties"]["periods"])
            cell.update({
                "forecastUrl": forecast_url,
                "grid": points["properties"].get("gridId"),
                "updated": forecast["properties"].get("updated"),
                **summary,
                "ok": True,
            })
            print(cid, summary["workable7"], summary["days"][0]["text"] if summary["days"] else "")
        except Exception as exc:
            cell.update({"ok": False, "error": str(exc), "days": [], "workable7": None})
            print("FAIL", cid, exc)
        time.sleep(0.2)

    payload = {
        "fetchedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "https://api.weather.gov",
        "note": "7-day NWS forecast. Cells are bridge coordinates rounded to 0.1 degree. No API key.",
        "cells": cells,
        "bridges": bridges,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "forecast.json").write_text(json.dumps(payload))
    ok = sum(1 for c in cells.values() if c.get("ok"))
    heavy_cells = sum(1 for c in cells.values() if any(d.get("heavy") for d in c.get("days") or []))
    lines = [
        "# Forecast",
        "",
        f"Fetched {payload['fetchedAt']} from {payload['source']}.",
        "",
        f"{ok} of {len(cells)} cells returned a forecast. {heavy_cells} cells have a heavy-rain or high-chance rain day in the next week.",
        "",
        "A day is a poor day for concrete, coatings, or joints when the daytime forecast is at or below 32°F or the chance of rain or snow is 40% or more. The Dec 1–Mar 31 winter ban still applies on top of that.",
        "",
        "Workable days below are the next 7 forecast days that are not poor. This is not a climate normal.",
        "",
    ]
    for cid, cell in sorted(cells.items()):
        if not cell.get("ok"):
            lines.append(f"- {cid}: no forecast ({cell.get('error', '')[:80]})")
            continue
        first = cell["days"][0]["text"] if cell["days"] else ""
        lines.append(f"- {cid}: {cell['workable7']} workable days in the next 7. First daytime period: {first}. {cell['forecastUrl']}")
    (OUT / "forecast.md").write_text("\n".join(lines) + "\n")
    print(f"Wrote {OUT / 'forecast.json'} cells {len(cells)}")


if __name__ == "__main__":
    main()
