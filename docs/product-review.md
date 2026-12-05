# Product review

Three passes on the same desk, 5 Dec 2026. The page under review is `app/index.html`. Numbers are from this run: 235 of 307 findings have no matching work order, the median wait for a match is 312.5 days, and a closed work order in the log takes 16 days.

## 1. District engineer, dispatcher, project manager

What was in the way

- The raised card asked for a decision and, in the same view, showed every extracted field, four fact boxes, a sparkline, and the score parts. A person clearing six cards had to ignore most of it.
- Approve stayed disabled after the verification box was checked. An empty `data-verify` attribute was treated as false. That is fixed.
- Date, district, name, and crew rate sat in a row above the work. Useful, and also the first thing the eye hit.
- The day batch already stops at one bridge. The cleared screen was easy to miss because the card above it was so tall.

What we changed

- The card now carries the decision: what is wrong, which bridge, how many people cross it, one question, hours, verify, approve / defer / escalate. Budget left, cost, crew slot, and last action are one line. The rest is “Why and source.”
- The first card says, in a sentence, why it is first.
- The project-manager view opens with one sentence: 235 findings, 312.5 days to a matching order, 16 days to close an order that exists, and what this sitting has committed.

Still open

- Signing-as, the as-of date, and the rate are still on the page, under the role switch. Hiding them would save a glance and cost a confused demo. Left visible on purpose.
- Defer still needs a reason typed on the card. That is the audit rule, not a leftover field.

## 2. Explainability

What was thin

- The score number was on the card. The sentence that ties it to columns was only in the sheet, and only if you knew to open it.
- “SCOUR · NOWO · CONTRACT” is accurate and opaque.

What we changed

- The first card states the triggers in words and names the columns: `LOWEST_RATING`, `ADT_029`, `DETOUR_KILOS_019`, `YEAR_BUILT_027`.
- The sheet keeps the four bars, the NOAA row (zone or county name, not a FIPS code), each cost line with its pay item, and the work-order or inspection date with its file.
- KPI tiles name the file. The 235 is `SIMULATED` reports matched to `SIMULATED_work_orders.csv` on bridge, `WORK_TYPE`, and `DATE_OPENED`.

Still open

- Later cards in the batch do not repeat the full “why first” sentence. They show the trigger words. The sheet has the sentence for every card.

## 3. Selling this to a government owner

Fit

- A person signs every approve, defer, and escalate. Defer and escalate require a reason. The CSV is time, role, who, finding, action, reason. The page does not send it.
- Simulated findings, orders, and crews are labeled. NBI ratings, storms, and bid prices are named as public.
- There is no account, no personal data, and no write-back to a work-order system. Procurement can pilot it as a review aid beside the system of record.
- The one-line value, now on the project-manager view: 235 findings never became a work order. Where a match exists, the median wait is 312.5 days. A closed order in this log takes 16 days.

Pilot

- District 1, one week, as-of 5 Dec 2026. Start on A-13-001 Ashfield: critical scour after the 29 Jul 2026 flood, no matching order. The engineer verifies the sentence, types hours (the log has none for scour), and approves. The order appears for the crew only after that, on D1-CONTRACTOR, not before the day after `BOOKED_THROUGH`. Export the CSV. That file is the pilot record.

What we did not claim

- We did not invent staff hours saved. The sourced pair is 312.5 days versus 16 days. The dollars on a card are bid-tab materials plus the labeled $43.05 crew rate, and only when the units match.
