/* Browser extraction and next-step checks. Run: node test/test_desk_extract.js */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const extract = require(path.join(root, "src", "report_extract.js"));
const engine = require(path.join(root, "src", "engine.js"));
const pdfjsLib = require(path.join(root, "app", "vendor", "pdf.min.js"));
pdfjsLib.GlobalWorkerOptions.workerSrc = path.join(root, "app", "vendor", "pdf.worker.min.js");
global.pdfjsLib = pdfjsLib;

const bridges = [
  ["A130010KBDOTNBI", "Ashfield", "Apple Valley", "Clesson Brook", "P", "01", "5", "6", "4", "3", "N"],
  ["S1700903G6DOTNBI", "Somerville", "Broadway", "Stream", "F", "06", "7", "7", "6", "6", "N"]
].map(row => ({
  STRUCTURE_NUMBER_008: row[0], TOWN: row[1], FACILITY_CARRIED_007: row[2], FEATURES_DESC_006A: row[3],
  BRIDGE_CONDITION: row[4], HIGHWAY_DISTRICT_002: row[5], DECK_COND_058: row[6], SUPERSTRUCTURE_COND_059: row[7],
  SUBSTRUCTURE_COND_060: row[8], CHANNEL_COND_061: row[9], CULVERT_COND_062: row[10]
}));

