# Google Sheets & Apps Script Setup Guide (Test Account Only)

> **Important Rule:** Do not create or connect any Google account until management approves the test username (suggested: `Daily Haulage Test`). Never connect live company accounts or personal Google accounts without written approval.

## Step 1: Create the Test Spreadsheet
1. Sign in to the management-approved **Daily Haulage Test** Google account.
2. Create a Google Sheet named:
   **`Daily Haulage – Test Customer Lead Database`**
3. Keep it inside a Drive folder with sub-folders:
   - `Chatbot Documents`
   - `Workflow Diagrams`
   - `Test Reports`

## Step 2: Install `Code.gs`
1. In the Google Sheet, open **Extensions → Apps Script**.
2. Replace the default code with the contents of `google-apps-script/Code.gs`.
3. Run `setupDatabaseSheets()` once and grant permissions to automatically create and style:
   - `Customer Leads` (16 columns)
   - `Fleet Partner Enquiries` (9 columns)
   - `Management Alerts` (7 columns)

## Step 3: Configure Script Properties & Triggers
1. In Apps Script **Project Settings → Script Properties**, add:
   - `MANAGEMENT_EMAIL`: Approved test email address for management notifications
   - `SHARED_SECRET`: Optional secret string matching `APPS_SCRIPT_SECRET` in `.env`
2. (Optional for Phase 2) Under **Triggers**, add time-driven triggers for:
   - `sendDailyEnquiryReport` (Daily, 5:00 PM)
   - `checkFollowUpReminders` (Daily, 9:30 AM)

## Step 4: Deploy as Web App & Connect to Chatbot
1. Click **Deploy → New deployment → Web app**.
2. Set **Execute as:** `Me` and **Who has access:** `Anyone`.
3. Copy the Web App URL (`https://script.google.com/macros/s/.../exec`).
4. Paste the URL into the **Sheets & Approvals** tab in the chatbot UI (or into `.env` as `GOOGLE_APPS_SCRIPT_URL`).
5. Submit a test enquiry in the chat and verify the new row appears in `Customer Leads` with a `DH-YYYYMMDD-XXX` Lead ID!
