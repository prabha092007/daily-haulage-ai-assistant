# Tool Research, Comparison & Recommendation (Day 1)

**Project:** Daily Haulage AI Agent & Automation System – Project 1: AI Customer Assistant  
**Prepared for:** Management Review & Approval

## 1. Tools Compared

| Tool | Purpose | Free Plan / Hosting Notes | Ease of Use & Maintenance | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **n8n** | Workflow automation | Free when self-hosted (Docker / local / free VPS); cloud trial is time-limited | Visual nodes for Webhooks, Google Sheets, Email/Slack alerts | Recommended for Phase 2 multi-step workflows (workflow JSON included in `n8n/`) |
| **Botpress** | Chatbot builder | Free tier has monthly message/AI spend caps & platform lock-in | Visual flow builder, good for hosted web widgets | Optional alternative, but external SaaS limits apply |
| **Voiceflow** | Conversational AI | Free sandbox limited in projects/credits; good voice readiness for Phase 2 | Easy visual canvas; strong for future Voice Agent phase | Revisit for **Voice Agent Phase** after Day 5 review |
| **Google Sheets** | Lead database | 100% free with Google Account | Familiar to management & operations staff; easy sharing & access control | **Selected** as Test & Live Lead Database |
| **Google Apps Script** | Sheet automation | 100% free inside Google Workspace / Google Account | Native `SpreadsheetApp` + `MailApp` + time triggers for Lead IDs, alerts & daily reports | **Selected** for Sheet sync, Lead IDs, email alerts & daily reports |
| **OpenAI API** | LLM responses | Pay-as-you-go (no guaranteed free tier; cost & hallucination risk without strict guardrails) | Requires API key & billing approval | **Deferred** (not activated without written approval) |
| **Custom Local Web Chatbot (Node.js)** | Prototype chatbot & dashboard | 100% free, zero external dependencies, deterministic guardrails | Full control over one-question-at-a-time flow, exact Sheet schemas, and zero hallucination | **Selected** for Day 1–5 Working Prototype |

## 2. Recommended Free Combination
- **Chatbot & Live Demo Console:** Custom zero-dependency Node.js web chatbot (`server.js` + `src/chatbot.js`) with deterministic approved-info Q&A and strict pricing/availability/timeline guardrails.
- **Database:** Google Sheets (`Daily Haulage – Test Customer Lead Database`) with two sheets (`Customer Leads` and `Fleet Partner Enquiries`).
- **Automation & Alerts:** Google Apps Script (`google-apps-script/Code.gs`) for webhook ingestion, Lead ID generation, management email alerts, daily summary reports, and follow-up reminders (plus `n8n/daily-haulage-workflow.json` ready for Phase 2).
