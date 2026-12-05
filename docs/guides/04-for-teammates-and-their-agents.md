# For teammates and their agents

Work on `bryce-prototype`. Do not commit to `main` and do not open another branch. Read `AGENTS.md`.

1. The screen is three pages. Program manager, Dispatcher, and Engineer each have their own queue and tiles. Logic stays in `src/engine.js`. Words stay in `src/app.js`. The demo bridge is A-13-020.
2. Stages hand off plain files. Stage 03 is the edited findings. Stage 04 reads that file. Stage 08 is the NWS forecast snapshot. Stage 09 is the statewide stress set, real NBI only.
3. Cost ranges are defined in `reference/cost-range.md`. Change the spread there and in `costOf` together.
4. Weather may suggest a day. It must not change the scheduled date unless a person accepts it.
5. Request and schedule are two actions and two audit lines. Do not collapse them.
6. Rebuild with `python3 scripts/run_pipeline.py`. Test with `node test/engine.test.js`.
7. No secrets, no personal data, and no code that sends or approves a work order by itself.
