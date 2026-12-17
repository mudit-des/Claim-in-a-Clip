// Deterministic checks of the owner's 13-step claim journey. Run: node backend/test-flow.js
//  1 what happened > 2 confirm car > 3 describe accident and damage > 4 follow-ups > 5 video > 6 quick settlement offer
//  > (declined) 7 location > 8 network garage > 9 pickup or self-drop > 10 pickup slot > 11 RC and DL (already in the app) > 12 review > 13 file.
//  After 1: the NCB note and "shall we go ahead?" (owner, 9 Dec 2026).
const F = require('./flow');
const assert = require('node:assert/strict');
let s, fails = 0;
const run = (name, calls, check) => {
  s = F.freshState(); const trail = [];
  try {
    for (const [tool, args, expectStep, expectOk = true] of calls) {
      const r = tool === 'UPLOAD' ? F.documentUploaded(s, args) : F.applyTool(s, tool, args);
      s = r.state; trail.push(r.next.step);
      assert.equal(r.ok, expectOk, `${tool} ok=${r.ok} err=${r.error}`);
      if (expectStep) assert.equal(r.next.step, expectStep, `${tool} -> ${r.next.step}, wanted ${expectStep}`);
    }
    if (check) check(s);
    console.log('PASS', name, '\n     ', trail.join(' > '));
  } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message); }
};
const STEPS13 = ['story', 'ncb', 'declined', 'vehicle', 'describe', 'follow_up', 'video_offer', 'video', 'assess_damage', 'offer_quick', 'location', 'garage_reco', 'garage_list', 'pickup_offer', 'pickup_slot', 'docs', 'draft', 'review', 'filed'];

const story = (o = {}) => ['save_claim_facts', { incident_type: 'accident', what_happened: 'Reversing out of parking, hit a pillar', story_clear: 'yes', ...o }, 'ncb'];
const ncbYes = ['confirm_ncb', { proceed: 'yes' }, 'vehicle'];
const car = ['confirm_vehicle', { confirmed: 'yes' }];
const details = (o = {}) => ['save_claim_facts', { incident_type: 'accident', how: 'reversing out of the parking spot', other_vehicle: 'no', damage_described: 'rear bumper cracked', injuries: 'no', when: 'today', driver: 'yes', drivable: 'yes', ...o }, 'video_offer'];
const zones = [['capture_shot', { shot: 'plate' }, 'video'], ['capture_shot', { shot: 'chassis' }, 'video'], ['capture_shot', { shot: 'damage' }, 'video'], ['capture_shot', { shot: 'surround' }, 'assess_damage']];
const assess = (level = 'surface') => ['record_damage_assessment', { level, parts: ['rear bumper'], seen: 'crack', airbags: 'not_visible', leak: 'not_visible', frame_bent: 'no', loose_part: 'no' }, 'offer_quick'];
const toOffer = (o, level) => [story(), ncbYes, [...car, 'describe'], details(o), ['start_video_survey', {}, 'video'], ...zones, assess(level)];
const docs = [['save_draft', {}, 'review', false], ['confirm_summary', {}, 'filed']];   // the licence and RC are already in the app: straight to the review
const garage = [['choose_settlement', { choice: 'standard' }, 'location'], ['set_location', { area: 'Andheri East' }, 'garage_reco'], ['show_more_garages', {}, 'garage_list'], ['choose_garage', { garage: 'Shree Sai' }, 'pickup_offer']];

