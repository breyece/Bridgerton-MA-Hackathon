"use strict";

const $ = (selector, scope = document) => scope.querySelector(selector);
const h = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const state = { token: "", reviews: [], detail: null, filter: "all", search: "", tab: "findings", finding: null, request: 0, evidenceRequest: 0 };
const icons = {
  bridge: '<svg viewBox="0 0 30 28" aria-hidden="true"><path d="M3 22h24M8 22V7m14 15V7M8 10c4 10 10 10 14 0M13 17v5m4-5v5" stroke-linecap="round"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  clock: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l2.5 1.5"/></svg>',
  back: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m11 5-5 5 5 5M6 10h10"/></svg>',
};
const changes = {"newly-documented":"Newly documented","repeated":"Repeated finding","changed":"Changed since prior report","no-prior-report":"No previous report","reported-repair-needs-confirmation":"Reported repair; confirm scope"};
const routes = {"engineer-escalation":"Engineer attention required","engineer-classification":"Engineer classification required","engineer-verification":"Verify repair","specialist-scope":"Specialist scope review","owner-scope-review":"Confirm owner and scope","routine-scope-review":"Routine scope review"};
const labels = {"approved":"Approved","changes-requested":"Changes requested","rejected":"Rejected"};

function dateLabel(value) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-US", { month:"short", day:"numeric", year:"numeric", timeZone:value.length === 10 ? "UTC" : "America/New_York" }).format(new Date(value + (value.length === 10 ? "T12:00:00Z" : "")));
}
function badge(label, kind = label?.toLowerCase()) { return `<span class="badge ${h(kind)}">${h(label)}</span>`; }
function provenance(value) { return badge(value === "SIMULATED" ? "Simulated report" : value === "PUBLIC" ? "Public report" : "Unverified", value === "SIMULATED" ? "synthetic" : value === "PUBLIC" ? "public" : ""); }
function statusLabel(review) { return `<span class="state-label">${icons.clock}${h(review.state_label)}</span>`; }
function loading(text) { $("#main").innerHTML = `<div class="loading-state"><span class="spinner"></span>${h(text)}</div>`; }
function toast(message) { const el = $("#toast"); el.textContent = message; el.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { el.hidden = true; }, 6000); }
function formError(id, message) { const el = $(id); el.textContent = message; el.hidden = !message; }

async function api(path, payload) {
  const options = payload === undefined ? {} : {method:"POST", headers:{"Content-Type":"application/json", "X-Review-Token":state.token}, body:JSON.stringify(payload)};
  const response = await fetch(path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request could not be completed. Reload and try again.");
  return result;
}

async function loadReviews() {
  state.reviews = (await api("/api/reviews")).reviews;
  $("#nav-count").textContent = state.reviews.length;
}

function renderQueue() {
  $("body").classList.toggle("review-mode", false);
  const pending = state.reviews.filter(r => r.can_decide).length;
  const urgent = state.reviews.reduce((sum, r) => sum + r.urgent_count, 0);
  const unknown = state.reviews.reduce((sum, r) => sum + r.unclassified_count, 0);
  const complete = state.reviews.filter(r => labels[r.state]).length;
  $("#main").innerHTML = `
    <div class="intro"><div><h1>Bridge review</h1><p>Inspection evidence, ready for a human decision.</p></div><span class="snapshot-tag">Massachusetts infrastructure</span></div>
    <section class="overview" aria-label="Review overview">
      <div class="overview-item"><div class="overview-number">${pending}</div><div class="overview-label">Awaiting review</div></div>
      <div class="overview-item urgent"><div class="overview-number">${urgent}</div><div class="overview-label">Urgent findings</div></div>
      <div class="overview-item classify"><div class="overview-number">${unknown}</div><div class="overview-label">Need classification</div></div>
      <div class="overview-item"><div class="overview-number">${complete}</div><div class="overview-label">Decisions recorded</div></div>
    </section>
    <section class="queue-panel" aria-label="Bridge inspection reviews">
      <div class="queue-toolbar"><div class="filters" aria-label="Filter reviews">
        ${[["all","All reviews"],["urgent","Urgent findings"],["completed","Completed"]].map(([id,label]) => `<button class="filter ${state.filter === id ? "active" : ""}" data-filter="${id}" aria-pressed="${state.filter === id}">${label}</button>`).join("")}
      </div><label class="search-box">${icons.search}<span class="sr-only">Search bridges</span><input id="search" type="search" placeholder="Search bridge, road or town" value="${h(state.search)}"></label></div>
      <table class="queue-table"><caption class="sr-only">Review packets ordered by finding severity</caption><thead><tr><th scope="col">Bridge</th><th scope="col">Attention</th><th scope="col">Findings</th><th scope="col">Report date</th><th scope="col">Review status</th></tr></thead><tbody id="queue-rows"></tbody></table>
      <div id="queue-empty" class="empty-state" hidden><h3>No matching reviews</h3><span>Try another search or filter.</span></div>
      <div class="queue-bottom"><span id="queue-count"></span><span>Inspection labels describe the source.<br>Crews and work orders are simulated.</span></div>
    </section>`;
  renderQueueRows();
  $("#search").addEventListener("input", event => { state.search = event.target.value; renderQueueRows(); });
  document.querySelectorAll("[data-filter]").forEach(button => button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach(el => { el.classList.toggle("active", el === button); el.setAttribute("aria-pressed", String(el === button)); });
    renderQueueRows();
  }));
}