function pythonResult(pdfPath) {
  const code = `
import json, sys
sys.path.insert(0, ${JSON.stringify(path.join(root, "src"))})
from bridge_report_extraction import extract_report
bridges = ${JSON.stringify(bridges)}
print(json.dumps(extract_report(${JSON.stringify(pdfPath)}, bridges)))
`;
  return JSON.parse(execFileSync("python3", ["-c", code], { encoding: "utf8" }));
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "desk-extract-"));
  const pdf = path.join(dir, "SIMULATED_A-13-001_flood.pdf");
  execFileSync("python3", ["-c", `
import sys
sys.path.insert(0, ${JSON.stringify(path.join(root, "test"))})
import test_extraction
test_extraction.write_pdf(${JSON.stringify(pdf)}, [
  ["SPECIAL (POST-FLOOD) INSPECTION SIMULATED", "BR. DEPT. NO. A-13-001 0KB ASHFIELD", "INSPECTION DATE 08/07/2026", "59 Superstructure 2", "DEFICIENCY SUMMARY", "5 CHANNEL / Scour Following the July 29, 2026 flood, undermining up to 2 ft deep 18 LF Critical Immediate"],
  ["REMARKS", "Scour: Following the July 29, 2026 flood, undermining up to 2 ft deep beneath the footing (approximately 18 LF).", "RECOMMENDATIONS", "Immediate: address scour"],
])
`]);
  const py = pythonResult(pdf);
  const bytes = fs.readFileSync(pdf);
  const js = await extract.extractFile({ name: path.basename(pdf), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }, bridges);
  assert.strictEqual(js.status, "ok", JSON.stringify(js.notes));
  assert.strictEqual(js.bdept, py.bdept);
  assert.strictEqual(js.bin, py.bin);
  assert.strictEqual(js.structure_number, py.structure_number);
  assert.strictEqual(js.report.source_label, "SIMULATED");
  assert.strictEqual(js.report.type, "post-flood");
  assert.strictEqual(js.bridge.town, "Ashfield");
  const scour = js.findings.filter(f => f.element.name === "Scour");
  assert.strictEqual(scour.length, 1, JSON.stringify(js.findings, null, 2));
  assert.strictEqual(scour[0].priority, "Critical Immediate");
  assert.strictEqual(scour[0].element.cs3_qty, 18);
  assert.strictEqual(scour[0].element.unit, "LF");
  assert.strictEqual(scour[0].report.page, 1);
  assert.ok(scour[0].also_on_pages.includes(2));
  const rated = js.findings.find(f => f.parsed_from === "ratings" && f.component === "superstructure");
  assert.ok(rated && rated.rating.value === 2);

  const missed = await extract.extractFile({
    name: "SIMULATED_B-99-999_none.pdf",
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  }, bridges);
  // The bytes are still the Ashfield report. A name-only miss is checked with rewritten text via extractPages.
  const none = await extract.extractPages("SIMULATED_B-99-999_none.pdf", [
    { page: 1, text: "BR. DEPT. NO. B-99-999 9ZZ NOWHERE\nDEFICIENCY SUMMARY\n1 DECK / Deck Spall 10 SF Minor Schedule", ocr: false }
  ], bridges);
  assert.strictEqual(none.status, "no_match");
  assert.ok(none.notes[0].includes("B-99-999"));
  assert.strictEqual(missed.status, "ok");

  const photo = await extract.extractFile({ name: "span.jpg", type: "image/jpeg", arrayBuffer: async () => new ArrayBuffer(0) }, bridges);
  assert.strictEqual(photo.status, "no_findings");
  assert.ok(/photo/i.test(photo.notes[0]));

  const urgent = engine.nextStep({ severity: "Critical", urgency: "Immediate", component: "CHANNEL", desc: "Scour undermining" }, { owner: "01" }, [], "2026-12-05");
  assert.ok(/responsible bridge engineer/.test(urgent.action));
  assert.ok(!/eligibility/.test(urgent.constraint));

  const crews = [{ id: "D1-BRG1", canDo: "Joints, deck patching, drains, railing, bearings cleaning, signs", bookedThrough: "2026-12-20", persona: "Keanu Reeves" }, { id: "D1-CONTRACTOR", canDo: "structural repairs", bookedThrough: "2026-12-01", persona: "Demo contractor" }];
  const joint = engine.nextStep({ severity: "Minor", urgency: "Schedule", component: "JOINT", element: "Joints", desc: "Joints seal failure" }, { owner: "01" }, crews, "2026-12-05");
  assert.ok(/joints work scope/.test(joint.action));
  assert.ok(joint.constraint.includes("2027-04-01"));
  assert.ok(joint.constraint.includes("Keanu Reeves"));
  assert.ok(!joint.constraint.includes("contractor"));

  const town = engine.nextStep({ severity: "Minor", urgency: "Schedule", component: "DECK", desc: "Deck pothole" }, { owner: "03" }, crews, "2026-12-05");
  assert.ok(/responsible owner/.test(town.action));

  const ashName = "ashfield_apple_valley_upper_clesson_brook_2025.pdf";
  const ashPath = path.join(root, "app", "reports", ashName);
  const ashBytes = fs.readFileSync(ashPath);
  const ashBridges = [{
    STRUCTURE_NUMBER_008: "A130200FMMUNNBI", TOWN: "Ashfield", FACILITY_CARRIED_007: "Apple Valley Road",
    FEATURES_DESC_006A: "Upper Clesson", BRIDGE_CONDITION: "P", HIGHWAY_DISTRICT_002: "01",
    DECK_COND_058: "6", SUPERSTRUCTURE_COND_059: "6", SUBSTRUCTURE_COND_060: "4", CHANNEL_COND_061: "5", CULVERT_COND_062: "N"
  }];
  const ash = await extract.extractFile({
    name: ashName,
    arrayBuffer: async () => ashBytes.buffer.slice(ashBytes.byteOffset, ashBytes.byteOffset + ashBytes.byteLength)
  }, ashBridges);
  assert.strictEqual(ash.status, "ok", JSON.stringify(ash.notes));
  assert.strictEqual(ash.bdept, "A-13-020");
  assert.strictEqual(ash.structure_number, "A130200FMMUNNBI");
  assert.strictEqual(ash.report.source_label, "PUBLIC");
  const scourAsh = ash.findings.filter(f => /scour/i.test(f.element.name || ""));
  assert.ok(scourAsh.length >= 1, "expected a scour remark");
  assert.ok(ash.findings.length >= 8, "expected the remarks, got " + ash.findings.length);

  console.log("ALL TESTS PASSED");
}

main().catch(err => { console.error(err); process.exit(1); });
