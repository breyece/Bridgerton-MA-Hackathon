"""Copy ratings, deficiency rows, and narrative lines off the page text."""

import re

COMPONENTS = {
    "deck": "deck",
    "super": "superstructure",
    "superstructure": "superstructure",
    "sub": "substructure",
    "substructure": "substructure",
    "channel": "channel",
    "culvert": "culvert",
    "joint": "joint",
    "joints": "joint",
    "bearing": "bearing",
    "bearings": "bearing",
    "rail": "railing",
    "railing": "railing",
    "railings": "railing",
}
ITEM_COMPONENT = {
    "58": "deck", "59": "superstructure", "60": "substructure", "61": "channel", "62": "culvert",
}
COMPONENT_ITEM = {v: k for k, v in ITEM_COMPONENT.items()}
KEYWORDS = (
    ("beam", "superstructure"), ("girder", "superstructure"),
    ("abutment", "substructure"), ("pier", "substructure"), ("wingwall", "substructure"),
    ("scour", "channel"), ("channel", "channel"), ("bank", "channel"),
    ("culvert", "culvert"), ("joint", "joint"), ("bearing", "bearing"),
    ("rail", "railing"), ("deck", "deck"),
)
SKIP_LABELS = {
    "inspection date", "bin", "b.i.n", "city", "town", "city/town", "facility",
    "owner", "weather", "temp", "item", "component", "rating", "condition",
    "recommendations", "remarks", "page", "district", "structure", "team leader",
    "inspector", "consultant", "br. dept. no", "features intersected",
}
UNITS = "EA|SF|LF|SY|CY|FT|LB|TON|%"
SEV = "Critical|Major|Moderate|Minor|Severe"
URG = "Immediate|Schedule|Monitor|Routine|ASAP|Prioritize"
ROW_RE = re.compile(
    rf"^(?P<n>\d+)\s+(?P<comp>DECK|SUPER(?:STRUCTURE)?|SUB(?:STRUCTURE)?|CHANNEL|CULVERT|JOINT|BEARING|RAIL\w*)"
    rf"\s*/\s*(?P<body>.+?)\s+(?P<qty>\d+(?:\.\d+)?)\s+(?P<unit>{UNITS})\s+"
    rf"(?P<sev>{SEV})\s+(?P<urg>{URG})\b",
    re.I,
)
RATING_ITEM_RE = re.compile(
    r"\b(5[89]|6[0-2])\s+(DECK|SUPERSTRUCTURE|SUBSTRUCTURE|CHANNEL(?:\s*&\s*CHANNEL\s*PROTECTION)?|CULVERT)\s+([0-9])\b",
    re.I,
)
RATED_RE = re.compile(r"\b(Deck|Superstructure|Substructure|Channel|Culvert):\s*rated\s+([0-9])\b", re.I)
ITEM_PAREN_RE = re.compile(
    r"\b(Deck|Superstructure|Substructure|Channel|Culvert)\s*\(Item\s+(5[89]|6[0-2])\)\s*:\s*([0-9])\b",
    re.I,
)
LINE_RE = re.compile(
    r"\b(Deck|Superstructure|Substructure|Channel|Culvert)\s+([0-9])\s+(?=Deck|Superstructure|Substructure|Channel|Culvert|$)",
    re.I,
)
QTY_RE = re.compile(rf"(?:approximately\s+)?(\d+(?:\.\d+)?)\s+({UNITS})\b", re.I)
LABEL_RE = re.compile(r"^([A-Za-z][A-Za-z/ ]{1,40}):\s+(.+)$")
SECTION = {"DECK", "SUPERSTRUCTURE", "SUBSTRUCTURE", "CHANNEL", "CULVERT", "REMARKS"}


def component_of(token):
    word = (token or "").lower().split("&")[0].strip()
    word = word.replace("structure", "structure")
    if word.startswith("super"):
        return "superstructure"
    if word.startswith("sub"):
        return "substructure"
    return COMPONENTS.get(word) or COMPONENTS.get(word.rstrip("s"))


