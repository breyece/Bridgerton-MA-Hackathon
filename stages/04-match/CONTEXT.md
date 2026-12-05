# 04 Match

Layer 2. One job: decide which findings have a work order.

## Inputs

- Layer 4: `../03-verify/output/findings.csv` (the edited findings, not the raw extract)
- Layer 3: `reference/work-type-map.md`
- Work orders: `SIMULATED_work_orders.csv` in the Grokathon data (read by the script, not copied)

## Process

Local script. Map the finding with the reference rules. A match is the same structure number, a mapped `WORK_TYPE`, and `DATE_OPENED` on or after the inspection date. Any status counts.

## Outputs

- `output/matched.csv`
- `output/matched.md` (the headline count)

`matchedWoIds` empty means no matching work order. That is the demo numerator.
