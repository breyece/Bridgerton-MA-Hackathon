"""Serve the desk and accept one inspection report at a time.

Open http://127.0.0.1:8765/ . The static judge link does not run this.
"""

import json
import os
import re
import sys
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from bridge_report_extraction import extract_report, load_bridges, save_json, save_sqlite
from bridge_report_extraction.store import list_results

APP = ROOT / "app"
UPLOADS = ROOT / "uploads"
EXTRACTED = ROOT / "extracted"
DB = ROOT / "app.sqlite"
BRIDGES = Path(os.environ.get("BRIDGES_CSV", "/tmp/grokathon/data/bridges/DERIVED_bridges.csv"))
PORT = int(os.environ.get("DESK_PORT", "8765"))


def _filename(header):
    match = re.search(r'filename="([^"]+)"', header)
    if not match:
        match = re.search(r"filename=([^;\r\n]+)", header)
    name = Path(match.group(1)).name if match else ""
    name = re.sub(r"[^A-Za-z0-9._ -]", "_", name).strip()
    return name or "report.pdf"


def _upload(content_type, body):
    mark = content_type.split("boundary=", 1)[1].strip().strip('"')
    chunks = body.split(("--" + mark).encode("latin-1"))
    for chunk in chunks:
        if b"Content-Disposition" not in chunk or b'name="file"' not in chunk:
            continue
        head, _, data = chunk.partition(b"\r\n\r\n")
        if data.endswith(b"\r\n"):
            data = data[:-2]
        if data.endswith(b"--"):
            data = data[:-2]
        return _filename(head.decode("latin-1", "replace")), data
    return "", b""


class DeskHandler(BaseHTTPRequestHandler):
    bridges = None

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _json(self, code, payload):
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _file(self, path, content_type):
        if not path.is_file():
            self.send_error(404)
            return
        data = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/ready":
            self._json(200, {"ok": True, "bridges": str(BRIDGES)})
            return
        if path == "/api/reports":
            self._json(200, list_results(DB))
            return
        if path.startswith("/uploads/"):
            name = Path(path[len("/uploads/"):]).name
            target = UPLOADS / name
            kind = "application/pdf" if name.lower().endswith(".pdf") else "application/octet-stream"
            self._file(target, kind)
            return
        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        target = (APP / rel).resolve()
        if not str(target).startswith(str(APP.resolve())):
            self.send_error(404)
            return
        kind = "text/html; charset=utf-8"
        if target.suffix == ".js":
            kind = "text/javascript; charset=utf-8"
        elif target.suffix == ".pdf":
            kind = "application/pdf"
        self._file(target, kind)

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/extract":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length)
        name, data = _upload(self.headers.get("Content-Type", ""), body)
        if not data:
            self._json(400, {"status": "no_findings", "notes": ["Choose a PDF or a scan."], "findings": []})
            return
        UPLOADS.mkdir(parents=True, exist_ok=True)
        dest = UPLOADS / name
        dest.write_bytes(data)
        result = extract_report(dest, DeskHandler.bridges)
        if result["status"] == "no_match":
            dest.unlink(missing_ok=True)
            self._json(200, result)
            return
        save_json(result, EXTRACTED)
        replaced = save_sqlite(result, DB)
        result["replaced"] = replaced
        self._json(200, result)


def main():
    if not BRIDGES.is_file():
        sys.exit("Bridge list not found: " + str(BRIDGES))
    DeskHandler.bridges = load_bridges(BRIDGES)
    server = ThreadingHTTPServer(("127.0.0.1", PORT), DeskHandler)
    print("Bridge desk at http://127.0.0.1:%s/  (%s bridges)" % (PORT, len(DeskHandler.bridges)))
    server.serve_forever()


if __name__ == "__main__":
    main()
