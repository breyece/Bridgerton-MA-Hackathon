# Cost range

Every dollar figure on the desk is an estimate. It is shown as a low-to-high range. Budget burn uses the midpoint.

## Labor

The adjustable crew rate defaults to $43.05 an hour: the BLS May 2023 Massachusetts mean for highway maintenance workers, $28.70, times an assumed 1.50 for benefits and overhead. See `budgets.md`.

- Low = hours × (rate / 1.50). That is the published wage with the overhead assumption taken back off.
- High = hours × rate × 1.25. That is the loaded rate plus 25% for a short call and small-quantity work.

If the rate box is empty, labor is not priced.

## Materials

The unit price is the median of `avg_other_bids_unit` in `DERIVED_unit_costs.csv` for the mapped pay item. Dollars are applied only when the quantity unit matches, or under a labeled conversion (2 inch partial depth for deck spalls; 1 LF = 1 FT for joints and rail).

- Low = 0.75 × that price × quantity.
- High = 1.35 × that price × quantity.

The 0.75 to 1.35 band covers the typical gap between a low bid and the average of the other bids on these three 2026 contracts. It does not cover outliers such as temporary shoring, where the low bid and the average differ by several times. Those items are not used as maintenance task prices.

## Total

Low is labor low plus material low. High is labor high plus material high. If materials cannot be priced, the range is labor only and the panel says so. Scour quantities in feet are not turned into tons of riprap.
