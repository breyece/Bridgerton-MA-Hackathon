# Frontend - inspect evidence and record a review

One job: present the saved review packets and collect a human decision.

## Inputs
- Working (this run): `../runs/` through the local review API.
- Reference (every run): `../_tools/server.py` for the API contract.
- Reference (every run): `../_shared/rules.md` for decision semantics.

Do NOT load arbitrary filesystem paths or call external services. Source content
is escaped before rendering, and only PDFs from the supplied bridge data pack
are served. Canonical artifacts remain owned by the Python workflow.

## Process
1. From the repository root run `python3 bridge-agent/_tools/server.py`.
2. Open the printed local URL. Search/filter the queue, inspect a finding and
   compare its sources, history and work-order context.
   One Show reports button opens both original pages in full-page view, with
   exact quotes highlighted. Hide reports closes both. Focus/zoom controls stay
   independent. Ambiguous matches remain unhighlighted. If no earlier finding
   matches, the previous report's first page is shown as unhighlighted context.
   Other earlier findings retain their individual source controls.
3. Inspect Weather-informed follow-up above the findings: flood events after the selected report, location matching, source narratives, NOAA links and exact CSV rows.
4. Create another review from the report catalog or record a named decision,
   rationale and evidence-review acknowledgement against the displayed packet.

## Outputs
- A human decision is written through the existing workflow into the run.
- Creating a review executes the existing three stages and rebuilds the queue.
- No browser-only decision store, crew dispatch or official work-order change.

## Check
HTTP integration tests verify source delivery, local request protection, packet
binding, real decision persistence and duplicate-decision rejection using only
temporary fixtures. Node tests exercise rendering, filters, previews and form
payloads in an isolated DOM stub. JavaScript syntax is checked with Node. Browser review is
performed when the computer-use host is available.

## Visual direction

An inspection workbench with a severity-ordered queue. Reviewing a bridge uses
a compact navigation rail and a horizontal finding selector, reserving the page
width for the proposed action and report comparison. Current source evidence and What changed sit
side by side on wider screens and stack below 1000px. Shared grid rows align
headings, quote blocks, metadata, controls, report frames and bottom edges. Both
columns use the same citation component; comparison explanations sit below the
report views so they cannot offset shared elements. Proposed next step stays
above them. The duplicate finding description stays in the source quote; the
summary carries component, severity and quantity. Comparison explanations expand
on request when earlier evidence is available. Avenir Next provides a readable
type hierarchy.
Deep harbor green #163c42 anchors the workspace; canvas #f5f7f8, ink #183340,
action green #236556, urgency red #a92f42 and amber #955017 carry distinct roles.
Alignment is left-based; source quotes and decision controls take precedence over
decorative charts or marketing content. Mobile finding selection scrolls
horizontally; modal forms use native validation and focus containment.
