# Likely to drop

The flag is a sentence, not a score. It turns on when all of these are true, using the rating history joined on `CURRENT_STRUCTURE_NUMBER_008`:

1. The lowest of deck, superstructure, substructure, and culvert fell in at least one pair of consecutive years.
2. The latest lowest rating is 5 or below.
3. At least one of: that rating has held for 5 years or more, scour item 113 is 5 or below, or the bridge was built 80 or more years ago.

The sentence names which of those fired.

## Backtest, 2024 to 2025

The rule was applied using history through 2024 only, on the 199 bridges in `data/DERIVED_rating_history.csv` that have both a 2024 and a 2025 row. A hit is a flagged bridge whose 2025 lowest rating is lower than 2024.

| | Count |
| --- | --- |
| Bridges with both years | 199 |
| Flagged from 2024 | 67 |
| Of those, dropped in 2025 | 3 |
| Hit rate | 4.5% |
| Actual drops, 2024 to 2025 | 13 |
| Of those, flagged | 3 |
| Recall | 23% |

The flag catches a few real drops and also marks many bridges that did not drop the next year. Treat it as a reason to look, not as a forecast.
