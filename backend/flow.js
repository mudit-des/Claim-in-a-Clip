// Claim decision engine. All business rules live here, never in the prompt alone.
// Journey (the owner's flow, and only this one):
//   1 tell us what happened -> 2 confirm car -> 3 describe accident and damage -> 4 follow-up questions -> 5 self video survey
//   -> 6 quick settlement offer (everyone): accepted -> 11 | declined -> 7 share current location -> 8 choose a network garage
//   -> 9 free pickup or self-drop -> 10 pickup slot (pickup only) -> 11 licence and RC (already in the Acko app: no upload, owner 9 Dec 2026)
//   -> 12 review claim -> 13 file claim. After step 1, the NCB note and "shall we go ahead?" (owner, 9 Dec 2026).
// The model calls tools; each tool returns the NEXT step and an instruction. Nothing is asked twice.

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, n).trim();
const oneOf = (v, ok, d) => (ok.includes(v) ? v : d);

// The customer's car as saved in the Acko app (fictional data for this prototype).
const DEMO_VEHICLE = { reg: 'MH02 DO 1017', model: 'Maruti Swift Dzire', variant: 'LXI', ncb: '35%', fuel: 'Petrol', policy: 'Comprehensive', year: '2021' };
// Acko network garages offered in step 8 (fictional sample data for this prototype; not a real search near the customer).
// Only garages of the car's own brand are shown (owner, 8 Dec 2026). The brand comes from the model on the policy.
const BRANDS = [
  ['Maruti Suzuki', /maruti|suzuki|swift|dzire|baleno|\balto\b|wagon ?r|brezza|ertiga|ciaz|celerio|ignis|fronx|s-?presso|xl6|grand vitara|jimny|invicto/i],
  ['Hyundai', /hyundai|\bi10\b|\bi20\b|creta|venue|verna|\baura\b|alcazar|exter|tucson|santro/i],
  ['Tata', /\btata\b|nexon|tiago|tigor|punch|harrier|safari|altroz|curvv/i],
  ['Mahindra', /mahindra|\bxuv|scorpio|\bthar\b|bolero|marazzo/i],
  ['Honda', /honda|\bcity\b|amaze|elevate|\bjazz\b|wr-?v/i],
  ['Toyota', /toyota|innova|fortuner|glanza|hyryder|etios|camry|rumion|taisor/i],
  ['Kia', /\bkia\b|seltos|sonet|carens|syros/i],
  ['MG', /\bmg\b|hector|astor|comet|windsor|gloster/i],
  ['Skoda', /skoda|kushaq|slavia|octavia|kylaq/i],
  ['Volkswagen', /volkswagen|\bvw\b|virtus|taigun|\bpolo\b/i],
  ['Renault', /renault|\bkwid\b|kiger|triber/i],
  ['Nissan', /nissan|magnite/i],
];
const brandOf = (model) => (BRANDS.find(([, re]) => re.test(String(model || ''))) || [null])[0];
function garagesFor(model) {
  const b = brandOf(model);
  const names = b ? [`Advaith ${b}`, `Shree Sai ${b} Service`, `Metro ${b} Care`] : ['Advaith Motors', 'Shree Sai Car Care', 'Metro Motor Works'];
  const brand = b ? `Authorised ${b} service` : 'Services all car brands';
  return [
    { id: 'g1', name: names[0], area: 'Andheri East', tier: 'Platinum network garage', partner: 'Acko partner', brand },
    { id: 'g2', name: names[1], area: 'Powai', tier: 'Gold network garage', partner: 'Acko partner', brand },
    { id: 'g3', name: names[2], area: 'Goregaon East', tier: 'Network garage', partner: 'Acko partner', brand },
  ];
}
// Free pickup: any day in the next seven days (today included). The customer picks the day and the time.
const PICKUP_MAX_DAYS = 7;
// Two-hour pickup slots (owner, 8 Dec 2026), 9 AM to 7 PM. Today's slots that start within the hour are gone.
const PICKUP_SLOTS = [
  { id: 't0', label: '9 - 11 AM', say: 'between 9 and 11 AM', start: 9 }, { id: 't1', label: '11 AM - 1 PM', say: 'between 11 AM and 1 PM', start: 11 },
  { id: 't2', label: '1 - 3 PM', say: 'between 1 and 3 PM', start: 13 }, { id: 't3', label: '3 - 5 PM', say: 'between 3 and 5 PM', start: 15 },
  { id: 't4', label: '5 - 7 PM', say: 'between 5 and 7 PM', start: 17 }];
