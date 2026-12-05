# Bridge Follow-up Desk

Layer 0. Read this before any stage. It is the workspace identity, not a run log.

This is a hackathon desk for one question: why do bridge inspection findings sit without a matching work order, and what can a district actually schedule this season? The demo is one HTML file, `app/index.html`. The pipeline that feeds it is a set of numbered folders. Jake Van Clief’s Interpretable Context Methodology (ICM, arXiv:2603.16021) is the shape: one stage, one job, plain text between stages, reference material kept apart from this run’s files.

## Folder map

| Path | Layer | What it is |
|---|---|---|
| `CONTEXT.md` | 0 | This file. What the workspace is, and what an agent must not do. |
| `ROUTING.md` | 1 | Which stage to open for a task. |
| `stages/NN-*/CONTEXT.md` | 2 | That stage’s contract: inputs, transform, outputs. |
| `reference/` | 3 | Factory settings. Stable across runs. |
| `stages/NN-*/output/` | 4 | This run’s working files. A person can edit them. The next stage reads what is there. |
| `runs/` | 4 | A short record of a run. Not a second copy of the rules. |
| `src/` | — | Desk engine and page template. Mechanical, not a stage. |
| `app/index.html` | — | The demo. Built from stage 06. Opens by double-click. Sends nothing. |
| `scripts/run_pipeline.py` | — | Local script. Parsing, matching, scoring. No model calls. |

## Guardrails

- The agent recommends. A human approves every action. The agent never sends, files, or approves.
- The page stores decisions in the browser only. Nothing is submitted.
- Every number traces to a file and a column. Every finding cites a report file and a page.
- `SIMULATED` work orders, crews, and inspection narratives are labeled simulated. They are not MassDOT condition ratings.
- NBI ratings, NOAA storms, and bid prices are public records.
- No personal data. Names in simulated reports are not users of this desk.
- Do not put credentials in any stage file.

## Demo headline

235 of 307 parsed findings have no work order of the mapped type opened on or after the inspection. Open the dispatcher view. The first card should be A-13-001, Ashfield, critical scour after the 29 Jul 2026 flood.
