// ACKO AI Control Centre (admin UI). Plain JS, no build step. Every number comes from the backend (/admin/api/*):
// real sessions, events and results. Empty states say so; nothing is invented.
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('#view');
  async function API(p, body) {
    const r = await fetch('/admin/api/' + p, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json', 'x-cic-admin': '1' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { showLogin(); throw new Error('Sign in needed'); }
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d;
  }
  const toast = (t) => { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2600); };
  const fail = (e) => toast(e.message || String(e));

  // ---------- formatting ----------
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p2 = (n) => String(n).padStart(2, '0');
  const fT = (t) => { if (!t) return '–'; const d = new Date(t); return `${d.getDate()} ${MON[d.getMonth()]}, ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const fTs = (t) => { const d = new Date(t); return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
  const dur = (s) => s == null ? '–' : s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + p2(s % 60) + ' s';
  const num = (n) => n == null ? '–' : Number(n).toLocaleString('en-IN');
  const usd = (n) => n == null ? '–' : '$' + (n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2));
  const pctf = (x) => x == null ? '–' : Math.round(x * 100) + '%';
  const ms = (x) => x == null ? '–' : num(x) + ' ms';
  const RES = { quick: ['Quick (money) settlement', 'var(--s1)'], standard: ['Garage repair', 'var(--s2)'], survey: ['Physical survey', 'var(--s3)'] };
  const LANG = { en: 'English', hi: 'Hindi', te: 'Telugu', ta: 'Tamil', kn: 'Kannada', ml: 'Malayalam', mr: 'Marathi', bn: 'Bengali', gu: 'Gujarati', pa: 'Punjabi' };
  const kindPill = (k) => `<span class="pill ${k === 'app' ? 'brand' : k === 'sim' ? 'info' : ''}">${esc({ app: 'App call', sim: 'Simulated', playground: 'Playground' }[k] || k)}</span>`;
  const statusPill = (x) => x.active ? '<span class="pill good"><i></i>Live</span>' : x.raised ? '<span class="pill good">Claim raised</span>' : x.handover ? '<span class="pill warn">Handed to a person</span>' : x.ended ? (x.incident ? '<span class="pill crit">Abandoned</span>' : '<span class="pill">Ended</span>') : '<span class="pill">Idle</span>';

  // ---------- charts (thin bars, rounded data ends, direct labels on a few bars, hover tooltips) ----------
  function hbars(items, fmt = num) {
    const max = Math.max(1, ...items.map(i => i.value));
    if (!items.length || items.every(i => !i.value)) return '<div class="empty">No data in this range yet.</div>';
    return `<div class="hbar">${items.map(i => `<div class="r" data-tip="${esc(i.label)}: ${esc(fmt(i.value))}${i.extra ? ' · ' + esc(i.extra) : ''}"><span>${esc(i.label)}</span><div class="tr"><div class="fill" style="width:${(i.value / max) * 100}%;background:${i.color || 'var(--seq)'}"></div></div><span class="v">${esc(fmt(i.value))}</span></div>`).join('')}</div>`;
  }
  function vbars(points, fmt = num, label = '') {
    if (!points.length) return '<div class="empty">No data in this range yet.</div>';
    const W = 640, H = 170, pad = 26, bw = Math.max(4, Math.min(34, (W - pad * 2) / points.length - 4)), max = Math.max(1, ...points.map(p => p.value));
    const x = (i) => pad + i * ((W - pad * 2) / points.length) + 2, y = (v) => H - 22 - (v / max) * (H - 40);
    const bars = points.map((p, i) => { const top = y(p.value), h = Math.max(1, H - 22 - top), r = Math.min(4, h / 2, bw / 2);
      return `<path data-tip="${esc(p.label)}: ${esc(fmt(p.value))} ${esc(label)}" fill="var(--seq)" d="M${x(i)},${H - 22} V${top + r} q0,-${r} ${r},-${r} h${bw - 2 * r} q${r},0 ${r},${r} V${H - 22} Z"/>` + (points.length <= 14 ? `<text x="${x(i) + bw / 2}" y="${H - 8}" text-anchor="middle">${esc(p.short || p.label)}</text>` : ''); }).join('');
    const top = points.reduce((a, p, i) => p.value > points[a].value ? i : a, 0);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)} by day"><line class="ax" x1="${pad}" x2="${W - pad}" y1="${H - 22}" y2="${H - 22}"/>${bars}<text x="${x(top) + bw / 2}" y="${y(points[top].value) - 5}" text-anchor="middle" style="fill:var(--ink)">${esc(fmt(points[top].value))}</text></svg>`;
  }
  // Hover tooltip for anything with data-tip.
  document.addEventListener('mousemove', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'), tip = $('#tip'); if (!t) { tip.hidden = true; return; } tip.textContent = t.getAttribute('data-tip'); tip.hidden = false; tip.style.left = Math.min(innerWidth - 290, e.clientX + 12) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; });

  // ---------- navigation, filters, live stream ----------
  // Six main groups, each with a few tabs; Admin (usage, logs, settings) sits quietly at the bottom.
  // Routes are #group/tab. Old single-word hashes (#history, #usage…) still work: they redirect.
  const ICON = {
    home: 'M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z',
    calls: 'M6 4h3l1.500 4-2 1.500a11 11 0 0 0 6 6L16 13.500l4 1.500v3a2 2 0 0 1-2 2A15 15 0 0 1 4 6a2 2 0 0 1 2-2z',
    voice: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4',
    journey: 'M6 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM18 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM8 6h5a3 3 0 0 1 3 3v7',
    claims: 'M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6',
    quality: 'M5 12l4 4 10-10',
    admin: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  };
  const GROUPS = [
    { id: 'home', label: 'Home', tabs: [['home', 'Overview']] },
    { id: 'calls', label: 'Calls', tabs: [['live', 'Live now'], ['history', 'History'], ['surveys', 'Video surveys']] },
    { id: 'voice', label: 'Voice & prompts', tabs: [['playground', 'Playground'], ['voice', 'Voice settings'], ['prompts', 'Prompts']] },
    { id: 'journey', label: 'Journey', tabs: [['journey', 'Journey map']] },
    { id: 'claims', label: 'Claims & customers', tabs: [['claims', 'Claims'], ['customers', 'Customers & policies'], ['kb', 'Knowledge base']] },
    { id: 'quality', label: 'Quality', tabs: [['evals', 'Evaluations & test calls']] },
    { id: 'admin', label: 'Admin', secondary: true, tabs: [['usage', 'API usage'], ['logs', 'System logs'], ['settings', 'Settings']] },
  ];
  const TAB_GROUP = Object.fromEntries(GROUPS.flatMap(g => g.tabs.map(([t]) => [t, g.id])));
  const ALIAS = { overview: 'home' };
  const FILTERED = ['home', 'history', 'journey', 'surveys', 'usage'];
  let page = 'home', group = 'home', range = '7d', liveCount = 0;
  const navLink = (g) => `<a href="#${g.id}" data-g="${g.id}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${ICON[g.id]}"/></svg><span>${esc(g.label)}</span>${g.id === 'calls' ? '<em id="liveN" hidden aria-label="live calls">0</em>' : ''}</a>`;
  $('#nav').innerHTML = GROUPS.filter(g => !g.secondary).map(navLink).join('');
  $('#nav2').innerHTML = GROUPS.filter(g => g.secondary).map(navLink).join('');
  // Tabs inside a group: buttons with role=tab, arrow keys move between them.
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) location.hash = group + '/' + b.dataset.t; });
  $('#tabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const bs = $$('#tabs [role=tab]'), i = bs.indexOf(document.activeElement); if (i < 0) return;
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length;
    e.preventDefault(); bs[n].focus(); bs[n].click();
  });
  const RANGES = [['today', 'Today'], ['7d', '7 days'], ['30d', '30 days'], ['all', 'All']];
  $('#range').innerHTML = RANGES.map(([k, l]) => `<button role="radio" data-r="${k}">${l}</button>`).join('');
  $('#range').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (!b) return; range = b.dataset.r; render(); });
  $('#kind').addEventListener('change', () => render());
  const qs = (extra = {}) => { const d = new Date(); let from = ''; if (range === 'today') { d.setHours(0, 0, 0, 0); from = +d; } else if (range === '7d') from = Date.now() - 7 * 864e5; else if (range === '30d') from = Date.now() - 30 * 864e5; const o = { from, kind: $('#kind').value, ...extra }; return '?' + Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'); };
  window.addEventListener('hashchange', () => render());
  let es = null, rT = null;
  function connect() {
    es = new EventSource('/admin/api/stream');
    es.onopen = () => { $('#liveDot').className = 'dot live'; $('#liveTxt').textContent = 'Live updates on'; };
    es.onerror = () => { $('#liveDot').className = 'dot off'; $('#liveTxt').textContent = 'Reconnecting…'; };
    es.onmessage = (m) => { let d; try { d = JSON.parse(m.data); } catch { return; }
      if (d.type === 'job' && jobWatch[d.id]) jobWatch[d.id]();
      if (['live', 'home', 'history', 'claims', 'logs'].includes(page) && ['session', 'claim', 'log', 'audit'].includes(d.type) && !$('#drawer').hidden === false) { clearTimeout(rT); rT = setTimeout(() => render(true), 700); }
      if (d.type === 'session' && openId === d.id) { clearTimeout(openT); openT = setTimeout(() => openSession(d.id, curTab, true), 600); }
      if (d.type === 'session') countLive(); };
  }
  async function countLive() { try { const l = await API('live'); liveCount = l.length; const n = $('#liveN'); n.hidden = !liveCount; n.textContent = liveCount; } catch {} }

  async function render(quiet) {
    let [g, t] = (location.hash.slice(1) || 'home').split('/');
    if (ALIAS[g]) { g = ALIAS[g]; history.replaceState(null, '', '#' + g); }
    if (!GROUPS.find(x => x.id === g)) { // old single-page hash (#history, #usage…) → its group
      const old = g; g = TAB_GROUP[old] || 'home'; t = TAB_GROUP[old] ? old : undefined;
      history.replaceState(null, '', '#' + g + (t && t !== g ? '/' + t : ''));
    }
    const G = GROUPS.find(x => x.id === g); group = g;
    page = G.tabs.find(([k]) => k === t) ? t : G.tabs[0][0];
    $$('.side a[data-g]').forEach(a => { const on = a.dataset.g === g; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    const tabFocus = $('#tabs').contains(document.activeElement);
    $('#tabs').innerHTML = G.tabs.length > 1 ? G.tabs.map(([k, l]) => `<button role="tab" data-t="${k}" aria-selected="${k === page}" tabindex="${k === page ? 0 : -1}" class="${k === page ? 'on' : ''}">${esc(l)}</button>`).join('') : '';
    $('#tabs').hidden = G.tabs.length < 2;
    if (tabFocus && $('#tabs .on')) $('#tabs .on').focus();
    $$('#range button').forEach(b => { b.classList.toggle('on', b.dataset.r === range); b.setAttribute('aria-checked', b.dataset.r === range); });
    $('#filters').style.visibility = FILTERED.includes(page) ? 'visible' : 'hidden';
    $('#title').textContent = G.label;
    document.title = G.label + ' · ACKO AI Control Centre';
    if (!quiet) view.innerHTML = '<div class="muted">Loading…</div>';
    try { await R[page](); } catch (e) { if (e.message !== 'Sign in needed') view.innerHTML = `<div class="note">Could not load this page: ${esc(e.message)}</div>`; }
  }
  const R = {};

  // ================================================================ Home: the essentials first, everything else under "More metrics"
  let moreOpen = false;
  R.home = async () => {
    const [o, days, live, sess] = await Promise.all([API('overview' + qs()), API('usage' + qs()), API('live'), API('sessions' + qs())]);
    const c = o.counts;
    const T = (l, v, s) => `<div class="tile"><small>${l}</small><b>${v}</b>${s ? `<span>${s}</span>` : ''}</div>`;
    const warn = [];
    if (o.cap && o.today_sessions >= o.cap) warn.push(`The daily session cap (${o.cap}) is reached: new app calls are refused until tomorrow.`);
    if (o.health.last_upstream_error) warn.push(`Last OpenAI error (${fT(o.health.last_upstream_error.t)}): ${esc(o.health.last_upstream_error.msg)}`);
    const tokWarn = days.limits.dailyTokenWarn, todayTok = (days.days.find(d => d.day === new Date().toISOString().slice(0, 10)) || {}).tokens || 0;
    if (tokWarn && todayTok >= tokWarn) warn.push(`Token use today (${num(todayTok)}) is over the warning level (${num(tokWarn)}).`);
    const withIssues = sess.filter(x => x.issues || x.refusals).slice(0, 5);
    view.innerHTML = `
      ${warn.map(w => `<div class="note">${w}</div>`).join('')}
      <p class="lede">${esc($('#kind').selectedOptions[0].text)} · ${esc(RANGES.find(r => r[0] === range)[1].toLowerCase())}. Simulated calls and playground tests are counted separately.</p>
      <div class="grid g4">
        ${T('Sessions', num(c.sessions))}${T('Claims raised', num(c.claims_completed), num(c.claims_initiated) + ' started')}${T('Completion rate', pctf(o.completion_rate), 'raised ÷ started')}${T('Response time (median)', ms(o.latency.p50), o.latency.n ? 'end of speech → Asha speaks' : 'not measured yet')}
      </div>
      <div class="grid g2 gap-l">
        <section class="card"><header><h2>Live now</h2><a class="link" href="#calls/live">Open live view</a></header>
          ${live.length ? `<ul class="list">${live.map(s => `<li><button class="rowbtn" data-open="${s.id}"><span class="dot live" aria-hidden="true"></span><span><b>${esc(s.name || 'Customer')}</b> <span class="muted">· ${esc(LANG[s.language] || s.language)} · ${esc({ app: 'app call', sim: 'simulated', playground: 'playground' }[s.kind] || s.kind)}</span><br><small class="muted">At step ${esc(s.step || 'start')}</small></span><span class="chev" aria-hidden="true">›</span></button></li>`).join('')}</ul>` : '<p class="muted quiet">No call is active right now.</p>'}</section>
        <section class="card"><h2>How claims were resolved</h2>${hbars(Object.entries(o.resolution).map(([k, v]) => ({ label: RES[k][0], value: v, color: RES[k][1] })), (v) => num(v) + (v === 1 ? ' claim' : ' claims'))}
          <div class="legend">${Object.values(RES).map(([l, col]) => `<span><i style="background:${col}"></i>${l}</span>`).join('')}</div></section>
      </div>
      <section class="card gap-l"><header><h2>Needs a look</h2><a class="link" href="#calls/history">All sessions</a></header>
        ${withIssues.length ? `<ul class="list">${withIssues.map(x => `<li><button class="rowbtn" data-open="${x.id}"><span class="badge warn" aria-hidden="true">!</span><span><b>${esc(x.name || x.id)}</b> <span class="muted">· ${fT(x.started)} · ${esc({ app: 'app call', sim: 'simulated', playground: 'playground' }[x.kind] || x.kind)}</span><br><small class="muted">${x.issues ? x.issues + (x.issues === 1 ? ' issue' : ' issues') : ''}${x.issues && x.refusals ? ' · ' : ''}${x.refusals ? x.refusals + ' refused step' + (x.refusals === 1 ? '' : 's') : ''} · ended at ${esc(x.step || 'start')}</small></span><span class="chev" aria-hidden="true">›</span></button></li>`).join('')}</ul>` : '<p class="muted quiet">Nothing flagged in this range.</p>'}</section>
      <details class="more gap-l" ${moreOpen ? 'open' : ''}><summary>More metrics</summary>
        <div class="grid g4">
          ${T('Abandoned', num(c.abandoned), 'ended before a claim')}${T('Avg time to claim', dur(o.avg_completion_s))}${T('Avg call length', dur(o.avg_duration_s))}${T('Response time p90', ms(o.latency.p90))}
          ${T('Tokens used', num(Object.entries(o.usage).filter(([k]) => k !== 'responses').reduce((a, [, v]) => a + v, 0)))}${T('Estimated cost', o.cost_priced ? usd(o.cost) : '–', o.cost_priced ? 'from your prices in API usage' : '<a href="#admin/usage">add model prices</a>')}${T('Errors', num(o.errors))}${T('Refused steps', num(o.refusals), 'model out of step')}
        </div>
        <div class="grid g3 gap-l">
          <div class="card"><h2>Languages</h2>${hbars(Object.entries(o.languages).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: LANG[k] || k, value: v })), (v) => num(v) + ' sessions')}</div>
          <div class="card"><h2>Sessions per day</h2>${vbars(days.days.map(d => ({ label: d.day, short: d.day.slice(8), value: d.sessions })), num, 'sessions')}</div>
          <div class="card"><h2>System health</h2><dl class="kv">
            <dt>Server</dt><dd><span class="pill good"><i></i>Up</span> ${dur(o.health.uptime_s)}</dd>
            <dt>OpenAI key</dt><dd>${esc(o.health.openai_key)}</dd>
            <dt>Last OpenAI error</dt><dd>${o.health.last_upstream_error ? `<span class="pill crit">${esc(o.health.last_upstream_error.msg)}</span>` : 'None since start'}</dd>
            <dt>Active sessions</dt><dd>${num(o.health.active_sessions)}</dd>
            <dt>Calls today</dt><dd>${num(o.today_sessions)}${o.cap ? ' of ' + o.cap + ' allowed' : ' (no cap)'}</dd>
            <dt>Prompt</dt><dd>${esc(o.prompt)}</dd><dt>Voice</dt><dd>${esc(o.voice)}</dd><dt>Test customer</dt><dd>${esc(o.persona)}</dd></dl></div>
        </div>
        <div class="card gap-l"><h2>Recent activity</h2>${o.recent.length ? `<div class="tl">${o.recent.map(e => `<div class="e ${e.level === 'error' ? 'err' : 'sys'}"><time>${fTs(e.t)}</time><span class="k">${esc(e.level)}</span><span class="x">${esc(e.msg)}</span></div>`).join('')}</div>` : '<div class="empty">Nothing yet.</div>'}</div>
      </details>`;
    $('details.more', view).addEventListener('toggle', (e) => { moreOpen = e.target.open; });
  };

  // ================================================================ Live sessions
  R.live = async () => {
    const list = await API('live');
    if (!list.length) { view.innerHTML = '<div class="empty">No call is active right now. Start one from the app (the QR) or from <a href="#voice/playground">the Playground</a>; it appears here within a second.</div>'; return; }
    view.innerHTML = `<div class="stack">${list.map(s => {
      const lastEv = s.events.slice(-14).reverse();
      return `<div class="card live-card">
        <header><h2><span class="dot live" aria-hidden="true"></span> ${esc(s.name || 'Customer')} <span class="muted">· ${esc(LANG[s.language] || s.language)} · ${esc({ app: 'app call', sim: 'simulated', playground: 'playground' }[s.kind] || s.kind)}</span></h2><button class="btn sm" data-open="${s.id}">Inspect</button></header>
        <div class="grid g2">
          <div class="stack"><div><small class="muted">Step</small><div><b>${esc(s.step)}</b>${s.why && s.why.ui ? ' <span class="muted">· screen ' + esc(s.why.ui) + '</span>' : ''}</div></div>
            <div><small class="muted">Asha's last line</small><div>${esc(s.active_question) || '–'}</div></div>
            <div class="row muted small">${s.interruptions} interruptions · ${s.cancelled} cancelled replies · ${s.refusals} refused steps · median reply ${ms(s.latency_p50)}</div>
            ${s.issues.length ? `<div>${s.issues.slice(-4).map(i => `<span class="pill warn">${esc(i.kind)}${i.heuristic ? ' (heuristic)' : ''}</span>`).join(' ')}</div>` : ''}</div>
          <div class="stack"><div><small class="muted">Captured</small><div class="chips">${Object.entries(s.view.known).map(([k, v]) => `<span>${esc(k)}: ${esc(String(v).slice(0, 40))}</span>`).join('') || '<span>none yet</span>'}</div></div>
            <div><small class="muted">Still missing</small><div class="chips miss">${s.view.missing.map(k => `<span>${esc(k)}</span>`).join('') || '<span>nothing</span>'}</div></div>
            ${s.view.ambiguous.length ? `<div><small class="muted">Unclear</small><div class="chips amb">${s.view.ambiguous.map(k => `<span>${esc(k)}</span>`).join('')}</div></div>` : ''}</div>
        </div>
        <details class="adv"><summary>Technical detail</summary>
          <div class="grid g2"><div><small class="muted">Why this step (engine result for ${esc(s.why ? s.why.tool : '–')}) · ${esc(s.id)}</small><div class="muted small">${esc(s.why ? s.why.instruct : '–')}</div></div>
          <div><small class="muted">Latest events</small><div class="tl">${lastEv.map(e => `<div class="e ${e.type === 'error' ? 'err' : e.type === 'customer' ? 'customer' : e.type === 'asha' ? 'asha' : 'sys'}"><time>${fTs(e.t)}</time><span class="k">${esc(e.type)}</span><span class="x">${esc(typeof e.data === 'string' ? e.data : JSON.stringify(e.data)).slice(0, 160)}</span></div>`).join('')}</div></div></div>
        </details></div>`; }).join('')}</div>`;
  };

  // ================================================================ Session history + inspector
  let hq = '', hstatus = '';
  R.history = async () => {
    const list = await API('sessions' + qs({ q: hq, status: hstatus }));
    view.innerHTML = `<div class="row" style="margin-bottom:12px"><input id="hq" placeholder="Search transcripts, IDs, steps…" value="${esc(hq)}" style="width:320px">
      <select id="hs"><option value="">Any outcome</option><option value="raised">Claim raised</option><option value="abandoned">Abandoned</option><option value="active">Live</option></select><span class="muted">${list.length} sessions</span></div>
      <div class="card" style="padding:0"><table><thead><tr><th>Started</th><th>Session</th><th>Type</th><th>Outcome</th><th>Language</th><th>Stage</th><th class="num">Length</th><th class="num">Turns</th><th class="num">Latency p50</th><th class="num">Issues</th><th>Voice · prompt</th></tr></thead><tbody>
      ${list.map(x => `<tr class="click" data-open="${x.id}"><td>${fT(x.started)}</td><td class="mono">${esc(x.id)}${x.scenario ? '<br><small class="muted">' + esc(x.scenario) + '</small>' : ''}</td><td>${kindPill(x.kind)}</td><td>${statusPill(x)}${x.resolution ? '<br><small class="muted">' + esc(RES[x.resolution] ? RES[x.resolution][0] : x.resolution) + '</small>' : ''}</td><td>${esc(LANG[x.language] || x.language)}</td><td>${esc(x.step)}</td><td class="num">${dur(x.duration)}</td><td class="num">${x.turns}</td><td class="num">${ms(x.latency_p50)}</td><td class="num">${x.issues ? `<span class="pill warn">${x.issues}</span>` : '0'}</td><td><small>${esc(x.config.voice || '–')} · ${esc(x.config.prompt_version || '–')}</small></td></tr>`).join('') || '<tr><td colspan="11"><div class="empty">No sessions in this range.</div></td></tr>'}
      </tbody></table></div>`;
    $('#hs').value = hstatus;
    $('#hq').addEventListener('change', (e) => { hq = e.target.value; render(); });
    $('#hs').addEventListener('change', (e) => { hstatus = e.target.value; render(); });
  };
  let openId = null, openT = null, curTab = 'timeline';
  async function openSession(id, tab = 'timeline', quiet) {
    openId = id; curTab = tab;
    const s = await API('session/' + id); const D = $('#drawerIn'); $('#drawer').hidden = false;
    const tabs = [['timeline', 'Timeline'], ['claim', 'Claim data'], ['tools', 'Tool calls'], ['issues', `Issues (${s.issues.length})`], ['config', 'Configuration'], ['rate', 'Human rating']];
    const steps = []; for (const t of s.tools) if (t.step && steps[steps.length - 1] !== t.step) steps.push(t.step);
    let body = '';
    if (tab === 'timeline') {
      const items = [...s.transcript.map(x => ({ t: x.t, k: x.who, c: x.who, x: esc(x.text) })),
        ...s.tools.map(t => ({ t: t.t, k: 'tool', c: 'tool', x: `<b>${esc(t.name)}</b> ${esc(JSON.stringify(t.args)).slice(0, 220)} → ${t.ok ? 'ok' : '<span class="pill crit">refused</span> ' + esc(t.error)}<small>next: ${esc(t.step)}${t.ui ? ' · screen ' + esc(t.ui) : ''}${t.dup ? ' · <b>duplicate</b>' : ''}</small>` })),
        ...s.events.filter(e => !['customer', 'asha', 'tool', 'usage', 'transcribe_usage', 'state', 'why-next'].includes(e.type)).map(e => ({ t: e.t, k: e.type, c: e.type === 'error' ? 'err' : 'sys', x: esc(typeof e.data === 'string' ? e.data : JSON.stringify(e.data)).slice(0, 300) }))].sort((a, b) => a.t - b.t);
      body = `<div class="card" style="margin-bottom:12px"><h2>Journey followed</h2><div class="steps">${steps.map((x, i) => `<span class="${i === steps.length - 1 ? 'cur' : ''}">${esc(x)}</span>`).join('') || '<span>no steps yet</span>'}</div></div>
        <div class="card"><h2>Conversation and events</h2><div class="tl">${items.map(i => `<div class="e ${i.c}"><time>${fTs(i.t)}</time><span class="k">${esc(i.k)}</span><span class="x">${i.x}</span></div>`).join('') || '<div class="empty">No events.</div>'}</div>
        <p class="muted" style="margin-top:10px">Audio: raw audio is never stored, so there are no recordings to play. Transcripts come from the speech-to-text model.</p></div>`;
    } else if (tab === 'claim') {
      body = `<div class="grid g3"><div class="card"><h2>Captured</h2><div class="chips">${Object.entries(s.view.known).map(([k, v]) => `<span>${esc(k)}: ${esc(v)}</span>`).join('') || '<span>none</span>'}</div></div>
        <div class="card"><h2>Missing</h2><div class="chips miss">${s.view.missing.map(k => `<span>${esc(k)}</span>`).join('') || '<span>nothing</span>'}</div></div>
        <div class="card"><h2>Ambiguous</h2><div class="chips amb">${s.view.ambiguous.map(k => `<span>${esc(k)}</span>`).join('') || '<span>none</span>'}</div></div></div>
        ${s.route ? `<div class="card" style="margin-top:12px"><h2>Why this resolution route</h2><ul>${s.route.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
        <div class="card" style="margin-top:12px"><h2>Corrections</h2>${(() => { const c = s.tools.filter((t, i) => t.name === 'save_claim_facts' && s.tools.slice(0, i).some(p => p.name === 'confirm_summary' || (p.name === 'save_claim_facts' && Object.keys(t.args).some(k => k !== 'incident_type' && p.args[k] && t.args[k] && p.args[k] !== t.args[k] && t.args[k] !== 'unknown')))); return c.length ? c.map(t => `<div class="mono">${fTs(t.t)} ${esc(JSON.stringify(t.args))}</div>`).join('') : '<span class="muted">No fact changed after it was first given.</span>'; })()}</div>
        <details class="adv card" style="margin-top:12px"><summary>Full claim state (JSON)</summary><pre class="code">${esc(JSON.stringify(s.state, null, 2))}</pre></details>`;
    } else if (tab === 'tools') {
      body = `<div class="card" style="padding:0"><table><thead><tr><th>Time</th><th>Tool</th><th>Arguments</th><th>Result</th><th>Next step</th><th>Instruction to Asha</th></tr></thead><tbody>${s.tools.map(t => `<tr><td class="mono">${fTs(t.t)}</td><td><b>${esc(t.name)}</b></td><td class="mono" style="max-width:260px">${esc(JSON.stringify(t.args))}</td><td>${t.ok ? '<span class="pill good">ok</span>' : '<span class="pill crit">refused</span><br><small>' + esc(t.error) + '</small>'}</td><td>${esc(t.step)}</td><td style="max-width:360px"><small>${esc(t.instruct)}</small></td></tr>`).join('') || '<tr><td colspan="6"><div class="empty">No tool calls.</div></td></tr>'}</tbody></table></div>`;
    } else if (tab === 'issues') {
      body = `<div class="card">${s.issues.length ? `<table><thead><tr><th>Issue</th><th>Detail</th><th>How it is detected</th></tr></thead><tbody>${s.issues.map(i => `<tr><td>${esc(i.kind)}</td><td>${esc(i.detail)}</td><td>${i.heuristic ? 'Heuristic: check the transcript' : 'Exact, from events'}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No issues detected.</div>'}
        <dl class="kv" style="margin-top:12px"><dt>Interruptions</dt><dd>${s.interruptions}</dd><dt>Cancelled replies</dt><dd>${s.cancelled}</dd><dt>Client errors</dt><dd>${s.errors.map(e => esc(e.msg)).join('<br>') || 'none'}</dd><dt>Latency (ms)</dt><dd>${s.latency.join(', ') || 'not measured'}</dd></dl></div>`;
    } else if (tab === 'config') {
      body = `<div class="card"><dl class="kv">${Object.entries(s.config || {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd class="mono">${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</dd>`).join('')}<dt>Token usage</dt><dd class="mono">${esc(JSON.stringify(s.usage))}</dd><dt>Estimated cost</dt><dd>${s.cost == null ? 'Set pricing in API Usage' : usd(s.cost)}</dd></dl></div>`;
    } else if (tab === 'rate') {
      const r = s.ratings || {}, K = [['accent', 'Accent accuracy'], ['pronunciation', 'Pronunciation'], ['empathy', 'Empathy'], ['naturalness', 'Naturalness'], ['quality', 'Conversational quality']];
      body = `<div class="card"><div class="note info">Human evaluation, entered by a listener. Kept apart from automated metrics. ${s.kind === 'sim' ? 'This is a text simulation: there was no audio, so rate only the wording.' : ''}</div>
        <div class="stack">${K.map(([k, l]) => `<div class="row between" style="max-width:460px"><span>${l}</span><span class="stars" data-k="${k}">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" class="${r[k] >= n ? 'on' : ''}" aria-label="${l} ${n} of 5">${n}</button>`).join('')}</span></div>`).join('')}
        <label class="f">Notes<textarea id="rnotes" rows="3">${esc(r.notes || '')}</textarea></label><div><button class="btn primary" id="rsave">Save rating</button> ${r.t ? '<span class="muted">Saved ' + fT(r.t) + '</span>' : ''}</div></div></div>`;
    }
    D.innerHTML = `<div class="drawer-head"><div><h2>${kindPill(s.kind)} ${esc(s.id)}</h2><div class="muted">${fT(s.started)} · ${dur(s.duration)} · ${esc(LANG[s.language] || s.language)} · ${statusPill(s)} ${s.claim_id ? '· ' + esc(s.claim_id) : ''}</div></div>
      <div class="row"><a class="btn" href="/admin/api/session/${esc(s.id)}/export" download>Export JSON</a><button class="btn danger" id="sdel">Delete</button><button class="btn" id="dclose">Close</button></div></div>
      <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>${body}`;
    $$('.tabs button', D).forEach(b => b.onclick = () => openSession(id, b.dataset.tab));
    $('#dclose').onclick = closeDrawer;
    $('#sdel').onclick = async () => { if (!confirm('Delete this session and its transcript? This cannot be undone.')) return; await API('session/' + id + '/delete', {}).catch(fail); closeDrawer(); render(); };
    if (tab === 'rate') {
      const vals = { ...r };
      $$('.stars', D).forEach(st => st.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (!b) return; vals[st.dataset.k] = +b.dataset.n; $$('button', st).forEach(x => x.classList.toggle('on', +x.dataset.n <= +b.dataset.n)); }));
      $('#rsave').onclick = async () => { await API('session/' + id + '/rate', { ...vals, notes: $('#rnotes').value }).then(() => toast('Rating saved')).catch(fail); };
    }
  }
  const closeDrawer = () => { $('#drawer').hidden = true; openId = null; };
  $('#drawer').addEventListener('click', (e) => { if (e.target.id === 'drawer') closeDrawer(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#drawer').hidden) closeDrawer(); });
  view.addEventListener('click', (e) => { const o = e.target.closest('[data-open]'); if (o) openSession(o.dataset.open); });

  // ================================================================ Voice playground (real OpenAI voice sessions with a draft configuration)
  let pg = null, pgState = null, pgSession = null;
  async function rtc(sess, mic, onEvent) {
    const pc = new RTCPeerConnection(), audio = new Audio(); audio.autoplay = true;
    pc.ontrack = (e) => { audio.srcObject = e.streams[0]; };
    let stream = null;
    if (mic) { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); stream.getTracks().forEach(t => pc.addTrack(t, stream)); }
    else pc.addTransceiver('audio', { direction: 'recvonly' });
    const dc = pc.createDataChannel('oai-events'); dc.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch {} };
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    const r = await fetch('https://api.openai.com/v1/realtime/calls', { method: 'POST', body: offer.sdp, headers: { Authorization: 'Bearer ' + sess.client_secret, 'Content-Type': 'application/sdp' } });
    if (!r.ok) throw new Error('OpenAI connection failed (' + r.status + ')');
    await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
    await new Promise((res, rej) => { if (dc.readyState === 'open') res(); dc.onopen = res; setTimeout(() => rej(new Error('Data channel did not open')), 10000); });
    return { send: (o) => dc.send(JSON.stringify(o)), close() { try { dc.close(); } catch {} try { pc.close(); } catch {} if (stream) stream.getTracks().forEach(t => t.stop()); audio.srcObject = null; } };
  }
  const pgLog = (t, cls = 'sys') => { const el = $('#pglog'); if (!el) return; el.insertAdjacentHTML('afterbegin', `<div class="e ${cls}"><time>${fTs(Date.now())}</time><span class="k">${cls === 'asha' ? 'Asha' : cls === 'customer' ? 'You' : cls === 'err' ? 'error' : 'info'}</span><span class="x">${esc(t)}</span></div>`); };
  const pgEvents = (sid, events) => API('playground/events', { session_id: sid, events }).catch(() => {});
  R.playground = async () => {
    const [v, p, j] = await Promise.all([API('voice'), API('prompts'), API('journey')]);
    const lines = Object.entries(j.lines);
    view.innerHTML = `<div class="note info">Uses the real OpenAI voice with the configuration you pick, from this browser. The customer app is not affected. Each play or test call uses the OpenAI API.</div>
      <div class="grid g2">
        <div class="card"><h2>Setup</h2><div class="grid g2">
          <label class="f">Voice configuration<select id="pgv">${v.versions.map(x => `<option value="${x.id}">${esc(x.label)} (${x.status})</option>`).join('')}</select></label>
          <label class="f">Prompt version<select id="pgp">${p.versions.map(x => `<option value="${x.id}">${esc(x.label)} (${x.status})</option>`).join('')}</select></label>
          <label class="f">Voice (A)<select id="pgvo"><option value="">From the configuration</option>${v.voices.map(x => `<option>${x}</option>`).join('')}</select></label>
          <label class="f">Speed<input id="pgs" type="number" step="0.05" min="0.25" max="1.5" placeholder="From the configuration"></label>
          <label class="f">Language<select id="pgl">${Object.entries(v.langs).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select></label>
          <label class="f">Voice (B), to compare<select id="pgvb">${v.voices.map(x => `<option ${x === 'cedar' ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div></div>
        <div class="card"><h2>Say a line</h2>
          <label class="f">Script line<select id="pgline"><option value="">Pick a line from the script…</option>${lines.map(([k, t]) => `<option value="${esc(t)}">${k}: ${esc(t.slice(0, 70))}</option>`).join('')}</select></label>
          <label class="f" style="margin-top:8px">Text to say<textarea id="pgtext" rows="3">Hello, this is Asha, Acko's AI claim assistant. I'm here to help you with your claim, so you don't have to worry about anything right now. Can you tell me, what happened?</textarea></label>
          <div class="row" style="margin-top:8px"><button class="btn primary" id="pgsay">Play with voice A</button><button class="btn" id="pgab">Compare A then B</button></div></div>
        <div class="card span2"><header><h2>Test call with Asha</h2><div class="row"><span id="pgstep" class="pill">not started</span><button class="btn primary" id="pgcall">Start test call</button><button class="btn" id="pgend" disabled>End call</button></div></header>
          <p class="muted">A full conversation with the selected prompt, voice and tools, through the real claim engine. It shows up in Session History as a playground session.</p>
          <div class="tl" id="pglog"></div></div></div>`;
    $('#pgline').onchange = (e) => { if (e.target.value) $('#pgtext').value = e.target.value; };
    const cfg = (voice) => ({ voiceId: $('#pgv').value, promptId: $('#pgp').value, voice: voice || $('#pgvo').value || undefined, speed: $('#pgs').value || undefined, lang: $('#pgl').value });
    async function sayOnce(voice, label) {
      const sess = await API('playground/session', { ...cfg(voice), mode: 'line' }); const t0 = performance.now(); let first = 0;
      pgLog(`${label}: ${sess.voice}${sess.speed ? ' at ' + sess.speed + '×' : ''}, ${sess.model}`);
      await new Promise(async (done) => {
        let conn = null; const end = () => { setTimeout(() => { conn && conn.close(); done(); }, 400); };
        conn = await rtc(sess, false, (ev) => {
          if (ev.type === 'output_audio_buffer.started' && !first) { first = Math.round(performance.now() - t0); pgLog(`${label}: first audio after ${first} ms`); pgEvents(sess.session_id, [{ type: 'latency', data: `request -> audio: ${first} ms` }]); }
          if (ev.type === 'response.done' && ev.response && ev.response.usage) pgEvents(sess.session_id, [{ type: 'usage', data: ev.response.usage }]);
          if (ev.type === 'response.output_audio_transcript.done') { pgLog(ev.transcript, 'asha'); pgEvents(sess.session_id, [{ type: 'asha', data: ev.transcript }]); }
          if (ev.type === 'output_audio_buffer.stopped') { pgEvents(sess.session_id, [{ type: 'end', data: 'played' }]); end(); }
          if (ev.type === 'error') { pgLog(ev.error && ev.error.message, 'err'); end(); }
        });
        conn.send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'SAY: ' + $('#pgtext').value }] } });
        conn.send({ type: 'response.create' });
        setTimeout(end, 45000);
      });
    }
    $('#pgsay').onclick = async () => { try { await sayOnce(null, 'A'); } catch (e) { pgLog(e.message, 'err'); } };
    $('#pgab').onclick = async () => { try { await sayOnce(null, 'A'); await sayOnce($('#pgvb').value, 'B'); } catch (e) { pgLog(e.message, 'err'); } };
    $('#pgcall').onclick = async () => {
      try {
        pgSession = await API('playground/session', { ...cfg(), mode: 'talk' }); pgState = null;
        pgLog(`Test call ${pgSession.session_id}: ${pgSession.voice}, ${pgSession.model}. Speak when Asha finishes her opening.`);
        pg = await rtc(pgSession, true, async (ev) => {
          const sid = pgSession.session_id;
          if (ev.type === 'conversation.item.input_audio_transcription.completed' && ev.transcript) { pgLog(ev.transcript, 'customer'); pgEvents(sid, [{ type: 'customer', data: ev.transcript }]); }
          if (ev.type === 'response.output_audio_transcript.done') { pgLog(ev.transcript, 'asha'); pgEvents(sid, [{ type: 'asha', data: ev.transcript }]); }
          if (ev.type === 'input_audio_buffer.speech_started') pgEvents(sid, [{ type: 'phase', data: 'customer speaking' }]);
          if (ev.type === 'response.done') {
            if (ev.response && ev.response.usage) pgEvents(sid, [{ type: 'usage', data: ev.response.usage }]);
            const calls = ((ev.response && ev.response.output) || []).filter(o => o.type === 'function_call');
            for (const c of calls) {
              const r = await API('playground/tool', { session_id: sid, name: c.name, args: JSON.parse(c.arguments || '{}'), state: pgState });
              pgState = r.state; $('#pgstep').textContent = 'step: ' + r.next.step; pgLog(`${c.name} → ${r.ok ? 'ok' : 'refused: ' + r.error} · next ${r.next.step}`);
              pg.send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: c.call_id, output: JSON.stringify({ ok: r.ok, error: r.error, next: { step: r.next.step, instruct: r.next.instruct } }) } });
            }
            if (calls.length) pg.send({ type: 'response.create' });
          }
          if (ev.type === 'error') pgLog(ev.error && ev.error.message, 'err');
        });
        pg.send({ type: 'response.create', response: { instructions: 'Say exactly this line, warmly, and nothing else: "' + pgSession.opening.replace(/"/g, "'") + '"' } });
        $('#pgcall').disabled = true; $('#pgend').disabled = false;
      } catch (e) { pgLog(e.message, 'err'); }
    };
    $('#pgend').onclick = () => { if (pg) { pg.close(); pgEvents(pgSession.session_id, [{ type: 'end', data: 'ended in playground' }]); } pg = null; $('#pgcall').disabled = false; $('#pgend').disabled = true; pgLog('Call ended.'); };
  };

  // ================================================================ Voice configuration
  let vEdit = null;
  R.voice = async () => {
    const v = await API('voice'), pub = v.versions.find(x => x.status === 'published');
    const row = (x) => `<tr><td><b>${esc(x.label)}</b><br><small class="muted">${esc(x.note || '')}</small></td><td>${x.status === 'published' ? '<span class="pill good"><i></i>Published</span>' : x.status === 'draft' ? '<span class="pill warn">Draft</span>' : '<span class="pill">Archived</span>'}</td><td>${fT(x.created)}</td><td>${esc(x.config.voice)}</td><td>${x.config.speed || 'default'}</td><td>${esc(x.config.turn.mode === 'server' ? `server VAD ${x.config.turn.threshold}, ${x.config.turn.silence_ms} ms` : 'semantic, ' + x.config.turn.eagerness)}</td><td>${esc(x.config.model)}</td>
      <td class="row">${x.status === 'draft' ? `<button class="btn sm" data-ve="${x.id}">Edit</button>` : ''}<button class="btn sm" data-vc="${x.id}">New draft from this</button>${x.status !== 'published' ? `<button class="btn sm primary" data-vp="${x.id}">${x.status === 'archived' ? 'Roll back to this' : 'Publish'}</button>` : ''}<a class="btn sm" href="#voice/playground" data-vt="${x.id}">Test</a></td></tr>`;
    view.innerHTML = `<div class="note info">Published settings apply to the next new call; calls in progress keep theirs. Nothing here changes the app's screens. The built-in version is always there to roll back to.</div>
      <div class="card" style="padding:0;margin-bottom:14px"><table><thead><tr><th>Version</th><th>Status</th><th>Created</th><th>Voice</th><th>Speed</th><th>Turn detection</th><th>Model</th><th></th></tr></thead><tbody>${v.versions.map(row).join('')}</tbody></table></div>
      <div id="vedit"></div>
      <div class="card"><h2>Compare two versions</h2><div class="row"><select id="vc1">${v.versions.map(x => `<option value="${x.id}">${esc(x.label)}</option>`).join('')}</select><select id="vc2">${v.versions.map((x, i) => `<option value="${x.id}" ${i === 1 ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div><div id="vcmp" style="margin-top:10px"></div></div>`;
    const cmp = () => { const a = v.versions.find(x => x.id === $('#vc1').value).config, b = v.versions.find(x => x.id === $('#vc2').value).config; const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
      $('#vcmp').innerHTML = `<table><thead><tr><th>Setting</th><th>First</th><th>Second</th></tr></thead><tbody>${keys.map(k => { const x = JSON.stringify(a[k]), y = JSON.stringify(b[k]); return `<tr${x !== y ? ' style="background:#fffdf0"' : ''}><td>${esc(k)}</td><td class="mono">${esc(x)}</td><td class="mono">${esc(y)}</td></tr>`; }).join('')}</tbody></table>`; };
    $('#vc1').onchange = cmp; $('#vc2').onchange = cmp; cmp();
    const edit = (ver, asNew) => {
      const c = JSON.parse(JSON.stringify(ver.config)); vEdit = asNew ? null : ver.id;
      $('#vedit').innerHTML = `<div class="card" style="margin-bottom:14px"><header><h2>${asNew ? 'New draft from “' + esc(ver.label) + '”' : 'Edit “' + esc(ver.label) + '”'}</h2><div class="row"><button class="btn" id="vcancel">Cancel</button><button class="btn primary" id="vsave">Save draft</button></div></header>
        <div class="grid g4">
          <label class="f">Draft name<input id="vl" value="${esc(asNew ? '' : ver.label)}" placeholder="e.g. Cedar, slower"></label>
          <label class="f">Model<input id="vm" value="${esc(c.model)}"></label>
          <label class="f">Voice<select id="vv">${v.voices.map(x => `<option ${x === c.voice ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label class="f">Speaking speed (0.25–1.5, empty = model default)<input id="vs" type="number" step="0.05" value="${c.speed || ''}"></label>
          <label class="f">Turn detection<select id="vt"><option value="semantic">Semantic VAD</option><option value="server">Server VAD</option></select></label>
          <label class="f">Semantic eagerness<select id="ve">${['low', 'medium', 'high', 'auto'].map(x => `<option ${c.turn.eagerness === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label class="f">Server VAD threshold<input id="vth" type="number" step="0.05" value="${c.turn.threshold || 0.8}"></label>
          <label class="f">Server VAD silence (ms)<input id="vsi" type="number" step="50" value="${c.turn.silence_ms || 750}"></label>
          <label class="f">Noise reduction<select id="vn">${['near_field', 'far_field', 'off'].map(x => `<option ${c.noise === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label class="f">Reasoning effort (if the model supports it)<select id="vr">${['', 'minimal', 'low', 'medium', 'high'].map(x => `<option value="${x}" ${c.reasoning === x ? 'selected' : ''}>${x || 'model default'}</option>`).join('')}</select></label>
          <label class="f">Max call length (s)<input id="vmax" type="number" value="${c.max_seconds}"></label>
          <label class="f">Silence check-ins (s): gentle, are you there, save draft<input id="vsl" value="${c.silence_ladder.join(', ')}"></label>
          <label class="f">Language switch: min words in a line<input id="vmw" type="number" value="${c.lang_rules.min_words}"></label>
          <label class="f">Lines of English needed to switch back<input id="vbe" type="number" value="${c.lang_rules.back_to_en}"></label>
          <label class="f span2">Tone, personality and expressiveness (added to the prompt's Personality section)<textarea id="vpn" rows="2">${esc(c.persona_note || '')}</textarea></label></div>
        <h2 style="margin-top:14px;font-size:13px">Accent and language instructions</h2><p class="muted">Leave a box empty to keep the built-in text (shown greyed). Accent replaces the Accent section; the language note is added to the Language section.</p>
        <div class="grid g2">${Object.entries(v.langs).map(([k, n]) => `<div class="sec"><header><b>${esc(n)}</b><code>${k}</code></header><label class="f">Accent<textarea data-acc="${k}" rows="3" placeholder="${esc(v.accents[k] || '')}">${esc((c.accent || {})[k] || '')}</textarea></label><label class="f">Extra language note (code-mixing, phrasing)<textarea data-lx="${k}" rows="2">${esc((c.lang_extra || {})[k] || '')}</textarea></label></div>`).join('')}</div></div>`;
      $('#vt').value = c.turn.mode === 'server' ? 'server' : 'semantic';
      $('#vcancel').onclick = () => { $('#vedit').innerHTML = ''; };
      $('#vsave').onclick = async () => {
        const conf = { model: $('#vm').value, voice: $('#vv').value, speed: $('#vs').value ? +$('#vs').value : null, turn: $('#vt').value === 'server' ? { mode: 'server', threshold: +$('#vth').value, silence_ms: +$('#vsi').value } : { mode: 'semantic', eagerness: $('#ve').value },
          noise: $('#vn').value, reasoning: $('#vr').value, max_seconds: +$('#vmax').value, silence_ladder: $('#vsl').value.split(',').map(x => +x.trim()), lang_rules: { min_words: +$('#vmw').value, back_to_en: +$('#vbe').value }, persona_note: $('#vpn').value,
          accent: Object.fromEntries($$('[data-acc]').map(t => [t.dataset.acc, t.value])), lang_extra: Object.fromEntries($$('[data-lx]').map(t => [t.dataset.lx, t.value])) };
        await API('voice/save', { id: vEdit, label: $('#vl').value, config: conf }).then(() => { toast('Draft saved. Test it in Voice Playground, then publish.'); render(); }).catch(fail);
      };
      $('#vedit').scrollIntoView({ behavior: 'smooth' });
    };
    view.querySelectorAll('[data-ve]').forEach(b => b.onclick = () => edit(v.versions.find(x => x.id === b.dataset.ve), false));
    view.querySelectorAll('[data-vc]').forEach(b => b.onclick = () => edit(v.versions.find(x => x.id === b.dataset.vc), true));
    view.querySelectorAll('[data-vp]').forEach(b => b.onclick = async () => { if (!confirm('Publish this voice configuration? New calls will use it.')) return; await API('voice/publish', { id: b.dataset.vp }).then(() => { toast('Published'); render(); }).catch(fail); });
    if (!pub) view.insertAdjacentHTML('afterbegin', '<div class="note">No published version.</div>');
  };

  // ================================================================ Prompt management
  let pSel = null, pDraft = null;
  R.prompts = async () => {
    const d = await API('prompts'), pub = d.versions.find(x => x.status === 'published');
    const cur = d.versions.find(x => x.id === pSel) || pub; pSel = cur.id;
    const pubBody = Object.fromEntries((pub.sections || []).map(s => [s.title, s.body]));
    const editing = pDraft && pDraft.id === cur.id;
    const secs = editing ? pDraft.sections : cur.sections;
    view.innerHTML = `<div class="note info">Draft → test (Voice Playground uses any version) → publish → roll back. Published prompts apply to new calls without a rebuild. Sections marked “built per call” come from the code (name, language, accent) and are changed in Voice Configuration.</div>
      <div class="grid" style="grid-template-columns:300px 1fr">
        <div class="card" style="padding:0"><table><tbody>${d.versions.map(x => `<tr class="click" data-pv="${x.id}" style="${x.id === cur.id ? 'background:#f1eefb' : ''}"><td><b>${esc(x.label)}</b><br><small class="muted">${fT(x.created)}${x.note ? ' · ' + esc(x.note) : ''}</small></td><td>${x.status === 'published' ? '<span class="pill good">Published</span>' : x.status === 'draft' ? '<span class="pill warn">Draft</span>' : '<span class="pill">Archived</span>'}</td></tr>`).join('')}</tbody></table></div>
        <div class="stack"><div class="row between"><div><b>${esc(cur.label)}</b> <span class="muted">${esc(cur.status)}</span></div><div class="row">
          <select id="plang">${['en', 'hi', 'te', 'ta', 'kn', 'ml', 'mr', 'bn'].map(k => `<option value="${k}">${LANG[k]}</option>`).join('')}</select><button class="btn" id="pprev">Preview full prompt</button>
          ${editing ? '<button class="btn" id="pcancel">Cancel</button><button class="btn primary" id="psave">Save draft</button>' : `<button class="btn" id="pnew">New draft from this</button>${cur.status === 'draft' ? '<button class="btn" id="pedit">Edit</button>' : ''}${cur.status !== 'published' ? `<button class="btn primary" id="ppub">${cur.status === 'archived' || cur.builtin ? 'Roll back to this' : 'Publish'}</button>` : ''}`}</div></div>
          ${editing ? '<label class="f">Draft name<input id="pname" value="' + esc(pDraft.label || '') + '"></label>' : ''}
          <div id="pprevbox"></div>
          ${d.groups.map(g => { const list = secs.filter(s => (s.group || 'Conversational rules') === g); if (!list.length) return ''; return `<h2 style="font-size:13px;margin:10px 0 0">${esc(g)}</h2>` + list.map(s => { const dyn = d.dynamic.includes(s.title), changed = !dyn && pubBody[s.title] !== undefined && pubBody[s.title] !== s.body, isNew = pubBody[s.title] === undefined;
            return `<div class="sec ${dyn ? 'dyn' : ''} ${changed || isNew ? 'changed' : ''}"><header><b>${esc(s.title)}</b><span>${dyn ? '<span class="pill">built per call</span>' : ''}${changed ? '<span class="pill warn">differs from published</span>' : ''}${isNew && !dyn ? '<span class="pill warn">not in published</span>' : ''}</span></header>${editing && !dyn ? `<textarea data-st="${esc(s.title)}" rows="${Math.min(14, Math.max(3, Math.ceil(s.body.length / 120)))}">${esc(s.body)}</textarea>` : `<div style="white-space:pre-wrap;font-size:12.5px">${esc(s.body)}</div>`}</div>`; }).join(''); }).join('')}
        </div></div>`;
    $$('[data-pv]').forEach(r => r.onclick = () => { pSel = r.dataset.pv; pDraft = null; render(); });
    $('#pprev').onclick = async () => { const t = await API('prompts/preview?id=' + cur.id + '&lang=' + $('#plang').value); $('#pprevbox').innerHTML = `<div class="card"><header><h2>Full prompt as sent (${LANG[$('#plang').value]}, ${t.text.length} characters)</h2><button class="btn sm" id="pclose">Hide</button></header><pre class="code">${esc(t.text)}</pre></div>`; $('#pclose').onclick = () => { $('#pprevbox').innerHTML = ''; }; };
    if (editing) {
      $('#pcancel').onclick = () => { pDraft = null; render(); };
      $('#psave').onclick = async () => { const sections = secs.map(s => ({ title: s.title, body: (($(`[data-st="${CSS.escape(s.title)}"]`) || {}).value ?? s.body) })); await API('prompts/save', { id: cur.status === 'draft' ? cur.id : null, label: $('#pname').value, sections, from: pDraft.from }).then((v) => { pDraft = null; pSel = v.id; toast('Draft saved'); render(); }).catch(fail); };
    } else {
      $('#pnew').onclick = async () => { const v = await API('prompts/save', { label: 'Draft from ' + cur.label, sections: cur.sections, from: cur.id }).catch(fail); if (v) { pSel = v.id; pDraft = { id: v.id, label: v.label, sections: v.sections, from: cur.id }; render(); } };
      if ($('#pedit')) $('#pedit').onclick = () => { pDraft = { id: cur.id, label: cur.label, sections: cur.sections }; render(); };
      if ($('#ppub')) $('#ppub').onclick = async () => { if (!confirm(`Publish “${cur.label}”? New calls will use it.`)) return; await API('prompts/publish', { id: cur.id }).then(() => { toast('Published'); render(); }).catch(fail); };
    }
  };

  // ================================================================ Journey builder (read-only diagram of the live engine)
  const COLS = [['story'], ['vehicle'], ['describe'], ['follow_up'], ['video_offer'], ['video'], ['assess_damage'], ['offer_quick'], ['location'], ['garage_list'], ['pickup_offer'], ['pickup_slot'], ['docs', 'draft'], ['review'], ['closing']];
  let jSel = 'story';
  R.journey = async () => {
    const j = await API('journey' + qs()), byId = Object.fromEntries(j.nodes.map(n => [n.id, n]));
    const NW = 176, NH = 74, CX = 214, RY = 104, pos = {};
    COLS.forEach((c, ci) => c.forEach((id, ri) => { pos[id] = { x: 14 + ci * CX, y: 30 + ri * RY }; }));
    const W = 14 + COLS.length * CX, H = 30 + 3 * RY;
    const arrows = j.nodes.flatMap(n => n.next.filter(t => pos[t]).map(t => { const a = pos[n.id], b = pos[t]; const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2; const back = x2 <= x1; const d = back ? `M${a.x + NW / 2},${a.y + NH} C${a.x + NW / 2},${H - 4} ${b.x + NW / 2},${H - 4} ${b.x + NW / 2},${b.y + NH}` : `M${x1},${y1} C${x1 + 30},${y1} ${x2 - 30},${y2} ${x2},${y2}`;
      return `<path d="${d}" fill="none" stroke="${jSel === n.id || jSel === t ? '#5536c8' : '#c9c3e8'}" stroke-width="${jSel === n.id || jSel === t ? 2 : 1.5}" marker-end="url(#ah)"/>`; })).join('');
    const sel = byId[jSel] || j.nodes[0], st = j.stats[sel.id] || {};
    view.innerHTML = `<div class="note info">This diagram is drawn from the live claim engine (backend/flow.js) and script lines. Counts come from sessions in the selected range. Editing the journey is not enabled: the engine is the source of truth and its rules change only through a reviewed code change, so nothing here can modify the journey or questions by accident.</div>
      <div class="jwrap" style="height:${H + 20}px"><div style="position:relative;width:${W}px;height:${H}px">
        <svg width="${W}" height="${H}" style="position:absolute;inset:0"><defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#9b8fd6"/></marker></defs>${arrows}</svg>
        ${COLS.map((c, ci) => `<div class="jcol" style="left:${14 + ci * CX}px">${esc((byId[c[0]] || {}).stage || '').replace(/^\d+(-\d+)? /, '')}</div>`).join('')}
        ${j.nodes.filter(n => pos[n.id]).map(n => { const s = j.stats[n.id] || {}; return `<div class="jnode ${n.kind} ${n.id === jSel ? 'on' : ''}" data-j="${n.id}" style="left:${pos[n.id].x}px;top:${pos[n.id].y}px;height:${NH}px" data-tip="${esc(n.label)}: reached ${s.reached || 0}, dropped ${s.dropped || 0}"><b>${esc(n.label)}</b><small>${esc(n.id)} · ${n.kind}</small><div class="jm"><span>▶ ${s.reached || 0}</span>${s.dropped ? `<span class="drop">✕ ${s.dropped} dropped</span>` : ''}${s.refusals ? `<span class="drop">⚠ ${s.refusals}</span>` : ''}${s.avg_s != null ? `<span>⏱ ${s.avg_s}s</span>` : ''}</div></div>`; }).join('')}
      </div></div>
      <div class="legend"><span>Solid border: mandatory step</span><span>Dashed: conditional branch</span><span>▶ sessions that reached it · ✕ ended there without a claim · ⚠ refused tool calls · ⏱ average time in step</span></div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h2>${esc(sel.label)} <span class="pill">${esc(sel.kind)}</span></h2><dl class="kv"><dt>Engine step</dt><dd class="mono">${esc(sel.id)}</dd><dt>Script stage</dt><dd>${esc(sel.stage)}</dd><dt>Needed to finish</dt><dd>${sel.needs.map(esc).join(', ') || '–'}</dd><dt>Goes to</dt><dd>${sel.next.map(t => `<a href="#journey" data-j="${t}">${esc(t)}</a>`).join(', ') || 'end'}</dd><dt>Reached</dt><dd>${st.reached || 0} sessions</dd><dt>Dropped here</dt><dd>${st.dropped || 0}</dd><dt>Refused tool calls</dt><dd>${st.refusals || 0}</dd><dt>Average time</dt><dd>${st.avg_s != null ? st.avg_s + ' s' : '–'}</dd></dl></div>
        <div class="card"><h2>Fixed lines in this step</h2>${sel.lines.length ? sel.lines.map(l => `<div style="margin-bottom:8px"><code>${l.id}</code> ${esc(l.text)}</div>`).join('') : '<span class="muted">Spoken in Asha\'s own words, following the rules (question bank).</span>'}
          ${sel.id === 'describe' || sel.id === 'follow_up' ? '<p class="muted">Asked only when the story did not already say it. Where it happened is never asked.</p>' : ''}</div></div>`;
    $$('[data-j]').forEach(n => n.onclick = (e) => { e.preventDefault(); jSel = n.dataset.j; render(true); });
  };

  // ================================================================ Customers & policies
  R.customers = async () => {
    const list = await API('personas');
    view.innerHTML = `<div class="note info">Synthetic test customers only. The selected customer's car and saved address are used by new calls (summary, car card, survey address). If they have add-ons or exclusions, Asha gets them as policy context, with the rule to never say a claim is covered.</div>
      <div class="card" style="padding:0;margin-bottom:14px"><table><thead><tr><th>Customer</th><th>Car</th><th>Policy</th><th>Add-ons</th><th>Exclusions</th><th>Saved address</th><th></th></tr></thead><tbody>
      ${list.map(p => `<tr><td><b>${esc(p.name)}</b> ${p.active ? '<span class="pill good"><i></i>Used for new sessions</span>' : ''}<br><small class="muted">${esc(p.notes || '')}</small></td><td>${esc(p.vehicle.model)} ${esc(p.vehicle.variant)}<br><span class="mono">${esc(p.vehicle.reg)}</span> · ${esc(p.vehicle.year)} · ${esc(p.vehicle.fuel)}</td><td>${esc(p.vehicle.policy)}<br><small>NCB ${esc(p.vehicle.ncb)}</small></td><td>${(p.addons || []).map(esc).join(', ') || '–'}</td><td>${(p.exclusions || []).map(esc).join(', ') || '–'}</td><td><small>${esc(p.address)}</small></td>
        <td class="row">${p.active ? '' : `<button class="btn sm primary" data-pa="${p.id}">Use for new sessions</button>`}<button class="btn sm" data-pe="${p.id}">Edit</button>${p.id !== 'c_default' ? `<button class="btn sm danger" data-pd="${p.id}">Delete</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <button class="btn primary" id="pnew">Add a test customer</button><div id="pform" style="margin-top:14px"></div>`;
    const form = (p) => {
      const v = p ? p.vehicle : list[0].vehicle;
      $('#pform').innerHTML = `<div class="card"><h2>${p ? 'Edit ' + esc(p.name) : 'New test customer'}</h2><div class="grid g4">
        <label class="f">Name<input id="cn" value="${esc(p ? p.name : '')}"></label><label class="f">City<input id="cc" value="${esc(p ? p.city : 'Mumbai')}"></label><label class="f span2">Saved address (survey visits)<input id="ca" value="${esc(p ? p.address : '')}" placeholder="Home: …"></label>
        ${['model', 'variant', 'reg', 'year', 'fuel', 'policy', 'ncb'].map(k => `<label class="f">${{ model: 'Car model', variant: 'Variant', reg: 'Registration', year: 'Year', fuel: 'Fuel', policy: 'Policy type', ncb: 'No-claim bonus' }[k]}<input data-v="${k}" value="${esc(p ? v[k] : '')}" placeholder="${esc(v[k])}"></label>`).join('')}
        <label class="f span2">Add-ons (comma separated)<input id="cad" value="${esc(p ? (p.addons || []).join(', ') : '')}" placeholder="Zero depreciation, Roadside assistance"></label><label class="f span2">Exclusions (comma separated)<input id="cex" value="${esc(p ? (p.exclusions || []).join(', ') : '')}"></label>
        <label class="f span2">Notes<input id="cno" value="${esc(p ? p.notes : '')}"></label></div><div class="row end" style="margin-top:10px"><button class="btn" id="ccancel">Cancel</button><button class="btn primary" id="csave">Save</button></div></div>`;
      $('#ccancel').onclick = () => { $('#pform').innerHTML = ''; };
      $('#csave').onclick = async () => { const sp = (x) => x.split(',').map(s => s.trim()).filter(Boolean); await API('personas/save', { id: p && p.id, name: $('#cn').value, city: $('#cc').value, address: $('#ca').value, vehicle: Object.fromEntries($$('[data-v]').map(i => [i.dataset.v, i.value])), addons: sp($('#cad').value), exclusions: sp($('#cex').value), notes: $('#cno').value }).then(() => { toast('Saved'); render(); }).catch(fail); };
    };
    $('#pnew').onclick = () => form(null);
    $$('[data-pe]').forEach(b => b.onclick = () => form(list.find(x => x.id === b.dataset.pe)));
    $$('[data-pa]').forEach(b => b.onclick = async () => { await API('personas/activate', { id: b.dataset.pa }).then(() => { toast('New sessions will use this customer'); render(); }).catch(fail); });
    $$('[data-pd]').forEach(b => b.onclick = async () => { if (!confirm('Delete this test customer?')) return; await API('personas/delete', { id: b.dataset.pd }).then(() => render()).catch(fail); });
  };

  // ================================================================ Knowledge base
  R.kb = async () => {
    const d = await API('kb');
    view.innerHTML = `<div class="grid g2"><div class="stack"><div class="card"><header><h2>Knowledge entries</h2><button class="btn primary sm" id="knew">Add entry</button></header>
      ${d.entries.length ? `<table><thead><tr><th>Entry</th><th>Category</th><th>Status</th><th>In prompt</th><th></th></tr></thead><tbody>${d.entries.map(k => `<tr><td><b>${esc(k.title)}</b><br><small class="muted">${esc(k.body.slice(0, 140))}</small></td><td>${esc(k.category)}</td><td>${k.status === 'published' ? '<span class="pill good">Approved</span>' : '<span class="pill warn">Draft</span>'}</td><td>${k.inPrompt ? 'Yes' : 'No'}</td><td class="row"><button class="btn sm" data-ke="${k.id}">Edit</button><button class="btn sm danger" data-kd="${k.id}">Delete</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No entries yet. Only approved entries marked “use in prompt” reach Asha, under a rule that a claims expert confirms anything uncertain.</div>'}</div><div id="kform"></div></div>
      <div class="card"><h2>Approved business rules (from the claim script)</h2><p class="muted">Enforced by the claim engine and the prompt. Read-only here.</p>${d.rules.map(r => `<div class="sec" style="margin-bottom:8px"><b>${esc(r.title)}</b><div style="font-size:12.5px">${esc(r.body)}</div></div>`).join('')}</div></div>`;
    const form = (k) => { $('#kform').innerHTML = `<div class="card"><h2>${k ? 'Edit entry' : 'New entry'}</h2><div class="stack"><label class="f">Title<input id="kt" value="${esc(k ? k.title : '')}"></label><label class="f">Category<select id="kc">${['Policy', 'Add-ons', 'Claims process', 'Garages', 'Documents', 'Other'].map(c => `<option ${k && k.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="f">Text<textarea id="kb" rows="5">${esc(k ? k.body : '')}</textarea></label>
      <label class="row"><input type="checkbox" id="kp" ${k && k.status === 'published' ? 'checked' : ''}> Approved</label><label class="row"><input type="checkbox" id="ki" ${k && k.inPrompt ? 'checked' : ''}> Use in Asha's prompt (only if approved)</label><div class="row end"><button class="btn" id="kx">Cancel</button><button class="btn primary" id="ks">Save</button></div></div></div>`;
      $('#kx').onclick = () => { $('#kform').innerHTML = ''; };
      $('#ks').onclick = async () => { await API('kb/save', { id: k && k.id, title: $('#kt').value, category: $('#kc').value, body: $('#kb').value, status: $('#kp').checked ? 'published' : 'draft', inPrompt: $('#ki').checked }).then(() => { toast('Saved'); render(); }).catch(fail); }; };
    $('#knew').onclick = () => form(null);
    $$('[data-ke]').forEach(b => b.onclick = () => form(d.entries.find(x => x.id === b.dataset.ke)));
    $$('[data-kd]').forEach(b => b.onclick = async () => { if (!confirm('Delete this entry?')) return; await API('kb/delete', { id: b.dataset.kd }).then(() => render()).catch(fail); });
  };

  // ================================================================ Video surveys
  R.surveys = async () => {
    const [list, sl] = await Promise.all([API('surveys' + qs()), API('slots')]);
    const zonesAll = ['front', 'front-left', 'left', 'rear-left', 'rear', 'rear-right', 'right', 'front-right'];
    view.innerHTML = `<div class="card" style="padding:0;margin-bottom:14px"><table><thead><tr><th>Session</th><th>Status</th><th>Video steps</th><th class="num">Skipped</th><th class="num">Failed</th><th>Assessment</th><th>Severity</th><th>Route and why</th><th class="num">Guidance cut-offs</th></tr></thead><tbody>
      ${list.map(s => `<tr class="click" data-open="${s.id}"><td>${fT(s.started)}<br>${kindPill(s.kind)}</td><td>${esc(s.status)}</td><td>${['plate', 'chassis', 'damage', 'surround'].filter(k => s.shots && s.shots[k]).length}/4<br><small class="muted">${['plate', 'chassis', 'damage', 'surround'].map(k => k + ' ' + ((s.shots && s.shots[k]) || 'pending')).map(esc).join(' · ')}</small></td><td class="num">${s.skipped}</td><td class="num">${s.failed}</td>
        <td>${s.assessment ? `${esc(s.assessment.level)} · ${esc((s.assessment.parts || []).join(', ') || 'no parts named')}<br><small class="muted">airbags ${esc(s.assessment.airbags)}, leak ${esc(s.assessment.leak)}, frame ${esc(s.assessment.frame_bent)}, loose ${esc(s.assessment.loose_part)}</small>` : '–'}</td><td>${s.severity ? `<span class="pill ${s.severity === 'major' ? 'crit' : 'good'}">${s.severity}</span>` : '–'}</td><td style="max-width:320px"><small>${s.route ? s.route.reasons.map(esc).join(' ') : '–'}</small></td><td class="num">${s.guidance_interrupts}</td></tr>`).join('') || '<tr><td colspan="9"><div class="empty">No video surveys in this range.</div></td></tr>'}</tbody></table></div>
      <div class="grid g2">
        <div class="card"><h2>Test a damage scenario (claim engine, no API cost)</h2><p class="muted">Runs the real claim engine with a video result you choose and shows the route and every instruction Asha would get.</p>
          <div class="grid g3"><label class="f">Video result<select id="es"><option value="minor">Minor (surface)</option><option value="major">Major (structural)</option><option value="unclear">Inconclusive</option></select></label>
          <label class="f">Drivable<select id="ed"><option>yes</option><option>no</option><option>unsure</option></select></label><label class="f">Parts seen<input id="ep" value="rear bumper"></label>
          <label class="f">Airbags on video<select id="eas"><option>not_visible</option><option>seen_no</option><option>seen_yes</option></select></label><label class="f">Leak on video<select id="els"><option>not_visible</option><option>seen_no</option><option>seen_yes</option></select></label>
          <label class="f">Quick settlement<select id="eq"><option value="yes">accepts</option><option value="no">declines</option></select></label><label class="f">Garage<select id="eg">${sl.garages.map(g => `<option value="${esc(g.name)}">${esc(g.name)}</option>`).join('')}</select></label>
          <label class="f">Pickup<select id="epk"><option value="pickup">free pickup</option><option value="drop">self-drop</option></select></label><label class="f">Documents<select id="edoc"><option value="now">uploaded now</option><option value="later">saved as draft</option></select></label></div>
          <div class="row" style="margin-top:10px"><button class="btn primary" id="erun">Run scenario</button></div><div id="eout" style="margin-top:10px"></div></div>
        <div class="stack">
          <div class="card"><h2>Network garages (sample data)</h2><p class="muted">Shown when the customer declines quick settlement. These are fictional sample garages, not a live nearby search.</p><dl class="kv">${sl.garages.map(g => `<dt>${esc(g.name)}</dt><dd>${esc(g.area)} · ${esc(g.tier)}</dd>`).join('')}</dl></div>
          <div class="card"><h2>Pickup slots offered</h2><dl class="kv"><dt>Days</dt><dd>${sl.pickup.map(p => esc(p.label)).join(' · ')}</dd><dt>Times</dt><dd>Morning · Afternoon · Evening</dd><dt>Self-drop</dt><dd>No slot asked</dd></dl></div></div></div>`;
    $('#erun').onclick = async () => {
      const r = await API('engine/scenario', { severity: $('#es').value, drivable: $('#ed').value, parts: $('#ep').value, airbags_seen: $('#eas').value, leak_seen: $('#els').value, accept_quick: $('#eq').value, garage: $('#eg').value, pickup: $('#epk').value, docs: $('#edoc').value }).catch(fail); if (!r) return;
      $('#eout').innerHTML = `<div class="sec"><b>Route: ${esc(r.final.settlement || '–')}</b> ${r.final.garage ? '· garage ' + esc(r.final.garage) : ''} ${r.final.pickup && r.final.pickup.mode ? '· ' + esc(r.final.pickup.mode) + ' ' + esc(r.final.pickup.day) : ''}${r.final.location ? ' · location ' + esc(r.final.location) : ''}${r.final.draft ? ' <span class="pill">saved as draft</span>' : ''} ${r.final.raised ? '<span class="pill good">claim raised</span>' : ''}<ul>${(r.route ? r.route.reasons : []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
        <div class="tl" style="margin-top:8px">${r.steps.map(s => `<div class="e tool"><time></time><span class="k">${esc(s.tool)}</span><span class="x">${s.ok ? '' : '<span class="pill crit">refused</span> '}→ <b>${esc(s.step)}</b>${s.ui ? ' · screen ' + esc(s.ui) : ''}<small>${esc(s.instruct.slice(0, 420))}</small></span></div>`).join('')}</div>`;
    };
  };

  // ================================================================ Claims
  R.claims = async () => {
    const d = await API('claims');
    view.innerHTML = `<div class="note info">Demo claims raised through the app, simulations and the playground. Status changes here show on the customer's Track screen in the app within 15 seconds. Demo only: nothing is sent to ACKO systems.</div>
      <div class="card" style="padding:0"><table><thead><tr><th>Claim</th><th>Raised</th><th>Customer and car</th><th>Incident</th><th>Evidence</th><th>Resolution</th><th>Status</th></tr></thead><tbody>
      ${d.claims.map(c => { const s = c.snapshot; return `<tr class="click" data-claim="${esc(c.claim_id)}"><td class="mono">${esc(c.claim_id)}</td><td>${fT(c.created)}</td><td>${esc(s.name || '–')}<br><small class="muted">${esc(s.vehicle ? s.vehicle.model + ' · ' + s.vehicle.reg : '')}</small></td><td>${esc(s.what)}<br><small class="muted">${esc(s.damage)} · ${esc(s.when)}</small></td><td>${s.video === 'done' ? s.zones + '/8 sides filmed' : esc(s.video)}<br><small class="muted">${esc(s.assessment || '')} ${esc((s.parts || []).join(', '))}</small></td>
        <td><span class="pill" style="border-left:3px solid ${(RES[c.resolution] || RES.standard)[1]}">${esc((RES[c.resolution] || RES.standard)[0])}</span><br><small class="muted">${c.resolution === 'survey' && s.survey ? esc(s.survey.slot) : s.garage ? esc(s.garage === 'own' ? 'Own garage' : s.garage) + (s.pickup && s.pickup.mode ? ' · ' + esc(s.pickup.mode === 'pickup' ? 'pickup ' + s.pickup.day : 'self-drop') : '') : ''}</small></td><td><span class="pill brand">${esc(c.status)}</span></td></tr>`; }).join('') || '<tr><td colspan="7"><div class="empty">No claims raised yet.</div></td></tr>'}</tbody></table></div><div id="cdet" style="margin-top:14px"></div>`;
    const show = (id) => { const c = d.claims.find(x => x.claim_id === id), steps = d.flows[c.resolution] || d.flows.standard, i = steps.indexOf(c.status);
      $('#cdet').innerHTML = `<div class="card"><header><h2>${esc(c.claim_id)} · ${esc((RES[c.resolution] || RES.standard)[0])}</h2><button class="btn sm" data-open="${esc(c.session_id)}">Open the conversation</button></header>
        <p class="muted">Set the status as the claim handler. The customer sees it on Track.</p><div class="stepper">${steps.map((s, k) => `<button data-st="${esc(s)}" class="${k < i ? 'done' : k === i ? 'cur' : ''}">${esc(s)}</button>`).join('')}</div>
        <label class="f" style="margin-top:8px">Handler note (internal)<input id="cnote" value="${esc(c.notes || '')}"></label>
        <div class="grid g2" style="margin-top:12px"><div><h2 style="font-size:12.5px">History</h2>${c.history.map(h => `<div class="mono">${fT(h.t)} · ${esc(h.status)} · ${esc(h.by)}${h.note ? ' · ' + esc(h.note) : ''}</div>`).join('')}</div><div><h2 style="font-size:12.5px">Captured details</h2><pre class="code">${esc(JSON.stringify(c.snapshot, null, 1))}</pre></div></div></div>`;
      $$('[data-st]', $('#cdet')).forEach(b => b.onclick = async () => { await API('claims/status', { id: c.claim_id, status: b.dataset.st, note: $('#cnote').value }).then(() => { toast('Status updated: ' + b.dataset.st); render(true).then(() => show(id)); }).catch(fail); }); };
    $$('[data-claim]').forEach(r => r.onclick = () => show(r.dataset.claim));
  };

  // ================================================================ AI evaluations
  const jobWatch = {};
  R.evals = async () => {
    const d = await API('evals');
    const runs = d.runs, a = runs[0], b = runs[1];
    const M = [['stage_ok', 'Reached the right stage', 'hi'], ['repeated_questions', 'Repeated questions', 'lo'], ['extraction', 'Extraction accuracy', ''], ['multi_question_turns', 'Two questions in one turn', 'lo'], ['ack_openers', 'Acknowledgement openers', 'lo'], ['banned_phrases', 'Unsupported or banned phrases', 'lo'], ['wrong_language_turns', 'Wrong-language turns', 'lo'], ['tool_refusals', 'Tool refusals', 'lo'], ['assistant_turns', 'Assistant turns', 'lo'], ['latency_first_text_ms', 'Latency to first text (p50 / p90)', 'lo']];
    const val = (r, k) => { if (!r) return '–'; const v = r.summary[k]; return Array.isArray(v) ? v.length : v && typeof v === 'object' ? `${v.p50} / ${v.p90} ms` : v ?? '–'; };
    const ratingAvg = {}; for (const r of d.ratings) { const k = r.voice || '?'; (ratingAvg[k] = ratingAvg[k] || []).push(r); }
    view.innerHTML = `<div class="note info">Automated metrics come from the evaluation harness (the real model in text mode, ${d.scenarios.length} synthetic scenarios). It does not hear audio: accent and pronunciation need human ratings, which are shown separately below.</div>
      <div class="grid g2">
        <div class="card"><h2>Run the evaluation</h2><div class="row"><select id="evv"><option value="current">Current prompt</option><option value="baseline">Baseline (before the voice changes)</option></select><input id="evf" placeholder="Only scenario IDs starting with… (optional)" style="width:240px"><button class="btn primary" id="evrun">Run (uses the OpenAI API)</button></div>
          <pre class="code" id="evtail" style="margin-top:10px;max-height:200px">${esc((d.jobs.slice(-1)[0] || {}).tail || 'No evaluation running.')}</pre></div>
        <div class="card"><h2>Simulated call (real model, text only)</h2><div class="row"><select id="sms">${['quick', 'garage', 'garage-drop', 'garage-own', 'major', 'oneshot', 'coconut', 'other', 'airbag', 'theft-fir'].map(x => `<option>${x}</option>`).join('')}</select><select id="sml"><option value="en">English</option><option value="hi">Hindi</option><option value="te">Telugu</option></select><button class="btn primary" id="smrun">Run simulated call</button></div>
          <p class="muted">A scripted customer talks to Asha through the real claim engine. The result appears in Session History as a simulated session.</p><pre class="code" id="smtail" style="max-height:200px">Nothing run yet.</pre></div></div>
      <div class="card" style="margin-top:14px"><header><h2>Compare runs</h2><div class="row"><select id="ra">${runs.map((r, i) => `<option value="${i}">${esc((r.meta.variant || '') + ' · ' + fT(r.meta.t))}</option>`).join('')}</select><span class="muted">vs</span><select id="rb">${runs.map((r, i) => `<option value="${i}" ${i === 1 ? 'selected' : ''}>${esc((r.meta.variant || '') + ' · ' + fT(r.meta.t))}</option>`).join('')}</select></div></header><div id="rcmp"></div></div>
      <div class="card" style="margin-top:14px"><h2>Scenarios in the selected run (left)</h2><div id="rsc"></div></div>
      <div class="card" style="margin-top:14px"><h2>Human evaluation (manual ratings, 1–5)</h2>${d.ratings.length ? `<table><thead><tr><th>Session</th><th>Voice</th><th>Prompt</th><th class="num">Accent</th><th class="num">Pronunciation</th><th class="num">Empathy</th><th class="num">Naturalness</th><th class="num">Quality</th><th>Notes</th></tr></thead><tbody>${d.ratings.map(r => `<tr class="click" data-open="${r.id}"><td>${fT(r.started)} ${kindPill(r.kind)}</td><td>${esc(r.voice)}</td><td class="mono">${esc(r.prompt)}</td>${['accent', 'pronunciation', 'empathy', 'naturalness', 'quality'].map(k => `<td class="num">${r[k] ?? '–'}</td>`).join('')}<td><small>${esc(r.notes)}</small></td></tr>`).join('')}</tbody></table>
        <div class="legend">${Object.entries(ratingAvg).map(([v, l]) => `<span>${esc(v)}: ${l.length} rated · average ${(l.reduce((a, r) => a + ['accent', 'pronunciation', 'empathy', 'naturalness', 'quality'].reduce((x, k) => x + (r[k] || 0), 0) / 5, 0) / l.length).toFixed(1)}</span>`).join('')}</div>` : '<div class="empty">No human ratings yet. Open a session in Session History → Human rating.</div>'}</div>`;
    const cmp = () => { const A = runs[+$('#ra').value], B = runs[+$('#rb').value];
      $('#rcmp').innerHTML = runs.length ? `<table><thead><tr><th>Metric</th><th class="num">${esc(A ? A.meta.variant : '')} (left)</th><th class="num">${esc(B ? B.meta.variant : '–')} (right)</th></tr></thead><tbody>${M.map(([k, l]) => `<tr><td>${l}</td><td class="num">${esc(val(A, k))}</td><td class="num">${esc(val(B, k))}</td></tr>`).join('')}<tr><td>Prompt</td><td class="num"><small>${esc(A && A.meta.prompt || '–')}</small></td><td class="num"><small>${esc(B && B.meta.prompt || '–')}</small></td></tr></tbody></table>` : '<div class="empty">No runs yet.</div>';
      $('#rsc').innerHTML = A ? `<table><thead><tr><th>Scenario</th><th>Language</th><th>Result</th><th>Stage</th><th>Extraction</th><th class="num">Repeated</th><th class="num">Banned</th><th class="num">Wrong language</th><th class="num">Turns</th></tr></thead><tbody>${A.scenarios.map(s => `<tr><td class="mono">${esc(s.id)}</td><td>${esc(s.lang)}</td><td>${s.error ? '<span class="pill crit">error</span>' : s.pass ? '<span class="pill good">pass</span>' : '<span class="pill crit">fail</span>'}</td><td>${s.stage_ok ? 'ok' : 'missed'}</td><td>${esc(s.extraction)}${s.misses.length ? '<br><small class="muted">' + esc(s.misses.join('; ')) + '</small>' : ''}</td><td class="num">${s.repeated}</td><td class="num">${s.banned}</td><td class="num">${s.wrongLang ?? 0}</td><td class="num">${s.turns ?? '–'}</td></tr>`).join('')}</tbody></table>` : ''; };
    $('#ra').onchange = cmp; $('#rb').onchange = cmp; cmp();
    const watch = (job, el, after) => { jobWatch[job.id] = async () => { const j = await API('job/' + job.id).catch(() => null); if (!j) return; $(el) && ($(el).textContent = j.tail || '…'); if (j.ended) { delete jobWatch[job.id]; toast(`${j.kind} finished (exit ${j.code})`); after && after(j); } }; jobWatch[job.id](); };
    $('#evrun').onclick = async () => { if (!confirm('Run the evaluation now? It calls the OpenAI API for every scenario (a few minutes).')) return; const j = await API('evals/run', { variant: $('#evv').value, filter: $('#evf').value }).catch(fail); if (j) watch(j, '#evtail', () => render(true)); };
    $('#smrun').onclick = async () => { const j = await API('sims/run', { scenario: $('#sms').value, lang: $('#sml').value }).catch(fail); if (j) { $('#smtail').textContent = 'Started ' + j.session + '…'; watch(j, '#smtail'); } };
  };

  // ================================================================ API usage
  R.usage = async () => {
    const d = await API('usage' + qs());
    const tot = d.days.reduce((a, x) => { for (const k of ['tokens', 'audio_in', 'audio_out', 'text_in', 'text_out', 'transcribe', 'sessions']) a[k] = (a[k] || 0) + x[k]; a.cost += x.cost; a.priced = a.priced && x.priced; return a; }, { cost: 0, priced: true });
    const priced = Object.keys(d.pricing || {}).length;
    const F = [['text_in', 'Text in'], ['cached_in', 'Cached text in'], ['audio_in', 'Audio in'], ['image_in', 'Image in'], ['text_out', 'Text out'], ['audio_out', 'Audio out']];
    view.innerHTML = `${priced ? '' : '<div class="note">Costs are not calculated until you enter model prices below (USD per 1M tokens, from your OpenAI pricing page). No prices are assumed.</div>'}
      <div class="grid g6"><div class="tile"><small>Total tokens</small><b>${num(tot.tokens)}</b></div><div class="tile"><small>Audio in / out</small><b>${num(tot.audio_in)} / ${num(tot.audio_out)}</b></div><div class="tile"><small>Text in / out</small><b>${num(tot.text_in)} / ${num(tot.text_out)}</b></div><div class="tile"><small>Transcription</small><b>${num(tot.transcribe)}</b></div><div class="tile"><small>Sessions</small><b>${num(tot.sessions)}</b></div><div class="tile"><small>Estimated cost</small><b>${priced ? usd(tot.cost) : '–'}</b>${priced && !tot.priced ? '<span>some models unpriced</span>' : ''}</div></div>
      <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Tokens per day</h2>${vbars(d.days.map(x => ({ label: x.day, short: x.day.slice(8), value: x.tokens })), num, 'tokens')}</div>
        <div class="card"><h2>Model pricing (USD per 1M tokens)</h2><table><thead><tr><th>Model</th>${F.map(f => `<th>${f[1]}</th>`).join('')}</tr></thead><tbody>${d.models.map(m => `<tr><td class="mono">${esc(m)}</td>${F.map(([k]) => `<td><input data-pm="${esc(m)}" data-pk="${k}" type="number" step="0.01" style="width:72px" value="${(d.pricing[m] || {})[k] ?? ''}"></td>`).join('')}</tr>`).join('')}</tbody></table><div class="row end" style="margin-top:8px"><button class="btn primary" id="psave">Save prices</button></div></div></div>
      <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Limits and warnings</h2><div class="grid g2"><label class="f">Max app calls per day (0 = no cap)<input id="lcap" type="number" value="${d.limits.dailySessionCap || 0}"></label><label class="f">Warn when tokens today exceed (0 = off)<input id="ltok" type="number" value="${d.limits.dailyTokenWarn || 0}"></label></div><p class="muted">Max call length is set per voice configuration.</p><div class="row end"><button class="btn primary" id="lsave">Save limits</button></div></div>
        <div class="card"><h2>Failed requests and errors</h2>${d.failures.length ? `<div class="tl">${d.failures.slice(0, 30).map(e => `<div class="e err"><time>${fTs(e.t)}</time><span class="k">${fT(e.t).split(',')[0]}</span><span class="x">${esc(e.msg)}</span></div>`).join('')}</div>` : '<div class="empty">No failures recorded.</div>'}</div></div>
      <div class="card" style="margin-top:14px;padding:0"><table><thead><tr><th>Session</th><th>Model</th><th class="num">Audio in</th><th class="num">Audio out</th><th class="num">Text in</th><th class="num">Cached</th><th class="num">Text out</th><th class="num">Transcription</th><th class="num">Replies</th><th class="num">Cost</th></tr></thead><tbody>${d.sessions.map(s => `<tr class="click" data-open="${s.id}"><td>${fT(s.started)} ${kindPill(s.kind)}</td><td class="mono">${esc(s.model)}</td><td class="num">${num(s.usage.in_audio)}</td><td class="num">${num(s.usage.out_audio)}</td><td class="num">${num(s.usage.in_text)}</td><td class="num">${num(s.usage.in_cached)}</td><td class="num">${num(s.usage.out_text)}</td><td class="num">${num(s.usage.tr_in + s.usage.tr_out)}</td><td class="num">${num(s.usage.responses)}</td><td class="num">${usd(s.cost)}</td></tr>`).join('') || '<tr><td colspan="10"><div class="empty">No sessions in this range.</div></td></tr>'}</tbody></table></div>`;
    $('#psave').onclick = async () => { const p = {}; $$('[data-pm]').forEach(i => { (p[i.dataset.pm] = p[i.dataset.pm] || {})[i.dataset.pk] = i.value; }); await API('pricing', { pricing: p }).then(() => { toast('Prices saved'); render(true); }).catch(fail); };
    $('#lsave').onclick = async () => { const s = await API('settings'); await API('settings/save', { retentionDays: s.retentionDays, dailySessionCap: $('#lcap').value, dailyTokenWarn: $('#ltok').value }).then(() => toast('Limits saved')).catch(fail); };
  };

  // ================================================================ Logs and audit
  let lq = '', ll = '';
  R.logs = async () => {
    const d = await API('logs?level=' + ll + '&q=' + encodeURIComponent(lq));
    view.innerHTML = `<div class="row" style="margin-bottom:12px"><select id="ll"><option value="">All levels</option><option>error</option><option>warn</option><option>info</option><option>audit</option></select><input id="lq" placeholder="Search" value="${esc(lq)}"></div>
      <div class="grid g2"><div class="card"><h2>System log (newest first)</h2>${d.logs.length ? `<div class="tl">${d.logs.map(e => `<div class="e ${e.level === 'error' ? 'err' : 'sys'}"><time>${fTs(e.t)}</time><span class="k">${esc(e.level)}</span><span class="x">${esc(e.msg)}<small>${fT(e.t)}</small></span></div>`).join('')}</div>` : '<div class="empty">Nothing logged.</div>'}<p class="muted">Logs never contain API keys, client secrets or audio. Daily files in backend/data/logs, kept for the retention period.</p></div>
        <div class="card"><h2>Audit trail (configuration changes)</h2>${d.audit.length ? `<table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>${d.audit.map(a => `<tr><td>${fT(a.t)}</td><td>${esc(a.who)}</td><td>${esc(a.action)}<br><small class="mono">${esc(a.target)}</small></td><td><small>${esc(a.detail)}</small></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No changes yet.</div>'}</div></div>`;
    $('#ll').value = ll; $('#ll').onchange = (e) => { ll = e.target.value; render(true); }; $('#lq').onchange = (e) => { lq = e.target.value; render(true); };
  };

  // ================================================================ Settings
  R.settings = async () => {
    const s = await API('settings');
    view.innerHTML = `<div class="grid g2"><div class="card"><h2>Data and retention</h2><div class="stack"><label class="f">Keep sessions and logs for (days)<input id="sr" type="number" value="${s.retentionDays}"></label>
        <label class="row"><input type="checkbox" disabled> Store raw audio <span class="muted">(off: this prototype never records audio)</span></label>
        <dl class="kv"><dt>Stored at</dt><dd>${esc(s.data_dir)}</dd><dt>Sessions stored</dt><dd>${num(s.sessions_stored)}</dd></dl>
        <div class="row"><button class="btn primary" id="ssave">Save</button><a class="btn" href="/admin/api/export" download>Export all data (JSON)</a></div></div></div>
      <div class="card"><h2>Access and security</h2><dl class="kv"><dt>On this Mac</dt><dd>Open without a password (localhost only).</dd><dt>From anywhere else</dt><dd>${esc(s.admin_password)}. To allow it, put <code>ADMIN_PASSWORD=…</code> in backend/.env and restart the backend.</dd><dt>OpenAI key</dt><dd>Stays in backend/.env. Never shown, logged or sent to this page.</dd><dt>Customer data</dt><dd>Synthetic test data only. Demo-only: not connected to ACKO systems.</dd><dt>Config changes</dt><dd>Every change is in the audit trail (System Logs).</dd></dl></div></div>`;
    $('#ssave').onclick = async () => { await API('settings/save', { retentionDays: $('#sr').value, dailySessionCap: s.dailySessionCap, dailyTokenWarn: s.dailyTokenWarn }).then(() => toast('Saved')).catch(fail); };
  };

  // ---------- start ----------
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
  $('#loginForm').addEventListener('submit', async (e) => { e.preventDefault(); $('#loginErr').textContent = ''; try { await API('login', { password: $('#pw').value }); location.reload(); } catch (er) { $('#loginErr').textContent = er.message; } });
  (async () => {
    const w = await fetch('/admin/api/whoami').then(r => r.json()).catch(() => ({}));
    if (!w.ok) { showLogin(); if (!w.password_set) $('#loginErr').textContent = 'Remote access is off. Open the dashboard on the Mac that runs the backend.'; return; }
    $('#app').hidden = false; connect(); countLive(); render();
  })();
})();
