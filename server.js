#!/usr/bin/env node
/**
 * Vital — personal health tracker
 * Zero-dependency static server + JSON persistence API.
 * Serves the SPA in ./public and stores all data in ./data/data.json
 * so the same dataset is available from your phone and your desktop.
 *
 * Usage:  node server.js          (defaults to port 9999)
 *         PORT=8080 node server.js
 */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream');

const PORT = process.env.PORT ? Number(process.env.PORT) : 9999;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'data.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.apk': 'application/vnd.android.package-archive',
  '.mp3': 'audio/mpeg',
};

/* ----------------------------- data storage ----------------------------- */

function defaultData() {
  return {
    version: 1,
    profile: {
      name: '',
      age: 30,
      programStart: todayISO(),
      smoker: false,
      quitDate: '',
      startWeight: null,
      goalWeight: null,
      heightCm: null,
      theme: 'dark',
    },
    logs: {},   // keyed by YYYY-MM-DD
    updatedAt: null,
  };
}

function todayISO() {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}

function ensureData() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(defaultData(), null, 2), 'utf8');
  }
}

// Thrown when data.json exists but cannot be read or parsed. The API answers 503 instead
// of serving an empty default: clients keep working from their local copy, and no PUT
// can overwrite the only bytes left to recover from.
class DataUnreadable extends Error {}

function readData() {
  let raw;
  try {
    raw = fs.readFileSync(DATA_FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return defaultData();
    throw new DataUnreadable('cannot read ' + DATA_FILE + ': ' + err.message);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    console.error(`[vital] ${DATA_FILE} is not valid JSON (${err.message}) — refusing to serve it; restore a copy from ${BACKUP_DIR}`);
    throw new DataUnreadable('data file is corrupt');
  }
}

/* ---- rolling snapshots: one per day, plus one whenever a write would shrink the history ---- */
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const KEEP_DAILY = 60;
function loggedDays(obj) { return obj && obj.logs && typeof obj.logs === 'object' ? Object.keys(obj.logs).length : 0; }
function snapshotBefore(incoming) {
  if (!fs.existsSync(DATA_FILE)) return;
  // what is about to be replaced, and whether this write drops logged days
  let current = null;
  try { current = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) {}
  const shrinking = !!current && loggedDays(incoming) < loggedDays(current);
  // the daily copy and the pruning are best-effort housekeeping (local calendar day,
  // matching the log keys)
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const daily = path.join(BACKUP_DIR, `data-${todayISO()}.json`);
    if (!fs.existsSync(daily)) fs.copyFileSync(DATA_FILE, daily);
    const dailies = fs.readdirSync(BACKUP_DIR).filter((f) => /^data-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    dailies.slice(0, Math.max(0, dailies.length - KEEP_DAILY)).forEach((f) => {
      try { fs.unlinkSync(path.join(BACKUP_DIR, f)); } catch (e) {}
    });
  } catch (err) {
    console.error('[vital] daily snapshot failed: ' + err.message);
  }
  // a write that drops logged days is exactly the one you may want to undo: its pre-write
  // copy MUST land somewhere (falls back to next to data.json, which is writable if the
  // write itself can succeed) — if even that fails the write is refused
  if (shrinking) {
    const name = `data-${new Date().toISOString().replace(/[:.]/g, '-')}-preshrink.json`;
    let dest = path.join(BACKUP_DIR, name);
    try { fs.copyFileSync(DATA_FILE, dest); }
    catch (err) { dest = path.join(DATA_DIR, name); fs.copyFileSync(DATA_FILE, dest); }
    console.warn(`[vital] incoming write has ${loggedDays(incoming)} logged days, server had ${loggedDays(current)} — kept the pre-write copy at ${dest}`);
  }
}

function writeDataAtomic(obj) {
  ensureData();
  snapshotBefore(obj);   // a failed pre-shrink copy refuses the write (500); clients keep their copy and resend
  obj.updatedAt = new Date().toISOString();
  const tmp = DATA_FILE + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  // write + fsync the temp file before the rename, so a power cut can't leave an empty
  // data.json; writeFileSync(fd) loops over short writes and throws instead of truncating
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(obj, null, 2));
    fs.fsyncSync(fd);
  } catch (err) {
    try { fs.closeSync(fd); } catch (e) {}
    try { fs.unlinkSync(tmp); } catch (e) {}
    throw err;
  }
  fs.closeSync(fd);
  fs.renameSync(tmp, DATA_FILE);
  return obj;
}

