{
const DATA = JSON.parse(document.getElementById("data").textContent);
const E = BridgeEngine;
const KEY = "bridgeFollowUpDesk.v1";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => n == null || Number.isNaN(+n) ? "—" : "$" + Math.round(+n).toLocaleString();
const money2 = n => n == null || Number.isNaN(+n) ? "—" : "$" + (+n).toLocaleString(undefined, { maximumFractionDigits: 0 });
function fmtDay(s) {
  if (!s) return "—";
  const d = new Date(String(s).slice(0, 10) + "T12:00:00Z");
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
let S = E.initialState(DATA);
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved && saved.st) S = Object.assign(E.initialState(DATA), saved, { hist: saved.hist || [] });
} catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
function showErr(msg) {
  const el = document.getElementById("err");
  el.hidden = !msg; el.textContent = msg || "";
}

function spark(series) {
  if (!series || series.length < 2) return "";
  const ys = series.map(p => p[1]);
  const min = Math.min.apply(null, ys), max = Math.max.apply(null, ys);
  const w = 96, h = 28;
  const pts = series.map((p, i) => {
    const x = series.length === 1 ? 0 : (i / (series.length - 1)) * w;
    const y = h - 3 - ((p[1] - min) / (max - min || 1)) * (h - 8);
    return x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ");
  const last = series[series.length - 1];
  return '<svg class="spark" viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Lowest NBI rating ' + series[0][0] + "–" + last[0] + ', now ' + last[1] + '"><polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
}

function lastAction(c) {
  const b = c.bridge, f = c.finding;
  const events = [];
  if (b.lastClosed) events.push({ date: b.lastClosed.date, text: "Work order " + b.lastClosed.id + " closed · " + b.lastClosed.type, file: "SIMULATED_work_orders.csv" });
  if (b.lastOpen) events.push({ date: b.lastOpen.date, text: "Work order " + b.lastOpen.id + " " + b.lastOpen.status + " · " + b.lastOpen.type, file: "SIMULATED_work_orders.csv" });
  if (f.inspDate) events.push({ date: f.inspDate, text: (f.inspType || "Inspection") + " report", file: f.file + " p." + f.page });
  if (b.insp090) events.push({ date: b.insp090, text: "NBI Item 90 inspection month", file: "DERIVED_bridges.csv DATE_OF_INSPECT_090 (" + b.insp090Raw + ")" });
  events.sort((a, b2) => String(a.date).localeCompare(String(b2.date)));
  const latest = events[events.length - 1];
  const matched = f.matchedWoIds && f.matchedWoIds.length;
  return { latest, events, matched };
}

function potLabel(key) {
  if (key === "district01") return "District 1 systematic maintenance";
  if (key === "district06") return "District 6 systematic maintenance";
  if (key === "program") return "State bridge program (annual average)";
  if (key === "smallBridge") return "Small Bridge Program";
  if (key && key.indexOf("chapter90:") === 0) return "Chapter 90 · " + key.slice(10);
  return key;
}

function remainingFor(c, commit) {
  const st = S.st[c.id] || {};
  const key = E.potKey(c.bridge, st, S.budgets);
  const alloc = E.allocation(S.budgets, key);
  const spent = commit.byPot[key] || 0;
  return { key, alloc, spent, left: alloc == null ? null : alloc - spent };
}

let CARDS = [];
let STACK = [];

function recompute() {
  CARDS = E.buildCards(DATA, S);
  STACK = E.stack(CARDS, S.filter || "all");
}

function renderPm(commit) {
  const k = DATA.kpis;
  const rate = S.rate;
  const tiles = [
    ["235-style gap", k.noWorkOrder + " / " + k.findings, (k.pctNoWorkOrder) + "% of parsed findings have no work order of the mapped type opened on or after the inspection. Matching by bridge alone hides this: those bridges do have later orders.", "SIMULATED reports + SIMULATED_work_orders.csv, bridge + WORK_TYPE + DATE_OPENED"],
    ["Ratings unchanged", (k.rating.pctSame) + "%", k.rating.same + " of " + k.rating.pairs + " consecutive NBI years, 1997–2025. Drops " + k.rating.drops + ", rises " + k.rating.rises + " (" + k.rating.dropToRise + " to 1).", "DERIVED_rating_history.csv, lowest of items 58, 59, 60, 62"],
    ["Poor, stuck", String(k.poorStuck5), k.poorStuck10 + " of them for 10 or more years. " + k.poorBridges + " bridges are Poor in the 2025 file.", "DERIVED_rating_history.csv, lowest rating ≤ 4 through 2025"],
    ["Finding → order", (k.medianDaysFindingToWorkOrder == null ? "—" : k.medianDaysFindingToWorkOrder + " days"), "Median where a mapped order exists (" + k.matched + " findings). Only " + k.matchedWithin90 + " matched within 90 days. Urgent with no order: " + k.urgentNoWorkOrder + " of " + k.urgent + ".", "Inspection date to WORK_TYPE match"],
    ["Order → close", (k.medianDaysWorkOrderToClose == null ? "—" : k.medianDaysWorkOrderToClose + " days"), "Median DATE_OPENED to DATE_CLOSED on Closed orders. Open or Scheduled: " + k.openOrScheduled + ", median age " + k.medianAgeOpenOrScheduledDays + " days. Open older than 180 days: " + k.openOlderThan180 + " of " + k.openOrders + ".", "SIMULATED_work_orders.csv"],
    ["Need vs program", money(k.needAll), "Owner Item 96 estimates on these " + k.bridges + " bridges. Poor bridges: " + money(k.needPoor) + ". Statewide bridge program average " + money(DATA.budgets.bridgeProgramAnnual) + " a year is a different pot.", "DERIVED_bridges.csv TOTAL_IMP_COST_096 × $1,000"]
  ];
  const crewRows = DATA.crews.map(c => "<tr><td>" + esc(c.id) + (c.bookable ? "" : " · no calendar") + "</td><td>" + esc(c.backlogHours) + " h</td><td>" + (c.hoursPerWeek == null ? "—" : c.hoursPerWeek) + "</td><td>" + esc(c.bookedThrough || "—") + "</td><td>" + (c.size == null ? "—" : c.size) + "</td></tr>").join("");
  const poorRows = DATA.poorStuck.slice(0, 8).map(p => "<tr><td>" + esc(p.bdept) + "</td><td>" + esc(p.town) + "</td><td>" + p.years + "</td><td>" + (p.lowest == null ? "—" : p.lowest) + "</td><td>" + (p.adt == null ? "—" : p.adt.toLocaleString()) + "</td></tr>").join("");
  const b = S.budgets;
  const value = "235 findings never became a work order. Where a match exists, the median wait is " + k.medianDaysFindingToWorkOrder + " days. A closed order in this log takes " + k.medianDaysWorkOrderToClose + " days. This sitting has committed " + money(commit.total) + ".";
  return '<section><h2>This sitting</h2><p class="q">' + esc(value) + '</p><div class="kpis"><div class="tile"><div class="l">Budget committed by approvals</div><div class="n">' + money(commit.total) + '</div><div class="l">Allocation minus approved task cost. A line with no unit match is left out, not guessed.</div><div class="trace">Pots in reference/budgets.md. Task dollars from DERIVED_unit_costs.csv and the crew rate.</div></div><div class="tile"><div class="l">Crew rate</div><div class="n">' + (rate ? "$" + rate : "—") + '</div><div class="l">' + esc(DATA.budgets.laborLabel) + ". " + esc(DATA.budgets.laborBasis) + '</div></div></div></section>'
    + '<section><h2>The gap</h2><div class="kpis">' + tiles.map(t => '<article class="tile"><div class="l">' + esc(t[0]) + '</div><div class="n">' + esc(t[1]) + '</div><div class="l">' + esc(t[2]) + '</div><div class="trace">' + esc(t[3]) + '</div></article>').join("") + "</div></section>"
    + '<section><h2>Yearly budget remaining</h2><p class="subsum">Editable allocations. Remaining = allocation minus estimated cost of findings you approved. State bridges draw on the district maintenance line unless you switch them to the statewide program average.</p>'
    + budgetField("district01", "District 1 FY2026 systematic bridge maintenance (STIP 612069)", b.district01, DATA.budgets.districtMaintenanceUrl)
    + budgetField("district06", "District 6 FY2026 systematic bridge maintenance (STIP 612082)", b.district06, DATA.budgets.districtMaintenanceUrl)
    + budgetField("program", "Bridge Program annual average ($7.111B FY27–31 ÷ 5)", b.program, DATA.budgets.bridgeProgramUrl)
    + '<p class="trace"><label><input type="checkbox" id="useProgram" ' + (b.useProgram ? "checked" : "") + "> Charge state-owned bridges to the statewide program average instead of the district line</label></p>"
    + budgetField("smallBridge", "Small Bridge Program annual average ($75M FY27–31 ÷ 5)", b.smallBridge, DATA.budgets.smallBridgeUrl)
    + budgetField("smallBridgeCap", "Small Bridge construction cap (repo says $500,000; a 2026 award was $3,000,000)", b.smallBridgeCap, DATA.budgets.smallBridgeCapUrl)
    + chapterFields()
    + "<p class=\"trace\">" + esc(DATA.budgets.chapter90Note) + " " + esc(DATA.budgets.bridgeProgramNote) + "</p></section>"
    + '<section><h2>Backlog by crew</h2><p class="subsum">SIMULATED. Hours are EST_HOURS on Open, Scheduled, and Deferred - winter orders. D1-BRG3 is listed because work orders name it; the calendar does not, so it cannot be booked.</p><table><thead><tr><th>Crew</th><th>Backlog</th><th>Hours/week</th><th>Booked through</th><th>Size</th></tr></thead><tbody>' + crewRows + "</tbody></table></section>"
    + '<section><h2>Poor bridges, 5 or more years</h2><table><thead><tr><th>Bridge</th><th>Town</th><th>Years</th><th>Lowest</th><th>ADT</th></tr></thead><tbody>' + poorRows + '</tbody></table><p class="trace">' + DATA.poorStuck.length + " bridges. Showing 8.</p></section>";
}

function budgetField(key, label, value, url) {
  const commit = E.commitments(CARDS, S);
  const spent = commit.byPot[key] || 0;
  const left = value == null ? null : +value - spent;
  return '<div class="tile" style="margin-bottom:8px"><div class="l">' + esc(label) + '</div><div class="row"><label>Allocation <input data-budget="' + key + '" inputmode="decimal" value="' + (value == null ? "" : value) + '"></label><div><b>' + (left == null ? "No default" : money(left) + " left") + "</b><div class=\"trace\">Committed " + money(spent) + (url ? " · <a href=\"" + esc(url) + "\">source</a>" : "") + "</div></div></div></div>";
}

function chapterFields() {
  const towns = Object.keys(DATA.bridges).map(k => DATA.bridges[k].town).filter((v, i, a) => a.indexOf(v) === i).sort();
  const known = towns.filter(t => DATA.bridges && Object.values(DATA.bridges).some(b => b.town === t && (b.owner === "03" || b.owner === "04")));
  const rows = known.map(t => {
    const val = S.budgets.chapter90[t];
    const has = Object.prototype.hasOwnProperty.call(DATA.budgets.chapter90, t);
    return "<tr><td>" + esc(t) + "</td><td><input data-c90=\"" + esc(t) + "\" inputmode=\"decimal\" value=\"" + (val == null ? "" : val) + "\" style=\"width:140px\"></td><td class=\"trace\">" + (has ? "A&F appendix extract" : "No default loaded") + "</td></tr>";
  }).join("");
  return "<h2>Chapter 90 by town</h2><table><thead><tr><th>Town</th><th>FY27 allocation</th><th></th></tr></thead><tbody>" + rows + "</tbody></table>";
}

function whyFirst(c) {
  const bits = [];
  if ((c.triggers || []).includes("SCOUR")) bits.push("the report describes scour or undermining, and a NOAA flood matches that inspection by county or zone name");
  if ((c.triggers || []).includes("NOWO")) bits.push("no work order of the mapped type was opened on or after the inspection");
  if ((c.triggers || []).includes("DROP")) bits.push("the lowest NBI rating fell on the latest consecutive years");
  if ((c.triggers || []).includes("CONTRACT")) bits.push("district crews have no work type for it, so it needs the contractor");
  if ((c.triggers || []).includes("WINTER")) bits.push("deck concrete or joint work is inside the winter ban");
  if (!bits.length) bits.push("it is the next raised finding by score");
  return "This card is first because " + bits.join(", and ") + ". Score " + c.priority + " is health " + c.parts.health + " (finding severity and LOWEST_RATING), exposure " + c.parts.exposure + " (storm and scour), impact " + c.parts.impact + " (ADT_029 and DETOUR_KILOS_019), age " + c.parts.age + " (YEAR_BUILT_027).";
}

function fieldInputs(c) {
  const f = c.finding;
  const dis = c.state === "Active" || c.state === "Closed" ? "disabled" : "";
  return '<div class="facts"><label class="fact">Component<input class="txt" data-corr="component" ' + dis + ' value="' + esc(f.component) + '"></label>'
    + '<label class="fact">Severity<select class="txt" data-corr="severity" ' + dis + ">" + ["Minor", "Moderate", "Severe", "Critical"].map(s => "<option" + (f.severity === s ? " selected" : "") + ">" + s + "</option>").join("") + "</select></label>"
    + '<label class="fact" style="grid-column:1/-1">Description<textarea class="txt" data-corr="desc" ' + dis + ">" + esc(f.desc) + "</textarea></label>"
    + '<label class="fact">Qty<input class="txt" data-corr="qty" ' + dis + ' value="' + esc(f.qty) + '"></label>'
    + '<label class="fact">Unit<input class="txt" data-corr="unit" ' + dis + ' value="' + esc(f.unit) + '"></label>'
    + '<label class="fact">Urgency<select class="txt" data-corr="urgency" ' + dis + ">" + ["Immediate", "ASAP", "Prioritize", "Schedule"].map(s => "<option" + (f.urgency === s ? " selected" : "") + ">" + s + "</option>").join("") + "</select></label>"
    + "</div>";
}

function factGrid(c, commit) {
  const rem = remainingFor(c, commit);
  const la = lastAction(c);
  const slot = c.slot || {};
  const costLine = c.cost.lines.map(ln => esc(ln.label) + ": " + (ln.amount == null ? esc(ln.math) : money(ln.amount))).join(" · ") || "No dollar line";
  const crewLine = slot.ok
    ? esc(slot.crew) + " · " + fmtDay(slot.date) + " · " + slot.hours + " h · " + (slot.fte == null ? "" : slot.fte + " FTE-weeks")
    : esc(slot.reason || "Not scheduled");
  return '<div class="facts">'
    + "<div class=\"fact\"><b>Budget left</b>" + (rem.left == null ? "Enter an allocation" : money(rem.left)) + "<div class=\"trace\">" + esc(potLabel(rem.key)) + " · allocation " + money(rem.alloc) + "</div></div>"
    + "<div class=\"fact\"><b>Task cost</b>" + (c.cost.total ? money(c.cost.total) : "Hours or unit do not price") + (c.cost.partial ? " · partial" : "") + "<div class=\"trace\">" + costLine + "</div></div>"
    + "<div class=\"fact\"><b>Crew</b>" + crewLine + "<div class=\"trace\">" + (slot.contract ? "Contract crew. " : "District crew. ") + (slot.winter ? "Winter ban applies. " : "") + (slot.bookedThrough ? "BOOKED_THROUGH " + esc(slot.bookedThrough) + ". " : "") + "SIMULATED calendar.</div></div>"
    + "<div class=\"fact\"><b>Last action</b>" + (la.latest ? fmtDay(la.latest.date) + " · " + esc(la.latest.text) : "None on file") + "<div class=\"trace\">" + (la.matched ? "A mapped work order exists." : "No mapped work order since the inspection.") + "</div></div>"
    + "</div>" + spark(c.bridge.trend);
}

function cardArticle(c, i, commit) {
  const f = c.finding, b = c.bridge;
  const hot = c.top === "SCOUR" || f.urgency === "Immediate";
  const why = (c.triggers.length ? c.triggers.join(" · ") : c.state) + (f.ocr ? " · OCR" : "");
  const verified = (S.st[c.id] || {}).verified;
  const controls = c.state === "Raised" ? (
    '<label class="flag"><input type="checkbox" data-verify ' + (verified ? "checked" : "") + "> Verified</label>"
    + '<input class="txt" data-reason placeholder="Reason (required to defer or escalate)" style="flex:1 1 180px">'
    + '<button class="btn p" type="button" data-a="approve"' + (verified ? "" : " disabled") + ">Approve</button>"
    + '<button class="btn" type="button" data-a="defer">Defer</button>'
    + '<button class="btn" type="button" data-a="escalate">Escalate</button>'
    + '<button class="btn" type="button" data-a="reject">Not a finding</button>'
  ) : '<span class="flag">' + esc(c.state) + (S.st[c.id] && S.st[c.id].woId ? " · " + esc(S.st[c.id].woId) : "") + "</span>";
  const rem = remainingFor(c, commit);
  const la = lastAction(c);
  const slot = c.slot || {};
  const crewShort = slot.ok ? esc(slot.crew) + " · " + fmtDay(slot.date) : "Hours needed before a slot";
  return '<article class="raised' + (i === 0 ? " first" : "") + '" data-id="' + esc(c.id) + '">'
    + '<p class="why' + (hot ? " hot" : "") + '">' + esc(why) + (f.ocr ? " · OCR, lower confidence" : "") + "</p>"
    + "<h3 class=\"ttl\">" + esc((f.element ? f.element + " · " : "") + f.desc) + "</h3>"
    + "<p class=\"by\">" + esc(f.bdept) + " · " + esc(b.town) + " · " + (b.adt == null ? "" : b.adt.toLocaleString() + " daily crossings") + (b.detourKm == null ? "" : " · detour " + b.detourKm + " km") + "</p>"
    + "<p class=\"q\">" + (c.state === "Raised" ? "Does this match the report?" : esc(c.state)) + "</p>"
    + (i === 0 && c.state === "Raised" ? "<p class=\"by\">" + esc(whyFirst(c)) + "</p>" : "")
    + '<p class="by"><span class="flag sim">' + (f.ocr ? "OCR · lower confidence · SIMULATED" : "SIMULATED") + "</span> "
    + esc(f.file) + " p." + esc(f.page) + " · " + esc(f.severity) + " · " + esc(f.urgency) + "</p>"
    + (c.state === "Raised" ? '<label class="fact">Crew hours<input class="txt" data-hours value="' + (c.hours == null ? "" : esc(c.hours)) + '" placeholder="' + (f.mappedTypes.length ? "median from the work-order log" : "no median in the log") + '"></label>' : "")
    + '<div class="meta"><span>Budget left <b>' + (rem.left == null ? "—" : money(rem.left)) + "</b></span>"
    + "<span>Cost <b>" + (c.cost.total ? money(c.cost.total) : "partial") + "</b></span>"
    + "<span>Crew <b>" + crewShort + "</b></span>"
    + "<span>Last <b>" + (la.latest ? fmtDay(la.latest.date) : "—") + "</b></span>"
    + '<button class="btn" type="button" data-open>Why and source</button></div>'
    + '<div class="acts" style="margin-top:12px">' + controls + "</div></article>";
}

function renderDispatcher(commit) {
  const raisedAll = STACK.filter(c => c.state === "Raised");
  const raised = raisedAll.filter(c => !c.finding.ocr);
  const ocrRaised = raisedAll.filter(c => c.finding.ocr);
  const key = (S.asOf || "") + "|" + (S.filter || "all");
  if (S.batchKey !== key || !S.batchIds) {
    S.batchIds = E.dayBatch(raised).map(c => c.id);
    S.batchKey = key;
    save();
  }
  const still = S.batchIds.map(id => raised.find(c => c.id === id)).filter(Boolean);
  const cleared = S.batchIds.length > 0 && still.length === 0 && raised.length >= 0;
  let html = "<section><h2>Needs you · this batch</h2>";
  if (!raised.length) {
    html += '<div class="empty"><b>Queue is clear</b>Every parsed finding in this filter has a decision, or none were raised.</div>';
  } else if (!still.length) {
    html += '<div class="empty"><b>Today’s batch is clear</b>Approvals in this sitting keep <b>' + commit.crossings.toLocaleString() + '</b> daily crossings on a path that now has a work order in this desk. Nothing was sent.'
      + '<div style="margin-top:12px"><button class="btn p" type="button" id="nextBatch">Next batch</button></div></div>';
  } else {
    html += still.map((c, i) => cardArticle(c, i, commit)).join("");
    html += '<p class="trace">' + still.length + " in this batch · " + raised.length + " still raised in this filter. The day stops at this bridge group.</p>";
  }
  if (ocrRaised.length) {
    html += "<section><h2>Scanned reports · OCR · lower confidence</h2><p class=\"subsum\">Read from the page image. Check the sentence before you approve. These do not lead the day.</p>";
    html += ocrRaised.slice(0, 4).map(c => cardArticle(c, 1, commit)).join("");
    if (ocrRaised.length > 4) html += '<p class="trace">' + (ocrRaised.length - 4) + " more scanned findings are in the stack. Open the next ones from the list below as you clear the day.</p>";
    html += "</section>";
  }
  const rest = STACK.filter(c => c.state !== "Raised" && !c.finding.ocr);
  html += "</section>";
  if (rest.length) {
    html += "<section><h2>Decided</h2><div class=\"list\">" + rest.slice(0, 12).map(c => '<button class="item" type="button" data-id="' + esc(c.id) + '" data-open><div class="tx"><div class="ttl">' + esc(c.finding.bdept) + " · " + esc(c.finding.desc.slice(0, 80)) + '</div><div class="by">' + esc(c.state) + "</div></div><span class=\"pri\">" + c.priority + "</span></button>").join("") + "</div></section>";
  }
  return html;
}

function renderEngineer(commit) {
  const active = STACK.filter(c => c.state === "Active");
  if (!active.length) return '<div class="empty"><b>No approved orders</b>The engineer stack stays empty until a dispatcher verifies a finding and approves it. Nothing here is submitted.</div>';
  return "<section><h2>Approved work orders</h2>" + active.map(c => {
    const st = S.st[c.id] || {};
    const slot = c.slot || {};
    return '<article class="raised" data-id="' + esc(c.id) + '"><p class="why">' + esc(st.woId || "Approved") + "</p>"
      + "<h3 class=\"ttl\">" + esc(c.finding.bdept) + " · " + esc(c.bridge.town) + "</h3>"
      + "<p class=\"by\">" + esc(c.finding.desc) + "</p>"
      + "<div class=\"facts\">"
      + "<div class=\"fact\"><b>Task</b>" + esc((c.finding.mappedTypes || []).join("; ") || "Contract / no work type") + "</div>"
      + "<div class=\"fact\"><b>Cost</b>" + money(c.cost.total) + (c.cost.partial ? " · partial" : "") + "</div>"
      + "<div class=\"fact\"><b>Crew</b>" + (slot.ok ? esc(slot.crew) + " · " + slot.hours + " h" : esc(slot.reason || "—")) + "</div>"
      + "<div class=\"fact\"><b>Slot</b>" + (slot.ok ? fmtDay(slot.date) : "Not booked") + "</div>"
      + "<div class=\"fact\"><b>Approved by</b>" + esc(st.approvedBy || "—") + " · " + esc(st.approvedAt ? st.approvedAt.slice(0, 16).replace("T", " ") : "") + "</div>"
      + "<div class=\"fact\"><b>Bridge</b>" + esc(c.bridge.facility) + " · ADT " + (c.bridge.adt == null ? "—" : c.bridge.adt.toLocaleString()) + "</div>"
      + "</div><p class=\"trace\">SIMULATED crew calendar. Booked only on or after the day after BOOKED_THROUGH" + (slot.winter ? ", and not during the Dec 1–Mar 31 ban for this task." : ".") + " Local desk id " + esc(st.woId || "") + " was not sent to anyone.</p></article>";
  }).join("") + "</section>";
}

function sheetHTML(c) {
  const f = c.finding, b = c.bridge;
  const bars = [
    ["Health", c.parts.health, 4],
    ["Exposure", c.parts.exposure, 2],
    ["Impact", c.parts.impact, 2],
    ["Age", c.parts.age, 2]
  ].map(([l, v, m]) => '<div class="bar"><span>' + l + '</span><span class="track"><i style="width:' + (v / m * 100) + '%"></i></span><b>' + v + "/" + m + "</b></div>").join("");
  const flood = c.flood ? (c.flood.type + " · " + c.flood.name + " (" + c.flood.czType + ") · " + c.flood.date + (c.flood.where ? " · " + c.flood.where : "")) : "No NOAA flood matched by county name or NWS zone name near this inspection.";
  const la = lastAction(c);
  return '<div data-id="' + esc(c.id) + '"><p class="why">' + esc(c.top || c.state) + '</p><h2 id="shTitle">' + esc(f.bdept) + " " + esc(b.town) + "</h2>"
    + "<p class=\"q\">" + esc(whyFirst(c)) + "</p>"
    + "<h2>Extracted text</h2>" + fieldInputs(c)
    + "<p>" + esc(f.desc) + "</p>"
    + "<p class=\"trace\">" + (f.simulated || !f.ocr ? "SIMULATED. " : "") + (f.ocr ? "OCR, lower confidence. " : "") + "Source " + esc(f.folder || "") + "/" + esc(f.file) + " page " + esc(f.page) + ". <a href=\"" + esc(f.sourceUrl || "#") + "\">Report file</a></p>"
    + "<h2>Score " + c.priority + " of 10</h2>" + bars
    + "<p class=\"trace\">Health is the worse of finding severity and NBI lowest rating (DERIVED_bridges.csv LOWEST_RATING). Exposure is scour or undermining plus a named NOAA flood, or Item 113 ≤ 5. No bridge in this set has Item 113 ≤ 3. Impact is ADT_029 and DETOUR_KILOS_019. Age is YEAR_BUILT_027 against the as-of year (80+ years = 2, 50+ = 1).</p>"
    + "<h2>Storm</h2><p>" + esc(flood) + "</p><p class=\"trace\">PUBLIC_storm_events.csv. Zone rows match the NWS zone name for the town. County rows match the county name (FRANKLIN, not county code 011). CZ_FIPS is not used.</p>"
    + "<h2>Item 113 and the rating</h2><p>Scour code " + esc(b.scour113) + " · lowest " + esc(b.lowest) + " · deck " + esc(b.deck) + " super " + esc(b.super) + " sub " + esc(b.sub) + " · condition " + esc(b.condition) + "</p>" + spark(b.trend)
    + (b.drop ? "<p>Latest consecutive-year drop: " + b.drop.prev + " → " + b.drop.low + " in " + b.drop.year + " (DERIVED_rating_history.csv).</p>" : "<p>No drop on the latest consecutive NBI pair.</p>")
    + "<h2>Cost lines</h2><ul>" + c.cost.lines.map(ln => "<li>" + esc(ln.label) + " — " + esc(ln.math) + (ln.assumption ? " " + esc(ln.assumption) : "") + " <span class=\"trace\">" + esc(ln.trace) + "</span></li>").join("") + "</ul>"
    + "<p>NBI Item 96 owner improvement estimate: " + money(b.impCost) + " (TOTAL_IMP_COST_096, thousands × 1,000). That is not the task cost.</p>"
    + "<h2>Last actions</h2><ul>" + la.events.map(e => "<li>" + fmtDay(e.date) + " · " + esc(e.text) + " <span class=\"trace\">" + esc(e.file) + "</span></li>").join("") + "</ul>"
    + (b.grantEligible ? "<p>Small Bridge Program: town-owned and span " + b.spanFt + " ft (10–20). Cap on this desk: " + money(S.budgets.smallBridgeCap) + ".</p>" : "")
    + factGrid(c, E.commitments(CARDS, S))
    + "<p><button type=\"button\" class=\"btn\" id=\"closeSheet\">Close</button></p></div>";
}

function render() {
  recompute();
  const commit = E.commitments(CARDS, S);
  const k = DATA.kpis;
  document.getElementById("sum").innerHTML = "<b>" + k.noWorkOrder + "</b> of <b>" + k.findings + "</b> text findings have no matching work order.";
  document.getElementById("subsum").textContent = (k.ocrFindings ? k.ocrFindings + " more findings were read from scanned pages (OCR, lower confidence). " : "") + "Real NBI ratings: " + k.rating.pctSame + "% of year-to-year pairs unchanged. This page sends nothing.";
  document.getElementById("banner").innerHTML = "<b>SIMULATED</b> findings, work orders, and crews. <b>PUBLIC</b> NBI ratings, NOAA storms, bid prices. Human sign-off on every action. " + esc(DATA.budgets.laborLabel) + " crew rate.";
  document.querySelectorAll("#roles button").forEach(bt => bt.setAttribute("aria-pressed", bt.dataset.role === S.role ? "true" : "false"));
  document.getElementById("asof").value = S.asOf;
  document.getElementById("who").value = S.who || "";
  document.getElementById("rate").value = S.rate == null ? "" : S.rate;
  document.getElementById("filter").value = S.filter || "all";
  const pm = document.getElementById("pm"), d = document.getElementById("dispatcher"), g = document.getElementById("engineer");
  pm.hidden = S.role !== "pm"; d.hidden = S.role !== "dispatcher"; g.hidden = S.role !== "engineer";
  if (S.role === "pm") pm.innerHTML = renderPm(commit);
  if (S.role === "dispatcher") d.innerHTML = renderDispatcher(commit);
  if (S.role === "engineer") g.innerHTML = renderEngineer(commit);
  document.getElementById("foot").textContent = "Decisions stay in this browser. Export the CSV for the audit file. Scanned findings are OCR and marked lower confidence. Nine public town reports use a different form and are not in the " + k.findings + " text findings.";
}

function correctionsFrom(host) {
  const corr = {};
  host.querySelectorAll("[data-corr]").forEach(el => { corr[el.dataset.corr] = el.value; });
  return corr;
}

function doAnswer(id, action, host) {
  const reason = host.querySelector("[data-reason]");
  const hours = host.querySelector("[data-hours]");
  const res = E.answer(DATA, S, {
    id, action, who: S.who, role: S.role,
    reason: reason ? reason.value : "",
    corrections: correctionsFrom(host),
    hours: hours ? hours.value : undefined,
    verified: !!(host.querySelector("[data-verify]") && host.querySelector("[data-verify]").checked)
  });
  if (!res.ok) { showErr(res.error); return; }
  S = res.state;
  if (S.batchIds && action !== "verify" && action !== "correct" && action !== "hours") {
    /* batch ids stay so the day does not refill */
  }
  save(); showErr(""); render();
}

document.addEventListener("click", e => {
  const t = e.target;
  if (t.id === "scrim" || t.id === "closeSheet") {
    document.body.classList.remove("sheet-open");
    return;
  }
  if (t.id === "demoDay") { S.asOf = DATA.meta.asOfDefault; S.batchKey = null; save(); render(); return; }
  if (t.id === "nextBatch") { S.batchKey = null; S.batchIds = null; save(); render(); return; }
  if (t.id === "undo") {
    if (S.hist && S.hist.length) {
      const h = JSON.parse(S.hist.pop());
      S.st = h.st; S.log = h.log; S.woSeq = h.woSeq; S.batchIds = h.batchIds; S.batchKey = h.batchKey;
      save(); render();
    }
    document.querySelector(".menu").open = false;
    return;
  }
  if (t.id === "reset") {
    if (t.dataset.sure) { S = E.initialState(DATA); save(); render(); t.textContent = "Reset this browser"; delete t.dataset.sure; }
    else { t.dataset.sure = "1"; t.textContent = "Tap again to reset"; }
    return;
  }
  if (t.id === "copy") {
    const header = "logged_at,as_of,role,who,finding,bridge,action,reason";
    const lines = S.log.map(l => [l.at, l.asOf, l.role, l.who, l.findingId, l.bdept, l.action, '"' + String(l.reason || "").replace(/"/g, '""') + '"'].join(","));
    const csv = [header].concat(lines).join("\n");
    const out = document.getElementById("out");
    out.value = csv; out.style.display = "block";
    if (navigator.clipboard) navigator.clipboard.writeText(csv).catch(() => {});
    document.querySelector(".menu").open = false;
    return;
  }
  if (t.id === "settingsBtn") { openSettings(); document.querySelector(".menu").open = false; return; }
  if (t.id === "theme") {
    const root = document.documentElement;
    const cur = root.getAttribute("data-theme");
    const next = cur === "dark" ? "light" : cur === "light" ? "" : "dark";
    if (next) root.setAttribute("data-theme", next); else root.removeAttribute("data-theme");
    document.querySelector(".menu").open = false;
    return;
  }
  if (t.dataset && t.dataset.role) { S.role = t.dataset.role; save(); render(); return; }
  if (t.matches && t.matches("[data-open]")) {
    const id = t.closest("[data-id]").dataset.id;
    const c = CARDS.find(x => x.id === id);
    document.getElementById("shBody").innerHTML = sheetHTML(c);
    document.body.classList.add("sheet-open");
    return;
  }
  if (t.dataset && t.dataset.a) {
    const host = t.closest("[data-id]");
    doAnswer(host.dataset.id, t.dataset.a, host);
  }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "asof" && t.value) { S.asOf = t.value; S.batchKey = null; save(); render(); }
  if (t.id === "who") { S.who = t.value; save(); }
  if (t.id === "rate") { S.rate = t.value === "" ? null : +t.value; save(); render(); }
  if (t.id === "filter") { S.filter = t.value; S.batchKey = null; save(); render(); }
  if (t.id === "useProgram") { S.budgets.useProgram = t.checked; save(); render(); }
  if (t.dataset && t.dataset.budget) {
    S.budgets[t.dataset.budget] = t.value === "" ? null : +t.value;
    save(); render();
  }
  if (t.dataset && t.dataset.c90) {
    S.budgets.chapter90[t.dataset.c90] = t.value === "" ? null : +t.value;
    save();
  }
  if (t.matches && t.matches("[data-verify]")) {
    const host = t.closest("[data-id]");
    const id = host.dataset.id;
    const st = S.st[id] = Object.assign({}, S.st[id]);
    st.verified = t.checked;
    save();
    const btn = host.querySelector('[data-a="approve"]');
    if (btn) btn.disabled = !t.checked;
  }
  if (t.dataset && (t.dataset.corr || t.dataset.hours != null)) {
    const host = t.closest("[data-id]");
    if (!host) return;
    const id = host.dataset.id;
    const st = S.st[id] = Object.assign({}, S.st[id]);
    if (t.dataset.corr) {
      st.corrections = Object.assign({}, st.corrections, correctionsFrom(host));
    }
    if (t.dataset.hours != null && t === host.querySelector("[data-hours]")) st.hours = t.value === "" ? "" : +t.value;
    save();
  }
});

function openSettings() {
  const rules = (S.ruleOverride && S.ruleOverride.length ? S.ruleOverride : DATA.rules).map(r => Object.assign({ enabled: true, keywords: [] }, r));
  const body = '<h2 id="shTitle">Finding → work type</h2><p>Assumption, visible on purpose. The default follows the analysis map: the leading element decides, and words later in the sentence do not add a second type. Structural findings (section loss, scour, abutments, piers, wingwalls, culverts) have no work type in the log.</p><div id="rules">'
    + rules.map((r, i) => '<div class="rule"><label><input type="checkbox" data-ren="' + i + '" ' + (r.enabled === false ? "" : "checked") + "> " + esc(r.label || r.id) + "</label>"
      + '<div class="row"><label>Element <input data-rel="' + i + '" value="' + esc(r.element || "") + '"></label>'
      + '<label>Keywords <input data-rek="' + i + '" value="' + esc((r.keywords || []).join(", ")) + '"></label>'
      + '<label>Work type <input data-ret="' + i + '" value="' + esc((r.types || []).join(" | ")) + '"></label></div></div>').join("")
    + '</div><p><button class="btn p" type="button" id="saveRules">Use this map</button> <button class="btn" type="button" id="resetRules">Reset to analysis map</button></p>';
  document.getElementById("shBody").innerHTML = body;
  document.body.classList.add("sheet-open");
  document.getElementById("saveRules").onclick = () => {
    const next = rules.map((r, i) => ({
      id: r.id,
      label: r.label,
      enabled: document.querySelector('[data-ren="' + i + '"]').checked,
      element: document.querySelector('[data-rel="' + i + '"]').value.trim(),
      keywords: document.querySelector('[data-rek="' + i + '"]').value.split(",").map(s => s.trim()).filter(Boolean),
      component: r.component || "",
      types: document.querySelector('[data-ret="' + i + '"]').value.split("|").map(s => s.trim()).filter(Boolean),
      winter: r.winter || null
    }));
    S.ruleOverride = next;
    S.batchKey = null;
    save();
    document.body.classList.remove("sheet-open");
    render();
  };
  document.getElementById("resetRules").onclick = () => {
    S.ruleOverride = null; S.batchKey = null; save();
    document.body.classList.remove("sheet-open");
    render();
  };
}

document.addEventListener("keydown", e => { if (e.key === "Escape") document.body.classList.remove("sheet-open"); });
render();
}
