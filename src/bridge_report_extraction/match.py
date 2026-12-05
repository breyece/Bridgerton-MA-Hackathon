"""Match a printed bridge number to DERIVED_bridges.csv."""

import csv


def _num(value):
    if value is None or value == "" or value == "N":
        return None
    try:
        return int(float(value))
    except ValueError:
        return None


def load_bridges(path):
    rows = []
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sn = (row.get("STRUCTURE_NUMBER_008") or "").strip()
            if sn:
                row["STRUCTURE_NUMBER_008"] = sn
                rows.append(row)
    return rows


def bridge_view(row):
    if not row:
        return None
    return {
        "structure_number": row["STRUCTURE_NUMBER_008"],
        "town": (row.get("TOWN") or "").title(),
        "facility": (row.get("FACILITY_CARRIED_007") or "").strip(),
        "feature": (row.get("FEATURES_DESC_006A") or "").strip(),
        "condition": (row.get("BRIDGE_CONDITION") or "").strip(),
        "district": (row.get("HIGHWAY_DISTRICT_002") or "").strip(),
        "nbi_2025": {
            "deck": _num(row.get("DECK_COND_058")),
            "superstructure": _num(row.get("SUPERSTRUCTURE_COND_059")),
            "substructure": _num(row.get("SUBSTRUCTURE_COND_060")),
            "channel": _num(row.get("CHANNEL_COND_061")),
            "culvert": _num(row.get("CULVERT_COND_062")),
        },
    }


def match_bridge(bdept, bin_, bridges):
    if not bdept:
        return None
    key = bdept.replace("-", "")
    cands = [b for b in bridges if b["STRUCTURE_NUMBER_008"].startswith(key)]
    if bin_:
        exact = [b for b in cands if b["STRUCTURE_NUMBER_008"][6:9] == bin_]
        if len(exact) == 1:
            return exact[0]
        if len(exact) > 1:
            return exact[0]
        if len(cands) == 1:
            return cands[0]
        return None
    if len(cands) == 1:
        return cands[0]
    return None