run('A quick settlement accepted: 1-6 then 11-13', [...toOffer(), ['choose_settlement', { choice: 'quick' }, 'review'], ...docs, ['end_call', {}, 'filed']], s => {
  assert.equal(s.settlement, 'quick'); assert.ok(s.raised && s.claim_id); assert.equal(s.location, ''); assert.equal(s.garage, null);
  const n = F.nextStep(s); for (const id of ['F28', 'anything else', 'say nothing at all']) assert.ok(n.instruct.includes(id), id);
  assert.equal(n.bye, F.LINES.C01); assert.ok(!n.instruct.includes(n.bye), 'the app says the goodbye, not the model'); assert.ok(!/closing/i.test(n.instruct));
  assert.ok(!n.instruct.includes('F25'), 'no "set that up" after filing');
});
run('B declined: location, garage, free pickup, pickup slot, docs, review, file', [...toOffer(), ...garage, ['choose_pickup', { choice: 'pickup' }, 'pickup_slot'],
  ['book_pickup', { day: 'in 3 weeks' }, 'pickup_slot', false], ['book_pickup', { day: 'tomorrow' }, 'pickup_slot'], ['book_pickup', { time: 'evening' }, 'review'], ...docs], s => {
  assert.equal(s.garage, 'Shree Sai Maruti Suzuki Service'); assert.equal(s.pickup.mode, 'pickup'); assert.ok(/^Tomorrow/.test(s.pickup.day)); assert.equal(s.pickup.time, '5 - 7 PM');
  const n = F.nextStep(s); assert.ok(n.bye === F.LINES.C01 && n.instruct.includes('F28P') && /claim handler will review it while we send someone from Acko to pick up your car tomorrow between 5 and 7 PM\. Once the repair estimate is shared, just approve it/.test(n.instruct) && /please be assured/.test(n.instruct), n.instruct);
  assert.ok(!/\(F28\)/.test(n.instruct), 'pickup flow uses F28P, not the short F28');
});
run('C declined, self-drop: no pickup slot', [...toOffer(), ...garage, ['choose_pickup', { choice: 'drop' }, 'review'], ...docs], s => { assert.equal(s.pickup.mode, 'drop'); const n = F.nextStep(s); assert.equal(n.bye, F.LINES.C01); });
run('D licence and RC are never asked for: the review says they are already in the app', [...toOffer(), ['choose_settlement', { choice: 'quick' }, 'review'], ['share_document_link', {}, 'review', false]], s => {
  const n = F.nextStep(s); assert.ok(n.instruct.includes('D02') && /already in your Acko app/.test(n.instruct)); assert.ok(s.docs.rc && s.docs.dl_owner);
  assert.ok(!require('./prompts').TOOLS.some(t => ['share_document_link', 'save_draft'].includes(t.name)));
});
run('E quick settlement is offered to everyone, even major damage', toOffer({ drivable: 'no' }, 'structural'), s => { assert.equal(F.nextStep(s).step, 'offer_quick'); assert.ok(F.nextStep(s).instruct.includes('F23')); assert.ok(!/qualif/i.test(F.LINES.F23)); });
run('F everything in the story: nothing asked after the car', [['save_claim_facts', { incident_type: 'accident', what_happened: 'Reversed into a pillar', how: 'reversing out of parking', other_vehicle: 'no', damage_described: 'rear bumper cracked', injuries: 'no', when: 'today', driver: 'yes', drivable: 'yes', story_clear: 'yes' }, 'ncb'], ncbYes, [...car, 'video_offer']]);
run('G order: car, then how, other vehicle, damage, then injuries, when, driver, drivable', [story(), ncbYes, [...car, 'describe'],
  ['save_claim_facts', { incident_type: 'accident', how: 'reversing' }, 'describe'], ['save_claim_facts', { incident_type: 'accident', other_vehicle: 'no' }, 'describe'], ['save_claim_facts', { incident_type: 'accident', damage_described: 'dent' }, 'follow_up'],
  ['save_claim_facts', { incident_type: 'accident', injuries: 'no' }, 'follow_up'], ['save_claim_facts', { incident_type: 'accident', when: 'today' }, 'follow_up'], ['save_claim_facts', { incident_type: 'accident', driver: 'yes' }, 'follow_up'], ['save_claim_facts', { incident_type: 'accident', drivable: 'yes' }, 'video_offer']]);
