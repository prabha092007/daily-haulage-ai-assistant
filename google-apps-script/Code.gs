/**
 * Daily Haulage Transport & Logistics
 * Google Apps Script - Lead Database, Lead ID Generator, Email Alerts & Daily Reports
 *
 * Spreadsheet Name: "Daily Haulage – Test Customer Lead Database"
 * Sheets:
 *   1. "Customer Leads"
 *   2. "Fleet Partner Enquiries"
 *   3. "Management Alerts"
 *
 * Deploy as Web App:
 *   Execute as: Me (Test Account e.g. Daily Haulage Test)
 *   Who has access: Anyone (protected via optional SHARED_SECRET)
 */

const SHEET_CUSTOMER_LEADS = 'Customer Leads';
const SHEET_FLEET_PARTNERS = 'Fleet Partner Enquiries';
const SHEET_ALERTS = 'Management Alerts';

const CUSTOMER_LEAD_HEADERS = [
  'Lead ID', 'Enquiry Date', 'Customer Name', 'Mobile Number', 'Company Name',
  'Pickup Location', 'Delivery Location', 'Goods Type', 'Approximate Weight',
  'Vehicle Requirement', 'Required Date', 'Remarks', 'Lead Source',
  'Lead Status', 'Assigned Staff', 'Follow-up Date'
];

const FLEET_PARTNER_HEADERS = [
  'Partner Name', 'Mobile Number', 'City', 'Vehicle Type', 'Number of Vehicles',
  'Vehicle Capacity', 'Preferred Routes', 'Availability', 'Verification Status'
];

const ALERT_HEADERS = [
  'Alert ID', 'Timestamp', 'Type', 'Severity', 'Lead ID', 'Summary', 'Status'
];

// Set via Script Properties in Apps Script Project Settings:
//   MANAGEMENT_EMAIL (test management email, NEVER live customer/company without approval)
//   SHARED_SECRET    (optional secret matching APPS_SCRIPT_SECRET in .env)
function getConfig_() {
  const props = PropertiesService.getScriptProperties();
  return {
    managementEmail: props.getProperty('MANAGEMENT_EMAIL') || '',
    sharedSecret: props.getProperty('SHARED_SECRET') || ''
  };
}

/**
 * Run once manually from the Apps Script editor to initialize sheets & styled headers.
 */
function setupDatabaseSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET_CUSTOMER_LEADS, CUSTOMER_LEAD_HEADERS);
  ensureSheet_(ss, SHEET_FLEET_PARTNERS, FLEET_PARTNER_HEADERS);
  ensureSheet_(ss, SHEET_ALERTS, ALERT_HEADERS);
}

function ensureSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground('#0B2A4A');
    headerRange.setFontColor('#FFFFFF');
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Generates next sequential Lead ID in format DH-YYYYMMDD-XXX
 */
function generateNextLeadId_(sheet) {
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd');
  const prefix = 'DH-' + today + '-';
  const lastRow = sheet.getLastRow();
  let maxSeq = 0;

  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      const val = String(ids[i][0] || '');
      if (val.indexOf(prefix) === 0) {
        const seq = parseInt(val.substring(prefix.length), 10);
        if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
  }
  const next = ('000' + (maxSeq + 1)).slice(-3);
  return prefix + next;
}

