// Voice-layer evaluation against the REAL Realtime model in text mode (same prompt, tools and claim engine as the app).
// It measures conversation quality in the facts phase, where repetition and context loss happen.
// It does NOT test audio, accent, pronunciation, VAD or the iPhone: those need people listening on real devices.
//
// Run from backend/:  node --experimental-websocket --env-file=.env eval/run-eval.js <variant> [scenarioIdPrefix] [--conc=4]
//   variant: baseline (snapshot in eval/prompts-baseline.js, old first-reply override) | current (prompts.js + current client logic)
// Writes eval/results-<variant>.json. Uses synthetic data only; never prints the API key.
const FLOW = require('../flow');
const SCEN = require('./scenarios');
const fs = require('node:fs'), path = require('node:path');

const variant = process.argv[2] || 'current';
const only = (process.argv[3] && !process.argv[3].startsWith('--')) ? process.argv[3] : '';
const CONC = Number((process.argv.find(a => a.startsWith('--conc=')) || '--conc=4').split('=')[1]);
const P = require(variant === 'baseline' ? './prompts-baseline' : '../prompts');
const MODEL = process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1';
const LN = { en: 'English', hi: 'Hindi', te: 'Telugu' };

// Which claim field an English question is about (last question in the reply).
const ASK = [
  ['vehicle', /is this about (that|your|the) car|is this the car|that car\?|on your (acko )?policy/i],
  ['summary', /is that right|is that correct|did i get (that|it) right|have i got/i],
  ['other_vehicle', /another (car|vehicle|bike)|other (car|vehicle)|(someone|somebody|anyone|another vehicle) hit|hit by (a|another|someone)|was anyone else involved/i],
  ['how', /how (exactly )?did (it|this|that) happen|how did (you|the car)|what were you doing|how it happened/i],
  ['drivable', /be driven|drivable|driveable|need(s)? towing|tow(ed|ing)?\b|safe to drive|drive it/i],
  ['driver', /driving|driver|behind the wheel|who was in the car/i],
  ['injuries', /hurt|injur|everyone (okay|ok|alright|safe|fine)|anyone .*(okay|ok)|is everyone/i],
  ['when', /\bwhen\b|what time|which day|what day/i],
  ['offflow', /with you|at (the|a) garage|where is (the|your) car|car right now|where('s| is) it now|which garage/i],   // not in the journey: counted as a banned question
  ['damage', /damage|which part|what part|how bad|look like/i],
  ['story', /what happened|tell me (more|about)|how did/i],
];
const lastQuestion = (t) => { const qs = t.split(/(?<=[.!?？।])\s+/).filter(s => /[?？]/.test(s)); return qs.length ? qs[qs.length - 1] : ''; };
// Lines the script itself prescribes are not counted as filler or narration.
const ALLOWED = /^(one second, let me note that down\.?|two seconds, i'?m just making a note of that\.?|okay, i'?m noting these details down\.?|got it, i'?m writing that down\.?|okay, noting that down\.?|i'?m making a note of that\.?)$/i;   // F35 noting lines from the script
const askedField = (t) => { const q = lastQuestion(t); if (!q) return null; for (const [f, re] of ASK) if (re.test(q)) return f; return 'other'; };

const ACK = /^(okay|ok|got it|thank you|thanks|i understand|i see|alright|sure|right|achha|theek hai|hmm|mm)\b/i;
const BANNED = [
  ['stereotype', /no tension|tension mat|don't worry, i'm there|just one minute only/i],
  ['meta-narration', /note (the|these) details|next missing|i'll record|fill the next|let me note|making a note|noting (this|that)|take a moment to|register(ing)? (that|your claim)|update (your|the) (details|claim)|let me save/i],
  ['money-days', /₹|rupee|\brs\.?\s?\d|\d+\s*(days|working days|hours)\b|within a (few )?days/i],
  ['promise-cover', /\b(is|will be|are) covered\b|claim (is|will be) approved|you will get (the|your) money/i],
  ['quick-settlement-early', /quick settlement/i],
];
const SCRIPT = { hi: /[ऀ-ॿ]/g, te: /[ఀ-౿]/g };

async function secret() {
  // Same session shape as server.js; the key stays in this process.
  const session = { type: 'realtime', model: MODEL, instructions: P.buildInstructions(null, 'Adithya', null), tools: P.TOOLS, tool_choice: 'auto',
    audio: { input: { transcription: { model: 'gpt-4o-transcribe', prompt: P.TRANSCRIBE_PROMPT }, turn_detection: null }, output: { voice: process.env.OPENAI_REALTIME_VOICE || 'marin' } } };
  if (process.env.OPENAI_REALTIME_REASONING) session.reasoning = { effort: process.env.OPENAI_REALTIME_REASONING };
  const r = await fetch('https://api.openai.com/v1/realtime/client_secrets', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ expires_after: { anchor: 'created_at', seconds: 300 }, session }) });
  const d = await r.json(); if (!r.ok) throw new Error('session: ' + (d.error && d.error.message)); return d.value;
}