run('H someone hurt: no separate branch, the journey goes on (112 is said in one line)', [story(), ncbYes, [...car, 'describe'], ['save_claim_facts', { incident_type: 'accident', how: 'x', other_vehicle: 'yes', damage_described: 'dent' }, 'follow_up']], s => {
  assert.ok(/112/.test(F.nextStep(s).instruct)); const r = F.applyTool(s, 'save_claim_facts', { incident_type: 'accident', injuries: 'yes' }); assert.equal(r.next.step, 'follow_up'); assert.ok(/towing/.test(r.next.instruct));
});
run('I a different car is refused: the car on the policy must be confirmed', [story(), ncbYes, ['confirm_vehicle', { confirmed: 'no' }, 'vehicle', false], [...car, 'describe']], s => assert.equal(s.vehicle_status, 'confirmed'));
run('J nothing can skip ahead', [['start_video_survey', {}, 'story', false], ['confirm_ncb', { proceed: 'yes' }, 'story', false], story(), [...car, 'ncb', false], ['choose_settlement', { choice: 'quick' }, 'ncb', false], ['set_location', { area: 'x' }, 'ncb', false], ['choose_garage', { garage: 'first' }, 'ncb', false],
  ['save_draft', {}, 'ncb', false], ['confirm_summary', {}, 'ncb', false], ['end_call', {}, 'ncb', false], ncbYes, [...car, 'describe']]);
run('J2 after quick settlement: no location or garage', [...toOffer(), ['choose_settlement', { choice: 'quick' }, 'review'], ['set_location', { area: 'x' }, 'review', false], ['choose_garage', { garage: 'first' }, 'review', false], ['choose_pickup', { choice: 'pickup' }, 'review', false]]);
run('K removed branches are gone', [story(), ...['request_person', 'continue_claim', 'video_later', 'skip_video', 'save_safety_checks', 'agree_physical_survey', 'set_survey_location', 'choose_survey_slot', 'book_garage', 'raise_claim'].map(t => [t, {}, 'ncb', false])], s => {
  const r = F.applyTool(s, 'save_claim_facts', { incident_type: 'out_of_scope', out_of_scope_reason: 'theft' }); assert.equal(r.next.step, 'ncb'); assert.equal(r.state.incident, 'accident');
});
run('L correction at the final review asks again, never files on its own', [...toOffer(), ['choose_settlement', { choice: 'quick' }, 'review'],
  ['save_claim_facts', { incident_type: 'accident', damage_described: 'rear bumper and tail light' }, 'review']], s => { assert.equal(s.raised, false); assert.equal(F.nextStep(s).ui.mode, 'review'); assert.ok(F.nextStep(s).instruct.includes('F04')); });
