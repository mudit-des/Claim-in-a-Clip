// Conversation history with Asha: a chat thread with rich action cards. Stored only on this device (localStorage).
(function () {
  const { createElement: h, useEffect, useRef, useState } = React;
  const KEY = 'cic_thread';
  const load = () => { try { const t = JSON.parse(localStorage.getItem(KEY)); if (t && Array.isArray(t.msgs)) { t.docs = t.docs || {}; return t; } } catch (e) {} return { msgs: [], claim: null, docs: {} }; };
  const save = (t) => { try { t.msgs = t.msgs.slice(-500); localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) { try { Object.values(t.docs || {}).forEach(d => { d.thumb = ''; }); localStorage.setItem(KEY, JSON.stringify(t)); } catch (e2) {} } };
  const add = (k, text, extra) => { const t = load(); t.msgs.push({ k, text: String(text || '').slice(0, 800), ts: Date.now(), ...(extra || {}) }); save(t); };
  const setClaim = (c) => { const t = load(); t.claim = c; save(t); };
  const setDoc = (d, v) => { const t = load(); t.docs[d] = v; save(t); };
  const claim = () => load().claim;
  // A claim saved as a draft (step 11: licence and RC not uploaded yet). Kept for this visit only; a fresh open clears it.
  const setDraft = (d) => { const t = load(); t.draft = d || null; save(t); };
  const draft = () => load().draft || null;
  const docs = () => load().docs;

  const pad = (n) => String(n).padStart(2, '0');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hm = (ts) => { const d = new Date(ts), h12 = d.getHours() % 12 || 12; return `${h12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'am' : 'pm'}`; };
  const dayKey = (ts) => { const d = new Date(ts); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
  const dayLabel = (ts) => { const n = Date.now(), k = dayKey(ts); if (k === dayKey(n)) return 'Today'; if (k === dayKey(n - 864e5)) return 'Yesterday'; const d = new Date(ts); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
  const fmtDT = (ts) => { const d = new Date(ts); return isNaN(d) ? '' : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}, ${hm(d)}`; };
  const Svg = (d, s = 22, sw = 1.8) => h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d }));
  const MIC = 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 6 0zM6 11a6 6 0 0 0 12 0M12 17v4';
  const ICON = { claim: 'M12 3l7 3v6c0 4.500-3 8-7 9-4-1-7-4.500-7-9V6zM9 12l2 2 4-4', doc: 'M7 3h8l4 4v14H7zM15 3v4h4', video: 'M3 7h12v10H3zM15 11l6-3v8l-6-3', bolt: 'M13 3L5 13h6l-1 8 8-10h-6z', list: 'M5 5h14M5 10h14M5 15h9M5 20h6', arrow: 'M9 6l6 6-6 6' };

  // A rich message with action chips (tracking, view document, view details ...).
  function Card({ m, onAction }) {
    const kind = m.kind || 'claim';
    const ctas = m.cta || [];
    return h('div', { className: 'cx cx-' + kind },
      h('div', { className: 'cx-glow', 'aria-hidden': true }),
      h('div', { className: 'cx-head' }, h('i', null, Svg(ICON[kind === 'doc' ? 'doc' : kind === 'survey' ? 'video' : kind === 'settle' ? 'bolt' : kind === 'summary' ? 'list' : 'claim'], 20, 1.8)),
        h('div', null, h('small', null, m.eyebrow || 'Update'), h('b', { className: kind === 'claim' ? 'cx-mono' : '' }, m.title || m.claim_id))),
      m.sub && h('p', { className: 'cx-sub' }, m.sub),
      m.thumb && h('button', { className: 'cx-thumb', onClick: () => onAction && ctas[0] && onAction(ctas[0].action), 'aria-label': 'Open ' + (m.title || 'document') }, h('img', { src: m.thumb, alt: '' })),
      kind === 'claim' && h('div', { className: 'cx-status' }, h('i'), 'Under review'),
      ctas.length > 0 && h('div', { className: 'cx-ctas' }, ctas.map((c, i) => h('button', { key: c.label, className: 'cx-cta' + (i === 0 ? ' first' : ''), onClick: () => onAction && onAction(c.action) }, c.label, Svg(ICON.arrow, 15, 2.4)))),
      h('time', null, hm(m.ts)));
  }

  function History({ onBack, onTalk, onAction }) {
    const [t] = useState(load), end = useRef(null);
    useEffect(() => { const id = setTimeout(() => end.current && end.current.scrollIntoView({ block: 'end' }), 60); return () => clearTimeout(id); }, []);
    let last = 0, n = 0;
    const items = [];
    t.msgs.forEach((m, i) => {
      const dk = dayKey(m.ts), d = { animationDelay: Math.min(n++, 14) * 45 + 'ms' };
      if (dk !== last) { items.push(h('div', { key: 'd' + i, className: 'ch-day', style: d }, h('span', null, dayLabel(m.ts)))); last = dk; }
      if (m.k === 'sys') items.push(h('div', { key: i, className: 'ch-sys', style: d }, h('span', null, m.text)));
      else if (m.k === 'claim' || m.k === 'card') items.push(h('div', { key: i, className: 'ch-msg ai', style: d }, h(Card, { m: m.k === 'claim' ? { ...m, kind: 'claim', eyebrow: 'Claim registered', cta: [{ label: 'Track claim', action: 'track' }, { label: 'View details', action: 'details' }] } : m, onAction })));
      else items.push(h('div', { key: i, className: 'ch-msg ' + (m.k === 'me' ? 'me' : 'ai'), style: d }, h('div', { className: 'ch-b' }, h('p', null, m.text), h('time', null, hm(m.ts)))));
    });
    const c = t.claim;
    return h('div', { className: 'cic-chat', style: { width: '100%', height: '100%', display: 'flex', flexDirection: 'column' } },
      h('div', { className: 'ch-aurora', 'aria-hidden': true }, h('i'), h('i'), h('i')),
      h('header', { className: 'ch-top' },
        h('button', { className: 'ch-back', onClick: onBack, 'aria-label': 'Back' }, Svg('M15 5l-7 7 7 7', 22, 2.2)),
        h('div', { className: 'ch-av' }, h('span', null, 'A'), h('i', { className: 'ch-on' })), h('div', { className: 'ch-who' }, h('b', null, 'Asha'), h('small', null, 'ACKO claims assistant · online'))),
      c && h('button', { className: 'ch-banner', onClick: () => onAction && onAction('track') },
        h('span', { className: 'chb-dot' }), h('div', null, h('b', null, 'Claim in progress'), h('small', null, c.claim_id + ' · Under review')), h('em', null, 'Track', Svg(ICON.arrow, 14, 2.4))),
      h('div', { className: 'ch-body' },
        items.length ? items : h('div', { className: 'ch-empty' }, h('i', null, Svg(MIC, 28)), h('b', null, 'No conversations yet'), h('span', null, 'Talk to Asha and everything you discuss will be kept here.')),
        h('div', { ref: end })),
      h('footer', { className: 'ch-foot' },
        h('button', { className: 'ch-talk', onClick: onTalk },
          h('span', { className: 'ct-bg', 'aria-hidden': true }),
          h('span', { className: 'ct-mic' }, h('i'), h('i'), Svg(MIC, 22, 2)),
          h('span', { className: 'ct-t' }, h('b', null, c ? 'Talk to Asha again' : 'Talk to Asha'), h('small', null, c ? 'Ask about your claim or report something new' : 'Just speak, in any language')),
          h('span', { className: 'ct-wave', 'aria-hidden': true }, [0, 1, 2, 3, 4].map(i => h('i', { key: i, style: { animationDelay: i * 0.25 + 's' } })))),
        h('small', null, 'Saved on this device only')));
  }
  // Preview helper: 'fresh' clears this device's claim; 'claimed' loads a sample claim so the claim-raised screens can be reviewed. Sample data only.
  const preview = (mode) => {
    if (mode === 'fresh') { try { localStorage.removeItem(KEY); } catch (e) {} return; }
    const ts = Date.now() - 36e5, m = (k, text, dt, x) => ({ k, text, ts: ts + dt * 6e4, ...(x || {}) });
    const d = { what: 'A coconut fell on my parked car', damage: 'Bonnet dented', when: 'Yesterday, 9:30 AM', driver: 'Nobody, the car was parked', injuries: 'No', car_where: 'With me · drivable', survey: true, zones: 8, vehicle: { model: 'Maruti Swift Dzire', variant: 'LXI', reg: 'MH02 DO 1017', ncb: '20%' } };
    const claim = { claim_id: 'ACKO-MTR-2612-482913', incident: 'A coconut fell on my parked car', vehicle: 'Maruti Swift Dzire LXI · MH02 DO 1017', settlement: 'quick', ts: ts + 20 * 6e4, d };
    const msgs = [m('ai', "Hello, this is Asha, Acko's AI claim assistant. I'm here to help you with your claim, so you don't have to worry about anything right now. Can you tell me, what happened?", 0), m('me', 'A coconut fell on my parked car yesterday and the bonnet is dented.', 1), m('ai', 'So your Swift Dzire was parked yesterday when a coconut fell and dented the bonnet, nobody was hurt, and the car is with you and drivable. Is that right?', 2), m('me', 'Yes, that is right.', 3), m('card', '', 4, { kind: 'summary', eyebrow: 'Summary', title: 'Claim details confirmed', sub: 'You checked what happened, the damage and the car.' }), m('card', '', 8, { kind: 'survey', eyebrow: 'Video survey', title: 'Walk-around video submitted', sub: '8 of 8 sides of the car filmed with Asha. Sent to the claim handler.', cta: [{ label: 'View survey', action: 'survey' }] }), m('card', '', 14, { kind: 'settle', eyebrow: 'Claim type', title: 'Quick settlement chosen', sub: 'The approved amount goes to your bank. Repair whenever it suits you.' }), m('claim', '', 20, { claim_id: claim.claim_id, vehicle: claim.vehicle, title: claim.claim_id, sub: claim.vehicle })];
    const docs = {}; try { localStorage.setItem(KEY, JSON.stringify({ msgs, claim, docs })); } catch (e) {}
  };
  window.CIC_Hist = { preview, load, add, setClaim, setDraft, draft, setDoc, claim, docs, History, fmtDT, hm, Svg };
})();
