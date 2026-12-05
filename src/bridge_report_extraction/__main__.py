"""Batch extract, or --check for a one-line coverage summary."""

import argparse
import sys
from pathlib import Path

from .extract import extract_report, load_bridges
from .store import save_json, save_sqlite

EXTS = {".pdf", ".png", ".jpg", ".jpeg"}


def _files(target):
    path = Path(target)
    if path.is_file():
        return [path]
    return sorted(p for p in path.rglob("*") if p.suffix.lower() in EXTS and p.is_file())


def main(argv=None):
    parser = argparse.ArgumentParser(description="Extract inspection report findings.")
    parser.add_argument("target", help="A report file or a folder of reports")
    parser.add_argument("--bridges", required=True, help="Path to DERIVED_bridges.csv")
    parser.add_argument("--out", help="Folder for one JSON file per report")
    parser.add_argument("--db", help="SQLite file. Re-saving a report replaces its findings.")
    parser.add_argument("--check", action="store_true", help="Print a coverage summary and write nothing")
    args = parser.parse_args(argv)
    bridges = load_bridges(args.bridges)
    files = _files(args.target)
    counts = {"ok": 0, "no_findings": 0, "no_match": 0, "findings": 0}
    for path in files:
        result = extract_report(path, bridges)
        status = result["status"]
        counts[status] = counts.get(status, 0) + 1
        counts["findings"] += len(result["findings"])
        if args.check:
            continue
        if status == "no_match":
            print(path.name + ": no bridge matches " + str(result.get("bdept")) + " / BIN " + str(result.get("bin")), file=sys.stderr)
            continue
        if args.out:
            save_json(result, args.out)
        if args.db:
            save_sqlite(result, args.db)
        print(path.name + ": " + status + " " + str(len(result["findings"])))
    if args.check:
        print(
            "check: {n} files, {ok} ok, {empty} no_findings, {miss} no_match, {found} findings".format(
                n=len(files), ok=counts["ok"], empty=counts["no_findings"],
                miss=counts["no_match"], found=counts["findings"],
            )
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
