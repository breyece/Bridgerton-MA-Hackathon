{
let DATA = JSON.parse(document.getElementById("data").textContent);
const SAMPLE_DATA = DATA;
const E = BridgeEngine;
const DEMO = new URLSearchParams(location.search).get("demo") === "1";
const KEY = DEMO ? "bridgeFollowUpDesk.demo" : "bridgeFollowUpDesk.v4";
const PERSONA = {
  pm: { who: "Viola Davis", role: "Program manager" },
  dispatcher: { who: "Denzel Washington", role: "Dispatcher" },
  engineer: { who: "Keanu Reeves", role: "Engineer" }
};
const DEMO_NAMES = ["Viola Davis", "Denzel Washington", "Keanu Reeves", "Sandra Bullock", "Idris Elba", "Meryl Streep"];
const STAGES = ["found", "verified", "referred", "approved", "scheduled", "progress", "done"];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = n => n == null || Number.isNaN(+n) ? "—" : "$" + Math.round(+n).toLocaleString();
function fmtDay(s) {
  if (!s) return "—";
  const d = new Date(String(s).slice(0, 10) + "T12:00:00Z");
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
function hq(text) {
  return '<span class="hq" tabindex="0" role="button" aria-label="Help">?<span class="tipb">' + esc(text) + "</span></span>";
}
function rangeText(cost) {
  if (!cost || cost.low == null) return "—";
  return money(cost.low) + "–" + money(cost.high);
}
let S = E.initialState(DATA);
S.role = "pm";
S.personRole = S.personRole || "Program manager";
S.selected = null;
S.tableFilter = "nowo";
S.query = "";
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved && saved.st) S = Object.assign(S, saved);
} catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
let CARDS = [];
function recompute() { CARDS = E.stack(E.buildCards(DATA, S), S.filter || "all"); }
function byId(id) { return CARDS.find(c => c.id === id); }
function commit() { return E.commitments(CARDS, S); }
function stageOf(c) { return (c.st && c.st.stage) || (c.stage) || "found"; }
function queue() {
  const want = S.role === "pm" ? "verified" : S.role === "engineer" ? null : "found";
  let rows = CARDS.filter(c => {
    const s = stageOf(c);
    if (S.role === "engineer") return s === "referred" || s === "accepted" || s === "approved" || s === "scheduled" || s === "progress";
    return s === want;
  });
  const q = (S.query || "").toLowerCase();
  if (q) rows = rows.filter(c => (c.finding.bdept + " " + (c.finding.structure || "") + " " + (c.bridge.town || "") + " " + (c.finding.desc || "") + " " + (c.finding.quote || "")).toLowerCase().includes(q));
  rows.sort((a, b) => ((a.rank && a.rank.level) || 9) - ((b.rank && b.rank.level) || 9) || String(a.finding.bdept).localeCompare(String(b.finding.bdept)));
  if (S.tableFilter === "cost") rows.sort((a, b) => (b.cost.high || 0) - (a.cost.high || 0));
  return rows;
}
function costSpan(rows) {
  let low = 0, high = 0, any = false;
  rows.forEach(c => { if (c.cost && c.cost.low != null) { any = true; low += c.cost.low; high += c.cost.high; } });
  return any ? { low, high } : null;
}
function lastShort(c) {
  const b = c.bridge || {};
  const dates = [b.lastClosed && b.lastClosed.date, b.lastOpen && b.lastOpen.date, c.finding.inspDate].filter(Boolean).sort();
  return dates.length ? fmtDay(dates[dates.length - 1]) : "—";
}
function prov(kind) { return '<span class="prov">' + kind + "</span>"; }
function needsEngineer(f) {
  return !!f && (f.severity === "Critical" || f.severity === "Severe" || f.urgency === "Immediate" || f.urgency === "ASAP");
}
function bandName(n) {
  if (n == null || n === "") return "";
  n = +n;
  if (n <= 4) return "Poor";
  if (n <= 6) return "Fair";
  return "Good";
}
function healthChart(bridge) {
  const series = bridge && bridge.trend;
  if (!series || !series.length) return "<p class=\"muted\">No rating history for this bridge.</p>";
  const w = 520, h = 168, left = 28, right = 8, top = 10, bottom = 22;
  const ys = series.map(p => p[0]);
  const minY = ys[0], maxY = ys[ys.length - 1];
  const x = y => left + (maxY === minY ? (w - left - right) / 2 : (y - minY) / (maxY - minY) * (w - left - right));
  const Y = v => top + (9 - Number(v)) / 9 * (h - top - bottom);
  const band = (a, b, cls) => '<rect class="' + cls + '" x="' + left + '" y="' + Y(b).toFixed(1) + '" width="' + (w - left - right) + '" height="' + Math.max(1, Y(a) - Y(b)).toFixed(1) + '" opacity="0.18"/>';
  let svg = '<svg class="chart" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Condition rating by year">';
  svg += band(0, 4, "pri-crit") + band(4, 6, "pri-urgent") + band(6, 9, "pri-routine");
  for (const tick of [0, 4, 5, 6, 7, 9]) svg += '<text x="2" y="' + (Y(tick) + 3).toFixed(1) + '" font-size="10" fill="currentColor">' + tick + "</text>";
  svg += '<text x="' + x(minY) + '" y="' + (h - 4) + '" font-size="10" fill="currentColor">' + minY + "</text>";
  svg += '<text x="' + (x(maxY) - 24) + '" y="' + (h - 4) + '" font-size="10" fill="currentColor">' + maxY + "</text>";
  const d = series.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join("");
  const last = series[series.length - 1];
  svg += '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2"/>';
  svg += '<circle cx="' + x(last[0]).toFixed(1) + '" cy="' + Y(last[1]).toFixed(1) + '" r="3.5" fill="currentColor"/>';
  svg += '<text x="' + Math.min(w - 90, x(last[0]) + 6).toFixed(1) + '" y="' + Math.max(14, Y(last[1]) - 6).toFixed(1) + '" font-size="11" fill="currentColor">Now ' + last[1] + " " + bandName(last[1]) + "</text>";
  svg += '<text x="' + (left + 4) + '" y="' + (Y(2) + 4).toFixed(1) + '" font-size="10" fill="currentColor">Poor 0–4</text>';
  svg += '<text x="' + (left + 4) + '" y="' + (Y(5.5) + 4).toFixed(1) + '" font-size="10" fill="currentColor">Fair 5–6</text>';
  svg += '<text x="' + (left + 4) + '" y="' + (Y(8) + 4).toFixed(1) + '" font-size="10" fill="currentColor">Good 7–9</text>';
  svg += '<text x="2" y="10" font-size="10" fill="currentColor">Rating</text>';
  svg += "</svg>";
  return svg;
}
function flatLine(bridge) {
  const series = bridge && bridge.trend;
  if (!series || !series.length) return "No rating history for this bridge.";
  const last = series[series.length - 1];
  const n = bridge.flatYears || 1;
  const since = series[Math.max(0, series.length - n)][0];
  const band = bandName(last[1]);
  if (n >= 2) return "Lowest rating " + last[1] + " (" + band + ") since " + since + ", unchanged " + n + " years.";
  return "Lowest rating " + last[1] + " (" + band + ") in " + last[0] + ". It changed from the prior year on file.";
}
function weatherCell(c) {
  const slot = c.slot;
  if (slot && slot.suggestedDate) return esc((slot.weather || "Poor weather") + ". Suggest " + fmtDay(slot.suggestedDate) + (slot.suggestTemp != null ? ", " + slot.suggestTemp + "F" : ""));
  return esc(E.weatherLine(c.bridge, c.finding) || "—");
}

