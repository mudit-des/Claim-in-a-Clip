# Claim in a Clip

An AI voice-led motor-claim flow for ACKO. The customer talks to Asha (OpenAI Realtime over WebRTC), confirms the car saved in the app, records a guided self-survey video, reviews the claim, uploads the RC and driving licence, and registers the claim. The conversation is kept as a chat history.

- `frontend/` React 18 (UMD, no build) app with an iPhone mockup on desktop browsers.
- `backend/` Node server: mints OpenAI Realtime client secrets and runs the claim decision engine (`flow.js`).
- `conversation-rules.md` voice rules (English opening, language lock, one question at a time, scope).

## Run

```bash
cd backend
cp .env.example .env      # add your own OPENAI_API_KEY and DEMO_ACCESS_TOKEN
node --env-file=.env server.js
# open http://localhost:8787
node test-flow.js         # deterministic checks of every claim journey
```

The OpenAI key lives only in `backend/.env` and never reaches the browser. Vehicle data, quick-settlement eligibility and claim numbers are demo data; nothing is sent to Acko.

## Try it on your phone

Open https://adithyameroju.github.io/Claim-in-a-Clip/ or scan:

![QR code](frontend/qr.png)

You will be asked for your own OpenAI API key when you start the chat. It stays on your device.
