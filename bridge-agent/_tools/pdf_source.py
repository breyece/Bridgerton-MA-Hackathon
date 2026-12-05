"""Text-layer selection and content-addressed local OCR for image-only reports."""
from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from functools import lru_cache
from pathlib import Path


class ReviewError(ValueError):
    """An input or stage cannot safely proceed."""


ROOT = Path(__file__).resolve().parents[1]
OCR_HELPER = Path(__file__).with_name("ocr.swift")
OCR_LOCK = threading.RLock()


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def native_pages(path):
    if not shutil.which("pdftotext"):
        raise ReviewError("pdftotext is required; install Poppler (brew install poppler).")
    try:
        result = subprocess.run(["pdftotext", "-layout", str(path), "-"],
                                check=True, capture_output=True, text=True, timeout=60)
    except (subprocess.SubprocessError, OSError) as exc:
        raise ReviewError(f"Cannot extract PDF {Path(path).name}: {exc}") from exc
    pages = result.stdout.split("\f")
    if pages and not pages[-1].strip():
        pages.pop()
    return pages


def local_ocr(path, source_hash):
    if sys.platform != "darwin" or not shutil.which("swiftc"):
        raise ReviewError("No usable text layer. Local OCR requires macOS with the Xcode command line tools; OCR this PDF before review on other platforms.")
    helper_hash = sha256(OCR_HELPER)
    cache = ROOT / ".cache" / "ocr"
    with OCR_LOCK:
        cache.mkdir(parents=True, exist_ok=True)
        binary = cache / ("vision-" + helper_hash[:16])
        output = cache / (source_hash + "-" + helper_hash[:16] + ".pdf")
        try:
            with tempfile.TemporaryDirectory(prefix="bridge-ocr-", dir=cache) as directory:
                staging = Path(directory)
                if not binary.exists():
                    subprocess.run(["swiftc", "-module-cache-path", str(staging / "modules"),
                                    str(OCR_HELPER), "-o", str(staging / "vision")],
                                   check=True, capture_output=True, timeout=180)
                    os.replace(staging / "vision", binary)
                if not output.exists():
                    subprocess.run([str(binary), str(path), str(staging / "text.pdf")],
                                   check=True, capture_output=True, timeout=180)
                    os.replace(staging / "text.pdf", output)
        except (OSError, subprocess.SubprocessError) as exc:
            detail = getattr(exc, "stderr", b"") or b""
            raise ReviewError("Local OCR could not read this PDF. " + detail.decode(errors="replace")[-600:]) from exc
    return output


@lru_cache(maxsize=32)
def _read_pdf(path, source_hash, helper_hash):
    pages = native_pages(path)
    if pages and len(" ".join(pages[0].split())) >= 80:
        return Path(path), pages, {"method": "native-text"}
    derived = local_ocr(Path(path), source_hash)
    pages = native_pages(derived)
    if not pages or len(" ".join(pages[0].split())) < 80:
        raise ReviewError("No usable text after OCR; a reviewed transcription is required.")
    return derived, pages, {"method": "macos-vision-ocr", "source_sha256": source_hash,
                            "text_pdf_sha256": sha256(derived), "helper_sha256": helper_hash}


def read_pdf(path):
    path = Path(path).resolve()
    result = _read_pdf(str(path), sha256(path), sha256(OCR_HELPER))
    # Never accept a changed OCR derivative as the previously validated text.
    if result[2]["method"] != "native-text" and sha256(result[0]) != result[2]["text_pdf_sha256"]:
        raise ReviewError("Cached OCR text changed; remove the changed cache file and reprocess the report.")
    return result
