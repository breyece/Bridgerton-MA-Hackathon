# 01 Ingest

Layer 2. One job: list the reports in this run. Do not parse them.

## Inputs

- Layer 3: `reference/guardrails.md`
- Layer 4: the Grokathon folder `data/bridges/docs/` (not copied into this repo)

## Process

Local script only. Walk the report folders and write a manifest. PDF bytes stay where they were cloned.

## Outputs

- `output/manifest.csv`
- `output/manifest.md`

Columns: folder, file, kind, extracted_this_run, note. `extracted_this_run` is yes only for clean simulated text reports. Scanned images and the nine public reports are listed and not extracted here.
