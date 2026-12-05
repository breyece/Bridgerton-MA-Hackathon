"""Locate a verified quote on its original PDF page and render that page locally.

Coordinates use the PDF text extractor's top-left origin and page dimensions.
No approximate text search or invented highlight is used when location is unclear.
"""
from __future__ import annotations

import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from functools import lru_cache
from pathlib import Path

from extraction import ReviewError, normalize
from pdf_source import read_pdf


@lru_cache(maxsize=128)
def page_words(path, source_sha256, page_number):
    """The source hash forms part of the cache key; callers validate source bytes."""
    try:
        text_path = read_pdf(path)[0]
        output = subprocess.run(
            ["pdftotext", "-bbox-layout", "-f", str(page_number), "-l", str(page_number), str(text_path), "-"],
            capture_output=True, check=True, text=True, timeout=30,
        )
        root = ET.fromstring(output.stdout)
    except (OSError, subprocess.SubprocessError, ET.ParseError) as exc:
        raise ReviewError("The original PDF page could not be read for highlighting.") from exc
    page = next((node for node in root.iter() if node.tag.split("}")[-1] == "page"), None)
    if page is None:
        raise ReviewError("This page is not present in the source PDF.")
    width, height = float(page.attrib["width"]), float(page.attrib["height"])
    words = []
    for node in page.iter():
        if node.tag.split("}")[-1] != "word":
            continue
        box = [float(node.attrib[key]) for key in ("xMin", "yMin", "xMax", "yMax")]
        # Exclude the large rotated synthetic watermark, retaining body text.
        if 0 < box[3] - box[1] < 20 and normalize(node.text or ""):
            words.append({"text": normalize(node.text), "box": box})
    words.sort(key=lambda word: (round(word["box"][1], 1), word["box"][0]))
    return {"width": width, "height": height, "words": words}


def line_boxes(words):
    lines = []
    for word in words:
        x0, y0, x1, y1 = word["box"]
        if lines and abs(lines[-1][1] - y0) < 2:
            previous = lines[-1]
            lines[-1] = [min(previous[0], x0), min(previous[1], y0), max(previous[2], x1), max(previous[3], y1)]
        else:
            lines.append([x0, y0, x1, y1])
    return [[round(value, 3) for value in box] for box in lines]


def locate_quote(path, source_sha256, evidence):
    page_number = evidence["page"]
    if not isinstance(page_number, int) or page_number < 1:
        raise ReviewError("A valid source page is required.")
    page = page_words(str(path), source_sha256, page_number)
    quote = normalize(evidence["quote"])
    result = {"page": page_number, "page_width": page["width"], "page_height": page["height"],
              "quote": quote, "boxes": [], "located": False, "reason": None,
              "coordinate_system": "top-left PDF page points", "match_count": 0}
    if not quote:
        result["reason"] = "There is no source quote to locate."
        return result
    if evidence.get("bbox"):
        x0, y0, x1, y1 = evidence["bbox"]
        chosen = [w for w in page["words"] if x0 <= w["box"][0] < x1 and y0 <= w["box"][1] < y1]
        if normalize(" ".join(w["text"] for w in chosen)) != quote:
            result["reason"] = "The saved text region no longer matches this source passage."
            return result
        result["match_count"] = 1
        result["method"] = "saved-report-coordinates"
    else:
        # Match whole tokens in reading order, preserving punctuation and case.
        tokens = quote.split()
        candidates = []
        words = page["words"]
        for index in range(len(words) - len(tokens) + 1):
            if [w["text"] for w in words[index:index + len(tokens)]] == tokens:
                candidates.append(words[index:index + len(tokens)])
        result["match_count"] = len(candidates)
        if len(candidates) != 1:
            result["reason"] = "The passage appears more than once on this page; an exact highlight cannot be chosen automatically." if candidates else "The passage could not be located exactly in this page's text coordinates. Open the original PDF to review it."
            return result
        chosen = candidates[0]
        result["method"] = "unique-verbatim-page-match"
    result["boxes"] = line_boxes(chosen)
    result["located"] = bool(result["boxes"])
    if result["located"]:
        result["focus_box"] = [min(b[0] for b in result["boxes"]), min(b[1] for b in result["boxes"]), max(b[2] for b in result["boxes"]), max(b[3] for b in result["boxes"])]
    return result


@lru_cache(maxsize=24)
def render_page(path, source_sha256, page_number):
    """Small bounded memory cache; temporary PNGs are removed after rendering."""
    if not shutil.which("pdftoppm"):
        raise ReviewError("Report highlighting needs Poppler's pdftoppm command. The original PDF is still available.")
    # Validates that a real page exists before asking the renderer to process it.
    page_words(path, source_sha256, page_number)
    try:
        with tempfile.TemporaryDirectory(prefix="bridge-evidence-") as directory:
            prefix = Path(directory) / "page"
            subprocess.run(
                ["pdftoppm", "-f", str(page_number), "-l", str(page_number), "-singlefile", "-scale-to", "1800", "-png", str(path), str(prefix)],
                check=True, capture_output=True, timeout=45,
            )
            return prefix.with_suffix(".png").read_bytes()
    except (OSError, subprocess.SubprocessError) as exc:
        raise ReviewError("This report page could not be rendered. Open the original PDF instead.") from exc