const HELP = {
  name: "Your name is stored on this browser and written on every audit line. Use it before you request or schedule.",
  role: "Program manager, Dispatcher, or Engineer. Stored with your name. The audit line records both.",
  asof: "The date the desk uses for winter rules and forecast days. Demo day is 5 Dec 2026. Changing it does not send anything.",
  rate: "Loaded crew dollars per hour. Default $43.05 is the BLS wage times 1.50. The cost range moves when you change it.",
  export: "Copies the audit log as CSV: time, as-of date, role, name, finding, action, reason. Nothing is uploaded.",
  approve: "Step 1. Writes a work-order request with your name, role, and the time. It does not book a crew yet.",
  schedule: "Step 2. Books the crew on the date you kept or accepted. The budget uses the midpoint of the cost range.",
  defer: "Sets the row aside. A reason is required. No crew is booked.",
  escalate: "Sends the row to contract or engineer review. A reason is required. No crew is booked.",
  hours: "Crew hours for this task. Typed hours are used when the work-order log has no median.",
  keep: "Schedules the calendar day from the crew’s booked-through date and the winter ban. Weather does not move it.",
  accept: "Schedules the drier day the forecast suggests. Your choice is written in the audit log.",
  verify: "Check this only after you have read the quote and the page. Request and schedule stay blocked until you do.",
  rationale: "Why you are requesting, scheduling, deferring, or escalating. The line is locked after it is saved. A new decision adds another log row.",
  engineer: "Critical, Severe, Immediate, and ASAP findings go to the engineer list. They are not given a crew date.",
  reopen: "The saved decision stays in the log. This opens a new decision, which is another row, not an edit.",
  prov: "PUBLIC is a published record. DERIVED is computed from public records. SIMULATED is a stand-in from the event files. ESTIMATE is a calculated range, not a bid.",
  kpiBudget: "District 1 plus District 6 maintenance, minus the midpoint of costs you have scheduled.",
  kpiBurn: "Share of that maintenance pot already scheduled in this browser.",
  kpiNowo: "Text findings with no matching work order. Click to show only those rows.",
  kpiCost: "Low-to-high estimate for the rows in the queue. Click to sort by the high end.",
  spark: "Y axis is the NBI condition rating, 0 worst to 9 best. Shaded bands are Poor 0–4, Fair 5–6, and Good 7–9. The line is the lowest of deck, superstructure, substructure, and culvert each year. Joined on the current structure number.",
  drop: "Likely to drop when the lowest rating has fallen in an earlier year, is still 5 or below, and any one of these is true: it has sat there at least 5 years, scour item 113 is 5 or below, or the bridge was built at least 80 years ago. The sentence lists which of those fired. It is not a model score.",
  pri: "Critical: closed, scour item 113 at 3 or below, lowest rating 0–2, or a Critical/Immediate finding. Urgent: Poor, posted, or lowest rating 3–4, or Severe/ASAP. Item 113 of 4 or 5 is stable for the assessed scour, not scour critical. Routine: Fair or lowest 5–6. Monitor: the rest. Needs review: an unclassified sentence that is not already Critical or Urgent. Evidence reviewed is a separate check.",
  route: "Sends this ticket to the engineer with the rationale as the referral question. A Critical ticket does not wait for funding. The ticket id does not change.",
  link: "Records an existing work order id and removes the ticket from every active queue.",
  engineerAct: "Accept keeps it with you. Return to dispatcher puts it back in that queue only. Resolve closes it. Each step is a new log row.",
  atRisk: "Critical or Urgent bridges that are still Found. The dispatcher has not verified a quote, so there is no funding decision yet.",
  quote: "The quote is the extract from that page. The link opens the source PDF. This page does not host the file and does not upload anything. Read the quote before you check the box.",
  reconcile: "Repeated: same component and same words as the prior report, with the same quantity, severity, and urgency. Changed: one of those three differs. Newly documented: this report has no matching prior line. Prior resolution unknown: there is no prior report, so a missing line is not called fixed.",
  search: "Filters the table by bridge number, town, or finding words. It stays on this device.",
  theme: "Switches night and day. Night is the default."
};

