'use strict';
// Scale Play — World & Scenario Template schema, storage, validation, and prompt compiler.
// Templates are self-contained JSON objects with zero API keys or private session data,
// safe to export and share.
const fsp = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

const SCHEMA_VERSION = 1;
const PREVALENCE = ['entire_population', 'majority', 'minority', 'rare', 'none'];
const SCALE_MODES = ['shrunken_player', 'true_giantess'];
const POP_RULES = ['all_female', 'only_females_giant', 'only_attractive_females_giant', 'mixed', 'custom'];
const SOCIAL_CLASSES = ['royalty', 'nobility', 'merchant', 'commoner', 'adventurer', 'mixed', 'any'];
const SPAWN_RATES = ['never', 'rare', 'occasional', 'frequent'];
const ROLE_TEMPLATES = ['protagonist', 'romantic_interest', 'close_friend', 'party_member', 'rival', 'mentor', 'npc'];
const TRI_STATE = ['want', 'neutral', 'avoid'];
const FOOTWEAR = ['barefoot', 'socks', 'pantyhose', 'sneakers', 'heels', 'mixed', 'no_preference'];
const ART_STYLES = ['anime', 'semi_realistic', 'painterly_fantasy', 'realistic', 'cel_shaded', 'custom'];
const POSE_PREFS = ['dynamic', 'static', 'mixed'];
const POV_PREFS = ['first_person', 'third_person', 'situational'];
const HYGIENE_TAGS = ['clean', 'sweaty', 'dirty'];
const SCENT_PREFS = ['pleasant', 'stinky', 'neutral', 'none'];

const DEFAULT_RACES = [
  { id: 'humans', name: 'Humans', prevalence: 'majority' },
  { id: 'catgirls', name: 'Catgirls', prevalence: 'minority' },
  { id: 'elves', name: 'Elves', prevalence: 'minority' },
  { id: 'dwarves', name: 'Dwarves', prevalence: 'rare' },
  { id: 'foxgirls', name: 'Foxgirls', prevalence: 'rare' },
  { id: 'demons', name: 'Demons', prevalence: 'rare' },
  { id: 'fairies', name: 'Fairies', prevalence: 'none' },
];

const clean = (v, max) => (typeof v === 'string' ? v : '').trim().slice(0, max);
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const clampNum = (v, min, max, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};
const slugify = (s) => clean(s, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-world';

const ROLE_LABELS = {
  protagonist: 'Protagonist (MC)',
  romantic_interest: 'Romantic Interest',
  close_friend: 'Close Friend',
  party_member: 'Party Member',
  rival: 'Rival',
  mentor: 'Mentor',
  npc: 'NPC',
};

function sanitizeRaces(input) {
  if (!Array.isArray(input) || !input.length) return DEFAULT_RACES.map(r => ({ ...r }));
  const out = [];
  const seen = new Set();
  for (const raw of input.slice(0, 20)) {
    if (!raw || typeof raw !== 'object') continue;
    const name = clean(raw.name, 48);
    if (!name) continue;
    const id = clean(raw.id, 40).replace(/[^a-z0-9_-]/gi, '') || slugify(name);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, prevalence: pick(raw.prevalence, PREVALENCE, 'minority') });
  }
  return out.length ? out : DEFAULT_RACES.map(r => ({ ...r }));
}

function sanitizeCast(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of input.slice(0, 12)) {
    if (!raw || typeof raw !== 'object') continue;
    const name = clean(raw.name, 80);
    if (!name) continue;
    let id = clean(raw.id, 40).replace(/[^a-z0-9_-]/gi, '') || slugify(name);
    while (seen.has(id)) id = id.slice(0, 34) + '-' + (out.length + 1);
    seen.add(id);
    const roleTemplate = pick(raw.roleTemplate, ROLE_TEMPLATES, 'npc');
    out.push({
      id,
      name,
      roleTemplate,
      role: clean(raw.role, 120) || ROLE_LABELS[roleTemplate] || 'NPC',
      personality: clean(raw.personality, 4000),
      appearance: clean(raw.appearance, 4000),
      notes: clean(raw.notes, 4000),
    });
  }
  return out;
}

