const state = {
  sessionId: null
};

const els = {
  chatMessages: document.getElementById('chatMessages'),
  quickReplies: document.getElementById('quickReplies'),
  chatForm: document.getElementById('chatForm'),
  chatInput: document.getElementById('chatInput'),
  resetChatBtn: document.getElementById('resetChatBtn'),
  chatFlowStatus: document.getElementById('chatFlowStatus'),
  stepProgress: document.getElementById('stepProgress'),
  syncBadge: document.getElementById('syncBadge'),
  leadsCount: document.getElementById('leadsCount'),
  partnersCount: document.getElementById('partnersCount'),
  alertsCount: document.getElementById('alertsCount'),
  leadsTableBody: document.getElementById('leadsTableBody'),
  partnersTableBody: document.getElementById('partnersTableBody'),
  alertsList: document.getElementById('alertsList'),
  refreshDataBtn: document.getElementById('refreshDataBtn'),
  integrationForm: document.getElementById('integrationForm'),
  integrationFeedback: document.getElementById('integrationFeedback'),
  appsScriptUrl: document.getElementById('appsScriptUrl'),
  appsScriptSecret: document.getElementById('appsScriptSecret'),
  managementWebhookUrl: document.getElementById('managementWebhookUrl')
};

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatMessageHtml(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function appendMessage(role, content) {
  const div = document.createElement('div');
  div.className = `msg msg-${role}`;
  div.innerHTML = role === 'assistant' ? formatMessageHtml(content) : escapeHtml(content);
  els.chatMessages.appendChild(div);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
}

function renderQuickReplies(items = []) {
  els.quickReplies.innerHTML = '';
  for (const label of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.textContent = label;
    btn.addEventListener('click', () => sendMessage(label));
    els.quickReplies.appendChild(btn);
  }
}

function updateProgressUI(payload) {
  const mode = payload.mode || 'idle';
  const labels = {
    idle: 'Ready · Approved company info & lead capture',
    collecting_customer: 'Collecting Transport Enquiry (1 question at a time)',
    confirming_customer: 'Awaiting Customer Confirmation',
    collecting_partner: 'Collecting Fleet Partner Details',
    confirming_partner: 'Awaiting Fleet Partner Confirmation',
    completed: 'Enquiry Confirmed & Saved',
    incomplete: 'Incomplete Enquiry Paused'
  };
  els.chatFlowStatus.textContent = labels[mode] || mode;

  if (mode === 'collecting_customer') {
    els.stepProgress.hidden = false;
    els.stepProgress.textContent = `Question ${Math.min((payload.stepIndex || 0) + 1, 10)} of 10`;
  } else if (mode === 'collecting_partner') {
    els.stepProgress.hidden = false;
    els.stepProgress.textContent = `Question ${Math.min((payload.stepIndex || 0) + 1, 8)} of 8`;
  } else if (mode === 'confirming_customer' || mode === 'confirming_partner') {
    els.stepProgress.hidden = false;
    els.stepProgress.textContent = 'Review & Confirm';
  } else {
    els.stepProgress.hidden = true;
  }
}

async function startNewConversation() {
  state.sessionId = null;
  els.chatMessages.innerHTML = '';
  const res = await fetch('/api/chat/welcome', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  const data = await res.json();
  state.sessionId = data.sessionId;
  appendMessage('assistant', data.reply);
  renderQuickReplies(data.quickReplies);
  updateProgressUI(data);
}

async function sendMessage(text) {
  const trimmed = text.trim();
  if (!trimmed) return;
  appendMessage('user', trimmed);
  els.chatInput.value = '';
  renderQuickReplies([]);

  const res = await fetch('/api/chat/message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: state.sessionId, message: trimmed })
  });
  const data = await res.json();
  state.sessionId = data.sessionId;
  appendMessage('assistant', data.reply);
  renderQuickReplies(data.quickReplies);
  updateProgressUI(data);

  await refreshDashboard();
}

async function refreshDashboard() {
  const [leadsRes, partnersRes, alertsRes, statusRes] = await Promise.all([
    fetch('/api/leads'),
    fetch('/api/partners'),
    fetch('/api/alerts'),
    fetch('/api/integrations')
  ]);

  const leadsData = await leadsRes.json();
  const partnersData = await partnersRes.json();
  const alertsData = await alertsRes.json();
  const statusData = await statusRes.json();

  renderLeads(leadsData.leads || []);
  renderPartners(partnersData.partners || []);
  renderAlerts(alertsData.alerts || []);

  if (statusData.googleSheetsConfigured) {
    els.syncBadge.textContent = 'Google Sheets Connected';
    els.syncBadge.className = 'badge badge-connected';
  } else {
    els.syncBadge.textContent = 'Local Test DB Mode';
    els.syncBadge.className = 'badge badge-local';
  }
}

function renderLeads(leads) {
  els.leadsCount.textContent = String(leads.length);
  els.leadsTableBody.innerHTML = '';

  const cols = [
    'Lead ID', 'Enquiry Date', 'Customer Name', 'Mobile Number', 'Company Name',
    'Pickup Location', 'Delivery Location', 'Goods Type', 'Approximate Weight',
    'Vehicle Requirement', 'Required Date', 'Remarks', 'Lead Source',
    'Lead Status', 'Assigned Staff', 'Follow-up Date'
  ];

  for (const row of [...leads].reverse()) {
    const tr = document.createElement('tr');
    for (const col of cols) {
      const td = document.createElement('td');
      if (col === 'Lead Status') {
        const select = document.createElement('select');
        select.className = 'status-select';
        for (const opt of ['New', 'Management Review', 'Quoted', 'Follow-up Scheduled', 'Confirmed', 'Closed']) {
          const o = document.createElement('option');
          o.value = opt;
          o.textContent = opt;
          if (row[col] === opt) o.selected = true;
          select.appendChild(o);
        }
        select.addEventListener('change', async () => {
          await fetch(`/api/leads/${encodeURIComponent(row['Lead ID'])}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 'Lead Status': select.value })
          });
        });
        td.appendChild(select);
      } else {
        td.textContent = row[col] ?? '';
      }
      tr.appendChild(td);
    }
    els.leadsTableBody.appendChild(tr);
  }
}

function renderPartners(partners) {
  els.partnersCount.textContent = String(partners.length);
  els.partnersTableBody.innerHTML = '';

  const cols = [
    'Partner Name', 'Mobile Number', 'City', 'Vehicle Type', 'Number of Vehicles',
    'Vehicle Capacity', 'Preferred Routes', 'Availability', 'Verification Status'
  ];

  for (const row of [...partners].reverse()) {
    const tr = document.createElement('tr');
    for (const col of cols) {
      const td = document.createElement('td');
      td.textContent = row[col] ?? '';
      tr.appendChild(td);
    }
    els.partnersTableBody.appendChild(tr);
  }
}

function renderAlerts(alerts) {
  const openCount = alerts.filter((a) => !String(a.status).startsWith('Resolved')).length;
  els.alertsCount.textContent = String(openCount);
  els.alertsList.innerHTML = '';

  if (alerts.length === 0) {
    els.alertsList.innerHTML = '<p class="subtext">No management alerts logged yet.</p>';
    return;
  }

  for (const alert of alerts) {
    const card = document.createElement('div');
    const isResolved = String(alert.status).startsWith('Resolved');
    card.className = `alert-card ${alert.severity === 'high' ? 'high' : ''} ${isResolved ? 'resolved' : ''}`;

    const left = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'alert-title';
    title.textContent = `[${alert.id}] ${alert.type}`;
    const body = document.createElement('div');
    body.textContent = alert.summary;
    const meta = document.createElement('div');
    meta.className = 'alert-meta';
    meta.textContent = `${new Date(alert.timestamp).toLocaleString()} · Status: ${alert.status}`;
    left.append(title, body, meta);

    card.appendChild(left);

    if (!isResolved) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-outline';
      btn.textContent = 'Resolve';
      btn.addEventListener('click', async () => {
        await fetch(`/api/alerts/${encodeURIComponent(alert.id)}/resolve`, { method: 'POST' });
        await refreshDashboard();
      });
      card.appendChild(btn);
    }

    els.alertsList.appendChild(card);
  }
}

// Tabs
for (const tabBtn of document.querySelectorAll('.tab')) {
  tabBtn.addEventListener('click', () => {
    for (const b of document.querySelectorAll('.tab')) b.classList.remove('active');
    for (const c of document.querySelectorAll('.tab-content')) c.classList.remove('active');
    tabBtn.classList.add('active');
    document.getElementById(`tab-${tabBtn.dataset.tab}`).classList.add('active');
  });
}

els.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendMessage(els.chatInput.value);
});

els.resetChatBtn.addEventListener('click', startNewConversation);
els.refreshDataBtn.addEventListener('click', refreshDashboard);

els.integrationForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/integrations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appsScriptUrl: els.appsScriptUrl.value,
      appsScriptSecret: els.appsScriptSecret.value,
      managementWebhookUrl: els.managementWebhookUrl.value
    })
  });
  const data = await res.json();
  els.integrationFeedback.textContent = data.googleSheetsConfigured
    ? 'Google Apps Script URL configured! New confirmed enquiries will sync live.'
    : 'Running in Local Test Database mode (sample data only).';
  await refreshDashboard();
});

// Boot
(async () => {
  await startNewConversation();
  await refreshDashboard();
})();
