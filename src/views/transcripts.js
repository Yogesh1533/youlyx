import { STEP10_VIDEOS, TranscriptsAdapter } from '../providers/step10-adapters.js';
import { TranscriptsPageAdapter } from '../providers/index.js';
import { Skeleton } from '../components/ui.js';
import { sanitizeText } from '../utils/sanitize.js';
import { icon } from '../components/icons.js';

export const transcriptsState = {
  loaded: false,
  loading: false,
  videos: STEP10_VIDEOS,
  videoId: 'vid-mcp-guide',
  query: '',
  onlyHighlights: false,
  byVideo: TranscriptsAdapter.getByVideo()
};

export async function loadTranscriptsData(renderStage) {
  if (transcriptsState.loading) return;
  transcriptsState.loading = true;
  renderStage();
  try {
    const res = await TranscriptsPageAdapter.load(transcriptsState.videoId);
    const payload = res?.data || {};
    if (Array.isArray(payload.videos) && payload.videos.length) {
      transcriptsState.videos = payload.videos;
    }
    if (payload.byVideo) {
      transcriptsState.byVideo = payload.byVideo;
    }
    if (payload.selectedVideoId) {
      transcriptsState.videoId = payload.selectedVideoId;
    }
    if (!transcriptsState.videos.some((v) => v.id === transcriptsState.videoId)) {
      transcriptsState.videoId = transcriptsState.videos[0]?.id || 'vid-mcp-guide';
    }
    transcriptsState.loaded = true;
  } catch {
    transcriptsState.loaded = true;
  } finally {
    transcriptsState.loading = false;
    renderStage();
  }
}

function highlightMatchSafe(text, query) {
  const q = String(query || '').trim();
  if (!q) return sanitizeText(text);
  const lowerText = String(text).toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts = [];
  let idx = 0;
  let matchIdx = lowerText.indexOf(lowerQ, idx);
  while (matchIdx !== -1) {
    if (matchIdx > idx) {
      parts.push(sanitizeText(text.slice(idx, matchIdx)));
    }
    parts.push(`<mark class="yx-s10-highlight">${sanitizeText(text.slice(matchIdx, matchIdx + q.length))}</mark>`);
    idx = matchIdx + q.length;
    matchIdx = lowerText.indexOf(lowerQ, idx);
  }
  if (idx < text.length) {
    parts.push(sanitizeText(text.slice(idx)));
  }
  return parts.join('');
}

