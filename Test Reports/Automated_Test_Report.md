# Automated Test Report – Daily Haulage AI Customer Assistant

**Test Command:** `node --test tests/chatbot.test.js`  
**Result:** 6 / 6 Passed (`0` failed, `0` skipped)

| # | Test Case | Verified Behaviour | Status |
| :--- | :--- | :--- | :--- |
| **1** | Greeting & Approved Services | Greets as `Daily Haulage AI Assistant`, introduces company, explains FTL/PTL services from approved KB | PASS |
| **2** | Strict Guardrails & Escalation | Refuses to invent prices, live vehicle availability, or delivery timelines; logs normal/high management alerts; keeps `Customer Leads` clean | PASS |
| **3** | Customer Transport Enquiry Flow | Collects 10 fields one question at a time, validates phone numbers, handles mid-flow FAQ, supports pre-confirm field edit, saves with unique `DH-YYYYMMDD-XXX` Lead ID & `New` status | PASS |
| **4** | Incomplete Enquiry Handling | Cancelling mid-flow marks session `incomplete`, does NOT save partial rows into `Customer Leads`, and notifies management when contact details were captured | PASS |
| **5** | Fleet Partner & Apps Script Sync | Collects 8 Fleet Partner fields, saves to Sheet 2, and posts JSON payload to configured Google Apps Script Web App URL | PASS |
| **6** | HTTP Server & CSV Export | Serves `/`, `/api/health`, `/api/chat/welcome`, and `/api/export/customer_leads` with exact 16-column CSV headers | PASS |