function sanitizeTemplate(raw, opts = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const name = clean(r.name, 80) || 'Custom World';
  const idBase = clean(r.id, 60).replace(/[^a-z0-9_-]/gi, '') || (slugify(name) + '-' + crypto.randomBytes(2).toString('hex'));
  const sit = r.situations && typeof r.situations === 'object' ? r.situations : {};
  const art = r.artPrefs && typeof r.artPrefs === 'object' ? r.artPrefs : {};
  const sens = r.sensory && typeof r.sensory === 'object' ? r.sensory : {};
  const castRules = r.castRules && typeof r.castRules === 'object' ? r.castRules : {};
  const hygieneRaw = Array.isArray(sens.hygiene) ? sens.hygiene : ['clean'];
  const hygiene = [...new Set(hygieneRaw.filter(x => HYGIENE_TAGS.includes(x)))];
  return {
    schemaVersion: SCHEMA_VERSION,
    app: 'scale-play-template',
    id: idBase,
    builtIn: Boolean(opts.builtIn),
    requiredMode: ['oversizedBodyParts', 'furry', 'dungeonAdventure'].includes(r.requiredMode) ? r.requiredMode : '',
    name,
    summary: clean(r.summary, 280),
    description: clean(r.description, 4000),
    focus: Math.round(clampNum(r.focus, 1, 5, 3)), // 1 = Plot-focused, 5 = Romance-focused
    socialClass: pick(r.socialClass, SOCIAL_CLASSES, 'mixed'),
    temperature: Math.round(clampNum(r.temperature, 0.2, 1.5, 0.9) * 100) / 100,
    scaleMode: pick(r.scaleMode, SCALE_MODES, 'shrunken_player'),
    scaleSize: clean(r.scaleSize, 80) || '2 cm tiny (1:90 scale)',
    populationRule: pick(r.populationRule, POP_RULES, 'all_female'),
    populationCustomNote: clean(r.populationCustomNote, 240),
    races: sanitizeRaces(r.races),
    castRules: {
      maxMainCharacters: Math.round(clampNum(castRules.maxMainCharacters, 1, 12, 4)),
      spontaneousCharacters: pick(castRules.spontaneousCharacters, SPAWN_RATES, 'occasional'),
    },
    cast: sanitizeCast(r.cast),
    situations: {
      safeSquishing: pick(sit.safeSquishing, TRI_STATE, 'neutral'),
      vore: pick(sit.vore, TRI_STATE, 'avoid'),
      bodyClimbing: pick(sit.bodyClimbing, TRI_STATE, 'want'),
      tinySubservience: pick(sit.tinySubservience, TRI_STATE, 'neutral'),
    },
    footwear: pick(r.footwear, FOOTWEAR, 'barefoot'),
    situationNotes: clean(r.situationNotes, 600),
    artPrefs: {
      alwaysInclude: clean(art.alwaysInclude, 800),
      artStyle: pick(art.artStyle, ART_STYLES, 'anime'),
      artStyleCustom: clean(art.artStyleCustom, 200),
      posePreference: pick(art.posePreference, POSE_PREFS, 'mixed'),
      povPreference: pick(art.povPreference, POV_PREFS, 'first_person'),
    },
    sensory: {
      hygiene: hygiene.length ? hygiene : ['clean'],
      scent: pick(sens.scent, SCENT_PREFS, 'pleasant'),
    },
    themes: {
      oversizedBodyParts: Boolean(r.themes && r.themes.oversizedBodyParts),
      furry: Boolean(r.themes && r.themes.furry),
      dungeonAdventure: Boolean(r.themes && r.themes.dungeonAdventure),
    },
    updatedAt: new Date().toISOString(),
  };
}

