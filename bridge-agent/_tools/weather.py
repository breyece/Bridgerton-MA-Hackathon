"""Historical storm screening; nearby event points are not inundation footprints."""
import math
from datetime import date


def nbi_coordinate(value, longitude=False):
    """NBI DDMMSSss / DDDMMSSss coordinates, west longitude in this MA pack."""
    try:
        raw = str(value).strip().zfill(9 if longitude else 8)
        degrees, minutes, seconds = int(raw[:-6]), int(raw[-6:-4]), int(raw[-4:]) / 100
        if minutes >= 60 or seconds >= 60 or degrees > (180 if longitude else 90):
            return None
        result = degrees + minutes / 60 + seconds / 3600
        return -result if longitude else result
    except (ValueError, TypeError):
        return None


def event_date(row, end=False):
    prefix = "END" if end else "BEGIN"
    try:
        ym = row[f"{prefix}_YEARMONTH"]
        return date(int(ym[:4]), int(ym[4:]), int(row[f"{prefix}_DAY"]))
    except (KeyError, ValueError, TypeError):
        return None


def distance_km(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    h = math.sin((b - a) / 2) ** 2 + math.cos(a) * math.cos(b) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 6371.0088 * 2 * math.asin(math.sqrt(min(1, h)))


def screen_weather(inventory, inspection_date, as_of, rows, rules):
    start, cutoff = date.fromisoformat(inspection_date), date.fromisoformat(as_of)
    config = rules["weather"]
    lat = nbi_coordinate(inventory.get("LAT_016"))
    lon = nbi_coordinate(inventory.get("LONG_017"), True)
    if lat is not None and lon is not None and not (40 <= lat <= 44 and -74 <= lon <= -69):
        lat = lon = None
    events, coverage = [], []
    for record_number, row in enumerate(rows, 1):
        begins, ends = event_date(row), event_date(row, True)
        if begins and begins <= cutoff:
            coverage.append(begins)
        if not begins or not ends or not (start < begins <= ends <= cutoff):
            continue
        if row.get("EVENT_TYPE") not in config["event_types"]:
            continue
        point = None
        try:
            event_lat, event_lon = float(row["BEGIN_LAT"]), float(row["BEGIN_LON"])
            if math.isfinite(event_lat) and math.isfinite(event_lon) and 40 <= event_lat <= 44 and -74 <= event_lon <= -69:
                point = (event_lat, event_lon)
        except (KeyError, ValueError, TypeError):
            pass
        distance = None
        if point and lat is not None and lon is not None:
            distance = distance_km(lat, lon, *point)
            if distance > config["radius_km"]:
                continue
            match = "nearby-event-point"
        elif row.get("CZ_TYPE") == "C" and row.get("CZ_FIPS", "").zfill(3) == inventory.get("COUNTY_CODE_003"):
            match = "county-only"
        else:
            continue
        event_id = row.get("EVENT_ID", "")
        if not event_id.isdigit():
            continue
        events.append({"event_id": event_id, "episode_id": row.get("EPISODE_ID"),
                       "event_type": row["EVENT_TYPE"], "date": begins.isoformat(),
                       "end_date": ends.isoformat(), "area": row.get("CZ_NAME"),
                       "match": match, "distance_km": round(distance, 2) if distance is not None else None,
                       "record_number": record_number, "source_row": row,
                       "noaa_url": f"https://www.ncdc.noaa.gov/stormevents/eventdetails.jsp?id={event_id}"})
    events.sort(key=lambda e: (e["date"], e["event_id"]), reverse=True)
    water = "WATER" in inventory.get("FEATURES_DESC_006A", "").upper() or inventory.get("SCOUR_CRITICAL_113", "N") not in ("", "N")
    recommendations = []
    nearby = [e for e in events if e["match"] == "nearby-event-point"]
    if nearby:
        recommendations.append({"route": "post-flood-review", "event_ids": [e["event_id"] for e in nearby[:config["max_events"]]],
            "action": ("Ask the responsible engineer whether a post-flood inspection covered the channel, foundations and scour exposure."
                       if water else "Ask the responsible engineer whether flood-related drainage and approach-road exposure needs a follow-up inspection."),
            "reason": f"{len(nearby)} flood event point(s) within {config['radius_km']:g} km occurred after the selected report. Verify any later inspection or repairs before deciding."})
    county = [e for e in events if e["match"] == "county-only"]
    if county:
        recommendations.append({"route": "verify-weather-location", "event_ids": [e["event_id"] for e in county[:config["max_events"]]],
            "action": "Verify whether the county flood events affected this bridge before requesting a follow-up inspection.",
            "reason": "Only county-level matching was possible; distance and bridge exposure are unknown."})
    # Keep the cited events for both recommendation types, even if their dates interleave.
    cited = {eid for r in recommendations for eid in r["event_ids"]}
    return {"inspection_date": inspection_date, "as_of": as_of, "radius_km": config["radius_km"],
            "event_types": config["event_types"], "matched_count": len(events),
            "latest_recorded_event_date": max(coverage).isoformat() if coverage else None,
            "bridge_location": {"latitude": lat, "longitude": lon, "county_code": inventory.get("COUNTY_CODE_003"),
                                "feature_crossed": inventory.get("FEATURES_DESC_006A"), "scour_code": inventory.get("SCOUR_CRITICAL_113")},
            "events": [e for e in events if e["event_id"] in cited], "recommendations": recommendations,
            "limitation": "Historical NOAA data from the supplied pack, not a live feed or forecast. Event points and county matches do not establish bridge inundation or damage. No matching record does not establish that no flooding occurred. Later inspections may exist outside this review."}
