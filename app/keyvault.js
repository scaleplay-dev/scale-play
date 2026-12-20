'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const storage = require('./storage');
const ROOT = storage.APP_ROOT;
const CONFIG_DIR = storage.CONFIG_DIR;
const PLAIN_FILE = path.join(CONFIG_DIR, 'keys.json');
const ENC_FILE = path.join(CONFIG_DIR, 'keys.enc');

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keyLen: 32 };

let unlockedInMemory = false;

function ensureConfigDir() {
  fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
}

function chmodOwnerOnly(filePath) {
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Windows ignores POSIX chmod; safe to continue.
  }
}

function maskKey(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return s.slice(0, 4) + '••••••••' + s.slice(-4);
}

function cleanUrl(u) {
  const s = String(u || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) return '';
  return s;
}

function setOrDeleteEnv(name, val) {
  const v = String(val || '').trim();
  if (v) process.env[name] = v;
  else delete process.env[name];
}

function applyKeysToEnv(keys) {
  const tp = keys.textProvider === 'openai_compat' ? 'openai_compat' : 'gemini';
  const ip = ['gemini', 'sd_webui', 'off'].includes(keys.imageProvider)
    ? keys.imageProvider
    : (tp === 'openai_compat' && !keys.geminiApiKey ? 'off' : 'gemini');

  setOrDeleteEnv('GEMINI_API_KEY', keys.geminiApiKey);
  setOrDeleteEnv('ELEVENLABS_API_KEY', keys.elevenLabsApiKey);
  setOrDeleteEnv('SCALEPLAY_TEXT_PROVIDER', tp);
  setOrDeleteEnv('SCALEPLAY_OPENAI_BASE_URL', cleanUrl(keys.openaiBaseUrl));
  setOrDeleteEnv('SCALEPLAY_OPENAI_API_KEY', keys.openaiApiKey);
  setOrDeleteEnv('SCALEPLAY_OPENAI_MODEL', keys.openaiModel);
  setOrDeleteEnv('SCALEPLAY_IMAGE_PROVIDER', ip);
  setOrDeleteEnv('SCALEPLAY_SD_WEBUI_URL', cleanUrl(keys.sdWebuiUrl));

  unlockedInMemory = Boolean(
    process.env.GEMINI_API_KEY ||
    process.env.ELEVENLABS_API_KEY ||
    (process.env.SCALEPLAY_TEXT_PROVIDER === 'openai_compat' && process.env.SCALEPLAY_OPENAI_BASE_URL)
  );
}

function clearKeysFromEnv() {
  delete process.env.GEMINI_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  delete process.env.SCALEPLAY_TEXT_PROVIDER;
  delete process.env.SCALEPLAY_OPENAI_BASE_URL;
  delete process.env.SCALEPLAY_OPENAI_API_KEY;
  delete process.env.SCALEPLAY_OPENAI_MODEL;
  delete process.env.SCALEPLAY_IMAGE_PROVIDER;
  delete process.env.SCALEPLAY_SD_WEBUI_URL;
  unlockedInMemory = false;
}

function encryptPayload(payloadObj, password) {
  const pwd = String(password || '');
  if (pwd.length < 6) throw new Error('Password must be at least 6 characters.');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(pwd, salt, SCRYPT_PARAMS.keyLen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
  });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: 'scale-play-vault',
    version: 1,
    kdf: 'scrypt',
    scrypt: SCRYPT_PARAMS,
    cipher: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    updatedAt: new Date().toISOString(),
  };
}

