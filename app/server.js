'use strict';
// Scale Play — separate giantess/tiny POV_DIR() chat app. Zero npm deps.
// Serves only app/public, /assets, and /api. Never serves data/ or inbox/.
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const storage = require('./storage');
const profiles = require('./profiles');
storage.autoMigrateLegacyFromAppRoot();
const ROOT = storage.APP_ROOT;
const PUBLIC = path.join(__dirname, 'public');
const ASSETS_DIR = () => profiles.activeDirs().assets;
const BUNDLED_ASSETS = path.join(ROOT, 'assets');
const DATA_DIR = () => profiles.activeDirs().data;
const SESSIONS_DIR = () => path.join(DATA_DIR(), 'sessions');
const INBOX_DIR = () => profiles.activeDirs().inbox;
const BRANCHES_DIR = () => path.join(DATA_DIR(), 'branches');
const TEMPLATES_DIR = () => path.join(DATA_DIR(), 'templates');
const templates = require('./templates');
const contentSettings = require('./content-settings');
const keyvault = require('./keyvault');
const APP_VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).version || '0.3.0'; } catch { return '0.3.0'; } })();
keyvault.autoLoadOnBoot();
const AUDIO_DIR = () => path.join(ASSETS_DIR(), 'audio');
const ISEKAI_CONFIG = '/workspace/isekai-story/config.json';
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 3460;
const { spawn } = require('child_process');

const WORLDS = [
  { id: 'fantasy', title: 'Fantasy', blurb: 'A sunlit kingdom of towers, markets, and mossy ruins, seen from the height of a grass blade.', accent: '#e8c46a', cardImage: '/assets/worlds/fantasy.jpg', arrivalImage: '/assets/pov/fantasy_maren_style_match.jpg' },
  { id: 'modern', title: 'Modern World', blurb: 'An ordinary city afternoon of sidewalks, cafés, and stairwells, built for people a hundred times your size.', accent: '#8ec8ff', cardImage: '/assets/worlds/modern.jpg', arrivalImage: '/assets/pov/modern_nina_style_match.jpg' },
];
const SCENARIOS = {
  fantasy: [
    { id: 'arrival', title: 'Arrival', blurb: 'Begin in the fantasy kingdom, from the height of a grass blade.' },
    { id: 'summoned-tiny', title: 'The Summoned Tiny', blurb: 'You arrive as a custom-ordered tiny, shipped to Neri Ash, a shy cat-eared adventurer who is still learning how to take the lead.' },
  ],
  modern: [
    { id: 'arrival', title: 'Arrival', blurb: 'Begin in the modern city, from down at ground level.' },
  ],
};
function scenariosFor(worldId) { return SCENARIOS[worldId] || []; }


const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg',
};

function send(res, code, body, type = 'application/json; charset=utf-8', headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': buf.length, 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(buf);
}
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}
async function readJson(file, fallback) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}
async function writeJsonAtomic(file, obj) {
  const tmp = file + '.tmp.' + process.pid + '.' + crypto.randomBytes(3).toString('hex');
  await fsp.writeFile(tmp, JSON.stringify(obj, null, 2) + '\n');
  await fsp.rename(tmp, file);
}
function safeJoin(base, rel) {
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch { return null; }
  if (decoded.includes('\0')) return null;
  const full = path.resolve(base, '.' + path.posix.normalize('/' + decoded));
  if (full !== base && !full.startsWith(base + path.sep)) return null;
  return full;
}
async function serveFile(res, file, cache, req) {
  try {
    let actualFile = file;
    let negotiatedWebp = false;
    if (/\.png$/i.test(file) && req && req.headers && /image\/webp/i.test(String(req.headers.accept || ''))) {
      const webpSibling = file.replace(/\.png$/i, '.webp');
      try {
        const wst = await fsp.stat(webpSibling);
        if (wst.isFile()) { actualFile = webpSibling; negotiatedWebp = true; }
      } catch {}
    }
    const st = await fsp.stat(actualFile);
    if (!st.isFile()) return send(res, 404, { error: 'not found' });
    const etag = '"' + (negotiatedWebp ? 'w-' : '') + st.size.toString(16) + '-' + Math.round(st.mtimeMs).toString(16) + '"';
    const ct = MIME[path.extname(actualFile).toLowerCase()] || 'application/octet-stream';
    const headers = { 'Cache-Control': cache, 'ETag': etag };
    if (/\.png$/i.test(file)) headers['Vary'] = 'Accept';
    if (req && req.headers && req.headers['if-none-match'] === etag) {
      res.writeHead(304, Object.assign({ 'Content-Type': ct, 'X-Content-Type-Options': 'nosniff' }, headers));
      return res.end();
    }
    const data = await fsp.readFile(actualFile);
    return send(res, 200, data, ct, headers);
  } catch { return send(res, 404, { error: 'not found' }); }
}
function sessionPath(id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  return path.join(SESSIONS_DIR(), id + '.json');
}
const clean = (v, max) => (typeof v === 'string' ? v : '').trim().slice(0, max);


async function webhookConfig() {
  const c = await readJson(ISEKAI_CONFIG, {});
  return {
    webhookUrl: process.env.SCALE_WEBHOOK_URL || c.webhookUrl || '',
    webhookKey: process.env.ROUTINE_WEBHOOK_SECRET_A635AD5AA79F || c.webhookKey || '',
  };
}
async function postWebhook(payload, timeoutMs) {
  const cfg = await webhookConfig();
  if (!cfg.webhookUrl || !cfg.webhookKey) return { sent: false, reason: 'webhook not configured', retry: false };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs || 8000);
  try {
    const res = await fetch(cfg.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.webhookKey,
        'X-Automation-Key': cfg.webhookKey,
      },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    return { sent: res.ok, status: res.status, reason: res.ok ? '' : 'http ' + res.status, retry: res.status >= 500 };
  } catch (e) {
    const reason = e.name === 'AbortError' ? 'timeout' : String(e.message || e);
    return { sent: false, reason, retry: true };
  } finally { clearTimeout(t); }
}

// Player send must not wait on the crew ping. Retry timeouts and server errors in the background.
async function deliverWebhook(entry) {
  await attachStoryMemory(entry);
  const waits = [0, 1500, 4000];
  let wh = { sent: false, reason: 'not attempted' };
  for (let i = 0; i < waits.length; i++) {
    if (waits[i]) await new Promise((r) => setTimeout(r, waits[i]));
    wh = await postWebhook(entry);
    entry.webhook = wh.sent ? 'sent ' + wh.status : wh.reason;
    entry.webhookAttempts = i + 1;
    try {
      const pending = await readJson(path.join(INBOX_DIR(), 'pending.json'), null);
      if (pending && pending.id === entry.id) {
        pending.webhook = entry.webhook;
        pending.webhookAttempts = entry.webhookAttempts;
        await writeJsonAtomic(path.join(INBOX_DIR(), 'pending.json'), pending);
      }
    } catch (e) {
      console.log('[webhook] pending update failed', e.message || e);
    }
    console.log('[webhook]', entry.id, 'attempt', i + 1, entry.webhook);
    if (wh.sent || !wh.retry) break;
  }
  return wh;
}

function branchRoot(sessionId) { return path.join(BRANCHES_DIR(), sessionId); }
function branchFile(sessionId, branchId) {
  if (!/^[a-z0-9-]{1,40}$/.test(branchId)) return null;
  return path.join(branchRoot(sessionId), branchId + '.json');
}
function snapshotOf(session) {
  return {
    messages: session.messages || [],
    scene: session.scene || {},
    status: session.status || 'ready',
    sceneEdit: session.sceneEdit || null,
    animation: session.animation || null,
    sceneAlts: session.sceneAlts || [],
    updatedAt: session.updatedAt || new Date().toISOString(),
  };
}
async function ensureBranches(session) {
  const root = branchRoot(session.id);
  await fsp.mkdir(root, { recursive: true });
  const indexFile = path.join(root, 'index.json');
  let idx = await readJson(indexFile, null);
  if (!idx || !Array.isArray(idx.branches) || !idx.branches.length) {
    idx = { activeBranch: 'main', branches: [{ id: 'main', name: 'Main', parentBranch: null, forkedFromIndex: null, updatedAt: new Date().toISOString() }] };
    await writeJsonAtomic(indexFile, idx);
    await writeJsonAtomic(path.join(root, 'main.json'), snapshotOf(session));
  }
  if (!session.branchId) session.branchId = idx.activeBranch || 'main';
  return idx;
}
async function saveActiveSnapshot(session) {
  const idx = await ensureBranches(session);
  const id = session.branchId || idx.activeBranch || 'main';
  const file = branchFile(session.id, id);
  if (file) await writeJsonAtomic(file, snapshotOf(session));
  const b = idx.branches.find(x => x.id === id);
  if (b) b.updatedAt = new Date().toISOString();
  idx.activeBranch = id;
  await writeJsonAtomic(path.join(branchRoot(session.id), 'index.json'), idx);
  return idx;
}
function sceneFromMessages(messages, fallback) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].image) {
      return { image: messages[i].image, caption: messages[i].caption || (fallback && fallback.caption) || '', imageStatus: 'ready' };
    }
  }
  return fallback || { image: '', caption: '', imageStatus: 'ready' };
}

function latestImageTarget(session) {
  const messages = session.messages || [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m && m.image) return { index: i, image: m.image, message: m };
  }
  const sceneImage = session.scene && session.scene.image;
  if (sceneImage) return { index: -1, image: sceneImage, message: null };
  return null;
}
async function recordSideRequest(entry, session) {
  await fsp.appendFile(path.join(INBOX_DIR(), 'history.jsonl'), JSON.stringify(entry) + '\n');
  // Don't cover a story action the crew has not answered yet.
  if (!session || session.status !== 'processing') await writeJsonAtomic(path.join(INBOX_DIR(), 'pending.json'), entry);
  await writeJsonAtomic(path.join(INBOX_DIR(), 'pending-scene.json'), entry);
}


function rememberAlt(session, messageIndex, image, kind, request) {
  if (!image) return;
  if (!Array.isArray(session.sceneAlts)) session.sceneAlts = [];
  if (session.sceneAlts.some(a => a && a.image === image && a.messageIndex === messageIndex)) return;
  session.sceneAlts.push({ messageIndex, image, kind: kind || 'edit', request: request || '' });
}
function imageTargetAt(session, index) {
  const messages = session.messages || [];
  if (Number.isInteger(index) && index >= 0 && messages[index] && messages[index].image) {
    return { index, image: messages[index].image, message: messages[index] };
  }
  return latestImageTarget(session);
}

function publicImagePath(image) {
  const img = clean(image, 300);
  if (!img.startsWith('/assets/')) return null;
  const file = safeJoin(ASSETS_DIR(), img.slice('/assets'.length));
  if (!file || path.basename(file).startsWith('.')) return null;
  return img;
}

const VOICE = { narrator: 'en-GB-SoniaNeural', player: 'en-US-AnaNeural', storyteller: 'en-GB-SoniaNeural', system: 'en-US-AriaNeural' };
const EL_VOICE = {
  narrator: { id: 'Xb7hH8MSUJpSbSDYk0k2', name: 'Alice' },
  storyteller: { id: 'Xb7hH8MSUJpSbSDYk0k2', name: 'Alice' },
  player: { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica' },
  system: { id: 'XrExE9yKIg1WjnnlVkGX', name: 'Matilda' },
};
function findEdgeTts() {
  const cands = [path.join(process.env.HOME || '/home/box', '.local/bin/edge-tts'), '/usr/local/bin/edge-tts', '/usr/bin/edge-tts'];
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}
function runEdgeTts(bin, voice, text, outFile) {
  return new Promise((resolve) => {
    const tmp = outFile + '.part.' + process.pid;
    const p = spawn(bin, ['--voice', voice, '--file', '/dev/stdin', '--write-media', tmp], { stdio: ['pipe', 'ignore', 'pipe'] });
    let err = '';
    const timer = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} }, 30000);
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => { clearTimeout(timer); resolve({ ok: false, err: String(e) }); });
    p.on('close', async (code) => {
      clearTimeout(timer);
      try {
        const st = await fsp.stat(tmp);
        if (code === 0 && st.size > 500) { await fsp.rename(tmp, outFile); return resolve({ ok: true }); }
      } catch {}
      try { await fsp.unlink(tmp); } catch {}
      resolve({ ok: false, err: err.slice(0, 300) });
    });
    p.stdin.on('error', () => {});
    p.stdin.end(text);
  });
}

function runElevenLabs(voiceId, text, outFile) {
  return new Promise(async (resolve) => {
    const key = resolveApiKey('elevenlabs', 'tts');
    if (!key) return resolve({ ok: false, err: 'no elevenlabs key' });
    const tmp = outFile + '.part.' + process.pid;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      const r = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voiceId) + '?output_format=mp3_44100_128', {
        method: 'POST',
        headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }),
        signal: ctrl.signal,
      });
      if (!r.ok) {
        const err = (await r.text()).slice(0, 200);
        return resolve({ ok: false, err: 'elevenlabs ' + r.status + ' ' + err });
      }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 500) return resolve({ ok: false, err: 'elevenlabs short audio' });
      await fsp.writeFile(tmp, buf);
      await fsp.rename(tmp, outFile);
      resolve({ ok: true });
    } catch (e) {
      try { await fsp.unlink(tmp); } catch {}
      resolve({ ok: false, err: String(e && e.message || e).slice(0, 200) });
    } finally {
      clearTimeout(timer);
    }
  });
}