const BUILTIN_TEMPLATES = [
  sanitizeTemplate({
    id: 'preset-summoned-tiny',
    name: 'The Summoned Tiny (Guild Fantasy)',
    summary: 'Slow-burn high-fantasy guild town where female adventurers can summon a tiny companion.',
    description: 'You arrive as a 2 cm tiny companion in a bustling fantasy guild town populated by adult women and demi-humans. Start in the quiet upstairs room of Neri Ash, a shy cat-eared adventurer learning to take the lead.',
    focus: 3,
    socialClass: 'adventurer',
    temperature: 0.9,
    scaleMode: 'shrunken_player',
    scaleSize: '2 cm tiny (1:90 scale)',
    populationRule: 'all_female',
    races: [
      { id: 'humans', name: 'Humans', prevalence: 'majority' },
      { id: 'catgirls', name: 'Catgirls', prevalence: 'minority' },
      { id: 'elves', name: 'Elves', prevalence: 'minority' },
      { id: 'dwarves', name: 'Dwarves', prevalence: 'rare' },
      { id: 'foxgirls', name: 'Foxgirls', prevalence: 'rare' },
      { id: 'demons', name: 'Demons', prevalence: 'rare' },
      { id: 'fairies', name: 'Fairies', prevalence: 'none' },
    ],
    castRules: { maxMainCharacters: 4, spontaneousCharacters: 'occasional' },
    cast: [
      {
        id: 'mc',
        name: 'The Traveler',
        roleTemplate: 'protagonist',
        role: 'You, the tiny',
        personality: 'Warm, playful, polite, and openly curious.',
        appearance: 'Adult, 2 cm tall. Appearance can be customized on this character card.',
        notes: 'Always the tiny. Impervious to pressure and never harmed.',
      },
      {
        id: 'neri',
        name: 'Neri Ash',
        roleTemplate: 'romantic_interest',
        role: 'Shy cat-eared adventurer',
        personality: 'Shy, careful, and quietly earnest. Polite and gentle, warming up slowly as trust builds.',
        appearance: 'Adult woman, early 20s, straight black shoulder-length hair, gold-green eyes, black cat ears and small black tail.',
        notes: 'Ears angle back when embarrassed; small tail gives away her nerves.',
      },
    ],
    situations: { safeSquishing: 'want', vore: 'avoid', bodyClimbing: 'want', tinySubservience: 'neutral' },
    footwear: 'barefoot',
    situationNotes: 'Tinies are impervious to pressure and never harmed. Slow-burn pacing with genuine player agency.',
    artPrefs: {
      alwaysInclude: 'glossy anime visual novel lighting, natural proportions, idealistic feminine hourglass-body-type well-endowed',
      artStyle: 'anime',
      artStyleCustom: '',
      posePreference: 'mixed',
      povPreference: 'first_person',
    },
    sensory: { hygiene: ['clean'], scent: 'pleasant' },
  }, { builtIn: true }),

  sanitizeTemplate({
    id: 'preset-royal-court',
    name: 'Royal Court Giantess',
    summary: 'A grand fantasy palace where towering royal women rule a kingdom of normal-sized citizens.',
    description: 'In a sunlit kingdom of marble halls and terraced gardens, the royal bloodline consists of true giantesses towering far above ordinary townsfolk. You have just been invited into the palace court.',
    focus: 3,
    socialClass: 'royalty',
    temperature: 0.9,
    scaleMode: 'true_giantess',
    scaleSize: '60 ft true giantesses (10x scale)',
    populationRule: 'only_females_giant',
    races: [
      { id: 'humans', name: 'Humans', prevalence: 'majority' },
      { id: 'catgirls', name: 'Catgirls', prevalence: 'rare' },
      { id: 'elves', name: 'Elves', prevalence: 'minority' },
      { id: 'dwarves', name: 'Dwarves', prevalence: 'rare' },
      { id: 'foxgirls', name: 'Foxgirls', prevalence: 'none' },
      { id: 'demons', name: 'Demons', prevalence: 'none' },
      { id: 'fairies', name: 'Fairies', prevalence: 'rare' },
    ],
    castRules: { maxMainCharacters: 5, spontaneousCharacters: 'occasional' },
    cast: [
      {
        id: 'mc',
        name: 'Player',
        roleTemplate: 'protagonist',
        role: 'Normal-sized guest at court',
        personality: 'Observant, polite, and quick-witted.',
        appearance: 'Adult, ordinary human height compared to the towering royal court.',
        notes: 'Always safe and unharmed.',
      },
      {
        id: 'princess',
        name: 'Lady Aurelia',
        roleTemplate: 'romantic_interest',
        role: 'Crown Princess',
        personality: 'Regal, teasing, warm beneath her formal composure, and delighted by clever conversation.',
        appearance: 'Towering 60-foot adult woman with auburn hair, gold jewelry, flowing palace silk gown, barefoot on marble floors.',
        notes: 'Prefers quiet evening conversations in the palace conservatory over stuffy banquets.',
      },
    ],
    situations: { safeSquishing: 'want', vore: 'avoid', bodyClimbing: 'want', tinySubservience: 'neutral' },
    footwear: 'barefoot',
    situationNotes: 'Playful royal teasing, zero harm.',
    artPrefs: {
      alwaysInclude: 'warm palace sunlight, rich architectural scale, grand perspective',
      artStyle: 'painterly_fantasy',
      artStyleCustom: '',
      posePreference: 'dynamic',
      povPreference: 'first_person',
    },
    sensory: { hygiene: ['clean'], scent: 'pleasant' },
  }, { builtIn: true }),

  sanitizeTemplate({
    id: 'preset-modern-shrunken',
    name: 'Modern Shrunken Slice-of-Life',
    summary: 'Cozy modern apartment and city afternoon after shrinking down to palm-size.',
    description: 'An ordinary sunny afternoon in a modern apartment suddenly becomes an enormous landscape of rugs, couches, and towering roommates after you mysteriously shrink down to two inches tall.',
    focus: 4,
    socialClass: 'commoner',
    temperature: 0.85,
    scaleMode: 'shrunken_player',
    scaleSize: '2 inches tall (1:35 scale)',
    populationRule: 'all_female',
    races: [
      { id: 'humans', name: 'Humans', prevalence: 'entire_population' },
      { id: 'catgirls', name: 'Catgirls', prevalence: 'none' },
      { id: 'elves', name: 'Elves', prevalence: 'none' },
      { id: 'dwarves', name: 'Dwarves', prevalence: 'none' },
      { id: 'foxgirls', name: 'Foxgirls', prevalence: 'none' },
      { id: 'demons', name: 'Demons', prevalence: 'none' },
      { id: 'fairies', name: 'Fairies', prevalence: 'none' },
    ],
    castRules: { maxMainCharacters: 3, spontaneousCharacters: 'rare' },
    cast: [
      {
        id: 'mc',
        name: 'Player',
        roleTemplate: 'protagonist',
        role: 'Shrunken roommate',
        personality: 'Easygoing, curious, and good-humored.',
        appearance: 'Adult, shrunken to 2 inches tall, casual clothes.',
        notes: 'Impervious to accidental pressure.',
      },
      {
        id: 'roommate',
        name: 'Maya',
        roleTemplate: 'close_friend',
        role: 'College roommate',
        personality: 'Warm, relaxed, playful, and genuinely protective once she spots you.',
        appearance: 'Adult woman in her 20s, messy bun, oversized hoodie, relaxed lounge shorts.',
        notes: 'Loves cozy movie nights and teasing banter.',
      },
    ],
    situations: { safeSquishing: 'neutral', vore: 'avoid', bodyClimbing: 'want', tinySubservience: 'avoid' },
    footwear: 'socks',
    situationNotes: 'Cozy slice-of-life tone.',
    artPrefs: {
      alwaysInclude: 'warm afternoon window light, realistic apartment textures, crisp depth of field',
      artStyle: 'semi_realistic',
      artStyleCustom: '',
      posePreference: 'mixed',
      povPreference: 'first_person',
    },
    sensory: { hygiene: ['clean'], scent: 'pleasant' },
  }, { builtIn: true }),

  sanitizeTemplate({
    id: 'preset-blank',
    name: 'Blank Custom World',
    summary: 'Start from a clean slate and configure every setting, race, cast card, and art rule yourself.',
    description: '',
    focus: 3,
    socialClass: 'any',
    temperature: 0.9,
    scaleMode: 'shrunken_player',
    scaleSize: '2 cm tiny (1:90 scale)',
    populationRule: 'all_female',
    races: DEFAULT_RACES.map(r => ({ ...r })),
    castRules: { maxMainCharacters: 4, spontaneousCharacters: 'occasional' },
    cast: [
      {
        id: 'mc',
        name: 'Player',
        roleTemplate: 'protagonist',
        role: 'Protagonist (MC)',
        personality: '',
        appearance: '',
        notes: '',
      },
    ],
    situations: { safeSquishing: 'neutral', vore: 'avoid', bodyClimbing: 'neutral', tinySubservience: 'neutral' },
    footwear: 'no_preference',
    situationNotes: '',
    artPrefs: {
      alwaysInclude: '',
      artStyle: 'anime',
      artStyleCustom: '',
      posePreference: 'mixed',
      povPreference: 'first_person',
    },
    sensory: { hygiene: ['clean'], scent: 'neutral' },
  }, { builtIn: true }),
  sanitizeTemplate({
    id: 'preset-dungeon-isekai',
    name: 'Dungeon Isekai Adventure',
    summary: 'A slow-burn dungeon adventure with party exploration, skills, and scale encounters.',
    description: 'You wake in a sprawling dungeon after arriving in another world. Explore floors, uncover skills, and travel with an adventuring party. Keep the focus on discovery and adventure.',
    focus: 1,
    socialClass: 'adventurer',
    scaleMode: 'shrunken_player',
    requiredMode: 'dungeonAdventure',
    themes: { dungeonAdventure: true },
    situations: { safeSquishing: 'neutral', vore: 'avoid', bodyClimbing: 'neutral', tinySubservience: 'avoid' },
    footwear: 'no_preference',
    situationNotes: 'Adventure and dungeon exploration come first. Tinies are never harmed.',
  }, { builtIn: true })
];