function renderQueueRows() {
  const query = state.search.trim().toLowerCase();
  const reviews = state.reviews.filter(r => (!query || `${r.road} ${r.town} ${r.bridge_number} ${r.structure_number} ${r.id}`.toLowerCase().includes(query)) && (state.filter !== "urgent" || r.urgent_count > 0) && (state.filter !== "completed" || labels[r.state]));
  $("#queue-rows").innerHTML = reviews.map(r => `<tr>
    <td><div class="road-title"><span class="bridge-symbol">${icons.bridge}</span><div><a class="bridge-link" href="#/reviews/${h(r.id)}">${h(r.road)}</a><span class="subline">${h(r.bridge_number)} &nbsp; ${h(r.town)}</span></div></div></td>
    <td>${r.blocked ? badge("Check required", "critical") : r.highest_severity ? badge(r.highest_severity) : badge("Unprocessed", "unclassified")}<span class="subline">${r.urgent_count ? `${r.urgent_count} urgent ${r.urgent_count === 1 ? "finding" : "findings"}` : r.unclassified_count ? "Classification needed" : "Scope review"}</span></td>
    <td><strong>${r.finding_count}</strong><span class="subline">${provenance(r.provenance)}</span></td>
    <td>${dateLabel(r.report_date)}</td><td>${statusLabel(r)}</td>
  </tr>`).join("");
  $("#queue-empty").hidden = reviews.length > 0;
  $("#queue-count").textContent = `${reviews.length} of ${state.reviews.length} reviews`;
}

function renderDetail() {
  $("body").classList.toggle("review-mode", true);
  const detail = state.detail;
  const r = detail.review;
  const completed = Boolean(detail.decision);
  document.title = `${r.bridge_number} · Bridge desk`;
  $("#main").innerHTML = `
    <a href="#/" class="back-link">${icons.back}Review queue</a>
    <div class="detail-heading"><div><div class="bridge-id-line"><span>${h(r.bridge_number)}</span>${provenance(r.provenance)}</div><h1>${h(r.road)}</h1><p class="muted">${h(r.town)}, Massachusetts &nbsp; / &nbsp; Report ${dateLabel(r.report_date)}</p></div>
      <div class="heading-actions"><button class="button button-secondary" id="review-source">View report</button><button class="button button-primary" id="record-decision" ${r.can_decide ? "" : "disabled"}>${completed ? "Decision recorded" : "Record decision"}</button></div>
    </div>
    <div class="bridge-facts"><span>Inventory condition<strong>${h(r.condition)}</strong></span><span>Daily traffic<strong>${r.traffic.toLocaleString()}</strong></span><span>Detour<strong>${h(r.detour_km)} km</strong></span><span>Review as of<strong>${dateLabel(r.as_of)}</strong></span></div>
    ${detail.error ? `<div class="error-panel"><h3>This review needs attention</h3><p>${h(detail.error)}</p><button class="button button-secondary" id="reload-review">Reload review</button></div>` : `
    <div class="workflow-strip" aria-label="Review progress"><div class="workflow-step"><span class="step-icon">✓</span>Evidence checked</div><div class="workflow-step"><span class="step-icon">✓</span>Comparison complete</div><div class="workflow-step"><span class="step-icon">✓</span>Proposal ready</div><div class="workflow-step ${completed ? "" : "pending"}"><span class="step-icon">${completed ? "✓" : "4"}</span>${completed ? "Decision recorded" : "Human review"}</div></div>
    ${completed ? `<div class="decision-banner"><strong>${h(labels[detail.decision.decision])} by ${h(detail.decision.reviewer)}</strong><p>${h(detail.decision.rationale)}</p><p class="field-note">Recorded ${dateLabel(detail.decision.recorded_at)}. This review is locked; revisions need a new review. No work dispatched.</p></div>` : ""}
    ${weatherMarkup(detail)}
    <div class="detail-tabs" role="tablist" aria-label="Review information">${[["findings","Findings",r.finding_count],["history","Rating history",detail.history.length],["orders","Work orders",detail.work_orders.length]].map(([key,label,count]) => `<button class="tab ${state.tab === key ? "active" : ""}" role="tab" id="tab-${key}" aria-selected="${state.tab === key}" aria-controls="review-content" data-tab="${key}">${label}<span class="count-pill">${count}</span></button>`).join("")}</div>
    <div id="review-content" role="tabpanel" aria-labelledby="tab-${state.tab}"></div>`}`;
  $("#review-source").addEventListener("click", () => window.open(`/api/reviews/${encodeURIComponent(r.id)}/report#page=1`, "_blank", "noopener"));
  $("#record-decision").addEventListener("click", openDecision);
  if (detail.error) { $("#reload-review").addEventListener("click", route); return; }
  document.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => { state.tab = button.dataset.tab; renderDetail(); }));
  $(".detail-tabs").addEventListener("keydown", event => {
    if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
    event.preventDefault();
    const keys = ["findings","history","orders"];
    const index = keys.indexOf(state.tab);
    state.tab = event.key === "Home" ? keys[0] : event.key === "End" ? keys[2] : keys[(index + (event.key === "ArrowRight" ? 1 : 2)) % 3];
    renderDetail(); $(`#tab-${state.tab}`).focus();
  });
  renderTab();
}

