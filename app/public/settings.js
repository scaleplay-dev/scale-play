(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let current = null;
  let catalog = { categories: [], modes: [] };

  async function api(path, body) {
    const opts = body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    };
    const r = await fetch(path, opts);
    const data = await r.json();
    if (!r.ok || data.ok === false) throw new Error(data.error || 'request failed');
    return data;
  }

  function toggleRow(kind, item, checked) {
    const label = document.createElement('label');
    label.className = 'settings-row';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.dataset.kind = kind;
    input.dataset.id = item.id;
    const text = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = item.label;
    text.append(strong);
    if (item.description) {
      const small = document.createElement('small');
      small.textContent = item.description;
      text.append(small);
    }
    label.append(input, text);
    return label;
  }

  function renderForm() {
    const cats = $('settingsCategories');
    const modes = $('settingsModes');
    cats.innerHTML = '';
    modes.innerHTML = '';
    for (const c of catalog.categories) cats.append(toggleRow('categories', c, current.categories[c.id] !== false));
    for (const m of catalog.modes) modes.append(toggleRow('modes', m, current.modes[m.id] === true));
    $('settingsNegative').value = current.customNegativePrompt || '';
    if ($('settingsAvoidWords')) $('settingsAvoidWords').value = current.avoidWords || '';
    const menu = $('settingsMenuOptions');
    menu.innerHTML = '';
    let section = '';
    for (const opt of catalog.menuOptions || []) {
      if (opt.section !== section) {
        section = opt.section;
        const heading = document.createElement('div');
        heading.className = 'settings-menu-section';
        heading.textContent = section;
        menu.append(heading);
      }
      const row = document.createElement('div');
      row.className = 'settings-menu-row';
      const name = document.createElement('span');
      name.textContent = opt.label;
      const sel = document.createElement('select');
      sel.dataset.menuOption = opt.id;
      sel.setAttribute('aria-label', opt.label + ' menu visibility');
      for (const [value, label] of [['default', 'Default'], ['show', 'Always show'], ['hide', 'Always hide']]) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = label;
        sel.append(o);
      }
      sel.value = (current.menuOverrides && current.menuOverrides[opt.id]) || 'default';
      row.append(name, sel);
      menu.append(row);
    }
  }

  function targetFor(opt) {
    const control = $(opt.control);
    if (!control) return null;
    if (opt.check) return control.closest('label');
    if (opt.group) return control.closest('.tpl-check-group');
    if (opt.block) return control.closest('.tpl-subblock') || control;
    return control.closest('label') || control;
  }

  function applyToMenus() {
    if (!current) return;
    document.querySelectorAll('[data-content-option]').forEach((el) => {
      const id = el.dataset.contentOption;
      el.classList.toggle('hidden', current.categories[id] === false);
    });
    let anyTheme = false;
    document.querySelectorAll('[data-theme-option]').forEach((el) => {
      const on = current.modes[el.dataset.themeOption] === true;
      el.classList.toggle('hidden', !on);
      if (on) anyTheme = true;
      if (!on) {
        const input = el.querySelector('input');
        if (input) input.checked = false;
      }
    });

    // Manual menu overrides win over the category and mode defaults.
    const overrides = current.menuOverrides || {};
    for (const opt of catalog.menuOptions || []) {
      const target = targetFor(opt);
      if (!target) continue;
      const choice = overrides[opt.id];
      if (choice === 'show') target.classList.remove('hidden');
      else if (choice === 'hide') target.classList.add('hidden');
      if (opt.check && target.classList.contains('hidden')) {
        const input = target.querySelector('input');
        if (input) input.checked = false;
      }
      if (opt.check && !target.classList.contains('hidden')) anyTheme = true;
    }
    if ($('fThemeCard')) $('fThemeCard').classList.toggle('hidden', !anyTheme);

    // Furry race row appears only while furry mode is on.
    const raceList = $('fRaceList');
    if (raceList) {
      raceList.querySelectorAll('.tpl-race-row').forEach((row) => {
        const name = row.querySelector('.tpl-race-name');
        if (name && name.textContent.trim().toLowerCase() === 'furry characters') {
          row.classList.toggle('hidden', !current.modes.furry);
        }
      });
    }
  }

  async function load() {
    const data = await api('/api/content-settings');
    current = data.settings;
    catalog = data.catalog;
    window.ScalePlayContentSettings = current;
    renderForm();
    applyToMenus();
  }

  function collect() {
    const next = {
      categories: { ...current.categories },
      modes: { ...current.modes },
      customNegativePrompt: $('settingsNegative').value,
      avoidWords: $('settingsAvoidWords') ? $('settingsAvoidWords').value : (current.avoidWords || ''),
    };
    document.querySelectorAll('#contentSettingsForm input[type="checkbox"]').forEach((input) => {
      next[input.dataset.kind][input.dataset.id] = input.checked;
    });
    next.menuOverrides = {};
    document.querySelectorAll('#settingsMenuOptions select[data-menu-option]').forEach((sel) => {
      if (sel.value === 'show' || sel.value === 'hide') next.menuOverrides[sel.dataset.menuOption] = sel.value;
    });
    return next;
  }

  function showSettings() {
    for (const id of ['worlds', 'scenarios', 'templates', 'stories', 'play']) {
      if ($(id)) $(id).classList.add('hidden');
    }
    $('settings').classList.remove('hidden');
    for (const id of ['navExplore', 'navTemplates', 'navStories']) {
      if ($(id)) $(id).classList.remove('is-active');
    }
    $('navSettings').classList.add('is-active');
    if ($('cardPanel')) $('cardPanel').classList.add('hidden');
    load().catch((e) => { $('settingsStatus').textContent = e.message; });
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('navSettings').addEventListener('click', showSettings);
    for (const id of ['navExplore', 'navTemplates', 'navStories', 'homeBtn']) {
      if ($(id)) $(id).addEventListener('click', () => {
        $('settings').classList.add('hidden');
        $('navSettings').classList.remove('is-active');
      });
    }
    $('contentSettingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('settingsStatus').textContent = 'Saving…';
      try {
        const data = await api('/api/content-settings', { settings: collect() });
        current = data.settings;
        window.ScalePlayContentSettings = current;
        applyToMenus();
        // Refresh template library so mode-specific starter templates appear or disappear.
        if (typeof window.location !== 'undefined') {
          const ev = new CustomEvent('scaleplay-content-settings', { detail: current });
          window.dispatchEvent(ev);
        }
        $('settingsStatus').textContent = 'Saved. Template menus and new story turns now follow these settings.';
      } catch (err) {
        $('settingsStatus').textContent = err.message;
      }
    });

    // Builder re-renders races and reopens forms; reapply visibility afterward.
    const observer = new MutationObserver(() => applyToMenus());
    if ($('fRaceList')) observer.observe($('fRaceList'), { childList: true });
    if ($('tplBuilder')) {
      $('tplBuilder').addEventListener('click', () => setTimeout(applyToMenus, 0));
    }
    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('#tplBuiltinGrid, #tplCustomGrid, #tplNewBtn')) {
        setTimeout(applyToMenus, 0);
      }
    });

    const PERM_LABELS = { text: 'Story text', image: 'Image generation', tts: 'Voice / TTS' };
    const PROV_LABELS = { gemini: 'Gemini', elevenlabs: 'ElevenLabs', openrouter: 'OpenRouter', openai: 'OpenAI / Local', other: 'Other' };
    function renderApiKeys(payload) {
      const box = $('apiKeyList');
      if (!box) return;
      box.innerHTML = '';
      const env = (payload && payload.envActive) || {};
      const keys = (payload && payload.keys) || [];
      if (env.gemini || env.elevenlabs) {
        const envRow = document.createElement('div');
        envRow.className = 'api-key-env-note';
        const parts = [];
        if (env.gemini) parts.push('Gemini');
        if (env.elevenlabs) parts.push('ElevenLabs');
        envRow.textContent = 'Environment keys active on this machine: ' + parts.join(', ') + ' (saved keys below take priority for their checked permissions).';
        box.appendChild(envRow);
      }
      if (!keys.length) {
        const empty = document.createElement('p');
        empty.className = 'scene-note';
        empty.textContent = 'No local keys saved in data/api-keys.json yet.';
        box.appendChild(empty);
        return;
      }
      keys.forEach((k) => {
        const row = document.createElement('div');
        row.className = 'api-key-row';
        const info = document.createElement('div');
        info.className = 'api-key-info';
        const title = document.createElement('div');
        title.className = 'api-key-title';
        const prov = document.createElement('strong');
        prov.textContent = PROV_LABELS[k.provider] || k.provider;
        title.appendChild(prov);
        if (k.label) {
          const lbl = document.createElement('span');
          lbl.className = 'api-key-label';
          lbl.textContent = ' · ' + k.label;
          title.appendChild(lbl);
        }
        const mask = document.createElement('code');
        mask.className = 'api-key-mask';
        mask.textContent = k.masked || '••••••••';
        title.appendChild(document.createTextNode(' '));
        title.appendChild(mask);
        info.appendChild(title);
        const perms = document.createElement('div');
        perms.className = 'api-key-perm-pills';
        (k.permissions || []).forEach((p) => {
          const pill = document.createElement('span');
          pill.className = 'api-key-pill';
          pill.textContent = PERM_LABELS[p] || p;
          perms.appendChild(pill);
        });
        info.appendChild(perms);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'tpl-btn danger';
        del.textContent = 'Remove';
        del.addEventListener('click', async () => {
          try {
            const r = await fetch('/api/keys', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: k.id }) });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || d.ok === false) throw new Error(d.error || 'Could not remove key');
            renderApiKeys(d);
            if ($('apiKeyStatus')) $('apiKeyStatus').textContent = 'Removed key from local file.';
          } catch (err) {
            if ($('apiKeyStatus')) $('apiKeyStatus').textContent = err.message;
          }
        });
        row.appendChild(info);
        row.appendChild(del);
        box.appendChild(row);
      });
    }
    async function loadApiKeys() {
      try {
        const r = await fetch('/api/keys', { cache: 'no-store' });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.ok) renderApiKeys(d);
      } catch {}
    }
    if ($('apiKeyForm')) {
      $('apiKeyForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const status = $('apiKeyStatus');
        const secretEl = $('apiKeySecret');
        const perms = Array.from(document.querySelectorAll('#apiKeyForm input[name="keyPerm"]:checked')).map(c => c.value);
        if (!perms.length) { if (status) status.textContent = 'Check at least one permission box.'; return; }
        const secret = secretEl ? secretEl.value.trim() : '';
        if (!secret) { if (status) status.textContent = 'Paste an API key first.'; return; }
        try {
          if (status) status.textContent = 'Saving to local file…';
          const d = await api('/api/keys', {
            provider: $('apiKeyProvider').value,
            label: $('apiKeyLabel').value.trim(),
            secret,
            permissions: perms,
          });
          if (secretEl) secretEl.value = '';
          if ($('apiKeyLabel')) $('apiKeyLabel').value = '';
          renderApiKeys(d);
          if (status) status.textContent = 'Saved locally to data/api-keys.json.';
        } catch (err) {
          if (status) status.textContent = err.message;
        }
      });
    }
    load().catch(() => {});
    loadApiKeys();
  });
})();