async function writeJsonAtomic(file, obj) {
  const tmp = file + '.tmp.' + process.pid + '.' + crypto.randomBytes(3).toString('hex');
  await fsp.writeFile(tmp, JSON.stringify(obj, null, 2) + '\n');
  await fsp.rename(tmp, file);
}

function templateFile(dir, id) {
  if (!/^[a-z0-9_-]{2,60}$/i.test(id)) return null;
  return path.join(dir, id + '.json');
}

async function listTemplates(dir) {
  await fsp.mkdir(dir, { recursive: true });
  const custom = [];
  let names = [];
  try { names = await fsp.readdir(dir); } catch {}
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(await fsp.readFile(path.join(dir, name), 'utf8'));
      const tpl = sanitizeTemplate(raw, { builtIn: false });
      tpl.updatedAt = raw.updatedAt || tpl.updatedAt;
      custom.push(tpl);
    } catch {}
  }
  custom.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return { builtIn: BUILTIN_TEMPLATES, custom };
}

async function getTemplate(dir, id) {
  const bi = BUILTIN_TEMPLATES.find(t => t.id === id);
  if (bi) return bi;
  const file = templateFile(dir, id);
  if (!file) return null;
  try {
    const raw = JSON.parse(await fsp.readFile(file, 'utf8'));
    return sanitizeTemplate(raw, { builtIn: false });
  } catch { return null; }
}

