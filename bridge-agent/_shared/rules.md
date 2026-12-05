# Review rules - evidence before action

## Provenance and identity

Report content must identify exactly one structure in the inventory. A filename
only narrows prior-report discovery; it never proves identity. A prior report
must match the bridge and predate the current report. Every finding cites a
1-based PDF page and a verbatim quote. Synthetic table quotes also carry a
bounding box; tall rotated watermark letters are excluded during extraction.
Source bytes and run input slices are bound with SHA-256 hashes.

PUBLIC means an original report. DERIVED describes inventory/history processing.
SIMULATED findings, crews and work orders retain their labels throughout.
A public report's findings can coexist with simulated work-order context;
PUBLIC does not make the entire packet an official assessment.

## Reconciliation

Exact normalized component + description matches identify repeated findings.
Changed quantity, severity or urgency gives a changed finding. Unmatched current
findings are newly documented, not necessarily newly developed. Absent prior
findings remain resolution unknown. Explicit repaired/replaced text requires
engineer confirmation, not automatic closure. No semantic defect-to-ticket
matching is claimed: no such join key exists in the supplied work orders.
History joins on CURRENT_STRUCTURE_NUMBER_008, never the historical ID.

## Attention and delivery

Severity and urgency order live in rules.json; they prioritize review, not safety
or failure probability. Public findings use only explicit, item-matched MassDOT
deficiency codes (M=Minor, S=Severe, C-S/C-H=Critical; I=Immediate, A=ASAP,
P=Prioritize). Code evidence retains its own page, quote and table region.
Codes apply to the cited component, not a newly inferred defect rating. Absent
or conflicting codes remain Unclassified; narrative quantities remain unknown.
OCR text is recognized evidence, requires comparison with the original image,
and may be incomplete. Unreadable identity, dates or table cells stop extraction.
Critical/Severe or Immediate/ASAP findings go directly to
engineer review and never wait for a booked maintenance crew. Inventory ratings
and local finding severity have different scales; juxtaposition is a review
prompt, not proof that either source is wrong. Source dates remain visible.

Routine resources are suggested only for a matched skill and state-owned bridge.
Structural or ambiguous work requires scope review. Town/other ownership requires
owner confirmation. Crew dates are lower bounds after BOOKED_THROUGH and winter
restrictions, not allocations. No duration, cost, capacity consumption, dispatch,
bridge closure or load restriction is inferred. Real bid prices remain unused
until a defensible repair scope and pay-item mapping exist.

## Historical weather context

Recommendation-stage screening uses PUBLIC_storm_events.csv and its SOURCES.csv
entry, with both files bound in the technical check. Bridge coordinates, crossing
and scour code come from the already source-verified inventory CSV. The proposal
saves the exact cited CSV rows, data-record numbers, source hashes, event links,
match method and distance. This derived output does not change run input snapshots.

Flood, Flash Flood and Coastal Flood events must begin strictly after the selected
report date and end by the review date. NBI DMS coordinates are converted to decimal
degrees; a 10 km great-circle radius applies to NOAA event start points. This is a
screening parameter, not a flood footprint or engineering threshold. Missing usable
coordinates permit only a same-county match for county-coded events, never weather
zones. County matches request location verification. Nearby events prompt review
of possible follow-up coverage: channel/foundations/scour for water crossings,
drainage/approaches for other crossings. Later inspections may exist.

Weather context never changes source-stated severity or delays urgent escalation.
No flood record proves bridge damage; no match proves absence of flooding. This
is the historical supplied pack, not live weather or a forecast. Display the latest
recorded event date and download date without implying complete coverage. Cite up
to five most recent events per match type and report the total matches.

## Checks and human sign-off

Each stage stops when its predecessor's source/artifact bindings fail. Re-running
an earlier stage invalidates downstream drafts. A named human can approve,
request changes or reject, with rationale bound to the exact packet hash.
This local prototype records a self-attested review, not authenticated credentials.
The decision never dispatches work and cannot be overwritten; start a new run.
