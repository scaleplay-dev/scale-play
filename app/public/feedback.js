(() => {
  const EMAIL = 'scaleplay@agentmail.to';
  const REPO_ISSUES = 'https://github.com/scaleplay-dev/scale-play/issues/new';

  const $ = (id) => document.getElementById(id);
  let mode = 'feedback';
  let cachedHealth = null;

  function showToast(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(t._fbTimer);
    t._fbTimer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  async function fetchHealth() {
    try {
      const r = await fetch('/api/health', { cache: 'no-store' });
      if (r.ok) cachedHealth = await r.json();
    } catch {}
    return cachedHealth;
  }

  function buildDiagnostics(h) {
    const info = h || cachedHealth || {};
    const lines = [
      '---',
      'System Info (no keys or story text):',
      '- Scale Play: v' + (info.version || 'unknown'),
      '- OS / Node: ' + (info.platform || 'unknown') + ' / ' + (info.nodeVersion || 'unknown'),
      '- Text model: ' + (info.textModel || info.geminiModel || 'unknown'),
      '- Image model: ' + (info.imageModel || info.geminiImageModel || 'unknown') + ' (' + (info.imageMode || 'unknown') + ')',
      '- Browser: ' + (navigator.userAgent || 'unknown'),
    ];
    return lines.join('\n');
  }

  function composePayload() {
    const isBug = mode === 'bug';
    const raw = ($('feedbackText') ? $('feedbackText').value : '').trim();
    const includeDiag = Boolean($('feedbackDiag') && $('feedbackDiag').checked);
    const ver = cachedHealth && cachedHealth.version ? 'v' + cachedHealth.version : '';
    const subject = isBug
      ? ('[Bug Report] Scale Play ' + ver).trim()
      : ('[Feedback] Scale Play ' + ver).trim();

    let body = raw || (isBug
      ? 'What happened:\n\nWhat I expected:\n\nSteps to reproduce:\n1. '
      : '(Write your suggestion or feedback here)');

    if (includeDiag) body += '\n\n' + buildDiagnostics();
    return { isBug, subject, body, raw };
  }

  function updatePreview() {
    const diagEl = $('feedbackDiagPreview');
    if (!diagEl) return;
    const includeDiag = Boolean($('feedbackDiag') && $('feedbackDiag').checked);
    diagEl.classList.toggle('hidden', !includeDiag);
    if (includeDiag) diagEl.textContent = buildDiagnostics();
  }

  function setMode(next) {
    mode = next === 'bug' ? 'bug' : 'feedback';
    const isBug = mode === 'bug';
    if ($('feedbackTabIdea')) $('feedbackTabIdea').classList.toggle('is-active', !isBug);
    if ($('feedbackTabBug')) $('feedbackTabBug').classList.toggle('is-active', isBug);
    if ($('feedbackTitle')) $('feedbackTitle').textContent = isBug ? 'Report a Bug' : 'Send Feedback';
    if ($('feedbackHelp')) {
      $('feedbackHelp').textContent = isBug
        ? 'Describe what broke and how to reproduce it. Sends via your email app or GitHub Issues — no API keys or story text are ever attached.'
        : 'Got an idea to make Scale Play better? Write it below and send it to ' + EMAIL + ' or open a GitHub issue.';
    }
    if ($('feedbackText')) {
      $('feedbackText').placeholder = isBug
        ? 'What happened, what you expected, and steps to reproduce…'
        : 'Share an idea, feature request, or improvement…';
    }
    if ($('feedbackDiag')) $('feedbackDiag').checked = isBug;
    if ($('feedbackGithubBtn')) $('feedbackGithubBtn').classList.toggle('primary', isBug);
    if ($('feedbackEmailBtn')) $('feedbackEmailBtn').classList.toggle('primary', !isBug);
    updatePreview();
  }

  async function openModal(initialMode) {
    const panel = $('feedbackPanel');
    if (!panel) return;
    await fetchHealth();
    setMode(initialMode || 'feedback');
    panel.classList.remove('hidden');
    if ($('feedbackText')) $('feedbackText').focus();
  }

  function closeModal() {
    const panel = $('feedbackPanel');
    if (panel) panel.classList.add('hidden');
  }

  function openEmail() {
    const { subject, body } = composePayload();
    const url = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    window.location.href = url;
    showToast('Opening email to ' + EMAIL + '…');
  }

  function openGithubIssue() {
    const { isBug, subject, body } = composePayload();
    const label = isBug ? 'bug' : 'enhancement';
    const url = REPO_ISSUES
      + '?title=' + encodeURIComponent(subject)
      + '&body=' + encodeURIComponent(body)
      + '&labels=' + encodeURIComponent(label);
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast('Opening GitHub Issue…');
  }

  async function copyFallback() {
    const { subject, body } = composePayload();
    const text = 'To: ' + EMAIL + '\nSubject: ' + subject + '\n\n' + body;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied email + message to clipboard');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast('Copied email + message to clipboard'); }
      catch { showToast('Copy failed — email ' + EMAIL + ' directly'); }
      ta.remove();
    }
  }

  function init() {
    if ($('feedbackOpenBtn')) $('feedbackOpenBtn').addEventListener('click', () => openModal('feedback'));
    if ($('bugReportOpenBtn')) $('bugReportOpenBtn').addEventListener('click', () => openModal('bug'));
    if ($('feedbackClose')) $('feedbackClose').addEventListener('click', closeModal);
    if ($('feedbackTabIdea')) $('feedbackTabIdea').addEventListener('click', () => setMode('feedback'));
    if ($('feedbackTabBug')) $('feedbackTabBug').addEventListener('click', () => setMode('bug'));
    if ($('feedbackDiag')) $('feedbackDiag').addEventListener('change', updatePreview);
    if ($('feedbackEmailBtn')) $('feedbackEmailBtn').addEventListener('click', openEmail);
    if ($('feedbackGithubBtn')) $('feedbackGithubBtn').addEventListener('click', openGithubIssue);
    if ($('feedbackCopyBtn')) $('feedbackCopyBtn').addEventListener('click', copyFallback);

    const panel = $('feedbackPanel');
    if (panel) {
      panel.addEventListener('click', (e) => {
        if (e.target === panel) closeModal();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && panel && !panel.classList.contains('hidden')) closeModal();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
