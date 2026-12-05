"""Acceptance checks for bridge_report_extraction. Run: python test/test_extraction.py"""

import csv
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from bridge_report_extraction import extract_report, load_bridges, save_json, save_sqlite


def write_pdf(path, pages):
    """Write a text-only PDF. pages is a list of line lists."""
    objects = []

    def add(body):
        objects.append(body)
        return len(objects)

    font = add(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    kids = []
    for lines in pages:
        parts = ["BT /F1 11 Tf 48 740 Td 14 TL"]
        for i, line in enumerate(lines):
            safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            parts.append(("({line}) Tj" if i == 0 else "T* ({line}) Tj").format(line=safe))
        parts.append("ET")
        stream = "\n".join(parts).encode("latin-1", "replace")
        content = add(b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream")
        kids.append(add(
            b"<< /Type /Page /Parent 0 0 R /MediaBox [0 0 612 792] /Contents "
            + str(content).encode() + b" 0 R /Resources << /Font << /F1 " + str(font).encode() + b" 0 R >> >> >>"
        ))
    kids_body = b"<< /Type /Pages /Kids [" + b" ".join(str(k).encode() + b" 0 R" for k in kids) + b"] /Count " + str(len(kids)).encode() + b" >>"
    pages_id = add(kids_body)
    # Point each page Parent at the pages object. Rewrite those objects now that the id is known.
    for kid in kids:
        objects[kid - 1] = objects[kid - 1].replace(b"/Parent 0 0 R", b"/Parent " + str(pages_id).encode() + b" 0 R")
    catalog = add(b"<< /Type /Catalog /Pages " + str(pages_id).encode() + b" 0 R >>")
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for i, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += str(i).encode() + b" 0 obj\n" + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 " + str(len(objects) + 1).encode() + b"\n"
    out += b"0000000000 65535 f \n"
    for off in offsets[1:]:
        out += f"{off:010d} 00000 n \n".encode()
    out += b"trailer << /Size " + str(len(objects) + 1).encode() + b" /Root " + str(catalog).encode() + b" 0 R >>\nstartxref\n"
    out += str(xref).encode() + b"\n%%EOF"
    Path(path).write_bytes(out)


def sample_csv(folder):
    path = Path(folder) / "bridges.csv"
    rows = [
        ["A130010KBDOTNBI", "Ashfield", "Apple Valley", "Clesson Brook", "P", "01", "5", "6", "4", "3", "N"],
        ["A130200FMMUNNBI", "Ashfield", "Apple Valley Road", "Upper Clesson", "P", "01", "6", "6", "4", "5", "N"],
        ["B160174WYDOTNBI", "Boston", "US 1", "Chelsea", "P", "06", "7", "4", "5", "N", "N"],
        ["B1606104RMDOTNBI", "Boston", "A street", "Rail", "F", "06", "6", "6", "6", "N", "N"],
        ["S1700903G6DOTNBI", "Somerville", "Broadway", "Stream", "F", "06", "7", "7", "6", "6", "N"],
    ]
    header = ["STRUCTURE_NUMBER_008", "TOWN", "FACILITY_CARRIED_007", "FEATURES_DESC_006A", "BRIDGE_CONDITION",
              "HIGHWAY_DISTRICT_002", "DECK_COND_058", "SUPERSTRUCTURE_COND_059", "SUBSTRUCTURE_COND_060",
              "CHANNEL_COND_061", "CULVERT_COND_062"]
    with path.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        writer.writerows(rows)
    return path


def main():
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        bridges = load_bridges(sample_csv(tmp))
        assert len(bridges) == 5
        report = tmp / "SIMULATED_A-13-001_flood.pdf"
        write_pdf(report, [
            [
                "SPECIAL (POST-FLOOD) INSPECTION SIMULATED",
                "BR. DEPT. NO. A-13-001 0KB ASHFIELD",
                "INSPECTION DATE 08/07/2026",
                "59 Superstructure 2",
                "DEFICIENCY SUMMARY",
                "5 CHANNEL / Scour Following the July 29, 2026 flood, undermining up to 2 ft deep 18 LF Critical Immediate",
            ],
            [
                "REMARKS",
                "Scour: Following the July 29, 2026 flood, undermining up to 2 ft deep beneath the footing (approximately 18 LF).",
                "RECOMMENDATIONS",
                "Immediate: address scour",
            ],
        ])
        result = extract_report(report, bridges)
        assert result["status"] == "ok", result
        assert result["bdept"] == "A-13-001"
        assert result["bin"] == "0KB"
        assert result["structure_number"] == "A130010KBDOTNBI"
        assert result["report"]["source_label"] == "SIMULATED"
        assert result["report"]["type"] == "post-flood"
        assert result["bridge"]["town"] == "Ashfield"
        scour = [f for f in result["findings"] if f["element"]["name"] == "Scour"]
        assert len(scour) == 1, result["findings"]
        assert scour[0]["priority"] == "Critical Immediate"
        assert scour[0]["element"]["cs3_qty"] == 18
        assert scour[0]["element"]["unit"] == "LF"
        assert scour[0]["report"]["page"] == 1
        assert 2 in scour[0]["also_on_pages"]
        assert "undermining" in scour[0]["finding_text"]
        rated = [f for f in result["findings"] if f["parsed_from"] == "ratings" and f["component"] == "superstructure"]
        assert rated and rated[0]["rating"]["value"] == 2

        missing = tmp / "SIMULATED_B-99-999_none.pdf"
        write_pdf(missing, [["BR. DEPT. NO. B-99-999 9ZZ NOWHERE", "DEFICIENCY SUMMARY", "1 DECK / Deck Spall 10 SF Minor Schedule"]])
        missed = extract_report(missing, bridges)
        assert missed["status"] == "no_match"
        assert missed["findings"] == []
        assert "B-99-999" in missed["notes"][0]

        only = tmp / "PUBLIC_S-17-009_routine.pdf"
        write_pdf(only, [["ROUTINE INSPECTION", "BR. DEPT. NO. S-17-009 SOMERVILLE", "DEFICIENCY SUMMARY", "1 DECK / Deck Map cracking 4 SF Minor Schedule"]])
        one = extract_report(only, bridges)
        assert one["status"] == "ok", one
        assert one["structure_number"] == "S1700903G6DOTNBI"
        assert one["report"]["source_label"] == "PUBLIC"
        assert one["bin"] in (None, "SOM") or one["structure_number"].startswith("S17009")

        db = tmp / "app.sqlite"
        first = save_sqlite(result, db)
        assert first == 0
        second = save_sqlite(result, db)
        assert second == len(result["findings"])
        save_json(result, tmp / "extracted")
        assert (tmp / "extracted" / "SIMULATED_A-13-001_flood.json").exists()

    print("ALL TESTS PASSED")


if __name__ == "__main__":
    main()
