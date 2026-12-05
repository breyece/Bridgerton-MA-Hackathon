// Rendering and form contracts in an isolated DOM stub. No browser or writes.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");

function loadJSON(name) { return JSON.parse(fs.readFileSync(path.join(root, "runs/demo-boston-critical", name), "utf8")); }
function detailFixture() {
  const extraction = loadJSON("01_extract/output/findings.json");
  const proposal = loadJSON("03_recommend/output/proposal.json");
  return {review:{id:"test-review", bridge_number:"B-16-061", road:"I 90 WB", town:"Boston", state:"awaiting-engineer-review", state_label:"Awaiting review", can_decide:true, finding_count:5, urgent_count:1, unclassified_count:0, provenance:"SIMULATED", condition:"Fair", traffic:66035, detour_km:"5", report_date:"2024-03-20", as_of:"2026-12-05", has_prior:true},
    extraction, proposal, reconciliation:loadJSON("02_reconcile/output/reconciliation.json"), history:loadJSON("history.json"), work_orders:loadJSON("work-orders.json"), decision:null, packet_sha256:"test-packet"};
}

function harness() {
  const nodes = new Map();
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector, {innerHTML:"", textContent:"", hidden:true, disabled:false, value:"", checked:false, events:{},
      addEventListener(type, callback) { this.events[type] = callback; },
      setAttribute() {}, focus() {}, showModal() {this.open=true;}, close() {this.open=false;},
      classList:{toggle() {}}, querySelectorAll() {return [];},
    });
    return nodes.get(selector);
  };
  // Bootstrap deliberately remains pending; each test controls its own requests.
  const network = {fetch:() => new Promise(() => {})};
  const sandbox = {document:{querySelector:node, querySelectorAll:() => [], title:""}, window:{addEventListener() {}, open() {}}, location:{hash:"#/"},
    fetch:(...args) => network.fetch(...args), setTimeout:() => 1, clearTimeout() {}, console, Intl, Date, URL, encodeURIComponent};
  vm.runInNewContext(fs.readFileSync(path.join(root,"web/app.js"),"utf8") + "\nglobalThis.frontend = {state,renderQueue,renderQueueRows,renderDetail,renderFinding,renderHistory,renderOrders,api,h};", sandbox);
  return {ui:sandbox.frontend,node,network};
}

test("queue search and urgent/completed filters use actual review data", () => {
  const {ui,node} = harness();
  const first = detailFixture().review;
  const second = {...first,id:"ashfield",road:"Burton Hill Road",town:"Ashfield",urgent_count:0,unclassified_count:29,provenance:"PUBLIC",highest_severity:"Unclassified",state:"approved",state_label:"Approved",can_decide:false};
  ui.state.reviews = [first,second]; ui.renderQueue();
  assert.match(node("#queue-rows").innerHTML,/Burton Hill Road/);
  ui.state.search="Boston"; ui.renderQueueRows();
  assert.match(node("#queue-rows").innerHTML,/I 90 WB/);
  assert.doesNotMatch(node("#queue-rows").innerHTML,/Burton Hill Road/);
  ui.state.search=""; ui.state.filter="urgent"; ui.renderQueueRows();
  assert.doesNotMatch(node("#queue-rows").innerHTML,/Burton Hill Road/);
  ui.state.filter="completed"; ui.renderQueueRows();
  assert.match(node("#queue-rows").innerHTML,/Burton Hill Road/);
  assert.doesNotMatch(node("#queue-rows").innerHTML,/I 90 WB/);
  ui.state.search="nothing-matches"; ui.renderQueueRows();
  assert.equal(node("#queue-empty").hidden,false);
});

