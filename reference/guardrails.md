# Guardrails

- An agent never sends a work order, never files one in an external system, and never marks an approval on a person’s behalf.
- A card leaves the dispatcher queue only after a person verifies the extraction and chooses Approve, Defer, or Escalate. Defer, Escalate, and “Not a finding” require a reason.
- The audit line is time, role, who, finding, action, reason. Export it as CSV. It stays on the machine.
- Simulated findings, work orders, and crews are labeled SIMULATED in the interface. OCR rows, when they exist, are labeled OCR and lower confidence.
- County FIPS and NOAA zone FIPS are not join keys. Storms match on the county name or the NWS zone name.
- Crew D1-BRG3 has work orders and no calendar row. Do not book it.
- Do not invent a labor rate other than the labeled estimate in `budgets.md`, and do not hide that the 1.50 factor is an assumption.
- Do not book a crew before the day after `BOOKED_THROUGH`, past `HOURS_PER_WEEK_AVAILABLE`, or into the winter ban for deck concrete or joint work.