function weatherMarkup(detail) {
  const weather = detail.proposal?.weather;
  if (!weather) return "";
  const location = weather.bridge_location;
  return `<section class="weather-panel" aria-label="Weather-informed recommendations">
    <div class="section-title"><h3>Weather-informed follow-up</h3>${badge("Public NOAA data")}</div>
    <p class="field-note">Flood records after the selected report (${dateLabel(weather.inspection_date)}), through ${dateLabel(weather.as_of)}. Search radius: ${h(weather.radius_km)} km; county-only matches are identified separately.</p>
    ${weather.recommendations.length ? weather.recommendations.map(r => `<div class="weather-recommendation"><strong>${h(r.action)}</strong><p>${h(r.reason)}</p><p class="field-note">Evidence: NOAA events ${r.event_ids.map(h).join(", ")}</p></div>`).join("") : '<p>No matching post-report flood events were found in the supplied records.</p>'}
    <details><summary>Weather evidence and sources · ${weather.matched_count} matching events${weather.events.length < weather.matched_count ? ` · ${weather.events.length} cited` : ""}</summary>
      <p class="field-note">Source: NOAA NCEI Storm Events Database · PUBLIC_storm_events.csv · downloaded ${dateLabel(weather.source.downloaded)}. Latest recorded event in this file: ${dateLabel(weather.latest_recorded_event_date)}. <a href="${h(weather.source.url)}" target="_blank" rel="noopener">NOAA source archive</a></p>
      <p class="field-note">Bridge location and crossing: DERIVED_bridges.csv · ${h(detail.review.structure_number || detail.extraction.current.structure_number)} · ${h(location.latitude ?? "unknown")}, ${h(location.longitude ?? "unknown")} · ${h(location.feature_crossed)} · scour code ${h(location.scour_code)}.</p>
      ${weather.events.map(e => `<article class="weather-event"><strong>${h(e.event_type)} · ${dateLabel(e.date)}</strong><p>${h(e.area)} · ${e.distance_km === null ? "County-only match; distance unknown" : `${h(e.distance_km)} km to reported event point`}</p>
        <blockquote class="quote">${h(e.source_row.EVENT_NARRATIVE || "No event narrative supplied.")}</blockquote>
        <div class="source-meta"><span>EVENT_ID ${h(e.event_id)} · CSV data record ${h(e.record_number)}</span><a href="${h(e.noaa_url)}" target="_blank" rel="noopener">NOAA event</a><a href="/api/reviews/${encodeURIComponent(detail.review.id)}/weather/${encodeURIComponent(e.event_id)}" target="_blank" rel="noopener">View exact source row</a></div></article>`).join("")}
      <p class="field-note">${h(weather.limitation)}</p>
    </details>
  </section>`;
}

