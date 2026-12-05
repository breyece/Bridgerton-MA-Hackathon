"""Local, evidence-preserving adapters for the supplied inspection PDFs.

The structured adapter reads table coordinates, not whitespace damaged by the
diagonal synthetic watermark. Public classifications retain their own evidence.
"""
from __future__ import annotations

import re
import subprocess
import xml.etree.ElementTree as ET
from functools import lru_cache

from pdf_source import ReviewError, read_pdf, sha256


def normalize(text):
    return " ".join(text.split())


def compact(text):
    return re.sub(r"[^A-Z0-9]", "", text.upper())


def pdf_text(path):
    return read_pdf(path)[1]


def bbox_pages(path, last_page=2):
    text_path = read_pdf(path)[0]
    return _bbox_pages(str(text_path), sha256(text_path), last_page)


@lru_cache(maxsize=64)
def _bbox_pages(text_path, source_hash, last_page):
    result = subprocess.run(
        ["pdftotext", "-bbox-layout", "-f", "1", "-l", str(last_page), str(text_path), "-"],
        check=True, capture_output=True, text=True, timeout=60,
    )
    root = ET.fromstring(result.stdout)
    pages = []
    for page in root.iter():
        if page.tag.split("}")[-1] != "page":
            continue
        words = []
        for word in page.iter():
            if word.tag.split("}")[-1] == "word":
                box = {k: float(word.attrib[k]) for k in ("xMin", "yMin", "xMax", "yMax")}
                # Rotated watermark letters have a much taller bounding box.
                if 0 < box["yMax"] - box["yMin"] < 20:
                    words.append({**box, "text": word.text or ""})
        pages.append(words)
    return pages


def bbox_words(path):
    return bbox_pages(path, 1)[0]


def crop(words, x0, x1, y0, y1):
    chosen = [w for w in words if x0 <= w["xMin"] < x1 and y0 <= w["yMin"] < y1]
    return normalize(" ".join(w["text"] for w in sorted(chosen, key=lambda w: (round(w["yMin"], 1), w["xMin"]))))


def identify(pages, inventory):
    header = compact(pages[0])
    matches = [r for r in inventory if compact(r["STRUCTURE_NUMBER_008"]) in header]
    if len(matches) != 1:
        raise ReviewError(f"Expected one inventory bridge in the report header; found {len(matches)}. Resolve the identity before continuing.")
    return matches[0]


def inspection_date(pages, path=None):
    # The special-member form prints both the previous routine date and the
    # actual inspection date. Prefer the explicitly labeled INSPECTION DATE
    # cell, and never fall back to a date in the synthetic footer.
    header = "\n".join(pages[0].splitlines()[:18])
    if path:
        words = bbox_words(path)
        labels = [(word, date) for word in words if word["text"] == "INSPECTION" and word["yMin"] < 150
                  for date in words if date["text"] == "DATE" and abs(date["yMin"] - word["yMin"]) < 3
                  and 0 < date["xMin"] - word["xMax"] < 15]
        if len(labels) == 1:
            word, date = labels[0]
            right = min([w["xMin"] for w in words if w["xMin"] > date["xMax"] + 5
                         and abs(w["yMin"] - word["yMin"]) < 3], default=date["xMax"] + 40)
            header = crop(words, word["xMin"] - 4, right, date["yMax"] + 1, date["yMax"] + 30)
    matches = re.findall(r"\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s*(\d{1,2})[,\.]?\s*(20\d{2})\b", header, re.I)
    if len(matches) != 1:
        raise ReviewError("A unique inspection date could not be read from the first-page inspection-date field; reviewed extraction is required.")
    from datetime import datetime
    try:
        return datetime.strptime(" ".join(matches[0]), "%b %d %Y").date().isoformat()
    except ValueError as exc:
        raise ReviewError("Invalid inspection date in report header.") from exc