async function saveTemplate(dir, raw) {
  await fsp.mkdir(dir, { recursive: true });
  const incoming = raw && typeof raw === 'object' ? { ...raw } : {};
  // Never overwrite a built-in id; clone to a fresh custom id if someone saves a tweaked built-in.
  if (BUILTIN_TEMPLATES.some(t => t.id === incoming.id)) {
    incoming.id = slugify(incoming.name || 'custom') + '-' + crypto.randomBytes(2).toString('hex');
  }
  const tpl = sanitizeTemplate(incoming, { builtIn: false });
  const file = templateFile(dir, tpl.id);
  if (!file) throw new Error('invalid template id');
  await writeJsonAtomic(file, tpl);
  return tpl;
}

async function deleteTemplate(dir, id) {
  if (BUILTIN_TEMPLATES.some(t => t.id === id)) throw new Error('cannot delete built-in template');
  const file = templateFile(dir, id);
  if (!file) throw new Error('bad template id');
  await fsp.unlink(file);
  return true;
}

const FOCUS_LABELS = {
  1: 'Strongly plot-focused (adventure, worldbuilding, and events drive scenes; minimal romance)',
  2: 'Plot-leaning (story and exploration lead, with light warmth or companionship)',
  3: 'Balanced plot and romance (meaningful story arcs alongside genuine romantic chemistry)',
  4: 'Romance-leaning (character closeness, chemistry, and personal moments lead)',
  5: 'Strongly romance-focused (intimate character bonds and affection are the main focus)',
};

