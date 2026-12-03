import {
  Card,
  ChannelAvatar,
  DataTable,
  EmptyState,
  Skeleton,
  VerdictBadge,
  VideoThumbnail
} from '../components/ui.js';
import { ProviderState } from '../providers/index.js';
import { safeLocale } from '../providers/live-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';

export function renderTodayView() {
  if (ProviderState.loadingToday && !ProviderState.today) {
    return Skeleton({ lines: 4, cards: 3 });
  }

  const today = ProviderState.today;
  if (!today || today.connected === false || !today.channel) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Today</h1>
            <p class="yx-page-sub">Live overview for your selected YouTube channel.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Connect a YouTube channel in Settings to start.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const ch = today.channel || {};
  const latest = today.latestVideo || (Array.isArray(today.videos) ? today.videos[0] : null);
  const kpis = Array.isArray(today.kpis) ? today.kpis : [];
  const videos = Array.isArray(today.videos) ? today.videos : [];
  const velocity = today.velocityCard || {
    targetHours: ch.formatProfile === 'shorts' ? 24 : 48,
    metric: 'No data yet',
    verdictStatus: 'fix',
    verdictText: 'Pending',
    title: 'Daily video snapshots calculate velocity against your median.'
  };

  const velocityCardHtml = Card({
    id: 'kpi-velocity',
    eyebrow: 'VELOCITY VS YOUR MEDIAN',
    iconName: 'zap',
    metric: velocity.metric || 'No data yet',
    verdict: {
      status: velocity.verdictStatus || 'fix',
      text: velocity.verdictText || 'Close Pace'
    },
    title: velocity.title || 'Measured at format profile window (estimate).',
    primaryAction: {
      label: 'Open Analytics',
      actionId: 'go-route',
      payload: 'analytics',
      variant: 'ghost'
    }
  });

  const kpiCardsHtml = kpis
    .map((kpi) => {
      const hasMetric = kpi.metric !== null && kpi.metric !== undefined && kpi.metric !== '';
      const displayMetric = hasMetric ? String(kpi.metric) : 'No data yet';
      const hasPoints = Array.isArray(kpi.points) && kpi.points.length > 1;
      const verdict = kpi.verdict || {
        status: hasMetric && displayMetric !== 'Not available via API' ? 'good' : 'fix',
        text: hasMetric ? 'Live' : 'Pending'
      };
      return Card({
        id: kpi.id,
        eyebrow: kpi.eyebrow || kpi.label || '',
        iconName: kpi.icon || '',
        metric: displayMetric,
        verdict,
        title: hasMetric ? kpi.title || '' : 'No data yet.',
        sparkline: hasPoints ? { points: kpi.points, status: verdict.status } : null,
        primaryAction: kpi.actionLabel
          ? {
              label: kpi.actionLabel,
              actionId: 'go-route',
              payload: kpi.targetRoute || 'analytics',
              variant: 'ghost'
            }
          : null
      });
    })
    .join('');

  const latestViewsVal = latest?.viewsNum ?? latest?.views;
  const latestOutlier = latest?.outlierScore ? `${latest.outlierScore}× median` : 'Latest upload';
  const latestOutlierStatus =
    Number(latest?.outlierScore || 0) >= 1.2
      ? 'good'
      : Number(latest?.outlierScore || 0) >= 0.8
        ? 'fix'
        : 'problem';

  const latestHeroHtml = latest
    ? `
      <section class="yx-card" aria-label="Latest channel upload">
        <div class="yx-card-top">
          <span class="yx-eyebrow">LATEST UPLOAD · ${sanitizeText((ch.formatProfile || 'longform').toUpperCase())}</span>
          ${VerdictBadge({ status: latestOutlierStatus, text: latestOutlier })}
        </div>
        <div class="yx-today-latest-grid">
          ${VideoThumbnail({
            videoId: latest.id,
            thumbnailUrl: latest.thumbnailUrl,
            title: latest.title,
            duration: latest.duration,
            size: 'lg'
          })}
          <div class="yx-today-latest-meta">
            <strong class="yx-metric-val">${sanitizeText(safeLocale(latestViewsVal, '0'))} views</strong>
            <h2 class="yx-section-title">${sanitizeText(latest.title)}</h2>
            <p class="yx-page-sub">Published ${sanitizeText(latest.publishedAt || 'recently')} · ${sanitizeText(safeLocale(latest.likes, '0'))} likes</p>
            <div class="yx-row-actions">
              <button
                type="button"
                class="yx-btn-primary"
                data-action="inspect-video-seo"
                data-payload="${sanitizeText(latest.id)}"
              >
                Optimize Video SEO
              </button>
            </div>
          </div>
        </div>
      </section>
    `
    : '';

  const uploadsRowsHtml = videos
    .map(
      (v) => `
      <tr>
        <td>
          <div class="yx-video-cell">
            ${VideoThumbnail({
              videoId: v.id,
              thumbnailUrl: v.thumbnailUrl,
              title: v.title,
              duration: v.duration,
              size: 'sm'
            })}
            <div class="yx-video-cell-text">
              <strong>${sanitizeText(v.title)}</strong>
              <span class="yx-text-muted">${sanitizeText(v.publishedAt || '')}</span>
            </div>
          </div>
        </td>
        <td><strong>${sanitizeText(safeLocale(v.views))}</strong></td>
        <td>${sanitizeText(safeLocale(v.likes))}</td>
        <td>${sanitizeText(safeLocale(v.commentCount))}</td>
      </tr>
    `
    )
    .join('');

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div class="yx-today-profile-header">
          ${ChannelAvatar({
            avatarUrl: ch.avatarUrl,
            name: ch.channelTitle,
            handle: ch.channelHandle
          })}
          <div>
            <h1 class="yx-page-title">Today</h1>
            <p class="yx-page-sub">${sanitizeText(ch.channelTitle || 'Connected Channel')} · ${sanitizeText(ch.channelHandle || '')}</p>
          </div>
        </div>

        <div class="yx-header-meta">
          <div class="yx-stat-chip">
            <span class="yx-eyebrow">SUBSCRIBERS</span>
            <strong>${sanitizeText(safeLocale(ch.subscribers))}</strong>
          </div>
          <div class="yx-stat-chip">
            <span class="yx-eyebrow">MEDIAN VIEWS</span>
            <strong>${sanitizeText(safeLocale(ch.medianViews))}</strong>
          </div>
          <div class="yx-stat-chip">
            <span class="yx-eyebrow">PROFILE</span>
            <strong>${sanitizeText(ch.formatProfile === 'shorts' ? 'Shorts (24h)' : 'Long-form (48h)')}</strong>
          </div>
        </div>
      </header>

      ${latestHeroHtml}

      <section aria-label="Velocity and 7-Day KPIs">
        <div class="yx-section-head">
          <h2 class="yx-section-title">Velocity &amp; Last 7 Days</h2>
          <span class="yx-text-muted">Live YouTube Data &amp; Analytics</span>
        </div>
        <div class="yx-grid-3">
          ${velocityCardHtml}
          ${kpiCardsHtml}
        </div>
      </section>

      ${
        videos.length > 0
          ? `<section aria-label="Channel Uploads">
              <div class="yx-section-head">
                <h2 class="yx-section-title">Recent Uploads</h2>
                <span class="yx-text-muted">${videos.length} live videos</span>
              </div>
              ${DataTable({
                caption: 'Recent Channel Uploads',
                columns: ['Video', 'Views', 'Likes', 'Comments'],
                rowsHtml: uploadsRowsHtml
              })}
            </section>`
          : ''
      }
    </div>
  `;
}