def structured_findings(path):
    words = bbox_words(path)
    title = next((w for w in words if w["text"] == "DEFICIENCY"), None)
    if title is None:
        raise ReviewError("Structured report has no deficiency table; extraction stopped.")
    headers = {}
    for label in ("#", "COMPONENT", "DESCRIPTION", "QTY", "SEVERITY", "URGENCY"):
        candidates = [w for w in words if w["text"] == label and title["yMin"] < w["yMin"] < title["yMin"] + 40]
        if len(candidates) != 1:
            raise ReviewError(f"Cannot locate unique {label} table header.")
        headers[label] = candidates[0]
    top = headers["#"]["yMin"] + 8
    bottom = min(w["yMin"] for w in words if w["text"].startswith("Severity:") and w["yMin"] > top)
    anchors = sorted([w for w in words if w["text"].isdigit() and abs(w["xMin"] - headers["#"]["xMin"]) < 2 and top < w["yMin"] < bottom], key=lambda w: w["yMin"])
    if not anchors:
        description = crop(words, headers["DESCRIPTION"]["xMin"] - 1, headers["QTY"]["xMin"] - 1, top, bottom)
        if description == "No deficiencies requiring action were noted.":
            return []
    if not anchors or [int(w["text"]) for w in anchors] != list(range(1, len(anchors) + 1)):
        raise ReviewError("Deficiency row numbering is empty or incomplete.")
    findings = []
    columns = [headers[k]["xMin"] - 1 for k in ("COMPONENT", "DESCRIPTION", "QTY", "SEVERITY", "URGENCY")] + [10000]
    for i, anchor in enumerate(anchors):
        y0 = anchor["yMin"] - 0.5
        y1 = anchors[i + 1]["yMin"] - 0.5 if i + 1 < len(anchors) else bottom - 0.5
        cells = [crop(words, columns[j], columns[j + 1], y0, y1) for j in range(5)]
        component, description, quantity, severity, urgency = cells
        if not component or not description or severity not in {"Minor", "Moderate", "Severe", "Critical"} or urgency not in {"Immediate", "ASAP", "Prioritize", "Schedule"}:
            raise ReviewError(f"Incomplete or unrecognized deficiency row {i + 1}: {cells}")
        findings.append({
            "id": f"F{i + 1:03d}", "component": component, "description": description,
            "quantity": quantity, "severity": severity, "urgency": urgency,
            "classification": "report-stated", "evidence": {"page": 1, "quote": description,
                "bbox": [columns[1], y0, columns[2], y1]},
        })
    return findings