run('M garages: three on screen, picked by name or position', [...toOffer(), ['choose_settlement', { choice: 'standard' }, 'location'], ['set_location', { area: 'current location' }, 'garage_reco'], ['show_more_garages', {}, 'garage_list'], ['choose_garage', { garage: 'nowhere motors' }, 'garage_list', false], ['choose_garage', { garage: 'the third one' }, 'pickup_offer']], s => {
  assert.equal(s.garage, 'Metro Maruti Suzuki Care'); assert.equal(F.GARAGES.length, 3);
  for (const [m, b] of [['Maruti Swift Dzire', 'Maruti Suzuki'], ['Hyundai Creta', 'Hyundai'], ['Tata Nexon', 'Tata'], ['Mahindra XUV700', 'Mahindra'], ['Honda City', 'Honda'], ['Kia Seltos', 'Kia'], ['Unknown Car', null]]) assert.equal(F.brandOf(m), b, m);
  for (const g of F.garagesFor('Hyundai i20')) assert.ok(/Hyundai/.test(g.name) && !/Maruti/.test(g.name), g.name);
  assert.ok(F.garagesFor('Weird Car').every(g => !/Hyundai|Maruti/.test(g.name))); assert.ok(!/cashless/i.test(JSON.stringify(F.LINES)));
});
run('N every step id is one of the 13 steps', [], () => {
  const seen = new Set(); let st = F.freshState(); const walk = [...toOffer(), ...garage, ['choose_pickup', { choice: 'pickup' }], ['book_pickup', { day: 'tomorrow', time: '11 AM - 1 PM' }], ['confirm_summary', {}]];
  const bad = F.applyTool(F.applyTool(F.freshState(), ...story().slice(0, 2)).state, 'confirm_ncb', { proceed: 'no' }); seen.add(bad.next.step);
  seen.add(F.nextStep(st).step); for (const [t, a] of walk) { const r = t === 'UPLOAD' ? F.documentUploaded(st, a) : F.applyTool(st, t, a); st = r.state; seen.add(r.next.step); }
  for (const x of seen) assert.ok(STEPS13.includes(x), 'unexpected step ' + x);
});
run('O video survey: four steps in order (plate, chassis, damage, surround), then the assessment', [story(), ncbYes, [...car, 'describe'], details(), ['start_video_survey', {}, 'video'],
  ['capture_shot', { shot: 'damage' }, 'video', false], ['finish_survey', {}, 'video', false], ['capture_shot', { shot: 'plate' }, 'video'], ['capture_shot', { shot: 'chassis' }, 'video'], ['capture_shot', { shot: 'damage' }, 'video'],
  ...F.ZONES.map(z => ['confirm_zone', { zone: z }]), ['record_damage_assessment', { level: 'surface', parts: ['rear bumper'] }, 'offer_quick']], s => {
  assert.deepEqual(s.shots, { plate: 'captured', chassis: 'captured', damage: 'captured', surround: 'captured' }); assert.equal(s.video, 'done');
});
run('P skip counts as captured and moves to the next step', [story(), ncbYes, [...car, 'describe'], details(), ['start_video_survey', {}, 'video'],
  ['capture_shot', { shot: 'plate', skipped: 'yes' }, 'video'], ['capture_shot', { shot: 'chassis', skipped: true }, 'video'], ['capture_shot', { shot: 'damage', skipped: 'yes' }, 'video'], ['capture_shot', { shot: 'surround', skipped: 'yes' }, 'assess_damage']], s => {
  assert.equal(s.video, 'done'); assert.equal(s.shots.chassis, 'skipped'); assert.equal(s.damage_spot, false);
  const i = F.nextStep(s).instruct; assert.ok(/unclear/.test(i));
});
run('Q video first (long-press Home): starts at the video with the bumper-dent-while-parking scenario, then the offer', [['begin_video_first', {}, 'video_offer'], ['start_video_survey', {}, 'video'], ...zones,
  ['record_damage_assessment', { level: 'surface', parts: ['rear bumper'] }, 'offer_quick'],
  ['choose_settlement', { choice: 'quick' }, 'review'], ...docs], s => { assert.equal(s.entry, 'video'); assert.ok(s.raised); assert.equal(s.vehicle_status, 'confirmed'); assert.ok(/back bumper/i.test(s.damage_desc)); assert.equal(s.driver, 'yes'); });
