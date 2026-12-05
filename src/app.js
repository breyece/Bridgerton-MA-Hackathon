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

function shortTitle(c) {
  const f = c.finding;
  const head = f.element ? f.element + " · " : "";
  const desc = f.desc || "";
  const text = (head + desc).replace(new RegExp("^" + (f.element || "") + "\\s+" + (f.element || "")), head.trim());
  return text.length > 72 ? text.slice(0, 70) + "…" : text;
}

function reminderRow(c, commit) {
  const f = c.finding, b = c.bridge || {};
  const open = S.openId === c.id;
  const verified = !!(S.st[c.id] || {}).verified || c.state === "Active";
  const wx = E.weatherLine ? E.weatherLine(b, f) : "";
  const sub = [b.town, b.adt ? b.adt.toLocaleString() + " a day" : "", f.ocr ? "Scanned, check the words" : "", wx].filter(Boolean).join(" · ");
  return '<li class="rem' + (open ? " open" : "") + '" data-id="' + esc(c.id) + '">'
    + '<button type="button" class="dot' + (verified ? " on" : "") + '" data-circle aria-label="Done"></button>'
    + '<div class="rem-body"><button type="button" class="rem-tap" data-more><div class="ttl">' + esc(shortTitle(c)) + '</div><div class="sub">' + esc(sub) + '</div></button>'
    + '<div class="rem-more"><input class="txt" data-hours value="' + (c.hours == null ? "" : esc(c.hours)) + '" placeholder="Hours" aria-label="Hours">'
    + '<input class="txt" data-reason placeholder="Reason to defer or escalate" aria-label="Reason">'
    + '<button class="btn" type="button" data-a="defer">Defer</button>'
    + '<button class="btn" type="button" data-a="escalate">Escalate</button>'
    + '<button class="btn" type="button" data-open>Details</button></div></div></li>';
}

function renderPm(commit) {
  const k = DATA.kpis;
  const left = (S.budgets.district01 || 0) + (S.budgets.district06 || 0) - (commit.byPot.district01 || 0) - (commit.byPot.district06 || 0);
  const crews = (DATA.crews || []).filter(c => c.bookable).length;
  const sample = Object.values(DATA.bridges || {}).find(b => b.forecast);
  const workable = sample && sample.forecast ? sample.forecast.workable7 : null;
  return '<div class="kpi"><span>Budget left</span><b>' + money(left) + '</b></div>'
    + '<div class="kpi"><span>No work order</span><b>' + k.noWorkOrder + '</b></div>'
    + '<div class="kpi"><span>Days to a matching order</span><b>' + (k.medianDaysFindingToWorkOrder == null ? "—" : k.medianDaysFindingToWorkOrder) + '</b></div>'
    + '<div class="kpi"><span>Crews with room</span><b>' + crews + '</b></div>'
    + '<p class="sub">' + (workable == null ? "" : workable + " of the next 7 forecast days look workable. ")
    + 'District maintenance left, after approvals. <button type="button" class="btn" id="pmMore">Sources</button></p>';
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
  const ocr = raisedAll.filter(c => c.finding.ocr);
  const key = (S.asOf || "") + "|" + (S.filter || "all");
  if (S.batchKey !== key || !S.batchIds) {
    S.batchIds = E.dayBatch(raised).map(c => c.id);
    S.batchKey = key;
    save();
  }
  const still = S.batchIds.map(id => raised.find(c => c.id === id)).filter(Boolean);
  let html = "";
  if (!raised.length) html = '<div class="empty"><b>Clear</b>Nothing is waiting.</div>';
  else if (!still.length) html = '<div class="empty"><b>Done for now</b>Today’s approvals keep ' + commit.crossings.toLocaleString() + ' daily crossings on a path with a desk order. Nothing was sent.<div style="margin-top:12px"><button class="btn p" type="button" id="nextBatch">Next</button></div></div>';
  else html = '<ul class="rem-list">' + still.map(c => reminderRow(c, commit)).join("") + '</ul>';
  if (ocr.length) html += '<h2 style="margin-top:28px">Scanned</h2><ul class="rem-list">' + ocr.slice(0, 6).map(c => reminderRow(c, commit)).join("") + '</ul>';
  return html;
}

