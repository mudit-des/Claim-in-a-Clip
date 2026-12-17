// Home + Claims screens, built from the ACKO Figma (v12 App: Final Home, Claims).
(function () {
  const { createElement: h, Fragment } = React;
  const A = (n) => 'assets/' + n;

  const MicIcon = (s = 20) => h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('rect', { x: 9, y: 3, width: 6, height: 12, rx: 3 }), h('path', { d: 'M5 11a7 7 0 0 0 14 0M12 18v3' }));
  window.CIC_MicIcon = MicIcon;

  function Nav({ tab, onTab, ping, onPreview }) {
    const [menu, setMenu] = React.useState(false), lp = React.useRef(null), fired = React.useRef(false);
    const down = (k) => { if (k !== 'home' || !onPreview) return; fired.current = false; lp.current = setTimeout(() => { fired.current = true; setMenu(true); }, 520); };
    const up = () => clearTimeout(lp.current);
    const pick = (m) => { setMenu(false); onPreview(m); };
    const items = [
      ['home', 'Home', tab === 'home' ? 'nav-home.svg' : 'cn-home.svg'],
      ['discover', 'Discover', 'cn-discover.svg'],
      ['claims', 'Claims', tab === 'claims' ? 'nav-claims-active.svg' : 'nav-coverage.svg'],
      ['support', 'Support', 'cn-support.svg'],
    ];
    return h('nav', { className: 'nav' + (menu ? ' pv-open' : ''), 'aria-label': 'Main' },
      menu && h('div', { className: 'pv-scrim', onClick: () => setMenu(false) }),
      menu && h('div', { className: 'pv-menu', role: 'menu', 'aria-label': 'Preview a flow' },
        h('small', null, 'Preview a flow'),
        h('button', { role: 'menuitem', onClick: () => pick('fresh') }, h('i', { className: 'pv-i a' }, '+'), h('span', null, h('b', null, 'Fresh flow'), h('em', null, 'No claim raised yet'))),
        h('button', { role: 'menuitem', onClick: () => pick('claimed') }, h('i', { className: 'pv-i b' }, '✓'), h('span', null, h('b', null, 'Claim raised flow'), h('em', null, 'A claim is already in progress'))),
        h('button', { role: 'menuitem', onClick: () => pick('video') }, h('i', { className: 'pv-i c' }, h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('rect', { x: 3, y: 6, width: 13, height: 12, rx: 2.5 }), h('path', { d: 'M16 10l5-3v10l-5-3z' }))), h('span', null, h('b', null, 'Video survey flow'), h('em', null, 'Start with the video, then the claim')))),
      items.map(([k, label, icon]) => h('button', { key: k, className: (tab === k ? 'on ' : '') + (k === 'claims' ? 'claims-tab ' : '') + (ping && k === 'claims' ? 'ping' : ''), onPointerDown: () => down(k), onPointerUp: up, onPointerLeave: up, onPointerCancel: up, onContextMenu: (e) => { if (k === 'home' && onPreview) e.preventDefault(); }, onClick: () => { if (fired.current) { fired.current = false; return; } onTab(k); }, 'aria-current': tab === k ? 'page' : undefined },
        ping && k === 'claims'
          ? h('span', { className: 'shield-slot', 'aria-hidden': true }, window.CIC_ShieldDraw(28))
          : h('img', { src: A(icon), alt: '' }), h('span', null, label))));
  }

  const Svc = ({ icon, t, s, dot, onClick }) => h('button', { className: 'svc', onClick },
    h('div', { className: 'svc-pill' }, typeof icon === 'string' ? h('img', { src: A(icon), alt: '' }) : icon),
    h('div', null, h('div', { className: 'svc-t', style: { display: 'flex', gap: 4, alignItems: 'center', justifyContent: 'center' } }, t, dot && h('img', { src: A('dot-red.svg'), alt: '', style: { width: 6, height: 6 } })), s && h('div', { className: 'svc-s' }, s)));
  const Arrow = () => h('img', { className: 'arrow', src: A('ic-arrow.svg'), alt: '' });
  const Tag = ({ c, children }) => h('span', { className: 'tag ' + c }, children);

  const Ambulance = h('svg', { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: '#121212', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('path', { d: 'M3 17V7a1 1 0 0 1 1-1h9v11M13 9h4l3 3v5h-2M3 17h2M9 17h6' }), h('circle', { cx: 7, cy: 17, r: 2 }), h('circle', { cx: 17, cy: 17, r: 2 }), h('path', { d: 'M8 9v3M6.5 10.5h3' }));

  // Spotlight: the page dims softly (fade only) and the Claims tab stays lit. No pointer, no circles.
  function Spot() {
    return h('div', { className: 'spot', 'aria-hidden': true }, h('i', { className: 'spot-hole' }));
  }

  // Figma ACKATHON 80:2493: light card, Asha's photo on the right, purple "Talk to Asha" pill.
  function Coach({ onTry, onClose }) {
    return h('div', { className: 'coach tipx', role: 'dialog', 'aria-label': 'Talk to Asha, your claims assistant' },
      h('div', { className: 'tipx-b' },
        h('div', { className: 'tipx-t' },
          h('div', { className: 'tipx-copy' }, h('b', null, 'Need to raise a claim? Talk to Asha.'), h('span', null, 'Your personal AI assistant.')),
          h('button', { className: 'tipx-go', onClick: onTry }, 'Talk to Asha')),
        h('div', { className: 'tipx-img' }, h('img', { src: A('asha.png'), alt: '' })),
        h('button', { className: 'tipx-x', onClick: onClose, 'aria-label': 'Close tip' }, '×')),
      h('i', { className: 'tipx-arrow', 'aria-hidden': true }));
  }

  function Home({ onTab, name, onEditName, onPreview }) {
    const [coach, setCoach] = React.useState(false);
    React.useEffect(() => {
      const a = setTimeout(() => setCoach(true), 900), b = setTimeout(() => setCoach(false), 15000);
      return () => { clearTimeout(a); clearTimeout(b); };
    }, []);
    const first = (name || 'there');
    return h('div', { className: 'home page', style: { display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' } },
      h('div', { className: 'scroll' },
        h('div', { className: 'hd' },
          h('div', { className: 'hd-row' },
            h('button', { className: 'row who', style: { gap: 8 }, onClick: onEditName, 'aria-label': 'Change your name' }, h('div', { className: 'avatar' }, first[0].toUpperCase()), h('span', { style: { fontSize: 14 } }, 'Hey ' + first)),
            h('div', { className: 'row', style: { gap: 6 } },
              h('div', { className: 'pill' }, 'Welcome'),
              h('button', { className: 'bell', 'aria-label': 'Notifications, 9 new' },
                h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: '#121212', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: 'M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0' })), h('b', null, '9'))))),
        h('div', { className: 'svc-row rise' },
          h(Svc, { icon: 'ic-car-bike.svg', t: 'Garage', s: '2 vehicles', dot: true }),
          h(Svc, { icon: 'ic-claim-doc.svg', t: 'Policies', s: '3 active' }),
          h(Svc, { icon: 'ic-new-car.svg', t: 'Showroom', s: '0 shortlisted' })),

        h('section', { className: 'sec rise', style: { '--d': '80ms' } },
          h('div', { className: 'pad' }, h('h2', { className: 'h2' }, 'Buy insurance')),
          h('div', { className: 'cards2' },
            h('div', { className: 'col' },
              h('button', { className: 'card', style: { height: 124 } }, h('div', { className: 't lg' }, 'Car'), h('div', { className: 's' }, 'Get your policy instantly'), h(Tag, { c: 'pu' }, 'Zero commission'), h('img', { className: 'art', src: A('img-car.png'), alt: '', style: { width: 76, height: 76, right: -6, bottom: -8 } })),
              h('button', { className: 'card', style: { height: 129 } }, h('div', { className: 't lg' }, 'Health'), h('div', { className: 's' }, '100% bill coverage'), h(Tag, { c: 'pu' }, 'Avail 0% GST'), h('img', { className: 'art', src: A('img-health.png'), alt: '', style: { width: 78, height: 78, right: -4, bottom: -6 } }))),
            h('div', { className: 'col' },
              h('button', { className: 'card', style: { height: 80 } }, h('div', { className: 't' }, 'Bike & Scooter'), h('div', { className: 's' }, 'Starts at just ₹112'), h('img', { className: 'art', src: A('img-bike.png'), alt: '', style: { width: 58, height: 58 } })),
              h('button', { className: 'card', style: { height: 80 } }, h('div', { className: 't' }, 'Travel'), h('div', { className: 's' }, 'Get AirPass'), h('img', { className: 'art', src: A('img-travel.png'), alt: '', style: { width: 62, height: 62 } })),
              h('button', { className: 'card', style: { height: 80 } }, h('div', { className: 't' }, 'Life'), h('div', { className: 's' }, 'Pure term plan'), h('img', { className: 'art', src: A('img-life.png'), alt: '', style: { width: 62, height: 62 } }))))),

        h('section', { className: 'sec rise', style: { overflow: 'hidden', '--d': '160ms' } },
          h('img', { className: 'blob', src: A('blob-a.svg'), alt: '', style: { right: -50, top: 40, width: 190, height: 190 } }),
          h('div', { className: 'pad' }, h('h2', { className: 'h2' }, 'Worry-free car ownership')),
          h('div', { className: 'pad row', style: { gap: 12, alignItems: 'flex-start' } },
            h(Svc, { icon: 'ic-challan.svg', t: 'Check traffic challans' }), h(Svc, { icon: 'ic-rto.svg', t: 'Check vehicle info' }), h(Svc, { icon: 'ic-fastag.svg', t: 'Recharge FASTag' })),
          h('div', { className: 'cards2' },
            h('div', { className: 'col' },
              h('button', { className: 'card' }, h('div', { className: 't' }, 'Get your car serviced'), h(Tag, { c: 'gr' }, 'Free pickup & drop'), h(Arrow)),
              h('button', { className: 'card' }, h('div', { className: 't' }, 'Check car resale price'), h('div', { style: { height: 26 } }), h(Arrow))),
            h('button', { className: 'card', style: { alignSelf: 'stretch' } }, h('div', { className: 't' }, 'Save on your new car'), h(Tag, { c: 'gr' }, 'Save up to ₹80,000'), h(Arrow), h('img', { className: 'art', src: A('img-hero-car.png'), alt: '', style: { width: 150, right: -30, bottom: 0 } })))),

        h('section', { className: 'sec rise', style: { overflow: 'hidden', '--d': '240ms' } },
          h('img', { className: 'blob', src: A('blob-b.svg'), alt: '', style: { left: -40, top: 60, width: 180, height: 180 } }),
          h('div', { className: 'pad' }, h('h2', { className: 'h2' }, 'Health and emergency readiness')),
          h('div', { className: 'pad row', style: { gap: 12, alignItems: 'flex-start' } },
            h(Svc, { icon: 'ic-abha.svg', t: 'Create ABHA cards' }), h(Svc, { icon: 'ic-health.svg', t: 'Analyse any health policy' }), h(Svc, { icon: Ambulance, t: 'Book an ambulance' })),
          h('div', { className: 'cards2' },
            h('div', { className: 'col' },
              h('button', { className: 'card', style: { height: 106 } }, h('div', { className: 't' }, 'Talk to a doctor'), h(Tag, { c: 'pk' }, 'Free consultation'), h(Arrow)),
              h('img', { src: A('img-medkit.png'), alt: '', style: { width: '100%', height: 120, objectFit: 'contain', objectPosition: 'left bottom', marginLeft: -16 } })),
            h('div', { className: 'col' },
              h('button', { className: 'card', style: { height: 106 } }, h('div', { className: 't' }, 'Book lab tests'), h(Tag, { c: 'pk' }, 'Up to 70% off'), h(Arrow)),
              h('button', { className: 'card', style: { height: 106 } }, h('div', { className: 't' }, 'Buy medicines'), h(Tag, { c: 'pk' }, 'Up to 20% off'), h(Arrow))))),
        h('button', { className: 'btn-outline' }, 'View all services →')),
      coach && h(Spot),
      coach && h(Coach, { onTry: () => onTab('claims'), onClose: () => setCoach(false) }),
      h(Nav, { tab: 'home', onPreview, onTab: (k) => { setCoach(false); onTab(k); }, ping: coach }));
  }

  const HOW = [
    ['Got a routine health checkup done?', 'Most health policies include an annual preventive checkup benefit that covers routine tests and screenings up to a fixed amount.', 'cl-checkup.png'],
    ['Admitted and discharged on the same day?', "If you were admitted to a hospital and discharged within 24 hours, you're eligible for reimbursement under your health policy.", 'cl-daycare.png'],
  ];

  const BackBtn = (onClick) => h('button', { className: 'back-btn dark', onClick, 'aria-label': 'Back' }, window.CIC_BackIcon || '‹');

  function Claims({ onTab, onStartVoice, onHistory, onTrack, onFinishDraft, onPreview, name }) {
    // Decorative idle motion only: these levels are not microphone input.
    const lv = () => { const t = performance.now() / 1000; return { mic: 0, ai: .38 + .26 * Math.sin(t * 2.4) * Math.sin(t * .9 + 1) }; };
    const [toast, setToast] = React.useState('');
    const open = window.CIC_Hist && window.CIC_Hist.claim();      // a claim already raised on this device
    const soon = (t) => { setToast(t); setTimeout(() => setToast(''), 2200); };
    const draft = !open && window.CIC_Hist && window.CIC_Hist.draft && window.CIC_Hist.draft();   // saved as a draft: licence and RC still to upload
    const draftVideo = !!(draft && draft.claim.video_later && draft.claim.video !== 'done'), draftDocs = draft ? (draft.claim.docs.rc ? 1 : 0) + (draft.claim.docs.dl_owner ? 1 : 0) : 0;
    const Draft = draft && h('section', { className: 'cip rise', 'aria-label': 'Draft claim', style: { '--d': '40ms' } },
      h('div', { className: 'cip-top' }, h('span', { className: 'cip-chip' }, h('i'), 'Draft claim'), h('b', null, 'Not filed yet')),
      h('div', { className: 'cip-car' }, h('img', { src: window.CIC_carImg(draft.claim.vehicle.model), alt: '' }), h('div', null, h('b', null, draft.claim.vehicle.model), h('span', null, draft.claim.vehicle.reg))),
      h('p', { className: 'cip-sub' }, draftVideo ? (draftDocs < 2 ? 'Upload your driving licence and RC, then finish the short video of your car. ' + draftDocs + ' of 2 added.' : 'Finish the short video of your car with Asha, then file your claim.') : 'Upload your driving licence and RC, check the details and file your claim. ' + draftDocs + ' of 2 added.'),
      h('div', { className: 'cip-btns' }, h('button', { className: 'cip-p', onClick: onFinishDraft }, draftVideo && draftDocs === 2 ? 'Finish the video' : 'Upload and file'), h('button', { className: 'cip-s', onClick: onHistory }, 'View conversation')));
    const STEPS = ['Reported', 'Under review', 'Cost shared', 'Settled'];
    const Progress = open && h('section', { className: 'cip rise', 'aria-label': 'Claim in progress', style: { '--d': '40ms' } },
      h('div', { className: 'cip-top' }, h('span', { className: 'cip-chip' }, h('i'), 'Claim in progress'), h('b', null, open.claim_id)),
      h('div', { className: 'cip-car' }, h('img', { src: window.CIC_carImg(open.vehicle), alt: '' }), h('div', null, h('b', null, open.vehicle.split(' · ')[0]), h('span', null, open.vehicle.split(' · ')[1] || ''))),
      h('ol', { className: 'cip-steps' }, STEPS.map((t, i) => h('li', { key: t, className: i === 0 ? 'done' : i === 1 ? 'now' : '' }, h('i', null), h('span', null, t)))),
      h('p', { className: 'cip-sub' }, 'A claims expert is reviewing your details. You can repair at any garage you choose.'),
      h('div', { className: 'cip-btns' }, h('button', { className: 'cip-p', onClick: onTrack }, 'Track my claim'), h('button', { className: 'cip-s', onClick: onHistory }, 'View conversation')));
    const Agent = open
      ? h('section', { className: 'agent-sm rise', style: { '--d': '120ms' }, 'aria-label': 'Talk to Asha' },
          h('div', { className: 'as-orb orbc' }, h(window.CIC_Orb, { phase: 'speaking', getLevels: lv, size: 120 })),
          h('div', { className: 'as-t' }, h('b', null, 'Ask Asha about your claim'), h('span', null, 'Or report a new incident')),
          h('button', { className: 'as-go', onClick: onHistory, 'aria-label': 'Open conversation with Asha' }, MicIcon(18), 'Talk'))
      : null;
    return h('div', { className: 'claims page', style: { display: 'flex', flexDirection: 'column', height: '100%' } },
      toast && h('div', { className: 'ptoast', role: 'status' }, toast),
      h('div', { className: 'scroll' },
        h('div', { style: { background: '#eaeafd', padding: '14px 16px 24px', display: 'flex', flexDirection: 'column', gap: 16 } },
          h('div', { className: 'hd-row' }, h('div', { className: 'row', style: { gap: 6 } }, BackBtn(() => onTab('home')), h('h1', { className: 'h2', style: { margin: 0 } }, 'Claims')),
            h('button', { className: 'hist', onClick: onHistory }, h('img', { src: A('cl-history.svg'), alt: '', width: 16, height: 16 }), 'History')),
          Progress, Draft, Agent,
          // Figma ACKATHON 91:2510: light card, language strip with Asha's photo, dark "Talk to Asha" button.
          !open && h('section', { className: 'askc rise', style: { '--d': '60ms' }, 'aria-label': 'Talk to Asha' },
            h('div', { className: 'askc-hd' }, h('h2', null, 'Tell Asha what happened'), h('p', null, 'Just talk, like a phone call.', h('br'), 'Our AI assistant takes it from there')),
            h('div', { className: 'askc-act' },
              h('div', { className: 'askc-lang' },
                h('div', { className: 'askc-lt' }, h('b', null, 'Speak English, Hindi or Hinglish'), h('span', null, 'Asha follows whichever language you use, without any hesitation.')),
                h('span', { className: 'askc-face', 'aria-hidden': true }, h('img', { src: A('asha.png'), alt: '' })),
                h('span', { className: 'askc-hi', lang: 'kn' }, 'ನಮಸ್ಕಾರ 👋🏻')),
              h('button', { className: 'askc-go', onClick: onStartVoice }, 'Talk to Asha'))),
          open ? h('button', { className: 'btn-alt', onClick: onStartVoice }, 'Report a new incident') : h('button', { className: 'btn-alt', onClick: () => alert('The step-by-step form is coming soon.') }, 'File with the form instead')),
        h('div', { className: 'rise', style: { '--d': '200ms', padding: '24px 0 40px', display: 'flex', flexDirection: 'column', gap: 16 } },
          h('h2', { className: 'h2', style: { padding: '0 16px', color: '#000' } }, 'How claims work at ACKO'),
          h('div', { className: 'how' }, HOW.map(([t, d, img]) => h('article', { key: t, className: 'card' },
            h('div', { className: 'img' }, h('img', { src: A(img), alt: '' })), h('h3', null, t), h('p', null, d), h('a', { href: '#', onClick: e => e.preventDefault() }, 'Learn more →')))))),
      h(Nav, { tab: 'claims', onTab, onPreview }));
  }

  // First screen: who is Asha talking to?
  function NameScreen({ initial, onSave, onBack }) {
    const [v, setV] = React.useState(initial || ''), ok = v.trim().length >= 2;
    const lv = () => { const t = performance.now() / 1000; return { mic: 0, ai: .3 + .2 * Math.sin(t * 2) }; };
    const go = (e) => { e && e.preventDefault(); if (ok) onSave(v.trim().replace(/\s+/g, ' ').slice(0, 30)); };
    return h('form', { className: 'namescreen page', onSubmit: go },
      onBack && h('button', { type: 'button', className: 'back-btn', onClick: onBack, 'aria-label': 'Back' }, window.CIC_BackIcon),
      h('div', { className: 'ns-orb' }, h(window.CIC_Orb, { phase: 'listening', getLevels: lv, size: 230 })),
      h('div', { className: 'ns-body' },
        h('p', { className: 'ns-k' }, 'ACKO claims'),
        h('h1', null, 'Hi, I am Asha'),
        h('p', { className: 'ns-s' }, 'What should I call you?'),
        h('input', { className: 'ns-in', value: v, onChange: e => setV(e.target.value), placeholder: 'Your first name', autoComplete: 'given-name', autoCapitalize: 'words', maxLength: 30, autoFocus: true, 'aria-label': 'Your name' }),
        h('button', { type: 'submit', className: 'cta-voice light', disabled: !ok }, 'Continue'),
        h('p', { className: 'ns-f' }, 'Asha will greet you by this name on the call.'),
        h(ModeSwitch)));
  }

  // Live call (OpenAI voice) or Demo (a scripted sample call with sample data, for when the live call cannot run).
  function ModeSwitch() {
    const D = window.CIC_Demo; if (!D) return null;
    const [demo, setDemo] = React.useState(D.on);
    React.useEffect(() => { const f = () => setDemo(D.on); window.addEventListener('cic-mode', f); return () => window.removeEventListener('cic-mode', f); }, []);
    const pick = (on) => { D.set(on); setDemo(on); };
    return h('div', { className: 'mode-sw' },
      h('div', { className: 'mode-seg', role: 'radiogroup', 'aria-label': 'Call mode' },
        h('button', { type: 'button', role: 'radio', 'aria-checked': !demo, className: !demo ? 'on' : '', onClick: () => pick(false) }, 'Live call'),
        h('button', { type: 'button', role: 'radio', 'aria-checked': demo, className: demo ? 'on' : '', onClick: () => pick(true) }, 'Demo')),
      h('p', { className: 'mode-note' }, demo ? 'A scripted sample call with sample data. No API key or microphone needed.' : 'Talk to Asha live. Needs an OpenAI key and your microphone.'));
  }

  window.CIC_Home = { Home, Claims, NameScreen };
})();
