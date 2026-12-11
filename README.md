<<<<<<< HEAD
# Daily Haulage AI Customer Assistant (Prototype)

Working full-stack prototype of the **Daily Haulage AI Customer Assistant** built according to the 5-Day Project Work Plan.

## Key Capabilities
- **Approved Company Info & Service Q&A**: Introduces itself as the **Daily Haulage AI Assistant** and answers service/vehicle/process questions strictly from `data/company-kb.json`.
- **Strict Guardrails**: Never invents prices, live vehicle availability, or delivery timelines. Pricing queries, availability checks, ETA requests, complaints, and out-of-scope questions are automatically escalated to **Management Alerts**.
- **One-Question-at-a-Time Collection**:
  - **Sheet 1 – Customer Leads** (16 exact columns, unique `Lead ID` `DH-YYYYMMDD-XXX`, `Enquiry Date`, `Lead Status`).
  - **Sheet 2 – Fleet Partner Enquiries** (9 exact columns).
- **Pre-Save Confirmation & Editing**: Displays full summary and allows confirming, editing any field, or cancelling before saving.
- **Incomplete Enquiry Handling**: Cancelling or pausing mid-flow never pollutes `Customer Leads` with unconfirmed partial rows; if contact details were already provided, management receives a follow-up alert.
- **Google Sheets & Apps Script Ready**: Includes `google-apps-script/Code.gs` and `n8n/daily-haulage-workflow.json`. Runs safely in **Local Test Database Mode** out-of-the-box until management approves the test Google account.

## Quick Start
```bash
npm start
```
Then open `http://localhost:3000`.

## Run Automated Tests
```bash
npm test
```

## Project Folder Structure
- `src/` — Chatbot state machine (`chatbot.js`) and Lead Database / Google Sheets connector (`db.js`)
- `public/` — Web Chat UI & Live Test Lead Database Dashboard
- `data/` — Approved company knowledge base & dummy/sample JSON data
- `google-apps-script/Code.gs` — Google Apps Script for Lead ID generation, Sheet sync, email alerts, daily reports, and follow-up reminders
- `n8n/daily-haulage-workflow.json` — Importable n8n automation workflow
- `Chatbot Documents/` — Tool comparison, Google Sheets setup guide, and Daily Report log
- `Workflow Diagrams/` — System architecture & conversation flow Mermaid diagrams
- `Test Reports/` — Automated test report
- `tests/chatbot.test.js` — End-to-end automated test suite
=======
# daily-haulage-ai-assistant
Daily Haulage AI Assistant - Bilingual Logistics Chatbot
>>>>>>> 6c770a7ca1efbc8f6a659c6dfc8bc270974f510e
