// Presentation decisions are separate from the source records and the full desk.
(() => {
  const key = 'ashfield-public-review-v1';
  const roles = ['Dispatcher', 'Program manager', 'Engineer'];
  const actions = [
    ['Verify passage', 'Refer to engineer'],
    ['Approve follow-up', 'Return to dispatcher'],
    ['Record review', 'Request clarification']
  ];
  const transitions = [[1, 2], [2, 0], [3, 0]];
  const log = [];
  const drafts = new Map();
  const views = new Map();
  let role = 0;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(saved)) log.push(...saved);
  } catch {}
  const safe = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
  window.renderPublicReview = function (bridgeId) {
    const host = document.getElementById('public-review');
    const item = window.PUBLIC_REVIEWS[bridgeId];
    if (!item) {
      host.textContent = bridgeId ? 'Inventory record only. No inspection passage is bundled for this bridge.' : '';
      return;
    }
    const view = views.get(bridgeId) || {open:false, mode:'focus'};
    views.set(bridgeId, view);
    const preview = 'reports/previews/' + encodeURIComponent(bridgeId) + '-';
    const history = log.filter(entry => entry.ticket === item.id);
    const owner = history.at(-1)?.next ?? 0;
    const draftKey = item.id + ':' + role;
    const forecast = item.forecast;
    const event = item.storm;
    host.innerHTML = `<section class="review-paper">
      <p class="review-kicker">Public inspection · ${safe(item.id)}</p><h2>${safe(item.element)}</h2>
      <blockquote>${safe(item.quote)}</blockquote>
      <div class="source-links"><button class="outline" type="button" id="show-source" aria-controls="source-page" aria-expanded="${view.open}">${view.open?'Hide report':'Show on report'}</button>
      <a href="reports/${encodeURIComponent(item.file)}#page=${Number(item.page)}" target="_blank" rel="noopener">Original PDF · page ${Number(item.page)}</a></div>
      <section class="source-page" id="source-page" ${view.open?'':'hidden'} aria-label="Inspection report evidence">
      <header><strong>Page ${Number(item.page)} · ${safe(item.element)}</strong>
      <div aria-label="Report view" role="group"><button type="button" data-mode="focus">Focus passage</button><button type="button" data-mode="full">Full page</button></div></header>
      <img alt="Original inspection page with the quoted lines highlighted in yellow"></section>
      <details class="weather"><summary>Flood history &amp; forecast</summary>
      <h3>County flood record</h3><p>${safe(event.date)} · ${safe(event.type)} in ${safe(event.place)}, ${safe(event.county)} County. County-level match; bridge exposure is unconfirmed.</p>
      <a href="https://www.ncdc.noaa.gov/stormevents/eventdetails.jsp?id=${Number(event.eventId)}" target="_blank" rel="noopener">NOAA event ${Number(event.eventId)}</a>
      <h3>Archived precipitation forecast</h3><p>NWS snapshot · ${safe(forecast.asOf)}. Percentages are chances of precipitation.</p>
      <ul>${forecast.days.map(day => `<li>${safe(day.date)} · ${safe(day.text)} · ${day.pop == null ? 'chance unavailable' : Number(day.pop)+'%'}</li>`).join('')}</ul><a href="${safe(forecast.source)}" target="_blank" rel="noopener">NWS forecast grid</a></details>
      <div class="review-controls"><label>View as <select id="view-role">${roles.map((name,i)=>`<option value="${i}" ${role===i?'selected':''}>${name}</option>`).join('')}</select></label>
      <p><strong>${owner===3?'Review recorded':'Awaiting '+roles[owner]}</strong> · Agency work-order status unknown</p>
      ${role===owner?`<form><label>Decision rationale<textarea required rows="2" placeholder="Record the evidence behind your decision.">${safe(drafts.get(draftKey)||'')}</textarea></label><div>${actions[role].map((name,i)=>`<button class="${i?'outline':'primary'}" type="submit" value="${i}">${name}</button>`).join(' ')}</div></form>`:''}
      <p class="review-note">Decisions stay in this browser. No agency order is issued.</p>
      ${history.length?`<details><summary>Decision history (${history.length})</summary><ol>${history.map(entry=>`<li><strong>${safe(entry.role)} · ${safe(entry.action)}</strong><br>${safe(entry.reason)}<br><small>${safe(entry.at)}</small></li>`).join('')}</ol></details>`:''}
      <span role="status" id="review-status"></span></div></section>`;
    const panel = host.querySelector('#source-page');
    const toggle = host.querySelector('#show-source');
    function displaySource() {
      panel.hidden = !view.open;
      toggle.textContent = view.open ? 'Hide report' : 'Show on report';
      toggle.setAttribute('aria-expanded', String(view.open));
      if (!view.open) return;
      panel.querySelector('img').src = preview + view.mode + '.png';
      for (const button of panel.querySelectorAll('[data-mode]')) {
        button.setAttribute('aria-pressed', String(view.mode === button.dataset.mode));
      }
    }
    toggle.onclick = () => {
      view.open = !view.open;
      if (view.open) view.mode = 'focus';
      displaySource();
    };
    for (const button of panel.querySelectorAll('[data-mode]')) {
      button.onclick = () => { view.mode = button.dataset.mode; displaySource(); };
    }
    displaySource();
    host.querySelector('select').onchange = e => { role = Number(e.target.value); window.renderPublicReview(bridgeId); };
    const form = host.querySelector('form');
    if (!form) return;
    const input = form.querySelector('textarea');
    input.oninput = () => drafts.set(draftKey, input.value);
    form.onsubmit = e => {
      e.preventDefault();
      const reason = input.value.trim();
      if (!reason) { input.focus(); return; }
      const choice = Number(e.submitter?.value || 0);
      const entry = {ticket:item.id, role:roles[role], action:actions[role][choice], next:transitions[role][choice], reason, at:new Date().toISOString()};
      try { localStorage.setItem(key, JSON.stringify([...log,entry])); }
      catch { host.querySelector('#review-status').textContent='Storage unavailable. The decision could not be saved.'; return; }
      log.push(entry); drafts.delete(draftKey); window.renderPublicReview(bridgeId);
    };
  };
})();
