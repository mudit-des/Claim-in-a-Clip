// Claim in a Clip backend. Holds the OpenAI key; the browser/iOS app only ever gets
// short-lived client secrets. The permanent key is never sent to a client or logged.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const FLOW = require('./flow');
const P = require('./prompts');
const CC = require('./control');   // ACKO AI Control Centre (admin dashboard at /admin)

const {
  OPENAI_API_KEY, OPENAI_REALTIME_MODEL = 'gpt-realtime-2.1', OPENAI_REALTIME_VOICE = 'marin',
  DEMO_ACCESS_TOKEN, PORT = 8787, SESSION_MAX_SECONDS = '900', RATE_LIMIT_PER_MIN = '20', ALLOWED_ORIGIN = '',
} = process.env;

// Turn-taking (OPENAI_TURN_DETECTION: semantic_low default, semantic_auto, server), speaking rate (OPENAI_REALTIME_SPEED) and
// reasoning (OPENAI_REALTIME_REASONING) are read in control.js as the built-in voice configuration. The Control Centre can publish
// another one; the built-in one stays as the rollback target.

if (!OPENAI_API_KEY) { console.error('OPENAI_API_KEY is empty. Add it to backend/.env'); process.exit(1); }
if (!DEMO_ACCESS_TOKEN) { console.error('DEMO_ACCESS_TOKEN is empty. Add it to backend/.env'); process.exit(1); }
// The Control Centre gets a function that mints short-lived client secrets; it never sees the key itself.
async function mintSecret(session) {
  const r = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
    method: 'POST', headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ expires_after: { anchor: 'created_at', seconds: 120 }, session }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('openai_error'); e.status = r.status; e.detail = data?.error?.message || 'unknown'; throw e; }
  return data;
}
CC.init({ FLOW, P, env: { ...process.env, OPENAI_API_KEY: OPENAI_API_KEY ? 'set' : '' }, mint: mintSecret });

const FRONTEND = path.join(__dirname, '..', 'frontend');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.otf': 'font/otf', '.png': 'image/png', '.svg': 'image/svg+xml' };

const hits = new Map(); // ip -> [timestamps]
function rateLimited(ip) {
  const now = Date.now(), win = (hits.get(ip) || []).filter(t => now - t < 60000);
  win.push(now); hits.set(ip, win);
  return win.length > Number(RATE_LIMIT_PER_MIN);
}
function authed(req) {
  const a = Buffer.from(String(req.headers['x-demo-token'] || '')), b = Buffer.from(DEMO_ACCESS_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
async function readJson(req) {
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 65536) break; }
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
function send(res, code, body) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); }

// New calls use the configuration published in the Control Centre (defaults = the .env values above until something is published).
async function createClientSecret(language, name, returning, meta = {}) {
  const code = 'auto'; // every call opens in English; the app locks the language from the customer's first words
  const st = CC.sessionSettings(), c = st.config;
  const session = {
    type: 'realtime', model: c.model, instructions: CC.buildPrompt(code === 'auto' ? null : code, name, returning),
    tools: P.TOOLS, tool_choice: 'auto',
    include: ['item.input_audio_transcription.logprobs'],   // transcription confidence: unclear or distant speech never confirms a decision
    audio: {
      input: {
        transcription: { model: 'gpt-4o-transcribe', prompt: P.TRANSCRIBE_PROMPT },
        turn_detection: st.turn,   // server barge-in on: Asha stops the moment the customer speaks
        ...(c.noise === 'off' ? {} : { noise_reduction: { type: c.noise || 'near_field' } }),
      },
      output: { voice: c.voice, ...(c.speed ? { speed: c.speed } : {}) },
    },
  };
  if (c.reasoning) session.reasoning = { effort: c.reasoning };
  const r = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
    method: 'POST', headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ expires_after: { anchor: 'created_at', seconds: 120 }, session }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('openai_error'); e.status = r.status; e.detail = data?.error?.message || 'unknown'; throw e; }
  return { secret: data, opening: P.openingLine(code, name, returning, meta.entry), language: code, st };
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => { console.error('request failed:', e.message); if (!res.headersSent) send(res, 500, { error: 'server_error' }); else res.end(); });
});