def structured_ocr_findings(path):
    """The supplied scanned table: anchor columns, never guess unreadable cells.

    OCR may join header words or split 'SEVERITY' into separate glyphs. Row
    boundaries come from recognized severity cells and are cross-checked against
    the printed row numbers so an unreadable row cannot silently disappear.
    """
    words = bbox_words(path)
    title = next((w for w in words if compact(w["text"]).startswith("DEFICIENCY")), None)
    if title is None:
        raise ReviewError("OCR could not locate the deficiency table; reviewed extraction is required.")
    headers = {}
    for name in ("COMPONENT", "DESCRIPTION", "QTY"):
        matches = [w for w in words if compact(w["text"]).startswith(name)
                   and title["yMin"] < w["yMin"] < title["yMin"] + 40]
        if len(matches) != 1:
            raise ReviewError(f"OCR cannot locate a unique {name} column.")
        headers[name] = matches[0]
    scale = (headers["QTY"]["xMin"] - headers["DESCRIPTION"]["xMin"]) / 250
    quantity_x = headers["QTY"]["xMin"] - 2 * scale
    severity_x = quantity_x + 50 * scale
    urgency_x = severity_x + 50 * scale
    severity_header = [w for w in words if severity_x <= w["xMin"] < urgency_x
                       and abs(w["yMin"] - headers["QTY"]["yMin"]) < 5]
    if compact("".join(w["text"] for w in sorted(severity_header, key=lambda w: w["xMin"]))) != "SEVERITY":
        raise ReviewError("OCR cannot verify the severity column header.")
    header_y = min(w["yMin"] for w in severity_header)
    top = max(w["yMax"] for w in severity_header) + 1
    bottom_candidates = [w["yMin"] for w in words if compact(w["text"]).startswith("SEVERITY")
                         and w["xMin"] < headers["DESCRIPTION"]["xMin"] and w["yMin"] > top]
    # The legend can itself be split into letters by OCR; the first word on
    # the legend line still sits below all enumerated rows in the left margin.
    if not bottom_candidates:
        bottom_candidates = [w["yMin"] for w in words if w["xMin"] < headers["COMPONENT"]["xMin"] - 5
                             and w["yMin"] > top and w["text"].startswith("S") and not w["text"].isdigit()]
    bottom = min(bottom_candidates, default=650)
    severity_words = sorted([w for w in words if severity_x <= w["xMin"] < urgency_x
                             and top < w["yMin"] < bottom], key=lambda w: w["yMin"])
    lines = []
    for word in severity_words:
        if lines and abs(lines[-1][0] - word["yMin"]) < 3:
            lines[-1][1].append(word)
        else:
            lines.append([word["yMin"], [word]])
    labels = {s.upper(): s for s in ("Minor", "Moderate", "Severe", "Critical")}
    rows = []
    for y, line in lines:
        text = compact("".join(w["text"] for w in sorted(line, key=lambda w: w["xMin"])))
        if text not in labels:
            raise ReviewError("OCR could not read a severity cell; reviewed extraction is required.")
        rows.append((y, labels[text]))
    printed_numbers = [w for w in words if w["text"].isdigit()
                       and w["xMin"] < headers["COMPONENT"]["xMin"] - 5 and top < w["yMin"] < bottom]
    if not rows:
        raise ReviewError("OCR row count does not agree with the printed deficiency numbers.")
    component_shift = headers["COMPONENT"]["yMin"] - header_y
    for word in printed_numbers:
        nearest = min(range(len(rows)), key=lambda i: abs(rows[i][0] + component_shift - word["yMin"]))
        if int(word["text"]) != nearest + 1:
            raise ReviewError("OCR row order does not agree with the printed deficiency numbers.")
    columns = [headers["COMPONENT"]["xMin"] - 2 * scale, headers["DESCRIPTION"]["xMin"] - 2 * scale,
               quantity_x, severity_x, urgency_x, urgency_x + 100 * scale]
    findings = []
    for index, (y, severity) in enumerate(rows):
        shifts = [component_shift, headers["DESCRIPTION"]["yMin"] - header_y,
                  headers["QTY"]["yMin"] - header_y, 0, 0]
        cells, regions = [], []
        for j, shift in enumerate(shifts):
            y0 = y + shift - 6 * scale
            y1 = rows[index + 1][0] + shift - 6 * scale if index + 1 < len(rows) else bottom - 2
            regions.append([columns[j], y0, columns[j + 1], y1])
            cells.append(crop(words, columns[j], columns[j + 1], y0, y1))
        component, description, quantity, _, urgency_text = cells
        urgency = {s.upper(): s for s in ("Immediate", "ASAP", "Prioritize", "Schedule")}.get(compact(urgency_text))
        if not re.match(r"(?:DECK|SUPER|SUB|CHANNEL)/?", compact(component)) or not description or not quantity or urgency is None:
            raise ReviewError(f"OCR left incomplete cells in row {index + 1}: {cells}; reviewed extraction is required.")
        findings.append({"id": f"F{index + 1:03d}", "component": component, "description": description,
                         "quantity": quantity, "severity": severity, "urgency": urgency,
                         "classification": "report-stated", "evidence": {"page": 1, "quote": description,
                         "bbox": regions[1], "text_method": "ocr"}})
    return findings


DEFECT = re.compile(r"crack|spall|corro[sd]|section loss|scour|erosion|undercut|undermin|rust|broken|leak|debris|repaired|missing|no rail|moved by hand|honeycomb|scale|scaling", re.I)

# These are the report legend's categories, not estimates from defect wording.
DEF_CODE = re.compile(r"(?<![\w-])(C\s*[-/]\s*[SH]|[MS])\s*[-/]\s*([IAP])(?![\w-])", re.I)
SEVERITIES = {"M": "Minor", "S": "Severe", "C-S": "Critical", "C-H": "Critical"}
URGENCIES = {"I": "Immediate", "A": "ASAP", "P": "Prioritize"}


def codes(text):
    return {re.sub(r"\s", "", match[0]).upper().replace("/", "-") + "-" + match[1].upper()
            for match in DEF_CODE.findall(text)}


def component_key(component):
    match = re.match(r"ITEM\s+(\d+(?:\.[\da-z]+)*[a-z]?)\b", component, re.I)
    return match[1].lower() if match else None


def code_evidence(words, page, item, bounds, source):
    x0, y0, x1, y1 = bounds
    quote = crop(words, x0, x1, y0, y1)
    return [{"item": item, "code": code, "source": source, "page": page,
             "quote": quote, "bbox": bounds} for code in sorted(codes(quote))]