/**
 * Webhook endpoint called by the Daily Haulage AI Assistant backend or n8n.
 */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const cfg = getConfig_();

    if (cfg.sharedSecret && body.secret !== cfg.sharedSecret) {
      return jsonResponse_({ ok: false, error: 'Unauthorized' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = body.action || 'customer_lead';
    const payload = body.payload || {};

    if (action === 'customer_lead') {
      const sheet = ensureSheet_(ss, SHEET_CUSTOMER_LEADS, CUSTOMER_LEAD_HEADERS);
      const leadId = payload['Lead ID'] || generateNextLeadId_(sheet);
      const todayISO = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');

      const row = [
        leadId,
        payload['Enquiry Date'] || todayISO,
        payload['Customer Name'] || '',
        payload['Mobile Number'] || '',
        payload['Company Name'] || 'Individual / Not Specified',
        payload['Pickup Location'] || '',
        payload['Delivery Location'] || '',
        payload['Goods Type'] || '',
        payload['Approximate Weight'] || '',
        payload['Vehicle Requirement'] || '',
        payload['Required Date'] || '',
        payload['Remarks'] || '',
        payload['Lead Source'] || 'AI Web Chatbot (Test)',
        payload['Lead Status'] || 'New',
        payload['Assigned Staff'] || 'Pending Assignment',
        payload['Follow-up Date'] || ''
      ];
      sheet.appendRow(row);
      sendManagementEmailIfConfigured_(cfg.managementEmail, 'New Lead: ' + leadId, row.join(' | '));
      return jsonResponse_({ ok: true, leadId: leadId });
    }

    if (action === 'fleet_partner') {
      const sheet = ensureSheet_(ss, SHEET_FLEET_PARTNERS, FLEET_PARTNER_HEADERS);
      const row = FLEET_PARTNER_HEADERS.map(function (col) {
        return payload[col] || '';
      });
      sheet.appendRow(row);
      sendManagementEmailIfConfigured_(
        cfg.managementEmail,
        'New Fleet Partner Enquiry: ' + (payload['Partner Name'] || 'Partner'),
        row.join(' | ')
      );
      return jsonResponse_({ ok: true });
    }

    if (action === 'management_alert') {
      const sheet = ensureSheet_(ss, SHEET_ALERTS, ALERT_HEADERS);
      const row = [
        payload.id || ('ALT-' + new Date().getTime()),
        payload.timestamp || new Date().toISOString(),
        payload.type || 'Alert',
        payload.severity || 'normal',
        payload.leadId || '',
        payload.summary || '',
        payload.status || 'Open'
      ];
      sheet.appendRow(row);
      if (payload.severity === 'high') {
        sendManagementEmailIfConfigured_(
          cfg.managementEmail,
          '[URGENT] Daily Haulage Chatbot Alert: ' + (payload.type || 'Escalation'),
          payload.summary || ''
        );
      }
      return jsonResponse_({ ok: true });
    }

    return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/**
 * Scheduled Daily Enquiry Report (Trigger: Time-driven daily at 5:00 PM)
 */
function sendDailyEnquiryReport() {
  const cfg = getConfig_();
  if (!cfg.managementEmail) return;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_CUSTOMER_LEADS);
  if (!sheet || sheet.getLastRow() < 2) return;

  const todayISO = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, CUSTOMER_LEAD_HEADERS.length).getValues();
  const todaysLeads = rows.filter(function (r) {
    return String(r[1]).indexOf(todayISO) === 0;
  });

  const body =
    'Daily Haulage – Daily Enquiry Report (' + todayISO + ')\n' +
    'Total Leads in Sheet: ' + rows.length + '\n' +
    'New Leads Today: ' + todaysLeads.length + '\n\n' +
    todaysLeads.map(function (r) {
      return '- ' + r[0] + ' | ' + r[2] + ' | ' + r[5] + ' -> ' + r[6] + ' | Status: ' + r[13];
    }).join('\n');

  MailApp.sendEmail(cfg.managementEmail, 'Daily Haulage Enquiry Summary - ' + todayISO, body);
}

/**
 * Scheduled Follow-up Reminder (Trigger: Time-driven daily at 9:30 AM)
 */
function checkFollowUpReminders() {
  const cfg = getConfig_();
  if (!cfg.managementEmail) return;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_CUSTOMER_LEADS);
  if (!sheet || sheet.getLastRow() < 2) return;

  const todayISO = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, CUSTOMER_LEAD_HEADERS.length).getValues();
  const due = rows.filter(function (r) {
    return String(r[15]).indexOf(todayISO) === 0 && String(r[13]) !== 'Closed';
  });

  if (due.length > 0) {
    const body =
      'Follow-ups Due Today (' + todayISO + '):\n\n' +
      due.map(function (r) {
        return '- ' + r[0] + ' | ' + r[2] + ' (' + r[3] + ') | Assigned: ' + r[14];
      }).join('\n');
    MailApp.sendEmail(cfg.managementEmail, 'Daily Haulage Follow-up Reminders - ' + todayISO, body);
  }
}

function sendManagementEmailIfConfigured_(email, subject, body) {
  if (!email) return;
  MailApp.sendEmail(email, subject, body);
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