const slotOpen = (offset, sl, now = new Date()) => offset > 0 || sl.start >= now.getHours() + 1 + (now.getMinutes() > 0 ? 1 : 0);
function pickupDays(now = new Date()) {
  const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return Array.from({ length: PICKUP_MAX_DAYS }, (_, k) => {
    const d = new Date(now); d.setDate(d.getDate() + k);
    return { id: 'p' + k, label: (k === 0 ? 'Today' : k === 1 ? 'Tomorrow' : W[d.getDay()]) + ', ' + d.getDate() + ' ' + M[d.getMonth()], offset: k,
      slots: PICKUP_SLOTS.map(sl => ({ id: sl.id, label: sl.label, free: slotOpen(k, sl, now) })) };
  }).filter(d => d.slots.some(x => x.free));
}
// Understand a pickup day said in words: today, tomorrow, day after tomorrow, a weekday, "in 3 days", "12 Dec", "12th", 2026-12-12, or a label/id from the screen.
// Returns { offset } (days from today) or { error: 'unknown' }.
function pickupOffset(text, now = new Date()) {
  const t = String(text || '').toLowerCase().trim(); if (!t) return { error: 'unknown' };
  const days = pickupDays(now), hit = days.find(d => d.id === t || d.label.toLowerCase() === t);
  if (hit) return { offset: hit.offset };
  // Day words as customers say them in each language (Telugu, Hindi, Tamil, Kannada; script or Latin letters).
  if (/day after tomorrow|parso|ellundi|nadiddu|ఎల్లుండి|परसों|நாளை மறுநாள்|நாளன்னைக்கு|ನಾಡಿದ್ದು/.test(t)) return { offset: 2 };
  if (/\btoday\b|\baaj\b|\bivala\b|\beeroju\b|\bindru\b|\binnaikku\b|\bivattu\b|\bindu\b|ఈరోజు|ఈ రోజు|ఇవాళ|ఇవ్వాళ|आज|இன்று|இன்னைக்கு|ಇಂದು|ಇವತ್ತು/.test(t)) return { offset: 0 };
  if (/\btomorrow\b|\bkal\b|\brepu\b|\bnaalai\b|\bnaalaikku\b|\bnaale\b|రేపు|कल|நாளை|நாளைக்கு|ನಾಳೆ/.test(t)) return { offset: 1 };
  let m = t.match(/in (\d+|one|two|three|four|five|six|seven|eight|nine|ten) days?/);
  if (m) { const n = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }[m[1]] ?? +m[1]; return { offset: n }; }
  if (/(\d+|a|one|two|three|four) (weeks?|months?)/.test(t) || /next month/.test(t)) return { offset: 99 };
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = (d) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - base) / 864e5);
  m = t.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return { offset: diff(new Date(+m[1], +m[2] - 1, +m[3])) };
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?(?:\s+(?:of\s+)?([a-z]{3})[a-z]*)?\b/);
  if (m && (m[2] ? MON.includes(m[2]) : /(st|nd|rd|th)\b|^\d{1,2}$/.test(t))) {
    let d = new Date(now.getFullYear(), m[2] ? MON.indexOf(m[2]) : now.getMonth(), +m[1]);
    if (diff(d) < 0) d = m[2] ? new Date(now.getFullYear() + 1, d.getMonth(), +m[1]) : new Date(now.getFullYear(), now.getMonth() + 1, +m[1]);
    return { offset: diff(d) };
  }
  const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], w = WD.findIndex(x => new RegExp('\\b' + x).test(t));
  if (w >= 0) { let o = (w - now.getDay() + 7) % 7; if (/next/.test(t) && o === 0) o = 7; return { offset: o }; }
  return { error: 'unknown' };
}
// The customer's saved address in the Acko app (fictional, prototype only).
let SAVED_ADDRESS = 'Home: 12, Lake View Apartments, Andheri East, Mumbai';
// The Control Centre can switch the synthetic test customer (car and saved address) and survey slot availability.
// Defaults above are used until something is published there. Never real customer data.
const DEFAULT_PROFILE = { vehicle: { ...DEMO_VEHICLE }, address: SAVED_ADDRESS };
let SLOT_OVERRIDES = {};   // slot id -> true (free) / false (booked)
function setProfile(p) {
  const v = (p && p.vehicle) || DEFAULT_PROFILE.vehicle;
  for (const k of Object.keys(DEMO_VEHICLE)) DEMO_VEHICLE[k] = clip(v[k], 40) || DEFAULT_PROFILE.vehicle[k];
  SAVED_ADDRESS = clip(p && p.address, 160) || DEFAULT_PROFILE.address;
}
function setSlotOverrides(m) { SLOT_OVERRIDES = m && typeof m === 'object' ? { ...m } : {}; }
const savedAddress = () => SAVED_ADDRESS;
// Survey slots for the next three days (fictional availability, prototype only). Some slots are taken.
function surveySlots(now = new Date()) {
  const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const TIMES = ['10 AM - 12 PM', '12 PM - 2 PM', '2 PM - 4 PM', '4 PM - 6 PM'];
  return [1, 2, 3].map((k) => {
    const d = new Date(now); d.setDate(d.getDate() + k);
    const label = (k === 1 ? 'Tomorrow' : W[d.getDay()]) + ', ' + d.getDate() + ' ' + M[d.getMonth()];
    return { day: label, slots: TIMES.map((t, i) => ({ id: `d${k}s${i}`, time: t, label: label + ', ' + t, free: typeof SLOT_OVERRIDES[`d${k}s${i}`] === 'boolean' ? SLOT_OVERRIDES[`d${k}s${i}`] : (k + i) % 3 !== 0 })) };
  });
}
const ZONES = ['front', 'front-left', 'left', 'rear-left', 'rear', 'rear-right', 'right', 'front-right'];
// The self video survey has four steps, in this order. Skipping a step counts as captured (owner's rule) and moves on.
const SHOTS = ['plate', 'chassis', 'damage', 'surround'];
const SHOT_NAME = { plate: 'the car and its number plate', chassis: 'the chassis number on the windshield', damage: 'the damage', surround: 'a walk all around the car' };
const OUT_REASONS = ['theft', 'vandalism', 'fire', 'flood', 'third_party', 'different_vehicle', 'different_policy', 'outside_policy', 'asked_for_person', 'other'];

// The video survey flow's scenario (owner, 9 Dec 2026): steps 1-4 are already done for a back bumper dent while parking.
const VIDEO_FIRST_FACTS = { incident: 'accident', story_clear: true, what_happened: 'The back bumper got dented while parking', how: 'While reversing into a parking spot, the back of the car hit a pillar',
  other_vehicle: 'no', damage_desc: 'Dent on the back bumper', when: 'today', injuries: 'no', driver: 'yes', drivable: 'yes' };

const ENUMS = {
  injuries: ['no', 'yes', 'unsure'],
  driver: ['yes', 'no', 'unsure'],
  car_where: ['with_me', 'garage'],
  drivable: ['yes', 'no', 'unsure'],
  other_vehicle: ['yes', 'no', 'unsure'],
  sign: ['seen_yes', 'seen_no', 'not_visible'],
};

function freshState() {
  return {
    incident: null, out_reason: null, story_clear: false, what_happened: '', how: '', other_vehicle: 'unknown', damage_desc: '', when: '', where: '',
    injuries: 'unknown', driver: 'unknown', car_where: 'unknown', garage_name: '', drivable: 'unknown', language: 'unknown',
    injury_continue: false, vehicle: { ...DEMO_VEHICLE }, vehicle_status: 'pending',
    summary_ok: false, video: 'not_started', zones: {}, damage_spot: false, shots: {}, entry: 'claim',
    damage: null, damage_seen: '', parts: [], assessment_told: false, signs: { airbags: 'not_visible', leak: 'not_visible', frame: 'no', loose: 'no' },
    airbags: 'unknown', fluid: 'unknown', settlement: null, location: '', garage: null, link_sent: false, draft: false,
    survey: { agree: null, location: '', slot: '' }, pickup: { mode: null, day: '', time: '' },
    docs: { rc: true, dl_owner: true }, ncb: 'pending', raised: false, claim_id: null, handover: false,
    video_later: false, garage_more: false, resumed: false,
  };
}

