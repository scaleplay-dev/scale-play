(function () {
  const SECTIONS = [
    {
      id: 'play',
      title: 'Story Screen & Controls',
      subtitle: 'Toggles, sliders, and entry boxes while playing a story',
      items: [
        {
          title: 'Plot Pace Slider (1–5)',
          summary: 'Controls how much the story advances on your next turn — from lingering in the moment to jumping to the next big beat.',
          details: '1 (Linger) keeps the camera tightly in the current sensory beat with minimal plot movement. 2 (Gentle) is slow-burn conversational pacing. 3 (Steady) moves the scene forward naturally. 4 (Advance) introduces the next event or transition. 5 (Big beat) jumps cleanly into the next major scene, arrival, or turning point. Your slider position is remembered across turns.'
        },
        {
          title: 'OOC Plot Direction Box & [Square Brackets]',
          summary: 'Give private out-of-character plot or pacing directions without breaking immersion.',
          details: 'Type an optional one-turn direction in the bar above Send (it auto-clears after you send), OR wrap any note inside [square brackets] directly inside your message (for example: "I wave up at her. [Have the twin maids knock on the door with morning tea]"). Both are stripped from in-scene speech and passed as private [DIRECTOR NOTE] instructions so characters never treat them as spoken words.'
        },
        {
          title: '1st POV / 3rd POV Toggle',
          summary: 'Switches generated images between first-person tiny POV and third-person framing.',
          details: '1st POV frames the picture through the tiny\'s own eyes looking out at the giantess and room (your body stays off-camera unless in a reflection). 3rd POV pulls the camera back so both the giantess and the tiny appear clearly in frame to show scale contrast. Works for both Gemini images and Crew (VN Artist) requests.'
        },
        {
          title: 'Engine Toggle (Gemini vs Crew) & Models Menu',
          summary: 'Pick who writes the story text and how/when scene illustrations are generated.',
          details: 'Gemini writes story replies directly in seconds; Crew routes your turn to the Grok Bot writers\' room. Inside Models, you can pick the Text model (e.g., Gemini 4 Neon High for deep coherence), switch Images between Off, On-demand (click Generate on any turn), or Auto (draws automatically on big scene shifts), and choose an Image model (Crew / VN Artist or Gemini image models).'
        },
        {
          title: 'Branches, Continue, Poke & Resend',
          summary: 'Explore alternate paths, nudge the story forward, or recover a stalled reply.',
          details: 'Branches lets you fork the story from any point to try a "what-if" path without losing your main timeline. Continue advances the scene when you want to watch without taking an action. Poke nudges the active engine if a turn seems idle, and Resend appears if a player message needs to be re-triggered.'
        },
        {
          title: 'Sidebar: Character Cards, Sliders & Ask the Crew',
          summary: 'Keep cast details canon, tune writing length/detail/art style, or ping the Crew.',
          details: 'Character cards are sent to the storyteller as canon every turn — edit them anytime to update outfits, traits, or new allies. The three sliders tune Reply length, Worldbuilding detail, and Image style (1 Realistic to 5 Anime). Ask the Crew lets you request new characters, portraits, lore updates, or custom scenes without leaving your story.'
        },
        {
          title: 'Scene List & Image Edit / Animate',
          summary: 'Browse past illustrations, request edits to the selected image, or animate a scene.',
          details: 'Click any thumbnail in the Scene list to view it full-size. Use the edit box below it to ask for tweaks (lighting, angle, outfit, or art style) without overwriting the original — alternates are kept automatically.'
        }
      ]
    },
    {
      id: 'worlds',
      title: 'Explore Worlds & Home',
      subtitle: 'Starting a story and switching themes',
      items: [
        {
          title: 'World & Scenario Cards',
          summary: 'Pick a built-in world or one of your custom templates to launch a new story.',
          details: 'Each card sets the starting premise, tone, scale, and cast rules for a new session. Starting a new story never overwrites your saved stories — you can jump back to any existing session from My stories at any time.'
        },
        {
          title: 'Background Themes (Midnight / Paper / Rose / Forest)',
          summary: 'Changes the visual color theme across the entire app.',
          details: 'Midnight is a dark navy reading theme, Paper is a bright light theme, Rose is warm plum-pink, and Forest is deep emerald. Your choice saves locally in your browser.'
        }
      ]
    },
    {
      id: 'templates',
      title: 'Templates & World Builder',
      subtitle: 'Creating, customizing, and exporting reusable worlds',
      items: [
        {
          title: 'Focus, Social Class & Temperature',
          summary: 'Sets the story\'s genre blend, character dynamic, and creative randomness.',
          details: 'Focus balances slice-of-life warmth vs. adventure/action. Social class shapes the setting\'s hierarchy (everyday, royalty, academy, etc.). Temperature controls how adventurous vs. predictable the storyteller\'s prose is (around 0.8–1.0 is lively and natural).'
        },
        {
          title: 'Scale Mode, Population & Race Prevalence',
          summary: 'Defines how tiny you are and who lives in the world.',
          details: 'Scale mode and size lock in the exact height ratio (such as 1.75 cm / 1:100 scale) for both prose and image prompts. Population and race sliders tell the storyteller which races are common, rare, or absent in this world.'
        },
        {
          title: 'Cast Builder & Art Defaults',
          summary: 'Pre-define main characters and default camera/style rules for your world.',
          details: 'Characters added here automatically populate the live Character cards panel when you start a story. Art & Camera defaults guide every generated scene prompt unless overridden by the 1st/3rd POV toggle.'
        }
      ]
    },
    {
      id: 'settings',
      title: 'Content Settings',
      subtitle: 'Opting out of categories, enabling optional modes, and negative prompts',
      items: [
        {
          title: 'Content Category Toggles',
          summary: 'All default categories start enabled; turn any off to hide related options and keep them out of stories.',
          details: 'Turning a category off removes matching options from template menus and adds a clear exclusion rule to the storyteller and image prompts automatically.'
        },
        {
          title: 'Optional Modes & Menu Defaults Submenu',
          summary: 'Turn on extra optional themes or pin any template option to always-on / always-off.',
          details: 'Optional modes unlock extra opt-in genres and themes. The submenu lets you set personal defaults so every new world starts with your favorite template settings pre-configured.'
        },
        {
          title: 'Custom Negative Prompt ("Avoid")',
          summary: 'List anything you never want to appear in story text or generated images.',
          details: 'Enter comma-separated words or short phrases (e.g., "spiders, modern tech"). Scale Play injects this list into both the storyteller rules and every image prompt.'
        }
      ]
    },
    {
      id: 'stories',
      title: 'My Stories',
      subtitle: 'Managing and resuming saved sessions',
      items: [
        {
          title: 'Saved Story Sessions',
          summary: 'Resume any past story right where you left off, with its full chat log, branches, cards, and scenes.',
          details: 'Every story keeps its own isolated chat history, branches, character cards, voice cast, and generated pictures so you can run multiple worlds side by side.'
        }
      ]
    }
  ];

  function detectView() {
    const ids = ['play', 'templates', 'stories', 'settings', 'worlds'];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains('hidden')) return id;
    }
    return 'worlds';
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function buildUi() {
    if (document.getElementById('helpFab')) return;

    const fab = el('button', 'help-fab', '?');
    fab.id = 'helpFab';
    fab.type = 'button';
    fab.title = 'Quick Guide — what these controls do';
    fab.setAttribute('aria-label', 'Open Quick Guide help');
    document.body.appendChild(fab);

    const backdrop = el('div', 'help-backdrop hidden');
    backdrop.id = 'helpBackdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'helpModalTitle');

    const modal = el('div', 'help-modal');
    const head = el('div', 'help-head');
    const titleWrap = el('div');
    const h2 = el('h2', '', 'Quick Guide');
    h2.id = 'helpModalTitle';
    const sub = el('p', 'help-sub', 'Click any summary box below to expand a full explanation.');
    titleWrap.append(h2, sub);
    const closeBtn = el('button', 'help-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close Quick Guide');
    head.append(titleWrap, closeBtn);

    const tabs = el('div', 'help-tabs');
    const body = el('div', 'help-body');

    modal.append(head, tabs, body);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    let activeSection = 'play';

    function render(sectionId) {
      activeSection = sectionId;
      const currentView = detectView();
      tabs.innerHTML = '';
      // Put the current screen's section first in the tab bar
      const ordered = [...SECTIONS].sort((a, b) => (a.id === currentView ? -1 : b.id === currentView ? 1 : 0));
      ordered.forEach(sec => {
        const b = el('button', 'help-tab' + (sec.id === activeSection ? ' is-active' : ''), sec.id === currentView ? sec.title + ' (this screen)' : sec.title);
        b.type = 'button';
        b.addEventListener('click', () => render(sec.id));
        tabs.appendChild(b);
      });

      const sec = SECTIONS.find(s => s.id === activeSection) || SECTIONS[0];
      body.innerHTML = '';
      body.appendChild(el('p', 'help-sec-sub', sec.subtitle));
      sec.items.forEach(item => {
        const card = el('details', 'help-card');
        const sum = el('summary', 'help-card-sum');
        const headRow = el('div', 'help-card-head');
        headRow.append(el('strong', '', item.title), el('span', 'help-chevron', 'More ▾'));
        sum.append(headRow, el('p', 'help-card-brief', item.summary));
        const det = el('div', 'help-card-detail');
        det.appendChild(el('p', '', item.details));
        card.append(sum, det);
        card.addEventListener('toggle', () => {
          const chev = card.querySelector('.help-chevron');
          if (chev) chev.textContent = card.open ? 'Less ▴' : 'More ▾';
        });
        body.appendChild(card);
      });
    }

    function openHelp() {
      const v = detectView();
      render(SECTIONS.some(s => s.id === v) ? v : 'play');
      backdrop.classList.remove('hidden');
      closeBtn.focus();
    }
    function closeHelp() {
      backdrop.classList.add('hidden');
    }

    fab.addEventListener('click', openHelp);
    closeBtn.addEventListener('click', closeHelp);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeHelp(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !backdrop.classList.contains('hidden')) closeHelp();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildUi);
  else buildUi();
})();
