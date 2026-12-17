// Browser side of the Realtime voice connection (WebRTC). ONE session runs for the whole claim.
// The browser only ever holds a short-lived client secret from our backend, never the OpenAI key.
(function () {
  const TOKEN_KEY = 'cic_demo_token';
  const BACKEND = (window.CIC_BACKEND_URL || '').replace(/\/$/, ''); // '' = same origin

  // A QR/link can carry the demo token in the #fragment (#t=...). It never reaches the server; we store it and clean the URL.
  (function adoptFragmentToken() {
    try {
      const m = /[#&]t=([A-Za-z0-9_-]{8,128})/.exec(location.hash || '');
      if (m) { localStorage.setItem(TOKEN_KEY, m[1]); history.replaceState(null, '', location.pathname + location.search); }
    } catch (e) {}
  })();

  function demoToken() {
    let t = null;
    try { t = localStorage.getItem(TOKEN_KEY); } catch (e) {}
    if (!t) {
      t = (window.prompt('Enter the demo access token (from backend/.env, DEMO_ACCESS_TOKEN)') || '').trim();
      if (t) { try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {} }
    }
    return t;
  }
  function forgetToken() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  // ---- Control Centre telemetry: call events (transcripts, latency, interruptions, token usage) go to the backend for the
  // admin dashboard. Never audio, never keys or client secrets. Off in static (GitHub Pages) mode.
  const Tele = (function () {
    let id = null, buf = [], t = null;
    const flush = (beacon) => {
      if (!id || !buf.length || (window.CIC_Static && window.CIC_Static.on) || (window.CIC_Demo && window.CIC_Demo.on)) return;
      const body = JSON.stringify({ session_id: id, events: buf.splice(0, 200) });
      try { fetch(BACKEND + '/api/telemetry', { method: 'POST', keepalive: !!beacon, headers: { 'x-demo-token': demoToken() || '', 'content-type': 'application/json' }, body }).catch(() => {}); } catch (e) {}
    };
    return { start(s) { id = s || null; buf = []; }, get id() { return id; }, flush,
      push(type, data) { if (!id) return; buf.push({ type, data }); clearTimeout(t); if (buf.length >= 40) flush(); else t = setTimeout(flush, 1200); } };
  })();

  async function api(path, body) {
    if (window.CIC_Demo && window.CIC_Demo.on) return window.CIC_Demo.api(path, body);   // Demo mode: the claim engine runs in the browser, no backend
    if (window.CIC_Static && window.CIC_Static.on) return window.CIC_Static.api(path, body);
    const r = await fetch(BACKEND + path, {
      method: 'POST', headers: { 'x-demo-token': demoToken() || '', 'content-type': 'application/json', ...(Tele.id ? { 'x-cic-session': Tele.id } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 401) forgetToken();
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || 'request_failed'); e.status = r.status; throw e; }
    return data;
  }

  // ---- developer-only diagnostics (opt-in: add ?debug=1 to the URL, or localStorage cic_debug=1) ----
  // Logs to the console and a small overlay that only exists when switched on. Never logs keys or client secrets.
  const Diag = (function () {
    let on = false;
    try { on = /[?&]debug=1/.test(location.search) || localStorage.getItem('cic_debug') === '1'; if (/[?&]debug=0/.test(location.search)) { localStorage.removeItem('cic_debug'); on = false; } else if (on) localStorage.setItem('cic_debug', '1'); } catch (e) {}
    let box = null; const rows = [];
    const t0 = performance.now(), ts = () => ((performance.now() - t0) / 1000).toFixed(1).padStart(6);
    const draw = () => {
      if (!box) { box = document.createElement('pre'); box.setAttribute('aria-hidden', 'true'); box.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;width:340px;max-height:42vh;overflow:auto;margin:0;padding:8px;background:rgba(0,0,0,.82);color:#9effa8;font:10.5px/1.35 ui-monospace,monospace;border-radius:8px;pointer-events:auto;white-space:pre-wrap'; document.body.appendChild(box); }
      box.textContent = rows.slice(-60).join('\n'); box.scrollTop = box.scrollHeight;
    };
    const log = (kind, data) => {
      Tele.push(kind, data);
      if (!on) return;
      const line = ts() + ' ' + kind.padEnd(9) + ' ' + (typeof data === 'string' ? data : JSON.stringify(data));
      rows.push(line.length > 400 ? line.slice(0, 400) + '…' : line); try { console.debug('[cic]', kind, data); } catch (e) {}
      draw();
    };
    return { get on() { return on; }, log };
  })();
  window.CIC_Diag = Diag;

  function meter(ctx, stream) {
    try {
      const an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.6;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize); let v = 0;
      return () => {
        an.getByteTimeDomainData(buf); let sum = 0;
        for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; sum += x * x; }
        const rms = Math.min(1, Math.sqrt(sum / buf.length) * 4);
        v = rms > v ? rms : v * 0.85 + rms * 0.15; return v;
      };
    } catch (e) { return () => 0; }
  }

  // ---- language detection (strict) ----
  // A language switch needs a short real line in that language: about 3 words or more, mostly in that language.
  // One or two words ("haan", "achha", "theek hai", "okay", "sari") never switch anything.
  const SCRIPT = { te: /[ఀ-౿]/g, hi: /[ऀ-ॿ]/g, ta: /[஀-௿]/g, kn: /[ಀ-೿]/g };
  // Indian languages typed in Latin letters (how the transcriber often writes code-mixed speech).
  const ROMAN = {
    hi: /\b(hai|hain|nahi|nahin|mera|meri|mere|mujhe|maine|gaadi|gadi|kya|ko|ne|tha|thi|hua|hui|aap|aapka|mein|main|kar|karo|raha|rahi|kuch|bhi|abhi|kal|aaj|wala|wali|kaise|kyun|jab|toh|haan|accha|achha|bahut|sab|par|se|ki|ka|ke|gaya|gayi|gaye|toot|tuta|tooti|laga|lagi|diya|liya|hoga|sakta|sakti|chahiye|aur|lekin|yeh|woh|batao|bolo)\b/gi,
    te: /\b(nenu|naa|naaku|naku|meeru|mee|miru|ledu|ledhu|undi|unnadi|unnanu|chesanu|chestunte|chesthunna|ki|lo|kani|emi|enti|ela|ekkada|avunu|sare|kaadu|vachindi|ayindi|taakindi|tagilindi|koncham|chala|ippudu|nundi|matladandi|cheppandi|kaavali|kadha|andi|garu|cheyandi|venakala|mundu)\b/gi,
    ta: /\b(naan|enna|illa|irukku|iruku|ponga|vandhu|vandha|aachu|aayiduchu|romba|konjam|ippo|enga|unga|ennoda|pesunga|sollunga|venum|seri|aama|pinnadi|munnadi)\b/gi,
    kn: /\b(naanu|nanna|nimma|ide|ittu|aaytu|aayitu|banni|swalpa|tumba|eega|elli|maadi|beku|howdu|gotilla|hinde|munde)\b/gi,
  };
  const ENGLISH = /\b(the|is|are|a|an|my|with|me|i|it|was|were|to|and|of|in|on|at|can|you|will|how|what|this|that|have|has|had|did|not|no|yes|be|for|take|long|please|got|there|here|we|he|she|they|from|just|about|your|when|where|happened|need|want|do|does|so|but|if)\b/gi;
  const words = (t) => (t.match(/[\p{L}\p{M}]+/gu) || []).length;
  let langRules = { min_words: 3, back_to_en: 1 };   // the Control Centre can publish other thresholds
  function detectLang(t) {
    const w = words(t); if (w < (langRules.min_words || 3)) return null;                              // too short to decide anything
    let best = null, bc = 0;
    for (const k in SCRIPT) { const n = (t.match(SCRIPT[k]) || []).length; if (n > bc) { best = k; bc = n; } }
    const lat = (t.match(/[A-Za-z]/g) || []).length;
    if (bc >= 8 && bc >= lat * 2) return best;                                 // a short real line in an Indian script
    if (bc === 0 && lat >= 8) {
      let rb = null, rh = 0;
      for (const k in ROMAN) { const n = (t.match(ROMAN[k]) || []).length; if (n > rh) { rb = k; rh = n; } }
      if (rh >= 2 && rh / w >= 0.3) return rb;                                // Hindi, Telugu, Tamil or Kannada in Latin letters
      const en = (t.match(ENGLISH) || []).length;
      if (rh <= 1 && en / w >= 0.35) return 'en';                              // an English line
    }
    return null;
  }
  // "Can you speak Hindi?", "Telugu lo matladandi", "हिंदी में बात करो": an explicit request switches at once.
  const ASKED = { hi: /hindi|हिंदी|हिन्दी|హిందీ|ஹிந்தி|ಹಿಂದಿ/i, te: /telugu|తెలుగు|तेलुगु/i, ta: /tamil|தமிழ்|तमिल|తమిళ/i, kn: /kannada|ಕನ್ನಡ|कन्नड़|కన్నడ/i, en: /english|इंग्लिश|अंग्रेज|ఇంగ్లీష్|ఇంగ్లిష్|ஆங்கில|ಇಂಗ್ಲಿಷ್/i };
  const ASK_CUE = /speak|talk|language|baat|bol|bhasha|bhaasha|matlad|maatlad|maatad|pesu|pesungal|mathanad|maathanad|lo\b|mein|में|బాషలో|లో|ல்|ಲ್ಲಿ|ನಲ್ಲಿ|please|can you|could you/i;
  function askedLang(t) { if (words(t) > 14 || (!ASK_CUE.test(t) && words(t) > 6)) return null; for (const k in ASKED) if (ASKED[k].test(t)) return k; return null; }
  const isLatinHeavy = (t) => { const lat = (t.match(/[A-Za-z]/g) || []).length, all = (t.match(/\p{L}/gu) || []).length; return lat >= 24 && lat / Math.max(1, all) > 0.8; };

  // Input clean-up before the audio leaves the phone. The heavy lifting is done by the OS (echo cancellation, noise
  // suppression and, where the browser offers it, voice isolation), then by OpenAI's near-field noise reduction and
  // semantic turn detection. This stage only SOFTENS what is clearly not the customer; it never mutes, so a quiet
  // customer still gets through. Close speech = above the adaptive room level AND most energy in the speech band
  // (fans, traffic, music and hum are not). While Asha talks the bar is higher, so leftover echo of her own voice
  // cannot barge in. A listening sound ducks the mic for its length so it is never heard back.
  function voiceGate(ctx, stream) {
    try {
      const src = ctx.createMediaStreamSource(stream);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 100;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7600;
      const an = ctx.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0;
      const gain = ctx.createGain(); gain.gain.value = 1;
      const dest = ctx.createMediaStreamDestination();
      src.connect(hp); hp.connect(lp); lp.connect(an); lp.connect(gain); gain.connect(dest);
      const td = new Float32Array(an.fftSize), fd = new Float32Array(an.frequencyBinCount);
      const hz = ctx.sampleRate / an.fftSize, b0 = Math.round(250 / hz), b1 = Math.round(3800 / hz);
      const SOFT = 0.05;                                                       // about -26 dB for anything that is not the customer's close voice
      let floor = 0.006, openUntil = 0, lastVoiced = 0, runStart = 0, assistant = false, duckUntil = 0, timer, onSpeech = null, fired = false, muted = false;
      // Near-field: the customer's own voice level, learned from their accepted turns. Voices across the room arrive
      // much quieter than someone holding the phone, so anything far below that level is treated as background.
      let near = 0; const hist = [];                                           // [time, close?] every 20 ms, last 30 s
      const tick = () => {
        an.getFloatTimeDomainData(td); let sum = 0;
        for (let i = 0; i < td.length; i++) sum += td[i] * td[i];
        const rms = Math.sqrt(sum / td.length), now = performance.now();
        an.getFloatFrequencyData(fd); let band = 0, all = 0;
        for (let i = 1; i < fd.length; i++) { const e = Math.pow(10, fd[i] / 10); all += e; if (i >= b0 && i <= b1) band += e; }
        const speechy = all > 0 && band / all > 0.5;
        floor = rms < floor ? rms : floor + (rms - floor) * 0.004;             // slow-moving room noise estimate
        const thr = Math.max(0.016, floor * 3, near * 0.3) * (assistant ? 1.7 : 1);
        const close = !muted && rms > thr && speechy;
        if (close) { if (now - lastVoiced > 250) runStart = now; openUntil = now + 600; lastVoiced = now; }  // hold open between words
        hist.push(now, close ? rms : 0); while (hist.length && hist[0] < now - 30000) hist.splice(0, 2);
        if (assistant && !fired && onSpeech && now - lastVoiced < 40 && now - runStart >= 140) { fired = true; onSpeech(); }   // the customer is talking over Asha
        let g = now < openUntil ? 1 : SOFT;
        if (now < duckUntil) g = Math.min(g, 0.25);
        if (muted) g = 0;                                                       // muted means nothing at all leaves the phone
        gain.gain.setTargetAtTime(g, ctx.currentTime, g >= 1 || muted ? 0.005 : 0.05);
      };
      timer = setInterval(tick, 20);
      return { track: dest.stream.getAudioTracks()[0], stop: () => clearInterval(timer),
        setAssistant: (on) => { assistant = !!on; if (on) fired = false; }, onSpeech: (f) => { onSpeech = f; }, duck: (ms) => { duckUntil = performance.now() + ms; }, lastVoiced: () => lastVoiced,
        setMuted: (m) => { muted = !!m; if (m) { openUntil = 0; lastVoiced = 0; } },
        // Milliseconds of close (customer) speech between two moments, and their mean level.
        closeIn: (t0, t1) => { let ms = 0, sum = 0; for (let i = 0; i < hist.length; i += 2) if (hist[i] >= t0 && hist[i] <= t1 && hist[i + 1] > 0) { ms += 20; sum += hist[i + 1]; } return { ms, level: ms ? sum / (ms / 20) : 0 }; },
        learn: (level) => { if (level > 0) near = near ? near * 0.7 + level * 0.3 : level; },
        relax: () => { near *= 0.7; },   // after a dropped turn: if the customer got quieter, the bar comes down within a turn or two
        voicedFor: () => { const n = performance.now(); return n - lastVoiced < 150 ? n - runStart : 0; } };   // length of the close speech going on right now
    } catch (e) { return null; }
  }

  // Listening sounds: a quiet "mhm" in Asha's voice while the customer is in the middle of explaining something.
  // Played on the phone only: never sent to the model, never a turn, never during a decision. Spontaneous, not scripted:
  // only in a real pause inside a long turn, at most one every few seconds, a random chance each time, never the same twice.
  function listeningSounds(ctx, gate, ok) {
    const IDS = { en: ['mhm1', 'mhm2', 'uhhuh1', 'hmm1'], other: ['mhm1', 'mhm2', 'hmm1'] };
    const clips = {}; let last = '', lastAt = 0, turnAt = 0, inTurn = false, perTurn = 0, handled = 0, timer;
    IDS.en.forEach(id => fetch('assets/ack/' + id + '.mp3').then(r => r.arrayBuffer()).then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej))).then(buf => {
      const d = buf.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
      let a = 0, z = d.length - 1; while (a < z && Math.abs(d[a]) < pk * 0.06) a++; while (z > a && Math.abs(d[z]) < pk * 0.06) z--;
      clips[id] = { buf, off: Math.max(0, a / buf.sampleRate - 0.02), dur: Math.min(0.95, (z - a) / buf.sampleRate + 0.06) };   // trim the silence, cap the length
    }).catch(() => {}));
    const play = (lang) => {
      const pool = (lang === 'en' || !lang ? IDS.en : IDS.other).filter(id => clips[id] && id !== last); if (!pool.length) return;
      const id = pool[Math.floor(Math.random() * pool.length)], c = clips[id];
      const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = c.buf;
      const t = ctx.currentTime; g.gain.setValueAtTime(0.5, t); g.gain.setTargetAtTime(0, t + c.dur - 0.12, 0.04);
      src.connect(g); g.connect(ctx.destination); gate && gate.duck(c.dur * 1000 + 150); src.start(t, c.off, c.dur);
      last = id; lastAt = performance.now(); perTurn += 1; Diag.log('backchannel', id);
    };
    timer = setInterval(() => {
      const st = ok(); if (!inTurn || !st || !gate) return;
      const now = performance.now(), lv = gate.lastVoiced(), pause = now - lv;
      if (now - turnAt < 3500 || now - lastAt < 6500 || perTurn >= 3) return;       // only inside a long explanation, never often
      if (pause < 380 || pause > 850 || lv === handled) return;                       // a short breath between phrases, once per pause
      handled = lv; if (Math.random() < 0.4) return;                                  // not every pause: keeps it spontaneous
      play(st.lang);
    }, 90);
    return { turnStart: () => { inTurn = true; turnAt = performance.now(); perTurn = 0; }, turnEnd: () => { inTurn = false; }, stop: () => clearInterval(timer) };
  }

  // opts: { language, name, silenceMs,
  //   onPhase('connecting'|'listening'|'user'|'thinking'|'speaking'), onEnd(why), onError(msg),
  //   onUserText, onAssistantText, onLanguage(code, name), onTool(name, args) -> Promise<object returned to the model> }
  async function startVoice(opts) {
    if (window.CIC_Demo && window.CIC_Demo.on) return window.CIC_Demo.startVoice(opts);   // Demo mode: scripted sample call (demo-voice.js)
    let pc, dc, stream, audioEl, ctx, maxTimer, silenceTimer, closed = false;
    let responding = false, queued = false, assistantSpeaking = false, nudges = 0, deadAirNote = '', silenceMs = opts.silenceMs || 7000, paused = false;
    let micLevel = () => 0, aiLevel = () => 0, gate = null, acks = null, mutedNow = false, sess = null, locked = null, other = 0, otherCode = null, lastFix = 0, firstTurn = true;
    // toolsBusy: tool results are still being fetched; nothing may start a reply until they are in the conversation (no reply without the latest state).
    // The scripted opening is always heard in full (owner, 9 Dec 2026: noise and echo were cutting it after "Hi <name>").
    let opening = false, openT = null;
    const endOpening = (why) => { if (!opening) return; opening = false; clearTimeout(openT); send({ type: 'input_audio_buffer.clear' }); Diag.log('app', 'opening finished (' + why + '): listening now'); };
    let toolsBusy = false, stoppedAt = 0, interrupted = false, quietSince = performance.now(), ending = false, endT = null;
    // Background voices: a turn with (almost) no close speech in it is dropped before Asha answers it.
    let turnStart = 0, dropResponse = 0; const dropped = new Set();
    const endSoon = (ms) => { clearTimeout(endT); endT = setTimeout(() => stop('complete'), ms); };
    const busy = () => responding || toolsBusy;
    // The customer's latest turn, for decisions: when it ended, what was heard, and whether the transcription was confident.
    let pendingTx = 0, txWaiters = [], heard = { endedAt: 0, at: 0, text: '', unclear: false };
    const txSettled = () => { if (pendingTx > 0) return; const w = txWaiters; txWaiters = []; w.forEach(f => f()); };

    let ownCreate = 0, frameN = 0; const frames = [], keptFrames = [];   // ownCreate: when the app itself last asked for a reply
    const send = (o) => { if (o.type === 'response.create') ownCreate = performance.now(); if (dc && dc.readyState === 'open') dc.send(JSON.stringify(o)); };
    const phase = (p) => opts.onPhase && opts.onPhase(p);
    // Screens that must appear while Asha says their line (owner, 9 Dec 2026: the NCB note and the car came too early).
    // A waiter fires on the first audio of a reply created after it was registered; deferReply holds the tool reply until
    // the sentence Asha is still saying has finished, so that first audio really is the line that goes with the screen.
    let speakWaiters = [], deferNext = false, replyOnStop = false;
    const fireSpeak = () => { const w = speakWaiters.filter(x => x.armed); if (!w.length) return; speakWaiters = speakWaiters.filter(x => !x.armed); w.forEach(x => { try { x.cb(); } catch (e) {} }); };
    // The goodbye (owner, 9 Dec 2026): once the claim is filed and the customer has nothing else, the APP says the closing,
    // word for word, so Asha never announces it ("I will say the closing"). Their other questions still go to Asha.
    let finalOn = false, byeWait = false;
    const NOTHING_RX = /\b(no|nope|nah|nothing|that'?s (all|it)|all good|i'?m good|no thanks|thank(s| you)|bye|ok(ay)? bye|done|ok(ay)?|alright|fine|theek hai|sari|sare|nahi|nahin|kuch nahi|bas|dhanyavaad|shukriya|ledu|emi ledu|vaddu|illa|illai|onnum illa|nandri|beda|enu illa|dhanyavada)\b|नहीं|कुछ नहीं|बस|ठीक है|ओके|సరే|ఓకే|சரி|ஓகே|ಸರಿ|ಓಕೆ|धन्यवाद|शुक्रिया|थैंक|बाय|లేదు|ఏమీ లేదు|వద్దు|ధన్యవాదాలు|థాంక్స్|బై|இல்லை|ஒன்றுமில்லை|ஒண்ணும் இல்ல|நன்றி|தேங்க்ஸ்|பை|ಇಲ್ಲ|ಏನೂ ಇಲ್ಲ|ಬೇಡ|ಧನ್ಯವಾದ|ಥ್ಯಾಂಕ್ಸ್|ಬೈ/i;
    const ASK_RX = /[?？]|\b(what|when|how|why|where|which|who|can|could|will|would|should|is it|do i|does|kab|kaise|kitna|kitne|kyun|kya hoga|eppudu|ela|enta|enduku|eppo|eppadi|evvalavu|yavaga|hege|eshtu)\b|कब|कैसे|कितन|क्यों|ఎప్పుడు|ఎలా|ఎంత|ఎందుకు|எப்போ|எப்படி|எவ்வளவு|ಯಾವಾಗ|ಹೇಗೆ|ಎಷ್ಟು/i;
    const nothingElse = (t) => { const x = String(t || '').trim(); return !!x && x.split(/\s+/).length <= 8 && NOTHING_RX.test(x) && !ASK_RX.test(x); };
    const sayBye = (why) => {
      const bw = (opts.byeText && opts.byeText()) || '';
      if (ending || closed || !bw) return;
      ending = true; byeWait = true; queued = false; replyOnStop = false; Diag.log('app', 'goodbye (' + why + '): said by the app, then the call ends');
      if (responding) send({ type: 'response.cancel' });
      if (assistantSpeaking || responding) send({ type: 'output_audio_buffer.clear' });
      const n = locked && sess.langs[locked] ? sess.langs[locked].name : 'English';
      send({ type: 'response.create', response: { tool_choice: 'none', instructions: `You are Asha, Acko's AI claim assistant, on a voice call that is ending. Say only this, warmly and naturally, ${n === 'English' ? 'word for word in English' : 'in natural ' + n + ' (the same meaning, never the English sentence; keep the words claim and ACKO in English)'}, in the same voice, pace and Indian accent as before, and nothing else: "${bw.replace(/"/g, "'")}"` } });
      endSoon(20000);   // safety only: the call ends right after the goodbye audio
    };

    // Silence (claim script T01-T03), counted from when Asha stops talking. Noise does not reset it; only real words do.
    let LADDER = [[8000, 'Take your time, I am here.'], [20000, 'Are you still there?'], [30000, 'I am still here whenever you are ready. Just tell me and we will carry on.']];
    let silStart = 0;
    const sayLine = (line) => {
      const n = locked && sess.langs[locked] ? sess.langs[locked].name : 'English';
      Diag.log('silence', line);
      send({ type: 'response.create', response: { tool_choice: 'none', instructions: `You are Asha, Acko's AI claim assistant, on a voice call. The customer has gone quiet. Say only this one short line, calmly, in ${n} only (never English${n === 'English' ? '' : ': say the meaning naturally in ' + n + ', not the English sentence'}), in the same voice, pace and accent as before, in fresh words, and nothing else: "${line}" Never decide or choose anything for them, never say you are saving, filing or booking anything, and never talk about what you are doing.` } });
    };
    const armSilence = () => {
      clearTimeout(silenceTimer);
      if (closed || paused || nudges >= LADDER.length) return;
      if (!silStart) silStart = performance.now();
      const ci = opts.checkIn ? opts.checkIn(nudges) : null;                  // the step on screen: ask them to choose or confirm it
      const wait = Math.max(500, (ci && ci.wait || LADDER[nudges][0]) - (performance.now() - silStart));
      silenceTimer = setTimeout(() => {
        if (closed || paused || busy() || assistantSpeaking) return;
        const c2 = opts.checkIn ? opts.checkIn(nudges) : null;
        const line = (c2 && c2.line) || LADDER[nudges][1]; nudges += 1; sayLine(line);   // Asha speaks; the ladder continues after she stops
      }, wait);
    };
    const holdSilence = () => clearTimeout(silenceTimer);                     // someone is making a sound: pause, do not reset
    const userActive = () => { nudges = 0; silStart = 0; clearTimeout(silenceTimer); };
    const stop = (why) => {
      if (closed) return; closed = true;
      clearTimeout(maxTimer); clearTimeout(silenceTimer); clearTimeout(endT);
      try { dc && dc.close(); } catch (e) {}
      try { pc && pc.close(); } catch (e) {}
      try { gate && gate.stop(); } catch (e) {} try { acks && acks.stop(); } catch (e) {}
      try { stream && stream.getTracks().forEach(t => t.stop()); } catch (e) {}
      try { ctx && ctx.close(); } catch (e) {}
      if (audioEl) { audioEl.srcObject = null; audioEl.remove(); }
      Tele.push('end', why); Tele.flush(true);
      opts.onEnd && opts.onEnd(why);
    };

    let userMuted = false, held = false;
    const micState = () => {
      const m = userMuted || held; if (m === mutedNow) return;
      mutedNow = m;
        if (stream) stream.getAudioTracks().forEach(t => { t.enabled = !m; });
        if (gate) { gate.setMuted(m); if (gate.track) gate.track.enabled = !m; }
        send({ type: 'input_audio_buffer.clear' });
        if (locked) send({ type: 'session.update', session: { type: 'realtime', audio: { input: { turn_detection: m ? null : turn() } } } });
        Diag.log('mic', m ? 'muted: nothing is sent' : 'unmuted');
        if (m) { holdSilence(); acks && acks.turnEnd(); if (!assistantSpeaking && !responding) phase('listening'); } else armSilence();
      };
    const handle = {
      stop: (why) => stop(why || 'user'),
      // Mute is absolute: the mic track, the processed track and the gate are all silenced, anything already captured is
      // thrown away, and turn detection is off, so nothing said while muted can ever reach Asha. Unmuting restores it.
      setMuted: (m) => { userMuted = !!m; micState(); },
      // The app holds the mic while the customer types (their address): Asha neither hears nor answers until it is released.
      hold: (on) => { held = !!on; micState(); Diag.log('mic', on ? 'held by the app (customer is typing)' : 'released'); },
      isMuted: () => mutedNow,
      // Shorter waits for short answers (yes, a choice, a time); more room while they tell the story.
      setPace: (p) => { if (pace === p) return; pace = p; if (locked && !mutedNow) send({ type: 'session.update', session: { type: 'realtime', audio: { input: { turn_detection: turn() } } } }); },
      // Context text for the model (an on-screen event, a shot change). Replies right away unless respond === false.
      sendText: (text, respond = true) => {
        send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
        Diag.log('app', text.slice(0, 160));
        if (respond) { if (busy()) queued = true; else send({ type: 'response.create' }); }   // a reply or tool call is in progress: answer right after it, never lose the event
      },
      // Camera frame as context. Asks for a reply only if Asha has been quiet for a while (no chatter on every frame).
      // Owner, 9 Dec 2026: quick and smooth. Frames come often; only the newest few stay in the conversation (damage frames are
      // kept for the assessment), and Asha is asked to look as soon as she has been quiet for a moment.
      sendFrame: (dataUrl, respond, keep) => {
        const id = 'frm_' + (++frameN) + '_' + Math.random().toString(36).slice(2, 7), list = keep ? keptFrames : frames;
        send({ type: 'conversation.item.create', item: { id, type: 'message', role: 'user', content: [{ type: 'input_image', image_url: dataUrl }] } });
        list.push(id); while (list.length > 3) send({ type: 'conversation.item.delete', item_id: list.shift() });
        if (respond && !busy() && !assistantSpeaking && !ending && performance.now() - quietSince > 2500) send({ type: 'response.create' });
      },
      setFinal: (on) => { if (finalOn === !!on) return; finalOn = !!on; if (locked && !mutedNow) send({ type: 'session.update', session: { type: 'realtime', audio: { input: { turn_detection: turn() } } } }); Diag.log('app', on ? 'claim done: a "nothing else" gets the goodbye from the app' : 'final mode off'); },
      sayBye: (why) => sayBye(why || 'app'),
      onNextSpeech: (cb) => { speakWaiters.push({ cb, armed: false }); },
      deferReply: () => { deferNext = true; },
      // A step changed on screen (a side skipped, the video finished): stop what Asha is saying and drop any reply waiting
      // to be spoken, so no outdated guidance is played. The next sendText then speaks about the new step only.
      interrupt: () => {
        queued = false; replyOnStop = false;
        if (responding) send({ type: 'response.cancel' });
        if (assistantSpeaking || responding) send({ type: 'output_audio_buffer.clear' });
        Diag.log('interrupt', 'step changed on screen: stale guidance cancelled');
      },
      setSilenceMs: (ms) => { silenceMs = ms; },
      pauseSilence: (p) => { paused = p; if (p) clearTimeout(silenceTimer); else armSilence(); },
      newStep: () => { nudges = 0; silStart = 0; if (!assistantSpeaking && !busy()) armSilence(); },
      isBusy: () => busy() || assistantSpeaking,
      levels: () => ({ mic: micLevel(), ai: aiLevel() }),
      language: () => (locked && sess && sess.langs[locked] ? sess.langs[locked].name : ''),
      // What the customer last said (for decisions). settle(ms) waits for the transcription still in flight, at most ms.
      heard: () => ({ ...heard, pending: pendingTx }),
      settle: (ms) => new Promise(res => { if (pendingTx <= 0) return res(); const t = setTimeout(res, ms); txWaiters.push(() => { clearTimeout(t); res(); }); }),
    };

    // Same turn detection the server configured (semantic VAD by default), with automatic replies switched on once the language is locked.
    // Barge-in: the moment the customer starts talking, Asha's audio is cut (the server stops her too, and keeps only
    // what was heard). She listens, then answers or carries on. The local check fires before the server's, on close speech only.
    // Barge-in is local: the server does not cut Asha on any sound it hears (a voice across the room would); the gate
    // cuts her only on the customer's close speech. Pace: semantic turn detection answers faster on short answers.
    let pace = 'long';
    const turn = () => {
      const base = (sess && sess.turn_detection) || { type: 'semantic_vad', eagerness: 'auto' };
      const t = { ...base, create_response: !finalOn, interrupt_response: false };   // final mode: the app answers (goodbye or Asha)
      if (t.type === 'semantic_vad') t.eagerness = base.eagerness === 'low' ? (pace === 'short' ? 'medium' : 'low') : (pace === 'short' ? 'high' : 'auto');   // a published 'low' stays the slower setting
      else if (t.type === 'server_vad' && pace === 'short') t.silence_duration_ms = Math.min(t.silence_duration_ms || 750, 500);
      return t;
    };
    const cutAsha = (why) => {
      if (!assistantSpeaking || closed) return;
      if (opening) { Diag.log('interrupt', 'ignored during the opening line: ' + why); return; }
      interrupted = true; queued = false; replyOnStop = false;
      if (responding) send({ type: 'response.cancel' });
      send({ type: 'output_audio_buffer.clear' });
      Diag.log('interrupt', why);
    };
    // Lock the whole call to one language: swap in that language's instructions and turn automatic replies on.
    const lockLanguage = (code) => {
      if (!sess || !sess.instructions[code]) return;
      locked = code; other = 0; otherCode = null;
      
      // An Indian-language call is transcribed in that language, so code-mixed speech is never turned into English.
      const n = sess.langs[code] ? sess.langs[code].name : '';
      const tx = code === 'en' || !n ? { model: 'gpt-4o-transcribe', prompt: sess.transcribe_prompt }
        : { model: 'gpt-4o-transcribe', language: code, prompt: `A customer in India speaking ${n} about a car insurance claim. Write ${n} in its own script. Everyday English words they mix in (car, bumper, claim, garage, okay, yes) stay in English letters.` };
      send({ type: 'session.update', session: { type: 'realtime', instructions: sess.instructions[code],
        audio: { input: { transcription: tx, turn_detection: turn() } } } });
      Diag.log('language', 'locked to ' + code);
      opts.onLanguage && opts.onLanguage(code, sess.langs[code] ? sess.langs[code].name : 'English');
    };
    // The very first customer turn: Asha waits until the language is known, so her first words are already in it.
    const firstReply = (t) => {
      const d = askedLang(t) || detectLang(t) || 'en';                                         // English unless they clearly spoke a full line in another language
      firstTurn = false; lockLanguage(d);
      // The session instructions (now in that language) drive the reply. A response-level override would replace the whole persona and rules for this turn.
      send({ type: 'response.create' });
    };
    // After the first turn (owner, 8 Dec 2026): stay in the customer's language. An English call follows the customer into
    // an Indian language they speak; an Indian-language call changes only when they ask for a language by name, or clearly
    // speak a line of another Indian language in its own script. English words mixed in never switch a call to English.
    const byScript = (t) => { let best = null, bc = 0; for (const k in SCRIPT) { const n = (t.match(SCRIPT[k]) || []).length; if (n > bc) { best = k; bc = n; } } const lat = (t.match(/[A-Za-z]/g) || []).length; return bc >= 8 && bc >= lat ? best : null; };
    const noteUserLang = (t) => {
      const asked = askedLang(t);
      if (!locked) { const d0 = asked || detectLang(t); if (d0) lockLanguage(d0); return; }
      let d = asked;
      if (!d && locked === 'en') d = detectLang(t);
      if (!d && locked !== 'en') { const sc = byScript(t); if (sc && sc !== locked) d = sc; }
      if (!d || d === locked) return;
      if (d === 'en' && !asked) return;
      lockLanguage(d); const n = sess.langs[d] ? sess.langs[d].name : 'English';
      if (toolsBusy) return;                                                   // the reply after the tool results will already use the new language
      send({ type: 'response.cancel' });
      send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `[APP] From now on speak only ${n}. Never announce, explain or mention the change of language (no "I'll speak ${n} now", no "switching to ${n}"): just answer what they said, in ${n}, briefly, and carry on from where you were. Do not start over or repeat anything already said.` }] } });
      send({ type: 'response.create' });
    };
    // If Asha ever drifts into English while the customer speaks an Indian language, correct her silently for the next turn.
    const checkDrift = (t) => {
      if (!locked || performance.now() - lastFix < 8000) return;
      const indic = Object.values(SCRIPT).reduce((a, r) => a + (t.match(r) || []).length, 0);
      if (locked === 'en' && indic >= 4) {
        lastFix = performance.now();
        send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '[APP] You just spoke another language. The customer speaks English. Speak only Indian English from now on, every sentence, until the app says otherwise. Do not mention this.' }] } });
        return;
      }
      if (locked === 'en' || !isLatinHeavy(t)) return;
      lastFix = performance.now();
      const n = sess.langs[locked].name;
      send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `[APP] You just spoke English. The customer speaks ${n}. From now on speak only ${n}, every sentence. Do not mention this.` }] } });
    };

    // Hard guard (owner, 8 Dec 2026): in a call in an Indian language, a sentence in English is stopped as it starts and said
    // again in the call's language. Talk about the process or the language ("let me wrap this up", "I'll speak Telugu now")
    // is stopped in every language.
    const META_RX = /\b(let me (wrap|proceed|move on|continue|go ahead|switch|quickly|think|just think|review|see where)|let'?s (wrap|proceed|move on)|go(ing)? ahead (to|and)|going ahead with|wrap (this|it|things) up|switch(ing)? (to|over to) (english|hindi|telugu|tamil|kannada)|(speak|talk|continue|reply|answer)(ing)? (to you )?in (english|hindi|telugu|tamil|kannada)|in (english|hindi|telugu|tamil|kannada) (now|from now))\b|(తెలుగు|హిందీ|ఇంగ్లీష్|ఇంగ్లిష్|తమిళ|కన్నడ)\s?లో\s?(మాట్లాడ|చెప్ప|కొనసాగ)|(हिंदी|हिन्दी|अंग्रेज़ी|अंग्रेजी|इंग्लिश|तेलुगु|तमिल|कन्नड़)\s?में\s?(बात|बोल|जारी)|\b(i'?ll|i will|let me|we'?ll|we will|let'?s) (now )?(set (that|this|it) up|move (on|to|ahead)|go ahead|proceed|wrap|get (that|this) (done|sorted) and)|\b(then|next|now) we'?ll (move|go|proceed) (on )?to\b|\bmove (on )?to the (next|documents|next step)|\b(we'?re|we are|i'?m|i am) (now )?(moving|going|heading) (on )?to\b|\blet me set (that|this|it) up|\b(the|a|my) closing( line| statement| message| note)?\b|\b(say|said|give|giving) (the|my|a) (closing|goodbye|good-bye)|\b(i'?ll|i will|let me|now i'?ll|i'?m going to|i am going to) (now )?(close|end|wrap up|finish) (the|this|our) (call|conversation|chat)|\band (then )?(close|end)( the call| it)?[.!]?$|\bclosing\b|(कॉल|call|కాల్|கால்|ಕಾಲ್)\s?(को\s?)?(समाप्त|ख़त्म|खत्म|बंद|end|ముగి|కట్|முடி|ಮುಗಿ)|समापन|ముగింపు|முடிவுரை|\b(i'?m|i am) (just )?going to (walk|line up|go through|run through)|\blet'?s move (on )?to\b|ముగిద్దాం|ముగిస్తాను|ముగిస్తున్నా|समाप्त कर|ख़त्म कर|खत्म कर|आगे बढ़ा(ती|ते|ता) हूँ|\b(i'?ll|i will|let me) take it (forward )?from here\b|\blet'?s (wrap|finish|close)( (it|this|things))? up\b|\b(i'?ll|i will|let me) (close|end|wrap|finish) (this|it|things)( off| up)?\b|\b(and )?then we'?re (all )?done\b/i;
    const BYE_RX = /\b(bye|good-?bye|take care)\b|(^|[\s,.!])(बाय|अलविदा|బై|பை|ಬೈ)([\s,.!]|$)/i;
    const engSentence = (x) => { const lat = (x.match(/[A-Za-z]/g) || []).length, all = (x.match(/\p{L}/gu) || []).length, w = (x.match(/[A-Za-z']+/g) || []).length;
      return w >= 4 && lat / Math.max(1, all) > 0.9 && (x.match(ENGLISH) || []).length >= 2 && !((ROMAN[locked] && x.match(ROMAN[locked])) || []).length; };
    let gResp = null, gText = '', gChecked = 0, gStopped = null, lastGuard = 0;
    const guardDelta = (rid, d) => {
      if (!locked || !d || closed || ending) return;
      if (rid !== gResp) { gResp = rid; gText = ''; gChecked = 0; }
      if (gStopped === rid) return;
      gText += d.replace(/[’‘]/g, "'");
      const parts = gText.split(/(?<=[.!?।])\s+/); const done = parts.slice(0, -1), last = parts[parts.length - 1];
      const cand = done.slice(gChecked).concat(words(last) >= 6 ? [last] : []); gChecked = done.length;
      const bad = cand.find(x => META_RX.test(x) || (locked !== 'en' && engSentence(x)));
      if (!bad || performance.now() - lastGuard < 3000) return;
      lastGuard = performance.now(); gStopped = rid; Diag.log('language', 'stopped: ' + bad.slice(0, 80));
      const n = sess.langs[locked] ? sess.langs[locked].name : 'English';
      send({ type: 'response.cancel' }); send({ type: 'output_audio_buffer.clear' });
      send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: META_RX.test(bad)
        ? `[APP] Never talk about what you are doing or about the language ("${bad.slice(0, 60)}"). Say what you were going to say, without that, in ${n} only, and carry on. Do not mention this.`
        : `[APP] You started a sentence in English ("${bad.slice(0, 60)}"). The customer speaks ${n}: say that again only in ${n}, every sentence, and carry on. Do not mention this.` }] } });
      send({ type: 'response.create' });
    };

    // More than one question in a turn is a mistake: correct Asha silently for the next turn.
    let lastQ = 0;
    const checkQuestions = (t) => {
      const n = (t.match(/[?？]/g) || []).length;
      if (n < 2 || performance.now() - lastQ < 8000) return;
      lastQ = performance.now();
      send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '[APP] You asked more than one question in one turn. From now on ask exactly ONE question per turn, then wait. Do not mention this.' }] } });
    };

    // Repetitive openers ("theek hai", "okay", "got it") make Asha sound scripted: correct her silently.
    const starts = []; let lastAck = 0;
    const ACKS = /^(okay|ok|theek hai|ठीक है|got it|sure|i understand|i see|alright|achha|अच्छा|sari|సరే|సరి|சரி|ಸರಿ)\b/i;
    const checkRepeat = (t) => {
      const head = t.trim().toLowerCase().split(/[\s,.!?।]+/).slice(0, 2).join(' '); starts.push(head); if (starts.length > 4) starts.shift();
      const ack = (t.trim().match(ACKS) || [])[1];
      const used = /theek hai|ठीक है/i.test(t) && starts.slice(0, -1).some(x => /theek|ठीक/.test(x));
      const same = starts.length > 1 && starts[starts.length - 2] === head;
      const ackTwice = ack && starts.slice(-3, -1).some(x => ACKS.test(x));
      if (!(same || ackTwice || used) || performance.now() - lastAck < 10000) return;
      lastAck = performance.now();
      send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `[APP] You keep starting replies the same way${ack ? ' ("' + ack + '")' : ''}. Do not use that word again in this call. React to the specific thing the customer said instead, or start directly with your answer. Do not mention this.` }] } });
    };

    // A sentence Asha already said in this call must never come again (owner, 8 Dec 2026): correct her silently.
    const saidBefore = new Set(); let lastDup = 0;
    const normS = (x) => x.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
    const checkSentences = (t) => {
      const ladder = new Set(LADDER.map(x => normS(x[1])));
      const sents = t.split(/(?<=[.!?।])\s+/).map(normS).filter(x => x.split(' ').length >= 5 && !ladder.has(x));
      const dup = sents.find(x => saidBefore.has(x));
      sents.forEach(x => saidBefore.add(x));
      if (!dup || performance.now() - lastDup < 6000) return;
      lastDup = performance.now(); Diag.log('repeat', dup);
      send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `[APP] You just repeated a sentence you already said earlier in this call ("${dup.slice(0, 120)}"). Never say any sentence twice in this call: if a line was already said, skip it and go straight on. Do not mention this.` }] } });
    };

    const runTool = async (c) => {
      let out;
      const t = performance.now();
      try { out = await opts.onTool(c.name, JSON.parse(c.arguments || '{}')); }
      catch (e) { out = { ok: false, error: 'tool_failed: ' + e.message }; }
      Diag.log('tool', `${c.name} ${c.arguments || ''} -> ${out.ok ? 'ok' : 'REFUSED ' + out.error} | next=${out.next && out.next.step} (${Math.round(performance.now() - t)} ms)`);
      send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: c.call_id, output: JSON.stringify(out) } });
      return out;
    };

    try {
      phase('connecting'); try { localStorage.removeItem('cic_lang'); } catch (e) {}
      if (window.CIC_Static && window.CIC_Static.on) await window.CIC_Static.ensureKey();   // static hosting: ask for the visitor's own OpenAI key first
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1, voiceIsolation: true } });
      // Always open in English; the language locks to whatever the customer speaks first.
      sess = await api('/api/realtime/session', { language: 'auto', name: opts.name || '', returning: opts.returning || null, entry: opts.entry || null });
      deadAirNote = sess.dead_air_note; Tele.start(sess.session_id);
      if (Array.isArray(sess.silence_ladder) && sess.silence_ladder.length === 3) LADDER = LADDER.map((x, i) => [sess.silence_ladder[i] * 1000, x[1]]);
      if (sess.lang_rules) langRules = sess.lang_rules;
      Diag.log('session', { model: sess.model, voice: sess.voice, turn: sess.turn_detection, speed: sess.speed || 'default', static: !!(window.CIC_Static && window.CIC_Static.on) });
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      micLevel = meter(ctx, stream);
      pc = new RTCPeerConnection();
      audioEl = document.createElement('audio'); audioEl.autoplay = true; audioEl.playsInline = true; document.body.appendChild(audioEl);
      pc.ontrack = (e) => { audioEl.srcObject = e.streams[0]; aiLevel = meter(ctx, e.streams[0]); audioEl.play().catch(() => {}); };
      gate = voiceGate(ctx, stream);
      if (gate) gate.onSpeech(() => cutAsha('customer started talking; Asha cut at once'));
      acks = listeningSounds(ctx, gate, () => (!closed && !mutedNow && !assistantSpeaking && !responding && opts.listeningSounds && opts.listeningSounds() ? { lang: locked } : null));
      if (gate && gate.track) pc.addTrack(gate.track, stream); else stream.getTracks().forEach(t => pc.addTrack(t, stream));
      dc = pc.createDataChannel('oai-events');

      dc.onmessage = async (m) => {
        let ev; try { ev = JSON.parse(m.data); } catch (e) { return; }
        switch (ev.type) {
          case 'input_audio_buffer.speech_started': if (mutedNow) break; turnStart = performance.now() - 400; holdSilence(); acks && acks.turnStart();
            if (opening) break;
            if (gate && gate.voicedFor() > 60) { phase('user'); if (assistantSpeaking) cutAsha('customer spoke over Asha; she stopped'); } break;   // only the customer's own close voice
          case 'input_audio_buffer.speech_stopped': stoppedAt = performance.now(); acks && acks.turnEnd(); break;
          case 'input_audio_buffer.committed': {
            const now = performance.now(), c = gate ? gate.closeIn(turnStart || now - 3000, now) : { ms: 999, level: 0 };
            if (opening || mutedNow || (gate && c.ms < 150)) {   // during the opening, muted, or no close speech in it: a voice or noise in the background
              if (ev.item_id) { dropped.add(ev.item_id); send({ type: 'conversation.item.delete', item_id: ev.item_id }); }
              dropResponse = now; stoppedAt = 0; if (!mutedNow && gate) gate.relax();
              Diag.log('background', `ignored a turn with ${c.ms} ms of close speech${opening ? ' (during the opening line)' : mutedNow ? ' (muted)' : ''}`);
              if (!assistantSpeaking && !responding) phase('listening'); armSilence();
              break;
            }
            gate && gate.learn(c.level);
            if (!assistantSpeaking) phase('thinking');
            pendingTx += 1; heard.endedAt = now; break;
          }
          case 'conversation.item.input_audio_transcription.failed': if (dropped.has(ev.item_id)) break; pendingTx = Math.max(0, pendingTx - 1); heard = { ...heard, at: performance.now(), text: '', unclear: true }; Diag.log('customer', '[could not transcribe]'); txSettled(); break;
          case 'response.created':
            if (dropResponse && performance.now() - dropResponse < 800 && ownCreate < dropResponse && ev.response && ev.response.id) {   // the automatic reply to a dropped background turn
              dropResponse = 0; send({ type: 'response.cancel', response_id: ev.response.id }); Diag.log('background', 'reply to a background turn cancelled'); break;
            }
            responding = true; clearTimeout(silenceTimer); speakWaiters.forEach(x => { x.armed = true; }); break;
          case 'response.cancelled': responding = false; Tele.push('cancelled', ''); break;
          case 'output_audio_buffer.started': byeWait = false; fireSpeak(); assistantSpeaking = true; gate && gate.setAssistant(true); acks && acks.turnEnd(); phase('speaking'); if (stoppedAt) { Diag.log('latency', `end of customer speech -> Asha audio: ${Math.round(performance.now() - stoppedAt)} ms`); stoppedAt = 0; } break;
          case 'output_audio_buffer.stopped': case 'output_audio_buffer.cleared':
            assistantSpeaking = false; gate && gate.setAssistant(false);
            if (opening && ev.type === 'output_audio_buffer.stopped') endOpening('said in full');
            if (ending) { if (byeWait || performance.now() - lastGuard < 1500) break; endSoon(1200); break; }   // the goodbye has not started yet, or the guard stopped it: wait
            if (replyOnStop) { replyOnStop = false; send({ type: 'response.create' }); Diag.log('app', 'Asha finished her sentence: the next line (and its screen) now'); }
            quietSince = performance.now(); if (!responding) phase('listening'); armSilence(); break;
          case 'conversation.item.input_audio_transcription.completed':
            if (ev.usage) Tele.push('transcribe_usage', ev.usage);
            if (dropped.has(ev.item_id)) { Diag.log('background', 'not used: ' + String(ev.transcript || '').slice(0, 60)); break; }
            { // confidence: mean token log-probability of the transcription (low = mumbled, distant or overlapping speech)
              pendingTx = Math.max(0, pendingTx - 1);
              const lp = Array.isArray(ev.logprobs) ? ev.logprobs.map(x => x.logprob).filter(Number.isFinite) : [];
              const conf = lp.length ? lp.reduce((a, b) => a + b, 0) / lp.length : null, txt = (ev.transcript || '').trim();
              heard = { ...heard, at: performance.now(), text: txt, conf, unclear: !txt || words(txt) < 1 || (conf !== null && conf < -1.1) };
              if (heard.unclear && txt) Diag.log('unclear', { text: txt.slice(0, 80), conf: conf && +conf.toFixed(2) });
              txSettled();
            }
            if (!(ev.transcript && words(ev.transcript) >= 1)) { if (!responding && !assistantSpeaking) armSilence(); break; }
            if (ev.transcript && ev.transcript.trim()) { userActive(); const tx = ev.transcript.trim(); Diag.log('customer', tx); opts.onUserText && opts.onUserText(tx); if (firstTurn) firstReply(tx); else noteUserLang(tx);
              if (finalOn && !ending) { if (nothingElse(tx)) sayBye('the customer has nothing else'); else if (busy()) queued = true; else send({ type: 'response.create' }); } } break;
          case 'response.output_audio_transcript.delta': guardDelta(ev.response_id, ev.delta); break;
          case 'response.output_audio_transcript.done':
            // The goodbye ends the call: once the claim is filed (or a draft) and Asha says bye, the app hangs up after the audio (owner, 9 Dec 2026).
            if (ev.transcript && !ending && ev.response_id !== gStopped && opts.isFinal && opts.isFinal() && BYE_RX.test(ev.transcript)) { ending = true; Diag.log('app', 'goodbye said: the call ends after it'); if (!assistantSpeaking) endSoon(1500); }
            if (ev.transcript) { Diag.log('asha', (interrupted ? '[interrupted, only part was heard] ' : '') + ev.transcript.trim()); interrupted = false; opts.onAssistantText && opts.onAssistantText(ev.transcript.trim()); checkDrift(ev.transcript); checkQuestions(ev.transcript); checkRepeat(ev.transcript); checkSentences(ev.transcript); } break;
          case 'response.done': {
            responding = false; if (ev.response && ev.response.usage) Tele.push('usage', ev.response.usage);
            if (ev.response && gStopped && ev.response.id === gStopped) break;   // a reply the language guard stopped: its replacement is already on the way
            const calls = ((ev.response && ev.response.output) || []).filter(o => o.type === 'function_call');
            if (calls.length) { queued = false; toolsBusy = true; let outs = []; try { outs = await Promise.all(calls.map(runTool)); } finally { toolsBusy = false; }
              if (outs.some(o => o && o.end)) {   // the call ends here (they chose not to raise a claim): the app says the goodbye
                // Said = the reply already carried the goodbye, not a short filler before the tool.
                const said = ev.response.output.filter(o => o.type === 'message').flatMap(o => o.content || []).map(c => c.transcript || c.text || '').join(' ').trim();
                const bw0 = (opts.byeText && opts.byeText()) || '', spoke = !!said && !!bw0 && said.length >= bw0.length * 0.45;
                if (spoke) { ending = true; Diag.log('app', 'goodbye said: the call ends after it'); if (!assistantSpeaking) endSoon(1500); } else sayBye('the call ends here');
                deferNext = false; break;
              }
              if (outs.length && outs.every(o => o && o.quiet)) { deferNext = false; quietSince = performance.now(); if (!assistantSpeaking) { phase('listening'); armSilence(); } break; }   // video: nothing new to say, Asha keeps watching
              if (!closed) { if (responding) queued = true; else if (deferNext && assistantSpeaking) { replyOnStop = true; Diag.log('app', 'next line waits until Asha finishes her sentence'); } else send({ type: 'response.create' }); }   // a server reply already started (customer spoke): answer the tool result right after it
              deferNext = false; }
            else if (queued) { queued = false; send({ type: 'response.create' }); }
            else if (!assistantSpeaking) { phase('listening'); armSilence(); }
            break;
          }
          case 'error': Diag.log('error', ev.error && (ev.error.code || ev.error.message)); try { console.warn('realtime event error (ignored, call continues):', ev.error && (ev.error.code || ev.error.message)); } catch (e) {} break; // mid-call API hiccups (for example a cancel with nothing to cancel) never reach the customer
        }
      };
      dc.onopen = () => {
        phase('thinking');
        if (opts.firstNote) send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: opts.firstNote }] } });   // context only (e.g. the call starts with the video)
        // Scripted native-language opening, spoken immediately. The model never improvises the first line.
        opening = true; openT = setTimeout(() => endOpening('time limit'), 20000);   // safety: never stay deaf if the audio events go missing
        send({ type: 'response.create', response: { instructions: 'Say exactly this line in English, warmly and naturally, with a natural Indian English accent, and nothing else. Do not translate it: "' + sess.opening.replace(/"/g, "'") + '"' } });
      };
      pc.onconnectionstatechange = () => { Diag.log('conn', pc.connectionState); if (['failed', 'closed'].includes(pc.connectionState)) stop('disconnected'); };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const r = await fetch('https://api.openai.com/v1/realtime/calls', {
        method: 'POST', body: offer.sdp,
        headers: { Authorization: 'Bearer ' + sess.client_secret, 'Content-Type': 'application/sdp' },
      });
      if (!r.ok) throw new Error('OpenAI connection failed (' + r.status + ')');
      await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
      maxTimer = setTimeout(() => stop('time_limit'), (sess.max_seconds || 900) * 1000);
    } catch (e) {
      const msg = e.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in your browser settings.' :
        e.name === 'NotFoundError' ? 'No microphone found on this device.' :
        e.message === 'unauthorized' ? 'Wrong demo access token.' : e.message === 'rate_limited' ? 'Too many tries. Wait a minute.' : (e.message || 'Could not start voice.');
      opts.onError && opts.onError(msg); stop('error');
    }
    return handle;
  }

  // Demo claim status set by the claim handler in the Control Centre (null in static mode or if there is none).
  async function claimStatus(id) {
    if (!id || (window.CIC_Static && window.CIC_Static.on) || (window.CIC_Demo && window.CIC_Demo.on)) return null;
    try { const r = await fetch(BACKEND + '/api/claims/status?id=' + encodeURIComponent(id), { headers: { 'x-demo-token': demoToken() || '' } }); if (!r.ok) return null; const d = await r.json(); return d && d.status ? d : null; } catch (e) { return null; }
  }
  window.CIC_Voice = { startVoice, api, tele: Tele, claimStatus, _gate: voiceGate };   // _gate: for the in-browser input test only
})();
