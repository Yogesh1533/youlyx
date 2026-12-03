import '@fontsource-variable/plus-jakarta-sans';
import './style.css';
import { icon } from './components/icons.js';
import {
  Card,
  ChannelAvatar,
  DataTable,
  VerdictBadge
} from './components/ui.js';
import { getVisibleNavGroups, ROUTES, findRoute } from './config/navigation.js';
import {
  ProviderState,
  fetchProviderStatus,
  fetchSettingsConfig,
  saveLlmSettings,
  regenerateExtensionToken,
  runSnapshotBatch,
  setWriteMode,
  pushVideoMetadataLive,
  rollbackVideoMetadata,
  fetchPersistentChangeHistory,
  fetchCoachHistory,
  sendCoachMessage,
  clearCoachThread,
  generateThumbnailImage,
  exportNichePack,
  importNichePack,
  runLocalShortsClip,
  importYouTubeStudioCsv,
  syncCompetitorsRss,
  fetchDiscoveredOutliers,
  discoverHiddenOutliersLive,
  expandKeywordsZeroQuotaLive,
  fetchKeywordRanks,
  checkKeywordRankLive,
  fetchAbExperiments,
  createAbExperimentLive,
  updateAbExperimentLive,
  deleteAbExperimentLive,
  selectActiveChannel,
  updateChannelFormatProfile,
  fetchTodayDashboard,
  startGoogleOAuth,
  disconnectGoogleOAuth,
  clearServerCache,
  testLlmProvider,
  callLlmTask,
  askAiCoach
} from './providers/index.js';
import {
  AnalyticsAdapter,
  CompetitorIntelligenceAdapter,
  OutlierAndTrendingAdapter,
  SimilarChannelsAdapter,
  KeywordVolumeAdapter,
  DailyIdeasAdapter,
  TitleStudioAdapter,
  ThumbnailStudioAdapter,
  resetAllChannelAdapters,
  safeLocale
} from './providers/live-adapters.js';
import { renderTodayView } from './views/today.js';
import {
  renderChannelAnalyticsView,
  renderSubscribersView,
  renderEarningsView
} from './views/analytics.js';
import { KeywordIntelState, renderKeywordsView } from './views/keywords.js';
import { HiddenDiscoveryState, renderOutliersView, renderTrendingView } from './views/outliers.js';
import { renderDailyIdeasView } from './views/ideas.js';
import { CoachViewState, renderAiCoachView } from './views/coach.js';
import { renderCompetitorsView, renderSimilarChannelsView } from './views/competitors.js';
import { ThumbnailLabState, renderTitlesView, renderThumbnailsView } from './views/studio-core.js';
import {
  VideoSeoAdapter,
  CommentsInboxAdapter,
  renderVideoSeoView,
  renderCommentsView
} from './views/studio-seo-comments.js';
import {
  RemainingState,
  hydrateRemainingFromLive,
  syncLiveChapters,
  syncLiveTranscripts,
  addStudioAsset,
  recordChangeHistory,
  renderScriptsView,
  renderStudioView,
  renderAbTestsView,
  renderChaptersView,
  renderTranscriptsView,
  renderSocialOutliersView,
  renderSchedulerView,
  renderBookmarksView,
  renderChangeHistoryView
} from './views/remaining.js';
import {
  STEP10_VIDEOS,
  ScriptsAdapter,
  TranscriptsAdapter,
  ChaptersAdapter
} from './providers/step10-adapters.js';
import { sanitizeText } from './utils/sanitize.js';
import {
  animateRouteEntrance,
  animateSidebarActiveIndicator,
  animateCmdPaletteOpen,
  animateCmdPaletteClose,
  animatePopoverOpen,
  animateToastShow,
  animateToastHide,
  animateThemeToggle,
  bindShellChromeMotion
} from './utils/motion.js';

const AppState = {
  currentRouteId: 'today',
  lastAnimatedRouteId: '',
  theme: localStorage.getItem('youlyx_theme') || 'dark',
  switcherOpen: false,
  confirmDisconnectChannel: null,
  cmdOpen: false,
  cmdQuery: '',
  cmdIndex: 0,
  cmdAiState: null,
  testingLlm: false,
  analyticsData: null
};

function buildChannelLlmContext() {
  const today = ProviderState.today || {};
  const ch = ProviderState.selectedChannel || today.channel || {};
  const kpiMap = Object.fromEntries((today.kpis || []).map((k) => [k.id, k.metric]));
  const rawVideos = Array.isArray(today.videos) ? today.videos : [];

  const viewsArr = rawVideos.map((v) => Number(v.viewsNum ?? v.views ?? 0)).sort((a, b) => a - b);
  const median =
    viewsArr.length > 0
      ? viewsArr.length % 2 === 1
        ? viewsArr[Math.floor(viewsArr.length / 2)]
        : Math.round((viewsArr[viewsArr.length / 2 - 1] + viewsArr[viewsArr.length / 2]) / 2)
      : 0;

  const videos = rawVideos.slice(0, 8).map((v) => {
    const views = Number(v.viewsNum ?? v.views ?? 0);
    const outlierScore =
      v.outlierScore ?? (median > 0 ? Number((views / median).toFixed(1)) : null);
    return {
      id: v.id,
      title: v.title,
      views,
      outlierScore,
      duration: v.duration || '00:00',
      durationSeconds: Number(v.durationSeconds) || 0
    };
  });

  return {
    channelId: ch.channelId || '',
    handle: ch.handle || ch.channelHandle || '',
    formatProfile: ch.formatProfile || 'longform',
    views7d: kpiMap['kpi-views'] || '',
    subsDelta7d: kpiMap['kpi-subs'] || '',
    videos
  };
}

document.addEventListener(
  'error',
  (e) => {
    const target = e.target;
    if (
      target instanceof HTMLImageElement &&
      (target.classList.contains('yx-video-thumb-img') ||
        target.classList.contains('yx-channel-avatar-img'))
    ) {
      target.classList.add('is-broken');
    }
  },
  true
);

function applyTheme(theme, { animateIcon = false } = {}) {
  AppState.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', AppState.theme);
  localStorage.setItem('youlyx_theme', AppState.theme);
  const btn = document.getElementById('yx-theme-toggle');
  if (btn) {
    btn.innerHTML = icon(AppState.theme === 'dark' ? 'sun' : 'moon', { size: 17 });
    if (animateIcon) animateThemeToggle(btn);
  }
}

