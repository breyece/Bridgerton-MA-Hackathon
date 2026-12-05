# Bridge workflow - one bridge review per run

Form: a record library whose records each contain a three-stage pipeline.
See [entry](AGENTS.md), [commands](RUNBOOK.md), [rules](_shared/CONTEXT.md),
and [run template](_templates/run/CONTEXT.md).

1. Extract cited findings and establish bridge identity.
2. Reconcile current findings with the previous report and same-bridge records.
3. Draft an action proposal, then wait for a named human review.

Checks write check.md (first line pass or fail: reason), accompanied by SHA-256
bindings in check.json. Status is computed from files and validated bindings;
a passing check means data validation, never structural adequacy.
A recorded decision locks a run. Changed source snapshots require a new run.

## Deliberate ICM adaptations

Canonical typed records use JSON instead of Markdown frontmatter so validation
requires no YAML dependency. Adjacent Markdown is a generated human-readable
view, never a second editable source. Run-level JSON files are immutable,
source-bound slices of the supplied data, not competing master records.
The agent routes and inspects; deterministic local scripts perform the stages.
No model API or orchestration framework is required.

Large PDFs/CSVs are handled by scripts, not loaded wholesale into model context.
Use the context command for one finding and its source/decision context at a
time. It rejects a context over 24,000 UTF-8 bytes (a conservative working
budget, not a tokenizer guarantee); split oversized narrative findings before
using them with a model. All original reports remain in the supplied data tree.
