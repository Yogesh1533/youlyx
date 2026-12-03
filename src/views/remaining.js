import {
  Card,
  EmptyState,
  Skeleton,
  VerdictBadge,
  VideoThumbnail
} from '../components/ui.js';
import { ProviderState } from '../providers/index.js';
import {
  STEP10_VIDEOS,
  syncLiveChannelVideos,
  StudioAdapter,
  ChaptersAdapter,
  TranscriptsAdapter,
  SocialOutliersAdapter,
  SchedulerAdapter
} from '../providers/step10-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';

export const RemainingState = {
  hydratedFromLive: false,
  scripts: {
    topic: '',
    format: 'Long-form',
    loading: false,
    current: null
  },
  studio: {
    filter: 'All',
    videoId: '',
    assets: []
  },
  abTests: {
    filter: 'All',
    writeModeEnabled: false,
    loading: false,
    error: '',
    items: []
  },
  chapters: {
    videoId: '',
    loading: false,
    liveSynced: false,
    videos: [],
    byVideo: {}
  },
  transcripts: {
    videoId: '',
    loading: false,
    liveSynced: false,
    videos: [],
    query: '',
    highlightsOnly: false,
    byVideo: {}
  },
  social: {
    platform: 'All',
    savedIds: new Set()
  },
  scheduler: {
    filter: 'All',
    selectedPlatforms: new Set(['YouTube Shorts', 'TikTok']),
    slot: 'Next peak window',
    caption: '',
    posts: []
  },
  bookmarks: {
    tag: 'All',
    items: []
  },
  history: {
    type: 'All',
    items: []
  }
};

export async function hydrateRemainingFromLive({ force = false } = {}) {
  const videos = await syncLiveChannelVideos({ force });
  if (videos.length === 0) return videos;

  if (!RemainingState.hydratedFromLive || force) {
    if (!RemainingState.scripts.topic) {
      RemainingState.scripts.topic = videos[0].title;
    }
    if (!RemainingState.studio.videoId) {
      RemainingState.studio.videoId = videos[0].id;
    }
    if (!RemainingState.chapters.videoId) {
      RemainingState.chapters.videoId = videos[0].id;
    }
    if (!RemainingState.transcripts.videoId) {
      RemainingState.transcripts.videoId = videos[0].id;
    }
    RemainingState.transcripts.videos = videos;
    RemainingState.transcripts.byVideo = TranscriptsAdapter.getByVideo(videos);
    RemainingState.hydratedFromLive = true;
  }

  return videos;
}

export async function syncLiveChapters({ force = false, onStateChange = null } = {}) {
  if (RemainingState.chapters.liveSynced && !force) return;
  RemainingState.chapters.loading = true;
  if (typeof onStateChange === 'function') onStateChange();
  try {
    await hydrateRemainingFromLive({ force });
    const res = await fetch('/api/youtube/chapters');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.videos) && data.videos.length > 0 && data.byVideo) {
        RemainingState.chapters.videos = data.videos;
        RemainingState.chapters.byVideo = data.byVideo;
        if (!data.videos.some((v) => v.id === RemainingState.chapters.videoId)) {
          RemainingState.chapters.videoId = data.videos[0].id;
        }
        RemainingState.chapters.liveSynced = true;
      }
    }
  } catch {
    // Keep empty state on failure
  } finally {
    RemainingState.chapters.loading = false;
    if (typeof onStateChange === 'function') onStateChange();
  }
}

export async function syncLiveTranscripts({ force = false, onStateChange = null } = {}) {
  if (RemainingState.transcripts.liveSynced && !force) return;
  RemainingState.transcripts.loading = true;
  if (typeof onStateChange === 'function') onStateChange();
  try {
    await hydrateRemainingFromLive({ force });
    const res = await fetch('/api/youtube/transcripts');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.videos) && data.videos.length > 0 && data.byVideo) {
        RemainingState.transcripts.videos = data.videos;
        RemainingState.transcripts.byVideo = data.byVideo;
        if (!data.videos.some((v) => v.id === RemainingState.transcripts.videoId)) {
          RemainingState.transcripts.videoId = data.videos[0].id;
        }
        RemainingState.transcripts.liveSynced = true;
      }
    }
  } catch {
    // Keep hydrated transcripts
  } finally {
    RemainingState.transcripts.loading = false;
    if (typeof onStateChange === 'function') onStateChange();
  }
}

export function addStudioAsset({ title, videoId = '', type = 'Shorts Clip' }) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return null;
  const match = STEP10_VIDEOS.find((v) => v.id === videoId) || STEP10_VIDEOS[0] || null;
  const resolvedId = videoId || match?.id || '';
  const entry = {
    id: `st-${Date.now()}`,
    videoId: resolvedId,
    videoTitle: match?.title || cleanTitle,
    duration: match?.duration || match?.runtime || '',
    thumbnailUrl: resolvedId ? `https://i.ytimg.com/vi/${resolvedId}/mqdefault.jpg` : '',
    type,
    title: cleanTitle,
    status: 'Queued'
  };
  RemainingState.studio.assets.unshift(entry);
  return entry;
}

export function addBookmarkItem({
  title,
  tag = 'Idea',
  source = 'Saved',
  note = 'Saved to workspace library.',
  targetRoute = 'video-seo',
  videoId = ''
}) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return null;
  const existing = RemainingState.bookmarks.items.find(
    (b) => b.title.toLowerCase() === cleanTitle.toLowerCase()
  );
  if (existing) return existing;
  const match = STEP10_VIDEOS.find((v) => v.id === videoId) || null;
  const resolvedVideoId = videoId || match?.id || '';
  const entry = {
    id: `bm-${Date.now()}`,
    videoId: resolvedVideoId,
    title: cleanTitle,
    duration: match?.duration || '',
    thumbnailUrl: resolvedVideoId ? `https://i.ytimg.com/vi/${resolvedVideoId}/mqdefault.jpg` : '',
    tag,
    source,
    note,
    targetRoute
  };
  RemainingState.bookmarks.items.unshift(entry);
  return entry;
}

