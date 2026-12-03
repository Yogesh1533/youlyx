import {
  Card,
  DataTable,
  EmptyState,
  Skeleton,
  VerdictBadge,
  VideoThumbnail
} from '../components/ui.js';
import { AnalyticsAdapter, safeFixed, safeLocale } from '../providers/live-adapters.js';
import { sanitizeText } from '../utils/sanitize.js';

const RANGES = [
  { id: '7d', label: '7D' },
  { id: '28d', label: '28D' },
  { id: '90d', label: '90D' },
  { id: '365d', label: '365D' }
];

function renderRangeSelector(activeRange) {
  return `
    <div class="yx-seg-group" role="group" aria-label="Date range selector">
      ${RANGES.map(
        (r) => `
        <button
          type="button"
          class="yx-seg-btn ${activeRange === r.id ? 'is-active' : ''}"
          data-action="analytics-range"
          data-payload="${r.id}"
          aria-pressed="${activeRange === r.id ? 'true' : 'false'}"
        >
          ${r.label}
        </button>
      `
      ).join('')}
    </div>
  `;
}

export function renderVideoInspectPanel(inspected, videoMeta = null) {
  if (AnalyticsAdapter.inspectLoading) {
    return Skeleton({ lines: 3, cards: 2 });
  }
  if (!inspected) return '';

  const curve = Array.isArray(inspected.retentionCurve) ? inspected.retentionCurve : [];
  const traffic = Array.isArray(inspected.trafficSources) ? inspected.trafficSources : [];
  const title = videoMeta?.title || inspected.videoId;

  let retentionSvgHtml = `<p class="yx-text-muted">No retention curve points returned by Analytics API yet.</p>`;
  if (curve.length > 1) {
    const width = 520;
    const height = 160;
    const padX = 14;
    const padY = 16;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const maxPct = Math.max(...curve.map((p) => Number(p.watchPct) || 0), 100);
    const coords = curve.map((p, idx) => {
      const x = padX + (idx / Math.max(curve.length - 1, 1)) * innerW;
      const y = padY + innerH - ((Number(p.watchPct) || 0) / maxPct) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const linePoints = coords.join(' ');
    retentionSvgHtml = `
      <svg class="yx-area-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Audience retention curve">
        <line x1="${padX}" y1="${padY}" x2="${width - padX}" y2="${padY}" class="yx-chart-grid" />
        <line x1="${padX}" y1="${padY + innerH / 2}" x2="${width - padX}" y2="${padY + innerH / 2}" class="yx-chart-grid" />
        <line x1="${padX}" y1="${padY + innerH}" x2="${width - padX}" y2="${padY + innerH}" class="yx-chart-grid" />
        <polyline fill="none" stroke="var(--yx-accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${linePoints}" />
      </svg>
      <div class="yx-chart-axis">
        <span>0% elapsed</span>
        <span>50% elapsed</span>
        <span>100% elapsed</span>
      </div>
    `;
  }

  const trafficHtml =
    traffic.length > 0
      ? traffic
          .map(
            (t) => `
          <div class="yx-bar-row">
            <div class="yx-bar-meta">
              <strong>${sanitizeText(t.source)}</strong>
              <span>${sanitizeText(safeLocale(t.views, '0'))} views (${sanitizeText(String(t.share))}%)</span>
            </div>
            <div class="yx-progress-track">
              <div class="yx-progress-fill" style="width:${Math.min(100, Number(t.share) || 0)}%"></div>
            </div>
          </div>
        `
          )
          .join('')
      : `<p class="yx-text-muted">No per-video traffic source rows returned by API yet.</p>`;

  const dropoff = inspected.dropoffAnalysis || null;
  const dropoffList = Array.isArray(dropoff?.dropoffs) ? dropoff.dropoffs : [];
  const dropoffHtml =
    dropoffList.length > 0
      ? `
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--yx-border)">
          <div class="yx-card-top" style="margin-bottom:10px">
            <span class="yx-eyebrow">RETENTION-TO-TRANSCRIPT DROP-OFF DIAGNOSTICS</span>
            ${VerdictBadge({
              status: (dropoff.hookRetention30s ?? 0) >= 65 ? 'good' : 'fix',
              text:
                dropoff.hookRetention30s !== null && dropoff.hookRetention30s !== undefined
                  ? `30s Hook: ${dropoff.hookRetention30s}%`
                  : 'Transcript Matched'
            })}
          </div>
          <p class="yx-text-muted" style="margin-bottom:10px">${sanitizeText(dropoff.summary || '')}</p>
          <div class="yx-grid-2" style="gap:10px">
            ${dropoffList
              .map(
                (d) => `
                <div style="padding:10px 12px;border-radius:10px;border:1px solid var(--yx-border);background:var(--yx-elevated)">
                  <div class="yx-card-top" style="margin-bottom:4px">
                    <strong>${sanitizeText(d.windowLabel)} · ${sanitizeText(d.phase)}</strong>
                    ${VerdictBadge({ status: d.severity || 'fix', text: `-${d.dropPct}%` })}
                  </div>
                  ${
                    d.spokenExcerpt
                      ? `<p style="margin:6px 0;font-style:italic;color:var(--yx-text)">"${sanitizeText(d.spokenExcerpt)}"</p>`
                      : `<p class="yx-text-muted" style="margin:6px 0">No caption lines matched in this window.</p>`
                  }
                  <p class="yx-text-muted" style="margin:0">${sanitizeText(d.diagnosis)}</p>
                </div>
              `
              )
              .join('')}
          </div>
        </div>
      `
      : '';

  const hasStudioSync = Boolean(inspected.studioSyncedAt || String(inspected.impressionsCtr || '').includes('Studio Sync'));

  return `
    <section class="yx-card" aria-label="Inspected Video Analytics Depth">
      <div class="yx-card-top">
        <span class="yx-eyebrow">INSPECT · ${sanitizeText(title)}</span>
        ${VerdictBadge({
          status: inspected.avgViewPercentage >= 40 ? 'good' : 'fix',
          text:
            inspected.avgViewPercentage !== null && inspected.avgViewPercentage !== undefined
              ? `${inspected.avgViewPercentage}% Avg Viewed`
              : 'Live API'
        })}
      </div>
      <div class="yx-grid-3">
        <div>
          <span class="yx-eyebrow">RETENTION CURVE (ANALYTICS API)</span>
          <div style="margin-top:8px">${retentionSvgHtml}</div>
        </div>
        <div>
          <span class="yx-eyebrow">TRAFFIC SOURCES (THIS VIDEO)</span>
          <div class="yx-bar-stack" style="margin-top:8px">${trafficHtml}</div>
        </div>
        <div>
          <span class="yx-eyebrow">IMPRESSIONS CTR</span>
          <strong class="yx-metric-val" style="display:block;margin-top:8px">${sanitizeText(inspected.impressionsCtr || 'Not available via API')}</strong>
          <p class="yx-text-muted">
            ${
              hasStudioSync
                ? `${inspected.impressions && Number(inspected.impressions) > 0 ? `${safeLocale(inspected.impressions, '0')} impressions · ` : ''}Synced locally via Youlyx Chrome Extension.`
                : 'YouTube Analytics v2 hides CTR. Use Youlyx Chrome Extension on studio.youtube.com to sync locally.'
            }
          </p>
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="inspect-video-seo"
            data-payload="${sanitizeText(inspected.videoId)}"
          >
            Open Video SEO
          </button>
        </div>
      </div>
      ${dropoffHtml}
    </section>
  `;
}

function renderAreaTrendChart(daily = [], metricKey = 'views') {
  if (!Array.isArray(daily) || daily.length === 0) {
    return `<p class="yx-text-muted">No data yet</p>`;
  }

  const metricMeta = {
    views: {
      label: 'Daily Views',
      format: (v) => AnalyticsAdapter.formatCompact(v)
    },
    watchHours: {
      label: 'Daily Watch Time (Hours)',
      format: (v) => `${safeFixed(v, 1, '0.0')}h`
    },
    subscribersNet: {
      label: 'Daily Net Subscribers',
      format: (v) => `${Number(v) >= 0 ? '+' : ''}${safeLocale(v, '0')}`
    },
    revenue: {
      label: 'Daily Estimated Revenue',
      format: (v) => AnalyticsAdapter.formatCurrency(v)
    }
  }[metricKey] || {
    label: 'Daily Views',
    format: (v) => AnalyticsAdapter.formatCompact(v)
  };

  const values = daily.map((d) => Number(d?.[metricKey]) || 0);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const span = Math.max(maxVal - minVal, 1);

  const width = 760;
  const height = 210;
  const padX = 16;
  const padY = 20;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = values.map((val, idx) => {
    const x = padX + (idx / Math.max(values.length - 1, 1)) * innerW;
    const y = padY + innerH - ((val - minVal) / span) * innerH;
    return [x, y];
  });

  const linePoints = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const firstX = coords[0]?.[0]?.toFixed(1) || padX;
  const lastX = coords[coords.length - 1]?.[0]?.toFixed(1) || width - padX;
  const bottomY = (padY + innerH).toFixed(1);
  const areaPoints = `${firstX},${bottomY} ${linePoints} ${lastX},${bottomY}`;

  const peakVal = Math.max(...values, 0);
  const latestVal = values[values.length - 1] ?? 0;
  const firstDate = daily[0]?.label || '';
  const midDate = daily[Math.floor(daily.length / 2)]?.label || '';
  const lastDate = daily[daily.length - 1]?.label || '';

  return `
    <div class="yx-chart-box">
      <div class="yx-chart-head">
        <div>
          <span class="yx-eyebrow">${sanitizeText(metricMeta.label)}</span>
          <div class="yx-chart-Headline">
            <strong>Latest: ${sanitizeText(metricMeta.format(latestVal))}</strong>
            <span class="yx-text-muted">Peak: ${sanitizeText(metricMeta.format(peakVal))}</span>
          </div>
        </div>
        <div class="yx-seg-group" role="group" aria-label="Chart metric">
          <button type="button" class="yx-seg-btn ${metricKey === 'views' ? 'is-active' : ''}" data-action="analytics-metric" data-payload="views">Views</button>
          <button type="button" class="yx-seg-btn ${metricKey === 'watchHours' ? 'is-active' : ''}" data-action="analytics-metric" data-payload="watchHours">Watch Hrs</button>
          <button type="button" class="yx-seg-btn ${metricKey === 'subscribersNet' ? 'is-active' : ''}" data-action="analytics-metric" data-payload="subscribersNet">Subs</button>
        </div>
      </div>

      <svg class="yx-area-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${sanitizeText(metricMeta.label)} trend chart">
        <defs>
          <linearGradient id="yx-trend-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--yx-accent)" stop-opacity="0.26" />
            <stop offset="100%" stop-color="var(--yx-accent)" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        <line x1="${padX}" y1="${padY}" x2="${width - padX}" y2="${padY}" class="yx-chart-grid" />
        <line x1="${padX}" y1="${padY + innerH / 2}" x2="${width - padX}" y2="${padY + innerH / 2}" class="yx-chart-grid" />
        <line x1="${padX}" y1="${padY + innerH}" x2="${width - padX}" y2="${padY + innerH}" class="yx-chart-grid" />
        <polygon points="${areaPoints}" fill="url(#yx-trend-grad)" />
        <polyline
          fill="none"
          stroke="var(--yx-accent)"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          points="${linePoints}"
        />
      </svg>

      <div class="yx-chart-axis">
        <span>${sanitizeText(firstDate)}</span>
        <span>${sanitizeText(midDate)}</span>
        <span>${sanitizeText(lastDate)}</span>
      </div>
    </div>
  `;
}

function renderSubscriberAreaChart(daily = []) {
  if (!Array.isArray(daily) || daily.length === 0) {
    return `<p class="yx-text-muted">No data yet</p>`;
  }

  const recent = daily.slice(-28);
  const netValues = recent.map((d) => Number(d?.subscribersNet) || 0);
  const maxVal = Math.max(...netValues, 1);
  const minVal = Math.min(...netValues, 0);
  const span = Math.max(maxVal - minVal, 1);

  const width = 760;
  const height = 190;
  const padX = 16;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = netValues.map((val, idx) => {
    const x = padX + (idx / Math.max(netValues.length - 1, 1)) * innerW;
    const y = padY + innerH - ((val - minVal) / span) * innerH;
    return [x, y];
  });

  const linePoints = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const firstX = coords[0]?.[0]?.toFixed(1) || padX;
  const lastX = coords[coords.length - 1]?.[0]?.toFixed(1) || width - padX;
  const bottomY = (padY + innerH).toFixed(1);
  const areaPoints = `${firstX},${bottomY} ${linePoints} ${lastX},${bottomY}`;

  const firstDate = recent[0]?.label || '';
  const midDate = recent[Math.floor(recent.length / 2)]?.label || '';
  const lastDate = recent[recent.length - 1]?.label || '';

  return `
    <div class="yx-chart-box">
      <div class="yx-chart-head">
        <div>
          <span class="yx-eyebrow">DAILY NET SUBSCRIBER VELOCITY</span>
          <div class="yx-chart-Headline">
            <strong>Live daily subscriber trend</strong>
          </div>
        </div>
      </div>

      <svg class="yx-area-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Daily net subscriber velocity chart">
        <defs>
          <linearGradient id="yx-sub-trend-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--yx-accent)" stop-opacity="0.26" />
            <stop offset="100%" stop-color="var(--yx-accent)" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        <line x1="${padX}" y1="${padY}" x2="${width - padX}" y2="${padY}" class="yx-chart-grid" />
        <line x1="${padX}" y1="${padY + innerH / 2}" x2="${width - padX}" y2="${padY + innerH / 2}" class="yx-chart-grid" />
        <line x1="${padX}" y1="${padY + innerH}" x2="${width - padX}" y2="${padY + innerH}" class="yx-chart-grid" />
        <polygon points="${areaPoints}" fill="url(#yx-sub-trend-grad)" />
        <polyline
          fill="none"
          stroke="var(--yx-accent)"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          points="${linePoints}"
        />
      </svg>

      <div class="yx-chart-axis">
        <span>${sanitizeText(firstDate)}</span>
        <span>${sanitizeText(midDate)}</span>
        <span>${sanitizeText(lastDate)}</span>
      </div>
    </div>
  `;
}

export function renderChannelAnalyticsView(data) {
  if (!data || AnalyticsAdapter.loading) {
    return Skeleton({ lines: 5, cards: 3 });
  }

  if (data.connected === false) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Channel Analytics</h1>
            <p class="yx-page-sub">Connect Google OAuth or import a YouTube Studio CSV for instant growth diagnosis (no GCP setup needed).</p>
          </div>
          <div class="yx-header-meta">
            <label class="yx-btn-primary" style="cursor:pointer;display:inline-flex;align-items:center">
              Import Studio CSV
              <input type="file" id="yx-studio-csv-file" accept=".csv,text/csv" hidden />
            </label>
          </div>
        </header>
        ${EmptyState({
          line: 'No live channel or Studio CSV loaded yet.',
          providerNote: 'Export "Table data.csv" from YouTube Studio -> Analytics -> Advanced Mode and drop it here for instant 4-Quadrant CTR × Retention insights, or connect OAuth in Settings.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const s = data.summary || {};
  const ch = data.channel || {};
  const daily = Array.isArray(data.daily) ? data.daily : [];
  const videos = Array.isArray(data.videos) ? data.videos : [];
  const trafficSources = Array.isArray(data.trafficSources) ? data.trafficSources : [];
  const geographies = Array.isArray(data.geographies) ? data.geographies : [];
  const devices = Array.isArray(data.devices) ? data.devices : [];

  const viewsSpark = daily.slice(-14).map((d) => Number(d.views) || 0);
  const watchSpark = daily.slice(-14).map((d) => Number(d.watchHours) || 0);
  const subsSpark = daily.slice(-14).map((d) => Number(d.subscribersNet) || 0);

  const inspected = AnalyticsAdapter.inspectedVideo;
  const inspectedMeta = videos.find((v) => v.id === inspected?.videoId) || null;

  const videoRowsHtml = videos
    .map((v) => {
      const score = Number(v.outlierScore) || 0;
      const outlierStatus = score >= 1.5 ? 'good' : score >= 0.8 ? 'fix' : 'problem';
      const outlierLabel = score > 0 ? `${safeFixed(score, 1, '1.0')}×` : 'No data yet';
      return `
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
                <span class="yx-text-muted">${sanitizeText(v.publishedAt || '')} · ${sanitizeText(v.format || 'Video')}</span>
              </div>
            </div>
          </td>
          <td>${VerdictBadge({ status: outlierStatus, text: outlierLabel })}</td>
          <td><strong>${sanitizeText(safeLocale(v.views))}</strong></td>
          <td>${sanitizeText(safeFixed(v.watchHours, 1, '0.0'))}h</td>
          <td>${sanitizeText(v.avd || '00:00')}</td>
          <td>${
            v.ctr && !String(v.ctr).includes('Not available')
              ? VerdictBadge({
                  status: parseFloat(String(v.ctr)) >= 5 ? 'good' : 'fix',
                  text: String(v.ctr)
                })
              : `<span class="yx-text-muted">Sync via Extension / CSV</span>`
          }</td>
          <td>
            <button
              type="button"
              class="yx-btn-ghost yx-btn-sm"
              data-action="inspect-video-depth"
              data-payload="${sanitizeText(v.id)}"
            >
              Inspect
            </button>
          </td>
        </tr>
      `;
    })
    .join('');

  const trafficRowsHtml = trafficSources
    .map(
      (t) => `
      <div class="yx-bar-row">
        <div class="yx-bar-meta">
          <strong>${sanitizeText(t.source)}</strong>
          <span>${sanitizeText(safeLocale(t.views))} views (${sanitizeText(safeFixed(t.share, 0, '0'))}%)</span>
        </div>
        <div class="yx-progress-track">
          <div class="yx-progress-fill" style="width:${Math.min(100, Number(t.share) || 0)}%"></div>
        </div>
      </div>
    `
    )
    .join('');

  const medianText =
    data.channelMedianViews !== null && data.channelMedianViews !== undefined
      ? `Channel median: ${safeLocale(data.channelMedianViews)} views`
      : 'Live per-video outlier scores';

  const formatSplit = Array.isArray(data.formatSplit) ? data.formatSplit : [];
  const launchRanking = data.launchRanking || null;
  const growthQuadrants = data.growthQuadrants || null;
  const bestPublishTimes = data.bestPublishTimes || null;

  const topActionHtml = growthQuadrants?.topAction
    ? `
      <section class="yx-card" style="border-color:var(--yx-accent)" aria-label="Top Growth Action">
        <div class="yx-card-top">
          <span class="yx-eyebrow">NEXT HIGHEST-ROI GROWTH MOVE</span>
          ${VerdictBadge({ status: 'good', text: growthQuadrants.topAction.verdict })}
        </div>
        <h2 class="yx-section-title" style="margin:6px 0">${sanitizeText(growthQuadrants.topAction.headline)}</h2>
        <p class="yx-page-sub" style="margin:0 0 12px">${sanitizeText(growthQuadrants.topAction.detail)}</p>
        <div class="yx-row-actions">
          ${
            growthQuadrants.topAction.videoId
              ? `<button type="button" class="yx-btn-primary" data-action="inspect-video-seo" data-payload="${sanitizeText(growthQuadrants.topAction.videoId)}">Fix Video Now</button>`
              : ''
          }
          <button type="button" class="yx-btn-ghost" data-action="go-route" data-payload="thumbnails">Open Packaging Lab</button>
        </div>
      </section>
    `
    : '';

  const launchAndFormatHtml =
    launchRanking || formatSplit.length > 0
      ? `
        <section class="yx-grid-2" aria-label="Launch Ranking and Format Split">
          ${
            launchRanking
              ? Card({
                  eyebrow: 'LATEST UPLOAD · 1 OF 10 LAUNCH RANKING',
                  metric: `#${launchRanking.rank} of ${launchRanking.ofCount}`,
                  verdict: { status: launchRanking.status, text: `${launchRanking.verdictText} (${launchRanking.ratioVsMedian}×)` },
                  title: launchRanking.title,
                  bodyHtml: `<p class="yx-text-muted" style="margin:6px 0 0">${sanitizeText(launchRanking.summary)}</p>`
                })
              : ''
          }
          ${
            formatSplit.length > 0
              ? `
                <div class="yx-card">
                  <div class="yx-card-top">
                    <span class="yx-eyebrow">SHORTS VS LONG-FORM SPLIT</span>
                    ${VerdictBadge({ status: 'good', text: `${formatSplit.length} Formats` })}
                  </div>
                  <div class="yx-bar-stack" style="margin-top:10px">
                    ${formatSplit
                      .map(
                        (f) => `
                        <div class="yx-bar-row">
                          <div class="yx-bar-meta">
                            <strong>${sanitizeText(f.label)}</strong>
                            <span>${AnalyticsAdapter.formatCompact(f.views)} views (${f.sharePct}%) · AVD ${sanitizeText(f.avdFormatted)} · ${f.retentionPct}% ret · +${safeLocale(f.subsGained, '0')} subs</span>
                          </div>
                          <div class="yx-progress-track">
                            <div class="yx-progress-fill" style="width:${Math.min(100, Number(f.sharePct) || 0)}%"></div>
                          </div>
                        </div>
                      `
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }
        </section>
      `
      : '';

  const quadrantsHtml =
    growthQuadrants &&
    (growthQuadrants.quadrants.hiddenGems.length > 0 ||
      growthQuadrants.quadrants.winners.length > 0 ||
      growthQuadrants.quadrants.hookFixes.length > 0)
      ? `
        <section aria-label="4-Quadrant Growth Diagnosis">
          <div class="yx-section-head">
            <h2 class="yx-section-title">4-Quadrant Growth Diagnosis</h2>
            <span class="yx-text-muted">
              ${
                growthQuadrants.hasCtrData
                  ? `Median CTR: ${growthQuadrants.medianCtr}% · Median Retention: ${growthQuadrants.medianRetention}%`
                  : `Median Retention: ${growthQuadrants.medianRetention ?? '—'}% · Import Studio CSV or sync Extension for CTR quadrants`
              }
            </span>
          </div>
          <div class="yx-grid-3">
            <div class="yx-card">
              <div class="yx-card-top">
                <span class="yx-eyebrow">HIDDEN GEMS (FIX PACKAGING)</span>
                ${VerdictBadge({ status: 'fix', text: `${growthQuadrants.quadrants.hiddenGems.length} Videos` })}
              </div>
              <p class="yx-text-muted" style="margin:4px 0 10px">High retention, low clicks — easiest wins via new Title &amp; Thumbnail.</p>
              <ul class="yx-clean-list">
                ${
                  growthQuadrants.quadrants.hiddenGems
                    .slice(0, 3)
                    .map(
                      (v) => `
                      <li>
                        <strong>${sanitizeText(v.title.slice(0, 46))}${v.title.length > 46 ? '…' : ''}</strong>
                        <span class="yx-text-muted">${v.retentionPct}% ret${v.ctrPct > 0 ? ` · ${v.ctrPct}% CTR` : ''}</span>
                      </li>
                    `
                    )
                    .join('') || '<li><span class="yx-text-muted">None detected in this range.</span></li>'
                }
              </ul>
            </div>
            <div class="yx-card">
              <div class="yx-card-top">
                <span class="yx-eyebrow">WINNERS (REPEAT TOPIC)</span>
                ${VerdictBadge({ status: 'good', text: `${growthQuadrants.quadrants.winners.length} Videos` })}
              </div>
              <p class="yx-text-muted" style="margin:4px 0 10px">High clicks + high retention — build sequels &amp; deeper follow-ups.</p>
              <ul class="yx-clean-list">
                ${
                  growthQuadrants.quadrants.winners
                    .slice(0, 3)
                    .map(
                      (v) => `
                      <li>
                        <strong>${sanitizeText(v.title.slice(0, 46))}${v.title.length > 46 ? '…' : ''}</strong>
                        <span class="yx-text-muted">${AnalyticsAdapter.formatCompact(v.views)} views · ${v.retentionPct}% ret</span>
                      </li>
                    `
                    )
                    .join('') || '<li><span class="yx-text-muted">None detected yet.</span></li>'
                }
              </ul>
            </div>
            <div class="yx-card">
              <div class="yx-card-top">
                <span class="yx-eyebrow">HOOK FIXES (TIGHTEN FIRST 30S)</span>
                ${VerdictBadge({ status: 'problem', text: `${growthQuadrants.quadrants.hookFixes.length} Videos` })}
              </div>
              <p class="yx-text-muted" style="margin:4px 0 10px">People clicked, then left early — inspect drop-off timestamps.</p>
              <ul class="yx-clean-list">
                ${
                  growthQuadrants.quadrants.hookFixes
                    .slice(0, 3)
                    .map(
                      (v) => `
                      <li>
                        <strong>${sanitizeText(v.title.slice(0, 46))}${v.title.length > 46 ? '…' : ''}</strong>
                        <span class="yx-text-muted">${v.retentionPct}% ret${v.ctrPct > 0 ? ` · ${v.ctrPct}% CTR` : ''}</span>
                      </li>
                    `
                    )
                    .join('') || '<li><span class="yx-text-muted">No hook-drop traps detected.</span></li>'
                }
              </ul>
            </div>
          </div>
        </section>
      `
      : '';

  const bestTimesHtml = bestPublishTimes?.ready
    ? `
      <div class="yx-card">
        <div class="yx-card-top">
          <span class="yx-eyebrow">BEST TIME TO POST (YOUR REAL UPLOAD HISTORY)</span>
          ${VerdictBadge({ status: 'good', text: `${bestPublishTimes.sampleSize} Uploads Analyzed` })}
        </div>
        <div class="yx-grid-2" style="gap:10px;margin-top:10px">
          ${bestPublishTimes.topSlots
            .map(
              (slot) => `
              <div style="padding:10px 12px;border-radius:10px;border:1px solid var(--yx-border);background:var(--yx-elevated)">
                <strong>${sanitizeText(slot.slot)}</strong>
                <div class="yx-text-muted">${slot.avgMultiplier}× vs channel median · avg ${AnalyticsAdapter.formatCompact(slot.avgViews)} views (${slot.uploads} uploads)</div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Channel Analytics</h1>
          <p class="yx-page-sub">${sanitizeText(ch.title || 'Connected Channel')} · ${sanitizeText(data.rangeLabel || 'Last 28 Days')}${s.ctrSource ? ` · CTR: ${sanitizeText(s.ctrSource)}` : ''}</p>
        </div>
        <div class="yx-header-meta" style="flex-wrap:wrap;gap:8px">
          ${renderRangeSelector(data.range)}
          <label class="yx-btn-ghost yx-btn-sm" style="cursor:pointer;display:inline-flex;align-items:center">
            Import Studio CSV
            <input type="file" id="yx-studio-csv-file" accept=".csv,text/csv" hidden />
          </label>
          <a
            class="yx-btn-ghost yx-btn-sm"
            href="/api/analytics/export?range=${sanitizeText(data.range || '28d')}"
            download="youlyx-analytics-${sanitizeText(data.range || '28d')}.csv"
            style="text-decoration:none;display:inline-flex;align-items:center"
          >
            Export CSV
          </a>
        </div>
      </header>

      ${topActionHtml}

      <section aria-label="Core Channel KPIs" class="yx-grid-3">
        ${Card({
          eyebrow: `VIEWS (${(data.range || '28d').toUpperCase()})`,
          iconName: 'eye',
          metric: AnalyticsAdapter.formatCompact(s.views),
          verdict: { status: 'good', text: data.csvOnly ? 'Studio CSV' : 'Live' },
          sparkline: { points: viewsSpark, status: 'good' },
          title: `${safeLocale(s.views, '0')} total views in period${s.returningViewers ? ` · ${safeLocale(s.returningViewers)} returning viewers` : ''}.`
        })}
        ${Card({
          eyebrow: 'WATCH TIME & CTR',
          iconName: 'clock',
          metric: s.watchHours !== null && s.watchHours !== undefined ? `${safeFixed(s.watchHours, 1)}h` : 'No data yet',
          verdict: { status: 'good', text: s.ctr && !String(s.ctr).includes('Not available') ? `CTR ${s.ctr}` : `AVD ${s.avdFormatted || '00:00'}` },
          sparkline: { points: watchSpark, status: 'good' },
          title: `Avg duration: ${sanitizeText(s.avdFormatted || '00:00')}${s.impressions ? ` · ${AnalyticsAdapter.formatCompact(s.impressions)} impressions` : ''}.`
        })}
        ${Card({
          eyebrow: 'NET SUBSCRIBERS',
          iconName: 'users',
          metric:
            s.subscribersNet !== null && s.subscribersNet !== undefined
              ? `${Number(s.subscribersNet) >= 0 ? '+' : ''}${safeLocale(s.subscribersNet)}`
              : 'No data yet',
          verdict: { status: Number(s.subscribersNet) >= 0 ? 'good' : 'problem', text: s.cardClickRate ? `Card CTR ${s.cardClickRate}%` : 'Net Subs' },
          sparkline: { points: subsSpark, status: 'good' },
          title: `+${safeLocale(s.subscribersGained, '0')} gained · -${safeLocale(s.subscribersLost, '0')} lost.`
        })}
      </section>

      ${launchAndFormatHtml}
      ${quadrantsHtml}
      ${bestTimesHtml}

      ${renderVideoInspectPanel(inspected, inspectedMeta)}

      <section class="yx-card" aria-label="Daily Trend Chart">
        ${renderAreaTrendChart(daily, AnalyticsAdapter.activeMetric)}
      </section>

      <section aria-label="Per-Video Analytics">
        <div class="yx-section-head">
          <h2 class="yx-section-title">Per-Video Performance</h2>
          <span class="yx-text-muted">${sanitizeText(medianText)}</span>
        </div>
        ${
          videos.length > 0
            ? DataTable({
                caption: 'Channel Video Performance',
                columns: ['Video', 'Outlier Score', 'Views', 'Watch Hours', 'Avg Duration', 'Impressions CTR', 'Action'],
                rowsHtml: videoRowsHtml
              })
            : EmptyState({
                line: 'No videos found in this date range.',
                actionLabel: 'Open Settings',
                actionId: 'go-settings'
              })
        }
      </section>

      <details class="yx-details yx-card">
        <summary>Traffic Sources, Geographies &amp; Device Breakdown</summary>
        <div class="yx-details-body yx-grid-3" style="margin-top:var(--yx-space-3)">
          <div>
            <h3 class="yx-card-title">Traffic Sources</h3>
            <div class="yx-bar-stack">${trafficRowsHtml || '<p class="yx-text-muted">No data yet</p>'}</div>
          </div>
          <div>
            <h3 class="yx-card-title">Top Geographies</h3>
            <ul class="yx-clean-list">
              ${
                geographies.length > 0
                  ? geographies
                      .map(
                        (g) => `
                  <li>
                    <span>${sanitizeText(g.country)}</span>
                    <strong>${sanitizeText(safeFixed(g.share, 0, '0'))}%</strong>
                  </li>
                `
                      )
                      .join('')
                  : '<li class="yx-text-muted">No data yet</li>'
              }
            </ul>
          </div>
          <div>
            <h3 class="yx-card-title">Devices</h3>
            <ul class="yx-clean-list">
              ${
                devices.length > 0
                  ? devices
                      .map(
                        (d) => `
                  <li>
                    <span>${sanitizeText(d.device)}</span>
                    <strong>${sanitizeText(safeFixed(d.share, 0, '0'))}%</strong>
                  </li>
                `
                      )
                      .join('')
                  : '<li class="yx-text-muted">No data yet</li>'
              }
            </ul>
          </div>
        </div>
      </details>
    </div>
  `;
}

export function renderSubscribersView(data) {
  if (!data || AnalyticsAdapter.loading) {
    return Skeleton({ lines: 5, cards: 3 });
  }

  if (data.connected === false) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Subscribers</h1>
            <p class="yx-page-sub">Live subscriber acquisition and retention analytics.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Connect a YouTube channel in Settings.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const s = data.summary || {};
  const ch = data.channel || {};
  const daily = Array.isArray(data.daily) ? data.daily : [];
  const videos = [...(Array.isArray(data.videos) ? data.videos : [])].sort(
    (a, b) => (Number(b.subsNet) || 0) - (Number(a.subsNet) || 0)
  );

  const netSpark = daily.slice(-14).map((d) => Number(d.subscribersNet) || 0);
  const gainedSpark = daily.slice(-14).map((d) => Number(d.subscribersGained) || 0);
  const lostSpark = daily.slice(-14).map((d) => Number(d.subscribersLost) || 0);

  const rowsHtml = videos
    .map((v) => {
      const conv = Number(v.subConversionRate) || 0;
      const status = conv >= 0.4 ? 'good' : conv >= 0.1 ? 'fix' : 'problem';
      const netVal = Number(v.subsNet) || 0;
      return `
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
                <span class="yx-text-muted">${sanitizeText(v.format || 'Video')} · ${sanitizeText(v.publishedAt || '')}</span>
              </div>
            </div>
          </td>
          <td>${sanitizeText(safeLocale(v.views))}</td>
          <td><span class="yx-text-good">+${sanitizeText(safeLocale(v.subsGained, '0'))}</span></td>
          <td><span class="yx-text-problem">-${sanitizeText(safeLocale(v.subsLost, '0'))}</span></td>
          <td><strong>${netVal >= 0 ? '+' : ''}${sanitizeText(safeLocale(netVal, '0'))}</strong></td>
          <td>${VerdictBadge({ status, text: `${safeFixed(conv, 2, '0.00')}%` })}</td>
          <td>
            <button
              type="button"
              class="yx-btn-ghost yx-btn-sm"
              data-action="inspect-video-seo"
              data-payload="${sanitizeText(v.id)}"
            >
              Inspect
            </button>
          </td>
        </tr>
      `;
    })
    .join('');

  const netSubs = Number(s.subscribersNet) || 0;

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Subscribers</h1>
          <p class="yx-page-sub">Live subscriber acquisition across ${sanitizeText(data.rangeLabel || 'Last 28 Days')}.</p>
        </div>
        <div class="yx-header-meta">
          ${renderRangeSelector(data.range)}
        </div>
      </header>

      <section aria-label="Subscriber KPIs" class="yx-grid-3">
        ${Card({
          eyebrow: 'NET SUBSCRIBERS',
          iconName: 'users',
          metric: `${netSubs >= 0 ? '+' : ''}${safeLocale(s.subscribersNet, '0')}`,
          verdict: { status: netSubs >= 0 ? 'good' : 'problem', text: 'Net Velocity' },
          sparkline: { points: netSpark, status: 'good' },
          title: `Total channel subscribers: ${safeLocale(ch.totalSubscribers, '0')}.`
        })}
        ${Card({
          eyebrow: 'SUBSCRIBERS GAINED',
          iconName: 'user-plus',
          metric: `+${safeLocale(s.subscribersGained, '0')}`,
          verdict: { status: 'good', text: 'Gained' },
          sparkline: { points: gainedSpark, status: 'good' },
          title: `Gross subscribers gained in ${sanitizeText(data.rangeLabel || 'period')}.`
        })}
        ${Card({
          eyebrow: 'SUBSCRIBERS LOST',
          iconName: 'alert-circle',
          metric: `-${safeLocale(s.subscribersLost, '0')}`,
          verdict: { status: Number(s.subscribersLost) === 0 ? 'good' : 'fix', text: 'Churn' },
          sparkline: { points: lostSpark, status: 'fix' },
          title: `Subscribers churned in ${sanitizeText(data.rangeLabel || 'period')}.`
        })}
      </section>

      <section class="yx-card" aria-label="Subscriber Growth Chart">
        ${renderSubscriberAreaChart(daily)}
      </section>

      <section aria-label="Top Subscriber Converting Videos">
        <div class="yx-section-head">
          <h2 class="yx-section-title">Subscriber Conversion by Video</h2>
          <span class="yx-text-muted">Sorted by net subscribers</span>
        </div>
        ${
          videos.length > 0
            ? DataTable({
                caption: 'Subscriber Conversion by Video',
                columns: ['Video', 'Views', 'Gained', 'Lost', 'Net Subs', 'Conv. Rate', 'Action'],
                rowsHtml
              })
            : EmptyState({
                line: 'No subscriber conversion rows for this period.',
                actionLabel: 'Open Settings',
                actionId: 'go-settings'
              })
        }
      </section>
    </div>
  `;
}

export function renderEarningsView(data) {
  if (!data || AnalyticsAdapter.loading) {
    return Skeleton({ lines: 5, cards: 3 });
  }

  if (data.connected === false) {
    return `
      <div class="yx-view-stack">
        <header class="yx-page-header">
          <div>
            <h1 class="yx-page-title">Earnings &amp; Monetization</h1>
            <p class="yx-page-sub">Live monetization metrics from YouTube Analytics API.</p>
          </div>
        </header>
        ${EmptyState({
          line: 'Connect a YouTube channel in Settings.',
          actionLabel: 'Open Settings',
          actionId: 'go-settings'
        })}
      </div>
    `;
  }

  const s = data.summary || {};
  const daily = Array.isArray(data.daily) ? data.daily : [];
  const videos = [...(Array.isArray(data.videos) ? data.videos : [])].sort(
    (a, b) => (Number(b.revenue) || 0) - (Number(a.revenue) || 0)
  );

  const revSpark = daily.slice(-14).map((d) => Number(d.revenue) || 0);
  const viewsSpark = daily.slice(-14).map((d) => Number(d.views) || 0);

  const rowsHtml = videos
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
              <span class="yx-text-muted">${sanitizeText(v.format || 'Video')} · ${sanitizeText(v.duration || '00:00')}</span>
            </div>
          </div>
        </td>
        <td>${sanitizeText(safeLocale(v.views))}</td>
        <td>${sanitizeText(safeLocale(v.monetizedPlaybacks, '0'))}</td>
        <td>$${sanitizeText(safeFixed(v.rpm, 2, '0.00'))}</td>
        <td>$${sanitizeText(safeFixed(v.cpm, 2, '0.00'))}</td>
        <td><strong>${sanitizeText(AnalyticsAdapter.formatCurrency(v.revenue ?? 0))}</strong></td>
        <td>
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="inspect-video-seo"
            data-payload="${sanitizeText(v.id)}"
          >
            Inspect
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
          <h1 class="yx-page-title">Earnings &amp; Monetization</h1>
          <p class="yx-page-sub">Live revenue, RPM, and CPM across ${sanitizeText(data.rangeLabel || 'Last 28 Days')}.</p>
        </div>
        <div class="yx-header-meta">
          ${renderRangeSelector(data.range)}
        </div>
      </header>

      <section aria-label="Monetization KPIs" class="yx-grid-3">
        ${Card({
          eyebrow: 'ESTIMATED REVENUE',
          iconName: 'dollar-sign',
          metric: AnalyticsAdapter.formatCurrency(s.estimatedRevenue ?? 0),
          verdict: { status: s.revenueAvailable ? 'good' : 'fix', text: s.revenueAvailable ? 'Monetized' : 'YPP Status' },
          sparkline: { points: revSpark, status: 'good' },
          title: `${safeLocale(s.monetizedPlaybacks, '0')} monetized playbacks in period.`
        })}
        ${Card({
          eyebrow: 'BLENDED RPM',
          iconName: 'gauge',
          metric: `$${safeFixed(s.blendedRpm, 2, '0.00')}`,
          verdict: { status: Number(s.blendedRpm) > 0 ? 'good' : 'fix', text: 'Per 1K Views' },
          sparkline: { points: viewsSpark, status: 'good' },
          title: `Revenue per 1,000 views across ${safeLocale(s.views, '0')} views.`
        })}
        ${Card({
          eyebrow: 'PLAYBACK CPM',
          iconName: 'trending-up',
          metric: `$${safeFixed(s.playbackCpm, 2, '0.00')}`,
          verdict: { status: Number(s.playbackCpm) > 0 ? 'good' : 'fix', text: 'Ad Rate' },
          sparkline: { points: revSpark, status: 'good' },
          title: `Playback-based CPM from YouTube monetary reports.`
        })}
      </section>

      <section class="yx-card" aria-label="Daily Revenue Trend">
        ${renderAreaTrendChart(daily, 'revenue')}
      </section>

      <section aria-label="Revenue by Video">
        <div class="yx-section-head">
          <h2 class="yx-section-title">Earnings by Video</h2>
          <span class="yx-text-muted">Live per-video monetization</span>
        </div>
        ${
          videos.length > 0
            ? DataTable({
                caption: 'Earnings by Video',
                columns: ['Video', 'Views', 'Monetized Playbacks', 'RPM', 'CPM', 'Est. Revenue', 'Action'],
                rowsHtml
              })
            : EmptyState({
                line: 'No monetization rows for this date range.',
                actionLabel: 'Open Settings',
                actionId: 'go-settings'
              })
        }
      </section>
    </div>
  `;
}
