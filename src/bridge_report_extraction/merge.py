"""Merge a defect the report describes twice."""

import hashlib
import re


def _words(text):
    return {w for w in re.findall(r"[A-Za-z0-9]+", (text or "").lower()) if len(w) > 2}


def _overlap(a, b):
    wa, wb = _words(a), _words(b)
    if not wa or not wb:
        return 0
    return len(wa & wb) / len(wa | wb)


def _blank(value):
    return value is None or value == ""


def _fill(dst, src, key):
    if _blank(dst.get(key)) and not _blank(src.get(key)):
        dst[key] = src[key]


def merge_items(items):
    kept = []
    for item in items:
        quote = item.get("defect") or item.get("finding_text") or ""
        match = None
        for prev in kept:
            if prev["component"] != item["component"]:
                continue
            other = prev.get("defect") or prev.get("finding_text") or ""
            if _overlap(quote, other) >= 0.35:
                match = prev
                break
        if not match:
            item["also_on_pages"] = []
            kept.append(item)
            continue
        for key in ("priority", "qty", "unit", "rating_item", "rating_value", "element_name"):
            _fill(match, item, key)
        if match.get("ocr") and not item.get("ocr") and item.get("finding_text"):
            match["finding_text"] = item["finding_text"]
            match["defect"] = item.get("defect")
            match["ocr"] = False
            match["page"] = item["page"]
        if item["page"] != match["page"] and item["page"] not in match["also_on_pages"]:
            match["also_on_pages"].append(item["page"])
    return kept


def finding_id(file_name, item):
    raw = "|".join([
        file_name or "",
        str(item.get("page") or ""),
        item.get("component") or "",
        (item.get("finding_text") or "")[:160],
    ])
    return "F-" + hashlib.sha256(raw.encode("utf-8")).hexdigest()[:8]


def confidence(quote, page_text, rating_value, ocr):
    score = 0.5
    if quote and page_text and quote in page_text:
        score += 0.3
    if rating_value is not None and quote and str(rating_value) in quote:
        score += 0.2
    if ocr:
        score *= 0.85
    return round(min(score, 1.0), 2)