run('Q2 video first is only possible on a fresh claim; never asks the story or the car', [['begin_video_first', {}, 'video_offer']], s => {
  const n = F.nextStep(s); assert.ok(!n.instruct.includes('F02')); assert.ok(!n.instruct.includes('V01')); assert.ok(/never ask what happened/.test(n.instruct));
  assert.equal(F.applyTool(F.applyTool(F.freshState(), 'save_claim_facts', story()[1]).state, 'begin_video_first', {}).ok, false);
  const after = F.applyTool(F.applyTool(s, 'start_video_survey', {}).state, 'capture_shot', { shot: 'plate', skipped: 'yes' });
  assert.ok(after.ok);
});
run('P2 every finished step, captured or skipped, is confirmed as captured before the next one (main and video-first)', [], () => {
  for (const begin of [[story(), ncbYes, car, details()], [['begin_video_first', {}]]]) {
    let s = F.freshState(); for (const [t, a] of begin) s = F.applyTool(s, t, a).state;
    const v = F.applyTool(s, 'start_video_survey', {}); assert.equal(v.next.step, 'video'); s = v.state;
    const first = F.nextStep(s).instruct; assert.ok(!first.includes('Got it, captured'), 'not before the first step');
    for (const [shot, skipped] of [['plate', 'yes'], ['chassis', ''], ['damage', 'yes']]) {
      const r = F.applyTool(s, 'capture_shot', skipped ? { shot, skipped } : { shot }); assert.ok(r.ok); s = r.state;
      assert.ok(r.next.instruct.startsWith('The last video step is captured') && r.next.instruct.includes('"Got it, captured."') && /never say "skipped"/.test(r.next.instruct), shot);
      assert.ok(!F.applyTool(s, 'keep_watching', {}).next.instruct.includes('Got it, captured'), 'only once, on the capture result');
    }
    const z = F.applyTool(s, 'confirm_zone', { zone: 'front' }); assert.ok(!z.next.instruct.includes('Got it, captured'), 'not again during the walk-around');
  }
});
run('Z1 add a new car on the car step: it becomes the confirmed car for the claim', [story(), ncbYes], s => {
  assert.equal(F.nextStep(s).step, 'vehicle');
  assert.equal(F.vehicleAdded(s, { reg: 'ab', model: 'Creta' }).ok, false);
  const r = F.vehicleAdded(s, { reg: 'ka 05 mn 4321', model: 'Hyundai Creta', year: '2022' });
  assert.ok(r.ok); assert.equal(r.state.vehicle.reg, 'KA 05 MN 4321'); assert.equal(r.state.vehicle.model, 'Hyundai Creta'); assert.equal(r.state.vehicle.added, true);
  assert.equal(r.state.vehicle_status, 'confirmed'); assert.notEqual(r.next.step, 'vehicle');
  assert.equal(F.sanitize(r.state).vehicle.model, 'Hyundai Creta'); assert.ok(!F.sanitize(r.state).vehicle.ncb);
  assert.equal(F.brandOf(r.state.vehicle.model), 'Hyundai');
  assert.equal(F.vehicleAdded(r.state, { reg: 'KA05MN4321', model: 'Creta' }).ok, false);   // only on the car step
});
run('Z2 goodbye (owner, 9 Dec 2026): straight to the point, said by the app; the step carries the exact words', [], () => {
  assert.ok(/^Your claim is taken care of by us\{name\}\. ACKO is always here to help\./.test(F.LINES.C01), F.LINES.C01);
  for (const k of ['C01', 'C04', 'N02']) assert.ok(/ACKO is always here to help/.test(F.LINES[k]), k);
  const s = F.sanitize({ ...F.freshState(), raised: true, settlement: 'standard', garage: 'X', pickup: { mode: 'pickup', day: 'Tomorrow, 10 Dec', time: '9 - 11 AM' } });
  const n = F.nextStep(s); assert.equal(n.bye, F.closingLine(s)[1]); assert.ok(!n.instruct.includes(n.bye)); assert.ok(!/closing|goodbye/i.test(n.instruct));
  assert.equal(F.nextStep(F.freshState()).bye, undefined);
});
run('N1 NCB note after the story: one line, then go ahead or not', [story()], s => {
  const n = F.nextStep(s); assert.equal(n.ui.mode, 'ncb'); assert.equal(n.ui.ncb, '35%'); assert.ok(n.instruct.includes('N01') && /35% NCB discount at renewal, but only once the claim is settled/.test(n.instruct));
  assert.ok(F.LINES.N01.split(/[.?]\s/).length <= 3);
  const no = F.applyTool(s, 'confirm_ncb', { proceed: 'no' }); assert.ok(no.ok); assert.equal(no.next.step, 'declined'); assert.equal(no.next.bye, F.LINES.N02);
  assert.equal(F.applyTool(no.state, 'confirm_vehicle', { confirmed: 'yes' }).ok, false);
  assert.equal(F.applyTool(s, 'confirm_ncb', { proceed: 'maybe' }).ok, false);
  const v = F.applyTool(F.applyTool(s, 'confirm_ncb', { proceed: 'yes' }).state, 'save_claim_facts', { incident_type: 'accident' }); assert.equal(v.next.step, 'vehicle'); assert.ok(!/sorry/i.test(F.LINES.V01));
});
run('N2 video lines are short and the capture is immediate', [story(), ncbYes, [...car, 'describe'], details(), ['start_video_survey', {}, 'video']], s => {
  for (const k of ['F08', 'S01', 'S02', 'S03', 'S04', 'VD']) assert.ok(F.LINES[k].split(/\s+/).length <= 9, k + ': ' + F.LINES[k]);
  const i = F.nextStep(s).instruct; assert.ok(/front OR the back/.test(i) && /right away, with no words before it/.test(i) && /keep_watching/.test(i));
});
run('J2c pickup days: 7 days from today, a later day refused', [], () => {
  const n = new Date('2026-12-08T10:00:00'), d = F.pickupDays(n); assert.equal(d.length, 7); assert.equal(d[0].label, 'Today, 8 Dec'); assert.equal(d[6].label, 'Mon, 14 Dec');
  assert.equal(F.pickupOffset('friday', n).offset, 3); assert.equal(F.pickupOffset('12 Dec', n).offset, 4); assert.ok(F.pickupOffset('next month', n).offset > 7); assert.ok(F.pickupOffset('in 10 days', n).offset > 7);
});