/**
 * Record real metadata edits only for Title, Description, or Tags with before/after values
 */
export function recordChangeHistory({
  videoTitle,
  videoId = '',
  field = 'Title',
  before = '',
  after = ''
}) {
  const allowedFields = ['Title', 'Description', 'Tags'];
  const normalizedField = allowedFields.includes(field) ? field : 'Title';
  const beforeStr = String(before ?? '').trim();
  const afterStr = String(after ?? '').trim();
  if (beforeStr === afterStr) return null;

  const match = STEP10_VIDEOS.find((v) => v.id === videoId) || null;
  const resolvedId = videoId || match?.id || '';
  const entry = {
    id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    videoId: resolvedId,
    videoTitle: videoTitle || match?.title || 'Channel Video',
    duration: match?.duration || '',
    thumbnailUrl: resolvedId ? `https://i.ytimg.com/vi/${resolvedId}/mqdefault.jpg` : '',
    field: normalizedField,
    when: new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(new Date()),
    before: beforeStr || '(empty)',
    after: afterStr || '(empty)'
  };
  RemainingState.history.items.unshift(entry);
  return entry;
}

/**
 * 1. Scripts View (No canned template; disables Generate Script when LLM is not configured)
 */
export function renderScriptsView() {
  const s = RemainingState.scripts;
  const llmConfigured = Boolean(ProviderState.providers?.llm?.configured);
  const cur = s.current;
  const formats = ['Long-form', 'Shorts'];

  const formatPills = formats
    .map(
      (f) => `
      <button
        type="button"
        class="yx-seg-btn ${s.format === f ? 'is-active' : ''}"
        data-action="scripts-format"
        data-payload="${sanitizeText(f)}"
      >
        ${sanitizeText(f)}
      </button>
    `
    )
    .join('');

  const beatsHtml = (cur?.beats || [])
    .map(
      (b) => `
      <div class="yx-action-item">
        <div class="yx-action-left">
          <span class="yx-action-rank">${sanitizeText(b.time)}</span>
          ${VerdictBadge({ status: b.id === 'hook' ? 'good' : 'info', text: b.label })}
          <span class="yx-action-title">${sanitizeText(b.text)}</span>
        </div>
      </div>
    `
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Scripts &amp; Outlines</h1>
          <p class="yx-page-sub">Retention outlines generated by your configured LLM provider.</p>
        </div>
        <div class="yx-header-meta">
          <div class="yx-seg-group" role="group" aria-label="Script format">${formatPills}</div>
        </div>
      </header>

      <section class="yx-card" aria-label="Script Generator Controls">
        <form id="yx-scripts-form" class="yx-kw-search-row">
          <label for="yx-scripts-topic" class="yx-sr-only">Video topic</label>
          <input
            type="text"
            id="yx-scripts-topic"
            class="yx-kw-input"
            value="${sanitizeText(s.topic)}"
            placeholder="Enter video topic or title..."
            ${llmConfigured ? '' : 'disabled'}
          />
          <button
            type="submit"
            class="yx-btn-primary"
            ${llmConfigured && !s.loading ? '' : 'disabled'}
          >
            ${s.loading ? 'Generating...' : 'Generate Script'}
          </button>
          ${
            cur
              ? `<button type="button" class="yx-btn-ghost" data-action="scripts-copy">Copy Script</button>`
              : ''
          }
        </form>
        ${
          !llmConfigured
            ? `<p class="yx-text-muted">LLM provider not configured. Add YOULYX_LLM_API_KEY in Settings to enable script generation.</p>`
            : s.error
              ? `<p class="yx-field-error" role="alert">${sanitizeText(s.error)}</p>`
              : ''
        }
      </section>

      ${
        s.loading
          ? Skeleton({ lines: 4, cards: 1 })
          : !llmConfigured
            ? EmptyState({
                line: 'LLM provider not configured.',
                providerNote: 'Requires LLMProvider (YOULYX_LLM_API_KEY).',
                actionLabel: 'Open Settings',
                actionId: 'go-settings'
              })
            : cur
              ? `<section aria-label="Script Beat Sheet">
                  ${Card({
                    eyebrow: `${cur.format.toUpperCase()} · ${cur.runtime}`,
                    iconName: 'file-text',
                    title: `Outline for "${cur.topic}"`,
                    bodyHtml: `<div class="yx-action-list">${beatsHtml}</div>`,
                    primaryAction: {
                      label: 'Send to Studio',
                      actionId: 'scripts-to-studio',
                      payload: cur.topic,
                      variant: 'ghost'
                    }
                  })}
                </section>`
              : EmptyState({
                  line: 'Enter a topic and click Generate Script to create an outline.',
                  providerNote: `Model: ${ProviderState.providers?.llm?.model || 'Configured LLM'}`,
                  actionLabel: ''
                })
      }
    </div>
  `;
}

/**
 * 2. Video & Asset Studio View (Zero fabricated "Ready" assets)
 */
export function renderStudioView() {
  const st = RemainingState.studio;
  const media = ProviderState.settingsConfig?.media || {};
  const clipState = RemainingState.clipper || {
    inputPath: '',
    startSec: 0,
    durationSec: 30,
    outputName: 'youlyx-short',
    cropMode: 'center',
    commandPreview: '',
    lastOutput: '',
    error: '',
    running: false
  };

  const clipperCardHtml = `
    <section class="yx-card" aria-label="Local FFmpeg Shorts Clipper">
      <div class="yx-card-top">
        <span class="yx-eyebrow">LOCAL FFMPEG 9:16 SHORTS CLIPPER</span>
        ${VerdictBadge({
          status: media.available ? 'good' : 'fix',
          text: media.available ? 'FFmpeg Detected' : 'FFmpeg Not Installed'
        })}
      </div>
      <h2 class="yx-section-title" style="margin:6px 0">Export 1080×1920 Vertical Clips Locally (Zero Credit Fees)</h2>
      <p class="yx-page-sub" style="margin-bottom:12px">
        ${
          media.available
            ? `${sanitizeText(media.version || 'FFmpeg ready')} · Saves directly to your local exports/ folder.`
            : sanitizeText(media.installHint || 'Install FFmpeg locally (`brew install ffmpeg`) to export clips directly, or generate the command below.')
        }
      </p>
      <form id="yx-clipper-form" class="yx-view-stack" style="gap:10px">
        <div class="yx-grid-2" style="gap:10px">
          <label class="yx-video-cell-text">
            <span class="yx-text-muted">Local Video File Path (.mp4/.mov/.mkv)</span>
            <input
              type="text"
              id="yx-clip-input"
              class="yx-select"
              placeholder="/path/to/your/long-video.mp4"
              value="${sanitizeText(clipState.inputPath || '')}"
            />
          </label>
          <label class="yx-video-cell-text">
            <span class="yx-text-muted">Output Clip Name</span>
            <input
              type="text"
              id="yx-clip-name"
              class="yx-select"
              placeholder="hook-clip-1"
              value="${sanitizeText(clipState.outputName || 'youlyx-short')}"
            />
          </label>
        </div>
        <div class="yx-grid-3" style="gap:10px">
          <label class="yx-video-cell-text">
            <span class="yx-text-muted">Start Time (seconds)</span>
            <input type="number" id="yx-clip-start" class="yx-select" min="0" value="${sanitizeText(String(clipState.startSec ?? 0))}" />
          </label>
          <label class="yx-video-cell-text">
            <span class="yx-text-muted">Duration (3–180s)</span>
            <input type="number" id="yx-clip-duration" class="yx-select" min="3" max="180" value="${sanitizeText(String(clipState.durationSec ?? 30))}" />
          </label>
          <label class="yx-video-cell-text">
            <span class="yx-text-muted">Vertical Framing</span>
            <select id="yx-clip-crop" class="yx-select">
              <option value="center" ${clipState.cropMode !== 'blur-bg' ? 'selected' : ''}>Center 9:16 Crop</option>
              <option value="blur-bg" ${clipState.cropMode === 'blur-bg' ? 'selected' : ''}>16:9 + Blurred 9:16 Backdrop</option>
            </select>
          </label>
        </div>
        <div class="yx-row-actions" style="flex-wrap:wrap">
          <button type="button" class="yx-btn-ghost" data-action="clip-preview-cmd">Build FFmpeg Command</button>
          <button type="submit" class="yx-btn-ghost" ${!media.available || clipState.running ? 'disabled' : ''}>
            ${clipState.running ? 'Exporting Clip...' : 'Export 9:16 Short Locally'}
          </button>
        </div>
      </form>
      ${
        clipState.commandPreview
          ? `<pre style="margin-top:10px;padding:10px;border-radius:8px;background:var(--yx-elevated);overflow-x:auto;font-size:12px">${sanitizeText(clipState.commandPreview)}</pre>`
          : ''
      }
      ${
        clipState.lastOutput
          ? `<p style="margin-top:8px;color:var(--yx-good)">Exported: <code>${sanitizeText(clipState.lastOutput)}</code></p>`
          : ''
      }
      ${
        clipState.error
          ? `<p class="yx-field-error" style="margin-top:8px" role="alert">${sanitizeText(clipState.error)}</p>`
          : ''
      }
    </section>
  `;

  if (st.assets.length === 0) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Video &amp; Asset Studio</h1>
            <p class="yx-page-sub">Local FFmpeg 9:16 Shorts clipper and production items queued from your scripts.</p>
          </div>
        </header>
        ${clipperCardHtml}
        ${EmptyState({
          line: 'No studio assets queued yet.',
          providerNote: 'Use Send to Studio from Scripts to queue clips here.',
          actionLabel: 'Open Scripts',
          actionId: 'go-route',
          payload: 'scripts'
        })}
      </div>
    `;
  }

  const filtered = st.assets.filter((a) => st.filter === 'All' || a.type === st.filter);
  const filterPills = StudioAdapter.TYPES.map(
    (t) => `
      <button
        type="button"
        class="yx-seg-btn ${st.filter === t ? 'is-active' : ''}"
        data-action="studio-filter"
        data-payload="${sanitizeText(t)}"
      >
        ${sanitizeText(t)}
      </button>
    `
  ).join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Video &amp; Asset Studio</h1>
          <p class="yx-page-sub">Local FFmpeg Shorts clipper and queued production assets.</p>
        </div>
        <div class="yx-header-meta">
          <div class="yx-seg-group" role="group" aria-label="Asset type filter">${filterPills}</div>
        </div>
      </header>

      ${clipperCardHtml}

      <section aria-label="Asset Cards" class="yx-grid-3">
        ${filtered
          .map((a) =>
            Card({
              id: `asset-${a.id}`,
              eyebrow: a.type,
              verdict: { status: 'info', text: a.status },
              title: a.title,
              bodyHtml: a.videoId
                ? VideoThumbnail({
                    videoId: a.videoId,
                    thumbnailUrl: a.thumbnailUrl,
                    title: a.videoTitle,
                    duration: a.duration,
                    size: 'md'
                  })
                : '',
              primaryAction: a.videoId
                ? {
                    label: 'Open Video SEO',
                    actionId: 'inspect-video-seo',
                    payload: a.videoId,
                    variant: 'ghost'
                  }
                : null
            })
          )
          .join('')}
      </section>
    </div>
  `;
}

/**
 * 3. A/B Packaging Experiments View (Real SQLite-backed title/thumbnail split & Studio 3-way tracker)
 */
export function renderAbTestsView() {
  const ab = RemainingState.abTests;
  const videos =
    Array.isArray(ProviderState.today?.videos) && ProviderState.today.videos.length > 0
      ? ProviderState.today.videos
      : STEP10_VIDEOS;

  const filterPills = ['All', 'running', 'completed']
    .map((f) => {
      const label = f === 'All' ? 'All' : f === 'running' ? 'Running' : 'Completed';
      return `
        <button
          type="button"
          class="yx-seg-btn ${ab.filter === f ? 'is-active' : ''}"
          data-action="ab-filter"
          data-payload="${sanitizeText(f)}"
        >
          ${sanitizeText(label)}
        </button>
      `;
    })
    .join('');

  const videoSelectHtml =
    videos.length > 0
      ? `
        <select id="yx-ab-video" class="yx-select" aria-label="Select video for A/B experiment">
          ${videos
            .map(
              (v) =>
                `<option value="${sanitizeText(v.id)}" data-title="${sanitizeText(v.title)}">${sanitizeText(v.title)}</option>`
            )
            .join('')}
        </select>
      `
      : `
        <input
          type="text"
          id="yx-ab-video"
          class="yx-kw-input"
          placeholder="Video ID (e.g. dQw4w9WgXcQ)"
          required
        />
      `;

  const items = Array.isArray(ab.items) ? ab.items : [];
  const filtered = items.filter((item) => ab.filter === 'All' || item.status === ab.filter);

  const testTypeLabels = {
    'title-split': 'Time-Split Title Test',
    'studio-3way': 'YouTube Studio 3-Way Test',
    'thumbnail-split': 'Thumbnail Split Test'
  };

  const cardsHtml =
    filtered.length === 0
      ? EmptyState({
          line: 'No A/B packaging experiments logged yet.',
          providerNote:
            'Create a 2-way time-split or 3-way YouTube Studio Test & Compare experiment above to track real CTR & VPH lift in SQLite.'
        })
      : filtered
          .map((exp) => {
            const variants = [
              { key: 'A', label: exp.variantALabel, ctr: exp.aCtr, vph: exp.aVph },
              { key: 'B', label: exp.variantBLabel, ctr: exp.bCtr, vph: exp.bVph },
              ...(exp.variantCLabel
                ? [{ key: 'C', label: exp.variantCLabel, ctr: exp.cCtr, vph: exp.cVph }]
                : [])
            ];

            const lift = exp.lift || { leader: '', liftPct: 0, basis: 'pending', summary: '' };
            const statusVerdict =
              exp.winner
                ? { status: 'good', text: `Winner: Variant ${exp.winner}` }
                : lift.leader && lift.liftPct > 0
                  ? { status: 'good', text: `${lift.leader} +${lift.liftPct}% (${lift.basis.toUpperCase()})` }
                  : { status: 'info', text: exp.status === 'completed' ? 'Completed' : 'Running' };

            const nextSwapKey =
              exp.activeVariant === 'A'
                ? 'B'
                : exp.activeVariant === 'B' && exp.variantCLabel
                  ? 'C'
                  : 'A';

            const variantRowsHtml = variants
              .map((v) => {
                const isActive = exp.activeVariant === v.key;
                const isWinner = exp.winner === v.key;
                return `
                  <div class="yx-card" style="padding:12px;background:var(--yx-elevated)">
                    <div class="yx-card-header" style="margin-bottom:8px">
                      <span class="yx-card-eyebrow">
                        Variant ${sanitizeText(v.key)}${isActive ? ' · Active' : ''}${isWinner ? ' · Winner' : ''}
                      </span>
                    </div>
                    <p style="margin:0 0 10px;font-weight:600;font-size:14px">${sanitizeText(v.label)}</p>
                    <div class="yx-grid-2" style="gap:8px">
                      <label class="yx-video-cell-text">
                        <span class="yx-text-muted">CTR (%)</span>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          class="yx-kw-input"
                          data-ab-input="${sanitizeText(String(exp.id))}:${sanitizeText(v.key.toLowerCase())}Ctr"
                          value="${sanitizeText(String(v.ctr ?? 0))}"
                        />
                      </label>
                      <label class="yx-video-cell-text">
                        <span class="yx-text-muted">VPH</span>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          class="yx-kw-input"
                          data-ab-input="${sanitizeText(String(exp.id))}:${sanitizeText(v.key.toLowerCase())}Vph"
                          value="${sanitizeText(String(v.vph ?? 0))}"
                        />
                      </label>
                    </div>
                  </div>
                `;
              })
              .join('');

            const liveSyncLine =
              exp.liveStudioCtr || exp.liveVph
                ? `<p class="yx-text-muted" style="margin:6px 0 0;font-size:12px">Live telemetry: ${
                    exp.liveStudioCtr ? `${sanitizeText(String(exp.liveStudioCtr))}% Studio CTR` : ''
                  }${exp.liveStudioCtr && exp.liveVph ? ' · ' : ''}${
                    exp.liveVph ? `${sanitizeText(Number(exp.liveVph).toLocaleString('en-US'))} VPH` : ''
                  }</p>`
                : '';

            const winnerKey = exp.winner || lift.leader || exp.activeVariant || 'A';

            return `
              <article class="yx-card" data-ab-card="${sanitizeText(String(exp.id))}">
                <div class="yx-card-header">
                  <div>
                    <span class="yx-card-eyebrow">
                      ${sanitizeText(testTypeLabels[exp.testType] || exp.testType)} · ${sanitizeText(exp.videoId)}
                    </span>
                    <h2 class="yx-card-title" style="margin-top:4px">${sanitizeText(exp.videoTitle || exp.videoId)}</h2>
                  </div>
                  ${VerdictBadge(statusVerdict)}
                </div>
                <p class="yx-text-muted" style="margin:0 0 12px">${sanitizeText(lift.summary)}</p>
                ${liveSyncLine}
                <div class="yx-grid-3" style="margin:12px 0;gap:10px">
                  ${variantRowsHtml}
                </div>
                ${
                  exp.notes
                    ? `<p class="yx-text-muted" style="margin:0 0 12px;font-size:13px">Notes: ${sanitizeText(exp.notes)}</p>`
                    : ''
                }
                <div class="yx-row-actions" style="flex-wrap:wrap;gap:8px">
                  <button
                    type="button"
                    class="yx-btn-ghost"
                    data-action="ab-save-metrics"
                    data-payload="${sanitizeText(String(exp.id))}"
                  >
                    Save Metrics
                  </button>
                  <button
                    type="button"
                    class="yx-btn-ghost"
                    data-action="ab-swap-variant"
                    data-payload="${sanitizeText(String(exp.id))}:${sanitizeText(nextSwapKey)}"
                  >
                    Swap Active to ${sanitizeText(nextSwapKey)}${ab.writeModeEnabled ? ' & Push Title' : ''}
                  </button>
                  <button
                    type="button"
                    class="yx-btn-ghost"
                    data-action="ab-declare-winner"
                    data-payload="${sanitizeText(String(exp.id))}:${sanitizeText(winnerKey)}"
                  >
                    Declare Variant ${sanitizeText(winnerKey)} Winner${ab.writeModeEnabled ? ' & Apply Live' : ''}
                  </button>
                  <button
                    type="button"
                    class="yx-btn-ghost"
                    data-action="ab-delete"
                    data-payload="${sanitizeText(String(exp.id))}"
                  >
                    Delete
                  </button>
                </div>
              </article>
            `;
          })
          .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">A/B Packaging Experiments</h1>
          <p class="yx-page-sub">
            Track real 2-way title/thumbnail time-splits and YouTube Studio 3-way Test &amp; Compare experiments with deterministic CTR &amp; VPH lift.
          </p>
        </div>
        <div class="yx-header-meta">
          <div class="yx-seg-group" role="group" aria-label="Experiment status filter">${filterPills}</div>
        </div>
      </header>

      <section class="yx-card" aria-label="Create A/B Experiment">
        <div class="yx-card-header">
          <span class="yx-card-eyebrow">New Packaging Experiment</span>
          ${VerdictBadge({
            status: ab.writeModeEnabled ? 'good' : 'info',
            text: ab.writeModeEnabled ? 'Write Mode Active (1-click Title Push)' : 'Local SQLite Tracker (Read-Only)'
          })}
        </div>
        <form id="yx-ab-create-form" class="yx-view-stack" style="gap:10px">
          <div class="yx-grid-2" style="gap:10px">
            <label class="yx-video-cell-text">
              <span class="yx-text-muted">Video</span>
              ${videoSelectHtml}
            </label>
            <label class="yx-video-cell-text">
              <span class="yx-text-muted">Experiment Type</span>
              <select id="yx-ab-type" class="yx-select">
                <option value="title-split">Time-Split Title Test (24h/48h)</option>
                <option value="studio-3way">YouTube Studio 3-Way Test &amp; Compare</option>
                <option value="thumbnail-split">Thumbnail Packaging Split</option>
              </select>
            </label>
          </div>
          <div class="yx-grid-3" style="gap:10px">
            <label class="yx-video-cell-text">
              <span class="yx-text-muted">Variant A (Control)</span>
              <input type="text" id="yx-ab-var-a" class="yx-kw-input" placeholder="Original title or thumbnail angle" required />
            </label>
            <label class="yx-video-cell-text">
              <span class="yx-text-muted">Variant B (Challenger)</span>
              <input type="text" id="yx-ab-var-b" class="yx-kw-input" placeholder="Curiosity gap or contrast variant" required />
            </label>
            <label class="yx-video-cell-text">
              <span class="yx-text-muted">Variant C (Optional 3-Way)</span>
              <input type="text" id="yx-ab-var-c" class="yx-kw-input" placeholder="Optional 3rd Studio test variant" />
            </label>
          </div>
          <div class="yx-kw-search-row">
            <input
              type="text"
              id="yx-ab-notes"
              class="yx-kw-input"
              placeholder="Hypothesis (e.g. Shorter 52-char curiosity title improves Browse CTR)"
            />
            <button type="submit" class="yx-btn-primary">Start Experiment</button>
          </div>
          ${ab.error ? `<p class="yx-field-error" role="alert">${sanitizeText(ab.error)}</p>` : ''}
        </form>
      </section>

      <section class="yx-view-stack" aria-label="Logged A/B Experiments" style="gap:12px">
        ${cardsHtml}
      </section>
    </div>
  `;
}

