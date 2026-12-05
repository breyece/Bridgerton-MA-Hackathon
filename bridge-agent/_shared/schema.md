# Artifact schema - canonical JSON and generated Markdown

All run IDs use lowercase kebab-case. All dates are ISO 8601; report pages are
1-based. Hashes are SHA-256. Missing quantities are null, never invented zeros.

| Artifact | Required contents |
| --- | --- |
| input.json | run_id, structure_number, as_of, report/prior source path + hash, source catalog entries, immutable input hashes |
| inventory.json | one source-bound inventory row subset, including ownership |
| history.json | last three available years, joined through CURRENT_STRUCTURE_NUMBER_008 |
| work-orders.json | same-bridge simulated records opened by as_of |
| crews.json | same-district simulated crew rows |
| findings.json | current and optional prior extraction records |
| reconciliation.json | one comparison per finding, missing prior findings, warnings and work-order context |
| proposal.json | awaiting-engineer-review, sorted actions, warnings, dispatch_permitted false, estimated_cost null; weather screening with recommendations, cited exact storm rows, location matching, source hashes and coverage caveats |
| check.json | dependencies and canonical artifact hashes, checked_at |
| decision.json | reviewer, decision, rationale, recorded_at, packet_sha256, dispatch_permitted false |

An extraction record contains structure_number, inspection_date, provenance,
method and findings. Each finding contains id, component, description, quantity,
severity, urgency, classification and evidence. Evidence contains page + quote,
and bbox [x0, y0, x1, y1] for the structured adapter. Classification is either
report-stated or requires-engineer. Finding IDs are local to the report.
Public classified findings include classification_evidence: item, raw code,
source (component-table, member-table or explicit-remark), page, quote and
optional bbox. Conflicting codes retain their evidence and classification_note,
with Unclassified severity/urgency. Extraction text_extraction records native-text
or macos-vision-ocr; OCR includes original, helper and derived PDF hashes.
OCR quotes are recognized text and evidence.text_method is ocr. Originals stay
unchanged; evidence coordinates are checked against the derived text layer and
displayed on the original image. Missing dates never fall back to footer dates.

Rules are authoritative in rules.json; stage contracts link to this schema.
Generated Markdown and the queue are rebuilt from canonical JSON. Never edit
a pass marker or generated view to bypass a failed stage. Changes to sources,
canonical artifacts, contracts, implementation or machine rules invalidate checks.