function decryptPayload(envelope, password) {
  if (!envelope || envelope.format !== 'scale-play-vault' || envelope.version !== 1) {
    throw new Error('Unrecognized vault file format.');
  }
  const salt = Buffer.from(envelope.salt, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
  const sp = envelope.scrypt || SCRYPT_PARAMS;
  const key = crypto.scryptSync(String(password || ''), salt, sp.keyLen || 32, {
    N: sp.N || 16384,
    r: sp.r || 8,
    p: sp.p || 1,
  });
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  try {
    const out = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(out.toString('utf8'));
  } catch {
    throw new Error('Incorrect password (or vault file was modified).');
  }
}

function detectMode() {
  if (fs.existsSync(ENC_FILE)) return 'encrypted';
  if (fs.existsSync(PLAIN_FILE)) return 'plain';
  if (process.env.GEMINI_API_KEY || process.env.SCALEPLAY_OPENAI_BASE_URL) return 'env';
  return 'unconfigured';
}

function autoLoadOnBoot() {
  const mode = detectMode();
  if (mode === 'plain') {
    try {
      const data = JSON.parse(fs.readFileSync(PLAIN_FILE, 'utf8'));
      applyKeysToEnv(data);
    } catch {
      // Leave unconfigured if corrupted.
    }
  } else if (mode === 'env') {
    unlockedInMemory = true;
  }
  return getStatus();
}

function getStatus() {
  const mode = detectMode();
  const textProvider = process.env.SCALEPLAY_TEXT_PROVIDER === 'openai_compat' ? 'openai_compat' : 'gemini';
  const imageProvider = ['gemini', 'sd_webui', 'off'].includes(process.env.SCALEPLAY_IMAGE_PROVIDER)
    ? process.env.SCALEPLAY_IMAGE_PROVIDER
    : (textProvider === 'openai_compat' && !process.env.GEMINI_API_KEY ? 'off' : 'gemini');
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasElevenLabs = Boolean(process.env.ELEVENLABS_API_KEY);
  const openaiBaseUrl = process.env.SCALEPLAY_OPENAI_BASE_URL || '';
  const openaiModel = process.env.SCALEPLAY_OPENAI_MODEL || '';
  const hasOpenaiKey = Boolean(process.env.SCALEPLAY_OPENAI_API_KEY);
  const sdWebuiUrl = process.env.SCALEPLAY_SD_WEBUI_URL || '';
  const locked = mode === 'encrypted' && !unlockedInMemory;
  const activeFile = mode === 'encrypted' ? ENC_FILE : mode === 'plain' ? PLAIN_FILE : null;
  const textReady = textProvider === 'openai_compat'
    ? Boolean(openaiBaseUrl && openaiModel)
    : hasGemini;

  return {
    mode,
    locked,
    ready: textReady && !locked,
    textProvider,
    imageProvider,
    hasGemini,
    hasElevenLabs,
    hasOpenaiKey,
    openaiBaseUrl: locked ? '' : openaiBaseUrl,
    openaiModel: locked ? '' : openaiModel,
    sdWebuiUrl: locked ? '' : sdWebuiUrl,
    geminiPreview: hasGemini ? maskKey(process.env.GEMINI_API_KEY) : '',
    elevenLabsPreview: hasElevenLabs ? maskKey(process.env.ELEVENLABS_API_KEY) : '',
    openaiKeyPreview: hasOpenaiKey ? maskKey(process.env.SCALEPLAY_OPENAI_API_KEY) : '',
    configDir: CONFIG_DIR,
    plainPath: PLAIN_FILE,
    encryptedPath: ENC_FILE,
    activeFile,
    storage: storage.getStorageInfo(),
  };
}

function saveKeys(opts) {
  opts = opts || {};
  ensureConfigDir();
  const textProvider = opts.textProvider === 'openai_compat' ? 'openai_compat' : 'gemini';
  const g = opts.geminiApiKey !== undefined ? String(opts.geminiApiKey || '').trim() : (process.env.GEMINI_API_KEY || '');
  const e = opts.elevenLabsApiKey !== undefined ? String(opts.elevenLabsApiKey || '').trim() : (process.env.ELEVENLABS_API_KEY || '');
  const openaiBaseUrl = opts.openaiBaseUrl !== undefined ? cleanUrl(opts.openaiBaseUrl) : (process.env.SCALEPLAY_OPENAI_BASE_URL || '');
  const openaiApiKey = opts.openaiApiKey !== undefined ? String(opts.openaiApiKey || '').trim() : (process.env.SCALEPLAY_OPENAI_API_KEY || '');
  const openaiModel = opts.openaiModel !== undefined ? String(opts.openaiModel || '').trim() : (process.env.SCALEPLAY_OPENAI_MODEL || '');
  const sdWebuiUrl = opts.sdWebuiUrl !== undefined ? cleanUrl(opts.sdWebuiUrl) : (process.env.SCALEPLAY_SD_WEBUI_URL || '');
  let imageProvider = ['gemini', 'sd_webui', 'off'].includes(opts.imageProvider)
    ? opts.imageProvider
    : (textProvider === 'openai_compat' && !g ? 'off' : 'gemini');

  if (textProvider === 'gemini' && !g) {
    throw new Error('A Gemini API key is required when using Google Gemini as your story engine (or switch Story Engine to Local / OpenAI-Compatible).');
  }
  if (textProvider === 'openai_compat') {
    if (!openaiBaseUrl) throw new Error('Enter a valid Base URL (for example http://127.0.0.1:11434/v1 for Ollama or http://127.0.0.1:1234/v1 for LM Studio).');
    if (!openaiModel) throw new Error('Enter a model name (click "Test Connection" to list available models).');
  }
  if (imageProvider === 'sd_webui' && !sdWebuiUrl) {
    throw new Error('Enter your Stable Diffusion WebUI / Forge URL (for example http://127.0.0.1:7860), or set Image Engine to Off.');
  }
  if (imageProvider === 'gemini' && !g) {
    imageProvider = 'off';
  }

  const payload = {
    textProvider,
    imageProvider,
    geminiApiKey: g,
    elevenLabsApiKey: e,
    openaiBaseUrl,
    openaiApiKey,
    openaiModel,
    sdWebuiUrl,
    updatedAt: new Date().toISOString(),
  };

  if (opts.mode === 'encrypted') {
    const envelope = encryptPayload(payload, opts.password);
    fs.writeFileSync(ENC_FILE, JSON.stringify(envelope, null, 2), { mode: 0o600 });
    chmodOwnerOnly(ENC_FILE);
    if (fs.existsSync(PLAIN_FILE)) fs.unlinkSync(PLAIN_FILE);
    applyKeysToEnv(payload);
    return getStatus();
  }

  fs.writeFileSync(PLAIN_FILE, JSON.stringify(payload, null, 2), { mode: 0o600 });
  chmodOwnerOnly(PLAIN_FILE);
  if (fs.existsSync(ENC_FILE)) fs.unlinkSync(ENC_FILE);
  applyKeysToEnv(payload);
  return getStatus();
}

function unlockVault(password) {
  if (!fs.existsSync(ENC_FILE)) throw new Error('No password-locked vault file found.');
  const envelope = JSON.parse(fs.readFileSync(ENC_FILE, 'utf8'));
  const payload = decryptPayload(envelope, password);
  applyKeysToEnv(payload);
  return getStatus();
}

function lockVault() {
  clearKeysFromEnv();
  return getStatus();
}

function convertPlainToEncrypted(password) {
  if (!fs.existsSync(PLAIN_FILE)) throw new Error('No plain keys.json file found to lock.');
  const data = JSON.parse(fs.readFileSync(PLAIN_FILE, 'utf8'));
  return saveKeys(Object.assign({}, data, { mode: 'encrypted', password }));
}

function wipeVault() {
  clearKeysFromEnv();
  if (fs.existsSync(PLAIN_FILE)) fs.unlinkSync(PLAIN_FILE);
  if (fs.existsSync(ENC_FILE)) fs.unlinkSync(ENC_FILE);
  return getStatus();
}

module.exports = {
  CONFIG_DIR,
  PLAIN_FILE,
  ENC_FILE,
  autoLoadOnBoot,
  getStatus,
  saveKeys,
  unlockVault,
  lockVault,
  convertPlainToEncrypted,
  wipeVault,
};
