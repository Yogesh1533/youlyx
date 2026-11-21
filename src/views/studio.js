import { STEP10_VIDEOS, StudioAdapter } from '../providers/step10-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const studioState = {
  videoId: 'all',
  typeFilter: 'All',
  statusFilter: 'All',
  queueVideoId: 'vid-mcp-guide',
  queueType: 'Shorts Clip',
  assets: StudioAdapter.getInitialAssets()
};

function statusBadgeClass(status) {
  if (status === 'Ready') return 'yx-badge-good';
  if (status === 'Rendering') return 'yx-badge-fix';
  return 'yx-badge-info';
}

export function renderStudioView() {
  const all = studioState.assets;
  const activeCount = all.filter((a) => a.status !== 'Ready').length;
  const readyCount = all.filter((a) => a.status === 'Ready').length;
  const clipsCount = all.filter((a) => a.type === 'Shorts Clip').length;

  const filtered = all.filter((a) => {
    if (studioState.videoId !== 'all' && a.videoId !== studioState.videoId) return false;
    if (studioState.typeFilter !== 'All' && a.type !== studioState.typeFilter) return false;
    if (studioState.statusFilter !== 'All' && a.status !== studioState.statusFilter) return false;
    return true;
  });

  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="Studio queue metrics">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">ACTIVE QUEUE</span>
          <span class="yx-badge ${activeCount > 0 ? 'yx-badge-fix' : 'yx-badge-good'}">${activeCount > 0 ? 'Running' : 'Clear'}</span>
        </div>
        <div class="yx-s10-kpi-val">${activeCount} jobs</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="studio-advance-all">
            ${icon('zap', { size: 15 })}
            <span>Advance All</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">READY ASSETS</span>
          <span class="yx-badge yx-badge-good">Approved</span>
        </div>
        <div class="yx-s10-kpi-val">${readyCount} ready</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="studio-filter-status" data-payload="${studioState.statusFilter === 'Ready' ? 'All' : 'Ready'}">
            <span>${studioState.statusFilter === 'Ready' ? 'Show All' : 'Filter Ready'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">CLIPS QUEUED</span>
          <span class="yx-badge yx-badge-info">Shorts Ready</span>
        </div>
        <div class="yx-s10-kpi-val">${clipsCount} clips</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="studio-set-type" data-payload="${studioState.typeFilter === 'Shorts Clip' ? 'All' : 'Shorts Clip'}">
            <span>${studioState.typeFilter === 'Shorts Clip' ? 'All Types' : 'Filter Clips'}</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const controlsHtml = `
    <section class="yx-s10-toolbar" aria-label="Studio filter and queue controls">
      <div class="yx-s10-toolbar-group">
        <select id="yx-studio-video" class="yx-an-select" aria-label="Filter assets by video">
          <option value="all" ${studioState.videoId === 'all' ? 'selected' : ''}>All Videos</option>
          ${STEP10_VIDEOS.map(
            (v) => `<option value="${sanitizeText(v.id)}" ${studioState.videoId === v.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
          ).join('')}
        </select>
        ${StudioAdapter.TYPES.map(
          (t) => `
          <button
            type="button"
            class="yx-kw-chip ${studioState.typeFilter === t ? 'is-active' : ''}"
            data-action="studio-set-type"
            data-payload="${sanitizeText(t)}"
          >
            ${sanitizeText(t)}
          </button>
        `
        ).join('')}
      </div>
      <button type="button" class="yx-btn-primary" data-action="studio-queue-asset">
        ${icon('plus', { size: 15 })}
        <span>Queue Asset</span>
      </button>
    </section>
  `;

  const gridHtml = filtered.length
    ? `
    <section class="yx-s10-grid-3" aria-label="Studio assets">
      ${filtered
        .map(
          (item) => `
        <article class="yx-card yx-s10-card">
          <div class="yx-s10-card-top">
            <span class="yx-eyebrow">${sanitizeText(item.spec)}</span>
            <span class="yx-badge ${statusBadgeClass(item.status)}">${sanitizeText(item.status)}</span>
          </div>
          <h3 class="yx-s10-title">${sanitizeText(item.title)}</h3>
          <p class="yx-s10-meta">${sanitizeText(item.type)} · ${sanitizeText(item.videoTitle)}</p>
          <div class="yx-s10-card-foot">
            ${
              item.status === 'Ready'
                ? `<button type="button" class="yx-btn-ghost" data-action="studio-copy-cue" data-payload="${sanitizeText(item.id)}">
                    ${icon('copy', { size: 15 })}
                    <span>Copy Cue</span>
                  </button>`
                : `<button type="button" class="yx-btn-ghost" data-action="studio-mark-ready" data-payload="${sanitizeText(item.id)}">
                    ${icon('check', { size: 15 })}
                    <span>Mark Ready</span>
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
      <h3 class="yx-s10-title">No assets match active filters</h3>
      <button type="button" class="yx-btn-ghost" data-action="studio-reset-filters">Reset Filters</button>
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${controlsHtml}${gridHtml}</div>`;
}

export async function handleStudioAction(act, payload, ctx) {
  if (act === 'studio-set-type') {
    studioState.typeFilter = payload || 'All';
    if (payload && payload !== 'All') studioState.queueType = payload;
    ctx.renderStage();
  } else if (act === 'studio-filter-status') {
    studioState.statusFilter = payload || 'All';
    ctx.renderStage();
  } else if (act === 'studio-reset-filters') {
    studioState.videoId = 'all';
    studioState.typeFilter = 'All';
    studioState.statusFilter = 'All';
    ctx.renderStage();
  } else if (act === 'studio-advance-all') {
    studioState.assets.forEach((a) => {
      if (a.status === 'Queued') a.status = 'Rendering';
      else if (a.status === 'Rendering') a.status = 'Ready';
    });
    ctx.renderStage();
    ctx.showToast('Advanced studio render queue.');
  } else if (act === 'studio-mark-ready') {
    const asset = studioState.assets.find((a) => a.id === payload);
    if (asset) {
      asset.status = 'Ready';
      ctx.renderStage();
      ctx.showToast('Asset marked ready.');
    }
  } else if (act === 'studio-copy-cue') {
    const asset = studioState.assets.find((a) => a.id === payload);
    if (asset) {
      await ctx.copyText(`${asset.title} (${asset.spec}) — ${asset.videoTitle}`, 'Copied');
    }
  } else if (act === 'studio-queue-asset') {
    const targetVideoId = studioState.videoId !== 'all' ? studioState.videoId : studioState.queueVideoId;
    const vid = STEP10_VIDEOS.find((v) => v.id === targetVideoId) || STEP10_VIDEOS[0];
    const type = studioState.typeFilter !== 'All' ? studioState.typeFilter : studioState.queueType;
    const nextIdx = studioState.assets.length + 1;
    studioState.assets.unshift({
      id: `st-${nextIdx}`,
      videoId: vid.id,
      videoTitle: vid.title,
      type,
      title: `${type} Cut #${nextIdx}`,
      spec: type === 'Shorts Clip' ? '00:45 · 9:16' : '00:20 · Draft',
      status: 'Queued'
    });
    studioState.statusFilter = 'All';
    ctx.renderStage();
    ctx.showToast(`Queued ${type} in Demo Mode.`);
  }
}

export function wireStudioInputs(container, renderStage) {
  const vidSel = container.querySelector('#yx-studio-video');
  if (vidSel) {
    vidSel.addEventListener('change', (e) => {
      studioState.videoId = e.target.value || 'all';
      renderStage();
    });
  }
}
