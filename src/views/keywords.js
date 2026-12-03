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

export const KeywordIntelState = {
  expanding: false,
  expansion: null,
  intentFilter: 'All',
  ranks: [],
  checkingRank: false,
  rankError: ''
};

export function renderKeywordsView() {
  const items = KeywordVolumeAdapter.items || [];
  const cur = KeywordVolumeAdapter.currentResult || items[0] || null;
  const remaining = KeywordVolumeAdapter.searchListRemaining ?? 50;
  const cap = KeywordVolumeAdapter.searchListCap ?? 50;
  const exp = KeywordIntelState.expansion;
  const ranks = Array.isArray(KeywordIntelState.ranks) ? KeywordIntelState.ranks : [];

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
          <button
            type="button"
            class="yx-btn-ghost"
            data-action="kw-expand-zero-quota"
            data-payload="modifiers"
            ${KeywordIntelState.expanding ? 'disabled' : ''}
          >
            ${KeywordIntelState.expanding ? 'Expanding...' : 'Expand Long-Tail (0 Quota)'}
          </button>
          <button
            type="button"
            class="yx-btn-ghost"
            data-action="kw-expand-zero-quota"
            data-payload="deep"
            ${KeywordIntelState.expanding ? 'disabled' : ''}
          >
            Deep A–Z (0 Quota)
          </button>
          <button
            type="button"
            class="yx-btn-ghost"
            data-action="kw-check-rank"
            ${KeywordIntelState.checkingRank ? 'disabled' : ''}
          >
            ${KeywordIntelState.checkingRank ? 'Checking...' : 'Check My Rank'}
          </button>
        </form>
        ${
          KeywordVolumeAdapter.error
            ? `<p class="yx-field-error" role="alert">${sanitizeText(KeywordVolumeAdapter.error)}</p>`
            : ''
        }
        ${
          KeywordIntelState.rankError
            ? `<p class="yx-field-error" role="alert">${sanitizeText(KeywordIntelState.rankError)}</p>`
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
        exp && Array.isArray(exp.keywords) && exp.keywords.length > 0
          ? (() => {
              const intents = ['All', 'Tutorial', 'Comparison', 'Problem / Fix', 'Review / List', 'Discovery'];
              const activeIntent = KeywordIntelState.intentFilter || 'All';
              const filtered = exp.keywords.filter(
                (k) => activeIntent === 'All' || k.intent === activeIntent
              );
              const season = exp.seasonality;
              const seasonBadge = season?.available
                ? VerdictBadge({
                    status: season.verdictStatus,
                    text: `12m Trend: ${season.verdictText} (${season.momentumPct >= 0 ? '+' : ''}${season.momentumPct}%)`
                  })
                : VerdictBadge({ status: 'info', text: '0 API Quota Used' });

              return `
                <section class="yx-card" aria-label="Zero-Quota Long-Tail Keyword Expansion">
                  <div class="yx-card-top" style="flex-wrap:wrap;gap:8px">
                    <div>
                      <span class="yx-eyebrow">0-QUOTA LONG-TAIL EXPANSION · "${sanitizeText(exp.query)}"</span>
                      <div class="yx-text-muted">${exp.totalFound} real viewer searches discovered${season?.available && season.peakLabel ? ` · Peak: ${sanitizeText(season.peakLabel)}` : ''}</div>
                    </div>
                    ${seasonBadge}
                  </div>
                  <div class="yx-seg-group" style="margin:12px 0;flex-wrap:wrap" role="group" aria-label="Intent filter">
                    ${intents
                      .map((intent) => {
                        const cnt =
                          intent === 'All'
                            ? exp.keywords.length
                            : (exp.clusters?.[intent] || []).length;
                        return `
                          <button
                            type="button"
                            class="yx-seg-btn ${activeIntent === intent ? 'is-active' : ''}"
                            data-action="kw-intent-filter"
                            data-payload="${sanitizeText(intent)}"
                          >
                            ${sanitizeText(intent)} (${cnt})
                          </button>
                        `;
                      })
                      .join('')}
                  </div>
                  ${DataTable({
                    caption: 'Discovered Long-Tail YouTube Searches',
                    columns: ['Search Query', 'Viewer Intent', 'Demand Signal', 'Action'],
                    rowsHtml: filtered
                      .slice(0, 25)
                      .map(
                        (k) => `
                        <tr>
                          <td><strong>${sanitizeText(k.keyword)}</strong></td>
                          <td>${VerdictBadge({ status: k.intent === 'Tutorial' || k.intent === 'Problem / Fix' ? 'good' : 'fix', text: k.intent })}</td>
                          <td><strong>${k.demandScore}/100</strong> <span class="yx-text-muted">(rank #${k.bestRank})</span></td>
                          <td>
                            <div class="yx-row-actions">
                              <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="keyword-to-title" data-payload="${sanitizeText(k.keyword)}">Titles</button>
                            </div>
                          </td>
                        </tr>
                      `
                      )
                      .join('')
                  })}
                </section>
              `;
            })()
          : ''
      }

      ${
        ranks.length > 0
          ? `
            <section class="yx-card" aria-label="Your Channel Search Rank Tracker">
              <div class="yx-card-top">
                <span class="yx-eyebrow">YOUR CHANNEL SEARCH RANK TRACKER (TOP 25)</span>
                ${VerdictBadge({ status: 'good', text: `${ranks.length} Tracked` })}
              </div>
              ${DataTable({
                caption: 'Channel Search Rankings',
                columns: ['Keyword', 'Your Rank', 'Movement', 'Ranking Video'],
                rowsHtml: ranks
                  .slice(0, 15)
                  .map((r) => {
                    const rankBadge =
                      r.rank !== null
                        ? VerdictBadge({ status: r.rank <= 5 ? 'good' : r.rank <= 15 ? 'fix' : 'problem', text: `#${r.rank}` })
                        : VerdictBadge({ status: 'problem', text: 'Outside Top 25' });
                    const deltaText =
                      r.delta === null
                        ? 'First check'
                        : r.delta > 0
                          ? `+${r.delta} spots`
                          : r.delta < 0
                            ? `${r.delta} spots`
                            : 'No change';
                    return `
                      <tr>
                        <td><strong>${sanitizeText(r.keyword)}</strong></td>
                        <td>${rankBadge}</td>
                        <td><span class="yx-text-muted">${sanitizeText(deltaText)}</span></td>
                        <td>${sanitizeText(r.videoTitle || '—')}</td>
                      </tr>
                    `;
                  })
                  .join('')
              })}
            </section>
          `
          : ''
      }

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
