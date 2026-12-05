# Contributing

The demo is `app/index.html`. The rules live in `reference/`. A change to a rule should land in the reference file and in `src/engine.js` together, or the page and the pipeline will disagree.

## Add an idea without breaking the run

1. Read `ROUTING.md` and the stage `CONTEXT.md` you are touching.
2. Prefer an edit to a stage output over a change to the script. `stages/03-verify/output/findings.csv` is the place to correct an extraction. Re-run `python3 scripts/run_pipeline.py` and the later stages pick it up. Do not pass `--refresh-verify` unless you mean to discard those edits.
3. A new work-type rule goes in `reference/work-type-map.md` and in `map_work_types` in both `scripts/build_desk.py` and `src/engine.js`. Say it is an assumption.
4. A new budget figure goes in `reference/budgets.md` with a URL. If you do not have a source, leave the field blank.
5. Do not commit the Grokathon checkout (`data/cache/`). Do commit stage outputs and `app/index.html` when you rebuild.

## Checks

```bash
python3 scripts/run_pipeline.py --refresh-verify
node test/engine.test.js
```

The pipeline refuses to finish if the extract is not 307 findings or 235 without a matching work order, unless you have deliberately edited stage 03. After an edit, those checks describe the seeded extract only when you refresh.

## Do not

- Send, file, or auto-approve a work order.
- Drop the SIMULATED label.
- Book D1-BRG3 or schedule deck concrete and joints between 1 Dec and 31 Mar.
- Match storms on county codes.
