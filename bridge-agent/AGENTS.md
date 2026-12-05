# Bridge inspection-to-action agent

One local agent reviews one bridge report at a time and emits a cited action proposal.

## Where things live

| Folder | Purpose |
| --- | --- |
| [CONTEXT.md](CONTEXT.md) | Workflow, state and design choices |
| [_shared](_shared/CONTEXT.md) | Stable decision rules and schemas |
| [_templates/run](_templates/run/CONTEXT.md) | Blank three-stage review |
| [_tools](_tools/CONTEXT.md) | Executable stages and checks |
| [web](web/CONTEXT.md) | Local browser review interface |
| [runs](runs/CONTEXT.md) | Run-specific inputs and review packets |
| [RUNBOOK.md](RUNBOOK.md) | Setup, commands and demonstration |

## Route by task

| Task | Start here | Stop at |
| --- | --- | --- |
| Create a review | RUNBOOK.md, then copy the run template with the CLI | Extraction check |
| Continue a review | The run's CONTEXT.md, then next numbered stage contract | That stage's check |
| Get status | CLI status or generated runs/_index.md | Verified artifact state |
| Record a human decision | RUNBOOK.md decision command | Saved decision; no dispatch |
| Change behavior | _shared/CONTEXT.md and _tools/CONTEXT.md | Tests and link validation |

No stage advances without a passing predecessor check. An agent must never impersonate the human reviewer.
