# Routing

Layer 1. Pick a stage. Do not load every stage’s output into one pass.

| If the task is… | Open |
|---|---|
| Which reports are in this run | `stages/01-ingest/CONTEXT.md` |
| Turn PDFs into findings | `stages/02-extract/CONTEXT.md` |
| Correct an extracted finding before anyone uses it | `stages/03-verify/CONTEXT.md` |
| See which findings have no work order | `stages/04-match/CONTEXT.md` |
| Change the score, the budget defaults, or the winter rule | `reference/` then `stages/05-score/CONTEXT.md` |
| Rebuild the card stack | `stages/06-triage/CONTEXT.md` |
| See what an engineer is allowed to receive | `stages/07-dispatch/CONTEXT.md` |
| Run the demo | `app/index.html` |
| Re-run the factory | `python3 scripts/run_pipeline.py` |

Shared factory files live in `reference/`. Stage outputs are not rules. If a rule and a run file disagree, the reference file is the rule and the output is the run.

Human edits belong in `stages/03-verify/output/findings.csv`. The next pipeline run reads that file and does not overwrite it unless you pass `--refresh-verify`.
