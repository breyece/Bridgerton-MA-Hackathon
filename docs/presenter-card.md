# Presenter card

Open the demo link in a fresh browser. Stay on Sample. Do not use Statewide in the three minutes.

Ticket to search: `north footing is hidden`
Bridge: A-13-020 Ashfield
Ticket: PUB-A-13-020#11
Page 5 of the public Apple Valley report.

## 0:00–0:25 The problem

"Inspection sentences pile up. The question is whether the work is already covered, and who has to decide next. This page keeps that decision on one machine. It does not sign in and it does not send anything."

Point at View as: Program manager - Overview & funding. "What needs my decision is at the top. The number is Critical or Urgent bridges still waiting on the dispatcher."

## 0:25–1:15 The real passage

Switch View as to Dispatcher - Inspection review. The name becomes Denzel Washington.

Search `north footing is hidden`. Open the row. Read the quote. "That sentence is from the town's own report, page 5. Open the report at this page."

"Item 113 is 4. FHWA says that is stable for the assessed scour condition, and protective action is still needed. It is not scour critical. The substructure rating is 4, Poor, and the bridge is posted. There is no public work-order feed for this sentence, so the status is unknown. The 235 of 307 figure is a match against simulated orders in the exercise files, not a count of neglected repairs."

## 1:15–2:20 One ticket, three people

Check I reviewed the evidence. Rationale: `Footing quote, page 5, hidden by design.`
Verify quote. "The ticket left this queue. The note names the ticket and Viola Davis."

View as Program manager. The same ticket is here once. Rationale: `Fund from district maintenance.` Approve and fund.

View as Engineer. "Hours are an estimate I type. The crew calendar is simulated." Type 6. Rationale: `Illustrative hours, simulated crew.` Keep calendar day.

## 2:20–3:00 The record

Export. "The CSV has the ticket id, the bridge id, who decided, the rationale, the time, and any linked order id. Refresh and it is still here. A second browser does not see it. Three people on one laptop can pass the machine. A pilot needs a shared file or a later shared store. We would measure minutes to reconcile one finding, and the share already tied to an existing order id."

If asked what the AI did: "Nothing live. Matching in the exercise set is a rule: same bridge, mapped work type, order opened on or after the inspection. A model check was not on this link. The dispatcher still confirms."

If asked which data are real: "The Ashfield sentence, the page, the NBI ratings, and item 113 are public. Crews, hours, and the 235 match are exercise data and labeled."

If asked whether three people can use it today: "Not from three machines. A second browser on this same link does not see the ticket. Three people pass one laptop, or one person exports the CSV and sends that file."

If asked what evidence you have that it saves time: "I only timed this page. I did not time the current process, so I cannot say it is faster. In one WebKit run of this script, search to Approve and fund was 15.4 seconds and 8 clicks."

## What that run measured

WebKit on https://rawcdn.githack.com/breyece/Bridgerton-MA-Hackathon/c4e7ad9/app/index.html after the host's Open the page click. Pauses were 55 ms per typed character, 700 ms before a click, and 1.2 s to look at a result. These are the click times, not the spoken three minutes.

- Problem, once the desk was visible: 1.2 s
- Passage, through the quote and the report link: 6.5 s
- Handoff, verify, fund, and schedule: 16.4 s
- Record, Day, refresh, and export: 3.1 s
- Click path in total: 28.1 s
- Search field to Approve and fund: 15.4 s, 8 clicks (search, the row, the evidence check, the rationale, Verify quote, View as program manager, the fund rationale, Approve and fund)

28.1 s of clicks fits inside the spoken 3 minutes, so no click was cut. The second WebKit window did not list the ticket the first window had scheduled. The CSV line kept the rationale `Footing quote, page 5, "hidden by design".` with the comma and the quotes, ticket `PUB-A-13-020#11`, and bridge id `A130200FMMUNNBI`.

## If you have ten extra seconds

Link an existing order on a second row: type an order id and a reason. Say one order can cover more than one finding, and the same pair is not stored twice.
