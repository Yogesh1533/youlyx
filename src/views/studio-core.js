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

      <section aria-label="Image Generation Empty State">
        <div class="yx-section-head">
          <h2 class="yx-section-title">Image Generation</h2>
        </div>
        ${EmptyState({
          line: 'Image generation provider is not configured.',
          providerNote: 'Requires YOULYX_IMAGE_API_KEY in .env.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </section>
    </div>
  `;
}
