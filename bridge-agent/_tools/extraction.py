"""Local, evidence-preserving adapters for the supplied inspection PDFs.

The structured adapter reads table coordinates, not whitespace damaged by the
diagonal synthetic watermark. Public narratives retain unknown classifications.
"""
from __future__ import annotations

import re
import shutil
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path


class ReviewError(ValueError):
    """An input or stage cannot safely proceed."""


def normalize(text):
    return " ".join(text.split())


def compact(text):
    return re.sub(r"[^A-Z0-9]", "", text.upper())


def pdf_text(path):
    if not shutil.which("pdftotext"):
        raise ReviewError("pdftotext is required; install Poppler (brew install poppler).")
    try:
        result = subprocess.run(
            ["pdftotext", "-layout", str(path), "-"],
            check=True, capture_output=True, text=True, timeout=60,
        )
    except (subprocess.SubprocessError, OSError) as exc:
        raise ReviewError(f"Cannot extract PDF {path.name}: {exc}") from exc
    pages = result.stdout.split("\f")
    if pages and not pages[-1].strip():
        pages.pop()
    if not pages or len(normalize(pages[0])) < 80:
        raise ReviewError("No usable text layer. OCR the scanned PDF before starting a review; no findings were inferred.")
    return pages


def bbox_words(path):
    result = subprocess.run(
        ["pdftotext", "-bbox-layout", "-f", "1", "-l", "1", str(path), "-"],
        check=True, capture_output=True, text=True, timeout=60,
    )
    root = ET.fromstring(result.stdout)
    words = []
    for word in root.iter():
        if word.tag.split("}")[-1] == "word":
            box = {k: float(word.attrib[k]) for k in ("xMin", "yMin", "xMax", "yMax")}
            # Rotated watermark letters have a much taller bounding box.
            if box["yMax"] - box["yMin"] < 20:
                words.append({**box, "text": word.text or ""})
    return words


def crop(words, x0, x1, y0, y1):
    chosen = [w for w in words if x0 <= w["xMin"] < x1 and y0 <= w["yMin"] < y1]
    return normalize(" ".join(w["text"] for w in sorted(chosen, key=lambda w: (round(w["yMin"], 1), w["xMin"]))))


def identify(pages, inventory):
    header = compact(pages[0])
    matches = [r for r in inventory if compact(r["STRUCTURE_NUMBER_008"]) in header]
    if len(matches) != 1:
        raise ReviewError(f"Expected one inventory bridge in the report header; found {len(matches)}. Resolve the identity before continuing.")
    return matches[0]


def inspection_date(pages):
    match = re.search(r"\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+(\d{1,2}),?\s+(20\d{2})\b", pages[0], re.I)
    if not match:
        raise ReviewError("Inspection date could not be identified in the first-page header.")
    from datetime import datetime
    try:
        return datetime.strptime(" ".join(match.groups()), "%b %d %Y").date().isoformat()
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


DEFECT = re.compile(r"crack|spall|corro[sd]|section loss|scour|erosion|undercut|rust|broken|leak|debris|repaired|missing|no rail|moved by hand|honeycomb|scale|scaling", re.I)


def narrative_findings(pages):
    """Extract verbatim remarks paragraphs; do not assign engineering severity."""
    findings = []
    component = "Unclassified"
    for number, page in enumerate(pages, 1):
        lines = page.splitlines()
        start = next((i for i, line in enumerate(lines) if line.strip() == "REMARKS"), None)
        if start is None:
            continue
        blocks = re.split(r"\n\s*\n", "\n".join(lines[start + 1:]))
        for block in blocks:
            text = normalize(block)
            if not text or text.startswith(("REM.", "Sketch / Photo", "Sketch ", "Photo ")):
                continue
            # Stop before photo/diagram indexes, which repeat findings without context.
            if "Sketch / Photo Log" in text:
                break
            heading = re.match(r"((?:ITEM|Item)\s+\d+[\w.]*\s*-\s*[^\n]+)", block.strip())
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
            findings.append({
                "id": f"F{len(findings) + 1:03d}", "component": component,
                "description": text, "quantity": None, "severity": "Unclassified",
                "urgency": "Unclassified", "classification": "requires-engineer",
                "evidence": {"page": number, "quote": text},
            })
    if not findings:
        raise ReviewError("No supported remarks findings extracted. A new report adapter or reviewed extraction is required.")
    return findings


def extract(path, inventory):
    pages = pdf_text(path)
    bridge = identify(pages, inventory)
    # Content labels survive copies/renames and take precedence over directory names.
    synthetic = "SIMULATED" in pages[0] or "SYNTHETIC" in pages[0] or "SIMULATED" in path.parent.name
    if synthetic:
        findings = structured_findings(path)
        method = "structured-table-bbox-v1"
    else:
        findings = narrative_findings(pages)
        method = "public-remarks-candidates-v1"
    return {"structure_number": bridge["STRUCTURE_NUMBER_008"],
            "inspection_date": inspection_date(pages),
            "provenance": "SIMULATED" if synthetic else "PUBLIC",
            "method": method, "findings": findings}, pages


def verify_evidence(record, path):
    pages = pdf_text(path)
    words = bbox_words(path) if record["method"] == "structured-table-bbox-v1" else None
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
