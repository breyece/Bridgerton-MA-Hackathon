# Statewide stress test

Measured 5 Dec 2026 on `app/stress.html`. The inventory is the FHWA National Bridge Inventory for Massachusetts, state code 25. Sources, row counts, and the download date are in `reference/nbi-statewide.md` and `stages/09-stress-test/`. Nothing in that file is synthetic. The 235 findings-with-no-work-order figure is the simulated 200-bridge sample only. It is not recomputed here.

## What was loaded

| Source | Result |
| --- | --- |
| https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/MA25.txt | 5,311 records, 5,310 unique structure numbers. `N100108PDDOTNBI` appears twice. Downloaded 2026-12-05. |
| https://www.fhwa.dot.gov/bridge/nbi/2024/delimited/MA24.txt | 5,296 records. Same day. |
| https://api.weather.gov | 270 of 270 distinct 0.1 degree cells returned a forecast. No cell failed. |
| MassDOT ArcGIS Bridges count query | HTTP 200, `count` 571. Attributes were not downloaded. This is not a work-order file. |

Watch rows are real codes: Poor, posted or closed, scour item 113 at 3 or below, or a lowest component rating of 4 or below. That is 992 rows. It is not a count of findings without a work order.

## Performance

Timed in headless Chrome on the page before the later sparkline and badge commits. File then was 1,894,907 bytes and loaded in 135 ms. The current `app/stress.html` is 2,089,976 bytes. The table still draws the first 400 of 992 rows.

| Action | Result |
| --- | --- |
| Show the queue | 25 ms, 400 rows drawn |
| Sort by the cost tile | 38 ms |
| Search "Ashfield" | 56 ms, 4 rows |
| 15 work-order requests, re-querying rows | 15 succeeded. Saved state was 64 KB |
| Browser storage | A probe write failed just past 5,000,000 bytes. The 15 requests did not get close |
| Help on keyboard focus | The note was displayed (`display: block`). 18 help marks on that screen |
| Day theme | The page switched to day |
| CSV | Header plus the request line, role Dispatcher |

Budget left showed $2,281,766. That is District 1 maintenance $366,819 plus District 6 $1,914,947, and nothing had been scheduled. Independent sum matches. Eight hours of labor at the $43.05 rate showed $230–$431. Independent math: low is 8 × (43.05 / 1.50), high is 8 × 43.05 × 1.25.

## Failures

| What | How reproduced | Severity | State |
| --- | --- | --- | --- |
| Search ignored the structure number | Searching `A130010` returned no rows | High | Fixed. Search now includes the structure number |
| Statewide rows were labeled as missing work orders | The no-work-order tile used the sample field, which is null on this file | High | Fixed. The tile says Poor, posted, or scour |
| A missing crew said "needs hours" | Request on an Ashfield row, then look at the calendar line | Medium | Fixed. The panel says there is no crew calendar for that district |
| Schedule cannot finish on the statewide page | Same Ashfield row. Crews were not embedded, because the only calendars are simulated and cover District 1 and District 6 | High | Open. No public crew file was found |
| Help opened on hover but not on focus | Focus the ? mark | Medium | Fixed. Focus shows the note |
| 236 forecast cells were missing on the first pass | Cells outside the 200-bridge sample | Medium | Fixed. A later fetch got all 270, with zero failures |
| MassDOT bridge attributes and any work-order feed | The count query returned 571. The feature layer was not downloaded | High | Open. Not invented |
| One structure number is duplicated | `N100108PDDOTNBI` has two 2025 rows | Low | Open. The desk keeps one |
| localStorage caps near 5 MB | A probe write failed past 5,000,000 bytes | Low | Open. Fifteen real requests used 64 KB |

Null component ratings: 0. Missing latitude or longitude: 0. Culverts with a numeric item 62: 340. Posted, closed, or restricted (item 41 in P, K, R, B, D, E): 670.

## Ashfield at statewide scale

All 13 Ashfield structures from the event sample are in the 2025 file. A-13-001 (`A130010KBDOTNBI`) is Fair, open, scour item 113 = 8, lowest rating 6. It is not in the 992-row watch list. The simulated scour sentence lives only in `app/index.html`.

The statewide path that was clicked: search Ashfield, open A-13-014 (posted, item 41 P). The quote is the NBI codes, not an inspection sentence. Request wrote DESK-0001. Schedule stayed off, with the no-crew reason. The row's weather line was rain on 12-06, from the embedded NWS snapshot. A suggestion does not move the date, and these NBI rows are not paint, seal, or joint work, so the desk does not offer a different day.

A-13-020 is the Ashfield row that is Poor, posted, scour 4, lowest 4.

## How this helps a district bridge engineer manage the week

The public file can tell a District 1 engineer that 83 bridges in the district are Poor, out of 501 Poor bridges in the state. District 6 has 78. Item 113 is 3 or below on 121 bridges statewide. The 200-bridge sample had none. 670 bridges are posted, closed, or restricted. From 2024 to 2025, 299 of 5,277 bridges with a rating in both years dropped their lowest component rating.

NBI item 96, stored in thousands of dollars, sums to about $6.86 billion on the 501 Poor bridges. That is a published improvement cost, not a work-order estimate. The program manager can see the two district maintenance pots, $2,281,766 together, and that none of it is scheduled in this browser. They still cannot see which inspection sentences have no work order, because Massachusetts has not published that join. The desk refuses to invent it.

Weather is on the row. For the Ashfield posted bridge it said rain on 6 Dec 2026. The person chooses the day. The desk does not book it.

## Teammate work adapted here

Anika's `bridge_prediction_analytics` branch is a 200-bridge condition atlas. The rating history file is the same bytes as the event file. The desk uses it for a sparkline and the flat-year sentence. Her dashboard layout was not copied.

Maurice's `maurice-prototype` branch is a five-bridge review agent. The desk takes the quote-and-page citation, the four reconciliation labels, the locked decision with a rationale, the engineer path for Critical/Severe/Immediate work, and the PUBLIC / DERIVED / SIMULATED / ESTIMATE badges. His simulated packets were not loaded as findings.

`flood-bridge-prediction` is still the initial commit.

## Review comments

Commit comments, pull-request review comments, and the PR conversation were empty when checked on 5 Dec 2026. There was no thread to answer.

## Judging fit

Self-assessment against the Grokathon weights. Not a judge's score.

| Criterion | Weight | Read | Top gap |
| --- | --- | --- | --- |
| Owner impact | 30 | A district engineer can see the Poor, posted, and scour-critical bridges, the flat rating history, and a budget that moves only after a person schedules. The sample desk shows 235 of 307 text findings with no matching work order. | There is still no public work-order feed, so the week cannot be closed against real orders. |
| Works on the data | 25 | NBI 2024 and 2025, NWS forecasts, bid-based cost ranges, and the event files are real and cited. Simulated findings stay labeled. | Nine public inspection PDFs are listed, not parsed into the queue. The MassDOT layer was a count of 571, not a download of attributes. |
| Creativity and execution | 25 | Two-step request and schedule, weather that suggests and does not move the date, cost as a range, and three roles on one page. | It is a desk, not a prediction. The rating line shows the past. It does not forecast the next drop. |
| Adoptable in government | 20 | Nothing is sent. A named person reviews the quote, writes a rationale, and the line locks. CSV is the handoff. | Crew dates and the 235 gap depend on simulated files. A state team cannot book a real crew from this page. |
