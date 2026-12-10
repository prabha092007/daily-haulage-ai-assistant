# System Architecture & Conversation Flow Diagrams

## 1. End-to-End System Architecture

```mermaid
flowchart LR
    U["Customer / Fleet Partner"] --> UI["Web Chat UI (public/index.html)"]
    UI --> API["Node.js API Server (server.js)"]
    API --> BOT["Chatbot Engine & Guardrails (src/chatbot.js)"]
    BOT --> KB["Approved Company KB (company-kb.json)"]
    BOT --> DB["Lead Database Layer (src/db.js)"]
    DB --> LOCAL["Local Test DB (JSON & CSV Export)"]
    DB -->|"When Approved"| GAS["Google Apps Script (Code.gs)"]
    GAS --> GS["Google Sheet: Daily Haulage – Test Customer Lead Database"]
    DB --> ALERTS["Management Alerts & Webhooks / Email"]
```

## 2. Chatbot Conversation & Guardrail State Machine

```mermaid
flowchart TD
    Start["Greet as Daily Haulage AI Assistant"] --> Intent{"Customer Intent?"}
    Intent -->|"Service Question"| FAQ["Answer from Approved Company KB Only"]
    FAQ --> Intent
    Intent -->|"Price / Availability / Timeline / Complaint"| Guard["Refuse Guessing + Escalate to Management Alert"]
    Guard --> Intent
    Intent -->|"Transport Enquiry"| Collect["Collect 1 Question at a Time (10 Fields)"]
    Intent -->|"Fleet Partner Enquiry"| Partner["Collect 1 Question at a Time (8 Fields)"]
    Collect -->|"Mid-flow Cancel / Stop"| Incomplete["Log Incomplete State (Do NOT pollute Customer Leads)"]
    Collect -->|"All Fields Collected"| Confirm{"Show Summary & Confirm?"}
    Confirm -->|"Edit Field"| Collect
    Confirm -->|"Cancel"| Incomplete
    Confirm -->|"Confirm"| Save["Save to Sheet with Unique Lead ID + Status 'New'"]
    Save --> Notify["Notify Management"]
```