const POP_LABELS = {
  all_female: 'All-female giant/NPC world (every towering figure encountered is an adult woman)',
  only_females_giant: 'Only females are gigantic (men are normal-sized or small)',
  only_attractive_females_giant: 'Only attractive adult women happen to be gigantic',
  mixed: 'Mixed population',
  custom: 'Custom population rule',
};

const PREVALENCE_LABELS = {
  entire_population: 'entire population',
  majority: 'majority',
  minority: 'minority',
  rare: 'rare',
  none: 'non-existent (do not include)',
};

const STYLE_LABELS = {
  anime: 'anime visual novel style',
  semi_realistic: 'semi-realistic illustrated style',
  painterly_fantasy: 'painterly high-fantasy illustration',
  realistic: 'photorealistic cinematic photography',
  cel_shaded: 'crisp cel-shaded anime style',
  custom: 'custom style',
};

function compileWorldPrompt(cfg) {
  if (!cfg || typeof cfg !== 'object') return '';
  const races = (cfg.races || []).map(r => `- ${r.name}: ${PREVALENCE_LABELS[r.prevalence] || r.prevalence}`).join('\n');
  const sit = cfg.situations || {};
  const sitLines = [
    ['Safe squishing', sit.safeSquishing],
    ['Vore', sit.vore],
    ['Body climbing & exploring', sit.bodyClimbing],
    ['Tiny characters expected to be subservient', sit.tinySubservience],
  ].map(([label, val]) => `- ${label}: ${val === 'want' ? 'WANT (welcome and include naturally when fitting)' : val === 'avoid' ? 'AVOID COMPLETELY (never include or threaten)' : 'NEUTRAL (only if the player steers there)'}`).join('\n');

  const art = cfg.artPrefs || {};
  const sens = cfg.sensory || {};
  const popDesc = POP_LABELS[cfg.populationRule] || cfg.populationRule;
  const castRules = cfg.castRules || {};

  return [
    `World / Template Name: ${cfg.name}`,
    cfg.summary ? `Summary: ${cfg.summary}` : '',
    cfg.description ? `Custom Scenario Description:\n${cfg.description}` : '',
    '',
    'World & Tone Rules:',
    `- Plot vs. Romance Focus (${cfg.focus}/5): ${FOCUS_LABELS[cfg.focus] || FOCUS_LABELS[3]}`,
    `- Social / Economic Class Setting: ${cfg.socialClass}`,
    `- Scale Premise: ${cfg.scaleMode === 'true_giantess' ? 'True Giantess world (player and most people are normal-sized, with true giantesses)' : 'Shrunken Player world (player is shrunken in a normal-sized world)'}`,
    `- Scale Size: ${cfg.scaleSize}`,
    `- Population / Giantess Distribution: ${popDesc}${cfg.populationCustomNote ? ' — ' + cfg.populationCustomNote : ''}`,
    '',
    'Race Prevalence:',
    races,
    '',
    'Cast & Spawning Rules:',
    `- Maximum main characters: ${castRules.maxMainCharacters || 4}`,
    `- Spontaneous new characters: ${castRules.spontaneousCharacters || 'occasional'}`,
    '',
    cfg.themes && (cfg.themes.oversizedBodyParts || cfg.themes.furry || cfg.themes.dungeonAdventure) ? 'Optional Themes Chosen for This World:' : '',
    cfg.themes && cfg.themes.oversizedBodyParts ? '- Include massively oversized body parts on adult characters when it fits the scene.' : '',
    cfg.themes && cfg.themes.furry ? '- Include adult furry / anthropomorphic characters when it fits the scene.' : '',
    cfg.themes && cfg.themes.dungeonAdventure ? '- Focus on a dungeon-style isekai adventure: exploration, skills, levels, party teamwork, and discovery.' : '',
    '',
    'Situations & Boundaries (strictly honor AVOID):',
    sitLines,
    `- Footwear preference: ${cfg.footwear || 'no_preference'}`,
    cfg.situationNotes ? `- Additional world/boundary notes: ${cfg.situationNotes}` : '',
    '',
    'Sensory Preferences:',
    `- Visual / hygiene state preference: ${(sens.hygiene || ['clean']).join(', ')}`,
    `- Scent preference (when relevant in prose): ${sens.scent || 'neutral'}`,
    '',
    'Art & Camera Defaults for "image_prompt":',
    `- Art style: ${STYLE_LABELS[art.artStyle] || art.artStyle}${art.artStyleCustom ? ' (' + art.artStyleCustom + ')' : ''}`,
    `- Pose preference: ${art.posePreference || 'mixed'}`,
    `- Camera POV preference: ${art.povPreference === 'third_person' ? 'third-person view by default' : art.povPreference === 'situational' ? 'situational (first or third person as fits the beat)' : 'true first-person from the player POV by default'}`,
    art.alwaysInclude ? `- Always include in every image prompt: ${art.alwaysInclude}` : '',
  ].filter(Boolean).join('\n');
}

