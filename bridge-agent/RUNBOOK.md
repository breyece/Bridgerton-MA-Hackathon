# Bridge review agent - run and review

A local, file-based implementation of the three-stage Bridges recommendation,
using the project-installed **icm-architect** skill. No model API key is needed.
The agent reads its contracts; Python scripts execute the repeatable extraction,
comparison and proposal rules. This is a working rules-based baseline, with no
LLM calls or hidden model reasoning.

## Open the browser workbench

From the repository root:

```sh
python3 bridge-agent/_tools/server.py
```

Open `http://127.0.0.1:8765`. To choose another port, add `--port 8766`.
Stop the server with Ctrl+C. It binds only to this computer's loopback address.

The interface reads the same saved review packets as the CLI. You can search
and filter the queue, select a finding, preview or open its cited PDF, compare
the earlier report, inspect inventory history and view same-bridge work orders.
Select **Show reports** above the comparison to open both report pages together;
**Hide reports** closes both. Each starts with the full page visible and its exact
quote highlighted, with independent Focus passage and zoom controls. Original PDF
opens the unchanged source. If no earlier finding matches, the previous report's
first page appears as context without a highlight. Other earlier findings retain
individual Show on report controls inside their expanded section.
The viewer uses saved PDF coordinates for structured tables and unique verbatim
text matches for public narratives. Multiple/absent matches are explained and
never assigned a guessed highlight. Page images render locally with Poppler's
`pdftoppm`, included in the same Poppler installation as `pdftotext`.
The New review form runs the three stages on a report from the supplied catalog.
The decision form requires a name, decision, rationale and acknowledgement of
reviewing the evidence. Its save writes the existing packet-bound decision to
disk and locks the review. No demo decision is recorded automatically.

No JavaScript build or package installation is required. The frontend uses local
HTML, CSS and JavaScript with the Python HTTP API. All records stay on this
computer; localhost origin and per-session request checks protect write actions.

## Start the five-bridge demonstration

Requirements: Python 3.10+ and Poppler's `pdftotext`. On macOS, install Poppler
with `brew install poppler` if the command is unavailable. No Python packages
need installing. Run from this folder:

```sh
python3 _tools/bridge.py demo --as-of 2026-12-05
python3 _tools/bridge.py index
```

The checked-in demo packets already exist. To create an additional batch, use
`--prefix demo2`; existing reviews are never overwritten. Open the generated
[review queue](runs/_index.md), then a proposal. The five examples cover:

- Boston B-16-061: a simulated critical finding with earlier-cycle comparison.
- Boston B-16-117: a simulated special inspection compared with its routine report.
- Boston B-16-129: an older report with availability/seasonality constraints.
- Ashfield A-13-014: simulated findings on a town-owned bridge.
- Ashfield A-13-025: a real public report, with cited M-P and S-A classifications.

The reports, inventory, history, work orders, crews and historical NOAA flood events are used locally. Public
finding evidence stays public; simulated operational context stays labeled.
The provided datasets are a December 5, 2026 snapshot; earlier as-of dates are
rejected to avoid future knowledge. Later dates do not refresh source records.

## Weather-informed recommendations

The Weather-informed follow-up panel appears above the findings. It screens
Flood, Flash Flood and Coastal Flood events after the selected inspection and
ending by the review date. Nearby matches use a 10 km radius to NOAA event start
points; missing coordinates allow explicitly labeled county-only matches.
Recommendations ask an engineer to verify whether later inspection covered
potential flood exposure. Water crossings receive channel/foundation/scour review
context; other crossings receive drainage/approach context. Report severity and
urgent routing are preserved.

Expand Weather evidence and sources for verbatim narratives, dates, distances,
NOAA event links and View exact source row. The latter opens the saved CSV row,
record number, bridge location and source hashes from the validated packet.
Generated proposal.md contains the same recommendations and citations.

The storm file was downloaded December 3, 2026; its latest recorded event is
August 13, 2026. It is historical data with incomplete temporal/spatial coverage,
not live weather or a forecast. Matching does not establish damage or inundation;
absence of a match does not establish that flooding never occurred.

## Review a report

```sh
python3 _tools/bridge.py new my-review \
  --report ../data/bridges/docs/SIMULATED_inspection_reports/B-16-061_4RM_Boston_routine_2024-03-20.pdf \
  --as-of 2026-12-05
python3 _tools/bridge.py run my-review
python3 _tools/bridge.py status my-review
```

