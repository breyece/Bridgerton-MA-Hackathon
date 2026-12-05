{
const DATA = JSON.parse(document.getElementById("data").textContent);
const E = BridgeEngine;
const KEY = "bridgeFollowUpDesk.v3";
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
function queue() {
  let rows = CARDS.filter(c => c.state === "Raised" || c.status === "Requested");
  if (S.tableFilter === "nowo") rows = rows.filter(c => !(c.finding.matchedWoIds || []).length);
  const q = (S.query || "").toLowerCase();
  if (q) rows = rows.filter(c => (c.finding.bdept + " " + (c.finding.structure || "") + " " + (c.bridge.town || "") + " " + c.finding.desc).toLowerCase().includes(q));
  if (S.tableFilter === "cost") rows = rows.slice().sort((a, b) => (b.cost.high || 0) - (a.cost.high || 0));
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
function sparkline(series) {
  if (!series || !series.length) return "";
  const ys = series.map(p => p[0]);
  const minY = ys[0], maxY = ys[ys.length - 1];
  const w = 220, h = 42;
  const x = y => 4 + (maxY === minY ? (w - 8) / 2 : (y - minY) / (maxY - minY) * (w - 8));
  const Y = v => h - 6 - (Number(v) / 9) * (h - 12);
  const d = series.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join("");
  return '<svg class="spark" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Lowest rating by year"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
}
function flatLine(bridge) {
  const series = bridge && bridge.trend;
  if (!series || !series.length) return "No rating history for this bridge.";
  const last = series[series.length - 1];
  const n = bridge.flatYears || 0;
  if (n >= 2) return "Flat for " + n + " years at " + last[1] + ".";
  if (series.length === 1) return "One year on file (" + last[0] + ").";
  return "Not flat. Lowest rating in " + last[0] + " is " + last[1] + ".";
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
  spark: "Lowest of deck, superstructure, substructure, and culvert for each year in the rating history. Joined on the current structure number. A repeated rating is not a new inspection.",
  quote: "The quote is the extract from that page. The link opens the source PDF. This page does not host the file and does not upload anything. Read the quote before you check the box.",
  reconcile: "Repeated: same component and same words as the prior report, with the same quantity, severity, and urgency. Changed: one of those three differs. Newly documented: this report has no matching prior line. Prior resolution unknown: there is no prior report, so a missing line is not called fixed.",
  search: "Filters the table by bridge number, town, or finding words. It stays on this device.",
  theme: "Switches night and day. Night is the default."
};

function renderKpis() {
  const rows = queue();
  const cmt = commit();
  const alloc = (S.budgets.district01 || 0) + (S.budgets.district06 || 0);
  const left = alloc - cmt.total;
  const burn = alloc ? Math.round(100 * cmt.total / alloc) : 0;
  const span = costSpan(rows);
  const nbi = DATA.meta && DATA.meta.mode === "nbi";
  const tiles = [
    ["budget", money(left), "Budget left", HELP.kpiBudget, "PUBLIC"],
    ["burn", burn + "%", "Burn", HELP.kpiBurn, "ESTIMATE"],
    ["nowo", nbi ? String(DATA.kpis.watch) : String(DATA.kpis.noWorkOrder), nbi ? "Poor, posted, or scour" : "No work order", nbi ? "These rows are FHWA NBI codes: Poor, posted or closed, scour item 113 at 3 or below, or a lowest rating of 4 or below. There is no public statewide work-order file, so this is not a findings-to-orders count." : HELP.kpiNowo, nbi ? "PUBLIC" : "SIMULATED"],
    ["cost", span ? money(span.low) + "–" + money(span.high) : "—", "Queue estimate", HELP.kpiCost, "ESTIMATE"]
  ];
  document.getElementById("kpis").innerHTML = tiles.map(([id, n, label, help, kind]) =>
    '<button type="button" class="tile' + (S.tableFilter === id ? " on" : "") + '" data-kpi="' + id + '"><b>' + esc(n) + "</b><span>" + prov(kind) + esc(label) + " " + hq(help) + "</span></button>"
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
  const head = "<tr><th>Bridge</th><th>Town</th><th>Finding</th><th>Urgency</th><th>Est. cost</th><th>Hours</th><th>Weather window</th><th>Last action</th><th>Status</th></tr>";
  const body = rows.slice(0, 400).map(c => '<tr data-pick="' + esc(c.id) + '"' + (S.selected === c.id ? ' class="sel"' : "") + "><td>" + esc(c.finding.bdept) + "</td><td>" + esc(c.bridge.town || "") + "</td><td>" + esc((c.finding.desc || "").slice(0, 80)) + "<br><span class=\"muted\">" + esc(c.finding.reconcile || "") + " " + hq(HELP.reconcile) + "</span></td><td>" + esc(c.finding.urgency || "") + "</td><td>" + rangeText(c.cost) + '</td><td>' + (c.hours == null ? "—" : c.hours) + "</td><td>" + weatherCell(c) + "</td><td>" + lastShort(c) + "</td><td>" + esc(c.status) + "</td></tr>").join("");
  return '<section class="panel"><div class="tools"><input id="q" placeholder="Search bridge, town, finding" value="' + esc(S.query) + '" aria-label="Search">' + hq(HELP.search) + "</div><table><thead>" + head + "</thead><tbody>" + body + "</tbody></table><p class=\"muted\">" + rows.length + " rows. Estimates. " + (rows.length > 400 ? "Showing 400." : "") + "</p></section>";
}

function renderCrew() {
  const bars = (DATA.crews || []).filter(c => c.bookable).map(c => {
    const weeks = c.hoursPerWeek ? Math.min(100, Math.round(100 * (c.backlogHours || 0) / (c.hoursPerWeek * 4))) : 0;
    return "<div style=\"margin:10px 0\">" + prov("SIMULATED") + "<strong>" + esc(c.id) + "</strong> <span class=\"muted\">through " + esc(c.bookedThrough || "—") + "</span><div class=\"bar\"><i style=\"width:" + weeks + "%\"></i></div></div>";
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
  const link = f.sourceUrl ? '<a href="' + esc(f.sourceUrl) + '" target="_blank" rel="noopener">Open the source PDF</a>' : esc(f.file || "");
  return '<p class="muted">' + (f.ocr ? "OCR, lower confidence. " : "") + (f.simulated ? "SIMULATED finding. " : "") + esc(f.file || "") + "</p>"
    + "<h2>" + esc(f.bdept) + " · " + esc(c.bridge.town || "") + "</h2>"
    + sparkline(c.bridge.trend) + "<p class=\"muted\">" + prov("DERIVED") + esc(flatLine(c.bridge)) + " " + hq(HELP.spark) + "</p>"
    + "<blockquote><p>" + prov(f.simulated ? "SIMULATED" : "PUBLIC") + esc(f.quote || f.desc || "") + "</p><p class=\"muted\">" + esc(cite) + ". " + link + " " + hq(HELP.quote) + "</p></blockquote>"
    + (f.note ? "<p class=\"muted\">" + esc(f.note) + "</p>" : "")
    + "<p>" + prov("ESTIMATE") + "Estimate " + rangeText(c.cost) + " " + hq(HELP.prov) + "</p>"
    + '<label class="check"><input type="checkbox" data-verify ' + (st.verified ? "checked" : "") + (st.locked ? " disabled" : "") + "> I reviewed the evidence " + hq(HELP.verify) + "</label>"
    + '<label class="field">Hours ' + prov("ESTIMATE") + '<input data-hours value="' + (c.hours == null ? "" : esc(c.hours)) + '" style="width:72px"' + (st.locked ? " disabled" : "") + "> " + hq(HELP.hours) + "</label>"
    + '<div class="steps"><button type="button" class="btn p" data-a="request"' + (st.requested || st.locked ? " disabled" : "") + ">" + (needsEngineer(f) ? "Send to engineer review" : "Request work order") + "</button> " + hq(needsEngineer(f) ? HELP.engineer : HELP.approve)
    + (st.woId ? "<p class=\"muted\">" + esc(st.woId) + (st.engineerReview ? " is with the engineer." : " requested.") + "</p>" : "")
    + (needsEngineer(f) ? "<p class=\"muted\">This finding goes to an engineer. It does not wait for a crew slot. " + hq(HELP.engineer) + "</p>" : (suggest ? "<p>" + esc(suggest) + "</p>" : "<p class=\"muted\">" + (slot.ok ? ("Calendar " + fmtDay(slot.date) + " · " + slot.crew) : esc(slot.reason || "Needs hours")) + "</p>"))
    + (needsEngineer(f) ? "" : '<button type="button" class="btn" data-a="schedule" data-choice="suggested"' + (st.locked || !st.requested || !slot.suggestedDate ? " disabled" : "") + ">Schedule suggested day</button> " + hq(HELP.accept)
    + '<button type="button" class="btn" data-a="schedule" data-choice="kept"' + (st.locked || !st.requested || !slot.ok ? " disabled" : "") + ">Keep calendar day</button> " + hq(HELP.keep))
    + '<input class="txt" data-reason placeholder="Rationale" aria-label="Rationale"' + (st.locked ? " disabled" : "") + "> " + hq(HELP.rationale)
    + '<button type="button" class="btn" data-a="defer"' + (st.locked ? " disabled" : "") + ">Defer</button> " + hq(HELP.defer)
    + '<button type="button" class="btn" data-a="escalate"' + (st.locked ? " disabled" : "") + ">Escalate</button> " + hq(HELP.escalate)
    + (st.locked ? '<button type="button" class="btn" data-a="reopen">New decision</button> ' + hq(HELP.reopen) : "")
    + "</div>";
}

function render() {
  recompute();
  document.documentElement.setAttribute("data-theme", S.theme || "night");
  document.getElementById("theme").textContent = (S.theme || "night") === "night" ? "Day" : "Night";
  document.querySelectorAll("#roles button").forEach(bt => bt.setAttribute("aria-pressed", bt.dataset.role === S.role ? "true" : "false"));
  document.getElementById("asof").value = S.asOf;
  document.getElementById("who").value = S.who || "";
  document.getElementById("personRole").value = S.personRole || "Program manager";
  document.getElementById("rate").value = S.rate == null ? "" : S.rate;
  renderKpis();
  const cmt = commit();
  const main = document.getElementById("main");
  const detail = document.getElementById("detail");
  if (S.role === "pm") { main.innerHTML = renderBudget(cmt); detail.innerHTML = "<p class=\"muted\">Budget view. Open Queue to work a row.</p>"; }
  else if (S.role === "engineer") { main.innerHTML = renderCrew(); detail.innerHTML = renderDetail(); }
  else { main.innerHTML = renderTable(queue()); detail.innerHTML = renderDetail(); }
  document.getElementById("foot").textContent = "On this device only. Nothing is sent. Estimates use the crew rate.";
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
    hours: hoursEl ? hoursEl.value : undefined,
    verified: !!(host.querySelector && host.querySelector("[data-verify]") && host.querySelector("[data-verify]").checked)
  }, extra || {}));
  if (!res.ok) { alert(res.error); return; }
  S = res.state;
  save();
  render();
}

document.addEventListener("click", e => {
  const t = e.target;
  const qmark = t.closest && t.closest(".hq");
  document.querySelectorAll(".hq.on").forEach(el => { if (el !== qmark) el.classList.remove("on"); });
  if (qmark && (t === qmark || t.parentElement === qmark)) { qmark.classList.toggle("on"); return; }
  if (t.id === "theme") { S.theme = (S.theme || "night") === "night" ? "day" : "night"; save(); render(); return; }
  if (t.id === "copy") {
    const header = "logged_at,as_of,role,who,finding,bridge,action,reason";
    const lines = S.log.map(l => [l.at, l.asOf, l.role, l.who, l.findingId, l.bdept, l.action, '"' + String(l.reason || "").replace(/"/g, '""') + '"'].join(","));
    const csv = [header].concat(lines).join("\n");
    const out = document.getElementById("out");
    out.value = csv; out.style.display = "block";
    if (navigator.clipboard) navigator.clipboard.writeText(csv).catch(() => {});
    return;
  }
  if (t.dataset && t.dataset.role) { S.role = t.dataset.role; save(); render(); return; }
  if (t.dataset && t.dataset.kpi) {
    S.tableFilter = t.dataset.kpi === "nowo" || t.dataset.kpi === "cost" ? t.dataset.kpi : "nowo";
    if (t.dataset.kpi === "budget" || t.dataset.kpi === "burn") S.role = "pm";
    else S.role = "dispatcher";
    save(); render(); return;
  }
  const pick = t.closest && t.closest("[data-pick]");
  if (pick) { S.selected = pick.dataset.pick; S.role = "dispatcher"; save(); render(); return; }
  if (t.dataset && t.dataset.a) {
    const host = document.getElementById("detail");
    const id = S.selected;
    if (!id) return;
    if (t.dataset.a === "schedule") {
      const c = byId(id);
      const choice = t.dataset.choice;
      const slotDate = choice === "suggested" ? c.slot.suggestedDate : c.slot.date;
      doAnswer(id, "schedule", host, { slotDate, dateChoice: choice === "suggested" ? "suggested" : "kept" });
      return;
    }
    doAnswer(id, t.dataset.a, host);
  }
});
function readIdentity() {
  const who = document.getElementById("who");
  const role = document.getElementById("personRole");
  const rate = document.getElementById("rate");
  if (who) S.who = who.value;
  if (role) S.personRole = role.value;
  if (rate && document.activeElement === rate) S.rate = rate.value === "" ? null : +rate.value;
  save();
}
document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "asof" && t.value) { S.asOf = t.value; save(); render(); }
  if (t.id === "who") { S.who = t.value; save(); }
  if (t.id === "personRole") { S.personRole = t.value; save(); }
  if (t.id === "rate") { S.rate = t.value === "" ? null : +t.value; save(); render(); }
  if (t.id === "q") { S.query = t.value; }
  if (t.matches && t.matches("[data-verify]")) {
    const st = S.st[S.selected] = Object.assign({}, S.st[S.selected]);
    st.verified = t.checked; save();
  }
  if (t.matches && t.matches("[data-hours]")) {
    const st = S.st[S.selected] = Object.assign({}, S.st[S.selected]);
    st.hours = t.value === "" ? "" : +t.value; save(); render();
  }
});
document.getElementById("q") && document.getElementById("q").addEventListener("input", e => { S.query = e.target.value; render(); });
document.addEventListener("input", e => { if (e.target.id === "q") { S.query = e.target.value; const sel = document.getElementById("main"); const pos = e.target.selectionStart; render(); const again = document.getElementById("q"); if (again) { again.focus(); again.setSelectionRange(pos, pos); } } });
render();
}