// Top-level shape check for a state document. A PUT replaces the whole document, so
// profile / logs are required (a partial payload would silently wipe the rest);
// everything else stays permissive — unknown keys and null numerics are normal.
function validateState(s) {
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(s)) return 'payload must be an object';
  if (!isObj(s.profile)) return 'profile must be an object';
  if (!isObj(s.logs)) return 'logs must be an object keyed by day';
  for (const k of Object.keys(s.logs)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return 'logs key is not a YYYY-MM-DD day: ' + k;
    if (s.logs[k] != null && !isObj(s.logs[k])) return 'log for ' + k + ' must be an object';
  }
  return null;
}

/* ------------------------------- helpers -------------------------------- */

// CORS: only the native app shells (Capacitor WebView origins) may call the API
// cross-origin. Browsers on the LAN are same-origin and unaffected; arbitrary
// websites stay blocked because their Origin is never in this list.
const APP_ORIGINS = new Set([
  'http://localhost', 'https://localhost',
  'capacitor://localhost', 'ionic://localhost',
]);

function corsHeaders(req) {
  const origin = req.headers.origin;
  if (!origin || !APP_ORIGINS.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
  };
}

function sendJSON(res, status, payload, req) {
  const body = JSON.stringify(payload);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  }, req ? corsHeaders(req) : {}));
  res.end(body);
}

function readBody(req, limitBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limitBytes) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function safeStaticPath(urlPath) {
  // strip query, decode (a malformed %-escape is a refusal, not a crash), prevent traversal
  let clean;
  try { clean = decodeURIComponent(urlPath.split('?')[0]); } catch (e) { return null; }
  if (clean.includes('\0')) return null;   // fs would throw synchronously on an embedded NUL
  const rel = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '');
  const full = path.normalize(path.join(PUBLIC_DIR, rel));
  if (full !== PUBLIC_DIR && !full.startsWith(PUBLIC_DIR + path.sep)) return null;
  return full;
}

