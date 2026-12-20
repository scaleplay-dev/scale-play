(() => {
  'use strict';
  const nativeFetch = window.fetch.bind(window);
  let lastActivity = Date.now();
  let current = null;
  let loginShown = false;

  ['click', 'keydown', 'pointerdown', 'input', 'touchstart'].forEach((ev) => {
    document.addEventListener(ev, () => { lastActivity = Date.now(); }, true);
  });

  // Mark requests made soon after user input as activity, so background polling doesn't reset the timeout.
  window.fetch = async (input, init) => {
    const opts = Object.assign({}, init || {});
    const headers = new Headers(opts.headers || (input && input.headers) || {});
    if (Date.now() - lastActivity < 5000) headers.set('X-ScalePlay-Activity', '1');
    opts.headers = headers;
    const res = await nativeFetch(input, opts);
    if (res.status === 401) {
      res.clone().json().then((data) => {
        if (data && data.loginRequired) showLogin(data.expired ? data.error : '');
      }).catch(() => {});
    }
    return res;
  };

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'class') node.className = v;
      else node.setAttribute(k, v);
    });
    if (text !== undefined) node.textContent = text;
    return node;
  }

  async function api(path, body) {
    const res = await nativeFetch(path, body === undefined ? { cache: 'no-store' } : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-ScalePlay-Activity': '1' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || data.ok === false) throw new Error(data.error || 'Request failed');
    return data;
  }

  function ensureOverlay() {
    let overlay = document.getElementById('profileLogin');
    if (overlay) return overlay;
    overlay = el('div', { id: 'profileLogin', class: 'profile-overlay hidden', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sign in' });
    const card = el('div', { class: 'profile-card' });
    card.append(el('h2', {}, 'Sign in to Scale Play'));
    const notice = el('p', { id: 'profileNotice', class: 'scene-note' });
    card.append(notice);

    const loginForm = el('form', { id: 'profileLoginForm' });
    const userLabel = el('label', {}, 'Username');
    userLabel.append(el('select', { id: 'profileLoginUser' }));
    const passLabel = el('label', { id: 'profileLoginPassLabel' }, 'Password');
    passLabel.append(el('input', { id: 'profileLoginPass', type: 'password', autocomplete: 'current-password' }));
    loginForm.append(userLabel, passLabel, el('button', { type: 'submit', class: 'tpl-btn primary' }, 'Sign in'));
    card.append(loginForm);

    const create = el('details', { id: 'profileCreateBox' });
    create.append(el('summary', {}, 'Create a profile'));
    const createForm = el('form', { id: 'profileCreateForm' });
    const n = el('label', {}, 'Username');
    n.append(el('input', { id: 'profileNewUser', maxlength: '40', autocomplete: 'username', required: '' }));
    const pw = el('label', {}, 'Password (optional)');
    pw.append(el('input', { id: 'profileNewPass', type: 'password', autocomplete: 'new-password' }));
    const to = el('label', {}, 'Sign out after inactivity (minutes, 0 = never)');
    to.append(el('input', { id: 'profileNewTimeout', type: 'number', min: '0', max: '1440', value: '0' }));
    createForm.append(n, pw, to, el('p', { class: 'scene-note' }, 'The first profile keeps the stories and templates already on this computer. Each additional profile gets its own worlds, stories, templates, and settings.'), el('button', { type: 'submit', class: 'tpl-btn' }, 'Create profile'));
    create.append(createForm);
    card.append(create);
    card.append(el('p', { id: 'profileMsg', class: 'scene-note' }));
    overlay.append(card);
    document.body.append(overlay);

    document.getElementById('profileLoginUser').addEventListener('change', syncPasswordField);
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/profiles/login', {
          username: document.getElementById('profileLoginUser').value,
          password: document.getElementById('profileLoginPass').value,
        });
        window.location.reload();
      } catch (err) { document.getElementById('profileMsg').textContent = err.message; }
    });
    createForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/profiles/create', {
          username: document.getElementById('profileNewUser').value,
          password: document.getElementById('profileNewPass').value,
          timeoutMinutes: document.getElementById('profileNewTimeout').value,
        });
        window.location.reload();
      } catch (err) { document.getElementById('profileMsg').textContent = err.message; }
    });
    return overlay;
  }

  let knownProfiles = [];
  function syncPasswordField() {
    const name = document.getElementById('profileLoginUser').value;
    const p = knownProfiles.find(x => x.username === name);
    document.getElementById('profileLoginPassLabel').classList.toggle('hidden', Boolean(p) && !p.hasPassword);
  }

  async function showLogin(message) {
    if (loginShown) return;
    loginShown = true;
    const overlay = ensureOverlay();
    let data = { profiles: [] };
    try { data = await api('/api/profiles'); } catch {}
    knownProfiles = data.profiles || [];
    const sel = document.getElementById('profileLoginUser');
    sel.innerHTML = '';
    knownProfiles.forEach((p) => sel.append(el('option', { value: p.username }, p.username + (p.hasPassword ? ' 🔒' : ''))));
    document.getElementById('profileLoginForm').classList.toggle('hidden', knownProfiles.length === 0);
    document.getElementById('profileNotice').textContent = message || (knownProfiles.length ? 'Choose your profile to see your worlds.' : 'Create a profile to keep your worlds separate.');
    if (!knownProfiles.length) document.getElementById('profileCreateBox').open = true;
    syncPasswordField();
    overlay.classList.remove('hidden');
  }

  function updateSidebar() {
    const box = document.getElementById('profileBox');
    if (!box) return;
    box.innerHTML = '';
    const status = el('span', { id: 'autosaveStatus', class: 'autosave-status' }, '✓ Autosave on');
    box.append(status);
    if (current) {
      box.append(el('span', { class: 'profile-name' }, '👤 ' + current.username));
      const out = el('button', { type: 'button', class: 'nav-item' }, 'Sign out');
      out.addEventListener('click', async () => {
        try { await api('/api/profiles/logout', {}); } catch {}
        window.location.reload();
      });
      box.append(out);
      const settings = el('details', { class: 'profile-settings' });
      settings.append(el('summary', {}, 'Profile settings'));
      const form = el('form');
      const timeout = el('label', {}, 'Sign out after inactivity (minutes, 0 = never)');
      timeout.append(el('input', { id: 'profileTimeoutEdit', type: 'number', min: '0', max: '1440', value: String(current.timeoutMinutes || 0) }));
      const currentPw = el('label', { class: current.hasPassword ? '' : 'hidden' }, 'Current password');
      currentPw.append(el('input', { id: 'profileCurrentPass', type: 'password', autocomplete: 'current-password' }));
      const newPw = el('label', {}, current.hasPassword ? 'New password (blank removes it)' : 'Add a password (optional)');
      newPw.append(el('input', { id: 'profileNewPassEdit', type: 'password', autocomplete: 'new-password', placeholder: 'Leave unchanged if empty and unchecked' }));
      const changePw = el('label', { class: 'tpl-check' });
      changePw.append(el('input', { id: 'profileChangePass', type: 'checkbox' }), document.createTextNode(' Change password'));
      const msg = el('span', { id: 'profileSettingsMsg', class: 'scene-note' });
      form.append(timeout, currentPw, newPw, changePw, el('button', { type: 'submit', class: 'tpl-btn small' }, 'Save'), msg);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          timeoutMinutes: document.getElementById('profileTimeoutEdit').value,
          currentPassword: document.getElementById('profileCurrentPass').value,
        };
        if (document.getElementById('profileChangePass').checked) payload.password = document.getElementById('profileNewPassEdit').value;
        try {
          const data = await api('/api/profiles/update', payload);
          current = data.profile;
          msg.textContent = 'Saved.';
          updateSidebar();
        } catch (err) { msg.textContent = err.message; }
      });
      settings.append(form);
      box.append(settings);
    } else {
      const add = el('button', { type: 'button', class: 'nav-item' }, 'Profiles');
      add.addEventListener('click', () => { loginShown = false; showLogin(''); });
      box.append(add);
    }
  }

  function markSaved() {
    const s = document.getElementById('autosaveStatus');
    if (!s) return;
    const t = new Date();
    s.textContent = '✓ Saved ' + t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  // Show when story data was last written. Successful writes to story endpoints update the indicator.
  const watched = /\/api\/(action|start|session|branch|cards|scene|resend|engine|templates|content-settings)/;
  const baseFetch = window.fetch;
  window.fetch = async (input, init) => {
    const res = await baseFetch(input, init);
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (res.ok && method !== 'GET' && watched.test(url)) markSaved();
    return res;
  };

  document.addEventListener('DOMContentLoaded', async () => {
    const nav = document.querySelector('.sidebar .nav');
    if (nav && !document.getElementById('profileBox')) {
      const box = el('div', { id: 'profileBox', class: 'profile-box' });
      nav.after(box);
    }
    try {
      const data = await api('/api/profiles');
      current = data.current;
      if (data.enabled && !data.current) showLogin(data.expired ? 'Signed out after inactivity. Sign in again to continue.' : '');
    } catch {}
    updateSidebar();

    // Check inactivity periodically so an idle page returns to sign-in.
    setInterval(async () => {
      if (!current || !current.timeoutMinutes || loginShown) return;
      try {
        const data = await api('/api/profiles');
        if (data.enabled && !data.current) showLogin('Signed out after inactivity. Sign in again to continue.');
      } catch {}
    }, 30000);
  });
})();