function compileImageDirectives(cfg) {
  if (!cfg || typeof cfg !== 'object') return '';
  const art = cfg.artPrefs || {};
  const sens = cfg.sensory || {};
  const parts = [];
  const styleText = art.artStyle === 'custom' && art.artStyleCustom
    ? art.artStyleCustom
    : (STYLE_LABELS[art.artStyle] || 'anime visual novel style') + (art.artStyleCustom ? ', ' + art.artStyleCustom : '');
  parts.push('Art style: ' + styleText + '.');
  if (art.povPreference === 'first_person') parts.push('Camera: true first-person POV from the smaller character.');
  else if (art.povPreference === 'third_person') parts.push('Camera: third-person framing showing scale clearly.');
  if (art.posePreference && art.posePreference !== 'mixed') parts.push('Pose: ' + art.posePreference + ' pose.');
  if (cfg.footwear && cfg.footwear !== 'no_preference' && cfg.footwear !== 'mixed') parts.push('Footwear preference when feet are visible: ' + cfg.footwear + '.');
  if (Array.isArray(sens.hygiene) && sens.hygiene.length) parts.push('Visual state: ' + sens.hygiene.join(', ') + '.');
  if (art.alwaysInclude) parts.push('Always include: ' + art.alwaysInclude + '.');
  if (cfg.themes && cfg.themes.oversizedBodyParts) parts.push('Include massively oversized body parts on adult characters.');
  if (cfg.themes && cfg.themes.furry) parts.push('Adult furry characters are welcome.');
  if (cfg.themes && cfg.themes.dungeonAdventure) parts.push('Setting: dungeon-style fantasy adventure.');
  if (cfg.situations && cfg.situations.vore === 'avoid') parts.push('Safety: adults only, no harm, no vore/eating.');
  else parts.push('Safety: adults only, consensual fantasy scale.');
  return parts.join(' ');
}

function exportableTemplate(tpl) {
  const cleanTpl = sanitizeTemplate(tpl, { builtIn: false });
  delete cleanTpl.builtIn;
  return cleanTpl;
}

module.exports = {
  SCHEMA_VERSION,
  BUILTIN_TEMPLATES,
  ROLE_LABELS,
  sanitizeTemplate,
  listTemplates,
  getTemplate,
  saveTemplate,
  deleteTemplate,
  compileWorldPrompt,
  compileImageDirectives,
  exportableTemplate,
};
