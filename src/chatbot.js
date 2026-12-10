const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CUSTOMER_FIELDS = [
  {
    key: 'Customer Name',
    prompt: 'May I have your **full name**, please?',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please enter a valid name (at least 2 characters).')
  },
  {
    key: 'Mobile Number',
    prompt: 'Thank you! What is your **mobile number** so our team can reach you?',
    required: true,
    validate: (v) => {
      const digits = v.replace(/\D/g, '');
      return digits.length >= 10 && digits.length <= 15
        ? null
        : 'Please provide a valid mobile number (10 to 15 digits, e.g., +91 98765 43210).';
    }
  },
  {
    key: 'Company Name',
    prompt: 'What is your **company or business name**? (Type "skip" or "individual" if not applicable.)',
    required: false,
    normalize: (v) => (/^(skip|none|na|n\/a|no|-)$/i.test(v.trim()) ? 'Individual / Not Specified' : v.trim())
  },
  {
    key: 'Pickup Location',
    prompt: 'Where is the **pickup location** (city / industrial area / address)?',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please enter a valid pickup city or location.')
  },
  {
    key: 'Delivery Location',
    prompt: 'Where is the **delivery location** (destination city / area)?',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please enter a valid delivery city or location.')
  },
  {
    key: 'Goods Type',
    prompt: 'What **type of goods** do you need transported? (e.g., boxed electronics, machinery, FMCG, raw materials)',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please briefly describe the type of goods.')
  },
  {
    key: 'Approximate Weight',
    prompt: 'What is the **approximate weight** of the shipment? (e.g., 500 kg, 8 Tons, or "not sure")',
    required: true,
    normalize: (v) => (/^(not sure|unsure|unknown|dont know|don't know)$/i.test(v.trim()) ? 'To be confirmed' : v.trim())
  },
  {
    key: 'Vehicle Requirement',
    prompt: 'Do you have a preferred **vehicle requirement**? (e.g., Mini Truck, 19ft Container, 24ft Open Body, or "advise me")',
    required: true,
    normalize: (v) => (/^(not sure|unsure|advise|advise me|any|recommend)$/i.test(v.trim()) ? 'To be advised by Operations' : v.trim())
  },
  {
    key: 'Required Date',
    prompt: 'What is your **required pickup date**? (e.g., 2026-12-15, Tomorrow, or Next Monday)',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please specify when you need the vehicle.')
  },
  {
    key: 'Remarks',
    prompt: 'Any additional **remarks or special instructions**? (e.g., loading dock, tarpaulin needed, or type "none")',
    required: false,
    normalize: (v) => (/^(skip|none|no|nothing|na|n\/a|-)$/i.test(v.trim()) ? 'None' : v.trim())
  }
];

const FLEET_PARTNER_FIELDS = [
  {
    key: 'Partner Name',
    prompt: 'Great! Let us register your fleet details. What is your **name or transport company name**?',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please enter a valid partner or company name.')
  },
  {
    key: 'Mobile Number',
    prompt: 'What is your **mobile number**?',
    required: true,
    validate: (v) => {
      const digits = v.replace(/\D/g, '');
      return digits.length >= 10 && digits.length <= 15
        ? null
        : 'Please provide a valid 10 to 15 digit mobile number.';
    }
  },
  {
    key: 'City',
    prompt: 'Which **city / base location** do you operate from?',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please enter your operating city.')
  },
  {
    key: 'Vehicle Type',
    prompt: 'What **type of vehicle(s)** do you have? (e.g., 19ft Closed Container, 32ft Multi-Axle, Tata Ace)',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please specify the vehicle type.')
  },
  {
    key: 'Number of Vehicles',
    prompt: 'How many **vehicles** are available in your fleet?',
    required: true,
    validate: (v) => (/\d+/.test(v) ? null : 'Please enter the number of vehicles (e.g., 2).')
  },
  {
    key: 'Vehicle Capacity',
    prompt: 'What is the **load capacity** of your vehicle(s)? (e.g., 7 Tons, 15 Tons)',
    required: true,
    validate: (v) => (v.trim().length >= 1 ? null : 'Please specify the vehicle capacity.')
  },
  {
    key: 'Preferred Routes',
    prompt: 'What are your **preferred routes**? (e.g., Mumbai - Bengaluru - Chennai)',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please enter your preferred routes.')
  },
  {
    key: 'Availability',
    prompt: 'What is your **vehicle availability**? (e.g., Immediate, Weekdays, From next week)',
    required: true,
    validate: (v) => (v.trim().length >= 2 ? null : 'Please specify when your vehicles are available.')
  }
];

function containsAny(text, keywords) {
  const lower = text.toLowerCase();
  return keywords.some((kw) => {
    const escaped = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (/^[a-z0-9 ]+$/.test(kw)) {
      return new RegExp(`\\b${escaped}\\b`, 'i').test(lower);
    }
    return lower.includes(kw.toLowerCase());
  });
}

class ChatbotEngine {
  constructor(db, options = {}) {
    this.db = db;
    const kbPath = options.kbPath || path.join(__dirname, '..', 'data', 'company-kb.json');
    this.kb = JSON.parse(fs.readFileSync(kbPath, 'utf8'));
    this.sessions = new Map();
  }

  createSession(existingId) {
    const id = existingId || crypto.randomUUID();
    const session = {
      id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      mode: 'idle', // idle | collecting_customer | confirming_customer | collecting_partner | confirming_partner | completed | incomplete
      stepIndex: 0,
      draft: {},
      editingField: null,
      history: [],
      lastSavedLeadId: null,
      incompleteLog: null
    };
    this.sessions.set(id, session);
    return session;
  }

  getSession(id) {
    return this.sessions.get(id) || null;
  }

  getAllSessionsSummary() {
    return Array.from(this.sessions.values()).map((s) => ({
      id: s.id,
      mode: s.mode,
      stepIndex: s.stepIndex,
      collectedCount: Object.keys(s.draft).length,
      lastSavedLeadId: s.lastSavedLeadId,
      incompleteLog: s.incompleteLog,
      updatedAt: s.updatedAt
    }));
  }

  getWelcomePayload(sessionId) {
    const session = this.getSession(sessionId) || this.createSession(sessionId);
    const greeting =
      `Hello! Welcome to **${this.kb.companyName}** (*"${this.kb.tagline}"*). ` +
      `I am the **${this.kb.assistantName}**.\n\n` +
      `I can help you with:\n` +
      `1. **Transport Services** – Learn about our FTL, PTL, and B2B logistics solutions.\n` +
      `2. **Transport Booking Enquiry** – Share your shipment requirements step by step.\n` +
      `3. **Fleet Partner Enquiry** – Register your commercial vehicles with our network.\n\n` +
      `How can I assist you today? Would you like to make a transport enquiry or learn about our services?`;

    if (session.history.length === 0) {
      session.history.push({ role: 'assistant', content: greeting, timestamp: new Date().toISOString() });
    }

    return {
      sessionId: session.id,
      reply: greeting,
      mode: session.mode,
      quickReplies: [
        'Make a transport enquiry',
        'Explain your transport services',
        'Register as a fleet partner',
        'What vehicles do you support?'
      ]
    };
  }

  async handleMessage(sessionId, rawMessage) {
    const session = this.getSession(sessionId) || this.createSession(sessionId);
    const message = String(rawMessage || '').trim();
    session.updatedAt = new Date().toISOString();

    if (!message) {
      return this._reply(session, 'Please type a message so I can assist you.', [
        'Make a transport enquiry',
        'Explain your transport services'
      ]);
    }

    session.history.push({ role: 'user', content: message, timestamp: new Date().toISOString() });

    // 1. Check strict guardrails & management escalation first (even during collection!)
    const guardrailResult = await this._checkGuardrails(session, message);
    if (guardrailResult) {
      return guardrailResult;
    }

    // 2. Check cancellation / exit during active collection or confirmation
    if (this._isInFlow(session) && this._isCancelIntent(message)) {
      return await this._handleIncompleteEnquiry(session, 'Customer cancelled or paused mid-enquiry.');
    }

    // 3. Handle confirmation state (customer or fleet partner)
    if (session.mode === 'confirming_customer' || session.mode === 'confirming_partner') {
      return await this._handleConfirmationState(session, message);
    }

    // 4. Handle active single-question collection
    if (session.mode === 'collecting_customer' || session.mode === 'collecting_partner') {
      // Allow mid-flow FAQ interruption without losing progress
      const faqMatch = this._matchFaq(message);
      if (faqMatch && this._looksLikeQuestion(message)) {
        const fields = session.mode === 'collecting_customer' ? CUSTOMER_FIELDS : FLEET_PARTNER_FIELDS;
        const currentField = fields[session.stepIndex];
        return this._reply(
          session,
          `${faqMatch.answer}\n\nContinuing your enquiry — ${currentField.prompt}`,
          ['Cancel enquiry']
        );
      }
      return this._handleFieldAnswer(session, message);
    }

    // 5. Idle / completed / incomplete state: detect intent
    return await this._handleIdleIntent(session, message);
  }

  _isInFlow(session) {
    return [
      'collecting_customer',
      'confirming_customer',
      'collecting_partner',
      'confirming_partner'
    ].includes(session.mode);
  }

  _isCancelIntent(message) {
    return /^(cancel|stop|exit|quit|never\s*mind|not\s*now|abort|leave\s*it|save\s*later)$/i.test(message.trim()) ||
      /\b(cancel enquiry|stop enquiry|stop this|don't want to proceed)\b/i.test(message);
  }

  _looksLikeQuestion(message) {
    return message.includes('?') || /^(what|which|how|do you|can you|who|when|where)\b/i.test(message.trim());
  }

  async _checkGuardrails(session, message) {
    const restricted = this.kb.restrictedTopics;

    // Complaint / human escalation takes highest priority
    if (containsAny(message, restricted.complaint.keywords)) {
      const alert = await this.db.createManagementAlert({
        type: 'Complaint / Human Attention Required',
        severity: 'high',
        summary: `Customer requested human attention or raised an issue: "${message.slice(0, 140)}"`,
        conversationId: session.id,
        details: { draft: session.draft, mode: session.mode }
      });

      const resumeHint = this._isInFlow(session)
        ? `\n\nIf you would still like to continue your enquiry after this, just reply to the current question (or type "cancel" to stop).`
        : '';

      return this._reply(
        session,
        `${restricted.complaint.response}\n\n*(Management Alert Logged: **${alert.id}**)*${resumeHint}`,
        this._isInFlow(session) ? ['Cancel enquiry'] : ['Make a transport enquiry', 'Explain your transport services'],
        { alert }
      );
    }

    // Pricing / Availability / Delivery Timeline guardrails
    const checks = [
      { key: 'pricing', label: 'Pricing / Quote Request' },
      { key: 'availability', label: 'Live Vehicle Availability Query' },
      { key: 'timeline', label: 'Delivery Timeline / ETA Query' }
    ];

    for (const check of checks) {
      const rule = restricted[check.key];
      if (containsAny(message, rule.keywords)) {
        const alert = await this.db.createManagementAlert({
          type: check.label,
          severity: 'normal',
          summary: `Customer asked restricted ${check.label}: "${message.slice(0, 140)}"`,
          conversationId: session.id,
          details: { draft: session.draft, mode: session.mode }
        });

        if (this._isInFlow(session)) {
          const fields = session.mode === 'collecting_customer' ? CUSTOMER_FIELDS : FLEET_PARTNER_FIELDS;
          const currentField = fields[session.stepIndex];
          return this._reply(
            session,
            `${rule.response}\n\n*(Noted for management: **${alert.id}**)*\n\nTo help our team respond accurately, let's continue your enquiry — ${currentField.prompt}`,
            ['Cancel enquiry'],
            { alert }
          );
        }

        return this._reply(
          session,
          `${rule.response}\n\n*(Noted for management: **${alert.id}**)*`,
          ['Yes, make a transport enquiry', 'Explain your transport services'],
          { alert }
        );
      }
    }

    return null;
  }

  _matchFaq(message) {
    const lower = message.toLowerCase();
    for (const item of this.kb.faq) {
      if (containsAny(lower, item.keywords)) {
        return item;
      }
    }
    return null;
  }

  _formatServicesOverview() {
    const list = this.kb.approvedServices
      .map((s, idx) => `${idx + 1}. **${s.name}** – ${s.summary}`)
      .join('\n');
    return (
      `At **${this.kb.companyName}**, we offer the following approved transport & logistics services:\n\n` +
      `${list}\n\n` +
      `*Note: Official pricing, live vehicle availability, and transit timelines are confirmed by our management team after reviewing your requirements.*\n\n` +
      `Would you like to **make a transport enquiry**?`
    );
  }

  async _handleIdleIntent(session, message) {
    const lower = message.toLowerCase();

    // Greeting
    if (/^(hi|hello|hey|good morning|good afternoon|good evening|namaste|greetings)[!. ]*$/i.test(lower)) {
      return this._reply(
        session,
        `Hello! I am the **${this.kb.assistantName}** for **${this.kb.companyName}**. Would you like to learn about our transport services, make a transport booking enquiry, or register as a fleet partner?`,
        ['Make a transport enquiry', 'Explain your transport services', 'Register as a fleet partner']
      );
    }

    // Services overview request (check before generic "transport" booking trigger)
    if (/\b(services|explain|what do you offer|solutions|ftl|ptl|about)\b/i.test(lower) && !/\b(enquiry|inquiry|book|booking)\b/i.test(lower)) {
      return this._reply(session, this._formatServicesOverview(), [
        'Make a transport enquiry',
        'What vehicles do you support?',
        'Register as a fleet partner'
      ]);
    }

    // Fleet partner enquiry intent
    if (/\b(fleet partner|register.*truck|attach.*vehicle|partner enquiry|own.*truck|vehicle owner)\b/i.test(lower)) {
      session.mode = 'collecting_partner';
      session.stepIndex = 0;
      session.draft = {};
      session.editingField = null;
      return this._reply(session, FLEET_PARTNER_FIELDS[0].prompt, ['Cancel enquiry']);
    }

    // Customer transport enquiry intent
    if (
      /\b(book|booking|enquiry|inquiry|shipment|ship|cargo|goods|send load|need a truck|need truck|make an enquiry|start enquiry|yes)\b/i.test(
        lower
      ) &&
      !this._looksLikeQuestion(message)
    ) {
      session.mode = 'collecting_customer';
      session.stepIndex = 0;
      session.draft = {};
      session.editingField = null;
      return this._reply(
        session,
        `I would be happy to collect your transport enquiry! I will ask a few quick questions one at a time.\n\n${CUSTOMER_FIELDS[0].prompt}`,
        ['Cancel enquiry']
      );
    }

    // FAQ match
    const faq = this._matchFaq(message);
    if (faq) {
      return this._reply(
        session,
        `${faq.answer}\n\nWould you like to start a **transport enquiry**?`,
        ['Make a transport enquiry', 'Explain your transport services', 'Register as a fleet partner']
      );
    }

    // Thanks / goodbye
    if (/^(thanks|thank you|bye|goodbye|ok thanks)[!. ]*$/i.test(lower)) {
      return this._reply(
        session,
        `You're welcome! Thank you for contacting **${this.kb.companyName}**. Feel free to reach out anytime when you need transport support.`,
        ['Make a transport enquiry', 'Explain your transport services']
      );
    }

    // Unknown / out-of-scope question -> escalate to management per Section 7
    const alert = await this.db.createManagementAlert({
      type: 'Unanswered / Out-of-Scope Query',
      severity: 'normal',
      summary: `Chatbot could not answer using approved info: "${message.slice(0, 140)}"`,
      conversationId: session.id
    });

    return this._reply(
      session,
      `I only answer questions using approved **${this.kb.companyName}** information, so I cannot answer that specific request directly. I have forwarded your query to our **management team** (Alert: **${alert.id}**).\n\nIn the meantime, would you like to submit a **transport enquiry** or hear about our **transport services**?`,
      ['Make a transport enquiry', 'Explain your transport services', 'Speak to management'],
      { alert }
    );
  }

  _handleFieldAnswer(session, message) {
    const isCustomer = session.mode === 'collecting_customer';
    const fields = isCustomer ? CUSTOMER_FIELDS : FLEET_PARTNER_FIELDS;

    // Editing a single field before final confirmation
    if (session.editingField) {
      const targetField = fields.find((f) => f.key === session.editingField);
      if (!targetField) {
        session.editingField = null;
        return this._enterConfirmation(session);
      }
      const err = targetField.validate ? targetField.validate(message) : null;
      if (err) {
        return this._reply(session, err, ['Cancel enquiry']);
      }
      session.draft[targetField.key] = targetField.normalize ? targetField.normalize(message) : message.trim();
      session.editingField = null;
      return this._enterConfirmation(session);
    }

    const currentField = fields[session.stepIndex];
    const error = currentField.validate ? currentField.validate(message) : null;
    if (error) {
      return this._reply(session, error, ['Cancel enquiry']);
    }

    const normalized = currentField.normalize ? currentField.normalize(message) : message.trim();
    session.draft[currentField.key] = normalized;
    session.stepIndex += 1;

    if (session.stepIndex < fields.length) {
      const nextField = fields[session.stepIndex];
      return this._reply(session, nextField.prompt, this._getFieldQuickReplies(nextField.key));
    }

    return this._enterConfirmation(session);
  }

  _getFieldQuickReplies(fieldKey) {
    const suggestions = {
      'Company Name': ['Skip (Individual)'],
      'Approximate Weight': ['Not sure'],
      'Vehicle Requirement': ['20ft Closed Container', '19ft Open Body', 'Advise me'],
      'Remarks': ['None']
    };
    return [...(suggestions[fieldKey] || []), 'Cancel enquiry'];
  }

  _enterConfirmation(session) {
    const isCustomer = session.mode === 'collecting_customer' || session.mode === 'confirming_customer';
    session.mode = isCustomer ? 'confirming_customer' : 'confirming_partner';
    const fields = isCustomer ? CUSTOMER_FIELDS : FLEET_PARTNER_FIELDS;

    const lines = fields.map((f) => `• **${f.key}**: ${session.draft[f.key] ?? '—'}`).join('\n');
    const title = isCustomer ? 'Transport Enquiry Summary' : 'Fleet Partner Registration Summary';

    return this._reply(
      session,
      `Please review your **${title}**:\n\n${lines}\n\nAre all these details correct? Reply **Confirm** to save your enquiry, **Edit <field name>** to change a detail, or **Cancel** to discard.`,
      ['Confirm', 'Edit Pickup Location', 'Cancel']
    );
  }

  async _handleConfirmationState(session, message) {
    const lower = message.toLowerCase().trim();
    const isCustomer = session.mode === 'confirming_customer';
    const fields = isCustomer ? CUSTOMER_FIELDS : FLEET_PARTNER_FIELDS;

    // Confirm
    if (/^(yes|confirm|confirmed|correct|ok|okay|save|submit|looks good|yes confirm|proceed)\b/i.test(lower)) {
      if (isCustomer) {
        const { record, syncResult } = await this.db.saveCustomerLead(session.draft);
        const alert = await this.db.createManagementAlert({
          type: 'New Customer Lead Saved',
          severity: 'normal',
          leadId: record['Lead ID'],
          conversationId: session.id,
          summary: `New lead ${record['Lead ID']}: ${record['Customer Name']} (${record['Pickup Location']} → ${record['Delivery Location']}, ${record['Goods Type']}).`
        });

        session.mode = 'completed';
        session.lastSavedLeadId = record['Lead ID'];

        return this._reply(
          session,
          `Thank you, **${record['Customer Name']}**! Your transport enquiry has been confirmed and saved.\n\n` +
            `• **Lead ID**: \`${record['Lead ID']}\`\n` +
            `• **Enquiry Date**: ${record['Enquiry Date']}\n` +
            `• **Lead Status**: ${record['Lead Status']}\n` +
            `• **Database Sync**: ${syncResult.message}\n\n` +
            `Our management team has been notified (**${alert.id}**) and will contact you at **${record['Mobile Number']}** with an official quotation and schedule confirmation.`,
          ['Start another enquiry', 'Explain your transport services'],
          { savedLead: record, syncResult, alert }
        );
      }

      const { record, syncResult } = await this.db.saveFleetPartner(session.draft);
      const alert = await this.db.createManagementAlert({
        type: 'New Fleet Partner Enquiry',
        severity: 'normal',
        conversationId: session.id,
        summary: `New fleet partner ${record['Partner Name']} in ${record['City']} (${record['Number of Vehicles']}x ${record['Vehicle Type']}).`
      });

      session.mode = 'completed';

      return this._reply(
        session,
        `Thank you, **${record['Partner Name']}**! Your Fleet Partner Enquiry has been saved.\n\n` +
          `• **Verification Status**: ${record['Verification Status']}\n` +
          `• **Database Sync**: ${syncResult.message}\n\n` +
          `Our fleet operations team has been notified (**${alert.id}**) and will reach out to you on **${record['Mobile Number']}**.`,
        ['Make a transport enquiry', 'Explain your transport services'],
        { savedPartner: record, syncResult, alert }
      );
    }

    // Edit specific field
    if (/\b(edit|change|update|modify|fix)\b/i.test(lower)) {
      const matched = fields.find((f) => lower.includes(f.key.toLowerCase()));
      if (matched) {
        session.mode = isCustomer ? 'collecting_customer' : 'collecting_partner';
        session.editingField = matched.key;
        return this._reply(session, `Sure! Please provide the updated **${matched.key}**:`, ['Cancel enquiry']);
      }
      const fieldList = fields.map((f) => f.key).join(', ');
      return this._reply(
        session,
        `Which field would you like to update? You can say, for example, **"Edit Mobile Number"**.\nAvailable fields: ${fieldList}`,
        fields.slice(0, 3).map((f) => `Edit ${f.key}`)
      );
    }

    return this._reply(
      session,
      `Please reply **Confirm** to submit your enquiry, **Edit <field name>** to make a change, or **Cancel** to discard.`,
      ['Confirm', `Edit ${fields[0].key}`, 'Cancel']
    );
  }

  async _handleIncompleteEnquiry(session, reason) {
    const collectedFields = Object.keys(session.draft);
    const wasCustomer = session.mode.includes('customer');

    session.incompleteLog = {
      endedAt: new Date().toISOString(),
      reason,
      flow: wasCustomer ? 'customer_enquiry' : 'fleet_partner',
      collectedFieldsCount: collectedFields.length,
      collectedFields
    };
    session.mode = 'incomplete';
    session.editingField = null;

    let alert = null;
    if (session.draft['Customer Name'] && session.draft['Mobile Number']) {
      alert = await this.db.createManagementAlert({
        type: 'Incomplete Enquiry (Contact Captured)',
        severity: 'normal',
        conversationId: session.id,
        summary: `Incomplete enquiry paused by ${session.draft['Customer Name']} (${session.draft['Mobile Number']}) after ${collectedFields.length} fields.`,
        details: session.draft
      });
    }

    const savedNote = alert
      ? ` Since you shared your contact details, I have notified management (**${alert.id}**) in case you would like a follow-up call.`
      : '';

    return this._reply(
      session,
      `No problem — I have paused and discarded this unconfirmed enquiry without saving incomplete records to the lead database.${savedNote}\n\nWhenever you're ready, you can start a fresh enquiry or ask about our transport services!`,
      ['Make a transport enquiry', 'Explain your transport services'],
      { incomplete: session.incompleteLog, alert }
    );
  }

  _reply(session, text, quickReplies = [], meta = {}) {
    const entry = {
      role: 'assistant',
      content: text,
      timestamp: new Date().toISOString()
    };
    session.history.push(entry);
    return {
      sessionId: session.id,
      reply: text,
      mode: session.mode,
      stepIndex: session.stepIndex,
      draft: { ...session.draft },
      quickReplies,
      ...meta
    };
  }
}

module.exports = {
  ChatbotEngine,
  CUSTOMER_FIELDS,
  FLEET_PARTNER_FIELDS
};