const VOICE_CATALOG = '/workspace/voice-cast/catalog/shared-voices.json';
const ACCOUNT_CATALOG = '/workspace/voice-cast/catalog/account-voices.json';
let castCache = { key: '', pool: [] };
async function loadFemaleEnglishPool() {
  let key = '';
  try {
    const a = await fsp.stat(VOICE_CATALOG);
    const b = await fsp.stat(ACCOUNT_CATALOG).catch(() => null);
    key = a.mtimeMs + ':' + (b ? b.mtimeMs : 0);
  } catch { return []; }
  if (castCache.key === key && castCache.pool.length) return castCache.pool;
  const pool = [];
  const seen = new Set();
  const add = (v, source) => {
    if (!v || !v.voice_id || seen.has(v.voice_id)) return;
    const gender = String(v.gender || '').toLowerCase();
    const lang = String(v.language || '').toLowerCase();
    if (gender !== 'female') return;
    if (lang && lang !== 'en') return;
    seen.add(v.voice_id);
    pool.push({ id: v.voice_id, name: v.name || v.voice_id, source });
  };
  try {
    const acct = JSON.parse(await fsp.readFile(ACCOUNT_CATALOG, 'utf8'));
    for (const v of acct) add(v, 'account');
  } catch {}
  try {
    const shared = JSON.parse(await fsp.readFile(VOICE_CATALOG, 'utf8'));
    for (const v of shared) add(v, 'library');
  } catch {}
  castCache = { key, pool };
  return pool;
}
function hashName(name) {
  let h = 2166136261;
  for (const ch of String(name).toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}
function chooseVoice(character, cast, pool, fallback) {
  const key = String(character || 'narrator').trim().toLowerCase() || 'narrator';
  if (cast[key] && cast[key].id) return { key, voice: cast[key], assigned: false };
  const used = new Set(Object.values(cast).map(v => v && v.id).filter(Boolean));
  let voice = null;
  if (fallback && !used.has(fallback.id)) voice = fallback;
  if (!voice && pool.length) {
    const start = hashName(key) % pool.length;
    for (let i = 0; i < pool.length; i++) {
      const cand = pool[(start + i) % pool.length];
      if (!used.has(cand.id)) { voice = cand; break; }
    }
    if (!voice) voice = pool[start];
  }
  if (!voice) voice = fallback;
  return { key, voice, assigned: true };
}


function splitSpoken(text, knownNames) {
  const src = String(text || '');
  const re = /["“]([^"”]+)["”]/g;
  const parts = [];
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    const before = src.slice(last, m.index);
    if (before.trim()) parts.push({ kind: 'narration', text: before.trim() });
    const quote = m[1].trim();
    const after = src.slice(m.index + m[0].length, m.index + m[0].length + 90);
    const pre = src.slice(Math.max(0, m.index - 80), m.index);
    parts.push({ kind: 'dialogue', text: quote, after, pre });
    last = m.index + m[0].length;
  }
  const tail = src.slice(last);
  if (tail.trim()) parts.push({ kind: 'narration', text: tail.trim() });
  if (!parts.length && src.trim()) parts.push({ kind: 'narration', text: src.trim() });

  const nameRe = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/;
  const verb = '(?:says|said|asks|asked|whispers|whispered|laughs|laughed|murmurs|murmured|calls|called|replies|replied|adds|added|repeats|repeated|admits|admitted)';
  let lastName = '';
  const intro = src.match(/\bI(?:'m| am)\s+([A-Z][a-z]+)\b/);
  if (intro) lastName = intro[1];
  const known = (knownNames || []).map(n => String(n || '').trim()).filter(Boolean);
  if (!lastName && known.length) {
    let best = '';
    let bestAt = Infinity;
    for (const n of known) {
      const reName = new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
      const hit = src.search(reName);
      if (hit >= 0 && hit < bestAt) { bestAt = hit; best = n; }
    }
    if (best) lastName = best;
    else if (known.length === 1) lastName = known[0];
  }
  for (const part of parts) {
    if (part.kind !== 'dialogue') continue;
    let name = '';
    const afterName = part.after.match(new RegExp('^\\s*,?\\s*' + nameRe.source + '\\s+' + verb));
    const afterPronoun = part.after.match(new RegExp('^\\s*,?\\s*(?:she|he|they)\\s+' + verb));
    const preName = part.pre.match(new RegExp(nameRe.source + '\\s+' + verb + '\\s*,?\\s*$'));
    const bad = /^(she|he|they|her|him|it)$/i;
    if (afterName && !bad.test(afterName[1])) name = afterName[1];
    else if (preName && !bad.test(preName[1])) name = preName[1];
    else if (lastName) name = lastName;
    if (name) lastName = name.split(/\s+/)[0];
    part.speaker = (name ? name.split(/\s+/)[0] : 'character').toLowerCase();
    delete part.after;
    delete part.pre;
  }
  return parts.filter(part => part.text);
}

const VOICE_CAST_DIR = () => path.join(DATA_DIR(), "voice-cast");
const ttsInflight = new Map();



const CARDS_DIR = () => path.join(DATA_DIR(), 'cards');
function cardsPath(sessionId) {
  if (!/^[a-f0-9-]{36}$/.test(sessionId)) return null;
  return path.join(CARDS_DIR(), sessionId + '.json');
}
function clampPref(v, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(5, Math.max(1, Math.round(n)));
}
function defaultStoryMemory(session) {
  const summoned = session && session.scenario === 'summoned-tiny';
  const cards = [{
    id: 'player',
    name: 'The Traveler',
    role: 'You, the tiny',
    personality: '',
    appearance: 'Adult. Appearance can be customized on this character card.',
    notes: 'The player character—recently arrived and trying to keep track of all the new names.',
  }];
  if (summoned) {
    cards.push({
      id: 'neri',
      name: 'Neri Ash',
      role: 'Shy adventurer',
      personality: 'Shy, careful, and quietly earnest. Soft and hesitant at first, polite, never cruel. She tries to act the way she thinks an adventurer is supposed to, then softens as she gets more comfortable.',
      appearance: 'Adult woman, early to mid 20s. Straight black hair to the shoulders, gold-green eyes, black cat ears and a small black tail. Currently wearing a cream sweater and long black pantyhose.',
      notes: 'Cat ears angle back when she is embarrassed. Her small black tail gives away nerves she is trying to hide.',
    });
  }
  return {
    sessionId: session.id,
    cards,
    prefs: { replyLength: 3, worldDetail: 3, imageStyle: 4 },
    updatedAt: new Date().toISOString(),
  };
}
function sanitizeCards(input, previous) {
  const prev = Array.isArray(previous) ? previous : [];
  if (!Array.isArray(input)) return prev;
  const out = [];
  for (const raw of input.slice(0, 12)) {
    if (!raw || typeof raw !== 'object') continue;
    const id = clean(raw.id, 40).replace(/[^a-z0-9_-]/gi, '') || ('card' + (out.length + 1));
    out.push({
      id,
      name: clean(raw.name, 80) || 'Unnamed',
      role: clean(raw.role, 120),
      personality: clean(raw.personality, 4000),
      appearance: clean(raw.appearance, 4000),
      notes: clean(raw.notes, 4000),
    });
  }
  return out.length ? out : prev;
}
async function loadStoryMemory(session) {
  const file = cardsPath(session.id);
  if (!file) return defaultStoryMemory(session);
  await fsp.mkdir(CARDS_DIR(), { recursive: true });
  let mem = await readJson(file, null);
  if (!mem || !Array.isArray(mem.cards)) {
    mem = defaultStoryMemory(session);
    await writeJsonAtomic(file, mem);
  }
  mem.prefs = {
    replyLength: clampPref(mem.prefs && mem.prefs.replyLength, 3),
    worldDetail: clampPref(mem.prefs && mem.prefs.worldDetail, 3),
    imageStyle: clampPref(mem.prefs && mem.prefs.imageStyle, 4),
  };
  return mem;
}
async function attachStoryMemory(entry) {
  if (!entry || !entry.sessionId) return;
  const file = sessionPath(entry.sessionId);
  if (!file) return;
  const session = await readJson(file, null);
  if (!session) return;
  const mem = await loadStoryMemory(session);
  entry.characterCards = mem.cards;
  entry.storyPrefs = mem.prefs;
  if (session.worldConfig) entry.worldConfig = session.worldConfig;
}

async function recordInbox(entry) {
  await attachStoryMemory(entry);
  await writeJsonAtomic(path.join(INBOX_DIR(), 'pending.json'), entry);
  await fsp.appendFile(path.join(INBOX_DIR(), 'history.jsonl'), JSON.stringify(entry) + '\n');
}


// ---------- Gemini engine ----------
// Reads GEMINI_API_KEY from the process environment at call time only. The key goes in the
// x-goog-api-key header, never in a URL, and is never logged or written to disk.
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
const HANDOFF = path.join(ROOT, 'gemini_handoff.md');
const POV_DIR = () => path.join(ASSETS_DIR(), 'pov');
// gemini-2.5-flash is listed but returns 404 ("no longer available to new users") for this key.
const geminiModel = () => clean(process.env.GEMINI_MODEL, 80) || 'gemini-3.5-flash-lite';
const geminiImageModel = () => clean(process.env.GEMINI_IMAGE_MODEL, 80) || 'gemini-3.1-flash-image';
// Story/image provider selection (Launcher settings -> env vars set by keyvault.js).
function textProvider() { return process.env.SCALEPLAY_TEXT_PROVIDER === 'openai_compat' ? 'openai_compat' : 'gemini'; }
function imageProvider() {
  const ip = process.env.SCALEPLAY_IMAGE_PROVIDER;
  if (ip === 'sd_webui' || ip === 'off' || ip === 'gemini') {
    if (ip === 'gemini' && !process.env.GEMINI_API_KEY) return 'off';
    if (ip === 'sd_webui' && !process.env.SCALEPLAY_SD_WEBUI_URL) return 'off';
    return ip;
  }
  if (textProvider() === 'openai_compat' && !process.env.GEMINI_API_KEY) return 'off';
  return process.env.GEMINI_API_KEY ? 'gemini' : 'off';
}
function aiTextAvailable() {
  if (textProvider() === 'openai_compat') return Boolean(process.env.SCALEPLAY_OPENAI_BASE_URL && process.env.SCALEPLAY_OPENAI_MODEL);
  return Boolean(process.env.GEMINI_API_KEY);
}
// "gemini" is the built-in AI engine name kept for backward compatibility; it now covers
// Google Gemini and any Local / OpenAI-compatible story engine.
const geminiAvailable = () => aiTextAvailable();
function defaultEngine() { return aiTextAvailable() ? 'gemini' : 'crew'; }
function engineOf(session) {
  const e = session && session.engine;
  if (e === 'crew') return 'crew';
  if (e === 'gemini') return aiTextAvailable() ? 'gemini' : 'crew';
  return defaultEngine();
}
// Per-session model and image settings. Defaults keep the previous behavior.
const TEXT_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (fast default)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (paid)' },
];
const IMAGE_MODELS = [
  { id: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image' },
  { id: 'gemini-nano-banana-3', label: 'Nano Banana 3 (paid)' },
  { id: 'gemini-3-pro-image', label: 'Gemini 3 Pro Image' },
];
const IMAGE_MODES = ['off', 'on-demand', 'auto'];
function textModelOf(session) {
  const m = session && session.textModel;
  return TEXT_MODELS.some(x => x.id === m) ? m : geminiModel();
}
function imageModelOf(session) {
  const m = session && session.imageModel;
  return IMAGE_MODELS.some(x => x.id === m) ? m : geminiImageModel();
}
const API_KEYS_FILE = path.join(DATA, 'api-keys.json');
const CUSTOM_BG_META = path.join(DATA, 'custom-bg.json');
const KEY_PERMS = ['text', 'image', 'tts'];
const KEY_PROVIDERS = ['gemini', 'elevenlabs', 'openrouter', 'openai', 'other'];
const PLOT_PACE_GUIDE = {
  1: 'Linger (1/5): stay in the current beat with rich sensory detail and dialogue; do not skip ahead.',
  2: 'Gentle (2/5): advance the conversation or moment slightly with natural slow-burn pacing.',
  3: 'Steady (3/5): move the scene forward at a balanced, natural pace.',
  4: 'Advance (4/5): bring in a clear new development, transition, or next beat.',
  5: 'Big beat (5/5): push the plot forward meaningfully into a major shift or milestone.',
};
function readLocalKeysSync() {
  try {
    const raw = fs.readFileSync(API_KEYS_FILE, 'utf8');
    const j = JSON.parse(raw);
    return Array.isArray(j && j.keys) ? j.keys : [];
  } catch { return []; }
}
async function writeLocalKeys(keys) {
  await fsp.mkdir(DATA, { recursive: true });
  await writeJsonAtomic(API_KEYS_FILE, { version: 1, updatedAt: new Date().toISOString(), keys });
  try { await fsp.chmod(API_KEYS_FILE, 0o600); } catch {}
}
function maskSecret(s) {
  const str = String(s || '');
  if (str.length <= 4) return '••••';
  return '••••••••' + str.slice(-4);
}
function publicKeysPayload() {
  const keys = readLocalKeysSync().map(k => ({
    id: k.id, provider: k.provider, label: k.label || '',
    masked: maskSecret(k.secret),
    permissions: Array.isArray(k.permissions) ? k.permissions : [],
    createdAt: k.createdAt || '',
  }));
  return {
    ok: true, keys,
    envActive: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      elevenlabs: Boolean(resolveApiKey('elevenlabs', 'tts')),
    },
  };
}
function resolveApiKey(provider, permission) {
  const list = readLocalKeysSync();
  for (const k of list) {
    if (k && k.provider === provider && k.secret && (!permission || (Array.isArray(k.permissions) && k.permissions.includes(permission)))) return k.secret;
  }
  if (provider === 'gemini') return process.env.GEMINI_API_KEY || '';
  if (provider === 'elevenlabs') return process.env.ELEVENLABS_API_KEY || '';
  return '';
}
function imagePovOf(session) {
  const v = session && session.imagePov;
  return (v === '3rd' || v === '1st') ? v : '1st';
}
function imagePovDirective(session) {
  return imagePovOf(session) === '3rd'
    ? 'Camera perspective: THIRD-PERSON view showing both the giant character(s) and the tiny player clearly in the frame.'
    : 'Camera perspective: TRUE FIRST-PERSON POV from the tiny player looking out/up at the scene (do not show the tiny player unless in a mirror).';
}
function extractBracketNotes(text) {
  const notes = [];
  const scene = String(text || '').replace(/\[([^\]]+)\]/g, (_, inner) => {
    const trimmed = String(inner || '').trim();
    if (trimmed) notes.push(trimmed);
    return '';
  }).replace(/[ \t]{2,}/g, ' ').trim();
  return { scene, notes };
}

function imageModeOf(session) {
  const m = session && session.imageMode;
  return IMAGE_MODES.includes(m) ? m : 'on-demand';
}
function engineInfo(session) {
  return {
    engine: engineOf(session), geminiAvailable: geminiAvailable(),
    textProvider: textProvider(), imageProvider: imageProvider(),
    openaiModel: textProvider() === 'openai_compat' ? (process.env.SCALEPLAY_OPENAI_MODEL || '') : '',
    openaiBaseUrl: textProvider() === 'openai_compat' ? (process.env.SCALEPLAY_OPENAI_BASE_URL || '') : '',
    geminiModel: textModelOf(session), geminiImageModel: imageModelOf(session),
    textModel: textModelOf(session), imageModel: imageModelOf(session), imageMode: imageModeOf(session), imagePov: imagePovOf(session),
    textModels: TEXT_MODELS, imageModels: IMAGE_MODELS, imageModes: IMAGE_MODES,
  };
}

// The speech verbs server-side splitSpoken() recognizes (present and past).
const SPEECH_VERBS = ['says', 'said', 'asks', 'asked', 'whispers', 'whispered', 'laughs', 'laughed', 'murmurs', 'murmured', 'calls', 'called', 'replies', 'replied', 'adds', 'added', 'repeats', 'repeated', 'admits', 'admitted'];

const REPLY_SCHEMA = {
  type: 'OBJECT',
  properties: { story: { type: 'STRING' }, image_prompt: { type: 'STRING' }, suggest_image: { type: 'BOOLEAN' } },
  required: ['story', 'image_prompt', 'suggest_image'],
};