function countStage(stage) { return CARDS.filter(c => stageOf(c) === stage).length; }
function renderKpis() {
  const alloc = (S.budgets.district01 || 0) + (S.budgets.district06 || 0);
  const left = alloc - commit().total;
  let tiles;
  if (S.role === "dispatcher") {
    const mine = CARDS.filter(c => stageOf(c) === "found");
    tiles = [
      ["q", String(mine.length), "In your queue", "Tickets at Found. Only you see this list.", ""],
      ["q", String(mine.filter(c => c.rank && c.rank.key === "crit").length), "Critical", "Critical tickets in your queue. Route these to the engineer.", ""],
      ["q", String(mine.filter(c => c.rank && c.rank.needsReview).length), "Needs review", "Unclassified or OCR sentences still at Found.", ""],
      ["q", String(countStage("verified")), "Sent to Viola Davis", "Verified tickets waiting on the program manager.", ""]
    ];
  } else if (S.role === "engineer") {
    tiles = [
      ["q", String(countStage("referred")), "Referrals", "Sent straight to you. Accept, return, or resolve.", ""],
      ["q", String(countStage("approved") + countStage("accepted")), "Ready to schedule", "Funded or accepted, still without a crew date.", "SIMULATED"],
      ["q", String(countStage("scheduled")), "Scheduled", "A crew and a date are set.", "SIMULATED"],
      ["q", String(countStage("progress")), "In progress", "The crew has started.", ""]
    ];
  } else {
    tiles = [
      ["q", String(atRiskCount()), "At risk, no action", HELP.atRisk, ""],
      ["q", String(countStage("verified")), "Waiting on you", "Verified quotes ready for a funding decision.", ""],
      ["budget", money(left), "Budget left", HELP.kpiBudget, "PUBLIC"],
      ["burn", String(countStage("done")), "Done", "Tickets marked done or resolved.", ""]
    ];
  }
  document.getElementById("kpis").innerHTML = tiles.map(([id, n, label, help, kind]) =>
    '<button type="button" class="tile" data-kpi="' + id + '"><b>' + esc(n) + "</b><span>" + (kind ? prov(kind) : "") + esc(label) + " " + hq(help) + "</span></button>"
  ).join("");
}

function renderBudget(cmt) {
  const alloc = (S.budgets.district01 || 0) + (S.budgets.district06 || 0);
  const pct = alloc ? Math.min(100, Math.round(100 * cmt.total / alloc)) : 0;
  const k = DATA.kpis;
  const nbi = DATA.meta && DATA.meta.mode === "nbi";
  const gap = !nbi && k.findings ? Math.round(100 * k.noWorkOrder / k.findings) : 0;
  const sample = Object.values(DATA.bridges).find(b => b.forecast);
  const work = sample && sample.forecast ? sample.forecast.workable7 : null;
  const second = nbi
    ? '<h2 style="margin-top:22px">Poor, posted, or scour</h2><p>' + k.watch + ' of ' + k.findings + ' NBI rows. This is not a work-order count. No public statewide work-order file was joined.</p><div class="bar"><i style="width:' + (k.findings ? Math.round(100 * k.watch / k.findings) : 0) + '%"></i></div>'
    : '<h2 style="margin-top:22px">Findings with no work order</h2><p>' + k.noWorkOrder + ' of ' + k.findings + ' text findings. This snapshot, not a yearly trend.</p><div class="bar"><i style="width:' + gap + '%"></i></div>';
  return '<section class="panel"><h2>Budget burn</h2><p>' + prov("ESTIMATE") + money(cmt.total) + " scheduled of " + prov("PUBLIC") + money(alloc) + " maintenance. " + hq(HELP.prov) + '</p><div class="bar"><i style="width:' + pct + '%"></i></div>'
    + second
    + (k.rating && k.rating.source ? '<h2 style="margin-top:22px">Ratings stay flat</h2><p>' + k.rating.pctSame + '% of consecutive year-pairs are unchanged (' + k.rating.same + ' of ' + k.rating.pairs + ', 1997–2025). ' + hq(HELP.spark) + '</p>' : '')
    + (work == null ? "" : '<p class="muted">' + work + ' of the next 7 forecast days look workable. Forecast ' + esc(String(sample.forecast.asOf || "").slice(0, 16).replace("T", " ")) + ' UTC.</p>')
    + '</section>';
}

function renderTable(rows) {
  const head = "<tr><th>Bridge</th><th>Town</th><th>Finding</th><th>Priority</th><th>Est. cost</th><th>Hours</th><th>Weather window</th><th>Last action</th><th>Status</th></tr>";
  const body = rows.slice(0, 400).map(c => '<tr data-pick="' + esc(c.id) + '"' + (S.selected === c.id ? ' class="sel"' : "") + "><td>" + esc(c.finding.bdept) + "</td><td>" + esc(c.bridge.town || "") + "</td><td>" + esc((c.finding.quote || c.finding.desc || "").slice(0, 80)) + "<br><span class=\"muted\">" + esc(c.id) + "</span></td><td><span class=\"pill pri-" + esc((c.rank && c.rank.key) || "monitor") + "\">" + esc((c.rank && c.rank.name) || "") + "</span></td><td>" + rangeText(c.cost) + '</td><td>' + (c.hours == null ? "—" : c.hours) + "</td><td>" + weatherCell(c) + "</td><td>" + lastShort(c) + "</td><td>" + esc(c.status) + "</td></tr>").join("");
  const empty = {
    pm: "No verified tickets are waiting for funding. The dispatcher reviews new findings first.",
    dispatcher: "No new findings are waiting for review.",
    engineer: "No funded or referred tickets are waiting. The dispatcher reviews findings, and the program manager funds routine work."
  };
  const none = rows.length ? "" : "<p>" + esc(empty[S.role] || empty.dispatcher) + "</p>";
  const note = S.reportNote ? "<p>" + esc(S.reportNote.text) + "</p>" : "";
  const upload = S.role === "dispatcher"
    ? '<label class="field">Inspection report <input id="reportFile" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf"></label>' + note
    : "";
  return '<section class="panel"><h2>What needs my decision?</h2>' + upload + '<div class="tools"><input id="q" placeholder="Search bridge, town, or words from the quote" value="' + esc(S.query) + '" aria-label="Search">' + hq(HELP.search) + "</div>" + none + "<table><thead>" + head + "</thead><tbody>" + body + "</tbody></table><p class=\"muted\">" + rows.length + " in this queue." + (rows.length > 400 ? " Showing 400." : "") + "</p></section>";
}