// Never trust client-sent state blindly: copy only known fields with known types.
function sanitize(s) {
  s = s && typeof s === 'object' ? s : {};
  const v = s.vehicle && typeof s.vehicle === 'object' ? s.vehicle : {}, d = s.docs && typeof s.docs === 'object' ? s.docs : {};
  const D = v.added ? {} : DEMO_VEHICLE, sv = s.survey && typeof s.survey === 'object' ? s.survey : {};   // the saved car's details always travel with it
  const pk = s.pickup && typeof s.pickup === 'object' ? s.pickup : {};
  const sg = s.signs && typeof s.signs === 'object' ? s.signs : {}, z = s.zones && typeof s.zones === 'object' ? s.zones : {}, sh = s.shots && typeof s.shots === 'object' ? s.shots : {};
  return {
    incident: oneOf(s.incident, ['accident', 'out_of_scope'], null), out_reason: oneOf(s.out_reason, OUT_REASONS, null),
    story_clear: !!s.story_clear, what_happened: clip(s.what_happened, 240), how: clip(s.how, 240), other_vehicle: oneOf(s.other_vehicle, ENUMS.other_vehicle, 'unknown'), damage_desc: clip(s.damage_desc, 200), when: clip(s.when, 80), where: clip(s.where, 120),
    injuries: oneOf(s.injuries, ENUMS.injuries, 'unknown'), driver: oneOf(s.driver, ENUMS.driver, 'unknown'),
    car_where: oneOf(s.car_where, ENUMS.car_where, 'unknown'), garage_name: clip(s.garage_name, 80), drivable: oneOf(s.drivable, ENUMS.drivable, 'unknown'),
    language: clip(s.language, 30) || 'unknown', injury_continue: !!s.injury_continue,
    vehicle: { reg: clip(v.reg, 20) || DEMO_VEHICLE.reg, model: clip(v.model, 40) || DEMO_VEHICLE.model, variant: clip(v.variant, 20) || D.variant, ncb: clip(v.ncb, 8) || D.ncb, fuel: clip(v.fuel, 12) || D.fuel, policy: clip(v.policy, 20) || D.policy, year: clip(v.year, 4) || D.year, added: !!v.added },
    vehicle_status: oneOf(s.vehicle_status, ['pending', 'confirmed'], 'pending'), summary_ok: !!s.summary_ok,
    video: oneOf(s.video, ['not_started', 'recording', 'done', 'later', 'skipped'], 'not_started'),
    zones: Object.fromEntries(ZONES.filter(k => z[k]).map(k => [k, true])), damage_spot: !!s.damage_spot,
    shots: Object.fromEntries(SHOTS.filter(k => ['captured', 'skipped'].includes(sh[k])).map(k => [k, sh[k]])), entry: oneOf(s.entry, ['claim', 'video'], 'claim'),
    damage: oneOf(s.damage, ['surface', 'structural', 'unclear'], null), damage_seen: clip(s.damage_seen, 200),
    parts: (Array.isArray(s.parts) ? s.parts : []).map(x => clip(x, 40)).filter(Boolean).slice(0, 6), assessment_told: !!s.assessment_told,
    survey: { agree: oneOf(sv.agree, ['yes', 'no'], null), location: clip(sv.location, 160), slot: clip(sv.slot, 60) },
    pickup: { mode: oneOf(pk.mode, ['pickup', 'drop'], null), day: clip(pk.day, 40), time: clip(pk.time, 40) },
    signs: { airbags: oneOf(sg.airbags, ENUMS.sign, 'not_visible'), leak: oneOf(sg.leak, ENUMS.sign, 'not_visible'), frame: oneOf(sg.frame, ['yes', 'no'], 'no'), loose: oneOf(sg.loose, ['yes', 'no'], 'no') },
    airbags: oneOf(s.airbags, ['yes', 'no'], 'unknown'), fluid: oneOf(s.fluid, ['yes', 'no'], 'unknown'),
    settlement: oneOf(s.settlement, ['quick', 'standard'], null), location: clip(s.location, 120), garage: s.garage ? clip(s.garage, 80) : null,
    link_sent: !!s.link_sent, draft: !!s.draft, docs: { rc: true, dl_owner: true },   // the licence and RC are already in the Acko app (owner, 9 Dec 2026)
    ncb: oneOf(s.ncb, ['pending', 'yes', 'no'], 'pending'),
    raised: !!s.raised, claim_id: s.claim_id ? clip(s.claim_id, 30) : null, handover: !!s.handover,
    video_later: !!s.video_later, garage_more: !!s.garage_more, resumed: !!s.resumed,
  };
}

const carName = (s) => s.vehicle.model.split(' ').slice(1).join(' ') || s.vehicle.model;   // 'Maruti Swift Dzire' -> 'Swift Dzire'
const videoSeen = (s) => s.signs.airbags === 'seen_yes' || s.signs.leak === 'seen_yes' || s.signs.frame === 'yes' || s.signs.loose === 'yes';
const nextStepText = (s) => s.settlement === 'quick' ? 'quick money settlement' : s.garage ? s.garage + (s.pickup.mode === 'pickup' ? (s.drivable === 'no' ? ', free towing ' : ', free pickup ') + s.pickup.day + (s.pickup.time ? ', ' + s.pickup.time : '') : s.pickup.mode === 'drop' ? ', they drop the car' : '') : 'repair at a network garage';
// Kept for the Control Centre's eligibility view. Quick settlement is OFFERED to everyone (owner's flow); this only reports the old rule.
function quickEligible(s) { return s.drivable === 'yes' && s.damage === 'surface' && !videoSeen(s); }
// Preliminary severity from the video (shown with the assessment; it never changes the journey).
function severity(s) { if (!s.damage) return null; return s.damage !== 'surface' || videoSeen(s) ? 'major' : 'minor'; }
function settlementOutcome(s) { return s.settlement || null; }

function knownText(s) {
  const k = [];
  if (s.what_happened) k.push('story: ' + s.what_happened);
  if (s.how) k.push('how it happened: ' + s.how);
  if (s.other_vehicle !== 'unknown') k.push('another vehicle or someone hit it / was involved: ' + s.other_vehicle);
  if (s.damage_desc) k.push('damage: ' + s.damage_desc);
  if (s.when) k.push('when: ' + s.when);
  if (s.injuries !== 'unknown') k.push('serious injury: ' + s.injuries);
  if (s.driver !== 'unknown') k.push('someone driving: ' + s.driver);
  if (s.drivable !== 'unknown') k.push('drivable: ' + s.drivable);
  if (s.where) k.push('where: ' + s.where);
  return k.length ? 'ALREADY KNOWN, never ask these again: ' + k.join('; ') + '. ' : '';
}

