const crypto = require('node:crypto');

function hashPasscode(passcode, salt) {
  return crypto.scryptSync(String(passcode), salt, 32).toString('hex');
}

class AuthSessionStore {
  constructor(options = {}) {
    this.salt = crypto.randomBytes(16).toString('hex');
    this.passcodes = {
      admin: hashPasscode(options.adminPasscode ?? process.env.ADMIN_PASSCODE ?? 'DH-Admin-Test', this.salt),
      staff: hashPasscode(options.staffPasscode ?? process.env.STAFF_PASSCODE ?? 'DH-Staff-Test', this.salt),
      viewer: hashPasscode(options.viewerPasscode ?? process.env.VIEWER_PASSCODE ?? 'DH-Viewer-Test', this.salt)
    };
    this.tokens = new Map();
  }

  login(email, password) {
    const cleanEmail = String(email || '').trim();
    const rawPass = String(password || '');
    if (!cleanEmail || !cleanEmail.includes('@') || !rawPass) {
      return { ok: false, statusCode: 400, error: 'Valid staff email and password are required.' };
    }

    const candidateHash = Buffer.from(hashPasscode(rawPass, this.salt), 'hex');
    let matchedRole = null;
    for (const [role, expectedHex] of Object.entries(this.passcodes)) {
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (candidateHash.length === expectedBuf.length && crypto.timingSafeEqual(candidateHash, expectedBuf)) {
        matchedRole = role;
        break;
      }
    }

    if (!matchedRole) {
      return { ok: false, statusCode: 401, error: 'Invalid staff credentials.' };
    }

    const token = crypto.randomBytes(24).toString('hex');
    const user = {
      email: cleanEmail,
      role: matchedRole,
      authenticatedAt: new Date().toISOString()
    };
    this.tokens.set(token, user);
    return { ok: true, statusCode: 200, token, user };
  }

  authenticateHeader(authHeader) {
    const raw = String(authHeader || '').trim();
    if (!raw.toLowerCase().startsWith('bearer ')) return null;
    const token = raw.slice(7).trim();
    return this.tokens.get(token) || null;
  }

  logoutHeader(authHeader) {
    const raw = String(authHeader || '').trim();
    if (!raw.toLowerCase().startsWith('bearer ')) return false;
    const token = raw.slice(7).trim();
    return this.tokens.delete(token);
  }
}

module.exports = { AuthSessionStore };