function renderCrew() {
  const bars = (DATA.crews || []).filter(c => c.bookable).map(c => {
    const weeks = c.hoursPerWeek ? Math.min(100, Math.round(100 * (c.backlogHours || 0) / (c.hoursPerWeek * 4))) : 0;
    return "<div style=\"margin:10px 0\">" + prov("SIMULATED") + "<strong>" + esc(c.persona || "Demo crew") + "</strong> <span class=\"muted\">" + esc(c.id) + " through " + esc(c.bookedThrough || "—") + "</span><div class=\"bar\"><i style=\"width:" + weeks + "%\"></i></div></div>";
  }).join("");
  const scheduled = CARDS.filter(c => c.status === "Scheduled");
  const top = scheduled[0];
  const slot = top && top.slot && top.slot.ok ? fmtDay(top.st ? top.slot.date : top.slot.date) + " · " + top.slot.crew : "No slot yet";
  const review = CARDS.filter(c => c.status === "Engineer review").slice(0, 12).map(c => "<p>" + prov(c.finding.simulated ? "SIMULATED" : "PUBLIC") + esc(c.finding.bdept) + " · " + esc(c.finding.severity || "") + " " + esc(c.finding.urgency || "") + "</p>").join("");
  return '<section class="panel"><h2>Next scheduled</h2><p style="font-size:28px;margin:8px 0">' + esc(slot) + '</p><h2 style="margin-top:18px">Engineer review</h2>' + (review || '<p class="muted">No finding is waiting on an engineer.</p>') + ' ' + hq(HELP.engineer) + '<h2 style="margin-top:18px">Crew capacity</h2>' + bars + "</section>";
}

function renderDetail() {
  const c = byId(S.selected);
  if (!c) return '<p class="muted">Select a row.</p>';
  const f = c.finding, st = S.st[c.id] || {};
  const slot = c.slot || {};
  const suggest = slot.suggestedDate
    ? (slot.weather || "Poor weather") + ". Suggest " + fmtDay(slot.suggestedDate) + (slot.suggestTemp != null ? ", " + slot.suggestTemp + "F" : "") + (slot.suggestText ? ", " + slot.suggestText : "")
    : "";
  const cite = f.page ? ("Page " + f.page) : "No report page";
  const link = f.sourceUrl ? '<a href="' + esc(f.sourceUrl) + '" target="_blank" rel="noopener">Open the report at this page</a>' : esc(f.file || "");
  const kind = f.simulated ? "SIMULATED" : (f.provenanceUnknown ? "" : "PUBLIC");
  const sim = f.simulated ? prov("SIMULATED") + "Simulated finding. " : "";
  const step = E.nextStep(f, c.bridge, DATA.crews, S.asOf);
  return '<p class="muted">' + sim + (f.ocr ? "OCR, lower confidence. " : "") + esc(f.file || "") + "</p>"
    + "<p class=\"muted\">Ticket " + esc(c.id) + " · " + esc(woStatus(c)) + "</p>"
    + (scourNote(c.bridge) ? "<p>" + esc(scourNote(c.bridge)) + ' <a href="https://www.fhwa.dot.gov/engineering/hydraulics/policymemo/revguide.cfm">FHWA item 113</a></p>' : "")
    + "<h2>" + esc(f.bdept) + " · " + esc(c.bridge.town || "") + "</h2>"
    + healthChart(c.bridge) + "<p class=\"muted\">" + prov("DERIVED") + esc(flatLine(c.bridge)) + " " + hq(HELP.spark) + "</p>"
    + ((E.likelyDrop(c.bridge).flag) ? "<p>" + esc(E.likelyDrop(c.bridge).text) + " " + hq(HELP.drop) + "</p>" : "")
    + "<blockquote><p>" + (kind ? prov(kind) : "") + esc(f.quote || f.desc || "") + "</p><p class=\"muted\">" + esc(cite) + ". " + link + " " + hq(HELP.quote) + "</p></blockquote>"
    + (f.inspectorPriority ? "<p>Inspector priority: " + esc(f.inspectorPriority) + "</p>" : "")
    + (step ? "<p>Proposed next step: " + esc(step.action) + "</p><p class=\"muted\">" + esc(step.constraint) + "</p>" : "")
    + (f.note ? "<p class=\"muted\">" + esc(f.note) + "</p>" : "")
    + "<p>" + prov("ESTIMATE") + "Estimate " + rangeText(c.cost) + " " + hq(HELP.prov) + "</p>"
    + '<label class="check"><input type="checkbox" data-verify ' + (st.verified ? "checked" : "") + (st.locked ? " disabled" : "") + "> I reviewed the evidence " + hq(HELP.verify) + "</label>"
    + '<label class="field">Hours ' + prov("ESTIMATE") + '<input data-hours value="' + (c.hours == null ? "" : esc(c.hours)) + '" style="width:72px"' + (st.locked ? " disabled" : "") + "> " + hq(HELP.hours) + "</label>"
    + roleActions(c, st, slot, suggest);
}

