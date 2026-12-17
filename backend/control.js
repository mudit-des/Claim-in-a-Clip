// ACKO AI Control Centre: storage, live events, published configuration and the admin API.
// Desktop-first admin for the Claim in a Clip prototype. Demo only: synthetic data, never connected to ACKO systems.
// Security: the OpenAI key never leaves server.js and is never stored, shown or logged here. Admin access is open only on
// this Mac (loopback, not through the tunnel); anywhere else needs ADMIN_PASSWORD from backend/.env. No raw audio is stored.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const DATA = path.join(__dirname, 'data');
const DIRS = { sessions: path.join(DATA, 'sessions'), evals: path.join(DATA, 'evals'), logs: path.join(DATA, 'logs') };
for (const d of [DATA, ...Object.values(DIRS)]) fs.mkdirSync(d, { recursive: true });
const STORE_FILE = path.join(DATA, 'control.json');
const ADMIN_DIR = path.join(__dirname, 'admin');

const clip = (v, n = 600) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').slice(0, n);
const now = () => Date.now();
const uid = (p) => p + '_' + crypto.randomBytes(5).toString('hex');
const writeAtomic = (file, obj) => { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, file); };

let FLOW, P, ENV, MINT;

// ---------------------------------------------------------------- persistent store (configs, versions, personas, claims, audit)
const VOICES = ['marin', 'cedar', 'coral', 'shimmer', 'ash', 'alloy', 'ballad', 'echo', 'sage', 'verse'];
const PROMPT_GROUPS = {
  'Voice personality': ['Role and Objective', 'Personality and Tone', 'Pacing', 'Variety (avoid sounding robotic)', 'Reference Pronunciations'],
  'Language behaviour': ['Language', 'Accent'],
  'Claim intelligence': ['Listening', 'The facts, in any order', 'Tools', 'Questions and diversions', 'Damage assessment after the video', 'Quick settlement (money settlement)', 'Garage and pickup', 'Video survey', 'Fixed lines'],
  'Policy knowledge': ['Money, time and cover', 'Out of scope and people'],
  'Safety': ['Safety', 'Trouble'],
};
const DYNAMIC_SECTIONS = ['Role and Objective', 'Language', 'Accent', 'Returning customer'];   // built per call (name, language); edited through Voice configuration
const groupOf = (title) => Object.keys(PROMPT_GROUPS).find(g => PROMPT_GROUPS[g].includes(title)) || 'Conversational rules';

