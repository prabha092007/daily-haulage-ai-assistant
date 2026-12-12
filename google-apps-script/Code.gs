/**
 * Daily Haulage Transport & Logistics
 * Google Apps Script - Lead Database, Fleet Partners, Status Sync, Alerts & Daily Reports
 *
 * Spreadsheet Name: "Daily Haulage – Test Customer Lead Database"
 * Sheets:
 *   1. "Customer Leads"
 *   2. "Fleet Partner Enquiries"
 *   3. "Management Alerts"
 *
 * Deploy as Web App:
 *   Execute as: Me (Approved Daily Haulage account)
 *   Who has access: Anyone (protected via SHARED_SECRET in Script Properties)
 */

const SHEET_CUSTOMER_LEADS = 'Customer Leads';
const SHEET_FLEET_PARTNERS = 'Fleet Partner Enquiries';
const SHEET_ALERTS = 'Management Alerts';

const CUSTOMER_LEAD_HEADERS = [
  'Lead ID', 'Enquiry Date', 'Customer Name', 'Mobile Number', 'Email Address',
  'Company Name', 'Pickup Location', 'Delivery Location', 'Goods Type',
  'Approximate Weight', 'Vehicle Requirement', 'Trip Frequency', 'Required Date',
  'Remarks', 'Lead Source', 'Lead Status', 'Assigned Staff', 'Follow-up Date', 'Created At'
];

const FLEET_PARTNER_HEADERS = [
  'Fleet Partner ID', 'Partner Name', 'Mobile Number', 'Email Address', 'Company Name',
  'Vehicle Type', 'Number of Vehicles', 'Vehicle Registration Details', 'City',
  'Preferred Routes', 'Availability', 'Additional Details', 'Verification Status', 'Created At'
];

const ALERT_HEADERS = [
  'Alert ID', 'Timestamp', 'Type', 'Severity', 'Lead ID', 'Summary', 'Status'
];

function getConfig_() {
  const props = PropertiesService.getScriptProperties();
  return {
    managementEmail: props.getProperty('MANAGEMENT_EMAIL') || '',
    sharedSecret: props.getProperty('SHARED_SECRET') || ''
  };
}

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
    headerRange.setBackground('#082B4C');
    headerRange.setFontColor('#FFFFFF');
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function findRowByFirstCol_(sheet, targetId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2 || !targetId) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === String(targetId).trim()) {
      return i + 2;
    }
  }
  return -1;
}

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

