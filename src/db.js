const fs = require('node:fs');
const path = require('node:path');

const CUSTOMER_LEAD_COLUMNS = [
  'Lead ID',
  'Enquiry Date',
  'Customer Name',
  'Mobile Number',
  'Company Name',
  'Pickup Location',
  'Delivery Location',
  'Goods Type',
  'Approximate Weight',
  'Vehicle Requirement',
  'Required Date',
  'Remarks',
  'Lead Source',
  'Lead Status',
  'Assigned Staff',
  'Follow-up Date'
];

const FLEET_PARTNER_COLUMNS = [
  'Partner Name',
  'Mobile Number',
  'City',
  'Vehicle Type',
  'Number of Vehicles',
  'Vehicle Capacity',
  'Preferred Routes',
  'Availability',
  'Verification Status'
];

class LeadDatabase {
  constructor(options = {}) {
    this.dataDir = options.dataDir || path.join(__dirname, '..', 'data');
    this.leadsFile = path.join(this.dataDir, 'customer_leads.json');
    this.partnersFile = path.join(this.dataDir, 'fleet_partner_enquiries.json');
    this.alertsFile = path.join(this.dataDir, 'management_alerts.json');
    this.appsScriptUrl = options.appsScriptUrl ?? process.env.GOOGLE_APPS_SCRIPT_URL ?? '';
    this.appsScriptSecret = options.appsScriptSecret ?? process.env.APPS_SCRIPT_SECRET ?? '';
    this.managementWebhookUrl = options.managementWebhookUrl ?? process.env.MANAGEMENT_WEBHOOK_URL ?? '';
    this.fetchImpl = options.fetchImpl || globalThis.fetch;

    this._ensureDataFiles();
  }

