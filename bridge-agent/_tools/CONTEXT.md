# Tools - local execution and validation

- [bridge.py](bridge.py): initialization, the three stages, decisions and queue.
- [weather.py](weather.py): historical flood screening and exact event evidence.
- [extraction.py](extraction.py): structured-table and public-remarks adapters.
- [pdf_source.py](pdf_source.py) and [ocr.swift](ocr.swift): bounded text caches
  and local macOS Vision OCR, with source-bound derived PDFs.
- [audit.py](audit.py): per-file coverage checks for all supplied PDFs.
- [server.py](server.py): localhost-only frontend/API, serving the saved reviews
  and recording human decisions through the existing workflow.
- [evidence.py](evidence.py): source-verified page coordinates and locally
  rendered report pages for exact passage highlights.
- [links.py](links.py): ICM relative-link and contract-input validator, copied from
  the installed icm-architect skill (MIT).

Run commands from bridge-agent; see [runbook](../RUNBOOK.md).
Python 3.10+ and Poppler's pdftotext are required. No third-party Python packages
or external network calls are used; the frontend uses loopback HTTP.
Image-only reports additionally use macOS Vision and swiftc (Xcode command line
tools). OCR outputs live in the ignored .cache/ocr folder; originals are immutable.
Pipeline tests live in [tests](../tests/test_workflow.py).
The frontend's local HTTP tests live in [test_server.py](../tests/test_server.py).
