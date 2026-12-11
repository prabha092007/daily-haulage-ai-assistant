# Phase 1 Audit & Master Implementation Plan
**Project:** Daily Haulage AI Customer & Agent Assistance Platform  
**Date:** 2026-12-11  

---

## 1. Phase 1 Project Audit

### 1.1 Existing Architecture & Technologies
- **Runtime:** Node.js `v24.20.0` (zero third-party runtime dependencies in `package.json`).
- **Backend (`server.js`):** Built-in `node:http` server serving static assets from `public/` and REST APIs (`/api/health`, `/api/chat/welcome`, `/api/chat/message`, `/api/leads`, `/api/leads/:id`, `/api/partners`, `/api/alerts`, `/api/alerts/:id/resolve`, `/api/sessions`, `/api/integrations`, `/api/export/:sheetType`).
- **Chatbot Engine (`src/chatbot.js`):** Deterministic state machine with `data/company-kb.json` KB, English-only intent matching, 10-field customer enquiry flow, 8-field fleet partner flow, pre-save summary/edit/cancel, and strict pricing/availability/ETA/complaint guardrails.
- **Database (`src/db.js`):** File-based JSON persistence (`data/customer_leads.json`, `data/fleet_partner_enquiries.json`, `data/management_alerts.json`) + CSV export.
- **Frontend (`public/index.html`, `public/styles.css`, `public/app.js`):** Vanilla HTML/CSS/JS two-panel workspace (Chat + 4 dashboard tabs).
- **Integrations:** `google-apps-script/Code.gs` and `n8n/daily-haulage-workflow.json` are present as templates.

### 1.2 Google Sheets & Integration Status
- **Status:** **Not connected.** `.env` does not exist; `GOOGLE_APPS_SCRIPT_URL` is empty. The application operates in `local-test-database` mode using synthetic sample data.
- **Gap:** Integration settings posted via `POST /api/integrations` are stored in memory only and do not persist across server restarts; there is no retry queue or duplicate-row check in Google Sheets yet.

### 1.3 Working Features vs. Missing Features & Bugs
| Area | Working Now | Missing / Incomplete / Bugs |
| :--- | :--- | :--- |
| **Branding & UI** | Clean prototype 2-panel layout | Missing official logo (`public/images/daily-haulage-logo.png`); uses placeholder `"DH"` badge; lacks loading screen, admin sidebar, login view, refined palette (`#082B4C`, `#061D38`, `#F5A000`, `#EAF2FA`, `#F4F7FB`), glassmorphism, empty/error states, reduced-motion support |
| **3D AI Avatar** | None | Needs interactive 3D-style avatar with IDLE, LISTENING, PROCESSING, SPEAKING, ERROR states |
| **Bilingual Engine** | English rules only | Needs `en-IN`, `ta-IN` (Tamil script), Tanglish, language selector (`Auto`, `English`, `தமிழ்`), persistent history across refresh |
| **Voice AI** | None | Needs customer & agent STT/TTS, neural TTS provider hook + browser fallback indicator, transcript review/edit safety |
| **Customer Flow** | 10 fields, edit/confirm, `DH-YYYYMMDD-XXX` ID | Missing `Email address`, `Trip frequency`, exact 8-vehicle list, weight unit conversion & capacity review flag, duplicate prevention |
| **Fleet Partners** | 8 fields saved to Sheet 2 | Missing `Email`, `Vehicle registration number`, `Fleet Partner ID`, admin Approve/Reject workflow |
| **Admin & Security** | Unprotected dashboard & status dropdown | Missing password-hashed login, RBAC, protected APIs, search/filter/sort/pagination, internal notes, audit logs, analytics, notifications |
| **Bug Fixes Needed** | — | 1) Chat `sessionId` resets on browser refresh; 2) `/api/integrations` is non-persistent; 3) Missing loading/error handling in frontend `fetch` calls |

---

## 2. Phased Implementation Plan

| Phase | Scope | Dependencies / Notes |
| :--- | :--- | :--- |
| **Phase 1** | Full codebase audit & implementation roadmap | Completed |
| **Phase 2** | Official Daily Haulage logo (`public/images/daily-haulage-logo.png`), brand palette (`#082B4C`, `#061D38`, `#F5A000`, `#EAF2FA`, `#F4F7FB`), premium responsive UI/UX, glassmorphism, loading screen, admin sidebar, login screen shell, accessible focus/reduced-motion, loading/error/empty states | Completed (Preserves all existing APIs & tests) |
| **Phase 3** | Lightweight 3D-style AI Chatbot Avatar (`public/avatar.js`) with circular SVG waveform and IDLE / LISTENING / PROCESSING / SPEAKING / ERROR states wired to real chat & Web Speech events | Completed (Zero heavy dependencies; respects `prefers-reduced-motion`) |
| **Phase 4** | Bilingual AI Engine (`en-IN`, `ta-IN`, Tamil script, Tanglish), automatic detection + `Auto`/`English`/`தமிழ்` selector, persistent conversation history (`data/conversations.json` + `localStorage`), and secure backend `LlmService` with rule-based fallback | Completed (Optional `OPENAI_API_KEY` / `GEMINI_API_KEY` stays backend-only) |
| **Phase 5 (Current)** | Customer & Agent Voice Assistant (`public/voice.js`, `src/tts.js`, `src/agent.js`, `src/auth.js`): bilingual STT (`en-IN`/`ta-IN`) with editable transcript safety bar, Neural TTS backend + browser fallback badge, voice/speed/pause/resume/stop/mute controls, and permission-protected Agent Voice AI tab | Completed (Optional `TTS_PROVIDER` / `ADMIN_PASSCODE` / `STAFF_PASSCODE` / `VIEWER_PASSCODE`) |
| **Phase 6 & 7** | 12-step Customer Enquiry (exact vehicles, weight conversion/capacity flag, trip frequency, duplicate guard) & 10-step Fleet Partner Registration + `Fleet Partner ID` + Approve/Reject | Schema migration preserves existing test records |
| **Phase 8, 9 & 13** | Full Admin Dashboard (KPI cards, search/filter/sort/pagination, notes, staff assignment), Agent AI Assistant (voice/text), Analytics & Charts | Role-gated APIs |
| **Phase 10, 11 & 12** | Expanded Knowledge Base, Normalized DB + Backup + Password Hashing + RBAC + Audit Logs, Reliable Google Sheets Sync with Retry & Health Check | Preserves existing JSON data via safe migration |
| **Phase 14 & 15** | Internal Notifications (read/unread) + Comprehensive Automated Test Suite (20+ test scenarios) | `node --test` |

---

## 3. Potential Breaking Changes & Mitigations
- **Data Migration:** Adding `Email`, `Trip frequency`, `Fleet Partner ID`, and auth tables must back up existing `data/*.json` and default missing fields gracefully so existing records remain intact.
- **API Auth (Phase 11):** Admin endpoints (`/api/leads`, `/api/partners`, `/api/alerts`, `/api/integrations`) will later require session auth; Phase 2 keeps existing endpoints working while introducing the login UI shell so nothing breaks prematurely.