function scourNote(bridge) {
  const s = bridge && bridge.scour113;
  if (s == null || s === "" || s === "N") return "";
  if (typeof s === "number" && s <= 3) return "Item 113 is " + s + ": scour critical.";
  if (s === 4) return "Item 113 is 4: stable for the assessed scour condition. Protective action is needed. This is not scour critical.";
  if (s === 5) return "Item 113 is 5: stable for the assessed scour condition. Scour is within the footing or piles.";
  return "Item 113 is " + s + ".";
}
function woStatus(c) {
  const f = c.finding || {};
  const st = c.st || {};
  if (st.linkedWoId) return "Linked to " + st.linkedWoId;
  if (f.publicReport || (DATA.meta && DATA.meta.mode === "nbi")) return "Work-order status unknown";
  if (f.matchedWoIds && f.matchedWoIds.length) return "Matching work order " + f.matchedWoIds[0];
  if (f.simulated) return "No matching work order in the simulated log";
  return "Work-order status unknown";
}
function roleActions(c, st, slot, suggest) {
  const stage = stageOf(c);
  const rank = c.rank || { name: "", key: "monitor", needsReview: false };
  const head = '<p class="pri-' + esc(rank.key) + '">Priority ' + esc(rank.name) + (rank.needsReview && rank.key !== "review" ? " · Needs review" : "") + " " + hq(HELP.pri) + "</p>";
  const draft = (S.drafts && S.drafts[c.id]) || "";
  const reason = (st.reason ? '<p class="muted">Saved rationale: ' + esc(st.reason) + "</p>" : "")
    + '<input class="txt" data-reason placeholder="Rationale" aria-label="Rationale" value="' + esc(draft) + '"> ' + hq(HELP.rationale);
  const ticket = '<p class="muted">Ticket ' + esc(c.id) + " · " + esc(ownerLine(stage)) + "</p>"
    + (c.finding.simulated ? "<p>" + prov("SIMULATED") + "Simulated finding. A crew date uses a simulated calendar.</p>" : "");
  let body = "";
  if (S.role === "dispatcher" && stage === "found") {
    const routine = rank.key === "crit"
      ? ""
      : '<button type="button" class="btn p" data-a="verify">Verify quote</button> ' + hq(HELP.verify);
    const direct = rank.key === "crit" ? '<p class="muted">Critical referrals go to the engineer. They do not wait for a funding step.</p>' : "";
    body = direct + routine
      + '<button type="button" class="btn" data-a="route">Route to engineer</button> ' + hq(HELP.route)
      + '<label class="field">Order id <input data-order placeholder="Existing order" aria-label="Existing work order" value="' + esc((S.orderDrafts && S.orderDrafts[c.id]) || "") + '"></label>'
      + '<button type="button" class="btn" data-a="link">Link existing work order</button> ' + hq(HELP.link);
  } else if (S.role === "pm" && stage === "verified") {
    body = '<button type="button" class="btn p" data-a="fund">Approve and fund</button> ' + hq(HELP.approve);
  } else if (S.role === "engineer" && stage === "referred") {
    body = "<p>Referral: " + esc(st.referral || "") + "</p><p class=\"muted\">Evidence reviewed: " + (st.evidenceVerified ? "yes" : "no") + ".</p>"
      + '<button type="button" class="btn p" data-a="accept">Accept</button> '
      + '<button type="button" class="btn" data-a="return">Return to dispatcher</button> '
      + '<button type="button" class="btn" data-a="resolve">Resolve</button> ' + hq(HELP.engineerAct);
  } else if (S.role === "engineer" && (stage === "approved" || stage === "accepted")) {
    body = (suggest ? "<p>" + esc(suggest) + "</p>" : "<p class=\"muted\">" + (slot.ok ? ("Calendar " + fmtDay(slot.date) + " · " + (slot.persona ? slot.persona + " · " : "") + slot.crew) : esc(slot.reason || "Enter hours")) + "</p>")
      + '<button type="button" class="btn" data-a="schedule" data-choice="suggested"' + (!slot.suggestedDate ? " disabled" : "") + ">Schedule suggested day</button> " + hq(HELP.accept)
      + '<button type="button" class="btn p" data-a="schedule" data-choice="kept"' + (!slot.ok ? " disabled" : "") + ">Keep calendar day</button> " + hq(HELP.keep);
  } else if (S.role === "engineer" && stage === "scheduled") {
    body = "<p>Scheduled " + esc(st.slotDate || "") + ".</p>" + '<button type="button" class="btn p" data-a="start">Mark in progress</button>';
  } else if (S.role === "engineer" && stage === "progress") {
    body = '<button type="button" class="btn p" data-a="finish">Mark done</button>';
  } else {
    const who = stage === "found" ? "Dispatcher" : stage === "verified" ? "Program manager" : stage === "done" ? "no one" : "Engineer";
    body = "<p class=\"muted\">This ticket is with the " + who + ". It is " + esc(E.stageLabel(stage)) + ".</p>";
  }
  return head + ticket + '<div class="steps">' + reason + body + '<p class="muted">Evidence reviewed is separate from priority. A rationale is required before the ticket moves.</p></div>';
}
function ownerLine(stage) {
  if (stage === "found") return "Owner: Dispatcher. Next: verify, route to the engineer, or link an existing order.";
  if (stage === "verified") return "Owner: Program manager. Next: approve and fund.";
  if (stage === "referred") return "Owner: Engineer. Next: accept, return to the dispatcher, or resolve.";
  if (stage === "accepted" || stage === "approved") return "Owner: Engineer. Next: set a crew date. The calendar is simulated.";
  if (stage === "scheduled") return "Owner: Engineer. Next: mark in progress.";
  if (stage === "progress") return "Owner: Engineer. Next: mark done.";
  if (stage === "linked") return "Owner: none. The existing order id is kept. This ticket is out of the active queues.";
  if (stage === "done") return "Owner: none. Next: none. It is done.";
  return "Owner: Dispatcher.";
}
function atRiskCount() {
  const ids = new Set();
  CARDS.forEach(c => {
    if ((c.rank.key === "crit" || c.rank.key === "urgent") && stageOf(c) === "found") ids.add(c.structure || c.id);
  });
  return ids.size;
}
function renderStepper() {
  const counts = {};
  STAGES.forEach(s => counts[s] = 0);
  CARDS.forEach(c => { const s = stageOf(c); if (counts[s] != null) counts[s] += 1; });
  const labels = { found: "Found", verified: "Verified", approved: "Approved and funded", scheduled: "Scheduled", progress: "In progress", done: "Done" };
  const show = ["found", "verified", "approved", "scheduled", "progress", "done"];
  document.getElementById("stepper").innerHTML = show.map(s => "<li><b>" + (counts[s] || 0) + "</b>" + labels[s] + "</li>").join("");
}
function renderDone() {
  const today = (S.asOf || "").slice(0, 10);
  const rows = CARDS.filter(c => stageOf(c) === "done" && (c.st.doneOn || "").slice(0, 10) === today);
  if (!rows.length) return "<h2>Done today</h2><p class=\"muted\">Nothing has been marked done for this as-of date.</p>";
  return "<h2>Done today</h2>" + rows.slice(0, 8).map(c => "<p>" + esc(c.finding.bdept) + " · " + esc(c.bridge.town || "") + "</p>").join("");
}
function render() {
  recompute();
  if (!S.who) { S.who = PERSONA.pm.who; S.personRole = PERSONA.pm.role; }
  const mine = queue();
  if (!mine.some(c => c.id === S.selected)) {
    const demo = mine.find(c => c.id === "PUB-A-13-020#11");
    S.selected = (demo || mine[0] || {}).id || null;
  }
  document.querySelectorAll("#sets button").forEach(bt => bt.setAttribute("aria-pressed", (S.dataset || "sample") === bt.dataset.set || ((S.dataset || "sample") === "sample" && bt.dataset.set === "sample") ? "true" : "false"));
  document.documentElement.setAttribute("data-theme", S.theme || "night");
  document.getElementById("theme").textContent = (S.theme || "night") === "night" ? "Day" : "Night";
  const reset = document.getElementById("resetDemo");
  if (reset) reset.hidden = !DEMO;
  const view = document.getElementById("viewAs");
  if (view) view.value = S.role || "pm";
  const whoLine = document.getElementById("personaLine");
  if (whoLine) whoLine.textContent = "Demo persona " + (S.who || "");
  document.getElementById("asof").value = S.asOf;
  document.getElementById("rate").value = S.rate == null ? "" : S.rate;
  renderStepper();
  renderKpis();
  const cmt = commit();
  const main = document.getElementById("main");
  const detail = document.getElementById("detail");
  const pageTitle = S.role === "pm" ? "Program manager" : S.role === "engineer" ? "Engineer" : "Dispatcher";
  if (S.role === "pm") {
    main.innerHTML = '<section class="panel"><p class="muted">' + pageTitle + " · " + esc(S.who || "") + '</p><p class="muted">At-risk bridges with no action ' + hq(HELP.atRisk) + '</p><p class="hero">' + atRiskCount() + '</p><p class="muted">Critical or Urgent, still Found. The dispatcher has not verified them.</p></section>' + '<h2 style="margin:16px 0 8px">Budget</h2>' + renderBudget(cmt) + '<section class="panel">' + renderDone() + "</section>" + renderTable(queue());
    detail.innerHTML = renderDetail();
  }
  else if (S.role === "engineer") { main.innerHTML = '<section class="panel"><p class="muted">' + pageTitle + " · " + esc(S.who || "") + "</p>" + renderDone() + "</section>" + renderCrew() + renderTable(queue()); detail.innerHTML = renderDetail(); }
  else { main.innerHTML = '<section class="panel"><p class="muted">' + pageTitle + " · " + esc(S.who || "") + "</p><p>Your queue is Found only.</p>" + renderDone() + "</section>" + renderTable(queue()); detail.innerHTML = renderDetail(); }
  document.getElementById("foot").textContent = "On this device only. Nothing is sent. Estimates use the crew rate.";
}

