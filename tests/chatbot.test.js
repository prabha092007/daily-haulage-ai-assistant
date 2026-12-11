const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { LeadDatabase, CUSTOMER_LEAD_COLUMNS, FLEET_PARTNER_COLUMNS } = require('../src/db');
const { ChatbotEngine } = require('../src/chatbot');
const { createServer } = require('../server');

function createTestContext(options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dh-test-'));
  const db = new LeadDatabase({ dataDir: tmpDir, ...options });
  const engine = new ChatbotEngine(db);
  return { tmpDir, db, engine };
}

test('1. Greets professionally as Daily Haulage AI Assistant and explains approved services', async () => {
  const { engine, tmpDir } = createTestContext();
  try {
    const welcome = engine.getWelcomePayload();
    assert.match(welcome.reply, /Daily Haulage AI Assistant/);
    assert.match(welcome.reply, /Daily Haulage Transport & Logistics/);

    const services = await engine.handleMessage(welcome.sessionId, 'Explain your transport services');
    assert.match(services.reply, /Full Truck Load \(FTL\)/);
    assert.match(services.reply, /Part Truck Load \(PTL\)/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('2. Strict guardrails never invent prices, availability, or timelines and alert management', async () => {
  const { db, engine, tmpDir } = createTestContext();
  try {
    const welcome = engine.getWelcomePayload();

    const priceRes = await engine.handleMessage(welcome.sessionId, 'How much price per km from Pune to Delhi?');
    assert.match(priceRes.reply, /cannot provide or estimate transport prices/i);
    assert.ok(priceRes.alert);

    const availRes = await engine.handleMessage(welcome.sessionId, 'Is a 20ft truck available right now?');
    assert.match(availRes.reply, /cannot confirm live vehicle availability/i);

    const etaRes = await engine.handleMessage(welcome.sessionId, 'How many days to deliver to Chennai?');
    assert.match(etaRes.reply, /cannot commit to or estimate exact delivery timelines/i);

    const complaintRes = await engine.handleMessage(welcome.sessionId, 'I have a complaint about a damaged shipment');
    assert.match(complaintRes.reply, /management team/i);
    assert.equal(complaintRes.alert.severity, 'high');

    assert.equal(db.getManagementAlerts().length, 4);
    assert.equal(db.getCustomerLeads().length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('3. Collects customer enquiry one question at a time, allows mid-flow FAQ & edit, confirms and saves with unique Lead ID', async () => {
  const { db, engine, tmpDir } = createTestContext();
  try {
    const { sessionId } = engine.getWelcomePayload();

    let res = await engine.handleMessage(sessionId, 'Make a transport enquiry');
    assert.equal(res.mode, 'collecting_customer');
    assert.match(res.reply, /full name/i);

    // Invalid phone test
    res = await engine.handleMessage(sessionId, 'Anita Verma');
    assert.match(res.reply, /mobile number/i);
    res = await engine.handleMessage(sessionId, '123');
    assert.match(res.reply, /valid mobile number/i);

    res = await engine.handleMessage(sessionId, '+91 98200 11223');
    assert.match(res.reply, /company or business name/i);

    res = await engine.handleMessage(sessionId, 'Verma Electricals');
    assert.match(res.reply, /pickup location/i);

    // Mid-flow FAQ interruption should answer AND re-ask pickup location
    res = await engine.handleMessage(sessionId, 'What vehicles do you support?');
    assert.match(res.reply, /Mini Trucks/i);
    assert.match(res.reply, /pickup location/i);

    res = await engine.handleMessage(sessionId, 'Pune, Maharashtra');
    assert.match(res.reply, /delivery location/i);

    res = await engine.handleMessage(sessionId, 'Ahmedabad, Gujarat');
    assert.match(res.reply, /type of goods/i);

    res = await engine.handleMessage(sessionId, 'Industrial Switchgear');
    assert.match(res.reply, /approximate weight/i);

    res = await engine.handleMessage(sessionId, '4.5 Tons');
    assert.match(res.reply, /vehicle requirement/i);

    res = await engine.handleMessage(sessionId, '19ft Closed Container');
    assert.match(res.reply, /required pickup date/i);

    res = await engine.handleMessage(sessionId, '2026-12-18');
    assert.match(res.reply, /remarks/i);

    res = await engine.handleMessage(sessionId, 'Needs tail-lift loading');
    assert.equal(res.mode, 'confirming_customer');
    assert.match(res.reply, /Transport Enquiry Summary/i);
    assert.match(res.reply, /Pune, Maharashtra/);

    // Edit Delivery Location before confirming
    res = await engine.handleMessage(sessionId, 'Edit Delivery Location');
    assert.match(res.reply, /updated \*\*Delivery Location\*\*/i);
    res = await engine.handleMessage(sessionId, 'Surat, Gujarat');
    assert.equal(res.mode, 'confirming_customer');
    assert.match(res.reply, /Surat, Gujarat/);

    // Confirm and save
    res = await engine.handleMessage(sessionId, 'Confirm');
    assert.equal(res.mode, 'completed');
    assert.ok(res.savedLead);
    assert.match(res.savedLead['Lead ID'], /^DH-\d{8}-001$/);
    assert.equal(res.savedLead['Lead Status'], 'New');
    assert.equal(res.savedLead['Delivery Location'], 'Surat, Gujarat');

    const leads = db.getCustomerLeads();
    assert.equal(leads.length, 1);
    for (const col of CUSTOMER_LEAD_COLUMNS) {
      assert.ok(Object.hasOwn(leads[0], col), `Missing column ${col}`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('4. Handles incomplete enquiries without polluting Customer Leads and notifies management if contact captured', async () => {
  const { db, engine, tmpDir } = createTestContext();
  try {
    const { sessionId } = engine.getWelcomePayload();
    await engine.handleMessage(sessionId, 'Make a transport enquiry');
    await engine.handleMessage(sessionId, 'Karan Malhotra');
    await engine.handleMessage(sessionId, '9811122233');
    const cancelRes = await engine.handleMessage(sessionId, 'cancel');

    assert.equal(cancelRes.mode, 'incomplete');
    assert.equal(db.getCustomerLeads().length, 0);
    assert.equal(db.getManagementAlerts().length, 1);
    assert.match(db.getManagementAlerts()[0].type, /Incomplete Enquiry/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('5. Fleet partner enquiry saves to Sheet 2 and syncs to Apps Script webhook when configured', async () => {
  const postedPayloads = [];
  const mockFetch = async (url, init) => {
    postedPayloads.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, text: async () => '{"ok":true}' };
  };

  const { db, engine, tmpDir } = createTestContext({
    appsScriptUrl: 'https://script.google.com/macros/s/test-deployment/exec',
    fetchImpl: mockFetch
  });

  try {
    const { sessionId } = engine.getWelcomePayload();
    await engine.handleMessage(sessionId, 'Register as a fleet partner');
    await engine.handleMessage(sessionId, 'Suresh Logistics');
    await engine.handleMessage(sessionId, '9988776655');
    await engine.handleMessage(sessionId, 'Nagpur');
    await engine.handleMessage(sessionId, '20ft Closed Container');
    await engine.handleMessage(sessionId, '4');
    await engine.handleMessage(sessionId, '10 Tons');
    await engine.handleMessage(sessionId, 'Nagpur - Mumbai - Pune');
    const summary = await engine.handleMessage(sessionId, 'Immediate');
    assert.equal(summary.mode, 'confirming_partner');

    const confirmed = await engine.handleMessage(sessionId, 'Confirm');
    assert.equal(confirmed.mode, 'completed');
    assert.equal(confirmed.syncResult.synced, true);

    const partners = db.getFleetPartners();
    assert.equal(partners.length, 1);
    for (const col of FLEET_PARTNER_COLUMNS) {
      assert.ok(Object.hasOwn(partners[0], col), `Missing column ${col}`);
    }
    assert.ok(postedPayloads.some((p) => p.body.action === 'fleet_partner'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6. HTTP handler serves UI, API routes, and CSV exports cleanly', async () => {
  const { Readable } = require('node:stream');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dh-http-'));
  const db = new LeadDatabase({ dataDir: tmpDir });
  const { handler } = createServer({ db });

  function invoke(method, url, bodyObj = null) {
    return new Promise((resolve, reject) => {
      const payload = bodyObj ? JSON.stringify(bodyObj) : '';
      const req = Readable.from(payload ? [payload] : []);
      req.method = method;
      req.url = url;
      req.headers = { host: 'localhost:3000' };

      const chunks = [];
      let statusCode = 200;
      let headers = {};
      const res = {
        writeHead(code, hdrs = {}) {
          statusCode = code;
          headers = hdrs;
        },
        end(data) {
          if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
          resolve({ statusCode, headers, body: Buffer.concat(chunks).toString('utf8') });
        }
      };
      Promise.resolve(handler(req, res)).catch(reject);
    });
  }

  try {
    const healthRes = await invoke('GET', '/api/health');
    assert.equal(healthRes.statusCode, 200);
    assert.equal(JSON.parse(healthRes.body).ok, true);

    const htmlRes = await invoke('GET', '/');
    assert.equal(htmlRes.statusCode, 200);
    assert.match(htmlRes.body, /Daily Haulage AI Assistant/);

    const welcomeRes = await invoke('POST', '/api/chat/welcome', {});
    assert.equal(welcomeRes.statusCode, 200);
    const welcome = JSON.parse(welcomeRes.body);
    assert.ok(welcome.sessionId);

    const csvRes = await invoke('GET', '/api/export/customer_leads');
    assert.equal(csvRes.statusCode, 200);
    assert.match(csvRes.body, /Lead ID,Enquiry Date,Customer Name/);

    // Phase 2: Official Daily Haulage logo & UI assets
    const logoRes = await invoke('GET', '/images/daily-haulage-logo.png');
    assert.equal(logoRes.statusCode, 200);
    assert.equal(logoRes.headers['Content-Type'], 'image/png');

    const logoMatches = htmlRes.body.match(/\/images\/daily-haulage-logo\.png/g) || [];
    assert.ok(logoMatches.length >= 5, 'Expected official logo in loading, header, welcome, sidebar, and login');
    assert.match(htmlRes.body, /id="loadingScreen"/);
    assert.match(htmlRes.body, /id="loginModal"/);
    assert.match(htmlRes.body, /class="admin-sidebar"/);

    const cssRes = await invoke('GET', '/styles.css');
    assert.equal(cssRes.statusCode, 200);
    assert.match(cssRes.body, /#082B4C/i);
    assert.match(cssRes.body, /#061D38/i);
    assert.match(cssRes.body, /#F5A000/i);
    assert.match(cssRes.body, /prefers-reduced-motion:\s*reduce/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