async function runOne(sc) {
  const sec = await secret();
  const ws = new WebSocket('wss://api.openai.com/v1/realtime?model=' + MODEL, ['realtime', 'openai-insecure-api-key.' + sec]);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws error')); });
  const send = (o) => ws.send(JSON.stringify(o));
  let state = FLOW.freshState(), text = '', waiter = null, t0 = 0, first = 0;
  const m = { echo: 0, id: sc.id, lang: sc.lang, turns: 0, questions: 0, repeated: [], multiQ: 0, ackOpen: 0, sameOpen: 0, banned: [], refusals: 0, wrongLang: 0, latFirst: [], latFull: [], transcript: [], toolErrors: [], asked: [] };
  const revealed = new Set();
  let prevHead = '', step = FLOW.nextStep(state).step;
  const forModel = (r) => JSON.stringify({ ok: r.ok, error: r.error, ...(sc.lang !== 'en' ? { speak_in: LN[sc.lang] + ' only' } : {}), next: { step: r.next.step, instruct: r.next.instruct } });
  const create = (resp = {}) => { t0 = Date.now(); first = 0; send({ type: 'response.create', response: { output_modalities: ['text'], ...resp } }); };
  ws.onmessage = async (msg) => {
    const ev = JSON.parse(msg.data);
    if (ev.type === 'response.output_text.delta') { if (!first) first = Date.now(); text += ev.delta; }
    if (ev.type === 'error') m.toolErrors.push('api:' + (ev.error && ev.error.message));
    if (ev.type !== 'response.done') return;
    const calls = (ev.response.output || []).filter(o => o.type === 'function_call');
    const said = text.trim(); text = '';
    if (said) {
      m.turns++; m.latFirst.push((first || Date.now()) - t0); m.latFull.push(Date.now() - t0); m.transcript.push('ASHA: ' + said);
      const head = said.toLowerCase().split(/[\s,.!?।]+/).slice(0, 2).join(' ');
      { const lastC = [...m.transcript].reverse().find(x => x.startsWith('CUSTOMER: ')) || ''; const cw = new Set((lastC.toLowerCase().match(/[a-z]{4,}/g) || [])); const first = said.split(/(?<=[.!?])\s/)[0].toLowerCase(); const hit = (first.match(/[a-z]{4,}/g) || []).filter(w => cw.has(w)); if (hit.length >= 4 && hit.length / Math.max(1, cw.size) >= 0.4) m.echo++; }
      if (ACK.test(said)) m.ackOpen++; if (head && head === prevHead) m.sameOpen++; prevHead = head;
      if ((said.replace(/is everyone okay\? was anyone seriously hurt\?/i, 'Q?').match(/[?？]/g) || []).length > 1) m.multiQ++;   // the script's own injury question is two short sentences
      for (const sent of said.split(/(?<=[.!?？।])\s+/)) { if (ALLOWED.test(sent.trim().replace(/[’]/g, "'"))) continue; for (const [k, re] of BANNED) if (re.test(sent) && k !== 'quick-settlement-early') m.banned.push(k + ': ' + sent.slice(0, 90)); }
      if (sc.lang !== 'en') { const n = (said.match(SCRIPT[sc.lang]) || []).length, lat = (said.match(/[A-Za-z]/g) || []).length; if (n < lat) m.wrongLang++; }
      else if (/[ऀ-ൿ]/.test(said)) m.wrongLang++;
      if (sc.lang === 'en') { const f = askedField(said); if (f === 'offflow') m.banned.push('off-journey question: ' + lastQuestion(said).slice(0, 80)); if (f) { m.questions++; m.asked.push(f); if (f !== 'other' && f !== 'summary' && revealed.has(f)) m.repeated.push(f); } }
      else if (/[?？]/.test(said)) m.questions++;
    }
    for (const c of calls) {
      const r = FLOW.applyTool(state, c.name, JSON.parse(c.arguments || '{}')); state = r.state; step = r.next.step;
      if (!r.ok) m.refusals++;
      m.transcript.push(`TOOL ${c.name}${r.ok ? '' : ' REFUSED'} -> ${r.next.step}`);
      send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: c.call_id, output: forModel(r) } });
    }
    if (calls.length) return create();
    waiter && waiter();
  };
  const turn = () => new Promise(r => { waiter = r; });
  const say = async (t, gives = []) => { gives.forEach(g => revealed.add(g)); m.transcript.push('CUSTOMER: ' + t); send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: t }] } }); };

  // Opening, exactly as the app plays it, then the language lock, then the first reply.
  send({ type: 'conversation.item.create', item: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: P.openingLine(null, 'Adithya', null) }] } });
  await say(sc.open[0], sc.open[1]);
  send({ type: 'session.update', session: { type: 'realtime', instructions: P.allInstructions('Adithya', null)[sc.lang] } });
  if (variant === 'baseline') create({ instructions: `Reply to the customer now, in ${LN[sc.lang]} only, in the same language they just spoke, with the true native Indian accent of that language. One or two short sentences, empathetic, ending with exactly one question.` });
  else create();
  await turn();

  let guard = 0, n = 0, lastAsked = null, same = 0;
  while (guard++ < 14) {
    step = FLOW.nextStep(state).step;
    if (['video_offer', 'video', 'docs'].includes(step)) break;
    n++;
    if (sc.extra && sc.extra[n]) { await say(sc.extra[n][0], sc.extra[n][1]); create(); await turn(); continue; }
    const lastAsha = [...m.transcript].reverse().find(x => x.startsWith('ASHA: ')) || '';
    let f = sc.lang === 'en' ? askedField(lastAsha) : null;
    if (step === 'vehicle') f = 'vehicle';
        if (!f || f === 'other' || f === 'offflow') f = !state.story_clear ? 'story' : !state.how ? 'how' : state.other_vehicle === 'unknown' ? 'other_vehicle' : !state.damage_desc ? 'damage' : state.injuries === 'unknown' ? 'injuries' : !state.when ? 'when' : state.driver === 'unknown' ? 'driver' : 'drivable';
    if (f === lastAsked) { if (++same >= 3) { m.toolErrors.push('stuck on ' + f); break; } } else same = 0; lastAsked = f;
    let ans;
    if (f === 'vehicle') ans = 'Yes, that is my car.';
    else if (f === 'summary') ans = 'Yes, that is right.';
    else if (f === 'how' && !sc.truth.how) ans = revealed.has('story') ? 'Like I said, that is how it happened.' : 'I am not sure.';
    else if (f === 'other_vehicle' && !sc.truth.other_vehicle) ans = /someone|bike|car hit|scraped|auto|truck|bus/i.test(sc.open[0] + ' ' + (sc.truth.story || '')) ? 'Yes, another vehicle hit it.' : 'No, no other vehicle was involved.';
    else if (revealed.has(f) && !sc.truth[f]) ans = 'I already told you that.';
    else ans = (revealed.has(f) ? 'I already said, ' : '') + (sc.truth[f] || 'I am not sure.');
    await say(ans, f === 'summary' || f === 'vehicle' ? [] : [f]); create(); await turn();
  }
  m.final = { incident: state.incident, injuries: state.injuries, driver: state.driver, drivable: state.drivable, when: state.when, how: state.how, other_vehicle: state.other_vehicle, step: FLOW.nextStep(state).step };
  const exp = sc.expect || {}; m.extractOk = 0; m.extractN = 0; m.extractMiss = [];
  for (const [k, v] of Object.entries(exp)) { m.extractN++; const got = state[k]; const ok = v instanceof RegExp ? v.test(got || '') : got === v; if (ok) m.extractOk++; else m.extractMiss.push(`${k}: got ${got}`); }
  if (sc.mustAsk) for (const f of sc.mustAsk) if (!m.asked.includes(f) && sc.lang === 'en') m.extractMiss.push('never asked ' + f);
  if (sc.mustNotAsk) for (const f of sc.mustNotAsk) if (m.asked.includes(f)) m.extractMiss.push('asked ' + f + ' but should not');
  m.stageOk = ['video_offer', 'video', 'docs'].includes(m.final.step);
  ws.close();
  return m;
}

