#!/usr/bin/env python3
"""Bridge inspection-to-action CLI. Python standard library + Poppler only."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from extraction import ReviewError, extract, normalize, verify_evidence
from weather import screen_weather

ROOT = Path(__file__).resolve().parent.parent
REPO = ROOT.parent
DATA = REPO / "data" / "bridges"
STAGES = ("01_extract", "02_reconcile", "03_recommend")
ARTIFACTS = ("findings.json", "reconciliation.json", "proposal.json")


def read_json(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError) as exc:
        raise ReviewError(f"Cannot read {path}: {exc}") from exc


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def object_digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def relative(path, base):
    return Path(os.path.relpath(Path(path).resolve(), Path(base).resolve())).as_posix()


def source_ref(path, base):
    return {"path": relative(path, base), "sha256": digest(path)}


def resolve_ref(ref, run):
    path = (run / ref["path"]).resolve()
    if not path.is_file() or digest(path) != ref["sha256"]:
        raise ReviewError(f"Source changed or missing: {ref['path']}. Start a new review.")
    return path


def rows(filename):
    with (DATA / filename).open(newline="") as handle:
        return list(csv.DictReader(handle))


def today():
    return datetime.now(ZoneInfo("America/New_York")).date().isoformat()


def utc_now():
    from datetime import timezone
    return datetime.now(timezone.utc).isoformat()


def validate_run_id(value):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,79}", value):
        raise ReviewError("Run ID must be 1-80 lowercase letters, numbers or hyphens.")
    return value


def run_path(value):
    # An absolute path is useful for isolated tests; the CLI only accepts run IDs.
    path = value if isinstance(value, Path) else ROOT / "runs" / validate_run_id(value)
    if not (path / "input.json").is_file():
        raise ReviewError(f"No initialized review at {path}.")
    return path


def validate_sources(run):
    manifest = read_json(run / "input.json")
    for ref in manifest["sources"].values():
        resolve_ref(ref, run)
    for key in ("report", "prior_report"):
        if manifest.get(key):
            resolve_ref(manifest[key], run)
    for filename, sha in manifest["input_digests"].items():
        if digest(run / filename) != sha:
            raise ReviewError(f"Run input {filename} changed. Start a new review instead of mixing snapshots.")
    return manifest


def previous_report(path, inventory, structure_number, current_date):
    prefix = path.name[:12]
    candidates = []
    for folder in (DATA / "docs" / "SIMULATED_inspection_reports_prior", DATA / "docs" / "SIMULATED_inspection_reports"):
        # A filename narrows the search; the content must still establish identity.
        for candidate in folder.glob(f"{prefix}*.pdf"):
            if candidate.resolve() == path.resolve():
                continue
            record, _ = extract(candidate, inventory)
            if record["structure_number"] == structure_number and record["inspection_date"] < current_date:
                candidates.append((record["inspection_date"], candidate))
    if not candidates:
        return None
    candidates.sort(key=lambda x: (x[0], x[1].name), reverse=True)
    if len(candidates) > 1 and candidates[0][0] == candidates[1][0]:
        raise ReviewError("Multiple prior reports share the latest date; select --prior explicitly.")
    return candidates[0][1]


def initialize(report, run_id, as_of, prior=None, runs_dir=None):
    validate_run_id(run_id)
    date.fromisoformat(as_of)
    if as_of < read_json(ROOT / "_shared" / "rules.json")["snapshot_date"]:
        raise ReviewError("The bundled data is a 2026-12-05 snapshot; earlier as-of dates would use future knowledge.")
    report = Path(report).resolve()
    if not report.is_file() or report.suffix.lower() != ".pdf":
        raise ReviewError("--report must identify an existing PDF.")
    inventory = rows("DERIVED_bridges.csv")
    current, _ = extract(report, inventory)
    if current["inspection_date"] > as_of:
        raise ReviewError("Inspection date is later than the review's as-of date.")
    if prior:
        prior = Path(prior).resolve()
    else:
        prior = previous_report(report, inventory, current["structure_number"], current["inspection_date"])
    if prior:
        earlier, _ = extract(prior, inventory)
        if earlier["structure_number"] != current["structure_number"] or earlier["inspection_date"] >= current["inspection_date"]:
            raise ReviewError("Prior report must be for the same bridge and strictly earlier.")
    run = (runs_dir or ROOT / "runs") / run_id
    if run.exists():
        raise ReviewError(f"Review already exists: {run_id}. Choose a new ID; existing reviews are never overwritten.")
    shutil.copytree(ROOT / "_templates" / "run", run)
    bridge = next(r for r in inventory if r["STRUCTURE_NUMBER_008"] == current["structure_number"])
    history = [r for r in rows("DERIVED_rating_history.csv") if r["CURRENT_STRUCTURE_NUMBER_008"] == current["structure_number"] and int(r["NBI_YEAR"]) <= int(as_of[:4])]
    history.sort(key=lambda r: int(r["NBI_YEAR"]))
    history_keys = ("NBI_YEAR", "CURRENT_STRUCTURE_NUMBER_008", "STRUCTURE_NUMBER_008", "LINK_METHOD", "DECK_COND_058", "SUPERSTRUCTURE_COND_059", "SUBSTRUCTURE_COND_060", "CULVERT_COND_062")
    inputs = {
        "inventory.json": {k: bridge[k] for k in ("STRUCTURE_NUMBER_008", "TOWN", "FACILITY_CARRIED_007", "HIGHWAY_DISTRICT_002", "BRIDGE_CONDITION", "LOWEST_RATING", "ADT_029", "DETOUR_KILOS_019", "OWNER_022", "MAINTENANCE_021", "DECK_COND_058", "SUPERSTRUCTURE_COND_059", "SUBSTRUCTURE_COND_060")},
        "history.json": [{k: r.get(k, "") for k in history_keys} for r in history[-3:]],
        "work-orders.json": [r for r in rows("SIMULATED_work_orders.csv") if r["STRUCTURE_NUMBER_008"] == current["structure_number"] and r["DATE_OPENED"] <= as_of],
        "crews.json": [r for r in rows("SIMULATED_crews_calendar.csv") if r["CREW"].startswith(f"D{int(bridge['HIGHWAY_DISTRICT_002'])}-")],
    }
    # Status is reconstructed as of the review date, not from later closures.
    for order in inputs["work-orders.json"]:
        if order["DATE_CLOSED"] and order["DATE_CLOSED"] > as_of:
            order.update(STATUS="Open", DATE_CLOSED="", ACTUAL_HOURS="")
    for name, value in inputs.items():
        write_json(run / name, value)
    manifest = {
        "schema_version": 1, "run_id": run_id, "structure_number": current["structure_number"],
        "as_of": as_of, "created_at": utc_now(), "report": source_ref(report, run),
        "prior_report": source_ref(prior, run) if prior else None,
        "sources": {name: source_ref(DATA / name, run) for name in (
            "DERIVED_bridges.csv", "DERIVED_rating_history.csv", "SIMULATED_work_orders.csv", "SIMULATED_crews_calendar.csv")},
        "input_digests": {name: digest(run / name) for name in inputs},
    }
    write_json(run / "input.json", manifest)
    (run / "CONTEXT.md").write_text(
        "# Bridge review - route this run\n\n"
        f"Run `{run_id}`. Identity and source snapshots: [input](input.json).\n\n"
        "1. [Extract](01_extract/CONTEXT.md).\n2. [Reconcile](02_reconcile/CONTEXT.md).\n"
        "3. [Recommend](03_recommend/CONTEXT.md), then stop for human review.\n\n"
        "Status is derived from stage output files and verified checks.\n"
    )
    # Render the copied contracts with paths appropriate to this location.
    for stage in STAGES:
        contract = run / stage / "CONTEXT.md"
        text = contract.read_text().replace("{workspace}", relative(ROOT, contract.parent))
        contract.write_text(text)
    return run


def dependencies(run, index):
    paths = [run / "input.json", ROOT / "_shared" / "rules.json", ROOT / "_tools" / "bridge.py", ROOT / "_tools" / "extraction.py", run / STAGES[index] / "CONTEXT.md"]
    paths += [ROOT / "_shared" / name for name in ("rules.md", "schema.md")]
    paths += [ROOT / "_tools" / name for name in ("pdf_source.py", "ocr.swift")]
    paths += [run / name for name in ("inventory.json", "history.json", "work-orders.json", "crews.json")]
    if index == 2:
        paths += [ROOT / "_tools" / "weather.py", DATA / "PUBLIC_storm_events.csv", DATA / "SOURCES.csv"]
    for earlier in range(index):
        paths += [run / STAGES[earlier] / "output" / name for name in (ARTIFACTS[earlier], "check.json", "check.md")]
    return {relative(path, run): digest(path) for path in paths}


def save_stage(run, index, record, markdown):
    output = run / STAGES[index] / "output"
    write_json(output / ARTIFACTS[index], record)
    (output / ARTIFACTS[index].replace(".json", ".md")).write_text(markdown)
    proof = {"dependencies": dependencies(run, index), "artifact_sha256": digest(output / ARTIFACTS[index]),
             "view_sha256": digest(output / ARTIFACTS[index].replace(".json", ".md")), "checked_at": utc_now()}
    write_json(output / "check.json", proof)
    (output / "check.md").write_text("pass\n\nSource and artifact checks passed. This is a data validation check, not engineering approval.\n")


def require_stage(run, index):
    validate_sources(run)
    if index:
        require_stage(run, index - 1)
    output = run / STAGES[index] / "output"
    if not (output / "check.md").is_file() or ((output / "check.md").read_text().splitlines() or [""])[0] != "pass":
        raise ReviewError(f"{STAGES[index]} has no passing check.")
    proof = read_json(output / "check.json")
    if (proof["dependencies"] != dependencies(run, index)
            or proof["artifact_sha256"] != digest(output / ARTIFACTS[index])
            or proof["view_sha256"] != digest(output / ARTIFACTS[index].replace(".json", ".md"))):
        raise ReviewError(f"{STAGES[index]} is stale or was edited after validation; rerun that stage.")
    record = read_json(output / ARTIFACTS[index])
    if index == 0:
        manifest = read_json(run / "input.json")
        for key, source in (("current", "report"), ("prior", "prior_report")):
            if record.get(key):
                verify_evidence(record[key], resolve_ref(manifest[source], run))
    return record


def clear_downstream(run, index):
    for stage in STAGES[index:]:
        output = run / stage / "output"
        for path in output.iterdir():
            if path.is_file() and path.name != ".gitkeep":
                path.unlink()


def citation(run, output, source_key, page):
    manifest = read_json(run / "input.json")
    path = (run / manifest[source_key]["path"]).resolve()
    return f"[{manifest[source_key]['path'].split('/')[-1]}, p. {page}]({relative(path, output)}#page={page})"


def md_header(title, provenance):
    return f"---\nstatus: draft\nprovenance: {provenance}\n---\n\n# {title}\n\nGenerated view of the JSON beside this file; edit the implementation and rerun to change the result.\n\n"


def extract_stage(run):
    manifest = validate_sources(run)
    inventory = rows("DERIVED_bridges.csv")
    current, _ = extract(resolve_ref(manifest["report"], run), inventory)
    prior = None
    if manifest["prior_report"]:
        prior, _ = extract(resolve_ref(manifest["prior_report"], run), inventory)
    if current["structure_number"] != manifest["structure_number"]:
        raise ReviewError("Report identity differs from initialized review.")
    if prior and (prior["structure_number"] != current["structure_number"] or prior["inspection_date"] >= current["inspection_date"]):
        raise ReviewError("Prior report identity/date is not valid for this review.")
    for record, ref in ((current, manifest["report"]), (prior, manifest["prior_report"])):
        if record:
            verify_evidence(record, resolve_ref(ref, run))
    clear_downstream(run, 0)
    output = run / STAGES[0] / "output"
    text = md_header(f"Findings - {current['structure_number']}", current["provenance"])
    text += f"Report date: {current['inspection_date']}. Adapter: `{current['method']}`.\n\n"
    for finding in current["findings"]:
        text += f"## {finding['id']} - {finding['component']}\n\n{finding['description']}\n\n"
        text += f"Severity: **{finding['severity']}**. Urgency: **{finding['urgency']}**. Quantity: {finding['quantity'] or 'not extracted'}.\n\n"
        text += f"Evidence: {citation(run, output, 'report', finding['evidence']['page'])}.\n\n"
        for code in finding.get("classification_evidence", []):
            text += f"Report deficiency code **{code['code']}**, item {code['item']} ({code['source']}): {citation(run, output, 'report', code['page'])}.\n\n"
    save_stage(run, 0, {"current": current, "prior": prior}, text)


def finding_key(finding):
    return (normalize(finding["component"]).casefold(), normalize(finding["description"]).casefold())


def reconcile_record(extracted, inventory, history, work_orders, as_of, rules):
    current, prior = extracted["current"], extracted["prior"]
    earlier = {finding_key(f): f for f in prior["findings"]} if prior else {}
    seen = set()
    changes = []
    for finding in current["findings"]:
        key = finding_key(finding)
        seen.add(key)
        match = earlier.get(key)
        if not prior:
            change = "no-prior-report"
        elif not match:
            change = "newly-documented"
        elif any(finding[k] != match[k] for k in ("quantity", "severity", "urgency")):
            change = "changed"
        else:
            change = "repeated"
        if re.search(r"\brepaired\b|\breplaced\b", finding["description"], re.I):
            change = "reported-repair-needs-confirmation"
        changes.append({"finding_id": finding["id"], "change": change, "prior_finding_id": match["id"] if match else None})
    missing = [{"prior_finding_id": f["id"], "description": f["description"], "state": "not-mentioned-resolution-unknown", "evidence": f["evidence"]} for key, f in earlier.items() if key not in seen]
    warnings = []
    if any(f["severity"] in {"Critical", "Severe"} for f in current["findings"]) and inventory["BRIDGE_CONDITION"] in {"F", "G"}:
        warnings.append("Report contains a severe/critical local finding while the 2025 inventory is Fair/Good. Compare the source dates and component evidence; these rating scales are different and this does not establish a contradiction.")
    age = (date.fromisoformat(as_of) - date.fromisoformat(current["inspection_date"])).days
    if age > rules["report_age_warning_days"]:
        warnings.append(f"Report is {age} days old as of {as_of}; verify current conditions before using it for a present-day decision.")
    if not prior:
        warnings.append("No previous report was available; findings cannot be called new defects.")
    if current["provenance"] == "SIMULATED":
        warnings.append("Inspection findings are SIMULATED, not real conditions of this bridge.")
    else:
        warnings.append("Public extraction is a set of cited candidates, not an exhaustive engineering assessment. Explicit deficiency codes apply to the cited component; absent or conflicting codes remain Unclassified. Quantities and current repair status require engineer review.")
    if current.get("text_extraction", {}).get("method") == "macos-vision-ocr":
        warnings.append("This report was read with local OCR. Recognized text and classifications may contain errors; compare the highlighted regions with the original scanned image before deciding.")
    if inventory["OWNER_022"] != "01":
        warnings.append(f"Inventory owner code is {inventory['OWNER_022']}, not State Highway Agency (01). Confirm owner and delivery responsibility before using a MassDOT crew.")
    open_orders = [r for r in work_orders if r["STATUS"] != "Closed"]
    return {"structure_number": current["structure_number"], "provenance": current["provenance"],
            "changes": changes, "not_mentioned": missing, "warnings": warnings,
            "inventory": inventory, "history": history, "open_work_orders": open_orders,
            "closed_work_order_count": len(work_orders) - len(open_orders),
            "work_order_note": "SIMULATED. No defect-to-work-order identifier exists. Same-bridge orders are context only; closed orders do not prove a finding was repaired."}


def reconcile_stage(run):
    extracted = require_stage(run, 0)
    manifest = read_json(run / "input.json")
    rules = read_json(ROOT / "_shared" / "rules.json")
    record = reconcile_record(extracted, read_json(run / "inventory.json"), read_json(run / "history.json"), read_json(run / "work-orders.json"), manifest["as_of"], rules)
    if len(record["changes"]) != len(extracted["current"]["findings"]):
        raise ReviewError("Reconciliation dropped a finding.")
    clear_downstream(run, 1)
    output = run / STAGES[1] / "output"
    text = md_header(f"Reconciliation - {record['structure_number']}", record["provenance"])
    for warning in record["warnings"]:
        text += f"- {warning}\n"
    text += "\n## Current findings\n\n| Finding | Comparison | Prior finding |\n| --- | --- | --- |\n"
    for change in record["changes"]:
        text += f"| {change['finding_id']} | {change['change']} | {change['prior_finding_id'] or '-'} |\n"
    text += "\n## Prior findings absent from this report\n\n"
    for missing in record["not_mentioned"]:
        text += f"- {missing['description']} - **resolution unknown**. {citation(run, output, 'prior_report', missing['evidence']['page'])}.\n"
    if not record["not_mentioned"]:
        text += "None identified.\n"
    text += f"\n## Work-order context\n\n{record['work_order_note']}\n\n"
    text += f"{len(record['open_work_orders'])} unclosed orders; {record['closed_work_order_count']} closed orders. See the JSON for the same-bridge records.\n"
    save_stage(run, 1, record, text)


def next_season(day, rules):
    if day.month >= rules["winter_start_month"]:
        return date(day.year + 1, rules["winter_end_month"] + 1, 1)
    if day.month <= rules["winter_end_month"]:
        return date(day.year, rules["winter_end_month"] + 1, 1)
    return day


def recommend_action(finding, crews, as_of, rules, state_owned):
    text = f"{finding['component']} {finding['description']}".casefold()
    urgent = finding["severity"] in {"Severe", "Critical"} or finding["urgency"] in {"Immediate", "ASAP"}
    if urgent:
        return {"route": "engineer-escalation", "action": "Promptly present the cited finding to the responsible bridge engineer for evaluation and a decision on interim measures. Do not put it in the routine maintenance queue.", "candidates": [], "constraint": "Urgent review must not wait for a booked crew. No closure, load restriction or structural adequacy decision is made by this tool."}
    if finding["classification"] == "requires-engineer":
        return {"route": "engineer-classification", "action": "Engineer to classify this public-report excerpt and confirm whether action remains outstanding.", "candidates": [], "constraint": "Urgency and severity were not inferred from narrative text."}
    if re.search(r"\brepaired\b|\breplaced\b", text):
        return {"route": "engineer-verification", "action": "Confirm the scope of the reported repair and whether any deficiency remains.", "candidates": [], "constraint": "A repair statement is not automatically treated as resolution of another finding."}
    if any(word in text for word in rules["specialist_keywords"]):
        return {"route": "specialist-scope", "action": "Engineer to define the repair scope and determine specialist or contract requirements.", "candidates": [], "constraint": "Routine crews are not assigned to structural repair, bearing replacement or scour countermeasures."}
    task = next((t for t in rules["routine_tasks"] if any(word in text for word in t["keywords"])), None)
    if not task or not state_owned:
        return {"route": "owner-scope-review", "action": "Confirm the responsible owner and repair scope before proposing delivery resources.", "candidates": [], "constraint": "No verified routine capability/ownership match."}
    candidates = []
    for crew in crews:
        if "CONTRACTOR" in crew["CREW"] or task["name"] not in crew["CAN_DO"].casefold():
            continue
        earliest = max(date.fromisoformat(as_of), date.fromisoformat(crew["BOOKED_THROUGH"]) + timedelta(days=1))
        if task["winter_blocked"]:
            earliest = next_season(earliest, rules)
        candidates.append({"crew": crew["CREW"], "not_before": earliest.isoformat(), "weekly_hours": float(crew["HOURS_PER_WEEK_AVAILABLE"]), "restriction": crew["WINTER_RESTRICTION"], "source": "SIMULATED"})
    return {"route": "routine-scope-review", "action": f"Engineer to confirm a {task['name']} work scope before creating a work order.", "candidates": candidates,
            "constraint": "Dates are earliest eligibility bounds only, not appointments. No task duration, travel time, holiday calendar or competing-work allocation is known."}


def recommend_stage(run):
    reconciled = require_stage(run, 1)
    extracted = require_stage(run, 0)
    manifest = read_json(run / "input.json")
    rules = read_json(ROOT / "_shared" / "rules.json")
    crews = read_json(run / "crews.json")
    current = extracted["current"]
    inventory = next(r for r in rows("DERIVED_bridges.csv") if r["STRUCTURE_NUMBER_008"] == manifest["structure_number"])
    weather = screen_weather(inventory, current["inspection_date"], manifest["as_of"], rows("PUBLIC_storm_events.csv"), rules)
    catalog = next(r for r in rows("SOURCES.csv") if r["FILE"] == "PUBLIC_storm_events.csv")
    weather["source"] = {**source_ref(DATA / "PUBLIC_storm_events.csv", run), "provenance": "PUBLIC", "publisher": catalog["SOURCE"], "url": catalog["URL"], "downloaded": catalog["DOWNLOADED"]}
    weather["inventory_source"] = manifest["sources"]["DERIVED_bridges.csv"]
    changes = {c["finding_id"]: c for c in reconciled["changes"]}
    actions = []
    for finding in current["findings"]:
        action = recommend_action(finding, crews, manifest["as_of"], rules, reconciled["inventory"]["OWNER_022"] == "01")
        actions.append({"finding_id": finding["id"], "severity": finding["severity"], "urgency": finding["urgency"], "change": changes[finding["id"]]["change"], "evidence": finding["evidence"], **action})
    actions.sort(key=lambda a: (rules["attention_order"].index(a["severity"]), rules["urgency_order"].index(a["urgency"]), a["finding_id"]))
    record = {"status": "awaiting-engineer-review", "structure_number": current["structure_number"], "provenance": current["provenance"], "as_of": manifest["as_of"], "actions": actions, "weather": weather, "warnings": reconciled["warnings"], "dispatch_permitted": False, "estimated_cost": None}
    if len(actions) != len(current["findings"]) or len({a["finding_id"] for a in actions}) != len(actions):
        raise ReviewError("Action proposal lost or duplicated a finding.")
    for action in actions:
        if action["route"] == "engineer-escalation" and action["candidates"]:
            raise ReviewError("Urgent review was incorrectly deferred to a crew.")
        if action["route"] == "routine-scope-review":
            for candidate in action["candidates"]:
                if candidate["not_before"] < manifest["as_of"]:
                    raise ReviewError("Candidate date is before the review date.")
    clear_downstream(run, 2)
    output = run / STAGES[2] / "output"
    findings = {f["id"]: f for f in current["findings"]}
    text = md_header(f"Action proposal - {current['structure_number']}", current["provenance"])
    text += f"**Awaiting engineer review. No work dispatched.** Review as of {manifest['as_of']}.\n\n"
    for warning in record["warnings"]:
        text += f"- {warning}\n"
    text += "\n## Weather-informed follow-up\n\n"
    text += f"Screened floods after the selected report ({current['inspection_date']}) through {manifest['as_of']}, within {weather['radius_km']:g} km or county-only where coordinates are unavailable.\n\n"
    text += f"Source: [PUBLIC_storm_events.csv]({relative(DATA / 'PUBLIC_storm_events.csv', output)}), NOAA NCEI (PUBLIC), downloaded {catalog['DOWNLOADED']}; latest recorded event date in this file: {weather['latest_recorded_event_date'] or 'unknown'}. [NOAA source archive]({catalog['URL']}).\n\n"
    text += f"Bridge coordinates, crossing and scour code: [DERIVED_bridges.csv]({relative(DATA / 'DERIVED_bridges.csv', output)}), structure `{manifest['structure_number']}`.\n\n"
    for recommendation in weather["recommendations"]:
        text += f"- **{recommendation['action']}** {recommendation['reason']} Evidence: NOAA events {', '.join(recommendation['event_ids'])}.\n"
    if not weather["recommendations"]:
        text += "No matching post-report flood events were found in the supplied records.\n"
    for event in weather["events"]:
        match = f"{event['distance_km']:g} km from bridge to reported event point" if event["distance_km"] is not None else "county-only match; distance unknown"
        text += f"\n### [NOAA event {event['event_id']}]({event['noaa_url']}) — {event['event_type']}, {event['date']}\n\n{event['area']}; {match}. CSV data record {event['record_number']} (excluding header), EVENT_ID={event['event_id']}.\n\n"
        text += "Event narrative (verbatim):\n\n" + "\n".join("> " + line for line in (event["source_row"].get("EVENT_NARRATIVE") or "No event narrative supplied.").splitlines()) + "\n"
    text += f"\n{weather['limitation']}\n"
    for action in actions:
        finding = findings[action["finding_id"]]
        text += f"\n## {action['finding_id']} - {finding['component']}\n\n"
        text += f"**{action['severity']} / {action['urgency']}** - {action['change']}.\n\n{finding['description']}\n\n"
        text += f"Evidence: {citation(run, output, 'report', action['evidence']['page'])}.\n\n"
        for code in finding.get("classification_evidence", []):
            text += f"Report deficiency code **{code['code']}**, item {code['item']} ({code['source']}): {citation(run, output, 'report', code['page'])}.\n\n"
        text += f"Proposed next step: {action['action']}\n\nConstraint: {action['constraint']}\n\n"
        for candidate in action["candidates"]:
            text += f"- Candidate {candidate['crew']} (SIMULATED): eligible no earlier than **{candidate['not_before']}**; {candidate['weekly_hours']:g} crew-calendar hours/week. {candidate['restriction']}.\n"
    text += "\n## Decision\n\nPending. A named human reviewer must record a decision against the exact packet. This prototype records an attestation; it does not authenticate professional credentials.\n\nNo cost estimate is produced: repair scope and bid-item mapping are not established.\n"
    save_stage(run, 2, record, text)
    (output / "approval.md").write_text("---\nstatus: awaiting-engineer-review\n---\n\n# Engineer decision - awaiting review\n\nNo decision has been recorded. Use the decision command after a human reviews the cited packet.\n")


def packet_digest(run):
    return object_digest({str(i): digest(run / STAGES[i] / "output" / ARTIFACTS[i]) for i in range(3)})


def decision(run, reviewer, outcome, rationale):
    require_stage(run, 2)
    if outcome not in {"approved", "changes-requested", "rejected"}:
        raise ReviewError("Unknown review decision.")
    if not reviewer.strip() or not rationale.strip():
        raise ReviewError("A named human reviewer and rationale are required.")
    output = run / STAGES[2] / "output"
    if (output / "decision.json").exists():
        raise ReviewError("A decision already exists. Start a new review to preserve its audit record.")
    record = {"reviewer": reviewer.strip(), "decision": outcome, "rationale": rationale.strip(), "recorded_at": utc_now(), "packet_sha256": packet_digest(run), "dispatch_permitted": False, "credential_verification": "self-attested; not authenticated"}
    write_json(output / "decision.json", record)
    (output / "approval.md").write_text(f"---\nstatus: {outcome}\n---\n\n# Engineer decision - {outcome}\n\nReviewer: {record['reviewer']}\n\nRecorded: {record['recorded_at']}\n\nRationale: {record['rationale']}\n\nPacket SHA-256: `{record['packet_sha256']}`.\n\nSelf-attested human review; credentials are not authenticated. No operational work was dispatched.\n")


def status(run):
    if not (run / "input.json").is_file():
        return "not-initialized"
    try:
        validate_sources(run)
    except (ReviewError, OSError, KeyError, TypeError, ValueError) as exc:
        return f"blocked: {exc}"
    for stage in STAGES:
        check = run / stage / "output" / "check.md"
        if check.exists() and check.read_text().startswith("fail:"):
            return f"blocked: {check.read_text().splitlines()[0]}"
    for index in range(3):
        if not (run / STAGES[index] / "output" / ARTIFACTS[index]).exists():
            return f"ready-for-{STAGES[index]}"
        try:
            require_stage(run, index)
        except (ReviewError, OSError, KeyError, TypeError, ValueError) as exc:
            return f"blocked: {exc}"
    output = run / STAGES[2] / "output"
    if (output / "decision.json").exists():
        record = read_json(output / "decision.json")
        if record["packet_sha256"] != packet_digest(run):
            return "blocked: decision refers to an older packet"
        return record["decision"]
    return "awaiting-engineer-review"


def finding_context(run, finding_id):
    """Return only one finding's context, for a context-bounded agent read."""
    extracted = require_stage(run, 0)
    manifest = read_json(run / "input.json")
    finding = next((f for f in extracted["current"]["findings"] if f["id"] == finding_id), None)
    if finding is None:
        raise ReviewError(f"No finding {finding_id} in this review.")
    record = {"run_id": manifest["run_id"], "structure_number": manifest["structure_number"],
              "as_of": manifest["as_of"], "report": manifest["report"],
              "provenance": extracted["current"]["provenance"], "finding": finding}
    if (run / STAGES[1] / "output" / ARTIFACTS[1]).exists():
        reconciled = require_stage(run, 1)
        record["comparison"] = next(c for c in reconciled["changes"] if c["finding_id"] == finding_id)
        record["warnings"] = reconciled["warnings"]
    if (run / STAGES[2] / "output" / ARTIFACTS[2]).exists():
        proposal = require_stage(run, 2)
        record["action"] = next(a for a in proposal["actions"] if a["finding_id"] == finding_id)
        record["weather"] = {k: proposal["weather"][k] for k in ("recommendations", "source", "limitation")}
    rendered = json.dumps(record, indent=2, ensure_ascii=False)
    if len(rendered.encode("utf-8")) > 24000:
        raise ReviewError("Finding context exceeds 24,000 bytes. Split the narrative extraction before loading it into a model.")
    return rendered


