# 05 Score

Layer 2. One job: attach the facts a card needs. Health, exposure, impact, age, budget pot, task cost, crew slot, last action.

## Inputs

- Layer 4: `../04-match/output/matched.csv`
- Layer 3: `reference/scoring-rules.md`, `reference/budgets.md`, `reference/winter-ban.md`
- Bridge, rating, storm, price, and crew files from the Grokathon data (script reads them)

## Process

Local script writes the flags. The numeric score for a card is computed again in `src/engine.js` when the page opens, from the same rules, so an as-of date change does not require a new file. Do not add a second formula in the page.

## Outputs

- `output/summary.md`
- `output/findings.csv` (id, severity, urgency, whether a work order matched)
