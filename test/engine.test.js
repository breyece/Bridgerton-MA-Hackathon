const assert = require("assert");
const fs = require("fs");
const path = require("path");
const E = require("../src/engine.js");

assert.deepStrictEqual(E.mapWorkTypes("CHANNEL", "Scour Following the July 29, 2026 flood, undermining"), []);
assert.deepStrictEqual(E.mapWorkTypes("SUPER", "Bearings Replace 4 elastomeric bearings; jack superstructure."), []);
assert.deepStrictEqual(E.mapWorkTypes("SUPER", "Bearings Bearings frozen and tipped; masonry plate corroded"), [E.BEAR]);
assert.deepStrictEqual(E.mapWorkTypes("DECK", "Deck Partial-depth deck repair required over 240 SF"), [E.PATCH]);
assert.deepStrictEqual(E.mapWorkTypes("DECK", "Joints Joint seal torn; debris-filled; leaking onto bearings"), [E.JOINT]);
assert.equal(E.springSlot("2026-12-05"), "2027-04-01");
assert.equal(E.springSlot("2026-06-01"), null);

const crews = [
  { id: "D1-BRG1", district: "01", bookable: true, hoursPerWeek: 80, bookedThrough: "2026-12-20", size: 3 },
  { id: "D1-BRG3", district: "01", bookable: false, hoursPerWeek: null, bookedThrough: null, size: null },
  { id: "D1-CONTRACTOR", district: "01", bookable: true, hoursPerWeek: 120, bookedThrough: "2027-02-28", size: 6 }
];
const bridge = {
  district: "01", town: "Ashfield", owner: "01", adt: 3376, detourKm: 10, yearBuilt: 1900,
  lowest: 4, scour113: 8, condition: "F", posted: "A", grantEligible: false,
  floods: [{ date: "2026-07-29", type: "Flash Flood", name: "FRANKLIN", czType: "C", where: "MONTAGUE" }]
};
const scour = {
  id: "A-13-001#5", structure: "X", component: "CHANNEL", element: "Scour",
  desc: "Scour Following the July 29, 2026 flood, undermining up to 2 ft",
  severity: "Critical", urgency: "Immediate", inspDate: "2026-08-07",
  mappedTypes: [], matchedWoIds: [], qty: 18, unit: "LF"
};
const slot = E.proposeSlot(crews, bridge, scour, "2026-12-05", 24, {});
assert.equal(slot.ok, true);
assert.equal(slot.crew, "D1-CONTRACTOR");
assert.ok(slot.date >= "2027-03-01", slot.date);

const joint = {
  mappedTypes: [E.JOINT], component: "DECK", element: "Joints",
  desc: "Joints Joint seal torn", severity: "Minor", urgency: "Schedule"
};
const jointSlot = E.proposeSlot(crews, bridge, joint, "2026-12-05", 16, {});
assert.equal(jointSlot.ok, true);
assert.equal(jointSlot.crew, "D1-BRG1");
assert.ok(jointSlot.date >= "2027-04-01", jointSlot.date);

const unbooked = E.proposeSlot(crews, bridge, scour, "2026-12-05", null, {});
assert.equal(unbooked.ok, false);

