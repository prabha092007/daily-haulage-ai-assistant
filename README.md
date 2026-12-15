# Daily Haulage AI Assistant

Bilingual (**English `en-IN`**, **Tamil `ta-IN`**, and **Tanglish**) AI-powered customer acquisition, fleet partner onboarding, and operations management platform for **Daily Haulage Transport & Logistics**.

## Implemented Features (Phases 1–7)
- **Daily Haulage Branding & Premium UI/UX:** Official Daily Haulage logo (`public/images/daily-haulage-logo.png`), brand palette (`#082B4C`, `#061D38`, `#F5A000`, `#EAF2FA`, `#F4F7FB`), glassmorphism cards, loading splash screen, responsive mobile/tablet switcher, keyboard accessibility, and `prefers-reduced-motion` support.
- **Interactive 3D AI Chatbot Avatar (`public/avatar.js`):** Lightweight CSS/SVG 3D avatar with 24-bar circular waveform and `IDLE`, `LISTENING`, `PROCESSING`, `SPEAKING`, and `ERROR` states wired to real chat & speech events.
- **Bilingual AI Engine (`src/language.js`, `src/llm.js`):** Automatic detection + `Auto / English / தமிழ்` selector, persistent session history (`data/conversations.json` + `localStorage`), optional backend LLM polishing (`OPENAI_API_KEY` / `GEMINI_API_KEY`) with deterministic rule-based fallback, and strict no-hallucination guardrails.
- **Advanced Voice Assistant (`public/voice.js`, `src/tts.js`, `src/agent.js`):** Customer & Agent STT/TTS (`en-IN`, `ta-IN`), editable transcript safety bar (never auto-submits), speed/voice/pause/resume/stop/mute controls, Neural TTS backend hook + honest browser fallback indicator, and permission-protected **Agent Voice AI**.
- **Customer & Fleet Workflows (`src/validation.js`, `src/chatbot.js`, `src/db.js`):**
  - 12-step Customer Enquiry (exact 7 vehicle options, 5 trip frequencies, Indian mobile & optional email validation, kg/ton conversion + >25T capacity review flagging, natural EN/TA/Tanglish route pre-fill, `back`/`edit`, duplicate prevention, unique `DH-YYYYMMDD-XXX` Lead ID).
  - 11-step Fleet Partner Registration (validation, edit/confirm, unique `FP-YYYYMMDD-XXX` ID, duplicate prevention, no guaranteed business claims).
  - Role-protected Admin Dashboard (`401`/`403` enforcement, PII masking for `viewer` role, search/filter, lead status updates, internal staff notes, partner Approve/Reject, and authenticated CSV export).
- **Phase 7 Fleet Partner Verification:** Adds an `Under Review` status with backend-validated transitions, preserves direct pending-to-decision and reset behavior, retains legacy statuses and records, and masks vehicle registration details for viewers in partner API responses and CSV exports. Phase 8 dashboard enhancements have not started.

## Quick Start
```bash
npm start
```
Then open `http://localhost:3000`.

### Staff Authentication Configuration
All three role passcodes are required before the server starts. Configure separate, unique random values of at least 32 characters in `.env` or the deployment environment:

```env
ADMIN_PASSCODE=<admin-passcode>
STAFF_PASSCODE=<staff-passcode>
VIEWER_PASSCODE=<viewer-passcode>
```

These are placeholders, not credentials. Replace them with securely generated values and keep `.env` out of source control. The server fails to start if a passcode is missing, too short, padded with whitespace, or reused for another role.

## Run Automated Tests
```bash
npm test
```
