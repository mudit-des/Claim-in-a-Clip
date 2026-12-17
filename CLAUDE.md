# Claim in a Clip (ACKATHON)

Read `handoff.md` first, then `voice-engine-spec.md` (the full build brief). `problem-and-solution.md` is the idea doc.

Rules:
- Inspect the existing ACKO app project before choosing transport or SDK. Do not redesign or discard existing screens.
- The OpenAI API key lives only in `backend/.env` (OPENAI_API_KEY=), entered by the owner. Never put it in frontend code, Swift, the iOS bundle, logs or client env. Never commit `.env`.
- Do not present simulated damage assessments, estimates or fraud checks as real AI results.
- Voice conversation rules (intelligent not scripted, strict language lock, ask-first, car-not-with-me handling) are in `conversation-rules.md`. Follow them for every prompt, flow or UI change.
