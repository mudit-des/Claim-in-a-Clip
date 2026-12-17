// Static hosting mode (GitHub Pages). There is no backend here, so the claim engine runs in the browser
// and the customer supplies their OWN OpenAI API key when they start a chat. The key is kept on this device
// only (session by default, or localStorage if they tick "remember") and is sent only to api.openai.com.
(function () {
  const on = /\.github\.io$/.test(location.hostname) || /[?&]static=1/.test(location.search);
  if (!on) { window.CIC_Static = { on: false }; return; }
  const KEY = 'cic_openai_key', MODEL = 'gpt-realtime-2.1', VOICE = 'marin';
  const get = () => { try { return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  const forget = () => { try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch (e) {} };
  const save = (k, remember) => { forget(); try { (remember ? localStorage : sessionStorage).setItem(KEY, k); } catch (e) {} };

  const css = document.createElement('style');
  css.textContent = `.kmo{position:absolute;inset:0;z-index:999;display:flex;align-items:flex-end;background:rgba(15,8,40,.55);backdrop-filter:blur(6px);animation:kmf .25s ease both;border-radius:inherit}
  .kmo>form{width:100%;background:#fff;border-radius:28px 28px 0 0;padding:22px 20px calc(24px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px;animation:kmu .32s cubic-bezier(.3,1.2,.5,1) both;font-family:var(--font-sans,system-ui);color:#1c1243}
  .kmo h2{margin:0;font-size:20px} .kmo p{margin:0;font-size:13.5px;line-height:20px;color:#5d5782}
  .kmo input[type=password],.kmo input[type=text]{height:50px;border-radius:14px;border:1.5px solid #d9d3f3;padding:0 14px;font-size:15px;font-family:ui-monospace,monospace;outline:none} .kmo input:focus{border-color:#4e29bb;box-shadow:0 0 0 3px rgba(78,41,187,.15)}
  .kmo label{display:flex;gap:8px;align-items:center;font-size:13px;color:#5d5782}
  .kmo .kb{display:flex;gap:10px} .kmo button{height:50px;border-radius:25px;border:0;font-size:15px;font-weight:600;cursor:pointer;font-family:inherit} .kmo .p{flex:1;background:#4e29bb;color:#fff} .kmo .p:disabled{opacity:.45} .kmo .s{padding:0 20px;background:#f1eefe;color:#3a1b9c}
  .kmo .e{color:#b3261e;font-size:13px;min-height:16px} .kmo small{font-size:11.5px;color:#8a84ad;line-height:16px}
  @keyframes kmf{from{opacity:0}to{opacity:1}} @keyframes kmu{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}`;
  document.head.appendChild(css);

  function ask(note) {
    return new Promise((resolve) => {
      const host = document.querySelector('.phone') || document.body;
      const o = document.createElement('div'); o.className = 'kmo'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'OpenAI API key');
      o.innerHTML = `<form autocomplete="off"><h2>Add your OpenAI API key</h2>
        <p>Asha talks using OpenAI's Realtime voice. Paste your own API key to start the chat. It stays on this device and goes only to OpenAI, never to us.</p>
        <input type="password" name="k" placeholder="sk-..." autocomplete="off" spellcheck="false" aria-label="OpenAI API key">
        <label><input type="checkbox" name="r"> Remember on this device</label>
        <div class="e" role="alert"></div>
        <div class="kb"><button type="button" class="s">Cancel</button><button type="submit" class="p" disabled>Start chat</button></div>
        <small>Voice use is billed to your OpenAI account. Use a key with a spending limit, and remove it from this device when you are done.</small></form>`;
      host.appendChild(o);
      const f = o.firstChild, inp = f.k, go = f.querySelector('.p'), er = f.querySelector('.e');
      if (note) er.textContent = note;
      const done = (v) => { o.remove(); resolve(v); };
      inp.addEventListener('input', () => { go.disabled = inp.value.trim().length < 20; er.textContent = ''; });
      f.querySelector('.s').onclick = () => done(null);
      f.onsubmit = (e) => { e.preventDefault(); const k = inp.value.trim(); if (!/^sk-[A-Za-z0-9_\-]{16,}$/.test(k)) { er.textContent = 'That does not look like an OpenAI API key (it starts with sk-).'; return; } save(k, f.r.checked); done(k); };
      setTimeout(() => inp.focus(), 80);
    });
  }
  async function ensureKey(note) { const k = get(); if (k && !note) return k; const n = await ask(note); if (!n) throw new Error('An OpenAI API key is needed to talk to Asha.'); return n; }

  const loadJs = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the claim engine.')); document.head.appendChild(s); });
  let engine; const eng = () => engine || (engine = loadJs('engine/flow.js?v=' + Date.now()).then(() => loadJs('engine/prompts.js?v=' + Date.now())).then(() => ({ F: window.CIC_FLOW, P: window.CIC_PROMPTS })));

  async function session(body, retry) {
    const { P } = await eng(), key = await ensureKey(retry && 'That key was not accepted by OpenAI. Check it and try again.');
    const name = body.name, ret = body.returning && typeof body.returning === 'object' ? { claim_id: body.returning.claim_id, incident: body.returning.incident, vehicle: body.returning.vehicle, settlement: body.returning.settlement, next: ['pickup', 'tow', 'drop', 'quick'].includes(body.returning.next) ? body.returning.next : null } : null;
    // Same turn-taking as the backend default: semantic VAD, auto eagerness (the app speeds it up for short answers).
    const TURN = { type: 'semantic_vad', eagerness: 'auto', create_response: false, interrupt_response: false };
    const s = {
      type: 'realtime', model: MODEL, instructions: P.buildInstructions(null, name, ret), tools: P.TOOLS, tool_choice: 'auto', include: ['item.input_audio_transcription.logprobs'],
      audio: { input: { transcription: { model: 'gpt-4o-transcribe', prompt: P.TRANSCRIBE_PROMPT }, turn_detection: TURN, noise_reduction: { type: 'near_field' } }, output: { voice: VOICE } },
    };
    const r = await fetch('https://api.openai.com/v1/realtime/client_secrets', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ expires_after: { anchor: 'created_at', seconds: 120 }, session: s }) });
    if (r.status === 401) { forget(); return retry ? Promise.reject(new Error('That OpenAI key was not accepted.')) : session(body, true); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((d.error && d.error.message) || 'OpenAI could not start the session (' + r.status + ').');
    return { client_secret: d.value, expires_at: d.expires_at, model: MODEL, voice: VOICE, turn_detection: TURN, speed: null, max_seconds: 900, opening: P.openingLine('auto', name, ret, body && ['video', 'resume'].includes(body.entry) ? body.entry : null), language: 'auto', dead_air_note: P.DEAD_AIR_NOTE, transcribe_prompt: P.TRANSCRIBE_PROMPT, instructions: P.allInstructions(name, ret), langs: Object.fromEntries(Object.entries(P.LANGS).map(([k, v]) => [k, { tag: v.tag, name: v.name }])) };
  }
  async function api(path, body) {
    body = body || {};
    if (path === '/api/realtime/session') return session(body);
    if (path === '/api/claim/tool') {
      const { F } = await eng(), n = String(body.name || '');
      return n === 'document_uploaded' ? F.documentUploaded(body.state, String((body.args || {}).document || '')) : n === 'vehicle_added' ? F.vehicleAdded(body.state, body.args || {}) : F.applyTool(body.state, n, body.args || {});
    }
    throw new Error('not_found');
  }
  window.CIC_Static = { on: true, api, ensureKey, forget };
})();