async function geminiCall(model, body, timeoutMs, ctx) {
  const key = resolveApiKey('gemini', (ctx && ctx.kind === 'image') ? 'image' : 'text');
  const kind = (ctx && ctx.kind) || 'call';
  const tag = '[gemini-' + kind + '] ' + model + (ctx && ctx.sessionId ? ' session ' + ctx.sessionId : '') + (ctx && ctx.attempt ? ' attempt ' + ctx.attempt : '');
  if (!key) return { ok: false, status: 0, error: 'Gemini is not configured on this server.' };
  const limit = timeoutMs || 90000;
  const ctrl = new AbortController();
  const t0 = Date.now();
  console.log(tag, 'start', 'timeout', Math.round(limit / 1000) + 's');
  let timer = null;
  let timedOut = false;
  // Hard deadline for the whole request, including reading the body. It does not rely on
  // fetch honoring the abort signal, so a stalled connection can never hang the turn.
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => { timedOut = true; try { ctrl.abort(); } catch {} resolve({ timedOut: true }); }, limit);
  });
  const work = (async () => {
    const r = await fetch(GEMINI_BASE + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const raw = await r.text();
    return { r, raw };
  })();
  work.catch(() => {}); // if the deadline wins, a later fetch rejection must not become unhandled
  try {
    const winner = await Promise.race([work.then(v => ({ v }), e => ({ e })), deadline]);
    const secs = ((Date.now() - t0) / 1000).toFixed(1) + 's';
    if (winner.timedOut || timedOut) {
      console.log(tag, 'timeout after', secs);
      return { ok: false, status: 0, timedOut: true, error: 'Gemini ' + model + ' timed out after ' + Math.round(limit / 1000) + 's.' };
    }
    if (winner.e) throw winner.e;
    const { r, raw } = winner.v;
    let j = null;
    try { j = JSON.parse(raw); } catch {}
    if (!r.ok) {
      const msg = j && j.error && j.error.message ? String(j.error.message).split('\n')[0].slice(0, 220) : raw.slice(0, 200);
      console.log(tag, 'HTTP', r.status, secs, msg.slice(0, 120));
      return { ok: false, status: r.status, error: 'Gemini ' + model + ' returned HTTP ' + r.status + ': ' + msg };
    }
    console.log(tag, 'done HTTP', r.status, secs, Math.round(raw.length / 1024) + ' KB');
    return { ok: true, status: r.status, json: j || {} };
  } catch (e) {
    const secs = ((Date.now() - t0) / 1000).toFixed(1) + 's';
    if (timedOut || e.name === 'AbortError') {
      console.log(tag, 'timeout after', secs);
      return { ok: false, status: 0, timedOut: true, error: 'Gemini ' + model + ' timed out after ' + Math.round(limit / 1000) + 's.' };
    }
    const cause = e && e.cause ? (e.cause.code || e.cause.message || '') : '';
    const msg = String(e.message || e) + (cause ? ' (' + cause + ')' : '');
    console.log(tag, 'failed after', secs, msg.slice(0, 200));
    return { ok: false, status: 0, error: 'Gemini request failed: ' + msg.slice(0, 200) };
  } finally {
    clearTimeout(timer);
  }
}

function textTimeoutMs(model) {
  return /^gemini-4/.test(String(model || '')) ? 150000 : 90000;
}

function candidateParts(j) {
  const c = j && Array.isArray(j.candidates) ? j.candidates[0] : null;
  return { parts: c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [], finish: c ? c.finishReason : '', block: j && j.promptFeedback ? j.promptFeedback.blockReason : '' };
}