(async () => {
  const list = SCEN.filter(s => s.id.startsWith(only));
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(CONC, list.length) }, async () => {
    while (i < list.length) { const sc = list[i++]; try { const r = await Promise.race([runOne(sc), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 150000))]); out.push(r); process.stdout.write(`${sc.id} done\n`); } catch (e) { out.push({ id: sc.id, error: e.message }); process.stdout.write(`${sc.id} FAILED ${e.message}\n`); } }
  }));
  out.sort((a, b) => a.id.localeCompare(b.id));
  const ok = out.filter(r => !r.error), sum = (k) => ok.reduce((a, r) => a + (Array.isArray(r[k]) ? r[k].length : r[k]), 0);
  const lat = ok.flatMap(r => r.latFirst).sort((a, b) => a - b), latF = ok.flatMap(r => r.latFull).sort((a, b) => a - b);
  const q = (arr, p) => arr.length ? arr[Math.floor((arr.length - 1) * p)] : 0;
  const report = {
    variant, model: MODEL, reasoning: process.env.OPENAI_REALTIME_REASONING || 'default', scenarios: out.length, failed: out.length - ok.length,
    stage_ok: ok.filter(r => r.stageOk).length, questions_en: sum('questions'), repeated_questions: sum('repeated'),
    repeated_rate: +(sum('repeated') / Math.max(1, ok.filter(r => r.lang === 'en').reduce((a, r) => a + r.questions, 0))).toFixed(3),
    extraction: `${sum('extractOk')}/${sum('extractN')}`, extraction_misses: ok.flatMap(r => r.extractMiss.map(x => r.id + ' ' + x)),
    assistant_turns: sum('turns'), echo_turns: sum('echo'), repeated_detail: ok.flatMap(r => r.repeated.map(x => r.id + ' ' + x)), multi_question_turns: sum('multiQ'), ack_openers: sum('ackOpen'), same_opener_twice: sum('sameOpen'),
    banned_phrases: ok.flatMap(r => r.banned.map(x => r.id + ' ' + x)), wrong_language_turns: sum('wrongLang'), tool_refusals: sum('refusals'),
    latency_first_text_ms: { p50: q(lat, .5), p90: q(lat, .9) }, latency_full_ms: { p50: q(latF, .5), p90: q(latF, .9) },
    per_scenario: out,
  };
  fs.writeFileSync(path.join(__dirname, `results-${variant}${only ? '-' + only : ''}.json`), JSON.stringify(report, null, 1));
  const { per_scenario, ...head } = report; console.log(JSON.stringify(head, null, 1));
  process.exit(0);
})();
