(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = { session: null, poll: null, view: 'worlds', stickLog: true, logSig: '', selectedScene: null, showAlts: false, stickScenes: true, cardId: null, cardEditing: false, cardDirty: false, prefsDirty: false, generating: new Set() };
  const KEY = 'scaleplay.session';

  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 2400);
  }
  async function api(path, opts) {
    const r = await fetch(path, opts);
    const data = await r.json();
    if (!r.ok || data.ok === false) throw new Error(data.error || 'request failed');
    return data;
  }
  function setNav(view) {
    $('navExplore').classList.toggle('is-active', view === 'worlds' || view === 'scenarios' || view === 'play');
    if ($('navTemplates')) $('navTemplates').classList.toggle('is-active', view === 'templates');
    $('navStories').classList.toggle('is-active', view === 'stories');
    if ($('navSettings')) $('navSettings').classList.toggle('is-active', view === 'settings');
  }
  function showView(view) {
    S.view = view;
    $('worlds').classList.toggle('hidden', view !== 'worlds');
    $('scenarios').classList.toggle('hidden', view !== 'scenarios');
    if ($('templates')) $('templates').classList.toggle('hidden', view !== 'templates');
    $('stories').classList.toggle('hidden', view !== 'stories');
    $('play').classList.toggle('hidden', view !== 'play');
    if ($('settings')) $('settings').classList.toggle('hidden', view !== 'settings');
    setNav(view);
    if (view !== 'play') stopPoll();
    if ($('cardPanel')) $('cardPanel').classList.toggle('hidden', view !== 'play' || !S.session);
  }
  function showWorlds() { showView('worlds'); }
  function showPlay() { showView('play'); }

  function labelFor(role) {
    if (role === 'player') return 'You';
    if (role === 'system') return 'Scale Play';
    return 'Storyteller';
  }
  function imageForMessage(m, index, messages, sceneImage) {
    if (m && m.image) return m.image;
    const role = (m && m.role) || 'scene';
    if (role === 'player') return '';
    const laterStory = messages.slice(index + 1).some(x => x && x.role !== 'player' && x.image);
    if (laterStory) return '';
    const isLastStory = !messages.slice(index + 1).some(x => x && x.role !== 'player');
    if (isLastStory && sceneImage && !messages.some(x => x && x.image)) return sceneImage;
    return '';
  }
  function openLightbox(src) {
    if (!src) return;
    $('lightboxImg').src = src;
    $('lightbox').classList.remove('hidden');
  }
  function closeLightbox() {
    $('lightbox').classList.add('hidden');
    $('lightboxImg').removeAttribute('src');
  }

  function renderSession() {
    const s = S.session;
    if (!s) return;
    $('worldName').textContent = s.worldTitle || s.world;
    $('worldEyebrow').textContent = s.worldTitle || s.world;
    $('statusPill').textContent = s.status === 'processing' ? 'Processing…' : 'Ready';
    const sceneImage = (s.scene && s.scene.image) || '';
    const loading = s.scene && s.scene.imageStatus === 'loading';
    $('sceneLoading').classList.toggle('hidden', !loading);
    const lastMsg = (s.messages || [])[ (s.messages || []).length - 1 ] || {};
    renderEngineToggle(s);
    renderModelSettings(s);
    const geminiMode = s.engine === 'gemini';
    const stuck = s.status === 'processing' || (!geminiMode && (s.status === 'illustrating' || loading || lastMsg.imagePending === true)) || lastMsg.role === 'player' || !!s.geminiError;
    $('resendBtn').classList.toggle('hidden', !stuck);
    $('continueBtn').disabled = s.status === 'processing';
    if (s.status === 'processing') $('statusPill').textContent = 'Processing…';
    else if (s.status === 'illustrating' || loading) $('statusPill').textContent = 'Drawing scene…';
    else $('statusPill').textContent = 'Ready';
    const messages = s.messages || [];
    const log = $('log');
    const sig = JSON.stringify(messages.map(m => [m.role, m.text, m.image, m.imagePending, m.imagePrompt || '', !!m.suggestImage, m.imageError || ''])) + '|' + sceneImage + '|' + (s.geminiError || '') + '|' + (s.imageMode || '') + '|' + [...S.generating].join(',');
    const sameLog = sig === S.logSig;
    const prevTop = log.scrollTop;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    if (!sameLog) log.innerHTML = '';
    messages.forEach((m, i) => {
      const role = m.role || 'scene';
      const turn = document.createElement('div');
      turn.className = 'turn ' + role;
      turn.id = 'story-msg-' + i;
      const label = document.createElement('div');
      label.className = 'label';
      label.textContent = labelFor(role);
      const bubble = document.createElement('div');
      bubble.className = 'msg ' + role;
      bubble.textContent = m.text || '';
      turn.append(label, bubble);
      if (m.text) {
        const speak = document.createElement('button');
        speak.type = 'button';
        speak.className = 'speak';
        speak.textContent = 'Listen';
        speak.addEventListener('click', () => speakText(m.text, role));
        turn.append(speak);
      }
      const pic = imageForMessage(m, i, messages, sceneImage);
      if (!pic && m.imagePending) {
        const wait = document.createElement('p');
        wait.className = 'scene-loading';
        wait.textContent = 'Illustration loading…';
        turn.append(wait);
      }
      if (!pic && m.imagePrompt && role !== 'player' && s.imageMode !== 'off') {
        const gen = document.createElement('button');
        gen.type = 'button';
        const busy = S.generating.has(m.id || ('i' + i));
        gen.className = 'gen-image-btn' + (m.suggestImage ? ' is-suggested' : '');
        gen.textContent = busy ? 'Drawing…' : (m.suggestImage ? 'Generate image ✦' : 'Generate image');
        gen.title = m.suggestImage ? 'The scene shifted here, so a new picture is suggested.' : 'Make a picture for this moment.';
        gen.disabled = busy;
        gen.addEventListener('click', () => generateImage(i, m.id || ('i' + i)));
        turn.append(gen);
        if (m.imageError) {
          const ie = document.createElement('p');
          ie.className = 'gemini-error';
          ie.textContent = m.imageError;
          turn.append(ie);
        }
      }
      if (pic) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'inline-scene';
        btn.setAttribute('aria-label', 'View scene illustration');
        const im = document.createElement('img');
        im.src = pic;
        im.alt = 'Illustration of this moment in the story';
        btn.append(im);
        btn.addEventListener('click', () => openLightbox(pic));
        turn.append(btn);
      }
      if (!sameLog) log.append(turn);
    });
    if (!sameLog && s.geminiError && lastMsg.role === 'player') {
      const err = document.createElement('p');
      err.className = 'gemini-error';
      err.textContent = 'Gemini could not reply: ' + s.geminiError + ' Try Resend.';
      log.append(err);
    }
    if (!sameLog) {
      if (nearBottom || S.stickLog) log.scrollTop = log.scrollHeight;
      else log.scrollTop = prevTop;
      S.stickLog = false;
    }
    S.logSig = sig;
    renderSceneList(messages, sceneImage);
    renderSceneTools(s);
    renderCards();
  }

  function renderSceneList(messages, sceneImage) {
    const list = $('sceneList');
    const items = [];
    messages.forEach((m, i) => {
      const pic = imageForMessage(m, i, messages, sceneImage);
      if (pic) items.push({ index: i, image: pic, caption: m.caption || '' });
    });
    const key = JSON.stringify(items);
    if (list.dataset.key === key) return;
    list.dataset.key = key;
    list.innerHTML = '';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'pov-empty';
      empty.id = 'povEmpty';
      empty.textContent = 'Scene illustrations will appear here.';
      list.append(empty);
      return;
    }
    items.forEach((item, n) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-thumb' + (S.selectedScene === item.index ? ' is-selected' : '');
      btn.setAttribute('aria-label', 'Jump to scene ' + (n + 1));
      const im = document.createElement('img');
      im.src = item.image;
      im.alt = item.caption || ('Scene ' + (n + 1));
      btn.append(im);
      btn.addEventListener('click', () => {
        S.selectedScene = item.index;
        list.querySelectorAll('.scene-thumb').forEach(el => el.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        const label = document.querySelector('label[for="sceneEditText"]');
        if (label) label.textContent = 'Request an edit to scene ' + (n + 1);
        const target = document.getElementById('story-msg-' + item.index);
        if (!target) return;
        S.stickLog = false;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('is-target');
        setTimeout(() => target.classList.remove('is-target'), 1400);
      });
      list.append(btn);
    });
    if (S.stickScenes) {
      list.scrollTop = list.scrollHeight;
      list.querySelectorAll('img').forEach(im => im.addEventListener('load', () => {
        if (S.stickScenes) list.scrollTop = list.scrollHeight;
      }, { once: true }));
    }
  }

  function renderSceneTools(s) {
    const edit = s.sceneEdit || null;
    const status = $('sceneEditStatus');
    if (edit && edit.status === 'failed') status.textContent = 'Edit failed: ' + (edit.error || 'unknown error');
    else if (edit && edit.status === 'requested') status.textContent = 'Edit requested. The new version will show up here.';
    else if (edit && edit.status === 'ready') status.textContent = edit.applied ? 'This edit is in the story.' : 'Edited version is ready. Check the box to use it in the story.';
    else status.textContent = '';
    const preview = $('editPreview');
    if (edit && edit.image) {
      preview.classList.remove('hidden');
      if ($('editPreviewImg').getAttribute('src') !== edit.image) $('editPreviewImg').src = edit.image;
      $('useEditBox').checked = !!edit.applied;
      $('useEditBox').disabled = false;
    } else {
      preview.classList.add('hidden');
      $('editPreviewImg').removeAttribute('src');
      $('useEditBox').checked = false;
    }
    const anim = s.animation || null;
    const animBox = $('animPreview');
    if (anim && anim.image) {
      animBox.classList.remove('hidden');
      if ($('animPreviewImg').getAttribute('src') !== anim.image) $('animPreviewImg').src = anim.image;
    } else {
      animBox.classList.add('hidden');
      $('animPreviewImg').removeAttribute('src');
    }
    $('animateBtn').textContent = anim && anim.status === 'requested' && !anim.image ? 'Animation requested' : 'Animate';
    $('regenBtn').hidden = !(edit && edit.request);
    renderAlts(s);
  }

  function renderAlts(s) {
    const alts = [];
    const seen = new Set();
    const messages = s.messages || [];
    const add = (item) => {
      if (!item || !item.image) return;
      const key = item.messageIndex + '|' + item.image;
      if (seen.has(key)) return;
      const current = messages[item.messageIndex] && messages[item.messageIndex].image;
      if (current === item.image) return;
      seen.add(key);
      alts.push(item);
    };
    (s.sceneAlts || []).forEach(add);
    const edit = s.sceneEdit;
    if (edit && edit.image) add({ messageIndex: edit.targetIndex, image: edit.image, kind: 'edit' });
    if (edit && edit.originalImage) add({ messageIndex: edit.targetIndex, image: edit.originalImage, kind: 'original' });
    if (s.animation && s.animation.image) {
      const latest = [...messages].map((m, i) => m && m.image ? i : -1).filter(i => i >= 0).pop();
      add({ messageIndex: latest == null ? -1 : latest, image: s.animation.image, kind: 'animation' });
    }
    const more = $('showMoreBtn');
    const box = $('altList');
    more.classList.toggle('hidden', !alts.length);
    more.textContent = S.showAlts ? 'Show less' : 'Show more...';
    box.classList.toggle('hidden', !S.showAlts || !alts.length);
    const key = JSON.stringify(alts) + '|' + S.showAlts;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.innerHTML = '';
    alts.forEach(item => {
      const wrap = document.createElement('div');
      wrap.className = 'alt-item';
      const btn = document.createElement('button');
      btn.type = 'button';
      const im = document.createElement('img');
      im.src = item.image;
      im.alt = item.kind || 'Alternate scene';
      btn.append(im);
      btn.addEventListener('click', async () => {
        try {
          const data = await api('/api/scene/use-alt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, messageIndex: item.messageIndex, image: item.image }) });
          S.session = data.session;
          S.logSig = '';
          renderSession();
          toast('Swapped into the story');
        } catch (err) { toast(err.message); }
      });
      const cap = document.createElement('span');
      cap.textContent = item.kind === 'animation' ? 'Animation' : (item.kind === 'original' ? 'Original' : 'Edit');
      wrap.append(btn, cap);
      box.append(wrap);
    });
  }


  function renderEngineToggle(s) {
    const box = $('engineToggle');
    if (!box) return;
    const eng = s.engine === 'gemini' ? 'gemini' : 'crew';
    box.querySelectorAll('[data-engine]').forEach(b => {
      b.classList.toggle('is-active', b.dataset.engine === eng);
      b.disabled = b.dataset.engine === 'gemini' && s.geminiAvailable === false;
    });
    box.title = eng === 'gemini' ? 'Gemini (' + (s.geminiModel || '') + ') answers directly, no crew usage.' : 'Crew: your turns go to the Grok Bot crew.';
  }
  function fillPick(sel, options, value) {
    const key = JSON.stringify(options || []);
    if (sel.dataset.key !== key) {
      sel.innerHTML = '';
      (options || []).forEach(o => {
        const opt = document.createElement('option');
        opt.value = o.id; opt.textContent = o.label || o.id;
        sel.append(opt);
      });
      sel.dataset.key = key;
    }
    if (value && sel.value !== value) sel.value = value;
  }
  function renderModelSettings(s) {
    if (!$('modelSettings')) return;
    fillPick($('textModelPick'), s.textModels, s.textModel);
    fillPick($('imageModelPick'), s.imageModels, s.imageModel);
    const mode = s.imageMode || 'on-demand';
    $('imageModePick').querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('is-active', b.dataset.mode === mode));
    $('modelSummary').textContent = 'Models: ' + String(s.textModel || '').replace(/^gemini-/, '') + ' · images ' + mode;
    $('modelSummary').title = 'Text model ' + (s.textModel || '') + ', images ' + mode + ' with ' + (s.imageModel || '');
  }
  async function saveSettings(patch, note) {
    if (!S.session) return;
    try {
      const data = await api('/api/engine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ sessionId: S.session.id }, patch)) });
      S.session = Object.assign({}, S.session, data.session, { storyMemory: S.session.storyMemory, branches: S.session.branches });
      S.logSig = '';
      renderSession();
      if (note) toast(note);
    } catch (err) { toast(err.message); }
  }

  async function generateImage(index, key) {
    if (!S.session || S.generating.has(key)) return;
    S.generating.add(key);
    S.logSig = '';
    renderSession();
    try {
      const r = await fetch('/api/scene/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, messageIndex: index }) });
      const data = await r.json();
      if (data.session) S.session = data.session;
      if (!r.ok || data.ok === false) toast(data.error || 'Image generation failed');
    } catch (err) { toast('Image generation failed: ' + err.message); }
    finally {
      S.generating.delete(key);
      S.logSig = '';
      renderSession();
    }
  }

  function stopPoll() { if (S.poll) { clearInterval(S.poll); S.poll = null; } }
  function startPoll() {
    stopPoll();
    S.poll = setInterval(async () => {
      if (!S.session || S.view !== 'play') return;
      try {
        const s = await api('/api/session?id=' + encodeURIComponent(S.session.id));
        S.session = s; renderSession();
      } catch {}
    }, 2500);
  }

  async function loadWorlds() {
    const data = await api('/api/worlds');
    $('worldGrid').innerHTML = data.worlds.map((w, i) => (
      '<button class="world-card" data-world="' + w.id + '">' +
        '<span class="world-art ' + w.id + '"' + (w.cardImage ? ' style="background-image:url(\'' + w.cardImage + '\')"' : '') + '></span>' +
        '<span class="world-copy"><span class="num">0' + (i + 1) + '</span><h2></h2><p></p><span class="enter">Enter world</span></span>' +
      '</button>'
    )).join('');
    [...$('worldGrid').children].forEach((btn, i) => {
      btn.querySelector('h2').textContent = data.worlds[i].title;
      btn.querySelector('p').textContent = data.worlds[i].blurb;
    });
  }

  function savedWorlds() {
    try { return JSON.parse(localStorage.getItem('scaleplay.worlds') || '{}'); } catch { return {}; }
  }

  async function renderStories() {
    const saved = savedWorlds();
    const ids = Object.entries(saved);
    const list = $('storyList');
    list.innerHTML = '';
    if (!ids.length) {
      const p = document.createElement('p');
      p.className = 'empty-stories';
      p.textContent = 'No stories yet. Open a world from Explore worlds to start one.';
      list.append(p);
      return;
    }
    for (const [world, id] of ids) {
      try {
        const s = await api('/api/session?id=' + encodeURIComponent(id));
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'story-card';
        btn.dataset.session = s.id;
        if (s.scene && s.scene.image) {
          const im = document.createElement('img');
          im.src = s.scene.image;
          im.alt = '';
          btn.append(im);
        } else {
          const ph = document.createElement('span');
          ph.className = 'story-thumb';
          btn.append(ph);
        }
        const copy = document.createElement('span');
        const h = document.createElement('h2');
        h.textContent = s.scenarioTitle && s.scenario && s.scenario !== 'arrival' ? ((s.worldTitle || world) + ' · ' + s.scenarioTitle) : (s.worldTitle || world);
        const p = document.createElement('p');
        const n = (s.messages || []).filter(m => m.role === 'player').length;
        p.textContent = n ? (n === 1 ? '1 action so far' : n + ' actions so far') : 'Arrival only';
        copy.append(h, p);
        btn.append(copy);
        btn.addEventListener('click', () => openSession(s.id));
        list.append(btn);
      } catch {
        // Drop a saved id that no longer exists.
      }
    }
    if (!list.children.length) {
      const p = document.createElement('p');
      p.className = 'empty-stories';
      p.textContent = 'No stories yet. Open a world from Explore worlds to start one.';
      list.append(p);
    }
  }

  async function openSession(id) {
    S.session = await api('/api/session?id=' + encodeURIComponent(id));
    localStorage.setItem(KEY, S.session.id);
    S.stickLog = true; S.stickScenes = true; S.logSig = '';
    showPlay(); renderSession(); startPoll(); scrollStoryToBottom();
  }

  function storyKey(world, scenario) {
    return !scenario || scenario === 'arrival' ? world : world + ':' + scenario;
  }

  async function showScenarios(worldId) {
    const data = await api('/api/worlds');
    const world = (data.worlds || []).find(w => w.id === worldId);
    if (!world) throw new Error('unknown world');
    S.scenarioWorld = world;
    $('scenarioKicker').textContent = world.title;
    $('scenarioWorld').textContent = 'Choose your scenario';
    const scenarios = world.scenarios || [];
    $('scenarioGrid').innerHTML = scenarios.map(sc => (
      '<button type="button" class="scenario-card" data-scenario="' + sc.id + '"><h2></h2><p></p><span class="enter">Step into the story</span></button>'
    )).join('');
    [...$('scenarioGrid').children].forEach((btn, i) => {
      btn.querySelector('h2').textContent = scenarios[i].title;
      btn.querySelector('p').textContent = scenarios[i].blurb;
    });
    showView('scenarios');
  }

  async function startWorld(world, scenario) {
    scenario = scenario || 'arrival';
    const saved = savedWorlds();
    const key = storyKey(world, scenario);
    if (saved[key]) {
      try {
        await openSession(saved[key]);
        return;
      } catch {}
    }
    const data = await api('/api/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ world, scenario }) });
    S.session = data.session;
    saved[key] = S.session.id;
    localStorage.setItem('scaleplay.worlds', JSON.stringify(saved));
    localStorage.setItem(KEY, S.session.id);
    S.stickLog = true; S.stickScenes = true; S.logSig = '';
    showPlay(); renderSession(); startPoll(); scrollStoryToBottom();
  }

  function scrollStoryToBottom() {
    const go = () => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const list = $('sceneList');
      if (list) list.scrollTop = list.scrollHeight;
      const log = $('log');
      if (log) log.scrollTop = log.scrollHeight;
    };
    go();
    requestAnimationFrame(go);
    setTimeout(go, 250);
    setTimeout(() => { go(); S.stickScenes = false; }, 900);
  }

  async function actionWasSaved(sessionId, text) {
    for (let i = 0; i < 4; i++) {
      try {
        const s = await api('/api/session?id=' + encodeURIComponent(sessionId));
        const msgs = s.messages || [];
        for (let j = msgs.length - 1; j >= 0; j--) {
          if (msgs[j] && msgs[j].role === 'player') return msgs[j].text === text ? s : null;
        }
        return null;
      } catch {
        await new Promise(r => setTimeout(r, 800));
      }
    }
    return null;
  }

  async function sendAction(e) {
    e.preventDefault();
    const text = $('actionText').value.trim();
    if (!text || !S.session) return;
    $('sendBtn').disabled = true;
    try {
      const data = await api('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, text, plotPace: Number(($('plotPace') && $('plotPace').value) || 3), plotDirection: ($('plotDirection') && $('plotDirection').value.trim()) || '' }) });
      S.session = data.session;
      $('actionText').value = '';
      if ($('plotDirection')) $('plotDirection').value = '';
      renderSession();
    } catch (err) {
      const saved = await actionWasSaved(S.session.id, text);
      if (saved) {
        S.session = saved;
        $('actionText').value = '';
        renderSession();
      } else {
        toast(err.message === 'Failed to fetch' ? 'Connection dropped before the message was saved. Try Send again.' : err.message);
      }
    }
    finally { $('sendBtn').disabled = false; }
  }


  function applyBg(name) {
    const normalized = name === 'paper' ? 'light' : name;
    const allowed = ['midnight', 'light', 'rose', 'forest'];
    const bg = allowed.includes(normalized) ? normalized : 'midnight';
    document.body.dataset.bg = bg;
    localStorage.setItem('scaleplay.bg', bg);
    document.querySelectorAll('#bgPicker [data-bg]').forEach(b => b.classList.toggle('is-active', b.dataset.bg === bg));
  }
  function setCustomBgUrl(url) {
    const clearBtn = $('bgImageClear');
    if (url) {
      document.body.style.setProperty('--custom-bg-url', `url("${url}")`);
      document.body.classList.add('has-custom-bg');
      if (clearBtn) clearBtn.classList.remove('hidden');
    } else {
      document.body.style.removeProperty('--custom-bg-url');
      document.body.classList.remove('has-custom-bg');
      if (clearBtn) clearBtn.classList.add('hidden');
    }
  }
  async function loadCustomBg() {
    try {
      const r = await fetch('/api/bg-image', { method: 'HEAD', cache: 'no-store' });
      setCustomBgUrl(r.ok ? ('/api/bg-image?v=' + Date.now()) : '');
    } catch { setCustomBgUrl(''); }
  }
  async function speakText(text, role) {
    const token = (S.speakToken = (S.speakToken || 0) + 1);
    try {
      const data = await api('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, role, sessionId: S.session && S.session.id }) });
      const clips = data.ok && Array.isArray(data.clips) && data.clips.length ? data.clips : (data.ok && data.audioUrl ? [{ audioUrl: data.audioUrl }] : []);
      if (clips.length) {
        const audio = $('ttsAudio');
        for (const clip of clips) {
          if (token !== S.speakToken) return;
          const played = await new Promise((resolve) => {
            audio.onended = () => resolve(true);
            audio.onerror = () => resolve(false);
            audio.src = clip.audioUrl;
            audio.play().then(() => {}, () => resolve(false));
          });
          if (!played) break;
          if (played && clip === clips[clips.length - 1]) return;
        }
        if (token === S.speakToken) return;
        return;
      }
    } catch {}
    if (token !== S.speakToken) return;
    if (window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(text);
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } else toast('Speech is unavailable');
  }
  function closeBranches() { $('branchPanel').classList.add('hidden'); }
  async function openBranches() {
    if (!S.session) return;
    const panel = $('branchPanel');
    const branches = S.session.branches || [];
    const active = S.session.branchId || 'main';
    const list = $('branchList');
    list.innerHTML = '';
    branches.forEach(b => {
      const row = document.createElement('div');
      row.className = 'branch-row' + (b.id === active ? ' is-active' : '');
      const strong = document.createElement('strong');
      strong.textContent = b.name || b.id;
      row.append(strong);
      if (b.id !== active) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Open';
        btn.addEventListener('click', async () => {
          try {
            const data = await api('/api/branch/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, branchId: b.id }) });
            S.session = data.session;
            S.session.branches = data.branches;
            renderSession();
            closeBranches();
          } catch (err) { toast(err.message); }
        });
        row.append(btn);
      }
      list.append(row);
    });
    const moments = $('momentList');
    moments.innerHTML = '';
    (S.session.messages || []).forEach((m, i) => {
      if (i === (S.session.messages.length - 1)) return;
      const row = document.createElement('div');
      row.className = 'moment-row';
      const span = document.createElement('span');
      const snippet = (m.text || '').replace(/\s+/g, ' ').slice(0, 72);
      span.textContent = (m.role === 'player' ? 'You: ' : '') + (snippet || 'Earlier moment');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Branch from here';
      btn.addEventListener('click', async () => {
        try {
          const data = await api('/api/branch/fork', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, messageIndex: i }) });
          S.session = data.session;
          S.session.branches = data.branches;
          renderSession();
          closeBranches();
          toast('New branch started');
        } catch (err) { toast(err.message); }
      });
      row.append(span, btn);
      moments.append(row);
    });
    panel.classList.remove('hidden');
  }

  $('worldGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-world]');
    if (btn) showScenarios(btn.dataset.world).catch(err => toast(err.message));
  });
  $('scenarioGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-scenario]');
    if (!btn || !S.scenarioWorld) return;
    startWorld(S.scenarioWorld.id, btn.dataset.scenario).catch(err => toast(err.message));
  });
  $('scenarioBack').addEventListener('click', showWorlds);
  $('composer').addEventListener('submit', sendAction);
  $('prompts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-prompt]');
    if (!b) return;
    $('actionText').value = b.dataset.prompt;
    $('actionText').focus();
  });
  $('navExplore').addEventListener('click', showWorlds);
  $('homeBtn').addEventListener('click', showWorlds);
  $('navStories').addEventListener('click', () => {
    showView('stories');
    renderStories().catch(err => toast(err.message));
  });
  $('lightboxClose').addEventListener('click', closeLightbox);
  $('lightbox').addEventListener('click', (e) => { if (e.target === $('lightbox')) closeLightbox(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });
  $('bgPicker').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bg]');
    if (b) applyBg(b.dataset.bg);
  });
  $('branchBtn').addEventListener('click', () => openBranches().catch(err => toast(err.message)));
  $('branchClose').addEventListener('click', closeBranches);
  $('branchPanel').addEventListener('click', (e) => { if (e.target === $('branchPanel')) closeBranches(); });
  applyBg(localStorage.getItem('scaleplay.bg') || 'midnight');
  loadCustomBg();
  if ($('bgImageInput')) {
    $('bgImageInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) { toast('Please pick an image 8 MB or smaller.'); e.target.value = ''; return; }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const data = await api('/api/bg-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl: reader.result }) });
          if (data.ok && data.url) { setCustomBgUrl(data.url); toast('Custom background saved.'); }
        } catch (err) { toast(err.message); }
        e.target.value = '';
      };
      reader.readAsDataURL(file);
    });
  }
  if ($('bgImageClear')) {
    $('bgImageClear').addEventListener('click', async () => {
      try {
        await api('/api/bg-image', { method: 'DELETE' });
        setCustomBgUrl('');
        toast('Custom background cleared.');
      } catch (err) { toast(err.message); }
    });
  }
  const PACE_LABELS = { 1: 'Linger', 2: 'Gentle', 3: 'Steady', 4: 'Advance', 5: 'Big beat' };
  if ($('plotPace')) {
    const savedPace = Number(localStorage.getItem('scaleplay.plotPace') || 3);
    $('plotPace').value = String(Math.max(1, Math.min(5, savedPace)));
    if ($('plotPaceLabel')) $('plotPaceLabel').textContent = PACE_LABELS[$('plotPace').value] || 'Steady';
    $('plotPace').addEventListener('input', () => {
      const v = $('plotPace').value;
      localStorage.setItem('scaleplay.plotPace', v);
      if ($('plotPaceLabel')) $('plotPaceLabel').textContent = PACE_LABELS[v] || 'Steady';
    });
  }
  function syncPovBtn() {
    const btn = $('imagePovToggle');
    if (!btn) return;
    const pov = (S.session && S.session.imagePov === '3rd') ? '3rd' : '1st';
    btn.textContent = pov === '3rd' ? '3rd POV' : '1st POV';
    btn.classList.toggle('is-third', pov === '3rd');
  }
  if ($('imagePovToggle')) {
    $('imagePovToggle').addEventListener('click', async () => {
      if (!S.session) return;
      const next = S.session.imagePov === '3rd' ? '1st' : '3rd';
      try {
        const d = await api('/api/engine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, imagePov: next }) });
        if (d.session) S.session = d.session;
        syncPovBtn();
        toast('Image perspective set to ' + (next === '3rd' ? '3rd-person' : '1st-person POV') + '.');
      } catch (err) { toast(err.message); }
    });
  }
  loadWorlds().catch(err => toast(err.message));

  $('sceneEditForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('sceneEditText').value.trim();
    if (!text || !S.session) return;
    $('sceneEditBtn').disabled = true;
    try {
      const data = await api('/api/scene/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, text, messageIndex: S.selectedScene }) });
      S.session = data.session;
      $('sceneEditText').value = '';
      renderSession();
      toast(S.session && S.session.engine === 'gemini' ? 'Edit ready' : 'Edit request sent');
    } catch (err) { toast(err.message); }
    finally { $('sceneEditBtn').disabled = false; }
  });
  $('animateBtn').addEventListener('click', async () => {
    if (!S.session) return;
    $('animateBtn').disabled = true;
    try {
      const data = await api('/api/scene/animate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id }) });
      S.session = data.session;
      renderSession();
      toast('Animation request sent');
    } catch (err) { toast(err.message); }
    finally { $('animateBtn').disabled = false; }
  });
  $('useEditBox').addEventListener('change', async () => {
    if (!S.session) return;
    const use = $('useEditBox').checked;
    try {
      const data = await api('/api/scene/use-edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, use }) });
      S.session = data.session;
      S.logSig = '';
      renderSession();
    } catch (err) {
      $('useEditBox').checked = !use;
      toast(err.message);
    }
  });

  $('resendBtn').addEventListener('click', async () => {
    if (!S.session) return;
    $('resendBtn').disabled = true;
    try {
      const data = await api('/api/resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id }) });
      S.session = data.session;
      renderSession();
      if (!data.resent) toast('Nothing is waiting right now');
      else if (data.kind === 'illustration') toast(S.session && S.session.engine === 'gemini' ? 'Images are on demand in Gemini mode. Use Generate image.' : 'Asked the group to attach the missing picture');
      else toast(S.session && S.session.engine === 'gemini' ? 'Asked Gemini to reply again' : 'Asked the group to pick up your message again');
    } catch (err) { toast(err.message); }
    finally { $('resendBtn').disabled = false; }
  });

  $('continueBtn').addEventListener('click', async () => {
    if (!S.session) return;
    if (S.session.status === 'processing') { toast('The story is still waiting on a reply'); return; }
    $('continueBtn').disabled = true;
    try {
      const data = await api('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, text: '(Continue the story. I am not taking a particular action or saying anything.)' }) });
      S.session = data.session;
      renderSession();
    } catch (err) { toast(err.message); }
    finally { $('continueBtn').disabled = !!(S.session && S.session.status === 'processing'); }
  });

  $('engineToggle').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-engine]');
    if (!b || !S.session || b.dataset.engine === S.session.engine) return;
    try {
      const data = await api('/api/engine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, engine: b.dataset.engine }) });
      S.session = Object.assign({}, S.session, data.session, { storyMemory: S.session.storyMemory, branches: S.session.branches });
      renderSession();
      toast(b.dataset.engine === 'gemini' ? 'Gemini will answer your turns now' : 'The crew will answer your turns now');
    } catch (err) { toast(err.message); }
  });

  $('textModelPick').addEventListener('change', () => saveSettings({ textModel: $('textModelPick').value }, 'Text model: ' + $('textModelPick').value));
  $('imageModelPick').addEventListener('change', () => saveSettings({ imageModel: $('imageModelPick').value }, 'Image model: ' + $('imageModelPick').value));
  $('imageModePick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b || !S.session || b.dataset.mode === (S.session.imageMode || 'on-demand')) return;
    const notes = { off: 'Images off', 'on-demand': 'Images on demand', auto: 'Images auto when the scene shifts' };
    saveSettings({ imageMode: b.dataset.mode }, notes[b.dataset.mode]);
  });

  $('pokeBtn').addEventListener('click', async () => {
    if (!S.session) return;
    $('pokeBtn').disabled = true;
    try {
      const data = await api('/api/poke', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id }) });
      S.session = data.session;
      renderSession();
      toast(data.summary || 'Poke sent');
    } catch (err) { toast(err.message); }
    finally { $('pokeBtn').disabled = false; }
  });

  $('showMoreBtn').addEventListener('click', () => {
    S.showAlts = !S.showAlts;
    if (S.session) renderSceneTools(S.session);
  });
  $('regenBtn').addEventListener('click', async () => {
    if (!S.session) return;
    $('regenBtn').disabled = true;
    try {
      const data = await api('/api/scene/regenerate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id }) });
      S.session = data.session;
      renderSession();
      toast('Asked for another try at that edit');
    } catch (err) { toast(err.message); }
    finally { $('regenBtn').disabled = false; }
  });

  function memoryOf(s) {
    if (s && s.storyMemory) { S.memory = s.storyMemory; return s.storyMemory; }
    return S.memory || { cards: [], prefs: { replyLength: 3, worldDetail: 3, imageStyle: 4 } };
  }
  function prefWord(kind, n) {
    const maps = {
      replyLength: ['Short', 'A bit short', 'Medium', 'A bit long', 'Long'],
      worldDetail: ['Light', 'A bit light', 'Medium', 'Detailed', 'Deep'],
      imageStyle: ['Realistic', 'More realistic', 'In between', 'More anime', 'Anime'],
    };
    return (maps[kind] || [])[n - 1] || String(n);
  }
  function selectedCard() {
    const cards = memoryOf(S.session).cards || [];
    return cards.find(c => c.id === S.cardId) || cards[0] || null;
  }
  function fillEditor(card) {
    if (!card) return;
    $('cardName').value = card.name || '';
    $('cardRole').value = card.role || '';
    $('cardPersonality').value = card.personality || '';
    $('cardAppearance').value = card.appearance || '';
    $('cardNotes').value = card.notes || '';
  }
  S.voices = null;
  S.voicesLoading = null;
  S.previewAudio = null;
  S.previewBtn = null;
  function loadVoices() {
    if (S.voices) return Promise.resolve(S.voices);
    if (!S.voicesLoading) {
      S.voicesLoading = api('/api/voices').then(d => { S.voices = d.voices || []; renderCardsSoon(); return S.voices; }).catch(() => { S.voicesLoading = null; return []; });
    }
    return S.voicesLoading;
  }
  function renderCardsSoon() {
    if (!S.session) return;
    const list = $('cardList');
    if (list && list.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
    S.cardListSig = '';
    renderCards();
  }
  function voiceKeyForCard(card) {
    const base = String(card.name || card.id || '').trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
    return (String(card.id || '').toLowerCase() === 'player' || /you, the tiny|protagonist/i.test(String(card.role || ''))) ? 'player' : base;
  }
  function stopPreview() {
    if (S.previewAudio) { try { S.previewAudio.pause(); } catch {} S.previewAudio = null; }
    if (S.previewBtn) { S.previewBtn.textContent = '▶ Preview'; S.previewBtn = null; }
  }
  function playPreview(voice, btn) {
    if (!voice || !voice.previewUrl) { toast('No sample available for this voice'); return; }
    if (S.previewBtn === btn && S.previewAudio && !S.previewAudio.paused) { stopPreview(); return; }
    stopPreview();
    const a = new Audio(voice.previewUrl);
    S.previewAudio = a;
    S.previewBtn = btn;
    btn.textContent = '■ Stop';
    a.onended = () => { if (S.previewAudio === a) stopPreview(); };
    a.onerror = () => { if (S.previewAudio === a) { stopPreview(); toast('Could not play that sample'); } };
    a.play().catch(() => { if (S.previewAudio === a) stopPreview(); });
  }
  function voiceRow(key, label, narrator) {
    const row = document.createElement('div');
    row.className = 'voice-row' + (narrator ? ' narrator-row' : '');
    const lab = document.createElement('span');
    lab.className = 'voice-label';
    lab.textContent = narrator ? 'Narrator voice' : 'Voice';
    const sel = document.createElement('select');
    sel.className = 'voice-pick';
    sel.setAttribute('aria-label', label + ' voice');
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'voice-preview';
    prev.textContent = '▶ Preview';
    const note = document.createElement('span');
    note.className = 'voice-note';
    const cast = (S.session && S.session.voiceCast) || {};
    const locked = cast[key] || null;
    const voices = S.voices || [];
    if (!voices.length) {
      const o = document.createElement('option');
      o.textContent = locked ? locked.name : 'Loading voices…';
      sel.append(o);
      sel.disabled = true;
      loadVoices();
    } else {
      const def = document.createElement('option');
      def.value = '';
      def.textContent = locked ? locked.name : 'Default (not locked yet)';
      if (!locked || !voices.some(v => v.id === locked.id)) sel.append(def);
      voices.forEach(v => {
        const o = document.createElement('option');
        o.value = v.id;
        const hint = [v.gender, v.accent].filter(Boolean).join(', ');
        o.textContent = v.name + (hint ? ' (' + hint + ')' : '');
        sel.append(o);
      });
      sel.value = locked && voices.some(v => v.id === locked.id) ? locked.id : '';
    }
    const current = () => voices.find(v => v.id === sel.value) || null;
    const syncPreview = () => { const v = current(); prev.disabled = !v || !v.previewUrl; };
    syncPreview();
    sel.addEventListener('change', async () => {
      const v = current();
      syncPreview();
      if (!v) return;
      playPreview(v, prev);
      note.textContent = 'Saving…';
      try {
        const data = await api('/api/voice-cast', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: S.session.id, speaker: key, voiceId: v.id, voiceName: v.name }) });
        S.session.voiceCast = data.voiceCast;
        note.textContent = 'Saved ✓';
        setTimeout(() => { note.textContent = ''; }, 2000);
      } catch (err) { note.textContent = ''; toast(err.message); }
    });
    prev.addEventListener('click', () => playPreview(current(), prev));
    row.append(lab, sel, prev, note);
    return row;
  }

  function renderCards() {
    const panel = $('cardPanel');
    const playing = S.view === 'play' && S.session;
    panel.classList.toggle('hidden', !playing);
    if (!playing) return;
    const mem = memoryOf(S.session);
    const cards = mem.cards || [];
    if (!S.cardId || !cards.some(c => c.id === S.cardId)) S.cardId = cards[0] ? cards[0].id : null;
    const list = $('cardList');
    const listSig = JSON.stringify([cards, S.session.voiceCast || {}, (S.voices || []).length, S.cardId]);
    const busyHere = list.contains(document.activeElement) && document.activeElement.tagName === 'SELECT';
    if (!S.cardDirty && !busyHere && S.cardListSig !== listSig) {
      S.cardListSig = listSig;
      list.innerHTML = '';
      cards.forEach(card => {
        const wrap = document.createElement('div');
        wrap.className = 'char-card-wrap';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'char-card' + (card.id === S.cardId ? ' is-selected' : '');
        const name = document.createElement('strong');
        name.textContent = card.name || 'Unnamed';
        const role = document.createElement('span');
        role.textContent = card.role || '';
        const body = document.createElement('p');
        body.textContent = card.personality || 'No personality notes yet.';
        btn.append(name, role, body);
        btn.addEventListener('click', () => {
          S.cardId = card.id;
          if (S.cardEditing) fillEditor(card);
          renderCards();
        });
        wrap.append(btn, voiceRow(voiceKeyForCard(card), card.name || 'Character'));
        list.append(wrap);
      });
      list.append(voiceRow('storyteller', 'Narrator', true));
    }
    const pick = $('cardPick');
    if (!S.cardEditing) {
      pick.innerHTML = '';
      cards.forEach(card => {
        const opt = document.createElement('option');
        opt.value = card.id;
        opt.textContent = card.name || card.id;
        pick.append(opt);
      });
      if (S.cardId) pick.value = S.cardId;
    }
    $('cardEditor').classList.toggle('hidden', !S.cardEditing);
    if (!S.prefsDirty) {
      const prefs = mem.prefs || {};
      ['replyLength', 'worldDetail', 'imageStyle'].forEach(k => {
        const n = Number(prefs[k]) || (k === 'imageStyle' ? 4 : 3);
        $(k).value = String(n);
        $(k + 'Val').textContent = prefWord(k, n);
      });
    }
  }
  async function saveMemory(payload) {
    if (!S.session) return;
    const data = await api('/api/cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ sessionId: S.session.id }, payload)) });
    S.session.storyMemory = data.storyMemory;
    return data.storyMemory;
  }

  $('editCardBtn').addEventListener('click', () => {
    const card = selectedCard();
    if (!card) return;
    S.cardEditing = true;
    S.cardDirty = true;
    fillEditor(card);
    $('cardPick').value = card.id;
    renderCards();
  });
  $('cardCancel').addEventListener('click', () => {
    S.cardEditing = false;
    S.cardDirty = false;
    renderCards();
  });
  $('cardPick').addEventListener('change', () => {
    S.cardId = $('cardPick').value;
    fillEditor(selectedCard());
  });
  $('cardEditor').addEventListener('submit', async (e) => {
    e.preventDefault();
    const cards = (memoryOf(S.session).cards || []).map(c => Object.assign({}, c));
    const card = cards.find(c => c.id === S.cardId);
    if (!card) return;
    card.name = $('cardName').value;
    card.role = $('cardRole').value;
    card.personality = $('cardPersonality').value;
    card.appearance = $('cardAppearance').value;
    card.notes = $('cardNotes').value;
    try {
      await saveMemory({ cards });
      S.cardEditing = false;
      S.cardDirty = false;
      $('cardStatus').textContent = 'Card saved.';
      renderCards();
    } catch (err) { toast(err.message); }
  });
  ['replyLength', 'worldDetail', 'imageStyle'].forEach(k => {
    $(k).addEventListener('input', () => {
      S.prefsDirty = true;
      $(k + 'Val').textContent = prefWord(k, Number($(k).value));
    });
    $(k).addEventListener('change', async () => {
      const prefs = {
        replyLength: Number($('replyLength').value),
        worldDetail: Number($('worldDetail').value),
        imageStyle: Number($('imageStyle').value),
      };
      try {
        await saveMemory({ prefs });
        S.prefsDirty = false;
        $('cardStatus').textContent = 'Preferences saved.';
      } catch (err) { toast(err.message); }
    });
  });

  window.ScalePlay = {
    api,
    toast,
    showView,
    openStartedSession(session) {
      if (!session || !session.id) return;
      S.session = session;
      const saved = savedWorlds();
      const key = 'custom:' + (session.scenario || session.id);
      saved[key] = session.id;
      localStorage.setItem('scaleplay.worlds', JSON.stringify(saved));
      localStorage.setItem(KEY, session.id);
      S.stickLog = true; S.stickScenes = true; S.logSig = '';
      showPlay(); renderSession(); startPoll(); scrollStoryToBottom();
    },
  };
})();