/**
 * 4. Chapters View (Shows skeleton while loading; never renders template chapters)
 */
export function renderChaptersView() {
  const ch = RemainingState.chapters;
  if (ch.loading || (!ch.liveSynced && ch.videos.length === 0)) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Auto Chapters</h1>
            <p class="yx-page-sub">Timestamped 00:00 chapters extracted from your video descriptions.</p>
          </div>
        </header>
        ${Skeleton({ lines: 4, cards: 2 })}
      </div>
    `;
  }

  const videoList = ch.videos;
  if (videoList.length === 0) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Auto Chapters</h1>
            <p class="yx-page-sub">Timestamped 00:00 chapters extracted from your video descriptions.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Needs a data provider.',
          providerNote: 'Requires YouTube Data API connection in Settings.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const video = videoList.find((v) => v.id === ch.videoId) || videoList[0];
  const rows = Array.isArray(ch.byVideo[video.id]) ? ch.byVideo[video.id] : [];
  const hasStartZero = rows.length > 0 && rows[0]?.time.trim() === '00:00';
  const blockText = ChaptersAdapter.formatBlock(rows);

  const videoOptions = videoList
    .map(
      (v) =>
        `<option value="${sanitizeText(v.id)}" ${v.id === video.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
    )
    .join('');

  const rowsHtml = rows
    .map(
      (r, idx) => `
      <div class="yx-kw-search-row" style="margin-bottom:8px">
        <input
          type="text"
          class="yx-kw-input"
          style="max-width:96px"
          value="${sanitizeText(r.time)}"
          data-chapter-time="${idx}"
          aria-label="Chapter ${idx + 1} timestamp"
        />
        <input
          type="text"
          class="yx-kw-input"
          value="${sanitizeText(r.title)}"
          data-chapter-title="${idx}"
          aria-label="Chapter ${idx + 1} title"
        />
      </div>
    `
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Auto Chapters</h1>
          <p class="yx-page-sub">Live timestamp chapters parsed from your YouTube description.</p>
        </div>
        <div class="yx-header-meta">
          <label for="yx-chapters-video" class="yx-sr-only">Select video</label>
          <select id="yx-chapters-video" class="yx-select" data-action="chapters-select-video">
            ${videoOptions}
          </select>
        </div>
      </header>

      ${
        rows.length === 0
          ? `<section class="yx-card">
              <div class="yx-today-latest-grid">
                ${VideoThumbnail({
                  videoId: video.id,
                  thumbnailUrl: video.thumbnailUrl,
                  title: video.title,
                  duration: video.duration,
                  size: 'lg'
                })}
                <div class="yx-today-latest-meta">
                  <h2 class="yx-section-title">${sanitizeText(video.title)}</h2>
                  <p class="yx-page-sub">No timestamp chapters found in this video's description.</p>
                  <div class="yx-row-actions">
                    <button type="button" class="yx-btn-ghost" data-action="chapters-add-row">+ Add 00:00 Chapter</button>
                  </div>
                </div>
              </div>
            </section>`
          : `<section class="yx-grid-2" aria-label="Chapter Editor and Output">
              <div class="yx-card">
                <div class="yx-card-top">
                  <span class="yx-eyebrow">CHAPTER TIMESTAMPS (${rows.length})</span>
                  ${VerdictBadge({
                    status: hasStartZero && rows.length >= 3 ? 'good' : 'fix',
                    text: hasStartZero ? '00:00 Valid' : 'Needs 00:00 Start'
                  })}
                </div>
                ${VideoThumbnail({
                  videoId: video.id,
                  thumbnailUrl: video.thumbnailUrl,
                  title: video.title,
                  duration: video.duration,
                  size: 'md'
                })}
                <div>${rowsHtml}</div>
                <div class="yx-row-actions">
                  <button type="button" class="yx-btn-primary" data-action="chapters-copy">Copy Timestamp Block</button>
                  <button type="button" class="yx-btn-ghost" data-action="chapters-add-row">+ Add Row</button>
                </div>
              </div>

              <div class="yx-card">
                <div class="yx-card-top">
                  <span class="yx-eyebrow">YOUTUBE DESCRIPTION PREVIEW</span>
                </div>
                <pre class="yx-code-preview">${sanitizeText(blockText)}</pre>
              </div>
            </section>`
      }
    </div>
  `;
}

/**
 * 5. Transcripts View
 */
export function renderTranscriptsView() {
  const tr = RemainingState.transcripts;
  const videoList = tr.videos.length > 0 ? tr.videos : STEP10_VIDEOS;
  if (videoList.length === 0) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Transcripts</h1>
            <p class="yx-page-sub">Searchable transcript lines and SRT export for your channel videos.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Needs a data provider.',
          providerNote: 'Requires YouTube Data API connection in Settings.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const video = videoList.find((v) => v.id === tr.videoId) || videoList[0];
  const allLines = tr.byVideo[video.id] || [];
  const q = tr.query.trim().toLowerCase();
  const filtered = allLines.filter((l) => {
    if (tr.highlightsOnly && !l.highlight) return false;
    if (q && !l.text.toLowerCase().includes(q) && !l.time.includes(q)) return false;
    return true;
  });

  const videoOptions = videoList
    .map(
      (v) =>
        `<option value="${sanitizeText(v.id)}" ${v.id === video.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
    )
    .join('');

  const linesHtml = filtered
    .map(
      (l) => `
      <div class="yx-action-item">
        <div class="yx-action-left">
          <span class="yx-action-rank">${sanitizeText(l.time)}</span>
          ${l.highlight ? VerdictBadge({ status: 'good', text: 'Hook Moment' }) : ''}
          <span class="yx-action-title">${sanitizeText(l.text)}</span>
        </div>
      </div>
    `
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Transcripts</h1>
          <p class="yx-page-sub">Searchable transcript cues for your channel uploads.</p>
        </div>
        <div class="yx-header-meta">
          <label for="yx-tr-video" class="yx-sr-only">Select video</label>
          <select id="yx-tr-video" class="yx-select" data-action="tr-select-video">
            ${videoOptions}
          </select>
        </div>
      </header>

      <section class="yx-card" aria-label="Transcript Search and Export">
        <div class="yx-kw-search-row">
          <label for="yx-tr-search" class="yx-sr-only">Search transcript</label>
          <input
            type="text"
            id="yx-tr-search"
            class="yx-kw-input"
            value="${sanitizeText(tr.query)}"
            placeholder="Filter transcript lines..."
          />
          <button
            type="button"
            class="yx-btn-primary"
            data-action="tr-copy"
          >
            Copy Transcript
          </button>
          <button
            type="button"
            class="yx-btn-ghost"
            data-action="tr-export-srt"
          >
            Download .SRT
          </button>
        </div>
      </section>

      <section aria-label="Transcript Lines">
        ${Card({
          eyebrow: `${video.title} · ${filtered.length} LINES`,
          iconName: 'scroll-text',
          title: 'Timestamped Transcript',
          bodyHtml: `<div class="yx-action-list">${linesHtml || '<p class="yx-text-muted">No matching transcript lines.</p>'}</div>`
        })}
      </section>
    </div>
  `;
}

/**
 * 6. Social Outliers View (Needs a data provider)
 */
export function renderSocialOutliersView() {
  const items = SocialOutliersAdapter.getItems();

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">TikTok &amp; IG Outliers</h1>
          <p class="yx-page-sub">Cross-platform short-form hooks and breakout audio tracks.</p>
        </div>
      </header>

      ${
        items.length === 0
          ? EmptyState({
              line: 'Needs a data provider.',
              providerNote: 'Requires TikTokAndInstagramAdapter (YOULYX_SOCIAL_PROVIDER_URL).',
              actionLabel: 'Open Settings',
              actionId: 'go-settings'
            })
          : ''
      }
    </div>
  `;
}

/**
 * 7. Post Scheduler View (Social — Needs a data provider)
 */
export function renderSchedulerView() {
  const posts = SchedulerAdapter.getInitialPosts();

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Post Scheduler</h1>
          <p class="yx-page-sub">Cross-platform short-form publishing queue.</p>
        </div>
      </header>

      ${
        posts.length === 0
          ? EmptyState({
              line: 'Needs a data provider.',
              providerNote: 'Requires TikTokAndInstagramAdapter (YOULYX_SOCIAL_PROVIDER_URL).',
              actionLabel: 'Open Settings',
              actionId: 'go-settings'
            })
          : ''
      }
    </div>
  `;
}

/**
 * 8. Bookmarks View (Zero seeded bookmarks)
 */
export function renderBookmarksView() {
  const bm = RemainingState.bookmarks;
  const tags = ['All', 'Idea', 'Hook', 'Thumbnail'];
  const filtered = bm.items.filter((i) => bm.tag === 'All' || i.tag === bm.tag);

  if (bm.items.length === 0) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Bookmarks &amp; Saved</h1>
            <p class="yx-page-sub">Saved videos, hooks, and packaging references.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'No saved bookmarks yet.',
          providerNote: 'Bookmark items while researching to collect them here.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const tagPills = tags
    .map(
      (t) => `
      <button
        type="button"
        class="yx-seg-btn ${bm.tag === t ? 'is-active' : ''}"
        data-action="bm-filter"
        data-payload="${sanitizeText(t)}"
      >
        ${sanitizeText(t)}
      </button>
    `
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Bookmarks &amp; Saved</h1>
          <p class="yx-page-sub">Your saved channel videos and packaging references.</p>
        </div>
        <div class="yx-header-meta">
          <div class="yx-seg-group" role="group" aria-label="Bookmark tag filter">${tagPills}</div>
        </div>
      </header>

      <section aria-label="Saved Items Grid" class="yx-grid-3">
        ${filtered
          .map((item) =>
            Card({
              id: `bm-${item.id}`,
              eyebrow: `${item.tag} · ${item.source}`,
              title: item.title,
              bodyHtml: item.videoId
                ? VideoThumbnail({
                    videoId: item.videoId,
                    thumbnailUrl: item.thumbnailUrl,
                    title: item.title,
                    duration: item.duration,
                    size: 'md'
                  })
                : '',
              primaryAction: {
                label: 'Open Video SEO',
                actionId: 'inspect-video-seo',
                payload: item.videoId,
                variant: 'ghost'
              },
              secondaryActions: [{ label: 'Remove Bookmark', actionId: 'bm-remove', payload: item.id }]
            })
          )
          .join('')}
      </section>
    </div>
  `;
}

/**
 * 9. Change History View (Before/After for Title, Description, Tags only; zero fabricated entries)
 */
export function renderChangeHistoryView() {
  const hi = RemainingState.history;
  const persistentMeta = Array.isArray(hi.persistentMeta) ? hi.persistentMeta : [];
  const packagingDiffs = Array.isArray(hi.packagingDiffs) ? hi.packagingDiffs : [];
  const hasAny = hi.items.length > 0 || persistentMeta.length > 0 || packagingDiffs.length > 0;

  if (!hasAny) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Change History &amp; Packaging Diffs</h1>
            <p class="yx-page-sub">Persistent SQLite rollback snapshots and automatically detected title/thumbnail changes.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'No metadata edits or packaging changes recorded yet.',
          providerNote: 'Edit metadata in Video SEO or run a VPH & Packaging Snapshot in Settings.',
          actionLabel: 'Open Video SEO',
          actionId: 'go-route',
          payload: 'video-seo'
        })}
      </div>
    `;
  }

  const persistentMetaHtml =
    persistentMeta.length > 0
      ? `
        <section aria-label="Live Push & Rollback Snapshots">
          <div class="yx-section-head">
            <h2 class="yx-section-title">Live YouTube Edits &amp; 1-Click Rollback</h2>
            <span class="yx-text-muted">Saved in SQLite before every live push</span>
          </div>
          <div class="yx-grid-2" style="gap:12px">
            ${persistentMeta
              .map((entry) =>
                Card({
                  id: `meta-chg-${entry.id}`,
                  eyebrow: `${entry.field} · ${new Date(entry.createdAt).toLocaleString()}`,
                  verdict: { status: entry.pushedLive ? 'good' : 'info', text: entry.pushedLive ? 'Live Push' : 'Local' },
                  title: entry.videoTitle || entry.videoId,
                  bodyHtml: `
                    <div class="yx-diff-box">
                      <div class="yx-diff-before"><strong>Before:</strong> ${sanitizeText(entry.before?.title || '—')}</div>
                      <div class="yx-diff-after"><strong>After:</strong> ${sanitizeText(entry.after?.title || '—')}</div>
                    </div>
                  `,
                  primaryAction:
                    entry.field !== 'Rollback'
                      ? {
                          label: 'Rollback to Before',
                          actionId: 'history-rollback',
                          payload: String(entry.id),
                          variant: 'ghost'
                        }
                      : null
                })
              )
              .join('')}
          </div>
        </section>
      `
      : '';

  const packagingDiffsHtml =
    packagingDiffs.length > 0
      ? `
        <section aria-label="Detected Packaging Changes">
          <div class="yx-section-head">
            <h2 class="yx-section-title">Detected Packaging History (Own &amp; Competitors)</h2>
            <span class="yx-text-muted">Captured automatically by VPH snapshots</span>
          </div>
          <div class="yx-grid-2" style="gap:12px">
            ${packagingDiffs
              .map((chg) =>
                Card({
                  id: `pkg-chg-${chg.id}`,
                  eyebrow: `${chg.scope.toUpperCase()} · ${chg.field.toUpperCase()} · ${new Date(chg.detectedAt).toLocaleString()}`,
                  verdict: { status: 'fix', text: `${Number(chg.viewsAtChange || 0).toLocaleString('en-US')} views` },
                  title: chg.videoId,
                  bodyHtml:
                    chg.field === 'thumbnail' &&
                    String(chg.oldValue || '').startsWith('/api/thumb-archive/') &&
                    String(chg.newValue || '').startsWith('/api/thumb-archive/')
                      ? `
                        <div class="yx-grid-2" style="gap:8px;margin-top:8px">
                          <div>
                            <div class="yx-text-muted" style="font-size:12px;margin-bottom:4px">Before Thumbnail</div>
                            <img src="${sanitizeText(chg.oldValue)}" alt="Previous thumbnail" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px" />
                          </div>
                          <div>
                            <div class="yx-text-muted" style="font-size:12px;margin-bottom:4px">After Thumbnail</div>
                            <img src="${sanitizeText(chg.newValue)}" alt="New thumbnail" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px" />
                          </div>
                        </div>
                      `
                      : `
                        <div class="yx-diff-box">
                          <div class="yx-diff-before"><strong>Old:</strong> ${sanitizeText(chg.oldValue)}</div>
                          <div class="yx-diff-after"><strong>New:</strong> ${sanitizeText(chg.newValue)}</div>
                        </div>
                      `
                })
              )
              .join('')}
          </div>
        </section>
      `
      : '';

  const types = ['All', 'Title', 'Description', 'Tags'];
  const filtered = hi.items.filter((i) => hi.type === 'All' || i.field === hi.type);

  const filterPills = types
    .map(
      (t) => `
      <button
        type="button"
        class="yx-seg-btn ${hi.type === t ? 'is-active' : ''}"
        data-action="hi-filter"
        data-payload="${sanitizeText(t)}"
      >
        ${sanitizeText(t)}
      </button>
    `
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Change History &amp; Packaging Diffs</h1>
          <p class="yx-page-sub">Persistent SQLite rollback snapshots, local edits, and detected title/thumbnail swaps.</p>
        </div>
        <div class="yx-header-meta">
          <div class="yx-seg-group" role="group" aria-label="Change field filter">${filterPills}</div>
        </div>
      </header>

      ${persistentMetaHtml}
      ${packagingDiffsHtml}

      ${
        filtered.length > 0
          ? `<section aria-label="Change History Cards" class="yx-grid-3">`
          : `<section aria-label="Change History Cards" style="display:none">`
      }
        ${filtered
          .map((item) =>
            Card({
              id: `hi-${item.id}`,
              eyebrow: `${item.field} · ${item.when}`,
              title: item.videoTitle,
              bodyHtml: `
                ${
                  item.videoId
                    ? VideoThumbnail({
                        videoId: item.videoId,
                        thumbnailUrl: item.thumbnailUrl,
                        title: item.videoTitle,
                        duration: item.duration,
                        size: 'md'
                      })
                    : ''
                }
                <div class="yx-diff-box">
                  <div class="yx-diff-row">
                    <span class="yx-eyebrow">BEFORE</span>
                    <p class="yx-diff-text">${sanitizeText(item.before)}</p>
                  </div>
                  <div class="yx-diff-row">
                    <span class="yx-eyebrow">AFTER</span>
                    <p class="yx-diff-text">${sanitizeText(item.after)}</p>
                  </div>
                </div>
              `,
              primaryAction: item.videoId
                ? {
                    label: 'Inspect in Video SEO',
                    actionId: 'inspect-video-seo',
                    payload: item.videoId,
                    variant: 'ghost'
                  }
                : null
            })
          )
          .join('')}
      </section>
    </div>
  `;
}
