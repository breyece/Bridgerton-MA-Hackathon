"""One report in, one result out. A bad report returns a status, it does not raise."""

from datetime import datetime, timezone

from .header import parse_header
from .match import bridge_view, load_bridges, match_bridge
from .merge import confidence, finding_id, merge_items
from .pdf_text import read_pages
from .rule_parser import parse_items

__all__ = ["load_bridges", "extract_report"]


def _now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _empty(status, header, notes, bridge=None):
    report = {k: header.get(k) for k in ("file", "type", "inspection_date", "source_label", "pages", "ocr_pages")}
    return {
        "status": status,
        "report": report,
        "structure_number": None if not bridge else bridge["STRUCTURE_NUMBER_008"],
        "bdept": header.get("bdept"),
        "bin": header.get("bin"),
        "bridge": bridge_view(bridge),
        "findings": [],
        "notes": notes,
        "processed_at": _now(),
    }


def _to_finding(file_name, header, item, page_text):
    report = {
        "file": file_name,
        "type": header.get("type"),
        "inspection_date": header.get("inspection_date"),
        "source_label": header.get("source_label"),
        "page": item["page"],
    }
    quote = item.get("finding_text") or ""
    return {
        "finding_id": finding_id(file_name, item),
        "structure_number": None,
        "bdept": header.get("bdept"),
        "bin": header.get("bin"),
        "report": report,
        "component": item["component"] or "other",
        "element": {
            "name": item.get("element_name"),
            "element_no": None,
            "cs3_qty": item.get("qty"),
            "cs4_qty": None,
            "unit": item.get("unit"),
        },
        "rating": {"item": item.get("rating_item"), "value": item.get("rating_value")},
        "defect": item.get("defect"),
        "priority": item.get("priority"),
        "recommendation": None,
        "finding_text": quote,
        "extraction_confidence": confidence(quote, page_text, item.get("rating_value"), item.get("ocr")),
        "extraction_method": "rules",
        "parsed_from": item["parsed_from"],
        "also_on_pages": item.get("also_on_pages") or [],
    }


def extract_report(path, bridges):
    try:
        pages = read_pages(path)
    except Exception as exc:
        header = {"file": str(path).split("/")[-1], "type": None, "inspection_date": None,
                  "source_label": None, "pages": 0, "ocr_pages": [], "bdept": None, "bin": None}
        return _empty("no_findings", header, ["The file could not be read. " + str(exc)])
    if not pages:
        header = parse_header([{"page": 1, "text": "", "ocr": False}], path)
        return _empty("no_findings", header, ["No pages were read."])
    header = parse_header(pages, path)
    bridge = match_bridge(header.get("bdept"), header.get("bin"), bridges or [])
    if not bridge:
        who = header.get("bdept") or "an unreadable header"
        bin_ = header.get("bin") or "none"
        return _empty("no_match", header, ["No bridge matches " + str(who) + " / BIN " + str(bin_) + "."])
    try:
        items = merge_items(parse_items(pages))
    except Exception as exc:
        return _empty("no_findings", header, ["Nothing parsed. " + str(exc)], bridge)
    notes = []
    if header.get("ocr_pages"):
        notes.append("Pages " + ", ".join(str(n) for n in header["ocr_pages"]) + " were read with OCR.")
    if not items:
        if header.get("ocr_pages") and not any(p["text"].strip() for p in pages):
            notes.append("Scan without readable text. Tesseract did not return findings.")
        else:
            notes.append("The bridge matched, and no findings were parsed from this layout.")
        return _empty("no_findings", header, notes, bridge)
    by_page = {p["page"]: p["text"] for p in pages}
    findings = []
    for item in items:
        finding = _to_finding(header["file"], header, item, by_page.get(item["page"], ""))
        finding["structure_number"] = bridge["STRUCTURE_NUMBER_008"]
        findings.append(finding)
    result = _empty("ok", header, notes, bridge)
    result["findings"] = findings
    return result
