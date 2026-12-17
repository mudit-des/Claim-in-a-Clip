# Handoff: Claim in a Clip (ACKATHON)

Status as of 2026-12-07. Read this first, then `voice-engine-spec.md`.

## What this project is
An AI-led motor claim flow for ACKO in three steps: say what happened (voice), record a guided video, review and confirm. Idea and evidence are in `problem-and-solution.md`.

## What exists
- A clickable visual mock of the flow (design canvas, ACKO design system): https://claude.ai/artifact/AseyV94o8Qz2xvSMQrEHVg
  - It is a mock only. The recording timer, Tamil transcript, damage read, estimate and checks are all fake sample data. None of it is a real AI result.
- A starter env layout: `backend-env-example.md` (no key inside).

## What does NOT exist yet
- The real ACKO app screens and design references. The owner will provide them. Do not redesign or discard existing screens.
- The backend, the OpenAI Realtime voice engine, mock customer data, the knowledge base, and the iPhone build. All are specified in `voice-engine-spec.md`.

## Immediate task for Claude Code
1. Inspect the existing project first (web or native iOS decides the transport; Capacitor if web).
2. Build the secure backend and a working Realtime voice connection first, then context, tools and extraction, then bind to the existing screens.
3. Follow section 14 of the spec. Report anything untested.

## Secrets (important)
- The owner enters `OPENAI_API_KEY` by hand in `backend/.env`. Leave it empty in anything you create.
- Never put the key in frontend, Swift, the iOS bundle, logs or client env vars. Never commit `.env`.
- Hosted backend: set the key as a host environment variable.

## Open points to confirm with the owner
- Confirm `gpt-realtime-2.1` is a model name available on the owner's OpenAI account (unverified; it is configurable).
- Customer name in the docs is inconsistent (Priya vs Akshati). Use whichever the real UI shows; keep mock data consistent with the UI.
- The "435 fewer agent calls" figure rests on an assumption (half of 870 agent-filed claims become self-filed).
- Video damage assessment stays modular and is not to be presented as real AI output until genuinely built.