let store = null, saveT = null;
function defaultVoiceConfig() {
  const m = ENV.OPENAI_TURN_DETECTION || 'semantic_auto';
  return {
    model: ENV.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1', voice: ENV.OPENAI_REALTIME_VOICE || 'marin', speed: Number(ENV.OPENAI_REALTIME_SPEED) || null,
    turn: m === 'server' ? { mode: 'server', threshold: 0.8, silence_ms: 650 } : { mode: 'semantic', eagerness: m === 'semantic_low' ? 'low' : 'auto' },   // the app answers short replies even faster (eagerness high)
    noise: 'near_field', reasoning: ENV.OPENAI_REALTIME_REASONING || '', max_seconds: Number(ENV.SESSION_MAX_SECONDS) || 900,
    silence_ladder: [8, 20, 30], lang_rules: { min_words: 3, back_to_en: 1 }, accent: {}, lang_extra: {}, persona_note: '',
  };
}
function parseSections(text) {
  const out = []; let cur = null;
  for (const line of String(text).split('\n')) {
    if (line.startsWith('# ')) { cur = { title: line.slice(2).trim(), body: '' }; out.push(cur); }
    else if (cur) cur.body += (cur.body ? '\n' : '') + line;
  }
  return out;
}
function builtinSections() { return parseSections(P.buildInstructions('en', 'the customer', null)).map(s => ({ ...s, group: groupOf(s.title), dynamic: DYNAMIC_SECTIONS.includes(s.title) })); }
function defaultStore() {
  const t = now();
  return {
    version: 1,
    voiceVersions: [{ id: 'v_builtin', label: 'Built-in (backend/.env defaults)', status: 'published', created: t, note: 'The configuration the app used before the Control Centre existed.', config: defaultVoiceConfig() }],
    promptVersions: [{ id: 'p_builtin', label: 'Built-in (prompts.js)', status: 'published', created: t, note: 'The prompt in the code. Rollback target.', builtin: true }],
    personas: [{ id: 'c_default', name: 'Default test customer', city: 'Mumbai', address: FLOW.DEFAULT_PROFILE.address, vehicle: { ...FLOW.DEFAULT_PROFILE.vehicle }, addons: [], exclusions: [], notes: 'The synthetic customer the app has always used.', active: true, created: t }],
    kb: [], slotOverrides: {}, claims: {},
    settings: { retentionDays: 14, dailySessionCap: 0, dailyTokenWarn: 0, pricing: {}, storeRawAudio: false },
    audit: [], evalRuns: [],
  };
}
function loadStore() {
  try { store = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')); } catch { store = defaultStore(); saveStore(true); }
  const d = defaultStore(); for (const k of Object.keys(d)) if (store[k] === undefined) store[k] = d[k];
  const b = store.voiceVersions.find(v => v.id === 'v_builtin'); if (b) b.config = defaultVoiceConfig();   // the built-in version always mirrors the code defaults
  applyRuntime();
}
function saveStore(now_) { clearTimeout(saveT); const w = () => { try { writeAtomic(STORE_FILE, store); } catch (e) { log('error', 'store save failed: ' + e.message); } }; if (now_) w(); else saveT = setTimeout(w, 250); }
function audit(req, action, target, detail) {
  store.audit.unshift({ t: now(), who: isLocal(req) ? 'admin (this Mac)' : 'admin (remote)', action, target: clip(target, 120), detail: clip(detail, 400) });
  store.audit = store.audit.slice(0, 2000); saveStore(); log('audit', `${action} ${target}`); broadcast({ type: 'audit' });
}
const published = (list) => list.find(v => v.status === 'published') || list[0];
const activePersona = () => store.personas.find(p => p.active) || store.personas[0];
function applyRuntime() {   // push published choices into the claim engine
  const p = activePersona(); FLOW.setProfile(p ? { vehicle: p.vehicle, address: p.address } : null);
  FLOW.setSlotOverrides(store.slotOverrides);
}

// ---------------------------------------------------------------- what new voice sessions use
function voiceConfig(id) { const v = id ? store.voiceVersions.find(x => x.id === id) : published(store.voiceVersions); return { ...defaultVoiceConfig(), ...((v || {}).config || {}) }; }
function turnDetection(c) {
  const t = c.turn || {};
  if (t.mode === 'server') return { type: 'server_vad', threshold: Number(t.threshold) || 0.8, prefix_padding_ms: 300, silence_duration_ms: Number(t.silence_ms) || 650, create_response: false, interrupt_response: false };
  return { type: 'semantic_vad', eagerness: ['low', 'medium', 'high', 'auto'].includes(t.eagerness) ? t.eagerness : 'auto', create_response: false, interrupt_response: false };   // barge-in is done by the app on close speech only
}
// Build instructions for one language with the published (or given) prompt version, voice config, knowledge base and persona applied.
function buildPrompt(code, name, ret, opt = {}) {
  const base = P.buildInstructions(code, name, ret), secs = parseSections(base);
  const pv = opt.promptId ? store.promptVersions.find(x => x.id === opt.promptId) : published(store.promptVersions);
  const vc = opt.voice || voiceConfig();
  let out = secs;
  if (pv && !pv.builtin && Array.isArray(pv.sections)) {
    const byTitle = Object.fromEntries(secs.map(s => [s.title, s]));
    out = pv.sections.filter(s => !s.removed).map(s => DYNAMIC_SECTIONS.includes(s.title) && byTitle[s.title] ? byTitle[s.title] : { title: s.title, body: s.body });
    for (const s of secs) if (DYNAMIC_SECTIONS.includes(s.title) && !out.find(o => o.title === s.title)) out.splice(s.title === 'Returning customer' ? out.length : 0, 0, s);
  }
  out = out.map(s => {
    if (s.title === 'Accent' && vc.accent && vc.accent[code || 'en']) return { ...s, body: vc.accent[code || 'en'] };
    if (s.title === 'Language' && vc.lang_extra && vc.lang_extra[code || 'en']) return { ...s, body: s.body + '\n' + vc.lang_extra[code || 'en'] };
    if (s.title === 'Personality and Tone' && vc.persona_note) return { ...s, body: s.body + '\n' + vc.persona_note };
    return s;
  });
  const kb = store.kb.filter(k => k.status === 'published' && k.inPrompt);
  if (kb.length) out.push({ title: 'Approved knowledge (use only these; if unsure, a claims expert confirms)', body: kb.map(k => '- ' + k.title + ': ' + k.body).join('\n') });
  const pe = activePersona();
  if (pe && pe.id !== 'c_default' && ((pe.addons || []).length || (pe.exclusions || []).length))
    out.push({ title: 'This customer\'s policy (synthetic test data)', body: `Policy: ${pe.vehicle.policy || 'Comprehensive'}. Add-ons: ${(pe.addons || []).join(', ') || 'none'}. Exclusions: ${(pe.exclusions || []).join(', ') || 'none listed'}. Use this only if they ask what their policy includes; never say a claim is covered, never quote an amount or a number of days.` });
  return out.map(s => '# ' + s.title + '\n' + s.body).join('\n');
}
function promptAll(name, ret, opt) { return Object.fromEntries(Object.keys(P.LANGS).map(k => [k, buildPrompt(k, name, ret, opt)])); }
function sessionSettings() {
  const c = voiceConfig();
  return { config: c, turn: turnDetection(c), promptId: published(store.promptVersions).id, voiceId: published(store.voiceVersions).id, personaId: (activePersona() || {}).id };
}

// ---------------------------------------------------------------- sessions and events
const sessions = new Map(); const dirty = new Set(); let flushT = null;
function loadSessions() {
  for (const f of fs.readdirSync(DIRS.sessions).filter(f => f.endsWith('.json'))) {
    try { const s = JSON.parse(fs.readFileSync(path.join(DIRS.sessions, f), 'utf8')); sessions.set(s.id, s); } catch {}
  }
}
function persist(s) { dirty.add(s.id); clearTimeout(flushT); flushT = setTimeout(flush, 400); }
function flush() { for (const id of dirty) { const s = sessions.get(id); if (s) try { writeAtomic(path.join(DIRS.sessions, id + '.json'), s); } catch (e) { log('error', 'session save failed: ' + e.message); } } dirty.clear(); }
function prune() {
  const keep = (store.settings.retentionDays || 14) * 864e5, cut = now() - keep;
  for (const [id, s] of sessions) if ((s.ended || s.last || s.started) < cut) { sessions.delete(id); try { fs.unlinkSync(path.join(DIRS.sessions, id + '.json')); } catch {} }
  for (const f of fs.readdirSync(DIRS.logs)) { const d = Date.parse(f.slice(0, 10)); if (d && d < cut) try { fs.unlinkSync(path.join(DIRS.logs, f)); } catch {} }
}
function newSession(id, kind, extra = {}) {
  const s = { id, kind, started: now(), last: now(), ended: null, end_reason: null, name: '', config: {}, language: 'en', transcript: [], tools: [], events: [], state: null, step: 'start',
    usage: { in_text: 0, in_audio: 0, in_cached: 0, in_image: 0, out_text: 0, out_audio: 0, tr_in: 0, tr_out: 0, responses: 0 }, latency: [], interruptions: 0, cancelled: 0, errors: [], ratings: null, claim_id: null, ...extra };
  sessions.set(id, s); persist(s); return s;
}
function getSession(id, kind) {
  id = clip(id, 40).replace(/[^\w-]/g, ''); if (!id) return null;
  return sessions.get(id) || newSession(id, kind || (id.startsWith('sim') ? 'sim' : id.startsWith('pg') ? 'playground' : 'app'));
}
const MAX_EVENTS = 4000;
function pushEvent(s, type, data) { s.last = now(); if (s.events.length < MAX_EVENTS) s.events.push({ t: now(), type, data }); }

function onSessionCreated(meta) {
  const st = sessionSettings(), want = clip(meta.id, 40).replace(/[^\w-]/g, '');
  const id = want && /^sim/.test(want) ? want : uid('ses');
  const old = sessions.get(id);
  const s = old ? Object.assign(old, { name: clip(meta.name, 40), config: { ...old.config } }) : newSession(id, meta.kind || 'app', {});
  Object.assign(s, { name: clip(meta.name, 40), config: { model: st.config.model, voice: st.config.voice, speed: st.config.speed, turn: st.turn, noise: st.config.noise, reasoning: st.config.reasoning || '', prompt_version: st.promptId, voice_version: st.voiceId, persona: st.personaId, returning: !!meta.returning, ...(s.kind === 'sim' ? { mode: 'text simulation' } : {}) } });
  pushEvent(s, 'session', { created: true, returning: !!meta.returning });
  log('info', `voice session ${id} created (${st.config.model}, ${st.config.voice})`); broadcast({ type: 'session', id }); return s;
}
function onTool(sessionId, name, args, r) {
  const s = getSession(sessionId); if (!s) return;
  const prev = s.tools[s.tools.length - 1];
  const dup = prev && prev.name === name && JSON.stringify(prev.args) === JSON.stringify(args) && now() - prev.t < 2000;
  s.tools.push({ t: now(), name, args: JSON.parse(clip(JSON.stringify(args || {}), 1500) || '{}'), ok: !!r.ok, error: r.error ? clip(r.error, 200) : null, step: r.next && r.next.step, ui: r.next && r.next.ui && r.next.ui.mode, instruct: clip(r.next && r.next.instruct, 700), dup: !!dup });
  s.state = r.state; s.step = (r.next && r.next.step) || s.step; s.last = now();
  if (!r.ok) log('warn', `${s.id}: ${name} refused: ${clip(r.error, 160)}`);
  if (r.state && r.state.raised && !s.claim_id) registerClaim(s);
  persist(s); broadcast({ type: 'session', id: s.id });
}
const KINDS = ['session', 'language', 'customer', 'asha', 'app', 'interrupt', 'latency', 'silence', 'error', 'conn', 'usage', 'transcribe_usage', 'cancelled', 'end', 'video', 'tool', 'state', 'why-next', 'phase', 'meta', 'rating', 'backchannel', 'unclear', 'decision', 'barge_ignored'];
function ingest(sessionId, events, kind) {
  const s = getSession(sessionId, kind); if (!s || !Array.isArray(events)) return false;
  for (const e of events.slice(0, 200)) {
    const type = String(e && e.type || ''); if (!KINDS.includes(type)) continue;
    const d = e.data;
    if (type === 'customer' || type === 'asha') { const text = clip(d, 1200).trim(); if (text) { s.transcript.push({ t: now(), who: type === 'customer' ? 'customer' : 'asha', text }); pushEvent(s, type, text); } continue; }
    if (type === 'usage' && d && typeof d === 'object') { const it = d.input_token_details || {}, ot = d.output_token_details || {}; const u = s.usage;
      u.in_text += +it.text_tokens || 0; u.in_audio += +it.audio_tokens || 0; u.in_cached += +it.cached_tokens || 0; u.in_image += +it.image_tokens || 0; u.out_text += +ot.text_tokens || 0; u.out_audio += +ot.audio_tokens || 0; u.responses += 1; continue; }
    if (type === 'transcribe_usage' && d && typeof d === 'object') { s.usage.tr_in += +d.input_tokens || 0; s.usage.tr_out += +d.output_tokens || 0; continue; }
    if (type === 'latency') { const ms = +(String(d).match(/(\d+)\s*ms/) || [])[1] || +d; if (ms > 0 && ms < 60000) s.latency.push(ms); }
    if (type === 'interrupt') s.interruptions += 1;
    if (type === 'cancelled') s.cancelled += 1;
    if (type === 'language') { const m = String(d).match(/locked to (\w+)/); if (m) s.language = m[1]; }
    if (type === 'error') { s.errors.push({ t: now(), msg: clip(typeof d === 'string' ? d : JSON.stringify(d), 300) }); log('error', `${s.id}: client error ${clip(typeof d === 'string' ? d : JSON.stringify(d), 200)}`); }
    if (type === 'end') { s.ended = now(); s.end_reason = clip(d, 40); }
    if (type === 'meta' && d && typeof d === 'object') { if (d.name) s.name = clip(d.name, 40); if (d.kind) s.kind = clip(d.kind, 20); if (d.scenario) s.scenario = clip(d.scenario, 40); if (d.config) s.config = { ...s.config, ...d.config }; continue; }
    pushEvent(s, type, typeof d === 'string' ? clip(d, 600) : JSON.parse(clip(JSON.stringify(d ?? null), 1500) || 'null'));
  }
  persist(s); broadcast({ type: 'session', id: s.id }); return true;
}

// Derived view of a session: what the dashboard lists and inspects. Heuristics are labelled as such.
const FACTS = ['how', 'other_vehicle', 'injuries', 'driver', 'drivable'];
function stateView(st) {
  if (!st) return { known: {}, missing: ['story', 'damage', 'when', ...FACTS], ambiguous: [] };
  const known = {}, missing = [], ambiguous = [];
  const add = (k, v) => { if (v === 'unknown' || v === '' || v == null) missing.push(k); else { known[k] = v; if (v === 'unsure') ambiguous.push(k); } };
  add('story', st.what_happened); add('damage', st.damage_desc); add('when', st.when); for (const k of FACTS) add(k, st[k]);
  if (st.location) known.location = st.location; if (st.garage) known.garage = st.garage;
  return { known, missing, ambiguous };
}
function issues(s) {
  const out = [];
  const gaps = []; let lastCust = -1;
  s.tools.forEach((t, i) => { const m = /ask only this gap[^:]*: ([^(?"]{0,60})/.exec(t.instruct || ''); if (m) gaps.push({ i, t: t.t, gap: m[1].trim().slice(0, 40) }); });
  for (let i = 1; i < gaps.length; i++) if (gaps[i].gap === gaps[i - 1].gap && s.transcript.some(x => x.who === 'customer' && x.t > gaps[i - 1].t && x.t < gaps[i].t)) out.push({ kind: 'possible repeated question', detail: gaps[i].gap, heuristic: true });
  for (const t of s.tools) { if (t.dup) out.push({ kind: 'duplicate tool call', detail: t.name }); if (!t.ok && /current step is/.test(t.error || '')) out.push({ kind: 'state out of sync (tool refused)', detail: t.name + ': ' + t.error }); }
  for (const x of s.transcript) if (x.who === 'asha' && (x.text.match(/\?/g) || []).length > 1) out.push({ kind: 'more than one question in a turn', detail: x.text.slice(0, 90), heuristic: true });
  for (const e of s.events) if (e.type === 'asha' && /\[interrupted/.test(e.data)) out.push({ kind: 'Asha interrupted mid-sentence', detail: String(e.data).slice(0, 80) });
  return out;
}
const pct = (a, p) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
function cost(s) {
  const pr = (store.settings.pricing || {})[s.config.model] || null, tp = (store.settings.pricing || {})['gpt-4o-transcribe'] || null;
  if (!pr) return null; const u = s.usage, M = 1e6, n = (x) => Number(x) || 0;
  return ((u.in_text - Math.min(u.in_cached, u.in_text)) * n(pr.text_in) + Math.min(u.in_cached, u.in_text) * n(pr.cached_in) + u.in_audio * n(pr.audio_in) + u.in_image * n(pr.image_in) + u.out_text * n(pr.text_out) + u.out_audio * n(pr.audio_out)) / M
    + (tp ? (u.tr_in * n(tp.audio_in) + u.tr_out * n(tp.text_out)) / M : 0);
}
function summary(s) {
  const st = s.state || {}, dur = ((s.ended || s.last) - s.started) / 1000;
  const raisedAt = (s.tools.find(t => t.step === 'filed') || {}).t;
  return { id: s.id, kind: s.kind, scenario: s.scenario || null, name: s.name, started: s.started, last: s.last, ended: s.ended, end_reason: s.end_reason, active: !s.ended && now() - s.last < 90000,
    duration: Math.round(dur), language: s.language, step: s.step, incident: st.incident || null, raised: !!st.raised, claim_id: st.claim_id || null, resolution: st.raised ? st.settlement : null,
    handover: !!st.handover, turns: s.transcript.length, tools: s.tools.length, refusals: s.tools.filter(t => !t.ok).length, errors: s.errors.length, interruptions: s.interruptions, cancelled: s.cancelled,
    latency_p50: pct(s.latency, 0.5), latency_p90: pct(s.latency, 0.9), tokens: Object.entries(s.usage).filter(([k]) => k !== 'responses').reduce((a, [, v]) => a + v, 0), cost: cost(s),
    completion_s: raisedAt ? Math.round((raisedAt - s.started) / 1000) : null, issues: issues(s).length, config: s.config, rated: !!s.ratings };
}
function detail(s) {
  const sv = stateView(s.state), last = s.tools[s.tools.length - 1];
  const asha = s.transcript.filter(x => x.who === 'asha');
  return { ...summary(s), transcript: s.transcript, tools: s.tools, events: s.events.slice(-1500), state: s.state, view: sv, issues: issues(s), usage: s.usage, latency: s.latency, errors: s.errors, ratings: s.ratings,
    why: last ? { step: last.step, ui: last.ui, instruct: last.instruct, tool: last.name } : null, active_question: asha.length ? asha[asha.length - 1].text : '', route: routeWhy(s.state) };
}
// Why this claim resolution route: the engine's own rules applied to the observable state.
function routeWhy(st) {
  if (!st || !st.damage) return null;
  const sev = FLOW.severity(st), r = [];
  if (st.damage === 'unclear') r.push('The video did not show the damage clearly.');
  else r.push(`Video assessment: ${st.damage === 'surface' ? 'surface (minor)' : 'structural (major)'}${(st.parts || []).length ? ' – ' + st.parts.join(', ') : ''}.`);
  r.push('Quick settlement is offered to every customer (step 6), whatever the damage.');
  if (st.settlement === 'quick') r.push('Accepted → straight to the licence and RC upload.');
  if (st.settlement === 'standard') r.push('Declined → location, network garage, free pickup or self-drop, pickup slot.');
  return { severity: sev, route: st.settlement || null, reasons: r };
}

// ---------------------------------------------------------------- claims registry (demo statuses, synced to the app's Track screen)
const FLOWS = {
  quick: ['Reported', 'Under review', 'Approved', 'Amount shared', 'Settled', 'Closed'],
  standard: ['Reported', 'Under review', 'Car with garage', 'Repair in progress', 'Repair complete', 'Settled', 'Closed'],
  survey: ['Reported', 'Survey scheduled', 'Survey done', 'Under review', 'Approved', 'Settled', 'Closed'],
};
function registerClaim(s) {
  const st = s.state; s.claim_id = st.claim_id;
  if (store.claims[st.claim_id]) return;
  const res = ['quick', 'survey'].includes(st.settlement) ? st.settlement : 'standard';
  store.claims[st.claim_id] = { claim_id: st.claim_id, session_id: s.id, created: now(), resolution: res, status: res === 'survey' ? 'Survey scheduled' : 'Reported', history: [{ t: now(), status: res === 'survey' ? 'Survey scheduled' : 'Reported', by: 'Asha (voice)' }], notes: '',
    snapshot: { name: s.name, vehicle: st.vehicle, what: st.what_happened, damage: st.damage_desc, when: st.when, injuries: st.injuries, driver: st.driver, drivable: st.drivable, video: st.video, zones: Object.keys(st.zones || {}).length, assessment: st.damage, parts: st.parts, garage: st.garage, pickup: st.pickup, survey: st.survey, docs: st.docs } };
  saveStore(); log('info', `claim ${st.claim_id} raised (${res})`); broadcast({ type: 'claim', id: st.claim_id });
}
function claimStatus(id) {
  const c = store.claims[clip(id, 40)]; if (!c) return null;
  const steps = FLOWS[c.resolution] || FLOWS.standard;
  return { claim_id: c.claim_id, status: c.status, steps, index: Math.max(0, steps.indexOf(c.status)), updated: c.history[c.history.length - 1].t, resolution: c.resolution };
}

// ---------------------------------------------------------------- logs and live stream
const ring = [];
function log(level, msg) {
  const e = { t: now(), level, msg: clip(msg, 500) }; ring.push(e); if (ring.length > 800) ring.shift();
  try { fs.appendFileSync(path.join(DIRS.logs, new Date().toISOString().slice(0, 10) + '.jsonl'), JSON.stringify(e) + '\n'); } catch {}
  broadcast({ type: 'log', e });
}
const streams = new Set();
function broadcast(m) { const line = 'data: ' + JSON.stringify(m) + '\n\n'; for (const r of streams) try { r.write(line); } catch {} }

// ---------------------------------------------------------------- admin auth (loopback only, or ADMIN_PASSWORD)
const SECRET = crypto.randomBytes(32);
function isLocal(req) {
  const a = req.socket.remoteAddress || '', loop = a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
  return loop && !req.headers['cf-connecting-ip'] && !req.headers['cf-ray'] && !req.headers['x-forwarded-for'];
}
const sign = (v) => crypto.createHmac('sha256', SECRET).update(v).digest('hex');
function cookieOk(req) {
  const m = /(?:^|;\s*)cic_admin=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return false;
  const [ts, mac] = decodeURIComponent(m[1]).split('.'); if (!ts || !mac || now() - Number(ts) > 12 * 36e5) return false;
  const a = Buffer.from(mac), b = Buffer.from(sign(ts)); return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const adminOk = (req) => isLocal(req) || cookieOk(req);
const loginHits = new Map();

// ---------------------------------------------------------------- background jobs (AI evaluation, simulated calls)
const jobs = new Map();
function runJob(kind, args, label, onDone, extraEnv) {
  const id = uid('job'), out = [];
  const child = spawn(process.execPath, ['--experimental-websocket', ...args], { cwd: __dirname, env: { ...process.env, ...(extraEnv || {}) } });
  const job = { id, kind, label, started: now(), ended: null, code: null, tail: '' };
  const take = (b) => { out.push(String(b)); job.tail = out.join('').split('\n').slice(-60).join('\n').slice(-6000); broadcast({ type: 'job', id }); };
  child.stdout.on('data', take); child.stderr.on('data', take);
  child.on('close', (code) => { job.ended = now(); job.code = code; log(code === 0 ? 'info' : 'error', `${kind} job ${label} finished with code ${code}`); try { onDone && onDone(job, out.join('')); } catch (e) { log('error', 'job post-processing failed: ' + e.message); } broadcast({ type: 'job', id }); });
  jobs.set(id, job); log('info', `${kind} job started: ${label}`); return job;
}

// ---------------------------------------------------------------- admin HTTP
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
function send(res, code, body) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); }
async function readJson(req, max = 400000) { let raw = ''; for await (const c of req) { raw += c; if (raw.length > max) break; } try { return raw ? JSON.parse(raw) : {}; } catch { return {}; } }
const inRange = (s, q) => (!q.from || s.started >= +q.from) && (!q.to || s.started <= +q.to);

function overview(q) {
  const list = [...sessions.values()].filter(s => inRange(s, q) && (q.kind === 'all' || (q.kind ? s.kind === q.kind : s.kind === 'app')));
  const sm = list.map(summary), voice = sm.filter(x => x.kind !== 'sim'), started = sm.filter(x => x.incident), done = sm.filter(x => x.raised);
  const abandoned = sm.filter(x => x.kind !== 'playground' && x.ended && !x.raised && !x.handover); // playground tests never raise a claim
  const lat = list.flatMap(s => s.latency), comp = done.map(x => x.completion_s).filter(Boolean);
  const langs = {}, res = { quick: 0, standard: 0, survey: 0 };
  for (const x of sm) langs[x.language || 'en'] = (langs[x.language || 'en'] || 0) + 1;
  for (const x of done) res[x.resolution in res ? x.resolution : 'standard'] += 1;
  const usage = list.reduce((a, s) => { for (const k in s.usage) a[k] = (a[k] || 0) + s.usage[k]; return a; }, {});
  const costs = sm.map(x => x.cost).filter(x => x != null);
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const today = [...sessions.values()].filter(s => s.started >= +day && s.kind === 'app').length;
  const recent = [...ring].reverse().filter(e => e.level !== 'debug').slice(0, 25);
  return { counts: { sessions: sm.length, claims_initiated: started.length, claims_completed: done.length, abandoned: abandoned.length, handovers: sm.filter(x => x.handover).length },
    completion_rate: started.length ? done.length / started.length : null, avg_completion_s: comp.length ? Math.round(comp.reduce((a, b) => a + b, 0) / comp.length) : null,
    avg_duration_s: sm.length ? Math.round(sm.reduce((a, x) => a + x.duration, 0) / sm.length) : null, latency: { p50: pct(lat, 0.5), p90: pct(lat, 0.9), n: lat.length },
    languages: langs, resolution: res, usage, cost: costs.length ? costs.reduce((a, b) => a + b, 0) : null, cost_priced: !!Object.keys(store.settings.pricing || {}).length,
    errors: list.reduce((a, s) => a + s.errors.length, 0) + ring.filter(e => e.level === 'error' && inRange({ started: e.t }, q)).length,
    refusals: sm.reduce((a, x) => a + x.refusals, 0), today_sessions: today, cap: store.settings.dailySessionCap || 0,
    health: { server: 'up', uptime_s: Math.round(process.uptime()), openai_key: ENV.OPENAI_API_KEY ? 'set (hidden)' : 'missing', last_upstream_error: lastUpstreamError, active_sessions: sm.filter(x => x.active).length },
    recent, prompt: published(store.promptVersions).label, voice: published(store.voiceVersions).label, persona: (activePersona() || {}).name };
}
let lastUpstreamError = null;

function journeyMap() {
  const L = FLOW.LINES;
  const N = (id, stage, label, kind, lines, needs, next) => ({ id, stage, label, kind, lines: (lines || []).map(k => ({ id: k, text: L[k] || '' })), needs: needs || [], next: next || [] });
  return [
    N('story', '1 What happened', 'Tell us what happened', 'mandatory', ['F02'], ['the story'], ['vehicle']),
    N('vehicle', '2 Your car', 'Confirm the car (screen)', 'mandatory', ['V01', 'V02'], ['customer confirms the car'], ['describe']),
    N('describe', '3 Accident and damage', 'Describe the accident and damage', 'mandatory', [], ['how it happened (if not said)', 'another vehicle involved (if not said)', 'damage (type and part)'], ['follow_up']),
    N('follow_up', '4 Follow-ups', 'Follow-up questions', 'mandatory', [], ['serious injury', 'can drive it or needs towing', 'when', 'who was driving'], ['video_offer']),
    N('video_offer', '5 Video', 'Offer the guided video', 'mandatory', ['F05', 'F07', 'VL1'], ['yes, or later (documents, then a draft)'], ['video', 'docs']),
    N('video', '5 Video', 'Guided video: number plate, chassis number, damage, walk-around', 'mandatory', ['F08', 'S01', 'S02', 'S03', 'S04'], ['4 steps captured (Skip counts as captured)'], ['assess_damage']),
    N('assess_damage', '5 Video', 'Preliminary assessment from the video (silent)', 'mandatory', [], ['level, parts, signs seen'], ['offer_quick']),
    N('offer_quick', '6 Quick settlement', 'Quick settlement offer (everyone)', 'mandatory', ['VD', 'F23', 'F24', 'F26'], ['accept or decline'], ['docs', 'location']),
    N('location', '7 Location', 'Current location, then the typed address (Asha waits silently)', 'conditional', ['G01'], ['GPS button, then the address'], ['garage_reco']),
    N('garage_reco', '8 Garage', 'Nearest recommended garage', 'conditional', ['G03'], ['yes, or show others'], ['pickup_offer', 'garage_list']),
    N('garage_list', '8 Garage', 'Short list of other garages', 'conditional', ['G02'], ['one of the garages'], ['pickup_offer']),
    N('pickup_offer', '9 Pickup', 'Free pickup or self-drop (free towing if it cannot be driven)', 'conditional', ['F17', 'T17'], ['pickup or drop'], ['pickup_slot', 'docs']),
    N('pickup_slot', '10 Pickup slot', 'Choose a pickup slot', 'conditional', ['F32', 'T32', 'P01'], ['a day within 7 days and a time'], ['docs']),
    N('docs', '11 Documents', 'Upload RC and DL', 'mandatory', ['F18'], ['both uploaded'], ['review', 'draft']),
    N('draft', '11 Documents', 'Saved as draft (documents or the video later)', 'conditional', ['D01', 'C04'], ['both uploaded later, or the video later'], ['review', 'video']),
    N('review', '12 Review', 'Review claim (screen)', 'mandatory', ['F03', 'F04', 'F06'], ['customer confirms'], ['filed']),
    N('filed', '13 File', 'Claim filed, anything else, reassuring goodbye for their flow', 'mandatory', ['F28', 'F28P', 'F28T', 'C01', 'C02', 'C02T', 'C03'], ['nothing else, bye, or silence'], []),
  ];
}
function journeyStats(q) {
  const list = [...sessions.values()].filter(s => inRange(s, q) && s.kind !== 'playground');
  const st = {};
  const g = (k) => (st[k] = st[k] || { reached: 0, dropped: 0, refusals: 0, time_ms: [] });
  for (const s of list) {
    const seen = new Set(); let prevT = s.started, prevStep = 'story';
    for (const t of s.tools) { if (t.step) { if (!seen.has(t.step)) { g(t.step).reached++; seen.add(t.step); } if (t.step !== prevStep) { g(prevStep).time_ms.push(t.t - prevT); prevT = t.t; prevStep = t.step; } } if (!t.ok) g(prevStep).refusals++; }
    if (!(s.state && s.state.raised) && s.ended) g(s.step || 'story').dropped++;
  }
  for (const k in st) { const a = st[k].time_ms; st[k].avg_s = a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length / 1000) : null; delete st[k].time_ms; }
  return st;
}

// Headless engine scenario (no API call, no cost): what route the engine picks for a given video result.
function engineScenario(b) {
  const lvl = { minor: 'surface', major: 'structural', unclear: 'unclear' }[b.severity] || 'surface';
  let s = null; const steps = [];
  const T = (n, a) => { const r = FLOW.applyTool(s, n, a); s = r.state; steps.push({ tool: n, args: a, ok: r.ok, error: r.error || null, step: r.next.step, ui: r.next.ui && r.next.ui.mode, instruct: r.next.instruct }); return r; };
  T('save_claim_facts', { incident_type: 'accident', what_happened: 'test scenario', story_clear: 'yes' });
  T('confirm_vehicle', { confirmed: 'yes' });
  T('save_claim_facts', { incident_type: 'accident', how: 'test', other_vehicle: 'no', damage_described: 'rear bumper', when: 'today', injuries: 'no', driver: 'yes', drivable: b.drivable || 'yes' });
  T('start_video_survey', {});
  for (const z of FLOW.ZONES) { const r = FLOW.applyTool(s, 'confirm_zone', { zone: z }); s = r.state; }
  T('finish_survey', {});
  T('record_damage_assessment', { level: lvl, parts: (b.parts || 'rear bumper').split(',').map(x => x.trim()).filter(Boolean), seen: 'test', airbags: b.airbags_seen || 'not_visible', leak: b.leak_seen || 'not_visible', frame_bent: b.frame || 'no', loose_part: b.loose || 'no' });
  for (let i = 0; i < 12; i++) {
    const step = steps[steps.length - 1].step;
    if (step === 'offer_quick') T('choose_settlement', { choice: b.accept_quick === 'no' ? 'standard' : 'quick' });
    else if (step === 'location') T('set_location', { area: 'current location' });
    else if (step === 'garage_list') T('choose_garage', { garage: b.garage || 'first' });
    else if (step === 'pickup_offer') T('choose_pickup', { choice: b.pickup || 'pickup' });
    else if (step === 'pickup_slot') T('book_pickup', { day: 'tomorrow', time: '9 - 11 AM' });
    else if (step === 'docs') { if (steps.some(x => x.tool === 'share_document_link')) { if (b.docs === 'later') { T('save_draft', {}); break; } for (const d of ['rc', 'dl_owner']) { const r = FLOW.documentUploaded(s, d); s = r.state; steps.push({ tool: 'upload ' + d, args: {}, ok: r.ok, step: r.next.step, ui: r.next.ui && r.next.ui.mode, instruct: r.next.instruct }); } } else T('share_document_link', {}); }
    else if (step === 'review') T('confirm_summary', {});
    else break;
  }
  return { steps, route: routeWhy(s), final: { settlement: s.settlement, location: s.location, garage: s.garage, pickup: s.pickup, raised: s.raised, draft: s.draft } };
}

async function handleAdmin(req, res, url) {
  const p = url.pathname;
  if (p === '/admin' ) { res.writeHead(302, { location: '/admin/' }); return res.end(); }
  if (!p.startsWith('/admin/api/')) {   // static admin UI (the page itself shows a login form when needed)
    const rel = p === '/admin/' ? 'index.html' : decodeURIComponent(p.slice('/admin/'.length));
    const file = path.normalize(path.join(ADMIN_DIR, rel));
    if (file.startsWith(ADMIN_DIR + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
      return fs.createReadStream(file).pipe(res);
    }
    return send(res, 404, { error: 'not_found' });
  }
  const api = p.slice('/admin/api/'.length), M = req.method;
  if (api === 'whoami') return send(res, 200, { ok: adminOk(req), local: isLocal(req), password_set: !!ENV.ADMIN_PASSWORD });
  if (api === 'login' && M === 'POST') {
    const ip = req.socket.remoteAddress, w = (loginHits.get(ip) || []).filter(t => now() - t < 6e5); w.push(now()); loginHits.set(ip, w);
    if (w.length > 8) return send(res, 429, { error: 'too_many_tries' });
    if (!ENV.ADMIN_PASSWORD) return send(res, 403, { error: 'Remote admin access is off. Set ADMIN_PASSWORD in backend/.env, or open the dashboard on this Mac.' });
    const b = await readJson(req, 2000), a = Buffer.from(String(b.password || '')), e = Buffer.from(ENV.ADMIN_PASSWORD);
    if (!(a.length === e.length && crypto.timingSafeEqual(a, e))) { log('warn', 'admin login failed'); return send(res, 401, { error: 'wrong_password' }); }
    const ts = String(now()); res.setHeader('set-cookie', `cic_admin=${encodeURIComponent(ts + '.' + sign(ts))}; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=43200${req.headers['cf-ray'] ? '; Secure' : ''}`);
    log('info', 'admin login (remote)'); return send(res, 200, { ok: true });
  }
  if (!adminOk(req)) return send(res, 401, { error: 'login_required' });
  if (M !== 'GET' && req.headers['x-cic-admin'] !== '1') return send(res, 403, { error: 'missing admin header' });   // blocks cross-site form posts

  const q = Object.fromEntries(url.searchParams);
  const body = M === 'GET' ? {} : await readJson(req);
  const seg = api.split('/');

  if (api === 'stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write('data: {"type":"hello"}\n\n'); streams.add(res); const ka = setInterval(() => res.write(': ka\n\n'), 20000);
    req.on('close', () => { clearInterval(ka); streams.delete(res); }); return;
  }
  if (api === 'overview') return send(res, 200, overview(q));
  if (api === 'sessions') {
    let list = [...sessions.values()].filter(s => inRange(s, q)).map(summary);
    if (q.kind && q.kind !== 'all') list = list.filter(x => x.kind === q.kind);
    if (q.status === 'raised') list = list.filter(x => x.raised); if (q.status === 'abandoned') list = list.filter(x => x.ended && !x.raised && !x.handover); if (q.status === 'active') list = list.filter(x => x.active);
    if (q.q) { const n = q.q.toLowerCase(); list = list.filter(x => JSON.stringify(x).toLowerCase().includes(n) || (sessions.get(x.id).transcript || []).some(t => t.text.toLowerCase().includes(n))); }
    return send(res, 200, list.sort((a, b) => b.started - a.started).slice(0, 500));
  }
  if (seg[0] === 'session' && seg[1]) {
    const s = sessions.get(seg[1]); if (!s) return send(res, 404, { error: 'not_found' });
    if (seg[2] === 'export') { res.writeHead(200, { 'content-type': 'application/json', 'content-disposition': `attachment; filename="${s.id}.json"` }); return res.end(JSON.stringify(detail(s), null, 2)); }
    if (seg[2] === 'rate' && M === 'POST') { const r = {}; for (const k of ['accent', 'pronunciation', 'empathy', 'naturalness', 'quality']) { const v = Math.round(+body[k]); if (v >= 1 && v <= 5) r[k] = v; } r.notes = clip(body.notes, 600); r.t = now(); s.ratings = r; persist(s); audit(req, 'rated session', s.id, JSON.stringify(r)); return send(res, 200, { ok: true }); }
    if (seg[2] === 'delete' && M === 'POST') { sessions.delete(s.id); try { fs.unlinkSync(path.join(DIRS.sessions, s.id + '.json')); } catch {} audit(req, 'deleted session', s.id, ''); return send(res, 200, { ok: true }); }
    return send(res, 200, detail(s));
  }
  if (api === 'live') return send(res, 200, [...sessions.values()].filter(s => !s.ended && now() - s.last < 90000).map(detail));

  // voice configuration versions
  if (api === 'voice') return send(res, 200, { versions: store.voiceVersions, voices: VOICES, langs: Object.fromEntries(Object.entries(P.LANGS).map(([k, v]) => [k, v.name])), defaults: defaultVoiceConfig(), accents: Object.fromEntries(Object.keys(P.LANGS).map(k => [k, (parseSections(P.buildInstructions(k, 'x', null)).find(s => s.title === 'Accent') || {}).body || ''])) });
  if (api === 'voice/save' && M === 'POST') {
    const c = body.config || {}, v = { ...defaultVoiceConfig() };
    v.model = clip(c.model, 60) || v.model; v.voice = VOICES.includes(c.voice) ? c.voice : v.voice; v.speed = c.speed ? Math.min(1.5, Math.max(0.25, +c.speed)) : null;
    v.turn = c.turn && c.turn.mode === 'server' ? { mode: 'server', threshold: Math.min(0.99, Math.max(0.1, +c.turn.threshold || 0.8)), silence_ms: Math.min(3000, Math.max(200, +c.turn.silence_ms || 750)) } : { mode: 'semantic', eagerness: ['low', 'medium', 'high', 'auto'].includes(c.turn && c.turn.eagerness) ? c.turn.eagerness : 'low' };
    v.noise = ['near_field', 'far_field', 'off'].includes(c.noise) ? c.noise : 'near_field'; v.reasoning = ['', 'minimal', 'low', 'medium', 'high'].includes(c.reasoning) ? c.reasoning : '';
    v.max_seconds = Math.min(1800, Math.max(120, +c.max_seconds || 900));
    v.silence_ladder = (Array.isArray(c.silence_ladder) ? c.silence_ladder : [8, 20, 30]).slice(0, 3).map(x => Math.min(120, Math.max(3, +x || 8)));
    v.lang_rules = { min_words: Math.min(12, Math.max(2, +(c.lang_rules || {}).min_words || 3)), back_to_en: Math.min(5, Math.max(1, +(c.lang_rules || {}).back_to_en || 1)) };
    v.accent = Object.fromEntries(Object.entries(c.accent || {}).filter(([k, x]) => P.LANGS[k] && String(x).trim()).map(([k, x]) => [k, clip(x, 1500)]));
    v.lang_extra = Object.fromEntries(Object.entries(c.lang_extra || {}).filter(([k, x]) => P.LANGS[k] && String(x).trim()).map(([k, x]) => [k, clip(x, 1500)]));
    v.persona_note = clip(c.persona_note, 1500);
    let ver = body.id && store.voiceVersions.find(x => x.id === body.id && x.status === 'draft');
    if (ver) { ver.config = v; ver.label = clip(body.label, 80) || ver.label; ver.note = clip(body.note, 400); }
    else { ver = { id: uid('v'), label: clip(body.label, 80) || 'Draft ' + new Date().toLocaleString('en-IN'), status: 'draft', created: now(), note: clip(body.note, 400), config: v }; store.voiceVersions.unshift(ver); }
    saveStore(); audit(req, 'saved voice draft', ver.id, ver.label); return send(res, 200, ver);
  }
  if (api === 'voice/publish' && M === 'POST') {
    const ver = store.voiceVersions.find(x => x.id === body.id); if (!ver) return send(res, 404, { error: 'not_found' });
    for (const x of store.voiceVersions) if (x.status === 'published') x.status = 'archived';
    ver.status = 'published'; ver.published = now(); saveStore(); audit(req, 'published voice config', ver.id, ver.label + ' → applies to new calls'); return send(res, 200, { ok: true });
  }
  // prompt versions
  if (api === 'prompts') return send(res, 200, { versions: store.promptVersions.map(v => ({ ...v, sections: v.builtin ? builtinSections() : v.sections })), groups: Object.keys(PROMPT_GROUPS).concat('Conversational rules'), dynamic: DYNAMIC_SECTIONS });
  if (api === 'prompts/save' && M === 'POST') {
    const secs = (Array.isArray(body.sections) ? body.sections : []).slice(0, 60).map(s => ({ title: clip(s.title, 120).trim(), body: clip(s.body, 12000), group: groupOf(clip(s.title, 120).trim()), removed: !!s.removed })).filter(s => s.title);
    if (!secs.length) return send(res, 400, { error: 'no sections' });
    if (secs.some(s => /OPENAI_API_KEY|sk-[A-Za-z0-9]{10,}/.test(s.body))) return send(res, 400, { error: 'This looks like an API key. Keys never go in prompts.' });
    let ver = body.id && store.promptVersions.find(x => x.id === body.id && x.status === 'draft');
    if (ver) { ver.sections = secs; ver.label = clip(body.label, 80) || ver.label; ver.note = clip(body.note, 400); ver.updated = now(); }
    else { ver = { id: uid('p'), label: clip(body.label, 80) || 'Draft ' + new Date().toLocaleString('en-IN'), status: 'draft', created: now(), note: clip(body.note, 400), sections: secs, from: clip(body.from, 40) }; store.promptVersions.unshift(ver); }
    saveStore(); audit(req, 'saved prompt draft', ver.id, ver.label); return send(res, 200, ver);
  }
  if (api === 'prompts/publish' && M === 'POST') {
    const ver = store.promptVersions.find(x => x.id === body.id); if (!ver) return send(res, 404, { error: 'not_found' });
    for (const x of store.promptVersions) if (x.status === 'published') x.status = 'archived';
    ver.status = 'published'; ver.published = now(); saveStore(); audit(req, ver.builtin ? 'rolled back prompt to built-in' : 'published prompt', ver.id, ver.label + ' → applies to new calls'); return send(res, 200, { ok: true });
  }
  if (api === 'prompts/preview') return send(res, 200, { text: buildPrompt(q.lang && P.LANGS[q.lang] ? q.lang : 'en', 'Test', null, { promptId: q.id || null, voice: q.voice ? voiceConfig(q.voice) : null }) });

  // journey
  if (api === 'journey') return send(res, 200, { nodes: journeyMap(), stats: journeyStats(q), lines: FLOW.LINES });
  if (api === 'engine/scenario' && M === 'POST') return send(res, 200, engineScenario(body));

  // customers and policies
  if (api === 'personas') return send(res, 200, store.personas);
  if (api === 'personas/save' && M === 'POST') {
    const v = body.vehicle || {}, rec = { id: body.id && store.personas.find(x => x.id === body.id) ? body.id : uid('c'), name: clip(body.name, 60) || 'Test customer', city: clip(body.city, 40), address: clip(body.address, 160) || FLOW.DEFAULT_PROFILE.address,
      vehicle: Object.fromEntries(Object.keys(FLOW.DEFAULT_PROFILE.vehicle).map(k => [k, clip(v[k], 40) || FLOW.DEFAULT_PROFILE.vehicle[k]])), addons: (body.addons || []).map(x => clip(x, 60)).filter(Boolean).slice(0, 12), exclusions: (body.exclusions || []).map(x => clip(x, 80)).filter(Boolean).slice(0, 12), notes: clip(body.notes, 400) };
    const i = store.personas.findIndex(x => x.id === rec.id);
    if (i >= 0) store.personas[i] = { ...store.personas[i], ...rec }; else store.personas.push({ ...rec, active: false, created: now() });
    applyRuntime(); saveStore(); audit(req, 'saved test customer', rec.id, rec.name); return send(res, 200, { ok: true });
  }
  if (api === 'personas/activate' && M === 'POST') { if (!store.personas.find(x => x.id === body.id)) return send(res, 404, { error: 'not_found' }); for (const x of store.personas) x.active = x.id === body.id; applyRuntime(); saveStore(); audit(req, 'selected test customer for new sessions', body.id, (activePersona() || {}).name); return send(res, 200, { ok: true }); }
  if (api === 'personas/delete' && M === 'POST') { if (body.id === 'c_default') return send(res, 400, { error: 'The default customer cannot be deleted.' }); const was = (store.personas.find(x => x.id === body.id) || {}).active; store.personas = store.personas.filter(x => x.id !== body.id); if (was) store.personas[0].active = true; applyRuntime(); saveStore(); audit(req, 'deleted test customer', body.id, ''); return send(res, 200, { ok: true }); }
  // knowledge base and business rules
  if (api === 'kb') return send(res, 200, { entries: store.kb, rules: rulesFromScript() });
  if (api === 'kb/save' && M === 'POST') {
    const rec = { id: body.id && store.kb.find(x => x.id === body.id) ? body.id : uid('k'), title: clip(body.title, 120), body: clip(body.body, 2000), category: clip(body.category, 40) || 'Policy', status: body.status === 'published' ? 'published' : 'draft', inPrompt: !!body.inPrompt, updated: now() };
    if (!rec.title || !rec.body) return send(res, 400, { error: 'title and text are required' });
    const i = store.kb.findIndex(x => x.id === rec.id); if (i >= 0) store.kb[i] = rec; else store.kb.push(rec);
    saveStore(); audit(req, 'saved knowledge entry', rec.id, `${rec.title} (${rec.status}${rec.inPrompt ? ', used in prompt' : ''})`); return send(res, 200, rec);
  }
  if (api === 'kb/delete' && M === 'POST') { store.kb = store.kb.filter(x => x.id !== body.id); saveStore(); audit(req, 'deleted knowledge entry', body.id, ''); return send(res, 200, { ok: true }); }

  // video surveys
  if (api === 'surveys') {
    const list = [...sessions.values()].filter(s => inRange(s, q) && s.tools.some(t => ['start_video_survey', 'capture_shot', 'confirm_zone', 'record_damage_assessment'].includes(t.name)));
    return send(res, 200, list.sort((a, b) => b.started - a.started).map(s => {
      const z = s.tools.filter(t => t.name === 'confirm_zone' && t.ok).map(t => t.args.zone), skipped = s.tools.filter(t => t.name === 'capture_shot' && t.ok && (t.args.skipped === 'yes' || t.args.skipped === true)).length;
      const a = s.tools.find(t => t.name === 'record_damage_assessment'); const st = s.state || {};
      const start = (s.tools.find(t => t.name === 'start_video_survey') || {}).t, end = (s.tools.find(t => t.name === 'capture_shot' && t.args.shot === 'surround') || s.tools.find(t => t.name === 'record_damage_assessment') || {}).t;
      return { id: s.id, kind: s.kind, started: s.started, video: st.video, zones: [...new Set(z)], shots: st.shots || {}, skipped, failed: s.tools.filter(t => ['capture_shot', 'confirm_zone'].includes(t.name) && !t.ok).length, damage_spot: !!st.damage_spot,
        assessment: a ? a.args : null, severity: st.damage ? FLOW.severity(st) : null, status: !st.damage ? (st.video === 'done' ? 'awaiting assessment' : st.video) : st.damage === 'unclear' ? 'inconclusive' : 'assessed', route: routeWhy(st),
        guidance_interrupts: s.events.filter(e => e.type === 'interrupt').length, duration_s: start && end ? Math.round((end - start) / 1000) : null };
    }));
  }
  if (api === 'slots') return send(res, 200, { days: FLOW.surveySlots(), overrides: store.slotOverrides, address: FLOW.savedAddress(), pickup: FLOW.pickupDays(), garage: FLOW.GARAGE, garages: FLOW.GARAGES });
  if (api === 'slots/set' && M === 'POST') { const id = clip(body.id, 10); if (!/^d[1-3]s[0-3]$/.test(id)) return send(res, 400, { error: 'bad slot' }); if (body.free === null) delete store.slotOverrides[id]; else store.slotOverrides[id] = !!body.free; applyRuntime(); saveStore(); audit(req, 'changed survey slot', id, body.free === null ? 'default' : body.free ? 'available' : 'booked'); return send(res, 200, { ok: true }); }

  // claims
  if (api === 'claims') return send(res, 200, { claims: Object.values(store.claims).sort((a, b) => b.created - a.created), flows: FLOWS });
  if (api === 'claims/status' && M === 'POST') {
    const c = store.claims[clip(body.id, 40)]; if (!c) return send(res, 404, { error: 'not_found' });
    const steps = FLOWS[c.resolution] || FLOWS.standard; if (!steps.includes(body.status)) return send(res, 400, { error: 'unknown status' });
    c.status = body.status; c.history.push({ t: now(), status: body.status, by: 'Claim handler (demo)', note: clip(body.note, 300) }); if (body.note) c.notes = clip(body.note, 600);
    saveStore(); audit(req, 'claim status', c.claim_id, body.status); broadcast({ type: 'claim', id: c.claim_id }); return send(res, 200, { ok: true });
  }

  // evaluations
  if (api === 'evals') {
    let scen = []; try { delete require.cache[require.resolve('./eval/scenarios')]; scen = require('./eval/scenarios').map(s => ({ id: s.id, lang: s.lang, open: s.open[0], expect: s.expect, handover: !!s.handover, injury: !!s.injury })); } catch {}
    const shape = (r, meta, file) => { const { per_scenario = [], ...head } = r; return { file, meta, summary: head, scenarios: per_scenario.map(x => ({ id: x.id, lang: x.lang, error: x.error || null, stage_ok: !!x.stageOk, repeated: (x.repeated || []).length, repeated_detail: x.repeated || [], banned: (x.banned || []).length, extraction: x.extractN ? `${x.extractOk}/${x.extractN}` : '', extraction_ok: x.extractOk === x.extractN, misses: x.extractMiss || [], turns: x.turns, multiQ: x.multiQ, wrongLang: x.wrongLang, refusals: x.refusals, pass: !x.error && !!x.stageOk && !(x.repeated || []).length && x.extractOk === x.extractN && !(x.banned || []).length && !x.wrongLang })) }; };
    const runs = fs.readdirSync(DIRS.evals).filter(f => f.endsWith('.json')).sort().reverse().slice(0, 40).map(f => { try { const r = JSON.parse(fs.readFileSync(path.join(DIRS.evals, f), 'utf8')); return shape(r, r.meta || {}, f); } catch { return null; } }).filter(Boolean);
    for (const v of ['current', 'baseline']) { const f = path.join(__dirname, 'eval', `results-${v}.json`); if (fs.existsSync(f) && !runs.some(r => r.meta && r.meta.source === f)) try { runs.push(shape(JSON.parse(fs.readFileSync(f, 'utf8')), { variant: v, t: fs.statSync(f).mtimeMs, source: 'eval folder (an earlier run)' }, `eval/results-${v}.json`)); } catch {} }
    const ratings = [...sessions.values()].filter(s => s.ratings).map(s => ({ id: s.id, kind: s.kind, started: s.started, voice: s.config.voice, prompt: s.config.prompt_version, ...s.ratings }));
    return send(res, 200, { scenarios: scen, runs, ratings, jobs: [...jobs.values()].filter(j => j.kind === 'eval') });
  }
  if (api === 'evals/run' && M === 'POST') {
    if ([...jobs.values()].some(j => j.kind === 'eval' && !j.ended)) return send(res, 409, { error: 'An evaluation is already running.' });
    const variant = body.variant === 'baseline' ? 'baseline' : 'current', filter = clip(body.filter, 20).replace(/[^\w-]/g, '');
    const job = runJob('eval', ['--env-file=.env', 'eval/run-eval.js', variant, ...(filter ? [filter] : [])], variant + (filter ? ' ' + filter : ''), (j) => {
      const f = path.join(__dirname, 'eval', `results-${variant}${filter ? '-' + filter : ''}.json`); if (!fs.existsSync(f) || fs.statSync(f).mtimeMs < j.started) return;
      const r = JSON.parse(fs.readFileSync(f, 'utf8')); delete r.meta; r.meta = { variant, filter, t: now(), code: j.code, prompt: variant === 'current' ? 'prompts.js (built-in; text mode ignores voice settings)' : 'eval/prompts-baseline.js', source: f };
      writeAtomic(path.join(DIRS.evals, new Date().toISOString().replace(/[:.]/g, '-') + '-' + variant + '.json'), r);
    });
    audit(req, 'started AI evaluation', job.id, job.label); return send(res, 200, job);
  }
  if (api === 'sims/run' && M === 'POST') {
    const sc = ['quick', 'coconut', 'oneshot', 'other', 'airbag', 'garage', 'garage-drop', 'garage-own', 'major', 'theft-fir'].includes(body.scenario) ? body.scenario : 'quick', lang = ['en', 'hi', 'te'].includes(body.lang) ? body.lang : 'en';
    const sid = uid('sim');
    const job = runJob('sim', ['--env-file=.env', 'sim-agent.js', lang, sc], `${sc} (${lang})`, null, { CIC_SESSION: sid }); job.session = sid;
    const s = newSession(sid, 'sim', { scenario: sc, language: lang, config: { ...sessionSettings().config, prompt_version: sessionSettings().promptId, voice_version: sessionSettings().voiceId, persona: sessionSettings().personaId, mode: 'text simulation' } });
    s.config.turn = 'n/a (text)'; persist(s);
    audit(req, 'started simulated call', job.id, job.label); return send(res, 200, job);
  }
  // Voice playground: a short-lived voice session with a draft configuration. The admin page talks to OpenAI with the
  // short-lived client secret only; the customer app is not affected.
  if (api === 'playground/session' && M === 'POST') {
    const vc = voiceConfig(body.voiceId || null);
    if (VOICES.includes(body.voice)) vc.voice = body.voice; if (body.speed) vc.speed = Math.min(1.5, Math.max(0.25, +body.speed));
    const lang = P.LANGS[body.lang] ? body.lang : 'en', talk = body.mode === 'talk';
    const full = buildPrompt(lang, 'Tester', null, { promptId: body.promptId || null, voice: vc });
    const accent = (parseSections(full).find(x => x.title === 'Accent') || {}).body || '';
    const instructions = talk ? full : `You are the voice of Asha, Acko's AI claim assistant, being auditioned. Accent: ${accent} When a message starts with SAY:, speak exactly the text after it, word for word, naturally, and nothing else. Never add words.`;
    const session = { type: 'realtime', model: vc.model, instructions, tools: talk ? P.TOOLS : [], tool_choice: 'auto', include: ['item.input_audio_transcription.logprobs'],
      audio: { input: { transcription: { model: 'gpt-4o-transcribe', prompt: P.TRANSCRIBE_PROMPT }, turn_detection: talk ? { ...turnDetection(vc), create_response: true, interrupt_response: true } : null, ...(vc.noise === 'off' ? {} : { noise_reduction: { type: vc.noise } }) },
        output: { voice: vc.voice, ...(vc.speed ? { speed: vc.speed } : {}) } } };
    if (vc.reasoning) session.reasoning = { effort: vc.reasoning };
    try {
      const secret = await MINT(session);
      const s = newSession(uid('pg'), 'playground', { name: 'Playground', language: lang, config: { model: vc.model, voice: vc.voice, speed: vc.speed, turn: talk ? turnDetection(vc) : 'off (say a line)', noise: vc.noise, reasoning: vc.reasoning, prompt_version: body.promptId || published(store.promptVersions).id, voice_version: body.voiceId || published(store.voiceVersions).id, persona: (activePersona() || {}).id, mode: talk ? 'test call' : 'say a line' } });
      log('info', `playground session ${s.id} (${vc.voice}, ${talk ? 'test call' : 'say a line'})`);
      return send(res, 200, { session_id: s.id, client_secret: secret.value, model: vc.model, voice: vc.voice, speed: vc.speed, opening: talk ? P.openingLine(null, 'Tester', null) : null });
    } catch (e) { log('error', 'playground session failed: ' + (e.detail || e.message)); return send(res, 502, { error: 'OpenAI refused the session: ' + (e.detail || e.message) }); }
  }
  if (api === 'playground/tool' && M === 'POST') {
    const name = clip(body.name, 40), r = FLOW.applyTool(body.state, name, body.args || {});
    if (body.session_id) onTool(body.session_id, name, body.args || {}, r); return send(res, 200, r);
  }
  if (api === 'playground/events' && M === 'POST') return send(res, 200, { ok: ingest(String(body.session_id || ''), body.events, 'playground') });
  if (seg[0] === 'job' && seg[1]) { const j = jobs.get(seg[1]); return j ? send(res, 200, j) : send(res, 404, { error: 'not_found' }); }

  // API usage and cost
  if (api === 'usage') {
    const list = [...sessions.values()].filter(s => inRange(s, q)); const days = {};
    for (const s of list) { const d = new Date(s.started).toISOString().slice(0, 10), x = (days[d] = days[d] || { sessions: 0, tokens: 0, audio_in: 0, audio_out: 0, text_in: 0, text_out: 0, transcribe: 0, cost: 0, priced: true }); const u = s.usage; x.sessions++; x.audio_in += u.in_audio; x.audio_out += u.out_audio; x.text_in += u.in_text; x.text_out += u.out_text; x.transcribe += u.tr_in + u.tr_out; x.tokens += u.in_audio + u.out_audio + u.in_text + u.out_text + u.in_image + u.tr_in + u.tr_out; const c = cost(s); if (c == null) x.priced = false; else x.cost += c; }
    const failures = ring.filter(e => e.level === 'error').slice(-100).reverse();
    return send(res, 200, { days: Object.entries(days).sort().map(([d, v]) => ({ day: d, ...v })), sessions: list.sort((a, b) => b.started - a.started).slice(0, 200).map(s => ({ id: s.id, kind: s.kind, started: s.started, model: s.config.model, usage: s.usage, cost: cost(s) })), pricing: store.settings.pricing, models: [...new Set([voiceConfig().model, 'gpt-4o-transcribe', ...Object.keys(store.settings.pricing || {})])], limits: { dailySessionCap: store.settings.dailySessionCap, dailyTokenWarn: store.settings.dailyTokenWarn }, failures });
  }
  if (api === 'pricing' && M === 'POST') {
    const out = {}; for (const [m, v] of Object.entries(body.pricing || {})) { const r = {}; for (const k of ['text_in', 'cached_in', 'audio_in', 'image_in', 'text_out', 'audio_out']) if (v[k] !== '' && v[k] != null && isFinite(+v[k]) && +v[k] >= 0) r[k] = +v[k]; if (Object.keys(r).length) out[clip(m, 60)] = r; }
    store.settings.pricing = out; saveStore(); audit(req, 'updated model pricing', 'pricing', JSON.stringify(out)); return send(res, 200, { ok: true });
  }
  // logs, audit, settings
  if (api === 'logs') { let l = [...ring].reverse(); if (q.level) l = l.filter(e => e.level === q.level); if (q.q) l = l.filter(e => e.msg.toLowerCase().includes(q.q.toLowerCase())); return send(res, 200, { logs: l.slice(0, 500), audit: store.audit.slice(0, 300) }); }
  if (api === 'settings') return send(res, 200, { ...store.settings, data_dir: 'backend/data (git-ignored)', admin_password: ENV.ADMIN_PASSWORD ? 'set' : 'not set (remote access off)', sessions_stored: sessions.size });
  if (api === 'settings/save' && M === 'POST') {
    const s = store.settings; s.retentionDays = Math.min(365, Math.max(1, +body.retentionDays || 14)); s.dailySessionCap = Math.max(0, Math.floor(+body.dailySessionCap || 0)); s.dailyTokenWarn = Math.max(0, Math.floor(+body.dailyTokenWarn || 0)); s.storeRawAudio = false;
    saveStore(); prune(); audit(req, 'updated settings', 'settings', JSON.stringify({ retentionDays: s.retentionDays, dailySessionCap: s.dailySessionCap, dailyTokenWarn: s.dailyTokenWarn })); return send(res, 200, { ok: true });
  }
  if (api === 'export') { res.writeHead(200, { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="control-centre-export.json"' }); return res.end(JSON.stringify({ exported: now(), store: { ...store, audit: store.audit }, sessions: [...sessions.values()].map(detail) }, null, 1)); }
  return send(res, 404, { error: 'not_found' });
}

// Business rules taken from the claim script, shown read-only next to the knowledge base (the engine enforces them in flow.js).
function rulesFromScript() {
  return [
    ['Never invent', 'A garage name, address or distance; an amount, estimate, percentage or number of days; a date, time or slot not offered on screen; a policy term or NCB figure beyond "it stays intact"; a fact the customer did not say; a phone, plate, policy or reference number; a person\'s name.'],
    ['Never say', 'A repair cost, a repair time, or that the claim is covered. The words "quick settlement" to a customer who does not qualify. The only number ever spoken is 112.'],
    ['Quick settlement', 'Offered only when the car is drivable and the damage is surface-only (no airbags, no leak, no bent frame, no loose part). Offered first, always, when it qualifies.'],
    ['Garage', 'Three sample Acko network garages of the car\'s own brand only (Maruti Suzuki for a Swift Dzire). Never "cashless". Pickup within the next seven days, or self-drop.'],
    ['Major damage', 'A physical survey by an Acko survey executive: ask first, confirm the place, then a free date and time slot.'],
    ['One question per turn', 'Never ask a fact already given or clearly implied. Unknown stays unknown. "No" is a valid answer.'],
    ['Safety', 'Anyone hurt: 112 or the nearest hospital first, offer a person, stop collecting facts.'],
    ['Out of scope', 'Theft, vandalism, fire, flood, third-party, a different vehicle or policy: hand over to a person.'],
  ].map(([title, body]) => ({ title, body }));
}

function dailyLimitHit() {
  const cap = store.settings.dailySessionCap || 0; if (!cap) return false;
  const d = new Date(); d.setHours(0, 0, 0, 0);
  return [...sessions.values()].filter(s => s.kind === 'app' && s.started >= +d).length >= cap;
}

function init(deps) {
  FLOW = deps.FLOW; P = deps.P; ENV = deps.env; MINT = deps.mint;
  loadStore(); loadSessions(); prune(); setInterval(prune, 6 * 36e5).unref();
  process.on('exit', flush);
  log('info', 'Control Centre ready');
}
module.exports = { init, handleAdmin, onSessionCreated, onTool, ingest, claimStatus, sessionSettings, buildPrompt, promptAll, turnDetection, dailyLimitHit, log,
  setUpstreamError: (e) => { lastUpstreamError = e ? { t: now(), msg: clip(e, 200) } : null; } };