function renderEngineer() {
  const active = STACK.filter(c => c.state === "Active");
  if (!active.length) return '<div class="empty"><b>Nothing scheduled</b>A verified approval shows up here. Nothing is sent.</div>';
  const c = active[0];
  const st = S.st[c.id] || {};
  const slot = c.slot || {};
  const when = slot.ok ? fmtDay(slot.date) : "Not set";
  const thread = S.log.filter(l => l.structure === c.structure || l.findingId === c.id).map(l =>
    '<div class="bubble"><b>' + esc(l.who || "Someone") + '</b> ' + esc(l.action) + '<div class="sub">' + esc((l.at || "").slice(0, 16).replace("T", " ")) + '</div></div>'
  ).join("");
  return '<p class="clock">' + esc(when) + '</p><p class="clock-sub">' + esc(slot.ok ? slot.crew : (slot.reason || "No crew slot")) + (slot.weather ? " · " + esc(slot.weather) : "") + '</p>'
    + '<label class="toggle">On the board <input type="checkbox" data-briefed data-id="' + esc(c.id) + '"' + (st.briefed ? " checked" : "") + '></label>'
    + '<h2>Thread</h2><div class="thread">' + (thread || '<div class="bubble">No messages yet.</div>') + '</div>'
    + (active.length > 1 ? '<p class="sub">' + (active.length - 1) + ' more approved. The latest slot is the one above.</p>' : '');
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
  const titles = { dispatcher: "Today<em>.</em>", engineer: "Crew<em>.</em>", pm: "Month<em>.</em>" };
  document.querySelector("h1").innerHTML = titles[S.role] || titles.dispatcher;
  document.getElementById("sum").textContent = S.role === "dispatcher" ? "Tap the circle when it is right." : S.role === "engineer" ? "The next slot." : "Four numbers.";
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
  document.getElementById("foot").textContent = "Stays on this device. Nothing is sent.";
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
  if (t.id === "pmMore") {
    const k = DATA.kpis;
    document.getElementById("shBody").innerHTML = "<h2 id=\"shTitle\">Sources</h2><p>" + k.noWorkOrder + " of " + k.findings + " text findings have no matching work order. Median days to a match: " + k.medianDaysFindingToWorkOrder + ". Ratings unchanged: " + k.rating.pctSame + "%. Poor for 5 or more years: " + k.poorStuck5 + ".</p><p class=\"trace\">SIMULATED reports and work orders. NBI ratings are public. Forecast is api.weather.gov, fetched at build time.</p><p><button type=\"button\" class=\"btn\" id=\"closeSheet\">Close</button></p>";
    document.body.classList.add("sheet-open");
    return;
  }
  const more = t.closest && t.closest("[data-more]");
  if (more) {
    const id = more.closest("[data-id]").dataset.id;
    S.openId = S.openId === id ? null : id;
    save(); render();
    return;
  }
  const circle = t.closest && t.closest("[data-circle]");
  if (circle) {
    const host = circle.closest("[data-id]");
    const id = host.dataset.id;
    const hoursEl = host.querySelector("[data-hours]");
    const hours = hoursEl && hoursEl.value !== "" ? hoursEl.value : (S.st[id] || {}).hours;
    if (hours == null || hours === "") { S.openId = id; save(); showErr("Add hours, then tap the circle."); render(); return; }
    const st = S.st[id] = Object.assign({}, S.st[id]);
    st.verified = true;
    st.hours = hours;
    save();
    doAnswer(id, "approve", host);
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

document.addEventListener("change", e => {
  const t = e.target;
  if (!t.matches || !t.matches("[data-briefed]")) return;
  doAnswer(t.dataset.id, "briefed", t.closest("[data-id]") || document.body);
});
let swipe = null;
document.addEventListener("pointerdown", e => {
  const row = e.target.closest && e.target.closest(".rem");
  if (!row || e.target.closest("button,input,textarea,select")) return;
  swipe = { id: row.dataset.id, x: e.clientX };
});
document.addEventListener("pointerup", e => {
  if (!swipe) return;
  if (swipe.x - e.clientX > 48) { S.openId = swipe.id; save(); render(); }
  swipe = null;
});
document.addEventListener("keydown", e => { if (e.key === "Escape") document.body.classList.remove("sheet-open"); });
render();
}
