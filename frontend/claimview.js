// Claim tracking page: status timeline, claim details, documents, survey. Reads the snapshot saved when the claim was raised.
(function () {
  const { createElement: h, useEffect, useRef, useState } = React;
  const H = () => window.CIC_Hist, Svg = (d, s, w) => H().Svg(d, s, w);
  const IC = { back: 'M15 5l-7 7 7 7', doc: 'M7 3h8l4 4v14H7zM15 3v4h4', tick: 'M5 12l5 5 9-10', video: 'M3 7h12v10H3zM15 11l6-3v8l-6-3', chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 6 0zM6 11a6 6 0 0 0 12 0M12 17v4', close: 'M6 6l12 12M18 6L6 18', car: 'M5 16l1.500-5h11L19 16M5 16v3h2v-2h10v2h2v-3M5 16h14', shield: 'M12 3l7 3v6c0 4.500-3 8-7 9-4-1-7-4.500-7-9V6z' };
  const WHERE = { with_me: 'With me', garage: 'At a garage', site: 'At the accident site', other: 'Somewhere else' };
  const DOCS = { rc: ['Registration Certificate (RC)', 'Of your car'], dl_owner: ['Driving licence', 'Of the driver'], fir: ['FIR copy', 'From the police'] };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (v) => { const d = new Date(v); if (isNaN(d)) return ''; const h12 = d.getHours() % 12 || 12; return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}, ${h12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`; };

  function Track({ section, doc, onBack, onTalk }) {
    const c = H().claim() || {}, d = c.d || {}, docs = H().docs(), [open, setOpen] = useState(doc || null), [toast, setToast] = useState('');
    const refs = { status: useRef(null), details: useRef(null), docs: useRef(null), survey: useRef(null) };
    useEffect(() => { const el = refs[section] && refs[section].current; if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350); }, []);
    const soon = (t) => { setToast(t); setTimeout(() => setToast(''), 2200); };
    const quick = c.settlement === 'quick';
    // Live status from the claim handler (Control Centre, demo only); falls back to the saved timeline.
    const [live, setLive] = useState(null);
    useEffect(() => { let on = true; const get = () => window.CIC_Voice && window.CIC_Voice.claimStatus && window.CIC_Voice.claimStatus(c.claim_id).then(r => { if (on && r) setLive(r); }); get(); const t = setInterval(get, 15000); return () => { on = false; clearInterval(t); }; }, []);
    const LIVE_TXT = { 'Reported': 'You registered the claim with Asha.', 'Under review': 'A claims expert is going through everything to approve it.', 'Survey scheduled': 'An Acko survey executive inspects the car in person.' + (d.visit ? ' ' + d.visit + '.' : ''), 'Survey done': 'The survey executive has inspected the car.', 'Approved': 'Your claim is approved.', 'Amount shared': 'The settlement amount is shared with you.', 'Car with garage': 'Your car is at ' + (d.garage || 'the garage') + '.', 'Repair in progress': 'The garage is repairing your car.', 'Repair complete': 'Your car is ready.', 'Settled': quick ? 'The amount goes to your bank.' : 'The claim is settled.', 'Closed': 'The claim is closed.' };
    const steps = live ? live.steps.map((t, i) => [t, LIVE_TXT[t] || '', i === 0 ? fmt(c.ts) : i === live.index ? 'Now' : '', i < live.index || (i === live.index && i === live.steps.length - 1) ? 'done' : i === live.index ? 'now' : '']) : [
      ['Claim reported', 'You registered the claim with Asha.', fmt(c.ts), 'done'],
      ...(c.settlement === 'survey' && d.visit ? [['Survey visit booked', 'An Acko survey executive inspects the car in person.', d.visit, 'now']] : []),
      ['Under review', 'A claims expert is going through everything to approve it.', c.settlement === 'survey' && d.visit ? 'After the visit' : 'In progress', c.settlement === 'survey' && d.visit ? '' : 'now'],
      ['Cost breakdown shared', quick ? 'After approval, the quick settlement amount is shared with you.' : 'After approval, the repair estimate is shared with you.', 'After approval', ''],
      ['Settled', quick ? 'The amount goes to your bank and the claim is closed.' : 'Your car is repaired and the claim is closed.', '', ''],
    ];
    const Row = (k, v) => v ? h('div', { className: 'tk-row', key: k }, h('small', null, k), h('span', null, v)) : null;
    const veh = d.vehicle || {};
    const list = ['dl_owner', 'rc'];
    const viewing = open && docs[open];
    return h('div', { className: 'track', style: { width: '100%', height: '100%', display: 'flex', flexDirection: 'column' } },
      toast && h('div', { className: 'ptoast', role: 'status' }, toast),
      h('header', { className: 'tk-top' }, h('button', { className: 'tk-back', onClick: onBack, 'aria-label': 'Back' }, Svg(IC.back, 22, 2.2)), h('div', null, h('b', null, 'Track claim'), h('small', null, c.claim_id || ''))),
      h('div', { className: 'tk-body' },
        h('section', { className: 'tk-hero', ref: refs.status },
          h('div', { className: 'tk-ring', 'aria-hidden': true }, window.CIC_ShieldDraw ? window.CIC_ShieldDraw(64) : null),
          h('div', null, h('span', { className: 'tk-chip' }, h('i'), live ? live.status : 'Under review'), h('b', null, live && ['Settled', 'Closed'].includes(live.status) ? 'Your claim is ' + live.status.toLowerCase() : live && live.status === 'Survey scheduled' ? 'Your survey visit is booked' : 'We are reviewing your claim'), h('small', null, 'No action needed from you right now.'))),
        h('section', { className: 'tk-card' }, h('h3', null, 'Claim progress'),
          h('ol', { className: 'tk-steps' }, steps.map(([t, s, tag, st], i) => h('li', { key: t, className: st, style: { animationDelay: .1 + i * .1 + 's' } }, h('i', null, st === 'done' ? Svg(IC.tick, 13, 3) : null), h('div', null, h('b', null, t), h('small', null, s), tag && h('em', null, tag)))))),
        h('section', { className: 'tk-card', ref: refs.details }, h('h3', null, 'Claim details'),
          h('div', { className: 'tk-car' }, h('img', { src: window.CIC_carImg(veh.model || (c.vehicle || '')), alt: '' }), h('div', null, h('b', null, (veh.model || (c.vehicle || '').split(' · ')[0] || 'Your car') + (veh.variant ? ' ' + veh.variant : '')), h('span', { className: 'plate-in' }, h('em', null, h('u', null), 'IND'), h('b', null, veh.reg || (c.vehicle || '').split(' · ')[1] || '')))),
          Row('Claim type', quick ? 'Quick settlement' : c.settlement === 'survey' ? 'Physical survey' : 'Garage repair'), Row('Survey visit', d.visit), Row('Garage', d.garage), Row('Pickup', d.pickup), Row('Preliminary assessment', d.assessment),
          Row('What happened', d.what), Row('How it happened', d.how), Row('Another vehicle involved', d.other), Row('Damage', d.damage), Row('Date and time of incident', d.when ? fmt(d.when) : ''),
          Row('Was anyone driving', d.driver), Row('Anyone seriously hurt', d.injuries), Row('Car location', d.car_where)),
        h('section', { className: 'tk-card', ref: refs.docs }, h('h3', null, 'Documents'),
          h('div', { className: 'tk-docs' }, list.map(k => { const v = docs[k]; return h('button', { key: k, className: 'tk-doc' + (v ? ' ok' : ''), disabled: !v, onClick: () => setOpen(k), 'aria-label': DOCS[k][0] + (v ? ', view' : ', not uploaded') },
            h('span', { className: 'tk-dt' }, v && v.thumb ? h('img', { src: v.thumb, alt: '' }) : Svg(IC.doc, 26, 1.6)), h('b', null, DOCS[k][0]), h('small', null, v ? 'Uploaded · tap to view' : 'Pending')); }))),
        h('section', { className: 'tk-card', ref: refs.survey }, h('h3', null, 'Video survey'),
          h('div', { className: 'tk-sv' }, h('i', null, Svg(IC.video, 22, 1.8)), h('div', null, h('b', null, d.survey ? 'Video survey submitted' : 'Video survey not taken'), h('small', null, d.survey ? (d.shots != null ? d.shots + ' of 4 steps captured' + (d.shots_skipped ? ', ' + d.shots_skipped + ' skipped' : '') : 'The car filmed') + ' with Asha (number plate, chassis number, damage, walk-around). Sent to the claim handler.' : 'A surveyor will check the car in person.')))),
        h('section', { className: 'tk-card help' }, h('h3', null, 'Need help?'),
          h('button', { className: 'tk-btn p', onClick: onTalk }, Svg(IC.mic, 18, 2), 'Ask Asha'))),
      viewing && h('div', { className: 'tk-lb', role: 'dialog', 'aria-label': DOCS[open][0], onClick: () => setOpen(null) },
        h('div', { className: 'tk-lbc', onClick: e => e.stopPropagation() },
          h('header', null, h('div', null, h('b', null, DOCS[open][0]), h('small', null, viewing.name || '')), h('button', { onClick: () => setOpen(null), 'aria-label': 'Close' }, Svg(IC.close, 20, 2.2))),
          viewing.thumb ? h('img', { src: viewing.thumb, alt: DOCS[open][0] }) : h('div', { className: 'tk-nopv' }, Svg(IC.doc, 40, 1.4), h('span', null, 'Preview is not available for this file type.')))));
  }
  window.CIC_ClaimView = { Track };
})();
