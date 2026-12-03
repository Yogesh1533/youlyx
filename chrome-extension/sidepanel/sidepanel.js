function setStatus(connected, label) {
  const pill = document.getElementById('sp-status-pill');
  if (!pill) return;
  pill.textContent = label;
  pill.className = `pill ${connected ? 'good' : 'fix'}`;
}

function renderBookmarks(bookmarks = []) {
  const container = document.getElementById('sp-bookmarks');
  if (!container) return;
  container.textContent = '';
  if (!bookmarks.length) {
    container.textContent = 'No bookmarks saved yet.';
    return;
  }
  for (const bm of bookmarks.slice(0, 6)) {
    const row = document.createElement('div');
    row.style.marginBottom = '8px';
    const link = document.createElement('a');
    link.href = bm.url || '#';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.color = '#a5b4fc';
    link.style.textDecoration = 'none';
    link.style.fontWeight = '600';
    link.textContent = bm.title || bm.videoId || 'Saved Video';
    row.appendChild(link);
    if (bm.outlierLabel) {
      const meta = document.createElement('div');
      meta.className = 'muted';
      meta.textContent = bm.outlierLabel;
      row.appendChild(meta);
    }
    container.appendChild(row);
  }
}

async function loadState() {
  const [cfgRes, auditRes] = await Promise.all([
    chrome.runtime.sendMessage({ type: 'YOULYX_GET_CONFIG' }),
    chrome.runtime.sendMessage({ type: 'YOULYX_GET_AUDIT' })
  ]);

  const cfg = cfgRes?.config || { serverUrl: 'http://127.0.0.1:4173', token: '' };
  const serverInput = document.getElementById('sp-server-url');
  const tokenInput = document.getElementById('sp-token');
  if (serverInput) serverInput.value = cfg.serverUrl;
  if (tokenInput) tokenInput.value = cfg.token;

  const audit = auditRes?.data;
  renderBookmarks(auditRes?.bookmarks || []);

  if (!cfg.token) {
    setStatus(false, 'Not Paired');
  } else if (audit?.serverOk) {
    setStatus(true, 'Connected');
  } else {
    setStatus(false, audit?.error ? 'Check Server' : 'Paired');
  }

  if (!audit) return;

  const titleEl = document.getElementById('sp-video-title');
  const outlierEl = document.getElementById('sp-outlier');
  const kwEl = document.getElementById('sp-keyword');
  const metaEl = document.getElementById('sp-channel-meta');
  const tagsEl = document.getElementById('sp-tags');

  if (titleEl) titleEl.textContent = audit.title || 'YouTube Page';
  if (outlierEl) outlierEl.textContent = audit.data?.outlierLabel || (audit.unpaired ? 'Pair first' : '—');
  if (kwEl) kwEl.textContent = audit.data?.keywordOpportunity?.verdictText || '—';
  if (metaEl) {
    metaEl.textContent = audit.serverOk
      ? `Channel baseline: ${audit.data?.channelHandle || 'No channel connected'} (${audit.data?.formatProfile || 'longform'})`
      : audit.error || '';
  }

  if (tagsEl) {
    tagsEl.textContent = '';
    for (const tag of (audit.tags || []).slice(0, 8)) {
      const chip = document.createElement('span');
      chip.className = 'tag';
      chip.textContent = tag;
      tagsEl.appendChild(chip);
    }
  }
}

document.getElementById('sp-pair-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const serverUrl = document.getElementById('sp-server-url')?.value || '';
  const token = document.getElementById('sp-token')?.value || '';
  const msgEl = document.getElementById('sp-pair-msg');
  if (msgEl) msgEl.textContent = 'Testing connection...';

  const res = await chrome.runtime.sendMessage({
    type: 'YOULYX_SAVE_CONFIG',
    payload: { serverUrl, token }
  });

  if (res?.ok) {
    setStatus(true, 'Connected');
    if (msgEl) msgEl.textContent = 'Paired successfully with local Youlyx server.';
  } else {
    setStatus(false, 'Error');
    if (msgEl) msgEl.textContent = res?.check?.error || 'Could not verify token.';
  }
});

document.getElementById('sp-refresh-btn')?.addEventListener('click', loadState);

loadState();
