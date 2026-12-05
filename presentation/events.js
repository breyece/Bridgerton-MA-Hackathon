/* API key is held only in this page's memory. Never persisted or exported. */
(() => {
'use strict';
const core=window.BridgeEvents,q=s=>document.querySelector(s),escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={collision:'Crashes & impacts',structural_report:'Structural reports',storm_warning:'Storm warnings',earthquake:'Earthquakes'};
const date=s=>s?new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/New_York'}).format(new Date(s))+' ET':'Never';
const safeLink=core.url,reports=new Map(),jobs=new Map();
let apiKey='',current='',days=30,folder=null,busy=false,pendingBridge=null;
function cached(bid){if(reports.has(bid))return reports.get(bid);try{const r=JSON.parse(localStorage.getItem('bridge-events:'+bid));if(r?.bridge_id===bid){reports.set(bid,r);return r;}}catch{}return null;}
function notice(s){if(q('#event-results'))q('#event-results').insertAdjacentHTML('afterbegin',`<p class="event-error">${escape(s)}</p>`);}
function openSettings(bid=null){pendingBridge=bid;q('#grok-form button[type=submit]').textContent=bid?'Search now':'Use for this session';q('#key-state').textContent=apiKey?'Key active for this page session. Leave blank to keep it.':'Paste your API key for this session.';q('#grok-settings').showModal();}
function draw(bid){
 if(bid!==current||!q('#event-results'))return;
 const report=core.visible(cached(bid)),job=jobs.get(bid)||{},running=job.status==='running';
 q('#search-events').disabled=busy;q('#search-events').textContent=running?'Searching…':'Search recent events';
 q('#export-events').disabled=!report;
 let markup=running?'<p class="event-progress">Searching the web… Previous results remain available.</p>':'';
 if(job.error)markup+=`<p class="event-error">${escape(job.error)}</p>`;
 if(!report)markup+='<p class="event-meta">No saved report. Click Search recent events to search the web.</p>';
 else{
    markup+=`<p class="event-meta"><strong>Last checked:</strong> ${escape(date(report.checked_at))}${Date.now()-Date.parse(report.checked_at)>=86400000?' · older than 24 hours':''}<br>Search window: ${escape(report.window_start?.slice(0,10))} to ${escape(report.window_end?.slice(0,10))}</p><p class="event-intro">${escape(report.summary)}</p>`;
    markup+=`<div class="event-coverage">${report.coverage.map(c=>`<span title="${escape(c.note)}">${escape(labels[c.category])}: ${escape(c.status.replaceAll('_',' '))}</span>`).join('')}</div>`;
    if(!report.events.length)markup+='<p class="event-meta">No relevant findings were returned. This does not establish that no event occurred or that the bridge is safe.</p>';
    for(const event of report.events){
     const url=safeLink(event.url);if(!url)continue;
     markup+=`<article class="event-card"><div class="event-category">${escape(labels[event.category])} · ${escape(event.geographic_scope)} · ${escape(event.event_status)}</div><h4><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(event.title)}</a></h4><p>${escape(event.summary)}</p><div class="event-scores"><span title="${escape(event.relevance_reason)}">Relevance ${event.relevance_score}/100</span><span class="${escape(event.impact_direction)}" title="${escape(event.impact_reason)}">Structural impact ${event.structural_impact_score==null?'unknown':event.structural_impact_score+'/100'} · ${escape(event.impact_direction)}</span></div><p class="event-explainer">${escape(event.impact_reason)}</p><details><summary>Why this matches · ${escape(event.confidence)} confidence</summary><p class="event-meta">${escape(event.bridge_match_explanation)}<br>${escape(event.relevance_reason)}<br>Event: ${escape(event.event_date||'date not established')} · Published: ${escape(event.published_date||'date not established')}</p></details><div class="event-source"><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(event.source_name)}</a> · ${escape(event.evidence_type.replaceAll('_',' '))}<br>${escape(event.source_description)}</div></article>`;
    }
    for(const note of report.validation_notes||[])markup+=`<p class="event-meta">${escape(note)}</p>`;
   }

 q('#event-results').innerHTML=markup;
}
async function writeReport(report){
 if(!folder)return;
 const dir=await folder.getDirectoryHandle(report.bridge_id,{create:true});
 const stamp=report.checked_at.replace(/[:.]/g,'-');
 for(const name of [`report-${stamp}.json`,'latest.json']){const handle=await dir.getFileHandle(name,{create:true}),writer=await handle.createWritable();await writer.write(JSON.stringify(report,null,2));await writer.close();}
}
async function search(bid){
 if(busy)return;if(!apiKey){openSettings(bid);return;}
 const bridge=window.BRIDGE_DATA.bridges.find(b=>b.id===bid);if(!bridge)return;
 busy=true;jobs.set(bid,{status:'running'});draw(current);
 const started=new Date(),request=core.payload(bridge,days,started),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),240000);
 try{
  const response=await fetch('https://api.x.ai/v1/responses',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey},body:JSON.stringify(request),signal:controller.signal});
  if(!response.ok)throw Error(({401:'API key was not accepted.',403:'Key lacks access to this model or search.',429:'Rate limit or credit limit reached.'})[response.status]||`xAI request failed (HTTP ${response.status}).`);
  const raw=await response.json(),result=core.extract(raw);
  const report={...result,schema_version:2,bridge_id:bid,bridge:{id:bridge.id,town:bridge.town,road:bridge.road,crossing:bridge.crossing},model:request.model,checked_at:new Date().toISOString(),window_start:new Date(started-days*86400000).toISOString(),window_end:started.toISOString(),usage:raw.usage||{},score_notice:'AI evidence triage, not an engineering assessment or failure probability.'};
  reports.set(bid,report);let warning='';
  try{localStorage.setItem('bridge-events:'+bid,JSON.stringify(report));}catch{warning='Browser storage is unavailable. Export JSON to keep this report.';}
  try{await writeReport(report);}catch{warning+=' Could not save to the chosen folder. Use Export JSON.';}
  jobs.set(bid,{status:'completed',error:warning});
 }catch(e){jobs.set(bid,{status:'failed',error:e.name==='AbortError'?'Search timed out. Previous report retained.':e instanceof TypeError?'Could not reach xAI. Check your connection; your browser or xAI may be blocking direct API access. Previous report retained.':e.message});}
 finally{clearTimeout(timer);busy=false;draw(current);}
}
function syncBridge(){
 const bid=q('#detail .identifier')?.textContent.trim();if(bid===current&&q('#bridge-events'))return;current=bid;if(!bid||!window.BRIDGE_DATA.bridges.some(b=>b.id===bid))return;
 const section=document.createElement('section');section.id='bridge-events';section.className='detail-section event-section';
 section.innerHTML=`<div class="event-header"><h3>Recent events</h3><span class="event-state">Grok web search</span></div><p class="event-intro">Crashes, structural reports, storm warnings and earthquakes.</p><div class="event-actions"><button id="search-events" class="primary">Search recent events</button><button id="event-settings" class="outline">Settings</button><button id="export-events" class="outline">Export JSON</button><button id="reports-folder" class="outline">Choose reports folder</button></div><div id="event-results"></div><p class="event-notice">Scores help review reported evidence; they are not a structural assessment or failure probability. Only report data is cached in this browser. The API key is never saved.</p>`;
 q('#detail').append(section);q('#search-events').onclick=()=>search(bid);q('#event-settings').onclick=()=>openSettings();
 q('#export-events').onclick=()=>{const report=core.visible(cached(bid));if(!report)return;const link=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));link.href=url;link.download=bid+'-report.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 q('#reports-folder').onclick=async()=>{
  if(!window.showDirectoryPicker){notice('Folder saving requires Chrome or Edge with folder access support. You can still use Export JSON.');return;}
  try{folder=await window.showDirectoryPicker({mode:'readwrite'});
   // Retrieve previous reports when the user reconnects an existing reports folder.
   for(const bridge of window.BRIDGE_DATA.bridges){try{const dir=await folder.getDirectoryHandle(bridge.id),file=await dir.getFileHandle('latest.json'),r=JSON.parse(await(await file.getFile()).text());if(r.bridge_id===bridge.id&&(!cached(bridge.id)||Date.parse(r.checked_at)>Date.parse(cached(bridge.id).checked_at))){reports.set(bridge.id,core.visible(r));try{localStorage.setItem('bridge-events:'+bridge.id,JSON.stringify(core.visible(r)));}catch{}}}catch{}}
   if(cached(bid))await writeReport(core.visible(cached(bid)));
   draw(current);notice('Reports folder connected for this session. New reports will be saved in one folder per bridge.');
  }catch(e){if(e.name!=='AbortError')notice('Folder access failed. Use Export JSON instead.');}
 };
 draw(bid);
}
document.addEventListener('DOMContentLoaded',()=>{
 const dialog=document.createElement('dialog');dialog.id='grok-settings';dialog.innerHTML=`<div class="dialog-head"><h2>Grok session settings</h2><button id="close-grok-settings" aria-label="Close Grok settings">×</button></div><form id="grok-form" class="settings-form"><p>Paste a key from your <a href="https://console.x.ai/" target="_blank" rel="noopener noreferrer">xAI console</a>. Searches use your API credits.</p><label class="field">xAI API key<input id="grok-key" type="password" autocomplete="off" spellcheck="false" placeholder="xai-…"></label><p id="key-state" class="hint"></p><p class="hint">The key stays in this page's memory and is sent only to api.x.ai. Reloading or closing this page clears it. It is never written to browser storage, JSON files, or exports.</p><p class="hint">Model: grok-4.3, reasoning disabled.</p><label class="field">Search lookback (days)<input id="grok-days" type="number" min="1" max="90" value="30" required></label><div class="settings-actions"><button class="primary" type="submit">Use for this session</button><button id="remove-grok-key" class="outline" type="button">Clear session key</button></div><p id="settings-message" role="status"></p></form>`;
 document.body.append(dialog);q('#close-grok-settings').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{pendingBridge=null;q('#grok-key').value='';});
 const button=document.createElement('button');button.id='open-grok-settings';button.className='header-button';button.textContent='Grok settings';q('.masthead').append(button);button.onclick=()=>openSettings();
 q('#grok-form').onsubmit=e=>{e.preventDefault();const entered=q('#grok-key').value.trim();if(entered&&(!/^\S{10,4096}$/.test(entered))){q('#settings-message').textContent='Enter a valid API key without spaces.';return;}if(entered)apiKey=entered;q('#grok-key').value='';days=Number(q('#grok-days').value);q('#settings-message').textContent=apiKey?'Key active for this session. You can search a bridge.':'Paste a key to enable searches.';q('#key-state').textContent=apiKey?'Key active for this page session.':'No key active.';if(apiKey){const bid=pendingBridge;pendingBridge=null;dialog.close();if(bid)return search(bid);}};
 q('#remove-grok-key').onclick=()=>{apiKey='';pendingBridge=null;q('#grok-key').value='';q('#settings-message').textContent='Session key cleared. The next search will ask for a key.';q('#key-state').textContent='No key active.';};
 new MutationObserver(syncBridge).observe(q('#detail'),{childList:true});syncBridge();
});
})();
