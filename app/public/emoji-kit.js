/* Scale Play Twemoji renderer + Categorized Emoji Keyboard (VN Mode & Story Mode) */
(function () {
  'use strict';

  const TWEMOJI_BASE = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/';
  const RECENT_KEY = 'scaleplay.recentEmojis';
  const MAX_RECENT = 24;

  // Curated modern iPhone-style emoji palette with search keywords
  const CATEGORIES = [
    {
      id: 'smileys', icon: '😊', label: 'Smileys',
      items: [
        ['😊','smile blush happy warm'],['😄','grin laugh happy'],['😁','beam grin'],['😅','sweat laugh nervous'],
        ['😂','joy tears laugh'],['🤣','rofl laugh'],['🥰','love hearts blush'],['😍','heart eyes love'],
        ['😘','kiss wink love'],['😗','kiss'],['😚','kiss blush'],['😉','wink'],
        ['😌','relieved calm cozy'],['😳','flushed blush shy'],['🥺','pleading puppy eyes cute'],['🥹','holding back tears touched'],
        ['😏','smirk teasing smug'],['🤭','giggle hand over mouth shy'],['🫣','peeking shy'],['🤗','hug warm'],
        ['🤩','star struck excited'],['😋','yum tongue playful'],['😛','tongue playful'],['😜','wink tongue silly'],
        ['😝','squint tongue'],['🤪','zany goofy'],['😇','angel innocent'],['😈','smiling devil mischievous'],
        ['😮','surprised oh'],['😲','astonished shocked'],['😮‍💨','exhale sigh relief'],['🤔','thinking hmm'],
        ['🤨','raised eyebrow skeptic'],['🙃','upside down silly'],['🫠','melting shy overwhelmed'],['😴','sleeping sleepy'],
        ['😪','sleepy'],['🤤','drooling'],['😭','crying sobbing'],['😢','cry tear'],
        ['😤','huff proud pout'],['😠','angry pout'],['😵‍💫','dizzy overwhelmed'],['🤯','mind blown'],
        ['🥳','party celebrate'],['😎','cool sunglasses'],['🤓','nerd glasses'],['🧐','monocle inspect']
      ]
    },
    {
      id: 'hearts', icon: '💜', label: 'Hearts',
      items: [
        ['❤️','red heart love'],['🩷','pink heart cute'],['💜','purple heart'],['🩵','light blue heart'],
        ['💙','blue heart'],['💚','green heart'],['💛','yellow heart'],['🧡','orange heart'],
        ['🤍','white heart'],['🖤','black heart'],['💖','sparkling heart'],['💗','growing heart'],
        ['💓','beating heart'],['💞','revolving hearts'],['💕','two hearts'],['💘','cupid arrow heart'],
        ['💝','ribbon gift heart'],['❤️‍🔥','heart on fire'],['💋','kiss mark lips'],['💌','love letter'],
        ['🫶','heart hands'],['🫂','hug embrace'],['💏','couple kiss'],['💑','couple heart']
      ]
    },
    {
      id: 'gestures', icon: '🫶', label: 'Gestures',
      items: [
        ['👋','wave hello hi'],['🙌','raising hands yay'],['👏','clap applause'],['👍','thumbs up ok'],
        ['👌','ok hand'],['✌️','peace victory'],['🤞','fingers crossed'],['🫰','finger heart snap'],
        ['🙏','please thanks pray'],['🤝','handshake'],['💪','muscle strong'],['👀','eyes looking'],
        ['👁️','eye'],['👄','lips'],['👣','footprints feet'],['🦶','foot bare'],
        ['🫣','peek'],['💁‍♀️','sassy hand'],['🙆‍♀️','ok gesture'],['🙇','bow sorry thanks']
      ]
    },
    {
      id: 'cute', icon: '🎀', label: 'Cute & Cast',
      items: [
        ['🐱','cat face'],['😺','smiling cat'],['😸','grinning cat'],['😻','heart eyes cat'],
        ['😼','smirk cat'],['😽','kissing cat'],['🐾','paw prints cat'],['🐰','bunny rabbit'],
        ['🐇','rabbit bunny'],['🦊','fox girl'],['🐶','puppy dog'],['🐻','bear teddy'],
        ['🦋','butterfly'],['🌸','cherry blossom sakura'],['🌺','hibiscus flower'],['🌹','rose'],
        ['🌷','tulip'],['🌻','sunflower'],['🍀','four leaf clover'],['🎀','pink ribbon bow'],
        ['👑','crown royal princess'],['💎','gem diamond'],['🪄','magic wand'],['🧸','teddy bear plush']
      ]
    },
    {
      id: 'vibes', icon: '✨', label: 'Sparkles & Vibes',
      items: [
        ['✨','sparkles magic shiny'],['💫','dizzy star sparkle'],['🌟','glowing star'],['⭐','star'],
        ['🌙','crescent moon night'],['🌃','night city stars'],['🌆','sunset city'],['🌅','sunrise'],
        ['🔥','fire hot lit'],['💥','boom bang'],['💦','sweat droplets'],['💤','zzz sleep'],
        ['🌈','rainbow'],['☁️','cloud soft'],['❄️','snowflake'],['🫧','bubbles soft'],
        ['🕯️','candle cozy'],['🛋️','couch lounge'],['🛏️','bed cozy'],['🏡','house mansion']
      ]
    },
    {
      id: 'music', icon: '🎵', label: 'Music & Fun',
      items: [
        ['🎵','music note'],['🎶','music notes'],['🎤','microphone idol sing'],['🎧','headphones lounge'],
        ['🎹','piano synth'],['🎸','guitar'],['💿','cd album'],['📻','radio turntable'],
        ['🎬','clapper movie theater'],['🎮','game controller'],['🎳','bowling'],['⛳','golf minigolf'],
        ['🎾','tennis'],['🏊‍♀️','swimming pool'],['🎉','party popper celebrate'],['🎊','confetti'],
        ['🎁','gift present'],['🎈','balloon'],['📸','camera photo'],['🎨','art palette']
      ]
    },
    {
      id: 'treats', icon: '🍓', label: 'Cozy & Treats',
      items: [
        ['☕','coffee cafe'],['🍵','tea matcha'],['🧋','boba bubble tea'],['🥤','soda drink lavender'],
        ['🍷','wine glass'],['🥂','cheers champagne'],['🍰','cake shortcake'],['🧁','cupcake'],
        ['🍪','cookie'],['🍩','donut'],['🍫','chocolate'],['🍬','candy sweet'],
        ['🍓','strawberry'],['🍑','peach'],['🍒','cherries'],['🍇','grapes'],
        ['🍦','ice cream'],['🍨','sundae'],['🥞','pancakes'],['🥐','croissant']
      ]
    }
  ];

  // Convert Unicode emoji to Twemoji SVG filename codepoint string
  function emojiToCodePoint(str) {
    const cps = [];
    let i = 0;
    while (i < str.length) {
      const cp = str.codePointAt(i);
      i += cp > 0xffff ? 2 : 1;
      // Twemoji omits U+FE0F unless U+200D (ZWJ) is present
      if (cp === 0xfe0f && !str.includes('\u200d')) continue;
      cps.push(cp.toString(16));
    }
    return cps.join('-');
  }

  function twemojiUrl(emoji) {
    return TWEMOJI_BASE + emojiToCodePoint(emoji) + '.svg';
  }

  function makeEmojiNode(emoji, extraClass) {
    const img = document.createElement('img');
    img.className = 'sp-emoji' + (extraClass ? ' ' + extraClass : '');
    img.src = twemojiUrl(emoji);
    img.alt = emoji;
    img.draggable = false;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.onerror = function () {
      const span = document.createElement('span');
      span.className = 'sp-emoji-fallback';
      span.textContent = emoji;
      if (img.parentNode) img.parentNode.replaceChild(span, img);
    };
    return img;
  }

  // Regex matching standard Unicode emoji sequences (ZWJ, variation selectors, flags, pictographs)
  let EMOJI_RE = null;
  try {
    EMOJI_RE = new RegExp(
      '(?:\\p{Regional_Indicator}{2}|\\p{Extended_Pictographic}(?:\\uFE0F|\\uFE0E)?(?:\\p{Emoji_Modifier})?(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|\\uFE0E)?(?:\\p{Emoji_Modifier})?)*)',
      'gu'
    );
  } catch {
    EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
  }

  function renderIn(root) {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) {
      const p = n.parentNode;
      if (!p) continue;
      const tag = p.nodeName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'CODE' || tag === 'PRE') continue;
      if (p.classList && p.classList.contains('sp-emoji-fallback')) continue;
      if (n.nodeValue && EMOJI_RE.test(n.nodeValue)) {
        EMOJI_RE.lastIndex = 0;
        nodes.push(n);
      }
    }
    for (const textNode of nodes) {
      const text = textNode.nodeValue;
      EMOJI_RE.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0;
      let m;
      while ((m = EMOJI_RE.exec(text)) !== null) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        frag.appendChild(makeEmojiNode(m[0]));
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      if (textNode.parentNode) textNode.parentNode.replaceChild(frag, textNode);
    }
  }

  function loadRecent() {
    try {
      const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.length <= 16).slice(0, MAX_RECENT) : [];
    } catch { return []; }
  }
  function saveRecent(em) {
    try {
      const list = [em, ...loadRecent().filter((x) => x !== em)].slice(0, MAX_RECENT);
      localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    } catch {}
  }

  function insertAtCursor(inputEl, emoji) {
    if (!inputEl) return;
    const start = inputEl.selectionStart != null ? inputEl.selectionStart : inputEl.value.length;
    const end = inputEl.selectionEnd != null ? inputEl.selectionEnd : inputEl.value.length;
    inputEl.value = inputEl.value.slice(0, start) + emoji + inputEl.value.slice(end);
    inputEl.focus();
    const pos = start + emoji.length;
    try { inputEl.setSelectionRange(pos, pos); } catch {}
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    saveRecent(emoji);
  }

  // Inject minimal self-contained styles once
  function ensureStyles() {
    if (document.getElementById('spEmojiKitStyles')) return;
    const st = document.createElement('style');
    st.id = 'spEmojiKitStyles';
    st.textContent = `
      img.sp-emoji {
        display: inline-block;
        width: 1.18em;
        height: 1.18em;
        vertical-align: -0.2em;
        margin: 0 0.04em;
        pointer-events: none;
        user-select: none;
      }
      .sp-emoji-popover {
        position: fixed;
        z-index: 9999;
        width: min(356px, calc(100vw - 24px));
        max-height: 360px;
        display: flex;
        flex-direction: column;
        background: rgba(20, 21, 32, 0.96);
        color: #f4f3fa;
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 14px;
        box-shadow: 0 18px 44px rgba(0, 0, 0, 0.5);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        overflow: hidden;
        font-family: inherit;
      }
      .sp-emoji-popover.hidden { display: none !important; }
      .sp-emoji-search-wrap {
        padding: 8px 10px 6px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.09);
      }
      .sp-emoji-search {
        width: 100%;
        box-sizing: border-box;
        padding: 7px 10px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.08);
        color: #fff;
        font-size: 13px;
        outline: none;
      }
      .sp-emoji-search:focus { border-color: rgba(232, 168, 255, 0.7); }
      .sp-emoji-tabs {
        display: flex;
        gap: 2px;
        padding: 5px 8px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.09);
        overflow-x: auto;
      }
      .sp-emoji-tab {
        flex: 1 0 auto;
        border: none;
        background: transparent;
        border-radius: 8px;
        padding: 5px 6px;
        cursor: pointer;
        opacity: 0.65;
        transition: background 0.15s, opacity 0.15s, transform 0.1s;
        font-size: 17px;
        line-height: 1;
      }
      .sp-emoji-tab:hover { opacity: 0.95; background: rgba(255, 255, 255, 0.1); }
      .sp-emoji-tab.is-active { opacity: 1; background: rgba(214, 152, 255, 0.22); }
      .sp-emoji-body {
        padding: 8px 10px 10px;
        overflow-y: auto;
        flex: 1;
      }
      .sp-emoji-section-title {
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: rgba(235, 232, 255, 0.6);
        margin: 4px 2px 6px;
      }
      .sp-emoji-grid {
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        gap: 3px;
        margin-bottom: 8px;
      }
      .sp-emoji-btn {
        border: none;
        background: transparent;
        border-radius: 8px;
        padding: 5px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 21px;
        line-height: 1;
        transition: background 0.12s, transform 0.1s;
      }
      .sp-emoji-btn:hover { background: rgba(255, 255, 255, 0.14); transform: scale(1.14); }
      .sp-emoji-empty {
        text-align: center;
        font-size: 13px;
        color: rgba(255, 255, 255, 0.55);
        padding: 18px 8px;
      }
      .vn-emoji-trigger {
        flex: 0 0 auto;
        width: 38px;
        height: 38px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.18);
        background: rgba(255, 255, 255, 0.09);
        color: #fff;
        font-size: 19px;
        line-height: 1;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background 0.15s, transform 0.1s;
      }
      .vn-emoji-trigger:hover { background: rgba(255, 255, 255, 0.18); transform: translateY(-1px); }
    `;
    document.head.appendChild(st);
  }

  let sharedPopover = null;
  let activeTrigger = null;
  let activeInput = null;
  let activeCategory = 'smileys';
  let searchQuery = '';

  function buildPopover() {
    if (sharedPopover) return sharedPopover;
    ensureStyles();
    const pop = document.createElement('div');
    pop.id = 'spEmojiPopover';
    pop.className = 'sp-emoji-popover hidden';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Emoji keyboard');
    pop.innerHTML =
      '<div class="sp-emoji-search-wrap">' +
      '  <input type="search" class="sp-emoji-search" id="spEmojiSearch" placeholder="Search emojis (blush, heart, bunny, music…)" autocomplete="off">' +
      '</div>' +
      '<div class="sp-emoji-tabs" id="spEmojiTabs"></div>' +
      '<div class="sp-emoji-body" id="spEmojiBody"></div>';

    pop.addEventListener('click', (e) => e.stopPropagation());
    pop.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(pop);

    const searchEl = pop.querySelector('#spEmojiSearch');
    searchEl.addEventListener('input', () => {
      searchQuery = searchEl.value.trim().toLowerCase();
      renderPopoverBody();
    });
    searchEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') closePopover();
    });

    document.addEventListener('click', (e) => {
      if (!sharedPopover || sharedPopover.classList.contains('hidden')) return;
      if (sharedPopover.contains(e.target)) return;
      if (activeTrigger && (e.target === activeTrigger || activeTrigger.contains(e.target))) return;
      closePopover();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sharedPopover && !sharedPopover.classList.contains('hidden')) {
        e.stopPropagation();
        closePopover();
      }
    });
    window.addEventListener('resize', () => {
      if (sharedPopover && !sharedPopover.classList.contains('hidden') && activeTrigger) positionPopover(activeTrigger);
    });

    sharedPopover = pop;
    renderTabs();
    renderPopoverBody();
    return pop;
  }

  function renderTabs() {
    if (!sharedPopover) return;
    const tabsEl = sharedPopover.querySelector('#spEmojiTabs');
    tabsEl.innerHTML = '';
    for (const cat of CATEGORIES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-emoji-tab' + (cat.id === activeCategory ? ' is-active' : '');
      b.title = cat.label;
      b.setAttribute('aria-label', cat.label);
      b.appendChild(makeEmojiNode(cat.icon));
      b.addEventListener('click', () => {
        activeCategory = cat.id;
        searchQuery = '';
        const s = sharedPopover.querySelector('#spEmojiSearch');
        if (s) s.value = '';
        renderTabs();
        renderPopoverBody();
      });
      tabsEl.appendChild(b);
    }
  }

  function makeGrid(list) {
    const grid = document.createElement('div');
    grid.className = 'sp-emoji-grid';
    for (const entry of list) {
      const em = Array.isArray(entry) ? entry[0] : entry;
      const tip = Array.isArray(entry) ? entry[1] : '';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-emoji-btn';
      b.title = tip || em;
      b.appendChild(makeEmojiNode(em));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        insertAtCursor(activeInput, em);
        renderPopoverBody();
      });
      grid.appendChild(b);
    }
    return grid;
  }

  function renderPopoverBody() {
    if (!sharedPopover) return;
    const body = sharedPopover.querySelector('#spEmojiBody');
    body.innerHTML = '';

    if (searchQuery) {
      const hits = [];
      const seen = new Set();
      for (const cat of CATEGORIES) {
        for (const item of cat.items) {
          if (item[1].includes(searchQuery) || item[0] === searchQuery) {
            if (!seen.has(item[0])) { seen.add(item[0]); hits.push(item); }
          }
        }
      }
      if (!hits.length) {
        const empty = document.createElement('div');
        empty.className = 'sp-emoji-empty';
        empty.textContent = 'No emojis matching "' + searchQuery + '"';
        body.appendChild(empty);
        return;
      }
      const t = document.createElement('div');
      t.className = 'sp-emoji-section-title';
      t.textContent = 'Search results';
      body.appendChild(t);
      body.appendChild(makeGrid(hits));
      return;
    }

    const recent = loadRecent();
    if (recent.length) {
      const rt = document.createElement('div');
      rt.className = 'sp-emoji-section-title';
      rt.textContent = 'Recently Used';
      body.appendChild(rt);
      body.appendChild(makeGrid(recent.slice(0, 16)));
    }

    const cat = CATEGORIES.find((c) => c.id === activeCategory) || CATEGORIES[0];
    const ct = document.createElement('div');
    ct.className = 'sp-emoji-section-title';
    ct.textContent = cat.label;
    body.appendChild(ct);
    body.appendChild(makeGrid(cat.items));
  }

  function positionPopover(triggerBtn) {
    if (!sharedPopover || !triggerBtn) return;
    const rect = triggerBtn.getBoundingClientRect();
    const popW = Math.min(356, window.innerWidth - 24);
    const popH = Math.min(360, window.innerHeight - 24);
    let left = rect.left;
    if (left + popW > window.innerWidth - 12) left = window.innerWidth - popW - 12;
    if (left < 12) left = 12;
    let top = rect.top - popH - 10;
    if (top < 12) top = Math.min(window.innerHeight - popH - 12, rect.bottom + 10);
    sharedPopover.style.left = Math.round(left) + 'px';
    sharedPopover.style.top = Math.round(top) + 'px';
  }

  function closePopover() {
    if (sharedPopover) sharedPopover.classList.add('hidden');
    activeTrigger = null;
  }

  function attach(triggerBtn, inputEl) {
    if (!triggerBtn || !inputEl) return;
    if (triggerBtn.dataset.spEmojiBound === '1') return;
    triggerBtn.dataset.spEmojiBound = '1';
    ensureStyles();
    // Upgrade the trigger button icon itself to crisp Twemoji
    triggerBtn.innerHTML = '';
    triggerBtn.appendChild(makeEmojiNode('😊'));
    triggerBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pop = buildPopover();
      const wasOpenHere = !pop.classList.contains('hidden') && activeTrigger === triggerBtn;
      if (wasOpenHere) { closePopover(); return; }
      activeTrigger = triggerBtn;
      activeInput = inputEl;
      renderTabs();
      renderPopoverBody();
      pop.classList.remove('hidden');
      positionPopover(triggerBtn);
    });
  }

  window.ScaleEmoji = {
    renderIn,
    attach,
    close: closePopover,
    makeEmojiNode,
    twemojiUrl,
  };
})();