const ONE = 'End with exactly ONE short question. ';
const SAY = (id, line) => `Say line ${id} (in the customer's language; in English say it word for word; if you already said it in this call, do NOT say it again): "${line}" `;
const L = {
  F02: 'Tell me what happened, in your own words. Take your time.',
  // NCB (owner, 9 Dec 2026, Figma "Know how your NCB gets impacted"): one crisp line, then ask if they want to go ahead.
  N01: "Just so you know, you'll lose your {ncb}NCB discount at renewal, but only once the claim is settled. Shall we go ahead with the claim?",
  N02: "No problem, I haven't raised a claim. ACKO is always here to help, so reach out anytime. Take care!",
  V01: "I can see your {car} on your Acko policy. It's on your screen now, please confirm it's this car.",
  V02: 'This claim can only be for the car on your Acko policy.',
  F05: "Okay, that's everything I need.",
  // Video survey (owner, 9 Dec 2026): very short, straight guidance.
  F07: "Next, a short video of your car. I'll guide you. Ready?",
  F08: "Let's begin.", F09: 'Point the camera at your car.',
  SC: 'Got it, captured.',
  S01: 'First, the number plate. Point the camera at it.',
  S02: "Now the chassis number, on the windshield, driver's side.",
  S03: 'Now the damage. Go close and hold steady.',
  S04: 'Last, walk slowly around the car.',
  VF1: "Let's start with a short video of your car. I'll guide you in four quick steps. Ready?",
  VF2: "Thanks{name}. Your video looks good, and I've saved it on your claim. Now tell me what happened, in your own words.",
  VD: "Thanks{name}, your video is saved.",
  VR1: "Great, let's do the video now. I'll guide you in four quick steps.",
  R01: "Okay, I've got the whole car. Let me look at the damage.",
  R04: "I'm sending this to our claim handler. They'll work out the repair estimate.",
  F23: "Here's an option for you: quick settlement.",
  F24: "Our expert reviews your video, and the approved amount goes straight to your bank. Then you can get your car repaired at your own time, at any garage you like.",
  F25: "Great. I'll set that up for you.", F26: "No problem at all. Let's find you a garage instead.",
  G01: "To find garages near you, tap 'Share my current location', then type your address. I'll wait while you do it.",
  G03: "The nearest {brand}Acko network garage is {garage}, in {area}. It's on your screen. Shall I choose this one?",
  G02: "No problem. Here are a few other {brand}garages near you, on your screen. Which one would you like?",
  F29: 'Acko follows up on the repair for you, and you can track it live. You get priority service, genuine parts and an Acko warranty.',
  F17: 'We offer free pickup to the garage. Would you like that, or would you rather drop the car yourself?',
  T17: "Since your car can't be driven, we'll tow it to the garage for free. Shall I book the towing, or would you rather arrange it yourself?",
  T32: 'Great. When should our tow truck come? Pick a day and a two-hour slot on your screen.',
  F32: 'Great. When should we pick it up? Pick a day and a two-hour slot on your screen.',
  P01: 'The furthest we can pick up is about a week out. Would any day before then work?',
  F33: "Booked. I'll send you the details, and a reminder before we come.",
  F34: "No problem. I'll send you the garage details and directions to your phone.",
  // Licence and RC (owner, 9 Dec 2026): never asked for; they are already in the Acko app.
  D02: "Your licence and RC are already in your Acko app, so I'll use those.",
  F03: "Okay... let me just check I've got it all right.",
  F04: "All the details are on your screen now. Take a moment to read them, I'll wait. Once you're happy, shall I file your claim?", F06: 'Oh, sorry. What should I change?',
  F28: 'Done. Your claim is filed, and you can track it right here in the app.',
  // Pickup or towing chosen: right after filing, what happens next (owner, 8 Dec 2026). Short and crisp.
  F28P: "Done, your claim is filed. Our claim handler will review it while we send someone from Acko to pick up your car {day}. Once the repair estimate is shared, just approve it and the repair starts. We'll keep you posted, so please be assured.",
  F28T: "Done, your claim is filed. Our claim handler will review it while we send a tow truck from Acko for your car {day}. Once the repair estimate is shared, just approve it and the repair starts. We'll keep you posted, so please be assured.",
  // The goodbye (owner, 9 Dec 2026): said straight away once they have nothing else, by the app, never announced.
  C01: "Your claim is taken care of by us{name}. ACKO is always here to help. Take care!",
  C04: "Thanks{name}. ACKO is always here to help. Take care!",   // the draft line just said to finish the video later
  VL2: "No problem. Your licence and RC are already in your Acko app, and I've saved your claim as a draft. Finish the video whenever you're free.",
};
// {name}: ", <first name>" where the model knows it; the model drops it when it does not.
function pickupWhen(s) {
  const rel = (/^(today|tomorrow)/i.exec(s.pickup.day || '') || [])[1], sl = PICKUP_SLOTS.find(x => x.label === s.pickup.time), t = sl ? sl.say : (s.pickup.time || '').toLowerCase();
  return rel ? rel.toLowerCase() + (t ? ' ' + t : '') : s.pickup.day ? 'on ' + s.pickup.day + (t ? ', ' + t : '') : '';
}
// The line said right after filing: the pickup/towing flows get what happens next; the others the short F28.
function filedLine(s) {
  if (s.settlement === 'quick' || s.pickup.mode !== 'pickup') return ['F28', L.F28];
  const id = s.drivable === 'no' ? 'F28T' : 'F28P';
  return [id, L[id].replace('{day}', pickupWhen(s)).replace(/ +\./g, '.').replace(/  +/g, ' ')];
}
function closingLine(s) {
  if (s.ncb === 'no' && !s.raised) return ['N02', L.N02];
  if (!s.raised) return ['C04', L.C04];
  return ['C01', L.C01];
}
// After filing (or the draft): one short "anything else?". The goodbye itself is said by the app when they have nothing else.
const bye = () => 'Then ask, in a few words, if there is anything else you can help with, and wait. If they ask something, answer briefly and ask again. If they say there is nothing else, or bye, say nothing at all.';
const INLANG = 'in short sentences, in the customer\'s language (word for word only if the call is in English; otherwise the same meaning in their language, never the English sentence)';

