import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const bookmarksState = {
  category: 'All',
  query: '',
  manageMode: false,
  addOpen: false,
  draftTitle: '',
  draftCategory: 'Ideas',
  customItems: [
    {
      id: 'bm-custom-1',
      sourceType: 'custom',
      sourceId: 'bm-custom-1',
      category: 'Videos',
      metric: '7.2% CTR',
      title: 'Local AI Agents Benchmark Notes',
      meta: 'Custom note',
      route: 'video-seo'
    }
  ]
};

const FALLBACK_VIDEOS = {
  'out-1': { title: 'I Replaced Cloud Copilots With Local AI Agents', metric: '11.4× Outlier', route: 'outliers' },
  'out-2': { title: 'MCP Architecture Explained for AI Engineers', metric: '5.2× Outlier', route: 'outliers' },
  'tr-1': { title: 'Best Local Coding Models on M4 Max', metric: '1.1K VPH', route: 'trending' }
};

const FALLBACK_IDEAS = {
  'idea-1': { title: 'Build an MCP Server in Python in 10 Minutes', metric: '95 Score' },
  'idea-2': { title: 'Local AI Agents vs Cloud Copilots: 24-Hour Repo Test', metric: '92 Score' }
};

function categoryBadgeClass(cat) {
  if (cat === 'Keywords') return 'yx-badge-good';
  if (cat === 'Videos') return 'yx-badge-info';
  if (cat === 'Ideas') return 'yx-badge-fix';
  return 'yx-badge-good';
}

function collectAllBookmarks(ctx) {
  const items = [];

  for (const term of ctx.keywordsSavedTerms || []) {
    items.push({
      id: `kw:${term}`,
      sourceType: 'keyword',
      sourceId: term,
      category: 'Keywords',
      metric: 'Saved Keyword',
      title: term,
      meta: 'Keywords Explorer',
      route: 'keywords'
    });
  }

  const allVideos = [...(ctx.outliersList || []), ...(ctx.trendingList || [])];
  for (const vidId of ctx.savedVideoIds || []) {
    const found = allVideos.find((v) => v.id === vidId) || FALLBACK_VIDEOS[vidId];
    items.push({
      id: `vid:${vidId}`,
      sourceType: 'video',
      sourceId: vidId,
      category: 'Videos',
      metric: found?.multiplier || found?.metric || 'Saved Video',
      title: found?.title || `Video ${vidId}`,
      meta: found?.channel ? `${found.channel} · Outliers` : 'Outliers & Trending',
      route: found?.route || 'outliers'
    });
  }

  for (const ideaId of ctx.ideasSavedIds || []) {
    const found = (ctx.ideasList || []).find((i) => i.id === ideaId) || FALLBACK_IDEAS[ideaId];
    items.push({
      id: `idea:${ideaId}`,
      sourceType: 'idea',
      sourceId: ideaId,
      category: 'Ideas',
      metric: found?.score ? `${found.score} Score` : found?.metric || 'Saved Idea',
      title: found?.title || `Idea ${ideaId}`,
      meta: 'Daily Ideas',
      route: 'ideas'
    });
  }

  for (const socId of ctx.socialSavedIds || []) {
    const found = (ctx.socialItems || []).find((s) => s.id === socId);
    if (found) {
      items.push({
        id: `soc:${socId}`,
        sourceType: 'social',
        sourceId: socId,
        category: 'Social',
        metric: found.metric,
        title: found.title,
        meta: `${found.platform} · ${found.handle}`,
        route: 'social-outliers'
      });
    }
  }

  for (const custom of bookmarksState.customItems) {
    items.push(custom);
  }

  return items;
}

