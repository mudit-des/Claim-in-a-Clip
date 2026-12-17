// The claim session: ONE continuous voice call with Asha. The agent's tool calls drive what is on screen:
// orb (talking) -> live camera (video survey) -> upload sheet (licence / FIR) -> settlement choice -> done.
(function () {
  const { createElement: h, useState, useRef, useEffect, useLayoutEffect, Fragment } = React;
  const Orb = window.CIC_Orb, Track = window.CIC_Track;
  const fmt = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const api = (path, body) => window.CIC_Voice.api(path, body);

  const PHASE_LABEL = { connecting: '', listening: 'Listening', user: 'I am listening', thinking: 'One moment', speaking: 'Asha is speaking' };
  const JOIN = ['Calling Asha', 'Asha is getting ready', 'Setting up a secure line', 'Asha is joining you'];
  const BACK = h('svg', { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: 'M15 5l-7 7 7 7' }));
  window.CIC_BackIcon = BACK;
  // The guided walk-around: face the car, side-step to the right, zone by zone (same order as the engine).
  const ZONES = ['front', 'front-left', 'left', 'rear-left', 'rear', 'rear-right', 'right', 'front-right'];
  const ZONE_NAME = { front: 'Front', 'front-left': 'Front left', left: 'Left side', 'rear-left': 'Rear left', rear: 'Rear', 'rear-right': 'Rear right', right: 'Right side', 'front-right': 'Front right' };
  // Where each zone sits on the top-down car ring (degrees, 0 = right, clockwise; the car faces up).
  const ZONE_ANG = { front: -90, 'front-left': -135, left: 180, 'rear-left': 135, rear: 90, 'rear-right': 45, right: 0, 'front-right': -45 };
  const DOC_TITLE = { rc: 'Registration Certificate (RC)', dl_owner: 'Driving licence' };
  const DOC_HELP = { rc: 'A clear photo of the RC of your car, front side.', dl_owner: 'A clear photo of the licence of the person who was driving.' };
  const DOC_SHORT = { rc: 'the RC', dl_owner: 'the driving licence' };
  const WHERE = { with_me: 'With me', garage: 'At a garage' };
  const DRIVER = { yes: 'Yes, someone was driving', no: 'Nobody, the car was parked', unsure: 'Not sure' };

  const MinCtx = React.createContext(null);
  // Every sheet starts with this handle: tap it to minimise the sheet and keep talking to Asha.
  function Grab() { const f = React.useContext(MinCtx); return h('button', { className: 'grab', type: 'button', onClick: f || undefined, 'aria-label': 'Minimise and keep talking' }, h('svg', { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: 'M6 10l6 6 6-6' }))); }
  const PILL = { ncb: 'NCB and your claim', vehicle: 'Confirm your car', review: 'Check and file your claim', docs: 'Upload licence and RC', offer: 'Quick settlement', location: 'Share your location', garage_reco: 'Recommended garage', garage_list: 'Choose a garage', pickup_offer: 'Pickup or self-drop', pickup_day: 'Pickup slot', draft: 'Claim draft', done: 'Claim filed' };
  const Svg = (d, s = 22, sw = 1.8) => h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d }));
  const MIC = window.CIC_MicIcon;
  const MUTE = (off) => h('svg', { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('rect', { x: 9, y: 3, width: 6, height: 12, rx: 3 }), h('path', { d: 'M5 11a7 7 0 0 0 14 0M12 18v3' }), off && h('path', { d: 'M3 3l18 18' }));
  const HANGUP = h('svg', { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: 'M4 14c4-4 12-4 16 0l-2 3-3-1.5V13c-2-.7-4-.7-6 0v2.5L6 17z' }));

  function useSize(ref) {
    const [s, setS] = useState({ w: 390, h: 844 });
    useLayoutEffect(() => {
      const el = ref.current; if (!el) return;
      const m = () => setS({ w: el.clientWidth || 390, h: el.clientHeight || 844 }); m();
      const ro = new ResizeObserver(m); ro.observe(el); return () => ro.disconnect();
    }, []);
    return s;
  }

  /* ---------- subtitles ---------- */
  // The full line is always shown (never clipped). When it is taller than the box, it scrolls smoothly from the top
  // to the bottom at roughly speaking pace, with soft fades at both edges. Touching or scrolling hands control to the customer.
  function Subtitle({ text, sub, className }) {
    const box = useRef(null), [fade, setFade] = useState({ top: false, bot: false });
    const edges = () => { const el = box.current; if (!el) return; const max = el.scrollHeight - el.clientHeight; setFade({ top: el.scrollTop > 2, bot: max - el.scrollTop > 2 }); };
    useEffect(() => {
      const el = box.current; if (!el) return; let raf, start, stopped = false;
      el.scrollTop = 0; edges();
      const max = el.scrollHeight - el.clientHeight; if (max <= 2) return;
      const dur = Math.max(2500, (String(text).length / 15) * 1000), wait = 1400;   // about 15 characters a second, after a short pause
      const stop = () => { stopped = true; };
      el.addEventListener('touchstart', stop, { passive: true }); el.addEventListener('wheel', stop, { passive: true });
      const step = (t) => { if (stopped) return; if (!start) start = t; const k = Math.min(1, Math.max(0, (t - start - wait) / dur)); const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; el.scrollTop = e * (el.scrollHeight - el.clientHeight); edges(); if (k < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
      return () => { cancelAnimationFrame(raf); el.removeEventListener('touchstart', stop); el.removeEventListener('wheel', stop); };
    }, [text, sub]);
    return h('div', { ref: box, onScroll: edges, className: 'subt ' + (className || '') + (fade.top ? ' ft' : '') + (fade.bot ? ' fb' : ''), 'aria-live': 'polite' },
      text && h('div', { key: text, className: 'ai' }, text),
      sub && h('div', { className: 'me' }, sub));
  }

  /* ---------- journey tracker ---------- */
  function Journey({ claim, mode, entry }) {
    const vf = entry === 'video' || (claim && claim.entry === 'video');   // video survey flow (owner, 9 Dec 2026): the stepper starts at the video
    const all = ['Details', 'Video', 'Settlement', 'Documents', 'Done'], steps = vf ? all.slice(1) : all;
    let idx = 0;
    if (claim) {
      if (claim.raised) idx = 4;
      else if (claim.link_sent || claim.draft || mode === 'docs' || mode === 'draft' || mode === 'review') idx = 3;
      else if (claim.video === 'done' || claim.video === 'skipped' || claim.video === 'later') idx = 2;
      else if (claim.video === 'recording' || /video/.test(mode || '')) idx = 1;
    }
    if (vf) idx = Math.max(0, idx - 1);
    return h('ol', { className: 'journey', 'aria-label': 'Claim progress' }, steps.map((s, i) =>
      h('li', { key: s, className: i < idx ? 'done' : i === idx ? 'now' : '', 'aria-current': i === idx ? 'step' : undefined },
        h('i', null), h('span', null, s))));
  }

  /* ---------- video survey layer ---------- */
  // Top-down car with 8 arc segments around it: green once that side of the car has been filmed.
  function ZoneRing({ zones, next, size = 84 }) {
    const c = size / 2, r = c - 6, pt = (deg) => [c + r * Math.cos(deg * Math.PI / 180), c + r * Math.sin(deg * Math.PI / 180)];
    const arc = (mid) => { const [x0, y0] = pt(mid - 19), [x1, y1] = pt(mid + 19); return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
    const cw = size * .26, ch = size * .46;
    return h('svg', { className: 'zring', width: size, height: size, viewBox: `0 0 ${size} ${size}`, 'aria-hidden': true },
      ZONES.map(z => h('path', { key: z, d: arc(ZONE_ANG[z]), className: zones[z] ? 'z ok' : z === next ? 'z on' : 'z' })),
      h('rect', { className: 'zcar', x: c - cw / 2, y: c - ch / 2, width: cw, height: ch, rx: cw * .38 }),
      h('rect', { className: 'zglass', x: c - cw / 2 + 3, y: c - ch / 2 + ch * .2, width: cw - 6, height: ch * .17, rx: 2 }),
      h('rect', { className: 'zglass', x: c - cw / 2 + 3, y: c + ch * .2, width: cw - 6, height: ch * .12, rx: 2 }));
  }

  /* ---------- video survey layer: four guided steps ---------- */
  // 1 the car and its number plate, 2 the chassis number on the windshield, 3 the damage, 4 a walk all around the car.
  // Each step: Asha guides from the camera; the customer can tap Capture (or Done) themselves, or Skip, which counts as captured.
  const SHOTS = ['plate', 'chassis', 'damage', 'surround'];
  const SHOT = {
    plate: { short: 'Number plate', title: 'Car and number plate', hint: 'Point the camera at the number plate', box: [.9, .3], done: 'Number plate captured' },
    chassis: { short: 'Chassis no.', title: 'Chassis number', hint: 'On the windshield, driver side', box: [.66, .18], done: 'Chassis number captured' },
    damage: { short: 'Damage', title: 'The damage', hint: 'Come close to the damage and hold steady', box: [.82, .34], done: 'Damage captured' },
    surround: { short: 'Walk around', title: 'All around the car', hint: 'Walk slowly around the whole car', box: [.92, .4], done: 'Walk-around captured' },
  };
  window.CIC_SHOTS = { SHOTS, SHOT };
  const TICK = h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 3.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }));

  // Mic control that shows it is hearing you: the ring follows your voice; muted turns it red and says so.
  function MicBtn({ voice, muted, onMute, light }) {
    const ring = useRef(null);
    useEffect(() => {
      let raf; const loop = () => { const v = voice.current, lv = v && !muted ? Math.min(1, (v.levels().mic || 0) * 3.2) : 0; if (ring.current) ring.current.style.setProperty('--lv', lv.toFixed(3)); raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
    }, [muted]);
    return h('button', { ref: ring, className: 'micbtn' + (muted ? ' off' : '') + (light ? ' light' : ''), onClick: onMute, 'aria-label': muted ? 'Unmute' : 'Mute', 'aria-pressed': muted }, MUTE(muted));
  }

  function Survey({ claim, voice, caption, phase, muted, onMute, onCapture, onSkip, onLater, onCamError, onVideo, onBack }) {
    const root = useRef(null), vid = useRef(null), cam = useRef(null), rec = useRef(null), chunks = useRef([]);
    const { w, h: hh } = useSize(root);
    const [secs, setSecs] = useState(0), [toast, setToast] = useState(''), [flash, setFlash] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
    const shots = (claim && claim.shots) || {}, zones = (claim && claim.zones) || {};
    const next = SHOTS.find(k => !shots[k]), allDone = !next, idx = allDone ? 4 : SHOTS.indexOf(next);
    const nz = ZONES.filter(z => zones[z]).length;
    const prev = useRef(shots), nextRef = useRef(next); nextRef.current = next;
    useEffect(() => {   // a step was just captured (by Asha, a tap or Skip): confirm it on screen
      const k = SHOTS.find(x => shots[x] && !prev.current[x]); prev.current = shots;
      if (!k) return; setBusy(false);
      setToast(SHOT[k].done); setFlash(true);   // Skip is confirmed as captured too (owner, 9 Dec 2026)
      const a = setTimeout(() => setToast(''), 1700), b = setTimeout(() => setFlash(false), 1100); return () => { clearTimeout(a); clearTimeout(b); };
    }, [SHOTS.map(k => shots[k] || '').join()]);

    const grab = (W = 640) => { const v = vid.current; if (!v || !v.videoWidth) return null; const cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round(W * v.videoHeight / v.videoWidth); cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', 0.7); };
    useEffect(() => {
      let dead = false, tm, frame;
      (async () => {
        try { cam.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false }); }
        catch (e) { if (!dead) { setErr(e.name === 'NotAllowedError' ? 'The camera is not allowed on this page right now.' : 'The camera is not available on this device.'); onCamError(); } return; }
        if (dead) { cam.current.getTracks().forEach(t => t.stop()); return; }
        vid.current.srcObject = cam.current; vid.current.play().catch(() => {});
        try {
          const mt = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
          if (mt) { rec.current = new MediaRecorder(cam.current, { mimeType: mt, videoBitsPerSecond: 1500000 }); rec.current.ondataavailable = e => e.data.size && chunks.current.push(e.data); rec.current.start(1000); }
        } catch (e) {}
        tm = setInterval(() => setSecs(s => s + 1), 1000);
        // Show Asha what the camera sees, so she can guide like on a video call.
        // Owner, 9 Dec 2026: quick, smooth guidance. A fresh frame every 1.5 s; damage frames are kept for the assessment.
        frame = setInterval(() => { if (!voice.current || voice.current.isBusy()) return; const d = grab(); if (d) voice.current.sendFrame(d, true, nextRef.current === 'damage'); }, 1500);
      })();
      return () => {
        dead = true; clearInterval(tm); clearInterval(frame);
        if (rec.current && rec.current.state !== 'inactive') {
          const r = rec.current; r.onstop = () => { cam.current && cam.current.getTracks().forEach(t => t.stop()); onVideo(chunks.current.length ? URL.createObjectURL(new Blob(chunks.current, { type: r.mimeType || 'video/webm' })) : null); };
          r.stop();
        } else cam.current && cam.current.getTracks().forEach(t => t.stop());
      };
    }, []);

    const S = next ? SHOT[next] : SHOT.surround;
    const boxW = Math.round(w * S.box[0]), boxH = Math.round(hh * S.box[1]), boxTop = Math.round(hh * .46 - boxH / 2);
    const hint = allDone ? 'All four steps done' : next === 'surround' && nz ? `${nz} of 8 sides covered, keep going` : S.hint;
    const capture = () => { if (busy || !next) return; setBusy(true); onCapture(next, grab(960)); setTimeout(() => setBusy(false), 2500); };
    const skip = () => { if (busy || !next) return; setBusy(true); onSkip(next); setTimeout(() => setBusy(false), 2500); };
    const said = muted ? 'You are muted. Asha cannot hear you. Tap the mic to talk.' : (caption || hint);
    return h('div', { ref: root, className: 'survey layer' },
      h('video', { ref: vid, playsInline: true, muted: true, 'aria-label': 'Live camera' }),
      h('div', { className: 'vignette' }),
      !err && h('div', { className: 'hud' + (flash ? ' ok' : '') },
        h('div', { className: 'hudbox', style: { top: boxTop, height: boxH, left: (w - boxW) / 2, width: boxW, transition: 'all .45s ease' } },
          ['tl', 'tr', 'bl', 'br'].map(c => h('i', { key: c, className: 'corner ' + c, style: { [c[0] === 't' ? 'top' : 'bottom']: 0, [c[1] === 'l' ? 'left' : 'right']: 0 } })),
          h('div', { className: 'scan' }),
          h(Track, { video: vid, shot: Math.min(idx, 3), ok: flash, width: boxW, height: boxH })),
        h('div', { className: 'guide-lbl', style: { top: Math.max(118, boxTop - 50) } }, h('em', null, allDone ? '✓' : idx + 1), h('span', { key: hint }, hint))),
      h('div', { className: 'hud-top' },
        h('button', { className: 'back-btn', onClick: onBack, 'aria-label': 'Back' }, BACK),
        h('span', { className: 'rec' }, h('i'), 'REC ' + fmt(secs)),
        voice.current && voice.current.demo && h('span', { className: 'live demo' }, h('i'), 'Demo'),
        !err && next === 'surround' && h('div', { className: 'zcard', role: 'status', 'aria-label': `${nz} of 8 sides covered`, style: { position: 'static' } }, h(ZoneRing, { zones, next: ZONES.find(z => !zones[z]), size: 34 }), h('div', null, h('b', null, nz + ' / 8')))),
      !err && h('ol', { className: 'svy-rail', 'aria-label': 'Video steps' }, SHOTS.map((k, i) =>
        h('li', { key: k, className: shots[k] ? 'done' : k === next ? 'on' : '', 'aria-current': k === next ? 'step' : undefined }, h('i', null, shots[k] ? TICK : i + 1), h('span', null, SHOT[k].short)))),
      toast && h('div', { className: 'toast', role: 'status', style: { top: 112 } }, '✓ ' + toast),
      err && h('div', { className: 'cam-soft', role: 'status' }, h('i', null, Svg('M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 26)), h('b', null, 'The camera is not available'), h('span', null, err + ' You can skip each step, or do the video later.'), onLater && h('button', { className: 'solid', onClick: onLater }, 'Do the video later')),
      h('div', { className: 'dock' },
        h('div', { className: 'bubble' + (muted ? ' is-muted' : '') },
          h('div', { className: 'orbwrap' }, h(Orb, { phase: muted ? 'listening' : phase, getLevels: () => (voice.current ? voice.current.levels() : { mic: 0, ai: 0 }), size: 120 })),
          h('div', { className: 'bub-t' }, h('small', null, muted ? 'Muted' : phase === 'user' ? 'Listening to you' : phase === 'speaking' ? 'Asha is guiding you' : 'Asha'), h(Subtitle, { className: 'bub-sub', text: said })),
          h(MicBtn, { voice, muted, onMute })),
        h('div', { className: 'dock-btns' },
          h('button', { className: 'ghost', onClick: skip, disabled: allDone || busy }, 'Skip'),
          h('button', { className: 'prim shoot', onClick: capture, disabled: allDone || busy || !!err }, h('i', { className: 'shutter' }), next === 'surround' ? 'Done, I went around' : 'Capture ' + S.short.toLowerCase()))));
  }

  /* ---------- upload sheet ---------- */
  function UploadSheet({ doc, onDone, onLater }) {
    const [file, setFile] = useState(null), [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [ok, setOk] = useState(false);
    const cam = useRef(null), pick = useRef(null);
    const choose = (f) => { if (!f) return; if (f.size > 15 * 1024 * 1024) { alert('That file is too large. Please choose one under 15 MB.'); return; } setFile(f); setUrl(f.type.startsWith('image/') ? URL.createObjectURL(f) : ''); };
    const upload = () => { setBusy(true); setOk(true); onDone(file); };
    return h('div', { className: 'sheet light', role: 'dialog', 'aria-label': 'Upload ' + DOC_TITLE[doc] },
      h(Grab),
      h('h2', null, DOC_TITLE[doc]), h('p', { className: 'sub' }, DOC_HELP[doc]),
      h('div', { className: 'drop' + (file ? ' has' : '') },
        ok ? h('div', { className: 'okmark' }, Svg('M5 12l5 5 9-10', 30, 2.6)) :
        url ? h('img', { src: url, alt: 'Selected document' }) :
        file ? h('div', { className: 'fname' }, Svg('M7 3h8l4 4v14H7zM15 3v4h4', 28), h('span', null, file.name)) :
        h('div', { className: 'ph' }, Svg('M12 16V4M7 9l5-5 5 5M4 20h16', 30), h('span', null, 'No file yet'))),
      h('input', { ref: cam, type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onChange: e => choose(e.target.files[0]) }),
      h('input', { ref: pick, type: 'file', accept: 'image/*,application/pdf', hidden: true, onChange: e => choose(e.target.files[0]) }),
      !ok && h('div', { className: 'two' },
        h('button', { className: 'ghost', onClick: () => cam.current.click(), disabled: busy }, 'Take photo'),
        h('button', { className: 'ghost', onClick: () => pick.current.click(), disabled: busy }, 'Choose file')),
      !ok && h('button', { className: 'solid', disabled: !file || busy, onClick: upload }, busy ? 'Adding...' : 'Add document'),
      ok && h('p', { className: 'sub', style: { textAlign: 'center', margin: 0 } }, 'Added'),
      !ok && h('button', { className: 'link', onClick: onLater, disabled: busy }, "I do not have it right now"),
      );
  }

  /* ---------- car card (the car saved in the Acko app) ---------- */
  function CarCard({ vehicle, badge }) {
    const facts = [['Fuel', vehicle.fuel || (vehicle.added ? '' : 'Petrol')], ['Policy', vehicle.policy || (vehicle.added ? '' : 'Comprehensive')], ['Year', vehicle.year], ['No claim bonus', vehicle.ncb]].filter(f => f[1]);
    return h('div', { className: 'carx' },
      h('div', { className: 'carx-top' }, badge && h('span', { className: 'carx-badge' }, h('i', null), badge), h('img', { src: window.CIC_carImg(vehicle.model), alt: vehicle.model || 'Your car' }), h('i', { className: 'carx-shadow' })),
      h('div', { className: 'carx-bot' },
        h('div', { className: 'carx-name' }, h('b', null, vehicle.model), vehicle.variant && h('span', null, vehicle.variant)),
        h('div', { className: 'plate-in', 'aria-label': 'Registration ' + vehicle.reg }, h('em', null, h('u', null), 'IND'), h('b', null, vehicle.reg)),
        facts.length > 0 && h('dl', { className: 'carx-facts' }, facts.map(([k, v]) => h('div', { key: k }, h('dt', null, k), h('dd', null, v))))));
  }
  /* ---------- quick settlement offer (F23, F24) ---------- */
  function OfferSheet({ assess, onQuick, onStandard }) {
    const [busy, setBusy] = useState(false);
    const pick = (f) => { if (busy) return; setBusy(true); f(); };
    const pts = [['Experts review your video', 'They work out a fair repair estimate from what you filmed.'], ['Money to your bank', 'The approved amount is transferred to your bank account.'], ['Repair at your own time', 'At any garage you like, whenever it suits you.']];
    return h('div', { className: 'sheet light tall', role: 'dialog', 'aria-label': 'Quick settlement offer' },
      h(Grab), assess && assess.severity && h(AssessMini, assess), h('span', { className: 'chip' }, 'An option for you'), h('h2', null, 'Quick settlement'), h('p', { className: 'sub' }, 'A money settlement instead of a garage repair. Are you comfortable with this option?'),
      h('div', { className: 'pts' }, pts.map(([t, d], i) => h('div', { key: t, className: 'pt', style: { animationDelay: 0.15 + i * 0.12 + 's' } }, h('i', null, Svg('M5 12l5 5 9-10', 16, 2.6)), h('div', null, h('b', null, t), h('small', null, d))))),
      h('button', { className: 'solid', disabled: busy, onClick: () => pick(onQuick) }, 'Yes, I am comfortable with this'),
      h('button', { className: 'ghost', disabled: busy, onClick: () => pick(onStandard) }, 'No, repair it at a network garage'),
      h('p', { className: 'fine' }, 'You can also just tell Asha.'));
  }

  /* ---------- the garage recommendation (F16, F29, F30): one garage, a real pitch, never a list ---------- */
  const PIN = 'M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z';
  function GarageCard({ g, tag }) {
    return h('div', { className: 'gpick' }, h('i', null, Svg('M3 10l9-6 9 6v10H3zM9 20v-6h6v6', 22, 1.8)),
      h('div', null, h('b', null, g.name), h('small', null, [g.area, g.tier].filter(Boolean).join(' · ')), h('small', { className: 'gbrand' }, [g.brand, g.partner].filter(Boolean).join(' · '))), tag && h('span', { className: 'gtag' }, tag));
  }
  // Step 7: share the current location (phone GPS), or type the area. Only a label is kept, never coordinates.
  function LocationSheet({ onShare }) {
    const [gps, setGps] = useState(''), [addr, setAddr] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
    const getGps = () => {
      if (!navigator.geolocation) { setGps('none'); setMsg('Location is not available here. Please type your address.'); return; }
      setGps('wait'); setMsg('Finding your location...');
      navigator.geolocation.getCurrentPosition(() => { setGps('ok'); setMsg(''); }, () => { setGps('none'); setMsg('We could not get your location. Please type your address.'); }, { timeout: 8000, maximumAge: 60000 });
    };
    const step2 = gps === 'ok' || gps === 'none';
    const send = () => { if (busy || addr.trim().length < 3) return; setBusy(true); onShare(addr.trim(), gps === 'ok'); };
    return h('div', { className: 'sheet light', role: 'dialog', 'aria-label': 'Share your location' },
      h(Grab), h('span', { className: 'chip' }, h('span', { className: 'locchip' }, Svg(PIN, 13, 2), 'Garages near you')), h('h2', null, 'Where are you right now?'),
      h('p', { className: 'sub' }, step2 ? 'Now type your address. Asha is waiting quietly.' : 'First share your current location, then type your address.'),
      gps === 'ok'
        ? h('div', { className: 'locok', role: 'status' }, h('i', null, Svg('M5 12l5 5 9-10', 14, 2.6)), 'Current location shared')
        : !step2 && h('button', { className: 'solid', disabled: gps === 'wait', onClick: getGps }, gps === 'wait' ? 'Finding you...' : 'Share my current location'),
      msg && h('p', { className: 'fine', role: 'status' }, msg),
      !step2 && gps !== 'wait' && h('button', { className: 'link', onClick: () => setGps('none') }, 'Type my address instead'),
      step2 && h('label', { className: 'fld' }, h('small', null, 'Your address'), h('input', { value: addr, autoFocus: true, onChange: e => setAddr(e.target.value.slice(0, 110)), onKeyDown: e => { if (e.key === 'Enter') send(); }, placeholder: 'House or flat, street, area', 'aria-label': 'Your address' })),
      step2 && h('button', { className: 'solid', disabled: busy || addr.trim().length < 3, onClick: send }, 'Continue'),
      h('p', { className: 'fine' }, 'Asha is not listening while you type. She carries on when you tap Continue.'));
  }
  // Step 8a: the nearest recommended network garage of the car's brand (sample data for this prototype).
  function GarageRecoSheet({ garage, onYes, onMore }) {
    const [busy, setBusy] = useState(false);
    const pick = (f) => { if (busy) return; setBusy(true); f(); };
    const pts = [['Acko follows up on the repair', 'And you can track it live.'], ['Priority service, genuine parts', 'With an Acko warranty on the work.']];
    return h('div', { className: 'sheet light', role: 'dialog', 'aria-label': 'Recommended garage' },
      h(Grab), h('span', { className: 'chip' }, h('span', { className: 'locchip' }, Svg(PIN, 13, 2), 'Nearest to you')), h('h2', null, 'Recommended garage'),
      garage && h(GarageCard, { g: garage, tag: 'Nearest' }),
      h('div', { className: 'pts' }, pts.map(([t, d], i) => h('div', { key: t, className: 'pt', style: { animationDelay: 0.15 + i * 0.12 + 's' } }, h('i', null, Svg('M5 12l5 5 9-10', 16, 2.6)), h('div', null, h('b', null, t), h('small', null, d))))),
      h('button', { className: 'solid', disabled: busy, onClick: () => pick(onYes) }, 'Yes, choose this garage'),
      h('button', { className: 'ghost', disabled: busy, onClick: () => pick(onMore) }, 'Show me other garages'),
      h('p', { className: 'fine' }, 'You can also just tell Asha. Sample garages for this prototype.'));
  }
  // Step 8: choose one of the Acko network garages (sample data for this prototype).
  function GarageListSheet({ garages, brand, onPick }) {
    const [sel, setSel] = useState(null), [busy, setBusy] = useState(false);
    const go = () => { if (busy || !sel) return; setBusy(true); onPick(sel); };
    const pts = [['Acko follows up on the repair', 'And you can track it live.'], ['Priority service, genuine parts', 'With an Acko warranty on the work.']];
    return h('div', { className: 'sheet light tall', role: 'dialog', 'aria-label': 'Choose a network garage' },
      h(Grab), h('span', { className: 'chip' }, h('span', { className: 'locchip' }, Svg(PIN, 13, 2), 'Near you')), h('h2', null, brand ? 'Other ' + brand + ' garages' : 'Other network garages'), brand && h('p', { className: 'sub' }, 'Only ' + brand + ' service garages, for your car.'),
      h('div', { className: 'lopts', role: 'radiogroup', 'aria-label': 'Network garages' }, (garages || []).map(g => h('button', { key: g.id, className: 'lopt' + (sel === g.name ? ' on' : ''), role: 'radio', 'aria-checked': sel === g.name, onClick: () => setSel(g.name) },
        h('i', null), h('div', null, h('b', null, g.name, g.id === 'g1' && h('span', { className: 'gnear' }, 'Nearest')), h('small', null, g.area + ' · ' + g.tier), h('em', null, g.brand ? g.brand + ' · ' + g.partner : g.partner))))),
      h('div', { className: 'pts' }, pts.map(([t, d], i) => h('div', { key: t, className: 'pt', style: { animationDelay: 0.15 + i * 0.12 + 's' } }, h('i', null, Svg('M5 12l5 5 9-10', 16, 2.6)), h('div', null, h('b', null, t), h('small', null, d))))),
      h('button', { className: 'solid', disabled: !sel || busy, onClick: go }, sel ? 'Choose ' + sel : 'Pick a garage'),
      h('p', { className: 'fine' }, 'You can also just tell Asha. Sample garages for this prototype.'));
  }
  /* ---------- complimentary pickup (F17) and the pickup day (F32): within the next seven days ---------- */
  function PickupOfferSheet({ garage, tow, onPickup, onDrop }) {
    const [busy, setBusy] = useState(false);
    const pick = (f) => { if (busy) return; setBusy(true); f(); };
    return h('div', { className: 'sheet light', role: 'dialog', 'aria-label': 'Complimentary pickup' },
      h(Grab), garage && garage.name && h(GarageCard, { g: { tier: 'Network garage', partner: 'Acko partner', ...garage }, tag: 'Chosen' }), h('h2', null, tow ? 'Free towing to the garage' : 'Free pickup or self-drop?'),
      h('p', { className: 'sub' }, tow ? "Your car can't be driven, so we can tow it to the garage, free of charge." : 'We can pick your car up and take it to the garage, free of charge. Or you can drop it yourself.'),
      h('button', { className: 'solid', disabled: busy, onClick: () => pick(onPickup) }, tow ? 'Book free towing' : 'Free pickup'),
      h('button', { className: 'ghost', disabled: busy, onClick: () => pick(onDrop) }, tow ? "I'll arrange it myself" : "I'll drop it myself"));
  }
  // Two-hour slots (owner, 8 Dec 2026). The day comes first; a slot already gone today is greyed out.
  const PICK_SLOTS = ['9 - 11 AM', '11 AM - 1 PM', '1 - 3 PM', '3 - 5 PM', '5 - 7 PM'];
  const slotTxt = (x) => x.replace(' - ', ' – ');
  function PickupDaySheet({ days, tow, onPick }) {
    const [d, setD] = useState(null), [t, setT] = useState(null), [busy, setBusy] = useState(false);
    const slots = (d !== null && days[d] && days[d].slots) || PICK_SLOTS.map(l => ({ label: l, free: true }));
    useEffect(() => { if (t && !slots.some(x => x.label === t && x.free)) setT(null); }, [d]);
    const go = () => { if (busy || d === null || !t) return; setBusy(true); onPick(days[d].label, t); };
    return h('div', { className: 'sheet light', role: 'dialog', 'aria-label': tow ? 'Choose a towing slot' : 'Choose a pickup slot' },
      h(Grab), h('h2', null, tow ? 'Choose a towing slot' : 'Choose a pickup slot'), h('p', { className: 'sub' }, 'Any day in the next week, and a two-hour slot. Tap below, or tell Asha.'),
      h('div', { className: 'sdays wide', role: 'radiogroup', 'aria-label': 'Pickup day' }, (days || []).map((x, i) => { const [w, dt] = x.label.split(', '); return h('button', { key: x.id, role: 'radio', 'aria-checked': i === d, className: 'sday' + (i === d ? ' on' : ''), onClick: () => setD(i) }, h('small', null, w), h('b', null, dt)); })),
      h('div', { className: 'sslots twohr', role: 'radiogroup', 'aria-label': 'Two-hour slot' }, slots.map(x => h('button', { key: x.label, role: 'radio', 'aria-checked': t === x.label, disabled: !x.free, className: 'sslot' + (t === x.label ? ' on' : ''), onClick: () => setT(t === x.label ? null : x.label) }, slotTxt(x.label)))),
      h('button', { className: 'solid', disabled: d === null || !t || busy, onClick: go }, d === null ? 'Choose a day' : !t ? 'Choose a time slot' : (tow ? 'Book towing: ' : 'Book pickup: ') + days[d].label.split(', ')[0] + ', ' + slotTxt(t)));
  }

  /* ---------- preliminary damage assessment (from the video; the claim handler confirms it) ---------- */
  const SEV = { minor: ['Minor damage', 'Looks like surface damage'], major: ['Major damage', 'Needs a closer, in-person look'], unclear: ['Video received', 'Saved on your claim'] };
  const sevKey = (a) => (a.unclear ? 'unclear' : a.severity || 'minor');
  function AssessMini(a) {
    const k = sevKey(a);
    return h('div', { className: 'amini ' + k }, h('i', null), h('b', null, SEV[k][0]), h('span', null, (a.parts && a.parts.length ? a.parts.join(', ') : SEV[k][1])));
  }


  // Small preview of an uploaded image, kept with the chat history so the customer can view it later.
  const makeThumb = (file) => new Promise((res) => {
    if (!file || !file.type || !file.type.startsWith('image/')) return res('');
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { try { const k = Math.min(1, 520 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/jpeg', 0.6)); } catch (e) { res(''); } URL.revokeObjectURL(url); };
    img.onerror = () => { URL.revokeObjectURL(url); res(''); }; img.src = url;
  });

  /* ---------- helpers ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDT = (v) => { const d = new Date(v); if (isNaN(d)) return ''; const h12 = d.getHours() % 12 || 12; return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}, ${h12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`; };
  // Best guess of when it happened from what the customer said ("today", "yesterday", "10 Feb"); they can edit it.
  const guessWhen = (when) => {
    const now = new Date(), w = String(when || '').toLowerCase();
    if (/day before|2 days/.test(w)) now.setDate(now.getDate() - 2);
    else if (/yesterday|last night/.test(w)) now.setDate(now.getDate() - 1);
    else if (w && !/now|today|just|few minutes|this morning|tonight|an hour/.test(w)) { const d = new Date(w + (/\d{4}/.test(w) ? '' : ' ' + now.getFullYear())); if (!isNaN(d) && d <= now) { d.setHours(now.getHours(), now.getMinutes()); return toLocalInput(d); } }
    now.setMinutes(now.getMinutes() - (/just|now|few minutes/.test(w) ? 5 : 0));
    return toLocalInput(now);
  };
  const IC = {
    doc: 'M7 3h8l4 4v14H7zM15 3v4h4', car: 'M5 16l1.5-5h11L19 16M5 16v3h2v-2h10v2h2v-3M5 16h14', pin: 'M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 4-6 8-6s7 2 8 6', cal: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4', heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.500-7 10-7 10z', bolt: 'M13 3L5 13h6l-1 8 8-10h-6z', edit: 'M4 20l4-1 11-11-3-3L5 16z',
    tick: 'M5 12l5 5 9-10', up: 'M12 16V4M7 9l5-5 5 5M4 20h16', shield: 'M12 3l7 3v6c0 4.500-3 8-7 9-4-1-7-4.500-7-9V6z',
  };

  /* ---------- the insured car (V01): confirmed right after the story, before any other question ---------- */
  function VehicleSheet({ vehicle, onYes, onAdd }) {
    const [busy, setBusy] = useState(false);
    const pick = (f) => { if (busy) return; setBusy(true); f(); };
    return h('div', { className: 'sheet light', role: 'dialog', 'aria-label': 'Is this the car?' },
      h(Grab), h('h2', null, 'Is this the car?'), h('p', { className: 'sub' }, 'The car on your Acko policy. Tell Asha, or tap below.'),
      h(CarCard, { vehicle, badge: 'Insured with Acko' }),
      h('button', { className: 'solid', disabled: busy, onClick: () => pick(onYes) }, 'Yes, this is my car'),
      // "Add a new car" (owner, 9 Dec 2026): no flow behind it for now; the claim carries on as normal.
      onAdd && h('button', { className: 'ghost addcar', disabled: busy, onClick: () => pick(onAdd) }, h('span', { 'aria-hidden': true }, '+'), ' Add a new car'));
  }

  /* ---------- NCB note before the claim (owner, 9 Dec 2026; Figma "Know how your NCB gets impacted before you claim") ---------- */
  function NcbSheet({ ncb, onYes, onNo }) {
    const [busy, setBusy] = useState(false), [more, setMore] = useState(false);
    const pick = (f) => { if (busy) return; setBusy(true); f(); };
    return h('div', { className: 'sheet light ncb', role: 'dialog', 'aria-label': 'How your NCB is affected' },
      h(Grab),
      h('div', { className: 'ncb-ic', 'aria-hidden': true }, Svg(IC.shield, 34, 1.6)),
      h('h2', null, 'Know how ', h('em', null, 'your NCB gets impacted'), ' before you claim'),
      h('div', { className: 'ncb-card' },
        h('b', null, 'You will lose the ' + (ncb ? ncb + ' ' : '') + 'NCB discount on your upcoming renewal'),
        h('p', null, 'Your NCB discount is affected ', h('strong', null, 'only after your claim is settled,'), ' not when you report it.'),
        more ? h('p', { className: 'ncb-more' }, 'No Claim Bonus (NCB) is the discount you get at renewal for every year you do not make a claim.')
          : h('button', { className: 'ncb-link', type: 'button', onClick: () => setMore(true) }, 'What is No Claim Bonus and how does it work?')),
      h('button', { className: 'solid ncb-go', disabled: busy, onClick: () => pick(onYes) }, 'Report a claim'),
      h('button', { className: 'link', disabled: busy, onClick: () => pick(onNo) }, "I don't want to report a claim"));
  }

  /* ---------- "Is that right?" (F03, F04): the summary on screen, before the video ---------- */
  const carPlace = (c) => c.car_where === 'garage' ? 'At a garage' + (c.garage_name ? ' (' + c.garage_name + ')' : '') : c.car_where === 'with_me' ? 'With me' + (c.drivable === 'no' ? ' · needs towing' : c.drivable === 'yes' ? ' · drivable' : '') : '';
  const OTHER = { yes: 'Yes', no: 'No, it hit something', unsure: 'Not sure' };
  const nextText = (c) => c.settlement === 'quick' ? 'Quick settlement to your bank' : c.garage ? c.garage + (c.pickup && c.pickup.mode === 'pickup' ? (c.drivable === 'no' ? ' · free towing ' : ' · free pickup ') + c.pickup.day + (c.pickup.time ? ', ' + c.pickup.time.toLowerCase() : '') : ' · you drop the car') : 'Repair at a network garage';
  const DRIVE = { yes: 'Yes', no: 'No', unsure: 'Not sure' };
  // The last confirmation on screen, after the licence and RC are in: everything at a glance, then raise the claim.
  function SummarySheet({ claim, when, onWhen, onYes, onEdit, noVoice }) {
    const [busy, setBusy] = useState(false);
    const Row = (icon, k, val, extra) => val ? h('div', { className: 'srow', key: k }, h('i', null, Svg(IC[icon], 18, 1.8)), h('div', null, h('small', null, k), h('span', null, val)), extra || null) : null;
    const Sec = (title, section, kids) => h('section', { className: 'ssec', key: title }, h('header', null, h('h3', null, title), noVoice ? null : h('button', { className: 'edit', onClick: () => onEdit(section), 'aria-label': 'Change ' + title }, Svg(IC.edit, 14, 2), 'Change')), kids);
    const dtRow = h('div', { className: 'srow', key: 'when' }, h('i', null, Svg(IC.cal, 18, 1.8)), h('div', null, h('small', null, 'Date and time of incident'), h('span', null, fmtDT(when))),
      h('label', { className: 'dtedit' }, 'Change', h('input', { type: 'datetime-local', value: when, max: toLocalInput(new Date()), onChange: e => e.target.value && onWhen(e.target.value), 'aria-label': 'Date and time of the incident' })));
    const go = () => { if (busy) return; setBusy(true); onYes(); };
    return h('div', { className: 'sheet light pg', role: 'dialog', 'aria-label': 'Check and file your claim' },
      h('div', { className: 'pg-h' }, h(Grab), h('h2', null, 'Check and file your claim'), h('p', { className: 'sub' }, noVoice ? 'This is everything Asha noted on your call.' : 'This is everything Asha noted. Tell her, or tap below.')),
      h('div', { className: 'pg-b' },
        h(CarCard, { vehicle: claim.vehicle, badge: 'Confirmed by you' }),
        Sec('What happened', 'incident', [Row('doc', 'Story', claim.what_happened), Row('doc', 'How it happened', claim.how), Row('bolt', 'Damage', claim.damage_desc), dtRow]),
        Sec('Details', 'details', [Row('car', 'Another vehicle or person involved', OTHER[claim.other_vehicle]), Row('heart', 'Anyone seriously hurt', claim.injuries === 'yes' ? 'Yes' : claim.injuries === 'no' ? 'No' : ''), Row('user', 'Was anyone driving', DRIVER[claim.driver]), Row('car', 'Can the car be driven', DRIVE[claim.drivable])]),
        h('section', { className: 'ssec', key: 'next' }, h('header', null, h('h3', null, 'What happens next')), Row('shield', 'Your choice', nextText(claim)), Row('tick', 'Documents', 'Driving licence and RC, from your Acko app'))),
      h('div', { className: 'pg-f' },
        h('button', { className: 'solid', disabled: busy, onClick: go }, 'Yes, file my claim'),
        noVoice ? null : h('button', { className: 'link', onClick: () => onEdit('any') }, 'Something needs changing')));
  }

  /* ---------- the document link (F18): licence and RC, after the claim is reported ---------- */
  function DocsSheet({ claim, onPick, onClose, inCall }) {
    const rows = [['dl_owner', 'Driving licence', 'Of the person who was driving'], ['rc', 'Registration Certificate (RC)', 'Of your car']];
    const all = claim.docs.rc && claim.docs.dl_owner;
    return h('div', { className: 'sheet light', role: 'dialog', 'aria-label': 'Upload your driving licence and RC' },
      h(Grab), h('h2', null, 'Upload your licence and RC'),
      h('p', { className: 'sub' }, all ? 'Both are added.' : 'Tap each document, then take a photo or choose a file.'),
      rows.map(([d, t, sub]) => h('button', { key: d, className: 'docbtn' + (claim.docs[d] ? ' ok' : ''), onClick: () => !claim.docs[d] && onPick(d), 'aria-label': t + (claim.docs[d] ? ', uploaded' : ', upload') },
        h('i', null, Svg(claim.docs[d] ? IC.tick : IC.doc, 20, 2)), h('div', null, h('b', null, t), h('small', null, claim.docs[d] ? 'Uploaded' : sub)), !claim.docs[d] && h('span', { className: 'upl' }, Svg(IC.up, 14, 2), 'Upload file'))),
      h('button', { className: all ? 'solid' : 'link', onClick: onClose }, all ? 'Done' : inCall ? "I can't upload now" : 'Later'));
  }
  /* ---------- step 11: can't upload now, saved as a draft (uploaded later, then review and file) ---------- */
  function DraftPanel({ claim, onUpload, onHome }) {
    const n = (claim.docs.rc ? 1 : 0) + (claim.docs.dl_owner ? 1 : 0), vid = claim.video_later && claim.video !== 'done';
    return h('div', { className: 'sheet light', role: 'dialog', 'aria-label': 'Claim saved as draft' },
      h(Grab), h('div', { className: 'draft-ic' }, Svg(IC.doc, 30, 1.8)),
      h('h2', { style: { textAlign: 'center' } }, 'Your claim is saved as a draft'),
      h('p', { className: 'sub', style: { textAlign: 'center' } }, vid
        ? (n < 2 ? 'Upload your driving licence and RC, then finish the short video of your car whenever you are free. ' + n + ' of 2 added.' : 'Your licence and RC are already in your Acko app. Finish the short video of your car whenever you are free, from Claims.')
        : 'Upload your driving licence and RC whenever you are ready. Then check the details and file your claim. ' + n + ' of 2 added.'),
      n < 2 && h('button', { className: 'solid', onClick: onUpload }, 'Upload now'),
      onHome && h('button', { className: 'link', onClick: onHome }, 'Back to claims'));
  }

  /* ---------- registered ---------- */
  const SHIELD_DRAW = (size) => h('svg', { className: 'shield-draw', width: size, height: size, viewBox: '0 0 28 28', fill: 'none', 'aria-hidden': true },
    h('path', { className: 'sd-fill', d: 'M14 3.5L22 6.5V13C22 18 18.5 22 14 24.5C9.5 22 6 18 6 13V6.5Z' }),
    h('path', { className: 'sd-line', pathLength: 1, d: 'M14 3.5L22 6.5V13C22 18 18.5 22 14 24.5C9.5 22 6 18 6 13V6.5Z' }),
    h('path', { className: 'sd-tick', pathLength: 1, d: 'M10.2 13.8L13 16.6L18 10.8' }));
  window.CIC_ShieldDraw = SHIELD_DRAW;
  function DonePanel({ claim, when, videoUrl, onHome, onChat, onTrack, onDocs, shown }) {
    const [loading, setLoading] = useState(!shown.current), [copied, setCopied] = useState(false), [msg, setMsg] = useState('');
    useEffect(() => { if (!loading) return; const t = setTimeout(() => { shown.current = true; setLoading(false); }, 3200); return () => clearTimeout(t); }, []);
    const reported = useRef(fmtDT(new Date())).current, v = claim.vehicle;
    const copy = () => { try { navigator.clipboard.writeText(claim.claim_id); } catch (e) {} setCopied(true); setTimeout(() => setCopied(false), 1600); };
    const soon = (t) => { setMsg(t); setTimeout(() => setMsg(''), 2200); };
    if (loading) return h('div', { className: 'sheet light proc', role: 'dialog', 'aria-label': 'Registering your claim' },
      h('div', { className: 'regload' }, SHIELD_DRAW(96)),
      h('h2', { style: { textAlign: 'center', margin: 0 } }, 'Your claim is being processed'),
      h('p', { className: 'sub', style: { textAlign: 'center' } }, 'This may take some time. Do not press back or close the app.'));
    const sv = claim.settlement === 'survey' && claim.survey && claim.survey.slot;
    const pk = claim.settlement !== 'quick' && claim.pickup && claim.pickup.mode === 'pickup' && claim.pickup.day ? claim.pickup : null, tow = claim.drivable === 'no';
    const pkWhen = pk ? pk.day + (pk.time ? ' · ' + slotTxt(pk.time) : '') : '';
    // Pickup or towing (owner, 9 Dec 2026): the slot and the next steps Asha says right after filing.
    const pkSteps = pk ? [[tow ? 'A tow truck comes for your car' : 'Acko picks up your car', pkWhen + ' · to ' + (claim.garage || 'the garage'), 'Booked'], ['Our claim handler reviews your claim', 'While your car goes to the garage.', 'Now'], ['Approve the repair estimate', 'Once it is shared with you, approve it and the repair starts.', 'Next'], ['Repair and updates', 'We keep you posted until your car is ready.', '']] : null;
    const steps = pkSteps || (sv ? [['Survey executive visits', claim.survey.slot + ' · ' + claim.survey.location.replace(/^Home:\s*/, ''), 'Booked'], ['A claims expert reviews the survey', 'And approves the claim.', 'After the visit'], ['Repair and settlement', 'The cost breakdown is shared and the claim is settled.', '']] : [['A claims expert reviews everything', claim.video === 'done' ? 'Including your walk-around video, and approves the claim.' : 'And approves the claim.', 'Now'], ['Cost breakdown is shared', claim.settlement === 'quick' ? 'The approved amount is shared with you.' : 'The repair estimate is shared with you.', 'After approval'], ['The claim is settled', claim.settlement === 'quick' ? 'The amount goes to your bank. Repair whenever it suits you.' : 'Your car is repaired and the claim is closed.', '']]);
    const docsN = (claim.docs.rc ? 1 : 0) + (claim.docs.dl_owner ? 1 : 0);
    const type = claim.settlement === 'quick' ? 'Quick settlement' : pk ? (tow ? 'Garage repair · free towing' : 'Garage repair · free pickup') : 'Garage repair';
    const tip = sv ? 'Survey booked: ' + claim.survey.slot + '. Please keep the car there.' : claim.settlement === 'quick' ? 'Our claim handler evaluates the damage, works out the settlement and takes the claim to closure.' : claim.car_where === 'garage' ? 'Our surveyor will inspect the car at ' + (claim.garage_name || 'the garage') + '.' : claim.garage === 'own' ? 'The full list of cashless garages near you is sent to your phone.' : claim.garage ? (pk ? "We'll send you the details, and a reminder before we come." : 'Garage: ' + claim.garage + '. Details and directions are sent to your phone.') : 'Repair the car whenever it suits you, at any garage.';
    return h('div', { className: 'sheet light pg done', role: 'dialog', 'aria-label': 'Claim filed' },
      h('div', { className: 'pg-h dn-h' }, h(Grab)),
      h('div', { className: 'pg-b dn' },
        h('div', { className: 'dn-hero' },
          h('div', { className: 'checkwrap' }, h('svg', { viewBox: '0 0 52 52', width: 72, height: 72, 'aria-hidden': true }, h('circle', { className: 'ck-c', cx: 26, cy: 26, r: 24 }), h('path', { className: 'ck-p', d: 'M15 27l8 8 15-17' }))),
          h('h2', null, 'Your claim has been filed'), h('span', { className: 'rev' }, h('i', null), 'Under review')),
        h('div', { className: 'idcard' },
          h('div', { className: 'idrow' }, h('div', null, h('small', null, 'Claim number'), h('b', null, claim.claim_id)), h('button', { className: 'copy', onClick: copy, 'aria-label': 'Copy claim number' }, copied ? 'Copied' : 'Copy')),
          h('div', { className: 'idgrid' }, h('div', null, h('small', null, 'Vehicle'), h('span', null, v.model + ' · ' + v.reg)), h('div', null, h('small', null, 'Filed on'), h('span', null, reported)), h('div', null, h('small', null, 'Claim type'), h('span', null, type)), h('div', null, h('small', null, 'Incident'), h('span', null, fmtDT(when) || '')))),
        pk && h('div', { className: 'idcard pkcard', role: 'group', 'aria-label': tow ? 'Free towing booked' : 'Free pickup booked' },
          h('div', { className: 'idrow' }, h('div', null, h('small', null, tow ? 'Free towing booked' : 'Free pickup booked'), h('b', null, pkWhen)), h('span', { className: 'pkok' }, Svg(IC.tick, 14, 2.6), 'Booked')),
          h('div', { className: 'idgrid' }, h('div', null, h('small', null, 'Pickup from'), h('span', null, claim.location || 'Your address')), h('div', null, h('small', null, 'Garage'), h('span', null, claim.garage || 'Network garage')))),
        h('button', { className: 'docsrow' + (docsN === 2 ? ' ok' : ''), onClick: onDocs, 'aria-label': docsN === 2 ? 'Licence and RC uploaded' : 'Upload your driving licence and RC' },
          h('i', null, Svg(docsN === 2 ? IC.tick : IC.up, 20, 2)), h('div', null, h('b', null, docsN === 2 ? 'Licence and RC on file' : 'Upload your licence and RC'), h('small', null, docsN === 2 ? 'From your Acko app. Nothing else needed.' : docsN + ' of 2 added · takes a minute')), docsN < 2 && h('span', { className: 'upl' }, 'Open')),
        h(CarCard, { vehicle: v }),
        h('div', { className: 'next' }, h('h3', null, 'What happens next?'),
          h('ol', null, steps.map(([t, d, tag], i) => h('li', { key: t, style: { animationDelay: .1 + i * .12 + 's' } }, h('i', null, i + 1), h('div', null, h('b', null, t), h('small', null, d), tag && h('em', null, tag)))))),
        h('div', { className: 'tip' }, h('i', null, Svg(IC.car, 18, 1.8)), h('span', null, tip)),
        videoUrl && h('video', { className: 'vidprev', src: videoUrl, controls: true, playsInline: true, 'aria-label': 'Your video survey' }),
        ),
      h('div', { className: 'pg-f' },
        msg && h('div', { className: 'soon', role: 'status' }, msg),
        h('button', { className: 'solid', onClick: onTrack }, 'Track my claim'),
        h('div', { className: 'linkrow' }, h('button', { className: 'link', onClick: onChat }, 'View conversation'), h('button', { className: 'link', onClick: onHome }, 'Back to home'))));
  }

  /* ---------- check-ins when the customer goes quiet on a screen (owner, 9 Dec 2026) ---------- */
  // Asha asks for that screen's choice or confirmation, in fresh words. She never decides, saves or files anything for them.
  const CHECK = {
    ncb: ["Shall we go ahead with the claim? Just say yes, or tap 'Report a claim'.", 'Take your time. Would you like to go ahead and report the claim?', "I'm right here. Just tell me if you'd like to go ahead."],
    vehicle: ["Is this your car? Just say yes, or tap 'Yes, this is my car' on your screen.", 'Take your time. Is the car on your screen the right one? If it is a different car, you can tap Add a new car.', "I'm right here. Just confirm your car on the screen whenever you're ready."],
    review: ['Have you had a chance to check the details on your screen? Shall I file your claim?', "Take your time. If everything looks right, just say yes, or tap 'Yes, file my claim'.", "I'm right here. Tell me if anything needs changing, or say yes to file your claim."],
    offer_quick: ['Would you like to go with the quick settlement? Just tell me, or tap an option on your screen.', 'Take your time. Quick settlement to your bank, or a repair at a network garage. Which would you prefer?', "I'm right here. Just pick an option on your screen whenever you're ready."],
    garage_reco: ['Shall I go with this garage? You can tap it on your screen, or ask me for other options.', 'Take your time. Does this garage work for you, or would you like to see others?', "I'm right here. Just choose on your screen whenever you're ready."],
    garage_list: ['Which garage would you like? Just tap one on your screen, or tell me.', 'Take your time. Pick any garage from the list on your screen.', "I'm right here. Just choose a garage whenever you're ready."],
    pickup_offer: ['Would you like the free pickup, or would you rather drop the car yourself?', 'Take your time. Just tap pickup or self-drop on your screen, or tell me.', "I'm right here. Just choose on your screen whenever you're ready."],
    pickup_offer_tow: ['Shall I book the free towing, or would you rather arrange it yourself?', 'Take your time. Just tap an option on your screen, or tell me.', "I'm right here. Just choose on your screen whenever you're ready."],
    pickup_slot: ['Which day and two-hour slot works for you? Just pick one on your screen, or tell me.', 'Take your time. Choose a day first, then a time slot, on your screen.', "I'm right here. Just pick a slot whenever you're ready."],
    docs: ["Whenever you're ready, tap the driving licence or the RC on your screen to upload it.", 'Take your time. Tap each document, then take a photo or choose a file.', "I'm right here. Just tap a document on your screen, or tell me if you can't upload them now."],
    video_offer: ["Shall we start the video? Just tell me when you're ready.", 'Take your time. Say yes whenever you are ready for the video.', "I'm right here whenever you're ready."],
    video: ["Take your time. You can tap Capture, or Skip if you can't do this step.", 'Are you still there? Just point the camera at the car, or tap Skip.', "I'm right here whenever you're ready."],
  };
  const WAIT = { review: [20000, 40000, 65000], docs: [15000, 30000, 50000] };
  function checkInFor(step, k, tow) {
    const lines = CHECK[step === 'pickup_offer' && tow ? 'pickup_offer_tow' : step]; if (!lines || !lines[k]) return null;
    return { line: lines[k], wait: (WAIT[step] || [12000, 25000, 45000])[k] };
  }

  /* ---------- the session ---------- */
  function Session({ language, name, returning, resume, entry, carry, onExit }) {
    const [claim, setClaim] = useState(null), [ui, setUi] = useState({ mode: 'talk' }), [phase, setPhase] = useState('connecting'), [when, setWhen] = useState(''), [pickDoc, setPickDoc] = useState(null), [docsOpen, setDocsOpen] = useState(false), [min, setMin] = useState(false);
    const [lines, setLines] = useState([]), [err, setErr] = useState(''), [ended, setEnded] = useState(false), [muted, setMuted] = useState(false), [secs, setSecs] = useState(0);
    const [videoUrl, setVideoUrl] = useState(null), [leave, setLeave] = useState(false), [joinI, setJoinI] = useState(0);
    // Calm phase changes: brief flickers (noise, quick listening/thinking flips) never reach the screen.
    const phaseT = useRef(null), phaseNow = useRef('connecting');
    const setPhaseCalm = (p) => {
      clearTimeout(phaseT.current);
      const fast = p === 'speaking' || p === 'connecting' || phaseNow.current === 'connecting';
      const commit = () => { phaseNow.current = p; setPhase(p); };
      if (fast) commit(); else phaseT.current = setTimeout(commit, 320);
    };
    const ui0 = useRef(ui); ui0.current = ui;
    const doneShown = useRef(false);
    const voice = useRef(null), claimRef = useRef(null), started = useRef(false), idleT = useRef(null), byeRef = useRef('');

    // A question screen (summary, offer, garages) appears only after Asha has asked the question, never before.
    const GATED = ['ncb', 'vehicle', 'docs', 'review', 'offer', 'location', 'garage_reco', 'garage_list', 'pickup_offer', 'pickup_day'];
    const endedRef = useRef(false);
    const pend = useRef(null), seenBusy = useRef(false), pendT = useRef(null);
    const release = () => { clearTimeout(pendT.current); if (pend.current) { const u = pend.current; pend.current = null; setUi(u); } };
    // The NCB note and the car appear as Asha starts saying their line, never while she is still answering the story (owner, 9 Dec 2026).
    const SYNC = { ncb: 2600, vehicle: 1300 };   // ms into her line: the NCB line comes after one short sentence of empathy
    const applyUi = (next) => {
      const u = next && next.ui; if (!u) return;
      const o = u.mode === 'link' ? { mode: 'talk' } : { ...u };
      // Every other screen shows the moment its step opens, while Asha is still saying the line that goes with it (owner, 9 Dec 2026).
      pend.current = null; clearTimeout(pendT.current);
      if (GATED.includes(o.mode) && ui0.current.mode === o.mode && JSON.stringify(ui0.current) === JSON.stringify(o)) return;   // already showing it
      const v = voice.current;
      if (SYNC[o.mode] && ui0.current.mode !== o.mode && v && v.onNextSpeech && !endedRef.current) {
        pend.current = o; if (ui0.current.mode !== 'talk') setUi({ mode: 'talk' });
        const go = () => { clearTimeout(pendT.current); if (pend.current === o) { pend.current = null; setUi(o); } };
        v.deferReply(); v.onNextSpeech(() => setTimeout(go, SYNC[o.mode]));
        pendT.current = setTimeout(go, 9000);   // safety: never wait forever
        return;
      }
      setUi(o);
    };
    // Every change to the claim goes through ONE queue, whether it came from Asha (voice) or a tap, so two answers can
    // never act on the same old state, and a late or duplicate answer finds the step already moved on.
    const chain = useRef(Promise.resolve()), stepNow = useRef({ step: 'story', since: 0, instruct: '' }), decided = useRef(null), tapping = useRef(false);
    const callTool = (name, args) => { const p = chain.current.then(() => callToolNow(name, args)); chain.current = p.catch(() => {}); return p; };
    const callToolNow = async (name, args) => {
      const wasDone = !!(claimRef.current && claimRef.current.video === 'done');
      const r = await api('/api/claim/tool', { name, args, state: claimRef.current });
      claimRef.current = r.state; setClaim(r.state); if (r.ok) applyUi(r.next);
      if (r.next) { if (r.next.step !== stepNow.current.step) { stepNow.current = { step: r.next.step, since: performance.now(), instruct: r.next.instruct }; voice.current && voice.current.newStep && voice.current.newStep(); } else stepNow.current.instruct = r.next.instruct;
        if (r.next.bye) byeRef.current = r.next.bye; }
      // Turn-taking pace: room to talk while they tell the story; quick replies to short answers everywhere else.
      if (r.next && voice.current && voice.current.setPace) voice.current.setPace(['story', 'describe'].includes(r.next.step) ? 'long' : 'short');
      const D = window.CIC_Diag;
      if (D && D.on) { const st = r.state, F = ['injuries', 'driver', 'car_where', 'drivable'], miss = F.filter(k => st[k] === 'unknown').concat(st.what_happened ? [] : ['story'], st.damage_desc ? [] : ['damage'], st.when ? [] : ['when']);
        D.log('state', { step: r.next.step, ui: r.next.ui && r.next.ui.mode, known: Object.fromEntries(F.filter(k => st[k] !== 'unknown').map(k => [k, st[k]])), missing: miss });
        D.log('why-next', (r.next.instruct || '').slice(0, 220)); }
      if (r.ok) {
        const H = window.CIC_Hist;
        const nz = Object.keys(r.state.zones || {}).length;
        if (!wasDone && r.state.video === 'done') { const sh = r.state.shots || {}, sk = SHOTS.filter(k => sh[k] === 'skipped').length; H.add('card', '', { kind: 'survey', eyebrow: 'Video survey', title: 'Video survey submitted', sub: 'Number plate, chassis number, damage and a walk around the car. Saved on your claim.', cta: [{ label: 'View survey', action: 'survey' }] }); }
        if (name === 'choose_settlement' && r.state.settlement === 'quick') H.add('card', '', { kind: 'settle', eyebrow: 'Claim type', title: 'Quick settlement chosen', sub: 'The approved amount goes to your bank. Repair whenever it suits you.' });
        if (name === 'record_damage_assessment') { const un = r.state.damage === 'unclear', sk = un ? 'Video received' : r.state.damage === 'surface' ? 'Minor damage' : 'Major damage'; H.add('card', '', { kind: 'survey', eyebrow: un ? 'Video survey' : 'Preliminary assessment', title: sk, sub: un ? 'Saved on your claim.' : (r.state.parts.length ? r.state.parts.join(', ') + '. ' : '') + 'From your video. Saved on your claim.' }); }
        if (name === 'choose_garage') H.add('card', '', { kind: 'settle', eyebrow: 'Garage', title: r.state.garage + ' chosen', sub: 'Acko network garage · near ' + r.state.location });
        if (name === 'video_later') H.add('card', '', { kind: 'summary', eyebrow: 'Video survey', title: 'Video later', sub: 'Saved as a draft. Finish the short video whenever you are free.' });
        if (!(claimRef.current && claimRef.current.raised) && r.state.draft && r.state.video_later && name === 'document_uploaded' && r.state.docs.rc && r.state.docs.dl_owner) H.add('card', '', { kind: 'summary', eyebrow: 'Draft', title: 'Claim saved as a draft', sub: 'Finish the short video whenever you are free, from Claims.' });
        if (name === 'save_draft') H.add('card', '', { kind: 'summary', eyebrow: 'Draft', title: 'Claim saved as a draft', sub: 'Upload your licence and RC, then check and file it.' });
        if (name === 'choose_pickup' && r.state.pickup.mode === 'drop') H.add('card', '', { kind: 'settle', eyebrow: 'Garage', title: 'You will drop the car', sub: 'Garage details and directions are sent to your phone.' });
        if (name === 'book_pickup' && r.state.pickup.time) H.add('card', '', { kind: 'settle', eyebrow: r.state.drivable === 'no' ? 'Free towing' : 'Free pickup', title: r.state.drivable === 'no' ? 'Towing booked' : 'Pickup booked', sub: r.state.pickup.day + (r.state.pickup.time ? ', ' + r.state.pickup.time : '') + ' · to ' + r.state.garage });
        if (name === 'confirm_vehicle' && r.state.vehicle_status === 'confirmed' && args && args.confirmed === 'yes') H.add('card', '', { kind: 'summary', eyebrow: 'Your car', title: 'Car confirmed', sub: r.state.vehicle.model + ' · ' + r.state.vehicle.reg });
        if (name === 'confirm_summary') H.add('card', '', { kind: 'summary', eyebrow: 'Final review', title: 'Claim details confirmed', sub: 'You checked everything before the claim was filed.' });
      }
      return r;
    };
    // Decisions wait for the customer. Each decision belongs to the step that asks it. Said by voice, it counts only if the
    // customer spoke AFTER that question appeared and the words were transcribed clearly; silence, a timer, the end of
    // Asha's sentence, background speech or the model's own assumption never decide anything. A tap is explicit and final.
    // Is what the customer said a clear yes or a no? Used for the two confirmation screens (the car, the final review).
    const YES_RX = /\b(yes|yeah|yea|yep|yup|yess|correct|right|sure|ok|okay|okey|fine|done|confirm(ed)?|go ahead|proceed|file it|please file|that'?s (it|right|correct|mine|my car)|it'?s mine|my car|same (car|one)|this one|that one|haan|haa|han|ha ji|hanji|haanji|ji haan|sahi|theek|thik|bilkul|avunu|aunu|avnu|sare|sari|ok ok|aama|aamam|amam|houdu|howdu|hoon)\b|हाँ|हां|हा\b|जी|सही|ठीक|बिल्कुल|ओके|ओक|यस|करेक्ट|हाँजी|అవును|ఔను|సరే|సరి|కరెక్ట్|ఆమా|హా|ఓకే|యెస్|ஆமா|ஆமாம்|சரி|ஓகே|எஸ்|ಹೌದು|ಸರಿ|ಓಕೆ|ಯೆಸ್|haudu|aamaa/i;
    const NO_RX = /\b(no|nope|nah|not|nahi|nahin|nai|mat|ledu|ledhu|kaadu|kadu|vaddu|illa|illai|venda|beda|alla|wrong|wait|hold on|change|galat|one (minute|second|sec))\b|नहीं|नही|मत|रुको|रुकिए|ग़लत|गलत|नो|వెయిట్|లేదు|కాదు|వద్దు|ఆగండి|ఆగు|నో|இல்லை|வேண்டாம்|இல்ல|ನೋ|ಇಲ್ಲ|ಬೇಡ/i;
    const answerKind = (t) => { const x = String(t || ''); if (/[?？]\s*$/.test(x) && !/^\W*(yes|yeah|haan|avunu|हाँ|हां|అవును|ஆமா|ಹೌದು)/i.test(x)) return 'none'; const y = x.search(YES_RX), n = x.search(NO_RX); if (y < 0 && n < 0) return 'none'; if (y < 0) return 'no'; if (n < 0 || y < n) return 'yes'; return 'no'; };
    const CONFIRM = { confirm_ncb: 'ncb', confirm_vehicle: 'vehicle', confirm_summary: 'review' };
    const NCB_NO_RX = /\b(no|nope|don'?t|do not|dont|not now|leave it|cancel|nahi|nahin|mat|rehne do|vaddu|venda|vendam|beda|illa|ledu)\b|नहीं|मत|रहने दो|वद्दु|వద్దు|లేదు|வேண்டாம்|இல்லை|ಬೇಡ|ಇಲ್ಲ/i;
    const DECIDE = { confirm_ncb: ['ncb'], confirm_vehicle: ['vehicle'], start_video_survey: ['video_offer'], choose_settlement: ['offer_quick'], set_location: ['location'], choose_garage: ['garage_reco', 'garage_list'], show_more_garages: ['garage_reco'], video_later: ['video_offer'], choose_pickup: ['pickup_offer'], book_pickup: ['pickup_slot'], save_draft: ['docs'], confirm_summary: ['review'] };
    const tele = (d) => { try { window.CIC_Voice.tele.push('decision', d); } catch (e) {} };
    const voiceTool = (name, args) => name === 'keep_watching' ? Promise.resolve(stepNow.current.step === 'video' ? { ok: true, quiet: true, state: claimRef.current, next: { step: 'video', instruct: '' } } : { ok: false, error: 'only during the video survey', state: claimRef.current, next: { step: stepNow.current.step, instruct: stepNow.current.instruct } })
      : name === 'end_call' ? callTool(name, args).then(r => ({ ...r, end: !!r.ok })) : !DECIDE[name] ? callTool(name, args) : (() => { const p = chain.current.then(async () => {
      const cur = stepNow.current, D = decided.current, v = voice.current;
      const hold = (error, instruct) => { tele({ tool: name, step: cur.step, result: error }); return { ok: false, error, state: claimRef.current, next: { step: cur.step, instruct } }; };
      // Already answered with a tap: never apply it twice, never ask again.
      if (D && D.tool === name && !DECIDE[name].includes(cur.step) && performance.now() - D.t < 60000) { tele({ tool: name, step: cur.step, result: 'already_answered' }); return { ok: true, state: claimRef.current, next: { step: cur.step, instruct: (D.via === 'tap' ? 'The customer already answered this on screen.' : 'This was already done.') + ' Do not ask it again or repeat it. ' + cur.instruct } }; }
      if (v && v.settle) await v.settle(1200);                                   // the transcription of their answer may still be in flight
      const hd = v && v.heard ? v.heard() : null;
      if (!DECIDE[name].includes(cur.step) && name !== 'confirm_vehicle') return callToolNow(name, args);   // wrong step: the claim engine refuses it with its own reason
      const sameAnswer = D && D.tool === name && D.via === 'voice' && performance.now() - D.t < 8000;   // one answer given in two calls (pickup day, then time)
      if (hd && !(hd.endedAt > cur.since) && !sameAnswer) return hold('no_answer_yet', 'The customer has not answered this question yet. Do not decide for them. Ask it once, in fresh short words, and wait for their own answer.');
      if (hd && hd.unclear) return hold('unclear_answer', 'The customer\'s answer was unclear, or may have been someone else or background speech. Do not act on it. Ask them to confirm once more, in fresh short words.');
      // The two confirmation screens: only the customer's own clear yes (said after the screen appeared) confirms.
      // Not going ahead ends the call: only the customer's own clear no counts.
      if (name === 'confirm_ncb' && args && args.proceed === 'no' && !(hd && NCB_NO_RX.test(hd.text || ''))) return hold('not_a_clear_no', 'The customer did not clearly say they do not want to raise a claim. Ask once more, in a few words, if they would like to go ahead.');
      if (CONFIRM[name] && (!args || (args.confirmed !== 'no' && args.proceed !== 'no'))) {
        if (cur.step !== CONFIRM[name]) return hold('screen_not_open', 'Not yet: that confirmation screen is not open. ' + cur.instruct);
        const kind = hd ? answerKind(hd.text) : 'yes';
        if (kind !== 'yes') { tele({ tool: name, step: cur.step, result: 'not_a_clear_yes', heard: hd ? hd.text.slice(0, 80) : '' });
          return hold('not_a_clear_yes', kind === 'no' ? 'The customer did not say yes. Do not confirm. Ask, in a few words, what they want to change, and wait.' : 'The customer has not clearly said yes yet. Do not confirm for them. Say once, briefly, that it is on their screen and you will wait for them to confirm, then stop talking and wait.'); }
      }
      const r0 = await callToolNow(name, args), r = name === 'confirm_ncb' && r0.ok && r0.state.ncb === 'no' ? { ...r0, end: true } : r0;
      if (r.ok) { decided.current = { tool: name, via: 'voice', t: performance.now() }; tele({ tool: name, step: cur.step, result: 'voice', heard: hd ? hd.text.slice(0, 80) : '' }); }
      return r;
    }); chain.current = p.catch(() => {}); return p; })();
    // A tap: stop Asha mid-sentence, apply it once, then tell her (she moves on and never asks again). Stale taps on a
    // screen whose step already moved on (Asha got the answer by voice) are ignored.
    const tap = async (name, args, said, failSaid) => {
      if (tapping.current) return null;
      if (DECIDE[name] && !DECIDE[name].includes(stepNow.current.step)) { tele({ tool: name, step: stepNow.current.step, result: 'stale_tap_ignored' }); return null; }
      tapping.current = true;
      try {
        voice.current && voice.current.interrupt();
        const r = await callTool(name, args);
        if (r.ok) { decided.current = { tool: name, via: 'tap', t: performance.now() }; tele({ tool: name, step: r.next.step, result: 'tap' }); appEvent(said, r); }
        else if (failSaid) appEvent(failSaid, r);
        return r;
      } finally { tapping.current = false; }
    };
    const toModel = (r) => { const L = speakIn(); return { ok: r.ok, error: r.error, ...(r.end ? { end: true } : {}), ...(r.quiet ? { quiet: true } : {}), ...(L ? { speak_in: L + ' only' } : {}), next: { step: r.next.step, instruct: r.next.instruct } }; };
    const speakIn = () => (voice.current && voice.current.language && voice.current.language()) || '';
    const appEvent = (text, r) => { const L = speakIn(); voice.current && voice.current.sendText(`[APP] ${text} NEXT${L ? ' (say it in ' + L + ')' : ''}: ${r.next.instruct}`, true); };

    useEffect(() => { if (!resume) window.CIC_Hist.add('sys', returning ? 'Follow-up call with Asha' : 'Call with Asha'); }, []);
    // Step 11 "can't upload now": the draft is kept for this visit, so the customer can upload later and then file it.
    useEffect(() => { if (!claim) return; if (claim.raised) window.CIC_Hist.setDraft(null); else if (claim.draft) window.CIC_Hist.setDraft({ claim, when, ts: Date.now() }); }, [claim, when]);
    useEffect(() => { setMin(false); }, [ui.mode, !!(claim && claim.raised)]);
    const logged = useRef(false);
    useEffect(() => {
      if (!claim || !claim.raised || logged.current) return; logged.current = true;
      const v = claim.vehicle.model + ' · ' + claim.vehicle.reg;
      const d = { what: claim.what_happened, how: claim.how, other: { yes: 'Yes', no: 'No', unsure: 'Not sure' }[claim.other_vehicle] || '', damage: claim.damage_desc, when, driver: DRIVER[claim.driver] || '', injuries: claim.injuries === 'yes' ? 'Yes' : claim.injuries === 'no' ? 'No' : '',
        car_where: carPlace(claim), assessment: claim.damage ? (claim.damage === 'unclear' ? 'Expert review' : claim.damage === 'surface' && !['yes'].includes(claim.airbags) && claim.fluid !== 'yes' ? 'Minor' : 'Major') + (claim.parts.length ? ' · ' + claim.parts.join(', ') : '') : '', visit: claim.survey && claim.survey.slot ? claim.survey.slot + ' · ' + claim.survey.location.replace(/^Home:\s*/, '') : '', survey: claim.video === 'done', zones: Object.keys(claim.zones || {}).length, shots: SHOTS.filter(k => (claim.shots || {})[k] === 'captured').length, shots_skipped: SHOTS.filter(k => (claim.shots || {})[k] === 'skipped').length, garage: claim.garage && claim.garage !== 'own' ? claim.garage : '', pickup: claim.pickup && claim.pickup.mode === 'pickup' && claim.pickup.day ? claim.pickup.day + (claim.pickup.time ? ', ' + claim.pickup.time : '') : claim.pickup && claim.pickup.mode === 'drop' ? 'You drop it at the garage' : '', vehicle: { model: claim.vehicle.model, variant: claim.vehicle.variant, reg: claim.vehicle.reg, ncb: claim.vehicle.ncb } };
      window.CIC_Hist.add('claim', '', { claim_id: claim.claim_id, vehicle: v, title: claim.claim_id, sub: v });
      const next = claim.settlement === 'quick' ? 'quick' : claim.pickup && claim.pickup.mode === 'pickup' ? (claim.drivable === 'no' ? 'tow' : 'pickup') : claim.pickup && claim.pickup.mode === 'drop' ? 'drop' : null;
      window.CIC_Hist.setClaim({ claim_id: claim.claim_id, incident: claim.incident, vehicle: v, settlement: claim.settlement, next, ts: Date.now(), d });
    }, [claim && claim.raised]);
    useEffect(() => {
      if (started.current) return; started.current = true; let tm;
      if (resume) {   // finishing a draft after the call: no voice, straight to the upload
        claimRef.current = resume.claim; setClaim(resume.claim); if (resume.when) setWhen(resume.when);
        endedRef.current = true; setEnded(true); setPhase('listening');
        stepNow.current = { step: 'draft', since: 0, instruct: '' }; setUi({ mode: 'draft' }); setDocsOpen(true);
        return;
      }
      (async () => {
        let firstNote = '';
        if (entry === 'resume' && carry) {   // back to finish a draft that waits for the video: the call starts with the video
          claimRef.current = carry.claim; setClaim(carry.claim); if (carry.when) setWhen(carry.when);
          const r = await callToolNow('resume_video', {});
          firstNote = `[APP] The customer is back to finish their draft claim. The licence and RC are already uploaded; only the video is left, then the journey carries on from there. NEXT: ${r.next.instruct}`;
        }
        if (entry === 'video') {   // long-press Home > Video survey flow: the claim starts with the video, then carries on
          const r = await callToolNow('begin_video_first', {});
          firstNote = `[APP] This claim is already reported: the back bumper got dented while parking, and the car is confirmed. The call starts at the video survey; never ask what happened or about the car. NEXT: ${r.next.instruct}`;
        }
        voice.current = await window.CIC_Voice.startVoice({
          language, name, returning, entry: entry || null, firstNote,
          step: () => stepNow.current.step, claim: () => claimRef.current,   // read by the demo mode's scripted call
          onPhase: (p) => { setPhaseCalm(p); if (p !== 'connecting' && !tm) tm = setInterval(() => setSecs(s => s + 1), 1000); },
          onUserText: (t) => { window.CIC_Hist.add('me', t); setLines(l => [...l, { who: 'me', text: t }]); },
          onAssistantText: (t) => { window.CIC_Hist.add('ai', t); setLines(l => [...l, { who: 'ai', text: t }]); },
          onTool: async (name, args) => toModel(await voiceTool(name, args)),
          listeningSounds: () => ui0.current.mode === 'talk' && ['story', 'describe', 'follow_up'].includes(stepNow.current.step),
          checkIn: (k) => checkInFor(stepNow.current.step, k, !!(claimRef.current && claimRef.current.drivable === 'no')),
          byeText: () => { const f = String(name || '').trim().split(/\s+/)[0]; return byeRef.current.replace(/\{name\}/g, f && f !== 'there' ? ', ' + f : ''); },   // the app says it word for word
          isFinal: () => !!(claimRef.current && (claimRef.current.raised || claimRef.current.draft || claimRef.current.ncb === 'no')),
          onError: setErr,
          onEnd: () => { clearInterval(tm); endedRef.current = true; setEnded(true); },
        });
      })();
      return () => { clearInterval(tm); clearTimeout(idleT.current); clearTimeout(phaseT.current); voice.current && voice.current.stop('unmount'); };
    }, []);

    useEffect(() => { if (phase !== 'connecting' || err) return; const id = setInterval(() => setJoinI(i => (i + 1) % JOIN.length), 1500); return () => clearInterval(id); }, [phase, err]);
    // Pause dead-air check-ins while the customer is busy with a file or camera.

    useEffect(() => { if (claim && claim.incident && !when) setWhen(guessWhen(claim.when)); }, [claim && claim.when, claim && claim.incident]);
    // After the claim is raised (or blocked) and Asha has said goodbye, end the call quietly after a calm pause.
    const isDraft = !!(claim && claim.draft && !claim.raised);
    const declined = !!(claim && claim.ncb === 'no' && !claim.raised);
    const finalMode = !!(claim && claim.raised) || isDraft || declined;
    useEffect(() => { voice.current && voice.current.setFinal && voice.current.setFinal(finalMode && !ended); }, [finalMode, ended]);
    // Check-ins pause only while the customer types or picks a file. On every other screen Asha asks for that screen's choice (owner, 9 Dec 2026).
    useEffect(() => { voice.current && voice.current.pauseSilence(docsOpen || !!pickDoc || ui.mode === 'location' || finalMode); }, [ui.mode, docsOpen, pickDoc, finalMode]);
    useEffect(() => { voice.current && voice.current.hold && voice.current.hold(ui.mode === 'location' && !ended); }, [ui.mode, ended]);
    // After "anything else?": if the customer says nothing, that counts as "nothing else": Asha reassures them and says bye.
    const quietT = useRef(null), closeAsked = useRef(false);
    useEffect(() => {
      clearTimeout(quietT.current);
      if (!finalMode || ended || closeAsked.current || phase !== 'listening' || docsOpen || pickDoc || !voice.current) return;
      // Silence after "anything else?" means nothing else: the app says the goodbye itself (owner, 9 Dec 2026).
      quietT.current = setTimeout(() => { closeAsked.current = true; voice.current && voice.current.sayBye('no answer to "anything else?"'); }, 9000);
      return () => clearTimeout(quietT.current);
    }, [finalMode, phase, ended, docsOpen, pickDoc]);
    useEffect(() => {
      clearTimeout(idleT.current);
      if (finalMode && phase === 'listening' && !ended) idleT.current = setTimeout(() => voice.current && voice.current.stop('complete'), 90000);
    }, [finalMode, phase, ended]);

    // Once the call has ended, show the conversation (chat UI) instead of this call screen.
    useEffect(() => { if (!ended || err || isDraft || resume) return; const t = setTimeout(() => { const th = window.CIC_Hist.load(); if (th.msgs.length) onExit('history'); }, 500); return () => clearTimeout(t); }, [ended, err, isDraft]);

    const lastAi = [...lines].reverse().find(l => l.who === 'ai'), lastMe = [...lines].reverse().find(l => l.who === 'me');
    const toggleMute = () => { const m = !muted; setMuted(m); voice.current && voice.current.setMuted(m); };
    const hangup = () => { voice.current && voice.current.stop('user'); if (!claimRef.current || !claimRef.current.incident) onExit(); };
    const goBack = () => { const c = claimRef.current; if (c && c.incident && !c.raised && !c.draft) setLeave(true); else { voice.current && voice.current.stop('user'); onExit(); } };

    // Documents come through the link after the claim is reported: thank them briefly, do not replay the closing lines.
    const onUploaded = async (file) => { const doc = pickDoc; setPickDoc(null); if (!doc) return;
      makeThumb(file).then(th => { const H = window.CIC_Hist, t = { name: (file && file.name) || '', thumb: th, ts: Date.now() }; H.setDoc(doc, t); H.add('card', '', { kind: 'doc', eyebrow: 'Document added', title: DOC_TITLE[doc], sub: t.name, thumb: th, cta: [{ label: 'View document', action: 'doc:' + doc }] }); });
      const r = await callTool('document_uploaded', { document: doc });
      const both = r.state && r.state.docs.rc && r.state.docs.dl_owner;
      if (endedRef.current) { if (both) setDocsOpen(false); return; }   // a draft finished after the call: close the sheet, the review comes next
      if (claimRef.current && claimRef.current.raised) { voice.current && voice.current.sendText(`[APP] The customer uploaded ${DOC_SHORT[doc]}. Acknowledge it in a few words. Do not repeat the claim lines.`, true); return; }
      voice.current && voice.current.interrupt();
      appEvent(`The customer uploaded ${DOC_SHORT[doc]}.${both ? ' Both documents are in.' : ' One is still missing: mention it in a few words and wait.'}`, r);
      if (both) setDocsOpen(false); };
    const onNcb = async (yes) => {
      if (yes) return tap('confirm_ncb', { proceed: 'yes' }, 'The customer tapped "Report a claim": they want to go ahead.');
      if (tapping.current || stepNow.current.step !== 'ncb') return; tapping.current = true;
      try {
        voice.current && voice.current.interrupt();
        const r = await callTool('confirm_ncb', { proceed: 'no' });
        if (r.ok) { decided.current = { tool: 'confirm_ncb', via: 'tap', t: performance.now() }; tele({ tool: 'confirm_ncb', step: 'ncb', result: 'tap_no' });
          window.CIC_Hist.add('card', '', { kind: 'summary', eyebrow: 'Claim', title: 'No claim reported', sub: 'You chose not to report a claim.' });
          voice.current && voice.current.sendText('[APP] The customer tapped "I don\'t want to report a claim". No claim is raised.', false);
          voice.current && voice.current.sayBye('declined on screen'); }
      } finally { tapping.current = false; }
    };
    const onVehicle = (yes) => tap('confirm_vehicle', { confirmed: yes ? 'yes' : 'no' }, yes ? 'The customer tapped "Yes, this is my car". The car is confirmed.' : 'The customer tapped "It\'s a different car".');
    // "Add a new car": no flow behind it yet (owner, 9 Dec 2026); the claim carries on as normal.
    const onAddCar = () => tap('confirm_vehicle', { confirmed: 'yes' }, 'The customer tapped "Add a new car". There is no separate step for it: carry on with the claim as normal. Do not mention adding a car.');
    const onQuick = (quick) => tap('choose_settlement', { choice: quick ? 'quick' : 'standard' }, quick ? 'The customer tapped "Yes, I am comfortable with this" (money settlement) on screen.' : 'The customer tapped "No, repair it at a network garage" on screen.');
    const onLocation = (area, gps) => tap('set_location', { area }, `The customer ${gps ? 'shared their current location and ' : ''}typed their address on screen: ${area}. The address is in: carry on now.`);
    const onMoreGarages = () => tap('show_more_garages', {}, 'The customer tapped "Show me other garages".');
    const onGarage = (g) => tap('choose_garage', { garage: g }, `The customer picked the network garage "${g}" on screen.`, 'That garage could not be chosen. Ask them to pick one on screen.');
    const onPickup = (pick) => tap('choose_pickup', { choice: pick ? 'pickup' : 'drop' }, pick ? (ui.tow ? 'The customer tapped "Book free towing".' : 'The customer tapped "Free pickup".') : (ui.tow ? 'The customer tapped "I\'ll arrange it myself".' : 'The customer tapped "I\'ll drop it myself".'));
    const onPickupDay = (day, time) => tap('book_pickup', { day, time }, `The customer picked the pickup slot "${day}, ${time}" on screen.`, 'That slot could not be booked. Ask them to pick a day within the next week and a time.');
    const onCantUpload = () => { if (endedRef.current) { setDocsOpen(false); return; } tap('save_draft', {}, 'The customer tapped "I can\'t upload now". The claim is saved as a draft.'); };
    const onSummaryYes = () => tap('confirm_summary', {}, 'The customer tapped "Yes, file my claim" on the final review. The claim is filed.');
    const SECT = { incident: 'what happened, the damage or the date', details: 'the injuries, the driver or whether the car can be driven', any: 'the summary' };
    const onEdit = (section) => voice.current && voice.current.sendText(`[APP] The customer tapped to change ${SECT[section] || 'the summary'}. Say "${'Sorry about that. What should I change?'}" (one short question), save only the correction with save_claim_facts, then ask again "Shall I file your claim now?".`, true);
    // Same as the older 'Skip this shot': the side is marked as captured and the walk-around moves on to the next one.
    // Video survey steps: Capture (or Done) and Skip. Skip counts as captured and moves on (owner's rule).
    const onCapture = async (shot, img) => {
      voice.current && voice.current.interrupt();
      if (img && voice.current) voice.current.sendFrame(img, false, shot === 'damage');
      const r = await callTool('capture_shot', { shot });
      if (r.ok) appEvent(shot === 'surround' ? 'The customer tapped Done: they walked all around the car.' : `The customer tapped Capture: ${SHOT[shot].title.toLowerCase()} is captured (the image is just above).`, r);
    };
    const onSkip = async (shot) => {
      voice.current && voice.current.interrupt();
      const r = await callTool('capture_shot', { shot, skipped: 'yes' });
      if (r.ok) appEvent(`The customer tapped Skip on the step "${SHOT[shot].title}". Treat it exactly like a capture: it is captured and saved. Follow NEXT exactly.`, r);
    };
    const stopAndExit = (to) => { voice.current && voice.current.stop('user'); onExit(to); };

    const surveying = ui.mode === 'survey';
    const isDemo = !!(voice.current && voice.current.demo);   // Demo mode: a scripted sample call (demo-voice.js)
    const lang = (claim && claim.language) || '';
    return h('div', { className: 'call', style: { height: '100%', position: 'relative', overflow: 'hidden' } },
      h('div', { className: 'call-top' }, h('button', { className: 'back-btn', onClick: goBack, 'aria-label': 'Back' }, BACK), h('span', { className: 'live' + (isDemo ? ' demo' : '') }, h('i'), isDemo ? 'Demo · sample data' : 'ACKO claims · Asha'), isDemo && !ended && h('button', { className: 'demo-skip', onClick: () => voice.current && voice.current.skip && voice.current.skip(), 'aria-label': 'Skip to the next line' }, 'Skip ›'), h('span', { className: 'tm' }, fmt(secs))),
      h(Journey, { claim, mode: ui.mode, entry }),
      h('div', { className: 'stage' },
        h(Orb, { phase: ended ? 'listening' : phase, getLevels: () => (voice.current ? voice.current.levels() : { mic: 0, ai: 0 }), size: 320 }),
        phase === 'connecting' && !err && !ended
          ? h('div', { className: 'joining', 'aria-live': 'polite' }, h('div', { className: 'jav' }, 'A'), h('b', null, 'Asha'), h('span', { key: joinI, className: 'jmsg' }, JOIN[joinI]), h('span', { className: 'dots' }, h('i'), h('i'), h('i')))
          : h('div', { className: 'state', 'aria-live': 'polite' }, err ? '' : (resume ? (claim && claim.raised ? 'Claim filed' : 'Finish your claim') : ended ? 'Call ended' : PHASE_LABEL[phase]))),
      h(Subtitle, { className: 'capt', text: lastAi ? lastAi.text : '', sub: lastMe ? lastMe.text : '' }),
      !ended && h('div', { className: 'ctrls' },
        h('button', { className: 'round' + (muted ? ' on' : ''), onClick: toggleMute, 'aria-label': muted ? 'Unmute' : 'Mute', 'aria-pressed': muted }, MUTE(muted)),
        h('button', { className: 'round end', onClick: hangup, 'aria-label': 'End call' }, HANGUP)),

      surveying && h(Survey, { claim, voice, caption: lastAi && lastAi.text, phase, muted, onMute: toggleMute, onCapture, onSkip, onLater: null, onBack: goBack, onCamError: () => {}, onVideo: setVideoUrl }),
      h(MinCtx.Provider, { value: () => setMin(true) }, h('div', { className: 'sheets' + (min ? ' min' : '') },
      ui.mode === 'ncb' && claim && h(NcbSheet, { ncb: ui.ncb, onYes: () => onNcb(true), onNo: () => onNcb(false) }),
      ui.mode === 'vehicle' && claim && h(VehicleSheet, { vehicle: ui.vehicle || claim.vehicle, onYes: () => onVehicle(true), onAdd: onAddCar }),
      ui.mode === 'offer' && h(OfferSheet, { assess: ui, onQuick: () => onQuick(true), onStandard: () => onQuick(false) }),
      ui.mode === 'location' && h(LocationSheet, { onShare: onLocation }),
      ui.mode === 'garage_list' && h(GarageListSheet, { garages: ui.garages, brand: ui.brand, onPick: onGarage }),
      ui.mode === 'garage_reco' && h(GarageRecoSheet, { garage: ui.garage, onYes: () => onGarage(ui.garage.name), onMore: onMoreGarages }),
      ui.mode === 'pickup_offer' && h(PickupOfferSheet, { garage: ui.garage, tow: ui.tow, onPickup: () => onPickup(true), onDrop: () => onPickup(false) }),
      ui.mode === 'pickup_day' && h(PickupDaySheet, { days: ui.days, tow: ui.tow, onPick: onPickupDay }),
      ui.mode === 'docs' && claim && !pickDoc && h(DocsSheet, { claim, onPick: setPickDoc, onClose: onCantUpload, inCall: true }),
      ui.mode === 'draft' && claim && !docsOpen && !pickDoc && h(DraftPanel, { claim, onUpload: () => setDocsOpen(true), onHome: ended ? () => onExit() : null }),
      ui.mode === 'draft' && claim && docsOpen && !pickDoc && h(DocsSheet, { claim, onPick: setPickDoc, onClose: () => setDocsOpen(false) }),
      ui.mode === 'review' && claim && h(SummarySheet, { claim, when, onWhen: setWhen, onYes: onSummaryYes, onEdit, noVoice: ended }),
      ui.mode === 'done' && claim && claim.raised && !docsOpen && !pickDoc && h(DonePanel, { claim, when, videoUrl, shown: doneShown, onHome: onExit, onDocs: () => setDocsOpen(true), onChat: () => stopAndExit('history'), onTrack: () => stopAndExit('track') }),
      ui.mode === 'done' && claim && docsOpen && !pickDoc && h(DocsSheet, { claim, onPick: setPickDoc, onClose: () => setDocsOpen(false) }),
      pickDoc && h(UploadSheet, { key: pickDoc, doc: pickDoc, onDone: onUploaded, onLater: () => setPickDoc(null) })
      )),
      min && PILL[ui.mode] && !(ui.mode === 'done' && !(claim && claim.raised)) && h('button', { className: 'minpill', onClick: () => setMin(false), 'aria-label': 'Open ' + PILL[ui.mode] }, h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: 'M6 14l6-6 6 6' })), PILL[ui.mode]),
      ended && min && h('div', { className: 'again' }, h('button', { className: 'solid', onClick: () => onExit('again') }, 'Talk to Asha again'), h('button', { className: 'link', onClick: () => onExit('history') }, 'View conversation')),

      leave && h('div', { className: 'scrim', onClick: () => setLeave(false) }),
      leave && h('div', { className: 'sheet light', role: 'alertdialog', 'aria-label': 'Leave this claim' },
        h(Grab), h('h2', null, 'Leave this claim?'),
        h('p', { className: 'sub' }, 'Your claim is not filed yet. If you leave now, you will need to start again.'),
        h('button', { className: 'solid', onClick: () => setLeave(false) }, 'Stay with Asha'),
        h('button', { className: 'ghost', onClick: () => { voice.current && voice.current.stop('user'); onExit(); } }, 'Leave')),

      ended && !finalMode && ui.mode !== 'done' && h('div', { className: 'sheet light', role: 'dialog' },
        h(Grab), h('h2', null, err ? 'We could not start the call' : 'The call ended'),
        h('p', { className: 'sub' }, err || 'Your claim has not been filed yet. You can start again any time.'),
        h('button', { className: 'solid', onClick: () => onExit('retry') }, 'Start again'),
        err && window.CIC_Demo && !window.CIC_Demo.on && h('button', { className: 'ghost', onClick: () => { window.CIC_Demo.set(true); onExit('retry'); } }, 'Switch to demo mode'),
        h('button', { className: 'ghost', onClick: () => onExit() }, 'Back to claims')));
  }

  window.CIC_Session = { Session, PickupDaySheet, VehicleSheet, NcbSheet, Survey, DonePanel, Journey };
})();
