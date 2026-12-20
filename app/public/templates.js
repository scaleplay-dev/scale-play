(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const SP = window.ScalePlay;
  if (!SP || !$('navTemplates')) return;

  const PREVALENCE_OPTS = [
    ['entire_population', 'Entire population'],
    ['majority', 'Majority'],
    ['minority', 'Minority'],
    ['rare', 'Rare'],
    ['none', 'Non-existent'],
  ];

  const ROLE_OPTS = [
    ['protagonist', 'Protagonist (MC)'],
    ['romantic_interest', 'Romantic Interest'],
    ['close_friend', 'Close Friend'],
    ['party_member', 'Party Member'],
    ['rival', 'Rival'],
    ['mentor', 'Mentor'],
    ['npc', 'NPC'],
  ];

  const FOCUS_WORDS = {
    1: '1 — Strongly plot-focused',
    2: '2 — Plot-leaning',
    3: '3 — Balanced',
    4: '4 — Romance-leaning',
    5: '5 — Strongly romance-focused',
  };

  const T = { builtIn: [], custom: [], editing: null, races: [], cast: [] };

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function blankTemplate() {
    const found = T.builtIn.find(t => t.id === 'preset-blank');
    if (found) {
      const c = clone(found);
      c.id = '';
      c.builtIn = false;
      c.name = 'My Custom World';
      return c;
    }
    return {
      id: '',
      name: 'My Custom World',
      summary: '',
      description: '',
      focus: 3,
      socialClass: 'any',
      temperature: 0.9,
      scaleMode: 'shrunken_player',
      scaleSize: '2 cm tiny (1:90 scale)',
      populationRule: 'all_female',
      populationCustomNote: '',
      races: [
        { id: 'humans', name: 'Humans', prevalence: 'majority' },
        { id: 'catgirls', name: 'Catgirls', prevalence: 'minority' },
        { id: 'elves', name: 'Elves', prevalence: 'minority' },
        { id: 'dwarves', name: 'Dwarves', prevalence: 'rare' },
      ],
      castRules: { maxMainCharacters: 4, spontaneousCharacters: 'occasional' },
      cast: [{ id: 'mc', name: 'Player', roleTemplate: 'protagonist', role: 'Protagonist (MC)', personality: '', appearance: '', notes: '' }],
      situations: { safeSquishing: 'neutral', vore: 'avoid', bodyClimbing: 'want', tinySubservience: 'neutral' },
      footwear: 'barefoot',
      situationNotes: '',
      artPrefs: { alwaysInclude: '', artStyle: 'anime', artStyleCustom: '', posePreference: 'mixed', povPreference: 'first_person' },
      sensory: { hygiene: ['clean'], scent: 'pleasant' },
    };
  }

  async function loadTemplates() {
    const data = await SP.api('/api/templates');
    T.builtIn = data.builtIn || [];
    T.custom = data.custom || [];
    renderLibrary();
  }

  function templateCard(tpl, isBuiltIn) {
    const card = document.createElement('div');
    card.className = 'tpl-item';
    const badge = document.createElement('span');
    badge.className = 'tpl-badge';
    badge.textContent = (tpl.scaleMode === 'true_giantess' ? 'True Giantess' : 'Shrunken Player') + ' · ' + (tpl.socialClass || 'any');
    const h3 = document.createElement('h3');
    h3.textContent = tpl.name || 'Untitled';
    const p = document.createElement('p');
    p.textContent = tpl.summary || tpl.description || 'Custom world template.';
    const meta = document.createElement('div');
    meta.className = 'tpl-meta';
    meta.textContent = 'Cast: ' + (tpl.cast ? tpl.cast.length : 0) + ' · Temp: ' + Number(tpl.temperature || 0.9).toFixed(2) + ' · Style: ' + ((tpl.artPrefs && tpl.artPrefs.artStyle) || 'anime');

    const actions = document.createElement('div');
    actions.className = 'tpl-item-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'tpl-btn small primary';
    playBtn.textContent = 'Play';
    playBtn.addEventListener('click', () => startFromTemplate(tpl));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'tpl-btn small';
    editBtn.textContent = isBuiltIn ? 'Customize' : 'Edit';
    editBtn.addEventListener('click', () => openBuilder(tpl, isBuiltIn));

    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'tpl-btn small';
    expBtn.textContent = 'Export';
    expBtn.addEventListener('click', () => downloadTemplateJson(tpl));

    actions.append(playBtn, editBtn, expBtn);

    if (!isBuiltIn) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tpl-btn small danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        try {
          await SP.api('/api/templates/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: tpl.id }) });
          SP.toast('Template deleted.');
          await loadTemplates();
        } catch (e) { SP.toast(e.message); }
      });
      actions.append(delBtn);
    }

    card.append(badge, h3, p, meta, actions);
    return card;
  }

  function renderLibrary() {
    const bg = $('tplBuiltinGrid');
    const cg = $('tplCustomGrid');
    bg.innerHTML = '';
    cg.innerHTML = '';
    T.builtIn.forEach(t => bg.append(templateCard(t, true)));
    if (!T.custom.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-stories';
      empty.textContent = 'No saved custom templates yet. Click "+ New Custom World" or customize a starter preset.';
      cg.append(empty);
    } else {
      T.custom.forEach(t => cg.append(templateCard(t, false)));
    }
  }

  function renderRaces() {
    const list = $('fRaceList');
    list.innerHTML = '';
    T.races.forEach((race, idx) => {
      const row = document.createElement('div');
      row.className = 'tpl-race-row';
      const name = document.createElement('span');
      name.className = 'tpl-race-name';
      name.textContent = race.name;
      const sel = document.createElement('select');
      PREVALENCE_OPTS.forEach(([val, label]) => {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label;
        if (race.prevalence === val) opt.selected = true;
        sel.append(opt);
      });
      sel.addEventListener('change', () => { T.races[idx].prevalence = sel.value; });
      const rem = document.createElement('button');
      rem.type = 'button';
      rem.className = 'tpl-btn tiny';
      rem.textContent = '×';
      rem.title = 'Remove race';
      rem.addEventListener('click', () => { T.races.splice(idx, 1); renderRaces(); });
      row.append(name, sel, rem);
      list.append(row);
    });
  }

  function renderCast() {
    const list = $('fCastList');
    list.innerHTML = '';
    if (!T.cast.length) {
      const p = document.createElement('p');
      p.className = 'empty-stories';
      p.textContent = 'No default cast cards yet. Click "+ Add Character Card" to define your starting cast.';
      list.append(p);
      return;
    }
    T.cast.forEach((c, idx) => {
      const box = document.createElement('div');
      box.className = 'tpl-cast-card';

      const head = document.createElement('div');
      head.className = 'tpl-cast-head';
      const title = document.createElement('strong');
      title.textContent = c.name || ('Character ' + (idx + 1));
      const rem = document.createElement('button');
      rem.type = 'button';
      rem.className = 'tpl-btn tiny danger';
      rem.textContent = 'Remove';
      rem.addEventListener('click', () => { T.cast.splice(idx, 1); renderCast(); });
      head.append(title, rem);

      const grid = document.createElement('div');
      grid.className = 'tpl-row-2';

      const nameLab = document.createElement('label');
      nameLab.textContent = 'Name';
      const nameIn = document.createElement('input');
      nameIn.maxLength = 80;
      nameIn.value = c.name || '';
      nameIn.addEventListener('input', () => { c.name = nameIn.value; title.textContent = c.name || ('Character ' + (idx + 1)); });
      nameLab.append(nameIn);

      const roleLab = document.createElement('label');
      roleLab.textContent = 'Role Template';
      const roleSel = document.createElement('select');
      ROLE_OPTS.forEach(([val, label]) => {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label;
        if (c.roleTemplate === val) opt.selected = true;
        roleSel.append(opt);
      });
      roleSel.addEventListener('change', () => {
        c.roleTemplate = roleSel.value;
        const found = ROLE_OPTS.find(x => x[0] === roleSel.value);
        if (found && !c.role) c.role = found[1];
      });
      roleLab.append(roleSel);
      grid.append(nameLab, roleLab);

      const roleCustomLab = document.createElement('label');
      roleCustomLab.textContent = 'Role Title (optional)';
      const roleCustomIn = document.createElement('input');
      roleCustomIn.maxLength = 120;
      roleCustomIn.value = c.role || '';
      roleCustomIn.placeholder = 'e.g., Shy cat-eared adventurer, Crown Princess';
      roleCustomIn.addEventListener('input', () => { c.role = roleCustomIn.value; });
      roleCustomLab.append(roleCustomIn);

      const persLab = document.createElement('label');
      persLab.textContent = 'Personality';
      const persIn = document.createElement('textarea');
      persIn.rows = 2;
      persIn.maxLength = 4000;
      persIn.value = c.personality || '';
      persIn.addEventListener('input', () => { c.personality = persIn.value; });
      persLab.append(persIn);

      const appLab = document.createElement('label');
      appLab.textContent = 'Appearance';
      const appIn = document.createElement('textarea');
      appIn.rows = 2;
      appIn.maxLength = 4000;
      appIn.value = c.appearance || '';
      appIn.addEventListener('input', () => { c.appearance = appIn.value; });
      appLab.append(appIn);

      const notesLab = document.createElement('label');
      notesLab.textContent = 'Notes';
      const notesIn = document.createElement('textarea');
      notesIn.rows = 2;
      notesIn.maxLength = 4000;
      notesIn.value = c.notes || '';
      notesIn.addEventListener('input', () => { c.notes = notesIn.value; });
      notesLab.append(notesIn);

      box.append(head, grid, roleCustomLab, persLab, appLab, notesLab);
      list.append(box);
    });
  }

  function fillBuilder(tpl) {
    T.editing = clone(tpl);
    T.races = clone(tpl.races || []);
    T.cast = clone(tpl.cast || []);
    $('tplBuilderHeading').textContent = tpl.id ? ('Editing: ' + tpl.name) : 'New Custom World';
    $('fName').value = tpl.name || '';
    $('fSummary').value = tpl.summary || '';
    $('fDescription').value = tpl.description || '';
    $('fFocus').value = String(tpl.focus || 3);
    $('fFocusVal').textContent = FOCUS_WORDS[tpl.focus || 3] || '3 — Balanced';
    $('fTemp').value = String(tpl.temperature || 0.9);
    $('fTempVal').textContent = Number(tpl.temperature || 0.9).toFixed(2);
    $('fSocialClass').value = tpl.socialClass || 'mixed';
    $('fScaleMode').value = tpl.scaleMode || 'shrunken_player';
    $('fScaleSize').value = tpl.scaleSize || '2 cm tiny (1:90 scale)';
    $('fPopRule').value = tpl.populationRule || 'all_female';
    $('fPopNote').value = tpl.populationCustomNote || '';
    $('fMaxCast').value = String((tpl.castRules && tpl.castRules.maxMainCharacters) || 4);
    $('fSpawnRate').value = (tpl.castRules && tpl.castRules.spontaneousCharacters) || 'occasional';
    const sit = tpl.situations || {};
    $('fSitSquish').value = sit.safeSquishing || 'neutral';
    $('fSitVore').value = sit.vore || 'avoid';
    $('fSitClimb').value = sit.bodyClimbing || 'want';
    $('fSitSubservient').value = sit.tinySubservience || 'neutral';
    $('fFootwear').value = tpl.footwear || 'barefoot';
    $('fSitNotes').value = tpl.situationNotes || '';
    const art = tpl.artPrefs || {};
    $('fArtAlways').value = art.alwaysInclude || '';
    $('fArtStyle').value = art.artStyle || 'anime';
    $('fArtStyleCustom').value = art.artStyleCustom || '';
    $('fPosePref').value = art.posePreference || 'mixed';
    $('fPovPref').value = art.povPreference || 'first_person';
    const hyg = (tpl.sensory && Array.isArray(tpl.sensory.hygiene)) ? tpl.sensory.hygiene : ['clean'];
    $('fHygClean').checked = hyg.includes('clean');
    $('fHygSweaty').checked = hyg.includes('sweaty');
    $('fHygDirty').checked = hyg.includes('dirty');
    $('fScent').value = (tpl.sensory && tpl.sensory.scent) || 'pleasant';
    const themes = tpl.themes || {};
    if ($('fThemeOversized')) $('fThemeOversized').checked = Boolean(themes.oversizedBodyParts);
    if ($('fThemeFurry')) $('fThemeFurry').checked = Boolean(themes.furry);
    if ($('fThemeDungeon')) $('fThemeDungeon').checked = Boolean(themes.dungeonAdventure);
    $('tplStatus').textContent = '';
    renderRaces();
    renderCast();
  }

  function collectBuilder() {
    const hygiene = [];
    if ($('fHygClean').checked) hygiene.push('clean');
    if ($('fHygSweaty').checked) hygiene.push('sweaty');
    if ($('fHygDirty').checked) hygiene.push('dirty');
    return {
      schemaVersion: 1,
      app: 'scale-play-template',
      id: (T.editing && T.editing.id) || '',
      name: $('fName').value.trim() || 'Custom World',
      summary: $('fSummary').value.trim(),
      description: $('fDescription').value.trim(),
      focus: Number($('fFocus').value) || 3,
      socialClass: $('fSocialClass').value,
      temperature: Number($('fTemp').value) || 0.9,
      scaleMode: $('fScaleMode').value,
      scaleSize: $('fScaleSize').value.trim() || '2 cm tiny (1:90 scale)',
      populationRule: $('fPopRule').value,
      populationCustomNote: $('fPopNote').value.trim(),
      races: clone(T.races),
      castRules: {
        maxMainCharacters: Number($('fMaxCast').value) || 4,
        spontaneousCharacters: $('fSpawnRate').value,
      },
      cast: clone(T.cast),
      situations: {
        safeSquishing: $('fSitSquish').value,
        vore: $('fSitVore').value,
        bodyClimbing: $('fSitClimb').value,
        tinySubservience: $('fSitSubservient').value,
      },
      footwear: $('fFootwear').value,
      situationNotes: $('fSitNotes').value.trim(),
      artPrefs: {
        alwaysInclude: $('fArtAlways').value.trim(),
        artStyle: $('fArtStyle').value,
        artStyleCustom: $('fArtStyleCustom').value.trim(),
        posePreference: $('fPosePref').value,
        povPreference: $('fPovPref').value,
      },
      themes: {
        oversizedBodyParts: Boolean($('fThemeOversized') && $('fThemeOversized').checked),
        furry: Boolean($('fThemeFurry') && $('fThemeFurry').checked),
        dungeonAdventure: Boolean($('fThemeDungeon') && $('fThemeDungeon').checked),
      },
      sensory: {
        hygiene: hygiene.length ? hygiene : ['clean'],
        scent: $('fScent').value,
      },
    };
  }

  function openBuilder(tpl, asClone) {
    const copy = clone(tpl);
    if (asClone) {
      copy.id = '';
      copy.builtIn = false;
      copy.name = (copy.name || 'Custom World') + ' (Custom)';
    }
    fillBuilder(copy);
    document.querySelector('.tpl-library').classList.add('hidden');
    $('tplBuilder').classList.remove('hidden');
    window.scrollTo(0, 0);
  }

  function closeBuilder() {
    $('tplBuilder').classList.add('hidden');
    document.querySelector('.tpl-library').classList.remove('hidden');
  }

  function downloadTemplateJson(tpl) {
    const out = clone(tpl);
    delete out.builtIn;
    const slug = (out.name || 'template').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'template';
    const blob = new Blob([JSON.stringify(out, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = slug + '.scaleplay-template.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    SP.toast('Exported clean JSON template.');
  }

  async function startFromTemplate(tpl) {
    try {
      const data = await SP.api('/api/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ worldConfig: tpl }),
      });
      SP.openStartedSession(data.session);
      SP.toast('Started "' + (tpl.name || 'Custom World') + '"!');
    } catch (e) { SP.toast(e.message); }
  }

  $('navTemplates').addEventListener('click', () => {
    SP.showView('templates');
    closeBuilder();
    loadTemplates().catch(e => SP.toast(e.message));
  });

  $('tplNewBtn').addEventListener('click', () => openBuilder(blankTemplate(), false));
  $('tplCloseBuilder').addEventListener('click', closeBuilder);

  $('fFocus').addEventListener('input', () => {
    const n = Number($('fFocus').value) || 3;
    $('fFocusVal').textContent = FOCUS_WORDS[n] || String(n);
  });
  $('fTemp').addEventListener('input', () => {
    $('fTempVal').textContent = Number($('fTemp').value).toFixed(2);
  });

  $('fAddRaceBtn').addEventListener('click', () => {
    const name = $('fNewRaceName').value.trim();
    if (!name) return;
    T.races.push({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, prevalence: 'minority' });
    $('fNewRaceName').value = '';
    renderRaces();
  });

  $('fAddCastBtn').addEventListener('click', () => {
    T.cast.push({
      id: 'char-' + (T.cast.length + 1),
      name: 'New Character',
      roleTemplate: 'npc',
      role: 'NPC',
      personality: '',
      appearance: '',
      notes: '',
    });
    renderCast();
  });

  $('tplForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = collectBuilder();
    try {
      const data = await SP.api('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ template: payload }),
      });
      T.editing = data.template;
      $('tplBuilderHeading').textContent = 'Editing: ' + data.template.name;
      $('tplStatus').textContent = 'Template saved.';
      SP.toast('Template saved!');
      await loadTemplates();
    } catch (err) { SP.toast(err.message); }
  });

  $('tplExportBtn').addEventListener('click', () => downloadTemplateJson(collectBuilder()));
  $('tplStartBtn').addEventListener('click', () => startFromTemplate(collectBuilder()));

  $('tplImportBtn').addEventListener('click', () => $('tplImportFile').click());
  $('tplImportFile').addEventListener('change', async () => {
    const file = $('tplImportFile').files && $('tplImportFile').files[0];
    $('tplImportFile').value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const data = await SP.api('/api/templates/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ template: parsed }),
      });
      SP.toast('Imported "' + data.template.name + '"!');
      await loadTemplates();
    } catch (e) { SP.toast('Import failed: ' + e.message); }
  });
})();
