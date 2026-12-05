# For teammates and their agents

Work on `cursor/bridge-follow-up-desk-bb5b` or a new branch from it. Do not commit to `main`. Read `AGENTS.md` first.

1. Branch off this one. Push only your branch.
2. The handoff between steps is a file. Stage 02 writes findings. Stage 03 is the copy a person edits. Stage 04 reads stage 03, not the raw extract. Stage 08 writes the forecast. The page embeds those files. It does not call the network.
3. To change a rule, edit `reference/`, then the same rule in `src/engine.js`, then `scripts/build_desk.py` if the build copies it. Run `node test/engine.test.js`.
4. To correct one finding, edit `stages/03-verify/output/findings.csv` and run `python3 scripts/run_pipeline.py`. Do not pass `--refresh-verify` unless you mean to discard those edits.
5. A new idea is a new numbered folder with a `CONTEXT.md` and an `output/` of plain text. Do not hide it inside another stage.
6. Screen text lives in `src/app.js`. Keep one job per view.
7. No secrets, no personal data, and no code that sends or approves a work order.

`docs/ocr-eval.md` records why scanned rows are lower confidence.
