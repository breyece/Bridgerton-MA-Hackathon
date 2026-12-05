#!/usr/bin/env python3
"""Local review workbench backed by the existing file-based bridge workflow."""
from __future__ import annotations

import argparse
import json
import mimetypes
import re
import secrets
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import bridge
from evidence import locate_quote, page_words, render_page
from extraction import ReviewError

WEB = bridge.ROOT / "web"
FINAL = "03_recommend/output"
LABELS = {"awaiting-engineer-review": "Awaiting review", "approved": "Approved", "changes-requested": "Changes requested", "rejected": "Rejected"}


class ReviewApp:
    def __init__(self, runs_dir=None):
        self.runs = (runs_dir or bridge.ROOT / "runs").resolve()
        self.token = secrets.token_urlsafe(32)
        self.lock = threading.RLock()

    def run(self, run_id):
        bridge.validate_run_id(run_id)
        path = self.runs / run_id
        if not (path / "input.json").is_file() or not path.resolve().is_relative_to(self.runs):
            raise FileNotFoundError("Review not found.")
        return path

    def reports(self):
        reports = []
        for folder, provenance in (("SIMULATED_inspection_reports", "SIMULATED"),
                                   ("SIMULATED_inspection_reports_prior", "SIMULATED"),
                                   ("SIMULATED_scanned", "SIMULATED"),
                                   ("PUBLIC_inspection_reports", "PUBLIC")):
            for path in sorted((bridge.DATA / "docs" / folder).glob("*.pdf")):
                reports.append({"id": path.relative_to(bridge.DATA / "docs").as_posix(),
                                "name": path.stem.replace("_", " ") + (" (previous cycle)" if folder.endswith("_prior") else ""),
                                "provenance": provenance})
        return reports

    def source(self, run_id, source="current"):
        run = self.run(run_id)
        manifest = bridge.validate_sources(run)
        key = {"current": "report", "prior": "prior_report"}.get(source)
        if key is None or not manifest.get(key):
            raise FileNotFoundError("That source report is unavailable.")
        ref = manifest[key]
        path = bridge.resolve_ref(ref, run)
        if not path.is_relative_to((bridge.DATA / "docs").resolve()) or path.suffix.lower() != ".pdf":
            raise ReviewError("Only source PDFs in the bridge data pack can be opened here.")
        return run, path, ref

    def evidence(self, run_id, finding_id, source="current"):
        run, path, ref = self.source(run_id, source)
        record = bridge.require_stage(run, 0).get(source)
        finding = next((f for f in record["findings"] if f["id"] == finding_id), None) if record else None
        if finding is None:
            raise FileNotFoundError("This finding is not present in the source report.")
        location = locate_quote(path, ref["sha256"], finding["evidence"])
        return {**location, "finding_id": finding_id, "source": source,
                "text_method": record.get("text_extraction", {}).get("method", "native-text"),
                "filename": path.name, "source_sha256": ref["sha256"], "provenance": record["provenance"],
                "image_url": f"/api/reviews/{run_id}/page/{location['page']}.png?source={source}",
                "pdf_url": f"/api/reviews/{run_id}/report?source={source}#page={location['page']}"}

    def report_context(self, run_id, source="prior"):
        run, path, ref = self.source(run_id, source)
        record = bridge.require_stage(run, 0).get(source)
        if not record:
            raise FileNotFoundError("That source report is unavailable.")
        page = page_words(str(path), ref["sha256"], 1)
        return {"page": 1, "page_width": page["width"], "page_height": page["height"],
                "located": False, "boxes": [], "quote": "", "finding_id": None,
                "reason": "No exact earlier finding is matched. This report is shown for context, without a highlight.",
                "source": source, "filename": path.name, "source_sha256": ref["sha256"],
                "provenance": record["provenance"],
                "image_url": f"/api/reviews/{run_id}/page/1.png?source={source}",
                "pdf_url": f"/api/reviews/{run_id}/report?source={source}#page=1"}

    def weather_evidence(self, run_id, event_id):
        proposal = bridge.require_stage(self.run(run_id), 2)
        weather = proposal["weather"]
        event = next((e for e in weather["events"] if e["event_id"] == event_id), None)
        if event is None:
            raise FileNotFoundError("This weather event is not cited in the review.")
        return {"source": weather["source"], "inventory_source": weather["inventory_source"],
                "bridge_location": weather["bridge_location"], "event": event, "limitation": weather["limitation"]}

    def summary(self, run):
        manifest = bridge.read_json(run / "input.json")
        inventory = bridge.read_json(run / "inventory.json")
        state = bridge.status(run)
        blocked = state.startswith("blocked:")
        proposal_path = run / FINAL / "proposal.json"
        extraction_path = run / "01_extract/output/findings.json"
        proposal = bridge.read_json(proposal_path) if proposal_path.exists() and not blocked else {}
        extraction = bridge.read_json(extraction_path).get("current", {}) if extraction_path.exists() and not blocked else {}
        actions = proposal.get("actions", [])
        structure = manifest["structure_number"]
        return {"id": run.name, "structure_number": structure,
                "bridge_number": f"{structure[0]}-{structure[1:3]}-{structure[3:6]}",
                "road": " ".join(inventory["FACILITY_CARRIED_007"].split()),
                "town": inventory["TOWN"], "as_of": manifest["as_of"], "state": state,
                "state_label": "Needs attention" if blocked else LABELS.get(state, "Processing needed"),
                "blocked": blocked, "report_date": extraction.get("inspection_date"),
                "provenance": extraction.get("provenance", "UNVERIFIED"),
                "condition": {"G": "Good", "F": "Fair", "P": "Poor"}.get(inventory["BRIDGE_CONDITION"], "Unknown"),
                "traffic": int(inventory["ADT_029"]), "detour_km": inventory["DETOUR_KILOS_019"],
                "finding_count": len(actions),
                "urgent_count": sum(a["route"] == "engineer-escalation" for a in actions),
                "unclassified_count": sum(a["severity"] == "Unclassified" for a in actions),
                "highest_severity": actions[0]["severity"] if actions else None,
                "has_prior": bool(manifest.get("prior_report")),
                "can_decide": state == "awaiting-engineer-review"}

    def reviews(self):
        summaries = [self.summary(path) for path in self.runs.iterdir() if path.is_dir() and (path / "input.json").is_file()]
        order = bridge.read_json(bridge.ROOT / "_shared/rules.json")["attention_order"]
        summaries.sort(key=lambda r: (0 if r["blocked"] else 1, order.index(r["highest_severity"]) if r["highest_severity"] in order else 9, r["id"]))
        return summaries

    def detail(self, run_id):
        run = self.run(run_id)
        summary = self.summary(run)
        if summary["blocked"]:
            return {"review": summary, "error": summary["state"][9:]}
        # Full predecessor checks protect every subsequent read and decision.
        proposal_path = run / FINAL / "proposal.json"
        if not proposal_path.exists():
            return {"review": summary, "error": "This review has not completed all three processing stages."}
        proposal = bridge.require_stage(run, 2)
        extraction = bridge.read_json(run / "01_extract/output/findings.json")
        reconciliation = bridge.read_json(run / "02_reconcile/output/reconciliation.json")
        decision_path = run / FINAL / "decision.json"
        return {"review": summary, "proposal": proposal, "extraction": extraction,
                "reconciliation": reconciliation,
                "work_orders": bridge.read_json(run / "work-orders.json"),
                "history": bridge.read_json(run / "history.json"),
                "decision": bridge.read_json(decision_path) if decision_path.exists() else None,
                "packet_sha256": bridge.packet_digest(run)}

    def create(self, payload):
        report_id = payload.get("report_id")
        if report_id not in {r["id"] for r in self.reports()}:
            raise ReviewError("Choose a report from the available inspection reports.")
        as_of = payload.get("as_of")
        if not isinstance(as_of, str):
            raise ReviewError("A review date is required.")
        run_id = f"review-{uuid.uuid4().hex[:10]}"
        run = bridge.initialize(bridge.DATA / "docs" / report_id, run_id, as_of, runs_dir=self.runs)
        try:
            for index in range(3):
                bridge.execute_stage(run, index)
        finally:
            bridge.write_index(self.runs)
        return self.detail(run_id)

    def decide(self, run_id, payload):
        run = self.run(run_id)
        if payload.get("acknowledged") is not True:
            raise ReviewError("Confirm that you reviewed the report evidence and proposed actions.")
        for field, maximum in (("reviewer", 120), ("rationale", 6000)):
            value = payload.get(field)
            if not isinstance(value, str) or not value.strip() or len(value) > maximum:
                raise ReviewError(f"Provide {field} (1-{maximum} characters).")
        bridge.require_stage(run, 2)
        if payload.get("packet_sha256") != bridge.packet_digest(run):
            raise ReviewError("The packet changed while you were reviewing. Reload it before recording a decision.")
        bridge.decision(run, payload["reviewer"], payload.get("decision"), payload["rationale"])
        bridge.write_index(self.runs)
        return self.detail(run_id)


