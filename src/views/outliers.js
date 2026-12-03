import {
  Card,
  ChannelAvatar,
  EmptyState,
  Skeleton,
  VideoThumbnail
} from '../components/ui.js';
import { ProviderState } from '../providers/index.js';
import {
  AnalyticsAdapter,
  OutlierAndTrendingAdapter,
  safeFixed,
  safeLocale
} from '../providers/live-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';

export const HiddenDiscoveryState = {
  query: '',
  maxSubscribers: 100000,
  loading: false,
  error: '',
  items: []
};

export function renderOutliersView() {
  if (OutlierAndTrendingAdapter.outliersLoading && OutlierAndTrendingAdapter.outliers.length === 0) {
    return Skeleton({ lines: 4, cards: 3 });
  }

  const ch = ProviderState.selectedChannel;
  const formatProfile = ch?.formatProfile || 'longform';
  const items = OutlierAndTrendingAdapter.getOutliers();
  const discovered = Array.isArray(HiddenDiscoveryState.items) ? HiddenDiscoveryState.items : [];

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Outliers</h1>
          <p class="yx-page-sub">
            Discover hidden breakout videos from small channels in any niche + track your competitor outliers${formatProfile === 'shorts' ? ' (≤180s Shorts)' : ''}.
          </p>
        </div>
        <div class="yx-header-meta">
          <button
            type="button"
            class="yx-btn-ghost"
            data-action="outliers-refresh"
            ${OutlierAndTrendingAdapter.outliersLoading ? 'disabled' : ''}
          >
            ${OutlierAndTrendingAdapter.outliersLoading ? 'Scanning...' : 'Refresh Tracked'}
          </button>
        </div>
      </header>

      <section class="yx-card" aria-label="Discover Hidden Niche Outliers">
        <div class="yx-card-top">
          <span class="yx-eyebrow">HIDDEN SMALL-CHANNEL OUTLIER DISCOVERY (ANY NICHE)</span>
          <span class="yx-text-muted">Scores views vs 0-quota RSS rolling median + views/sub</span>
        </div>
        <form id="yx-discover-outliers-form" class="yx-row-actions" style="margin-top:10px;gap:10px;flex-wrap:wrap">
          <input
            type="text"
            id="yx-discover-query"
            class="yx-select"
            style="flex:1;min-width:220px"
            placeholder="Enter any niche topic (e.g. woodworking jigs, local ai, indie games, personal finance)..."
            value="${sanitizeText(HiddenDiscoveryState.query)}"
          />
          <select id="yx-discover-max-subs" class="yx-select" aria-label="Max channel subscribers">
            <option value="10000" ${Number(HiddenDiscoveryState.maxSubscribers) === 10000 ? 'selected' : ''}>≤ 10K subs</option>
            <option value="25000" ${Number(HiddenDiscoveryState.maxSubscribers) === 25000 ? 'selected' : ''}>≤ 25K subs</option>
            <option value="100000" ${Number(HiddenDiscoveryState.maxSubscribers) === 100000 ? 'selected' : ''}>≤ 100K subs</option>
            <option value="0" ${Number(HiddenDiscoveryState.maxSubscribers) === 0 ? 'selected' : ''}>Any size</option>
          </select>
          <button type="submit" class="yx-btn-primary" ${HiddenDiscoveryState.loading ? 'disabled' : ''}>
            ${HiddenDiscoveryState.loading ? 'Discovering...' : 'Discover Outliers'}
          </button>
        </form>
        ${
          HiddenDiscoveryState.error
            ? `<p class="yx-field-error" style="margin-top:8px" role="alert">${sanitizeText(HiddenDiscoveryState.error)}</p>`
            : ''
        }
      </section>

      ${
        discovered.length > 0
          ? `
            <section aria-label="Discovered Hidden Outliers">
              <div class="yx-section-head">
                <h2 class="yx-section-title">Discovered Hidden Outliers</h2>
                <span class="yx-text-muted">${discovered.length} breakout videos from small/emerging channels</span>
              </div>
              <div class="yx-grid-3">
                ${discovered
                  .map((item) => {
                    const score = Number(item.outlierScore) || 0;
                    const status = score >= 3.0 ? 'good' : score >= 1.5 ? 'fix' : 'problem';
                    return Card({
                      id: `disc-${item.videoId}`,
                      eyebrow: `${item.channelHandle || item.channelTitle} · ${AnalyticsAdapter.formatCompact(item.subscribers)} subs`,
                      metric: `${safeFixed(score, 1, '1.0')}×`,
                      verdict: {
                        status,
                        text:
                          item.baselineSource === 'rss-15-median'
                            ? `${safeFixed(item.viewsPerSub, 1, '0.0')}× subs`
                            : 'views/sub'
                      },
                      title: item.title,
                      bodyHtml: `
                        ${VideoThumbnail({
                          videoId: item.videoId,
                          thumbnailUrl: item.thumbnailUrl,
                          title: item.title,
                          duration: item.duration,
                          badge: `${safeFixed(score, 1, '1.0')}×`,
                          size: 'md'
                        })}
                        <div class="yx-channel-cell" style="margin-top:10px">
                          ${ChannelAvatar({
                            avatarUrl: item.channelAvatarUrl,
                            name: item.channelTitle,
                            handle: item.channelHandle
                          })}
                          <div class="yx-video-cell-text">
                            <strong>${sanitizeText(item.channelTitle)}</strong>
                            <span class="yx-text-muted">${sanitizeText(safeLocale(item.views, '0'))} views${item.channelMedianViews > 0 ? ` vs ${AnalyticsAdapter.formatCompact(item.channelMedianViews)} median` : ''}</span>
                          </div>
                        </div>
                      `,
                      primaryAction: {
                        label: 'Track Channel',
                        actionId: 'discover-track-channel',
                        payload: item.channelId || item.channelHandle,
                        variant: 'ghost'
                      }
                    });
                  })
                  .join('')}
              </div>
            </section>
          `
          : ''
      }

      ${
        items.length === 0
          ? EmptyState({
              line:
                OutlierAndTrendingAdapter.nicheCount === 0
                  ? 'Add 10-30 channels in this niche.'
                  : formatProfile === 'shorts'
                    ? 'No videos ≤180s found over the last 90 days in your niche list.'
                    : 'No outlier videos found over the last 90 days in your niche list.',
              actionLabel: 'Open Competitors',
              actionId: 'go-route',
              payload: 'competitors'
            })
          : `<section aria-label="Outlier Videos" class="yx-grid-3">
              ${items
                .map((item) => {
                  const score = Number(item.outlierScore) || 0;
                  const status = score >= 2.0 ? 'good' : score >= 1.2 ? 'fix' : 'problem';
                  const scoreText = `${safeFixed(score, 1, '1.0')}× Outlier`;
                  return Card({
                    id: `outlier-${item.videoId}`,
                    eyebrow: item.channelHandle || item.channelTitle || 'Niche Channel',
                    metric: `${safeFixed(score, 1, '1.0')}×`,
                    verdict: { status, text: scoreText },
                    title: item.title,
                    bodyHtml: `
                      ${VideoThumbnail({
                        videoId: item.videoId,
                        thumbnailUrl: item.thumbnailUrl,
                        title: item.title,
                        duration: item.duration,
                        badge: `${safeFixed(score, 1, '1.0')}×`,
                        size: 'md'
                      })}
                      <div class="yx-channel-cell" style="margin-top:10px">
                        ${ChannelAvatar({
                          avatarUrl: item.channelAvatarUrl,
                          name: item.channelTitle,
                          handle: item.channelHandle
                        })}
                        <div class="yx-video-cell-text">
                          <strong>${sanitizeText(item.channelTitle)}</strong>
                          <span class="yx-text-muted">${sanitizeText(safeLocale(item.views, '0'))} views · ${sanitizeText(safeFixed(item.viewsPerSub, 2, '0.00'))} views/sub</span>
                        </div>
                      </div>
                    `,
                    primaryAction: {
                      label: 'Send to Daily Ideas',
                      actionId: 'outlier-to-ideas',
                      payload: item.videoId,
                      variant: 'ghost'
                    }
                  });
                })
                .join('')}
            </section>`
      }
    </div>
  `;
}

const TRENDING_CATEGORIES = [
  { id: '28', label: 'Science & Tech (28)' },
  { id: '27', label: 'Education (27)' },
  { id: '24', label: 'Entertainment (24)' },
  { id: '1', label: 'Film & Animation (1)' },
  { id: '20', label: 'Gaming (20)' },
  { id: '26', label: 'Howto & Style (26)' },
  { id: '22', label: 'People & Blogs (22)' },
  { id: '23', label: 'Comedy (23)' },
  { id: '10', label: 'Music (10)' },
  { id: '17', label: 'Sports (17)' },
  { id: '25', label: 'News & Politics (25)' },
  { id: '19', label: 'Travel & Events (19)' },
  { id: '2', label: 'Autos & Vehicles (2)' },
  { id: '15', label: 'Pets & Animals (15)' }
];

const TRENDING_REGIONS = [
  { code: 'US', label: 'United States (US)' },
  { code: 'GB', label: 'United Kingdom (GB)' },
  { code: 'CA', label: 'Canada (CA)' },
  { code: 'AU', label: 'Australia (AU)' },
  { code: 'IN', label: 'India (IN)' },
  { code: 'DE', label: 'Germany (DE)' },
  { code: 'FR', label: 'France (FR)' },
  { code: 'JP', label: 'Japan (JP)' },
  { code: 'BR', label: 'Brazil (BR)' },
  { code: 'KR', label: 'South Korea (KR)' },
  { code: 'MX', label: 'Mexico (MX)' },
  { code: 'ES', label: 'Spain (ES)' }
];

export function renderTrendingView() {
  if (OutlierAndTrendingAdapter.trendingLoading && OutlierAndTrendingAdapter.trending.length === 0) {
    return Skeleton({ lines: 4, cards: 3 });
  }

  const ch = ProviderState.selectedChannel;
  const formatProfile = ch?.formatProfile || 'longform';
  const activeCat = String(
    OutlierAndTrendingAdapter.trendingCategoryId || ch?.categoryId || (formatProfile === 'shorts' ? '24' : '28')
  );
  const activeRegion = String(
    OutlierAndTrendingAdapter.trendingRegionCode || ch?.regionCode || 'US'
  ).toUpperCase();
  const activeCatLabel =
    TRENDING_CATEGORIES.find((c) => c.id === activeCat)?.label || `Category ${activeCat}`;
  const items = OutlierAndTrendingAdapter.getTrending();

  const categoryControlsHtml = `
    <select
      class="yx-select"
      aria-label="Trending category"
      data-action="trending-category-select"
    >
      ${TRENDING_CATEGORIES.map(
        (cat) =>
          `<option value="${cat.id}" ${cat.id === activeCat ? 'selected' : ''}>${sanitizeText(cat.label)}</option>`
      ).join('')}
    </select>
  `;

  const regionControlsHtml = `
    <select
      class="yx-select"
      aria-label="Trending region"
      data-action="trending-region-select"
    >
      ${TRENDING_REGIONS.map(
        (reg) =>
          `<option value="${reg.code}" ${reg.code === activeRegion ? 'selected' : ''}>${sanitizeText(reg.label)}</option>`
      ).join('')}
    </select>
  `;

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Trending</h1>
          <p class="yx-page-sub">
            Live YouTube mostPopular${formatProfile === 'shorts' ? ' filtered to ≤180s Shorts' : ` · ${sanitizeText(activeCatLabel)}`}.
          </p>
        </div>
        <div class="yx-header-meta">
          ${categoryControlsHtml}
          ${regionControlsHtml}
        </div>
      </header>

      ${
        items.length === 0
          ? EmptyState({
              line:
                formatProfile === 'shorts'
                  ? `No videos ≤180s in YouTube mostPopular for ${sanitizeText(activeCatLabel)} (${sanitizeText(activeRegion)}) right now.`
                  : `No trending videos returned for ${sanitizeText(activeCatLabel)} (${sanitizeText(activeRegion)}).`,
              providerNote: OutlierAndTrendingAdapter.trendingError || 'Try switching region or category.',
              actionLabel: ''
            })
          : `<section aria-label="Trending Feed" class="yx-grid-3">
              ${items
                .map((item) =>
                  Card({
                    id: `trending-${item.videoId}`,
                    eyebrow: item.channelHandle || item.channelTitle || 'Trending',
                    metric: `${AnalyticsAdapter.formatCompact(item.views)} views`,
                    verdict: {
                      status: 'good',
                      text: formatProfile === 'shorts' ? `≤180s · ${activeRegion}` : `Cat ${activeCat} · ${activeRegion}`
                    },
                    title: item.title,
                    bodyHtml: `
                      ${VideoThumbnail({
                        videoId: item.videoId,
                        thumbnailUrl: item.thumbnailUrl,
                        title: item.title,
                        duration: item.duration,
                        size: 'md'
                      })}
                      <div class="yx-channel-cell" style="margin-top:10px">
                        ${ChannelAvatar({
                          avatarUrl: item.channelAvatarUrl,
                          name: item.channelTitle,
                          handle: item.channelHandle
                        })}
                        <div class="yx-video-cell-text">
                          <strong>${sanitizeText(item.channelTitle)}</strong>
                          <span class="yx-text-muted">${sanitizeText(safeLocale(item.views, '0'))} views · ${sanitizeText(item.publishedAgo || '')}</span>
                        </div>
                      </div>
                    `,
                    primaryAction: {
                      label: 'Send to Daily Ideas',
                      actionId: 'trending-to-ideas',
                      payload: item.videoId,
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
