const DEFAULT_CONFIG = {
  serverUrl: 'http://127.0.0.1:4173',
  token: ''
};

function sanitizeServerUrl(raw) {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_CONFIG.serverUrl;
  try {
    const parsed = new URL(cleaned);
    if (
      ['http:', 'https:'].includes(parsed.protocol) &&
      ['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)
    ) {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // Fall back to default local origin
  }
  return DEFAULT_CONFIG.serverUrl;
}

async function getExtConfig() {
  const { youlyxConfig } = await chrome.storage.local.get('youlyxConfig');
  return {
    serverUrl: sanitizeServerUrl(youlyxConfig?.serverUrl),
    token: String(youlyxConfig?.token || '').trim()
  };
}

async function queryLocalServer({ videoId = '', q = '', views = 0 } = {}) {
  const cfg = await getExtConfig();
  if (!cfg.token) {
    return { ok: false, unpaired: true, error: 'Pair with your local Youlyx token in Side Panel.' };
  }

  const qs = new URLSearchParams();
  if (videoId) qs.set('videoId', videoId);
  if (q) qs.set('q', q.slice(0, 80));
  if (views > 0) qs.set('views', String(Math.round(views)));

  try {
    const res = await fetch(`${cfg.serverUrl}/api/ext?${qs.toString()}`, {
      method: 'GET',
      credentials: 'omit',
      headers: {
        'X-Youlyx-Token': cfg.token
      }
    });
    if (res.status === 401) {
      return { ok: false, authError: true, error: 'Invalid pairing token. Copy the current token from Youlyx Settings.' };
    }
    if (!res.ok) {
      return { ok: false, error: `Server returned HTTP ${res.status}` };
    }
    const data = await res.json();
    return { ok: true, data };
  } catch {
    return { ok: false, offline: true, error: `Could not reach ${cfg.serverUrl}. Is Youlyx running?` };
  }
}

async function postLocalServer(pathname, payload = {}) {
  const cfg = await getExtConfig();
  if (!cfg.token) {
    return { ok: false, unpaired: true, error: 'Pair with your local Youlyx token in Side Panel.' };
  }
  try {
    const res = await fetch(`${cfg.serverUrl}${pathname}`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        'X-Youlyx-Token': cfg.token
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      return { ok: false, authError: true, error: 'Invalid pairing token. Copy the current token from Youlyx Settings.' };
    }
    return { ok: res.ok && Boolean(data.ok), ...data };
  } catch {
    return { ok: false, offline: true, error: `Could not reach ${cfg.serverUrl}. Is Youlyx running?` };
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message?.type === 'YOULYX_GET_CONFIG') {
      const cfg = await getExtConfig();
      sendResponse({ ok: true, config: cfg });
      return;
    }

    if (message?.type === 'YOULYX_SAVE_CONFIG') {
      const next = {
        serverUrl: sanitizeServerUrl(message.payload?.serverUrl),
        token: String(message.payload?.token || '').trim()
      };
      await chrome.storage.local.set({ youlyxConfig: next });
      const check = await queryLocalServer({ q: 'youtube' });
      sendResponse({ ok: check.ok, config: next, check });
      return;
    }

    if (message?.type === 'YOULYX_FETCH_PAGE_INTEL') {
      const page = message.payload || {};
      const result = await queryLocalServer({
        videoId: page.videoId || '',
        q: page.query || '',
        views: Number(page.views || 0)
      });

      const auditRecord = {
        title: String(page.title || ''),
        url: String(page.url || ''),
        videoId: String(page.videoId || ''),
        query: String(page.query || ''),
        views: Number(page.views || 0),
        tags: Array.isArray(page.tags) ? page.tags.slice(0, 12) : [],
        serverOk: Boolean(result.ok),
        error: result.ok ? '' : result.error || '',
        unpaired: Boolean(result.unpaired),
        data: result.ok ? result.data : null,
        updatedAt: new Date().toISOString()
      };

      await chrome.storage.local.set({ lastVideoAudit: auditRecord });

      if (sender?.tab?.id) {
        const badgeText =
          result.ok && result.data?.outlierScore
            ? `${Number(result.data.outlierScore).toFixed(1)}x`
            : result.ok && result.data?.keywordOpportunity?.score
              ? String(result.data.keywordOpportunity.score)
              : '';
        await chrome.action.setBadgeText({ text: badgeText, tabId: sender.tab.id });
        if (badgeText) {
          await chrome.action.setBadgeBackgroundColor({ color: '#6366f1', tabId: sender.tab.id });
        }
      }

      sendResponse(result);
      return;
    }

    if (message?.type === 'YOULYX_GET_AUDIT') {
      const { lastVideoAudit, bookmarks = [] } = await chrome.storage.local.get([
        'lastVideoAudit',
        'bookmarks'
      ]);
      sendResponse({ ok: true, data: lastVideoAudit || null, bookmarks });
      return;
    }

    if (message?.type === 'YOULYX_STUDIO_SYNC') {
      const items = Array.isArray(message.payload?.items) ? message.payload.items : [];
      const result = await postLocalServer('/api/ext/studio-sync', { items });
      sendResponse(result);
      return;
    }

    if (message?.type === 'YOULYX_FEED_SCORES') {
      const items = Array.isArray(message.payload?.items) ? message.payload.items.slice(0, 60) : [];
      const result = await postLocalServer('/api/ext/feed-scores', { items });
      sendResponse(result);
      return;
    }

    if (message?.type === 'YOULYX_TRACK_COMPETITOR') {
      const handleOrUrl = String(message.payload?.handleOrUrl || '').trim();
      const result = await postLocalServer('/api/ext/track-competitor', { handleOrUrl });
      sendResponse(result);
      return;
    }

    if (message?.type === 'YOULYX_SAVE_BOOKMARK') {
      const { bookmarks = [] } = await chrome.storage.local.get('bookmarks');
      const item = message.payload || {};
      const deduped = bookmarks.filter((b) => b.url !== item.url);
      deduped.unshift({ ...item, savedAt: new Date().toISOString() });
      await chrome.storage.local.set({ bookmarks: deduped.slice(0, 50) });
      sendResponse({ ok: true, count: deduped.length });
      return;
    }

    sendResponse({ ok: false });
  })();
  return true;
});
