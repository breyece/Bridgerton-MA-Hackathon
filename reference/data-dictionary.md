# Data dictionary (columns this desk uses)

Full organizer dictionary: `data/bridges/DATA_DICTIONARY.md` in [Enlaye/Grokathon](https://github.com/Enlaye/Grokathon/tree/main/data/bridges). This page lists only the fields the stages read.

| File | Column | Used for |
|---|---|---|
| `DERIVED_bridges.csv` | `STRUCTURE_NUMBER_008` | Join key. Report key is chars 1–6 (BDEPT) + chars 7–9 (BIN). |
| same | `TOWN`, `HIGHWAY_DISTRICT_002`, `OWNER_022`, `CLUSTER` | Who owns it, which crew district. |
| same | `FACILITY_CARRIED_007`, `FEATURES_DESC_006A` | What the card says the bridge carries. |
| same | `DECK_COND_058`, `SUPERSTRUCTURE_COND_059`, `SUBSTRUCTURE_COND_060`, `CULVERT_COND_062`, `LOWEST_RATING`, `BRIDGE_CONDITION` | Health. |
| same | `SCOUR_CRITICAL_113` | 3 or lower would be scour critical. This set has none. 4–5 is monitor. |
| same | `ADT_029`, `DETOUR_KILOS_019`, `YEAR_BUILT_027` | Impact and age. |
| same | `MAX_SPAN_LEN_MT_048` | Small Bridge span test, converted to feet. |
| same | `OPEN_CLOSED_POSTED_041` | Posted or closed. |
| same | `DATE_OF_INSPECT_090` | NBI inspection month (MMYY). Last-action candidate. |
| same | `TOTAL_IMP_COST_096` | Owner improvement estimate, thousands of dollars. Not the task cost. |
| `DERIVED_rating_history.csv` | `CURRENT_STRUCTURE_NUMBER_008`, `NBI_YEAR`, items 58–62 | Year-to-year lowest rating. |
| `DERIVED_unit_costs.csv` | `item_no`, `item_description`, `unit`, `avg_other_bids_unit` | Task material price. Median across the contracts that carry the item. |
| `SIMULATED_work_orders.csv` | `STRUCTURE_NUMBER_008`, `WORK_TYPE`, `DATE_OPENED`, `DATE_CLOSED`, `STATUS`, `CREW`, `EST_HOURS` | Match, last action, hour medians, backlog. |
| `SIMULATED_crews_calendar.csv` | `CREW`, `CREW_SIZE`, `HOURS_PER_WEEK_AVAILABLE`, `CAN_DO`, `CANNOT_DO`, `WINTER_RESTRICTION`, `BOOKED_THROUGH` | Slots. |
| `PUBLIC_storm_events.csv` | `EVENT_TYPE`, `CZ_TYPE`, `CZ_NAME`, `BEGIN_DATE_TIME`, `BEGIN_LOCATION` | Flood match by name. |
| `DERIVED_projects.csv` | `description`, `project_id`, `project_status` | Last action, only when the BDEPT appears in the text. |

`OWNER_022`: 01 state highway, 03 town or township, 04 city or municipal, 21 other state agency. Small Bridge eligibility uses 03 and 04 only.