function renderTab() {
  if (state.tab === "history") return renderHistory();
  if (state.tab === "orders") return renderOrders();
  const actions = state.detail.proposal.actions;
  if (!actions.some(a => a.finding_id === state.finding)) state.finding = actions[0]?.finding_id;
  $("#review-content").innerHTML = `<div class="findings-layout"><aside class="finding-list" aria-label="Select a finding"><div class="finding-list-header">${actions.length} findings, ordered for review</div>${actions.map(a => {
    const finding = state.detail.extraction.current.findings.find(f => f.id === a.finding_id);
    return `<button class="finding-choice ${a.finding_id === state.finding ? "active" : ""}" data-finding="${h(a.finding_id)}" aria-pressed="${a.finding_id === state.finding}"><div class="finding-choice-top">${badge(a.severity)}<span class="finding-code">${h(a.finding_id)}</span></div><strong>${h(finding.component.replace(/^(?:SUPER|SUB|DECK|CHANNEL) \/ /, ""))}</strong><span class="subline">${h(changes[a.change] || a.change)}</span></button>`;
  }).join("")}</aside><article id="finding-detail" class="finding-detail" aria-label="Finding evidence and proposed action"></article></div>`;
  document.querySelectorAll("[data-finding]").forEach(button => button.addEventListener("click", () => {
    state.finding = button.dataset.finding;
    document.querySelectorAll("[data-finding]").forEach(el => {el.classList.toggle("active", el === button); el.setAttribute("aria-pressed", String(el === button));});
    renderFinding();
  }));
  renderFinding();
}

function renderFinding() {
  const evidenceRequest = ++state.evidenceRequest;
  const detail = state.detail;
  const action = detail.proposal.actions.find(a => a.finding_id === state.finding);
  if (!action) { $("#finding-detail").innerHTML = '<div class="empty-state">No findings were extracted.</div>'; return; }
  const finding = detail.extraction.current.findings.find(f => f.id === action.finding_id);
  const comparison = detail.reconciliation.changes.find(c => c.finding_id === finding.id);
  const prior = comparison?.prior_finding_id ? detail.extraction.prior?.findings.find(f => f.id === comparison.prior_finding_id) : null;
  const similar = detail.extraction.prior?.findings.filter(f => f.component === finding.component && f.id !== prior?.id) || [];
  const base = `/api/reviews/${encodeURIComponent(detail.review.id)}/report`;
  const source = `${base}#page=${finding.evidence.page}`;
  $("#finding-detail").innerHTML = `
    <section class="finding-section next-step"><div class="section-title"><h3>Proposed next step</h3></div><div class="action-block ${action.route === "engineer-escalation" ? "escalation" : ""}"><span class="action-route">${h(routes[action.route] || action.route)}</span><p>${h(action.action)}</p><p class="constraint">${h(action.constraint)}</p>${action.candidates.map(c => `<div class="candidate"><strong>${h(c.crew)}</strong> ${badge("Simulated", "synthetic")}<br>Eligible no earlier than <strong>${dateLabel(c.not_before)}</strong>; ${c.weekly_hours} hours/week.<br>${h(c.restriction)}</div>`).join("")}</div>${action.change === "repeated" ? `<details class="comparison-explanation"><summary>${h(changes[action.change])}</summary><p>${h(comparisonText(action, detail))}</p></details>` : ""}<details class="warning-panel"><summary>${detail.proposal.warnings.length} notes to consider before deciding</summary><ul>${detail.proposal.warnings.map(w => `<li>${h(w)}</li>`).join("")}</ul></details></section>
    <div class="finding-detail-top"><div class="finding-tags">${badge(action.severity)}<span class="urgency-label">${h(action.urgency === "Unclassified" ? "Urgency needs review" : `Report urgency: ${action.urgency}`)}</span></div><h2>${h(finding.component)}</h2><p class="finding-description">${h(finding.description)}</p><div class="finding-meta"><span>Finding <strong>${h(finding.id)}</strong></span><span>Quantity <strong>${h(finding.quantity || "Not extracted")}</strong></span><span>${h(changes[action.change] || action.change)}</span></div></div>
    <div class="report-toggle-bar"><span>Report pages</span><button class="button button-secondary button-small" id="toggle-reports" aria-expanded="false" aria-controls="source-preview${detail.review.has_prior ? ` ${prior ? `prior-preview-${h(prior.id)}` : "prior-context-preview"}` : ""}">${detail.review.has_prior ? "Show reports" : "Show report"}</button></div>
    <div class="evidence-comparison" aria-label="Current evidence and changes">
    <section class="finding-section evidence-source">
      <div class="section-title comparison-heading"><h3>Source evidence</h3><a href="${source}" target="_blank" rel="noopener" aria-label="Open current report PDF">Open PDF</a></div>
      ${reportCitationMarkup(finding, detail.extraction.current.inspection_date, "current", false)}
      <div id="source-preview" class="source-preview evidence-viewer comparison-report" aria-label="Exact location of the source passage" hidden></div>
      <div class="comparison-extra" aria-hidden="true"></div>
    </section>
    <section class="finding-section evidence-changes">
      <div class="section-title comparison-heading"><h3>What changed</h3>${detail.review.has_prior ? `<a href="${base}?source=prior#page=${prior?.evidence.page || 1}" target="_blank" rel="noopener" aria-label="Open previous report PDF">Open PDF</a>` : ""}</div>
      ${prior ? reportCitationMarkup(prior, detail.extraction.prior.inspection_date, "prior", false) : `<p class="comparison-empty">${h(comparisonText(action, detail))}</p><div class="citation-metadata" aria-hidden="true"></div><div class="source-meta comparison-citation" aria-hidden="true"></div>`}
      ${detail.review.has_prior ? `<div id="${prior ? `prior-preview-${h(prior.id)}` : "prior-context-preview"}" class="source-preview evidence-viewer comparison-report" aria-label="Previous report source page" hidden></div>` : '<div class="comparison-report-empty" aria-hidden="true"></div>'}
      <div class="comparison-extra">${(prior || similar.length) && action.change !== "repeated" ? `<details class="comparison-explanation"><summary>${h(changes[action.change] || action.change)}</summary><p>${h(comparisonText(action, detail))}</p></details>` : ""}${similar.length ? `<details><summary>${similar.length} other earlier ${similar.length === 1 ? "finding" : "findings"} in this component</summary><div class="earlier-findings">${similar.map(f => priorFindingMarkup(f, detail.extraction.prior.inspection_date)).join("")}</div></details>` : ""}</div>
    </section>
    </div>`;
  const primaryPreviews = [createEvidencePreview({viewerId:"source-preview", findingId:finding.id,
    runId:detail.review.id, page:finding.evidence.page, evidenceRequest})];
  if (detail.review.has_prior) {
    primaryPreviews.push(createEvidencePreview({viewerId:prior ? `prior-preview-${prior.id}` : "prior-context-preview",
      findingId:prior?.id, source:"prior", contextOnly:!prior, runId:detail.review.id,
      page:prior?.evidence.page || 1, evidenceRequest}));
  }
  let reportsVisible = false;
  const reportsButton = $("#toggle-reports");
  reportsButton.addEventListener("click", async () => {
    reportsVisible = !reportsVisible;
    const label = primaryPreviews.length > 1 ? "reports" : "report";
    reportsButton.textContent = `${reportsVisible ? "Hide" : "Show"} ${label}`;
    reportsButton.setAttribute("aria-expanded", String(reportsVisible));
    await Promise.all(primaryPreviews.map(preview => preview.setVisible(reportsVisible)));
  });
  for (const earlier of similar) {
    bindEvidencePreview({buttonId:`toggle-prior-${earlier.id}`, viewerId:`prior-preview-${earlier.id}`,
      findingId:earlier.id, source:"prior", runId:detail.review.id, page:earlier.evidence.page, evidenceRequest});
  }
}

