import {
  Card,
  ChannelAvatar,
  DataTable,
  EmptyState,
  Skeleton,
  VerdictBadge,
  VideoThumbnail
} from '../components/ui.js';
import { KeywordVolumeAdapter, safeLocale } from '../providers/live-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';

const FORMULA_TOOLTIP =
  'Opportunity score (0-100, estimate) = 55% demand proxy (YouTube autocomplete suggestion rank & count) + 45% inverse competition (log-scaled median views & median channel subscribers of top 10 search.list videos).';

export function renderKeywordsView() {
  const items = KeywordVolumeAdapter.items || [];
  const cur = KeywordVolumeAdapter.currentResult || items[0] || null;
  const remaining = KeywordVolumeAdapter.searchListRemaining ?? 50;
  const cap = KeywordVolumeAdapter.searchListCap ?? 50;

  const cardsHtml = items
    .slice(0, 6)
    .map((item) =>
      Card({
        id: `kw-card-${item.keyword.replace(/[^a-z0-9]/gi, '-')}`,
        eyebrow: item.keyword.toUpperCase(),
        iconName: 'search',
        metric: `${Number(item.opportunityScore)}/100 (estimate)`,
        verdict: {
          status: item.verdictStatus || 'fix',
          text: item.verdictText || 'Okay'
        },
        title: `${item.suggestionCount} suggestions · Top 10 median ${safeLocale(item.medianViews, '0')} views.`,
        bodyHtml: `
          <div class="yx-kw-meta-line">
            <span class="yx-text-muted">Median channel subs: ${sanitizeText(safeLocale(item.medianSubs, '0'))}</span>
            <span class="yx-tooltip-chip" tabindex="0" title="${sanitizeText(FORMULA_TOOLTIP)}" aria-label="${sanitizeText(FORMULA_TOOLTIP)}">Formula ⓘ</span>
          </div>
          ${
            Array.isArray(item.suggestions) && item.suggestions.length > 0
              ? `<div class="yx-tag-cloud" style="margin-top:8px">
                  ${item.suggestions
                    .slice(0, 5)
                    .map((s) => `<span class="yx-tag-pill">${sanitizeText(s)}</span>`)
                    .join('')}
                </div>`
              : `<p class="yx-text-muted" style="margin-top:8px">Autocomplete suggest endpoint returned no suggestions.</p>`
          }
        `,
        primaryAction: {
          label: 'Send to Title Studio',
          actionId: 'keyword-to-title',
          payload: item.keyword,
          variant: 'ghost'
        }
      })
    )
    .join('');

  const topVideos = Array.isArray(cur?.topVideos) ? cur.topVideos : [];
  const topRowsHtml = topVideos
    .map(
      (v) => `
      <tr>
        <td>
          <div class="yx-video-cell">
            ${VideoThumbnail({
              videoId: v.videoId,
              thumbnailUrl: v.thumbnailUrl,
              title: v.title,
              duration: v.duration,
              size: 'sm'
            })}
            <div class="yx-video-cell-text">
              <strong>${sanitizeText(v.title)}</strong>
            </div>
          </div>
        </td>
        <td>
          <div class="yx-channel-cell">
            ${ChannelAvatar({
              avatarUrl: v.channelAvatarUrl,
              name: v.channelTitle,
              handle: v.channelHandle
            })}
            <span>${sanitizeText(v.channelTitle)}</span>
          </div>
        </td>
        <td><strong>${sanitizeText(safeLocale(v.views, '0'))}</strong></td>
        <td>${sanitizeText(safeLocale(v.channelSubs, '0'))}</td>
      </tr>
    `
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Keywords</h1>
          <p class="yx-page-sub">Autocomplete demand proxy against top 10 competition (estimate).</p>
        </div>
        <div class="yx-header-meta">
          <div class="yx-stat-chip" title="${sanitizeText(FORMULA_TOOLTIP)}">
            <span class="yx-eyebrow">SEARCH.LIST QUOTA</span>
            <strong>${remaining}/${cap} remaining today</strong>
          </div>
        </div>
      </header>

      <section class="yx-card" aria-label="Keyword Search">
        <form id="yx-keywords-form" class="yx-kw-search-row">
          <label for="yx-keywords-input" class="yx-sr-only">Keyword query</label>
          <input
            type="text"
            id="yx-keywords-input"
            class="yx-kw-input"
            value="${sanitizeText(KeywordVolumeAdapter.currentQuery)}"
            placeholder="Enter a keyword (100 units per new search.list lookup)..."
            autocomplete="off"
          />
          <button type="submit" class="yx-btn-primary" ${KeywordVolumeAdapter.loading ? 'disabled' : ''}>
            ${KeywordVolumeAdapter.loading ? 'Analyzing...' : 'Analyze Keyword'}
          </button>
        </form>
        ${
          KeywordVolumeAdapter.error
            ? `<p class="yx-field-error" role="alert">${sanitizeText(KeywordVolumeAdapter.error)}</p>`
            : ''
        }
        <div class="yx-status-legend">
          ${VerdictBadge({ status: 'good', text: 'Good (65-100 estimate)' })}
          ${VerdictBadge({ status: 'fix', text: 'Okay (40-64 estimate)' })}
          ${VerdictBadge({ status: 'problem', text: 'Hard (<40 estimate)' })}
          <span class="yx-tooltip-chip" tabindex="0" title="${sanitizeText(FORMULA_TOOLTIP)}">Hover for formula ⓘ</span>
        </div>
      </section>

      ${
        KeywordVolumeAdapter.loading
          ? Skeleton({ lines: 4, cards: 3 })
          : items.length === 0
            ? EmptyState({
                line: 'Enter a keyword above to compute opportunity score (estimate).',
                providerNote: `${remaining} of ${cap} search.list calls remaining today.`,
                actionLabel: ''
              })
            : `<section aria-label="Analyzed Keywords" class="yx-grid-3">
                ${cardsHtml}
              </section>
              ${
                topVideos.length > 0
                  ? `<section aria-label="Top 10 Search Results">
                      <div class="yx-section-head">
                        <h2 class="yx-section-title">Top 10 Results for "${sanitizeText(cur.keyword)}"</h2>
                        <span class="yx-text-muted">Median: ${sanitizeText(safeLocale(cur.medianViews, '0'))} views · ${sanitizeText(safeLocale(cur.medianSubs, '0'))} subs</span>
                      </div>
                      ${DataTable({
                        caption: 'Top 10 YouTube Search Results',
                        columns: ['Video', 'Channel', 'Views', 'Channel Subs'],
                        rowsHtml: topRowsHtml
                      })}
                    </section>`
                  : ''
              }`
      }
    </div>
  `;
}
