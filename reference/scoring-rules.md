# Scoring rules

Priority = health (0–4) + exposure (0–2) + impact (0–2) + age (0–2). Maximum 10. Tuned on this 200-bridge set.

## Health

The worse of finding severity and the bridge’s lowest NBI rating.

| Signal | Points |
|---|---|
| Critical severity, or lowest rating ≤ 2 | 4 |
| Severe, or lowest ≤ 4 | 3 |
| Moderate, or lowest ≤ 5 | 2 |
| Minor, or lowest ≤ 6 | 1 |

## Exposure

| Signal | Points |
|---|---|
| Scour or undermining in the finding, or Item 113 ≤ 3, and a NOAA flood matched near the inspection | 2 |
| Item 113 is 4 or 5 and a near flood, or scour text alone, or a near flood alone | 1 |
| Otherwise | 0 |

No bridge in this set has Item 113 ≤ 3. A card must not call a code of 8 “scour critical”. The Ashfield demo is a finding, not an Item 113 hit. The NBI code on that bridge is 8.

A flood matches if `CZ_TYPE` is Z and `CZ_NAME` is the town’s NWS zone, or `CZ_TYPE` is C and `CZ_NAME` is the county name (FRANKLIN, not 011). “Near” means the report cites a date within 3 days of the event, or the event falls in the 5 days before the inspection through 60 days after.

## Impact

2 if ADT ≥ 40,000 or detour ≥ 8 km. 1 if ADT ≥ 8,000 or detour ≥ 3 km. Else 0. Columns `ADT_029` and `DETOUR_KILOS_019`.

## Age

Against the as-of year. 2 if the bridge is 80 or older (`YEAR_BUILT_027`). 1 if 50 or older. Else 0.

## Triggers, highest first

SCOUR, DROP (latest consecutive NBI years fell, and the drop year is 2020 or later), NOWO, CONTRACT (no mapped work type), WINTER (deck concrete or joint work, and the as-of date is inside Dec 1–Mar 31), GRANT (town owner, span 10–20 ft, Poor or posted, and no matching order).

Sort: state (Raised, Active, Watching, Resting, Closed), then trigger, then urgency (Immediate, ASAP, Prioritize, Schedule), then priority, then newer inspection first.

## Day batch

Raised cards only. Take whole bridges until the batch has at least 6 cards. Do not start another bridge once the batch already has 6, and do not start one that would push a batch of 4 or more past 8. The batch does not refill until the person asks for the next one.
