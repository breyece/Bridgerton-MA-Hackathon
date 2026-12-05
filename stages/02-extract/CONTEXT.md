# 02 Extract

Layer 2. One job: read clean text PDFs and write findings. No matching, no scores.

## Inputs

- Layer 4: `../01-ingest/output/manifest.csv` (which files are in scope)
- Layer 3: `reference/data-dictionary.md` (how a BDEPT and a BIN become a structure number)

## Process

Local script. `pdftotext -bbox-layout`, drop the diagonal watermark (very tall glyphs), read the deficiency table. Wrapped lines are kept. This stage does not call a model.

Scanned reports need OCR, which is judgment on messy images. They are not in this output. When that pass exists, it writes the same columns with `ocr` true.

## Outputs

- `output/findings.csv`
- `output/findings.md`

A person can edit this file. Stage 03 is the official edit surface the rest of the factory reads, so corrections that should stick belong there.
