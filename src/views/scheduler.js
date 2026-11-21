import { SchedulerAdapter } from '../providers/step10-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const schedulerState = {
  filter: 'All',
  accountsOpen: false,
  selectedPlatforms: new Set(['YouTube Shorts', 'TikTok']),
  caption: 'Watch Claude read my local database with zero cloud keys.',
  slot: 'Next peak window',
  posts: SchedulerAdapter.getInitialPosts()
};

export function renderSchedulerView(ctx) {
  const handoffCaption = ctx?.consumeSchedulerDraft?.();
  if (handoffCaption) {
    schedulerState.caption = handoffCaption;
  }

  const all = schedulerState.posts;
  const scheduledCount = all.filter((p) => p.status === 'Scheduled').length;
  const draftsCount = all.filter((p) => p.status === 'Draft').length;
  const accounts = SchedulerAdapter.getAccounts();

  const filtered = all.filter((p) => {
    if (schedulerState.filter === 'Scheduled') return p.status === 'Scheduled';
    if (schedulerState.filter === 'Draft') return p.status === 'Draft';
    return true;
  });

  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="Scheduler overview metrics">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">SCHEDULED</span>
          <span class="yx-badge yx-badge-good">Demo Queue</span>
        </div>
        <div class="yx-s10-kpi-val">${scheduledCount} posts</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="scheduler-set-filter" data-payload="${schedulerState.filter === 'Scheduled' ? 'All' : 'Scheduled'}">
            <span>${schedulerState.filter === 'Scheduled' ? 'Show All' : 'Filter Scheduled'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">ACCOUNTS</span>
          <span class="yx-badge yx-badge-info">Demo Mode</span>
        </div>
        <div class="yx-s10-kpi-val">${accounts.length} linked</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="scheduler-toggle-accounts">
            <span>${schedulerState.accountsOpen ? 'Hide Accounts' : 'View Accounts'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">DRAFTS</span>
          <span class="yx-badge yx-badge-fix">Pending</span>
        </div>
        <div class="yx-s10-kpi-val">${draftsCount} drafts</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="scheduler-set-filter" data-payload="${schedulerState.filter === 'Draft' ? 'All' : 'Draft'}">
            <span>${schedulerState.filter === 'Draft' ? 'Show All' : 'Filter Drafts'}</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const composerHtml = `
    <section class="yx-card yx-s10-inline-form" aria-label="Cross-post draft composer">
      <div class="yx-s10-card-top">
        <span class="yx-eyebrow">DRAFT &amp; SCHEDULE (DEMO MODE)</span>
        <span class="yx-badge yx-badge-info">Simulated Queue</span>
      </div>
      <div class="yx-s10-toolbar-group">
        ${SchedulerAdapter.PLATFORMS.map((plat) => {
          const active = schedulerState.selectedPlatforms.has(plat);
          return `
            <button
              type="button"
              class="yx-kw-chip ${active ? 'is-active' : ''}"
              data-action="scheduler-toggle-platform"
              data-payload="${sanitizeText(plat)}"
            >
              ${sanitizeText(plat)}
            </button>
          `;
        }).join('')}
      </div>
      <textarea
        id="yx-sch-caption"
        class="yx-seo-textarea"
        rows="2"
        placeholder="Write a short cross-post hook..."
        aria-label="Cross-post caption"
      >${sanitizeText(schedulerState.caption)}</textarea>
      <div class="yx-s10-toolbar">
        <select id="yx-sch-slot" class="yx-an-select" aria-label="Schedule slot">
          ${SchedulerAdapter.SLOTS.map(
            (slot) => `<option value="${sanitizeText(slot)}" ${schedulerState.slot === slot ? 'selected' : ''}>${sanitizeText(slot)}</option>`
          ).join('')}
        </select>
        <button type="button" class="yx-btn-primary" data-action="scheduler-create">
          ${icon('calendar-clock', { size: 15 })}
          <span>Schedule (Demo)</span>
        </button>
      </div>
    </section>
  `;

  const accountsHtml = `
    <details id="yx-sch-accounts-details" class="yx-card yx-s10-details" ${schedulerState.accountsOpen ? 'open' : ''}>
      <summary>
        <span class="yx-s10-title">Connected Accounts (${accounts.length})</span>
        <span class="yx-link-quiet">${schedulerState.accountsOpen ? 'Hide' : 'Inspect'}</span>
      </summary>
      <div class="yx-s10-details-body">
        <div class="yx-s10-grid-3" style="padding-top:16px">
          ${accounts
            .map(
              (acc) => `
            <article class="yx-card yx-s10-card">
              <div class="yx-s10-card-top">
                <span class="yx-eyebrow">${sanitizeText(acc.platform)}</span>
                <span class="yx-badge yx-badge-good">${sanitizeText(acc.status)}</span>
              </div>
              <p class="yx-s10-title">${sanitizeText(acc.handle)}</p>
            </article>
          `
            )
            .join('')}
        </div>
      </div>
    </details>
  `;

  const queueHtml = `
    <section class="yx-s10-grid-3" aria-label="Cross-post queue">
      ${filtered
        .map(
          (post) => `
        <article class="yx-card yx-s10-card">
          <div class="yx-s10-card-top">
            <span class="yx-eyebrow">${sanitizeText(post.slot)}</span>
            <span class="yx-badge ${post.status === 'Scheduled' ? 'yx-badge-good' : 'yx-badge-fix'}">${sanitizeText(post.status)}</span>
          </div>
          <h3 class="yx-s10-title">${sanitizeText(post.caption)}</h3>
          <p class="yx-s10-meta">${sanitizeText(post.platforms.join(' · '))}</p>
          <div class="yx-s10-card-foot">
            <button
              type="button"
              class="yx-btn-ghost"
              data-action="scheduler-toggle-status"
              data-payload="${sanitizeText(post.id)}"
            >
              <span>${post.status === 'Scheduled' ? 'Move to Draft' : 'Queue Post'}</span>
            </button>
          </div>
        </article>
      `
        )
        .join('')}
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${composerHtml}${accountsHtml}${queueHtml}</div>`;
}

export async function handleSchedulerAction(act, payload, ctx) {
  if (act === 'scheduler-set-filter') {
    schedulerState.filter = payload || 'All';
    ctx.renderStage();
  } else if (act === 'scheduler-toggle-accounts') {
    schedulerState.accountsOpen = !schedulerState.accountsOpen;
    ctx.renderStage();
  } else if (act === 'scheduler-toggle-platform') {
    if (schedulerState.selectedPlatforms.has(payload)) {
      if (schedulerState.selectedPlatforms.size > 1) {
        schedulerState.selectedPlatforms.delete(payload);
      }
    } else {
      schedulerState.selectedPlatforms.add(payload);
    }
    ctx.renderStage();
  } else if (act === 'scheduler-create') {
    const caption = schedulerState.caption.trim();
    if (!caption) {
      ctx.showToast('Enter a caption first.');
      return;
    }
    const status = schedulerState.slot === 'Save as draft' ? 'Draft' : 'Scheduled';
    schedulerState.posts.unshift({
      id: `sch-${schedulerState.posts.length + 1}`,
      platforms: Array.from(schedulerState.selectedPlatforms),
      caption,
      slot: schedulerState.slot,
      status
    });
    schedulerState.filter = 'All';
    ctx.renderStage();
    ctx.showToast(`${status} in Demo Mode.`);
  } else if (act === 'scheduler-toggle-status') {
    const post = schedulerState.posts.find((p) => p.id === payload);
    if (post) {
      post.status = post.status === 'Scheduled' ? 'Draft' : 'Scheduled';
      post.slot = post.status === 'Draft' ? 'Save as draft' : 'Next peak window';
      ctx.renderStage();
      ctx.showToast(`Moved to ${post.status}.`);
    }
  }
}

export function wireSchedulerInputs(container) {
  const capEl = container.querySelector('#yx-sch-caption');
  if (capEl) {
    capEl.addEventListener('input', () => {
      schedulerState.caption = capEl.value;
    });
  }
  const slotEl = container.querySelector('#yx-sch-slot');
  if (slotEl) {
    slotEl.addEventListener('change', (e) => {
      schedulerState.slot = e.target.value;
    });
  }
  const accEl = container.querySelector('#yx-sch-accounts-details');
  if (accEl) {
    accEl.addEventListener('toggle', () => {
      schedulerState.accountsOpen = accEl.open;
    });
  }
}