function reportCitationMarkup(finding, reportDate, source="current", showControl=true) {
  const buttonId = source === "prior" ? `toggle-prior-${finding.id}` : "toggle-preview";
  const viewerId = source === "prior" ? `prior-preview-${finding.id}` : "source-preview";
  const codeSources = finding.classification_evidence || [];
  const reportUrl = state.detail ? `/api/reviews/${encodeURIComponent(state.detail.review.id)}/report?source=${source}` : "";
  return `<blockquote class="quote comparison-quote">${h(finding.evidence.quote)}</blockquote>
    <dl class="citation-metadata"><div><dt>Report date</dt><dd>${dateLabel(reportDate)}</dd></div><div><dt>Quantity</dt><dd>${h(finding.quantity || "Not extracted")}</dd></div><div><dt>Severity</dt><dd>${h(finding.severity)}</dd></div></dl>
    <div class="source-meta comparison-citation"><span>Page ${finding.evidence.page}${finding.evidence.text_method === "ocr" ? " · OCR text — verify against original image" : ""}</span>${showControl ? `<button class="text-button" id="${h(buttonId)}" aria-expanded="false" aria-controls="${h(viewerId)}">Show on report</button>` : ""}
    ${codeSources.length ? `<details class="classification-evidence"><summary>Report classification: ${h([...new Set(codeSources.map(s => s.code))].join(", "))}</summary><p>Codes apply to the cited component. Verify the report's classification alongside the finding.</p>${codeSources.map(s => `<p><a href="${h(reportUrl)}#page=${s.page}" target="_blank" rel="noopener">Item ${h(s.item)}, page ${s.page}</a> · ${h(s.code)}</p><blockquote>${h(s.quote)}</blockquote>`).join("")}${finding.classification_note ? `<p>${h(finding.classification_note)}</p>` : ""}</details>` : ""}</div>`;
}

