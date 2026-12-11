import crypto from 'node:crypto';
import { db } from './db.js';
import { HttpError } from './util.js';

const SESSION_MS = 1000 * 60 * 60 * 24 * 90;

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, hash) {
  const h = crypto.scryptSync(password, salt, 64);
  const b = Buffer.from(hash, 'hex');
  return h.length === b.length && crypto.timingSafeEqual(h, b);
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, userId, Date.now());
  return token;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function setSessionCookie(req, res, token) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${secure ? '; Secure' : ''}`,
  );
}
export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

export function authMiddleware(req, _res, next) {
  const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const token = bearer || parseCookies(req.headers.cookie).sid;
  req.token = token || null;
  req.user = null;
  if (token) {
    const row = db
      .prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token=? AND s.created_at>?')
      .get(token, Date.now() - SESSION_MS);
    if (row) req.user = row;
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Bạn cần đăng nhập', 'unauthorized'));
  next();
}

// Giới hạn đăng nhập sai (đơn giản, trong bộ nhớ)
const fails = new Map();
export function checkLoginRate(key) {
  const f = fails.get(key);
  if (f && f.n >= 8 && Date.now() - f.t < 10 * 60 * 1000) throw new HttpError(429, 'Đăng nhập sai quá nhiều lần, thử lại sau 10 phút', 'rate_limited');
}
export function noteLoginFail(key) {
  const f = fails.get(key);
  if (!f || Date.now() - f.t > 10 * 60 * 1000) fails.set(key, { n: 1, t: Date.now() });
  else f.n++;
}
export const clearLoginFails = (key) => fails.delete(key);