export function renderTranscriptsView() {
  if (transcriptsState.loading) {
    return `<div class="yx-card">${Skeleton({ lines: 5 })}</div>`;
  }
  const allLines = transcriptsState.byVideo[transcriptsState.videoId] || [];
  const q = transcriptsState.query.trim().toLowerCase();
  const filtered = allLines.filter((line) => {
    if (transcriptsState.onlyHighlights && !line.highlight) return false;
    if (q && !`${line.time} ${line.text}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const totalWords = allLines.reduce((sum, l) => sum + l.text.split(/\s+/).filter(Boolean).length, 0);
  const highlightCount = allLines.filter((l) => l.highlight).length;

  const kpiHtml = `
    <section class="yx-s10-kpi-grid" aria-label="Transcript metrics">
      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">WORDS</span>
          <span class="yx-badge yx-badge-good">158 WPM</span>
        </div>
        <div class="yx-s10-kpi-val">${totalWords} words</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="transcripts-copy-srt">
            ${icon('copy', { size: 15 })}
            <span>Copy SRT</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">MATCHES</span>
          <span class="yx-badge ${q || transcriptsState.onlyHighlights ? 'yx-badge-fix' : 'yx-badge-info'}">${q || transcriptsState.onlyHighlights ? 'Filtered' : 'Full Script'}</span>
        </div>
        <div class="yx-s10-kpi-val">${filtered.length} lines</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="transcripts-clear">
            <span>Clear Search</span>
          </button>
        </div>
      </article>

      <article class="yx-card yx-s10-kpi-card">
        <div class="yx-s10-card-top">
          <span class="yx-eyebrow">HIGHLIGHTS</span>
          <span class="yx-badge yx-badge-good">Clip Ready</span>
        </div>
        <div class="yx-s10-kpi-val">${highlightCount} clips</div>
        <div class="yx-s10-card-foot">
          <button type="button" class="yx-btn-ghost" data-action="transcripts-toggle-hl">
            <span>${transcriptsState.onlyHighlights ? 'Show All' : 'Filter Highlights'}</span>
          </button>
        </div>
      </article>
    </section>
  `;

  const controlsHtml = `
    <section class="yx-s10-toolbar" aria-label="Transcript search and export">
      <div class="yx-s10-toolbar-group">
        <select id="yx-tr-video" class="yx-an-select" aria-label="Select video transcript">
          ${transcriptsState.videos.map(
            (v) => `<option value="${sanitizeText(v.id)}" ${transcriptsState.videoId === v.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
          ).join('')}
        </select>
        <input
          id="yx-tr-search"
          type="search"
          class="yx-kw-input yx-s10-input"
          value="${sanitizeText(transcriptsState.query)}"
          placeholder="Search transcript phrases..."
          aria-label="Search transcript"
        />
        <button
          type="button"
          class="yx-kw-chip ${transcriptsState.onlyHighlights ? 'is-active' : ''}"
          data-action="transcripts-toggle-hl"
        >
          Highlights (${highlightCount})
        </button>
      </div>
      <button type="button" class="yx-btn-primary" data-action="transcripts-copy-all">
        ${icon('copy', { size: 15 })}
        <span>Copy Transcript</span>
      </button>
    </section>
  `;

  const linesHtml = filtered.length
    ? `
    <section class="yx-s10-stack" aria-label="Transcript lines">
      ${filtered
        .map(
          (line) => `
        <article class="yx-card yx-s10-tr-row">
          <div class="yx-s10-card-top">
            <span class="yx-eyebrow">${sanitizeText(line.time)}</span>
            <span class="yx-badge ${line.highlight ? 'yx-badge-good' : 'yx-badge-info'}">${line.highlight ? 'Highlight' : 'Line'}</span>
          </div>
          <p class="yx-cm-text">${highlightMatchSafe(line.text, transcriptsState.query)}</p>
          <div class="yx-s10-card-foot">
            <button
              type="button"
              class="yx-btn-ghost"
              data-action="transcripts-copy-line"
              data-payload="${sanitizeText(line.id)}"
            >
              ${icon('copy', { size: 15 })}
              <span>Copy Line</span>
            </button>
          </div>
        </article>
      `
        )
        .join('')}
    </section>
  `
    : `
    <section class="yx-card yx-s10-card">
      <h3 class="yx-s10-title">No transcript lines match</h3>
      <button type="button" class="yx-btn-ghost" data-action="transcripts-clear">Clear Search</button>
    </section>
  `;

  return `<div class="yx-s10-view">${kpiHtml}${controlsHtml}${linesHtml}</div>`;
}

export async function handleTranscriptsAction(act, payload, ctx) {
  const lines = transcriptsState.byVideo[transcriptsState.videoId] || [];
  if (act === 'transcripts-toggle-hl') {
    transcriptsState.onlyHighlights = !transcriptsState.onlyHighlights;
    ctx.renderStage();
  } else if (act === 'transcripts-clear') {
    transcriptsState.query = '';
    transcriptsState.onlyHighlights = false;
    ctx.renderStage();
  } else if (act === 'transcripts-copy-all') {
    await ctx.copyText(TranscriptsAdapter.formatTranscript(lines), 'Copied');
  } else if (act === 'transcripts-copy-srt') {
    await ctx.copyText(TranscriptsAdapter.formatSrt(lines), 'Copied');
  } else if (act === 'transcripts-copy-line') {
    const line = lines.find((l) => l.id === payload);
    if (line) {
      await ctx.copyText(`[${line.time}] ${line.text}`, 'Copied');
    }
  }
}

export function wireTranscriptsInputs(container, renderStage) {
  const sel = container.querySelector('#yx-tr-video');
  if (sel) {
    sel.addEventListener('change', (e) => {
      transcriptsState.videoId = e.target.value || 'vid-mcp-guide';
      renderStage();
    });
  }
  const searchEl = container.querySelector('#yx-tr-search');
  if (searchEl) {
    searchEl.addEventListener('input', (e) => {
      const caret = e.target.selectionStart ?? e.target.value.length;
      transcriptsState.query = e.target.value;
      renderStage();
      const refreshed = document.getElementById('yx-tr-search');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(caret, caret);
      }
    });
  }
}