  _ensureDataFiles() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    for (const file of [this.leadsFile, this.partnersFile, this.alertsFile]) {
      if (!fs.existsSync(file)) {
        fs.writeFileSync(file, '[]\n', 'utf8');
      }
    }
  }

  _readJson(filePath) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _writeJson(filePath, data) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  }

  getCustomerLeads() {
    return this._readJson(this.leadsFile);
  }

  getFleetPartners() {
    return this._readJson(this.partnersFile);
  }

  getManagementAlerts() {
    return this._readJson(this.alertsFile);
  }

  generateLeadId(dateObj = new Date()) {
    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    const dateStamp = `${yyyy}${mm}${dd}`;
    const leads = this.getCustomerLeads();
    const prefix = `DH-${dateStamp}-`;
    let maxSeq = 0;
    for (const row of leads) {
      const id = String(row['Lead ID'] || '');
      if (id.startsWith(prefix)) {
        const seq = Number.parseInt(id.slice(prefix.length), 10);
        if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  }

  formatDateISO(dateObj = new Date()) {
    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  addDaysISO(dateObj, days) {
    const copy = new Date(dateObj.getTime());
    copy.setDate(copy.getDate() + days);
    return this.formatDateISO(copy);
  }

  async saveCustomerLead(input) {
    const now = new Date();
    const leadId = input['Lead ID'] || this.generateLeadId(now);
    const enquiryDate = input['Enquiry Date'] || this.formatDateISO(now);
    const followUpDate = input['Follow-up Date'] || this.addDaysISO(now, 1);

    const record = {
      'Lead ID': leadId,
      'Enquiry Date': enquiryDate,
      'Customer Name': input['Customer Name'] || '',
      'Mobile Number': input['Mobile Number'] || '',
      'Company Name': input['Company Name'] || 'Individual / Not Specified',
      'Pickup Location': input['Pickup Location'] || '',
      'Delivery Location': input['Delivery Location'] || '',
      'Goods Type': input['Goods Type'] || '',
      'Approximate Weight': input['Approximate Weight'] || '',
      'Vehicle Requirement': input['Vehicle Requirement'] || '',
      'Required Date': input['Required Date'] || '',
      'Remarks': input['Remarks'] || '',
      'Lead Source': input['Lead Source'] || 'AI Web Chatbot (Test)',
      'Lead Status': input['Lead Status'] || 'New',
      'Assigned Staff': input['Assigned Staff'] || 'Pending Assignment',
      'Follow-up Date': followUpDate
    };

    const leads = this.getCustomerLeads();
    leads.push(record);
    this._writeJson(this.leadsFile, leads);

    const syncResult = await this._syncToGoogleSheets('customer_lead', record);

    return { record, syncResult };
  }

  async saveFleetPartner(input) {
    const record = {
      'Partner Name': input['Partner Name'] || '',
      'Mobile Number': input['Mobile Number'] || '',
      'City': input['City'] || '',
      'Vehicle Type': input['Vehicle Type'] || '',
      'Number of Vehicles': input['Number of Vehicles'] || '',
      'Vehicle Capacity': input['Vehicle Capacity'] || '',
      'Preferred Routes': input['Preferred Routes'] || '',
      'Availability': input['Availability'] || '',
      'Verification Status': input['Verification Status'] || 'Pending Verification (Test)'
    };

    const partners = this.getFleetPartners();
    partners.push(record);
    this._writeJson(this.partnersFile, partners);

    const syncResult = await this._syncToGoogleSheets('fleet_partner', record);

    return { record, syncResult };
  }

  async createManagementAlert({ type, summary, severity = 'normal', leadId = '', conversationId = '', details = null }) {
    const now = new Date();
    const alerts = this.getManagementAlerts();
    const dateStamp = this.formatDateISO(now).replaceAll('-', '');
    const id = `ALT-${dateStamp}-${String(alerts.length + 1).padStart(3, '0')}`;
    const alert = {
      id,
      timestamp: now.toISOString(),
      type,
      severity,
      summary,
      leadId,
      conversationId,
      details,
      status: 'Open'
    };

    alerts.unshift(alert);
    this._writeJson(this.alertsFile, alerts);

    await this._syncToGoogleSheets('management_alert', alert);
    await this._postWebhook(this.managementWebhookUrl, alert);

    return alert;
  }

  updateLeadStatus(leadId, updates) {
    const leads = this.getCustomerLeads();
    const idx = leads.findIndex((r) => r['Lead ID'] === leadId);
    if (idx === -1) return null;
    const allowed = ['Lead Status', 'Assigned Staff', 'Follow-up Date', 'Remarks'];
    for (const key of allowed) {
      if (updates[key] !== undefined) {
        leads[idx][key] = String(updates[key]);
      }
    }
    this._writeJson(this.leadsFile, leads);
    return leads[idx];
  }

  resolveAlert(alertId) {
    const alerts = this.getManagementAlerts();
    const idx = alerts.findIndex((a) => a.id === alertId);
    if (idx === -1) return null;
    alerts[idx].status = 'Resolved';
    this._writeJson(this.alertsFile, alerts);
    return alerts[idx];
  }

  configureIntegration({ appsScriptUrl, appsScriptSecret, managementWebhookUrl }) {
    if (typeof appsScriptUrl === 'string') this.appsScriptUrl = appsScriptUrl.trim();
    if (typeof appsScriptSecret === 'string') this.appsScriptSecret = appsScriptSecret.trim();
    if (typeof managementWebhookUrl === 'string') this.managementWebhookUrl = managementWebhookUrl.trim();
    return this.getIntegrationStatus();
  }

  getIntegrationStatus() {
    return {
      mode: this.appsScriptUrl ? 'google-sheets-connected' : 'local-test-database',
      googleSheetsConfigured: Boolean(this.appsScriptUrl),
      managementWebhookConfigured: Boolean(this.managementWebhookUrl),
      databaseName: 'Daily Haulage – Test Customer Lead Database'
    };
  }

  exportCsv(sheetType) {
    const isPartner = sheetType === 'fleet_partner';
    const columns = isPartner ? FLEET_PARTNER_COLUMNS : CUSTOMER_LEAD_COLUMNS;
    const rows = isPartner ? this.getFleetPartners() : this.getCustomerLeads();

    const escapeCell = (val) => {
      const str = String(val ?? '');
      if (/[",\r\n]/.test(str)) {
        return `"${str.replaceAll('"', '""')}"`;
      }
      return str;
    };

    const lines = [columns.map(escapeCell).join(',')];
    for (const row of rows) {
      lines.push(columns.map((col) => escapeCell(row[col])).join(','));
    }
    return lines.join('\r\n');
  }

  async _syncToGoogleSheets(action, payload) {
    if (!this.appsScriptUrl) {
      return {
        synced: false,
        mode: 'local-test-database',
        message: 'Saved to local Test Lead Database (Google Apps Script URL not yet connected).'
      };
    }

    try {
      const res = await this.fetchImpl(this.appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          secret: this.appsScriptSecret || undefined,
          payload
        })
      });
      const text = await res.text();
      if (!res.ok) {
        return {
          synced: false,
          mode: 'google-sheets-error',
          message: `Google Apps Script returned HTTP ${res.status}: ${text.slice(0, 200)}`
        };
      }
      return {
        synced: true,
        mode: 'google-sheets-connected',
        message: 'Synced to Google Sheets via Apps Script.'
      };
    } catch (err) {
      return {
        synced: false,
        mode: 'google-sheets-error',
        message: `Google Sheets sync failed (saved locally): ${err.message}`
      };
    }
  }

  async _postWebhook(url, payload) {
    if (!url) return false;
    try {
      await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return true;
    } catch {
      return false;
    }
  }
}

module.exports = {
  LeadDatabase,
  CUSTOMER_LEAD_COLUMNS,
  FLEET_PARTNER_COLUMNS
};
