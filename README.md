# Bridge Follow-up Desk

A district engineer opens this and sees how many inspection findings never became a work order. The demo number is **235 of 307**. The page is one file. Decisions stay in the browser. Nothing is sent.

## Open the demo

Double-click [`app/index.html`](app/index.html). No server and no install.

As-of date defaults to **5 Dec 2026** (inside the winter ban). Type a name under “Signing as”. The dispatcher view’s first card should be **A-13-001 Ashfield**, critical scour after the 29 Jul 2026 flood, no matching work order.

Three views, one engine, one log:

1. **Project manager.** The 235, rating flatness (93% of NBI year-pairs unchanged), poor bridges stuck 5+ years (27), backlog by crew, and the budget boxes.
2. **Dispatcher.** Verify the extracted text, then Approve, Defer (reason required), or Escalate. About six cards, one bridge at a time.
3. **Engineer.** Only approved orders, with crew, slot, cost, and who approved.

Export the log from the menu. It is the audit file: time, role, who, finding, action, reason.

## Rebuild from the data

Requires Python 3 and `pdftotext` (poppler).

```bash
python3 scripts/run_pipeline.py --data /path/to/Grokathon/data/bridges
```

If you omit `--data`, the script uses `/tmp/grokathon/data/bridges` or clones `https://github.com/Enlaye/Grokathon` into `data/cache/` (sparse, `data/bridges` only).

The pipeline writes `stages/*/output/` and rebuilds `app/index.html`. Edits in `stages/03-verify/output/findings.csv` are kept. To reseed that file from the PDFs:

```bash
python3 scripts/run_pipeline.py --refresh-verify
```

```bash
node test/engine.test.js
```

## How the folders are organized

The pipeline follows Interpretable Context Methodology (Jake Van Clief, [arXiv:2603.16021](https://arxiv.org/abs/2603.16021)): numbered stages, plain text between them, rules kept separate from this run’s files.

- `CONTEXT.md` is the workspace identity. An agent does not send, file, or approve.
- `ROUTING.md` says which stage to open.
- `reference/` is the factory: scoring, the work-type map, budgets, the winter ban, guardrails.
- `stages/01` through `07` each do one job. `output/` is the handoff, and a person can edit it before the next run.
- `runs/2026-12-05-demo/RUN.md` records this demo run.

## Data

Public event repo: [Enlaye/Grokathon, `data/bridges`](https://github.com/Enlaye/Grokathon/tree/main/data/bridges).

| Label | What the desk uses |
|---|---|
| PUBLIC | NBI ratings and history, NOAA storms, MassDOT bid prices, published budget documents |
| DERIVED | The 200-bridge table, unit costs parsed from bid tabs, rating history joined to current structure numbers |
| SIMULATED | Inspection narratives, work orders, crew calendars. Labeled in the UI. Not real conditions |

Storms match on NWS zone names and county names (`FRANKLIN`), never on county FIPS or `CZ_FIPS`.

## Scoring

Priority = health (0–4) + exposure (0–2) + impact (0–2) + age (0–2).

Health is the worse of the finding’s severity and the bridge’s lowest NBI rating. Exposure rises when the finding says scour or undermining and a NOAA flood sits on the inspection date. Impact uses ADT and detour length. Age uses year built. The full table is `reference/scoring-rules.md`.

A match is the same bridge, a mapped work type, and a work order opened on or after the inspection. The map is an assumption (`reference/work-type-map.md`) and can be edited in the desk’s settings. Matching by bridge alone hides the gap: those bridges do have later orders, usually sweeping or drains.

## Money and crews

Crew rate defaults to **$43.05/hour**, marked **estimate, adjustable**. That is the BLS May 2023 Massachusetts mean for highway maintenance workers, $28.70, times 1.50. The 1.50 is an assumption for benefits and overhead, not a MassDOT burden rate. https://www.bls.gov/oes/2023/may/oes_ma.htm

Budget defaults, with links, are in `reference/budgets.md`. District 1 and 6 systematic maintenance are the working pots. The $1.42B bridge-program figure is a five-year average and is optional. Chapter 90 is loaded for five towns. The Small Bridge cap starts at the repo’s $500,000 and can be raised. A 2026 Merrimac award was $3,000,000.

Slots never start before the day after `BOOKED_THROUGH`, never exceed weekly hours, and never put deck concrete or joint work between 1 Dec and 31 Mar. D1-BRG3 is not booked: work orders name it, and the calendar has no row.

## What is not in this build

- OCR of the 10 scanned reports. They are on the ingest manifest and out of the 307. The next pass should compare engines and label any rows OCR, lower confidence, for the dispatcher.
- The 9 real public inspection reports. Different form. Not mixed into the simulated work-order test.
- The desk does not write `stages/07-dispatch/output/approved.csv`. Export the log if you want that queue on disk.

## Three-minute path

1. Open `app/index.html`. Read 235 of 307.
2. Project manager: 93% of ratings unchanged, 27 poor bridges stuck at least five years, District 1 budget.
3. Dispatcher: Ashfield scour. Check Verified, enter hours (there is no hour median for scour), Approve.
4. Engineer: the order sits on D1-CONTRACTOR on or after 1 Mar 2027. It was not sent.
5. Export the CSV.