def handler_for(app):
    class Handler(BaseHTTPRequestHandler):
        server_version = "BridgeDesk/1.0"

        def log_message(self, fmt, *args):
            print(f"[Bridge desk] {fmt % args}", flush=True)

        def allowed_host(self):
            port = self.server.server_address[1]
            return self.headers.get("Host") in {f"127.0.0.1:{port}", f"localhost:{port}"}

        def reply(self, status, body, content_type="application/json; charset=utf-8", extra=None):
            if not isinstance(body, bytes):
                body = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "same-origin")
            self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-src 'self'; object-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'")
            for key, value in (extra or {}).items():
                self.send_header(key, value)
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def file_reply(self, path, content_type):
            raw = path.read_bytes()
            extra = {"Accept-Ranges": "bytes"}
            range_header = self.headers.get("Range")
            if range_header:
                match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header)
                if not match or not any(match.groups()):
                    self.reply(416, {"error": "Invalid byte range."}, extra={"Content-Range": f"bytes */{len(raw)}"})
                    return
                if not match[1]:
                    start, end = max(0, len(raw) - int(match[2])), len(raw) - 1
                else:
                    start, end = int(match[1]), min(int(match[2]) if match[2] else len(raw) - 1, len(raw) - 1)
                if start >= len(raw) or end < start:
                    self.reply(416, {"error": "Byte range outside file."}, extra={"Content-Range": f"bytes */{len(raw)}"})
                    return
                extra["Content-Range"] = f"bytes {start}-{end}/{len(raw)}"
                self.reply(206, raw[start:end + 1], content_type, extra)
            else:
                self.reply(200, raw, content_type, extra)

        def do_GET(self):
            if not self.allowed_host():
                self.reply(403, {"error": "This workbench is available only through its local address."})
                return
            parsed = urlsplit(self.path)
            try:
                with app.lock:
                    if parsed.path == "/api/bootstrap":
                        self.reply(200, {"csrf_token": app.token, "snapshot_date": "2026-12-05"})
                    elif parsed.path == "/api/reviews":
                        self.reply(200, {"reviews": app.reviews()})
                    elif parsed.path == "/api/reports":
                        self.reply(200, {"reports": app.reports()})
                    elif match := re.fullmatch(r"/api/reviews/([a-z0-9-]+)", parsed.path):
                        self.reply(200, app.detail(match[1]))
                    elif match := re.fullmatch(r"/api/reviews/([a-z0-9-]+)/report-context", parsed.path):
                        source = parse_qs(parsed.query).get("source", ["prior"])[0]
                        self.reply(200, app.report_context(match[1], source))
                    elif match := re.fullmatch(r"/api/reviews/([a-z0-9-]+)/weather/([0-9]+)", parsed.path):
                        self.reply(200, app.weather_evidence(match[1], match[2]))
                    elif match := re.fullmatch(r"/api/reviews/([a-z0-9-]+)/evidence/(F\d+)", parsed.path):
                        source = parse_qs(parsed.query).get("source", ["current"])[0]
                        self.reply(200, app.evidence(match[1], match[2], source))
                    elif match := re.fullmatch(r"/api/reviews/([a-z0-9-]+)/page/([1-9]\d{0,2})\.png", parsed.path):
                        source = parse_qs(parsed.query).get("source", ["current"])[0]
                        _, path, ref = app.source(match[1], source)
                        self.reply(200, render_page(str(path), ref["sha256"], int(match[2])), "image/png")
                    elif match := re.fullmatch(r"/api/reviews/([a-z0-9-]+)/report", parsed.path):
                        source = parse_qs(parsed.query).get("source", ["current"])[0]
                        _, path, _ = app.source(match[1], source)
                        self.file_reply(path, "application/pdf")
                    elif parsed.path in {"/", "/index.html", "/app.js", "/styles.css", "/favicon.svg"}:
                        name = "index.html" if parsed.path == "/" else parsed.path[1:]
                        path = WEB / name
                        self.file_reply(path, mimetypes.guess_type(path)[0] or "application/octet-stream")
                    else:
                        raise FileNotFoundError("Page not found.")
            except FileNotFoundError as exc:
                self.reply(404, {"error": str(exc)})
            except (ReviewError, ValueError, KeyError, TypeError, OSError) as exc:
                self.reply(409, {"error": str(exc)})

        def do_POST(self):
            if not self.allowed_host() or self.headers.get("Origin") != f"http://{self.headers.get('Host')}" or self.headers.get("X-Review-Token") != app.token:
                self.reply(403, {"error": "Reload this local workbench before saving."})
                return
            if self.headers.get_content_type() != "application/json":
                self.reply(415, {"error": "Use a JSON request."})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 65536:
                    self.reply(413, {"error": "Request is empty or too large."})
                    return
                payload = json.loads(self.rfile.read(length))
                if not isinstance(payload, dict):
                    raise ReviewError("Request must be a JSON object.")
                path = urlsplit(self.path).path
                with app.lock:
                    if path == "/api/reviews":
                        self.reply(201, app.create(payload))
                    elif match := re.fullmatch(r"/api/reviews/([a-z0-9-]+)/decision", path):
                        self.reply(200, app.decide(match[1], payload))
                    else:
                        raise FileNotFoundError("Action not found.")
            except FileNotFoundError as exc:
                self.reply(404, {"error": str(exc)})
            except (ReviewError, ValueError, KeyError, TypeError, OSError) as exc:
                self.reply(409, {"error": str(exc)})

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler_for(ReviewApp()))
    print(f"Bridge desk is ready at http://127.0.0.1:{server.server_address[1]}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
