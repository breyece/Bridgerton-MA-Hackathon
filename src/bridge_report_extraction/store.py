"""JSON and SQLite storage. Saving a file again replaces its findings."""

import json
import sqlite3
from pathlib import Path


def save_json(result, directory="extracted"):
    folder = Path(directory)
    folder.mkdir(parents=True, exist_ok=True)
    name = Path(result.get("report", {}).get("file") or "report").stem + ".json"
    path = folder / name
    path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    return str(path)


def _connect(db_path):
    conn = sqlite3.connect(db_path)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS reports ("
        "file TEXT PRIMARY KEY, status TEXT, structure_number TEXT, bdept TEXT, bin TEXT, payload TEXT, processed_at TEXT)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS findings ("
        "finding_id TEXT PRIMARY KEY, file TEXT, structure_number TEXT, page INTEGER, component TEXT, "
        "priority TEXT, finding_text TEXT, extraction_confidence REAL)"
    )
    return conn


def save_sqlite(result, db_path="app.sqlite"):
    file_name = (result.get("report") or {}).get("file") or ""
    conn = _connect(db_path)
    try:
        replaced = conn.execute("SELECT COUNT(*) FROM findings WHERE file = ?", (file_name,)).fetchone()[0]
        conn.execute("DELETE FROM findings WHERE file = ?", (file_name,))
        conn.execute(
            "INSERT INTO reports (file, status, structure_number, bdept, bin, payload, processed_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT(file) DO UPDATE SET status=excluded.status, structure_number=excluded.structure_number, "
            "bdept=excluded.bdept, bin=excluded.bin, payload=excluded.payload, processed_at=excluded.processed_at",
            (
                file_name, result.get("status"), result.get("structure_number"), result.get("bdept"),
                result.get("bin"), json.dumps(result), result.get("processed_at"),
            ),
        )
        for finding in result.get("findings") or []:
            conn.execute(
                "INSERT INTO findings (finding_id, file, structure_number, page, component, priority, finding_text, extraction_confidence) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    finding["finding_id"], file_name, finding.get("structure_number"),
                    (finding.get("report") or {}).get("page"), finding.get("component"),
                    finding.get("priority"), finding.get("finding_text"), finding.get("extraction_confidence"),
                ),
            )
        conn.commit()
        return replaced
    finally:
        conn.close()


def list_results(db_path="app.sqlite"):
    path = Path(db_path)
    if not path.exists():
        return []
    conn = _connect(db_path)
    try:
        rows = conn.execute("SELECT payload FROM reports WHERE status != 'no_match' ORDER BY file").fetchall()
        return [json.loads(row[0]) for row in rows if row[0]]
    finally:
        conn.close()