export function renderBookmarksView(ctx) {
  const all = collectAllBookmarks(ctx);
  const researchCount = all.filter((i) => i.category === 'Keywords' || i.category === 'Ideas').length;
  const mediaCount = all.filter((i) => i.category === 'Videos' || i.category === 'Social').length;
  const q = bookmarksState.query.trim().toLowerCase();

  const filtered = all.filter((item) => {
    if (bookmarksState.category !== 'All' && item.category !== bookmarksState.category) return false;
    if (q && !`${item.title} ${item.category} ${item.meta}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="Bookmarks overview">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">SAVED ITEMS</span>
          <span class="yx-badge yx-badge-good">Synced</span>
        </div>
        <div class="yx-s10-kpi-val">${all.length} total</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="bookmarks-set-category" data-payload="All">
            <span>Show All</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">RESEARCH</span>
          <span class="yx-badge yx-badge-info">Keywords + Ideas</span>
        </div>
        <div class="yx-s10-kpi-val">${researchCount} items</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="bookmarks-set-category" data-payload="${bookmarksState.category === 'Keywords' ? 'All' : 'Keywords'}">
            <span>${bookmarksState.category === 'Keywords' ? 'Show All' : 'Filter Keywords'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">MEDIA &amp; SOCIAL</span>
          <span class="yx-badge yx-badge-fix">Outliers + Hooks</span>
        </div>
        <div class="yx-s10-kpi-val">${mediaCount} items</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="bookmarks-set-category" data-payload="${bookmarksState.category === 'Social' ? 'All' : 'Social'}">
            <span>${bookmarksState.category === 'Social' ? 'Show All' : 'Filter Social'}</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const controlsHtml = `
    <section class="yx-s10-toolbar" aria-label="Bookmarks filters">
      <div class="yx-s10-toolbar-group">
        ${['All', 'Keywords', 'Videos', 'Ideas', 'Social']
          .map(
            (cat) => `
          <button
            type="button"
            class="yx-kw-chip ${bookmarksState.category === cat ? 'is-active' : ''}"
            data-action="bookmarks-set-category"
            data-payload="${cat}"
          >
            ${cat}
          </button>
        `
          )
          .join('')}
        <input
          id="yx-bm-search"
          type="search"
          class="yx-kw-input yx-s10-input"
          value="${sanitizeText(bookmarksState.query)}"
          placeholder="Search saved keywords, videos, hooks..."
          aria-label="Search bookmarks"
        />
        <button type="button" class="yx-btn-ghost" data-action="bookmarks-toggle-manage">
          <span>${bookmarksState.manageMode ? 'Done' : 'Manage'}</span>
        </button>
      </div>
      ${
        bookmarksState.addOpen
          ? `<button type="button" class="yx-btn-ghost" data-action="bookmarks-toggle-add">Cancel</button>`
          : `<button type="button" class="yx-btn-primary" data-action="bookmarks-toggle-add">
              ${icon('plus', { size: 15 })}
              <span>Add Bookmark</span>
            </button>`
      }
    </section>
  `;

  const addFormHtml = bookmarksState.addOpen
    ? `
    <section class="yx-card yx-s10-inline-form" aria-label="Save quick bookmark">
      <div class="yx-s10-grid-2">
        <input
          id="yx-bm-draft-title"
          type="text"
          class="yx-kw-input"
          value="${sanitizeText(bookmarksState.draftTitle)}"
          placeholder="Bookmark title or keyword note..."
          aria-label="Bookmark title"
        />
        <select id="yx-bm-draft-cat" class="yx-an-select" aria-label="Bookmark category">
          ${['Ideas', 'Keywords', 'Videos', 'Social']
            .map((c) => `<option value="${c}" ${bookmarksState.draftCategory === c ? 'selected' : ''}>${c}</option>`)
            .join('')}
        </select>
      </div>
      <div class="yx-s10-card-foot">
        <span class="yx-s10-meta">Saved locally in your Library.</span>
        <button type="button" class="yx-btn-primary" data-action="bookmarks-save-new">
          ${icon('bookmark', { size: 15 })}
          <span>Save Bookmark</span>
        </button>
      </div>
    </section>
  `
    : '';

  const gridHtml = filtered.length
    ? `
    <section class="yx-s10-grid-3" aria-label="Saved bookmarks">
      ${filtered
        .map(
          (item) => `
        <article class="yx-card yx-s10-card">
          <div class="yx-s10-card-top">
            <span class="yx-eyebrow">${sanitizeText(item.metric)}</span>
            <span class="yx-badge ${categoryBadgeClass(item.category)}">${sanitizeText(item.category)}</span>
          </div>
          <h3 class="yx-s10-title">${sanitizeText(item.title)}</h3>
          <p class="yx-s10-meta">${sanitizeText(item.meta)}</p>
          <div class="yx-s10-card-foot">
            ${
              bookmarksState.manageMode
                ? `<button type="button" class="yx-btn-ghost" data-action="bookmarks-remove" data-payload="${sanitizeText(item.id)}">
                    <span>Remove</span>
                  </button>`
                : `<button type="button" class="yx-btn-ghost" data-action="bookmarks-open" data-payload="${sanitizeText(item.id)}">
                    <span>Open →</span>
                  </button>`
            }
          </div>
        </article>
      `
        )
        .join('')}
    </section>
  `
    : `
    <section class="yx-card yx-s10-card">
      <h3 class="yx-s10-title">No bookmarks match filters</h3>
      <button type="button" class="yx-btn-ghost" data-action="bookmarks-reset">Reset Filters</button>
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${controlsHtml}${addFormHtml}${gridHtml}</div>`;
}

export async function handleBookmarksAction(act, payload, ctx) {
  if (act === 'bookmarks-set-category') {
    bookmarksState.category = payload || 'All';
    ctx.renderStage();
  } else if (act === 'bookmarks-reset') {
    bookmarksState.category = 'All';
    bookmarksState.query = '';
    ctx.renderStage();
  } else if (act === 'bookmarks-toggle-manage') {
    bookmarksState.manageMode = !bookmarksState.manageMode;
    ctx.renderStage();
  } else if (act === 'bookmarks-toggle-add') {
    bookmarksState.addOpen = !bookmarksState.addOpen;
    ctx.renderStage();
  } else if (act === 'bookmarks-save-new') {
    const title = bookmarksState.draftTitle.trim();
    if (!title) {
      ctx.showToast('Enter a bookmark title.');
      return;
    }
    const cat = bookmarksState.draftCategory || 'Ideas';
    const routeMap = { Keywords: 'keywords', Videos: 'outliers', Ideas: 'ideas', Social: 'social-outliers' };
    bookmarksState.customItems.unshift({
      id: `bm-custom-${Date.now().toString(36)}`,
      sourceType: 'custom',
      sourceId: '',
      category: cat,
      metric: 'Custom Note',
      title,
      meta: `Saved to ${cat}`,
      route: routeMap[cat] || 'ideas'
    });
    bookmarksState.draftTitle = '';
    bookmarksState.addOpen = false;
    bookmarksState.category = 'All';
    ctx.renderStage();
    ctx.showToast('Saved to Bookmarks.');
  } else if (act === 'bookmarks-open') {
    const item = collectAllBookmarks(ctx).find((i) => i.id === payload);
    if (!item) return;
    if (item.sourceType === 'keyword') {
      ctx.openKeywordResearch(item.sourceId);
    } else {
      ctx.navigateTo(item.route || 'today');
    }
  } else if (act === 'bookmarks-remove') {
    const item = collectAllBookmarks(ctx).find((i) => i.id === payload);
    if (!item) return;
    if (item.sourceType === 'keyword') ctx.keywordsSavedTerms.delete(item.sourceId);
    else if (item.sourceType === 'video') ctx.savedVideoIds.delete(item.sourceId);
    else if (item.sourceType === 'idea') ctx.ideasSavedIds.delete(item.sourceId);
    else if (item.sourceType === 'social') ctx.socialSavedIds.delete(item.sourceId);
    else bookmarksState.customItems = bookmarksState.customItems.filter((c) => c.id !== item.id);
    ctx.renderStage();
    ctx.showToast('Removed bookmark.');
  }
}

export function wireBookmarksInputs(container, renderStage) {
  const searchEl = container.querySelector('#yx-bm-search');
  if (searchEl) {
    searchEl.addEventListener('input', (e) => {
      const caret = e.target.selectionStart ?? e.target.value.length;
      bookmarksState.query = e.target.value;
      renderStage();
      const refreshed = document.getElementById('yx-bm-search');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(caret, caret);
      }
    });
  }
  const titleEl = container.querySelector('#yx-bm-draft-title');
  if (titleEl) {
    titleEl.addEventListener('input', () => {
      bookmarksState.draftTitle = titleEl.value;
    });
  }
  const catEl = container.querySelector('#yx-bm-draft-cat');
  if (catEl) {
    catEl.addEventListener('change', (e) => {
      bookmarksState.draftCategory = e.target.value;
    });
  }
}
