// Youlyx Unified MV3 Content Script (YouTube watch & search results — zero hardcoded secrets)
(function () {
  'use strict';

  const OVERLAY_ID = 'youlyx-ext-overlay';

  function parseCompactViews(rawText) {
    const m = String(rawText || '')
      .replace(/,/g, '')
      .match(/([0-9.]+)\s*([KMB])?\s*views/i);
    if (!m) return 0;
    const base = Number(m[1] || 0);
    const mult = (m[2] || '').toUpperCase();
    if (mult === 'B') return Math.round(base * 1e9);
    if (mult === 'M') return Math.round(base * 1e6);
    if (mult === 'K') return Math.round(base * 1e3);
    return Math.round(base);
  }

  function extractPageContext() {
    const params = new URLSearchParams(window.location.search);
    const videoId = params.get('v') || '';
    const titleEl =
      document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ||
      document.querySelector('h1.title');
    const title = (
      titleEl?.textContent ||
      document.title.replace(/\s*-\s*YouTube$/i, '')
    ).trim();
    const query = params.get('search_query') || title;
    const metaKeywords =
      document.querySelector('meta[name="keywords"]')?.getAttribute('content') || '';
    const tags = metaKeywords
      ? metaKeywords
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 12)
      : [];
    const viewsText = document.body?.innerText?.slice(0, 4000) || '';
    const views = parseCompactViews(viewsText);

    return {
      url: window.location.href,
      videoId,
      title,
      query,
      views,
      tags
    };
  }

  function createBadge(status, text) {
    const span = document.createElement('span');
    const safeStatus = ['good', 'fix', 'problem'].includes(status) ? status : 'fix';
    span.className = `youlyx-ext-badge youlyx-ext-badge-${safeStatus}`;
    span.textContent = text;
    return span;
  }

  function removeOverlay() {
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) existing.remove();
  }

  function renderBar(data, page) {
    let bar = document.getElementById(OVERLAY_ID);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = OVERLAY_ID;
      bar.className = 'youlyx-ext-bar';
      const anchor =
        document.querySelector('#above-the-fold') ||
        document.querySelector('ytd-search') ||
        document.querySelector('#primary-inner') ||
        document.body;
      anchor.prepend(bar);
    }
    bar.textContent = '';

    const brand = document.createElement('span');
    brand.className = 'youlyx-ext-brand';
    brand.textContent = 'Youlyx';
    bar.appendChild(brand);

    const outScore = Number(data?.outlierScore || 0);
    const outStatus = outScore >= 1.5 ? 'good' : outScore >= 0.8 ? 'fix' : 'problem';
    const outText =
      data?.outlierLabel || (outScore > 0 ? `${outScore.toFixed(1)}× outlier` : 'Outlier: No baseline');
    bar.appendChild(createBadge(outStatus, outText));

    if (data?.keywordOpportunity) {
      const kw = data.keywordOpportunity;
      bar.appendChild(
        createBadge(kw.verdictStatus || 'fix', `Keyword: ${kw.verdictText || 'Okay (estimate)'}`)
      );
    }

    if (page.videoId) {
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'youlyx-ext-action';
      saveBtn.textContent = 'Bookmark';
      saveBtn.addEventListener('click', async () => {
        try {
          await chrome.runtime.sendMessage({
            type: 'YOULYX_SAVE_BOOKMARK',
            payload: {
              title: page.title,
              url: page.url,
              videoId: page.videoId,
              outlierLabel: outText
            }
          });
          saveBtn.textContent = 'Saved';
        } catch {
          // Extension context invalidated
        }
      });
      bar.appendChild(saveBtn);
    }
  }

  async function updateOverlay() {
    const pathname = window.location.pathname;
    if (!pathname.startsWith('/watch') && !pathname.startsWith('/results')) {
      removeOverlay();
      return;
    }

    const page = extractPageContext();
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'YOULYX_FETCH_PAGE_INTEL',
        payload: page
      });
      if (!res?.ok || !res.data) {
        removeOverlay();
        return;
      }
      renderBar(res.data, page);
    } catch {
      removeOverlay();
    }
  }

  window.addEventListener('yt-navigate-finish', () => setTimeout(updateOverlay, 350));
  window.addEventListener('popstate', () => setTimeout(updateOverlay, 350));
  setTimeout(updateOverlay, 400);
})();
