import { sanitizeText } from '../utils/sanitize.js';
import { icon } from './icons.js';

let menuSeq = 0;

/**
 * VerdictBadge: Semantic status pill (good = green, fix = amber, problem = red, info = accent)
 */
export function VerdictBadge({ status = 'good', text = '' }) {
  const safeStatus = ['good', 'fix', 'problem', 'info'].includes(status) ? status : 'info';
  return `<span class="yx-badge yx-badge-${safeStatus}">${sanitizeText(text)}</span>`;
}

/**
 * ScoreMeter: Circular / Arc score gauge 0-100 with semantic color
 */
export function ScoreMeter({ score = 86, label = 'Channel Score', delta = '+4 vs 7d' }) {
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
export function Sparkline({ points = [40, 52, 48, 65, 72, 68, 88], status = 'good' }) {
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = Math.max(max - min, 1);
  const width = 120;
  const height = 28;
  const coords = points
    .map((val, i) => {
      const x = (i / Math.max(points.length - 1, 1)) * width;
      const y = height - ((val - min) / range) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const color =
    status === 'good'
      ? 'var(--yx-good)'
      : status === 'fix'
        ? 'var(--yx-fix)'
        : 'var(--yx-problem)';

  return `
    <svg class="yx-sparkline" viewBox="0 0 ${width} ${height}" aria-hidden="true">
      <polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${coords}" />
    </svg>
  `;
}

/**
 * Card: Enforces the 5-Second Rule
 * - Metric / Visual first
 * - Verdict badge
 * - Max 12-word takeaway
 * - Exactly 1 primary action button + optional '...' overflow menu + optional progressive disclosure Details
 */
export function Card({
  id = '',
  eyebrow = '',
  iconName = '',
  metric = '',
  verdict = null, // { status: 'good'|'fix'|'problem'|'info', text: '' }
  title = '',
  sparkline = null,
  bodyHtml = '',
  primaryAction = null, // { label: '', actionId: '', payload: '' }
  secondaryActions = [], // [{ label: '', actionId: '' }]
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
        class="${primaryAction.variant === 'ghost' ? 'yx-btn-ghost' : 'yx-btn-primary'}"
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
 * ActionItem: Ranked 1-line action row (Metric/Status -> Verdict -> 1-Click Fix)
 */
export function ActionItem({
  rank = 1,
  status = 'fix',
  verdictText = 'CTR 3.4%',
  title = 'Fix title on "MCP Server Guide"',
  actionLabel = 'Apply AI Title',
  actionId = '',
  payload = ''
}) {
  return `
    <div class="yx-action-item">
      <div class="yx-action-left">
        <span class="yx-action-rank">${Number(rank)}</span>
        ${VerdictBadge({ status, text: verdictText })}
        <span class="yx-action-title">${sanitizeText(title)}</span>
      </div>
      <button
        type="button"
        class="yx-btn-primary yx-btn-sm"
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
 * ThumbPreview: 16:9 or 9:16 high-contrast thumbnail visual preview
 */
export function ThumbPreview({
  badge = '12.1× OUTLIER',
  hookText = '0 → $12K/MO',
  duration = '16:24',
  gradient = 'linear-gradient(135deg, #0f172a, #1e3a8a)'
}) {
  return `
    <div class="yx-thumb-preview" style="background:${sanitizeText(gradient)}">
      <span class="yx-thumb-badge">${sanitizeText(badge)}</span>
      <strong class="yx-thumb-hook">${sanitizeText(hookText)}</strong>
      <span class="yx-thumb-dur">${sanitizeText(duration)}</span>
    </div>
  `;
}

/**
 * Skeleton: Placeholder loader
 */
export function Skeleton({ lines = 3 }) {
  return `
    <div class="yx-skeleton" aria-busy="true" aria-label="Loading data">
      ${Array.from({ length: lines })
        .map(() => `<div class="yx-skeleton-bar"></div>`)
        .join('')}
    </div>
  `;
}
