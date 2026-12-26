'use strict';
// Scale Play content settings: category visibility, optional theme modes, and a custom negative prompt.
// Stored in the persistent user data folder so settings survive version upgrades.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const storage = require('./storage');
const profiles = require('./profiles');

const settingsFile = () => path.join(profiles.activeDirs().data, 'content-settings.json');
const FILE = path.join(storage.DATA_DIR, 'content-settings.json');

const CATEGORIES = [
  { id: 'safeSquishing', label: 'Safe squishing', situation: 'safeSquishing', avoidText: 'squishing' },
  { id: 'vore', label: 'Vore', situation: 'vore', avoidText: 'vore, eating characters, swallowing' },
  { id: 'bodyClimbing', label: 'Body climbing & exploring', situation: 'bodyClimbing', avoidText: 'climbing on bodies' },
  { id: 'tinySubservience', label: 'Tiny characters expected to be subservient', situation: 'tinySubservience', avoidText: 'tiny characters being subservient' },
  { id: 'footwear', label: 'Footwear preferences', avoidText: '' },
  { id: 'sensory', label: 'Scent & hygiene preferences', avoidText: '' },
];

const MODES = [
  {
    id: 'oversizedBodyParts',
    label: 'Massively oversized body parts',
    description: 'Adds a template option for emphasizing massively oversized body proportions on adult characters.',
    prompt: 'Optional theme enabled: massively oversized body parts. If the template asks for it, adult characters may have exaggerated, massively oversized body proportions. All characters remain adults.',
  },
  {
    id: 'furry',
    label: 'Furry characters',
    description: 'Adds furry character options to the template builder and allows anthropomorphic adult furry characters.',
    prompt: 'Optional theme enabled: furry characters. Anthropomorphic adult furry characters are welcome when the template includes them. All characters remain adults.',
  },
  {
    id: 'dungeonAdventure',
    label: 'Dungeon-style isekai adventure',
    description: 'Shows a dungeon-adventure starter template and leans custom worlds toward dungeon exploration, skills, and adventure when chosen.',
    prompt: 'Optional theme enabled: dungeon-style isekai adventure. When the template chooses it, emphasize dungeon exploration, skills, levels, party adventure, and discovery.',
  },
];


