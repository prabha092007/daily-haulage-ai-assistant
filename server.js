const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { LeadDatabase } = require('./src/db');
const { ChatbotEngine } = require('./src/chatbot');

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.csv': 'text/csv; charset=utf-8'
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function createServer(options = {}) {
  const rootDir = __dirname;
  loadEnvFile(path.join(rootDir, '.env'));

  const db = options.db || new LeadDatabase({ dataDir: options.dataDir });
  const chatbot = options.chatbot || new ChatbotEngine(db);
  const publicDir = path.join(rootDir, 'public');

  const handler = async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      // API Routes
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          service: 'Daily Haulage AI Assistant',
          integration: db.getIntegrationStatus(),
          timestamp: new Date().toISOString()
        });
      }

      if (pathname === '/api/chat/welcome' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const payload = chatbot.getWelcomePayload(body.sessionId);
        return sendJson(res, 200, payload);
      }

      if (pathname === '/api/chat/message' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await chatbot.handleMessage(body.sessionId, body.message);
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/leads' && req.method === 'GET') {
        return sendJson(res, 200, {
          sheetName: 'Customer Leads',
          leads: db.getCustomerLeads()
        });
      }

      if (pathname.startsWith('/api/leads/') && req.method === 'PATCH') {
        const leadId = decodeURIComponent(pathname.slice('/api/leads/'.length));
        const body = await readJsonBody(req);
        const updated = db.updateLeadStatus(leadId, body);
        if (!updated) return sendJson(res, 404, { error: 'Lead not found' });
        return sendJson(res, 200, { lead: updated });
      }

      if (pathname === '/api/partners' && req.method === 'GET') {
        return sendJson(res, 200, {
          sheetName: 'Fleet Partner Enquiries',
          partners: db.getFleetPartners()
        });
      }

      if (pathname === '/api/alerts' && req.method === 'GET') {
        return sendJson(res, 200, { alerts: db.getManagementAlerts() });
      }

      if (pathname.startsWith('/api/alerts/') && pathname.endsWith('/resolve') && req.method === 'POST') {
        const alertId = decodeURIComponent(pathname.slice('/api/alerts/'.length, -'/resolve'.length));
        const alert = db.resolveAlert(alertId);
        if (!alert) return sendJson(res, 404, { error: 'Alert not found' });
        return sendJson(res, 200, { alert });
      }

      if (pathname === '/api/sessions' && req.method === 'GET') {
        return sendJson(res, 200, { sessions: chatbot.getAllSessionsSummary() });
      }

      if (pathname === '/api/integrations' && req.method === 'GET') {
        return sendJson(res, 200, db.getIntegrationStatus());
      }

      if (pathname === '/api/integrations' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const status = db.configureIntegration(body);
        return sendJson(res, 200, status);
      }

      if (pathname.startsWith('/api/export/') && req.method === 'GET') {
        const sheetType = pathname.slice('/api/export/'.length);
        if (!['customer_leads', 'fleet_partner'].includes(sheetType)) {
          return sendJson(res, 400, { error: 'Invalid export sheet type' });
        }
        const csv = db.exportCsv(sheetType);
        const filename = sheetType === 'fleet_partner'
          ? 'daily-haulage-fleet-partners-test.csv'
          : 'daily-haulage-customer-leads-test.csv';
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': Buffer.byteLength(csv)
        });
        return res.end(csv);
      }

      // Static Assets
      const requestedPath = pathname === '/' ? '/index.html' : pathname;
      const safePath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(publicDir, safePath);

      if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }

      const ext = path.extname(filePath).toLowerCase();
      const content = fs.readFileSync(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      return res.end(content);
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    }
  };

  const server = http.createServer(handler);

  return { server, handler, db, chatbot };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const { server } = createServer();
  server.listen(port, () => {
    console.log(`Daily Haulage AI Assistant running at http://localhost:${port}`);
  });
}

module.exports = { createServer };
