# 07 Dispatch

Layer 2. One job: the work an engineer is allowed to see. Only verified, approved orders.

## Inputs

- Layer 4: a person’s decision log, exported from the desk (CSV). Until someone exports one, this folder stays a header-only file.
- Layer 3: `reference/guardrails.md`, `reference/winter-ban.md`

## Process

The desk does not write this folder. Approving a card records a line in the browser and shows the order on the engineer view. To put that queue on disk, export the log and save it beside `approved.csv`. An agent does not approve and does not file the order anywhere else.

## Outputs

- `output/approved.csv`
- `output/approved.md`
