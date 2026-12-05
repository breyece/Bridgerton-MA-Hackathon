# 02_reconcile - compare current and previous evidence

One job: describe what changed and what remains uncertain.

## Inputs
- Working (this run): `../01_extract/output/findings.json`.
- Working (this run): `../inventory.json`.
- Working (this run): `../history.json`.
- Working (this run): `../work-orders.json`.
- Reference (every run): `{workspace}/_shared/rules.md`.
- Reference (every run): `{workspace}/_shared/rules.json`.

Do NOT load: statewide tables, unrelated bridges or other runs.

## Process
1. From the workspace root run `python3 _tools/bridge.py reconcile RUN_ID`.
2. Require the extraction check and current source hashes to pass.
3. Compare exact normalized findings, retain missing/uncertain findings, and surface date/ownership caveats.

## Outputs
- `reconciliation.json`, generated `reconciliation.md`, `check.json` and `check.md` in `output/`.

## Check
The stage verifies its upstream bindings and accounts for every current finding
exactly once. It writes pass or fail to check.md; absence never establishes repair.
