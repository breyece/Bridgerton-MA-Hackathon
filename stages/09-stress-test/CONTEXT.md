# 09 Stress test

One job: load the real Massachusetts National Bridge Inventory and record what was fetched.

## Inputs

- FHWA delimited NBI, state 25, years 2025 and 2024
- Stage 08 forecast cells, reused and extended for missing 0.1 degree cells
- Town names for the 200-bridge sample only, from `DERIVED_bridges.csv`

## Process

No synthetic inspection sentences and no simulated work orders are joined. A row is kept for the desk when the 2025 file says Poor, posted or closed, scour item 113 at 3 or below, or a lowest component rating of 4 or below.

## Outputs

- `output/summary.json` — row counts, download date, MassDOT count query
- `app/stress.html` — the same desk with that inventory embedded
