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
    assert.match(res.reply, /valid 10-digit Indian mobile number/i);

    res = await engine.handleMessage(sessionId, '+91 98200 11223');
    assert.match(res.reply, /email address/i);

    // Invalid email test then valid email
    res = await engine.handleMessage(sessionId, 'not-an-email');
    assert.match(res.reply, /valid email address/i);
    res = await engine.handleMessage(sessionId, 'anita@verma.example');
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
    assert.match(res.reply, /goods or material/i);

    res = await engine.handleMessage(sessionId, 'Industrial Switchgear');
    assert.match(res.reply, /approximate load weight/i);

    res = await engine.handleMessage(sessionId, '4.5 Tons');
    assert.match(res.reply, /preferred vehicle type/i);

    // Reject generic "truck" and accept exact option
    res = await engine.handleMessage(sessionId, 'truck');
    assert.match(res.reply, /supported vehicle options/i);
    res = await engine.handleMessage(sessionId, '20 ft container');
    assert.match(res.reply, /trip frequency/i);

    res = await engine.handleMessage(sessionId, 'Weekly');
    assert.match(res.reply, /required pickup date/i);

    res = await engine.handleMessage(sessionId, '2026-12-18');
    assert.match(res.reply, /additional requirements/i);

    res = await engine.handleMessage(sessionId, 'Needs tail-lift loading');
    assert.equal(res.mode, 'confirming_customer');
    assert.match(res.reply, /Transport Enquiry Request Summary/i);
    assert.match(res.reply, /Pune, Maharashtra/);
    assert.match(res.reply, /not a confirmed booking/i);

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
    await engine.handleMessage(sessionId, 'suresh@fleet.example');
    await engine.handleMessage(sessionId, 'Suresh Fleet Pvt Ltd');
    await engine.handleMessage(sessionId, '20 ft container');
    await engine.handleMessage(sessionId, '4');
    await engine.handleMessage(sessionId, 'MH-31-AB-4455');
    await engine.handleMessage(sessionId, 'Nagpur');
    await engine.handleMessage(sessionId, 'Nagpur - Mumbai - Pune');
    await engine.handleMessage(sessionId, 'Immediate');
    const summary = await engine.handleMessage(sessionId, 'National permit');
    assert.equal(summary.mode, 'confirming_partner');

    const confirmed = await engine.handleMessage(sessionId, 'Confirm');
    assert.equal(confirmed.mode, 'completed');
    assert.equal(confirmed.syncResult.synced, true);
    assert.match(confirmed.savedPartner['Fleet Partner ID'], /^FP-\d{8}-001$/);
    assert.match(confirmed.reply, /does not guarantee business/i);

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
  const { handler, auth } = createServer({ db });

  function invoke(method, url, bodyObj = null, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
      const payload = bodyObj ? JSON.stringify(bodyObj) : '';
      const req = Readable.from(payload ? [payload] : []);
      req.method = method;
      req.url = url;
      req.headers = { host: 'localhost:3000', ...extraHeaders };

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

    // Unauthenticated export must be blocked (401); authenticated staff export succeeds (200)
    const unauthCsvRes = await invoke('GET', '/api/export/customer_leads');
    assert.equal(unauthCsvRes.statusCode, 401);

    const staffAuth = auth.login('admin@dailyhaulage.example', 'DH-Admin-Test');
    const csvRes = await invoke('GET', '/api/export/customer_leads', null, {
      authorization: `Bearer ${staffAuth.token}`
    });
    assert.equal(csvRes.statusCode, 200);
    assert.match(csvRes.body, /Lead ID,Enquiry Date,Customer Name,Mobile Number,Email Address/);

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

    // Phase 3: 3D AI Avatar UI & CSS states
    const avatarJsRes = await invoke('GET', '/avatar.js');
    assert.equal(avatarJsRes.statusCode, 200);
    assert.match(htmlRes.body, /id="avatarStage"/);
    assert.match(htmlRes.body, /id="avatarWaveformBars"/);
    assert.match(htmlRes.body, /id="voiceListenBtn"/);
    assert.match(htmlRes.body, /id="speakLastBtn"/);
    assert.match(htmlRes.body, /src="\/avatar\.js"/);

    for (const s of ['IDLE', 'LISTENING', 'PROCESSING', 'SPEAKING', 'ERROR']) {
      assert.match(cssRes.body, new RegExp(`data-state="${s}"`));
    }

    // Phase 4: Language selector UI & session restore endpoint
    assert.match(htmlRes.body, /id="languageSelect"/);
    assert.match(htmlRes.body, /value="auto"/);
    assert.match(htmlRes.body, /value="en"/);
    assert.match(htmlRes.body, /value="ta"/);

    const sessionRes = await invoke('GET', `/api/chat/session/${encodeURIComponent(welcome.sessionId)}`);
    assert.equal(sessionRes.statusCode, 200);
    const sessionData = JSON.parse(sessionRes.body);
    assert.equal(sessionData.sessionId, welcome.sessionId);
    assert.ok(Array.isArray(sessionData.history) && sessionData.history.length >= 1);

    const langRes = await invoke('POST', '/api/chat/language', {
      sessionId: welcome.sessionId,
      languagePreference: 'ta'
    });
    assert.equal(langRes.statusCode, 200);
    assert.equal(JSON.parse(langRes.body).language, 'ta');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('7. Phase 3 AvatarController manages all 5 states, notifications, and validation', () => {
  const { AVATAR_STATES, AvatarController } = require('../public/avatar');
  const observed = [];
  const controller = new AvatarController({
    onChange: (meta) => observed.push(meta)
  });

  assert.equal(controller.getState(), AVATAR_STATES.IDLE);

  controller.setState('LISTENING');
  controller.setState('PROCESSING');
  controller.setState('SPEAKING');
  controller.setState('ERROR', 'Network timeout');

  assert.deepEqual(
    observed.map((m) => m.state),
    ['LISTENING', 'PROCESSING', 'SPEAKING', 'ERROR']
  );
  assert.equal(controller.getMeta().description, 'Network timeout');

  controller.reset();
  assert.equal(controller.getState(), 'IDLE');

  assert.throws(() => controller.setState('UNKNOWN_STATE'), /Invalid avatar state/);
});

test('8. Phase 4 automatic language detection covers English, Tamil script, Tanglish, and neutral preservation', () => {
  const { detectLanguage } = require('../src/language');

  assert.equal(detectLanguage('I need a truck from Chennai to Pune', 'auto', 'en'), 'en');
  assert.equal(detectLanguage('எனக்கு ஒரு லாரி வேண்டும்', 'auto', 'en'), 'ta');
  assert.equal(detectLanguage('Enakku truck venum', 'auto', 'en'), 'tanglish');

  // Neutral digits/city preserve prior session language in auto mode
  assert.equal(detectLanguage('9876543210', 'auto', 'ta'), 'ta');
  assert.equal(detectLanguage('Madurai', 'auto', 'tanglish'), 'tanglish');

  // Explicit language selector overrides detection
  assert.equal(detectLanguage('I need a truck', 'ta', 'en'), 'ta');
  assert.equal(detectLanguage('எனக்கு லாரி வேண்டும்', 'en', 'ta'), 'en');
});

test('9. Phase 4 Tamil & Tanglish conversations, guardrails, confirmations, and persistent history', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dh-bilingual-'));
  try {
    const db1 = new LeadDatabase({ dataDir: tmpDir });
    const engine1 = new ChatbotEngine(db1);

    // Tamil script flow + guardrail + Tamil confirmation
    const { sessionId: taSession } = engine1.getWelcomePayload();
    let res = await engine1.handleMessage(taSession, 'எனக்கு ஒரு லாரி வேண்டும்');
    assert.equal(res.language, 'ta');
    assert.equal(res.mode, 'collecting_customer');
    assert.match(res.reply, /முழு பெயர்/);

    res = await engine1.handleMessage(taSession, 'கார்த்திக்');
    assert.equal(res.language, 'ta');
    assert.match(res.reply, /கைபேசி எண்/);

    // Tamil pricing guardrail mid-flow
    res = await engine1.handleMessage(taSession, 'வாடகை விலை எவ்வளவு?');
    assert.equal(res.language, 'ta');
    assert.match(res.reply, /மதிப்பிடவோ கூறவோ முடியாது/);
    assert.ok(res.alert);

    // Complete 12-step Tamil enquiry & confirm with Tamil keyword 'உறுதி'
    await engine1.handleMessage(taSession, '9840011223');
    await engine1.handleMessage(taSession, 'தவிர்');
    await engine1.handleMessage(taSession, 'தவிர்');
    await engine1.handleMessage(taSession, 'சென்னை');
    await engine1.handleMessage(taSession, 'கோயம்புத்தூர்');
    await engine1.handleMessage(taSession, 'இயந்திரங்கள்');
    await engine1.handleMessage(taSession, '5 Tons');
    await engine1.handleMessage(taSession, '20 ft container');
    await engine1.handleMessage(taSession, 'ஒருமுறை');
    await engine1.handleMessage(taSession, 'நாளை');
    res = await engine1.handleMessage(taSession, 'இல்லை');
    assert.equal(res.mode, 'confirming_customer');
    res = await engine1.handleMessage(taSession, 'உறுதி');
    assert.equal(res.mode, 'completed');
    assert.ok(res.savedLead);
    assert.match(res.reply, /உறுதிப்படுத்தப்பட்டு சேமிக்கப்பட்டது/);

    // Tanglish flow + cancel with 'Vendam'
    const { sessionId: tgSession } = engine1.getWelcomePayload();
    res = await engine1.handleMessage(tgSession, 'Enakku truck venum');
    assert.equal(res.language, 'tanglish');
    assert.equal(res.mode, 'collecting_customer');
    res = await engine1.handleMessage(tgSession, 'Vendam');
    assert.equal(res.mode, 'incomplete');
    assert.equal(res.language, 'tanglish');

    // Simulate server restart: new ChatbotEngine loads persisted history from disk
    const db2 = new LeadDatabase({ dataDir: tmpDir });
    const engine2 = new ChatbotEngine(db2);
    const restored = engine2.getSession(taSession);
    assert.ok(restored);
    assert.equal(restored.mode, 'completed');
    assert.equal(restored.language, 'ta');
    assert.ok(restored.history.length >= 10);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('10. Phase 4 LlmService uses backend credentials securely and falls back cleanly on absence/error', async () => {
  const { LlmService } = require('../src/llm');
  const kb = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'company-kb.json'), 'utf8'));

  // Without credentials -> rule-based fallback
  const unconfigured = new LlmService({ provider: 'none' });
  assert.equal(unconfigured.isConfigured(), false);
  assert.deepEqual(unconfigured.getStatus(), { llmConfigured: false, llmProvider: 'none' });
  const fallback = await unconfigured.polishApprovedReply({
    userMessage: 'Tell me about services',
    baseReply: 'Approved services summary',
    language: 'en',
    kb
  });
  assert.equal(fallback.providerUsed, 'rule-based-fallback');
  assert.equal(fallback.text, 'Approved services summary');

  // With valid OpenAI config -> uses backend fetch; key never leaks in status
  const configured = new LlmService({
    provider: 'openai',
    openaiKey: 'sk-test-secret-do-not-expose',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'Polished Tamil/English KB reply' } }] })
    })
  });
  assert.equal(configured.isConfigured(), true);
  assert.equal(JSON.stringify(configured.getStatus()).includes('sk-test'), false);
  const polished = await configured.polishApprovedReply({
    userMessage: 'Services?',
    baseReply: 'Approved services summary',
    language: 'tanglish',
    kb
  });
  assert.equal(polished.providerUsed, 'openai');
  assert.equal(polished.text, 'Polished Tamil/English KB reply');

  // On upstream API failure -> seamless fallback
  const failing = new LlmService({
    provider: 'gemini',
    geminiKey: 'gm-test-secret',
    fetchImpl: async () => ({ ok: false, status: 503 })
  });
  const recovered = await failing.polishApprovedReply({
    userMessage: 'Services?',
    baseReply: 'Safe fallback text',
    language: 'ta',
    kb
  });
  assert.equal(recovered.providerUsed, 'rule-based-fallback');
  assert.equal(recovered.text, 'Safe fallback text');
});