def public_classifications(path):
    """Read explicit DEF cells in MassDOT routine and special-member tables.

    Column and row anchors keep neighboring components and the printed legend
    out of the match. A blank DEF cell never becomes a guessed classification.
    """
    result = {}
    for page_number, words in enumerate(bbox_pages(path), 1):
        headers = []
        for word in words:
            if word["text"] != "ITEM":
                continue
            number = next((w for w in words if w["text"] in {"58", "59", "60", "61"}
                           and abs(w["yMin"] - word["yMin"]) < 2
                           and 0 < w["xMin"] - word["xMax"] < 20), None)
            if number is None:
                continue
            defs = [w for w in words if w["text"] == "DEF" and w["xMin"] > word["xMin"]
                    and 5 < w["yMin"] - word["yMin"] < 60]
            if defs:
                headers.append((word, number["text"], min(defs, key=lambda w: w["xMin"])))
        for header, section, def_cell in headers:
            # All three columns are independently anchored, including tables
            # with a different page scale or slightly shifted label positions.
            left = header["xMin"] - 30
            right = def_cell["xMax"] + 6
            top = def_cell["yMin"] + 5
            stops = [w["yMin"] for w in words if left <= w["xMin"] < right and w["yMin"] > top
                     and w["text"] in {"APPROACHES", "COLLISION", "COLLISION:", "UNDERMINING", "STREAM", "Year"}]
            bottom = min(stops, default=450 if section == "61" else 740)
            anchors = sorted([w for w in words if left <= w["xMin"] < left + 48
                              and top < w["yMin"] < bottom
                              and re.fullmatch(r"(?:\d+|[a-z])\.", w["text"])], key=lambda w: w["yMin"])
            parent = None
            for anchor in anchors:
                token = anchor["text"].rstrip(".")
                if token.isdigit():
                    parent = f"{section}.{token}"
                    item = parent
                elif parent:
                    item = parent + "." + token
                else:
                    continue
                # DEF fields occasionally sit two points below the row label.
                bounds = [left, anchor["yMin"] - 3, right, anchor["yMin"] + 5]
                entries = code_evidence(words, page_number, item, bounds, "component-table")
                if entries:
                    result.setdefault(item, []).extend(entries)
        # Special-member reports have an explicit Item number in the MEMBER
        # column, with the deficiency at the right end of that same table row.
        if any(w["text"] == "MEMBER(S):" for w in words):
            for word in words:
                if word["text"].lower() != "item" or word["xMin"] > 180:
                    continue
                neighbors = [w for w in words if 0 <= w["xMin"] - word["xMax"] < 12
                             and abs(w["yMin"] - word["yMin"]) < 2
                             and re.fullmatch(r"\d+(?:\.[\da-z]+)+", w["text"], re.I)]
                for number in neighbors:
                    bounds = [word["xMin"] - 1, word["yMin"] - 2, 590, word["yMin"] + 25]
                    entries = code_evidence(words, page_number, number["text"].lower(), bounds, "member-table")
                    if entries:
                        result.setdefault(number["text"].lower(), []).extend(entries)
    return result


def classify_public(finding, classifications):
    key = component_key(finding["component"])
    sources = list(classifications.get(key, []))
    # DEF=S/A and DEF S-A occur in narrative remarks as well as table cells.
    for match in re.finditer(r"\bDEF(?:ICIENCY)?\s*[=:]?\s*(C\s*[-/]\s*[SH]|[MS])\s*[-/]\s*([IAP])\b", finding["description"], re.I):
        for code in codes(match[0]):
            sources.append({"item": key, "code": code, "source": "explicit-remark", **finding["evidence"]})
    unique = {s["code"] for s in sources}
    if len(unique) == 1:
        code = next(iter(unique))
        severity, urgency = code.rsplit("-", 1)
        finding.update(severity=SEVERITIES[severity], urgency=URGENCIES[urgency], classification="report-stated",
                       classification_evidence=sources)
    elif sources:
        finding.update(classification_evidence=sources,
                       classification_note="Conflicting explicit deficiency codes; engineer classification required.")