// The owner's 13-step journey, and nothing else:
//  1 tell us what happened -> 2 confirm car -> 3 describe accident and damage -> 4 follow-up questions -> 5 self video survey
//  -> 6 quick settlement offer: accepted -> 11 | declined -> 7 share location -> 8 choose network garage -> 9 free pickup or self-drop
//  -> 10 pickup slot (pickup only) -> 11 upload RC and DL (or saved as draft, uploaded later) -> 12 review claim -> 13 file claim.
// Every step result; on the goodbye steps it also carries the goodbye words (bye), so the app can quote them exactly.
function nextStep(s) {
  const n = stepOf(s);
  if (['filed', 'draft', 'declined'].includes(n.step)) n.bye = closingLine(s)[1];   // the app says it, word for word, in the call's language
  return n;
}
function stepOf(s) {
  if (s.raised) { const [fid, fl] = filedLine(s);
    return { step: 'filed', ui: { mode: 'done' }, instruct: `The claim is now filed. Say this line now, ${INLANG}: (${fid}) "${fl}" ${fid === 'F28' ? 'Keep it short: the full reassurance is for the goodbye.' : 'Say it crisply, once, in this order, nothing added. Keep the everyday English words in English (claim handler, review, pick up, tow truck, repair estimate, share, approve, repair, update); for "someone" say it casually (Hindi "किसी को", never "व्यक्ति").'} ${bye()} Never say an amount or a number of days.` }; }
  const known = knownText(s);

  // Video-first (long-press on Home): the self video survey comes first, then the journey continues from step 1.
  if (s.entry === 'video' && s.video !== 'done') {
    if (s.video === 'recording') return { step: 'video', ui: { mode: 'survey' }, instruct: videoInstruct(s) };
    return { step: 'video_offer', ui: { mode: 'talk' },
      instruct: `${known}This call starts at the video survey: what happened (the back bumper dented while parking) and the car are already on the claim, so never ask what happened, how, when, or about the car. The opening already asked if they are ready for the video: do not ask again. When they say yes, call start_video_survey. If they are not ready, say "Take your time, tell me when you're ready." and wait.` };
  }
  // 1. Tell us what happened.
  if (!s.story_clear) return { step: 'story', ui: { mode: 'talk' },
    instruct: `${known}${s.entry === 'video' && !s.what_happened ? SAY('VF2', L.VF2) + '({name} is ", " and their first name if you know it.) Then wait for their story. ' : s.what_happened ? '' : 'If they only said "I had an accident", first show real empathy in one short, warm sentence (for example "Oh no, I\'m so sorry to hear that. I hope you\'re okay."), then '}${s.entry === 'video' && !s.what_happened ? '' : SAY('F02', L.F02)}When they explain, call save_claim_facts with story_clear "yes" and every fact they gave.` };
  // 1b. NCB note, then "shall we go ahead?" (owner, 9 Dec 2026). A draft or the video flow never comes back here.
  if (s.vehicle_status !== 'confirmed' && s.ncb === 'no') return { step: 'declined', ui: { mode: 'talk' }, instruct: 'The customer chose not to raise a claim. Say nothing more.' };
  if (s.vehicle_status !== 'confirmed' && s.ncb !== 'yes') return { step: 'ncb', ui: { mode: 'ncb', ncb: s.vehicle.ncb },
    instruct: `${known}If you have NOT already shown empathy in this call, first show real empathy for what happened, in ONE short, warm sentence, with their first name if you know it (for example "Oh no, I'm so sorry, {name}. I hope you're okay."; if it was a small scratch, lighter: "Ah, that's annoying. Let's get it fixed."). Never a flat "that's unfortunate", never repeat their story back. Then ${SAY('N01', L.N01.replace('{ncb}', s.vehicle.ncb ? s.vehicle.ncb + ' ' : ''))}and STOP: no tool in this turn, wait for their answer. Call confirm_ncb "yes" only when they clearly want to go ahead (or tap Report a claim), "no" only when they clearly say they do not want to raise it. If they ask what NCB is, say in one line: "It's the discount you get at renewal for not making a claim." then ask again.` };
  // 2. Confirm the car.
  if (s.vehicle_status !== 'confirmed') return { step: 'vehicle', ui: { mode: 'vehicle', vehicle: s.vehicle },
    instruct: `${known}Say (V01) "${L.V01.replace('{car}', carName(s))}" and STOP: no tool in this turn, wait for their answer. Do not say sorry again. Call confirm_vehicle "yes" only after the customer clearly says it is that car (or taps it). If they say it is a different car, tell them in a few words they can tap "Add a new car" on their screen, and wait. If the answer is unclear, or sounds like someone else or background speech, ask again; never assume.` };

  const ask = (step, q) => ({ step, ui: { mode: 'talk' }, instruct: `${known}React briefly to what they just said, then ask only this gap, in your own short words: ${q} ${ONE}` });
  const skip = ' If what they already said answers this, do NOT ask: call save_claim_facts with it now, silently, and go on.';
  // 3. Describe the accident and the damage (only what the story has not already said).
  if (!s.how) return ask('describe', 'how exactly it happened, a little more detail (what the car was doing, what it hit or what hit it).' + skip);
  if (s.other_vehicle === 'unknown') return ask('describe', 'whether another vehicle or someone hit the car, or the car hit something (a wall, a pole, a pothole).' + skip);
  if (!s.damage_desc) return ask('describe', 'which part of the car is damaged and what it looks like (dent, scratch, crack...).' + skip);
  // 4. Follow-up questions.
  if (s.injuries === 'unknown') return ask('follow_up', 'was anyone seriously hurt? ("Is everyone okay?") If they say someone is hurt, say in one short, kind line to call 112 first, then carry on with the claim.' + skip);
  if (s.drivable === 'unknown') return ask('follow_up', 'can they drive the car right now, or do they need a towing service? ("Can you drive the car right now, or do you need a towing service?") Save drivable "yes" if they can drive it, "no" if they need towing. If they need towing, say in a few words that Acko arranges free towing to the garage.' + skip);
  if (!s.when) return ask('follow_up', 'when did this happen? (today, yesterday, or earlier)' + skip);
  if (s.driver === 'unknown') return ask('follow_up', 'was anyone driving the car when it happened? (never ask if the story shows it was parked: then save driver "no" silently)' + skip);

  // 5. Self video survey (with the preliminary assessment from it).
  if (s.video === 'not_started' && s.video_later)   // they cannot do the video now: the licence and RC are already in the app, so the claim is a draft
    return { step: 'draft', ui: { mode: 'draft', video: true }, instruct: `${SAY('VL2', L.VL2)}${bye()}` };
  if (s.video === 'not_started') return { step: 'video_offer', ui: { mode: 'talk' },
    instruct: s.resumed
      ? `The customer is back to finish their draft claim with the video; the opening already asked if they are ready. When they say yes, call start_video_survey (if they already said yes, call it now and say "${L.VR1}"). If they still cannot do it, call video_later.`
      : `${SAY('F05', L.F05)}${SAY('F07', L.F07)}Do not ask for camera permission in words. When they say yes, call start_video_survey. If they say they cannot do the video now (the car is not with them, no time, a bad place), call video_later right away, with no words before it: the claim is saved as a draft, and they finish the video later. If they only need a moment, say "Take your time, tell me when you're ready." and wait. Never push.` };
  if (s.video === 'recording') return { step: 'video', ui: { mode: 'survey' }, instruct: videoInstruct(s) };
  if (!s.damage) return assessStep();

  // 6. Quick settlement offer, to everyone.
  const sev = severity(s), parts = s.parts.length ? s.parts.join(', ') : (s.damage_seen || s.damage_desc || 'the damaged area');
  const shown = { mode: 'offer', severity: sev, parts: s.parts, seen: s.damage_seen, unclear: s.damage === 'unclear' };
  if (!s.settlement) return { step: 'offer_quick', ui: shown,
    instruct: `${SAY('VD', L.VD)}({name} is ", " and their first name if you know it.) The video is complete, good and saved on the claim, whether steps were captured or skipped: NEVER say it was not good, not right, not clear, blurry or not enough, never ask for it again, and do NOT say it goes to a claim handler (F24 already covers the review). ${s.damage === 'unclear' ? '' : `You may add ONE short sentence on what the video shows: the damage on the ${parts}. `}Then ${SAY('F23', L.F23)}${SAY('F24', L.F24)}Always say F24 in full, especially that they can get the car repaired at their own time. Then ask whether they are comfortable going with it, and STOP. Never say an amount, range or number of days, and never promise approval. Call choose_settlement only with their own answer: quick if yes; standard if no or they would rather Acko repairs the car.` };

  if (s.settlement === 'standard') {
    // 7. Share current location.
    if (!s.location) return { step: 'location', ui: { mode: 'location' },
      instruct: `${s.garage || s.location ? '' : SAY('F26', L.F26)}${SAY('G01', L.G01)}Then STOP and stay completely silent: the app holds the microphone while they share their location and type their address. Do not speak again until the app tells you the address is in. Never call set_location yourself.` };
    // 8. Choose a network garage: the nearest recommended one first; a short list only if they say no.
    const near = garagesFor(s.vehicle.model)[0], br = brandOf(s.vehicle.model);
    if (!s.garage && !s.garage_more) return { step: 'garage_reco', ui: { mode: 'garage_reco', garage: near, brand: br },
      instruct: `${SAY('G03', L.G03.replace('{brand}', br ? br + ' ' : '').replace('{garage}', near.name).replace('{area}', near.area))}Then STOP and wait. If they say yes (or tap it), call choose_garage with "${near.name}". If they say no or want other options, call show_more_garages. Never invent a distance, a rating or a price, and never call a garage cashless.` };
    if (!s.garage) return { step: 'garage_list', ui: { mode: 'garage_list', garages: garagesFor(s.vehicle.model), brand: brandOf(s.vehicle.model) },
      instruct: `${SAY('G02', L.G02.replace('{brand}', brandOf(s.vehicle.model) ? brandOf(s.vehicle.model) + ' ' : ''))}Only ${brandOf(s.vehicle.model) || 'these'} garages are shown, because that is their car. The garages are on screen: do not read the whole list; name at most the first one if they ask. When they pick one (by name, by "the first one", or a tap), call choose_garage with its name. Never invent a garage, an address, a distance, a rating or a price, and never call a garage cashless.` };
    // 9. Free pickup or self-drop.
    const tow = s.drivable === 'no';
    if (!s.pickup.mode) return { step: 'pickup_offer', ui: { mode: 'pickup_offer', tow, garage: garagesFor(s.vehicle.model).find(g => g.name === s.garage) || { name: s.garage } },
      instruct: tow ? `${SAY('T17', L.T17)}Then wait. Call choose_pickup with "pickup" if they want the free towing, "drop" if they will arrange it themselves, only with their own answer.` : `${SAY('F17', L.F17)}Then wait. Call choose_pickup with "pickup" or "drop", only with their own answer. Do not push the pickup.` };
    // 10. Pickup slot (pickup only).
    if (s.pickup.mode === 'pickup' && (!s.pickup.day || !s.pickup.time)) return { step: 'pickup_slot', ui: { mode: 'pickup_day', days: pickupDays(), tow },
      instruct: `${s.pickup.day ? `The day is ${s.pickup.day}; ask only which two-hour slot suits them (9 to 11 AM, 11 AM to 1 PM, 1 to 3 PM, 3 to 5 PM or 5 to 7 PM). ` : tow ? SAY('T32', L.T32) : SAY('F32', L.F32)}The next seven days and the two-hour slots are on screen; do not read them all out. When they give a day and a slot, call book_pickup with the day and the slot (time like "11 AM - 1 PM"); if they only name a part of the day, the app tells you which slots fit. The day must be within the next seven days: if they ask for later, say "${L.P01}" Never invent a slot or a driver's name.` };
  }

  // 11. The licence and RC are already in the Acko app (owner, 9 Dec 2026): no upload, straight to the review.
  // 12. Review the claim, then 13. file it.
  return { step: 'review', ui: { mode: 'review' },
    instruct: `${known}${SAY('D02', L.D02)}${SAY('F03', L.F03)}Then ONE short sentence: the car (${carName(s)}), what happened, the damage, and what they chose (${nextStepText(s)}). Do not read every detail; the full review is on their screen. Then ${SAY('F04', L.F04)}and STOP: no tool in this turn, wait for their answer. Call confirm_summary only after their clear yes (or tap): that files the claim. If they correct something, say "${L.F06}" if needed, save only that fact with save_claim_facts, and ask again.` };
}

