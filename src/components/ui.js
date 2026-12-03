import { sanitizeText } from '../utils/sanitize.js';
import { icon } from './icons.js';

let menuSeq = 0;

/**
 * Check if a string is a valid 11-character YouTube video ID
 */
export function isRealYouTubeId(id) {
  const s = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(s)) return false;
  if (s.startsWith('vid-') || s.startsWith('tr-') || s.startsWith('out-')) return false;
  return true;
}

/**
 * Derive 2-letter initials from a channel name or handle
 */
export function getChannelInitials(name = '', handle = '') {
  const cleaned = String(name || handle || 'YX')
    .replace(/^@/, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return 'YX';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

/**
 * VideoThumbnail: 16:9 thumbnail (8px radius, duration chip bottom-right, lazy loaded,
 * optional multiplier/overlay badge top-left, soft gradient + play icon fallback)
 */
export function VideoThumbnail({
  videoId = '',
  thumbnailUrl = '',
  title = '',
  duration = '',
  badge = '',
  className = '',
  size = 'md'
} = {}) {
  const validId = isRealYouTubeId(videoId) ? String(videoId).trim() : '';
  const resolvedUrl =
    thumbnailUrl && /^https:\/\/i\.ytimg\.com\//.test(String(thumbnailUrl))
      ? String(thumbnailUrl)
      : validId
        ? `https://i.ytimg.com/vi/${validId}/mqdefault.jpg`
        : '';

  const sizeCls = ['sm', 'md', 'lg', 'hero'].includes(size) ? `yx-video-thumb-${size}` : 'yx-video-thumb-md';
  const extraCls = className ? ` ${sanitizeText(className)}` : '';
  const playSize = size === 'sm' ? 14 : size === 'hero' ? 24 : 18;

  return `
    <div class="yx-video-thumb ${sizeCls}${extraCls}">
      <div class="yx-video-thumb-fallback" aria-hidden="true">
        <span class="yx-video-thumb-play">${icon('play', { size: playSize })}</span>
      </div>
      ${
        resolvedUrl
          ? `<img class="yx-video-thumb-img" src="${sanitizeText(resolvedUrl)}" alt="${sanitizeText(title || 'Video thumbnail')}" loading="lazy" decoding="async" />`
          : ''
      }
      ${badge ? `<span class="yx-video-thumb-badge">${sanitizeText(badge)}</span>` : ''}
      ${duration ? `<span class="yx-video-thumb-duration">${sanitizeText(duration)}</span>` : ''}
    </div>
  `;
}

/**
 * ChannelAvatar: 32px circular channel avatar with initials on accent tint fallback
 */
export function ChannelAvatar({ avatarUrl = '', name = '', handle = '', className = '' } = {}) {
  const initials = getChannelInitials(name, handle);
  const safeUrl =
    avatarUrl && /^https:\/\/yt3\.ggpht\.com\//.test(String(avatarUrl)) ? String(avatarUrl) : '';
  const extraCls = className ? ` ${sanitizeText(className)}` : '';

  return `
    <div class="yx-channel-avatar${extraCls}" title="${sanitizeText(name || handle || 'Channel')}">
      <span class="yx-channel-avatar-fallback" aria-hidden="true">${sanitizeText(initials)}</span>
      ${
        safeUrl
          ? `<img class="yx-channel-avatar-img" src="${sanitizeText(safeUrl)}" alt="${sanitizeText(name || handle || 'Channel avatar')}" loading="lazy" decoding="async" />`
          : ''
      }
    </div>
  `;
}

/**
 * EmptyState: Calm empty state with inline SVG illustration in accent colour,
 * one short sentence, an optional short note on which provider is needed, and one ghost button.
 */
export function EmptyState({
  line = 'Needs a data provider.',
  providerNote = '',
  actionLabel = 'Open Settings',
  actionId = 'go-settings',
  payload = ''
} = {}) {
  return `
    <div class="yx-empty-state" role="status">
      <div class="yx-empty-illustration" aria-hidden="true">
        <svg class="yx-empty-svg" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="8" y="14" width="48" height="36" rx="8" stroke="currentColor" stroke-width="2.2" stroke-dasharray="4 4" />
          <circle cx="32" cy="32" r="9" stroke="currentColor" stroke-width="2.2" />
          <path d="M29 28.5L36.5 32L29 35.5V28.5Z" fill="currentColor" />
        </svg>
      </div>
      <p class="yx-empty-line">${sanitizeText(line)}</p>
      ${providerNote ? `<p class="yx-empty-note">${sanitizeText(providerNote)}</p>` : ''}
      ${
        actionLabel
          ? `<button type="button" class="yx-btn-ghost" data-action="${sanitizeText(actionId)}" data-payload="${sanitizeText(payload)}">${sanitizeText(actionLabel)}</button>`
          : ''
      }
    </div>
  `;
}

/**
 * VerdictBadge: Semantic status pill (good = green, fix = amber, problem = red for status only)
 */
export function VerdictBadge({ status = 'good', text = '' }) {
  const safeStatus = ['good', 'fix', 'problem'].includes(status) ? status : 'fix';
  return `<span class="yx-badge yx-badge-${safeStatus}">${sanitizeText(text)}</span>`;
}

/**
 * ScoreMeter: Circular / Arc score gauge 0-100 with semantic color
 */
export function ScoreMeter({ score = 86, label = 'Channel Score', delta = '' }) {
  const num = Math.max(0, Math.min(100, Number(score) || 0));
  const status = num >= 75 ? 'good' : num >= 50 ? 'fix' : 'problem';
  const strokeColor =
    status === 'good'
      ? 'var(--yx-good)'
      : status === 'fix'
        ? 'var(--yx-fix)'
        : 'var(--yx-problem)';
  const circumference = 2 * Math.PI * 38;
  const dashOffset = circumference - (num / 100) * circumference;

  return `
    <div class="yx-score-meter">
      <div class="yx-score-ring-wrap">
        <svg class="yx-score-svg" viewBox="0 0 96 96" aria-hidden="true">
          <circle class="yx-score-track" cx="48" cy="48" r="38" />
          <circle
            class="yx-score-fill"
            cx="48"
            cy="48"
            r="38"
            style="stroke:${strokeColor};stroke-dasharray:${circumference.toFixed(1)};stroke-dashoffset:${dashOffset.toFixed(1)}"
          />
        </svg>
        <div class="yx-score-center">
          <span class="yx-score-num">${num}</span>
          <span class="yx-score-max">/100</span>
        </div>
      </div>
      <div class="yx-score-meta">
        <span class="yx-score-label">${sanitizeText(label)}</span>
        ${delta ? VerdictBadge({ status, text: delta }) : ''}
      </div>
    </div>
  `;
}

/**
 * Sparkline SVG generator
 */
export function Sparkline({ points = [], status = 'good' } = {}) {
  const cleanPoints = Array.isArray(points) && points.length > 0 ? points.map((n) => Number(n) || 0) : [0, 0];
  const series = cleanPoints.length === 1 ? [cleanPoints[0], cleanPoints[0]] : cleanPoints;
  const max = Math.max(...series, 1);
  const min = Math.min(...series, 0);
  const range = Math.max(max - min, 1);
  const width = 120;
  const height = 28;
  const coords = series
    .map((val, i) => {
      const x = (i / Math.max(series.length - 1, 1)) * width;
      const y = height - ((val - min) / range) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const color =
    status === 'good'
      ? 'var(--yx-good)'
      : status === 'fix'
        ? 'var(--yx-fix)'
        : status === 'problem'
          ? 'var(--yx-problem)'
          : 'var(--yx-accent)';

  return `
    <svg class="yx-sparkline" viewBox="0 0 ${width} ${height}" aria-hidden="true">
      <polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${coords}" />
    </svg>
  `;
}

/**
 * Card: Enforces the 5-Second Rule
 */
export function Card({
  id = '',
  eyebrow = '',
  iconName = '',
  metric = '',
  verdict = null,
  title = '',
  sparkline = null,
  bodyHtml = '',
  primaryAction = null,
  secondaryActions = [],
  detailsHtml = ''
}) {
  const menuId = `yx-menu-${++menuSeq}`;

  const overflowHtml =
    secondaryActions.length > 0
      ? `
      <div class="yx-overflow-wrap">
        <button type="button" class="yx-btn-icon" popovertarget="${menuId}" aria-label="More actions">${icon('more', { size: 16 })}</button>
        <div id="${menuId}" popover="auto" class="yx-popover-menu">
          ${secondaryActions
            .map(
              (item) => `
            <button type="button" class="yx-menu-item" data-action="${sanitizeText(item.actionId)}" data-payload="${sanitizeText(item.payload || '')}">
              ${sanitizeText(item.label)}
            </button>
          `
            )
            .join('')}
        </div>
      </div>
    `
      : '';

  const primaryBtnHtml = primaryAction
    ? `
      <button
        type="button"
        class="${primaryAction.variant === 'primary' ? 'yx-btn-primary' : 'yx-btn-ghost'}"
        data-action="${sanitizeText(primaryAction.actionId)}"
        data-payload="${sanitizeText(primaryAction.payload || '')}"
      >
        ${sanitizeText(primaryAction.label)}
      </button>
    `
    : '';

  const progressiveDetailsHtml = detailsHtml
    ? `
      <details class="yx-details">
        <summary>Details</summary>
        <div class="yx-details-body">${detailsHtml}</div>
      </details>
    `
    : '';

  return `
    <article class="yx-card" ${id ? `id="${sanitizeText(id)}"` : ''}>
      <div class="yx-card-top">
        <span class="yx-eyebrow">${iconName ? icon(iconName, { size: 15 }) : ''}${sanitizeText(eyebrow)}</span>
        <div class="yx-card-top-right">
          ${verdict ? VerdictBadge(verdict) : ''}
          ${overflowHtml}
        </div>
      </div>

      ${
        metric
          ? `<div class="yx-metric-row">
              <strong class="yx-metric-val">${sanitizeText(metric)}</strong>
              ${sparkline ? Sparkline(sparkline) : ''}
            </div>`
          : ''
      }

      ${title ? `<h3 class="yx-card-title">${sanitizeText(title)}</h3>` : ''}
      ${bodyHtml ? `<div class="yx-card-custom">${bodyHtml}</div>` : ''}

      <div class="yx-card-footer">
        ${primaryBtnHtml}
        ${progressiveDetailsHtml}
      </div>
    </article>
  `;
}

/**
 * ActionItem: Ranked 1-line action row
 */
export function ActionItem({
  rank = 1,
  status = 'fix',
  verdictText = '',
  title = '',
  actionLabel = '',
  actionId = '',
  payload = '',
  variant = 'ghost'
}) {
  return `
    <div class="yx-action-item">
      <div class="yx-action-left">
        <span class="yx-action-rank">${Number(rank)}</span>
        ${verdictText ? VerdictBadge({ status, text: verdictText }) : ''}
        <span class="yx-action-title">${sanitizeText(title)}</span>
      </div>
      <button
        type="button"
        class="${variant === 'primary' ? 'yx-btn-primary' : 'yx-btn-ghost'} yx-btn-sm"
        data-action="${sanitizeText(actionId)}"
        data-payload="${sanitizeText(payload)}"
      >
        ${sanitizeText(actionLabel)}
      </button>
    </div>
  `;
}

/**
 * DataTable: Accessible responsive container table
 */
export function DataTable({ caption = '', columns = [], rowsHtml = '' }) {
  return `
    <div tabindex="0" role="region" aria-label="${sanitizeText(caption)}" class="yx-table-wrap">
      <table class="yx-table">
        <thead>
          <tr>
            ${columns.map((c) => `<th scope="col">${sanitizeText(c)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * ThumbPreview: 16:9 thumbnail visual preview (uses VideoThumbnail when videoId is available)
 */
export function ThumbPreview({
  videoId = '',
  thumbnailUrl = '',
  badge = '',
  hookText = '',
  duration = ''
} = {}) {
  return VideoThumbnail({
    videoId,
    thumbnailUrl,
    title: hookText,
    duration,
    badge,
    size: 'hero'
  });
}

/**
 * Skeleton: Shimmer blocks matching final layout with zero layout shift
 */
export function Skeleton({ lines = 3, cards = 3 } = {}) {
  const cardCount = Math.min(3, Math.max(1, Number(cards) || 3));
  return `
    <div class="yx-skeleton" aria-busy="true" aria-label="Loading live data">
      <div class="yx-skeleton-header">
        <div class="yx-skeleton-bar yx-skeleton-title"></div>
        <div class="yx-skeleton-bar yx-skeleton-sub"></div>
      </div>
      <div class="yx-skeleton-grid">
        ${Array.from({ length: cardCount })
          .map(
            () => `
          <div class="yx-skeleton-card">
            <div class="yx-skeleton-bar yx-skeleton-eyebrow"></div>
            <div class="yx-skeleton-bar yx-skeleton-metric"></div>
            <div class="yx-skeleton-bar yx-skeleton-line"></div>
          </div>
        `
          )
          .join('')}
      </div>
      <div class="yx-skeleton-panel">
        ${Array.from({ length: lines })
          .map(() => `<div class="yx-skeleton-bar"></div>`)
          .join('')}
      </div>
    </div>
  `;
}