def _element(body):
    parts = (body or "").split()
    if not parts:
        return None, ""
    name = [parts[0]]
    i = 1
    while i < len(parts) and parts[i][:1].islower():
        name.append(parts[i])
        i += 1
    return " ".join(name), " ".join(parts[i:])


def _priority(sev, urg):
    bits = []
    if sev:
        bits.append(sev.title() if sev.lower() != "asap" else "ASAP")
    if urg:
        bits.append("ASAP" if urg.lower() == "asap" else urg.title())
    return " ".join(bits) or None


def _lines(text):
    out = []
    for raw in (text or "").splitlines():
        line = raw.strip()
        if not line or re.fullmatch(r"[A-Z]", line):
            continue
        if line.startswith("SIMULATED report") or line.startswith("PAGE "):
            continue
        out.append(line)
    return out


def _item(component, element, defect, qty, unit, rating_item, rating_value, priority, finding_text, page, ocr, parsed_from):
    return {
        "component": component,
        "element_name": element,
        "defect": defect or None,
        "qty": qty,
        "unit": unit,
        "rating_item": rating_item,
        "rating_value": rating_value,
        "priority": priority,
        "finding_text": re.sub(r"\s+", " ", finding_text or "").strip(),
        "page": page,
        "ocr": ocr,
        "parsed_from": parsed_from,
    }


def _page_of(pages, needle):
    for page in pages:
        if needle and needle[:40] in page["text"]:
            return page
    return pages[0] if pages else {"page": 1, "text": "", "ocr": False}


def ratings(pages):
    found = []
    seen = set()
    for page in pages:
        text = page["text"]
        hits = []
        for m in RATING_ITEM_RE.finditer(text):
            hits.append((m.group(2), m.group(1), int(m.group(3)), m.group(0)))
        for m in RATED_RE.finditer(text):
            hits.append((m.group(1), COMPONENT_ITEM.get(component_of(m.group(1))), int(m.group(2)), m.group(0)))
        for m in ITEM_PAREN_RE.finditer(text):
            hits.append((m.group(1), m.group(2), int(m.group(3)), m.group(0)))
        for m in LINE_RE.finditer(text):
            hits.append((m.group(1), COMPONENT_ITEM.get(component_of(m.group(1))), int(m.group(2)), m.group(0)))
        for name, item, value, raw in hits:
            comp = component_of(name)
            if not comp or comp in seen:
                continue
            seen.add(comp)
            found.append(_item(
                comp, None, None, None, None, item, value, None,
                raw.strip(), page["page"], page["ocr"], "ratings",
            ))
    return found


def table_rows(pages):
    rows = []
    capturing = False
    buf = ""
    buf_page = None
    buf_ocr = False

    def flush():
        nonlocal buf, buf_page, buf_ocr
        text = re.sub(r"\s+", " ", buf).strip()
        buf = ""
        if not text:
            return
        m = ROW_RE.match(text)
        if not m:
            return
        comp = component_of(m.group("comp"))
        element, _rest = _element(m.group("body"))
        defect = m.group("body")
        if element and defect.lower().startswith(element.lower()):
            defect = defect[len(element):].strip(" -")
        qty = float(m.group("qty"))
        unit = m.group("unit").upper()
        sev, urg = m.group("sev"), m.group("urg")
        finding = text
        rows.append(_item(
            comp, element, defect or None, qty, unit, None, None,
            _priority(sev, urg), finding, buf_page, buf_ocr, "table",
        ))

    for page in pages:
        if "RECOMMENDATIONS" in page["text"].upper() and capturing:
            # still read lines before the cutoff on this page
            pass
        for line in _lines(page["text"]):
            upper = line.upper()
            if "DEFICIENCY SUMMARY" in upper:
                capturing = True
                continue
            if not capturing:
                continue
            if upper.startswith("SEVERITY:") or upper.startswith("REMARKS") or upper.startswith("RECOMMENDATIONS"):
                flush()
                capturing = False
                continue
            if upper.startswith("# ") or ("COMPONENT" in upper and "URGENCY" in upper):
                continue
            if re.match(r"^\d+\s+[A-Z]", line):
                flush()
                buf = line
                buf_page = page["page"]
                buf_ocr = page["ocr"]
            elif buf:
                buf += " " + line.lstrip("-").strip()
                buf_ocr = buf_ocr or page["ocr"]
    flush()
    return rows