function priorFindingMarkup(finding, reportDate) {
  return `<div class="earlier-finding">${reportCitationMarkup(finding, reportDate, "prior")}
    <div id="prior-preview-${h(finding.id)}" class="source-preview evidence-viewer" aria-label="Exact location in the previous report" hidden></div></div>`;
}

function createEvidencePreview({viewerId, findingId, runId, page, evidenceRequest, source="current", contextOnly=false}) {
  let loaded = false;
  let pending = null;
  const sourceQuery = source === "prior" ? "?source=prior" : "";
  const original = `/api/reviews/${encodeURIComponent(runId)}/report${sourceQuery}#page=${page}`;
  return { async setVisible(visible) {
    const viewer = $(`#${viewerId}`);
    viewer.hidden = !visible;
    if (!visible || loaded) return;
    if (pending) return pending;
    viewer.innerHTML = '<div class="evidence-loading" role="status"><span class="spinner"></span>Loading the original report page…</div>';
    pending = (async () => {
      try {
        const endpoint = contextOnly ? `/api/reviews/${encodeURIComponent(runId)}/report-context${sourceQuery}` : `/api/reviews/${encodeURIComponent(runId)}/evidence/${encodeURIComponent(findingId)}${sourceQuery}`;
        const location = await api(endpoint);
        if (state.evidenceRequest !== evidenceRequest) return;
        renderEvidence(location, viewerId);
        loaded = true;
      } catch (error) {
        if (state.evidenceRequest !== evidenceRequest) return;
        viewer.innerHTML = `<div class="evidence-error" role="alert">${h(error.message)} <a href="${original}" target="_blank" rel="noopener">Open the original PDF</a>.</div>`;
      } finally { pending = null; }
    })();
    return pending;
  }};
}

function bindEvidencePreview(options) {
  const preview = createEvidencePreview(options);
  const button = $(`#${options.buttonId}`);
  let visible = false;
  button.addEventListener("click", async () => {
    visible = !visible;
    button.textContent = visible ? "Hide report" : "Show on report";
    button.setAttribute("aria-expanded", String(visible));
    await preview.setVisible(visible);
  });
}

function renderEvidence(location, viewerId="source-preview") {
  const viewer = $(`#${viewerId}`);
  const controlId = name => viewerId === "source-preview" ? name : `${viewerId}-${name}`;
  const control = name => $(`#${controlId(name)}`);
  const ocr = location.text_method === "macos-vision-ocr";
  const highlightLabel = ocr ? "OCR passage highlighted" : "Exact passage highlighted";
  const boxes = location.boxes.map(([x0,y0,x1,y1]) => `<rect x="${x0 - 1}" y="${y0 - 1}" width="${x1 - x0 + 2}" height="${y1 - y0 + 2}" rx="1"/>`).join("");
  viewer.innerHTML = `
    <div class="evidence-toolbar"><div><strong>${location.source === "prior" ? "Previous report" : "Report"} page ${location.page}</strong><span class="evidence-filename" title="${h(location.filename)}">${h(location.filename)}</span></div><a href="${h(location.pdf_url)}" target="_blank" rel="noopener">Original PDF</a></div>
    <div class="evidence-controls"><span class="highlight-legend ${location.located ? "" : "unlocated"}">${location.located ? highlightLabel : "No exact highlight available"}</span><div><button class="evidence-control" id="${controlId("focus-passage")}" ${location.located ? "" : "disabled"} aria-pressed="false">Focus passage</button><button class="evidence-control active" id="${controlId("fit-page")}" aria-pressed="true">Full page</button><label class="sr-only" for="${controlId("evidence-zoom")}">Report zoom</label><select id="${controlId("evidence-zoom")}" aria-label="Report zoom"><option value="1" selected>100%</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option></select></div></div>
    ${location.reason ? `<p class="evidence-notice" role="status">${h(location.reason)}</p>` : ""}
    <div class="evidence-viewport fit-page" id="${controlId("evidence-viewport")}" tabindex="0" aria-label="Report page with highlighted source text; scroll to explore">
      <div class="evidence-paper" id="${controlId("evidence-paper")}"><img id="${controlId("evidence-image")}" src="${h(location.image_url)}" alt="Original report page ${location.page}${location.located ? ` with the source passage for ${h(location.finding_id)} highlighted` : ""}"><svg class="evidence-overlay" viewBox="0 0 ${location.page_width} ${location.page_height}" aria-hidden="true" preserveAspectRatio="none">${boxes}</svg></div>
    </div><p class="evidence-caption">${ocr ? "OCR text can contain recognition errors. Verify this region against the original scanned image." : location.located ? "Highlight follows the source text coordinates on the original page." : "The page is shown without a highlight."} ${location.provenance === "SIMULATED" ? "This inspection is simulated." : "Original public inspection report."}</p>`;
  const viewport = control("evidence-viewport");
  const image = control("evidence-image");
  let mode = "page";
  const classes = ["fit-page", "zoom-1", "zoom-15", "zoom-2", "zoom-3"];
  const setZoom = value => {
    classes.forEach(name => viewport.classList.toggle(name, name === value));
  };
  const focusPassage = () => {
    if (!location.located || !image.clientWidth) return;
    const [x0,y0,x1,y1] = location.focus_box;
    viewport.scrollLeft = Math.max(0, ((x0+x1)/2/location.page_width) * image.clientWidth - viewport.clientWidth/2);
    viewport.scrollTop = Math.max(0, ((y0+y1)/2/location.page_height) * image.clientHeight - viewport.clientHeight/2);
  };
  const setMode = focus => {
    control("focus-passage").classList.toggle("active", focus);
    control("focus-passage").setAttribute("aria-pressed", String(focus));
    control("fit-page").classList.toggle("active", !focus);
    control("fit-page").setAttribute("aria-pressed", String(!focus));
  };
  image.addEventListener("load", () => { if (mode === "focus") focusPassage(); });
  image.addEventListener("error", () => {
    viewport.innerHTML = `<div class="evidence-error" role="alert">The source page image could not be loaded. <a href="${h(location.pdf_url)}" target="_blank" rel="noopener">Open the original PDF</a>.</div>`;
  });
  control("focus-passage").addEventListener("click", () => { mode="focus"; setZoom("zoom-2"); control("evidence-zoom").value="2"; setMode(true); focusPassage(); });
  control("fit-page").addEventListener("click", () => { mode="page"; setZoom("fit-page"); control("evidence-zoom").value="1"; setMode(false); viewport.scrollTop=0; viewport.scrollLeft=0; });
  control("evidence-zoom").addEventListener("change", event => {
    setZoom({"1":"zoom-1", "1.5":"zoom-15", "2":"zoom-2", "3":"zoom-3"}[event.target.value] || "zoom-1");
    if (mode === "focus") focusPassage();
  });
  if (image.complete && mode === "focus") focusPassage();
}

