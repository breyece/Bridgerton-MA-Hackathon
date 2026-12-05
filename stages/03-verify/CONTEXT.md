# 03 Verify

Layer 2. One job: hold the findings a human has accepted, before any match or score uses them.

## Inputs

- Layer 4: `../02-extract/output/findings.csv` (seed, first run only)

## Process

No model. On the first run the script copies the extract here. After that, this file is the edit surface. Open `output/findings.csv`, fix a description, a quantity, a severity, or delete a bad row, and save. The next pipeline run reads this file and does not overwrite it.

To throw the edits away and reseed from the extract:

```
python3 scripts/run_pipeline.py --refresh-verify
```

The dispatcher view in the desk is the same gate, one card at a time. Nothing is approved here. This stage only freezes the text the later stages are allowed to use.

## Outputs

- `output/findings.csv` (same columns as stage 02)
