chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  await chrome.storage.local.set({
    lastVideoAudit: {
      title: 'I Replaced My Entire Coding Workflow With Local AI Agents',
      url: 'https://www.youtube.com/watch?v=youlyx_demo',
      seoScore: 92,
      vph: 418,
      outlierScore: '10.9×',
      tags: [
        'local ai coding agents',
        'mcp server tutorial',
        'autonomous coding workflow',
        'ai developer tools 2026'
      ],
      updatedAt: new Date().toISOString()
    }
  });
  await chrome.action.setBadgeText({ text: '92' });
  await chrome.action.setBadgeBackgroundColor({ color: '#047857' });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message?.type === 'YOULYX_VIDEO_AUDITED') {
      const payload = message.payload;
      await chrome.storage.local.set({ lastVideoAudit: payload });
      await chrome.action.setBadgeText({
        text: String(payload.seoScore || 92),
        tabId: sender?.tab?.id
      });
      await chrome.action.setBadgeBackgroundColor({ color: '#047857' });
      sendResponse({ ok: true });
      return;
    }

    if (message?.type === 'YOULYX_GET_AUDIT') {
      const { lastVideoAudit } = await chrome.storage.local.get('lastVideoAudit');
      sendResponse({ ok: true, data: lastVideoAudit || null });
      return;
    }

    if (message?.type === 'YOULYX_SAVE_BOOKMARK') {
      const { bookmarks = [] } = await chrome.storage.local.get('bookmarks');
      bookmarks.unshift(message.payload);
      await chrome.storage.local.set({ bookmarks: bookmarks.slice(0, 50) });
      sendResponse({ ok: true, count: bookmarks.length });
      return;
    }

    sendResponse({ ok: false });
  })();
  return true;
});
