import { SocialOutliersAdapter } from '../providers/step10-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const socialOutliersState = {
  platform: 'All',
  query: '',
  savedIds: new Set(['soc-1']),
  items: SocialOutliersAdapter.getItems()
};

function platformBadgeClass(platform) {
  if (platform === 'TikTok') return 'yx-badge-good';
  if (platform === 'Instagram') return 'yx-badge-fix';
  return 'yx-badge-info';
}

export function renderSocialOutliersView() {
  const all = socialOutliersState.items;
  const soundsCount = all.filter((i) => i.platform === 'Sounds').length;
  const savedCount = socialOutliersState.savedIds.size;
  const q = socialOutliersState.query.trim().toLowerCase();

  const filtered = all.filter((i) => {
    if (socialOutliersState.platform === 'Saved') {
      if (!socialOutliersState.savedIds.has(i.id)) return false;
    } else if (socialOutliersState.platform !== 'All' && i.platform !== socialOutliersState.platform) {
      return false;
    }
    if (q) {
      const hay = `${i.title} ${i.handle} ${i.hook} ${i.sound}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="Social outlier metrics">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">TOP MULTIPLIER</span>
          <span class="yx-badge yx-badge-good">Breakout</span>
        </div>
        <div class="yx-s10-kpi-val">9.4×</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="social-set-platform" data-payload="${socialOutliersState.platform === 'TikTok' ? 'All' : 'TikTok'}">
            <span>${socialOutliersState.platform === 'TikTok' ? 'Show All' : 'Filter TikTok'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">RISING SOUNDS</span>
          <span class="yx-badge yx-badge-info">Early Wave</span>
        </div>
        <div class="yx-s10-kpi-val">${soundsCount} tracks</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="social-set-platform" data-payload="${socialOutliersState.platform === 'Sounds' ? 'All' : 'Sounds'}">
            <span>${socialOutliersState.platform === 'Sounds' ? 'Show All' : 'Filter Sounds'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">SAVED HOOKS</span>
          <span class="yx-badge yx-badge-good">Ready</span>
        </div>
        <div class="yx-s10-kpi-val">${savedCount} saved</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="social-set-platform" data-payload="${socialOutliersState.platform === 'Saved' ? 'All' : 'Saved'}">
            <span>${socialOutliersState.platform === 'Saved' ? 'Show All' : 'Filter Saved'}</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const controlsHtml = `
    <section class="yx-s10-toolbar" aria-label="Social outlier filters">
      <div class="yx-s10-toolbar-group">
        ${['All', 'TikTok', 'Instagram', 'Sounds', 'Saved']
          .map(
            (plat) => `
          <button
            type="button"
            class="yx-kw-chip ${socialOutliersState.platform === plat ? 'is-active' : ''}"
            data-action="social-set-platform"
            data-payload="${plat}"
          >
            ${plat}
          </button>
        `
          )
          .join('')}
        <input
          id="yx-soc-search"
          type="search"
          class="yx-kw-input yx-s10-input"
          value="${sanitizeText(socialOutliersState.query)}"
          placeholder="Search hooks, handles, or sounds..."
          aria-label="Search social outliers"
        />
      </div>
      <button type="button" class="yx-btn-primary" data-action="social-draft-crosspost">
        ${icon('calendar-clock', { size: 15 })}
        <span>Draft Cross-post</span>
      </button>
    </section>
  `;

  const gridHtml = filtered.length
    ? `
    <section class="yx-s10-grid-3" aria-label="Social outliers feed">
      ${filtered
        .map((item) => {
          const isSaved = socialOutliersState.savedIds.has(item.id);
          return `
        <article class="yx-card yx-s10-card">
          <div class="yx-s10-card-top">
            <span class="yx-eyebrow">${sanitizeText(item.metric)}</span>
            <span class="yx-badge ${platformBadgeClass(item.platform)}">${sanitizeText(item.platform)}</span>
          </div>
          <h3 class="yx-s10-title">${sanitizeText(item.title)}</h3>
          <p class="yx-s10-meta">${sanitizeText(item.handle)} · ${sanitizeText(item.reason)}</p>
          <div class="yx-s10-card-foot">
            <button
              type="button"
              class="yx-btn-ghost"
              data-action="social-toggle-save"
              data-payload="${sanitizeText(item.id)}"
            >
              ${icon('bookmark', { size: 15 })}
              <span>${isSaved ? 'Saved' : 'Save'}</span>
            </button>
          </div>
        </article>
      `;
        })
        .join('')}
    </section>
  `
    : `
    <section class="yx-card yx-s10-card">
      <h3 class="yx-s10-title">No social outliers match</h3>
      <button type="button" class="yx-btn-ghost" data-action="social-reset">Reset Filters</button>
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${controlsHtml}${gridHtml}</div>`;
}

export async function handleSocialOutliersAction(act, payload, ctx) {
  if (act === 'social-set-platform') {
    socialOutliersState.platform = payload || 'All';
    ctx.renderStage();
  } else if (act === 'social-reset') {
    socialOutliersState.platform = 'All';
    socialOutliersState.query = '';
    ctx.renderStage();
  } else if (act === 'social-toggle-save') {
    if (socialOutliersState.savedIds.has(payload)) {
      socialOutliersState.savedIds.delete(payload);
      ctx.showToast('Removed from saved hooks.');
    } else {
      socialOutliersState.savedIds.add(payload);
      ctx.showToast('Saved hook to Bookmarks.');
    }
    ctx.renderStage();
  } else if (act === 'social-draft-crosspost') {
    const picked =
      socialOutliersState.items.find((i) => socialOutliersState.savedIds.has(i.id)) ||
      socialOutliersState.items[0];
    ctx.openSchedulerDraft(picked ? picked.hook : '');
  }
}

export function wireSocialOutliersInputs(container, renderStage) {
  const searchEl = container.querySelector('#yx-soc-search');
  if (searchEl) {
    searchEl.addEventListener('input', (e) => {
      const caret = e.target.selectionStart ?? e.target.value.length;
      socialOutliersState.query = e.target.value;
      renderStage();
      const refreshed = document.getElementById('yx-soc-search');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(caret, caret);
      }
    });
  }
}
