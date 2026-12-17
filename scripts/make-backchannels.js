// One-off: generates the short listening sounds ("mhm", "uh-huh", "hmm") the app plays quietly while the customer talks.
// Runs on the developer machine with the key from backend/.env; only the audio files go into the app, never the key.
// Run: node --env-file=backend/.env scripts/make-backchannels.js
const fs = require('fs'), path = require('path');
const KEY = process.env.OPENAI_API_KEY; if (!KEY) { console.error('OPENAI_API_KEY missing'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'frontend', 'assets', 'ack');
const STYLE = 'A warm Indian woman on a phone call, quietly listening to a customer explain something. Say only this tiny listening sound, soft and short, relaxed, lips almost closed, low energy. No word before or after it.';
const CLIPS = { mhm1: 'Mhm.', mhm2: 'Mm-hmm.', hmm1: 'Hmm.', uhhuh1: 'Uh-huh.' };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [id, input] of Object.entries(CLIPS)) {
    const r = await fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini-tts', voice: 'marin', input, instructions: STYLE, response_format: 'mp3' }) });
    if (!r.ok) { console.error(id, r.status, await r.text()); continue; }
    fs.writeFileSync(path.join(OUT, id + '.mp3'), Buffer.from(await r.arrayBuffer())); console.log('wrote', id);
  }
})();
