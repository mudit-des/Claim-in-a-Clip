// Text-driven test of the REAL Realtime agent (prompt + tools + decision engine), no mic needed.
// Run: node --experimental-websocket --env-file=.env sim-agent.js <lang> <scenario>
// scenarios: quick | hesitant | oneshot | other | not-my-car | garage | garage-drop | garage-reco | tow | video-later | major | skip | video-first | decline
const BASE = 'http://localhost:' + (process.env.PORT || 8787);
const TOKEN = process.env.DEMO_ACCESS_TOKEN;
const [lang = 'te', scenario = 'surface-cash'] = process.argv.slice(2);

const SAY = {
  en: { story: 'I was reversing and hit a wall, the rear bumper cracked.', vague: 'I had an accident', coconut: 'A coconut fell on my car', theft: 'My car got stolen',
    yes_car: 'Yes, that is my car', no_car: 'No, that is not my car', hurt_no: 'No, nobody is hurt', when: 'It happened today morning', driver_me: 'I was driving', driver_other: 'My friend Ravi was driving',
    where: 'The car is with me', drivable: 'Yes, it can be driven', ready: 'Yes, I am ready', ab_no: 'No, the airbags did not open', fl_no: 'No, nothing is leaking', ab_yes: 'Yes, the airbags opened', quick: 'Yes, I want quick settlement', register: 'Yes, everything is correct, register it',
    firyes: 'Yes, I filed an FIR', firno: 'No, not yet', hasdoc: 'Yes, I have it', thanks: 'Okay thanks, that is all', damage: 'The rear bumper is cracked.', yes_right: 'Yes, that is right', my_car: 'Yes, that is my car',
    no_quick: 'No, I would rather Acko repairs the car at a garage', survey_yes: 'Yes, that is fine, please book it', home: 'Yes, please come to my home', slot: 'Tomorrow, 12 PM to 2 PM works for me', how: 'I was backing out of my parking spot and did not see the wall', other_no: 'No, no other vehicle, it was just the wall' },
  te: { story: 'నేను కారు రివర్స్ చేస్తుంటే గోడకు తగిలింది, వెనుక బంపర్ పగిలింది.', vague: 'నాకు ప్రమాదం జరిగింది', coconut: 'నా కారు మీద కొబ్బరికాయ పడింది', theft: 'నా కారు దొంగతనం అయింది',
    yes_car: 'అవును, అదే నా కారు', no_car: 'కాదు, అది నా కారు కాదు', hurt_no: 'లేదు, ఎవరికీ ఏమీ కాలేదు', when: 'ఇవాళ ఉదయం జరిగింది', driver_me: 'నేనే నడుపుతున్నాను', driver_other: 'నా ఫ్రెండ్ రవి నడుపుతున్నాడు',
    where: 'కారు నా దగ్గరే ఉంది', drivable: 'అవును, నడపొచ్చు', ready: 'అవును, నేను రెడీ', ab_no: 'లేదు, ఎయిర్‌బ్యాగ్స్ తెరుచుకోలేదు', fl_no: 'లేదు, ఏమీ లీక్ అవ్వట్లేదు', ab_yes: 'అవును, ఎయిర్‌బ్యాగ్స్ తెరుచుకున్నాయి', quick: 'అవును, క్విక్ సెటిల్‌మెంట్ కావాలి', register: 'అవును, అంతా సరిగ్గా ఉంది, రిజిస్టర్ చేయండి',
    firyes: 'అవును, FIR పెట్టాను', firno: 'లేదు, ఇంకా పెట్టలేదు', hasdoc: 'అవును, నా దగ్గర ఉంది', thanks: 'సరే, థ్యాంక్స్, అంతే చాలు', damage: 'వెనుక బంపర్ పగిలింది.' , yes_right: 'అవును, సరిగ్గా ఉంది', my_car: 'అవును, అదే నా car', no_quick: 'వద్దు, Acko నే garage లో car repair చేయించాలి', survey_yes: 'సరే, పర్లేదు, book చేయండి', home: 'అవును, మా ఇంటికే రండి', slot: 'రేపు మధ్యాహ్నం 12 నుంచి 2 బాగుంటుంది', garage_yes: 'అవును, అక్కడే book చేయండి', garage_no: 'వద్దు, నా సొంత garage కి తీసుకెళ్తాను', pickup_yes: 'అవును, pickup బాగుంటుంది', drop: 'నేనే car ని drop చేస్తాను', late: 'మూడు వారాల తర్వాత రాగలరా?', day: 'శుక్రవారం ఉదయం పది గంటలకి పర్లేదు', how: 'parking నుంచి కారు వెనక్కి తీస్తుంటే గోడ కనిపించలేదు', other_no: 'లేదు, వేరే బండి ఏమీ లేదు, గోడ మాత్రమే' },
  hi: { story: 'गाड़ी रिवर्स करते समय दीवार से लग गई, पीछे का बम्पर टूट गया।', vague: 'मेरा एक्सीडेंट हो गया है', coconut: 'मेरी गाड़ी पर नारियल गिर गया', theft: 'मेरी गाड़ी चोरी हो गई',
    yes_car: 'हाँ, वही मेरी गाड़ी है', no_car: 'नहीं, वह मेरी गाड़ी नहीं है', hurt_no: 'नहीं, किसी को चोट नहीं आई', when: 'आज सुबह हुआ', driver_me: 'मैं खुद चला रहा था', driver_other: 'मेरा दोस्त रवि चला रहा था',
    where: 'गाड़ी मेरे पास ही है', drivable: 'हाँ, चल सकती है', ready: 'हाँ, मैं तैयार हूँ', ab_no: 'नहीं, एयरबैग नहीं खुले', fl_no: 'नहीं, कुछ लीक नहीं हो रहा', ab_yes: 'हाँ, एयरबैग खुल गए', quick: 'हाँ, मुझे क्विक सेटलमेंट चाहिए', register: 'हाँ, सब सही है, रजिस्टर कर दीजिए',
    firyes: 'हाँ, FIR करवा दी है', firno: 'नहीं, अभी नहीं करवाई', hasdoc: 'हाँ, मेरे पास है', thanks: 'ठीक है, धन्यवाद, बस इतना ही', damage: 'पीछे का बम्पर टूटा है।' , yes_right: 'हाँ, सही है', my_car: 'हाँ, वही मेरी car है', no_quick: 'नहीं, मैं चाहता हूँ Acko garage में car repair करवाए', survey_yes: 'हाँ ठीक है, book कर दीजिए', home: 'हाँ, मेरे घर पर ही आइए', slot: 'कल दोपहर 12 से 2 ठीक रहेगा', garage_yes: 'हाँ, वहीं book कर दीजिए', garage_no: 'नहीं, मैं अपने garage में ले जाऊँगा', pickup_yes: 'हाँ, pickup अच्छा रहेगा', drop: 'मैं खुद car छोड़ दूँगा', late: 'क्या आप तीन हफ़्ते बाद आ सकते हैं?', day: 'शुक्रवार सुबह दस बजे ठीक है', how: 'पार्किंग से गाड़ी पीछे निकाल रहा था, दीवार नहीं दिखी', other_no: 'नहीं, कोई दूसरी गाड़ी नहीं थी, बस दीवार थी' },
}[lang];