function parseStoryJson(text) {
  let s = String(text || '').trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '').trim();
  let obj = null;
  try { obj = JSON.parse(s); } catch {
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) { try { obj = JSON.parse(s.slice(a, b + 1)); } catch {} }
  }
  if (!obj || typeof obj !== 'object' || typeof obj.story !== 'string' || !obj.story.trim()) {
    // Last resort: a plain-text reply. Keep only the STORY block if the old delimited format shows up.
    let story = s;
    const m = story.match(/===\s*STORY\s*===([\s\S]*?)(?:===\s*IMAGE PROMPT|===\s*END|$)/i);
    if (m) story = m[1];
    story = story.replace(/===\s*IMAGE PROMPT[\s\S]*$/i, '').replace(/^\s*\{[\s\S]*"story"\s*:\s*"/, '').trim();
    if (!story || /^[\s{}\[\]"]*$/.test(story)) return null;
    return { story, image_prompt: '', suggest_image: false, fallback: true };
  }
  return { story: obj.story, image_prompt: typeof obj.image_prompt === 'string' ? obj.image_prompt : '', suggest_image: obj.suggest_image === true, fallback: false };
}

// Repair dialogue whose speech tag ended up inside the closing quote, e.g.
// "Hello, Traveler, she says softly."  ->  "Hello, Traveler," she says softly.
// Only fires when the quote ends with sentence punctuation and holds a comma + name/pronoun + speech verb.
function fixInlineSpeechTags(story) {
  const verb = '(?:' + SPEECH_VERBS.concat(['explains', 'explained', 'answers', 'answered', 'mumbles', 'mumbled']).join('|') + ')';
  const who = '(?:she|he|they|Neri|[A-Z][a-z]+(?: [A-Z][a-z]+)?)';
  const re = new RegExp('(["\u201c])([^"\u201c\u201d\\n]*?\\S)\\s*(,|[.!?])\\s*(' + who + '\\s+' + verb + '\\b[^"\u201c\\u201d\\n]*?[.!?])\\s*(["\u201d])', 'g');
  return String(story || '').replace(re, (all, open, spoken, sep, tag, close) => {
    const end = sep === ',' ? ',' : '';
    return open + spoken + (sep === ',' ? '' : sep) + end + close + ' ' + tag.trim();
  });
}

// Only the story text may reach the chat and ElevenLabs. Strip any image-prompt leftovers.
function cleanStory(story) {
  let s = String(story || '').replace(/\r\n/g, '\n');
  s = s.replace(/^\s*===\s*STORY\s*===\s*/i, '');
  s = s.replace(/\n*\s*===\s*(IMAGE PROMPT|END)[\s\S]*$/i, '');
  s = s.replace(/\n+\s*(image[ _-]?prompt|suggest[ _-]?image)\s*[:=][\s\S]*$/i, '');
  return s.trim();
}

const LENGTH_GUIDE = ['', 'short, about 1 short paragraph', 'a bit short, about 2 paragraphs', 'medium, about 3 paragraphs', 'a bit long, about 4 paragraphs', 'long, about 5 or more paragraphs'];
const DETAIL_GUIDE = ['', 'light: only what the tiny notices', 'a bit light', 'medium', 'detailed: textures, sounds, crowd, light', 'deep: rich sensory and world detail, while still leaving the move to the player'];
const STYLE_GUIDE = ['', 'realistic', 'more realistic', 'in between realistic and anime', 'more anime', 'anime'];

async function buildGeminiSystemPrompt(session) {
  const mem = await loadStoryMemory(session);
  const customWorld = session && session.worldConfig && typeof session.worldConfig === 'object' ? session.worldConfig : null;
  let handoff = '';
  if (!customWorld) {
    try { handoff = await fsp.readFile(HANDOFF, 'utf8'); } catch {}
    // Drop the handoff's standalone "bringing a reply back" notes; the API handles publishing.
    handoff = handoff.replace(/\*\*Bringing a reply back into Scale Play:\*\*[\s\S]*?(?=\n## )/, '');
  }
  const prefs = mem.prefs;
  const cards = (mem.cards || []).map(c => [
    '### ' + (c.name || c.id),
    c.role ? '- Role: ' + c.role : '',
    c.personality ? '- Personality: ' + c.personality : '',
    c.appearance ? '- Appearance: ' + c.appearance : '',
    c.notes ? '- Notes: ' + c.notes : '',
  ].filter(Boolean).join('\n')).join('\n\n');
  const summoned = session.scenario === 'summoned-tiny';
  return [
    'You are the storyteller engine inside the Scale Play app. Follow the Scale Play handoff below, then the live session data, which overrides the handoff wherever they differ (live character cards, live sliders, and the active branch conversation).',
    '',
    customWorld ? '===== CUSTOM WORLD & TEMPLATE CONFIG =====' : '===== SCALE PLAY HANDOFF =====',
    customWorld ? templates.compileWorldPrompt(contentSettings.applyToTemplate(customWorld, contentSettings.load())) : (handoff.trim() || '(handoff file missing; follow the live data and rules below)'),
    contentSettings.storyRules(contentSettings.load()),
    customWorld ? '===== END CUSTOM WORLD CONFIG =====' : '===== END HANDOFF =====',
    '',
    '===== LIVE SESSION =====',
    'World: ' + (session.worldTitle || session.world) + '. Scenario: ' + (session.scenarioTitle || session.scenario || 'arrival') + '. Active branch: ' + (session.branchId || 'main') + '.',
    summoned ? '' : 'This is not The Summoned Tiny scenario. Use the live cards below; Neri Ash and Footbond details apply only if the story has introduced them.',
    '',
    'Live character cards:',
    cards || '(none)',
    '',
    'Live sliders:',
    '- Reply length: ' + prefs.replyLength + ' of 5 (' + LENGTH_GUIDE[prefs.replyLength] + ').',
    '- World detail: ' + prefs.worldDetail + ' of 5 (' + DETAIL_GUIDE[prefs.worldDetail] + ').',
    '- Image style: ' + prefs.imageStyle + ' of 5 (' + STYLE_GUIDE[prefs.imageStyle] + '; 1 is Realistic, 5 is Anime).',
    '===== END LIVE SESSION =====',
    '',
    '===== OUTPUT: STRUCTURED JSON ONLY =====',
    'Reply with one JSON object and nothing else, with exactly these fields:',
    '- "story": the story reply text shown to the player and read aloud by ElevenLabs. Plain prose only.',
    '- "image_prompt": a complete image-generation prompt for this moment, always filled in even when no picture is needed.',
    '- "suggest_image": true when the framing, location, outfit, or scenery changed enough that a new picture is worth making; false for small back-and-forth.',
    'Never put image-prompt text, labels, headings, JSON, or notes inside "story".',
    '',
    '===== ELEVENLABS VOICE RULES FOR "story" (strict) =====',
    'If the handoff above describes a === STORY === / === IMAGE PROMPT === layout, ignore that layout: the reply is the JSON object described here, with the story text in "story" and the picture description in "image_prompt".',
    'Scale Play splits the story at double quotes: text outside quotes is read by Alice (narrator), and quoted speech is read by the speaker\'s voice (Jessica for Neri).',
    '1. Reserve double quotes ("..." or “...”) strictly for spoken dialogue. NEVER put double quotes around skill names (such as Footbond, Split Selves), thoughts, terms, titles, written signs, or emphasis. Write those as plain words or in *italics*.',
    '2. Always pair ' + 'Neri\'s' + ' (and any named NPC\'s) spoken dialogue with one of these recognized speech verbs, placed right before or right after the quote, together with her name or a pronoun: ' + SPEECH_VERBS.join(', ') + '.',
    '   Examples: Neri says, "..."  /  "...," she whispers.  /  "...," Neri asks.',
    '   Other verbs (smiles, nods, giggles, thinks, and so on) are NOT recognized, so do not use them as the speech tag.',
    '3. Do not write the player\'s spoken lines unless they wrote them themselves. A quote with no clear speaker falls back to the last named speaker.',
    '4. The speech tag always goes OUTSIDE the quotation marks. Wrong: "Hello, Traveler, she says softly." Right: "Hello, Traveler," she says softly. Never close the quote after the tag.',
    '5. Keep paragraphs short, second person from the tiny\'s point of view, and end naturally inside the moment. NEVER end with immersion-breaking meta menus or "now, do you want to do A or B?" prompts — let the scene breathe so it feels like a real peer-to-peer story.',
    '',
    '===== IMAGE PROMPT RULES FOR "image_prompt" =====',
    customWorld
      ? '- Follow the Custom World Art & Camera Defaults above: ' + templates.compileImageDirectives(contentSettings.applyToTemplate(customWorld, contentSettings.load())) + ' ' + contentSettings.geminiAvoidLine(contentSettings.load())
      : '- Camera: true first-person from the tiny by default. Use third person only if the player asked for third person or another view. Show the tiny player\'s model only in a mirror or when they ask.',
    customWorld
      ? '- Keep characters consistent with the live character cards above.'
      : '- Scale: the player is 2 cm tall; make surfaces, hands, and rooms feel enormous from their height.',
    customWorld
      ? null
      : '- Keep characters consistent with their cards: Neri has straight black shoulder-length hair, gold-green eyes, black cat ears and a small black tail; her outfit should fit the scene. When her feet show, prioritize bare feet.',
    customWorld ? null : ('- Style: glossy story style, ' + STYLE_GUIDE[prefs.imageStyle] + ' (image style slider ' + prefs.imageStyle + ' of 5).'),
    customWorld ? null : '- Safety: adults only, the tiny is never harmed, no eating themes.',
    '- Describe the camera, scene, the player\'s position, outfits, expressions, setting, and lighting in one paragraph.',
  ].filter(x => x !== null && x !== undefined).join('\n');
}

function historyContents(session) {
  const msgs = (session.messages || []).slice(-60);
  const out = [];
  for (const m of msgs) {
    if (!m || !m.text) continue;
    const role = m.role === 'player' ? 'user' : 'model';
    let text = m.role === 'system' ? '[Scene setup] ' + m.text : m.text;
    if (m.role === 'player') {
      const parsed = extractBracketNotes(text);
      const oocParts = [];
      if (m.plotPace && PLOT_PACE_GUIDE[m.plotPace]) oocParts.push('Requested pacing: ' + PLOT_PACE_GUIDE[m.plotPace]);
      if (m.plotDirection) oocParts.push('Plot direction: ' + m.plotDirection);
      if (parsed.notes.length) oocParts.push('Inline direction: ' + parsed.notes.join(' | '));
      text = parsed.scene || '(Continue the story naturally.)';
      if (oocParts.length) text += '\n\n[DIRECTOR NOTE — OUT OF CHARACTER, NOT IN-SCENE SPEECH: ' + oocParts.join(' — ') + ']';
    }
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].parts[0].text += '\n\n' + text;
    else out.push({ role, parts: [{ text }] });
  }
  if (!out.length || out[out.length - 1].role !== 'user') out.push({ role: 'user', parts: [{ text: '(Continue the story. I am not taking a particular action or saying anything.)' }] });
  return out;
}

function storyTemperature(session) {
  return (session.worldConfig && Number.isFinite(Number(session.worldConfig.temperature))) ? Math.min(1.5, Math.max(0.2, Number(session.worldConfig.temperature))) : 0.9;
}

// fetch with a hard deadline covering the whole body read.
async function fetchTextWithTimeout(url, opts, limitMs) {
  const ctrl = new AbortController();
  let timer = null;
  const deadline = new Promise((resolve) => { timer = setTimeout(() => { try { ctrl.abort(); } catch {} resolve({ timedOut: true }); }, limitMs); });
  const work = (async () => {
    const r = await fetch(url, Object.assign({}, opts, { signal: ctrl.signal }));
    const raw = await r.text();
    return { r, raw };
  })();
  work.catch(() => {});
  try {
    const winner = await Promise.race([work.then(v => ({ v }), e => ({ e })), deadline]);
    if (winner.timedOut) return { ok: false, timedOut: true, error: 'timed out after ' + Math.round(limitMs / 1000) + 's' };
    if (winner.e) {
      const e = winner.e;
      const cause = e && e.cause ? (e.cause.code || e.cause.message || '') : '';
      return { ok: false, error: String(e.message || e) + (cause ? ' (' + cause + ')' : '') };
    }
    return { ok: true, status: winner.v.r.status, httpOk: winner.v.r.ok, raw: winner.v.raw };
  } finally { clearTimeout(timer); }
}

function openaiHistory(session) {
  return historyContents(session).map(c => ({ role: c.role === 'model' ? 'assistant' : 'user', content: c.parts.map(p => p.text || '').join('\n\n') }));
}

function stripThink(text) {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

async function openaiCompatStory(session) {
  const baseUrl = String(process.env.SCALEPLAY_OPENAI_BASE_URL || '').replace(/\/+$/, '');
  const model = process.env.SCALEPLAY_OPENAI_MODEL || '';
  const key = process.env.SCALEPLAY_OPENAI_API_KEY || '';
  if (!baseUrl || !model) return { ok: false, error: 'Local / OpenAI-compatible story engine is missing its Base URL or Model Name. Set them in the Launcher.' };
  const system = await buildGeminiSystemPrompt(session);
  const body = {
    model,
    messages: [{ role: 'system', content: system }].concat(openaiHistory(session)),
    temperature: storyTemperature(session),
  };
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  const tag = '[openai-compat] ' + model;
  let last = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    console.log(tag, 'start attempt', attempt + 1);
    const r = await fetchTextWithTimeout(baseUrl + '/chat/completions', { method: 'POST', headers, body: JSON.stringify(body) }, 120000);
    if (!r.ok) {
      last = 'Story engine request failed: ' + r.error + '. Is ' + baseUrl + ' running?';
      console.log(tag, 'failed', r.error);
      if (r.timedOut) break;
      continue;
    }
    let j = null;
    try { j = JSON.parse(r.raw); } catch {}
    if (!r.httpOk) {
      const msg = j && j.error ? String(typeof j.error === 'string' ? j.error : (j.error.message || JSON.stringify(j.error))).slice(0, 220) : r.raw.slice(0, 200);
      last = 'Story engine returned HTTP ' + r.status + ': ' + msg;
      console.log(tag, 'HTTP', r.status);
      if ([400, 401, 403, 404, 429].includes(r.status)) break;
      continue;
    }
    const choice = j && Array.isArray(j.choices) ? j.choices[0] : null;
    let text = choice && choice.message ? choice.message.content : (choice ? choice.text : '');
    if (Array.isArray(text)) text = text.map(p => (p && typeof p.text === 'string') ? p.text : '').join('');
    text = stripThink(text);
    const parsed = text ? parseStoryJson(text) : null;
    if (parsed && !parsed.fallback) {
      const story = fixInlineSpeechTags(cleanStory(parsed.story));
      if (story) { console.log(tag, 'done'); return { ok: true, story, imagePrompt: clean(parsed.image_prompt, 3000), suggestImage: parsed.suggest_image, fallback: false }; }
    }
    // Smaller local models sometimes answer with plain prose instead of JSON. Keep the story playable.
    const rawText = parsed ? parsed.story : text;
    const story = fixInlineSpeechTags(cleanStory(rawText));
    if (story && !/^\s*[\{\}\[\]"]*\s*$/.test(story)) {
      console.log(tag, 'done (plain-prose fallback)');
      return { ok: true, story, imagePrompt: '', suggestImage: false, fallback: true };
    }
    last = 'Story engine returned an empty reply.';
  }
  return { ok: false, error: last || 'Story engine failed.' };
}

async function geminiStory(session) {
  if (textProvider() === 'openai_compat') return openaiCompatStory(session);
  const system = await buildGeminiSystemPrompt(session);
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: historyContents(session),
    generationConfig: { responseMimeType: 'application/json', responseSchema: REPLY_SCHEMA, temperature: (session.worldConfig && Number.isFinite(Number(session.worldConfig.temperature))) ? Math.min(1.5, Math.max(0.2, Number(session.worldConfig.temperature))) : 0.9 },
  };
  let last = null;
  const model = textModelOf(session);
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await geminiCall(model, body, textTimeoutMs(model), { kind: 'text', sessionId: session.id, attempt: attempt + 1 });
    if (!r.ok) { last = r.error; if (r.timedOut || r.status === 429 || r.status === 404 || r.status === 403 || r.status === 400) break; continue; }
    const { parts, finish, block } = candidateParts(r.json);
    const text = parts.filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('');
    const parsed = parseStoryJson(text);
    if (parsed) {
      const story = fixInlineSpeechTags(cleanStory(parsed.story));
      if (story) return { ok: true, story, imagePrompt: clean(parsed.image_prompt, 3000), suggestImage: parsed.suggest_image, fallback: parsed.fallback };
    }
    last = 'Gemini returned an unreadable reply' + (finish ? ' (' + finish + ')' : '') + (block ? ' (' + block + ')' : '') + '.';
  }
  return { ok: false, error: last || 'Gemini failed.' };
}

// Serialize read-modify-write cycles per session so background replies never clobber each other.
const sessionLocks = new Map();
function withSessionLock(id, fn) {
  const prev = sessionLocks.get(id) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  sessionLocks.set(id, run);
  run.finally(() => { if (sessionLocks.get(id) === run) sessionLocks.delete(id); }).catch(() => {});
  return run;
}
const geminiJobs = new Map(); // sessionId -> branchId currently generating

function branchOf(session) { return session.branchId || 'main'; }

// Runs a Gemini reply for the player turn that is waiting on branchId.
function startGeminiReply(sessionId, branchId) {
  if (geminiJobs.get(sessionId) === branchId) return false;
  geminiJobs.set(sessionId, branchId);
  (async () => {
    const file = sessionPath(sessionId);
    let snap;
    await withSessionLock(sessionId, async () => {
      const s = await readJson(file, null);
      if (!s) return;
      await ensureBranches(s);
      if (branchOf(s) === branchId) snap = JSON.parse(JSON.stringify(s));
      else snap = await readJson(branchFile(sessionId, branchId), null);
      if (snap) { snap.textModel = s.textModel; snap.imageModel = s.imageModel; snap.imageMode = s.imageMode; }
      if (snap) { snap.id = sessionId; snap.world = s.world; snap.worldTitle = s.worldTitle; snap.scenario = s.scenario; snap.scenarioTitle = s.scenarioTitle; snap.branchId = branchId; }
    });
    if (!snap) return;
    const last = (snap.messages || [])[snap.messages.length - 1] || {};
    if (last.role !== 'player') return; // already answered
    const t0 = Date.now();
    console.log('[gemini-text] start session', sessionId, 'branch', branchId, 'model', textModelOf(snap));
    let result;
    try {
      result = await geminiStory(snap);
    } catch (e) {
      result = { ok: false, error: 'Gemini reply failed: ' + String(e && e.message || e).slice(0, 200) };
    }
    console.log('[gemini-text]', result.ok ? 'done' : 'failed', 'session', sessionId, 'branch', branchId, Date.now() - t0, 'ms', result.ok ? '' : result.error);
    await withSessionLock(sessionId, async () => {
      const s = await readJson(file, null);
      if (!s) return;
      await ensureBranches(s);
      const active = branchOf(s) === branchId;
      const target = active ? s : await readJson(branchFile(sessionId, branchId), null);
      if (!target) return;
      const msgs = target.messages || [];
      const tail = msgs[msgs.length - 1] || {};
      if (tail.role !== 'player') return; // someone else answered meanwhile
      if (result.ok) {
        const msg = { id: crypto.randomUUID(), role: 'storyteller', text: result.story, at: new Date().toISOString(), engine: 'gemini', imagePrompt: result.imagePrompt || '', suggestImage: !!result.suggestImage };
        msgs.push(msg);
        target.messages = msgs;
        target.status = 'ready';
        target.scene = Object.assign({}, target.scene || {}, { imageStatus: 'ready' });
        target.sceneEdit = null;
        target.geminiError = '';
        console.log('[gemini] reply session', sessionId, 'branch', branchId, Date.now() - t0, 'ms', 'suggestImage', msg.suggestImage, result.fallback ? '(fallback parse)' : '');
      } else {
        target.status = 'ready';
        target.geminiError = result.error;
        console.log('[gemini] reply failed session', sessionId, 'branch', branchId, result.error);
      }
      target.updatedAt = new Date().toISOString();
      if (active) {
        await writeJsonAtomic(file, s);
        await saveActiveSnapshot(s);
      } else {
        await writeJsonAtomic(branchFile(sessionId, branchId), snapshotOf(Object.assign({}, target, { geminiError: target.geminiError })));
      }
    });
    if (result.ok && imageModeOf(snap) === 'auto' && result.suggestImage && result.imagePrompt) {
      autoGenerateImage(sessionId, branchId).catch(e => console.log('[gemini-auto-image] error', e && e.message || e));
    }
  })().catch(async (e) => {
    console.log('[gemini] job error session', sessionId, e && e.message || e);
    // Never leave the story stuck on Processing.
    try {
      await withSessionLock(sessionId, async () => {
        const file = sessionPath(sessionId);
        const s = await readJson(file, null);
        if (!s) return;
        if (branchOf(s) === branchId && s.status === 'processing') {
          s.status = 'ready';
          s.geminiError = 'Gemini reply failed: ' + String(e && e.message || e).slice(0, 200) + ' Use Resend to try again.';
          s.updatedAt = new Date().toISOString();
          await writeJsonAtomic(file, s);
          await saveActiveSnapshot(s);
        }
      });
    } catch (e2) { console.log('[gemini] could not clear processing', e2 && e2.message || e2); }
  }).finally(() => { if (geminiJobs.get(sessionId) === branchId) geminiJobs.delete(sessionId); });

  return true;
}

// Record a player action for Gemini without touching the crew inbox or webhook.
async function queueGeminiAction(session) {
  session.status = 'processing';
  delete session.geminiError;
  session.scene = Object.assign({}, session.scene || {}, { imageStatus: 'ready' });
  session.updatedAt = new Date().toISOString();
  await ensureBranches(session);
  const file = sessionPath(session.id);
  await writeJsonAtomic(file, session);
  await saveActiveSnapshot(session);
  startGeminiReply(session.id, branchOf(session));
}

function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  return ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
}
async function inlineImagePart(publicPath) {
  const img = publicImagePath(publicPath || '');
  if (!img) return null;
  const file = safeJoin(ASSETS_DIR(), img.slice('/assets'.length));
  try {
    const st = await fsp.stat(file);
    if (!st.isFile() || st.size > 7 * 1024 * 1024) return null;
    return { inlineData: { mimeType: mimeFor(file), data: (await fsp.readFile(file)).toString('base64') } };
  } catch { return null; }
}
function latestImageBefore(messages, index) {
  for (let i = Math.min(index, messages.length - 1); i >= 0; i--) if (messages[i] && messages[i].image) return messages[i].image;
  return '';
}

// Auto mode: draw the newest reply's picture when Gemini suggested one. Failures never block text play.
async function autoGenerateImage(sessionId, branchId) {
  const file = sessionPath(sessionId);
  const s0 = await readJson(file, null);
  if (!s0) return;
  const active0 = branchOf(s0) === branchId;
  const view = active0 ? s0 : await readJson(branchFile(sessionId, branchId), null);
  if (!view) return;
  const msgs = view.messages || [];
  const index = msgs.length - 1;
  const msg = msgs[index];
  if (!msg || msg.role !== 'storyteller' || !msg.imagePrompt || msg.image) return;
  const refs = [latestImageBefore(msgs, index - 1) || (view.scene && view.scene.image) || ''];
  // Optional custom user portrait can be added to assets/portraits/
  console.log('[gemini-image] auto start session', sessionId, 'branch', branchId, 'model', imageModelOf(s0));
  const made = await geminiImage(msg.imagePrompt + '\n' + imagePovDirective(s0) + '\n' + await imageStyleLine(s0) + '\nThe first reference image, if present, is the previous scene; keep character designs consistent with the references.', refs, imageModelOf(s0), { sessionId });
  await withSessionLock(sessionId, async () => {
    const s = await readJson(file, null);
    if (!s) return;
    const active = branchOf(s) === branchId;
    const target = active ? s : await readJson(branchFile(sessionId, branchId), null);
    if (!target) return;
    const list = target.messages || [];
    const at = msg.id ? list.findIndex(m => m && m.id === msg.id) : -1;
    if (at < 0) return;
    if (made.ok) {
      list[at].image = made.image;
      if (!list.slice(at + 1).some(x => x && x.image)) target.scene = { image: made.image, caption: list[at].caption || (target.scene && target.scene.caption) || '', imageStatus: 'ready' };
      delete list[at].imageError;
    } else {
      list[at].imageError = made.error;
    }
    target.updatedAt = new Date().toISOString();
    if (active) { await writeJsonAtomic(file, s); await saveActiveSnapshot(s); }
    else await writeJsonAtomic(branchFile(sessionId, branchId), snapshotOf(target));
    console.log('[gemini-auto-image] session', sessionId, 'branch', branchId, made.ok ? made.image : made.error);
  });
}

async function sdWebuiImage(prompt) {
  const base = String(process.env.SCALEPLAY_SD_WEBUI_URL || '').replace(/\/+$/, '');
  if (!base) return { ok: false, error: 'Stable Diffusion WebUI URL is not set in Launcher settings.' };
  const body = { prompt: String(prompt || ''), negative_prompt: contentSettings.negativePrompt(contentSettings.load()), steps: 24, width: 768, height: 512 };
  console.log('[sd-webui] start');
  const r = await fetchTextWithTimeout(base + '/sdapi/v1/txt2img', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 120000);
  if (!r.ok) return { ok: false, error: 'Stable Diffusion WebUI request failed: ' + r.error + '. Is it running with --api at ' + base + '?' };
  let j = null;
  try { j = JSON.parse(r.raw); } catch {}
  if (!r.httpOk) return { ok: false, error: 'Stable Diffusion WebUI returned HTTP ' + r.status + ': ' + r.raw.slice(0, 200) };
  const b64 = j && Array.isArray(j.images) && typeof j.images[0] === 'string' ? j.images[0] : '';
  if (!b64) return { ok: false, error: 'Stable Diffusion WebUI did not return an image.' };
  const buf = Buffer.from(b64.replace(/^data:image\/[a-z]+;base64,/, ''), 'base64');
  if (buf.length < 8 || buf[0] !== 0x89 || buf.toString('ascii', 1, 4) !== 'PNG') {
    if (!(buf[0] === 0xff && buf[1] === 0xd8)) return { ok: false, error: 'Stable Diffusion WebUI returned data that is not an image.' };
  }
  const ext = (buf[0] === 0xff && buf[1] === 0xd8) ? 'jpg' : 'png';
  await fsp.mkdir(POV_DIR(), { recursive: true });
  const name = 'sd_' + new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + '_' + crypto.randomBytes(3).toString('hex') + '.' + ext;
  await fsp.writeFile(path.join(POV_DIR(), name), buf);
  console.log('[sd-webui] saved', name, buf.length, 'bytes');
  return { ok: true, image: '/assets/pov/' + name };
}

async function geminiImage(prompt, refs, model, imageCtx) {
  const ip = imageProvider();
  if (ip === 'off') return { ok: false, error: 'Image generation is turned off in Launcher settings (text-only mode).' };
  if (ip === 'sd_webui') return sdWebuiImage(prompt);
  imageCtx = imageCtx || {};
  const imageModel = model || geminiImageModel();
  const parts = [{ text: String(prompt || '') + '\n' + contentSettings.geminiAvoidLine(contentSettings.load()) }];
  for (const ref of refs || []) { const p = await inlineImagePart(ref); if (p) parts.push(p); }
  const r = await geminiCall(imageModel, { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }, 120000, { kind: 'image', sessionId: imageCtx.sessionId });
  if (!r.ok) {
    if (r.status === 429) return { ok: false, error: 'Gemini image generation (' + imageModel + ') is over quota or needs billing on this API key right now (HTTP 429). Text play still works.' };
    return { ok: false, error: r.error };
  }
  const { parts: out, finish, block } = candidateParts(r.json);
  const img = out.find(p => p.inlineData && p.inlineData.data);
  if (!img) return { ok: false, error: 'Gemini did not return an image' + (finish ? ' (' + finish + ')' : '') + (block ? ' (' + block + ')' : '') + '.' };
  const mime = img.inlineData.mimeType || 'image/png';
  const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
  await fsp.mkdir(POV_DIR(), { recursive: true });
  const name = 'gemini_' + new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + '_' + crypto.randomBytes(3).toString('hex') + '.' + ext;
  await fsp.writeFile(path.join(POV_DIR(), name), Buffer.from(img.inlineData.data, 'base64'));
  return { ok: true, image: '/assets/pov/' + name };
}

async function imageStyleLine(session) {
  if (session && session.worldConfig) return templates.compileImageDirectives(contentSettings.applyToTemplate(session.worldConfig, contentSettings.load()));
  const mem = await loadStoryMemory(session);
  const n = mem.prefs.imageStyle;
  return 'Art style: glossy story style, ' + STYLE_GUIDE[n] + ' (style ' + n + ' of 5, 1 realistic to 5 anime). Adults only, the tiny is never harmed, no eating themes.';
}


// Store a Gemini edit result the same way /api/publish stores a crew edit: as a preview to accept.
async function finishGeminiEdit(res, file, sessionId, made) {
  const out = await withSessionLock(sessionId, async () => {
    const s = await readJson(file, null);
    if (!s || !s.sceneEdit) return s;
    if (made.ok) {
      s.sceneEdit.status = 'ready';
      s.sceneEdit.image = made.image;
      s.sceneEdit.applied = false;
      rememberAlt(s, s.sceneEdit.targetIndex, s.sceneEdit.originalImage, 'original', '');
      rememberAlt(s, s.sceneEdit.targetIndex, made.image, 'edit', s.sceneEdit.request);
      delete s.sceneEdit.error;
    } else {
      s.sceneEdit.status = 'failed';
      s.sceneEdit.error = made.error;
    }
    s.updatedAt = new Date().toISOString();
    await writeJsonAtomic(file, s);
    await saveActiveSnapshot(s);
    return s;
  });
  if (!made.ok) console.log('[gemini-edit] failed session', sessionId, made.error);
  return send(res, 200, { ok: made.ok, error: made.ok ? undefined : made.error, session: Object.assign(out || {}, engineInfo(out)) });
}


// ---------- ElevenLabs voice list for the character-card voice picker ----------
let voicesCache = { at: 0, voices: null, source: '' };
function shortVoiceName(name) { return String(name || '').split(' - ')[0].trim() || String(name || ''); }
function sortVoices(list) {
  const rank = (c) => (c === 'cloned' ? 0 : c === 'professional' ? 1 : c === 'generated' ? 2 : 3);
  return list.slice().sort((a, b) => rank(a.category) - rank(b.category) || a.name.localeCompare(b.name));
}
async function fallbackVoices() {
  const out = [];
  const seen = new Set();
  const add = (id, name, category, labels, description) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    labels = labels || {};
    out.push({ id, name: String(name || id), category: category || '', accent: labels.accent || '', gender: labels.gender || '', description: description || '', previewUrl: '' });
  };
  for (const v of Object.values(EL_VOICE)) add(v.id, v.name, 'premade', {}, '');
  for (const file of [ACCOUNT_CATALOG, VOICE_CATALOG]) {
    try {
      const arr = JSON.parse(await fsp.readFile(file, 'utf8'));
      for (const v of Array.isArray(arr) ? arr : []) add(v.voice_id, v.name, v.category || '', { accent: v.accent, gender: v.gender }, v.description || '');
    } catch {}
  }
  return sortVoices(out);
}
async function listVoices() {
  if (voicesCache.voices && Date.now() - voicesCache.at < 10 * 60 * 1000) return voicesCache;
  const key = resolveApiKey('elevenlabs', 'tts');
  if (key) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': key }, signal: ctrl.signal });
      if (r.ok) {
        const j = await r.json();
        const voices = sortVoices((j.voices || []).filter(v => v && v.voice_id).map(v => {
          const labels = v.labels || {};
          return { id: v.voice_id, name: String(v.name || v.voice_id), category: v.category || '', accent: labels.accent || '', gender: labels.gender || '', description: String(v.description || '').slice(0, 200), previewUrl: v.preview_url || '' };
        }));
        if (voices.length) {
          voicesCache = { at: Date.now(), voices, source: 'elevenlabs' };
          return voicesCache;
        }
      } else {
        console.log('[voices] ElevenLabs returned HTTP', r.status, '- using fallback list');
      }
    } catch (e) {
      console.log('[voices] ElevenLabs fetch failed:', e.name === 'AbortError' ? 'timeout' : String(e.message || e).slice(0, 120), '- using fallback list');
    } finally { clearTimeout(timer); }
  }
  // Cache fallback briefly so a temporary outage does not hammer the API.
  voicesCache = { at: Date.now() - 8 * 60 * 1000, voices: await fallbackVoices(), source: 'fallback' };
  return voicesCache;
}