def narrative_findings(pages, classifications=None):
    """Extract remarks and attach only explicit, component-matched codes."""
    findings = []
    component = "Unclassified"
    for number, page in enumerate(pages, 1):
        lines = page.splitlines()
        start = next((i for i, line in enumerate(lines) if line.strip() == "REMARKS"), None)
        if start is None:
            continue
        remarks = "\n".join(lines[start + 1:])
        remarks = re.split(r"Sketch\s*/\s*Photo Log", remarks, maxsplit=1, flags=re.I)[0]
        # A paragraph may contain both a section and a more specific item
        # heading. Split headings first so pedestals do not become 'Abutments'.
        remarks = re.sub(r"(?m)^(\s*(?:ITEM|Item)\s+\d+[\w.]*\s*[-–])", r"\n\n\1", remarks)
        blocks = re.split(r"\n\s*\n", remarks)
        for block in blocks:
            text = normalize(block)
            if not text or text.startswith(("REM.", "Sketch / Photo", "Sketch ", "Photo ")):
                continue
            # Stop before photo/diagram indexes, which repeat findings without context.
            if "Sketch / Photo Log" in text:
                break
            heading = re.match(r"((?:ITEM|Item)\s+\d+[\w.]*\s*[-–]\s*[^\n]+)", block.strip())
            if heading:
                component = normalize(heading.group(1))
                rest = normalize(block.strip()[heading.end():])
                if not rest:
                    continue
                text = rest
            if component == "Unclassified" or not DEFECT.search(text):
                continue
            if text.startswith(("See Item", "See the following")):
                continue
            finding = {
                "id": f"F{len(findings) + 1:03d}", "component": component,
                "description": text, "quantity": None, "severity": "Unclassified",
                "urgency": "Unclassified", "classification": "requires-engineer",
                "evidence": {"page": number, "quote": text},
            }
            classify_public(finding, classifications or {})
            findings.append(finding)
    if not findings:
        raise ReviewError("No supported remarks findings extracted. A new report adapter or reviewed extraction is required.")
    return findings


def extract(path, inventory):
    pages = pdf_text(path)
    bridge = identify(pages, inventory)
    # Content labels survive copies/renames and take precedence over directory names.
    synthetic = "SIMULATED" in pages[0] or "SYNTHETIC" in pages[0] or "SIMULATED" in path.parent.name
    if synthetic:
        ocr = read_pdf(path)[2]["method"] != "native-text"
        findings = structured_ocr_findings(path) if ocr else structured_findings(path)
        method = "structured-table-ocr-v1" if ocr else "structured-table-bbox-v1"
    else:
        findings = narrative_findings(pages, public_classifications(path))
        method = "public-massdot-codes-v2"
    return {"structure_number": bridge["STRUCTURE_NUMBER_008"],
            "inspection_date": inspection_date(pages, path),
            "provenance": "SIMULATED" if synthetic else "PUBLIC",
            "method": method, "text_extraction": dict(read_pdf(path)[2]), "findings": findings}, pages


def verify_evidence(record, path):
    pages = pdf_text(path)
    if record.get("text_extraction", {"method": "native-text"}) != read_pdf(path)[2]:
        raise ReviewError("PDF text extraction differs from the saved source evidence.")
    words = bbox_words(path) if record["method"].startswith("structured-table-") else None
    for finding in record["findings"]:
        evidence = finding["evidence"]
        page = evidence["page"]
        if not isinstance(page, int) or not 1 <= page <= len(pages):
            raise ReviewError(f"Invalid source page for {finding['id']}.")
        if words is not None:
            x0, y0, x1, y1 = evidence["bbox"]
            text = crop(words, x0, x1, y0, y1)
            valid = page == 1 and normalize(evidence["quote"]) == text
        else:
            valid = normalize(evidence["quote"]) in normalize(pages[page - 1])
        if not valid or normalize(finding["description"]) != normalize(evidence["quote"]):
            raise ReviewError(f"Unverifiable source quote for {finding['id']}.")
    if record["provenance"] == "PUBLIC":
        # Reproduce item matching and code selection as well as the quotes:
        # a real S-A cell copied from another component is still invalid.
        expected = narrative_findings(pages, public_classifications(path))
        if record["findings"] != expected:
            raise ReviewError("Public findings or classification evidence differ from the source extraction.")
    elif record["method"] == "structured-table-ocr-v1" and record["findings"] != structured_ocr_findings(path):
        raise ReviewError("OCR findings differ from the source extraction.")
