import { STEP10_VIDEOS, ChaptersAdapter } from '../providers/step10-adapters.js';
import { ChaptersPageAdapter } from '../providers/index.js';
import { Skeleton } from '../components/ui.js';
import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const chaptersState = {
  loaded: false,
  loading: false,
  videos: STEP10_VIDEOS,
  videoId: 'vid-mcp-guide',
  byVideo: ChaptersAdapter.getInitialByVideo()
};

export async function loadChaptersData(renderStage) {
  if (chaptersState.loading) return;
  chaptersState.loading = true;
  renderStage();
  try {
    const res = await ChaptersPageAdapter.load(chaptersState.videoId);
    const payload = res?.data || {};
    if (Array.isArray(payload.videos) && payload.videos.length) {
      chaptersState.videos = payload.videos;
    }
    if (payload.byVideo) {
      chaptersState.byVideo = payload.byVideo;
    }
    if (payload.selectedVideoId) {
      chaptersState.videoId = payload.selectedVideoId;
    }
    if (!chaptersState.videos.some((v) => v.id === chaptersState.videoId)) {
      chaptersState.videoId = chaptersState.videos[0]?.id || 'vid-mcp-guide';
    }
    chaptersState.loaded = true;
  } catch {
    chaptersState.loaded = true;
  } finally {
    chaptersState.loading = false;
    renderStage();
  }
}

function getCurrentChapters() {
  if (!chaptersState.byVideo[chaptersState.videoId]) {
    chaptersState.byVideo[chaptersState.videoId] = ChaptersAdapter.autoGenerateForVideo(chaptersState.videoId);
  }
  return chaptersState.byVideo[chaptersState.videoId];
}

export function renderChaptersView() {
  if (chaptersState.loading) {
    return `<div class="yx-card">${Skeleton({ lines: 5 })}</div>`;
  }
  const list = getCurrentChapters();
  const vid = chaptersState.videos.find((v) => v.id === chaptersState.videoId) || chaptersState.videos[0] || STEP10_VIDEOS[0];
  const startsAtZero = (list[0]?.time || '').trim() === '00:00';
  const keywordWords = String(vid.keyword || '').split(/\s+/).filter((w) => w.length > 2);
  const matchedKeywords = list.filter((c) =>
    keywordWords.some((w) => c.title.toLowerCase().includes(w))
  ).length;
  const previewText = ChaptersAdapter.formatBlock(list);

  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="Chapter metrics">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">CHAPTERS</span>
          <span class="yx-badge ${startsAtZero ? 'yx-badge-good' : 'yx-badge-fix'}">${startsAtZero ? 'Starts 00:00' : 'Start 00:00'}</span>
        </div>
        <div class="yx-s10-kpi-val">${list.length} markers</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="chapters-auto">
            ${icon('sparkles', { size: 15 })}
            <span>Auto-Generate</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">SEO KEYWORDS</span>
          <span class="yx-badge ${matchedKeywords > 0 ? 'yx-badge-good' : 'yx-badge-fix'}">${matchedKeywords > 0 ? 'Indexed' : 'Add Terms'}</span>
        </div>
        <div class="yx-s10-kpi-val">${matchedKeywords} matched</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="chapters-open-seo">
            <span>Open Video SEO</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">PACING</span>
          <span class="yx-badge yx-badge-info">Balanced</span>
        </div>
        <div class="yx-s10-kpi-val">${Math.max(1, Math.round(11 / Math.max(1, list.length)))}m avg</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="chapters-add">
            ${icon('plus', { size: 15 })}
            <span>Add Chapter</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const controlsHtml = `
    <section class="yx-s10-toolbar" aria-label="Chapter video selector">
      <div class="yx-s10-toolbar-group">
        <select id="yx-chapters-video" class="yx-an-select" aria-label="Select video for chapters">
          ${chaptersState.videos.map(
            (v) => `<option value="${sanitizeText(v.id)}" ${chaptersState.videoId === v.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
          ).join('')}
        </select>
        <span class="yx-s10-meta">Target: ${sanitizeText(vid.keyword || 'youtube')}</span>
      </div>
      <button type="button" class="yx-btn-primary" data-action="chapters-copy">
        ${icon('copy', { size: 15 })}
        <span>Copy Chapters</span>
      </button>
    </section>
  `;

  const rowsHtml = `
    <section class="yx-s10-grid-2" aria-label="Chapter editor and preview">
      <div class="yx-s10-stack">
        ${list
          .map(
            (ch) => `
          <article class="yx-card yx-s10-chapter-row">
            <div class="yx-s10-chapter-inputs">
              <input
                type="text"
                class="yx-kw-input"
                value="${sanitizeText(ch.time)}"
                data-chapter-id="${sanitizeText(ch.id)}"
                data-chapter-field="time"
                aria-label="Chapter timestamp"
              />
              <input
                type="text"
                class="yx-kw-input"
                value="${sanitizeText(ch.title)}"
                data-chapter-id="${sanitizeText(ch.id)}"
                data-chapter-field="title"
                aria-label="Chapter title"
              />
              <button
                type="button"
                class="yx-btn-ghost"
                data-action="chapters-remove"
                data-payload="${sanitizeText(ch.id)}"
              >
                <span>Remove</span>
              </button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>

      <aside class="yx-card yx-s10-card" aria-label="Description timestamp preview">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">DESCRIPTION PREVIEW</span>
          <span class="yx-badge yx-badge-good">Ready</span>
        </div>
        <pre id="yx-chapters-preview" class="yx-s10-pre">${sanitizeText(previewText)}</pre>
      </aside>
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${controlsHtml}${rowsHtml}</div>`;
}

export async function handleChaptersAction(act, payload, ctx) {
  const list = getCurrentChapters();
  if (act === 'chapters-auto') {
    chaptersState.byVideo[chaptersState.videoId] = ChaptersAdapter.autoGenerateForVideo(chaptersState.videoId);
    ctx.renderStage();
    ctx.showToast('Chapters regenerated.');
  } else if (act === 'chapters-add') {
    const idx = list.length + 1;
    list.push({ id: `ch-${Date.now().toString(36)}-${idx}`, time: '10:00', title: `Next Section ${idx}` });
    ctx.renderStage();
  } else if (act === 'chapters-remove') {
    if (list.length <= 1) {
      ctx.showToast('Keep at least one 00:00 chapter.');
      return;
    }
    chaptersState.byVideo[chaptersState.videoId] = list.filter((c) => c.id !== payload);
    ctx.renderStage();
  } else if (act === 'chapters-copy') {
    await ctx.copyText(ChaptersAdapter.formatBlock(list), 'Copied');
  } else if (act === 'chapters-open-seo') {
    ctx.openVideoSeoById(chaptersState.videoId);
  }
}

export function wireChaptersInputs(container, renderStage) {
  const sel = container.querySelector('#yx-chapters-video');
  if (sel) {
    sel.addEventListener('change', (e) => {
      chaptersState.videoId = e.target.value || 'vid-mcp-guide';
      renderStage();
    });
  }
  container.querySelectorAll('[data-chapter-id]').forEach((inputEl) => {
    inputEl.addEventListener('input', () => {
      const list = getCurrentChapters();
      const ch = list.find((c) => c.id === inputEl.dataset.chapterId);
      const field = inputEl.dataset.chapterField;
      if (ch && field) {
        ch[field] = inputEl.value;
        const preview = container.querySelector('#yx-chapters-preview');
        if (preview) {
          preview.textContent = ChaptersAdapter.formatBlock(list);
        }
      }
    });
  });
}