test('11. Phase 5 NeuralTtsService handles missing credentials, provider synthesis, and fallback on error', async () => {
  const { NeuralTtsService } = require('../src/tts');

  const unconfigured = new NeuralTtsService({ provider: 'none' });
  assert.equal(unconfigured.isConfigured(), false);
  assert.equal(unconfigured.getStatus().fallbackActive, true);
  assert.equal(unconfigured.getStatus().ttsProvider, 'browser-fallback');

  const fb = await unconfigured.synthesize({ text: '**Hello** customer', language: 'en', speed: 1.2 });
  assert.equal(fb.ok, true);
  assert.equal(fb.fallback, true);
  assert.equal(fb.provider, 'browser-fallback');

  const configured = new NeuralTtsService({
    provider: 'elevenlabs',
    elevenLabsKey: 'el-secret-do-not-expose',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => Buffer.from('FAKE_MP3_BYTES')
    })
  });
  assert.equal(configured.isConfigured(), true);
  assert.equal(JSON.stringify(configured.getStatus()).includes('el-secret'), false);
  const neural = await configured.synthesize({ text: 'வணக்கம்', language: 'ta', speed: 1.1 });
  assert.equal(neural.fallback, false);
  assert.equal(neural.provider, 'elevenlabs');
  assert.equal(neural.mimeType, 'audio/mpeg');
  assert.ok(neural.audioBase64);

  const failing = new NeuralTtsService({
    provider: 'openai',
    openaiKey: 'sk-test-secret',
    fetchImpl: async () => ({ ok: false, status: 500 })
  });
  const recovered = await failing.synthesize({ text: 'Test reply', language: 'en' });
  assert.equal(recovered.fallback, true);
  assert.equal(recovered.provider, 'browser-fallback');
});

