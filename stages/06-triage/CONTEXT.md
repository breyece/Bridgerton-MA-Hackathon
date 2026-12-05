# 06 Triage

Layer 2. One job: pack the card stack the desk can open.

## Inputs

- Layer 4: stage 04 and stage 05 outputs, plus the bridge and crew tables the script already joined
- Layer 3: `reference/scoring-rules.md` (sort and the six-card day)

## Process

Local script. Write one JSON bundle. The page embeds that bundle at build time. Card order is applied in the browser, not frozen here, so the as-of control stays honest.

## Outputs

- `output/triage.json`
- `output/triage.md`

`app/index.html` is built from `triage.json` plus `src/engine.js` and `src/app.js`.