def _join_labels(lines):
    joined = []
    hold = ""
    for line in lines:
        if hold:
            line = hold + " " + line
            hold = ""
        if re.search(r"(?:^|\s)[A-Za-z][A-Za-z/]{1,40}:$", line):
            hold = line
            continue
        joined.append(line)
    if hold:
        joined.append(hold)
    return joined


_NARR_LABELS = (
    "Beams/girders", "Wearing surface", "Abutments", "Wingwalls", "Wingwall", "Piers",
    "Scour", "Channel", "Culvert", "Joints", "Joint", "Bearings", "Bearing", "Railing", "Deck",
)
_NARR_RE = re.compile(
    "(" + "|".join(_NARR_LABELS) + r"):\s*(.+?)(?=(?:" + "|".join(_NARR_LABELS) + r"):|RECOMMENDATIONS|$)",
    re.S,
)


def narratives(pages):
    items = []
    capturing = False
    chunk = []
    chunk_page = None
    chunk_ocr = False

    def flush():
        nonlocal chunk, chunk_page, chunk_ocr
        blob = re.sub(r"\s+", " ", " ".join(chunk)).strip()
        chunk = []
        if not blob:
            return
        for m in _NARR_RE.finditer(blob):
            label, body = m.group(1).strip(), m.group(2).strip(" .")
            if not body or label.lower() in SKIP_LABELS or label.upper() in SECTION:
                continue
            comp = None
            for key, name in KEYWORDS:
                if key in label.lower():
                    comp = name
                    break
            if not comp:
                continue
            qm = QTY_RE.search(body)
            rm = re.search(r"rated\s+([0-9])\b", body, re.I)
            sm = re.search(rf"\b({SEV})\b", body, re.I)
            um = re.search(rf"\b({URG})\b", body, re.I)
            pri = _priority(sm.group(1) if sm else None, um.group(1) if um else None) if (sm or um) else None
            finding = label + ": " + body
            items.append(_item(
                comp, label, body, float(qm.group(1)) if qm else None,
                qm.group(2).upper() if qm else None,
                COMPONENT_ITEM.get(comp) if rm else None,
                int(rm.group(1)) if rm else None,
                pri, finding, chunk_page, chunk_ocr, "narrative",
            ))

    for page in pages:
        for line in _join_labels(_lines(page["text"])):
            upper = line.upper()
            if upper.startswith("REMARKS"):
                capturing = True
                line = line.split(":", 1)[1].strip() if ":" in line[0:8] else line[len("REMARKS"):].strip()
                chunk_page = page["page"]
                chunk_ocr = page["ocr"]
                if not line:
                    continue
            if not capturing:
                continue
            if upper.startswith("RECOMMENDATIONS") or upper.startswith("PHOTO"):
                flush()
                capturing = False
                continue
            if chunk_page is None:
                chunk_page = page["page"]
                chunk_ocr = page["ocr"]
            chunk.append(line)
            chunk_ocr = chunk_ocr or page["ocr"]
    flush()
    return items


def parse_items(pages):
    rows = table_rows(pages)
    notes = narratives(pages)
    told = {(n["component"], n["rating_value"]) for n in notes if n["rating_value"] is not None}
    rates = []
    for item in ratings(pages):
        if (item["component"], item["rating_value"]) in told:
            continue
        if any(r["component"] == item["component"] and r["parsed_from"] != "ratings" for r in rows + notes):
            # A rating-only row is dropped when a narrative already states that rating.
            if any(n["component"] == item["component"] and n["rating_value"] == item["rating_value"] for n in notes):
                continue
        rates.append(item)
    # Drop a rating when any narrative for that component states the same number.
    kept_rates = []
    for item in rates:
        if any(n["component"] == item["component"] and n["rating_value"] == item["rating_value"] for n in notes):
            continue
        kept_rates.append(item)
    return rows + notes + kept_rates