def execute_stage(run, index):
    if (run / STAGES[2] / "output" / "decision.json").exists():
        raise ReviewError("This review has a recorded decision. Start a new run rather than overwriting its audit record.")
    try:
        (extract_stage, reconcile_stage, recommend_stage)[index](run)
    except Exception as exc:
        # Invalidate every downstream artifact before exposing the failure.
        clear_downstream(run, index)
        output = run / STAGES[index] / "output"
        (output / "check.md").write_text(f"fail: {str(exc).replace(chr(10), ' ')}\n")
        raise


DEMO_REPORTS = (
    ("boston-critical", "SIMULATED_inspection_reports/B-16-061_4RM_Boston_routine_2024-03-20.pdf"),
    ("boston-special", "SIMULATED_inspection_reports/B-16-117_3HF_Boston_special_2023-12-03.pdf"),
    ("boston-routine", "SIMULATED_inspection_reports/B-16-129_4VM_Boston_routine_2020-04-18.pdf"),
    ("ashfield-routine", "SIMULATED_inspection_reports/A-13-014_0FN_Ashfield_routine_2023-07-25.pdf"),
    ("ashfield-public", "PUBLIC_inspection_reports/ashfield_A-13-025_burton_hill_rd_2025.pdf"),
)


def write_index(runs_dir=None):
    folder = runs_dir or ROOT / "runs"
    text = "# Review queue - generated from run artifacts\n\nReport provenance labels the inspection source; crews and work orders remain SIMULATED.\n\n| Review | Report provenance | Bridge | Attention | Status | Packet |\n| --- | --- | --- | --- | --- | --- |\n"
    entries = []
    rules = read_json(ROOT / "_shared" / "rules.json")
    for run in sorted(folder.iterdir()):
        if not run.is_dir() or not (run / "input.json").is_file():
            continue
        manifest = read_json(run / "input.json")
        proposal_path = run / STAGES[2] / "output" / ARTIFACTS[2]
        provenance, attention, link, rank = "unprocessed", "-", "-", (-1, -1)
        state = status(run)
        if proposal_path.exists() and not state.startswith("blocked"):
            proposal = read_json(proposal_path)
            provenance = proposal["provenance"]
            urgent = sum(a["route"] == "engineer-escalation" for a in proposal["actions"])
            unknown = sum(a["route"] == "engineer-classification" for a in proposal["actions"])
            attention = f"{urgent} urgent; {unknown} to classify"
            rank = min(((rules["attention_order"].index(a["severity"]), rules["urgency_order"].index(a["urgency"])) for a in proposal["actions"]), default=(9, 9))
            link = f"[Open proposal]({run.name}/03_recommend/output/proposal.md)"
        entries.append((rank, run.name, f"| [{run.name}]({run.name}/CONTEXT.md) | {provenance} | {manifest['structure_number']} | {attention} | {state.replace('|', '/')} | {link} |\n"))
    text += "".join(entry[2] for entry in sorted(entries))
    (folder / "_index.md").write_text(text)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    demo = commands.add_parser("demo", help="Create and execute five real-data review packets")
    demo.add_argument("--as-of", default=today())
    demo.add_argument("--prefix", default="demo")
    new = commands.add_parser("new", help="Copy the run template and bind source snapshots")
    new.add_argument("run_id")
    new.add_argument("--report", required=True, type=Path)
    new.add_argument("--prior", type=Path)
    new.add_argument("--as-of", default=today())
    for name in ("extract", "reconcile", "recommend", "run", "status", "validate"):
        cmd = commands.add_parser(name)
        cmd.add_argument("run_id")
    review = commands.add_parser("decision", help="Record a human's review attestation; never dispatches work")
    review.add_argument("run_id")
    review.add_argument("--reviewer", required=True)
    review.add_argument("--decision", choices=("approved", "changes-requested", "rejected"), required=True)
    review.add_argument("--rationale", required=True)
    context = commands.add_parser("context", help="Read one finding with bounded evidence and decision context")
    context.add_argument("run_id")
    context.add_argument("finding_id")
    commands.add_parser("index", help="Rebuild the review queue from verified artifacts")
    args = parser.parse_args(argv)
    try:
        if args.command == "demo":
            validate_run_id(args.prefix)
            for label, report in DEMO_REPORTS:
                run = initialize(DATA / "docs" / report, f"{args.prefix}-{label}", args.as_of)
                for index in range(3):
                    execute_stage(run, index)
                print(f"{run.name}: {status(run)}")
            write_index()
        elif args.command == "new":
            run = initialize(args.report, args.run_id, args.as_of, args.prior)
            print(f"Created {run.name}: {status(run)}")
            write_index()
        elif args.command == "index":
            write_index()
            print(ROOT / "runs" / "_index.md")
        else:
            run = run_path(args.run_id)
            if args.command in ("extract", "reconcile", "recommend"):
                execute_stage(run, ("extract", "reconcile", "recommend").index(args.command))
            elif args.command == "run":
                for index in range(3):
                    execute_stage(run, index)
            elif args.command == "validate":
                require_stage(run, 2)
            elif args.command == "decision":
                decision(run, args.reviewer, args.decision, args.rationale)
            elif args.command == "context":
                print(finding_context(run, args.finding_id))
                return 0
            print(f"{run.name}: {status(run)}")
            write_index()
        return 0
    except (ReviewError, OSError, ValueError, KeyError, TypeError) as exc:
        print(f"Stopped: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
