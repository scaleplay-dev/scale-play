'use strict';
// Local profiles: username, optional password, optional inactivity timeout.
// Each profile keeps its own stories, templates, character cards, settings, and generated media.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const storage = require('./storage');

const FILE = path.join(storage.DATA_DIR, 'profiles.json');
const PROFILES_ROOT = path.join(storage.DATA_DIR, 'profiles');
const COOKIE = 'sp_profile';
const context = new AsyncLocalStorage();
const logins = new Map(); // token -> { profileId, lastActive }

const SCRYPT = { N: 16384, r: 8, p: 1, keyLen: 32 };

function readStore() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && Array.isArray(raw.profiles)) return raw;
  } catch {}
  return { profiles: [] };
}

function writeStore(store) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp.' + process.pid + '.' + crypto.randomBytes(3).toString('hex');
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, FILE);
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, SCRYPT.keyLen, SCRYPT).toString('base64');
}

function publicProfile(p) {
  return {
    id: p.id,
    username: p.username,
    hasPassword: Boolean(p.passwordHash),
    timeoutMinutes: Number(p.timeoutMinutes) || 0,
    usesExistingData: Boolean(p.usesExistingData),
  };
}

function listProfiles() {
  return readStore().profiles.map(publicProfile);
}

function hasProfiles() {
  return readStore().profiles.length > 0;
}

function findById(id) {
  return readStore().profiles.find(p => p.id === id) || null;
}

function cleanUsername(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
}

function cleanTimeout(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(24 * 60, Math.max(1, n));
}

function createProfile({ username, password, timeoutMinutes }) {
  const name = cleanUsername(username);
  if (name.length < 2) throw new Error('Username must be at least 2 characters.');
  const store = readStore();
  if (store.profiles.some(p => p.username.toLowerCase() === name.toLowerCase())) {
    throw new Error('That username is already taken on this computer.');
  }
  const pwd = String(password || '');
  if (pwd && pwd.length < 4) throw new Error('Password must be at least 4 characters, or leave it blank.');
  const profile = {
    id: crypto.randomBytes(8).toString('hex'),
    username: name,
    timeoutMinutes: cleanTimeout(timeoutMinutes),
    // The first profile keeps the stories and templates that already exist.
    usesExistingData: store.profiles.length === 0,
    createdAt: new Date().toISOString(),
  };
  if (pwd) {
    profile.salt = crypto.randomBytes(16).toString('base64');
    profile.passwordHash = hashPassword(pwd, Buffer.from(profile.salt, 'base64'));
  }
  store.profiles.push(profile);
  writeStore(store);
  if (!profile.usesExistingData) ensureProfileDirs(profile);
  return publicProfile(profile);
}

function verify(profile, password) {
  if (!profile.passwordHash) return true;
  const attempt = Buffer.from(hashPassword(String(password || ''), Buffer.from(profile.salt, 'base64')), 'base64');
  const expected = Buffer.from(profile.passwordHash, 'base64');
  return attempt.length === expected.length && crypto.timingSafeEqual(attempt, expected);
}

function updateProfile(id, { timeoutMinutes, password, currentPassword }) {
  const store = readStore();
  const profile = store.profiles.find(p => p.id === id);
  if (!profile) throw new Error('Profile not found.');
  if (!verify(profile, currentPassword)) throw new Error('Current password is incorrect.');
  if (timeoutMinutes !== undefined) profile.timeoutMinutes = cleanTimeout(timeoutMinutes);
  if (password !== undefined) {
    const pwd = String(password || '');
    if (!pwd) {
      delete profile.passwordHash;
      delete profile.salt;
    } else {
      if (pwd.length < 4) throw new Error('Password must be at least 4 characters, or leave it blank to remove it.');
      profile.salt = crypto.randomBytes(16).toString('base64');
      profile.passwordHash = hashPassword(pwd, Buffer.from(profile.salt, 'base64'));
    }
  }
  writeStore(store);
  return publicProfile(profile);
}

function profileDirs(profile) {
  if (!profile || profile.usesExistingData) {
    return {
      data: storage.DATA_DIR,
      assets: storage.ASSETS_DIR,
      inbox: storage.INBOX_DIR,
    };
  }
  const root = path.join(PROFILES_ROOT, profile.id);
  return {
    data: path.join(root, 'data'),
    assets: path.join(root, 'assets'),
    inbox: path.join(root, 'inbox'),
  };
}

function ensureProfileDirs(profile) {
  const d = profileDirs(profile);
  for (const sub of ['sessions', 'branches', 'templates', 'cards', 'voice-cast']) {
    fs.mkdirSync(path.join(d.data, sub), { recursive: true });
  }
  for (const sub of ['pov', 'audio']) fs.mkdirSync(path.join(d.assets, sub), { recursive: true });
  fs.mkdirSync(d.inbox, { recursive: true });
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function login(username, password) {
  const name = cleanUsername(username).toLowerCase();
  const profile = readStore().profiles.find(p => p.username.toLowerCase() === name);
  if (!profile || !verify(profile, password)) throw new Error('Username or password is incorrect.');
  const token = crypto.randomBytes(24).toString('hex');
  logins.set(token, { profileId: profile.id, lastActive: Date.now() });
  ensureProfileDirs(profile);
  return { token, profile: publicProfile(profile) };
}

function logout(token) {
  if (token) logins.delete(token);
}

function currentLogin(req, { touch = true } = {}) {
  // Background polling should not keep an idle profile signed in.
  // Only requests that the browser marks as user activity refresh the timer.
  if (req.headers['x-scaleplay-activity'] !== '1') touch = false;
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  const entry = logins.get(token);
  if (!entry) return null;
  const profile = findById(entry.profileId);
  if (!profile) {
    logins.delete(token);
    return null;
  }
  const limit = Number(profile.timeoutMinutes) || 0;
  if (limit > 0 && Date.now() - entry.lastActive > limit * 60 * 1000) {
    logins.delete(token);
    return { expired: true };
  }
  if (touch) entry.lastActive = Date.now();
  return { token, profile };
}

function cookieHeader(token) {
  if (!token) return `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict`;
}

function runWithProfile(profile, fn) {
  return context.run({ profile: profile || null, dirs: profileDirs(profile) }, fn);
}

function activeDirs() {
  const store = context.getStore();
  return store ? store.dirs : profileDirs(null);
}

function activeProfile() {
  const store = context.getStore();
  return store && store.profile ? publicProfile(store.profile) : null;
}

module.exports = {
  COOKIE,
  listProfiles,
  hasProfiles,
  createProfile,
  updateProfile,
  login,
  logout,
  currentLogin,
  cookieHeader,
  runWithProfile,
  activeDirs,
  activeProfile,
  parseCookies,
};