function serveStatic(req, res) {
  const full = safeStaticPath(req.url);
  if (!full) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.stat(full, (err, stat) => {
    if (err || !stat.isFile()) {
      // a missing *file* (has an extension) is a 404; unknown routes fall back to the SPA
      if (path.extname(full)) { res.writeHead(404).end('Not found'); return; }
      const fallback = path.join(PUBLIC_DIR, 'index.html');
      fs.readFile(fallback, (e2, buf) => {
        if (e2) { res.writeHead(404).end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(buf);
      });
      return;
    }
    const ext = path.extname(full).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') { res.end(); return; }
    // pipeline: a read error mid-stream tears the socket down instead of leaving the client hanging
    pipeline(fs.createReadStream(full), res, (e3) => { if (e3) res.destroy(); });
  });
}

/* --------------------------- food vision (AI) --------------------------- */
// Estimates a food photo / description for the app and returns fixed-shape nutrition JSON.
// Two providers, one output contract:
//   anthropic (default) — Claude through the official Anthropic SDK (public/js/claude-ai.js:
//     structured outputs, default model claude-sonnet-5-5). Without ANTHROPIC_API_KEY it goes
//     to the local CLIProxyAPI, which also serves the Messages API, so no cloud key lives here.
//     The SDK is loaded only for this endpoint; the rest of the server needs no npm install.
//   openai — any OpenAI-compatible Chat Completions endpoint (public/js/nutrition-ai.js: forced
//     tool call), e.g. AI_PROVIDER=openai AI_BASE_URL=https://api.openai.com AI_MODEL=gpt-6-luna.
// Env: AI_PROVIDER, AI_BASE_URL, AI_API_KEY, AI_MODEL (the older CLIPROXY_* names still work);
// ANTHROPIC_API_KEY on its own calls the Claude API directly. The phone can also call a
// provider itself (Me → AI food estimates) and then never touches this endpoint.
const NutritionAI = require('./public/js/nutrition-ai.js');
const ClaudeAI = require('./public/js/claude-ai.js');
const ENV = process.env;
const AI_PROVIDER = String(ENV.AI_PROVIDER || 'anthropic').toLowerCase() === 'openai' ? 'openai' : 'anthropic';
const AI_CLAUDE_DIRECT = AI_PROVIDER === 'anthropic' && !!ENV.ANTHROPIC_API_KEY && !(ENV.AI_BASE_URL || ENV.CLIPROXY_URL);
const AI_BASE_URL = NutritionAI.normalizeBaseUrl(AI_CLAUDE_DIRECT ? ClaudeAI.DEFAULT_BASE : (ENV.AI_BASE_URL || ENV.CLIPROXY_URL || 'http://127.0.0.1:8317'));
const AI_API_KEY = (AI_CLAUDE_DIRECT ? ENV.ANTHROPIC_API_KEY : (ENV.AI_API_KEY || ENV.CLIPROXY_KEY)) || 'your-api-key-1';
const AI_MODEL = ENV.AI_MODEL || ENV.CLIPROXY_MODEL || (AI_PROVIDER === 'anthropic' ? ClaudeAI.DEFAULT_MODEL : 'claude-sonnet-4-6');
const AI_IS_LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(AI_BASE_URL);

async function analyzeFood({ image, text, hint } = {}) {
  const opts = { baseUrl: AI_BASE_URL, apiKey: AI_API_KEY, model: AI_MODEL, image, text, hint, timeoutMs: 60000 };
  try {
    return AI_PROVIDER === 'anthropic' ? await ClaudeAI.analyze(opts) : await NutritionAI.analyze(opts);
  } catch (err) {
    if (err && err.code === 'network' && AI_IS_LOCAL) {
      throw new Error('AI service connection failed: make sure CLIProxyAPI is running at ' + AI_BASE_URL + ' (' + err.message + ')');
    }
    throw err;
  }
}

/* ------------------------------- routing -------------------------------- */

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    // nothing thrown inside a request may take the server down
    const unreadable = err instanceof DataUnreadable;
    if (!unreadable) console.error('[vital] request failed:', (err && err.stack) || err);
    if (res.headersSent) { res.destroy(); return; }
    try {
      sendJSON(res, unreadable ? 503 : 500, { error: unreadable ? 'data file unreadable — see the server log' : 'internal error' }, req);
    } catch (e) { res.destroy(); }
  });
});