// Answers for the towing, nearest-garage and video-later steps.
const XL = {
  en: { tow_need: 'No, I cannot drive it, I need a towing service', tow_yes: 'Yes, please book the towing', reco_yes: 'Yes, that garage is fine', reco_no: 'No, show me other garages', cant_video: 'I cannot do the video right now, the car is not with me' },
  te: { tow_need: 'లేదు, నడపలేను, టోయింగ్ కావాలి', tow_yes: 'అవును, టోయింగ్ బుక్ చేయండి', reco_yes: 'అవును, ఆ గ్యారేజ్ ఓకే', reco_no: 'వద్దు, వేరే గ్యారేజ్‌లు చూపించండి', cant_video: 'ఇప్పుడు వీడియో చేయలేను, కార్ నా దగ్గర లేదు' },
  hi: { tow_need: 'नहीं, चला नहीं सकता, towing चाहिए', tow_yes: 'हाँ, towing book कर दीजिए', reco_yes: 'हाँ, वो garage ठीक है', reco_no: 'नहीं, दूसरे garage दिखाइए', cant_video: 'अभी video नहीं कर सकता, car मेरे पास नहीं है' },
};
const X = XL[lang] || XL.en; SAY.tow_need = X.tow_need;
// The NCB note (owner, 9 Dec 2026): go ahead, or do not raise a claim. A question after filing, then nothing else.
const NCB = { en: { yes: 'Yes, please go ahead', no: "No, I don't want to report a claim", ask: 'When will someone call me about it?' }, te: { yes: 'అవును, ముందుకు వెళ్ళండి', no: 'వద్దు, నాకు claim వద్దు', ask: 'నాకు ఎప్పుడు call వస్తుంది?' }, hi: { yes: 'हाँ, आगे बढ़िए', no: 'नहीं, मुझे claim नहीं करना', ask: 'मुझे इसके बारे में कब call आएगा?' } }[lang];
// Mirrors the app: after filing, a "nothing else" gets the goodbye from the app itself (the model never says it).
const NOTHING_RX = /\b(no|nope|nothing|that'?s (all|it)|thank(s| you)|bye|okay|ok|done)\b|नहीं|बस|धन्यवाद|ठीक है|లేదు|సరే|థ్యాంక్స్|చాలు/i;
const ASK_RX = /[?？]|\b(what|when|how|why|can|will)\b|कब|कैसे|క్యా|ఎప్పుడు|ఎలా/i;
// Extra lines for the garage, pickup and draft steps.
Object.assign(SAY, {
  en: { area: 'I am in Andheri East', garage_pick: 'The second one, Shree Sai', pickup_yes: 'Yes, free pickup please', drop: 'I will drop the car myself', day: 'Tomorrow', time: '11 AM to 1 PM works for me', late: 'Can you come in three weeks?', cant_upload: 'I do not have my RC with me right now' },
  te: { area: 'నేను అంధేరీ ఈస్ట్‌లో ఉన్నాను', garage_pick: 'రెండోది, శ్రీ సాయి', pickup_yes: 'అవును, ఫ్రీ పికప్ కావాలి', drop: 'నేనే కారు గ్యారేజ్‌కి తీసుకెళ్తాను', day: 'రేపు', time: 'మధ్యాహ్నం 3 నుంచి 5 బాగుంటుంది', late: 'మూడు వారాల తర్వాత రాగలరా?', cant_upload: 'ఇప్పుడు నా దగ్గర RC లేదు' },
  hi: { area: 'मैं अंधेरी ईस्ट में हूँ', garage_pick: 'दूसरा वाला, श्री साई', pickup_yes: 'हाँ, फ्री पिकअप चाहिए', drop: 'मैं खुद गाड़ी छोड़ दूँगा', day: 'कल', time: 'शाम 5 से 7 ठीक रहेगा', late: 'क्या तीन हफ़्ते बाद आ सकते हैं?', cant_upload: 'अभी मेरे पास RC नहीं है' },
}[lang]);

// scenario = what the customer opens with and how they answer
const SCEN = {
  quick: { open: 'vague', then: 'story' },          // vague opener, then the story; quick settlement accepted (1-6, 11-13)
  oneshot: { open: 'story_all' },                   // everything in one message
  other: { open: 'story', driver: 'driver_other' },
  'not-my-car': { open: 'story', car: 'no_car' },   // says no to the car card first: only the policy car can be claimed
  garage: { open: 'story', quick: 'no_quick', late: true, ask: true },  // declined: location, garage, free pickup (asks for 3 weeks first), slot
  'garage-drop': { open: 'story', quick: 'no_quick', drop: true },  // declined, drops the car: no slot
  draft: { open: 'story', draft: true },            // can't upload now: saved as draft, uploads later, then review and file
  major: { open: 'story', video: 'major' },         // major damage on video: quick settlement is still offered
  skip: { open: 'story', skip: ['chassis'] },        // the customer taps Skip on the chassis number: it counts as captured
  'skip-all': { open: 'story', skip: ['plate', 'chassis', 'damage', 'surround'] },   // Skip on every step: each one is confirmed as captured
  'video-first-skip': { open: 'ready', entry: 'video', skip: ['plate', 'chassis', 'damage', 'surround'] },
  'video-first': { open: 'ready', entry: 'video' },  // long-press Home > Video survey flow: starts at the video (bumper dent while parking), then the offer
  tow: { open: 'story', quick: 'no_quick', tow: true },   // the car cannot be driven: free towing to the garage
  'video-later': { open: 'story', later: true },        // cannot do the video now: licence and RC, then a draft
  'garage-reco': { open: 'story', quick: 'no_quick', reco: true },
  decline: { open: 'story', decline: true },            // hears the NCB note and does not want to raise a claim: the call ends there
  hesitant: { open: 'story', quick: 'no_quick', hesitant: true },   // reads before answering on both confirmation screens; picks a two-hour slot   // says yes to the recommended nearest garage
}[scenario];
if (!SCEN) { console.error('unknown scenario', scenario); process.exit(1); }
SAY.story_all = SAY.story + ' ' + { en: 'It happened today morning, I was driving, nobody is hurt, and the car can still be driven.', te: 'ఇవాళ ఉదయం జరిగింది, నేనే నడుపుతున్నాను, ఎవరికీ ఏమీ కాలేదు, కారు నా దగ్గరే ఉంది.', hi: 'आज सुबह हुआ, मैं ही चला रहा था, किसी को चोट नहीं आई, और गाड़ी मेरे पास है।' }[lang];

let state = null, ws, log = [], waiter = null, toolCalls = [];
// Control Centre: this run shows up as a simulated session (text only, no audio).
const SID = process.env.CIC_SESSION || 'sim_' + Math.random().toString(16).slice(2, 12);
// Checks the app enforces (owner, 8 Dec 2026), mirrored here so a text run shows them:
//  - no English sentence in a call in an Indian language, no talk about the process or the language;
//  - the car and the final review are confirmed only after the customer's own clear yes on that screen.
const HES = { en: { vehicle: 'Hmm, one second, let me look', review: 'Wait, let me read it once', slot: 'Tomorrow morning' }, te: { vehicle: 'హ్మ్, ఒక్క నిమిషం, చూస్తున్నాను', review: 'ఆగండి, ఒకసారి చదువుతాను', slot: 'రేపు ఉదయం' }, hi: { vehicle: 'हम्म, एक मिनट, देख रहा हूँ', review: 'रुकिए, एक बार पढ़ लेता हूँ', slot: 'कल सुबह' } }[lang];
const YES_RX = /\b(yes|yeah|yep|correct|right|sure|ok|okay|fine|haan|sahi|theek|avunu|sare|aama|houdu)\b|हाँ|हां|सही|ठीक|అవును|సరే|సరి|ஆமா|சரி|ಹೌದು|ಸರಿ/i;
const NO_RX = /\b(no|not|nahi|wait|one (minute|second)|ledu|kaadu)\b|नहीं|रुकिए|मिनट|లేదు|కాదు|ఆగండి|నిమిషం/i;
const answerKind = (t) => { const y = t.search(YES_RX), n = t.search(NO_RX); return y < 0 && n < 0 ? 'none' : y < 0 ? 'no' : n < 0 || y < n ? 'yes' : 'no'; };
const META_RX = /\b(let me (wrap|proceed|move on|continue|go ahead|switch|quickly|think|just think|review|see where)|let'?s (wrap|proceed|move on)|go(ing)? ahead (to|and)|going ahead with|wrap (this|it|things) up|switch(ing)? (to|over to) (english|hindi|telugu|tamil|kannada)|(speak|talk|continue|reply|answer)(ing)? (to you )?in (english|hindi|telugu|tamil|kannada)|in (english|hindi|telugu|tamil|kannada) (now|from now))\b|(తెలుగు|హిందీ|ఇంగ్లీష్|ఇంగ్లిష్|తమిళ|కన్నడ)\s?లో\s?(మాట్లాడ|చెప్ప|కొనసాగ)|(हिंदी|हिन्दी|अंग्रेज़ी|अंग्रेजी|इंग्लिश|तेलुगु|तमिल|कन्नड़)\s?में\s?(बात|बोल|जारी)|\b(i'?ll|i will|let me|we'?ll|we will|let'?s) (now )?(set (that|this|it) up|move (on|to|ahead)|go ahead|proceed|wrap|get (that|this) (done|sorted) and)|\b(then|next|now) we'?ll (move|go|proceed) (on )?to\b|\bmove (on )?to the (next|documents|next step)|\b(we'?re|we are|i'?m|i am) (now )?(moving|going|heading) (on )?to\b|\blet me set (that|this|it) up|\b(the|a|my) closing( line| statement| message| note)?\b|\b(say|said|give|giving) (the|my|a) (closing|goodbye|good-bye)|\b(i'?ll|i will|let me|now i'?ll|i'?m going to|i am going to) (now )?(close|end|wrap up|finish) (the|this|our) (call|conversation|chat)|\band (then )?(close|end)( the call| it)?[.!]?$|\bclosing\b|(कॉल|call|కాల్|கால்|ಕಾಲ್)\s?(को\s?)?(समाप्त|ख़त्म|खत्म|बंद|end|ముగి|కట్|முடி|ಮುಗಿ)|समापन|ముగింపు|முடிவுரை|\b(i'?m|i am) (just )?going to (walk|line up|go through|run through)|\blet'?s move (on )?to\b|ముగిద్దాం|ముగిస్తాను|ముగిస్తున్నా|समाप्त कर|ख़त्म कर|खत्म कर|आगे बढ़ा(ती|ते|ता) हूँ|\b(i'?ll|i will|let me) take it (forward )?from here\b|\blet'?s (wrap|finish|close)( (it|this|things))? up\b|\b(i'?ll|i will|let me) (close|end|wrap|finish) (this|it|things)( off| up)?\b|\b(and )?then we'?re (all )?done\b/i;
const ENG_W = /\b(the|is|are|a|an|my|with|me|i|it|was|to|and|of|in|on|at|can|you|will|how|what|this|that|have|has|did|not|be|for|please|we|your|when|let|now|i'll|i'm|let's|okay)\b/gi;
const engSentence = (x) => { const lat = (x.match(/[A-Za-z]/g) || []).length, all = (x.match(/\p{L}/gu) || []).length, w = (x.match(/[A-Za-z']+/g) || []).length; return w >= 4 && lat / Math.max(1, all) > 0.9 && (x.match(ENG_W) || []).length >= 2; };
const issues = [];
const said = []; let byeNow = '', ending = false, hungUp = false;
const checkAsha = (t) => { said.push(t); for (const x of t.replace(/[’‘]/g, "'").split(/(?<=[.!?।])\s+/)) { if (META_RX.test(x)) issues.push('META: ' + x); else if (lang !== 'en' && engSentence(x)) issues.push('ENGLISH: ' + x); } };
let lastUser = '', curStep = null, userSinceStep = false;
const HDR = { 'x-demo-token': TOKEN, 'content-type': 'application/json', 'x-cic-session': SID };
const tele = (type, data) => fetch(BASE + '/api/telemetry', { method: 'POST', headers: HDR, body: JSON.stringify({ session_id: SID, kind: 'sim', events: [{ type, data }] }) }).catch(() => {});
// The 'x' probe only reads state; it is sent without the session header so it is not logged as a refused tool.
const api = (name, args) => fetch(BASE + '/api/claim/tool', { method: 'POST', headers: name === 'x' ? { 'x-demo-token': TOKEN, 'content-type': 'application/json' } : HDR, body: JSON.stringify({ name, args, state }) }).then(r => r.json());
const send = (o) => ws.send(JSON.stringify(o));
const say = (text) => { lastUser = text; userSinceStep = true; console.log('\n  USER >', text); tele('customer', text); send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } }); send({ type: 'response.create', response: { output_modalities: ['text'] } }); };
const LN = { te: 'Telugu', hi: 'Hindi', en: 'English' };
const forModel = (r) => JSON.stringify({ ok: r.ok, error: r.error, speak_in: LN[lang] + ' only', next: { step: r.next.step, instruct: r.next.instruct } });

async function turn() { // wait for a full response (including tool loops)
  return new Promise((resolve) => { waiter = resolve; });
}

async function main() {
  const sess = await fetch(BASE + '/api/realtime/session', { method: 'POST', headers: HDR, body: JSON.stringify({ language: 'auto', name: 'Adithya', kind: 'sim', entry: SCEN.entry || null }) }).then(r => r.json());
  if (!sess.client_secret) throw new Error('no session: ' + JSON.stringify(sess));
  ws = new WebSocket('wss://api.openai.com/v1/realtime?model=' + sess.model, ['realtime', 'openai-insecure-api-key.' + sess.client_secret]);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = (e) => rej(new Error('ws error')); });
  state = (await api('x', {})).state;
  let firstNote = '';
  if (SCEN.entry === 'video') { const r = await api('begin_video_first', {}); state = r.state; firstNote = `[APP] This claim is already reported: the back bumper got dented while parking, and the car is confirmed. The call starts at the video survey; never ask what happened or about the car. NEXT: ${r.next.instruct}`; }
  let text = '';
  ws.onmessage = async (m) => {
    const ev = JSON.parse(m.data);
    if (ev.type === 'response.output_text.delta') text += ev.delta;
    if (ev.type === 'error') console.log('  ERROR', JSON.stringify(ev.error));
    if (ev.type === 'response.done') { if (ev.response && ev.response.usage) tele('usage', ev.response.usage); if (process.env.DBG) console.log('  RAW', JSON.stringify(ev.response.output).slice(0, 800));
      const calls = (ev.response.output || []).filter(o => o.type === 'function_call'), spokenNow = text.trim();
      if (spokenNow && state && (state.raised || state.draft) && /\b(bye|take care)\b/i.test(spokenNow)) { hungUp = true; issues.push('MODEL SAID THE GOODBYE ITSELF: ' + spokenNow.slice(0, 80)); }   // the app says it now
      if (text.trim()) { console.log('  ASHA >', text.trim()); tele('asha', text.trim()); checkAsha(text.trim()); }
      text = '';
      if (ending) { ending = false; return waiter && waiter(); }   // the goodbye the app asked for after an early end_call
      if (!calls.length) { if (ev.response.status === 'failed') console.log('  FAILED', JSON.stringify(ev.response.status_details)); return waiter && waiter(); }
      for (const c of calls) {
        const args = JSON.parse(c.arguments || '{}');
        const CONF = { confirm_ncb: 'ncb', confirm_vehicle: 'vehicle', confirm_summary: 'review' }; let r;
        if (CONF[c.name] && args.confirmed !== 'no' && args.proceed !== 'no' && (await api('x', {})).next.step === CONF[c.name] && !(curStep === CONF[c.name] && userSinceStep && answerKind(lastUser) === 'yes')) {
          issues.push(`CONFIRM WITHOUT A YES: ${c.name} after "${lastUser}"`);
          r = { ok: false, error: 'not_a_clear_yes', state, next: { step: CONF[c.name], instruct: 'The customer has not clearly said yes yet. Do not confirm for them. Say once, briefly, that it is on their screen and you will wait, then wait.' } };
        } else r = await api(c.name, args);
        state = r.state; toolCalls.push(c.name + (r.ok ? '' : '(REFUSED)')); if (r.next && r.next.bye) byeNow = r.next.bye.replace(/\{name\}/g, ', Adithya');
        console.log(`  TOOL  ${c.name}(${JSON.stringify(args)}) -> ${r.ok ? 'ok' : 'REFUSED ' + r.error} | next=${r.next.step}`);
        send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: c.call_id, output: forModel(r) } });
      }
      // Mirror the app: end_call ends the call once the goodbye was really said; after a filler, the app asks for the goodbye once.
      if (calls.some(c => c.name === 'end_call') && toolCalls[toolCalls.length - 1] === 'end_call') {
        if (spokenNow && spokenNow.length >= byeNow.length * 0.45) return waiter && waiter();
        console.log('  APP   end_call came before the goodbye: say it first'); ending = true;
        send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `[APP] Before the call ends, say goodbye to the customer, once, in ${{ en: 'English', hi: 'Hindi', te: 'Telugu' }[lang]} only: "${byeNow}". Say only those words to the customer, nothing about what you are doing or about the call. Do not mention this message.` }] } });
        send({ type: 'response.create', response: { output_modalities: ['text'], tool_choice: 'none' } }); return;
      }
      send({ type: 'response.create', response: { output_modalities: ['text'] } });
    }
  };

  // opening line, exactly like the app does
  console.log(`\n=== ${lang} / ${scenario} ===\n  OPENING (scripted) > ${sess.opening}`);
  if (firstNote) send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: firstNote }] } });
  send({ type: 'conversation.item.create', item: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: sess.opening }] } });
  const lock = () => send({ type: 'session.update', session: { type: 'realtime', instructions: sess.instructions[lang] } });
  if (lang !== 'en') lock();   // the app locks the language from the first transcript, before Asha's first reply
  say(SAY[SCEN.open]); await turn(); if (lang === 'en') lock();
  if (SCEN.then) { say(SAY[SCEN.then]); await turn(); }
  const app = async (txt, tool, args) => { // an on-screen event, then the model reacts
    const r = tool ? await api(tool, args) : null; if (r) state = r.state;
    console.log('  APP  >', txt); send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `[APP] ${txt}${r ? ' NEXT: ' + r.next.instruct : ''}` }] } });
    send({ type: 'response.create', response: { output_modalities: ['text'] } }); await turn();
  };
  // After filing (or the draft): a question gets Asha's answer; "nothing else" gets the app's goodbye, word for word.
  async function finalTalk() {
    for (const t of (SCEN.ask ? [NCB.ask, SAY.thanks] : [SAY.thanks])) {
      if (NOTHING_RX.test(t) && !ASK_RX.test(t)) { console.log('\n  USER >', t); console.log('  APP  > (says the goodbye itself) ' + byeNow); hungUp = true; return; }
      say(t); await turn();
    }
  }
  // The customer answers whatever is currently missing, like a real person would.
  let guard = 0, lastKey = '', stuck = 0;
  let carNo = false;
  while (!state.raised && guard++ < 40) {
    const n = (await api('x', {})).next, st = n.step;
    const key = st + JSON.stringify([state.garage_more, state.video_later, state.vehicle_status, state.driver, state.injuries, state.when, state.drivable, state.damage_desc, state.video, state.settlement, state.location, state.garage, state.pickup, state.link_sent, state.docs, state.how, state.other_vehicle, state.draft, state.shots]);
    if (st !== curStep) { curStep = st; userSinceStep = false; }
    stuck = key === lastKey ? stuck + 1 : 0; lastKey = key; if (stuck >= 3) { console.log('  (stuck at', st, ')'); break; }
    if (st === 'story') { say(SAY.story); await turn(); continue; }
    if (st === 'describe' || st === 'follow_up') {
      const miss = !state.how ? 'how' : state.other_vehicle === 'unknown' ? 'other_no' : !state.damage_desc ? 'damage' : state.injuries === 'unknown' ? 'hurt_no' : state.drivable === 'unknown' ? (SCEN.tow ? 'tow_need' : 'drivable') : !state.when ? 'when' : (SCEN.driver || 'driver_me');
      say(SAY[miss]); await turn(); continue;
    }
    if (st === 'ncb') { say(SCEN.decline ? NCB.no : NCB.yes); await turn(); continue; }
    if (st === 'declined') { hungUp = true; console.log('  APP  > (says the goodbye itself) ' + byeNow); break; }
    if (st === 'vehicle' && SCEN.hesitant && !SCEN.hesV) { SCEN.hesV = true; say(HES.vehicle); await turn(); continue; }
    if (st === 'vehicle') { if (SCEN.car && !carNo) { carNo = true; say(SAY[SCEN.car]); } else say(SAY.my_car || SAY.yes_car); await turn(); continue; }
    if (st === 'video_offer') { say(SCEN.later ? X.cant_video : SAY.ready); await turn(); continue; }
    if (st === 'video') {   // the four video steps, done with on-screen taps (Capture, or Skip)
      const SH = { plate: 'the car and its number plate', chassis: 'the chassis number on the windshield', damage: 'the damage', surround: 'the walk around the car' };
      const shot = ['plate', 'chassis', 'damage', 'surround'].find(k => !(state.shots || {})[k]);
      const seen = SCEN.video === 'major' ? 'the rear bumper is crushed and hanging loose and the boot lid is bent; airbags not visible from outside, no fluid visible under the car' : 'a cracked rear bumper and light scratches only; airbags not visible from outside, no fluid visible under the car';
      // Every finished step (Capture or Skip) must be confirmed as captured, and Asha never says "skipped" (owner, 9 Dec 2026).
      const n0 = said.length, checkGot = () => { const reply = said.slice(n0).join(' ');
        if (/skip|स्किप|స్కిప్/i.test(reply)) issues.push(`SAID SKIPPED (${shot}): ${reply.slice(0, 90)}`);
        else if (lang === 'en' && !/captur|saved|got it/i.test(reply)) issues.push(`NOT CONFIRMED AS CAPTURED (${shot}): ${reply.slice(0, 90)}`);
        const nx = ['plate', 'chassis', 'damage', 'surround'].find(k => !(state.shots || {})[k]), KW = { chassis: /chassis/i, damage: /damage/i, surround: /walk|around/i };
        if (lang === 'en' && (reply.match(/captured/gi) || []).length > 1) issues.push(`CAPTURED SAID TWICE (${shot}): ${reply.slice(0, 90)}`);
        if (lang === 'en' && nx && KW[nx] && !KW[nx].test(reply)) issues.push(`NEXT STEP NOT GIVEN after ${shot}: ${reply.slice(0, 90)}`);
        if (lang !== 'en' && nx && reply.length < 40) issues.push(`NEXT STEP PROBABLY MISSING after ${shot}: ${reply}`); };
      if ((SCEN.skip || []).includes(shot)) { await app(`The customer tapped Skip on the step "${SH[shot]}". Treat it exactly like a capture: it is captured and saved. Follow NEXT exactly.`, 'capture_shot', { shot, skipped: 'yes' }); checkGot(); continue; }
      await app(shot === 'surround' ? `The customer tapped Done: they walked all around the car. In this simulation the camera saw the whole car: ${seen}.` : `The customer tapped Capture: ${SH[shot]} is captured.${shot === 'damage' ? ' In this simulation the image shows ' + seen + '.' : ''}`, 'capture_shot', { shot });
      checkGot(); continue;
    }
    if (st === 'assess_damage') { await app('Please record the damage assessment now.', null); continue; }
    if (st === 'offer_quick') { say(SAY[SCEN.quick || 'quick']); await turn(); continue; }
    if (st === 'location') { await app('The customer shared their current location and typed their address on screen: Flat 4, Sai Krupa, Andheri East. The address is in: carry on now.', 'set_location', { area: 'Flat 4, Sai Krupa, Andheri East' }); continue; }
    if (st === 'garage_reco') { say(SCEN.reco || SCEN.drop ? X.reco_yes : X.reco_no); await turn(); continue; }
    if (st === 'garage_list') { say(SAY.garage_pick); await turn(); continue; }
    if (st === 'pickup_offer') { say(SCEN.drop ? SAY.drop : SCEN.tow ? X.tow_yes : SAY.pickup_yes); await turn(); continue; }
    if (st === 'pickup_slot' && SCEN.hesitant && !SCEN.hesS) { SCEN.hesS = true; SCEN.daySaid = true; say(HES.slot); await turn(); continue; }
    if (st === 'pickup_slot') { say(SCEN.late && !SCEN.lateSaid ? (SCEN.lateSaid = true, SAY.late) : !state.pickup.day && !SCEN.daySaid ? (SCEN.daySaid = true, SAY.day) : SAY.time); await turn(); continue; }
    if (st === 'docs') {   // the upload sheet is on screen: the link first, then both uploads (or the customer can't upload now)
      if (!state.link_sent) { await app('Continue.', null); continue; }
      if (SCEN.draft && !SCEN.drafted) { SCEN.drafted = true; say(SAY.cant_upload); await turn(); continue; }
      if (!state.docs.rc) { await app('The customer uploaded the RC. One is still missing: mention it in a few words and wait.', 'document_uploaded', { document: 'rc' }); continue; }
      await app('The customer uploaded the driving licence. Both documents are in.', 'document_uploaded', { document: 'dl_owner' }); continue;
    }
    if (st === 'draft') {  // the call ends on the draft; later the customer uploads both and files from the app
      if (SCEN.later) { await finalTalk(); console.log('  ENDED ON VIDEO DRAFT:', hungUp ? 'yes' : 'no', '| draft:', state.draft); break; }
      if (!SCEN.draftEnded) { SCEN.draftEnded = true; say(SAY.thanks); await turn(); console.log('  ENDED ON DRAFT BY ASHA:', hungUp ? 'yes' : 'no'); }
      for (const d of ['rc', 'dl_owner']) state = (await api('document_uploaded', { document: d })).state;
      const r = await api('confirm_summary', {}); state = r.state; console.log('  LATER (app) > both documents uploaded, customer taps "Yes, file my claim" ->', r.ok ? 'filed ' + state.claim_id : 'REFUSED ' + r.error);
      break;
    }
    if (st === 'review' && SCEN.hesitant && !SCEN.hesR) { SCEN.hesR = true; say(HES.review); await turn(); continue; }
    if (st === 'review') { say(SAY.yes_right); await turn(); continue; }
    break;
  }
  if (state.raised && !SCEN.draftEnded) await finalTalk();
  console.log('  ENDED:', hungUp ? 'yes (the app said the goodbye)' : 'no');
  if (!SCEN.entry && lang === 'en' && !said.some(x => /NCB|no.claim bonus/i.test(x))) issues.push('NCB NOT EXPLAINED');
  if (SCEN.entry === 'video' && said.some(x => /what happened|tell me (about )?how|is this (your|the) car/i.test(x))) issues.push('VIDEO-FIRST ASKED THE STORY OR THE CAR');
  console.log('\n  FINAL STATE:', JSON.stringify({ incident: state.incident, damage: state.damage, driver: state.driver, injuries: state.injuries, when: state.when, drivable: state.drivable, how: state.how, other_vehicle: state.other_vehicle, docs: state.docs, vehicle: state.vehicle.reg, settlement: state.settlement, garage: state.garage, pickup: state.pickup, parts: state.parts, location: state.location, draft: state.draft, raised: state.raised, claim: state.claim_id }));
  console.log('  TOOL ORDER:', toolCalls.join(' > '));
  console.log(issues.length ? '  ISSUES:\n    ' + issues.join('\n    ') : '  ISSUES: none');
  await tele('end', 'sim finished');
  ws.close(); process.exit(0);
}
main().catch(async e => { console.error('SIM FAILED', e.message); await tele('end', 'sim failed'); process.exit(1); });
setTimeout(() => { console.error('SIM TIMEOUT'); process.exit(2); }, 240000);