const MENU_OPTIONS = [
  { id: 'summary', label: 'Short Summary', section: 'World, Tone & Scenario', control: 'fSummary' },
  { id: 'description', label: 'Custom Scenario Description', section: 'World, Tone & Scenario', control: 'fDescription' },
  { id: 'focus', label: 'Plot vs. Romance Focus', section: 'World, Tone & Scenario', control: 'fFocus' },
  { id: 'temperature', label: 'Unpredictability / Temperature', section: 'World, Tone & Scenario', control: 'fTemp' },
  { id: 'socialClass', label: 'Social / Economic Class Focus', section: 'World, Tone & Scenario', control: 'fSocialClass' },
  { id: 'scaleMode', label: 'Scale Premise', section: 'Scale, Population & Races', control: 'fScaleMode' },
  { id: 'scaleSize', label: 'Scale Size / Height', section: 'Scale, Population & Races', control: 'fScaleSize' },
  { id: 'populationRule', label: 'Population / Giantess Distribution', section: 'Scale, Population & Races', control: 'fPopRule' },
  { id: 'populationNote', label: 'Population Note', section: 'Scale, Population & Races', control: 'fPopNote' },
  { id: 'races', label: 'Race Prevalence', section: 'Scale, Population & Races', control: 'fRaceList', block: true },
  { id: 'maxCast', label: 'Max Main Characters', section: 'Default Cast & Character Spawning', control: 'fMaxCast' },
  { id: 'spawnRate', label: 'Spontaneous New Characters', section: 'Default Cast & Character Spawning', control: 'fSpawnRate' },
  { id: 'castCards', label: 'Default Cast Cards', section: 'Default Cast & Character Spawning', control: 'fCastList', block: true },
  { id: 'safeSquishing', label: 'Safe squishing', section: 'Situations, Boundaries & Footwear', control: 'fSitSquish', category: 'safeSquishing' },
  { id: 'vore', label: 'Vore', section: 'Situations, Boundaries & Footwear', control: 'fSitVore', category: 'vore' },
  { id: 'bodyClimbing', label: 'Body climbing & exploring', section: 'Situations, Boundaries & Footwear', control: 'fSitClimb', category: 'bodyClimbing' },
  { id: 'tinySubservience', label: 'Tinies expected to be subservient', section: 'Situations, Boundaries & Footwear', control: 'fSitSubservient', category: 'tinySubservience' },
  { id: 'footwear', label: 'Footwear Preference', section: 'Situations, Boundaries & Footwear', control: 'fFootwear', category: 'footwear' },
  { id: 'situationNotes', label: 'Extra Situation / Boundary Notes', section: 'Situations, Boundaries & Footwear', control: 'fSitNotes' },
  { id: 'alwaysInclude', label: 'Always Include in Every Image Prompt', section: 'Image Prompt & Sensory Defaults', control: 'fArtAlways' },
  { id: 'artStyle', label: 'Art Style Lock', section: 'Image Prompt & Sensory Defaults', control: 'fArtStyle' },
  { id: 'artStyleCustom', label: 'Custom Style Note', section: 'Image Prompt & Sensory Defaults', control: 'fArtStyleCustom' },
  { id: 'posePreference', label: 'Pose Preference', section: 'Image Prompt & Sensory Defaults', control: 'fPosePref' },
  { id: 'povPreference', label: 'Default Camera POV', section: 'Image Prompt & Sensory Defaults', control: 'fPovPref' },
  { id: 'hygiene', label: 'Visual / Hygiene State', section: 'Image Prompt & Sensory Defaults', control: 'fHygClean', group: true, category: 'sensory' },
  { id: 'scent', label: 'Scent Preference', section: 'Image Prompt & Sensory Defaults', control: 'fScent', category: 'sensory' },
  { id: 'oversizedBodyParts', label: 'Massively oversized body parts', section: 'Optional Themes', control: 'fThemeOversized', check: true, mode: 'oversizedBodyParts' },
  { id: 'furry', label: 'Furry characters', section: 'Optional Themes', control: 'fThemeFurry', check: true, mode: 'furry' },
  { id: 'dungeonAdventure', label: 'Dungeon-style isekai adventure', section: 'Optional Themes', control: 'fThemeDungeon', check: true, mode: 'dungeonAdventure' },
];

function defaults() {
  const categories = {};
  for (const c of CATEGORIES) categories[c.id] = true;
  const modes = {};
  for (const m of MODES) modes[m.id] = false;
  return { categories, modes, customNegativePrompt: '', avoidWords: 'painless, painlessly, anime', menuOverrides: {} };
}

function sanitize(raw) {
  const d = defaults();
  const r = raw && typeof raw === 'object' ? raw : {};
  const cats = r.categories && typeof r.categories === 'object' ? r.categories : {};
  const modes = r.modes && typeof r.modes === 'object' ? r.modes : {};
  for (const c of CATEGORIES) {
    if (typeof cats[c.id] === 'boolean') d.categories[c.id] = cats[c.id];
  }
  for (const m of MODES) {
    if (typeof modes[m.id] === 'boolean') d.modes[m.id] = modes[m.id];
  }
  d.customNegativePrompt = typeof r.customNegativePrompt === 'string'
    ? r.customNegativePrompt.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 1000)
    : '';
  d.avoidWords = typeof r.avoidWords === 'string'
    ? r.avoidWords.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 1000)
    : d.avoidWords;
  const overrides = r.menuOverrides && typeof r.menuOverrides === 'object' ? r.menuOverrides : {};
  d.menuOverrides = {};
  for (const opt of MENU_OPTIONS) {
    if (overrides[opt.id] === 'show' || overrides[opt.id] === 'hide') d.menuOverrides[opt.id] = overrides[opt.id];
  }
  return d;
}

function load() {
  try {
    return sanitize(JSON.parse(fs.readFileSync(settingsFile(), 'utf8')));
  } catch {
    return defaults();
  }
}

function save(raw) {
  const next = sanitize(raw);
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  const tmp = settingsFile() + '.tmp.' + process.pid + '.' + crypto.randomBytes(3).toString('hex');
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, settingsFile());
  return next;
}

