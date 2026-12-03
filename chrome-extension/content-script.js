// Youlyx Unified MV3 Content Script
// - youtube.com/watch & /results: Outlier, True VPH, Keyword Opportunity, Bookmark, 1-click Track Channel
// - studio.youtube.com: Live Title SEO check & opt-in local Impressions/CTR sync to 127.0.0.1
(function () {
  'use strict';

  const OVERLAY_ID = 'youlyx-ext-overlay';
  const STUDIO_BAR_ID = 'youlyx-studio-bar';

  function parseCompactNumber(rawNum, suffix = '') {
    const base = Number(String(rawNum || '').replace(/,/g, ''));
    if (!Number.isFinite(base)) return 0;
    const mult = String(suffix || '').toUpperCase();
    if (mult === 'B') return Math.round(base * 1e9);
    if (mult === 'M') return Math.round(base * 1e6);
    if (mult === 'K') return Math.round(base * 1e3);
    return Math.round(base);
  }

  function parseCompactViews(rawText) {
    const m = String(rawText || '')
      .replace(/,/g, '')
      .match(/([0-9.]+)\s*([KMB])?\s*views/i);
    if (!m) return 0;
    return parseCompactNumber(m[1], m[2]);
  }

  function extractChannelHandleFromWatch() {
    const link =
      document.querySelector('ytd-channel-name a[href*="/@"]') ||
      document.querySelector('ytd-video-owner-renderer a[href*="/@"]') ||
      document.querySelector('ytd-video-owner-renderer a[href*="/channel/"]');
    const href = link?.getAttribute('href') || '';
    const mHandle = href.match(/\/(@[A-Za-z0-9_.-]+)/);
    if (mHandle) return mHandle[1];
    const mId = href.match(/\/channel\/(UC[A-Za-z0-9_-]{22})/);
    if (mId) return mId[1];
    return '';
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
    const channelHandle = extractChannelHandleFromWatch();

    return {
      url: window.location.href,
      videoId,
      title,
      query,
      views,
      tags,
      channelHandle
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

  function renderWatchOrSearchBar(data, page) {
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

    if (data?.trueVph !== null && data?.trueVph !== undefined && Number(data.trueVph) > 0) {
      bar.appendChild(createBadge('good', `${Number(data.trueVph).toLocaleString('en-US')} VPH`));
    }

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
          // ignore
        }
      });
      bar.appendChild(saveBtn);

      if (page.channelHandle) {
        const trackBtn = document.createElement('button');
        trackBtn.type = 'button';
        trackBtn.className = 'youlyx-ext-action';
        trackBtn.textContent = `Track ${page.channelHandle}`;
        trackBtn.addEventListener('click', async () => {
          trackBtn.disabled = true;
          trackBtn.textContent = 'Tracking...';
          try {
            const res = await chrome.runtime.sendMessage({
              type: 'YOULYX_TRACK_COMPETITOR',
              payload: { handleOrUrl: page.channelHandle }
            });
            trackBtn.textContent = res?.ok ? 'Tracked' : res?.error || 'Failed';
          } catch {
            trackBtn.textContent = 'Offline';
          }
        });
        bar.appendChild(trackBtn);
      }
    }
  }

  // --- YouTube Studio Bridge (studio.youtube.com) ---
  function extractStudioMetricsFromDom() {
    const pathMatch = window.location.pathname.match(/\/video\/([A-Za-z0-9_-]{6,20})/);
    const videoId = pathMatch ? pathMatch[1] : '__channel__';
    const text = document.body?.innerText || '';

    // Match "Impressions\n12.4K" or "Impressions 12,450"
    let impressions = 0;
    const impMatch = text.match(/Impressions\s*\n?\s*([0-9][0-9.,]*)\s*([KMB])?(?!\s*click)/i);
    if (impMatch) {
      impressions = parseCompactNumber(impMatch[1], impMatch[2]);
    }

    // Match "Impressions click-through rate\n6.4%"
    let ctrPct = 0;
    const ctrMatch = text.match(/Impressions\s+click-through\s+rate[\s\S]{0,60}?([0-9]+(?:\.[0-9]+)?)\s*%/i);
    if (ctrMatch) {
      ctrPct = Number(ctrMatch[1] || 0);
    }

    return {
      videoId,
      impressions,
      ctrPct,
      sourcePage: window.location.pathname.slice(0, 64)
    };
  }

  function findStudioTitleText() {
    const titleBox =
      document.querySelector('#title-textarea #textbox') ||
      document.querySelector('ytcp-social-suggestions-textbox[id*="title"] #textbox') ||
      document.querySelector('[aria-label*="Add a title" i]');
    return (titleBox?.textContent || '').trim();
  }

  function renderStudioBridgeBar() {
    let bar = document.getElementById(STUDIO_BAR_ID);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = STUDIO_BAR_ID;
      bar.className = 'youlyx-ext-bar youlyx-studio-dock';
      document.body.appendChild(bar);
    }
    bar.textContent = '';

    const brand = document.createElement('span');
    brand.className = 'youlyx-ext-brand';
    brand.textContent = 'Youlyx Studio';
    bar.appendChild(brand);

    const liveTitle = findStudioTitleText();
    if (liveTitle) {
      const len = liveTitle.length;
      const status = len >= 40 && len <= 70 ? 'good' : len >= 25 && len <= 85 ? 'fix' : 'problem';
      const label =
        len >= 40 && len <= 70
          ? `Title ${len}c · Optimal`
          : len > 70
            ? `Title ${len}c · Truncates on mobile`
            : `Title ${len}c · Add specificity`;
      bar.appendChild(createBadge(status, label));
    }

    const syncBtn = document.createElement('button');
    syncBtn.type = 'button';
    syncBtn.className = 'youlyx-ext-action';
    syncBtn.textContent = 'Sync Studio CTR Locally';
    syncBtn.addEventListener('click', async () => {
      const metric = extractStudioMetricsFromDom();
      if (metric.impressions <= 0 && metric.ctrPct <= 0) {
        syncBtn.textContent = 'Open Reach tab first';
        setTimeout(() => {
          syncBtn.textContent = 'Sync Studio CTR Locally';
        }, 2400);
        return;
      }
      syncBtn.disabled = true;
      syncBtn.textContent = 'Syncing...';
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'YOULYX_STUDIO_SYNC',
          payload: { items: [metric] }
        });
        syncBtn.textContent = res?.ok
          ? `Synced ${metric.ctrPct > 0 ? `${metric.ctrPct}% CTR` : `${metric.impressions} imp`}`
          : res?.error || 'Pair in Side Panel';
      } catch {
        syncBtn.textContent = 'Server Offline';
      } finally {
        setTimeout(() => {
          syncBtn.disabled = false;
        }, 1800);
      }
    });
    bar.appendChild(syncBtn);
  }

  async function updateOverlay() {
    if (window.location.hostname === 'studio.youtube.com') {
      removeOverlay();
      renderStudioBridgeBar();
      return;
    }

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
      renderWatchOrSearchBar(res.data, page);
    } catch {
      removeOverlay();
    }
  }

  if (window.location.hostname === 'studio.youtube.com') {
    document.addEventListener('input', () => renderStudioBridgeBar(), true);
    setInterval(renderStudioBridgeBar, 2500);
    setTimeout(renderStudioBridgeBar, 600);
  } else {
    window.addEventListener('yt-navigate-finish', () => setTimeout(updateOverlay, 350));
    window.addEventListener('popstate', () => setTimeout(updateOverlay, 350));
    setTimeout(updateOverlay, 400);
  }
})();