test('12. Phase 5 VoiceAssistantController validates speed, mute, locale, and error mapping', () => {
  const { VoiceAssistantController, resolveRecognitionLocale, mapSpeechError } = require('../public/voice');
  const events = [];
  const ctrl = new VoiceAssistantController({
    onStateChange: (s) => events.push(s)
  });

  assert.equal(ctrl.setSpeed(2.5), 1.5);
  assert.equal(ctrl.setSpeed(0.2), 0.75);
  assert.equal(ctrl.setSpeed(1.15), 1.15);

  assert.equal(ctrl.getProviderDisplayLabel(), 'Browser Fallback Voice');
  ctrl.setNeuralStatus({ neuralTtsConfigured: true, ttsProvider: 'elevenlabs', fallbackActive: false });
  assert.equal(ctrl.getProviderDisplayLabel(), 'Neural TTS (elevenlabs)');

  assert.equal(resolveRecognitionLocale('auto', 'ta'), 'ta-IN');
  assert.equal(resolveRecognitionLocale('auto', 'en'), 'en-IN');
  assert.equal(resolveRecognitionLocale('ta-IN', 'en'), 'ta-IN');

  assert.match(mapSpeechError('not-allowed'), /permission denied/i);
  assert.match(mapSpeechError('unsupported'), /not supported/i);

  ctrl.setMuted(true);
  assert.equal(ctrl.muted, true);
  assert.ok(events.length >= 4);
});

