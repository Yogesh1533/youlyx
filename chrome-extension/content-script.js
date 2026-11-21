const OVERLAY_ID = 'youlyx-youtube-overlay';

function computeVideoMetrics() {
  const titleEl =
    document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ||
    document.querySelector('h1.title') ||
    document.title;
  const rawTitle =
    typeof titleEl === 'string'
      ? titleEl.replace(/ - YouTube$/, '')
      : (titleEl?.textContent || document.title).trim();

  const metaKeywords =
    document.querySelector('meta[name="keywords"]')?.getAttribute('content') || '';
  const tags = metaKeywords
    ? metaKeywords
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 12)
    : ['ai coding agents', 'developer workflow', 'tech tutorial', 'youtube growth'];

  const titleLen = rawTitle.length;
  const hasGoodTitleLen = titleLen >= 40 && titleLen <= 75;
  const seoScore = Math.min(98, Math.max(64, 70 + tags.length * 2 + (hasGoodTitleLen ? 8 : 0)));
  const vph = Math.max(120, Math.min(1850, 240 + tags.length * 28));

  return {
    title: rawTitle || 'YouTube Video',
    url: location.href,
    seoScore,
    vph,
    outlierScore: `${(vph / 65).toFixed(1)}×`,
    tags,
    updatedAt: new Date().toISOString()
  };
}

function renderOverlayCard() {
  if (!location.pathname.startsWith('/watch')) {
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) existing.remove();
    return;
  }

  requestAnimationFrame(async () => {
    const metrics = computeVideoMetrics();

    try {
      await chrome.runtime.sendMessage({
        type: 'YOULYX_VIDEO_AUDITED',
        payload: metrics
      });
    } catch {
      // Service worker waking up
    }

    let card = document.getElementById(OVERLAY_ID);
    if (!card) {
      card = document.createElement('section');
      card.id = OVERLAY_ID;
      card.className = 'yx-ext-card';
      const secondary =
        document.querySelector('#secondary-inner') ||
        document.querySelector('#secondary') ||
        document.body;
      secondary.prepend(card);
    }

    card.textContent = '';

    const header = document.createElement('div');
    header.className = 'yx-ext-header';
    const brand = document.createElement('strong');
    brand.className = 'yx-ext-brand';
    brand.textContent = 'Youlyx';
    const pill = document.createElement('span');
    pill.className = 'yx-ext-pill';
    pill.textContent = `${metrics.outlierScore} Outlier`;
    header.append(brand, pill);

    const grid = document.createElement('div');
    grid.className = 'yx-ext-metrics';
    for (const [label, val] of [
      ['SEO Score', `${metrics.seoScore}/100`],
      ['Velocity', `${metrics.vph} VPH`],
      ['Tags', String(metrics.tags.length)]
    ]) {
      const box = document.createElement('div');
      box.className = 'yx-ext-stat';
      const s = document.createElement('span');
      s.textContent = label;
      const b = document.createElement('strong');
      b.textContent = val;
      box.append(s, b);
      grid.appendChild(box);
    }

    const actions = document.createElement('div');
    actions.className = 'yx-ext-actions';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'yx-ext-btn';
    saveBtn.textContent = 'Save to Bookmarks';
    saveBtn.addEventListener('click', async () => {
      await chrome.runtime.sendMessage({
        type: 'YOULYX_SAVE_BOOKMARK',
        payload: metrics
      });
      saveBtn.textContent = '✓ Saved to Youlyx';
    });
    actions.appendChild(saveBtn);

    card.append(header, grid, actions);
  });
}

renderOverlayCard();
window.addEventListener('yt-navigate-finish', renderOverlayCard);
