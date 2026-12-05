# OCR bake-off

Scanned files: `docs/SIMULATED_scanned/` in the Grokathon bridge data. Ten image-only PDFs. `pdftotext` returns no words. Two reports were scored against the page image, not against the separate text reports (those are different inspections).

Checked phrases on page 1 of A-13-014 (Ashfield, 25 Jul 2023) and B-16-129 (Boston, 18 Apr 2020): bridge number, town, year, a quantity from the deficiency table, the defect words (joint seal, bearings, railing, diaphragm, paint, spall), and the severity words Minor, Moderate, Severe, Schedule, Prioritize, ASAP.

| Method | Time | Field hits | What the text looked like |
|---|---|---|---|
| Tesseract 5.3.4, 200 dpi, `--psm 6`, every page | 33.9s and 33.2s | 12/16 and 14/16 | Page 1 table is not usable (bridge number and year missed on Ashfield). The remarks on the next page are clean. |
| OCRmyPDF 15.2 `--force-ocr --deskew`, then `pdftotext` | 2.7s and 2.6s | 0/16 | The PDF is written. `pdftotext` sees no text layer. |
| Same OCRmyPDF command, `--sidecar` text | 3.0s on Ashfield, about 2.2–3.1s on each of the ten | Remarks quantities match the page (554 LF, 19 EA, 31 EA, 217 SF, 279 LF, 294 LF on A-13-014). Header year on that page was misread as 2028. | Fast. The remarks block is the part to parse. The deficiency table is noisier (`S1EA`, `3898F`). |
| RapidOCR (ONNX) on the same 200 dpi images | 38.0s and 36.9s | 16/16 and 16/16 | Every checked phrase is present. Spaces are stripped (`ROUTINEINSPECTION`), which is harder to parse, and it is the slow run. |

Chosen method: **OCRmyPDF `--force-ocr --deskew` with the sidecar text.** It is the fastest method that still yields the quantities visible on the page, once you read the sidecar instead of the PDF text layer. The bridge number and the inspection date are taken from the filename, because the header year was wrong on the sample. Quantities are taken from the remarks. Severity is taken from the table row whose first 64 characters name the same element. All of that is lower confidence. The dispatcher has to check it.

The same command was run on all 10 scans (about 26 seconds). `scripts/ocr_scans.py` writes `stages/02-extract/output/ocr-findings.csv`. The desk shows those cards under “Scanned reports · OCR · lower confidence” and does not let them lead the day. They are not part of the 235 of 307 count, which is the clean text reports only.