test("public code citations and OCR quotes stay visible and escaped", () => {
  const {ui,node} = harness();
  ui.state.detail=detailFixture(); ui.state.finding="F005";
  const finding=ui.state.detail.extraction.current.findings.find(f => f.id === "F005");
  finding.evidence.text_method="ocr";
  finding.classification_evidence=[{item:"58.8",code:"S-A",page:1,quote:"Railing S-A <script>bad()</script>"}];
  ui.renderDetail();
  const markup=node("#finding-detail").innerHTML;
  assert.match(markup,/Report classification: S-A/);
  assert.match(markup,/Item 58.8, page 1/);
  assert.match(markup,/report\?source=current#page=1/);
  assert.match(markup,/OCR text — verify against original image/);
  assert.match(markup,/&lt;script&gt;/);
  assert.doesNotMatch(markup,/<script>bad/);
});

test("finding view shows critical evidence with an exact on-page highlight", async () => {
  const {ui,node,network} = harness();
  ui.state.detail=detailFixture(); ui.state.finding="F005";
  ui.renderDetail();
  const markup=node("#finding-detail").innerHTML;
  assert.match(markup,/100% section loss/);
  assert.match(markup,/Engineer attention required/);
  assert.match(markup,/\/api\/reviews\/test-review\/report#page=1/);
  assert.match(markup,/Open previous report/);
  assert.match(markup,/Newly documented does not necessarily mean newly developed/);
  assert.match(markup,/id="toggle-reports"/);
  network.fetch=async () => ({ok:true,json:async () => ({located:true,boxes:[[170,454,415,461]],focus_box:[170,454,415,461],page:1,page_width:648,page_height:792,filename:"report.pdf",pdf_url:"/original.pdf#page=1",image_url:"/page.png",finding_id:"F005",provenance:"SIMULATED"})});
  node("#source-preview").hidden=true;
  await node("#toggle-reports").events.click();
  assert.equal(node("#source-preview").hidden,false);
  assert.match(node("#source-preview").innerHTML,/viewBox="0 0 648 792"/);
  assert.match(node("#source-preview").innerHTML,/<rect x="169"/);
  assert.match(node("#source-preview").innerHTML,/Exact passage highlighted/);
  assert.match(node("#source-preview").innerHTML,/src="\/page.png"/);
  assert.match(node("#source-preview").innerHTML,/class="evidence-viewport fit-page"/);
  assert.match(node("#source-preview").innerHTML,/id="fit-page" aria-pressed="true"/);
  assert.match(node("#source-preview").innerHTML,/<option value="1" selected>100%/);
  node("#evidence-image").clientWidth=1200;
  node("#evidence-image").clientHeight=1466;
  node("#evidence-viewport").clientWidth=600;
  node("#evidence-viewport").clientHeight=500;
  node("#focus-passage").events.click();
  assert.ok(node("#evidence-viewport").scrollTop>500);
  node("#fit-page").events.click();
  assert.equal(node("#evidence-viewport").scrollTop,0);
});

test("weather recommendations expose NOAA and exact-row evidence without rendering source HTML", () => {
  const {ui,node} = harness();
  ui.state.detail=detailFixture();
  const weather=ui.state.detail.proposal.weather;
  assert.ok(weather.events.length);
  weather.events[0].source_row.EVENT_NARRATIVE='<script>alert("weather")</script>';
  ui.renderDetail();
  const markup=node("#main").innerHTML;
  assert.match(markup,/Weather-informed follow-up/);
  assert.match(markup,/drainage and approach-road/);
  assert.match(markup,/PUBLIC_storm_events.csv/);
  assert.match(markup,/View exact source row/);
  assert.match(markup,new RegExp(`/weather/${weather.events[0].event_id}`));
  assert.match(markup,/eventdetails.jsp\?id=/);
  assert.match(markup,/&lt;script&gt;/);
  assert.doesNotMatch(markup,/<script>alert/);
});

test("an unlocated quote displays its limitation instead of a guessed region", async () => {
  const {ui,node,network}=harness();
  ui.state.detail=detailFixture(); ui.state.finding="F005"; ui.renderFinding();
  network.fetch=async () => ({ok:true,json:async () => ({located:false,boxes:[],page:1,page_width:648,page_height:792,filename:"report.pdf",pdf_url:"/original.pdf#page=1",image_url:"/page.png",finding_id:"F005",provenance:"SIMULATED",reason:"The passage appears more than once."})});
  await node("#toggle-reports").events.click();
  assert.match(node("#source-preview").innerHTML,/No exact highlight available/);
  assert.match(node("#source-preview").innerHTML,/passage appears more than once/);
  assert.doesNotMatch(node("#source-preview").innerHTML,/<rect /);
});

test("one button toggles both matched report pages and preserves their independent controls", async () => {
  const {ui,node,network}=harness();
  ui.state.detail=detailFixture(); ui.state.finding="F002"; ui.renderFinding();
  const earlierId=ui.state.detail.reconciliation.changes.find(c => c.finding_id==="F002").prior_finding_id;
  assert.ok(earlierId);
  assert.doesNotMatch(node("#finding-detail").innerHTML,new RegExp(`id="toggle-prior-${earlierId}"`));
  assert.match(node("#finding-detail").innerHTML,/id="toggle-reports"/);
  const calls=[];
  network.fetch=async url => {
    calls.push(url);
    return {ok:true,json:async () => ({located:true,boxes:[[170,400,410,407]],focus_box:[170,400,410,407],page:1,page_width:648,page_height:792,filename:"previous-report.pdf",pdf_url:"/original.pdf?source=prior#page=1",image_url:"/page.png?source=prior",finding_id:earlierId,provenance:"SIMULATED",source:"prior"})};
  };
  await node("#toggle-reports").events.click();
  assert.ok(calls.includes("/api/reviews/test-review/evidence/F002"));
  assert.ok(calls.includes(`/api/reviews/test-review/evidence/${earlierId}?source=prior`));
  const viewer=node(`#prior-preview-${earlierId}`);
  assert.equal(viewer.hidden,false);
  assert.match(viewer.innerHTML,/Previous report page 1/);
  assert.match(viewer.innerHTML,/evidence-viewport fit-page/);
  assert.match(viewer.innerHTML,new RegExp(`id="prior-preview-${earlierId}-fit-page" aria-pressed="true"`));
  assert.match(viewer.innerHTML,/Exact passage highlighted/);
  assert.equal(node("#source-preview").hidden,false);
  assert.equal(node("#toggle-reports").textContent,"Hide reports");
  await node("#toggle-reports").events.click();
  assert.equal(viewer.hidden,true);
  assert.equal(node("#source-preview").hidden,true);
  const requestsAfterFirstOpen=calls.length;
  await node("#toggle-reports").events.click();
  assert.equal(viewer.hidden,false);
  assert.equal(node("#source-preview").hidden,false);
  assert.equal(calls.length,requestsAfterFirstOpen);
  node(`#prior-preview-${earlierId}-evidence-image`).clientWidth=1200;
  node(`#prior-preview-${earlierId}-evidence-image`).clientHeight=1466;
  node(`#prior-preview-${earlierId}-evidence-viewport`).clientWidth=600;
  node(`#prior-preview-${earlierId}-evidence-viewport`).clientHeight=500;
  node(`#prior-preview-${earlierId}-focus-passage`).events.click();
  assert.ok(node(`#prior-preview-${earlierId}-evidence-viewport`).scrollTop>0);
  assert.equal(node("#evidence-viewport").scrollTop,undefined);
});

test("the shared toggle shows unhighlighted prior context when no finding matches", async () => {
  const {ui,node,network}=harness();
  ui.state.detail=detailFixture(); ui.state.finding="F005"; ui.renderFinding();
  const calls=[];
  network.fetch=async url => {
    calls.push(url);
    return {ok:true,json:async () => ({located:false,boxes:[],page:1,page_width:648,page_height:792,filename:"report.pdf",pdf_url:"/original.pdf#page=1",image_url:"/page.png",source:url.includes("report-context") ? "prior" : "current",provenance:"SIMULATED",reason:"Shown for context, without a highlight."})};
  };
  await node("#toggle-reports").events.click();
  assert.deepEqual(calls,["/api/reviews/test-review/evidence/F005","/api/reviews/test-review/report-context?source=prior"]);
  assert.equal(node("#prior-context-preview").hidden,false);
  assert.match(node("#prior-context-preview").innerHTML,/without a highlight/);
  assert.doesNotMatch(node("#prior-context-preview").innerHTML,/<rect /);
  await node("#toggle-reports").events.click();
  assert.equal(node("#prior-context-preview").hidden,true);
  assert.equal(node("#source-preview").hidden,true);
});

test("a review without a prior report only opens the current report", async () => {
  const {ui,node,network}=harness();
  ui.state.detail=detailFixture(); ui.state.detail.review.has_prior=false;
  ui.state.detail.extraction.prior=null;
  ui.state.finding="F005"; ui.renderFinding();
  const calls=[];
  network.fetch=async url => {calls.push(url); return {ok:false,json:async () => ({error:"Source unavailable"})};};
  await node("#toggle-reports").events.click();
  assert.deepEqual(calls,["/api/reviews/test-review/evidence/F005"]);
  assert.equal(node("#toggle-reports").textContent,"Hide report");
  assert.equal(node("#source-preview").hidden,false);
});

test("other earlier findings have their own source citations when there is no exact match", async () => {
  const {ui,node,network}=harness();
  ui.state.detail=detailFixture(); ui.state.finding="F005"; ui.renderFinding();
  const earlier=ui.state.detail.extraction.prior.findings.find(f => f.component==="SUPER / Beams/girders");
  assert.ok(earlier);
  assert.match(node("#finding-detail").innerHTML,new RegExp(`id="toggle-prior-${earlier.id}"`));
  let requested;
  network.fetch=async url => {requested=url; return {ok:false,json:async () => ({error:"Source unavailable"})};};
  await node(`#toggle-prior-${earlier.id}`).events.click();
  assert.equal(requested,`/api/reviews/test-review/evidence/${earlier.id}?source=prior`);
  assert.match(node(`#prior-preview-${earlier.id}`).innerHTML,/report\?source=prior#page=1/);
  assert.match(node(`#prior-preview-${earlier.id}`).innerHTML,/Source unavailable/);
});

test("untrusted source text is escaped and history/work-order views render", () => {
  const {ui,node} = harness();
  ui.state.detail=detailFixture(); ui.state.finding="F005";
  ui.state.detail.extraction.current.findings.find(f => f.id==="F005").description='<img src=x onerror="alert(1)">';
  ui.renderFinding();
  assert.doesNotMatch(node("#finding-detail").innerHTML,/<img src=x/);
  assert.match(node("#finding-detail").innerHTML,/&lt;img/);
  ui.renderHistory(); assert.match(node("#review-content").innerHTML,/2025/);
  ui.renderOrders(); assert.match(node("#review-content").innerHTML,/no defect-to-finding join key/);
  assert.match(node("#review-content").innerHTML,/WO-B-/);
});

test("decision form sends human fields, acknowledgement and exact packet hash", async () => {
  const {ui,node,network} = harness();
  const detail=detailFixture(); ui.state.detail=detail; ui.state.token="test-token";
  node("#reviewer").value="Fixture reviewer";
  node("#rationale").value="Fixture only: confirm scope";
  node('input[name=decision]:checked').value="changes-requested";
  node("#acknowledged").checked=true;
  node("#save-decision").disabled=false;
  const calls=[];
  network.fetch=async (url,options) => {
    calls.push({url,options});
    const value=url==="/api/reviews" ? {reviews:[]} : {...detail,review:{...detail.review,can_decide:false,state:"changes-requested"},decision:{decision:"changes-requested",reviewer:"Fixture reviewer",rationale:"Fixture only: confirm scope",recorded_at:"2026-12-05T15:00:00Z"}};
    return {ok:true,json:async () => value};
  };
  await node("#decision-form").events.submit({preventDefault() {}});
  assert.equal(calls[0].url,"/api/reviews/test-review/decision");
  const payload=JSON.parse(calls[0].options.body);
  assert.equal(payload.reviewer,"Fixture reviewer");
  assert.equal(payload.packet_sha256,"test-packet");
  assert.equal(payload.acknowledged,true);
  assert.equal(calls[0].options.headers["X-Review-Token"],"test-token");
  assert.equal(ui.state.detail.review.can_decide,false);
  assert.match(node("#main").innerHTML,/Changes requested by Fixture reviewer/);
});

test("creation failures leave the form usable and display a useful error", async () => {
  const {node,network}=harness();
  node("#create-button").disabled=false;
  node("#report-select").value="fixture.pdf"; node("#as-of").value="2026-12-05";
  network.fetch=async () => ({ok:false,json:async () => ({error:"OCR is required for this report."})});
  await node("#new-form").events.submit({preventDefault() {}});
  assert.equal(node("#create-button").disabled,false);
  assert.equal(node("#new-progress").hidden,true);
  assert.equal(node("#new-error").hidden,false);
  assert.match(node("#new-error").textContent,/OCR is required/);
});