function publicCatalog() {
  return {
    categories: CATEGORIES.map(({ id, label }) => ({ id, label })),
    modes: MODES.map(({ id, label, description }) => ({ id, label, description })),
    menuOptions: MENU_OPTIONS.map(({ id, label, section, control, block, group, check }) => ({ id, label, section, control, block: Boolean(block), group: Boolean(group), check: Boolean(check) })),
  };
}

// Apply disabled categories to a template copy used for prompts. Saved templates stay unchanged.
function applyToTemplate(cfg, settings) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  const s = settings || load();
  const out = JSON.parse(JSON.stringify(cfg));
  out.situations = Object.assign({}, out.situations || {});
  for (const c of CATEGORIES) {
    if (c.situation && s.categories[c.id] === false) out.situations[c.situation] = 'avoid';
  }
  if (s.categories.footwear === false) out.footwear = 'no_preference';
  if (s.categories.sensory === false) out.sensory = { hygiene: [], scent: 'none' };
  const themes = out.themes && typeof out.themes === 'object' ? out.themes : {};
  const themeAllowed = (id) => {
    const choice = (s.menuOverrides || {})[id];
    if (choice === 'hide') return false;
    if (choice === 'show') return true;
    return Boolean(s.modes[id]);
  };
  out.themes = {
    oversizedBodyParts: Boolean(themeAllowed('oversizedBodyParts') && themes.oversizedBodyParts),
    furry: Boolean(themeAllowed('furry') && themes.furry),
    dungeonAdventure: Boolean(themeAllowed('dungeonAdventure') && themes.dungeonAdventure),
  };
  if (!s.modes.furry && Array.isArray(out.races)) {
    out.races = out.races.filter(r => !r || r.id !== 'furry');
  }
  return out;
}

function exclusionList(settings) {
  const s = settings || load();
  const items = [];
  for (const c of CATEGORIES) {
    if (s.categories[c.id] === false && c.avoidText) items.push(c.avoidText);
  }
  if (s.modes.furry === false) items.push('furry characters, anthropomorphic animal characters');
  if (s.modes.oversizedBodyParts === false) items.push('massively oversized body parts, exaggerated body proportions');
  if (s.customNegativePrompt) items.push(s.customNegativePrompt);
  return items;
}

function storyRules(settings) {
  const s = settings || load();
  const lines = ['===== CONTENT SETTINGS ====='];
  const excluded = [];
  for (const c of CATEGORIES) {
    if (s.categories[c.id] === false && c.avoidText) excluded.push(c.label);
  }
  if (excluded.length) lines.push('- The player turned these content categories off. Never include them: ' + excluded.join('; ') + '.');
  for (const m of MODES) {
    if (s.modes[m.id]) lines.push('- ' + m.prompt);
  }
  if (!s.modes.furry) lines.push('- Furry characters mode is off. Do not introduce anthropomorphic furry characters.');
  if (!s.modes.oversizedBodyParts) lines.push('- Massively oversized body parts mode is off. Do not exaggerate body proportions beyond the world\'s normal scale premise.');
  if (s.customNegativePrompt) lines.push('- Custom exclusions from the player (never include in the story or image prompts): ' + s.customNegativePrompt);
  if (s.avoidWords) lines.push('- Words/phrases to avoid in story narration and dialogue (player word-choice list): ' + s.avoidWords + '.');
  lines.push('- All characters are adults aged 18 or older.');
  lines.push('===== END CONTENT SETTINGS =====');
  return lines.join('\n');
}

function imageExclusions(settings) {
  const items = exclusionList(settings);
  items.push('underage');
  return items;
}

function negativePrompt(settings) {
  return ['lowres, bad anatomy, text, watermark', ...imageExclusions(settings)].join(', ');
}

function geminiAvoidLine(settings) {
  return 'Do not depict any of the following: ' + imageExclusions(settings).join('; ') + '.';
}

module.exports = {
  FILE,
  CATEGORIES,
  MODES,
  MENU_OPTIONS,
  load,
  save,
  sanitize,
  publicCatalog,
  applyToTemplate,
  storyRules,
  negativePrompt,
  geminiAvoidLine,
};
