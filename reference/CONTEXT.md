# Reference index

Layer 3. These files are the factory. They stay put across runs. A stage’s CONTEXT.md says which of them to load. Do not treat a file in `stages/*/output/` as a rule.

| File | Use |
|---|---|
| `guardrails.md` | What the desk and any agent must not do. |
| `data-dictionary.md` | Columns this pipeline actually reads, and the source file. |
| `work-type-map.md` | Finding text to `WORK_TYPE`. An assumption, editable. |
| `scoring-rules.md` | Priority parts, triggers, and sort. |
| `budgets.md` | Default pots, labor rate, Small Bridge cap. |
| `winter-ban.md` | Dec 1–Mar 31, and how a slot is chosen. |