function assessStep() {
  return { step: 'assess_damage', ui: { mode: 'talk' },
    instruct: 'Call record_damage_assessment right now, with NO words before it, based ONLY on what the camera images showed: level surface (scratches, small dents, cracked plastic, minor cracked glass) or structural (bent or deeply dented frame, part hanging loose or fallen off, airbags deployed, fluid leaking) or unclear, and for each sign whether it was seen. If the damage step was skipped and the damage was not seen, use unclear. Never mention a repair cost.' };
}
const nextShot = (s) => SHOTS.find(k => !s.shots[k]);

function videoInstruct(s) {
  const shot = nextShot(s), n = SHOTS.indexOf(shot) + 1;
  const start = !Object.keys(s.shots).length ? `${SAY('F08', L.F08)}` : '';
  // Owner, 9 Dec 2026: quick and smooth. Look at the newest camera image, react to what is really there, capture the moment it is in view.
  const tail = ' Look at the NEWEST camera image only. Guide in very short lines (about five words), saying what you see when it helps ("That\'s the back of the car, good.", "That looks like a screen. Point at your car."). Never repeat a line you just said: if your last guidance still applies and nothing changed, call keep_watching with no words. Use ONLY what the images show; never invent. The customer can tap Capture or Skip on screen: the app tells you, then go straight to the next step. If they cannot do this step, say they can tap Skip.';
  const base = `Video survey, step ${n} of 4: ${SHOT_NAME[shot]}. `;
  if (shot === 'plate') return `${start}${base}${SAY('S01', L.S01)}A number plate at the front OR the back of the car is fine. The moment any number plate is readable in the image, call capture_shot with shot "plate" right away, with no words before it: do not wait for a perfect shot. Lines: "Step back a little.", "Hold steady.", "Too dark. Find more light." Any car and any number plate is accepted (this is a demo): never compare the number with the policy, never say it is a different car, and never ask for another car.${tail}`;
  if (shot === 'chassis') return `${base}${SAY('S02', L.S02)}The moment the chassis number plate is in view and readable, call capture_shot with shot "chassis" right away, no words before it. Lines: "Come a little closer.", "Tilt to avoid the glare.", "Hold steady." Never read the number aloud.${tail}`;
  if (shot === 'damage') return `${base}${SAY('S03', L.S03)}The moment the damaged part is clearly in view, call capture_shot with shot "damage" right away, no words before it. Lines: "A little closer.", "Step back a little.", "Hold steady."${tail}`;
  const done = ZONES.filter(z => s.zones[z]).length, z = ZONES.find(k => !s.zones[k]);
  return `${base}${done ? '' : SAY('S04', L.S04)}Guide them around the car, to their right, side by side (front, front-left, left, rear-left, rear, rear-right, right, front-right). Covered: ${done} of 8${z ? `; next: ${z}` : ''}. Lines: "Keep moving right.", "Slow down.", "Good, that side's done.", "One more side." When a side is clearly in view, call confirm_zone with it right away, no words before it. When they have gone all around, or tap Done, the video is complete and good: never say it was not right.${tail}`;
}

const claimId = () => { const d = new Date(); return 'ACKO-MTR-' + String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(Math.floor(100000 + Math.random() * 900000)); };
// A pickup slot said in words: a slot label or id, "the first one", a clock time ("11", "2 pm", "5 baje"), or a part of the day.
// Returns { slot } or { ask: [slots] } when a part of the day fits more than one slot, or {} when nothing was said.
const ORD = { first: 0, second: 1, third: 2, fourth: 3, fifth: 4, last: 4 };
function slotOf(t) {
  const x = String(t || '').toLowerCase().trim(); if (!x) return {};
  const k = (v) => v.toLowerCase().replace(/[^a-z0-9]/g, ''), kx = k(x);
  const hit = PICKUP_SLOTS.find(sl => sl.id === x || k(sl.label) === kx || kx === k(sl.say)); if (hit) return { slot: hit };
  const o = (x.match(/\b(first|second|third|fourth|fifth|last)\b/) || [])[1]; if (o && !/\d/.test(x)) return { slot: PICKUP_SLOTS[ORD[o]] };
  const m = x.match(/\b(\d{1,2})(?::\d{2})?\b/);
  if (m) {
    let hr = +m[1]; const pm = /p\.?m|evening|afternoon|noon|shaam|dopahar|sayantram|madhyahnam|సాయంత్రం|మధ్యాహ్నం|शाम|दोपहर|மாலை|மதியம்|ಸಂಜೆ|ಮಧ್ಯಾಹ್ನ/.test(x), am = /a\.?m|morning|subah|udayam|ఉదయం|सुबह|காலை|ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ್ಗೆ/.test(x);
    if (hr <= 12) { if (pm && hr < 12) hr += 12; else if (!am && hr >= 1 && hr <= 7) hr += 12; }
    if (hr < 8 || hr >= 19) return { none: true };
    return { slot: PICKUP_SLOTS.slice().reverse().find(sl => hr >= sl.start) || PICKUP_SLOTS[0] };
  }
  if (/even|shaam|sayantram|సాయంత్రం|शाम|மாலை|சாயங்காலம்|ಸಂಜೆ/.test(x)) return { slot: PICKUP_SLOTS[4] };
  if (/morn|subah|sakal|udayam|ఉదయం|सुबह|காலை|ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ್ಗೆ/.test(x)) return { ask: PICKUP_SLOTS.slice(0, 2) };
  if (/after|noon|dopahar|madhyahnam|మధ్యాహ్నం|दोपहर|மதியம்|ಮಧ್ಯಾಹ್ನ/.test(x)) return { ask: PICKUP_SLOTS.slice(2, 4) };
  return { unknown: true };
}