function comparisonText(action, detail) {
  if (action.change === "no-prior-report") return "No earlier report was available for this review. This finding cannot be described as a newly developed defect.";
  if (action.change === "repeated") return "The same component and description appear in the earlier report, with unchanged quantity, severity and urgency.";
  if (action.change === "changed") return "The component and description match an earlier finding, but its quantity, severity or urgency changed. Compare both source reports.";
  if (action.change === "reported-repair-needs-confirmation") return "The excerpt mentions a repair. Confirm what was repaired and whether other deficiencies remain; this does not automatically resolve an earlier finding.";
  return `No exact component-and-description match was found in the ${dateLabel(detail.extraction.prior?.inspection_date)} report. Newly documented does not necessarily mean newly developed.`;
}

function renderHistory() {
  const rows = state.detail.history;
  $("#review-content").innerHTML = `<section class="data-panel"><div class="data-panel-heading"><h2>Inventory rating history</h2><p>The last three available inventory years for this bridge. Component ratings use the 0–9 NBI scale; they describe a different level of detail from individual inspection findings.</p></div><div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Inventory year</th><th scope="col">Deck</th><th scope="col">Superstructure</th><th scope="col">Substructure</th><th scope="col">Culvert</th></tr></thead><tbody>${rows.map(r => `<tr><td>${h(r.NBI_YEAR)}</td>${["DECK_COND_058","SUPERSTRUCTURE_COND_059","SUBSTRUCTURE_COND_060","CULVERT_COND_062"].map(k => `<td><span class="rating">${h(r[k] || "—")}</span></td>`).join("")}</tr>`).join("")}</tbody></table></div>${rows.length ? "" : '<div class="empty-state">No linked inventory history is available.</div>'}</section>`;
}

