# Voice-layer evaluation

22 synthetic scenarios (fictional data) run against the real Realtime model in **text mode**, with the same prompt, tools and claim engine as the app. The simulated customer answers whatever Asha asks.

```
cd backend
node --experimental-websocket --env-file=.env eval/run-eval.js current          # prompts.js + current client logic
node --experimental-websocket --env-file=.env eval/run-eval.js baseline         # snapshot taken before the voice changes
node --experimental-websocket --env-file=.env eval/run-eval.js current S16      # one scenario (id prefix)
```

Writes `eval/results-<variant>.json` (summary + every transcript). Never prints the API key.

## What it measures
Repeated questions (asking for a fact the customer already gave), extraction accuracy against each scenario's expected state, stage reached, assistant turns, acknowledgement openers, the same opener twice in a row, two questions in one turn, banned phrases (process narration, stereotyped phrases, money or days, "covered"), wrong-language turns, tool refusals, and text latency.

## What it does NOT measure
Audio: accent, pronunciation, pacing, turn detection (VAD), interruptions, echo, the iPhone. Those need people listening on real devices, ideally native speakers for each language.

## Rollback
- Turn-taking: set `OPENAI_TURN_DETECTION=server` in `backend/.env` for the previous server VAD (threshold 0.8, 750 ms). `semantic_auto` is the middle option. The default is `semantic_low`.
- Speaking rate: `OPENAI_REALTIME_SPEED` (for example 0.95). If it's unset, the model uses its default rate.
- Prompt: `eval/prompts-baseline.js` is the previous `prompts.js`. `eval/voice-baseline.js.txt` is the previous `frontend/voice.js`.

## Diagnostics (developers only)
Open the app with `?debug=1` (turn it off with `?debug=0`). A small log panel and console logs show the model, voice, turn settings, language lock, transcripts, tool calls and results, claim state (known and missing fields), the reason for the next question, latency from end of speech to Asha's audio, interruptions and connection errors. Customer screens are unchanged when it is off.