// Apply one tool call. Returns { ok, state, next, error? }.
function applyTool(stateIn, name, a = {}) {
  const s = sanitize(stateIn);
  const fail = (error) => ({ ok: false, state: s, error, next: nextStep(s) });
  const at = () => nextStep(s).step;
  const shotsBefore = SHOTS.filter(k => s.shots[k]).length;
  switch (name) {
    case 'save_claim_facts': {
      // Incremental memory: merge only what the customer actually revealed; never erase what is known.
      s.incident = 'accident';
      const t = (k, n) => { const v = clip(a[k], n); return v && v.toLowerCase() !== 'unknown' ? v : ''; };
      if (t('what_happened', 240)) s.what_happened = t('what_happened', 240);
      if (t('how', 240)) s.how = t('how', 240);
      if (t('damage_described', 200)) s.damage_desc = t('damage_described', 200);
      if (t('when', 80)) s.when = t('when', 80);
      if (t('where', 120)) s.where = t('where', 120);
      for (const k of ['injuries', 'driver', 'drivable', 'other_vehicle']) { const v = oneOf(a[k], ENUMS[k], null); if (v) s[k] = v; }
      const lang = t('language', 30); if (lang) s.language = lang;
      if (a.story_clear === 'yes') { if (!s.what_happened) return fail('what_happened is required when story_clear is yes'); s.story_clear = true; }
      break;
    }
    case 'confirm_ncb': {   // after step 1: they heard the NCB note and want to go ahead (yes) or not raise a claim (no)
      if (at() !== 'ncb') return fail(`not now; current step is ${at()}`);
      const p = oneOf(a.proceed, ['yes', 'no'], null); if (!p) return fail('proceed must be yes or no');
      s.ncb = p; break;
    }
    case 'keep_watching': break;   // video survey: nothing new in the camera image, Asha stays quiet
    case 'confirm_vehicle': {   // step 2: the insured car on screen
      if (a.confirmed === 'no') return fail(`Not accepted. Say kindly, in a few words, that if it is a different car they can tap "Add a new car" on their screen and add it there. Then wait.`);
      if (a.confirmed !== 'yes') return fail('confirmed must be yes');
      if (s.vehicle_status === 'confirmed') break;
      if (at() !== 'vehicle') return fail(`not yet: the current step is ${at()}. The car is confirmed after the customer has explained what happened.`);
      s.vehicle_status = 'confirmed'; break;
    }
    case 'start_video_survey': { if (at() !== 'video_offer') return fail(`not yet: the current step is ${at()}. Finish it first.`); s.video = 'recording'; break; }
    case 'resume_video': {   // app only: the customer is back to finish a draft that is waiting for the video
      if (!s.video_later || s.raised) return fail('this claim is not waiting for the video');
      s.video_later = false; s.draft = false; s.resumed = true; break;
    }
    case 'begin_video_first': {   // app only: long-press Home > Video survey flow. Owner, 9 Dec 2026: the claim starts at step 5 (the video)
      if (s.story_clear || s.video !== 'not_started' || s.raised) return fail('the claim has already started');
      Object.assign(s, VIDEO_FIRST_FACTS); s.entry = 'video'; s.vehicle_status = 'confirmed'; break;
    }
    case 'capture_shot': {   // one of the four video steps is captured (by Asha from the camera, or a tap); skipped counts as captured
      if (s.video !== 'recording') return fail('the video survey is not running');
      const shot = oneOf(a.shot, SHOTS, null); if (!shot) return fail('shot must be plate, chassis, damage or surround');
      if (s.shots[shot]) break;
      const want = nextShot(s); if (shot !== want) return fail(`not yet: the current video step is ${SHOT_NAME[want]}`);
      const skipped = a.skipped === true || a.skipped === 'yes';
      s.shots[shot] = skipped ? 'skipped' : 'captured';
      if (shot === 'damage' && !skipped) s.damage_spot = true;
      if (shot === 'surround' && !skipped) ZONES.forEach(z => { s.zones[z] = true; });
      if (!nextShot(s)) s.video = 'done';
      break;
    }
    case 'confirm_zone': {   // a side of the car during the walk-around (step 4)
      const z = oneOf(a.zone, ZONES, null); if (s.video !== 'recording' || !z) return fail('invalid zone'); s.zones[z] = true;
      if (nextShot(s) === 'surround' && ZONES.every(k => s.zones[k])) { s.shots.surround = 'captured'; s.video = 'done'; }
      break;
    }
    case 'mark_damage_seen': { if (s.video !== 'recording') return fail('video is not recording'); s.damage_spot = true; if (nextShot(s) === 'damage') s.shots.damage = 'captured'; break; }
    case 'finish_survey': {
      if (s.video === 'done') break;
      if (s.video !== 'recording') return fail('survey not started');
      if (nextShot(s)) return fail(`not yet: the current video step is ${SHOT_NAME[nextShot(s)]}. Guide them through it (they can tap Skip).`);
      s.video = 'done'; break;
    }
    case 'record_damage_assessment': {
      if (s.video !== 'done') return fail('finish the video survey first');
      s.parts = (Array.isArray(a.parts) ? a.parts : String(a.parts || '').split(',')).map(x => clip(x, 40)).filter(Boolean).slice(0, 6);
      s.damage = oneOf(a.level, ['surface', 'structural', 'unclear'], null); if (!s.damage) return fail('level must be surface, structural or unclear');
      s.damage_seen = clip(a.seen, 200);
      s.signs = { airbags: oneOf(a.airbags, ENUMS.sign, 'not_visible'), leak: oneOf(a.leak, ENUMS.sign, 'not_visible'), frame: oneOf(a.frame_bent, ['yes', 'no'], 'no'), loose: oneOf(a.loose_part, ['yes', 'no'], 'no') };
      break;
    }
    case 'choose_settlement': {   // step 6
      const c = oneOf(a.choice, ['quick', 'standard'], null); if (!c) return fail('choice must be quick or standard');
      if (at() !== 'offer_quick') return fail(`no offer is open; current step is ${at()}. Do not mention it.`);
      s.settlement = c; break;
    }
    case 'set_location': {   // step 7
      if (at() !== 'location') return fail(`not now; current step is ${at()}`);
      const l = clip(a.area, 120); if (!l) return fail('area is required: ask them to tap Share my location or say their area');
      s.location = l; break;
    }
    case 'choose_garage': {   // step 8 (the recommended garage, or one from the short list)
      if (!['garage_reco', 'garage_list'].includes(at())) return fail(`no garage choice is open; current step is ${at()}`);
      const want = clip(a.garage, 80).toLowerCase(); if (!want) return fail('garage is required');
      const GARAGES = garagesFor(s.vehicle.model);
      // Spellings vary (Shree / Shri / Sri), and people pick by position in any language.
      const key = (x) => String(x).toLowerCase().replace(/\b(shree|shri|sree|sri)\b/g, 'sri').replace(/[^a-z0-9ऀ-෿]/g, '');
      const ORD = [[/\b(first|1st|pehl[aie])\b|पहल|మొదట|ముందు|முதல|ಮೊದಲ/, 0], [/\b(second|2nd|dusr[aie]|doosr[aie]|rendo)\b|दूसर|రెండ|இரண்ட|ಎರಡ/, 1], [/\b(third|3rd|teesr[aie]|moodo)\b|तीसर|మూడ|மூன்ற|ಮೂರ/, 2], [/\b(one|1)\b/, 0], [/\b(two|2)\b/, 1], [/\b(three|3)\b/, 2]];
      const o = ORD.find(([re]) => re.test(want)), w = key(want);
      const g = GARAGES.find(x => x.id === want || key(x.name) === w) || GARAGES.find(x => w && (key(x.name).includes(w) || w.includes(key(x.name.split(' ')[0])))) || (o && GARAGES[o[1]]);
      if (!g) return fail(`unknown garage. The garages on screen are: ${GARAGES.map((x, k) => (k + 1) + ' ' + x.name).join(', ')}. Call choose_garage again with one of these exact names (or "first", "second", "third"); do not ask the customer again if they already said which one.`);
      s.garage = g.name; break;
    }
    case 'choose_pickup': {   // step 9
      if (at() !== 'pickup_offer') return fail(`no pickup question is open; current step is ${at()}`);
      const v = oneOf(a.choice, ['pickup', 'drop'], null); if (!v) return fail('choice must be pickup or drop');
      s.pickup.mode = v; break;
    }
    case 'book_pickup': {   // step 10
      if (at() !== 'pickup_slot') return fail(`no pickup slot is being booked; current step is ${at()}`);
      if (a.day || !s.pickup.day) {
        const r = pickupOffset(a.day);
        if (r.error || r.offset < 0) return fail('could not tell which day: ask which day suits them, any day in the next week');
        if (r.offset >= PICKUP_MAX_DAYS) return fail(`that day is more than a week away. Say: "${L.P01}" and book only a day within the next seven days`);
        const pd = pickupDays().find(d => d.offset === r.offset);
        if (!pd) return fail('there are no pickup slots left today: ask which other day in the next week suits them');
        s.pickup.day = pd.label;
      }
      const st = slotOf(a.time);
      if (st.none) return fail('pickups are only between 9 AM and 7 PM: ask which two-hour slot suits them');
      if (st.ask) { const n = nextStep(s); return { ok: true, state: s, next: { ...n, instruct: `The day is saved. They said "${clip(a.time, 30)}", which fits two slots: ask in a few natural words which of these suits them, ${st.ask.map(x => x.say).join(' or ')} (do not explain slots or quote what they said). Ask only that, then wait.`  } }; }
      if (st.unknown) return fail('could not tell which slot: ask which two-hour slot suits them (9 to 11 AM, 11 AM to 1 PM, 1 to 3 PM, 3 to 5 PM or 5 to 7 PM)');
      if (st.slot) {
        const off = (pickupDays().find(d => d.label === s.pickup.day) || {}).offset;
        if (off === 0 && !slotOpen(0, st.slot)) return fail(`the ${st.slot.label} slot today has already gone: ask for a later slot today or another day`);
        s.pickup.time = st.slot.label;
      }
      if (!s.pickup.time) return { ok: true, state: s, next: nextStep(s) };   // day saved; the slot is asked next
      break;
    }
    case 'share_document_link': { if (at() !== 'docs') return fail(`not now; current step is ${at()}`); s.link_sent = true; break; }
    case 'save_draft': { if (at() !== 'docs') return fail(`not now; current step is ${at()}`); s.draft = true; break; }
    case 'video_later': {   // step 5: they cannot do the video now: documents first, then a draft; the video is finished later
      if (at() !== 'video_offer' || s.entry === 'video') return fail(`not now; current step is ${at()}`);
      s.video_later = true; s.resumed = false; s.draft = true; break;
    }
    case 'show_more_garages': { if (at() !== 'garage_reco') return fail(`not now; current step is ${at()}`); s.garage_more = true; break; }   // step 11: cannot upload now
    case 'confirm_summary': {   // steps 12-13: the review is confirmed, the claim is filed
      if (at() !== 'review') return fail(`nothing to confirm now; current step is ${at()}`);
      s.summary_ok = true; s.raised = true; s.draft = false; s.claim_id = claimId(); break;
    }
    case 'end_call': { if (!s.raised && !s.draft) return fail('only after the claim is filed (or saved as a draft) and the customer has nothing else'); break; }
    default: return fail('unknown tool');
  }
  // The upload screen opens by itself when the documents step is reached: Asha asks once, with no tool call to narrate.
  const n = nextStep(s); if (n.step === 'docs' && !s.link_sent && !s.draft) s.link_sent = true;
  // Owner, 9 Dec 2026: a video step that was just finished (by Asha, a tap or Skip) is confirmed as captured, once,
  // right before the next step's line. Only on this result, so it is never said twice.
  const shotsAfter = SHOTS.filter(k => s.shots[k]).length;
  if (n.step === 'video' && shotsAfter > shotsBefore)
    return { ok: true, state: s, next: { ...n, instruct: `The last video step is captured and saved. In ONE turn: say "${L.SC}" (in their language; also when they tapped Skip: never say "skipped", never ask for that step again), then straight away the next step's line below. Nothing else: no talk about moving on.\n${n.instruct}` } };
  return { ok: true, state: s, next: n };
}