Or execute each stage separately:

```sh
python3 _tools/bridge.py extract my-review
python3 _tools/bridge.py reconcile my-review
python3 _tools/bridge.py recommend my-review
python3 _tools/bridge.py validate my-review
python3 _tools/bridge.py context my-review F005
```

`new` discovers the latest earlier supported report with the same filename
prefix, then verifies its identity and date from its contents. Use `--prior PATH`
to select an earlier report explicitly. No prior report means no temporal claim
that a defect is new. Historical ratings join on the current structure number.

Each stage saves canonical JSON, a generated Markdown view, `check.json` and
`check.md` under its run folder. A failed check stops advancement. Changes to
source bytes, run slices, canonical records, generated views, contracts, code or
machine rules invalidate checks. Rerun a stage to rebuild drafts; earlier-stage
reruns clear downstream drafts. A changed source/input snapshot requires a new run.

The `context` command prints just one finding, its evidence, comparison and action
for an agent to inspect without loading the entire workspace.

## Human decision

After a person reviews the packet, its sources and delivery constraints, they
can record their decision. Replace the placeholders with the actual reviewer
and their rationale:

```sh
python3 _tools/bridge.py decision my-review \
  --reviewer 'REVIEWER NAME' \
  --decision changes-requested \
  --rationale 'REVIEWER RATIONALE'
```

Decisions are `approved`, `changes-requested` or `rejected`. The decision is
bound to the packet hash and locks that review against reruns/overwrites.
Start a new review for revisions. No demo packet is preapproved. This is a local
self-attestation record; professional credentials are not authenticated.
Approval never dispatches a crew or changes an official work order.

## What the implementation can establish

- Supported simulated PDF tables: exact component, description, quantity,
  severity and urgency, with page and bounding-box evidence.
- Public MassDOT routine and special-member reports: cited remarks and explicit
  component deficiency codes, with separate classification citations. Blank or
  conflicting codes remain Unclassified. No severity is inferred from adjectives.
  These are candidates for engineer review, not an exhaustive assessment.
- Exact repeated findings, changed fields, newly documented findings, and prior
  findings absent from the current report whose resolution remains unknown.
- Same-bridge work-order context; no unsupported defect-to-ticket join.
- Engineer escalation for source-stated urgent findings; skill/owner checks and
  winter/booked-through lower bounds for routine crew candidates.

Image-only PDFs use local macOS Vision OCR when swiftc is available. The original
PDF stays unchanged; derived text PDFs are cached by source/helper hash under
`.cache/ocr`. OCR warnings stay visible and highlights use the original image.
Unreadable dates, bridge IDs or table cells stop for reviewed extraction. On
other platforms, supply an OCR text layer before review. Other report formats
may need an extraction adapter or a verified inventory match. Scoring
orders the review queue; it is not an engineering risk or safety model. There
is no repair-cost estimate or schedule allocation because scope/duration and
pay-item mappings are not established.

## Verify the implementation

```sh
python3 -m unittest discover -s tests -v
node --test tests/frontend.test.cjs
python3 -I _tools/links.py
python3 _tools/audit.py --output .cache/pdf-coverage.json
```

Tests exercise evidence tampering, public-report extraction, stage gates,
stale packets, missing prior findings, urgent escalation, winter restrictions,
ownership constraints and packet-bound decisions. Any approval in tests is
written only in a temporary fixture, never to a demo packet.
HTTP tests start a temporary localhost server; allow local socket access in a
sandboxed environment. They verify persisted decisions without modifying demos.
The Node tests check rendering, search/filter behavior, source previews and form
payloads in an isolated DOM stub; they are not a substitute for visual browser QA.

The catalog includes all 109 inspection PDFs (current, prior-cycle and scanned).
The audit checks all 118 bridge PDFs individually and identifies the nine
reference PDFs separately. A supported result means adapter/source checks passed,
not that every possible observation was extracted. The nine public records are
covered by cross-report tests; files outside the verified bridge inventory stop
with an identity explanation. Scan tests compare counts, dates, quantities and
severity/urgency with the independently supplied digital versions; unreadable OCR
fields remain explicitly blocked.

The skill's [MIT license](../.agents/skills/icm-architect/LICENSE) applies to the
copied link checker and adapted contract templates.