// Map a card or speaker name to the key /api/tts uses: storyteller for narration, otherwise the
// lowercase first word of the speaker name (splitSpoken uses the first name).
function voiceCastKey(speaker, cards) {
  const raw = String(speaker || '').trim().toLowerCase();
  if (!raw) return '';
  if (['storyteller', 'narrator', 'narration'].includes(raw)) return 'storyteller';
  const card = (cards || []).find(c => c && (String(c.id).toLowerCase() === raw || String(c.name).toLowerCase() === raw));
  if (card && (String(card.id).toLowerCase() === 'player' || /you, the tiny|protagonist/i.test(String(card.role || '')))) return 'player';
  const base = card ? String(card.name || card.id) : raw;
  return base.trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
}
async function loadVoiceCast(sessionId) {
  const cast = await readJson(path.join(VOICE_CAST_DIR(), sessionId + '.json'), {});
  return cast && typeof cast === 'object' && !Array.isArray(cast) ? cast : {};
}

async function handleRequest(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    const m = req.method;

    if (m === 'GET' || m === 'HEAD') {
      if (p === '/' || p === '/index.html') return serveFile(res, path.join(PUBLIC, 'index.html'), 'no-cache');
      if (p === '/launcher' || p === '/launcher.html') return serveFile(res, path.join(PUBLIC, 'launcher.html'), 'no-cache');
      if (p === '/styles.css' || p === '/emoji-kit.js' || p === '/vn-pano.js' || p === '/app.js' || p === '/templates.js' || p === '/settings.js' || p === '/profiles.js' || p === '/feedback.js' || p === '/help.js') return serveFile(res, path.join(PUBLIC, p.slice(1)), 'no-cache', req);
      if (p === '/api/vault/status') return send(res, 200, { ok: true, vault: keyvault.getStatus() }, undefined, { 'Cache-Control': 'no-store' });
      if (p === '/api/keys') return send(res, 200, publicKeysPayload(), undefined, { 'Cache-Control': 'no-store' });
      if (p === '/api/bg-image') {
        const meta = await readJson(CUSTOM_BG_META, null);
        if (!meta || !meta.file) return send(res, 404, { ok: false, error: 'no custom background' });
        return serveFile(res, path.join(DATA, path.basename(meta.file)), 'no-cache');
      }
      if (p === '/favicon.ico') return send(res, 204, Buffer.alloc(0), 'image/x-icon');
      if (p === '/api/health') return send(res, 200, { ok: true, app: 'scale-play', version: APP_VERSION, platform: process.platform, nodeVersion: process.version, uptime: process.uptime(), ...engineInfo(null) });
      if (p === '/api/voices') {
        const v = await listVoices();
        return send(res, 200, { ok: true, source: v.source, voices: v.voices }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/worlds') return send(res, 200, { ok: true, worlds: WORLDS.map(w => ({ ...w, scenarios: scenariosFor(w.id) })) });

      if (p === '/api/profiles') {
        const login = profiles.currentLogin(req, { touch: false });
        return send(res, 200, {
          ok: true,
          enabled: profiles.hasProfiles(),
          profiles: profiles.listProfiles(),
          current: login && login.profile ? profiles.listProfiles().find(x => x.id === login.profile.id) || null : null,
          expired: Boolean(login && login.expired),
        }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/content-settings') {
        return send(res, 200, { ok: true, settings: contentSettings.load(), catalog: contentSettings.publicCatalog() }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/templates') {
        const list = await templates.listTemplates(TEMPLATES_DIR());
        const cs = contentSettings.load();
        list.builtIn = list.builtIn.filter(t => t && (!t.requiredMode || cs.modes[t.requiredMode]));
        return send(res, 200, { ok: true, ...list }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/template') {
        const id = clean(url.searchParams.get('id') || '', 60);
        const tpl = await templates.getTemplate(TEMPLATES_DIR(), id);
        if (!tpl) return send(res, 404, { ok: false, error: 'template not found' });
        if (tpl.requiredMode && !contentSettings.load().modes[tpl.requiredMode]) return send(res, 404, { ok: false, error: 'template not found' });
        return send(res, 200, { ok: true, template: tpl }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/scenarios') {
        const world = WORLDS.find(w => w.id === (url.searchParams.get('world') || ''));
        if (!world) return send(res, 400, { ok: false, error: 'unknown world' });
        return send(res, 200, { ok: true, world: world.id, scenarios: scenariosFor(world.id) });
      }
      if (p === '/api/session') {
        const file = sessionPath(url.searchParams.get('id') || '');
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const s = await readJson(file, null);
        if (!s) return send(res, 404, { ok: false, error: 'not found' });
        const idx = await ensureBranches(s);
        s.branchId = s.branchId || idx.activeBranch;
        s.branches = idx.branches;
        s.storyMemory = await loadStoryMemory(s);
        Object.assign(s, engineInfo(s));
        s.geminiWorking = geminiJobs.has(s.id);
        s.voiceCast = await loadVoiceCast(s.id);
        return send(res, 200, s, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/branches') {
        const file = sessionPath(url.searchParams.get('sessionId') || '');
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const s = await readJson(file, null);
        if (!s) return send(res, 404, { ok: false, error: 'not found' });
        const idx = await ensureBranches(s);
        return send(res, 200, { ok: true, activeBranch: s.branchId || idx.activeBranch, branches: idx.branches }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/storage/info') {
        return send(res, 200, { ok: true, storage: storage.getStorageInfo() }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p.startsWith('/assets/')) {
        const rel = p.slice('/assets'.length);
        const file = safeJoin(ASSETS_DIR(), rel);
        if (!file || path.basename(file).startsWith('.')) return send(res, 403, { error: 'forbidden' });
        if (fs.existsSync(file)) return serveFile(res, file, 'public, max-age=3600');
        const fallback = safeJoin(BUNDLED_ASSETS, rel);
        if (fallback && fs.existsSync(fallback)) return serveFile(res, fallback, 'public, max-age=3600');
        return send(res, 404, { error: 'not found' });
      }
      return send(res, 404, { error: 'not found' });
    }

    if (m === 'POST' && p === '/api/bg-image') {
      const body = await readBody(req, 12 * 1024 * 1024);
      const dataUrl = String(body && body.dataUrl || '');
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\r\n]+)$/);
      if (!match) return send(res, 400, { ok: false, error: 'Please choose a PNG, JPG, WebP, or GIF image.' });
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      if (buf.length > 8 * 1024 * 1024) return send(res, 400, { ok: false, error: 'Image must be 8 MB or smaller.' });
      const prev = await readJson(CUSTOM_BG_META, null);
      if (prev && prev.file) { try { await fsp.unlink(path.join(DATA, path.basename(prev.file))); } catch {} }
      const fileName = 'custom-bg.' + ext;
      await fsp.mkdir(DATA, { recursive: true });
      await fsp.writeFile(path.join(DATA, fileName), buf);
      await writeJsonAtomic(CUSTOM_BG_META, { file: fileName, updatedAt: new Date().toISOString() });
      return send(res, 200, { ok: true, url: '/api/bg-image?v=' + Date.now() });
    }
    if (m === 'DELETE' && p === '/api/bg-image') {
      const prev = await readJson(CUSTOM_BG_META, null);
      if (prev && prev.file) { try { await fsp.unlink(path.join(DATA, path.basename(prev.file))); } catch {} }
      try { await fsp.unlink(CUSTOM_BG_META); } catch {}
      return send(res, 200, { ok: true });
    }
    if (m === 'DELETE' && p === '/api/keys') {
      const body = await readBody(req);
      const id = clean(body && body.id, 80);
      if (!id) return send(res, 400, { ok: false, error: 'missing key id' });
      const next = readLocalKeysSync().filter(k => k && k.id !== id);
      await writeLocalKeys(next);
      return send(res, 200, publicKeysPayload());
    }

    if (m === 'POST') {
      let body;
      try { body = await readBody(req); } catch (e) { return send(res, 400, { ok: false, error: e.message }); }

      if (p === '/api/storage/import') {
        try {
          const summary = storage.importFromFolder((body || {}).sourcePath, { overwrite: Boolean((body || {}).overwrite) });
          keyvault.autoLoadOnBoot();
          return send(res, 200, { ok: true, summary, vault: keyvault.getStatus() });
        } catch (e) {
          return send(res, 400, { ok: false, error: e.message });
        }
      }

      if (p === '/api/vault/test-provider') {
        const kind = (body || {}).kind;
        const base = String((body || {}).baseUrl || '').trim().replace(/\/+$/, '');
        if (kind !== 'openai_compat' && kind !== 'sd_webui') return send(res, 400, { ok: false, error: 'kind must be openai_compat or sd_webui' });
        if (!/^https?:\/\/[^\s]+$/i.test(base)) return send(res, 400, { ok: false, error: 'Enter a Base URL starting with http:// or https://' });
        const apiKey = String((body || {}).apiKey || '').trim();
        const headers = {};
        if (kind === 'openai_compat' && apiKey) headers.Authorization = 'Bearer ' + apiKey;
        const target = base + (kind === 'openai_compat' ? '/models' : '/sdapi/v1/sd-models');
        const r = await fetchTextWithTimeout(target, { method: 'GET', headers }, 8000);
        if (!r.ok) return send(res, 200, { ok: false, error: 'Could not reach ' + target + ': ' + r.error });
        let j = null;
        try { j = JSON.parse(r.raw); } catch {}
        if (!r.httpOk) {
          const msg = j && j.error ? String(typeof j.error === 'string' ? j.error : (j.error.message || '')).slice(0, 200) : r.raw.slice(0, 160);
          return send(res, 200, { ok: false, error: target + ' returned HTTP ' + r.status + (msg ? ': ' + msg : '') });
        }
        let models = [];
        if (kind === 'openai_compat') {
          const list = Array.isArray(j) ? j : (j && Array.isArray(j.data) ? j.data : (j && Array.isArray(j.models) ? j.models : null));
          if (!list) return send(res, 200, { ok: false, error: target + ' did not return an OpenAI-style model list.' });
          models = list.map(m => typeof m === 'string' ? m : (m && (m.id || m.name))).filter(Boolean).map(String);
        } else {
          if (!Array.isArray(j)) return send(res, 200, { ok: false, error: target + ' did not return a Stable Diffusion model list. Start WebUI/Forge with --api.' });
          models = j.map(m => m && (m.model_name || m.title || m.name)).filter(Boolean).map(String);
        }
        return send(res, 200, { ok: true, kind, models: models.slice(0, 100) }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/keys') {
        const provider = clean(body.provider, 40).toLowerCase();
        if (!KEY_PROVIDERS.includes(provider)) return send(res, 400, { ok: false, error: 'choose a valid provider' });
        const secret = String(body.secret || '').trim();
        if (secret.length < 6 || secret.length > 400) return send(res, 400, { ok: false, error: 'paste a valid API key' });
        const label = clean(body.label, 80);
        const permissions = Array.isArray(body.permissions) ? body.permissions.filter(x => KEY_PERMS.includes(x)) : [];
        if (!permissions.length) return send(res, 400, { ok: false, error: 'select at least one permission' });
        const list = readLocalKeysSync();
        list.push({ id: crypto.randomUUID(), provider, label, secret, permissions, createdAt: new Date().toISOString() });
        await writeLocalKeys(list);
        return send(res, 200, publicKeysPayload());
      }
      if (p === '/api/vault/save') {
        try {
          const vault = keyvault.saveKeys(body || {});
          return send(res, 200, { ok: true, vault }, undefined, { 'Cache-Control': 'no-store' });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/vault/unlock') {
        try {
          const vault = keyvault.unlockVault((body || {}).password);
          return send(res, 200, { ok: true, vault }, undefined, { 'Cache-Control': 'no-store' });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/vault/lock') {
        return send(res, 200, { ok: true, vault: keyvault.lockVault() }, undefined, { 'Cache-Control': 'no-store' });
      }
      if (p === '/api/vault/encrypt') {
        try {
          const vault = keyvault.convertPlainToEncrypted((body || {}).password);
          return send(res, 200, { ok: true, vault }, undefined, { 'Cache-Control': 'no-store' });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/vault/wipe') {
        return send(res, 200, { ok: true, vault: keyvault.wipeVault() }, undefined, { 'Cache-Control': 'no-store' });
      }

      if (p === '/api/profiles/create') {
        try {
          const profile = profiles.createProfile(body || {});
          const result = profiles.login(profile.username, (body || {}).password || '');
          return send(res, 200, { ok: true, profile }, undefined, { 'Set-Cookie': profiles.cookieHeader(result.token), 'Cache-Control': 'no-store' });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/profiles/login') {
        try {
          const result = profiles.login((body || {}).username, (body || {}).password || '');
          return send(res, 200, { ok: true, profile: result.profile }, undefined, { 'Set-Cookie': profiles.cookieHeader(result.token), 'Cache-Control': 'no-store' });
        } catch (e) { return send(res, 401, { ok: false, error: e.message }); }
      }
      if (p === '/api/profiles/logout') {
        profiles.logout(profiles.parseCookies(req)[profiles.COOKIE]);
        return send(res, 200, { ok: true }, undefined, { 'Set-Cookie': profiles.cookieHeader(null), 'Cache-Control': 'no-store' });
      }
      if (p === '/api/profiles/update') {
        const login = profiles.currentLogin(req);
        if (!login || !login.profile) return send(res, 401, { ok: false, error: 'Sign in to change profile settings.' });
        try {
          const profile = profiles.updateProfile(login.profile.id, body || {});
          return send(res, 200, { ok: true, profile });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/content-settings') {
        try {
          const settings = contentSettings.save((body && body.settings) || body || {});
          return send(res, 200, { ok: true, settings, catalog: contentSettings.publicCatalog() });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/templates') {
        try {
          const tpl = await templates.saveTemplate(TEMPLATES_DIR(), body.template || body);
          return send(res, 200, { ok: true, template: tpl });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/templates/import') {
        try {
          const raw = body.template || body;
          if (!raw || typeof raw !== 'object') return send(res, 400, { ok: false, error: 'missing template object' });
          const imported = Object.assign({}, raw);
          delete imported.builtIn;
          const tpl = await templates.saveTemplate(TEMPLATES_DIR(), imported);
          return send(res, 200, { ok: true, template: tpl });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/templates/delete') {
        try {
          await templates.deleteTemplate(TEMPLATES_DIR(), clean(body.id, 60));
          return send(res, 200, { ok: true });
        } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
      }
      if (p === '/api/session/world-config') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        session.worldConfig = templates.sanitizeTemplate(body.worldConfig || {}, { builtIn: false });
        session.worldTitle = session.worldConfig.name || session.worldTitle;
        session.updatedAt = new Date().toISOString();
        await writeJsonAtomic(file, session);
        return send(res, 200, { ok: true, worldConfig: session.worldConfig });
      }

      if (p === '/api/start') {
        if (body.worldConfig || body.templateId) {
          let cfg = null;
          if (body.worldConfig && typeof body.worldConfig === 'object') {
            cfg = templates.sanitizeTemplate(body.worldConfig, { builtIn: false });
          } else {
            const found = await templates.getTemplate(TEMPLATES_DIR(), clean(body.templateId, 60));
            if (!found) return send(res, 404, { ok: false, error: 'template not found' });
            cfg = templates.sanitizeTemplate(found, { builtIn: false });
          }
          const id = crypto.randomUUID();
          const now = new Date().toISOString();
          const intro = cfg.description
            ? (cfg.name + ' — ' + cfg.description + '\n\nType what you say or do, or press Continue to generate the opening scene.')
            : ('Custom world: ' + cfg.name + '. Type what you say or do, or press Continue to generate the opening scene.');
          const session = {
            id,
            world: 'custom',
            worldTitle: cfg.name,
            scenario: cfg.id,
            scenarioTitle: cfg.name,
            worldConfig: cfg,
            status: 'ready',
            createdAt: now,
            updatedAt: now,
            scene: { image: '', caption: cfg.summary || cfg.name },
            messages: [{ role: 'system', text: intro, at: now }],
            voiceCast: {},
            engine: (body.engine === 'crew' || body.engine === 'gemini') ? body.engine : defaultEngine(),
          };
          await writeJsonAtomic(sessionPath(id), session);
          await fsp.mkdir(VOICE_CAST_DIR(), { recursive: true });
          await writeJsonAtomic(path.join(VOICE_CAST_DIR(), id + '.json'), {});
          await fsp.mkdir(CARDS_DIR(), { recursive: true });
          const seedCards = (cfg.cast && cfg.cast.length) ? cfg.cast.map(c => ({
            id: c.id,
            name: c.name,
            role: c.role || templates.ROLE_LABELS[c.roleTemplate] || 'NPC',
            personality: c.personality || '',
            appearance: c.appearance || '',
            notes: c.notes || '',
          })) : defaultStoryMemory(session).cards;
          await writeJsonAtomic(cardsPath(id), {
            sessionId: id,
            cards: seedCards,
            prefs: { replyLength: 3, worldDetail: 3, imageStyle: 4 },
            updatedAt: now,
          });
          const entry = { id: crypto.randomUUID(), action: 'start', sessionId: id, world: 'custom', scenario: cfg.id, worldConfig: cfg, receivedAt: now };
          if (engineOf(session) === 'crew') await recordInbox(entry);
          else await fsp.appendFile(path.join(INBOX_DIR(), 'history.jsonl'), JSON.stringify(Object.assign({ engine: 'gemini' }, entry)) + '\n');
          return send(res, 200, { ok: true, session: Object.assign(session, engineInfo(session)) });
        }
        const world = WORLDS.find(w => w.id === body.world);
        if (!world) return send(res, 400, { ok: false, error: 'unknown world' });
        const scenarioId = clean(body.scenario, 40) || 'arrival';
        const scenario = scenariosFor(world.id).find(sc => sc.id === scenarioId);
        if (!scenario) return send(res, 400, { ok: false, error: 'unknown scenario' });
        const id = crypto.randomUUID();
        const summoned = scenario.id === 'summoned-tiny';
        const session = {
          id, world: world.id, worldTitle: world.title,
          scenario: scenario.id, scenarioTitle: scenario.title,
          status: 'ready',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          scene: summoned
            ? { image: '/assets/pov/summoned_neri_arrival.jpg', caption: 'Inside the delivery box, looking up at Neri Ash.' }
            : { image: world.arrivalImage || '', caption: world.arrivalImage ? world.title + ' arrival, from the tiny\'s point of view.' : 'Your point of view will appear here once a scene is illustrated.' },
          messages: [{ role: 'system', text: summoned ? 'You are tiny, just delivered to Neri Ash. Type what you say or do.' : 'You are tiny in the ' + world.title + '. Type what you say or do.', at: new Date().toISOString() }],
          voiceCast: {},
          engine: defaultEngine(),
        };
        await writeJsonAtomic(sessionPath(id), session);
        await fsp.mkdir(VOICE_CAST_DIR(), { recursive: true });
        await writeJsonAtomic(path.join(VOICE_CAST_DIR(), id + '.json'), {});
        const entry = { id: crypto.randomUUID(), action: 'start', sessionId: id, world: world.id, scenario: scenario.id, receivedAt: new Date().toISOString() };
        if (engineOf(session) === 'crew') await recordInbox(entry);
        else await fsp.appendFile(path.join(INBOX_DIR(), 'history.jsonl'), JSON.stringify(Object.assign({ engine: 'gemini' }, entry)) + '\n');
        return send(res, 200, { ok: true, session: Object.assign(session, engineInfo(session)) });
      }

      if (p === '/api/voice-cast') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const voiceId = clean(body.voiceId, 80);
        if (!/^[A-Za-z0-9_-]{6,80}$/.test(voiceId)) return send(res, 400, { ok: false, error: 'bad voice id' });
        const mem = await loadStoryMemory(session);
        const speaker = voiceCastKey(body.speaker, mem.cards);
        if (!speaker) return send(res, 400, { ok: false, error: 'missing speaker' });
        const list = await listVoices();
        const known = list.voices.find(v => v.id === voiceId);
        const voiceName = shortVoiceName(clean(body.voiceName, 120) || (known && known.name) || voiceId);
        await fsp.mkdir(VOICE_CAST_DIR(), { recursive: true });
        const castFile = path.join(VOICE_CAST_DIR(), session.id + '.json');
        const cast = await loadVoiceCast(session.id);
        cast[speaker] = { id: voiceId, name: voiceName, lockedAt: new Date().toISOString(), lockedBy: 'player' };
        await writeJsonAtomic(castFile, cast);
        if (session.voiceCast && typeof session.voiceCast === 'object' && Object.keys(session.voiceCast).length) {
          session.voiceCast = cast;
          await writeJsonAtomic(file, session);
        }
        console.log('[voice-cast] session', session.id, speaker, '->', voiceName);
        return send(res, 200, { ok: true, speaker, voice: cast[speaker], voiceCast: cast });
      }

      if (p === '/api/engine') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const want = body.engine === undefined ? '' : clean(body.engine, 20);
        if (want && want !== 'gemini' && want !== 'crew') return send(res, 400, { ok: false, error: 'engine must be gemini or crew' });
        if (want === 'gemini' && !geminiAvailable()) return send(res, 400, { ok: false, error: 'Gemini is not configured on this server' });
        const textModel = body.textModel === undefined ? '' : clean(body.textModel, 80);
        if (textModel && !TEXT_MODELS.some(x => x.id === textModel)) return send(res, 400, { ok: false, error: 'unknown text model' });
        const imageModel = body.imageModel === undefined ? '' : clean(body.imageModel, 80);
        if (imageModel && !IMAGE_MODELS.some(x => x.id === imageModel)) return send(res, 400, { ok: false, error: 'unknown image model' });
        const imageMode = body.imageMode === undefined ? '' : clean(body.imageMode, 20);
        if (imageMode && !IMAGE_MODES.includes(imageMode)) return send(res, 400, { ok: false, error: 'image mode must be off, on-demand, or auto' });
        const imagePov = body.imagePov === undefined ? '' : clean(body.imagePov, 10);
        if (imagePov && imagePov !== '1st' && imagePov !== '3rd') return send(res, 400, { ok: false, error: 'imagePov must be 1st or 3rd' });
        if (!want && !textModel && !imageModel && !imageMode && !imagePov) return send(res, 400, { ok: false, error: 'nothing to change' });
        const out = await withSessionLock(clean(body.sessionId, 80), async () => {
          const session = await readJson(file, null);
          if (!session) return null;
          if (want) session.engine = want;
          if (textModel) session.textModel = textModel;
          if (imageModel) session.imageModel = imageModel;
          if (imageMode) session.imageMode = imageMode;
          if (imagePov) session.imagePov = imagePov;
          session.updatedAt = new Date().toISOString();
          await writeJsonAtomic(file, session);
          return session;
        });
        if (!out) return send(res, 404, { ok: false, error: 'not found' });
        console.log('[engine] session', out.id, JSON.stringify({ engine: want || undefined, textModel: textModel || undefined, imageModel: imageModel || undefined, imageMode: imageMode || undefined }));
        return send(res, 200, { ok: true, session: Object.assign(out, engineInfo(out)) });
      }

      if (p === '/api/action') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const text = clean(body.text, 2000);
        const plotPace = Math.max(1, Math.min(5, Number(body.plotPace) || 3));
        const plotDirection = clean(body.plotDirection || '', 600);
        if (!text) return send(res, 400, { ok: false, error: 'empty action' });
        if (engineOf(session) === 'gemini') {
          const out = await withSessionLock(session.id, async () => {
            const fresh = await readJson(file, null);
            fresh.messages.push({ role: 'player', text, at: new Date().toISOString() });
            await queueGeminiAction(fresh);
            return fresh;
          });
          console.log('[action] saved session', session.id, 'engine gemini (no crew ping)');
          return send(res, 200, { ok: true, session: Object.assign(out, engineInfo(out)), webhookSent: false });
        }
        session.messages.push({ role: 'player', text, at: new Date().toISOString() });
        session.status = 'processing';
        session.updatedAt = new Date().toISOString();
        await writeJsonAtomic(file, session);
        session.scene = Object.assign({}, session.scene || {}, { imageStatus: 'ready' });
        await ensureBranches(session);
        await writeJsonAtomic(file, session);
        await saveActiveSnapshot(session);
        const entry = { id: crypto.randomUUID(), action: 'scale_player_action', project: 'scale-play', sessionId: session.id, world: session.world, scenario: session.scenario || 'arrival', branchId: session.branchId || 'main', text, receivedAt: session.updatedAt };
        await recordInbox(entry);
        entry.webhook = 'queued';
        await writeJsonAtomic(path.join(INBOX_DIR(), 'pending.json'), entry);
        console.log('[action] saved', entry.id, 'session', session.id, 'world', session.world, 'webhook: queued');
        deliverWebhook(entry).catch((e) => console.log('[webhook] delivery failed', e.message || e));
        return send(res, 200, { ok: true, session, webhookSent: null });
      }

      if (p === '/api/cards') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const mem = await loadStoryMemory(session);
        if (body.cards) mem.cards = sanitizeCards(body.cards, mem.cards);
        if (body.prefs && typeof body.prefs === 'object') {
          mem.prefs = {
            replyLength: clampPref(body.prefs.replyLength, mem.prefs.replyLength),
            worldDetail: clampPref(body.prefs.worldDetail, mem.prefs.worldDetail),
            imageStyle: clampPref(body.prefs.imageStyle, mem.prefs.imageStyle),
          };
        }
        mem.updatedAt = new Date().toISOString();
        await writeJsonAtomic(cardsPath(session.id), mem);
        session.storyMemory = mem;
        return send(res, 200, { ok: true, storyMemory: mem });
      }

      if (p === '/api/publish') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        await ensureBranches(session);
        const text = clean(body.text, 8000);
        const image = body.image ? publicImagePath(body.image) : '';
        if (body.image && !image) return send(res, 400, { ok: false, error: 'image must be an /assets path' });
        if (image) {
          const imgFile = safeJoin(ASSETS_DIR(), image.slice('/assets'.length));
          try { await fsp.access(imgFile); } catch { return send(res, 404, { ok: false, error: 'image not found' }); }
        }
        const caption = clean(body.caption, 300);
        const pending = body.imagePending === true && !image;
        const editImage = body.editImage ? publicImagePath(body.editImage) : '';
        const animation = body.animation ? publicImagePath(body.animation) : '';
        if (body.editImage && !editImage) return send(res, 400, { ok: false, error: 'edit image must be an /assets path' });
        if (body.animation && !animation) return send(res, 400, { ok: false, error: 'animation must be an /assets path' });
        for (const extra of [editImage, animation]) {
          if (!extra) continue;
          const extraFile = safeJoin(ASSETS_DIR(), extra.slice('/assets'.length));
          try { await fsp.access(extraFile); } catch { return send(res, 404, { ok: false, error: 'image not found' }); }
        }
        if (!text && !image && !editImage && !animation) return send(res, 400, { ok: false, error: 'nothing to publish' });
        const now = new Date().toISOString();
        if (text) {
          const msg = { id: crypto.randomUUID(), role: 'storyteller', text, at: now };
          if (image) { msg.image = image; if (caption) msg.caption = caption; }
          else if (pending) msg.imagePending = true;
          session.messages.push(msg);
        } else if (image) {
          let target = null;
          for (let i = session.messages.length - 1; i >= 0; i--) {
            if (session.messages[i].role === 'storyteller' || session.messages[i].role === 'scene') { target = session.messages[i]; break; }
          }
          if (target) {
            target.image = image;
            delete target.imagePending;
            if (caption) target.caption = caption;
          } else {
            session.messages.push({ id: crypto.randomUUID(), role: 'storyteller', text: '', image, caption, at: now });
          }
        }
        if (image) {
          session.scene = { image, caption: caption || (session.scene && session.scene.caption) || '', imageStatus: 'ready' };
          session.status = 'ready';
        } else if (pending || text) {
          session.scene = Object.assign({}, session.scene || {}, { imageStatus: pending ? 'loading' : ((session.scene && session.scene.imageStatus) || 'ready') });
          session.status = pending ? 'illustrating' : 'ready';
        }
        if (text && !editImage) session.sceneEdit = null;
        if (editImage) {
          const requested = session.sceneEdit && Number.isInteger(session.sceneEdit.targetIndex) ? session.sceneEdit.targetIndex : null;
          const target = imageTargetAt(session, requested);
          const original = (session.sceneEdit && session.sceneEdit.originalImage) || (target ? target.image : '');
          session.sceneEdit = {
            request: (session.sceneEdit && session.sceneEdit.request) || '',
            status: 'ready',
            image: editImage,
            targetIndex: target ? target.index : -1,
            originalImage: original,
            applied: false,
          };
          rememberAlt(session, session.sceneEdit.targetIndex, original, 'original', '');
          rememberAlt(session, session.sceneEdit.targetIndex, editImage, 'edit', session.sceneEdit.request);
        }
        if (animation) {
          session.animation = { status: 'ready', image: animation };
          const animTarget = latestImageTarget(session);
          rememberAlt(session, animTarget ? animTarget.index : -1, animation, 'animation', '');
        }
        if (!text && !image && (editImage || animation)) {
          session.status = session.status === 'processing' ? 'processing' : (session.status || 'ready');
        }
        session.updatedAt = now;
        await writeJsonAtomic(file, session);
        await saveActiveSnapshot(session);
        console.log('[publish] session', session.id, 'text', text ? 'yes' : 'no', 'image', image || '-', 'pending', pending, 'edit', editImage || '-', 'animation', animation || '-');
        return send(res, 200, { ok: true, session });
      }




      if (p === '/api/poke') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const messages = session.messages || [];
        const last = messages[messages.length - 1] || {};
        const pending = await readJson(path.join(INBOX_DIR(), 'pending.json'), null);
        let newest = '';
        let newestAt = 0;
        try {
          const dir = path.join(ASSETS_DIR(), 'pov');
          const names = await fsp.readdir(dir);
          for (const name of names) {
            if (!/\.(jpg|jpeg|png|webp|gif)$/i.test(name)) continue;
            const st = await fsp.stat(path.join(dir, name));
            if (st.mtimeMs > newestAt) { newestAt = st.mtimeMs; newest = '/assets/pov/' + name; }
          }
        } catch {}
        const waitingImage = last.imagePending === true || session.status === 'illustrating' || (session.scene && session.scene.imageStatus === 'loading');
        const notes = [];
        if (session.status === 'processing' || last.role === 'player') notes.push('The latest player message is still waiting for a reply.');
        if (waitingImage) notes.push('The latest reply is still waiting for its picture.');
        if (waitingImage && newest) notes.push('Newest saved picture is ' + newest + '.');
        if (session.sceneEdit && session.sceneEdit.status === 'requested') notes.push('An image edit is still waiting to be generated.');
        if (pending && pending.webhook && !String(pending.webhook).startsWith('sent')) notes.push('Last crew ping result: ' + pending.webhook + '.');
        if (!notes.length) notes.push('Nothing looks stuck. The story is ' + (session.status || 'ready') + '.');
        const summary = notes.join(' ');
        if (engineOf(session) === 'gemini') {
          const waitingReply = session.status === 'processing' || last.role === 'player';
          let kicked = false;
          if (waitingReply || (last.role === 'player')) kicked = startGeminiReply(session.id, session.branchId || 'main') || geminiJobs.get(session.id) === (session.branchId || 'main');
          const gnotes = [];
          if (kicked) gnotes.push(waitingReply || last.role === 'player' ? 'Gemini is writing the reply now.' : 'Gemini is working.');
          else if (session.geminiError) gnotes.push('Gemini could not reply last time: ' + session.geminiError + ' Use Resend to try again.');
          else gnotes.push('Gemini mode: nothing looks stuck. The story is ' + (session.status || 'ready') + '.');
          const fresh = await readJson(file, null);
          return send(res, 200, { ok: true, summary: gnotes.join(' '), session: Object.assign(fresh || session, engineInfo(fresh || session)) });
        }
        const entry = {
          id: crypto.randomUUID(),
          action: 'scale_poke',
          project: 'scale-play',
          sessionId: session.id,
          world: session.world,
          scenario: session.scenario || 'arrival',
          branchId: session.branchId || 'main',
          text: 'The player poked support to check Scale Play. ' + summary,
          status: session.status || '',
          newestImage: newest,
          receivedAt: new Date().toISOString(),
        };
        await fsp.appendFile(path.join(INBOX_DIR(), 'history.jsonl'), JSON.stringify(entry) + '\n');
        await writeJsonAtomic(path.join(INBOX_DIR(), 'poke.json'), entry);
        deliverWebhook(entry).catch((e) => console.log('[webhook] delivery failed', e.message || e));
        console.log('[poke] session', session.id, summary);
        return send(res, 200, { ok: true, summary, session });
      }

      if (p === '/api/resend') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const messages = session.messages || [];
        let lastPlayer = null;
        for (let i = messages.length - 1; i >= 0; i--) {
          if (messages[i] && messages[i].role === 'player') { lastPlayer = messages[i]; break; }
        }
        const last = messages[messages.length - 1] || {};
        const waitingReply = session.status === 'processing' || (last.role === 'player');
        const waitingImage = session.status === 'illustrating' || (session.scene && session.scene.imageStatus === 'loading') || last.imagePending === true;
        if (!waitingReply && !waitingImage) return send(res, 200, { ok: true, resent: false, reason: 'nothing waiting', session });
        if (engineOf(session) === 'gemini') {
          if (waitingReply) {
            await withSessionLock(session.id, async () => {
              const fresh = await readJson(file, null);
              fresh.status = 'processing';
              delete fresh.geminiError;
              await writeJsonAtomic(file, fresh);
            });
            startGeminiReply(session.id, session.branchId || 'main');
            const fresh = await readJson(file, null);
            console.log('[resend] session', session.id, 'engine gemini');
            return send(res, 200, { ok: true, resent: true, kind: 'reply', session: Object.assign(fresh, engineInfo(fresh)) });
          }
          // Images are on demand in Gemini mode, so a missing picture is not stuck.
          await withSessionLock(session.id, async () => {
            const fresh = await readJson(file, null);
            fresh.status = 'ready';
            fresh.scene = Object.assign({}, fresh.scene || {}, { imageStatus: 'ready' });
            for (const m of fresh.messages || []) if (m) delete m.imagePending;
            await writeJsonAtomic(file, fresh);
            await saveActiveSnapshot(fresh);
          });
          const fresh = await readJson(file, null);
          return send(res, 200, { ok: true, resent: false, kind: 'illustration', reason: 'images are on demand in Gemini mode', session: Object.assign(fresh, engineInfo(fresh)) });
        }
        const entry = {
          id: crypto.randomUUID(),
          action: waitingReply ? 'scale_player_action' : 'scale_image_pending',
          project: 'scale-play',
          sessionId: session.id,
          world: session.world,
          scenario: session.scenario || 'arrival',
          branchId: session.branchId || 'main',
          text: waitingReply ? ((lastPlayer && lastPlayer.text) || '') : 'The reply is published, but its illustration is still waiting to be attached.',
          resend: true,
          reason: 'manual resend',
          receivedAt: new Date().toISOString(),
        };
        if (!waitingReply) entry.image = (session.scene && session.scene.image) || '';
        await recordSideRequest(entry, session);
        deliverWebhook(entry).catch((e) => console.log('[webhook] delivery failed', e.message || e));
        console.log('[resend] session', session.id, 'action', entry.action);
        return send(res, 200, { ok: true, resent: true, kind: waitingReply ? 'reply' : 'illustration', session });
      }

      if (p === '/api/scene/edit') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const text = clean(body.text, 2000);
        if (!text) return send(res, 400, { ok: false, error: 'empty edit request' });
        const wanted = Number.isInteger(body.messageIndex) ? body.messageIndex : null;
        const target = imageTargetAt(session, wanted);
        if (!target) return send(res, 400, { ok: false, error: 'no scene image yet' });
        if (session.sceneEdit && session.sceneEdit.image) rememberAlt(session, session.sceneEdit.targetIndex, session.sceneEdit.image, 'edit', session.sceneEdit.request || '');
        session.sceneEdit = { request: text, status: 'requested', image: '', targetIndex: target.index, originalImage: target.image, applied: false };
        session.updatedAt = new Date().toISOString();
        await writeJsonAtomic(file, session);
        await saveActiveSnapshot(session);
        if (engineOf(session) === 'gemini') {
          const made = await geminiImage('Edit this picture as requested, keeping everything else the same, including character identity and art style. Requested change: ' + text + '\n' + await imageStyleLine(session), [target.image], imageModelOf(session), { sessionId: session.id });
          return finishGeminiEdit(res, file, session.id, made);
        }
        const entry = { id: crypto.randomUUID(), action: 'scale_image_edit', project: 'scale-play', sessionId: session.id, world: session.world, scenario: session.scenario || 'arrival', branchId: session.branchId || 'main', image: target.image, text, receivedAt: session.updatedAt };
        await recordSideRequest(entry, session);
        deliverWebhook(entry).catch((e) => console.log('[webhook] delivery failed', e.message || e));
        console.log('[scene-edit] session', session.id, 'image', target.image);
        return send(res, 200, { ok: true, session });
      }

      if (p === '/api/scene/animate') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const target = latestImageTarget(session);
        if (!target) return send(res, 400, { ok: false, error: 'no scene image yet' });
        session.animation = { status: 'requested', image: '' };
        session.updatedAt = new Date().toISOString();
        await writeJsonAtomic(file, session);
        await saveActiveSnapshot(session);
        const entry = { id: crypto.randomUUID(), action: 'scale_animate', project: 'scale-play', sessionId: session.id, world: session.world, scenario: session.scenario || 'arrival', branchId: session.branchId || 'main', image: target.image, text: 'Make a short GIF of the current scene.', receivedAt: session.updatedAt };
        await recordSideRequest(entry, session);
        deliverWebhook(entry).catch((e) => console.log('[webhook] delivery failed', e.message || e));
        console.log('[scene-animate] session', session.id, 'image', target.image);
        return send(res, 200, { ok: true, session });
      }


      if (p === '/api/scene/regenerate') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const edit = session.sceneEdit;
        if (!edit || !edit.request) return send(res, 400, { ok: false, error: 'no edit request to repeat' });
        const target = imageTargetAt(session, edit.targetIndex);
        if (!target) return send(res, 400, { ok: false, error: 'no scene image yet' });
        if (edit.image) rememberAlt(session, edit.targetIndex, edit.image, 'edit', edit.request);
        session.sceneEdit = { request: edit.request, status: 'requested', image: '', targetIndex: target.index, originalImage: edit.originalImage || target.image, applied: false };
        session.updatedAt = new Date().toISOString();
        await writeJsonAtomic(file, session);
        await saveActiveSnapshot(session);
        if (engineOf(session) === 'gemini') {
          const base = edit.originalImage || target.image;
          const made = await geminiImage('Edit this picture as requested, keeping everything else the same, including character identity and art style. Make a fresh variation. Requested change: ' + edit.request + '\n' + await imageStyleLine(session), [base], imageModelOf(session), { sessionId: session.id });
          return finishGeminiEdit(res, file, session.id, made);
        }
        const entry = { id: crypto.randomUUID(), action: 'scale_image_edit', project: 'scale-play', sessionId: session.id, world: session.world, scenario: session.scenario || 'arrival', branchId: session.branchId || 'main', image: target.image, text: edit.request, regenerate: true, receivedAt: session.updatedAt };
        await recordSideRequest(entry, session);
        deliverWebhook(entry).catch((e) => console.log('[webhook] delivery failed', e.message || e));
        console.log('[scene-regenerate] session', session.id);
        return send(res, 200, { ok: true, session });
      }

      if (p === '/api/scene/generate') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        if (imageProvider() === 'gemini' && !process.env.GEMINI_API_KEY) return send(res, 200, { ok: false, error: 'Gemini is not configured on this server.', session });
        const messages = session.messages || [];
        let index = Number.isInteger(body.messageIndex) ? body.messageIndex : -1;
        if (index < 0 || !messages[index]) {
          index = -1;
          for (let i = messages.length - 1; i >= 0; i--) if (messages[i] && messages[i].imagePrompt) { index = i; break; }
        }
        const msg = index >= 0 ? messages[index] : null;
        if (!msg) return send(res, 400, { ok: false, error: 'no message with an image prompt yet' });
        const prompt = clean(body.prompt, 3000) || msg.imagePrompt || '';
        if (!prompt) return send(res, 400, { ok: false, error: 'that message has no image prompt' });
        const branchId = session.branchId || 'main';
        const msgId = msg.id || '';
        const refs = [latestImageBefore(messages, index) || (session.scene && session.scene.image) || ''];
        // Optional custom user portrait can be added to assets/portraits/
        const made = await geminiImage(prompt + '\n' + imagePovDirective(session) + '\n' + await imageStyleLine(session) + '\nThe first reference image, if present, is the previous scene; keep character designs consistent with the references.', refs, imageModelOf(session), { sessionId: session.id });
        if (!made.ok) {
          console.log('[gemini-image] failed session', session.id, made.error);
          const fresh = await readJson(file, null);
          return send(res, 200, { ok: false, error: made.error, session: Object.assign(fresh || session, engineInfo(fresh || session)) });
        }
        const out = await withSessionLock(session.id, async () => {
          const s = await readJson(file, null);
          await ensureBranches(s);
          const active = (s.branchId || 'main') === branchId;
          const target = active ? s : await readJson(branchFile(session.id, branchId), null);
          if (!target) return s;
          const list = target.messages || [];
          let at = msgId ? list.findIndex(m => m && m.id === msgId) : -1;
          if (at < 0 && list[index] && list[index].imagePrompt === msg.imagePrompt) at = index;
          if (at < 0) return s;
          const m = list[at];
          if (m.image && m.image !== made.image) rememberAlt(target, at, m.image, 'original', '');
          m.image = made.image;
          delete m.imagePending;
          const later = list.slice(at + 1).some(x => x && x.image);
          if (!later) target.scene = { image: made.image, caption: m.caption || (target.scene && target.scene.caption) || '', imageStatus: 'ready' };
          target.updatedAt = new Date().toISOString();
          if (active) { await writeJsonAtomic(file, s); await saveActiveSnapshot(s); }
          else await writeJsonAtomic(branchFile(session.id, branchId), snapshotOf(target));
          return s;
        });
        console.log('[gemini-image] session', session.id, 'index', index, made.image);
        return send(res, 200, { ok: true, image: made.image, session: Object.assign(out, engineInfo(out)) });
      }

      if (p === '/api/scene/use-alt') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const image = body.image ? publicImagePath(body.image) : '';
        if (!image) return send(res, 400, { ok: false, error: 'image must be an /assets path' });
        const messages = session.messages || [];
        const index = Number.isInteger(body.messageIndex) ? body.messageIndex : -1;
        const target = index >= 0 ? messages[index] : null;
        if (!target) return send(res, 400, { ok: false, error: 'unknown scene' });
        const current = target.image || '';
        if (current && current !== image) rememberAlt(session, index, current, 'original', '');
        target.image = image;
        const latest = latestImageTarget(session);
        if (latest && latest.index === index) session.scene = Object.assign({}, session.scene || {}, { image, imageStatus: 'ready' });
        if (session.sceneEdit && session.sceneEdit.targetIndex === index) {
          session.sceneEdit.applied = session.sceneEdit.image === image;
        }
        session.updatedAt = new Date().toISOString();
        await writeJsonAtomic(file, session);
        await saveActiveSnapshot(session);
        console.log('[scene-use-alt] session', session.id, 'index', index, image);
        return send(res, 200, { ok: true, session });
      }

      if (p === '/api/scene/use-edit') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const edit = session.sceneEdit;
        if (!edit || !edit.image) return send(res, 400, { ok: false, error: 'no edited image yet' });
        const use = body.use === true;
        const messages = session.messages || [];
        let target = null;
        if (Number.isInteger(edit.targetIndex) && edit.targetIndex >= 0 && messages[edit.targetIndex]) target = messages[edit.targetIndex];
        else {
          const found = latestImageTarget(session);
          target = found && found.message;
        }
        if (use) {
          if (!edit.originalImage) edit.originalImage = (target && target.image) || (session.scene && session.scene.image) || '';
          if (target) target.image = edit.image;
          session.scene = Object.assign({}, session.scene || {}, { image: edit.image, imageStatus: 'ready' });
          edit.applied = true;
        } else if (edit.applied) {
          const restore = edit.originalImage || '';
          if (target && restore) target.image = restore;
          if (restore) session.scene = Object.assign({}, session.scene || {}, { image: restore, imageStatus: 'ready' });
          edit.applied = false;
        }
        session.updatedAt = new Date().toISOString();
        await writeJsonAtomic(file, session);
        await saveActiveSnapshot(session);
        console.log('[scene-use-edit] session', session.id, 'use', use);
        return send(res, 200, { ok: true, session });
      }

      if (p === '/api/branch/fork') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const idx = await saveActiveSnapshot(session);
        const at = Number(body.messageIndex);
        if (!Number.isInteger(at) || at < 0 || at >= (session.messages || []).length) return send(res, 400, { ok: false, error: 'bad message index' });
        let n = 1;
        const ids = new Set(idx.branches.map(b => b.id));
        while (ids.has('branch-' + n)) n++;
        const id = 'branch-' + n;
        const name = clean(body.name, 80) || ('Branch ' + n);
        const kept = session.messages.slice(0, at + 1);
        const parent = session.branchId || idx.activeBranch || 'main';
        idx.branches.push({ id, name, parentBranch: parent, forkedFromIndex: at, updatedAt: new Date().toISOString() });
        idx.activeBranch = id;
        session.branchId = id;
        session.messages = kept;
        session.scene = sceneFromMessages(kept, session.scene);
        session.status = 'ready';
        session.updatedAt = new Date().toISOString();
        await writeJsonAtomic(branchFile(session.id, id), snapshotOf(session));
        await writeJsonAtomic(path.join(branchRoot(session.id), 'index.json'), idx);
        await writeJsonAtomic(file, session);
        return send(res, 200, { ok: true, session, branches: idx.branches, activeBranch: id });
      }

      if (p === '/api/branch/switch') {
        const file = sessionPath(clean(body.sessionId, 80));
        if (!file) return send(res, 400, { ok: false, error: 'bad session' });
        const session = await readJson(file, null);
        if (!session) return send(res, 404, { ok: false, error: 'not found' });
        const idx = await saveActiveSnapshot(session);
        const id = clean(body.branchId, 40);
        if (!idx.branches.some(b => b.id === id)) return send(res, 404, { ok: false, error: 'unknown branch' });
        const snap = await readJson(branchFile(session.id, id), null);
        if (!snap) return send(res, 404, { ok: false, error: 'branch snapshot missing' });
        session.messages = snap.messages || [];
        session.scene = snap.scene || session.scene;
        session.status = snap.status || 'ready';
        session.sceneEdit = snap.sceneEdit || null;
        session.animation = snap.animation || null;
        session.sceneAlts = snap.sceneAlts || [];
        session.branchId = id;
        session.updatedAt = new Date().toISOString();
        idx.activeBranch = id;
        await writeJsonAtomic(path.join(branchRoot(session.id), 'index.json'), idx);
        await writeJsonAtomic(file, session);
        return send(res, 200, { ok: true, session, branches: idx.branches, activeBranch: id });
      }

      if (p === '/api/tts') {
        const text = clean(body.text, 4000);
        if (!text) return send(res, 400, { ok: false, error: 'empty text' });
        const role = clean(body.role, 40) || 'storyteller';
        const speaker = clean(body.speaker, 80);
        const sessionId = clean(body.sessionId, 80);
        const sessionFile = sessionId ? sessionPath(sessionId) : null;
        let cast = {};
        let castFile = null;
        if (sessionFile) {
          const session = await readJson(sessionFile, null);
          if (session) {
            await fsp.mkdir(VOICE_CAST_DIR(), { recursive: true });
            castFile = path.join(VOICE_CAST_DIR(), session.id + '.json');
            cast = await readJson(castFile, null);
            if (!cast || typeof cast !== 'object' || Array.isArray(cast)) cast = {};
          }
        }
        const pool = await loadFemaleEnglishPool();
        await fsp.mkdir(AUDIO_DIR(), { recursive: true });

        async function voiceFor(character, fallbackRole) {
          const fallback = EL_VOICE[fallbackRole] || EL_VOICE.narrator;
          const picked = chooseVoice(character, cast, pool, { id: fallback.id, name: fallback.name });
          if (picked.assigned && castFile && picked.voice) {
            cast[picked.key] = { id: picked.voice.id, name: picked.voice.name, lockedAt: new Date().toISOString() };
            await writeJsonAtomic(castFile, cast);
          }
          return { key: picked.key, el: picked.voice || fallback, edge: VOICE[fallbackRole] || VOICE.narrator };
        }

        async function synth(segmentText, chosen) {
          const useEleven = Boolean(resolveApiKey('elevenlabs', 'tts')) && chosen.el && chosen.el.id;
          const voice = useEleven ? ('elevenlabs:' + chosen.el.name) : chosen.edge;
          const hash = crypto.createHash('sha1').update((useEleven ? chosen.el.id : chosen.edge) + '\n' + segmentText).digest('hex').slice(0, 16);
          const out = path.join(AUDIO_DIR(), 'tts_' + hash + '.mp3');
          const audioUrl = '/assets/audio/tts_' + hash + '.mp3';
          try { const st = await fsp.stat(out); if (st.size > 500) return { ok: true, audioUrl, voice, provider: useEleven ? 'elevenlabs' : 'edge-tts' }; } catch {}
          if (useEleven) {
            if (!ttsInflight.has(out)) ttsInflight.set(out, runElevenLabs(chosen.el.id, segmentText, out).finally(() => ttsInflight.delete(out)));
            const er = await ttsInflight.get(out);
            if (er.ok) return { ok: true, audioUrl, voice, provider: 'elevenlabs' };
            console.log('[tts] elevenlabs failed, falling back:', er.err);
          }
          const bin = findEdgeTts();
          if (!bin) return { ok: false };
          const edgeHash = crypto.createHash('sha1').update(chosen.edge + '\n' + segmentText).digest('hex').slice(0, 16);
          const edgeOut = path.join(AUDIO_DIR(), 'tts_' + edgeHash + '.mp3');
          const edgeUrl = '/assets/audio/tts_' + edgeHash + '.mp3';
          try { const st = await fsp.stat(edgeOut); if (st.size > 500) return { ok: true, audioUrl: edgeUrl, voice: chosen.edge, provider: 'edge-tts' }; } catch {}
          if (!ttsInflight.has(edgeOut)) ttsInflight.set(edgeOut, runEdgeTts(bin, chosen.edge, segmentText, edgeOut).finally(() => ttsInflight.delete(edgeOut)));
          const r = await ttsInflight.get(edgeOut);
          if (!r.ok) return { ok: false };
          return { ok: true, audioUrl: edgeUrl, voice: chosen.edge, provider: 'edge-tts' };
        }

        const split = (role === 'storyteller' || role === 'scene') && /["“]/.test(text);
        const knownNames = Object.keys(cast).filter(k => !['storyteller','narrator','system','player','character'].includes(k));
        const segments = split ? splitSpoken(text, knownNames) : [{ kind: role === 'player' ? 'player' : 'narration', text, speaker: speaker || role }];
        const clips = [];
        for (const seg of segments) {
          const isDialogue = seg.kind === 'dialogue';
          const character = isDialogue ? (seg.speaker || 'character') : (speaker || (role === 'player' ? 'player' : 'storyteller'));
          const fallbackRole = isDialogue ? 'player' : (role === 'player' ? 'player' : role);
          const chosen = await voiceFor(character, fallbackRole === 'scene' ? 'storyteller' : fallbackRole);
          const made = await synth(seg.text, chosen);
          if (!made.ok) return send(res, 200, { ok: false, fallback: 'browser', reason: 'tts failed' });
          clips.push({ audioUrl: made.audioUrl, voice: made.voice, provider: made.provider, character: chosen.key, kind: seg.kind });
        }
        return send(res, 200, { ok: true, audioUrl: clips[0].audioUrl, voice: clips[0].voice, provider: clips[0].provider, clips });
      }

      return send(res, 404, { error: 'not found' });
    }
    return send(res, 405, { error: 'method not allowed' });
  } catch (e) {
    console.error('[error]', e);
    if (!res.headersSent) send(res, 500, { error: 'server error' });
  }
}