const budgets = {
  laborRate: 43.05,
  districtMaintenance: { "01": { amount: 366819 }, "06": { amount: 1914947 } },
  bridgeProgramAnnual: 1422200000,
  smallBridgeAnnual: 15000000,
  smallBridgeCap: 500000,
  chapter90: { Ashfield: 526259.9 }
};
const data = {
  meta: { asOfDefault: "2026-12-05" },
  budgets,
  findings: [scour],
  bridges: { X: bridge },
  crews,
  prices: { riprap: { price: 98.5 }, jointSeal: { price: 52.5 }, guardrail: { price: 40.25 }, deckExcavation: { price: 3137.5 }, hmaPatch: { price: 317.5 } },
  hourMedians: {},
  workOrders: {}
};
let st = E.initialState(data);
assert.equal(st.rate, 43.05);
assert.equal(E.answer(data, st, { id: scour.id, action: "approve", who: "", role: "dispatcher" }).ok, false);
st.who = "D1 engineer";
assert.equal(E.answer(data, st, { id: scour.id, action: "defer", who: st.who, role: "dispatcher", reason: "" }).ok, false);
assert.equal(E.answer(data, st, { id: scour.id, action: "approve", who: st.who, role: "dispatcher" }).ok, false);
assert.equal(E.answer(data, st, { id: scour.id, action: "verify", who: st.who, role: "Dispatcher", verified: true }).ok, false);
const verified = E.answer(data, st, { id: scour.id, action: "verify", who: st.who, role: "Dispatcher", verified: true, reason: "The quote matches the report." });
assert.equal(verified.ok, true);
assert.equal(verified.state.st[scour.id].stage, "verified");
assert.equal(verified.state.log[verified.state.log.length - 1].action, "Sent to Viola Davis");
const funded = E.answer(data, verified.state, { id: scour.id, action: "fund", who: "Viola Davis", role: "Program manager", reason: "District maintenance covers the midpoint." });
assert.equal(funded.ok, true);
assert.equal(funded.state.st[scour.id].stage, "approved");
const tooSoon = E.answer(data, st, { id: scour.id, action: "fund", who: "Viola Davis", role: "Program manager", reason: "Too soon." });
assert.equal(tooSoon.ok, false);
const cards = E.buildCards(data, funded.state);
assert.equal(cards[0].stage, "approved");
assert.equal(cards[0].rank.key, "crit");
assert.equal(E.priorityOf({ severity: "Unclassified", needsReview: true }, { lowest: 4, condition: "P", posted: "P", scour113: 4 }).key, "urgent");
assert.equal(E.priorityOf({}, { lowest: 7, condition: "G", scour113: 4 }).key, "monitor");
const routed = E.answer(data, st, { id: scour.id, action: "route", who: "Denzel Washington", role: "Dispatcher", verified: true, reason: "Is the fascia a hazard to traffic?" });
assert.equal(routed.ok, true);
assert.equal(routed.state.st[scour.id].stage, "referred");
assert.equal(routed.state.log[routed.state.log.length - 1].ticket, scour.id);
const linked = E.answer(data, st, { id: scour.id, action: "link", who: "Denzel Washington", role: "Dispatcher", verified: true, reason: "Already open.", orderId: "WO-42" });
assert.equal(linked.ok, true);
assert.equal(linked.state.st[scour.id].stage, "linked");
assert.equal(linked.state.st[scour.id].linkedWoId, "WO-42");
const again = E.answer(data, linked.state, { id: scour.id, action: "link", who: "Denzel Washington", role: "Dispatcher", verified: true, reason: "Retry.", orderId: "WO-42" });
assert.equal(again.ok, false);
const other = Object.assign({}, data, { findings: [scour, { id: "OTHER", structure: "X", desc: "Another sentence", severity: "Minor", urgency: "Prioritize", mappedTypes: [], matchedWoIds: [] }] });
const shared = E.answer(other, linked.state, { id: "OTHER", action: "link", who: "Denzel Washington", role: "Dispatcher", verified: true, reason: "Same order covers this too.", orderId: "WO-42" });
assert.equal(shared.ok, true);
assert.equal(shared.state.st.OTHER.linkedWoId, "WO-42");
const jointFinding = {
  id: "J1", structure: "X", component: "DECK", element: "Joints",
  desc: "Joints Joint seal torn", severity: "Minor", urgency: "Schedule",
  mappedTypes: [E.JOINT], matchedWoIds: []
};
const dataJoint = Object.assign({}, data, { findings: [jointFinding] });
const jointState = E.initialState(dataJoint);
jointState.who = "D1 engineer";
const jointVer = E.answer(dataJoint, jointState, { id: "J1", action: "verify", who: "Denzel Washington", role: "Dispatcher", verified: true, reason: "Joint quote checked." });
const jointFund = E.answer(dataJoint, jointVer.state, { id: "J1", action: "fund", who: "Viola Davis", role: "Program manager", reason: "Fund the joint reseal." });
assert.equal(jointFund.ok, true);
const ok = E.answer(dataJoint, jointFund.state, { id: "J1", action: "schedule", who: "Keanu Reeves", role: "Engineer", verified: true, hours: 16, reason: "Calendar day is acceptable.", slotDate: "2027-04-01", dateChoice: "kept" });
assert.equal(ok.ok, true);
assert.equal(ok.state.st.J1.stage, "scheduled");
assert.ok(/Kept calendar day/.test(ok.state.log[ok.state.log.length - 1].reason));
const jointCards = E.buildCards(dataJoint, ok.state);
assert.equal(jointCards[0].state, "Active");
const commit = E.commitments(jointCards, ok.state);
assert.ok(commit.total > 0);

const triagePath = path.join(__dirname, "..", "stages", "06-triage", "output", "triage.json");
if (fs.existsSync(triagePath)) {
  const triage = JSON.parse(fs.readFileSync(triagePath, "utf8"));
  assert.equal(triage.kpis.rating.source, "data/DERIVED_rating_history.csv");
  assert.equal(triage.kpis.rating.pctSame, 93);
  const ash = triage.bridges.A130010KBDOTNBI;
  assert.ok(ash.trend.length >= 10, ash.trend.length);
  assert.ok(ash.flatYears >= 1);
  assert.equal(triage.kpis.noWorkOrder, 235);
  assert.equal(triage.kpis.findings, 307);
  let mismatches = 0;
  for (const f of triage.findings) {
    if (f.publicReport || f.ocr) continue;
    const got = E.mapWorkTypes(f.component, f.desc);
    if (JSON.stringify(got) !== JSON.stringify(f.mappedTypes)) mismatches++;
  }
  assert.equal(mismatches, 0);
  const state = E.initialState(triage);
  const stacked = E.stack(E.buildCards(triage, state), "all");
  const raised = stacked.filter(c => c.state === "Raised");
  assert.equal(raised[0].id, "A-13-001#5");
  const batch = E.dayBatch(raised);
  assert.ok(batch.length >= 4 && batch.length <= 8);
  assert.ok(batch.every(c => c.structure === batch[0].structure) || batch.length <= 8);
}

const wet = Object.assign({}, bridge, {
  forecast: {
    asOf: "2026-12-05T16:29:00Z",
    days: [
      { date: "2026-12-21", bad: true, heavy: true, text: "Light Rain", temp: 40, pop: 90 },
      { date: "2026-12-22", bad: false, heavy: false, text: "Sunny", temp: 44, pop: 0 }
    ],
    workable7: 1
  }
});
const paint = {
  mappedTypes: [E.PAINT], component: "SUPER", element: "Beams/girders",
  desc: "Paint system failed", severity: "Moderate", urgency: "Prioritize"
};
const paintSlot = E.proposeSlot(crews, wet, paint, "2026-12-05", 24, {});
assert.equal(paintSlot.ok, true);
assert.equal(paintSlot.date, "2026-12-21");
assert.equal(paintSlot.suggestedDate, "2026-12-22");
const scourFx = Object.assign({}, scour, { mappedTypes: [] });
const cardsFx = E.buildCards({
  meta: data.meta, budgets, findings: [scourFx], bridges: { X: wet },
  crews, prices: data.prices, hourMedians: {}, workOrders: {}
}, E.initialState(data));
assert.ok(cardsFx[0].triggers.includes("FORECAST"));

console.log("engine tests passed");
