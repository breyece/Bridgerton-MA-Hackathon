"""Read report pages. A sparse page is treated as a scan and OCR'd."""

from pathlib import Path

import pdfplumber

OCR_EXTS = {".png", ".jpg", ".jpeg"}
MIN_CHARS = 50


def _ocr_image(image):
    import pytesseract
    return pytesseract.image_to_string(image) or ""


def read_pages(path):
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix in OCR_EXTS:
        from PIL import Image
        text = _ocr_image(Image.open(path))
        return [{"page": 1, "text": text, "ocr": True}]
    pages = []
    with pdfplumber.open(path) as pdf:
        for i, page in enumerate(pdf.pages, 1):
            text = page.extract_text() or ""
            ocr = False
            if len(text.strip()) < MIN_CHARS:
                ocr = True
                try:
                    text = _ocr_image(page.to_image(resolution=300).original)
                except Exception:
                    text = text or ""
            pages.append({"page": i, "text": text, "ocr": ocr})
    return pages
