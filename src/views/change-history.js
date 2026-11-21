import { STEP10_VIDEOS, ChangeHistoryAdapter } from '../providers/step10-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const changeHistoryState = {
  typeFilter: 'All',
  verdictFilter: 'All',
  videoId: 'all',
  logOpen: false,
  draftVideoId: 'vid-mcp-guide',
  draftType: 'Title',
  draftBefore: 'MCP Server Guide',
  draftAfter: 'Build an MCP Server in 10 Minutes',
  logs: ChangeHistoryAdapter.getInitialLogs()
};

function verdictBadgeClass(verdict) {
  if (verdict === 'Lifted') return 'yx-badge-good';
  if (verdict === 'Tracking') return 'yx-badge-fix';
  return 'yx-badge-problem';
}

export function renderChangeHistoryView() {
  const all = changeHistoryState.logs;
  const wins = all.filter((l) => l.verdict === 'Lifted').length;

  const filtered = all.filter((l) => {
    if (changeHistoryState.typeFilter !== 'All' && l.type !== changeHistoryState.typeFilter) return false;
    if (changeHistoryState.verdictFilter !== 'All' && l.verdict !== changeHistoryState.verdictFilter) return false;
    if (changeHistoryState.videoId !== 'all' && l.videoId !== changeHistoryState.videoId) return false;
    return true;
  });

  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="Change history summary">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">WINNING EDITS</span>
          <span class="yx-badge yx-badge-good">+1.4% CTR</span>
        </div>
        <div class="yx-s10-kpi-val">${wins} of ${all.length}</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="history-filter-verdict" data-payload="${changeHistoryState.verdictFilter === 'Lifted' ? 'All' : 'Lifted'}">
            <span>${changeHistoryState.verdictFilter === 'Lifted' ? 'Show All' : 'Filter Wins'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">TOP LIFT</span>
          <span class="yx-badge yx-badge-good">Title Swap</span>
        </div>
        <div class="yx-s10-kpi-val">+2.4% CTR</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="history-set-type" data-payload="${changeHistoryState.typeFilter === 'Title' ? 'All' : 'Title'}">
            <span>${changeHistoryState.typeFilter === 'Title' ? 'Show All' : 'Filter Titles'}</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">TOTAL LOGS</span>
          <span class="yx-badge yx-badge-info">Tracked</span>
        </div>
        <div class="yx-s10-kpi-val">${all.length} edits</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="history-reset">
            <span>Show All</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const controlsHtml = `
    <section class="yx-s10-toolbar" aria-label="Change history filters">
      <div class="yx-s10-toolbar-group">
        ${['All', 'Title', 'Thumbnail', 'SEO', 'Chapters']
          .map(
            (t) => `
          <button
            type="button"
            class="yx-kw-chip ${changeHistoryState.typeFilter === t ? 'is-active' : ''}"
            data-action="history-set-type"
            data-payload="${t}"
          >
            ${t}
          </button>
        `
          )
          .join('')}
        <select id="yx-chg-video" class="yx-an-select" aria-label="Filter change history by video">
          <option value="all" ${changeHistoryState.videoId === 'all' ? 'selected' : ''}>All Videos</option>
          ${STEP10_VIDEOS.map(
            (v) => `<option value="${sanitizeText(v.id)}" ${changeHistoryState.videoId === v.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
          ).join('')}
        </select>
      </div>
      ${
        changeHistoryState.logOpen
          ? `<button type="button" class="yx-btn-ghost" data-action="history-toggle-log">Cancel</button>`
          : `<button type="button" class="yx-btn-primary" data-action="history-toggle-log">
              ${icon('plus', { size: 15 })}
              <span>Log Edit (Demo)</span>
            </button>`
      }
    </section>
  `;

  const logFormHtml = changeHistoryState.logOpen
    ? `
    <section class="yx-card yx-s10-inline-form" aria-label="Log metadata edit">
      <div class="yx-s10-grid-2">
        <select id="yx-chg-draft-video" class="yx-an-select" aria-label="Edited video">
          ${STEP10_VIDEOS.map(
            (v) => `<option value="${sanitizeText(v.id)}" ${changeHistoryState.draftVideoId === v.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
          ).join('')}
        </select>
        <select id="yx-chg-draft-type" class="yx-an-select" aria-label="Edit type">
          ${['Title', 'Thumbnail', 'SEO', 'Chapters']
            .map((tp) => `<option value="${tp}" ${changeHistoryState.draftType === tp ? 'selected' : ''}>${tp}</option>`)
            .join('')}
        </select>
      </div>
      <div class="yx-s10-grid-2">
        <input id="yx-chg-before" type="text" class="yx-kw-input" value="${sanitizeText(changeHistoryState.draftBefore)}" placeholder="Before value" aria-label="Before change" />
        <input id="yx-chg-after" type="text" class="yx-kw-input" value="${sanitizeText(changeHistoryState.draftAfter)}" placeholder="After value" aria-label="After change" />
      </div>
      <div class="yx-s10-card-foot">
        <span class="yx-s10-meta">Logs edit locally in Demo Mode.</span>
        <button type="button" class="yx-btn-primary" data-action="history-save-log">
          ${icon('history', { size: 15 })}
          <span>Save Log (Demo)</span>
        </button>
      </div>
    </section>
  `
    : '';

  const gridHtml = filtered.length
    ? `
    <section class="yx-s10-grid-3" aria-label="Edit log entries">
      ${filtered
        .map(
          (log) => `
        <article class="yx-card yx-s10-card">
          <div class="yx-s10-card-top">
            <span class="yx-eyebrow">${sanitizeText(log.lift)} · ${sanitizeText(log.type)}</span>
            <span class="yx-badge ${verdictBadgeClass(log.verdict)}">${sanitizeText(log.verdict)}</span>
          </div>
          <h3 class="yx-s10-title">${sanitizeText(log.after)}</h3>
          <p class="yx-s10-meta">From: ${sanitizeText(log.before)} · ${sanitizeText(log.when)}</p>
          <div class="yx-s10-card-foot">
            ${
              log.verdict === 'Reverted'
                ? `<button type="button" class="yx-btn-ghost" data-action="history-open-seo" data-payload="${sanitizeText(log.videoId)}">
                    <span>Open Video SEO</span>
                  </button>`
                : `<button type="button" class="yx-btn-ghost" data-action="history-restore" data-payload="${sanitizeText(log.id)}">
                    ${icon('rotate-ccw', { size: 15 })}
                    <span>Restore Draft (Demo)</span>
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
      <h3 class="yx-s10-title">No edit logs match filters</h3>
      <button type="button" class="yx-btn-ghost" data-action="history-reset">Show All</button>
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${controlsHtml}${logFormHtml}${gridHtml}</div>`;
}

export async function handleChangeHistoryAction(act, payload, ctx) {
  if (act === 'history-set-type') {
    changeHistoryState.typeFilter = payload || 'All';
    ctx.renderStage();
  } else if (act === 'history-filter-verdict') {
    changeHistoryState.verdictFilter = payload || 'All';
    ctx.renderStage();
  } else if (act === 'history-reset') {
    changeHistoryState.typeFilter = 'All';
    changeHistoryState.verdictFilter = 'All';
    changeHistoryState.videoId = 'all';
    ctx.renderStage();
  } else if (act === 'history-toggle-log') {
    changeHistoryState.logOpen = !changeHistoryState.logOpen;
    ctx.renderStage();
  } else if (act === 'history-save-log') {
    const after = changeHistoryState.draftAfter.trim();
    const before = changeHistoryState.draftBefore.trim() || 'Previous draft';
    if (!after) {
      ctx.showToast('Enter an after value.');
      return;
    }
    const vid = STEP10_VIDEOS.find((v) => v.id === changeHistoryState.draftVideoId) || STEP10_VIDEOS[0];
    changeHistoryState.logs.unshift({
      id: `chg-${changeHistoryState.logs.length + 1}`,
      videoId: vid.id,
      videoTitle: vid.title,
      type: changeHistoryState.draftType,
      lift: 'Pending',
      verdict: 'Tracking',
      when: 'Just now',
      before,
      after
    });
    changeHistoryState.logOpen = false;
    changeHistoryState.typeFilter = 'All';
    changeHistoryState.verdictFilter = 'All';
    ctx.renderStage();
    ctx.showToast('Logged edit in Demo Mode.');
  } else if (act === 'history-restore') {
    const log = changeHistoryState.logs.find((l) => l.id === payload);
    if (log) {
      log.verdict = 'Reverted';
      log.lift = 'Restored';
      ctx.renderStage();
      ctx.showToast('Restored draft in Demo Mode.');
    }
  } else if (act === 'history-open-seo') {
    ctx.openVideoSeoById(payload);
  }
}

export function wireChangeHistoryInputs(container, renderStage) {
  const vidFilter = container.querySelector('#yx-chg-video');
  if (vidFilter) {
    vidFilter.addEventListener('change', (e) => {
      changeHistoryState.videoId = e.target.value || 'all';
      renderStage();
    });
  }
  const dVid = container.querySelector('#yx-chg-draft-video');
  if (dVid) dVid.addEventListener('change', (e) => { changeHistoryState.draftVideoId = e.target.value; });
  const dType = container.querySelector('#yx-chg-draft-type');
  if (dType) dType.addEventListener('change', (e) => { changeHistoryState.draftType = e.target.value; });
  const bEl = container.querySelector('#yx-chg-before');
  if (bEl) bEl.addEventListener('input', () => { changeHistoryState.draftBefore = bEl.value; });
  const aEl = container.querySelector('#yx-chg-after');
  if (aEl) aEl.addEventListener('input', () => { changeHistoryState.draftAfter = aEl.value; });
}