async function handle(req, res) {
  if (ALLOWED_ORIGIN) {
    res.setHeader('access-control-allow-origin', ALLOWED_ORIGIN);
    res.setHeader('access-control-allow-headers', 'content-type,x-demo-token,x-cic-session');
    res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }
  const url = new URL(req.url, 'http://x');

  // The team QR page (GitHub Pages) reads this to tell a live tunnel from Cloudflare's error page; only /health is readable there.
  if (url.pathname === '/health') { if (!ALLOWED_ORIGIN && req.headers.origin === 'https://adithyameroju.github.io') res.setHeader('access-control-allow-origin', req.headers.origin); return send(res, 200, { ok: true, model: OPENAI_REALTIME_MODEL, voice: OPENAI_REALTIME_VOICE }); }

  if (url.pathname === '/api/realtime/session' && req.method === 'POST') {
    if (!authed(req)) return send(res, 401, { error: 'unauthorized' });
    if (rateLimited(req.socket.remoteAddress)) return send(res, 429, { error: 'rate_limited' });
    try {
      const body = await readJson(req);
      const ret = body.returning && typeof body.returning === 'object' ? { claim_id: body.returning.claim_id, incident: body.returning.incident, vehicle: body.returning.vehicle, settlement: body.returning.settlement, next: ['pickup', 'tow', 'drop', 'quick'].includes(body.returning.next) ? body.returning.next : null } : null;
      if (CC.dailyLimitHit()) { CC.log('warn', 'daily session cap reached: new call refused'); return send(res, 429, { error: 'daily_limit' }); }
      const out = await createClientSecret(String(body.language || 'auto'), body.name, ret, { entry: ['video', 'resume'].includes(body.entry) ? body.entry : null });
      const c = out.st.config, rec = CC.onSessionCreated({ name: body.name, returning: !!ret, id: req.headers['x-cic-session'], kind: body.kind === 'sim' ? 'sim' : 'app' }); CC.setUpstreamError(null);
      return send(res, 200, { session_id: rec.id, client_secret: out.secret.value, expires_at: out.secret.expires_at, model: c.model,
        max_seconds: c.max_seconds || Number(SESSION_MAX_SECONDS), voice: c.voice, turn_detection: out.st.turn, speed: c.speed, silence_ladder: c.silence_ladder, lang_rules: c.lang_rules,
        opening: out.opening, language: out.language, dead_air_note: P.DEAD_AIR_NOTE, transcribe_prompt: P.TRANSCRIBE_PROMPT, instructions: CC.promptAll(body.name, ret),
        langs: Object.fromEntries(Object.entries(P.LANGS).map(([k, v]) => [k, { tag: v.tag, name: v.name }])) });
    } catch (e) {
      console.error('session create failed:', e.status || '', e.detail || e.message);
      CC.log('error', `OpenAI session create failed: ${e.status || ''} ${e.detail || e.message}`); CC.setUpstreamError(`${e.status || ''} ${e.detail || e.message}`);
      return send(res, 502, { error: 'upstream_failed', status: e.status || null, detail: e.detail || null });
    }
  }

  // Every model tool call and every on-screen upload goes through the claim decision engine.
  if (url.pathname === '/api/claim/tool' && req.method === 'POST') {
    if (!authed(req)) return send(res, 401, { error: 'unauthorized' });
    const body = await readJson(req);
    const name = String(body.name || '');
    const r = name === 'document_uploaded'
      ? FLOW.documentUploaded(body.state, String((body.args || {}).document || ''))
      : name === 'vehicle_added' ? FLOW.vehicleAdded(body.state, body.args || {})
      : FLOW.applyTool(body.state, name, body.args || {});
    if (req.headers['x-cic-session']) CC.onTool(String(req.headers['x-cic-session']), name, body.args || {}, r);
    return send(res, 200, r);
  }

  // Call events from the app (transcripts, latency, interruptions, usage) for the Control Centre. Never audio, never keys.
  if (url.pathname === '/api/telemetry' && req.method === 'POST') {
    if (!authed(req)) return send(res, 401, { error: 'unauthorized' });
    const body = await readJson(req);
    return send(res, 200, { ok: CC.ingest(String(body.session_id || ''), body.events, body.kind) });
  }
  // The app's Track screen reads the demo claim status set by the claim handler in the Control Centre.
  if (url.pathname === '/api/claims/status' && req.method === 'GET') {
    if (!authed(req)) return send(res, 401, { error: 'unauthorized' });
    return send(res, 200, CC.claimStatus(url.searchParams.get('id') || '') || { status: null });
  }

  if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return CC.handleAdmin(req, res, url);

  // The claim engine for the browser (Demo mode runs it in the page): the same wrapping as scripts/build-pages.sh. No secrets in these files.
  if (req.method === 'GET' && (url.pathname === '/engine/flow.js' || url.pathname === '/engine/prompts.js')) {
    const [file, name] = url.pathname === '/engine/flow.js' ? ['flow.js', 'CIC_FLOW'] : ['prompts.js', 'CIC_PROMPTS'];
    const js = '(function(){var module={exports:{}},exports=module.exports;' + fs.readFileSync(path.join(__dirname, file), 'utf8') + '\nwindow.' + name + '=module.exports;})();';
    res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store' }); return res.end(js);
  }

  // Static frontend (same origin, so a phone can load everything from one URL).
  if (req.method === 'GET') {
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const file = path.normalize(path.join(FRONTEND, rel));
    if (file.startsWith(FRONTEND + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      // Never cached anywhere (browser, phone, Cloudflare tunnel): every load gets the latest files. The page itself gets a fresh
      // version stamp on every load, so its scripts and styles are always fetched again.
      const NOCACHE = { 'cache-control': 'no-store, no-cache, must-revalidate, max-age=0', pragma: 'no-cache', expires: '0', 'cdn-cache-control': 'no-store', 'cloudflare-cdn-cache-control': 'no-store' };
      if (path.basename(file) === 'index.html') {
        const html = fs.readFileSync(file, 'utf8').replace(/\?v=[\w.-]+/g, '?v=' + Date.now().toString(36));
        res.writeHead(200, { 'content-type': MIME['.html'], ...NOCACHE }); return res.end(html);
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', ...NOCACHE });
      return fs.createReadStream(file).pipe(res);
    }
  }
  send(res, 404, { error: 'not_found' });
}

server.listen(PORT, () => console.log(`Backend on http://localhost:${PORT}`));