test('13. Phase 5 AgentAssistant & Auth enforce role permissions, protect customer data, and support HTTP voice endpoints', async () => {
  const { Readable } = require('node:stream');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dh-agent-'));
  const db = new LeadDatabase({ dataDir: tmpDir });
  await db.saveCustomerLead({
    'Customer Name': 'Arun Kumar',
    'Mobile Number': '+91 98400 77889',
    'Pickup Location': 'Chennai',
    'Delivery Location': 'Madurai',
    'Goods Type': 'Auto Parts',
    'Approximate Weight': '3 Tons',
    'Vehicle Requirement': '19ft Closed Container',
    'Required Date': '2026-12-20'
  });
  const leads = db.getCustomerLeads();
  const leadId = leads[0]['Lead ID'];

  const { handler, auth } = createServer({ db });

  function invoke(method, url, bodyObj = null, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
      const payload = bodyObj ? JSON.stringify(bodyObj) : '';
      const req = Readable.from(payload ? [payload] : []);
      req.method = method;
      req.url = url;
      req.headers = { host: 'localhost:3000', ...extraHeaders };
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
    // 1. Voice endpoints & Phase 5 UI elements
    const voiceStatus = await invoke('GET', '/api/voice/status');
    assert.equal(voiceStatus.statusCode, 200);
    assert.equal(JSON.parse(voiceStatus.body).ttsProvider, 'browser-fallback');

    const ttsRes = await invoke('POST', '/api/voice/tts', { text: 'Hello Daily Haulage', language: 'en', speed: 1.1 });
    assert.equal(ttsRes.statusCode, 200);
    assert.equal(JSON.parse(ttsRes.body).fallback, true);

    const html = (await invoke('GET', '/')).body;
    for (const id of ['voicePauseBtn', 'voiceStopBtn', 'voiceMuteBtn', 'voiceSelect', 'voiceSpeedRange', 'voiceTranscriptNotice', 'tab-agent', 'agentQueryInput']) {
      assert.match(html, new RegExp(`id="${id}"`), `Missing Phase 5 element #${id}`);
    }

    // 2. Unauthorized agent query must be rejected (403)
    const unauth = await invoke('POST', '/api/agent/query', { query: `Find ${leadId}` });
    assert.equal(unauth.statusCode, 403);

    // 3. Viewer role sees masked mobile number (customer data protection)
    const viewerLogin = auth.login('viewer@dailyhaulage.example', 'DH-Viewer-Test');
    assert.equal(viewerLogin.ok, true);
    const viewerRes = await invoke(
      'POST',
      '/api/agent/query',
      { query: `Find ${leadId}` },
      { authorization: `Bearer ${viewerLogin.token}` }
    );
    assert.equal(viewerRes.statusCode, 200);
    const viewerBody = JSON.parse(viewerRes.body);
    assert.equal(viewerBody.restrictedFieldsMasked, true);
    assert.equal(viewerBody.reply.includes('98400'), false);
    assert.match(viewerBody.reply, /\*\*\*\*\*\*7889/);

    // 4. Staff / Admin role sees full lead details & supports Tamil queries
    const staffLogin = await invoke('POST', '/api/auth/login', {
      email: 'ops@dailyhaulage.example',
      password: 'DH-Staff-Test'
    });
    assert.equal(staffLogin.statusCode, 200);
    const staffToken = JSON.parse(staffLogin.body).token;

    const staffRes = await invoke(
      'POST',
      '/api/agent/query',
      { query: `Find ${leadId}` },
      { authorization: `Bearer ${staffToken}` }
    );
    assert.equal(staffRes.statusCode, 200);
    assert.match(JSON.parse(staffRes.body).reply, /\+91 98400 77889/);

    const tamilAgentRes = await invoke(
      'POST',
      '/api/agent/query',
      { query: 'இன்றைய புதிய விசாரணைகள்' },
      { authorization: `Bearer ${staffToken}` }
    );
    assert.equal(tamilAgentRes.statusCode, 200);
    assert.equal(JSON.parse(tamilAgentRes.body).language, 'ta');
    assert.match(JSON.parse(tamilAgentRes.body).reply, /வாடிக்கையாளர் விசாரணைகள்/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('14. Phase 6 natural route extraction (EN/TA/Tanglish), weight conversion, capacity flag, and back navigation', async () => {
  const { parseAndNormalizeWeight, extractRouteFromMessage } = require('../src/validation');

  // Weight conversions & guardrails
  assert.equal(parseAndNormalizeWeight('500').reason, 'missing_unit');
  assert.equal(parseAndNormalizeWeight('-5 tons').reason, 'non_positive');
  const kgRes = parseAndNormalizeWeight('500 kg');
  assert.equal(kgRes.valid, true);
  assert.equal(kgRes.tons, 0.5);
  assert.equal(kgRes.requiresCapacityReview, false);
  const heavyRes = parseAndNormalizeWeight('30 tons');
  assert.equal(heavyRes.valid, true);
  assert.equal(heavyRes.requiresCapacityReview, true);

  // Route extraction across EN / TA / Tanglish
  assert.deepEqual(extractRouteFromMessage('I need a truck from Coimbatore to Chennai.'), {
    pickup: 'Coimbatore',
    delivery: 'Chennai'
  });
  assert.deepEqual(extractRouteFromMessage('எனக்கு கோயம்புத்தூரிலிருந்து சென்னைக்கு லாரி வேண்டும்.'), {
    pickup: 'கோயம்புத்தூர்',
    delivery: 'சென்னை'
  });
  assert.deepEqual(extractRouteFromMessage('Enakku Coimbatore la irundhu Chennai ku truck venum.'), {
    pickup: 'Coimbatore',
    delivery: 'Chennai'
  });

  // End-to-end route pre-fill + back navigation + heavy capacity alert
  const { db, engine, tmpDir } = createTestContext();
  try {
    const { sessionId } = engine.getWelcomePayload();
    let res = await engine.handleMessage(sessionId, 'I need a truck from Coimbatore to Chennai.');
    assert.equal(res.mode, 'collecting_customer');
    assert.equal(res.draft['Pickup Location'], 'Coimbatore');
    assert.equal(res.draft['Delivery Location'], 'Chennai');

    await engine.handleMessage(sessionId, 'Priya S');
    res = await engine.handleMessage(sessionId, 'back');
    assert.match(res.reply, /full name/i);
    await engine.handleMessage(sessionId, 'Priya Subramanian');
    await engine.handleMessage(sessionId, '9842211000');
    await engine.handleMessage(sessionId, 'skip');
    res = await engine.handleMessage(sessionId, 'skip');
    // Pickup & Delivery already filled -> advances straight to Goods Type!
    assert.match(res.reply, /goods or material/i);

    await engine.handleMessage(sessionId, 'Steel Coils');
    // Unit-less weight rejected then valid heavy weight accepted
    res = await engine.handleMessage(sessionId, '28');
    assert.match(res.reply, /unit/i);
    await engine.handleMessage(sessionId, '28 tons');
    await engine.handleMessage(sessionId, '40 ft container');
    await engine.handleMessage(sessionId, 'Monthly');
    await engine.handleMessage(sessionId, '2026-12-25');
    res = await engine.handleMessage(sessionId, 'none');
    assert.equal(res.mode, 'confirming_customer');

    res = await engine.handleMessage(sessionId, 'Confirm');
    assert.equal(res.mode, 'completed');
    assert.equal(res.savedLead['Capacity Review Required'], true);
    assert.ok(db.getManagementAlerts().some((a) => a.type === 'Capacity Review Required'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('15. Phase 6 prevents duplicate lead & fleet partner submissions and preserves legacy records', async () => {
  const { db, tmpDir } = createTestContext();
  try {
    // Seed a legacy record missing newer Phase 6 columns
    fs.writeFileSync(
      path.join(tmpDir, 'customer_leads.json'),
      JSON.stringify([{ 'Lead ID': 'DH-20261201-001', 'Customer Name': 'Legacy User', 'Mobile Number': '+91 98000 00001' }]),
      'utf8'
    );
    const normalized = db.getCustomerLeads();
    assert.equal(normalized[0]['Lead ID'], 'DH-20261201-001');
    assert.equal(normalized[0]['Email Address'], 'Not Provided');
    assert.equal(normalized[0]['Trip Frequency'], 'One-time');

    const leadInput = {
      'Customer Name': 'Deepak Raj',
      'Mobile Number': '9845012345',
      'Pickup Location': 'Salem',
      'Delivery Location': 'Bengaluru',
      'Goods Type': 'Textiles',
      'Approximate Weight': '2 Tons',
      'Vehicle Requirement': '1–7 ton LCV',
      'Trip Frequency': 'One-time',
      'Required Date': '2026-12-22'
    };
    const first = await db.saveCustomerLead(leadInput);
    assert.equal(first.duplicate, false);
    const second = await db.saveCustomerLead(leadInput);
    assert.equal(second.duplicate, true);
    assert.equal(second.record['Lead ID'], first.record['Lead ID']);
    assert.equal(db.getCustomerLeads().length, 2); // 1 legacy + 1 new, no duplicate!

    const partnerInput = {
      'Partner Name': 'Murugan Transport',
      'Mobile Number': '9894011223',
      'Vehicle Type': 'Tipper',
      'Number of Vehicles': '2',
      'Vehicle Registration Details': 'TN-30-AA-9090',
      'City': 'Salem',
      'Preferred Routes': 'Salem - Hosur',
      'Availability': 'Immediate'
    };
    const p1 = await db.saveFleetPartner(partnerInput);
    assert.equal(p1.duplicate, false);
    const p2 = await db.saveFleetPartner(partnerInput);
    assert.equal(p2.duplicate, true);
    assert.equal(db.getFleetPartners().length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('16. Phase 6 secures admin endpoints, filters leads/partners, updates statuses, adds internal notes, and exports CSV', async () => {
  const { Readable } = require('node:stream');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dh-admin-'));
  const db = new LeadDatabase({ dataDir: tmpDir });
  const { record: lead } = await db.saveCustomerLead({
    'Customer Name': 'Kavitha Nair',
    'Mobile Number': '9847055667',
    'Email Address': 'kavitha@nair.example',
    'Pickup Location': 'Kochi',
    'Delivery Location': 'Coimbatore',
    'Goods Type': 'Spices',
    'Approximate Weight': '3 Tons',
    'Vehicle Requirement': '20 ft container',
    'Trip Frequency': 'Weekly',
    'Required Date': '2026-12-28'
  });
  const { record: partner } = await db.saveFleetPartner({
    'Partner Name': 'Kovai Carriers',
    'Mobile Number': '9843011223',
    'Vehicle Type': '20 ft container',
    'Number of Vehicles': '3',
    'Vehicle Registration Details': 'TN-37-CC-7788',
    'City': 'Coimbatore',
    'Preferred Routes': 'Coimbatore - Kochi',
    'Availability': 'Weekdays'
  });

  const { handler, auth } = createServer({ db });

  function invoke(method, url, bodyObj = null, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
      const payload = bodyObj ? JSON.stringify(bodyObj) : '';
      const req = Readable.from(payload ? [payload] : []);
      req.method = method;
      req.url = url;
      req.headers = { host: 'localhost:3000', ...extraHeaders };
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
    // Unauthenticated admin reads & writes rejected (401)
    assert.equal((await invoke('GET', '/api/leads')).statusCode, 401);
    assert.equal((await invoke('GET', '/api/partners')).statusCode, 401);
    assert.equal((await invoke('PATCH', `/api/leads/${lead['Lead ID']}`, { 'Lead Status': 'Qualified' })).statusCode, 401);

    // Viewer can read masked PII only and cannot write (403)
    const viewerToken = auth.login('v@dh.example', 'DH-Viewer-Test').token;
    const viewerLeads = await invoke('GET', '/api/leads', null, { authorization: `Bearer ${viewerToken}` });
    assert.equal(viewerLeads.statusCode, 200);
    const vLead = JSON.parse(viewerLeads.body).leads[0];
    assert.equal(vLead['Mobile Number'], '******5667');
    assert.equal(vLead['Email Address'], '***@***');
    assert.equal(Object.hasOwn(vLead, 'Internal Notes'), false);
    assert.equal(
      (await invoke('PATCH', `/api/leads/${lead['Lead ID']}`, { 'Lead Status': 'Qualified' }, { authorization: `Bearer ${viewerToken}` })).statusCode,
      403
    );

    // Staff/Admin can search, filter, update status, add internal notes, approve partner, and export CSV
    const adminToken = auth.login('admin@dh.example', 'DH-Admin-Test').token;
    const searchRes = await invoke('GET', '/api/leads?q=Kochi&status=New', null, { authorization: `Bearer ${adminToken}` });
    assert.equal(searchRes.statusCode, 200);
    assert.equal(JSON.parse(searchRes.body).leads.length, 1);

    const statusUpdate = await invoke(
      'PATCH',
      `/api/leads/${lead['Lead ID']}`,
      { 'Lead Status': 'Qualified' },
      { authorization: `Bearer ${adminToken}` }
    );
    assert.equal(statusUpdate.statusCode, 200);
    assert.equal(JSON.parse(statusUpdate.body).lead['Lead Status'], 'Qualified');

    const noteRes = await invoke(
      'POST',
      `/api/leads/${lead['Lead ID']}/notes`,
      { note: 'Called customer; quote pending operations approval.' },
      { authorization: `Bearer ${adminToken}` }
    );
    assert.equal(noteRes.statusCode, 200);
    assert.equal(JSON.parse(noteRes.body).lead['Internal Notes'].length, 1);

    const approvePartner = await invoke(
      'PATCH',
      `/api/partners/${partner['Fleet Partner ID']}`,
      { verificationStatus: 'Approved' },
      { authorization: `Bearer ${adminToken}` }
    );
    assert.equal(approvePartner.statusCode, 200);
    assert.equal(JSON.parse(approvePartner.body).partner['Verification Status'], 'Approved');

    const partnerCsv = await invoke('GET', '/api/export/fleet_partner', null, { authorization: `Bearer ${adminToken}` });
    assert.equal(partnerCsv.statusCode, 200);
    assert.match(partnerCsv.body, /Fleet Partner ID,Partner Name,Mobile Number/);

    // Phase 6 Admin UI controls present in HTML
    const uiHtml = (await invoke('GET', '/')).body;
    for (const id of [
      'adminAuthGate',
      'leadSearchInput',
      'leadStatusFilter',
      'leadVehicleFilter',
      'partnerSearchInput',
      'partnerStatusFilter',
      'leadDetailsModal',
      'leadNoteForm',
      'exportLeadsBtn',
      'exportPartnersBtn'
    ]) {
      assert.match(uiHtml, new RegExp(`id="${id}"`), `Missing Phase 6 UI element #${id}`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('17. Phase 6 Tanglish enquiry flow (route pre-fill + Sari confirmation) and Fleet Partner validation/edit', async () => {
  const { db, engine, tmpDir } = createTestContext();
  try {
    // 1. Tanglish end-to-end flow
    const { sessionId: tgId } = engine.getWelcomePayload();
    let res = await engine.handleMessage(tgId, 'Enakku Coimbatore la irundhu Chennai ku truck venum.');
    assert.equal(res.language, 'tanglish');
    assert.equal(res.mode, 'collecting_customer');
    assert.equal(res.draft['Pickup Location'], 'Coimbatore');
    assert.equal(res.draft['Delivery Location'], 'Chennai');

    await engine.handleMessage(tgId, 'Senthil Kumar');
    await engine.handleMessage(tgId, '9843012345');
    await engine.handleMessage(tgId, 'skip');
    res = await engine.handleMessage(tgId, 'skip');
    assert.match(res.reply, /goods \/ material/i);
    await engine.handleMessage(tgId, 'Cotton Bales');
    await engine.handleMessage(tgId, '6 tons');
    await engine.handleMessage(tgId, '20 ft container');
    await engine.handleMessage(tgId, 'Weekly');
    await engine.handleMessage(tgId, '2026-12-30');
    res = await engine.handleMessage(tgId, 'none');
    assert.equal(res.mode, 'confirming_customer');
    res = await engine.handleMessage(tgId, 'Sari');
    assert.equal(res.mode, 'completed');
    assert.ok(res.savedLead);
    assert.equal(res.savedLead['Pickup Location'], 'Coimbatore');
    assert.equal(res.savedLead['Delivery Location'], 'Chennai');

    // 2. Fleet Partner validation & pre-confirm edit
    const { sessionId: fpId } = engine.getWelcomePayload();
    await engine.handleMessage(fpId, 'I want to register my vehicle as a fleet partner.');
    await engine.handleMessage(fpId, 'Ramesh Transport');
    res = await engine.handleMessage(fpId, '12345'); // invalid mobile
    assert.match(res.reply, /10-digit Indian mobile/i);
    await engine.handleMessage(fpId, '9894455667');
    await engine.handleMessage(fpId, 'skip');
    await engine.handleMessage(fpId, 'skip');
    await engine.handleMessage(fpId, 'Tipper');
    res = await engine.handleMessage(fpId, '0'); // invalid vehicle count
    assert.match(res.reply, /positive number/i);
    await engine.handleMessage(fpId, '3');
    await engine.handleMessage(fpId, 'TN-38-XY-1111');
    await engine.handleMessage(fpId, 'Coimbatore');
    await engine.handleMessage(fpId, 'Coimbatore - Erode');
    await engine.handleMessage(fpId, 'Immediate');
    res = await engine.handleMessage(fpId, 'none');
    assert.equal(res.mode, 'confirming_partner');

    res = await engine.handleMessage(fpId, 'Edit City');
    await engine.handleMessage(fpId, 'Tiruppur');
    res = await engine.handleMessage(fpId, 'Confirm');
    assert.equal(res.mode, 'completed');
    assert.equal(res.savedPartner['City'], 'Tiruppur');
    assert.equal(db.getFleetPartners().length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