function switchSet(name) {
  const apply = next => { DATA = next; S.dataset = name; S.selected = null; recompute(); render(); };
  if (name === "sample") { apply(SAMPLE_DATA); return; }
  if (window.STATEWIDE) { apply(window.STATEWIDE); return; }
  const s = document.createElement("script");
  s.src = "statewide.js";
  s.onload = () => apply(window.STATEWIDE);
  s.onerror = () => alert("Statewide data did not load. Keep statewide.js beside this page.");
  document.body.appendChild(s);
}
function toast(text) {
  const el = document.getElementById("toast");
  if (!el || !text) return;
  el.hidden = false;
  el.textContent = text;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2200);
}
function doAnswer(id, action, host, extra) {
  readIdentity();
  if (!S.who || !S.who.trim()) { alert("Enter your name first."); return; }
  const reasonEl = host.querySelector && host.querySelector("[data-reason]");
  const hoursEl = host.querySelector && host.querySelector("[data-hours]");
  const res = E.answer(DATA, S, Object.assign({
    id, action,
    who: S.who,
    role: S.personRole,
    reason: reasonEl ? reasonEl.value : "",
    orderId: host.querySelector && host.querySelector("[data-order]") ? host.querySelector("[data-order]").value : "",
    hours: hoursEl ? hoursEl.value : undefined,
    verified: !!(host.querySelector && host.querySelector("[data-verify]") && host.querySelector("[data-verify]").checked)
  }, extra || {}));
  if (!res.ok) { alert(res.error); return; }
  S = res.state;
  if (S.drafts) delete S.drafts[id];
  save();
  const last = S.log[S.log.length - 1];
  const stage = id && S.st[id] ? S.st[id].stage : "";
  const owner = stage === "verified" ? "Viola Davis" : stage === "found" ? "Denzel Washington" : (stage === "linked" || stage === "done") ? "no one" : "Keanu Reeves";
  toast((last && (last.ticket || last.findingId) ? (last.ticket || last.findingId) + " " : "") + (last && last.action ? last.action : "Saved") + ". Owner now: " + owner + ".");
  render();
}

