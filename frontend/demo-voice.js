// Demo mode: a scripted sample call that needs no OpenAI key, no microphone and no backend.
// It stands in for CIC_Voice.startVoice with the same handle, so every screen works as in a live call.
// Asha's lines are the claim engine's own lines (flow.js LINES), spoken by the browser's built-in voice.
// The customer's lines are a fixed sample. Every step goes through the real claim engine (flow.js), so the screens,
// the checks and the claim number come from the same rules as a live call. The damage assessment in this mode is
// SAMPLE DATA, not an AI result: the call's top bar says "Demo · sample data" for the whole call.
//
// Switch: ?demo=1 turns Demo on (remembered on this device), ?live=1 turns it off. The name screen has a Live/Demo switch.
(function () {
  const KEY = 'cic_mode';
  const qs = location.search;
  try {
    if (/[?&]demo=1\b/.test(qs)) localStorage.setItem(KEY, 'demo');
    if (/[?&]live=1\b/.test(qs)) localStorage.removeItem(KEY);
  } catch (e) {}
  const isOn = () => { try { return localStorage.getItem(KEY) === 'demo'; } catch (e) { return false; } };
  const setOn = (on) => { try { on ? localStorage.setItem(KEY, 'demo') : localStorage.removeItem(KEY); } catch (e) {} window.dispatchEvent(new Event('cic-mode')); };

  // ---- the claim engine, in the browser (same files the GitHub Pages build ships) ----
  const loadJs = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the claim engine.')); document.head.appendChild(s); });
  let engine;
  const eng = () => engine || (engine = (window.CIC_FLOW ? Promise.resolve() : loadJs('engine/flow.js'))
    .then(() => (window.CIC_PROMPTS ? null : loadJs('engine/prompts.js').catch(() => null)))
    .then(() => ({ F: window.CIC_FLOW, P: window.CIC_PROMPTS })));
  async function api(path, body) {
    body = body || {};
    if (path !== '/api/claim/tool') throw new Error('not available in demo mode');
    const { F } = await eng(), n = String(body.name || '');
    return n === 'document_uploaded' ? F.documentUploaded(body.state, String((body.args || {}).document || ''))
      : n === 'vehicle_added' ? F.vehicleAdded(body.state, body.args || {}) : F.applyTool(body.state, n, body.args || {});
  }

  // ---- the browser's built-in voice ----
  const synth = window.speechSynthesis || null;
  let voicePick = null;
  function pickVoice() {
    if (!synth) return null;
    const vs = synth.getVoices(); if (!vs.length) return null;
    const female = /female|veena|isha|lekha|samantha|karen|moira|tessa|serena|zira|aria|jenny|neerja|heera|kalpana|google uk english female/i;
    return vs.find(v => /^en[-_]IN/i.test(v.lang) && female.test(v.name)) || vs.find(v => /^en[-_]IN/i.test(v.lang))
      || vs.find(v => /^en[-_]GB/i.test(v.lang) && female.test(v.name)) || vs.find(v => /^en/i.test(v.lang) && female.test(v.name))
      || vs.find(v => /^en/i.test(v.lang)) || null;
  }
  if (synth) { voicePick = pickVoice(); synth.onvoiceschanged = () => { voicePick = pickVoice(); }; }

  // ---- the sample customer and the sample assessment ----
  const ME = {
    story: 'I was reversing out of my parking spot and hit a pillar. The rear bumper is cracked.',
    ncb: "Yes, let's go ahead.",
    car: "Yes, that's my car.",
    details: "I was backing out and didn't see the pillar. No other vehicle, nobody's hurt. It happened this morning, I was driving, and the car still drives fine.",
    ready: "Yes, I'm ready.",
    quick: 'Yes, quick settlement works for me.',
    file: "Yes, that's all correct. Please file it.",
    bye: "No, that's all. Thank you!",
  };
  const FACTS_STORY = { incident_type: 'accident', what_happened: 'Reversing out of parking, hit a pillar', story_clear: 'yes' };
  const FACTS_DETAILS = { incident_type: 'accident', how: 'reversing out of the parking spot', other_vehicle: 'no', damage_described: 'rear bumper cracked', injuries: 'no', when: 'today morning', driver: 'yes', drivable: 'yes' };
  const SAMPLE_ASSESSMENT = { level: 'surface', parts: ['rear bumper'], seen: 'crack', airbags: 'not_visible', leak: 'not_visible', frame_bent: 'no', loose_part: 'no' };
  const SHOTS = ['plate', 'chassis', 'damage', 'surround'];

  // ---- the scripted call ----
  async function startVoice(opts) {
    let closed = false, speaking = false, userTalking = false, muted = false, paused = false, ending = false;
    let speakWaiters = [], runId = 0, skipNow = null, heardLine = { endedAt: 0, at: 0, text: '', unclear: false };
    const phase = (p) => opts.onPhase && opts.onPhase(p);
    const sleep = (ms, id) => new Promise((res) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); if (skipNow === done) skipNow = null; res(); } skipNow = done; });
    const alive = (id) => !closed && id === runId;
    const firstName = () => { const f = String(opts.name || '').trim().split(/\s+/)[0]; return f && f !== 'there' ? f : ''; };
    const claim = () => (opts.claim && opts.claim()) || null;
    const step = () => (opts.step && opts.step()) || 'story';

    // Speak one line: browser voice when it works, a reading-pace timer when it does not. Skip cuts it short.
    function speak(text, id) {
      return new Promise((resolve) => {
        if (!alive(id) || !text) return resolve();
        const w = speakWaiters; speakWaiters = []; w.forEach(cb => { try { cb(); } catch (e) {} });
        speaking = true; phase('speaking');
        opts.onAssistantText && opts.onAssistantText(text);
        let done = false, timer, guard;
        const finish = () => { if (done) return; done = true; clearTimeout(timer); clearTimeout(guard); if (skipNow === finish) skipNow = null; speaking = false; if (synth) try { synth.cancel(); } catch (e) {} if (alive(id)) phase('listening'); resolve(); };
        skipNow = finish;
        const est = Math.max(1600, text.length * 62);   // reading pace, used as a safety net
        if (synth && !muted) {
          try {
            synth.cancel();
            // Short sentences: Chrome stops long utterances after about 15 seconds.
            const parts = text.match(/[^.!?]+[.!?]*/g) || [text]; let i = 0, heardAudio = false; const t0 = performance.now();
            const next = () => {
              if (done) return;
              // No audio came out (blocked, muted tab, no voice): keep the line on screen for its reading time anyway.
              if (i >= parts.length) { const left = (heardAudio ? 0 : est) - (performance.now() - t0); if (left > 0) timer = setTimeout(finish, left); else finish(); return; }
              const u = new SpeechSynthesisUtterance(parts[i++].trim());
              if (voicePick) { u.voice = voicePick; u.lang = voicePick.lang; } else u.lang = 'en-IN';
              u.rate = 1; u.pitch = 1.05; u.onstart = () => { heardAudio = true; }; u.onend = next; u.onerror = next; synth.speak(u);
            };
            next(); guard = setTimeout(finish, est * 2.2 + 3000);   // safety net if the voice hangs
          } catch (e) { timer = setTimeout(finish, est); }
        } else timer = setTimeout(finish, est);
      });
    }
    // The customer's sample answer: the mic ring moves for a moment, then the words appear in the transcript.
    async function customer(text, id) {
      if (!alive(id)) return false;
      await sleep(900, id); if (!alive(id)) return false;
      userTalking = true; phase('user');
      await sleep(Math.min(2600, 700 + text.length * 22), id);
      userTalking = false; if (!alive(id)) return false;
      const now = performance.now(); heardLine = { endedAt: now, at: now, text, unclear: false };
      opts.onUserText && opts.onUserText(text); phase('thinking');
      await sleep(500, id);
      return alive(id);
    }
    const tool = async (name, args, id) => { if (!alive(id)) return null; try { return await opts.onTool(name, args); } catch (e) { return null; } };

    // One beat per claim step. A step change (from this script or from a tap on screen) starts that step's beat.
    async function beat(id) {
      const { F } = await eng(); const L = F.LINES, c = claim(), s = step();
      const car = c && c.vehicle ? c.vehicle.model : 'car';
      switch (s) {
        case 'story':
          if (!(await customer(ME.story, id))) return;
          return tool('save_claim_facts', FACTS_STORY, id);
        case 'ncb':
          await speak((firstName() ? `Oh no, I'm so sorry, ${firstName()}. I hope you're okay. ` : "Oh no, I'm so sorry. I hope you're okay. ")
            + L.N01.replace('{ncb}', c && c.vehicle && c.vehicle.ncb ? c.vehicle.ncb + ' ' : ''), id);
          if (!(await customer(ME.ncb, id))) return;
          return tool('confirm_ncb', { proceed: 'yes' }, id);
        case 'vehicle':
          await speak(L.V01.replace('{car}', car), id);
          if (!(await customer(ME.car, id))) return;
          return tool('confirm_vehicle', { confirmed: 'yes' }, id);
        case 'describe': case 'follow_up':
          await speak('Thanks for confirming. How exactly did it happen, and was any other vehicle involved?', id);
          if (!(await customer(ME.details, id))) return;
          return tool('save_claim_facts', FACTS_DETAILS, id);
        case 'video_offer':
          await speak(L.F05 + ' ' + L.F07, id);
          if (!(await customer(ME.ready, id))) return;
          return tool('start_video_survey', {}, id);
        case 'video': {
          const say = { plate: L.S01, chassis: L.S02, damage: L.S03, surround: L.S04 };
          let first = true;
          for (;;) {
            if (!alive(id)) return;
            const sh = (claim() && claim().shots) || {}, nx = SHOTS.find(k => !sh[k]);
            if (!nx) return;
            await speak((first ? L.F08 + ' ' : '') + say[nx], id); first = false;
            await sleep(nx === 'surround' ? 4200 : 2600, id);
            if (!alive(id)) return;
            const now = (claim() && claim().shots) || {};
            if (!now[nx]) { const r = await tool('capture_shot', { shot: nx }, id); if (!r || r.ok === false) return; }
            if (step() !== 'video') return;   // the last shot moves the claim on: that step's beat takes over
          }
        }
        case 'assess_damage':
          await speak(L.R01, id); await sleep(1200, id);
          return tool('record_damage_assessment', SAMPLE_ASSESSMENT, id);
        case 'offer_quick':
          await speak(L.F23 + ' ' + L.F24 + ' Would that work for you?', id);
          if (!(await customer(ME.quick, id))) return;
          return tool('choose_settlement', { choice: 'quick' }, id);
        case 'review':
          await speak(L.F25 + ' ' + L.D02 + ' ' + L.F03 + ' ' + L.F04, id);
          if (!(await customer(ME.file, id))) return;
          return tool('confirm_summary', {}, id);
        case 'filed':
          await speak(L.F28 + ' Is there anything else I can help you with?', id);
          if (!(await customer(ME.bye, id))) return;
          return sayBye('demo');
        default:
          phase('listening');   // a step this sample does not cover: the screen's own buttons still work
      }
    }
    function run() { const id = ++runId; if (skipNow) skipNow(); if (synth) try { synth.cancel(); } catch (e) {} speaking = false; setTimeout(() => { if (alive(id)) beat(id); }, 350); }

    async function sayBye() {
      if (ending || closed) return; ending = true; const id = ++runId;
      const f = firstName(); const bw = (opts.byeText && opts.byeText()) || ('Your claim is taken care of by us' + (f ? ', ' + f : '') + '. ACKO is always here to help. Take care!');
      await speak(bw, id); setTimeout(() => stop('complete'), 1500);
    }
    function stop(why) {
      if (closed) return; closed = true; runId++;
      if (skipNow) skipNow(); if (synth) try { synth.cancel(); } catch (e) {}
      opts.onEnd && opts.onEnd(why);
    }
    const wob = (on, base) => on ? base + .25 * Math.abs(Math.sin(performance.now() / 130)) + .15 * Math.abs(Math.sin(performance.now() / 57)) : 0;

    const handle = {
      demo: true,
      skip: () => { if (skipNow) skipNow(); },   // the Skip button in the call's top bar
      stop: (why) => stop(why || 'user'),
      setMuted: (m) => { muted = !!m; if (muted && synth) try { synth.cancel(); } catch (e) {} },
      hold: () => {}, isMuted: () => muted, setPace: () => {}, setFinal: () => {}, pauseSilence: (p) => { paused = !!p; },
      sendText: () => {}, sendFrame: () => {},
      sayBye: () => sayBye(),
      onNextSpeech: (cb) => { speakWaiters.push(cb); }, deferReply: () => {},
      interrupt: () => { if (skipNow) skipNow(); if (synth) try { synth.cancel(); } catch (e) {} },
      newStep: () => { if (!ending) run(); },
      isBusy: () => speaking,
      levels: () => ({ mic: wob(userTalking && !muted, .2), ai: wob(speaking, .3) }),
      language: () => '',
      heard: () => heardLine,
      settle: () => Promise.resolve(),
    };

    phase('connecting');
    try { await eng(); } catch (e) { opts.onError && opts.onError('Could not load the demo.'); stop('error'); return handle; }
    setTimeout(async () => {
      if (closed) return;
      phase('listening');
      // The first beats need the claim step: a call that starts at the video (or a resumed draft) begins there.
      if (opts.firstNote || step() !== 'story') { run(); return; }
      const id = ++runId, f = firstName();
      await speak(`Hi ${f || 'there'}, I'm Asha from Acko. You can talk to me in any language you like. Tell me, what happened?`, id);
      if (alive(id)) beat(id);
    }, 900);
    return handle;
  }

  window.CIC_Demo = { get on() { return isOn(); }, set: setOn, startVoice, api };
})();
