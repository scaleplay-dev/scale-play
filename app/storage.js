'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const APP_ROOT = path.resolve(__dirname, '..');
const PORTABLE_FLAG = path.join(APP_ROOT, 'portable.flag');

function resolveUserDataDir() {
  const envDir = String(process.env.SCALEPLAY_DATA_DIR || '').trim();
  if (envDir) {
    return { dir: path.resolve(envDir), mode: 'custom' };
  }
  if (fs.existsSync(PORTABLE_FLAG)) {
    return { dir: APP_ROOT, mode: 'portable' };
  }
  const home = os.homedir();
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return { dir: path.join(base, 'ScalePlay'), mode: 'persistent' };
  }
  if (process.platform === 'darwin') {
    return { dir: path.join(home, 'Library', 'Application Support', 'ScalePlay'), mode: 'persistent' };
  }
  const xdg = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  return { dir: path.join(xdg, 'scale-play'), mode: 'persistent' };
}

const resolved = resolveUserDataDir();
const USER_DATA_DIR = resolved.dir;
const STORAGE_MODE = resolved.mode;

const CONFIG_DIR = path.join(USER_DATA_DIR, 'config');
const DATA_DIR = path.join(USER_DATA_DIR, 'data');
const ASSETS_DIR = path.join(USER_DATA_DIR, 'assets');
const INBOX_DIR = path.join(USER_DATA_DIR, 'inbox');

function ensureBaseDirs() {
  fs.mkdirSync(USER_DATA_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  for (const sub of ['sessions', 'branches', 'templates', 'cards', 'voice-cast']) {
    fs.mkdirSync(path.join(DATA_DIR, sub), { recursive: true });
  }
  for (const sub of ['pov', 'audio']) {
    fs.mkdirSync(path.join(ASSETS_DIR, sub), { recursive: true });
  }
  fs.mkdirSync(INBOX_DIR, { recursive: true });
}

function copyTree(srcDir, dstDir, opts, stats) {
  if (!fs.existsSync(srcDir)) return;
  let entries;
  try {
    entries = fs.readdirSync(srcDir, { withFileTypes: true });
  } catch {
    return;
  }
  fs.mkdirSync(dstDir, { recursive: true });
  for (const ent of entries) {
    if (ent.isSymbolicLink()) continue;
    const s = path.join(srcDir, ent.name);
    const d = path.join(dstDir, ent.name);
    if (ent.isDirectory()) {
      copyTree(s, d, opts, stats);
    } else if (ent.isFile()) {
      const exists = fs.existsSync(d);
      if (exists && !opts.overwrite) {
        stats.skipped += 1;
        continue;
      }
      fs.copyFileSync(s, d);
      if (opts.restrictPermissions) {
        try { fs.chmodSync(d, 0o600); } catch {}
      }
      stats.copied += 1;
    }
  }
}

function importFromFolder(rawSourcePath, options) {
  const opts = Object.assign({ overwrite: false }, options || {});
  const cleaned = String(rawSourcePath || '').trim().replace(/^["']|["']$/g, '');
  if (!cleaned) {
    throw new Error('Enter the folder path of your older Scale Play installation.');
  }
  const srcRoot = path.resolve(cleaned);
  if (!fs.existsSync(srcRoot) || !fs.statSync(srcRoot).isDirectory()) {
    throw new Error('That folder was not found on this computer: ' + srcRoot);
  }
  if (path.resolve(srcRoot) === path.resolve(USER_DATA_DIR)) {
    throw new Error('That folder is already your active Scale Play data directory.');
  }

  // Also allow pointing directly at a subfolder or parent that contains scale-play-local
  let effectiveRoot = srcRoot;
  const hasAny = (r) => ['config', 'data', 'assets'].some((sub) => fs.existsSync(path.join(r, sub)));
  if (!hasAny(effectiveRoot) && fs.existsSync(path.join(effectiveRoot, 'scale-play-local'))) {
    effectiveRoot = path.join(effectiveRoot, 'scale-play-local');
  }
  if (!hasAny(effectiveRoot)) {
    throw new Error('No Scale Play config/, data/, or assets/ folders were found inside: ' + srcRoot);
  }

  ensureBaseDirs();

  const summary = {
    source: effectiveRoot,
    destination: USER_DATA_DIR,
    config: { copied: 0, skipped: 0 },
    data: { copied: 0, skipped: 0 },
    assets: { copied: 0, skipped: 0 },
  };

  copyTree(path.join(effectiveRoot, 'config'), CONFIG_DIR, { overwrite: opts.overwrite, restrictPermissions: true }, summary.config);
  copyTree(path.join(effectiveRoot, 'data'), DATA_DIR, { overwrite: opts.overwrite, restrictPermissions: false }, summary.data);
  copyTree(path.join(effectiveRoot, 'assets'), ASSETS_DIR, { overwrite: opts.overwrite, restrictPermissions: false }, summary.assets);

  summary.totalCopied = summary.config.copied + summary.data.copied + summary.assets.copied;
  summary.totalSkipped = summary.config.skipped + summary.data.skipped + summary.assets.skipped;
  return summary;
}

let autoMigrationReport = null;

function autoMigrateLegacyFromAppRoot() {
  ensureBaseDirs();
  if (path.resolve(APP_ROOT) === path.resolve(USER_DATA_DIR)) {
    return null;
  }
  const hasLegacy = ['config', 'data', 'assets'].some((sub) => {
    const p = path.join(APP_ROOT, sub);
    try {
      return fs.existsSync(p) && fs.readdirSync(p).length > 0;
    } catch {
      return false;
    }
  });
  if (!hasLegacy) return null;
  try {
    const rep = importFromFolder(APP_ROOT, { overwrite: false });
    if (rep.totalCopied > 0) {
      autoMigrationReport = rep;
      console.log(`[scale-play] Migrated ${rep.totalCopied} file(s) from app folder into persistent user data: ${USER_DATA_DIR}`);
    }
    return rep;
  } catch (err) {
    console.warn('[scale-play] Legacy auto-migration skipped:', err.message);
    return null;
  }
}

function getStorageInfo() {
  return {
    mode: STORAGE_MODE,
    userDataDir: USER_DATA_DIR,
    appRoot: APP_ROOT,
    configDir: CONFIG_DIR,
    dataDir: DATA_DIR,
    assetsDir: ASSETS_DIR,
    autoMigrated: autoMigrationReport ? autoMigrationReport.totalCopied : 0,
  };
}

module.exports = {
  APP_ROOT,
  USER_DATA_DIR,
  STORAGE_MODE,
  CONFIG_DIR,
  DATA_DIR,
  ASSETS_DIR,
  INBOX_DIR,
  ensureBaseDirs,
  autoMigrateLegacyFromAppRoot,
  importFromFolder,
  getStorageInfo,
};
