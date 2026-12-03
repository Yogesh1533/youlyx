// Youlyx Unified MV3 Content Script
// - youtube.com Home/Search/Channel/Sidebar: 0-quota In-Feed Outlier Badges
// - youtube.com/watch & /results: Outlier, True VPH, Engagement Rate, Copyable Tags, Bookmark, 1-click Track Channel
// - studio.youtube.com: Live Upload Checklist (Title, Description, 00:00 Chapters) & Bulk Table / Reach Tab CTR Sync to 127.0.0.1
(function () {
  'use strict';

  const OVERLAY_ID = 'youlyx-ext-overlay';
  const STUDIO_BAR_ID = 'youlyx-studio-bar';
  const FEED_CARD_SELECTOR =
    'ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer';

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

  function extractWatchEngagementStats(views) {
    let likes = 0;
    const likeBtn =
      document.querySelector('like-button-view-model button[aria-label]') ||
      document.querySelector('#segmented-like-button button[aria-label]') ||
      document.querySelector('button[aria-label*="like this video" i]');
    const likeAria = likeBtn?.getAttribute('aria-label') || likeBtn?.textContent || '';
    const likeMatch = likeAria.replace(/,/g, '').match(/([0-9]+(?:\.[0-9]+)?)\s*([KMB])?/i);
    if (likeMatch) {
      likes = parseCompactNumber(likeMatch[1], likeMatch[2]);
    }

    let comments = 0;
    const commentHeader =
      document.querySelector('ytd-comments-header-renderer #count')?.textContent || '';
    const commentMatch = commentHeader.replace(/,/g, '').match(/([0-9]+(?:\.[0-9]+)?)\s*([KMB])?/i);
    if (commentMatch) {
      comments = parseCompactNumber(commentMatch[1], commentMatch[2]);
    }

    const engagementPct =
      views > 0 && (likes > 0 || comments > 0)
        ? Number((((likes + comments) / views) * 100).toFixed(2))
        : null;

    return { likes, comments, engagementPct };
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
          .slice(0, 24)
      : [];
    const viewsText = document.body?.innerText?.slice(0, 4000) || '';
    const views = parseCompactViews(viewsText);
    const channelHandle = extractChannelHandleFromWatch();
    const engagement = videoId ? extractWatchEngagementStats(views) : { likes: 0, comments: 0, engagementPct: null };

    return {
      url: window.location.href,
      videoId,
      title,
      query,
      views,
      tags,
      channelHandle,
      ...engagement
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

    if (page.engagementPct !== null && page.engagementPct !== undefined && page.engagementPct > 0) {
      const engStatus = page.engagementPct >= 4 ? 'good' : page.engagementPct >= 2 ? 'fix' : 'problem';
      bar.appendChild(createBadge(engStatus, `${page.engagementPct}% Eng`));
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

      if (Array.isArray(page.tags) && page.tags.length > 0) {
        const tagsDrawer = document.createElement('div');
        tagsDrawer.className = 'youlyx-tags-drawer';
        tagsDrawer.hidden = true;

        const copyTagsBtn = document.createElement('button');
        copyTagsBtn.type = 'button';
        copyTagsBtn.className = 'youlyx-ext-action';
        copyTagsBtn.textContent = 'Copy All Tags';
        copyTagsBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(page.tags.join(', '));
            copyTagsBtn.textContent = 'Copied!';
            setTimeout(() => {
              copyTagsBtn.textContent = 'Copy All Tags';
            }, 1800);
          } catch {
            copyTagsBtn.textContent = 'Copy failed';
          }
        });
        tagsDrawer.appendChild(copyTagsBtn);

        for (const tag of page.tags) {
          const chip = document.createElement('span');
          chip.className = 'youlyx-tag-chip';
          chip.textContent = tag;
          tagsDrawer.appendChild(chip);
        }

        const tagsBtn = document.createElement('button');
        tagsBtn.type = 'button';
        tagsBtn.className = 'youlyx-ext-action';
        tagsBtn.textContent = `Tags (${page.tags.length})`;
        tagsBtn.addEventListener('click', () => {
          tagsDrawer.hidden = !tagsDrawer.hidden;
        });
        bar.appendChild(tagsBtn);
        bar.appendChild(tagsDrawer);
      }
    }
  }

  // --- In-Feed Outlier Badges (0 API quota batched scoring) ---
  function extractCardVideoId(card) {
    const link = card.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]');
    const href = link?.getAttribute('href') || '';
    const mWatch = href.match(/[?&]v=([A-Za-z0-9_-]{6,20})/);
    if (mWatch) return mWatch[1];
    const mShort = href.match(/\/shorts\/([A-Za-z0-9_-]{6,20})/);
    if (mShort) return mShort[1];
    return '';
  }

  function extractCardHandle(card) {
    const link = card.querySelector('a[href*="/@"]');
    const href = link?.getAttribute('href') || '';
    const m = href.match(/\/(@[A-Za-z0-9_.-]+)/);
    return m ? m[1] : '';
  }

  let feedScanTimer = null;
  let feedScanInFlight = false;

  async function scanFeedCardsForOutliers() {
    if (window.location.hostname === 'studio.youtube.com' || feedScanInFlight) return;
    const cards = Array.from(document.querySelectorAll(FEED_CARD_SELECTOR)).filter(
      (el) => !el.getAttribute('data-youlyx-scored')
    );
    if (cards.length === 0) return;

    const batch = [];
    const byVideoId = new Map();

    for (const card of cards) {
      if (batch.length >= 50) break;
      const videoId = extractCardVideoId(card);
      if (!videoId) continue;
      const views = parseCompactViews(card.innerText || '');
      if (views <= 0) continue;
      card.setAttribute('data-youlyx-scored', 'pending');
      const channelHandle = extractCardHandle(card);
      batch.push({ videoId, views, channelHandle });
      if (!byVideoId.has(videoId)) byVideoId.set(videoId, []);
      byVideoId.get(videoId).push(card);
    }

    if (batch.length === 0) return;
    feedScanInFlight = true;
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'YOULYX_FEED_SCORES',
        payload: { items: batch }
      });
      const scores = res?.ok && res.scores ? res.scores : {};
      for (const [vid, cardList] of byVideoId.entries()) {
        const info = scores[vid];
        for (const card of cardList) {
          card.setAttribute('data-youlyx-scored', '1');
          if (!info || !info.label) continue;
          const thumbHost =
            card.querySelector('ytd-thumbnail') ||
            card.querySelector('a#thumbnail') ||
            card.querySelector('#thumbnail');
          if (!thumbHost || thumbHost.querySelector('.youlyx-feed-badge')) continue;
          thumbHost.classList.add('youlyx-thumb-host');
          const pill = document.createElement('span');
          const safeStatus = ['good', 'fix', 'problem'].includes(info.status) ? info.status : 'fix';
          pill.className = `youlyx-feed-badge youlyx-ext-badge-${safeStatus}`;
          pill.textContent = info.trueVph ? `${info.label} · ${info.trueVph} VPH` : info.label;
          pill.title = `Youlyx Outlier (${info.source || 'local baseline'})`;
          thumbHost.appendChild(pill);
        }
      }
    } catch {
      for (const cardList of byVideoId.values()) {
        for (const card of cardList) {
          card.removeAttribute('data-youlyx-scored');
        }
      }
    } finally {
      feedScanInFlight = false;
    }
  }

  function scheduleFeedScan(delay = 450) {
    if (feedScanTimer) clearTimeout(feedScanTimer);
    feedScanTimer = setTimeout(scanFeedCardsForOutliers, delay);
  }

  // --- YouTube Studio Bridge (studio.youtube.com) ---
  function extractStudioTableMetrics() {
    const rows = Array.from(
      document.querySelectorAll('ytcp-video-row, yta-table-row, tr')
    );
    const seen = new Set();
    const items = [];

    for (const row of rows) {
      const link = row.querySelector('a[href*="/video/"]');
      const href = link?.getAttribute('href') || '';
      const idMatch = href.match(/\/video\/([A-Za-z0-9_-]{6,20})/);
      if (!idMatch) continue;
      const videoId = idMatch[1];
      if (seen.has(videoId)) continue;

      const text = row.innerText || '';
      const ctrMatch = text.match(/\b([0-9]{1,2}(?:\.[0-9]+)?)\s*%/);
      const ctrPct = ctrMatch ? Number(ctrMatch[1]) : 0;

      // Capture numeric cells that look like impressions (>= 10)
      const numMatches = [...text.matchAll(/\b([0-9][0-9.,]*)\s*([KMB])?\b/g)]
        .map((m) => parseCompactNumber(m[1], m[2]))
        .filter((n) => n >= 10);
      const impressions = numMatches.length > 0 ? Math.max(...numMatches) : 0;

      if (ctrPct > 0 || impressions > 0) {
        seen.add(videoId);
        items.push({
          videoId,
          impressions,
          ctrPct,
          sourcePage: window.location.pathname.slice(0, 64)
        });
      }
    }
    return items.slice(0, 50);
  }

  function extractStudioMetricsFromDom() {
    const bulkRows = extractStudioTableMetrics();
    if (bulkRows.length >= 2) {
      return bulkRows;
    }

    const pathMatch = window.location.pathname.match(/\/video\/([A-Za-z0-9_-]{6,20})/);
    const videoId = pathMatch ? pathMatch[1] : '__channel__';
    const text = document.body?.innerText || '';

    let impressions = 0;
    const impMatch = text.match(/Impressions\s*\n?\s*([0-9][0-9.,]*)\s*([KMB])?(?!\s*click)/i);
    if (impMatch) {
      impressions = parseCompactNumber(impMatch[1], impMatch[2]);
    }

    let ctrPct = 0;
    const ctrMatch = text.match(/Impressions\s+click-through\s+rate[\s\S]{0,60}?([0-9]+(?:\.[0-9]+)?)\s*%/i);
    if (ctrMatch) {
      ctrPct = Number(ctrMatch[1] || 0);
    }

    if (impressions > 0 || ctrPct > 0) {
      return [
        {
          videoId,
          impressions,
          ctrPct,
          sourcePage: window.location.pathname.slice(0, 64)
        }
      ];
    }

    return bulkRows;
  }

  function findStudioTitleText() {
    const titleBox =
      document.querySelector('#title-textarea #textbox') ||
      document.querySelector('ytcp-social-suggestions-textbox[id*="title"] #textbox') ||
      document.querySelector('[aria-label*="Add a title" i]');
    return (titleBox?.textContent || '').trim();
  }

  function findStudioDescriptionText() {
    const descBox =
      document.querySelector('#description-textarea #textbox') ||
      document.querySelector('ytcp-social-suggestions-textbox[id*="description"] #textbox') ||
      document.querySelector('[aria-label*="Tell viewers about your video" i]');
    return (descBox?.textContent || '').trim();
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
            ? `Title ${len}c · Truncates`
            : `Title ${len}c · Short`;
      bar.appendChild(createBadge(status, label));
    }

    const liveDesc = findStudioDescriptionText();
    if (liveDesc || liveTitle) {
      const descLen = liveDesc.length;
      const descStatus = descLen >= 150 ? 'good' : descLen >= 40 ? 'fix' : 'problem';
      bar.appendChild(createBadge(descStatus, `Desc ${descLen}c`));

      const hasChapters = /\b0?0:00\b/.test(liveDesc);
      bar.appendChild(
        createBadge(hasChapters ? 'good' : 'fix', hasChapters ? 'Chapters 00:00' : 'Add 00:00')
      );
    }

    const syncBtn = document.createElement('button');
    syncBtn.type = 'button';
    syncBtn.className = 'youlyx-ext-action';
    syncBtn.textContent = 'Sync Studio CTR Locally';
    syncBtn.addEventListener('click', async () => {
      const items = extractStudioMetricsFromDom();
      if (!items || items.length === 0) {
        syncBtn.textContent = 'Open Reach tab or Table first';
        setTimeout(() => {
          syncBtn.textContent = 'Sync Studio CTR Locally';
        }, 2400);
        return;
      }
      syncBtn.disabled = true;
      syncBtn.textContent = `Syncing ${items.length}...`;
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'YOULYX_STUDIO_SYNC',
          payload: { items }
        });
        if (res?.ok) {
          const first = items[0];
          syncBtn.textContent =
            items.length > 1
              ? `Bulk synced ${items.length} videos`
              : `Synced ${first.ctrPct > 0 ? `${first.ctrPct}% CTR` : `${first.impressions} imp`}`;
        } else {
          syncBtn.textContent = res?.error || 'Pair in Side Panel';
        }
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

    scheduleFeedScan(500);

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
    const observer = new MutationObserver(() => scheduleFeedScan(600));
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    window.addEventListener('yt-navigate-finish', () => setTimeout(updateOverlay, 350));
    window.addEventListener('popstate', () => setTimeout(updateOverlay, 350));
    setTimeout(updateOverlay, 400);
  }
})();