function renderOrders() {
  const rows = state.detail.work_orders;
  const unclosed = rows.filter(r => r.STATUS !== "Closed").length;
  $("#review-content").innerHTML = `<section class="data-panel"><div class="data-panel-heading"><h2>Work-order context ${badge("Simulated", "synthetic")}</h2><p>${unclosed} unclosed and ${rows.length - unclosed} closed orders for this bridge. These records have no defect-to-finding join key. A closed order does not establish that a cited finding was repaired.</p></div><div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Work order</th><th scope="col">Work type</th><th scope="col">Opened</th><th scope="col">Status</th><th scope="col">Crew</th></tr></thead><tbody>${[...rows].sort((a,b) => b.DATE_OPENED.localeCompare(a.DATE_OPENED)).map(r => `<tr><td>${h(r.WORK_ORDER_ID)}</td><td>${h(r.WORK_TYPE)}</td><td>${dateLabel(r.DATE_OPENED)}</td><td>${badge(r.STATUS, r.STATUS === "Closed" ? "completed" : "moderate")}</td><td>${h(r.CREW)}</td></tr>`).join("")}</tbody></table></div>${rows.length ? "" : '<div class="empty-state">No work orders are linked to this bridge.</div>'}</section>`;
}

async function route() {
  const request = ++state.request;
  const match = location.hash.match(/^#\/reviews\/([a-z0-9-]+)$/);
  loading(match ? "Checking the review packet…" : "Opening your review queue…");
  try {
    if (match) {
      const detail = await api(`/api/reviews/${encodeURIComponent(match[1])}`);
      if (request !== state.request) return;
      state.detail = detail; state.tab = "findings"; state.finding = null;
      renderDetail();
    } else {
      await loadReviews();
      if (request !== state.request) return;
      state.detail = null; document.title = "Bridge desk · Inspection review"; renderQueue();
    }
  } catch (error) {
    if (request !== state.request) return;
    $("#main").innerHTML = `<div class="error-panel"><h2>Couldn’t open this review</h2><p>${h(error.message)}</p><button class="button button-secondary" id="retry">Try again</button></div>`;
    $("#retry").addEventListener("click", route);
  }
}

async function openNewReview() {
  const dialog = $("#new-dialog");
  formError("#new-error", "");
  $("#new-progress").hidden = true;
  dialog.showModal();
  try {
    const reports = (await api("/api/reports")).reports;
    $("#report-select").innerHTML = '<option value="">Choose an inspection report</option>' + ["SIMULATED","PUBLIC"].map(group => `<optgroup label="${group === "SIMULATED" ? "Simulated reports" : "Public reports"}">${reports.filter(r => r.provenance === group).map(r => `<option value="${h(r.id)}">${h(r.name)}</option>`).join("")}</optgroup>`).join("");
  } catch (error) { formError("#new-error", error.message); }
}

function openDecision() {
  if (!state.detail?.review.can_decide) return;
  $("#decision-form").reset();
  formError("#decision-error", "");
  $("#decision-bridge").textContent = `${state.detail.review.bridge_number} / ${state.detail.review.road}`;
  $("#decision-dialog").showModal();
}

document.querySelectorAll(".close-dialog").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));
$("#workflow-help").addEventListener("click", () => $("#help-dialog").showModal());
$("#new-review").addEventListener("click", openNewReview);
window.addEventListener("hashchange", route);

$("#new-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = $("#create-button");
  if (button.disabled) return;
  button.disabled = true;
  formError("#new-error", ""); $("#new-progress").hidden = false;
  try {
    const detail = await api("/api/reviews", {report_id:$("#report-select").value, as_of:$("#as-of").value});
    $("#new-dialog").close();
    await loadReviews(); location.hash = `/reviews/${detail.review.id}`;
    toast("Review prepared. Check the evidence and proposed actions.");
  } catch (error) { formError("#new-error", error.message); }
  finally { button.disabled = false; $("#new-progress").hidden = true; }
});

$("#decision-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = $("#save-decision");
  if (button.disabled) return;
  button.disabled = true; button.textContent = "Saving decision…";
  formError("#decision-error", "");
  const payload = {reviewer:$("#reviewer").value, rationale:$("#rationale").value, decision:$("input[name=decision]:checked").value, acknowledged:$("#acknowledged").checked, packet_sha256:state.detail.packet_sha256};
  try {
    const detail = await api(`/api/reviews/${encodeURIComponent(state.detail.review.id)}/decision`, payload);
    state.detail = detail;
    $("#decision-dialog").close();
    renderDetail(); toast("Decision recorded. This review is now locked.");
    await loadReviews();
  } catch (error) { formError("#decision-error", error.message); }
  finally { button.disabled = false; button.textContent = "Save decision"; }
});

(async () => {
  $("#new-review").disabled = true;
  try {
    state.token = (await api("/api/bootstrap")).csrf_token;
    await loadReviews();
    $("#new-review").disabled = false;
    await route();
  } catch (error) {
    $("#main").innerHTML = `<div class="error-panel"><h2>Couldn’t connect to the workbench</h2><p>${h(error.message)}</p><p>Start the local server, then reload this page.</p></div>`;
  }
})();