run('R recommended garage first: yes picks it, no list shown', [...toOffer(), ['choose_settlement', { choice: 'standard' }, 'location'], ['set_location', { area: 'Flat 4, Andheri East' }, 'garage_reco'], ['choose_garage', { garage: 'Advaith Maruti Suzuki' }, 'pickup_offer']], s => {
  assert.equal(s.garage, 'Advaith Maruti Suzuki'); assert.equal(s.garage_more, false);
});
run('R2 location: Asha stays silent while they type; the reco screen names the nearest garage', [...toOffer(), ['choose_settlement', { choice: 'standard' }, 'location']], s => {
  const n = F.nextStep(s); assert.ok(/stay completely silent/.test(n.instruct) && n.instruct.includes('G01'));
  const r = F.applyTool(s, 'set_location', { area: 'Andheri East' }); assert.equal(r.next.ui.mode, 'garage_reco'); assert.equal(r.next.ui.garage.name, 'Advaith Maruti Suzuki'); assert.ok(r.next.instruct.includes('G03'));
});
run('S car cannot be driven: towing asked early, free towing offered, towing closing', [...toOffer({ drivable: 'no' }), ['choose_settlement', { choice: 'standard' }, 'location'], ['set_location', { area: 'Andheri East' }, 'garage_reco'], ['choose_garage', { garage: 'Advaith Maruti Suzuki' }, 'pickup_offer']], s => {
  const n = F.nextStep(s); assert.ok(n.ui.tow && n.instruct.includes('T17'));
  let t = F.applyTool(s, 'choose_pickup', { choice: 'pickup' }).state; t = F.applyTool(t, 'book_pickup', { day: 'tomorrow', time: 'morning' }).state; assert.ok(!t.pickup.time); t = F.applyTool(t, 'book_pickup', { time: '9 to 11 am' }).state;
  t = F.applyTool(t, 'confirm_summary', {}).state;
  assert.ok(F.nextStep(t).bye === F.LINES.C01 && F.nextStep(t).instruct.includes('F28T') && /tow truck from Acko for your car tomorrow between 9 and 11 AM\. Once the repair estimate is shared/.test(F.nextStep(t).instruct), F.nextStep(t).instruct);
});
run('T cannot do the video now: a draft straight away; back later: video, offer, review, file', [story(), ncbYes, [...car, 'describe'], details(), ['video_later', {}, 'draft'], ['end_call', {}, 'draft'],
  ['resume_video', {}, 'video_offer'], ['start_video_survey', {}, 'video'], ...zones, assess(), ['choose_settlement', { choice: 'quick' }, 'review'], ['confirm_summary', {}, 'filed']], s => {
  assert.equal(s.raised, true); assert.equal(s.draft, false); assert.equal(s.video, 'done');
});
run('T2 video later: VL2 says the documents are in the app; the goodbye asks for the video', [story(), ncbYes, [...car, 'describe'], details(), ['video_later', {}, 'draft']], s => {
  const n = F.nextStep(s); assert.equal(s.draft, true); assert.ok(n.instruct.includes('VL2') && /already in your Acko app/.test(n.instruct)); assert.equal(n.bye, F.LINES.C04.replace('{name}', '{name}'));
});
run('U the video result is always good and saved; the quick pitch says "at your own time"', toOffer({}, 'unclear'), s => {
  const n = F.nextStep(s).instruct; assert.ok(n.includes('VD') && /your video is saved/.test(n) && /at your own time/.test(n)); assert.ok(!/R04/.test(n) && !/closer look/.test(n));
});
run('W garage picked with another spelling or by position in any language', [...toOffer(), ['choose_settlement', { choice: 'standard' }, 'location'], ['set_location', { area: 'x' }, 'garage_reco'], ['show_more_garages', {}, 'garage_list'], ['choose_garage', { garage: 'Sri Sai' }, 'pickup_offer']], s => { assert.equal(s.garage, 'Shree Sai Maruti Suzuki Service'); });
run('V pickup day words in Indian languages', [], () => { for (const [w, o] of [['రేపు', 1], ['ఎల్లుండి', 2], ['कल', 1], ['आज', 0], ['परसों', 2], ['நாளை', 1], ['நாளை மறுநாள்', 2], ['ನಾಳೆ', 1]]) assert.equal(F.pickupOffset(w).offset, o, w); });
run('Y pickup slots are two hours: a part of the day asks which slot, a clock time picks one, outside hours refused', [...toOffer(), ['choose_settlement', { choice: 'standard' }, 'location'], ['set_location', { area: 'x' }, 'garage_reco'], ['choose_garage', { garage: 'Advaith Maruti Suzuki' }, 'pickup_offer'], ['choose_pickup', { choice: 'pickup' }, 'pickup_slot']], s => {
  const d = F.nextStep(s); assert.ok(d.ui.days.every(x => x.slots.length === 5) && d.ui.days[d.ui.days.length - 1].slots[0].label === '9 - 11 AM' && /two-hour slot/.test(d.instruct));
  let r = F.applyTool(s, 'book_pickup', { day: 'tomorrow', time: 'morning' }); assert.ok(r.ok && /Tomorrow/.test(r.state.pickup.day) && !r.state.pickup.time && /between 9 and 11 AM or between 11 AM and 1 PM/.test(r.next.instruct), r.next.instruct);
  r = F.applyTool(r.state, 'book_pickup', { time: '9 pm' }); assert.ok(!r.ok && /9 AM and 7 PM/.test(r.error));
  r = F.applyTool(r.state, 'book_pickup', { time: '2 baje' }); assert.ok(r.ok && r.state.pickup.time === '1 - 3 PM' && r.next.step === 'review');
});
run('X claim status on a follow-up call: pickup and towing claims get the next steps, others do not', [], () => {
  const P = require('./prompts'), r = (next) => P.buildInstructions(null, 'Ravi', { claim_id: 'ACKO-1', incident: 'accident', vehicle: 'Swift', settlement: next === 'quick' ? 'quick' : 'standard', next });
  assert.ok(/\(S02\) "Our claim handler is reviewing your claim, while we send someone from Acko to pick up your car\. Once the repair estimate is shared/.test(r('pickup')));
  assert.ok(/tow truck from Acko/.test(r('tow'))); assert.ok(!/S02/.test(r('quick')) && !/S02/.test(r('drop')) && !/S02/.test(r(undefined)));
});
for (const bad of [null, 'x', 5, [], { docs: null, vehicle: 7, zones: 3, signs: 'x' }]) { try { F.applyTool(bad, 'save_claim_facts', {}); } catch (e) { fails++; console.log('FAIL crash on state', JSON.stringify(bad)); } }
try { const t = F.sanitize({ raised: true, settlement: 'survey', damage: 'weird', draft: 'yes' }); assert.equal(t.settlement, null); assert.equal(t.damage, null); assert.equal(t.draft, true); console.log('PASS bad enum values dropped'); } catch (e) { fails++; console.log('FAIL enums', e.message); }
console.log(fails ? `\n${fails} FAILED` : '\nALL JOURNEYS PASS'); process.exit(fails ? 1 : 0);