// A restart kills any in-flight Gemini job, so clear stale "processing" states it left behind.
async function recoverStuckGeminiSessions() {
  let names = [];
  try { names = await fsp.readdir(SESSIONS_DIR()); } catch { return; }
  for (const name of names) {
    if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
    try {
      const file = path.join(SESSIONS_DIR(), name);
      const s = await readJson(file, null);
      if (!s || s.status !== 'processing' || engineOf(s) !== 'gemini') continue;
      const last = (s.messages || [])[s.messages.length - 1] || {};
      if (last.role !== 'player') continue;
      s.status = 'ready';
      s.geminiError = 'The Gemini reply was interrupted by a server restart. Use Resend to try again.';
      await writeJsonAtomic(file, s);
      console.log('[gemini] cleared stale processing session', s.id);
    } catch (e) { console.log('[gemini] recovery skipped', name, e && e.message || e); }
  }
}

fsp.mkdir(BRANCHES_DIR(), { recursive: true }).catch(() => {});
recoverStuckGeminiSessions().catch(e => console.log('[gemini] recovery failed', e && e.message || e));

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const isStatic = req.method === 'GET' && (
    p === '/' || p === '/index.html' || p === '/launcher' || p === '/launcher.html' ||
    p === '/styles.css' || p === '/emoji-kit.js' || p === '/vn-pano.js' || p === '/app.js' || p === '/templates.js' || p === '/settings.js' ||
    p === '/profiles.js' || p === '/feedback.js' || p === '/favicon.ico'
  );
  const login = profiles.currentLogin(req);
  const signedIn = login && login.profile ? login.profile : null;

  if (profiles.hasProfiles() && !signedIn && !isStatic && !p.startsWith('/api/profiles') && p !== '/api/health') {
    return send(res, 401, {
      ok: false,
      loginRequired: true,
      expired: Boolean(login && login.expired),
      error: login && login.expired ? 'Signed out after inactivity. Sign in again to continue.' : 'Sign in to a profile to continue.',
    }, undefined, { 'Cache-Control': 'no-store' });
  }

  return profiles.runWithProfile(signedIn, () => handleRequest(req, res));
});

server.listen(PORT, HOST, () => console.log('Scale Play listening on http://' + HOST + ':' + PORT));