async function handle(req, res) {
  const { method, url } = req;

  // CORS preflight for the native app (PUT/POST with JSON body triggers one)
  if (method === 'OPTIONS' && url.startsWith('/api/')) {
    res.writeHead(204, Object.assign({
      'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    }, corsHeaders(req)));
    res.end();
    return;
  }

  if (url === '/api/health') {
    // ok stays true (the phone's Test connection keys on it); `data` says whether the store is usable
    let data = 'ok';
    try { readData(); } catch (e) { data = 'unreadable'; }
    // which AI the server estimates meals with (never the key)
    const ai = { provider: AI_PROVIDER, model: AI_MODEL, via: AI_IS_LOCAL ? 'local-proxy' : new URL(AI_BASE_URL).hostname };
    return sendJSON(res, 200, { ok: true, time: new Date().toISOString(), data, ai }, req);
  }

  if (url === '/api/data') {
    if (method === 'GET') {
      return sendJSON(res, 200, readData(), req);
    }
    if (method === 'PUT') {
      // JSON only: a text/plain body would be a CORS "simple request" that any web page
      // on the LAN could fire without a preflight
      if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) {
        return sendJSON(res, 415, { error: 'Content-Type must be application/json' }, req);
      }
      let incoming;
      try {
        incoming = JSON.parse(await readBody(req));
      } catch (err) {
        return sendJSON(res, 400, { error: String(err.message || err) }, req);
      }
      const shapeError = validateState(incoming);
      if (shapeError) return sendJSON(res, 400, { error: shapeError }, req);
      // optimistic concurrency: clients echo the server stamp they last synced from
      // (null before their first sync); a mismatch means another device wrote in
      // between — reject with the current state so the client can merge instead of
      // clobbering it. The key is mandatory: there is no unconditional-overwrite path.
      if (!('baseUpdatedAt' in incoming)) {
        return sendJSON(res, 400, { error: 'baseUpdatedAt is required' }, req);
      }
      const base = incoming.baseUpdatedAt;
      delete incoming.baseUpdatedAt;
      const cur = readData();
      if (cur.updatedAt && base !== cur.updatedAt) {
        return sendJSON(res, 409, { error: 'conflict', current: cur }, req);
      }
      const merged = Object.assign(defaultData(), incoming);
      const saved = writeDataAtomic(merged);
      return sendJSON(res, 200, { ok: true, updatedAt: saved.updatedAt }, req);
    }
    res.writeHead(405, { Allow: 'GET, PUT' }).end('Method Not Allowed');
    return;
  }

  if (url === '/api/analyze-food') {
    if (method !== 'POST') { res.writeHead(405, { Allow: 'POST' }).end('Method Not Allowed'); return; }
    let parsed;
    try { parsed = JSON.parse((await readBody(req)) || '{}'); }
    catch (err) { return sendJSON(res, 400, { ok: false, error: 'invalid JSON body' }, req); }
    if (!parsed || typeof parsed !== 'object') parsed = {};
    try {
      const { image, hint, text } = parsed;
      const hasImage = typeof image === 'string' && image.startsWith('data:image/');
      const hasText = typeof text === 'string' && text.trim().length > 0;
      if (!hasImage && !hasText) {
        return sendJSON(res, 400, { ok: false, error: 'expected { image: "data:image/...;base64,..." } or { text: "..." }' }, req);
      }
      const nutrition = await analyzeFood({ image: hasImage ? image : null, text: hasText ? text.trim() : null, hint });
      return sendJSON(res, 200, { ok: true, nutrition }, req);
    } catch (err) {
      const msg = String((err && err.message) || err);
      const status = /connection failed|ECONNREFUSED|abort|timed out|timeout/i.test(msg) ? 503 : 502;
      return sendJSON(res, status, { ok: false, error: msg }, req);
    }
  }

  if (method === 'GET' || method === 'HEAD') {
    return serveStatic(req, res);
  }

  res.writeHead(404).end('Not found');
}

process.on('unhandledRejection', (err) => { console.error('[vital] unhandled rejection:', (err && err.stack) || err); });

ensureData();
try { readData(); } catch (e) { console.error(`[vital] WARNING: ${DATA_FILE} is unreadable — the API answers 503 until it is restored from ${BACKUP_DIR} (or moved aside so the next device that syncs re-uploads its copy)`); }
server.listen(PORT, HOST, () => {
  const nets = require('os').networkInterfaces();
  const lan = [];
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal) lan.push(ni.address);
    }
  }
  console.log('');
  console.log('  ❤  Vital — Health Tracker is running');
  console.log('  ───────────────────────────────────────');
  console.log(`  Local:    http://localhost:${PORT}`);
  for (const ip of lan) console.log(`  Network:  http://${ip}:${PORT}   (open on your phone)`);
  console.log(`  Data:     ${DATA_FILE}`);
  console.log('  ───────────────────────────────────────');
  console.log('  Press Ctrl+C to stop');
  console.log('');
});