// 0. MULTI-CHANNEL SUPPORT — Channel switcher in the sidebar header: avatar, name, handle, dropdown. Last item: "Add channel" (ghost).
function updateSidebarProfile() {
  const container = document.getElementById('yx-sidebar-profile');
  if (!container) return;

  const channels = Array.isArray(ProviderState.channels) ? ProviderState.channels : [];
  const selected =
    ProviderState.selectedChannel ||
    channels.find((c) => c.channelId === ProviderState.selectedChannelId) ||
    ProviderState.today?.channel ||
    null;

  const name = selected?.title || selected?.channelTitle || 'Youlyx';
  const handle = selected?.handle || selected?.channelHandle || 'No channel connected';
  const avatarUrl = selected?.avatarUrl || '';

  const channelItemsHtml = channels
    .map((ch) => {
      const isSelected = ch.channelId === (selected?.channelId || ProviderState.selectedChannelId);
      const profileTag = ch.formatProfile === 'shorts' ? 'Shorts' : 'Long-form';
      return `
        <button
          type="button"
          class="yx-switcher-item ${isSelected ? 'is-selected' : ''}"
          data-switcher-select="${sanitizeText(ch.channelId)}"
        >
          ${ChannelAvatar({ avatarUrl: ch.avatarUrl, name: ch.title, handle: ch.handle })}
          <div class="yx-switcher-item-text">
            <strong>${sanitizeText(ch.title)}</strong>
            <span>${sanitizeText(ch.handle)} · ${sanitizeText(profileTag)}</span>
          </div>
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="yx-switcher-wrap">
      <button
        type="button"
        class="yx-switcher-trigger"
        id="yx-switcher-trigger"
        aria-expanded="${AppState.switcherOpen ? 'true' : 'false'}"
        aria-haspopup="true"
      >
        ${ChannelAvatar({ avatarUrl, name, handle })}
        <div class="yx-brand-text">
          <span class="yx-brand-name" id="yx-sidebar-channel-name">${sanitizeText(name)}</span>
          <span class="yx-brand-tag" id="yx-sidebar-channel-handle">${sanitizeText(handle)}</span>
        </div>
        <span class="yx-switcher-chevron">${icon('chevron-down', { size: 16 })}</span>
      </button>

      <div class="yx-switcher-menu" id="yx-switcher-menu" ${AppState.switcherOpen ? '' : 'hidden'}>
        ${
          channelItemsHtml ||
          `<div class="yx-switcher-empty">No channels connected yet.</div>`
        }
        <div class="yx-switcher-footer">
          <button
            type="button"
            class="yx-btn-ghost yx-switcher-add-btn"
            data-switcher-add="true"
          >
            Add channel
          </button>
        </div>
      </div>
    </div>
  `;

  if (AppState.switcherOpen) {
    animatePopoverOpen(document.getElementById('yx-switcher-menu'));
  }
}

function renderSidebar() {
  const nav = document.getElementById('yx-nav');
  if (!nav) return;

  const visibleGroups = getVisibleNavGroups(ProviderState.providers || {});

  nav.innerHTML = visibleGroups
    .map(
      (g) => `
      <div class="yx-nav-group">
        <div class="yx-nav-group-label">${sanitizeText(g.label)}</div>
        ${g.items
          .map(
            (item) => `
          <button
            type="button"
            class="yx-nav-item ${item.id === AppState.currentRouteId ? 'is-active' : ''}"
            data-route="${sanitizeText(item.id)}"
            ${item.id === AppState.currentRouteId ? 'aria-current="page"' : ''}
          >
            ${icon(item.icon, { size: 16 })}
            <span>${sanitizeText(item.label)}</span>
          </button>
        `
          )
          .join('')}
      </div>
    `
    )
    .join('');

  requestAnimationFrame(() => animateSidebarActiveIndicator(nav));
}

function renderBreadcrumb() {
  const route = findRoute(AppState.currentRouteId);
  const el = document.getElementById('yx-breadcrumb');
  if (!el) return;
  el.innerHTML = `
    <span class="yx-breadcrumb-group">${sanitizeText(route.groupLabel)}</span>
    <span class="yx-breadcrumb-sep">/</span>
    <span class="yx-breadcrumb-page">${sanitizeText(route.label)}</span>
  `;
}

const LLM_PRESETS = {
  ollama: {
    label: 'Ollama (Local)',
    provider: 'ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'llama3.1:8b',
    visionModel: 'llava'
  },
  lmstudio: {
    label: 'LM Studio (Local)',
    provider: 'lmstudio',
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'local-model',
    visionModel: ''
  },
  openai: {
    label: 'OpenAI',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini'
  },
  openrouter: {
    label: 'OpenRouter',
    provider: 'openrouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'anthropic/claude-3.5-haiku',
    visionModel: 'openai/gpt-4o-mini'
  },
  gemini: {
    label: 'Gemini',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    visionModel: 'gemini-2.5-flash'
  }
};

function renderSettingsView() {
  const p = ProviderState.providers || {};
  const cfg = ProviderState.settingsConfig || {};
  const llmCfg = cfg.llm || {};
  const extCfg = cfg.extension || {};
  const categoriesMap = cfg.categories || {
    '28': 'Science & Technology',
    '27': 'Education',
    '24': 'Entertainment',
    '1': 'Film & Animation',
    '20': 'Gaming',
    '26': 'Howto & Style',
    '22': 'People & Blogs',
    '23': 'Comedy',
    '10': 'Music',
    '17': 'Sports',
    '25': 'News & Politics'
  };
  const channels = Array.isArray(ProviderState.channels) ? ProviderState.channels : [];
  const activeChannel = ProviderState.selectedChannel || channels[0] || null;
  const q = ProviderState.quota || {
    usedUnits: 0,
    dailyLimit: 8000,
    remainingUnits: 8000,
    percentUsed: 0,
    searchListRemaining: 50,
    searchListCap: 50,
    visionCallsRemaining: 20,
    visionDailyCap: 20,
    entriesCached: 0
  };

  const llm = p.llm || {};
  const llmStatus = !llm.configured ? 'Not configured' : llm.verified ? 'Live' : 'Ready';
  const llmBadgeStatus = llm.configured ? 'good' : 'fix';
  const extToken = String(extCfg.token || '');
  const maskedToken = extToken ? `${extToken.slice(0, 6)}••••••••${extToken.slice(-4)}` : 'Generating...';

  const channelsRowsHtml = channels
    .map((ch) => {
      const isSelected = ch.channelId === ProviderState.selectedChannelId;
      const statusBadge = ch.needsReconnect
        ? VerdictBadge({ status: 'problem', text: 'Needs reconnect' })
        : VerdictBadge({ status: 'good', text: 'Connected' });

      return `
        <tr>
          <td>
            <div class="yx-channel-cell">
              ${ChannelAvatar({ avatarUrl: ch.avatarUrl, name: ch.title, handle: ch.handle })}
              <div class="yx-video-cell-text">
                <strong>${sanitizeText(ch.title)}${isSelected ? ' (Active)' : ''}</strong>
                <span class="yx-text-muted">${sanitizeText(ch.handle)} · ${sanitizeText(safeLocale(ch.subscribers, '0'))} subs</span>
              </div>
            </div>
          </td>
          <td>
            <div class="yx-seg-group" role="group" aria-label="Format profile for ${sanitizeText(ch.title)}">
              <button
                type="button"
                class="yx-seg-btn ${ch.formatProfile === 'longform' ? 'is-active' : ''}"
                data-action="channel-set-profile"
                data-channel-id="${sanitizeText(ch.channelId)}"
                data-payload="longform"
              >
                Long-form (48h)
              </button>
              <button
                type="button"
                class="yx-seg-btn ${ch.formatProfile === 'shorts' ? 'is-active' : ''}"
                data-action="channel-set-profile"
                data-channel-id="${sanitizeText(ch.channelId)}"
                data-payload="shorts"
              >
                Shorts (24h)
              </button>
            </div>
          </td>
          <td><strong>${sanitizeText(safeLocale(ch.quotaUsedToday, '0'))} / 8,000 units</strong></td>
          <td>${statusBadge}</td>
          <td>
            <div class="yx-row-actions">
              ${
                !isSelected
                  ? `<button type="button" class="yx-btn-ghost yx-btn-sm" data-action="channel-select" data-payload="${sanitizeText(ch.channelId)}">Switch</button>`
                  : ''
              }
              <button
                type="button"
                class="yx-btn-ghost yx-btn-sm"
                data-action="prompt-disconnect-channel"
                data-payload="${sanitizeText(ch.channelId)}"
              >
                Disconnect
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const confirmModalHtml = AppState.confirmDisconnectChannel
    ? `
      <div class="yx-modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm channel disconnect">
        <div class="yx-card" style="max-width:420px;width:100%">
          <div class="yx-card-top">
            <span class="yx-eyebrow">CONFIRM DISCONNECT</span>
            ${VerdictBadge({ status: 'problem', text: 'Per-Channel Action' })}
          </div>
          <h2 class="yx-section-title">Disconnect ${sanitizeText(AppState.confirmDisconnectChannel.title)}?</h2>
          <p class="yx-page-sub">
            Removes OAuth tokens for ${sanitizeText(AppState.confirmDisconnectChannel.handle)}. Other channels stay connected.
          </p>
          <div class="yx-row-actions" style="margin-top:12px">
            <button
              type="button"
              class="yx-btn-ghost"
              data-action="cancel-disconnect-channel"
            >
              Cancel
            </button>
            <button
              type="button"
              class="yx-btn-ghost yx-text-problem"
              data-action="confirm-disconnect-channel"
              data-payload="${sanitizeText(AppState.confirmDisconnectChannel.channelId)}"
            >
              Confirm Disconnect
            </button>
          </div>
        </div>
      </div>
    `
    : '';

  return `
    <div class="yx-view-stack">
      <header class="yx-page-header">
        <div>
          <h1 class="yx-page-title">Settings</h1>
          <p class="yx-page-sub">Multi-channel OAuth 2.0 PKCE connections, 8,000-unit quota budget, and cost guards.</p>
        </div>
        <div class="yx-header-meta">
          <button type="button" class="yx-btn-primary" data-action="connect-oauth">
            Add channel
          </button>
        </div>
      </header>

      <section aria-label="Connected Channels">
        <div class="yx-section-head">
          <h2 class="yx-section-title">Connected Channels</h2>
          <span class="yx-text-muted">6-hour cache per channel · 8,000 units/day shared budget</span>
        </div>
        ${DataTable({
          caption: 'Connected YouTube Channels',
          columns: ['Channel', 'Format Profile', 'Quota Today', 'Status', 'Action'],
          rowsHtml:
            channelsRowsHtml ||
            '<tr><td colspan="5">No channels connected yet. Click Add channel to start OAuth 2.0 PKCE flow.</td></tr>'
        })}
      </section>

      <div class="yx-grid-3">
        ${Card({
          eyebrow: 'GLOBAL QUOTA (8,000/DAY)',
          iconName: 'gauge',
          metric: `${safeLocale(q.remainingUnits, '8,000')} left`,
          verdict: {
            status: q.warning80 ? 'problem' : 'good',
            text: `${q.percentUsed ?? 0}% Used`
          },
          title: `${safeLocale(q.usedUnits, '0')} of ${safeLocale(q.dailyLimit, '8,000')} units used today (6h cache).`,
          primaryAction: {
            label: 'Clear 6h Cache',
            actionId: 'clear-cache',
            variant: 'ghost'
          }
        })}

        ${Card({
          eyebrow: 'SEARCH.LIST & VISION CAPS',
          iconName: 'search',
          metric: `${q.searchListRemaining ?? 50}/${q.searchListCap ?? 50} search`,
          verdict: {
            status: (q.searchListRemaining ?? 50) > 5 ? 'good' : 'fix',
            text: `${q.visionCallsRemaining ?? 20}/${q.visionDailyCap ?? 20} Vision`
          },
          title: 'search.list (100u) max 50/day · Vision critique max 20/day.',
          primaryAction: {
            label: 'Open Keywords',
            actionId: 'go-route',
            payload: 'keywords',
            variant: 'ghost'
          }
        })}

        ${Card({
          eyebrow: 'LLM PROVIDER',
          iconName: 'sparkles',
          metric: llmStatus,
          verdict: {
            status: llmBadgeStatus,
            text: llm.configured ? `${llm.callsToday ?? 0}/${llm.dailyCap ?? 0} Calls` : 'Missing Env'
          },
          title: llm.configured
            ? `${llm.model} · max ${llm.maxTokens} tokens.`
            : 'Configure a local or cloud OpenAI-compatible LLM below.',
          primaryAction: {
            label: AppState.testingLlm ? 'Testing...' : 'Test LLM Connection',
            actionId: 'test-llm',
            variant: 'ghost'
          }
        })}
      </div>

      <section aria-label="Runtime Configuration" class="yx-grid-2">
        <div class="yx-card">
          <div class="yx-card-top">
            <span class="yx-eyebrow">LLM &amp; VISION PROVIDER</span>
            ${VerdictBadge({ status: llmBadgeStatus, text: llmCfg.localEndpoint ? 'Local Model' : llmStatus })}
          </div>
          <h2 class="yx-section-title" style="margin:6px 0">BYO Model Configuration</h2>
          <p class="yx-page-sub" style="margin-bottom:12px">
            Works with Ollama, LM Studio, OpenAI, OpenRouter, or Gemini. Keys are encrypted at rest.
          </p>
          <div class="yx-row-actions" style="flex-wrap:wrap;margin-bottom:12px">
            ${Object.entries(LLM_PRESETS)
              .map(
                ([key, preset]) => `
                <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="llm-preset" data-payload="${key}">
                  ${sanitizeText(preset.label)}
                </button>`
              )
              .join('')}
          </div>
          <form id="yx-settings-llm-form" class="yx-view-stack" style="gap:10px">
            <label class="yx-video-cell-text">
              <span class="yx-text-muted">Base URL (OpenAI-compatible)</span>
              <input
                type="url"
                id="yx-llm-base-url"
                class="yx-select"
                placeholder="http://127.0.0.1:11434/v1"
                value="${sanitizeText(llmCfg.baseUrl || '')}"
              />
            </label>
            <div class="yx-grid-2" style="gap:10px">
              <label class="yx-video-cell-text">
                <span class="yx-text-muted">Chat Model</span>
                <input
                  type="text"
                  id="yx-llm-model"
                  class="yx-select"
                  placeholder="llama3.1:8b or gpt-4o-mini"
                  value="${sanitizeText(llmCfg.model || '')}"
                />
              </label>
              <label class="yx-video-cell-text">
                <span class="yx-text-muted">Vision Model (Optional)</span>
                <input
                  type="text"
                  id="yx-llm-vision-model"
                  class="yx-select"
                  placeholder="llava or gpt-4o-mini"
                  value="${sanitizeText(llmCfg.visionModel || '')}"
                />
              </label>
            </div>
            <div class="yx-grid-2" style="gap:10px">
              <label class="yx-video-cell-text">
                <span class="yx-text-muted">API Key ${llmCfg.apiKeyConfigured ? '(Saved — leave blank to keep)' : '(Optional for local)'}</span>
                <input
                  type="password"
                  id="yx-llm-api-key"
                  class="yx-select"
                  autocomplete="off"
                  placeholder="${llmCfg.apiKeyConfigured ? '•••••••• (configured)' : 'sk-... (blank for Ollama)'}"
                />
              </label>
              <label class="yx-video-cell-text">
                <span class="yx-text-muted">Daily Call Cap</span>
                <input
                  type="number"
                  id="yx-llm-daily-cap"
                  class="yx-select"
                  min="1"
                  max="5000"
                  value="${sanitizeText(String(llmCfg.dailyCap || 200))}"
                />
              </label>
            </div>
            <div class="yx-row-actions">
              <button type="submit" class="yx-btn-ghost">Save LLM Settings</button>
              <button type="button" class="yx-btn-ghost" data-action="test-llm">
                ${AppState.testingLlm ? 'Testing...' : 'Verify Connection'}
              </button>
            </div>
          </form>
        </div>

        <div class="yx-view-stack" style="gap:16px">
          <div class="yx-card">
            <div class="yx-card-top">
              <span class="yx-eyebrow">CHROME EXTENSION PAIRING</span>
              ${VerdictBadge({ status: extToken ? 'good' : 'fix', text: 'Local Token' })}
            </div>
            <h2 class="yx-section-title" style="margin:6px 0">Pair Youlyx Extension</h2>
            <p class="yx-page-sub" style="margin-bottom:12px">
              Load <code>chrome-extension/</code> unpacked in Chrome, open Side Panel, and paste this pairing token.
            </p>
            <div class="yx-row-actions" style="flex-wrap:wrap;align-items:center">
              <code style="padding:6px 10px;border-radius:8px;border:1px solid var(--yx-border)">${sanitizeText(maskedToken)}</code>
              <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="ext-token-copy" ${extToken ? '' : 'disabled'}>
                Copy Token
              </button>
              <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="ext-token-rotate">
                Rotate Token
              </button>
            </div>
          </div>

          <div class="yx-card">
            <div class="yx-card-top">
              <span class="yx-eyebrow">LOCAL MCP SERVER &amp; VPH SNAPSHOTS</span>
              ${VerdictBadge({ status: 'good', text: 'Free · 8 Tools' })}
            </div>
            <h2 class="yx-section-title" style="margin:6px 0">Connect Claude, Cursor &amp; Gemini CLI</h2>
            <p class="yx-page-sub" style="margin-bottom:12px">
              Expose analytics, retention drop-offs, outliers, transcripts, and Studio CTR locally via <code>youlyx-mcp</code>.
            </p>
            <div class="yx-row-actions" style="flex-wrap:wrap">
              <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="mcp-config-copy">
                Copy MCP Config JSON
              </button>
              <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="snapshots-run">
                Run VPH &amp; Packaging Snapshot
              </button>
            </div>
          </div>

          ${
            activeChannel
              ? `
                <div class="yx-card">
                  <div class="yx-card-top">
                    <span class="yx-eyebrow">ACTIVE CHANNEL NICHE &amp; DEFAULTS</span>
                    ${VerdictBadge({ status: 'good', text: activeChannel.handle || activeChannel.title })}
                  </div>
                  <form id="yx-settings-channel-profile-form" class="yx-view-stack" style="gap:10px;margin-top:8px">
                    <label class="yx-video-cell-text">
                      <span class="yx-text-muted">Channel Niche &amp; Audience Context</span>
                      <input
                        type="text"
                        id="yx-channel-niche"
                        class="yx-select"
                        maxlength="240"
                        placeholder="e.g. Indie game devlogs, personal finance, woodcraft tutorials"
                        value="${sanitizeText(activeChannel.nicheContext || '')}"
                      />
                    </label>
                    <div class="yx-grid-2" style="gap:10px">
                      <label class="yx-video-cell-text">
                        <span class="yx-text-muted">Region Code (ISO 2-letter)</span>
                        <input
                          type="text"
                          id="yx-channel-region"
                          class="yx-select"
                          maxlength="2"
                          placeholder="US"
                          value="${sanitizeText(activeChannel.regionCode || 'US')}"
                        />
                      </label>
                      <label class="yx-video-cell-text">
                        <span class="yx-text-muted">Default Category</span>
                        <select id="yx-channel-category" class="yx-select">
                          ${Object.entries(categoriesMap)
                            .map(
                              ([id, label]) =>
                                `<option value="${sanitizeText(id)}" ${String(activeChannel.categoryId || '28') === String(id) ? 'selected' : ''}>${sanitizeText(label)} (${sanitizeText(id)})</option>`
                            )
                            .join('')}
                        </select>
                      </label>
                    </div>
                    <div class="yx-row-actions">
                      <button type="submit" class="yx-btn-ghost">Save Channel Profile</button>
                    </div>
                  </form>
                </div>
              `
              : ''
          }

          <div class="yx-card">
            <div class="yx-card-top">
              <span class="yx-eyebrow">WRITE MODE &amp; COMMUNITY NICHE PACKS</span>
              ${VerdictBadge({
                status: cfg.writeMode?.enabled ? 'fix' : 'good',
                text: cfg.writeMode?.enabled ? 'Write Mode On' : 'Read-Only Safe'
              })}
            </div>
            <p class="yx-page-sub" style="margin:8px 0 12px">
              Enable Write Mode to push Video SEO updates live with automatic SQLite rollback snapshots. Share or import Niche Packs as JSON.
            </p>
            <div class="yx-row-actions" style="flex-wrap:wrap;gap:8px">
              <button
                type="button"
                class="yx-btn-ghost yx-btn-sm"
                data-action="toggle-write-mode"
                data-payload="${cfg.writeMode?.enabled ? 'off' : 'on'}"
              >
                ${cfg.writeMode?.enabled ? 'Switch to Read-Only' : 'Enable Write Mode'}
              </button>
              <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="niche-pack-export">
                Export Niche Pack (.json)
              </button>
              <label class="yx-btn-ghost yx-btn-sm" style="cursor:pointer;display:inline-flex;align-items:center">
                Import Niche Pack
                <input type="file" id="yx-niche-pack-file" accept="application/json,.json" hidden />
              </label>
            </div>
          </div>
        </div>
      </section>

      ${confirmModalHtml}
    </div>
  `;
}

function getRouteViewHtml(routeId) {
  if (routeId === 'today') return renderTodayView();
  if (routeId === 'settings') return renderSettingsView();
  if (routeId === 'analytics') return renderChannelAnalyticsView(AppState.analyticsData);
  if (routeId === 'subscribers') return renderSubscribersView(AppState.analyticsData);
  if (routeId === 'earnings') return renderEarningsView(AppState.analyticsData);
  if (routeId === 'keywords') return renderKeywordsView();
  if (routeId === 'outliers') return renderOutliersView();
  if (routeId === 'trending') return renderTrendingView();
  if (routeId === 'ideas') return renderDailyIdeasView();
  if (routeId === 'ai-coach') return renderAiCoachView();
  if (routeId === 'competitors') return renderCompetitorsView();
  if (routeId === 'similar-channels') return renderSimilarChannelsView();
  if (routeId === 'titles') return renderTitlesView();
  if (routeId === 'thumbnails') return renderThumbnailsView();
  if (routeId === 'video-seo') return renderVideoSeoView();
  if (routeId === 'comments') return renderCommentsView();
  if (routeId === 'scripts') return renderScriptsView();
  if (routeId === 'studio') return renderStudioView();
  if (routeId === 'ab-tests') return renderAbTestsView();
  if (routeId === 'chapters') return renderChaptersView();
  if (routeId === 'transcripts') return renderTranscriptsView();
  if (routeId === 'social-outliers') return renderSocialOutliersView();
  if (routeId === 'scheduler') return renderSchedulerView();
  if (routeId === 'bookmarks') return renderBookmarksView();
  if (routeId === 'change-history') return renderChangeHistoryView();
  return '';
}

function renderCanvas({ forceAnimate = false } = {}) {
  const canvas = document.getElementById('yx-canvas');
  if (!canvas) return;

  updateSidebarProfile();
  renderSidebar();

  const routeId = AppState.currentRouteId;
  const isRouteChange = forceAnimate || AppState.lastAnimatedRouteId !== routeId;
  canvas.innerHTML = getRouteViewHtml(routeId);
  AppState.lastAnimatedRouteId = routeId;

  animateRouteEntrance(canvas, { animateCards: isRouteChange });
}

async function ensureAnalyticsLoaded(range = AnalyticsAdapter.currentRange, { force = false } = {}) {
  const needsRender = ['analytics', 'subscribers', 'earnings'].includes(AppState.currentRouteId);
  const promise = AnalyticsAdapter.fetchAnalytics(range, { force });
  if (needsRender && !AppState.analyticsData) {
    renderCanvas();
  }
  AppState.analyticsData = await promise;
  if (needsRender) {
    renderCanvas();
  }
}

async function loadDataForRoute(routeId, { force = false } = {}) {
  if (routeId === 'today') {
    await fetchTodayDashboard({ force });
    if (AppState.currentRouteId === 'today') renderCanvas();
  } else if (['analytics', 'subscribers', 'earnings'].includes(routeId)) {
    await ensureAnalyticsLoaded(AnalyticsAdapter.currentRange, { force });
  } else if (routeId === 'competitors') {
    await CompetitorIntelligenceAdapter.fetchCompetitors({ force });
    if (AppState.currentRouteId === 'competitors') renderCanvas();
  } else if (routeId === 'outliers') {
    const [, discRes] = await Promise.all([
      OutlierAndTrendingAdapter.fetchOutliers({ force }),
      fetchDiscoveredOutliers()
    ]);
    if (discRes?.ok && Array.isArray(discRes.items)) {
      HiddenDiscoveryState.items = discRes.items;
    }
    if (AppState.currentRouteId === 'outliers') renderCanvas();
  } else if (routeId === 'trending') {
    await OutlierAndTrendingAdapter.fetchTrending({ force });
    if (AppState.currentRouteId === 'trending') renderCanvas();
  } else if (routeId === 'similar-channels') {
    await SimilarChannelsAdapter.fetchSimilarChannels({ force });
    if (AppState.currentRouteId === 'similar-channels') renderCanvas();
  } else if (routeId === 'keywords') {
    const [, rankRes] = await Promise.all([
      KeywordVolumeAdapter.fetchStoredKeywords({ force }),
      fetchKeywordRanks()
    ]);
    if (rankRes?.ok && Array.isArray(rankRes.ranks)) {
      KeywordIntelState.ranks = rankRes.ranks;
    }
    if (AppState.currentRouteId === 'keywords') renderCanvas();
  } else if (routeId === 'ideas') {
    await DailyIdeasAdapter.fetchIdeas({ force });
    if (AppState.currentRouteId === 'ideas') renderCanvas();
  } else if (routeId === 'titles') {
    await TitleStudioAdapter.fetchTitles({ force });
    if (AppState.currentRouteId === 'titles') renderCanvas();
  } else if (routeId === 'thumbnails') {
    await Promise.all([
      ThumbnailStudioAdapter.fetchThumbnailsState({ force }),
      fetchTodayDashboard()
    ]);
    if (AppState.currentRouteId === 'thumbnails') renderCanvas();
  } else if (routeId === 'comments') {
    await CommentsInboxAdapter.fetchComments({ force });
    if (AppState.currentRouteId === 'comments') renderCanvas();
  } else if (routeId === 'video-seo') {
    await VideoSeoAdapter.syncLiveVideos({ force });
    const vid = VideoSeoAdapter.getCurrentVideo();
    if (vid) {
      await AnalyticsAdapter.inspectVideo(vid.id);
    }
    if (AppState.currentRouteId === 'video-seo') renderCanvas();
  } else if (routeId === 'chapters') {
    await syncLiveChapters({
      force,
      onStateChange: () => {
        if (AppState.currentRouteId === 'chapters') renderCanvas();
      }
    });
  } else if (routeId === 'transcripts') {
    await syncLiveTranscripts({
      force,
      onStateChange: () => {
        if (AppState.currentRouteId === 'transcripts') renderCanvas();
      }
    });
  } else if (routeId === 'ai-coach') {
    const res = await fetchCoachHistory();
    CoachViewState.messages = Array.isArray(res.messages) ? res.messages : [];
    CoachViewState.loaded = true;
    if (AppState.currentRouteId === 'ai-coach') renderCanvas();
  } else if (routeId === 'change-history') {
    await hydrateRemainingFromLive({ force });
    const hist = await fetchPersistentChangeHistory();
    RemainingState.history.persistentMeta = Array.isArray(hist.metadataChanges) ? hist.metadataChanges : [];
    RemainingState.history.packagingDiffs = Array.isArray(hist.packagingChanges) ? hist.packagingChanges : [];
    if (AppState.currentRouteId === 'change-history') renderCanvas();
  } else if (routeId === 'ab-tests') {
    const [, abRes] = await Promise.all([
      hydrateRemainingFromLive({ force }),
      fetchAbExperiments()
    ]);
    if (abRes?.ok) {
      RemainingState.abTests.items = Array.isArray(abRes.experiments) ? abRes.experiments : [];
      RemainingState.abTests.writeModeEnabled = Boolean(abRes.writeModeEnabled);
      RemainingState.abTests.error = '';
    }
    if (AppState.currentRouteId === 'ab-tests') renderCanvas();
  } else if (
    ['scripts', 'studio', 'bookmarks'].includes(routeId)
  ) {
    await hydrateRemainingFromLive({ force });
    if (AppState.currentRouteId === routeId) renderCanvas();
  } else if (routeId === 'settings') {
    await Promise.all([fetchProviderStatus(), fetchSettingsConfig()]);
    if (AppState.currentRouteId === 'settings') renderCanvas();
  }
}

function navigateTo(routeId) {
  const route = findRoute(routeId);
  AppState.currentRouteId = route.id;
  AppState.switcherOpen = false;
  renderSidebar();
  renderBreadcrumb();
  renderCanvas();
  loadDataForRoute(route.id);

  const sidebar = document.getElementById('yx-sidebar');
  if (sidebar) sidebar.classList.remove('is-open');
}

async function handleSwitchChannel(channelId) {
  if (!channelId) return;
  AppState.switcherOpen = false;
  resetAllChannelAdapters();
  AppState.analyticsData = null;
  CommentsInboxAdapter.loaded = false;
  CommentsInboxAdapter.data = null;
  VideoSeoAdapter.liveSynced = false;
  VideoSeoAdapter.videos = [];
  RemainingState.hydratedFromLive = false;

  await selectActiveChannel(channelId);
  updateSidebarProfile();
  renderCanvas();

  await fetchTodayDashboard({ force: true });
  await loadDataForRoute(AppState.currentRouteId, { force: true });
  renderCanvas();
  showToast(`Switched to ${ProviderState.selectedChannel?.handle || 'channel'}`);
}

function showToast(msg) {
  let toast = document.getElementById('yx-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'yx-toast';
    toast.className = 'yx-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  animateToastShow(toast);
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => animateToastHide(toast), 2600);
}

// Command Palette (Cmd+K / Ctrl+K)
function openCmdPalette() {
  AppState.cmdOpen = true;
  AppState.cmdQuery = '';
  AppState.cmdIndex = 0;
  AppState.cmdAiState = null;
  const backdrop = document.getElementById('yx-cmd-backdrop');
  const modal = backdrop?.querySelector('.yx-cmd-modal');
  const input = document.getElementById('yx-cmd-input');
  animateCmdPaletteOpen(backdrop, modal);
  renderCmdResults();
  if (input) {
    input.value = '';
    input.focus();
  }
}

function closeCmdPalette() {
  AppState.cmdOpen = false;
  AppState.cmdAiState = null;
  const backdrop = document.getElementById('yx-cmd-backdrop');
  const modal = backdrop?.querySelector('.yx-cmd-modal');
  animateCmdPaletteClose(backdrop, modal);
}

function getFilteredCmdItems() {
  const q = AppState.cmdQuery.trim().toLowerCase();
  const visibleRoutes = getVisibleNavGroups(ProviderState.providers || {}).flatMap((g) => g.items);
  const routeItems = visibleRoutes.map((r) => ({
    type: 'route',
    id: r.id,
    label: r.label,
    group: r.groupLabel,
    icon: r.icon
  }));

  const matched = q
    ? routeItems.filter(
        (r) => r.label.toLowerCase().includes(q) || r.group.toLowerCase().includes(q)
      )
    : routeItems.slice(0, 8);

  if (q.length > 0) {
    matched.push({
      type: 'ai-fast',
      id: 'ask-ai-fast',
      label: `Ask AI Coach: "${AppState.cmdQuery.trim()}"`,
      group: 'AI Coach',
      icon: 'sparkles',
      prompt: AppState.cmdQuery.trim()
    });
  }
  return matched;
}

function renderCmdResults() {
  const container = document.getElementById('yx-cmd-results');
  if (!container) return;

  if (AppState.cmdAiState) {
    const st = AppState.cmdAiState;
    if (st.loading) {
      container.innerHTML = `<div class="yx-cmd-ai-panel"><p class="yx-text-muted">Asking AI Coach...</p></div>`;
      return;
    }
    if (st.needsProvider) {
      container.innerHTML = `
        <div class="yx-cmd-ai-panel" role="status">
          <strong>AI Coach not configured</strong>
          <p class="yx-text-muted">${sanitizeText(st.error || 'Configure LLMProvider in Settings.')}</p>
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-cmd-go-settings="true">Open Settings</button>
        </div>
      `;
      return;
    }
    if (st.capHit || st.error) {
      container.innerHTML = `
        <div class="yx-cmd-ai-panel" role="status">
          <strong>${sanitizeText(st.capHit ? 'Daily LLM cap reached' : 'AI Coach error')}</strong>
          <p class="yx-text-muted">${sanitizeText(st.error)}</p>
        </div>
      `;
      return;
    }
    container.innerHTML = `
      <div class="yx-cmd-ai-panel" role="status">
        <strong>${sanitizeText(st.headline || 'AI Coach Answer')}</strong>
        <ul class="yx-bullet-list">
          ${(st.bullets || []).map((b) => `<li>${sanitizeText(b)}</li>`).join('')}
        </ul>
      </div>
    `;
    return;
  }

  const items = getFilteredCmdItems();
  if (AppState.cmdIndex >= items.length) AppState.cmdIndex = 0;

  container.innerHTML = items
    .map(
      (item, idx) => `
      <div
        class="yx-cmd-item"
        role="option"
        aria-selected="${idx === AppState.cmdIndex ? 'true' : 'false'}"
        data-cmd-idx="${idx}"
      >
        <div class="yx-cmd-item-left">
          ${icon(item.icon, { size: 16 })}
          <span>${sanitizeText(item.label)}</span>
        </div>
        <span class="yx-cmd-item-group">${sanitizeText(item.group)}</span>
      </div>
    `
    )
    .join('');
}

async function executeCmdItem(item) {
  if (!item) return;
  if (item.type === 'route') {
    closeCmdPalette();
    navigateTo(item.id);
    return;
  }
  if (item.type === 'ai-fast') {
    AppState.cmdAiState = { loading: true };
    renderCmdResults();
    const res = await askAiCoach(item.prompt, 'fast', buildChannelLlmContext());
    AppState.cmdAiState = res;
    renderCmdResults();
  }
}

function bindEvents() {
  // Sidebar channel switcher
  document.getElementById('yx-sidebar-profile')?.addEventListener('click', async (e) => {
    const addBtn = e.target.closest('[data-switcher-add]');
    if (addBtn) {
      AppState.switcherOpen = false;
      updateSidebarProfile();
      const res = await startGoogleOAuth();
      if (res.configured && res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        showToast(res.message || 'Configure YOULYX_GOOGLE_CLIENT_ID in .env');
      }
      return;
    }

    const selectBtn = e.target.closest('[data-switcher-select]');
    if (selectBtn) {
      const chId = selectBtn.getAttribute('data-switcher-select');
      await handleSwitchChannel(chId);
      return;
    }

    const trigger = e.target.closest('#yx-switcher-trigger');
    if (trigger) {
      AppState.switcherOpen = !AppState.switcherOpen;
      updateSidebarProfile();
    }
  });

  // Close switcher dropdown on outside click
  document.addEventListener('click', (e) => {
    if (AppState.switcherOpen && !e.target.closest('#yx-sidebar-profile')) {
      AppState.switcherOpen = false;
      updateSidebarProfile();
    }
  });

  // Sidebar navigation
  document.getElementById('yx-nav')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-route]');
    if (!btn) return;
    navigateTo(btn.getAttribute('data-route'));
  });

  // Mobile sidebar drawer
  document.getElementById('yx-mobile-menu')?.addEventListener('click', () => {
    document.getElementById('yx-sidebar')?.classList.toggle('is-open');
  });

  // Theme toggle
  document.getElementById('yx-theme-toggle')?.addEventListener('click', () => {
    applyTheme(AppState.theme === 'dark' ? 'light' : 'dark', { animateIcon: true });
  });

  // Command palette trigger
  document.getElementById('yx-cmd-trigger')?.addEventListener('click', openCmdPalette);

  document.getElementById('yx-cmd-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'yx-cmd-backdrop') closeCmdPalette();
  });

  const cmdInput = document.getElementById('yx-cmd-input');
  cmdInput?.addEventListener('input', (e) => {
    AppState.cmdQuery = e.target.value;
    AppState.cmdIndex = 0;
    AppState.cmdAiState = null;
    renderCmdResults();
  });

  cmdInput?.addEventListener('keydown', (e) => {
    const items = getFilteredCmdItems();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      AppState.cmdIndex = (AppState.cmdIndex + 1) % Math.max(items.length, 1);
      renderCmdResults();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      AppState.cmdIndex = (AppState.cmdIndex - 1 + Math.max(items.length, 1)) % Math.max(items.length, 1);
      renderCmdResults();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeCmdItem(items[AppState.cmdIndex]);
    } else if (e.key === 'Escape') {
      closeCmdPalette();
    }
  });

  document.getElementById('yx-cmd-results')?.addEventListener('click', (e) => {
    const settingsBtn = e.target.closest('[data-cmd-go-settings]');
    if (settingsBtn) {
      closeCmdPalette();
      navigateTo('settings');
      return;
    }
    const row = e.target.closest('[data-cmd-idx]');
    if (!row) return;
    const idx = Number(row.getAttribute('data-cmd-idx'));
    executeCmdItem(getFilteredCmdItems()[idx]);
  });

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (AppState.cmdOpen) closeCmdPalette();
      else openCmdPalette();
    } else if (e.key === 'Escape' && AppState.cmdOpen) {
      closeCmdPalette();
    }
  });

  const canvasEl = document.getElementById('yx-canvas');

  canvasEl?.addEventListener('submit', async (e) => {
    if (e.target.id === 'yx-comp-add-form') {
      e.preventDefault();
      const input = document.getElementById('yx-comp-input');
      const rawVal = input ? input.value : '';
      const check = CompetitorIntelligenceAdapter.validateInput(rawVal);
      if (!check.ok) {
        renderCanvas();
        document.getElementById('yx-comp-input')?.focus();
        return;
      }
      renderCanvas();
      const res = await CompetitorIntelligenceAdapter.addCompetitorLive(rawVal);
      renderCanvas();
      if (res.ok && res.entry) {
        showToast(`Added ${res.entry.handle} to niche list`);
      } else {
        document.getElementById('yx-comp-input')?.focus();
      }
      return;
    }

    if (e.target.id === 'yx-keywords-form') {
      e.preventDefault();
      const input = document.getElementById('yx-keywords-input');
      const q = input ? input.value.trim() : '';
      await KeywordVolumeAdapter.searchKeyword(q);
      renderCanvas();
      return;
    }

    if (e.target.id === 'yx-seo-form') {
      e.preventDefault();
      const titleEl = document.getElementById('yx-seo-title');
      const descEl = document.getElementById('yx-seo-desc');
      const kwEl = document.getElementById('yx-seo-keyword');
      const cur = VideoSeoAdapter.getCurrentVideo();
      const prevTitle = cur?.title || '';
      const prevDesc = cur?.description || '';
      VideoSeoAdapter.updateCurrent({
        title: titleEl ? titleEl.value : undefined,
        description: descEl ? descEl.value : undefined,
        targetKeyword: kwEl ? kwEl.value : undefined
      });
      const updated = VideoSeoAdapter.getCurrentVideo();
      const { score } = VideoSeoAdapter.evaluateChecklist(updated);
      if (updated) {
        if (prevTitle !== updated.title) {
          recordChangeHistory({
            videoId: updated.id,
            videoTitle: updated.title,
            field: 'Title',
            before: prevTitle,
            after: updated.title
          });
        }
        if (prevDesc !== (updated.description || '')) {
          recordChangeHistory({
            videoId: updated.id,
            videoTitle: updated.title,
            field: 'Description',
            before: prevDesc,
            after: updated.description || ''
          });
        }
      }
      renderCanvas();
      showToast(`SEO score updated: ${score}/100`);
      return;
    }

    if (e.target.id === 'yx-titles-form') {
      e.preventDefault();
      const topicEl = document.getElementById('yx-titles-topic');
      const kwEl = document.getElementById('yx-titles-kw');
      const topic = topicEl ? topicEl.value.trim() : '';
      const keyword = kwEl ? kwEl.value.trim() : '';
      if (!topic) {
        TitleStudioAdapter.error = 'Enter a video topic first.';
        renderCanvas();
        return;
      }
      TitleStudioAdapter.loading = true;
      renderCanvas();
      await TitleStudioAdapter.generateTitles({
        topic,
        keyword,
        channelContext: buildChannelLlmContext()
      });
      renderCanvas();
      return;
    }

    if (e.target.id === 'yx-discover-outliers-form') {
      e.preventDefault();
      const q = document.getElementById('yx-discover-query')?.value?.trim() || '';
      const maxSubs = Number(document.getElementById('yx-discover-max-subs')?.value ?? 100000);
      if (!q) {
        HiddenDiscoveryState.error = 'Enter a niche topic to discover hidden outliers.';
        renderCanvas();
        return;
      }
      HiddenDiscoveryState.query = q;
      HiddenDiscoveryState.maxSubscribers = maxSubs;
      HiddenDiscoveryState.loading = true;
      HiddenDiscoveryState.error = '';
      renderCanvas();
      const res = await discoverHiddenOutliersLive({ query: q, maxSubscribers: maxSubs });
      HiddenDiscoveryState.loading = false;
      if (res.ok) {
        HiddenDiscoveryState.items = Array.isArray(res.items) ? res.items : [];
        showToast(`Found ${HiddenDiscoveryState.items.length} hidden outliers for "${q}"`);
      } else {
        HiddenDiscoveryState.error = res.error || 'Discovery failed.';
      }
      renderCanvas();
      return;
    }

    if (e.target.id === 'yx-coach-form') {
      e.preventDefault();
      const input = document.getElementById('yx-coach-input');
      const msg = input ? input.value.trim() : '';
      if (!msg) return;
      CoachViewState.sending = true;
      CoachViewState.error = '';
      renderCanvas();
      const res = await sendCoachMessage(msg);
      CoachViewState.sending = false;
      if (res.ok && Array.isArray(res.messages)) {
        CoachViewState.messages = res.messages;
      } else {
        CoachViewState.error = res.error || 'AI Coach request failed.';
      }
      renderCanvas();
      return;
    }

    if (e.target.id === 'yx-thumb-gen-form') {
      e.preventDefault();
      const prompt = document.getElementById('yx-thumb-gen-prompt')?.value?.trim() || '';
      if (!prompt) return;
      ThumbnailLabState.genPrompt = prompt;
      ThumbnailLabState.genLoading = true;
      ThumbnailLabState.genError = '';
      renderCanvas();
      const res = await generateThumbnailImage(prompt);
      ThumbnailLabState.genLoading = false;
      if (res.ok && res.imageDataUrl) {
        ThumbnailLabState.genImageUrl = res.imageDataUrl;
        ThumbnailLabState.uploadedDataUrl = '';
        showToast(`Generated thumbnail via ${res.model || res.provider}`);
      } else {
        ThumbnailLabState.genError = res.error || 'Image generation failed.';
      }
      renderCanvas();
      return;
    }

    if (e.target.id === 'yx-clipper-form') {
      e.preventDefault();
      RemainingState.clipper = {
        ...(RemainingState.clipper || {}),
        inputPath: document.getElementById('yx-clip-input')?.value?.trim() || '',
        outputName: document.getElementById('yx-clip-name')?.value?.trim() || 'youlyx-short',
        startSec: Number(document.getElementById('yx-clip-start')?.value || 0),
        durationSec: Number(document.getElementById('yx-clip-duration')?.value || 30),
        cropMode: document.getElementById('yx-clip-crop')?.value || 'center',
        running: true,
        error: '',
        lastOutput: ''
      };
      renderCanvas();
      const res = await runLocalShortsClip({ ...RemainingState.clipper, dryRun: false });
      RemainingState.clipper.running = false;
      if (res.ok) {
        RemainingState.clipper.lastOutput = res.outputPath || '';
        RemainingState.clipper.commandPreview = res.commandPreview || '';
        showToast('Exported 9:16 Short locally');
      } else {
        RemainingState.clipper.error = res.error || 'Clip export failed.';
      }
      renderCanvas();
      return;
    }

    if (e.target.id === 'yx-settings-llm-form') {
      e.preventDefault();
      const baseUrl = document.getElementById('yx-llm-base-url')?.value?.trim() || '';
      const model = document.getElementById('yx-llm-model')?.value?.trim() || '';
      const visionModel = document.getElementById('yx-llm-vision-model')?.value?.trim() || '';
      const apiKey = document.getElementById('yx-llm-api-key')?.value?.trim() || '';
      const dailyCap = Number(document.getElementById('yx-llm-daily-cap')?.value || 200);
      const res = await saveLlmSettings({
        provider: 'openai-compatible',
        baseUrl,
        model,
        visionModel,
        apiKey,
        dailyCap
      });
      renderCanvas();
      showToast(res.ok ? 'LLM settings saved' : res.error || 'Failed to save LLM settings');
      return;
    }

    if (e.target.id === 'yx-settings-channel-profile-form') {
      e.preventDefault();
      const chId = ProviderState.selectedChannelId;
      if (!chId) return;
      const nicheContext = document.getElementById('yx-channel-niche')?.value?.trim() || '';
      const regionCode = (document.getElementById('yx-channel-region')?.value?.trim() || 'US').toUpperCase();
      const categoryId = document.getElementById('yx-channel-category')?.value || '28';
      const res = await updateChannelFormatProfile(chId, {
        nicheContext,
        regionCode,
        categoryId
      });
      resetAllChannelAdapters();
      renderCanvas();
      showToast(res.ok ? 'Channel profile saved' : 'Could not update channel profile');
      return;
    }

    if (e.target.id === 'yx-ab-create-form') {
      e.preventDefault();
      const videoEl = document.getElementById('yx-ab-video');
      const videoId = String(videoEl?.value || '').trim();
      const videoTitle =
        videoEl?.tagName === 'SELECT'
          ? String(videoEl.options?.[videoEl.selectedIndex]?.getAttribute('data-title') || videoEl.options?.[videoEl.selectedIndex]?.text || '').trim()
          : videoId;
      const testType = document.getElementById('yx-ab-type')?.value || 'title-split';
      const variantALabel = document.getElementById('yx-ab-var-a')?.value?.trim() || '';
      const variantBLabel = document.getElementById('yx-ab-var-b')?.value?.trim() || '';
      const variantCLabel = document.getElementById('yx-ab-var-c')?.value?.trim() || '';
      const notes = document.getElementById('yx-ab-notes')?.value?.trim() || '';

      if (!videoId || !variantALabel || !variantBLabel) {
        RemainingState.abTests.error = 'Select a video and enter Variant A and Variant B labels.';
        renderCanvas();
        return;
      }

      const res = await createAbExperimentLive({
        videoId,
        videoTitle,
        testType,
        variantALabel,
        variantBLabel,
        variantCLabel,
        notes
      });
      if (res.ok) {
        RemainingState.abTests.items = Array.isArray(res.experiments) ? res.experiments : [];
        RemainingState.abTests.error = '';
        showToast('A/B experiment created');
      } else {
        RemainingState.abTests.error = res.error || 'Could not create experiment.';
      }
      renderCanvas();
      return;
    }

    if (e.target.id === 'yx-scripts-form') {
      e.preventDefault();
      if (!ProviderState.providers?.llm?.configured) {
        showToast('LLM provider not configured.');
        return;
      }
      const input = document.getElementById('yx-scripts-topic');
      const topic = input ? input.value.trim() : RemainingState.scripts.topic;
      if (!topic) return;
      RemainingState.scripts.topic = topic;
      RemainingState.scripts.loading = true;
      RemainingState.scripts.error = '';
      renderCanvas();

      const matchVid =
        STEP10_VIDEOS.find((v) => v.title.toLowerCase() === topic.toLowerCase()) || STEP10_VIDEOS[0];
      const maxDurationSec =
        RemainingState.scripts.format === 'Shorts'
          ? 55
          : Number(matchVid?.durationSeconds) || 360;

      const res = await callLlmTask({
        task: 'script',
        prompt: topic,
        context: {
          ...buildChannelLlmContext(),
          format: RemainingState.scripts.format,
          maxDurationSeconds: maxDurationSec
        }
      });
      RemainingState.scripts.loading = false;
      if (res.needsProvider || res.capHit || res.error) {
        RemainingState.scripts.error = res.error || 'Unable to generate script.';
      } else if (res.script && Array.isArray(res.script.beats)) {
        RemainingState.scripts.current = {
          ...res.script,
          beats: ScriptsAdapter.clampBeatsToDuration(res.script.beats, maxDurationSec)
        };
      }
      renderCanvas();
    }
  });

  canvasEl?.addEventListener('change', async (e) => {
    const action = e.target.getAttribute('data-action');
    if (action === 'trending-category-select') {
      const nextCat = e.target.value;
      OutlierAndTrendingAdapter.trendingCategoryId = nextCat;
      renderCanvas();
      await OutlierAndTrendingAdapter.fetchTrending({
        categoryId: nextCat,
        regionCode: OutlierAndTrendingAdapter.trendingRegionCode,
        force: true
      });
      renderCanvas();
      return;
    }
    if (action === 'trending-region-select') {
      const nextRegion = e.target.value;
      OutlierAndTrendingAdapter.trendingRegionCode = nextRegion;
      renderCanvas();
      await OutlierAndTrendingAdapter.fetchTrending({
        categoryId: OutlierAndTrendingAdapter.trendingCategoryId,
        regionCode: nextRegion,
        force: true
      });
      renderCanvas();
      return;
    }
    if (e.target.id === 'yx-thumb-lab-file' && e.target.files?.[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        ThumbnailLabState.uploadedDataUrl = String(reader.result || '');
        renderCanvas();
      };
      reader.readAsDataURL(e.target.files[0]);
      return;
    }
    if (e.target.id === 'yx-studio-csv-file' && e.target.files?.[0]) {
      try {
        const csvText = await e.target.files[0].text();
        const res = await importYouTubeStudioCsv(csvText);
        if (res.ok) {
          AppState.analyticsData = null;
          await ensureAnalyticsLoaded(AnalyticsAdapter.activeRange || '28d');
          showToast(`Imported ${res.importedCount} videos from YouTube Studio CSV`);
        } else {
          showToast(res.error || 'Could not parse YouTube Studio CSV');
        }
      } catch {
        showToast('Failed to read CSV file');
      }
      return;
    }
    if (e.target.id === 'yx-niche-pack-file' && e.target.files?.[0]) {
      try {
        const text = await e.target.files[0].text();
        const parsed = JSON.parse(text);
        const res = await importNichePack(parsed);
        renderCanvas();
        showToast(
          res.ok
            ? `Imported pack: ${res.keywordsImported} keywords, ${res.competitorsAdded} competitors`
            : res.error || 'Import failed'
        );
      } catch {
        showToast('Invalid Niche Pack JSON file');
      }
      return;
    }
    if (action === 'chapters-select-video') {
      RemainingState.chapters.videoId = e.target.value;
      renderCanvas();
      return;
    }
    if (action === 'tr-select-video') {
      RemainingState.transcripts.videoId = e.target.value;
      renderCanvas();
      return;
    }
    if (action === 'thumb-select-video') {
      ThumbnailStudioAdapter.selectedVideoId = e.target.value;
      renderCanvas();
    }
  });

  canvasEl?.addEventListener('input', (e) => {
    if (e.target.id === 'yx-comp-input') {
      if (CompetitorIntelligenceAdapter.validationError) {
        CompetitorIntelligenceAdapter.validationError = '';
        e.target.classList.remove('is-invalid');
        e.target.setAttribute('aria-invalid', 'false');
        const errEl = document.getElementById('yx-comp-error');
        if (errEl) errEl.hidden = true;
      }
      return;
    }
    if (e.target.hasAttribute('data-chapter-time')) {
      const idx = Number(e.target.getAttribute('data-chapter-time'));
      const rows = RemainingState.chapters.byVideo[RemainingState.chapters.videoId] || [];
      if (rows[idx]) rows[idx].time = e.target.value;
      return;
    }
    if (e.target.hasAttribute('data-chapter-title')) {
      const idx = Number(e.target.getAttribute('data-chapter-title'));
      const rows = RemainingState.chapters.byVideo[RemainingState.chapters.videoId] || [];
      if (rows[idx]) rows[idx].title = e.target.value;
      return;
    }
    if (e.target.id === 'yx-thumb-lab-title') {
      ThumbnailLabState.draftTitle = e.target.value;
      return;
    }
    if (e.target.id === 'yx-tr-search') {
      RemainingState.transcripts.query = e.target.value;
      renderCanvas();
    }
  });

  canvasEl?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const payload = btn.getAttribute('data-payload');

    if (action === 'go-route' && payload) {
      navigateTo(payload);
      return;
    }

    if (action === 'go-settings') {
      navigateTo('settings');
      return;
    }

    if (action === 'channel-select' && payload) {
      await handleSwitchChannel(payload);
      return;
    }

    if (action === 'channel-set-profile' && payload) {
      const chId = btn.getAttribute('data-channel-id') || ProviderState.selectedChannelId;
      await updateChannelFormatProfile(chId, { formatProfile: payload });
      resetAllChannelAdapters();
      await fetchTodayDashboard({ force: true });
      renderCanvas();
      showToast(`Format profile set to ${payload}`);
      return;
    }

    if (action === 'prompt-disconnect-channel' && payload) {
      const target = (ProviderState.channels || []).find((c) => c.channelId === payload);
      if (target) {
        AppState.confirmDisconnectChannel = target;
        renderCanvas();
      }
      return;
    }

    if (action === 'cancel-disconnect-channel') {
      AppState.confirmDisconnectChannel = null;
      renderCanvas();
      return;
    }

    if (action === 'confirm-disconnect-channel' && payload) {
      AppState.confirmDisconnectChannel = null;
      const res = await disconnectGoogleOAuth(payload);
      resetAllChannelAdapters();
      AppState.analyticsData = null;
      await fetchTodayDashboard({ force: true });
      renderCanvas();
      showToast(res.message || 'Channel disconnected');
      return;
    }

    if (action === 'analytics-range' && payload) {
      await ensureAnalyticsLoaded(payload);
      return;
    }

    if (action === 'analytics-metric' && payload) {
      AnalyticsAdapter.activeMetric = payload;
      renderCanvas();
      return;
    }

    if (action === 'inspect-video-depth' && payload) {
      renderCanvas();
      await AnalyticsAdapter.inspectVideo(payload);
      renderCanvas();
      return;
    }

    if (action === 'inspect-video-seo' && payload) {
      await VideoSeoAdapter.syncLiveVideos();
      VideoSeoAdapter.selectVideo(payload);
      await AnalyticsAdapter.inspectVideo(payload);
      navigateTo('video-seo');
      return;
    }

    if (action === 'seo-select-video-btn' && payload) {
      VideoSeoAdapter.selectVideo(payload);
      renderCanvas();
      await AnalyticsAdapter.inspectVideo(payload);
      renderCanvas();
      return;
    }

    if (action === 'seo-auto-optimize') {
      const v = VideoSeoAdapter.autoOptimizeCurrent();
      const { score } = VideoSeoAdapter.evaluateChecklist(v);
      renderCanvas();
      showToast(`SEO score updated: ${score}/100`);
      return;
    }

    if (action === 'seo-add-tag') {
      const input = document.getElementById('yx-seo-tag-input');
      const cur = VideoSeoAdapter.getCurrentVideo();
      const prevTags = (cur?.tags || []).join(', ');
      if (input && VideoSeoAdapter.addTag(input.value)) {
        const nextTags = (VideoSeoAdapter.getCurrentVideo()?.tags || []).join(', ');
        if (cur) {
          recordChangeHistory({
            videoId: cur.id,
            videoTitle: cur.title,
            field: 'Tags',
            before: prevTags,
            after: nextTags
          });
        }
        renderCanvas();
      }
      return;
    }

    if (action === 'seo-remove-tag' && payload) {
      const cur = VideoSeoAdapter.getCurrentVideo();
      const prevTags = (cur?.tags || []).join(', ');
      VideoSeoAdapter.removeTag(payload);
      const nextTags = (VideoSeoAdapter.getCurrentVideo()?.tags || []).join(', ');
      if (cur) {
        recordChangeHistory({
          videoId: cur.id,
          videoTitle: cur.title,
          field: 'Tags',
          before: prevTags,
          after: nextTags
        });
      }
      renderCanvas();
      return;
    }

    if (action === 'comp-rss-sync') {
      showToast('Polling competitor RSS feeds (0 API quota units)...');
      const res = await syncCompetitorsRss();
      if (res.ok) {
        await OutlierAndTrendingAdapter.fetchOutliers({ force: true });
        renderCanvas();
        showToast(
          `RSS Sync: ${res.channelsPolled} channels, ${res.videosSynced} videos, ${res.changesDetected} packaging changes (0 quota)`
        );
      } else {
        showToast(res.error || 'RSS sync failed');
      }
      return;
    }

    if (action === 'discover-track-channel' && payload) {
      const res = await CompetitorIntelligenceAdapter.addCompetitorLive(payload);
      if (res.ok) {
        showToast(`Now tracking ${res.entry?.handle || payload} in Competitors`);
      } else {
        showToast(res.error || 'Could not track channel');
      }
      return;
    }

    if (action === 'comp-remove' && payload) {
      await CompetitorIntelligenceAdapter.removeCompetitor(payload);
      renderCanvas();
      showToast('Removed from niche list');
      return;
    }

    if (action === 'sim-add-niche' && payload) {
      const res = await CompetitorIntelligenceAdapter.addCompetitorLive(payload);
      if (res.ok) {
        SimilarChannelsAdapter.channels = SimilarChannelsAdapter.channels.filter(
          (c) => c.handle !== payload && c.id !== payload
        );
        renderCanvas();
        showToast(`Added ${payload} to niche list`);
      } else {
        showToast(res.error || 'Could not add channel');
      }
      return;
    }

    if (action === 'outliers-refresh') {
      renderCanvas();
      await OutlierAndTrendingAdapter.fetchOutliers({ force: true });
      renderCanvas();
      showToast('Outliers updated');
      return;
    }

    if (action === 'outlier-to-ideas' || action === 'trending-to-ideas') {
      navigateTo('ideas');
      return;
    }

    if (action === 'trending-category' && payload) {
      OutlierAndTrendingAdapter.trendingCategoryId = payload;
      renderCanvas();
      await OutlierAndTrendingAdapter.fetchTrending({
        categoryId: payload,
        regionCode: OutlierAndTrendingAdapter.trendingRegionCode,
        force: true
      });
      renderCanvas();
      return;
    }

    if (action === 'trending-region' && payload) {
      OutlierAndTrendingAdapter.trendingRegionCode = payload;
      renderCanvas();
      await OutlierAndTrendingAdapter.fetchTrending({
        categoryId: OutlierAndTrendingAdapter.trendingCategoryId,
        regionCode: payload,
        force: true
      });
      renderCanvas();
      return;
    }

    if (action === 'kw-expand-zero-quota') {
      const input = document.getElementById('yx-keywords-input');
      const q = (input ? input.value.trim() : KeywordVolumeAdapter.currentQuery).trim();
      if (!q) {
        KeywordVolumeAdapter.error = 'Enter a seed keyword first.';
        renderCanvas();
        return;
      }
      KeywordVolumeAdapter.currentQuery = q;
      KeywordVolumeAdapter.error = '';
      KeywordIntelState.expanding = true;
      KeywordIntelState.intentFilter = 'All';
      renderCanvas();
      const res = await expandKeywordsZeroQuotaLive(q, payload === 'deep' ? 'deep' : 'modifiers');
      KeywordIntelState.expanding = false;
      if (res.ok) {
        KeywordIntelState.expansion = res;
        showToast(`Expanded ${res.totalFound} long-tail keywords (0 API quota used)`);
      } else {
        KeywordVolumeAdapter.error = res.error || 'Expansion failed.';
      }
      renderCanvas();
      return;
    }

    if (action === 'kw-intent-filter' && payload) {
      KeywordIntelState.intentFilter = payload;
      renderCanvas();
      return;
    }

    if (action === 'kw-check-rank') {
      const input = document.getElementById('yx-keywords-input');
      const q = (input ? input.value.trim() : KeywordVolumeAdapter.currentQuery).trim();
      if (!q) {
        KeywordIntelState.rankError = 'Enter a keyword above to check your channel rank.';
        renderCanvas();
        return;
      }
      KeywordIntelState.checkingRank = true;
      KeywordIntelState.rankError = '';
      renderCanvas();
      const res = await checkKeywordRankLive(q);
      KeywordIntelState.checkingRank = false;
      if (res.ok) {
        KeywordIntelState.ranks = Array.isArray(res.ranks) ? res.ranks : KeywordIntelState.ranks;
        showToast(
          res.result?.rank
            ? `Your channel ranks #${res.result.rank} for "${q}"`
            : `Not in Top 25 yet for "${q}"`
        );
      } else {
        KeywordIntelState.rankError = res.error || 'Rank check failed.';
      }
      renderCanvas();
      return;
    }

    if (action === 'keyword-to-title' && payload) {
      TitleStudioAdapter.topic = payload;
      TitleStudioAdapter.targetKeyword = payload;
      navigateTo('titles');
      return;
    }

    if (action === 'thumb-run-critique') {
      const ownVideos = Array.isArray(ProviderState.today?.videos) ? ProviderState.today.videos : [];
      const selected =
        ownVideos.find((v) => v.id === (payload || ThumbnailStudioAdapter.selectedVideoId)) ||
        ownVideos[0];
      if (!selected) return;
      renderCanvas();
      await ThumbnailStudioAdapter.critiqueThumbnail({
        videoId: selected.id,
        videoTitle: selected.title,
        thumbnailUrl: `https://i.ytimg.com/vi/${selected.id}/hqdefault.jpg`
      });
      renderCanvas();
      return;
    }

    if (action === 'comments-mine-questions') {
      renderCanvas();
      await CommentsInboxAdapter.mineQuestions();
      renderCanvas();
      return;
    }

    if (action === 'comment-save-draft' && payload) {
      const textarea = document.querySelector(`[data-comment-draft-id="${payload}"]`);
      const text = textarea ? textarea.value : '';
      await CommentsInboxAdapter.saveDraftReply(payload, text);
      showToast('Draft reply saved locally (never sent)');
      return;
    }

    if (action === 'title-copy' && payload) {
      navigator.clipboard?.writeText(payload).catch(() => {});
      showToast('Copied');
      return;
    }

    if (action === 'scripts-format' && payload) {
      RemainingState.scripts.format = payload;
      renderCanvas();
      return;
    }

    if (action === 'scripts-copy') {
      const text = ScriptsAdapter.formatPlainText(RemainingState.scripts.current);
      navigator.clipboard?.writeText(text).catch(() => {});
      showToast('Copied');
      return;
    }

    if (action === 'scripts-to-studio') {
      const sentTitle = payload || RemainingState.scripts.topic || 'Script Outline';
      addStudioAsset({ title: sentTitle, type: RemainingState.scripts.format === 'Shorts' ? 'Shorts Clip' : 'Voiceover' });
      navigateTo('studio');
      showToast(`Sent "${sentTitle}" to Video & Asset Studio`);
      return;
    }

    if (action === 'studio-filter' && payload) {
      RemainingState.studio.filter = payload;
      renderCanvas();
      return;
    }

    if (action === 'ab-filter' && payload) {
      RemainingState.abTests.filter = payload;
      renderCanvas();
      return;
    }

    if (action === 'ab-save-metrics' && payload) {
      const id = Number(payload);
      const readMetric = (field) => {
        const el = document.querySelector(`[data-ab-input="${id}:${field}"]`);
        return el ? Number(el.value || 0) : undefined;
      };
      const res = await updateAbExperimentLive({
        id,
        aCtr: readMetric('aCtr'),
        bCtr: readMetric('bCtr'),
        cCtr: readMetric('cCtr'),
        aVph: readMetric('aVph'),
        bVph: readMetric('bVph'),
        cVph: readMetric('cVph')
      });
      if (res.ok) {
        RemainingState.abTests.items = Array.isArray(res.experiments) ? res.experiments : [];
        showToast('A/B metrics saved');
      } else {
        showToast(res.error || 'Could not update metrics');
      }
      renderCanvas();
      return;
    }

    if (action === 'ab-swap-variant' && payload) {
      const [idStr, nextVariant] = payload.split(':');
      const id = Number(idStr);
      const res = await updateAbExperimentLive({
        id,
        activeVariant: nextVariant,
        pushLiveTitle: Boolean(RemainingState.abTests.writeModeEnabled)
      });
      if (res.ok) {
        RemainingState.abTests.items = Array.isArray(res.experiments) ? res.experiments : [];
        showToast(
          res.pushedTitle
            ? `Swapped active to Variant ${nextVariant} & pushed title live`
            : `Swapped active to Variant ${nextVariant}`
        );
      } else {
        showToast(res.error || 'Could not swap active variant');
      }
      renderCanvas();
      return;
    }

    if (action === 'ab-declare-winner' && payload) {
      const [idStr, winnerKey] = payload.split(':');
      const id = Number(idStr);
      const res = await updateAbExperimentLive({
        id,
        winner: winnerKey,
        activeVariant: winnerKey,
        status: 'completed',
        pushLiveTitle: Boolean(RemainingState.abTests.writeModeEnabled)
      });
      if (res.ok) {
        RemainingState.abTests.items = Array.isArray(res.experiments) ? res.experiments : [];
        showToast(
          res.pushedTitle
            ? `Variant ${winnerKey} declared winner & applied live`
            : `Variant ${winnerKey} declared winner`
        );
      } else {
        showToast(res.error || 'Could not complete experiment');
      }
      renderCanvas();
      return;
    }

    if (action === 'ab-delete' && payload) {
      const res = await deleteAbExperimentLive(Number(payload));
      if (res.ok) {
        RemainingState.abTests.items = Array.isArray(res.experiments) ? res.experiments : [];
        showToast('Experiment deleted');
      }
      renderCanvas();
      return;
    }

    if (action === 'chapters-add-row') {
      const vid = RemainingState.chapters.videoId;
      const rows = RemainingState.chapters.byVideo[vid] || [];
      const nextTime = rows.length === 0 ? '00:00' : '00:30';
      rows.push({ id: `ch-${Date.now()}`, time: nextTime, title: rows.length === 0 ? 'Intro' : 'Next Section' });
      RemainingState.chapters.byVideo[vid] = rows;
      renderCanvas();
      return;
    }

    if (action === 'chapters-copy') {
      const rows = RemainingState.chapters.byVideo[RemainingState.chapters.videoId] || [];
      const block = ChaptersAdapter.formatBlock(rows);
      navigator.clipboard?.writeText(block).catch(() => {});
      showToast('Copied');
      return;
    }

    if (action === 'tr-copy') {
      const lines = RemainingState.transcripts.byVideo[RemainingState.transcripts.videoId] || [];
      const txt = TranscriptsAdapter.formatTranscript(lines);
      navigator.clipboard?.writeText(txt).catch(() => {});
      showToast('Copied');
      return;
    }

    if (action === 'tr-export-srt') {
      const lines = RemainingState.transcripts.byVideo[RemainingState.transcripts.videoId] || [];
      const srt = TranscriptsAdapter.formatSrt(lines);
      try {
        const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${RemainingState.transcripts.videoId || 'transcript'}.srt`;
        a.click();
        URL.revokeObjectURL(url);
      } catch {
        // Fallback silently
      }
      showToast('Downloaded .SRT');
      return;
    }

    if (action === 'bm-filter' && payload) {
      RemainingState.bookmarks.tag = payload;
      renderCanvas();
      return;
    }

    if (action === 'bm-remove' && payload) {
      RemainingState.bookmarks.items = RemainingState.bookmarks.items.filter((i) => i.id !== payload);
      renderCanvas();
      return;
    }

    if (action === 'hi-filter' && payload) {
      RemainingState.history.type = payload;
      renderCanvas();
      return;
    }

    if (action === 'connect-oauth') {
      const res = await startGoogleOAuth();
      if (res.configured && res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        showToast(res.message || 'Configure YOULYX_GOOGLE_CLIENT_ID in .env');
      }
      return;
    }

    if (action === 'clear-cache') {
      await clearServerCache(ProviderState.selectedChannelId);
      resetAllChannelAdapters();
      await fetchTodayDashboard({ force: true });
      updateSidebarProfile();
      renderCanvas();
      showToast('6-hour channel cache cleared');
      return;
    }

    if (action === 'ideas-generate') {
      DailyIdeasAdapter.loading = true;
      renderCanvas();
      await DailyIdeasAdapter.generateIdeas();
      renderCanvas();
      return;
    }

    if (action === 'idea-to-title' && payload) {
      TitleStudioAdapter.topic = payload;
      navigateTo('titles');
      return;
    }

    if (action === 'llm-preset' && payload && LLM_PRESETS[payload]) {
      const preset = LLM_PRESETS[payload];
      const baseEl = document.getElementById('yx-llm-base-url');
      const modelEl = document.getElementById('yx-llm-model');
      const visionEl = document.getElementById('yx-llm-vision-model');
      if (baseEl) baseEl.value = preset.baseUrl;
      if (modelEl) modelEl.value = preset.model;
      if (visionEl) visionEl.value = preset.visionModel;
      showToast(`Loaded ${preset.label} preset — click Save LLM Settings`);
      return;
    }

    if (action === 'ext-token-copy') {
      const tok = ProviderState.settingsConfig?.extension?.token || '';
      if (tok) {
        navigator.clipboard?.writeText(tok).catch(() => {});
        showToast('Extension pairing token copied');
      }
      return;
    }

    if (action === 'ext-token-rotate') {
      const res = await regenerateExtensionToken();
      renderCanvas();
      showToast(res.ok ? 'Extension token rotated — re-pair in Side Panel' : 'Failed to rotate token');
      return;
    }

    if (action === 'mcp-config-copy') {
      const jsonStr = ProviderState.settingsConfig?.mcp?.configJson || '';
      if (jsonStr) {
        navigator.clipboard?.writeText(jsonStr).catch(() => {});
        showToast('MCP config JSON copied — paste into Claude Desktop / Cursor / Gemini CLI');
      }
      return;
    }

    if (action === 'toggle-write-mode' && payload) {
      const enabled = payload === 'on';
      const res = await setWriteMode(enabled);
      renderCanvas();
      showToast(res.ok ? (enabled ? 'Write Mode enabled (rollback snapshots active)' : 'Switched back to Read-Only mode') : 'Failed to toggle Write Mode');
      return;
    }

    if (action === 'niche-pack-export') {
      const res = await exportNichePack();
      if (!res.ok || !res.pack) {
        showToast(res.error || 'Connect a channel first');
        return;
      }
      try {
        const blob = new Blob([JSON.stringify(res.pack, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(res.pack.profile?.nicheContext || 'youlyx').replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 32)}.youlyx-pack.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Exported shareable Niche Pack (.json)');
      } catch {
        navigator.clipboard?.writeText(JSON.stringify(res.pack, null, 2)).catch(() => {});
        showToast('Copied Niche Pack JSON');
      }
      return;
    }

    if (action === 'seo-push-live' && payload) {
      const cur = VideoSeoAdapter.getCurrentVideo();
      if (!cur) return;
      const title = document.getElementById('yx-seo-title')?.value ?? cur.title;
      const description = document.getElementById('yx-seo-desc')?.value ?? cur.description;
      const res = await pushVideoMetadataLive({
        videoId: payload,
        title,
        description,
        tags: cur.tags || [],
        field: 'Metadata'
      });
      if (res.ok) {
        showToast('Pushed live to YouTube (before-state saved in Change History)');
      } else {
        showToast(res.error || 'Enable Write Mode in Settings to push live');
      }
      return;
    }

    if (action === 'history-rollback' && payload) {
      const res = await rollbackVideoMetadata(Number(payload));
      if (res.ok) {
        const hist = await fetchPersistentChangeHistory();
        RemainingState.history.persistentMeta = hist.metadataChanges || [];
        renderCanvas();
        showToast('Rolled back metadata on YouTube');
      } else {
        showToast(res.error || 'Enable Write Mode in Settings to rollback');
      }
      return;
    }

    if (action === 'coach-quick-prompt' && payload) {
      CoachViewState.sending = true;
      CoachViewState.error = '';
      renderCanvas();
      const res = await sendCoachMessage(payload);
      CoachViewState.sending = false;
      if (res.ok && Array.isArray(res.messages)) {
        CoachViewState.messages = res.messages;
      } else {
        CoachViewState.error = res.error || 'AI Coach request failed.';
      }
      renderCanvas();
      return;
    }

    if (action === 'coach-clear') {
      await clearCoachThread();
      CoachViewState.messages = [];
      CoachViewState.error = '';
      renderCanvas();
      showToast('Coach thread cleared');
      return;
    }

    if (action === 'thumb-lab-surface' && payload) {
      ThumbnailLabState.surfaceTheme = payload === 'light' ? 'light' : 'dark';
      renderCanvas();
      return;
    }

    if (action === 'thumb-lab-toggle' && payload) {
      if (payload === 'grayscale') ThumbnailLabState.grayscale = !ThumbnailLabState.grayscale;
      if (payload === 'squintBlur') ThumbnailLabState.squintBlur = !ThumbnailLabState.squintBlur;
      renderCanvas();
      return;
    }

    if (action === 'clip-preview-cmd') {
      RemainingState.clipper = {
        ...(RemainingState.clipper || {}),
        inputPath: document.getElementById('yx-clip-input')?.value?.trim() || 'input.mp4',
        outputName: document.getElementById('yx-clip-name')?.value?.trim() || 'youlyx-short',
        startSec: Number(document.getElementById('yx-clip-start')?.value || 0),
        durationSec: Number(document.getElementById('yx-clip-duration')?.value || 30),
        cropMode: document.getElementById('yx-clip-crop')?.value || 'center',
        error: ''
      };
      const res = await runLocalShortsClip({ ...RemainingState.clipper, dryRun: true });
      if (res.ok) {
        RemainingState.clipper.commandPreview = res.commandPreview || '';
        navigator.clipboard?.writeText(res.commandPreview || '').catch(() => {});
        showToast('FFmpeg command built & copied');
      }
      renderCanvas();
      return;
    }

    if (action === 'snapshots-run') {
      const res = await runSnapshotBatch();
      renderCanvas();
      if (res.ok) {
        showToast(
          `Snapshot complete: ${res.snapshotsRecorded} videos captured, ${res.changesDetected} packaging changes detected`
        );
      } else {
        showToast(res.error || 'Connect a YouTube channel first');
      }
      return;
    }

    if (action === 'test-llm') {
      AppState.testingLlm = true;
      renderCanvas();
      const res = await testLlmProvider();
      AppState.testingLlm = false;
      renderCanvas();
      if (res.ok && res.verified) {
        showToast(`LLMProvider Live (${res.model})`);
      } else {
        showToast(res.error || 'LLM test failed');
      }
      return;
    }
  });
}

async function init() {
  const mobileBtn = document.getElementById('yx-mobile-menu');
  if (mobileBtn) mobileBtn.innerHTML = icon('menu', { size: 18 });
  const cmdIcon = document.getElementById('yx-cmd-icon');
  if (cmdIcon) cmdIcon.innerHTML = icon('search', { size: 15 });
  const cmdModalIcon = document.getElementById('yx-cmd-modal-icon');
  if (cmdModalIcon) cmdModalIcon.innerHTML = icon('search', { size: 17 });

  // Strip any query string from the URL so no auth data or channel selection is in the URL
  if (window.location.search) {
    window.history.replaceState({}, '', window.location.pathname);
  }

  applyTheme(AppState.theme);
  renderSidebar();
  renderBreadcrumb();
  renderCanvas({ forceAnimate: true });
  bindEvents();
  bindShellChromeMotion();

  await Promise.all([fetchProviderStatus(), fetchSettingsConfig()]);
  await Promise.all([
    fetchTodayDashboard(),
    hydrateRemainingFromLive(),
    VideoSeoAdapter.syncLiveVideos()
  ]);

  updateSidebarProfile();
  renderSidebar();
  renderCanvas({ forceAnimate: true });
}

init();
