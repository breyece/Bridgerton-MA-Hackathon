# Budgets and labor rate

Remaining = the allocation the person has in the box, minus the estimated cost of findings they approved this sitting. Pots are not published “remaining” balances. The desk computes the remainder.

| Pot | Default | Who it pays | Source |
|---|---|---|---|
| District 1 systematic bridge maintenance, FY2026 STIP project 612069 | $366,819 | State-owned bridges in District 1, unless the statewide switch is on | https://www.mass.gov/doc/ffy-2022-2026-bil-projects/download |
| District 6 systematic bridge maintenance, FY2026 STIP project 612082 | $1,914,947 | State-owned bridges in District 6 | same |
| Bridge Program, FY27–31 | $7.111 billion. Annual figure used here is $1,422,200,000, a straight average, not a published appropriation | Optional switch for state-owned bridges | https://www.mass.gov/doc/fy27-31-capital-investment-plan-development-presented-to-the-massdot-board-on-april-15-2026/download |
| Municipal Small Bridge, FY27–31 | $75 million. Annual figure $15,000,000, an average | Only when the person charges a grant-eligible card to this pot | https://www.massdottracker.com/tracker-2025-production/closer-looks---investing-in-local-bridge-culvert-resilience |
| Small Bridge construction cap | $500,000 | Editable. The repo rule says $500,000. A 19 May 2026 Merrimac award was $3,000,000 | `rules/DERIVED_small_bridge_program.md` and https://townofmerrimac.com/wp-content/uploads/2026/06/Merrimac-FY26-Small-Bridge-Program-Decision-Letter.pdf |
| Chapter 90 FY27 | Boston $17,722,133.29; Ashfield $526,259.90; Somerville $1,528,295.41; Pittsfield $1,965,327.17; Stockbridge $334,375.12. Other towns blank | Town or city owners (NBI 03, 04) | A&F appendix extract. Verify: https://www.mass.gov/info-details/chapter-90-apportionment |

Cambridge has no default. The appendix extract was unreadable for that row. Leave it blank rather than invent one.

## Labor rate

Default **$43.05 per hour**, labeled **estimate, adjustable**.

- Wage: BLS OEWS, May 2023, Massachusetts, Highway Maintenance Workers, SOC 47-4051, mean hourly wage **$28.70**. https://www.bls.gov/oes/2023/may/oes_ma.htm
- Factor: **1.50**, an assumption for benefits and overhead. It is not a MassDOT burden rate and not the roadway-flagger pay item (item 850.41, about $62.50/hour on these bid tabs, which is a different job).

$28.70 × 1.50 = $43.05. The person can change the rate. If they clear it, labor dollars are omitted and the cost is marked partial. Material dollars are applied only when the quantity unit matches the pay item, or under an assumption the card states (2 inch partial depth for deck spalls; 1 LF = 1 FT for joints and rail). Scour quantities in LF are not turned into tons of riprap.
