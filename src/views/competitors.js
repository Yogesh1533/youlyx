import {
  Card,
  ChannelAvatar,
  DataTable,
  EmptyState,
  Skeleton,
  VerdictBadge
} from '../components/ui.js';
import {
  CompetitorIntelligenceAdapter,
  SimilarChannelsAdapter,
  safeLocale
} from '../providers/live-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';

export function renderCompetitorsView() {
  if (CompetitorIntelligenceAdapter.loading && CompetitorIntelligenceAdapter.competitors.length === 0) {
    return Skeleton({ lines: 4, cards: 2 });
  }

  const competitors = CompetitorIntelligenceAdapter.getSortedCompetitors();
  const errorMsg = CompetitorIntelligenceAdapter.validationError || '';
  const hasError = Boolean(errorMsg);

  const rowsHtml = competitors
    .map(
      (c) => `
      <tr>
        <td>
          <div class="yx-channel-cell">
            ${ChannelAvatar({
              avatarUrl: c.avatarUrl,
              name: c.name || c.title,
              handle: c.handle
            })}
            <div class="yx-video-cell-text">
              <strong>${sanitizeText(c.name || c.title)}</strong>
              <span class="yx-text-muted">${sanitizeText(c.handle)}</span>
            </div>
          </div>
        </td>
        <td><strong>${sanitizeText(safeLocale(c.subscribers ?? c.subs, '0'))}</strong></td>
        <td>${sanitizeText(safeLocale(c.uploads28d, '0'))}</td>
        <td><strong>${sanitizeText(safeLocale(c.medianViews, '0'))}</strong></td>
        <td>${VerdictBadge({ status: c.verdictStatus || 'fix', text: c.verdictText || 'Close Pace' })}</td>
        <td>
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="comp-remove"
            data-payload="${sanitizeText(c.competitorChannelId || c.id)}"
          >
            Remove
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
          <h1 class="yx-page-title">Competitors &amp; Niche List</h1>
          <p class="yx-page-sub">Track channels in this niche to power Outliers, VPH snapshots, and zero-quota RSS alerts.</p>
        </div>
        <div class="yx-header-meta">
          <button
            type="button"
            class="yx-btn-ghost"
            data-action="comp-rss-sync"
            ${competitors.length === 0 ? 'disabled' : ''}
          >
            0-Quota RSS Sync
          </button>
        </div>
      </header>

      <section class="yx-card" aria-label="Add Niche Channel">
        <form id="yx-comp-add-form" class="yx-comp-form" novalidate>
          <div class="yx-kw-search-row">
            <label for="yx-comp-input" class="yx-sr-only">Add channel by @handle</label>
            <input
              type="text"
              id="yx-comp-input"
              class="yx-kw-input ${hasError ? 'is-invalid' : ''}"
              placeholder="Add channel by @handle (e.g. @fireship)..."
              aria-invalid="${hasError ? 'true' : 'false'}"
              aria-describedby="yx-comp-error"
              autocomplete="off"
            />
            <button type="submit" class="yx-btn-primary" ${CompetitorIntelligenceAdapter.loadingHandle ? 'disabled' : ''}>
              ${CompetitorIntelligenceAdapter.loadingHandle ? 'Adding...' : 'Add by @handle'}
            </button>
          </div>
          <p id="yx-comp-error" class="yx-field-error" role="alert" ${hasError ? '' : 'hidden'}>
            ${sanitizeText(errorMsg)}
          </p>
        </form>
        <div class="yx-status-legend" aria-label="Verdict meaning">
          ${VerdictBadge({ status: 'good', text: 'You Lead' })}
          ${VerdictBadge({ status: 'fix', text: 'Close Pace' })}
          ${VerdictBadge({ status: 'problem', text: 'Ahead' })}
        </div>
      </section>

      ${
        competitors.length === 0
          ? EmptyState({
              line: 'Add 10-30 channels in this niche.',
              actionLabel: ''
            })
          : `<section aria-label="Niche Channel Table">
              ${DataTable({
                caption: 'Niche Channel List',
                columns: ['Channel', 'Subs', 'Uploads (28d)', 'Median Views', 'Verdict', 'Action'],
                rowsHtml
              })}
            </section>`
      }
    </div>
  `;
}

export function renderSimilarChannelsView() {
  if (SimilarChannelsAdapter.loading && SimilarChannelsAdapter.channels.length === 0) {
    return Skeleton({ lines: 3, cards: 3 });
  }

  const list = SimilarChannelsAdapter.getFiltered();

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Similar Channels</h1>
          <p class="yx-page-sub">Derived from featured channels in your niche list.</p>
        </div>
      </header>

      ${
        list.length === 0
          ? EmptyState({
              line:
                SimilarChannelsAdapter.nicheCount === 0
                  ? 'Add 10-30 channels in this niche.'
                  : 'No featured channels exposed in your niche list brandingSettings.',
              providerNote: 'From your niche list (channels.list brandingSettings).',
              actionLabel: 'Open Competitors',
              actionId: 'go-route',
              payload: 'competitors'
            })
          : `<section aria-label="Similar Channels Grid" class="yx-grid-3">
              ${list
                .map((c) =>
                  Card({
                    id: `sim-${c.id}`,
                    eyebrow: `${c.handle || c.name}`,
                    metric: `${safeLocale(c.subs, '0')} subs`,
                    verdict: {
                      status: 'good',
                      text: 'From your niche list'
                    },
                    title: c.featuredBy
                      ? `Featured by ${c.featuredBy} in your niche list.`
                      : 'Discovered from your niche list.',
                    bodyHtml: `
                      <div class="yx-channel-cell">
                        ${ChannelAvatar({ avatarUrl: c.avatarUrl, name: c.name, handle: c.handle })}
                        <strong>${sanitizeText(c.name)}</strong>
                      </div>
                    `,
                    primaryAction: {
                      label: 'Add to niche list',
                      actionId: 'sim-add-niche',
                      payload: c.handle || c.id,
                      variant: 'ghost'
                    }
                  })
                )
                .join('')}
            </section>`
      }
    </div>
  `;
}
