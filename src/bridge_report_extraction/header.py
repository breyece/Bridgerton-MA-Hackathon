"""Header fields copied from the page text or the file name."""

import re
from pathlib import Path

BDEPT_RE = re.compile(r"\b([A-Z]-\d{2}-\d{3})\b")
BIN_RE = re.compile(r"\b([A-Z0-9]{3})\b")
MDY_RE = re.compile(r"\b(\d{2}/\d{2}/\d{4})\b")
MON_RE = re.compile(r"\b([A-Z]{3})\s+(\d{1,2}),\s+(\d{4})\b")
NAME_RE = re.compile(
    r"([A-Z]-\d{2}-\d{3})_([A-Z0-9]{3})_",
    re.I,
)
MONTHS = {
    "JAN": "01", "FEB": "02", "MAR": "03", "APR": "04", "MAY": "05", "JUN": "06",
    "JUL": "07", "AUG": "08", "SEP": "09", "OCT": "10", "NOV": "11", "DEC": "12",
}


def _date(text):
    m = MDY_RE.search(text or "")
    if m:
        return m.group(1)
    m = MON_RE.search(text or "")
    if not m:
        return None
    mon = MONTHS.get(m.group(1).upper())
    if not mon:
        return None
    return mon + "/" + m.group(2).zfill(2) + "/" + m.group(3)


def _type(text, name):
    blob = ((text or "") + " " + name).upper()
    if "POST-FLOOD" in blob or "POST FLOOD" in blob:
        return "post-flood"
    if "SPECIAL" in blob:
        return "special"
    if "ROUTINE" in blob:
        return "routine"
    return None


def _source(text, path):
    blob = ((text or "") + " " + str(path)).upper()
    if "SIMULATED" in blob or "SYNTHETIC" in blob:
        return "SIMULATED"
    if "PUBLIC" in str(path).upper():
        return "PUBLIC"
    return None


def parse_header(pages, path):
    path = Path(path)
    text = "\n".join(p["text"] for p in pages[:2])
    bdept = None
    bin_ = None
    m = BDEPT_RE.search(text)
    if m:
        bdept = m.group(1)
        window = text[m.end():m.end() + 40]
        bm = BIN_RE.search(window)
        if bm:
            bin_ = bm.group(1)
    if not bdept:
        nm = NAME_RE.search(path.name)
        if nm:
            bdept, bin_ = nm.group(1).upper(), nm.group(2).upper()
    return {
        "file": path.name,
        "type": _type(text, path.name),
        "inspection_date": _date(text) or _date(path.name.replace("-", "/")),
        "source_label": _source(text, path),
        "pages": len(pages),
        "ocr_pages": [p["page"] for p in pages if p["ocr"]],
        "bdept": bdept,
        "bin": bin_,
    }