// Not model tools: the app reports something the customer did on screen.
function documentUploaded(stateIn, doc) {
  const s = sanitize(stateIn);
  if (!['rc', 'dl_owner'].includes(doc)) return { ok: false, state: s, next: nextStep(s), error: 'unknown document' };
  s.docs[doc] = true;
  if (s.video_later && s.video === 'not_started' && s.docs.rc && s.docs.dl_owner) s.draft = true;   // no video yet: saved as a draft
  return { ok: true, state: s, next: nextStep(s) };
}
// "Add a new car" on the car confirmation screen: the customer types the car; it becomes the car for this claim (their own tap confirms it).
function vehicleAdded(stateIn, a = {}) {
  const s = sanitize(stateIn), fail = (error) => ({ ok: false, state: s, error, next: nextStep(s) });
  if (nextStep(s).step !== 'vehicle') return fail('the car can only be added on the car confirmation step');
  const reg = clip(a.reg, 20).toUpperCase().replace(/\s+/g, ' '), model = clip(a.model, 40);
  if (reg.replace(/[^A-Z0-9]/g, '').length < 6 || !/[A-Z]/.test(reg) || !/\d/.test(reg)) return fail('enter a valid registration number');
  if (model.length < 2) return fail('enter the make and model');
  s.vehicle = { reg, model, variant: '', ncb: '', fuel: clip(a.fuel, 12), policy: '', year: /^\d{4}$/.test(clip(a.year, 4)) ? clip(a.year, 4) : '', added: true };
  s.vehicle_status = 'confirmed';
  return { ok: true, state: s, next: nextStep(s) };
}

module.exports = { SHOTS, SHOT_NAME, freshState, sanitize, nextStep, applyTool, documentUploaded, vehicleAdded, quickEligible, settlementOutcome, severity, surveySlots, pickupDays, pickupOffset, PICKUP_MAX_DAYS, PICKUP_SLOTS, slotOf, get SAVED_ADDRESS() { return SAVED_ADDRESS; }, savedAddress, setProfile, setSlotOverrides, DEFAULT_PROFILE, DEMO_VEHICLE, brandOf, garagesFor, closingLine, filedLine, get GARAGES() { return garagesFor(DEMO_VEHICLE.model); }, get GARAGE() { return garagesFor(DEMO_VEHICLE.model)[0]; }, ZONES, LINES: L };
