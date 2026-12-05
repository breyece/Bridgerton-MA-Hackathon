/* USGS exposure panel integrated with the main bridge dashboard. Manual loading; no background polling. */
(()=>{'use strict';
const q=s=>document.querySelector(s),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=s=>s?new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/New_York'}).format(new Date(s))+' ET':'Unavailable';
let current='',controller=null;const reports=new Map();
function chart(readings){
 if(!readings||readings.length<2)return '<p>Recent trend unavailable.</p>';
 const data=readings.filter(r=>Number.isFinite(r.value)),ys=data.map(r=>r.value);if(data.length<2)return '';
 const min=Math.min(...ys),max=Math.max(...ys),start=Date.parse(data[0].timestamp),span=Date.parse(data.at(-1).timestamp)-start;
 const points=data.map(r=>`${20+(Date.parse(r.timestamp)-start)/Math.max(1,span)*280},${90-(r.value-min)/Math.max(.0001,max-min)*65}`).join(' ');
 return `<figure class="flood-chart"><svg viewBox="0 0 320 110" role="img" aria-label="Recent observed gauge readings; vertical range ${esc(min)} to ${esc(max)} ${esc(data[0].unit)}"><path d="M20 15V90H300" fill="none" stroke="#c4d5dd"/><polyline points="${points}" fill="none" stroke="#247f99" stroke-width="2"/></svg><figcaption>${esc(min)}–${esc(max)} ${esc(data[0].unit)} · observed range, not zero-based<br>${esc(format(data[0].timestamp))} → ${esc(format(data.at(-1).timestamp))}</figcaption></figure>`;
}
function render(r){
 const target=q('#flood-results');if(!target)return;
 let html=`<div class="flood-score"><strong>${r.score==null?'—':esc(r.score)}</strong><span>${r.score==null?'Exposure unavailable':'/ 100 exposure index'}</span></div><p class="flood-small">${r.score==null?'Insufficient data for a score.':'A heuristic hydrologic exposure indicator; a low score does not establish bridge safety.'}</p><p class="flood-small">Fetched: ${esc(format(r.timestamp))}</p>`;
 if(r.gauge){html+=`<h4>Approximate gauge match</h4><a href="${esc(r.gauge.url)}" target="_blank" rel="noopener noreferrer">${esc(r.gauge.name)}</a><p class="flood-small">${esc(r.gauge.id)} · ${esc(r.gauge.distance_km)} km straight-line distance</p><p class="flood-small">${esc(r.gauge.match_method)}</p>`;}
 if(r.bridge_coordinates)html+=`<p class="flood-small">Bridge: ${esc(r.bridge_coordinates.latitude)}, ${esc(r.bridge_coordinates.longitude)} · 2025 NBI coordinates</p>`;
 for(const m of r.measurements||[])html+=`<div class="flood-reading"><b>${m.parameter_code==='00060'?'Discharge':'Gauge water level'}</b><strong>${esc(m.value)} <small>${esc(m.unit)}</small></strong><span>${esc(format(m.timestamp))} · ${esc(m.approval_status||'Approval unknown')}</span><span>${esc(m.age_hours)} hours old${m.qualifier?' · '+esc(m.qualifier):''}</span></div>`;
 if((r.measurements||[]).some(m=>m.parameter_code==='00065'))html+='<p class="flood-small">Gauge height is relative to that gauge’s local datum; it is not water depth at this bridge.</p>';
 if(r.baseline)html+=`<h4>Historical comparison</h4><p class="flood-small">${esc(r.baseline.count)} daily means · ${esc(r.baseline.start||'no start date')} to ${esc(r.baseline.end||'no end date')}. ${r.historical_percentile==null?'No percentile available.':'Current reading: percentile '+esc(r.historical_percentile)+'.'} ${esc(r.baseline.statistic)}</p>`;
 if(r.factors?.length)html+='<h4>What contributes to the score</h4><ol class="flood-factors">'+r.factors.map(f=>`<li><b>${esc(f.name)}: ${esc(f.points)} points</b><br>${esc(f.value)} ${esc(f.unit)} · weight ${esc(Math.round(f.weight*100))}%<br>${esc(f.explanation)}</li>`).join('')+'</ol>';
 if(r.recent_readings?.length)html+='<h4>Recent measured trend</h4>'+chart(r.recent_readings);
 html+=(r.warnings||[]).map(w=>`<p class="flood-warning">${esc(w)}</p>`).join('');
 html+=`<p class="flood-small">${esc(r.method||'No data available. No readings are simulated.')}</p><p><a href="/api/bridges/${encodeURIComponent(current)}/risk" target="_blank" rel="noopener">Open risk JSON</a></p>`;
 target.innerHTML=html;
}
async function load(bid){
 if(location.protocol==='file:'){q('#flood-results').innerHTML='<p class="flood-warning">Live USGS data needs the demo endpoint. In this folder run <code>python flood_server.py</code>, then open <a href="http://127.0.0.1:8770/index.html">the localhost dashboard</a>. The inventory still works offline.</p>';return;}
 controller?.abort();controller=new AbortController();const button=q('#load-flood');button.disabled=true;button.textContent='Loading USGS…';q('#flood-results').insertAdjacentHTML('afterbegin','<p class="flood-loading">Fetching actual USGS observations and history…</p>');
 try{const response=await fetch(`/api/bridges/${encodeURIComponent(bid)}/risk`,{cache:'no-store',signal:controller.signal});const r=await response.json();if(current!==bid)return;reports.set(bid,r);render(r);}
 catch(e){if(current===bid&&e.name!=='AbortError'){if(reports.has(bid))render(reports.get(bid));q('#flood-results').insertAdjacentHTML('afterbegin','<p class="flood-warning">Could not load the risk endpoint. No simulated or replacement readings are shown. Start the demo server and retry; any existing result retains its original timestamps.</p>');}}
 finally{if(current===bid){q('.flood-loading')?.remove();button.disabled=false;button.textContent='Load / refresh USGS data';}}
}
function sync(){const bid=q('#detail .identifier')?.textContent.trim();if(!bid||(bid===current&&q('#flood-panel')))return;current=bid;controller?.abort();const panel=document.createElement('section');panel.id='flood-panel';panel.className='detail-section';panel.innerHTML='<h3>Flood / scour exposure · USGS</h3><p class="flood-small">Real river measurements. Approximate gauge match. No API key needed.</p><button class="outline" id="load-flood">Load / refresh USGS data</button><div id="flood-results"><p class="flood-small">Select Load to retrieve current public USGS observations. No recurring requests.</p></div>';q('#detail').append(panel);q('#load-flood').onclick=()=>load(bid);if(reports.has(bid))render(reports.get(bid));}
document.addEventListener('DOMContentLoaded',()=>{new MutationObserver(sync).observe(q('#detail'),{childList:true});sync();});
})();
