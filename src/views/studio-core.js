import {
  Card,
  DataTable,
  EmptyState,
  Skeleton,
  VerdictBadge,
  VideoThumbnail
} from '../components/ui.js';
import { ProviderState } from '../providers/index.js';
import {
  ThumbnailStudioAdapter,
  TitleStudioAdapter
} from '../providers/live-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';

export function renderTitlesView() {
  const llmConfigured = Boolean(ProviderState.providers?.llm?.configured);
  const ch = ProviderState.selectedChannel;
  const formatProfile = ch?.formatProfile || 'longform';

  if (!llmConfigured) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Title Studio</h1>
            <p class="yx-page-sub">Title variants scored 0-100 per format profile (estimate).</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Configure LLMProvider in .env to generate titles.',
          providerNote: 'Requires YOULYX_LLM_PROVIDER, BASE_URL, API_KEY, MODEL, MAX_TOKENS, DAILY_CAP.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const variants = TitleStudioAdapter.getFilteredVariants();
  const rowsHtml = variants
    .map(
      (v) => `
      <tr>
        <td><strong>${Number(v.score ?? 0)}/100 (estimate)</strong></td>
        <td><strong>${sanitizeText(v.title)}</strong></td>
        <td>${VerdictBadge({ status: v.verdictStatus || 'fix', text: v.verdictText || v.angle || 'Scored' })}</td>
        <td>${Number(v.chars)} chars</td>
        <td>
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="title-copy"
            data-payload="${sanitizeText(v.title)}"
          >
            Copy
          </button>
        </td>
      </tr>
    `
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Titles</h1>
          <p class="yx-page-sub">
            ${
              formatProfile === 'shorts'
                ? 'Shorts profile: scored 0-100 on hook strength and length ≤40 chars (estimate).'
                : 'Long-form profile: scored 0-100 on length 40-70 chars and keyword in first 3 words (estimate).'
            }
          </p>
        </div>
      </header>

      <section class="yx-card" aria-label="Title Generator">
        <form id="yx-titles-form" class="yx-kw-search-row">
          <label for="yx-titles-topic" class="yx-sr-only">Video topic</label>
          <input
            type="text"
            id="yx-titles-topic"
            class="yx-kw-input"
            value="${sanitizeText(TitleStudioAdapter.topic)}"
            placeholder="Enter a video topic..."
          />
          <label for="yx-titles-kw" class="yx-sr-only">Target keyword</label>
          <input
            type="text"
            id="yx-titles-kw"
            class="yx-kw-input"
            style="max-width:240px"
            value="${sanitizeText(TitleStudioAdapter.targetKeyword)}"
            placeholder="Target keyword (first 3 words)..."
          />
          <button type="submit" class="yx-btn-primary" ${TitleStudioAdapter.loading ? 'disabled' : ''}>
            ${TitleStudioAdapter.loading ? 'Generating...' : 'Generate Titles'}
          </button>
        </form>
        ${
          TitleStudioAdapter.error
            ? `<p class="yx-field-error" role="alert">${sanitizeText(TitleStudioAdapter.error)}</p>`
            : ''
        }
      </section>

      ${
        TitleStudioAdapter.loading
          ? Skeleton({ lines: 4, cards: 1 })
          : variants.length > 0
            ? DataTable({
                caption: 'Scored Title Variants',
                columns: ['Score (estimate)', 'Title Variant', 'Verdict', 'Length', 'Action'],
                rowsHtml
              })
            : EmptyState({
                line: 'Enter a topic above and click Generate Titles.',
                providerNote: `Profile: ${formatProfile === 'shorts' ? 'Shorts (≤40 chars)' : 'Long-form (40-70 chars)'}.`,
                actionLabel: ''
              })
      }
    </div>
  `;
}

export const ThumbnailLabState = {
  uploadedDataUrl: '',
  draftTitle: '',
  surfaceTheme: 'dark',
  grayscale: false,
  squintBlur: false,
  genPrompt: '',
  genLoading: false,
  genImageUrl: '',
  genError: ''
};

export function renderThumbnailsView() {
  const ch = ProviderState.selectedChannel;
  const formatProfile = ch?.formatProfile || 'longform';

  if (formatProfile === 'shorts') {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Thumbnails</h1>
            <p class="yx-page-sub">Format profile: Shorts.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Thumbnail critique is off for Shorts channels.',
          providerNote: 'Switch to a long-form channel to critique 16:9 thumbnails.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const ownVideos = Array.isArray(ProviderState.today?.videos) ? ProviderState.today.videos : [];
  if (!ThumbnailStudioAdapter.selectedVideoId && ownVideos[0]) {
    ThumbnailStudioAdapter.selectedVideoId = ownVideos[0].id;
  }
  const selectedVideo =
    ownVideos.find((v) => v.id === ThumbnailStudioAdapter.selectedVideoId) || ownVideos[0] || null;
  const activeCritique =
    ThumbnailStudioAdapter.critiques.find((c) => c.videoId === selectedVideo?.id) ||
    ThumbnailStudioAdapter.critiques[0] ||
    null;

  const videoOptionsHtml = ownVideos
    .map(
      (v) =>
        `<option value="${sanitizeText(v.id)}" ${v.id === selectedVideo?.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Thumbnails</h1>
          <p class="yx-page-sub">Vision critique on your own channel thumbnails (face, contrast, text size).</p>
        </div>
        <div class="yx-header-meta">
          <div class="yx-stat-chip">
            <span class="yx-eyebrow">VISION CAP</span>
            <strong>${ThumbnailStudioAdapter.visionCallsRemaining}/${ThumbnailStudioAdapter.visionDailyCap} remaining today</strong>
          </div>
        </div>
      </header>

      ${
        !ThumbnailStudioAdapter.visionConfigured
          ? EmptyState({
              line: 'Vision model not configured in .env.',
              providerNote: ThumbnailStudioAdapter.visionError || 'Set YOULYX_VISION_MODEL in .env.',
              actionLabel: 'Open Settings',
              actionId: 'go-settings'
            })
          : ownVideos.length === 0
            ? EmptyState({
                line: 'No uploaded channel thumbnails available to critique yet.',
                actionLabel: 'Open Settings',
                actionId: 'go-settings'
              })
            : `<section class="yx-grid-2" aria-label="Thumbnail Vision Critique">
                <div class="yx-card">
                  <div class="yx-card-top">
                    <span class="yx-eyebrow">PICK YOUR THUMBNAIL</span>
                    ${VerdictBadge({ status: 'good', text: ThumbnailStudioAdapter.visionModel })}
                  </div>
                  <div class="yx-field-group">
                    <label for="yx-thumb-video-select" class="yx-sr-only">Choose channel video</label>
                    <select id="yx-thumb-video-select" class="yx-select" data-action="thumb-select-video">
                      ${videoOptionsHtml}
                    </select>
                  </div>
                  ${
                    selectedVideo
                      ? VideoThumbnail({
                          videoId: selectedVideo.id,
                          thumbnailUrl: `https://i.ytimg.com/vi/${selectedVideo.id}/hqdefault.jpg`,
                          title: selectedVideo.title,
                          duration: selectedVideo.duration,
                          size: 'lg'
                        })
                      : ''
                  }
                  ${
                    ThumbnailStudioAdapter.error
                      ? `<p class="yx-field-error" role="alert">${sanitizeText(ThumbnailStudioAdapter.error)}</p>`
                      : ''
                  }
                  <div class="yx-card-footer">
                    <button
                      type="button"
                      class="yx-btn-primary"
                      data-action="thumb-run-critique"
                      data-payload="${sanitizeText(selectedVideo?.id || '')}"
                      ${ThumbnailStudioAdapter.loading ? 'disabled' : ''}
                    >
                      ${ThumbnailStudioAdapter.loading ? 'Analyzing Thumbnail...' : 'Critique Thumbnail'}
                    </button>
                  </div>
                </div>

                ${
                  ThumbnailStudioAdapter.loading
                    ? Skeleton({ lines: 3, cards: 1 })
                    : activeCritique
                      ? Card({
                          eyebrow: '3-POINT VISION CRITIQUE',
                          metric: '3 Checks',
                          verdict: { status: 'good', text: 'Reviewed' },
                          title: activeCritique.videoTitle,
                          bodyHtml: `
                            <ul class="yx-clean-list">
                              ${(activeCritique.bullets || [])
                                .map(
                                  (b) => `
                                <li>
                                  <strong>${sanitizeText(b.aspect)}:</strong>
                                  <span>${sanitizeText(b.text)}</span>
                                </li>
                              `
                                )
                                .join('')}
                            </ul>
                          `
                        })
                      : Card({
                          eyebrow: '3-POINT VISION CRITIQUE',
                          metric: 'Ready',
                          verdict: { status: 'fix', text: 'Awaiting Run' },
                          title: 'Click Critique Thumbnail for face, contrast, and text size feedback.'
                        })
                }
              </section>`
      }

      <section aria-label="Local Thumbnail Packaging Lab" class="yx-card">
        <div class="yx-card-top">
          <span class="yx-eyebrow">PACKAGING PREVIEW LAB (100% LOCAL)</span>
          ${VerdictBadge({ status: 'good', text: '3 Feed Sizes + Legibility' })}
        </div>
        <h2 class="yx-section-title" style="margin:6px 0">Test How Your Thumbnail &amp; Title Compete in Feed</h2>
        <p class="yx-page-sub" style="margin-bottom:12px">
          Upload any draft PNG/JPG/WebP or preview your selected upload across Desktop Home, Mobile Feed, and 168×94 Sidebar.
        </p>

        <div class="yx-grid-2" style="gap:12px;margin-bottom:14px">
          <label class="yx-video-cell-text">
            <span class="yx-text-muted">Draft Title</span>
            <input
              type="text"
              id="yx-thumb-lab-title"
              class="yx-select"
              placeholder="Enter draft video title to check mobile truncation..."
              value="${sanitizeText(ThumbnailLabState.draftTitle || selectedVideo?.title || '')}"
            />
          </label>
          <label class="yx-video-cell-text">
            <span class="yx-text-muted">Upload Local Thumbnail Draft (Optional)</span>
            <input
              type="file"
              id="yx-thumb-lab-file"
              class="yx-select"
              accept="image/png,image/jpeg,image/webp"
            />
          </label>
        </div>

        <div class="yx-row-actions" style="flex-wrap:wrap;margin-bottom:14px">
          <button
            type="button"
            class="yx-seg-btn ${ThumbnailLabState.surfaceTheme === 'dark' ? 'is-active' : ''}"
            data-action="thumb-lab-surface"
            data-payload="dark"
          >
            YouTube Dark
          </button>
          <button
            type="button"
            class="yx-seg-btn ${ThumbnailLabState.surfaceTheme === 'light' ? 'is-active' : ''}"
            data-action="thumb-lab-surface"
            data-payload="light"
          >
            YouTube Light
          </button>
          <button
            type="button"
            class="yx-seg-btn ${ThumbnailLabState.grayscale ? 'is-active' : ''}"
            data-action="thumb-lab-toggle"
            data-payload="grayscale"
          >
            Grayscale Contrast
          </button>
          <button
            type="button"
            class="yx-seg-btn ${ThumbnailLabState.squintBlur ? 'is-active' : ''}"
            data-action="thumb-lab-toggle"
            data-payload="squintBlur"
          >
            Squint Blur (4px)
          </button>
        </div>

        ${(() => {
          const previewSrc =
            ThumbnailLabState.uploadedDataUrl ||
            ThumbnailLabState.genImageUrl ||
            (selectedVideo ? `https://i.ytimg.com/vi/${selectedVideo.id}/hqdefault.jpg` : '');
          const previewTitle =
            ThumbnailLabState.draftTitle || selectedVideo?.title || 'Your Video Title Preview';
          const isLight = ThumbnailLabState.surfaceTheme === 'light';
          const surfaceBg = isLight ? '#ffffff' : '#0f0f0f';
          const surfaceFg = isLight ? '#0f0f0f' : '#f1f1f1';
          const surfaceMuted = isLight ? '#606060' : '#aaaaaa';
          const filters = [
            ThumbnailLabState.grayscale ? 'grayscale(1)' : '',
            ThumbnailLabState.squintBlur ? 'blur(4px)' : ''
          ]
            .filter(Boolean)
            .join(' ');
          const imgFilterStyle = filters ? `filter:${filters};` : '';

          if (!previewSrc) {
            return `<p class="yx-text-muted">Upload a local thumbnail image above or connect a channel to preview.</p>`;
          }

          return `
            <div style="background:${surfaceBg};color:${surfaceFg};padding:16px;border-radius:12px;border:1px solid var(--yx-border)">
              <div class="yx-grid-3" style="gap:16px;align-items:start">
                <div>
                  <div style="font-size:12px;color:${surfaceMuted};margin-bottom:6px">DESKTOP HOME (360×202)</div>
                  <img src="${sanitizeText(previewSrc)}" alt="Desktop preview" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;${imgFilterStyle}" />
                  <div style="font-weight:600;margin-top:8px;font-size:15px;line-height:1.35">${sanitizeText(previewTitle)}</div>
                  <div style="font-size:12px;color:${surfaceMuted};margin-top:4px">${sanitizeText(ch?.title || 'Your Channel')} · 12K views · 2 hours ago</div>
                </div>
                <div>
                  <div style="font-size:12px;color:${surfaceMuted};margin-bottom:6px">MOBILE FEED (320px)</div>
                  <div style="max-width:260px">
                    <img src="${sanitizeText(previewSrc)}" alt="Mobile preview" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;${imgFilterStyle}" />
                    <div style="font-weight:600;margin-top:6px;font-size:14px;line-height:1.3">${sanitizeText(previewTitle.slice(0, 62))}${previewTitle.length > 62 ? '…' : ''}</div>
                    <div style="font-size:11px;color:${surfaceMuted};margin-top:2px">${sanitizeText(ch?.handle || '@channel')} · 12K views</div>
                  </div>
                </div>
                <div>
                  <div style="font-size:12px;color:${surfaceMuted};margin-bottom:6px">SIDEBAR SUGGESTED (168×94)</div>
                  <div style="display:flex;gap:8px;align-items:flex-start">
                    <img src="${sanitizeText(previewSrc)}" alt="Sidebar preview" style="width:168px;height:94px;object-fit:cover;border-radius:6px;flex-shrink:0;${imgFilterStyle}" />
                    <div>
                      <div style="font-weight:600;font-size:13px;line-height:1.25">${sanitizeText(previewTitle.slice(0, 48))}${previewTitle.length > 48 ? '…' : ''}</div>
                      <div style="font-size:11px;color:${surfaceMuted};margin-top:4px">${sanitizeText(ch?.title || 'Your Channel')}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          `;
        })()}
      </section>

      <section aria-label="BYO Image Generation" class="yx-card">
        <div class="yx-card-top">
          <span class="yx-eyebrow">BYO IMAGE GENERATION (IMAGEN / OPENAI / LOCAL FLUX)</span>
          ${VerdictBadge({
            status: ProviderState.settingsConfig?.imageGen?.configured ? 'good' : 'fix',
            text: ProviderState.settingsConfig?.imageGen?.configured
              ? ProviderState.settingsConfig.imageGen.model || 'Ready'
              : 'Configure in .env'
          })}
        </div>
        <form id="yx-thumb-gen-form" class="yx-row-actions" style="margin-top:10px;gap:10px;flex-wrap:wrap">
          <input
            type="text"
            id="yx-thumb-gen-prompt"
            class="yx-select"
            style="flex:1;min-width:240px"
            placeholder="Describe a high-contrast 16:9 thumbnail concept (e.g. dramatic developer desk, glowing local server, 3-word bold hook)..."
            value="${sanitizeText(ThumbnailLabState.genPrompt)}"
          />
          <button type="submit" class="yx-btn-ghost" ${ThumbnailLabState.genLoading ? 'disabled' : ''}>
            ${ThumbnailLabState.genLoading ? 'Generating...' : 'Generate Draft'}
          </button>
        </form>
        ${
          ThumbnailLabState.genError
            ? `<p class="yx-field-error" style="margin-top:8px" role="alert">${sanitizeText(ThumbnailLabState.genError)}</p>`
            : ''
        }
      </section>
    </div>
  `;
}
