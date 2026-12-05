# Bridge Follow-up Desk

A district engineer opens this and sees how many inspection findings never became a work order. The demo number is **235 of 307**. The page is one file. Decisions stay in the browser. Nothing is sent.

## Open the demo

Double-click [`app/index.html`](app/index.html). No server and no install. Three minutes:

1. The page opens as program manager **Viola Davis** (a demo name). The large number is Critical or Urgent bridges still with the dispatcher. Budget is under that.
2. Choose **Dispatcher**. The name becomes **Denzel Washington**. The queue is only Found tickets. Open **A-13-020 Ashfield**. The substructure rating is 4 (Poor) and item 113 is 4: stable for the assessed scour condition, with protective action needed. That is not scour critical. Check **I reviewed the evidence**, write a rationale, and click **Verify quote**. The row leaves this queue. The note says Sent to Program manager.
3. Choose **Program manager**. That same ticket id is here once. **Approve and fund**. It leaves. The note says Sent to Engineer.
4. Choose **Engineer** (**Keanu Reeves**). **Keep calendar day**. The crew is labeled SIMULATED. Then mark in progress and done.

A Critical simulated finding, such as **A-13-001**, uses **Route to engineer** and does not wait for funding. **Link existing work order** asks for an order id and a reason, then takes the ticket out of the active queues. Where this desk has no work-order feed, the line says **Work-order status unknown**.

The strip at the top counts each stage. Export writes the CSV, including the ticket id. Refresh keeps the log in this browser.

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

- A public statewide work-order feed. Those rows say "Work-order status unknown." The 235 figure is only the simulated text reports.
- The desk does not write `stages/07-dispatch/output/approved.csv`. Export the log if you want that queue on disk.

The nine town reports are in the queue as public sentences. Scanned OCR cards stay labeled and are not part of the 235.

## Three-minute path

1. Open `app/index.html`. The program manager page leads with at-risk bridges that still have no action, then the budget.
2. Dispatcher: A-13-020 Ashfield. Evidence check, rationale, Verify quote. The ticket leaves this queue.
3. Program manager: the same ticket id is waiting. Approve and fund.
4. Engineer: keep the calendar day on a SIMULATED crew. For a Critical simulated finding such as A-13-001, use Route to engineer instead of Verify.
5. Export the CSV. Refresh the page. The log is still there.