function doGet(e) {
  return jsonResponse_({
    ok: true,
    service: 'Daily Haulage Google Sheets Bridge',
    timestamp: new Date().toISOString()
  });
}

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

    if (action === 'health') {
      return jsonResponse_({ ok: true, service: 'Daily Haulage Google Sheets Bridge' });
    }

    if (action === 'customer_lead') {
      const sheet = ensureSheet_(ss, SHEET_CUSTOMER_LEADS, CUSTOMER_LEAD_HEADERS);
      const leadId = payload['Lead ID'] || generateNextLeadId_(sheet);
      if (findRowByFirstCol_(sheet, leadId) !== -1) {
        return jsonResponse_({ ok: true, duplicate: true, leadId: leadId });
      }
      const todayISO = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
      const row = CUSTOMER_LEAD_HEADERS.map(function (col) {
        if (col === 'Lead ID') return leadId;
        if (col === 'Enquiry Date') return payload[col] || todayISO;
        return payload[col] || '';
      });
      sheet.appendRow(row);
      sendManagementEmailIfConfigured_(cfg.managementEmail, 'New Lead: ' + leadId, row.join(' | '));
      return jsonResponse_({ ok: true, leadId: leadId });
    }

    if (action === 'update_lead_status') {
      const sheet = ensureSheet_(ss, SHEET_CUSTOMER_LEADS, CUSTOMER_LEAD_HEADERS);
      const rowIdx = findRowByFirstCol_(sheet, payload['Lead ID']);
      if (rowIdx === -1) {
        return jsonResponse_({ ok: false, error: 'Lead ID not found in sheet' });
      }
      const statusCol = CUSTOMER_LEAD_HEADERS.indexOf('Lead Status') + 1;
      const staffCol = CUSTOMER_LEAD_HEADERS.indexOf('Assigned Staff') + 1;
      const followCol = CUSTOMER_LEAD_HEADERS.indexOf('Follow-up Date') + 1;
      const remarksCol = CUSTOMER_LEAD_HEADERS.indexOf('Remarks') + 1;
      if (payload['Lead Status'] !== undefined) sheet.getRange(rowIdx, statusCol).setValue(payload['Lead Status']);
      if (payload['Assigned Staff'] !== undefined) sheet.getRange(rowIdx, staffCol).setValue(payload['Assigned Staff']);
      if (payload['Follow-up Date'] !== undefined) sheet.getRange(rowIdx, followCol).setValue(payload['Follow-up Date']);
      if (payload['Remarks'] !== undefined) sheet.getRange(rowIdx, remarksCol).setValue(payload['Remarks']);
      return jsonResponse_({ ok: true, updatedLeadId: payload['Lead ID'] });
    }

    if (action === 'fleet_partner') {
      const sheet = ensureSheet_(ss, SHEET_FLEET_PARTNERS, FLEET_PARTNER_HEADERS);
      const partnerId = payload['Fleet Partner ID'] || ('FP-' + new Date().getTime());
      if (findRowByFirstCol_(sheet, partnerId) !== -1) {
        return jsonResponse_({ ok: true, duplicate: true, partnerId: partnerId });
      }
      const row = FLEET_PARTNER_HEADERS.map(function (col) {
        if (col === 'Fleet Partner ID') return partnerId;
        return payload[col] || '';
      });
      sheet.appendRow(row);
      sendManagementEmailIfConfigured_(
        cfg.managementEmail,
        'New Fleet Partner: ' + partnerId + ' (' + (payload['Partner Name'] || 'Partner') + ')',
        row.join(' | ')
      );
      return jsonResponse_({ ok: true, partnerId: partnerId });
    }

    if (action === 'update_partner_status') {
      const sheet = ensureSheet_(ss, SHEET_FLEET_PARTNERS, FLEET_PARTNER_HEADERS);
      const rowIdx = findRowByFirstCol_(sheet, payload['Fleet Partner ID']);
      if (rowIdx === -1) {
        return jsonResponse_({ ok: false, error: 'Fleet Partner ID not found in sheet' });
      }
      const statusCol = FLEET_PARTNER_HEADERS.indexOf('Verification Status') + 1;
      if (payload['Verification Status'] !== undefined) {
        sheet.getRange(rowIdx, statusCol).setValue(payload['Verification Status']);
      }
      return jsonResponse_({ ok: true, updatedPartnerId: payload['Fleet Partner ID'] });
    }

    if (action === 'management_alert') {
      const sheet = ensureSheet_(ss, SHEET_ALERTS, ALERT_HEADERS);
      const alertId = payload.id || ('ALT-' + new Date().getTime());
      if (findRowByFirstCol_(sheet, alertId) !== -1) {
        return jsonResponse_({ ok: true, duplicate: true, alertId: alertId });
      }
      const row = [
        alertId,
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
          '[URGENT] Daily Haulage Alert: ' + (payload.type || 'Escalation'),
          payload.summary || ''
        );
      }
      return jsonResponse_({ ok: true, alertId: alertId });
    }

    return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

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
      return '- ' + r[0] + ' | ' + r[2] + ' | ' + r[6] + ' -> ' + r[7] + ' | Status: ' + r[15];
    }).join('\n');

  MailApp.sendEmail(cfg.managementEmail, 'Daily Haulage Enquiry Summary - ' + todayISO, body);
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
