const state = {
  sessionId: null,
  sending: false
};

const els = {
  loadingScreen: document.getElementById('loadingScreen'),
  workspace: document.querySelector('.workspace'),
  viewSwitchBtns: document.querySelectorAll('.view-switch-btn'),
  globalErrorBanner: document.getElementById('globalErrorBanner'),
  globalErrorText: document.getElementById('globalErrorText'),
  dismissErrorBtn: document.getElementById('dismissErrorBtn'),
  chatMessages: document.getElementById('chatMessages'),
  chatTyping: document.getElementById('chatTyping'),
  quickReplies: document.getElementById('quickReplies'),
  chatForm: document.getElementById('chatForm'),
  chatInput: document.getElementById('chatInput'),
  sendBtn: document.getElementById('sendBtn'),
  resetChatBtn: document.getElementById('resetChatBtn'),
  chatFlowStatus: document.getElementById('chatFlowStatus'),
  stepProgress: document.getElementById('stepProgress'),
  syncBadge: document.getElementById('syncBadge'),
  syncBadgeText: document.getElementById('syncBadgeText'),
  sidebarDbMode: document.getElementById('sidebarDbMode'),
  leadsCount: document.getElementById('leadsCount'),
  partnersCount: document.getElementById('partnersCount'),
  alertsCount: document.getElementById('alertsCount'),
  kpiLeads: document.getElementById('kpiLeads'),
  kpiNewLeads: document.getElementById('kpiNewLeads'),
  kpiPartners: document.getElementById('kpiPartners'),
  kpiOpenAlerts: document.getElementById('kpiOpenAlerts'),
  leadsTableWrap: document.getElementById('leadsTableWrap'),
  leadsEmptyState: document.getElementById('leadsEmptyState'),
  leadsTableBody: document.getElementById('leadsTableBody'),
  partnersTableWrap: document.getElementById('partnersTableWrap'),
  partnersEmptyState: document.getElementById('partnersEmptyState'),
  partnersTableBody: document.getElementById('partnersTableBody'),
  alertsList: document.getElementById('alertsList'),
  refreshTriggers: document.querySelectorAll('.refresh-trigger'),
  integrationForm: document.getElementById('integrationForm'),
  integrationFeedback: document.getElementById('integrationFeedback'),
  appsScriptUrl: document.getElementById('appsScriptUrl'),
  appsScriptSecret: document.getElementById('appsScriptSecret'),
  managementWebhookUrl: document.getElementById('managementWebhookUrl'),
  loginModal: document.getElementById('loginModal'),
  openLoginBtn: document.getElementById('openLoginBtn'),
  sidebarLoginBtn: document.getElementById('sidebarLoginBtn'),
  closeLoginBtn: document.getElementById('closeLoginBtn'),
  loginForm: document.getElementById('loginForm'),
  loginEmail: document.getElementById('loginEmail'),
  loginNotice: document.getElementById('loginNotice')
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

function showError(message) {
  els.globalErrorText.textContent = message;
  els.globalErrorBanner.hidden = false;
}

function hideError() {
  els.globalErrorBanner.hidden = true;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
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

function setSendingState(isSending) {
  state.sending = isSending;
  els.sendBtn.disabled = isSending;
  els.chatInput.disabled = isSending;
  els.chatTyping.hidden = !isSending;
}

function updateProgressUI(payload) {
  const mode = payload.mode || 'idle';
  const labels = {
    idle: 'Ready · Approved company info & step-by-step capture',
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
  try {
    hideError();
    state.sessionId = null;
    els.chatMessages.innerHTML = '';
    setSendingState(true);
    const data = await apiJson('/api/chat/welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    state.sessionId = data.sessionId;
    appendMessage('assistant', data.reply);
    renderQuickReplies(data.quickReplies);
    updateProgressUI(data);
  } catch (err) {
    showError(`Unable to start conversation: ${err.message}`);
  } finally {
    setSendingState(false);
    els.chatInput.focus();
  }
}

async function sendMessage(text) {
  const trimmed = text.trim();
  if (!trimmed || state.sending) return;
  hideError();
  appendMessage('user', trimmed);
  els.chatInput.value = '';
  renderQuickReplies([]);
  setSendingState(true);

  try {
    const data = await apiJson('/api/chat/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: state.sessionId, message: trimmed })
    });
    state.sessionId = data.sessionId;
    appendMessage('assistant', data.reply);
    renderQuickReplies(data.quickReplies);
    updateProgressUI(data);
    await refreshDashboard();
  } catch (err) {
    showError(`Message failed: ${err.message}`);
  } finally {
    setSendingState(false);
    els.chatInput.focus();
  }
}

async function refreshDashboard() {
  try {
    const [leadsData, partnersData, alertsData, statusData] = await Promise.all([
      apiJson('/api/leads'),
      apiJson('/api/partners'),
      apiJson('/api/alerts'),
      apiJson('/api/integrations')
    ]);

    const leads = leadsData.leads || [];
    const partners = partnersData.partners || [];
    const alerts = alertsData.alerts || [];

    renderLeads(leads);
    renderPartners(partners);
    renderAlerts(alerts);

    const newLeads = leads.filter((l) => l['Lead Status'] === 'New').length;
    const openAlerts = alerts.filter((a) => !String(a.status).startsWith('Resolved')).length;
    els.kpiLeads.textContent = String(leads.length);
    els.kpiNewLeads.textContent = String(newLeads);
    els.kpiPartners.textContent = String(partners.length);
    els.kpiOpenAlerts.textContent = String(openAlerts);

    if (statusData.googleSheetsConfigured) {
      els.syncBadgeText.textContent = 'Google Sheets Connected';
      els.syncBadge.className = 'badge badge-connected';
      els.sidebarDbMode.textContent = 'Google Sheets Live';
    } else {
      els.syncBadgeText.textContent = 'Local Test DB Mode';
      els.syncBadge.className = 'badge badge-local';
      els.sidebarDbMode.textContent = 'Test Sample Data';
    }
  } catch (err) {
    showError(`Unable to refresh dashboard data: ${err.message}`);
  }
}

function renderLeads(leads) {
  els.leadsCount.textContent = String(leads.length);
  els.leadsTableBody.innerHTML = '';

  const isEmpty = leads.length === 0;
  els.leadsEmptyState.hidden = !isEmpty;
  els.leadsTableWrap.hidden = isEmpty;
  if (isEmpty) return;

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
        select.setAttribute('aria-label', `Lead status for ${row['Lead ID']}`);
        for (const opt of ['New', 'Management Review', 'Quoted', 'Follow-up Scheduled', 'Confirmed', 'Closed']) {
          const o = document.createElement('option');
          o.value = opt;
          o.textContent = opt;
          if (row[col] === opt) o.selected = true;
          select.appendChild(o);
        }
        select.addEventListener('change', async () => {
          try {
            await apiJson(`/api/leads/${encodeURIComponent(row['Lead ID'])}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ 'Lead Status': select.value })
            });
            await refreshDashboard();
          } catch (err) {
            showError(`Failed to update lead status: ${err.message}`);
          }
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

  const isEmpty = partners.length === 0;
  els.partnersEmptyState.hidden = !isEmpty;
  els.partnersTableWrap.hidden = isEmpty;
  if (isEmpty) return;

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
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = '<h4>No Management Alerts</h4><p>Pricing requests, complaints, and new leads will appear here.</p>';
    els.alertsList.appendChild(empty);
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
        try {
          await apiJson(`/api/alerts/${encodeURIComponent(alert.id)}/resolve`, { method: 'POST' });
          await refreshDashboard();
        } catch (err) {
          showError(`Failed to resolve alert: ${err.message}`);
        }
      });
      card.appendChild(btn);
    }

    els.alertsList.appendChild(card);
  }
}

function openLoginModal() {
  els.loginModal.hidden = false;
  els.loginEmail.focus();
}

function closeLoginModal() {
  els.loginModal.hidden = true;
}

// Sidebar / Tab Navigation with keyboard accessibility
for (const tabBtn of document.querySelectorAll('.tab')) {
  tabBtn.addEventListener('click', () => {
    for (const b of document.querySelectorAll('.tab')) {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    }
    for (const c of document.querySelectorAll('.tab-content')) {
      c.classList.remove('active');
    }
    tabBtn.classList.add('active');
    tabBtn.setAttribute('aria-selected', 'true');
    document.getElementById(`tab-${tabBtn.dataset.tab}`).classList.add('active');
  });
}

// Mobile / Tablet View Switcher
for (const btn of els.viewSwitchBtns) {
  btn.addEventListener('click', () => {
    for (const b of els.viewSwitchBtns) {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    }
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    els.workspace.dataset.activeView = btn.dataset.view;
  });
}

els.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendMessage(els.chatInput.value);
});

els.resetChatBtn.addEventListener('click', startNewConversation);
els.dismissErrorBtn.addEventListener('click', hideError);
for (const btn of els.refreshTriggers) {
  btn.addEventListener('click', refreshDashboard);
}

els.openLoginBtn.addEventListener('click', openLoginModal);
els.sidebarLoginBtn.addEventListener('click', openLoginModal);
els.closeLoginBtn.addEventListener('click', closeLoginModal);
els.loginModal.addEventListener('click', (e) => {
  if (e.target === els.loginModal) closeLoginModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.loginModal.hidden) closeLoginModal();
});

els.loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  els.loginNotice.textContent =
    'Login preview received. Full password-hashed authentication and role permissions will be enabled in Phase 11.';
});

els.integrationForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const data = await apiJson('/api/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appsScriptUrl: els.appsScriptUrl.value,
        appsScriptSecret: els.appsScriptSecret.value,
        managementWebhookUrl: els.managementWebhookUrl.value
      })
    });
    els.integrationFeedback.textContent = data.googleSheetsConfigured
      ? 'Google Apps Script URL configured! New confirmed enquiries will sync live.'
      : 'Running in Local Test Database mode (sample data only).';
    await refreshDashboard();
  } catch (err) {
    showError(`Failed to save integration settings: ${err.message}`);
  }
});

// Boot Application & Dismiss Loading Screen
(async () => {
  try {
    await Promise.all([startNewConversation(), refreshDashboard()]);
  } finally {
    els.loadingScreen.classList.add('is-hidden');
  }
})();