document.addEventListener("click", e => {
  const t = e.target;
  const qmark = t.closest && t.closest(".hq");
  document.querySelectorAll(".hq.on").forEach(el => { if (el !== qmark) el.classList.remove("on"); });
  if (qmark && (t === qmark || t.parentElement === qmark)) { qmark.classList.toggle("on"); return; }
  if (t.id === "theme") { S.theme = (S.theme || "night") === "night" ? "day" : "night"; save(); render(); return; }
  if (t.id === "copy") {
    const cell = v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const header = ["logged_at", "role", "who", "ticket", "bridge_id", "action", "rationale", "order_id"].join(",");
    const lines = S.log.map(l => [l.at, l.role, l.who, l.ticket || l.findingId, l.structure, l.action, l.reason, l.orderId || ""].map(cell).join(","));
    const csv = [header].concat(lines).join("\n");
    const out = document.getElementById("out");
    out.value = csv; out.style.display = "block";
    if (navigator.clipboard) navigator.clipboard.writeText(csv).catch(() => {});
    return;
  }
  if (t.dataset && t.dataset.set) { switchSet(t.dataset.set); return; }
  if (t.id === "resetDemo") {
    localStorage.removeItem("bridgeFollowUpDesk.demo");
    location.href = location.pathname + "?demo=1";
    return;
  }
  if (t.dataset && t.dataset.kpi) {
    if (t.dataset.kpi === "budget" || t.dataset.kpi === "burn") S.role = "pm";
    else if (t.dataset.kpi === "nowo" || t.dataset.kpi === "cost") S.role = "dispatcher";
    save(); render(); return;
  }
  const pick = t.closest && t.closest("[data-pick]");
  if (pick) { S.selected = pick.dataset.pick; save(); render(); return; }
  if (t.dataset && t.dataset.a) {
    const host = document.getElementById("detail");
    const id = S.selected;
    if (!id) return;
    const go = () => {
    if (t.dataset.a === "schedule") {
      const c = byId(id);
      const choice = t.dataset.choice;
      const slotDate = choice === "suggested" ? c.slot.suggestedDate : c.slot.date;
      doAnswer(id, "schedule", host, { slotDate, dateChoice: choice === "suggested" ? "suggested" : "kept" });
      return;
    }
    doAnswer(id, t.dataset.a, host);
    };
    const row = document.querySelector('tr[data-pick="' + id + '"]');
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (row && !reduce) { row.classList.add("leave"); setTimeout(go, 180); }
    else go();
  }
});
function readIdentity() {
  const persona = PERSONA[S.role] || PERSONA.pm;
  S.who = persona.who;
  S.personRole = persona.role;
  const rate = document.getElementById("rate");
  if (rate && document.activeElement === rate) S.rate = rate.value === "" ? null : +rate.value;
  save();
}
document.addEventListener("focusout", e => {
  const t = e.target;
  if (t.matches && t.matches("[data-hours]")) window._hoursNext = e.relatedTarget || null;
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "asof" && t.value) { S.asOf = t.value; save(); render(); }
  if (t.id === "reportFile" && t.files && t.files[0]) { uploadReport(t.files[0]); return; }
  if (t.id === "viewAs") {
    S.role = t.value;
    const persona = PERSONA[S.role] || PERSONA.pm;
    S.who = persona.who;
    S.personRole = persona.role;
    S.selected = null;
    save(); render();
  }
  if (t.id === "rate") { S.rate = t.value === "" ? null : +t.value; save(); render(); }
  if (t.id === "q") { S.query = t.value; }
  if (t.matches && t.matches("[data-reason]")) {
    S.drafts = S.drafts || {};
    if (S.selected) S.drafts[S.selected] = t.value;
    save();
  }
  if (t.matches && t.matches("[data-order]")) {
    S.orderDrafts = S.orderDrafts || {};
    if (S.selected) S.orderDrafts[S.selected] = t.value;
    save();
  }
  if (t.matches && t.matches("[data-verify]")) {
    const st = S.st[S.selected] = Object.assign({}, S.st[S.selected]);
    st.verified = t.checked; save();
  }
  if (t.matches && t.matches("[data-hours]")) {
    const st = S.st[S.selected] = Object.assign({}, S.st[S.selected]);
    st.hours = t.value === "" ? "" : +t.value;
    save();
    const going = window._hoursNext;
    clearTimeout(window._hoursPaint);
    window._hoursPaint = setTimeout(() => {
      const reason = document.querySelector("#detail [data-reason]");
      const active = document.activeElement;
      const wantReason = (going && going.matches && going.matches("[data-reason]")) || (active && active.matches && active.matches("[data-reason]"));
      const wantHours = active && active.matches && active.matches("[data-hours]");
      const caret = active && active.matches && active.matches("[data-reason]") && typeof active.selectionStart === "number" ? active.selectionStart : null;
      if (reason && S.selected) {
        S.drafts = S.drafts || {};
        S.drafts[S.selected] = reason.value;
      }
      render();
      const next = wantReason ? document.querySelector("#detail [data-reason]") : wantHours ? document.querySelector("#detail [data-hours]") : null;
      if (next) {
        next.focus();
        if (wantReason && caret != null && next.setSelectionRange) {
          const at = Math.min(caret, next.value.length);
          next.setSelectionRange(at, at);
        }
      }
      window._hoursNext = null;
    }, 0);
  }
});
document.getElementById("q") && document.getElementById("q").addEventListener("input", e => { S.query = e.target.value; render(); });
document.addEventListener("input", e => {
  if (e.target.id === "q") { S.query = e.target.value; const pos = e.target.selectionStart; render(); const again = document.getElementById("q"); if (again) { again.focus(); again.setSelectionRange(pos, pos); } }
  if (e.target.matches && e.target.matches("[data-reason]") && S.selected) {
    S.drafts = S.drafts || {};
    S.drafts[S.selected] = e.target.value;
  }
});
function splitPriority(text) {
  const sev = { critical: "Critical", major: "Severe", moderate: "Moderate", minor: "Minor", severe: "Severe" };
  const urg = { immediate: "Immediate", asap: "ASAP", prioritize: "Prioritize", schedule: "Schedule", monitor: "Schedule" };
  let severity = "", urgency = "";
  String(text || "").split(/\s+/).forEach(word => {
    const key = word.toLowerCase();
    if (sev[key]) severity = sev[key];
    if (urg[key]) urgency = urg[key];
  });
  return { severity, urgency };
}
function rememberBridge(result) {
  const b = result.bridge;
  if (!b || !b.structure_number) return;
  if (DATA.bridges[b.structure_number] && DATA.bridges[b.structure_number].town) return;
  const nums = Object.keys(b.nbi_2025 || {}).map(k => b.nbi_2025[k]).filter(n => typeof n === "number");
  DATA.bridges[b.structure_number] = {
    town: b.town || "",
    district: b.district || "",
    facility: b.facility || "",
    condition: b.condition || "",
    lowest: nums.length ? Math.min.apply(null, nums) : null
  };
}
function deskFinding(result, f) {
  const pri = splitPriority(f.priority);
  let severity = pri.severity, urgency = pri.urgency;
  if (f.rating && f.rating.value != null && f.rating.value <= 2) severity = "Critical";
  if (!severity && f.needs_review) severity = "Unclassified";
  const nbi = result.bridge && result.bridge.nbi_2025 ? result.bridge.nbi_2025[f.component] : null;
  const notes = [];
  if (f.needs_review) notes.push("Public town report. Severity was not coded on this sentence, so it needs review.");
  else if (f.extraction_confidence < 0.7) notes.push("Check against the report.");
  if (f.rating && f.rating.value != null && typeof nbi === "number" && nbi - f.rating.value >= 2) {
    notes.push("Report rating is " + (nbi - f.rating.value) + " points under the NBI 2025 rating.");
  }
  const element = (f.element && f.element.name) || "";
  const comp = { deck: "DECK", superstructure: "SUPER", substructure: "SUB", channel: "CHANNEL", culvert: "CULVERT", joint: "JOINT", bearing: "BEARING", railing: "RAIL" }[f.component] || "OTHER";
  const dm = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((result.report && result.report.inspection_date) || "");
  return {
    id: f.finding_id,
    uploaded: true,
    file: result.report.file,
    page: f.report && f.report.page,
    simulated: result.report.source_label === "SIMULATED",
    publicReport: result.report.source_label === "PUBLIC",
    provenanceUnknown: !result.report.source_label,
    needsReview: !!f.needs_review,
    ocr: (result.report.ocr_pages || []).indexOf(f.report && f.report.page) >= 0,
    bdept: f.bdept,
    bin: f.bin,
    structure: f.structure_number,
    component: comp,
    element: element,
    desc: (element ? element + " " : "") + (f.defect || ""),
    quote: f.finding_text,
    qty: f.element ? f.element.cs3_qty : null,
    unit: f.element ? f.element.unit : "",
    severity: severity,
    urgency: urgency,
    inspectorPriority: f.priority || "",
    extractionConfidence: f.extraction_confidence,
    note: notes.join(" "),
    inspDate: dm ? dm[3] + "-" + dm[1] + "-" + dm[2] : "",
    matchedWoIds: [],
    sourceUrl: result.report.openUrl ? result.report.openUrl + "#page=" + ((f.report && f.report.page) || 1) : ""
  };
}
function storeFindings(result) {
  const file = result.report && result.report.file;
  DATA.findings = DATA.findings.filter(row => !(row.uploaded && row.file === file));
  rememberBridge(result);
  (result.findings || []).forEach(row => DATA.findings.push(deskFinding(result, row)));
}
function uploadReport(file) {
  S.reportNote = { kind: "ok", text: "Reading " + file.name + "." };
  render();
  window._reportUrls = window._reportUrls || {};
  if (window._reportUrls[file.name]) URL.revokeObjectURL(window._reportUrls[file.name]);
  const openUrl = URL.createObjectURL(file);
  window._reportUrls[file.name] = openUrl;
  ReportExtract.extractFile(file, ReportExtract.fromDesk(DATA.bridges)).then(result => {
    if (!result || result.status === "no_match") {
      S.reportNote = { kind: "error", text: (result && result.notes && result.notes[0]) || "No bridge matches. Nothing saved." };
      render();
      return;
    }
    result.report.openUrl = openUrl;
    const replacedN = DATA.findings.filter(row => row.uploaded && row.file === result.report.file).length;
    storeFindings(result);
    const bridge = result.bridge || {};
    const extra = (result.notes || []).filter(Boolean).join(" ");
    const replaced = replacedN ? " Replaced " + replacedN + " earlier findings." : "";
    S.reportNote = { kind: "ok", text: result.report.file + ": matched " + (result.bdept || "") + " (" + (bridge.facility || "facility") + ", " + (bridge.town || "town") + "). " + (result.findings || []).length + " findings." + replaced + (extra ? " " + extra : "") };
    if (result.findings && result.findings[0]) S.selected = result.findings[0].finding_id;
    render();
  }).catch(() => {
    S.reportNote = { kind: "error", text: "The report was not read. Use a PDF with a text layer." };
    render();
  });
}
render();
}
