# 03_recommend - draft actions for human review

One job: propose a next step for every finding.

## Inputs
- Working (this run): `../01_extract/output/findings.json`.
- Working (this run): `../02_reconcile/output/reconciliation.json`.
- Working (this run): `../crews.json`.
- Reference (every run): `{workspace}/_shared/rules.md`.
- Reference (every run): `{workspace}/_shared/rules.json`.
- Reference (every run): `{workspace}/../data/bridges/PUBLIC_storm_events.csv`.
- Reference (every run): `{workspace}/../data/bridges/SOURCES.csv`.
- Reference (every run): `{workspace}/../data/bridges/DERIVED_bridges.csv`.

Do NOT load: unrelated projects, bid prices without a scoped repair, other runs.

## Process
1. From the workspace root run `python3 _tools/bridge.py recommend RUN_ID`.
2. Preserve evidence and uncertainty; route urgent findings to engineer review.
3. Suggest only eligible routine resources and display restrictions as lower bounds.
4. Screen post-report flood events by distance or county; cite source rows and suggest verification of follow-up coverage without inferring damage.
5. Stop with an awaiting-engineer-review packet. Never record a decision on behalf of a person.

## Outputs
- `proposal.json`, generated `proposal.md`, `check.json`, `check.md` and `approval.md` in `output/`.

## Check
A named human reviews cited findings, owner, proposed scopes and constraints and
records approved, changes-requested or rejected with rationale. The CLI also
writes a technical check.md before review; technical pass is never human approval.
