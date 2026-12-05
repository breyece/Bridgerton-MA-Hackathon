# Agents

Bridge Follow-up Desk. A district engineer turns inspection findings into work a crew can do. The demo is `app/index.html`. It sends nothing and approves nothing by itself.

## Map

ICM, from `CONTEXT.md` and `ROUTING.md`.

| Path | What it is |
|---|---|
| `CONTEXT.md` | Workspace identity and guardrails |
| `ROUTING.md` | Which stage to open |
| `reference/` | Factory rules. Stable. Scoring, work-type map, budgets, winter ban |
| `stages/01-ingest` through `07-dispatch` | One job each. `output/` is plain text a person can edit |
| `stages/08-weather` | NWS forecast fetched at build time. The page reads the file. It does not call the network |
| `stages/09-stress-test` | Real statewide NBI only. No simulated findings |
| `src/engine.js` | Scoring, matching, slots. Pure functions. Tested |
| `src/app.js`, `src/template.html` | The screen |
| `scripts/run_pipeline.py` | Rebuilds stage outputs and `app/index.html` |
| `docs/ocr-eval.md`, `docs/product-review.md` | Notes, not rules |

## Run

```bash
python3 scripts/run_pipeline.py --data /path/to/Grokathon/data/bridges
node test/engine.test.js
```

Open `app/index.html` by double-click. Needs `pdftotext` to re-parse PDFs. Weather needs network once; the JSON is then embedded.

Do not pass `--refresh-verify` unless you mean to throw away edits in `stages/03-verify/output/findings.csv`.

## Solid

- 235 of 307 text findings have no matching work order. The check fails the build if that count moves without an edit to stage 03.
- A-13-001#5, Ashfield scour, 7 Aug 2026, is the first raised card.
- Work-type map in `reference/work-type-map.md` and `mapWorkTypes` in `src/engine.js` and `scripts/build_desk.py`. Keep those three together.
- Winter ban, `BOOKED_THROUGH`, and “do not book D1-BRG3”.
- Human verify, then approve. Defer and escalate need a reason. CSV export.

## Experimental

- OCR findings (`scripts/ocr_scans.py`). Lower confidence. Not part of the 235.
- The work-type map is an assumption. Editing it changes who looks unmatched.
- Crew rate $43.05 is BLS $28.70 times an assumed 1.50. Not a MassDOT burden rate.
- NWS forecast is a 7-day snapshot. It is not a seasonal climate normal.

## Where to plug in

- A new rule: `reference/` first, then the engine, then the build script.
- A corrected finding: `stages/03-verify/output/findings.csv`, then re-run the pipeline.
- A new stage: next number, its own `CONTEXT.md` and `output/`. Do not bury it inside another stage.
- Screen copy: `src/app.js`. The desk is a desktop dashboard: Budget, Queue, Crew. Request and schedule are two steps. Weather suggests a day and does not move it. Cost is a low-to-high range (`reference/cost-range.md`).
- Rating history: `data/DERIVED_rating_history.csv`, joined on `CURRENT_STRUCTURE_NUMBER_008`. The sparkline is the lowest of deck, superstructure, substructure, and culvert. It is not a copy of another dashboard.
- Each finding shows its page and the extracted quote, plus a link to the source PDF. The desk does not run a file server.
- Reconciliation labels compare a finding with the prior text report on the same bridge: repeated, changed, newly documented, or prior resolution unknown. They do not close a finding.
- A request needs a name, a role, a rationale, and the evidence box. The log row locks. **New decision** appends another row. Critical, Severe, Immediate, and ASAP findings go to engineer review and are not given a crew slot.
- Badges: PUBLIC, DERIVED, SIMULATED, ESTIMATE. Do not drop them from a number you add.
- Stages are in `reference/pipeline.md`. Dispatcher verifies, the program manager funds, the engineer schedules. A ticket leaves the role that just acted.
- Priority labels are in `reference/priority.md`. Demo names are in `reference/personas.md`.
- The demo bridge is A-13-020 Ashfield. A-13-001 stays only as a simulated finding.
- One page, `app/index.html`. Statewide data is `app/statewide.js`, loaded by the Statewide switch.

## Rules

- No secrets, no API keys, no personal data.
- An agent never sends, files, or approves a work order.
- Label SIMULATED data as simulated. Label OCR as lower confidence.
- Do not match storms on county FIPS. Use the county name or the NWS zone name.
- Do not commit `data/cache/`.
- Small commits. Conventional messages. Push the branch `bryce-prototype`. Never commit to `main`. Do not open another branch.
