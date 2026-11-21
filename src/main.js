import {
  getProviderState,
  subscribeProviderState,
  setDemoMode,
  refreshServerStatus,
  clearAllCaches,
  YouTubeProvider,
  LLMProvider,
  ImageProvider,
  KeywordVolumeAdapter,
  OutlierAndTrendingAdapter,
  VideoSeoEngine,
  IdeasAdapter,
  CompetitorsAdapter,
  ThumbnailsAdapter,
  TitlesAdapter,
  AnalyticsAdapter,
  CommentsAdapter,
  LIVE_CAPABLE_ROUTES,
  TodayPageAdapter,
  AnalyticsPageAdapter,
  CommentsPageAdapter,
  VideoSeoPageAdapter
} from './providers/index.js';
import { renderScriptsView, handleScriptsAction, wireScriptsInputs } from './views/scripts.js';
import { renderStudioView, handleStudioAction, wireStudioInputs } from './views/studio.js';
import { renderAbTestsView, handleAbTestsAction, wireAbTestsInputs } from './views/ab-tests.js';
import {
  chaptersState,
  loadChaptersData,
  renderChaptersView,
  handleChaptersAction,
  wireChaptersInputs
} from './views/chapters.js';
import {
  transcriptsState,
  loadTranscriptsData,
  renderTranscriptsView,
  handleTranscriptsAction,
  wireTranscriptsInputs
} from './views/transcripts.js';
import {
  socialOutliersState,
  renderSocialOutliersView,
  handleSocialOutliersAction,
  wireSocialOutliersInputs
} from './views/social-outliers.js';
import { renderSchedulerView, handleSchedulerAction, wireSchedulerInputs } from './views/scheduler.js';
import { renderBookmarksView, handleBookmarksAction, wireBookmarksInputs } from './views/bookmarks.js';
import {
  renderChangeHistoryView,
  handleChangeHistoryAction,
  wireChangeHistoryInputs
} from './views/change-history.js';
import {
  Card,
  ScoreMeter,
  ActionItem,
  VerdictBadge,
  Sparkline,
  DataTable,
  ThumbPreview,
  Skeleton
} from './components/ui.js';
import { sanitizeText, clampWords } from './utils/sanitize.js';
import { icon } from './components/icons.js';

// Grouped Left Sidebar Architecture (Section 2)
export const SIDEBAR_GROUPS = [
  {
    group: 'HOME',
    icon: 'sun',
    items: [{ id: 'today', label: 'Today', icon: 'sun' }]
  },
  {
    group: 'RESEARCH',
    icon: 'compass',
    items: [
      { id: 'keywords', label: 'Keywords', icon: 'search' },
      { id: 'outliers', label: 'Outliers', icon: 'zap' },
      { id: 'trending', label: 'Trending', icon: 'flame' },
      { id: 'competitors', label: 'Competitors', icon: 'users' },
      { id: 'similar-channels', label: 'Similar Channels', icon: 'radio' }
    ]
  },
  {
    group: 'CREATE',
    icon: 'sparkles',
    items: [
      { id: 'ideas', label: 'Ideas', icon: 'lightbulb' },
      { id: 'ai-coach', label: 'AI Coach', icon: 'bot' },
      { id: 'titles', label: 'Titles', icon: 'type' },
      { id: 'thumbnails', label: 'Thumbnails', icon: 'image' },
      { id: 'scripts', label: 'Scripts', icon: 'file-text' },
      { id: 'studio', label: 'Studio', icon: 'clapperboard' }
    ]
  },
  {
    group: 'OPTIMIZE',
    icon: 'sliders-horizontal',
    items: [
      { id: 'video-seo', label: 'Video SEO', icon: 'gauge' },
      { id: 'ab-tests', label: 'A/B Tests', icon: 'flask-conical' },
      { id: 'chapters', label: 'Chapters', icon: 'list-ordered' },
      { id: 'transcripts', label: 'Transcripts', icon: 'scroll-text' }
    ]
  },
  {
    group: 'GROW',
    icon: 'trending-up',
    items: [
      { id: 'analytics', label: 'Channel Analytics', icon: 'bar-chart-3' },
      { id: 'subscribers', label: 'Subscribers', icon: 'user-plus' },
      { id: 'comments', label: 'Comments', icon: 'message-square' },
      { id: 'earnings', label: 'Earnings', icon: 'dollar-sign' }
    ]
  },
  {
    group: 'SOCIAL',
    icon: 'share-2',
    items: [
      { id: 'social-outliers', label: 'TikTok + IG Outliers', icon: 'smartphone' },
      { id: 'scheduler', label: 'Cross-post Scheduler', icon: 'calendar-clock' }
    ]
  },
  {
    group: 'LIBRARY',
    icon: 'library',
    items: [
      { id: 'bookmarks', label: 'Bookmarks', icon: 'bookmark' },
      { id: 'change-history', label: 'Change History', icon: 'history' }
    ]
  },
  {
    group: 'SETTINGS',
    icon: 'settings',
    items: [{ id: 'settings', label: 'Settings & Providers', icon: 'settings' }]
  }
];

let activeRoute = 'today';

const todayState = {
  loading: false,
  data: null,
  completedActions: new Set(),
  alertDismissed: false,
  moreActionsOpen: false,
  whyScoreOpen: false
};

const keywordsState = {
  query: 'mcp server tutorial',
  loading: false,
  data: null,
  videos: [],
  activeTab: 'related',
  compFilter: 'all',
  sortBy: 'score',
  savedTerms: new Set(['mcp server tutorial', 'local ai coding agents']),
  titlesDrawerOpen: false,
  selectedForVideo: null
};

async function loadKeywordsData(nextQuery = keywordsState.query) {
  const clean = String(nextQuery || '').trim() || 'mcp server tutorial';
  if (keywordsState.loading) return;
  keywordsState.query = clean;
  keywordsState.activeTab = 'related';
  keywordsState.compFilter = 'all';
  keywordsState.sortBy = 'score';
  keywordsState.loading = true;
  keywordsState.titlesDrawerOpen = false;
  renderStage();
  try {
    const [kwData, videos] = await Promise.all([
      KeywordVolumeAdapter.lookup(clean),
      YouTubeProvider.searchVideos(clean)
    ]);
    keywordsState.data = kwData;
    keywordsState.videos = videos;
  } catch {
    // Keep existing fallback if request fails
  } finally {
    keywordsState.loading = false;
    renderStage();
  }
}

const savedVideoIds = new Set(['out-1']);

const outliersState = {
  loaded: false,
  loading: false,
  items: [],
  niches: ['All', 'AI Engineering', 'Coding Tools', 'Creator Growth', 'Hardware & Local'],
  formats: ['All', 'Long-form', 'Shorts'],
  niche: 'All',
  format: 'All',
  minMultiplier: 0,
  sortBy: 'multiplier',
  onlySaved: false,
  modeledId: null,
  openBlueprintId: null
};

const trendingState = {
  loaded: false,
  loading: false,
  items: [],
  categories: ['All', 'AI & Tech', 'Coding & Dev', 'Creator Economy'],
  countries: [
    { code: 'US', label: 'United States' },
    { code: 'UK', label: 'United Kingdom' },
    { code: 'CA', label: 'Canada' },
    { code: 'AU', label: 'Australia' },
    { code: 'IN', label: 'India' }
  ],
  category: 'All',
  country: 'US',
  sortBy: 'vph',
  onlySaved: false,
  modeledId: null,
  openBlueprintId: null
};

async function loadOutliersData() {
  if (outliersState.loading) return;
  outliersState.loading = true;
  renderStage();
  try {
    const res = await OutlierAndTrendingAdapter.getOutliers({
      niche: outliersState.niche,
      format: outliersState.format,
      minMultiplier: outliersState.minMultiplier
    });
    outliersState.items = res.items || [];
    if (res.niches) outliersState.niches = res.niches;
    if (res.formats) outliersState.formats = res.formats;
    outliersState.loaded = true;
  } catch {
    outliersState.loaded = true;
  } finally {
    outliersState.loading = false;
    renderStage();
  }
}

async function loadTrendingData() {
  if (trendingState.loading) return;
  trendingState.loading = true;
  renderStage();
  try {
    const res = await OutlierAndTrendingAdapter.getTrending({
      category: trendingState.category,
      country: trendingState.country
    });
    trendingState.items = res.items || [];
    if (res.categories) trendingState.categories = res.categories;
    if (res.countries) trendingState.countries = res.countries;
    trendingState.loaded = true;
  } catch {
    trendingState.loaded = true;
  } finally {
    trendingState.loading = false;
    renderStage();
  }
}

const videoSeoState = {
  loaded: false,
  loading: false,
  videos: [],
  mode: 'video',
  selectedVideoId: 'vid-mcp-guide',
  draftsById: {},
  baselinesById: {},
  openGroups: new Set(['title']),
  showAllSuggestedTags: false,
  lastPushedAt: {},
  pushing: false
};

async function loadVideoSeoData() {
  if (videoSeoState.loading) return;
  videoSeoState.loading = true;
  renderStage();
  try {
    const res = await VideoSeoPageAdapter.load();
    const videos = res?.data?.videos || [];
    videoSeoState.videos = videos;
    if (videos.length && !videos.some((v) => v.id === videoSeoState.selectedVideoId)) {
      videoSeoState.selectedVideoId = videos[0].id;
    }
    for (const v of videos) {
      if (!videoSeoState.draftsById[v.id]) {
        videoSeoState.draftsById[v.id] = structuredClone(v);
      }
      if (!videoSeoState.baselinesById[v.id]) {
        videoSeoState.baselinesById[v.id] = structuredClone(v);
      }
    }
    if (!videoSeoState.draftsById.__draft__) {
      const seedKw = keywordsState.selectedForVideo || 'mcp server tutorial';
      const blank = VideoSeoEngine.createBlankDraft(
        seedKw,
        keywordsState.selectedForVideo ? `Build ${seedKw} in 10 Minutes` : ''
      );
      videoSeoState.draftsById.__draft__ = blank;
      videoSeoState.baselinesById.__draft__ = structuredClone(blank);
    }
    videoSeoState.loaded = true;
  } catch {
    videoSeoState.loaded = true;
  } finally {
    videoSeoState.loading = false;
    renderStage();
  }
}

function getActiveSeoKey() {
  return videoSeoState.mode === 'draft' ? '__draft__' : videoSeoState.selectedVideoId;
}

function getActiveSeoDraft() {
  return videoSeoState.draftsById[getActiveSeoKey()] || null;
}

function isSeoDraftDirty(key) {
  const cur = videoSeoState.draftsById[key];
  const base = videoSeoState.baselinesById[key];
  if (!cur || !base) return false;
  return JSON.stringify(cur) !== JSON.stringify(base);
}

const ideasState = {
  loaded: false,
  loading: false,
  generating: false,
  items: [],
  format: 'All',
  onlySaved: false,
  savedIds: new Set(['idea-1']),
  dismissedIds: new Set(),
  openHookId: null,
  batchCount: 0
};

async function loadIdeasData() {
  if (ideasState.loading || ideasState.loaded) return;
  ideasState.loading = true;
  renderStage();
  try {
    ideasState.items = await IdeasAdapter.getDailyIdeas();
    ideasState.loaded = true;
  } catch {
    ideasState.loaded = true;
  } finally {
    ideasState.loading = false;
    renderStage();
  }
}

const coachState = {
  loaded: false,
  loading: false,
  thinking: false,
  mode: 'fast',
  contextOpen: false,
  channelContext: null,
  messages: []
};

function buildChannelContext(todayData, myVideos) {
  const kpis = todayData?.kpis || [];
  const kpiMap = Object.fromEntries(kpis.map((k) => [k.id, k.metric]));
  return {
    handle: '@creatorlab',
    score: todayData?.channelScore?.score ?? 86,
    vph: todayData?.vph?.current ?? 418,
    views7d: kpiMap['kpi-views'] || '174.2K',
    subsDelta7d: kpiMap['kpi-subs'] || '+1,140',
    ctr: kpiMap['kpi-ctr'] || '6.4%',
    avd: kpiMap['kpi-avd'] || '07:42',
    videos: (myVideos || []).map((v) => ({
      id: v.id,
      title: v.title,
      views: v.views,
      status: v.status
    }))
  };
}

function createCoachWelcomeMessage(ctx) {
  return {
    id: 'coach-msg-welcome',
    role: 'assistant',
    llmMode: 'fast',
    headline: `${ctx.handle} Score ${ctx.score}/100 · ${ctx.vph} VPH live`,
    bullets: [
      `7-day momentum: ${ctx.views7d} views, ${ctx.subsDelta7d} subs, ${ctx.ctr} CTR.`,
      'Top winner: "Local AI Coding Agents" (218K · 7.2% CTR).',
      'Pick a quick action or ask any growth question below.'
    ],
    nextRoute: 'video-seo',
    nextLabel: 'Fix "MCP Server Guide" (3.4% CTR) →'
  };
}

async function loadCoachData() {
  if (coachState.loading || coachState.loaded) return;
  coachState.loading = true;
  renderStage();
  try {
    const [todayData, myVideos] = await Promise.all([
      YouTubeProvider.getTodayDashboard().catch(() => null),
      YouTubeProvider.getMyVideos().catch(() => [])
    ]);
    const ctx = buildChannelContext(todayData, myVideos);
    coachState.channelContext = ctx;
    if (coachState.messages.length === 0) {
      coachState.messages = [createCoachWelcomeMessage(ctx)];
    }
    coachState.loaded = true;
  } catch {
    coachState.loaded = true;
  } finally {
    coachState.loading = false;
    renderStage();
  }
}

async function sendCoachMessage(rawPrompt) {
  const clean = String(rawPrompt || '').trim();
  if (!clean || coachState.thinking) return;
  if (!coachState.loaded && !coachState.loading) {
    await loadCoachData();
  }
  coachState.messages.push({
    id: `coach-u-${Date.now()}`,
    role: 'user',
    text: clean
  });
  coachState.thinking = true;
  renderStage();

  try {
    const reply = await LLMProvider.generate('coach', clean, {
      mode: coachState.mode,
      context: coachState.channelContext
    });
    const bullets = Array.isArray(reply?.bullets) && reply.bullets.length
      ? reply.bullets
      : [reply?.text || 'Lead with a 3-word visual hook and low-competition dev keyword.'];
    coachState.messages.push({
      id: `coach-a-${Date.now()}`,
      role: 'assistant',
      llmMode: reply?.llmMode || coachState.mode,
      headline: reply?.headline || (coachState.mode === 'deep' ? 'Deep analysis' : 'Quick answer'),
      bullets,
      nextRoute: reply?.nextRoute || '',
      nextLabel: reply?.nextLabel || ''
    });
  } catch {
    coachState.messages.push({
      id: `coach-a-${Date.now()}`,
      role: 'assistant',
      llmMode: coachState.mode,
      headline: 'Quick recommendation',
      bullets: ['Focus on 10-minute MCP builds and local AI agent benchmarks.'],
      nextRoute: 'ideas',
      nextLabel: 'Open Daily Ideas →'
    });
  } finally {
    coachState.thinking = false;
    renderStage();
    const thread = document.getElementById('yx-coach-thread');
    if (thread) thread.scrollTop = thread.scrollHeight;
  }
}

const competitorsState = {
  loaded: false,
  loading: false,
  items: [],
  sortBy: 'views30dNum',
  inspectedId: null
};

async function loadCompetitorsData() {
  if (competitorsState.loading || competitorsState.loaded) return;
  competitorsState.loading = true;
  renderStage();
  try {
    competitorsState.items = await CompetitorsAdapter.getInitialCompetitors();
    competitorsState.loaded = true;
  } catch {
    competitorsState.loaded = true;
  } finally {
    competitorsState.loading = false;
    renderStage();
  }
}

const similarState = {
  loaded: false,
  loading: false,
  items: [],
  query: '',
  tier: 'All',
  niche: 'All',
  sortBy: 'matchScore'
};

async function loadSimilarData() {
  if (similarState.loading || similarState.loaded) return;
  similarState.loading = true;
  renderStage();
  try {
    const [simItems, compItems] = await Promise.all([
      CompetitorsAdapter.getSimilarChannels(),
      competitorsState.loaded
        ? Promise.resolve(competitorsState.items)
        : CompetitorsAdapter.getInitialCompetitors()
    ]);
    similarState.items = simItems;
    if (!competitorsState.loaded) {
      competitorsState.items = compItems;
      competitorsState.loaded = true;
    }
    similarState.loaded = true;
  } catch {
    similarState.loaded = true;
  } finally {
    similarState.loading = false;
    renderStage();
  }
}

const titlesState = {
  loaded: false,
  loading: false,
  busy: false,
  topic: 'MCP Server Tutorial',
  keyword: 'mcp server tutorial',
  seed: 0,
  modeLabel: 'Demo Mode',
  items: [],
  angleFilter: 'All',
  sortBy: 'score',
  activeTab: 'list',
  graderTitle: 'Build an MCP Server in 10 Minutes (Zero Boilerplate)',
  abVariants: []
};

function truncateTitlePreview(title, maxChars) {
  const clean = String(title || '').trim();
  if (!clean) return 'Your YouTube title preview appears here...';
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

async function loadTitlesData() {
  if (titlesState.loading || titlesState.loaded) return;
  await runGenerateTitles(titlesState.topic, titlesState.keyword, { initial: true });
}

async function runGenerateTitles(topicInput, keywordInput, { regenerate = false, initial = false } = {}) {
  const topic = String(topicInput ?? titlesState.topic).trim() || 'MCP Server Tutorial';
  const keyword = String(keywordInput ?? titlesState.keyword).trim();
  if (titlesState.busy || (initial && titlesState.loading)) return;

  titlesState.topic = topic;
  titlesState.keyword = keyword;
  if (regenerate) {
    titlesState.seed += 1;
  } else if (!initial) {
    titlesState.seed = 0;
  }
  if (initial) titlesState.loading = true;
  titlesState.busy = true;
  renderStage();

  try {
    const res = await LLMProvider.generateTitles({
      topic,
      keyword,
      seed: titlesState.seed
    });
    const rawTitles = Array.isArray(res?.titles) ? res.titles : [];
    const enriched = TitlesAdapter.enrichTitles(rawTitles, keyword);
    titlesState.items = enriched;
    titlesState.modeLabel = res?.mode || 'Demo Mode';
    if (enriched.length > 0) {
      if (!titlesState.graderTitle || !initial || regenerate) {
        titlesState.graderTitle = enriched[0].title;
      }
      if (!titlesState.abVariants.length || !initial) {
        const second = enriched.find((t, i) => i > 0 && t.angle !== enriched[0].angle) || enriched[1] || enriched[0];
        titlesState.abVariants = [
          { id: 'ab-a', slot: 'A', title: enriched[0].title },
          { id: 'ab-b', slot: 'B', title: second.title }
        ];
      }
    }
    titlesState.loaded = true;
    if (!initial) {
      showToast(`Generated ${enriched.length} scored titles (${titlesState.modeLabel}).`);
    }
  } catch {
    const fallback = TitlesAdapter.generateFallbackTitles(topic, keyword, titlesState.seed);
    titlesState.items = TitlesAdapter.enrichTitles(fallback.titles, keyword);
    titlesState.loaded = true;
    if (titlesState.items.length > 0 && !titlesState.abVariants.length) {
      titlesState.abVariants = [
        { id: 'ab-a', slot: 'A', title: titlesState.items[0].title },
        { id: 'ab-b', slot: 'B', title: (titlesState.items[1] || titlesState.items[0]).title }
      ];
    }
  } finally {
    titlesState.loading = false;
    titlesState.busy = false;
    renderStage();
  }
}

function syncTitleGraderLiveUI(container) {
  const g = TitlesAdapter.scoreTitle(titlesState.graderTitle, titlesState.keyword);

  const charsEl = container.querySelector('#yx-title-grader-chars');
  if (charsEl) {
    const lenCls =
      g.charCount >= 38 && g.charCount <= 60
        ? 'yx-badge-good'
        : g.charCount > 0 && g.charCount <= 72
          ? 'yx-badge-fix'
          : 'yx-badge-problem';
    charsEl.className = `yx-badge ${lenCls}`;
    charsEl.textContent = `${g.charCount} / 60 chars · ${g.lengthStatus}`;
  }

  const tipEl = container.querySelector('#yx-title-grader-tip');
  if (tipEl) tipEl.textContent = g.tip;

  const deskEl = container.querySelector('#yx-title-preview-desktop');
  if (deskEl) deskEl.textContent = truncateTitlePreview(g.title, 70);

  const mobEl = container.querySelector('#yx-title-preview-mobile');
  if (mobEl) mobEl.textContent = truncateTitlePreview(g.title, 56);

  const meterWrap = container.querySelector('#yx-title-grader-meter');
  if (meterWrap) {
    meterWrap.innerHTML = ScoreMeter({
      score: g.score,
      label: 'Title Score',
      delta: `${g.verdict.text} · Est. ${g.estCtr}% CTR`
    });
  }

  for (const key of ['length', 'power', 'keyword', 'curiosity']) {
    const val = g.breakdown[key] || 0;
    const valEl = container.querySelector(`#yx-title-sub-val-${key}`);
    if (valEl) valEl.textContent = `${val}/100`;
    const barEl = container.querySelector(`#yx-title-sub-bar-${key}`);
    if (barEl) {
      barEl.style.width = `${val}%`;
      barEl.className = `yx-thumb-bar-fill ${thumbBarClass(val)}`;
    }
  }
}

function syncTitleAbLiveUI(container) {
  const comp = TitlesAdapter.buildAbComparison(titlesState.abVariants, titlesState.keyword);
  const leadEl = container.querySelector('#yx-titles-ab-lead');
  if (leadEl && comp.variants.length) {
    leadEl.innerHTML = VerdictBadge({
      status: comp.scoreLead > 0 ? 'good' : 'info',
      text:
        comp.scoreLead > 0
          ? `Variant ${comp.winnerSlot} Leads +${comp.scoreLead} pts · +${comp.ctrLead}% CTR`
          : 'Variants Tied — Test Different Hook'
    });
  }
  const hypEl = container.querySelector('#yx-titles-ab-hypothesis');
  if (hypEl) hypEl.textContent = comp.hypothesis;

  for (const v of comp.variants) {
    const isWinner = v.id === comp.winnerId && comp.scoreLead > 0;
    const card = container.querySelector(`[data-ab-card="${v.id}"]`);
    if (card) card.classList.toggle('is-winner', isWinner);

    const winSlot = container.querySelector(`[data-ab-winner="${v.id}"]`);
    if (winSlot) {
      winSlot.innerHTML = isWinner ? VerdictBadge({ status: 'good', text: 'Predicted Winner' }) : '';
    }

    const previewEl = container.querySelector(`[data-ab-preview="${v.id}"]`);
    if (previewEl) previewEl.textContent = truncateTitlePreview(v.title, 68);

    const scoreEl = container.querySelector(`[data-ab-score="${v.id}"]`);
    if (scoreEl) scoreEl.innerHTML = `${v.score}<span class="yx-thumb-compare-denom">/100</span>`;

    const ctrEl = container.querySelector(`[data-ab-ctr="${v.id}"]`);
    if (ctrEl) ctrEl.textContent = `Est. ${v.estCtr}% CTR`;

    const verdictEl = container.querySelector(`[data-ab-verdict="${v.id}"]`);
    if (verdictEl) verdictEl.innerHTML = VerdictBadge(v.verdict);

    const charsEl = container.querySelector(`[data-ab-chars="${v.id}"]`);
    if (charsEl) {
      charsEl.className = `yx-badge ${v.charCount >= 38 && v.charCount <= 60 ? 'yx-badge-good' : 'yx-badge-fix'}`;
      charsEl.textContent = `${v.charCount}c`;
    }

    for (const dim of ['length', 'power', 'keyword', 'curiosity']) {
      const tile = container.querySelector(`[data-ab-dim="${v.id}:${dim}"]`);
      if (tile) tile.classList.toggle('is-best', comp.dimBest[dim] === v.id);
      const valEl = container.querySelector(`[data-ab-dim-val="${v.id}:${dim}"]`);
      if (valEl) valEl.textContent = String(v.breakdown[dim] || 0);
    }
  }
}

const thumbnailsState = {
  loaded: false,
  loading: false,
  busy: false,
  prompt: 'I Replaced My Coding Workflow With Local AI Agents',
  hookText: 'LOCAL AI AGENTS',
  styleId: 'tech-contrast',
  items: [],
  activeId: null,
  compareIds: [],
  activeTab: 'previews',
  previewTheme: 'dark',
  winnerFilter: 'All',
  winners: [],
  refineText: ''
};

function getActiveThumbnail() {
  return thumbnailsState.items.find((t) => t.id === thumbnailsState.activeId) || thumbnailsState.items[0] || null;
}

function addThumbnailToCompare(id) {
  if (!id) return;
  if (thumbnailsState.compareIds.includes(id)) return;
  if (thumbnailsState.compareIds.length >= 3) {
    showToast('Compare holds up to 3 thumbnails. Remove one first.');
    return;
  }
  thumbnailsState.compareIds.push(id);
}

async function loadThumbnailsData() {
  if (thumbnailsState.loading || thumbnailsState.loaded) return;
  thumbnailsState.loading = true;
  renderStage();
  try {
    const session = ThumbnailsAdapter.getInitialSession(thumbnailsState.prompt);
    thumbnailsState.items = session.items;
    thumbnailsState.activeId = session.activeId;
    thumbnailsState.compareIds = session.compareIds;
    thumbnailsState.winners = ThumbnailsAdapter.findSimilarWinners(thumbnailsState.prompt);
    thumbnailsState.loaded = true;
  } catch {
    thumbnailsState.loaded = true;
  } finally {
    thumbnailsState.loading = false;
    renderStage();
  }
}

async function runGenerateThumbnail(promptInput) {
  const prompt = String(promptInput || thumbnailsState.prompt || '').trim() || 'Local AI Coding Agents';
  if (thumbnailsState.busy) return;
  thumbnailsState.prompt = prompt;
  thumbnailsState.hookText = ThumbnailsAdapter.deriveHookText(prompt);
  thumbnailsState.busy = true;
  renderStage();
  try {
    const nextIter = thumbnailsState.items.length + 1;
    const res = await ImageProvider.generateThumbnail(prompt, {
      title: prompt,
      hookText: thumbnailsState.hookText,
      styleId: thumbnailsState.styleId,
      iteration: nextIter
    });
    const newItem = {
      id: `thumb-v${nextIter}-${Date.now()}`,
      versionLabel: `v${nextIter} · Generated`,
      source: 'generated',
      title: prompt,
      prompt,
      hookText: res.hookText || thumbnailsState.hookText,
      styleId: res.styleId || thumbnailsState.styleId,
      adjustments: res.adjustments || { contrastBoost: 0, faceZoom: 0, textScale: 0, declutter: 0 },
      imageUrl: res.imageUrl,
      scores: res.scores,
      estCtr: res.estCtr,
      fixes: res.fixes
    };
    thumbnailsState.items.unshift(newItem);
    thumbnailsState.activeId = newItem.id;
    thumbnailsState.winners = ThumbnailsAdapter.findSimilarWinners(prompt);
    if (thumbnailsState.compareIds.length < 3) {
      thumbnailsState.compareIds.unshift(newItem.id);
    }
    showToast(`Generated v${nextIter} (${res.scores?.overall ?? 82}/100).`);
  } catch {
    showToast('Thumbnail generation failed. Try again.');
  } finally {
    thumbnailsState.busy = false;
    renderStage();
  }
}

async function runRefineThumbnail({ instruction = '', refineKey = '' } = {}) {
  const active = getActiveThumbnail();
  if (!active || thumbnailsState.busy) return;
  thumbnailsState.busy = true;
  renderStage();
  try {
    const nextIter = thumbnailsState.items.length + 1;
    const res = await ImageProvider.refineThumbnail({
      base: active,
      instruction,
      refineKey,
      iteration: nextIter
    });
    const labelMap = {
      contrastBoost: 'Contrast+',
      faceZoom: 'Zoom+',
      textScale: 'Text+',
      declutter: 'Clean+'
    };
    const inst = String(instruction || '').toLowerCase();
    const matchedKey =
      refineKey ||
      (/contrast|pop|bright|glow/.test(inst)
        ? 'contrastBoost'
        : /face|zoom|closer|crop/.test(inst)
          ? 'faceZoom'
          : /text|bigger|font|title/.test(inst)
            ? 'textScale'
            : /clean|declutter|simple|minimal/.test(inst)
              ? 'declutter'
              : '');
    const scoreByRefineKey = {
      contrastBoost: res.scores?.contrast,
      faceZoom: res.scores?.face,
      textScale: res.scores?.textSize,
      declutter: res.scores?.clutter
    };
    const updatedFixes =
      Array.isArray(active.fixes) && active.fixes.length
        ? active.fixes.map((f) => ({
            ...f,
            score: scoreByRefineKey[f.refineKey] ?? f.score,
            done: Boolean(f.done || (matchedKey && f.refineKey === matchedKey))
          }))
        : res.fixes || [];
    const tag = labelMap[refineKey] || 'Refined';
    const newItem = {
      id: `thumb-v${nextIter}-${Date.now()}`,
      versionLabel: `v${nextIter} · ${tag}`,
      source: active.source,
      title: active.title,
      prompt: active.prompt,
      hookText: res.hookText || active.hookText,
      styleId: res.styleId || active.styleId,
      adjustments: res.adjustments || active.adjustments,
      imageUrl: res.imageUrl,
      scores: res.scores,
      estCtr: res.estCtr,
      fixes: updatedFixes
    };
    thumbnailsState.items.unshift(newItem);
    thumbnailsState.activeId = newItem.id;
    thumbnailsState.refineText = '';
    const idx = thumbnailsState.compareIds.indexOf(active.id);
    if (idx !== -1) {
      thumbnailsState.compareIds[idx] = newItem.id;
    } else if (thumbnailsState.compareIds.length < 3) {
      thumbnailsState.compareIds.push(newItem.id);
    }
    showToast(`Score is now ${res.scores?.overall ?? 84}/100.`);
  } catch {
    showToast('Could not refine thumbnail.');
  } finally {
    thumbnailsState.busy = false;
    renderStage();
  }
}

async function handleThumbnailFileUpload(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please select a PNG, JPG, or WebP image.');
    return;
  }
  thumbnailsState.busy = true;
  renderStage();
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const scoredItem = await ImageProvider.scoreUploadedImage(dataUrl, file.name.replace(/\.[^.]+$/, ''));
    scoredItem.versionLabel = 'Upload · Scored';
    thumbnailsState.items.unshift(scoredItem);
    thumbnailsState.activeId = scoredItem.id;
    addThumbnailToCompare(scoredItem.id);
    showToast(`Scored upload: ${scoredItem.scores.overall}/100 (${scoredItem.estCtr}% Est. CTR).`);
  } catch {
    showToast('Unable to read uploaded image.');
  } finally {
    thumbnailsState.busy = false;
    renderStage();
  }
}

function isChannelTracked(handleOrId) {
  const norm = String(handleOrId || '').trim().toLowerCase();
  return competitorsState.items.some(
    (c) => c.handle.toLowerCase() === norm || c.id.toLowerCase() === norm
  );
}

const analyticsState = {
  loading: false,
  loaded: false,
  range: '28d',
  data: null,
  activeMetric: 'views',
  activeTab: 'videos',
  formatFilter: 'All',
  videoSort: 'views',
  selectedVideoId: null,
  selectedSlot: null
};

const subscribersState = {
  activeTab: 'what',
  sortBy: 'subsGained'
};

const earningsState = {
  formatFilter: 'All',
  sortBy: 'estRevenue',
  presetId: 'ai-tech',
  forecastOpen: false,
  monthlyLongViews: 475000,
  longRpm: 10.2,
  monthlyShortsViews: 165000,
  shortsRpm: 0.09,
  monthlySponsors: 0,
  goalMonthly: 10000
};

async function loadAnalyticsData(nextRange = analyticsState.range) {
  const norm = ['7d', '28d', '90d', '365d'].includes(String(nextRange).toLowerCase())
    ? String(nextRange).toLowerCase()
    : '28d';
  if (analyticsState.loading) return;
  analyticsState.range = norm;
  analyticsState.loading = true;
  renderStage();
  try {
    const res = await AnalyticsPageAdapter.load(norm);
    analyticsState.data = res?.data || AnalyticsAdapter.getFallbackAnalytics(norm);
    analyticsState.loaded = true;
  } catch {
    analyticsState.data = AnalyticsAdapter.getFallbackAnalytics(norm);
    analyticsState.loaded = true;
  } finally {
    analyticsState.loading = false;
    renderStage();
  }
}

const commentsState = {
  loading: false,
  loaded: false,
  data: null,
  filter: 'unanswered',
  videoId: 'all',
  sentiment: 'all',
  topic: 'all',
  query: '',
  selectedId: null,
  voice: 'direct',
  drafts: {},
  regenSeeds: {},
  generatingId: null,
  sendingId: null,
  followupId: null,
  writeScopeError: '',
  insightsOpen: false,
  sheetOpen: false,
  filtersOpen: false
};

async function loadCommentsData(forceRefresh = false) {
  if (commentsState.loading) return;
  commentsState.loading = true;
  renderStage();
  try {
    const res = await CommentsPageAdapter.load(forceRefresh);
    const data = res?.data || CommentsAdapter.getFallbackInbox();
    commentsState.data = data;
    commentsState.loaded = true;
    const list = data?.comments || [];
    if (!commentsState.selectedId || !list.some((c) => c.id === commentsState.selectedId)) {
      const firstUnanswered = list.find((c) => !c.answered) || list[0];
      commentsState.selectedId = firstUnanswered ? firstUnanswered.id : null;
    }
    for (const c of list) {
      if (!(c.id in commentsState.drafts) && c.defaultDrafts?.[commentsState.voice]) {
        commentsState.drafts[c.id] = c.defaultDrafts[commentsState.voice];
      }
    }
  } catch {
    commentsState.data = CommentsAdapter.getFallbackInbox();
    commentsState.loaded = true;
  } finally {
    commentsState.loading = false;
    renderStage();
  }
}

function getCommentDraftText(comment) {
  if (!comment) return '';
  if (typeof commentsState.drafts[comment.id] === 'string') {
    return commentsState.drafts[comment.id];
  }
  return comment.defaultDrafts?.[commentsState.voice] || '';
}

async function generateDraftForComment(comment, { voice = commentsState.voice, seed = 0 } = {}) {
  if (!comment) return;
  commentsState.generatingId = comment.id;
  renderStage();
  try {
    const res = await LLMProvider.generateCommentReply({ comment, voice, seed });
    const nextText = String(res?.reply || res?.text || '').trim();
    if (nextText) {
      commentsState.drafts[comment.id] = nextText;
    }
  } finally {
    commentsState.generatingId = null;
    renderStage();
  }
}

function syncCommentsCharCount(container) {
  const countEl = container.querySelector('#yx-cm-char-count');
  const textarea = container.querySelector('#yx-cm-reply-input');
  if (!countEl || !textarea) return;
  countEl.textContent = `${textarea.value.length} / 500`;
}

async function loadTodayData() {
  if (todayState.data || todayState.loading) return;
  todayState.loading = true;
  renderStage();
  try {
    const res = await TodayPageAdapter.load();
    todayState.data = res?.data || null;
  } catch {
    // Fallback if server is restarting
  } finally {
    todayState.loading = false;
    renderStage();
  }
}

function showToast(msg) {
  let region = document.getElementById('yx-toast-region');
  let toast = document.getElementById('yx-toast');
  if (!region) {
    region = document.createElement('div');
    region.id = 'yx-toast-region';
    region.className = 'yx-toast-region';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    toast = document.createElement('div');
    toast.id = 'yx-toast';
    toast.className = 'yx-toast';
    region.appendChild(toast);
    const mainCol = document.querySelector('.yx-main-col');
    (mainCol || document.body).appendChild(region);
  }
  toast.textContent = clampWords(msg, 12);
  region.hidden = false;
  clearTimeout(region._timer);
  region._timer = setTimeout(() => {
    region.hidden = true;
  }, 2500);
}

function renderSidebar() {
  const nav = document.getElementById('yx-sidebar-nav');
  nav.innerHTML = SIDEBAR_GROUPS.map((section) => {
    const hasActiveChild = section.items.some((item) => item.id === activeRoute);

    // Single-item groups (HOME -> Today, SETTINGS -> Settings & Providers) render as clean top-level links
    if (section.items.length === 1) {
      const item = section.items[0];
      const isCurrent = item.id === activeRoute;
      return `
        <button
          type="button"
          class="yx-nav-btn yx-nav-top-btn"
          data-route="${sanitizeText(item.id)}"
          ${isCurrent ? 'aria-current="page"' : ''}
        >
          <span class="yx-nav-label">
            ${icon(item.icon, { size: 16 })}
            <span>${sanitizeText(item.label)}</span>
          </span>
        </button>
      `;
    }

    // Multi-item groups render as collapsible dropdowns (<details>) — only open when containing the active route
    const groupLabel =
      section.group.charAt(0) + section.group.slice(1).toLowerCase();
    return `
      <details class="yx-nav-dropdown" ${hasActiveChild ? 'open' : ''}>
        <summary class="yx-nav-summary">
          <span class="yx-nav-label">
            ${icon(section.icon, { size: 16 })}
            <span>${sanitizeText(groupLabel)}</span>
          </span>
          ${icon('chevron-right', { size: 15, className: 'yx-nav-caret' })}
        </summary>
        <ul class="yx-nav-list">
          ${section.items
            .map((item) => {
              const isCurrent = item.id === activeRoute;
              return `
                <li>
                  <button
                    type="button"
                    class="yx-nav-btn"
                    data-route="${sanitizeText(item.id)}"
                    ${isCurrent ? 'aria-current="page"' : ''}
                  >
                    <span class="yx-nav-label">
                      ${icon(item.icon, { size: 15 })}
                      <span>${sanitizeText(item.label)}</span>
                    </span>
                  </button>
                </li>
              `;
            })
            .join('')}
        </ul>
      </details>
    `;
  }).join('');

  nav.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.route));
  });
}

function renderSettingsView() {
  const { providers, quota, demoMode } = getProviderState();
  const hitRate =
    quota.cacheHits + quota.cacheMisses > 0
      ? Math.round((quota.cacheHits / (quota.cacheHits + quota.cacheMisses)) * 100)
      : 100;

  // Top Row: 3 Cards max (1. YouTube API, 2. Quota & Cache, 3. AI Providers)
  const ytConnected = Boolean(providers.youtube.connected);
  const channelLabel = providers.youtube.channelTitle || 'Connected Channel';
  const channelSub = providers.youtube.channelHandle
    ? `${providers.youtube.channelHandle} · Read-only live access.`
    : 'Read-only analytics, comments, and videos.';

  const oauthCard = Card({
    eyebrow: 'YouTube API',
    iconName: 'key-round',
    metric: ytConnected ? channelLabel : 'Demo Mode',
    verdict: {
      status: ytConnected ? 'good' : 'fix',
      text: ytConnected ? 'Live' : 'PKCE Ready'
    },
    title: ytConnected ? channelSub : 'Read-only analytics, comments, and videos.',
    primaryAction: {
      label: ytConnected ? 'Disconnect' : 'Connect Google OAuth',
      actionId: ytConnected ? 'disconnect-oauth' : 'connect-oauth'
    },
    secondaryActions: [
      { label: 'Refresh Status', actionId: 'refresh-status' }
    ],
    detailsHtml: `
      <div>Host bound to <code>127.0.0.1:4173</code>. Scopes: read-only analytics &amp; YouTube.</div>
    `
  });

  const quotaCard = Card({
    eyebrow: 'Quota & Cache',
    iconName: 'gauge',
    metric: `${quota.usedUnits} / ${quota.dailyLimit}`,
    verdict: quota.warning80
      ? {
          status: quota.percentUsed >= 95 ? 'problem' : 'fix',
          text: `${quota.percentUsed}% Quota`
        }
      : {
          status: 'good',
          text: `${hitRate}% Cache`
        },
    title: quota.warning80
      ? `Warning: ${quota.usedUnits} of ${quota.dailyLimit} units used.`
      : `${quota.remainingUnits} daily units remaining.`,
    bodyHtml: `
      <div class="yx-progress-track" aria-label="Quota usage">
        <div class="yx-progress-fill" style="width:${Math.max(4, quota.percentUsed)}%"></div>
      </div>
    `,
    primaryAction: {
      label: 'Clear Response Cache',
      actionId: 'clear-cache',
      variant: 'ghost'
    },
    secondaryActions: [{ label: 'Ping Server Quota', actionId: 'refresh-status' }],
    detailsHtml: `
      <div>Cache TTL: <strong>15 min</strong> · Hits: <strong>${quota.cacheHits}</strong> · Misses: <strong>${quota.cacheMisses}</strong></div>
    `
  });

  const aiProvidersCard = Card({
    eyebrow: 'AI Providers',
    iconName: 'cpu',
    metric: `${providers.llm.model}`,
    verdict: {
      status: providers.llm.connected && providers.image.connected ? 'good' : 'fix',
      text: providers.llm.connected ? 'Live Keys' : 'Demo Mode'
    },
    title: `LLM + ${providers.image.model} thumbnails.`,
    primaryAction: {
      label: 'Test LLM & Image Providers',
      actionId: 'test-ai-providers',
      variant: 'ghost'
    },
    secondaryActions: [{ label: 'Check .env Status', actionId: 'refresh-status' }],
    detailsHtml: `
      <div>Keys live in server <code>.env</code> only. Zero client exposure.</div>
    `
  });

  // Second Row: 3 Cards max (Data Adapters, Chrome Extension, Accessibility)
  const adaptersCard = Card({
    eyebrow: 'Data Adapters',
    iconName: 'plug',
    metric: demoMode ? '3 Demo Adapters' : 'Live Adapters',
    verdict: {
      status: 'info',
      text: demoMode ? 'Demo Mode' : 'Custom'
    },
    title: 'Keywords, Outliers, Trending, and TikTok/IG.',
    primaryAction: {
      label: demoMode ? 'Switch to Live Adapter Check' : 'Enable Demo Mode',
      actionId: 'toggle-demo-mode',
      variant: 'ghost'
    },
    detailsHtml: `
      <div>KeywordAdapter: ${sanitizeText(providers.keywords.mode)} · OutlierAdapter: ${sanitizeText(providers.outliers.mode)} · SocialAdapter: ${sanitizeText(providers.social.mode)}</div>
    `
  });

  const extensionCard = Card({
    eyebrow: 'Chrome Extension',
    iconName: 'puzzle',
    metric: 'Youlyx MV3',
    verdict: { status: 'good', text: 'Ready' },
    title: 'Watch-page SEO overlay, tags, and Side Panel.',
    primaryAction: {
      label: 'Copy Extension Folder Path',
      actionId: 'copy-ext-path',
      variant: 'ghost'
    },
    detailsHtml: `
      <div>Load unpacked from <code>chrome-extension/</code> in <code>chrome://extensions</code>.</div>
    `
  });

  const systemCard = Card({
    eyebrow: 'Accessibility',
    iconName: 'shield-check',
    metric: 'High Contrast',
    title: 'Keyboard navigation, focus states, and themes.',
    primaryAction: {
      label: 'Open Command Palette',
      actionId: 'open-cmd-palette',
      variant: 'ghost'
    }
  });

  return `
    <section class="yx-grid-3" aria-label="Core Data, Quota, and AI Providers">
      ${oauthCard}
      ${quotaCard}
      ${aiProvidersCard}
    </section>

    <section class="yx-grid-3" aria-label="Adapters, Extension, and Accessibility">
      ${adaptersCard}
      ${extensionCard}
      ${systemCard}
    </section>
  `;
}

function renderTodayView() {
  if (todayState.loading || !todayState.data) {
    return `
      <div class="yx-today-hero">${Skeleton({ lines: 3 })}</div>
      <div class="yx-kpi-strip-4">
        <div class="yx-kpi-tile">${Skeleton({ lines: 2 })}</div>
        <div class="yx-kpi-tile">${Skeleton({ lines: 2 })}</div>
        <div class="yx-kpi-tile">${Skeleton({ lines: 2 })}</div>
        <div class="yx-kpi-tile">${Skeleton({ lines: 2 })}</div>
      </div>
    `;
  }

  const d = todayState.data;
  const remainingActions = d.rankedActions.filter((a) => !todayState.completedActions.has(a.id));
  const topAction = remainingActions[0] || {
    id: 'all-done',
    title: 'All priority actions complete',
    reason: 'Your channel packaging is fully optimized',
    actionLabel: 'Review SEO'
  };
  const extraActions = remainingActions.slice(1);
  const boostedScore = Math.min(100, d.channelScore.score + todayState.completedActions.size * 3);
  const scoreDelta = `+${4 + todayState.completedActions.size * 3} this week`;

  // Short reason (<= 8 words) for the hero action
  const actionReasons = {
    'act-title': 'CTR is 2.8% below your average',
    'act-comments': 'Early replies lift 24-hour session velocity',
    'act-post': 'Peak subscriber window opens Thursday 2PM'
  };
  const heroReason = actionReasons[topAction.id] || 'Your channel packaging is fully optimized';
  const heroHeading =
    topAction.id === 'act-title'
      ? 'Fix the title on MCP Server Guide'
      : topAction.title;
  const heroBtnLabel =
    topAction.id === 'act-title'
      ? 'Fix Title'
      : topAction.actionLabel || 'Review SEO';

  // 0. Optional single alert banner at the top (only when an attention item like CTR drop exists & isn't dismissed)
  const problemAlert = d.alerts.find((a) => a.status === 'fix' || a.status === 'problem');
  const showAlert = Boolean(problemAlert && !todayState.alertDismissed && !todayState.completedActions.has('act-title'));
  const alertHtml = showAlert
    ? `
      <div class="yx-today-alert" role="status">
        <div class="yx-today-alert-main">
          ${VerdictBadge({ status: 'fix', text: 'CTR Drop -1.8%' })}
          <span class="yx-today-alert-msg">MCP Server Guide CTR slipped to 3.4% in the last 24 hours.</span>
        </div>
        <div class="yx-today-alert-actions">
          <button type="button" class="yx-link-quiet" data-action="nav-route" data-payload="thumbnails">Swap thumbnail</button>
          <button type="button" class="yx-link-quiet" data-action="today-dismiss-alert" aria-label="Dismiss alert">Dismiss</button>
        </div>
      </div>
    `
    : '';

  // 1. Greeting Row
  const greetingHtml = `
    <div class="yx-today-greeting">
      <h2>Good morning, Yogesh</h2>
      <p>Your channel is up 24.8% this week.</p>
    </div>
  `;

  // 2. Hero Card (Full width, the ONLY card with the 1 primary button)
  const circumference = 2 * Math.PI * 42;
  const dashOffset = circumference - (boostedScore / 100) * circumference;

  const moreActionsDrawerHtml =
    todayState.moreActionsOpen && extraActions.length > 0
      ? `
        <div class="yx-hero-drawer">
          ${extraActions
            .map(
              (act) => `
            <div class="yx-hero-drawer-row">
              <span>${sanitizeText(act.title)}</span>
              <button type="button" class="yx-btn-ghost" data-action="today-run-action" data-payload="${sanitizeText(act.id)}">
                ${sanitizeText(act.actionLabel)}
              </button>
            </div>
          `
            )
            .join('')}
        </div>
      `
      : '';

  const whyScoreDrawerHtml = todayState.whyScoreOpen
    ? `
      <div class="yx-hero-drawer">
        <span>Score combines 7-day CTR (6.4%), view velocity (418 VPH, +38% vs baseline), and zero ad-safety risks.</span>
      </div>
    `
    : '';

  const heroHtml = `
    <section class="yx-today-hero" aria-label="Channel Score and Your Next Move">
      <div class="yx-today-hero-main">
        <div class="yx-hero-score-col">
          <div class="yx-hero-ring-wrap">
            <svg class="yx-hero-ring-svg" viewBox="0 0 104 104" aria-hidden="true">
              <circle class="yx-hero-ring-track" cx="52" cy="52" r="42" />
              <circle
                class="yx-hero-ring-fill"
                cx="52"
                cy="52"
                r="42"
                style="stroke-dasharray:${circumference.toFixed(1)};stroke-dashoffset:${dashOffset.toFixed(1)}"
              />
            </svg>
            <div class="yx-hero-ring-center">
              <span class="yx-hero-ring-num" data-countup="${boostedScore}">${boostedScore}</span>
              <span class="yx-hero-ring-sub">Score</span>
            </div>
          </div>
          <div class="yx-hero-score-meta">
            <span class="yx-hero-score-title">Channel Score</span>
            ${VerdictBadge({ status: 'good', text: scoreDelta })}
          </div>
        </div>

        <div class="yx-hero-move-col">
          <div class="yx-hero-move-copy">
            <span class="yx-hero-eyebrow">Your next move</span>
            <h3 class="yx-hero-action-heading">${sanitizeText(heroHeading)}</h3>
            <p class="yx-hero-reason">${sanitizeText(heroReason)}</p>
          </div>
          <button
            type="button"
            class="yx-btn-primary"
            data-action="today-complete-top-action"
          >
            ${sanitizeText(heroBtnLabel)}
          </button>
        </div>
      </div>

      <div class="yx-today-hero-footer">
        <div class="yx-hero-quiet-links">
          ${
            extraActions.length > 0
              ? `<button type="button" class="yx-link-quiet" data-action="today-toggle-more">
                  ${extraActions.length} more action${extraActions.length > 1 ? 's' : ''}
                </button>`
              : `<button type="button" class="yx-link-quiet" data-action="today-reset-actions">Reset actions</button>`
          }
          <button type="button" class="yx-link-quiet" data-action="today-toggle-why">
            Why this score?
          </button>
        </div>
        ${moreActionsDrawerHtml}
        ${whyScoreDrawerHtml}
      </div>
    </section>
  `;

  // 3. KPI Strip: 4 Compact Clickable Tiles in One Row (No buttons, no descriptions, no Details)
  const kpiShortLabels = {
    'kpi-views': { label: 'Views (7d)', delta: '+24.8%', icon: 'eye' },
    'kpi-subs': { label: 'Subscribers', delta: '+18.2%', icon: 'users' },
    'kpi-ctr': { label: 'Impression CTR', delta: '+0.9%', icon: 'mouse-pointer-click' },
    'kpi-avd': { label: 'Avg View Duration', delta: '-14s', icon: 'clock' }
  };

  const kpiStripHtml = `
    <section class="yx-kpi-strip-4" aria-label="7-Day Key Metrics">
      ${d.kpis
        .map((kpi) => {
          const short = kpiShortLabels[kpi.id] || { label: kpi.eyebrow, delta: kpi.verdict.text, icon: 'bar-chart-3' };
          return `
            <button
              type="button"
              class="yx-kpi-tile"
              data-action="nav-route"
              data-payload="analytics"
              aria-label="${sanitizeText(short.label)}: ${sanitizeText(kpi.metric)}"
            >
              <div class="yx-kpi-tile-top">
                <span class="yx-kpi-tile-label yx-stat-label-inline">${icon(short.icon, { size: 15 })}<span>${sanitizeText(short.label)}</span></span>
                ${VerdictBadge({ status: kpi.verdict.status, text: short.delta })}
              </div>
              <div class="yx-kpi-tile-bottom">
                <strong class="yx-kpi-tile-val">${sanitizeText(kpi.metric)}</strong>
                ${Sparkline({ points: kpi.points, status: kpi.verdict.status })}
              </div>
            </button>
          `;
        })
        .join('')}
    </section>
  `;

  // 4. This Week: One Slim Card with 3 Thin Progress Bars (No buttons)
  const weekItems = [
    { label: 'Uploads', status: '2 / 3', percent: 67 },
    { label: 'CTR Goal', status: '6.4% · Goal hit', percent: 100 },
    { label: 'Subscribers', status: '76% (1.14K / 1.5K)', percent: 76 }
  ];

  const weekCardHtml = `
    <section class="yx-week-card" aria-label="This Week Progress">
      <div class="yx-week-header yx-stat-label-inline">${icon('calendar', { size: 15 })}<span>This Week</span></div>
      <div class="yx-week-rows">
        ${weekItems
          .map(
            (w) => `
          <div class="yx-week-item">
            <div class="yx-week-item-top">
              <span class="yx-week-item-label">${sanitizeText(w.label)}</span>
              <span class="yx-week-item-status">${sanitizeText(w.status)}</span>
            </div>
            <div class="yx-thin-track">
              <div class="yx-thin-fill" style="width:${w.percent}%"></div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </section>
  `;

  return `
    ${alertHtml}
    ${greetingHtml}
    ${heroHtml}
    ${kpiStripHtml}
    ${weekCardHtml}
  `;
}

function renderKeywordsView() {
  if (keywordsState.loading || !keywordsState.data) {
    return `
      <div class="yx-today-hero">${Skeleton({ lines: 3 })}</div>
      <div class="yx-kw-kpi-strip">
        <div class="yx-kpi-tile">${Skeleton({ lines: 2 })}</div>
        <div class="yx-kpi-tile">${Skeleton({ lines: 2 })}</div>
        <div class="yx-kpi-tile">${Skeleton({ lines: 2 })}</div>
      </div>
      <div class="yx-kw-table-card">${Skeleton({ lines: 4 })}</div>
    `;
  }

  const d = keywordsState.data;
  const presets = ['mcp server tutorial', 'local ai coding agents', 'claude code workflow'];
  const isSaved = keywordsState.savedTerms.has(d.term.toLowerCase());
  const isQueued = keywordsState.selectedForVideo === d.term;
  const topTitle = d.titleSuggestions?.[0]?.title || `${d.term} — Complete Guide`;

  // 1. Search Bar & Preset Chips
  const toolbarHtml = `
    <section class="yx-kw-toolbar" aria-label="Keyword search">
      <form id="yx-kw-search-form" class="yx-kw-search-form">
        <input
          id="yx-kw-input"
          class="yx-kw-input"
          type="search"
          value="${sanitizeText(keywordsState.query)}"
          placeholder="Search any YouTube keyword or topic..."
          aria-label="Search keyword"
        />
        <button type="submit" class="yx-btn-ghost">Search Term</button>
      </form>
      <div class="yx-kw-chips-row">
        <div class="yx-kw-chips">
          ${presets
            .map((term) => {
              const active = d.term.toLowerCase() === term;
              return `
                <button
                  type="button"
                  class="yx-kw-chip ${active ? 'is-active' : ''}"
                  data-action="kw-preset"
                  data-payload="${sanitizeText(term)}"
                >
                  ${sanitizeText(term)}
                </button>
              `;
            })
            .join('')}
        </div>
        <span class="yx-kw-saved-count">Saved (${keywordsState.savedTerms.size})</span>
      </div>
    </section>
  `;

  // 2. Hero Keyword Score Card (Single primary CTA on the screen)
  const circumference = 2 * Math.PI * 42;
  const dashOffset = circumference - (d.overallScore / 100) * circumference;
  const ringColor =
    d.overallScore >= 80
      ? 'var(--yx-good)'
      : d.overallScore >= 65
        ? 'var(--yx-fix)'
        : 'var(--yx-problem)';

  const titlesDrawerHtml = keywordsState.titlesDrawerOpen
    ? `
      <div class="yx-hero-drawer">
        ${(d.titleSuggestions || [])
          .map(
            (item) => `
          <div class="yx-hero-drawer-row">
            <div class="yx-kw-title-suggestion">
              ${VerdictBadge({ status: item.score >= 85 ? 'good' : 'fix', text: `${item.score}` })}
              <div>
                <div class="yx-kw-title-text">${sanitizeText(item.title)}</div>
                <div class="yx-kw-title-hook">${sanitizeText(item.hook)}</div>
              </div>
            </div>
            <button
              type="button"
              class="yx-btn-ghost"
              data-action="kw-use-video"
              data-payload="${sanitizeText(item.title)}"
            >
              Use Title
            </button>
          </div>
        `
          )
          .join('')}
      </div>
    `
    : '';

  const heroHtml = `
    <section class="yx-today-hero" aria-label="Keyword Opportunity Score">
      <div class="yx-today-hero-main">
        <div class="yx-hero-score-col">
          <div class="yx-hero-ring-wrap">
            <svg class="yx-hero-ring-svg" viewBox="0 0 104 104" aria-hidden="true">
              <circle class="yx-hero-ring-track" cx="52" cy="52" r="42" />
              <circle
                class="yx-hero-ring-fill"
                cx="52"
                cy="52"
                r="42"
                style="stroke:${ringColor};stroke-dasharray:${circumference.toFixed(1)};stroke-dashoffset:${dashOffset.toFixed(1)}"
              />
            </svg>
            <div class="yx-hero-ring-center">
              <span class="yx-hero-ring-num">${d.overallScore}</span>
              <span class="yx-hero-ring-sub">Score</span>
            </div>
          </div>
          <div class="yx-hero-score-meta">
            <span class="yx-hero-score-title">Keyword Score</span>
            ${VerdictBadge(d.verdict)}
          </div>
        </div>

        <div class="yx-hero-move-col">
          <div class="yx-hero-move-copy">
            <span class="yx-hero-eyebrow">${sanitizeText(d.term)}</span>
            <div class="yx-hero-heading-row">
              <h3 class="yx-hero-action-heading">${sanitizeText(topTitle)}</h3>
              <button
                type="button"
                class="yx-kw-star-btn ${isSaved ? 'is-saved' : ''}"
                data-action="kw-toggle-save"
                data-payload="${sanitizeText(d.term)}"
                aria-label="${isSaved ? 'Saved keyword' : 'Save keyword'}"
                title="${isSaved ? 'Saved' : 'Save keyword'}"
              >${isSaved ? '★' : '☆'}</button>
            </div>
            <p class="yx-hero-reason">${sanitizeText(
              isQueued ? 'Queued as active draft for Video SEO.' : d.heroReason || 'Rising search velocity with low channel competition.'
            )}</p>
          </div>
          <button
            type="button"
            class="yx-btn-primary"
            data-action="kw-use-video"
            data-payload="${sanitizeText(d.term)}"
          >
            ${isQueued ? 'Queued in Video ✓' : 'Use in Video'}
          </button>
        </div>
      </div>

      <div class="yx-today-hero-footer">
        <div class="yx-hero-quiet-links">
          <button type="button" class="yx-link-quiet" data-action="kw-toggle-titles">
            ${keywordsState.titlesDrawerOpen ? 'Hide title suggestions' : `More title suggestions (${(d.titleSuggestions || []).length})`}
          </button>
        </div>
        ${titlesDrawerHtml}
      </div>
    </section>
  `;

  // 3. 3-Tile KPI Strip (Volume + 7d Trend, Competition, Top Video Velocity)
  const kpiStripHtml = `
    <section class="yx-kw-kpi-strip" aria-label="Keyword Metrics">
      <div class="yx-kpi-tile yx-kw-stat-tile">
        <div class="yx-kpi-tile-top">
          <span class="yx-kpi-tile-label yx-stat-label-inline">${icon('bar-chart-3', { size: 15 })}<span>Monthly Volume</span></span>
          ${VerdictBadge({ status: 'good', text: d.volumeDelta })}
        </div>
        <div class="yx-kpi-tile-bottom">
          <strong class="yx-kpi-tile-val">${sanitizeText(d.volume)}</strong>
          ${Sparkline({ points: d.trend7d, status: 'good' })}
        </div>
      </div>

      <div class="yx-kpi-tile yx-kw-stat-tile">
        <div class="yx-kpi-tile-top">
          <span class="yx-kpi-tile-label yx-stat-label-inline">${icon('shield', { size: 15 })}<span>Competition</span></span>
          ${VerdictBadge({ status: d.competitionStatus, text: d.competition })}
        </div>
        <div class="yx-kw-comp-body">
          <strong class="yx-kpi-tile-val">${sanitizeText(`${d.competitionScore}/100`)}</strong>
          <div class="yx-thin-track" aria-label="Competition level">
            <div class="yx-thin-fill" style="width:${d.competitionScore}%;background:${
              d.competitionStatus === 'good'
                ? 'var(--yx-good)'
                : d.competitionStatus === 'fix'
                  ? 'var(--yx-fix)'
                  : 'var(--yx-problem)'
            }"></div>
          </div>
        </div>
      </div>

      <div class="yx-kpi-tile yx-kw-stat-tile">
        <div class="yx-kpi-tile-top">
          <span class="yx-kpi-tile-label yx-stat-label-inline">${icon('zap', { size: 15 })}<span>Top Video Velocity</span></span>
          ${VerdictBadge({ status: 'info', text: 'Outlier Demand' })}
        </div>
        <div class="yx-kpi-tile-bottom">
          <strong class="yx-kpi-tile-val">${sanitizeText(d.avgVph)}</strong>
        </div>
      </div>
    </section>
  `;

  // 4. Sortable / Filterable Explorer Table
  let rawRows = [];
  if (keywordsState.activeTab === 'related') {
    rawRows = d.relatedKeywords || [];
  } else if (keywordsState.activeTab === 'questions') {
    rawRows = d.questions || [];
  } else {
    rawRows = Array.from(keywordsState.savedTerms).map((t) => KeywordVolumeAdapter.getTermSummary(t));
  }

  let filteredRows = rawRows.filter((row) => {
    if (keywordsState.compFilter === 'low') return row.competitionStatus === 'good';
    if (keywordsState.compFilter === 'high-score') return row.score >= 85;
    return true;
  });

  filteredRows = [...filteredRows].sort((a, b) =>
    keywordsState.sortBy === 'volume' ? b.volumeNum - a.volumeNum : b.score - a.score
  );

  const rowsHtml =
    filteredRows.length > 0
      ? filteredRows
          .map((row, idx) => {
            const rowSaved = keywordsState.savedTerms.has(row.term.toLowerCase());
            const menuId = `yx-kw-menu-${idx}`;
            return `
              <tr>
                <td class="yx-kw-col-term">
                  <button
                    type="button"
                    class="yx-kw-term-link"
                    data-action="kw-select-term"
                    data-payload="${sanitizeText(row.term)}"
                  >
                    ${sanitizeText(row.term)}
                  </button>
                </td>
                <td class="yx-kw-col-vol">${sanitizeText(row.volume)}</td>
                <td class="yx-kw-col-trend">${Sparkline({ points: row.trend, status: row.score >= 80 ? 'good' : 'fix' })}</td>
                <td class="yx-kw-col-comp">${VerdictBadge({ status: row.competitionStatus, text: row.competition })}</td>
                <td class="yx-kw-col-score">${VerdictBadge({ status: row.score >= 80 ? 'good' : row.score >= 65 ? 'fix' : 'problem', text: `${row.score}` })}</td>
                <td class="yx-kw-col-act">
                  <div class="yx-kw-row-actions">
                    <button
                      type="button"
                      class="yx-btn-ghost yx-btn-sm"
                      data-action="kw-toggle-save"
                      data-payload="${sanitizeText(row.term)}"
                    >
                      ${rowSaved ? 'Saved ★' : 'Save'}
                    </button>
                    <div class="yx-overflow-wrap">
                      <button
                        type="button"
                        class="yx-btn-icon"
                        popovertarget="${menuId}"
                        aria-label="More actions"
                      >${icon('more', { size: 16 })}</button>
                      <div id="${menuId}" popover="auto" class="yx-popover-menu">
                        <button
                          type="button"
                          class="yx-menu-item"
                          data-action="kw-use-video"
                          data-payload="${sanitizeText(row.term)}"
                        >
                          Use in Video
                        </button>
                      </div>
                    </div>
                  </div>
                </td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="6" class="yx-kw-empty">No keywords match this filter.</td></tr>`;

  const explorerTableHtml = `
    <section class="yx-kw-table-card" aria-label="Related Keywords and Questions">
      <div class="yx-kw-controls">
        <div class="yx-kw-tabs" role="tablist" aria-label="Keyword lists">
          <button
            type="button"
            role="tab"
            aria-selected="${keywordsState.activeTab === 'related'}"
            class="yx-kw-tab ${keywordsState.activeTab === 'related' ? 'is-active' : ''}"
            data-action="kw-tab"
            data-payload="related"
          >
            Related Keywords (${(d.relatedKeywords || []).length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${keywordsState.activeTab === 'questions'}"
            class="yx-kw-tab ${keywordsState.activeTab === 'questions' ? 'is-active' : ''}"
            data-action="kw-tab"
            data-payload="questions"
          >
            Questions People Ask (${(d.questions || []).length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${keywordsState.activeTab === 'saved'}"
            class="yx-kw-tab ${keywordsState.activeTab === 'saved' ? 'is-active' : ''}"
            data-action="kw-tab"
            data-payload="saved"
          >
            Saved List (${keywordsState.savedTerms.size})
          </button>
        </div>

        <div class="yx-kw-filter-bar">
          <button
            type="button"
            class="yx-kw-chip ${keywordsState.compFilter === 'all' ? 'is-active' : ''}"
            data-action="kw-filter"
            data-payload="all"
          >
            All
          </button>
          <button
            type="button"
            class="yx-kw-chip ${keywordsState.compFilter === 'low' ? 'is-active' : ''}"
            data-action="kw-filter"
            data-payload="low"
          >
            Low Comp
          </button>
          <button
            type="button"
            class="yx-kw-chip ${keywordsState.compFilter === 'high-score' ? 'is-active' : ''}"
            data-action="kw-filter"
            data-payload="high-score"
          >
            Score 85+
          </button>
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="kw-toggle-sort"
          >
            ${keywordsState.sortBy === 'score' ? 'Sort: Score ↓' : 'Sort: Volume ↓'}
          </button>
        </div>
      </div>

      ${DataTable({
        caption: 'Keyword research explorer',
        columns: ['Keyword', 'Volume', '7d Trend', 'Competition', 'Score', 'Action'],
        rowsHtml
      })}
    </section>
  `;

  // 5. Top Ranking Videos Row
  const videosHtml = `
    <section class="yx-kw-videos-section" aria-label="Top Ranking Videos">
      <div class="yx-kw-section-head">
        <span class="yx-eyebrow">Top Ranking Videos</span>
        <span class="yx-badge yx-badge-info">YouTube Search</span>
      </div>
      <div class="yx-grid-3">
        ${(keywordsState.videos || [])
          .map(
            (v) => `
          <article class="yx-card yx-kw-video-card">
            ${ThumbPreview({
              badge: v.multiplier,
              hookText: v.hookText,
              duration: v.duration,
              gradient: v.gradient
            })}
            <div class="yx-kw-video-meta">
              <h4 class="yx-kw-video-title">${sanitizeText(v.title)}</h4>
              <div class="yx-kw-video-stats">
                <span>${sanitizeText(v.channel)}</span>
                <span>${sanitizeText(`${v.views} · ${v.vph}`)}</span>
              </div>
            </div>
            <div class="yx-card-footer">
              <button
                type="button"
                class="yx-btn-ghost yx-btn-sm"
                data-action="kw-use-angle"
                data-payload="${sanitizeText(v.title)}"
              >
                Use Angle
              </button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    </section>
  `;

  return `
    ${toolbarHtml}
    ${heroHtml}
    ${kpiStripHtml}
    ${explorerTableHtml}
    ${videosHtml}
  `;
}

function renderBlueprintDrawer(item) {
  const bp = item.blueprint || {};
  return `
    <div class="yx-hero-drawer yx-ot-blueprint">
      <div class="yx-ot-bp-row">
        <span class="yx-ot-bp-label">Title formula</span>
        <span class="yx-ot-bp-val">${sanitizeText(bp.titleFormula || '')}</span>
      </div>
      <div class="yx-ot-bp-row">
        <span class="yx-ot-bp-label">Thumbnail cue</span>
        <span class="yx-ot-bp-val">${sanitizeText(bp.thumbCue || '')}</span>
      </div>
      <div class="yx-ot-bp-row">
        <span class="yx-ot-bp-label">Opening hook</span>
        <span class="yx-ot-bp-val">${sanitizeText(bp.hook || '')}</span>
      </div>
      <div class="yx-ot-bp-actions">
        <button
          type="button"
          class="yx-link-quiet"
          data-action="ot-to-keywords"
          data-payload="${sanitizeText(item.topicKeyword || '')}"
        >
          Research in Keywords →
        </button>
      </div>
    </div>
  `;
}

function renderOutliersView() {
  if (outliersState.loading || !outliersState.loaded) {
    return `
      <div class="yx-today-hero">${Skeleton({ lines: 4 })}</div>
      <div class="yx-ot-grid">
        <div class="yx-card">${Skeleton({ lines: 3 })}</div>
        <div class="yx-card">${Skeleton({ lines: 3 })}</div>
      </div>
    `;
  }

  const multOptions = [
    { label: 'All', value: 0 },
    { label: '3×+', value: 3 },
    { label: '5×+', value: 5 },
    { label: '10×+', value: 10 }
  ];

  const savedCount = savedVideoIds.size;
  let visible = outliersState.items.filter(
    (item) => !outliersState.onlySaved || savedVideoIds.has(item.id)
  );
  visible = [...visible].sort((a, b) =>
    outliersState.sortBy === 'vph' ? b.vphNum - a.vphNum : b.multiplier - a.multiplier
  );

  const toolbarHtml = `
    <section class="yx-ot-toolbar" aria-label="Outlier filters">
      <div class="yx-ot-filter-row">
        <div class="yx-ot-filter-group" role="group" aria-label="Niche filter">
          ${outliersState.niches
            .map(
              (niche) => `
            <button
              type="button"
              class="yx-kw-chip yx-ot-chip ${outliersState.niche === niche ? 'is-active' : ''}"
              data-action="ot-niche"
              data-payload="${sanitizeText(niche)}"
            >
              ${sanitizeText(niche)}
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <div class="yx-ot-filter-row">
        <div class="yx-ot-filter-group" role="group" aria-label="Format and multiplier filters">
          ${outliersState.formats
            .map(
              (fmt) => `
            <button
              type="button"
              class="yx-kw-chip yx-ot-chip ${outliersState.format === fmt ? 'is-active' : ''}"
              data-action="ot-format"
              data-payload="${sanitizeText(fmt)}"
            >
              ${sanitizeText(fmt)}
            </button>
          `
            )
            .join('')}
          ${multOptions
            .map(
              (opt) => `
            <button
              type="button"
              class="yx-kw-chip yx-ot-chip ${outliersState.minMultiplier === opt.value ? 'is-active' : ''}"
              data-action="ot-min-mult"
              data-payload="${opt.value}"
            >
              ${sanitizeText(opt.label)}
            </button>
          `
            )
            .join('')}
        </div>

        <div class="yx-ot-filter-group">
          <button
            type="button"
            class="yx-kw-chip yx-ot-chip ${outliersState.onlySaved ? 'is-active' : ''}"
            data-action="ot-toggle-saved"
          >
            Saved (${savedCount})
          </button>
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="ot-toggle-sort"
          >
            ${outliersState.sortBy === 'multiplier' ? 'Sort: Multiplier ↓' : 'Sort: VPH ↓'}
          </button>
        </div>
      </div>
    </section>
  `;

  if (visible.length === 0) {
    return `
      ${toolbarHtml}
      <section class="yx-ot-empty">
        <p>No outlier videos match these filters.</p>
        <button type="button" class="yx-btn-ghost" data-action="ot-reset">Reset Filters</button>
      </section>
    `;
  }

  const [hero, ...rest] = visible;
  const heroSaved = savedVideoIds.has(hero.id);
  const heroModeled = outliersState.modeledId === hero.id;
  const heroBpOpen = outliersState.openBlueprintId === hero.id;
  const heroMultText = `${hero.multiplier.toFixed(1)}×`;

  const heroHtml = `
    <section class="yx-today-hero yx-ot-hero" aria-label="Top Outlier Video">
      <div class="yx-ot-hero-main">
        <div class="yx-ot-hero-thumb">
          ${ThumbPreview({
            badge: `${heroMultText} OUTLIER`,
            hookText: hero.hookText,
            duration: hero.duration,
            gradient: hero.gradient
          })}
        </div>

        <div class="yx-ot-hero-body">
          <div class="yx-hero-move-copy">
            <span class="yx-hero-eyebrow">${sanitizeText(`TOP OUTLIER · ${hero.niche} · ${hero.format}`)}</span>
            <div class="yx-hero-heading-row">
              <h3 class="yx-hero-action-heading">${sanitizeText(hero.title)}</h3>
              <button
                type="button"
                class="yx-kw-star-btn ${heroSaved ? 'is-saved' : ''}"
                data-action="ot-toggle-save"
                data-payload="${sanitizeText(hero.id)}"
                aria-label="${heroSaved ? 'Remove saved outlier' : 'Save outlier'}"
                title="${heroSaved ? 'Saved' : 'Save'}"
              >${heroSaved ? '★' : '☆'}</button>
            </div>
            <div class="yx-ot-metrics-row">
              ${VerdictBadge({ status: hero.multiplier >= 8 ? 'good' : 'fix', text: `${heroMultText} vs avg` })}
              <strong>${sanitizeText(`${hero.views} vs ${hero.channelAvg}`)}</strong>
              <span>${sanitizeText(hero.vph)}</span>
              <span>${sanitizeText(hero.age)}</span>
              <span>${sanitizeText(hero.channel)}</span>
            </div>
            <p class="yx-ot-why"><strong>Why it worked:</strong> ${sanitizeText(hero.whyWorked)}</p>
          </div>

          <div class="yx-ot-hero-cta">
            <button
              type="button"
              class="yx-btn-primary"
              data-action="ot-model"
              data-payload="${sanitizeText(hero.id)}"
            >
              ${heroModeled ? 'Modeled ✓' : 'Model It'}
            </button>
          </div>
        </div>
      </div>

      <div class="yx-today-hero-footer">
        <div class="yx-hero-quiet-links">
          <button
            type="button"
            class="yx-link-quiet"
            data-action="ot-toggle-blueprint"
            data-payload="${sanitizeText(hero.id)}"
          >
            ${heroBpOpen ? 'Hide blueprint' : 'Modeling blueprint'}
          </button>
        </div>
        ${heroBpOpen ? renderBlueprintDrawer(hero) : ''}
      </div>
    </section>
  `;

  const gridHtml =
    rest.length > 0
      ? `
      <section class="yx-ot-grid" aria-label="Outlier Feed">
        ${rest
          .map((item) => {
            const isSaved = savedVideoIds.has(item.id);
            const isModeled = outliersState.modeledId === item.id;
            const bpOpen = outliersState.openBlueprintId === item.id;
            const multText = `${item.multiplier.toFixed(1)}×`;
            return `
              <article class="yx-card yx-ot-card">
                ${ThumbPreview({
                  badge: `${multText} OUTLIER`,
                  hookText: item.hookText,
                  duration: item.duration,
                  gradient: item.gradient
                })}
                <div class="yx-ot-metrics-row">
                  ${VerdictBadge({ status: item.multiplier >= 8 ? 'good' : 'fix', text: multText })}
                  <strong>${sanitizeText(`${item.views} vs ${item.channelAvg}`)}</strong>
                  <span>${sanitizeText(item.vph)}</span>
                  <span>${sanitizeText(item.age)}</span>
                </div>
                <h4 class="yx-kw-video-title">${sanitizeText(item.title)}</h4>
                <div class="yx-ot-submeta">
                  <span>${sanitizeText(`${item.format} · ${item.channel}`)}</span>
                </div>
                <p class="yx-ot-why"><strong>Why it worked:</strong> ${sanitizeText(item.whyWorked)}</p>
                ${bpOpen ? renderBlueprintDrawer(item) : ''}
                <div class="yx-ot-card-footer">
                  <button
                    type="button"
                    class="yx-btn-ghost yx-btn-sm"
                    data-action="ot-model"
                    data-payload="${sanitizeText(item.id)}"
                  >
                    ${isModeled ? 'Modeled ✓' : 'Model It'}
                  </button>
                  <button
                    type="button"
                    class="yx-link-quiet"
                    data-action="ot-toggle-save"
                    data-payload="${sanitizeText(item.id)}"
                  >
                    ${isSaved ? 'Saved ★' : 'Save'}
                  </button>
                </div>
              </article>
            `;
          })
          .join('')}
      </section>
    `
      : '';

  return `
    ${toolbarHtml}
    ${heroHtml}
    ${gridHtml}
  `;
}

function renderTrendingView() {
  if (trendingState.loading || !trendingState.loaded) {
    return `
      <div class="yx-today-hero">${Skeleton({ lines: 4 })}</div>
      <div class="yx-ot-grid">
        <div class="yx-card">${Skeleton({ lines: 3 })}</div>
        <div class="yx-card">${Skeleton({ lines: 3 })}</div>
      </div>
    `;
  }

  const savedCount = savedVideoIds.size;
  const activeCountryObj = trendingState.countries.find((c) => c.code === trendingState.country);
  const countryLabel = activeCountryObj ? activeCountryObj.label : trendingState.country;

  let visible = trendingState.items.filter(
    (item) => !trendingState.onlySaved || savedVideoIds.has(item.id)
  );
  visible = [...visible].sort((a, b) =>
    trendingState.sortBy === 'views' ? b.viewsNum - a.viewsNum : b.vphNum - a.vphNum
  );

  const toolbarHtml = `
    <section class="yx-ot-toolbar" aria-label="Trending filters">
      <div class="yx-ot-filter-row">
        <div class="yx-ot-filter-group" role="group" aria-label="Category filter">
          ${trendingState.categories
            .map(
              (cat) => `
            <button
              type="button"
              class="yx-kw-chip yx-ot-chip ${trendingState.category === cat ? 'is-active' : ''}"
              data-action="tr-category"
              data-payload="${sanitizeText(cat)}"
            >
              ${sanitizeText(cat)}
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <div class="yx-ot-filter-row">
        <div class="yx-ot-filter-group">
          <select id="yx-tr-country-select" class="yx-select" aria-label="Country">
            ${trendingState.countries
              .map(
                (c) => `
              <option value="${sanitizeText(c.code)}" ${trendingState.country === c.code ? 'selected' : ''}>
                ${sanitizeText(`${c.label} (${c.code})`)}
              </option>
            `
              )
              .join('')}
          </select>
          <button
            type="button"
            class="yx-kw-chip yx-ot-chip ${trendingState.onlySaved ? 'is-active' : ''}"
            data-action="tr-toggle-saved"
          >
            Saved (${savedCount})
          </button>
        </div>

        <div class="yx-ot-filter-group">
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="tr-toggle-sort"
          >
            ${trendingState.sortBy === 'vph' ? 'Sort: VPH ↓' : 'Sort: Views ↓'}
          </button>
        </div>
      </div>
    </section>
  `;

  if (visible.length === 0) {
    return `
      ${toolbarHtml}
      <section class="yx-ot-empty">
        <p>No trending videos match these filters.</p>
        <button type="button" class="yx-btn-ghost" data-action="tr-reset">Reset Filters</button>
      </section>
    `;
  }

  const [hero, ...rest] = visible;
  const heroSaved = savedVideoIds.has(hero.id);
  const heroModeled = trendingState.modeledId === hero.id;
  const heroBpOpen = trendingState.openBlueprintId === hero.id;

  const heroHtml = `
    <section class="yx-today-hero yx-ot-hero" aria-label="Top Trending Video">
      <div class="yx-ot-hero-main">
        <div class="yx-ot-hero-thumb">
          ${ThumbPreview({
            badge: `#${hero.rank} TRENDING`,
            hookText: hero.hookText,
            duration: hero.duration,
            gradient: hero.gradient
          })}
        </div>

        <div class="yx-ot-hero-body">
          <div class="yx-hero-move-copy">
            <span class="yx-hero-eyebrow">${sanitizeText(`TOP TRENDING · ${hero.category} · ${countryLabel}`)}</span>
            <div class="yx-hero-heading-row">
              <h3 class="yx-hero-action-heading">${sanitizeText(hero.title)}</h3>
              <button
                type="button"
                class="yx-kw-star-btn ${heroSaved ? 'is-saved' : ''}"
                data-action="ot-toggle-save"
                data-payload="${sanitizeText(hero.id)}"
                aria-label="${heroSaved ? 'Remove saved video' : 'Save video'}"
                title="${heroSaved ? 'Saved' : 'Save'}"
              >${heroSaved ? '★' : '☆'}</button>
            </div>
            <div class="yx-ot-metrics-row">
              ${VerdictBadge({ status: 'good', text: hero.vph })}
              <strong>${sanitizeText(`${hero.views} views`)}</strong>
              <span>${sanitizeText(hero.baselineText)}</span>
              <span>${sanitizeText(hero.age)}</span>
              <span>${sanitizeText(hero.channel)}</span>
            </div>
            <p class="yx-ot-why"><strong>Why it worked:</strong> ${sanitizeText(hero.whyWorked)}</p>
          </div>

          <div class="yx-ot-hero-cta">
            <button
              type="button"
              class="yx-btn-primary"
              data-action="ot-model"
              data-payload="${sanitizeText(hero.id)}"
            >
              ${heroModeled ? 'Modeled ✓' : 'Model It'}
            </button>
          </div>
        </div>
      </div>

      <div class="yx-today-hero-footer">
        <div class="yx-hero-quiet-links">
          <button
            type="button"
            class="yx-link-quiet"
            data-action="ot-toggle-blueprint"
            data-payload="${sanitizeText(hero.id)}"
          >
            ${heroBpOpen ? 'Hide blueprint' : 'Modeling blueprint'}
          </button>
        </div>
        ${heroBpOpen ? renderBlueprintDrawer(hero) : ''}
      </div>
    </section>
  `;

  const gridHtml =
    rest.length > 0
      ? `
      <section class="yx-ot-grid" aria-label="Trending Feed">
        ${rest
          .map((item) => {
            const isSaved = savedVideoIds.has(item.id);
            const isModeled = trendingState.modeledId === item.id;
            const bpOpen = trendingState.openBlueprintId === item.id;
            return `
              <article class="yx-card yx-ot-card">
                ${ThumbPreview({
                  badge: `#${item.rank} TRENDING`,
                  hookText: item.hookText,
                  duration: item.duration,
                  gradient: item.gradient
                })}
                <div class="yx-ot-metrics-row">
                  ${VerdictBadge({ status: 'good', text: item.vph })}
                  <strong>${sanitizeText(`${item.views} views`)}</strong>
                  <span>${sanitizeText(item.baselineText)}</span>
                  <span>${sanitizeText(item.age)}</span>
                </div>
                <h4 class="yx-kw-video-title">${sanitizeText(item.title)}</h4>
                <div class="yx-ot-submeta">
                  <span>${sanitizeText(`${item.category} · ${item.channel}`)}</span>
                </div>
                <p class="yx-ot-why"><strong>Why it worked:</strong> ${sanitizeText(item.whyWorked)}</p>
                ${bpOpen ? renderBlueprintDrawer(item) : ''}
                <div class="yx-ot-card-footer">
                  <button
                    type="button"
                    class="yx-btn-ghost yx-btn-sm"
                    data-action="ot-model"
                    data-payload="${sanitizeText(item.id)}"
                  >
                    ${isModeled ? 'Modeled ✓' : 'Model It'}
                  </button>
                  <button
                    type="button"
                    class="yx-link-quiet"
                    data-action="ot-toggle-save"
                    data-payload="${sanitizeText(item.id)}"
                  >
                    ${isSaved ? 'Saved ★' : 'Save'}
                  </button>
                </div>
              </article>
            `;
          })
          .join('')}
      </section>
    `
      : '';

  return `
    ${toolbarHtml}
    ${heroHtml}
    ${gridHtml}
  `;
}

function renderSeoHeroActionsHtml(evaluation, key) {
  const isDraft = videoSeoState.mode === 'draft';
  const dirty = isSeoDraftDirty(key);
  const primaryBtn =
    evaluation.failing.length > 0
      ? `<button type="button" class="yx-btn-primary" data-action="seo-apply-top-fix">${icon('wand-2', { size: 16 })}<span>Apply Top Fix</span></button>`
      : `<button type="button" class="yx-btn-primary" data-action="${isDraft ? 'seo-copy-package' : 'seo-open-push'}">${isDraft ? icon('copy', { size: 16 }) : icon('upload', { size: 16 })}<span>${isDraft ? 'Copy Package' : 'Push to YouTube'}</span></button>`;

  const menuItems = [];
  if (!isDraft && evaluation.failing.length > 0) {
    menuItems.push(
      `<button type="button" class="yx-menu-item" data-action="seo-open-push">${icon('upload', { size: 15 })}<span>Push to YouTube</span></button>`
    );
  }
  if (evaluation.failing.length > 0) {
    menuItems.push(
      `<button type="button" class="yx-menu-item" data-action="seo-fix-all">${icon('wand-2', { size: 15 })}<span>Fix all remaining (${evaluation.failing.length})</span></button>`
    );
  }
  menuItems.push(
    `<button type="button" class="yx-menu-item" data-action="seo-copy-package">${icon('copy', { size: 15 })}<span>Copy full package</span></button>`
  );
  if (dirty) {
    menuItems.push(
      `<button type="button" class="yx-menu-item" data-action="seo-reset-draft">${icon('rotate-ccw', { size: 15 })}<span>Reset changes</span></button>`
    );
  }

  return `
    ${primaryBtn}
    <div class="yx-overflow-wrap">
      <button
        type="button"
        class="yx-btn-icon"
        popovertarget="yx-seo-hero-menu"
        aria-label="More Video SEO actions"
        title="More actions"
      >${icon('more', { size: 16 })}</button>
      <div id="yx-seo-hero-menu" popover="auto" class="yx-popover-menu">
        ${menuItems.join('')}
      </div>
    </div>
  `;
}

function renderSeoGroupRowsHtml(items) {
  return items
    .map(
      (chk) => `
      <div class="yx-seo-check-row ${chk.passed ? 'is-pass' : 'is-fail'}">
        <span class="yx-seo-check-icon" aria-hidden="true">${chk.passed ? icon('check', { size: 13, strokeWidth: 2.4 }) : icon('alert-circle', { size: 13, strokeWidth: 2.2 })}</span>
        <div class="yx-seo-check-copy">
          <span class="yx-seo-check-label">${sanitizeText(chk.label)}</span>
          <span class="yx-seo-check-metric">${sanitizeText(chk.metric)}</span>
        </div>
        ${
          chk.passed
            ? '<span class="yx-seo-check-done">Passed</span>'
            : `<button type="button" class="yx-btn-ghost yx-btn-sm" data-action="seo-apply-fix" data-payload="${sanitizeText(chk.id)}">Apply Fix</button>`
        }
      </div>
    `
    )
    .join('');
}

function renderVideoSeoView() {
  if (videoSeoState.loading || !videoSeoState.loaded) {
    return `
      <div class="yx-today-hero">${Skeleton({ lines: 3 })}</div>
      <div class="yx-seo-workspace">
        <div class="yx-card">${Skeleton({ lines: 6 })}</div>
        <div class="yx-card">${Skeleton({ lines: 6 })}</div>
      </div>
    `;
  }

  const key = getActiveSeoKey();
  const draft = getActiveSeoDraft();
  if (!draft) return '';

  const ev = VideoSeoEngine.evaluate(draft);
  const suggestions = VideoSeoEngine.getSuggestedTags(draft.targetKeyword, draft.tags);
  const visibleSuggestions = videoSeoState.showAllSuggestedTags ? suggestions : suggestions.slice(0, 5);
  const pkg = draft.packaging || {};
  const pushedAt = videoSeoState.lastPushedAt[key];
  const circumference = 2 * Math.PI * 42;
  const dashOffset = circumference - (ev.score / 100) * circumference;
  const ringColor =
    ev.score >= 85 ? 'var(--yx-good)' : ev.score >= 65 ? 'var(--yx-fix)' : 'var(--yx-problem)';

  const headingText = ev.topFix ? ev.topFix.fixAction : 'All 15 SEO checks passed';
  const reasonText = ev.topFix
    ? ev.topFix.reason
    : 'Title, description, chapters, tags, and packaging are publish-ready.';

  const hasBlankDraft =
    videoSeoState.mode === 'draft' &&
    !draft.title.trim() &&
    !draft.description.trim() &&
    draft.tags.length === 0;

  const toolbarHtml = `
    <section class="yx-seo-toolbar" aria-label="Video SEO source selector">
      <div class="yx-ot-filter-group">
        <div class="yx-ot-filter-group" role="group" aria-label="SEO mode">
          <button
            type="button"
            class="yx-kw-chip yx-ot-chip ${videoSeoState.mode === 'video' ? 'is-active' : ''}"
            data-action="seo-mode"
            data-payload="video"
          >
            My Videos
          </button>
          <button
            type="button"
            class="yx-kw-chip yx-ot-chip ${videoSeoState.mode === 'draft' ? 'is-active' : ''}"
            data-action="seo-mode"
            data-payload="draft"
          >
            Paste Draft
          </button>
        </div>

        ${
          videoSeoState.mode === 'video'
            ? `
          <select id="yx-seo-video-select" class="yx-select" aria-label="Select channel video">
            ${videoSeoState.videos
              .map((v) => {
                const d = videoSeoState.draftsById[v.id] || v;
                const sc = VideoSeoEngine.evaluate(d).score;
                return `
                  <option value="${sanitizeText(v.id)}" ${videoSeoState.selectedVideoId === v.id ? 'selected' : ''}>
                    ${sanitizeText(`${v.title} (${sc}/100 · ${v.status})`)}
                  </option>
                `;
              })
              .join('')}
          </select>
        `
            : hasBlankDraft
              ? `<button type="button" class="yx-btn-ghost yx-btn-sm" data-action="seo-load-sample">Load sample draft</button>`
              : ''
        }

        ${
          keywordsState.selectedForVideo
            ? `
          <button
            type="button"
            class="yx-kw-chip yx-ot-chip"
            data-action="seo-load-queued-kw"
            data-payload="${sanitizeText(keywordsState.selectedForVideo)}"
          >
            Load queued: "${sanitizeText(keywordsState.selectedForVideo)}"
          </button>
        `
            : ''
        }
      </div>

      <label class="yx-seo-kw-inline">
        <span class="yx-eyebrow">${icon('target', { size: 15 })}<span>Target Keyword</span></span>
        <input
          id="yx-seo-target-kw"
          class="yx-seo-input yx-seo-kw-input"
          type="text"
          value="${sanitizeText(draft.targetKeyword || '')}"
          placeholder="e.g. mcp server tutorial"
        />
      </label>
    </section>
  `;

  const heroHtml = `
    <section class="yx-today-hero" aria-label="Live Video SEO Score">
      <div class="yx-today-hero-main">
        <div class="yx-hero-score-col">
          <div class="yx-hero-ring-wrap">
            <svg class="yx-hero-ring-svg" viewBox="0 0 104 104" aria-hidden="true">
              <circle class="yx-hero-ring-track" cx="52" cy="52" r="42" />
              <circle
                id="yx-seo-ring-fill"
                class="yx-hero-ring-fill"
                cx="52"
                cy="52"
                r="42"
                style="stroke:${ringColor};stroke-dasharray:${circumference.toFixed(1)};stroke-dashoffset:${dashOffset.toFixed(1)}"
              />
            </svg>
            <div class="yx-hero-ring-center">
              <span id="yx-seo-score-num" class="yx-hero-ring-num">${ev.score}</span>
              <span class="yx-hero-ring-sub">SEO</span>
            </div>
          </div>
          <div class="yx-hero-score-meta">
            <span id="yx-seo-passed-text" class="yx-hero-score-title">${ev.passedCount} / ${ev.totalChecks} checks passed</span>
            <span id="yx-seo-verdict-slot">${VerdictBadge(ev.verdict)}</span>
            ${pushedAt ? `<span class="yx-seo-pushed-note">Last pushed ${sanitizeText(pushedAt)}</span>` : ''}
          </div>
        </div>

        <div class="yx-hero-move-col">
          <div class="yx-hero-move-copy">
            <span id="yx-seo-hero-eyebrow" class="yx-hero-eyebrow">${ev.topFix ? 'Next SEO Fix' : 'Ready to Publish'}</span>
            <h3 id="yx-seo-hero-heading" class="yx-hero-action-heading">${sanitizeText(headingText)}</h3>
            <p id="yx-seo-hero-reason" class="yx-hero-reason">${sanitizeText(reasonText)}</p>
          </div>
          <div id="yx-seo-hero-actions" class="yx-seo-hero-actions">
            ${renderSeoHeroActionsHtml(ev, key)}
          </div>
        </div>
      </div>
    </section>
  `;

  const editorHtml = `
    <section class="yx-seo-editor-card" aria-label="Video Metadata Editor">
      <div class="yx-seo-field">
        <div class="yx-seo-field-head">
          <label for="yx-seo-title" class="yx-seo-field-label yx-stat-label-inline">${icon('type', { size: 15 })}<span>Video Title</span></label>
          <div class="yx-seo-field-tools">
            <span id="yx-seo-title-meta" class="yx-badge ${ev.stats.titleLen >= 40 && ev.stats.titleLen <= 68 ? 'yx-badge-good' : 'yx-badge-fix'}">
              ${ev.stats.titleLen} / 68 chars
            </span>
            <button
              type="button"
              class="yx-btn-icon yx-copy-btn"
              data-action="seo-copy-field"
              data-payload="title"
              aria-label="Copy title"
              title="Copy title"
            >${icon('copy', { size: 15 })}</button>
          </div>
        </div>
        <input
          id="yx-seo-title"
          class="yx-seo-input"
          type="text"
          maxlength="100"
          value="${sanitizeText(draft.title || '')}"
          placeholder="Write a clear, clickable title with your keyword early..."
        />
      </div>

      <div class="yx-seo-field">
        <div class="yx-seo-field-head">
          <label for="yx-seo-desc" class="yx-seo-field-label yx-stat-label-inline">${icon('align-left', { size: 15 })}<span>Description &amp; Chapters</span></label>
          <div class="yx-seo-field-tools">
            <span id="yx-seo-desc-meta" class="yx-badge ${ev.stats.densityPct >= 1 && ev.stats.densityPct <= 4.5 && ev.stats.exactMatches >= 2 ? 'yx-badge-good' : 'yx-badge-fix'}">
              ${ev.stats.totalWords} words · ${ev.stats.densityPct}% density
            </span>
            <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="seo-insert-chapters">Auto Chapters</button>
            <button
              type="button"
              class="yx-btn-icon yx-copy-btn"
              data-action="seo-copy-field"
              data-payload="description"
              aria-label="Copy description"
              title="Copy description"
            >${icon('copy', { size: 15 })}</button>
          </div>
        </div>
        <textarea
          id="yx-seo-desc"
          class="yx-seo-textarea"
          rows="7"
          placeholder="Lead with your target keyword in the first 2 lines, add 00:00 chapters, a resource link, and 3 hashtags..."
        >${sanitizeText(draft.description || '')}</textarea>
        <div id="yx-seo-desc-stats" class="yx-seo-desc-stats">
          <span>${ev.stats.exactMatches} keyword mentions</span>
          <span>${ev.stats.chapterCount} chapters</span>
          <span>${ev.stats.linkCount} links</span>
          <span>${ev.stats.hashCount} hashtags</span>
        </div>
      </div>

      <div class="yx-seo-field">
        <div class="yx-seo-field-head">
          <span class="yx-seo-field-label yx-stat-label-inline">${icon('tag', { size: 15 })}<span>Tags</span></span>
          <div class="yx-seo-field-tools">
            <span id="yx-seo-tags-meta" class="yx-badge ${ev.stats.tagCount >= 7 && ev.stats.tagChars <= 500 ? 'yx-badge-good' : 'yx-badge-fix'}">
              ${ev.stats.tagCount} tags · ${ev.stats.tagChars}/500 chars
            </span>
            <button
              type="button"
              class="yx-btn-icon yx-copy-btn"
              data-action="seo-copy-field"
              data-payload="tags"
              aria-label="Copy tags"
              title="Copy tags"
            >${icon('copy', { size: 15 })}</button>
          </div>
        </div>
        <div class="yx-seo-tag-list">
          ${
            draft.tags.length > 0
              ? draft.tags
                  .map(
                    (tag) => `
                  <span class="yx-seo-tag-pill">
                    <span>${sanitizeText(tag)}</span>
                    <button
                      type="button"
                      class="yx-seo-tag-x"
                      data-action="seo-remove-tag"
                      data-payload="${sanitizeText(tag)}"
                      aria-label="Remove tag ${sanitizeText(tag)}"
                    >×</button>
                  </span>
                `
                  )
                  .join('')
              : '<span class="yx-seo-muted-note">No tags added yet. Click suggested tags below to add.</span>'
          }
        </div>
        <form id="yx-seo-add-tag-form" class="yx-seo-add-tag-form">
          <input
            id="yx-seo-tag-input"
            class="yx-seo-input"
            type="text"
            placeholder="Add tag and press Enter..."
            aria-label="Add tag"
          />
          <button type="submit" class="yx-btn-ghost yx-btn-sm">Add Tag</button>
        </form>

        <div class="yx-seo-suggest-wrap">
          <div class="yx-seo-suggest-head">
            <span class="yx-eyebrow">Suggested Tags</span>
            ${
              suggestions.length > 5
                ? `<button type="button" class="yx-link-quiet" data-action="seo-toggle-more-tags">${videoSeoState.showAllSuggestedTags ? 'Less' : `More (+${suggestions.length - 5})`}</button>`
                : ''
            }
          </div>
          <div class="yx-seo-tag-list">
            ${visibleSuggestions
              .map(
                (s) => `
              <button
                type="button"
                class="yx-seo-suggest-pill"
                data-action="seo-add-suggested-tag"
                data-payload="${sanitizeText(s.tag)}"
                title="Keyword score ${s.score}/100"
              >
                + ${sanitizeText(s.tag)}
                <span class="yx-seo-suggest-score" aria-hidden="true">${s.score}</span>
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    </section>
  `;

  const allExpanded = ev.groups.every((g) => videoSeoState.openGroups.has(g.id));
  const checklistHtml = `
    <section class="yx-seo-checklist-card" aria-label="15-Point Video SEO Checklist">
      <div class="yx-seo-checklist-head">
        <div class="yx-seo-checklist-title-wrap">
          <h3 class="yx-seo-checklist-title yx-stat-label-inline">${icon('list-checks', { size: 17 })}<span>15-Point Checklist</span></h3>
          <span id="yx-seo-checklist-badge" class="yx-badge ${ev.passedCount === ev.totalChecks ? 'yx-badge-good' : 'yx-badge-info'}">
            ${ev.passedCount} / ${ev.totalChecks} Passed
          </span>
        </div>
        <button
          id="yx-seo-toggle-all-btn"
          type="button"
          class="yx-link-quiet"
          data-action="seo-toggle-all-groups"
          aria-expanded="${allExpanded}"
        >
          ${allExpanded ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      <div class="yx-seo-accordion">
        ${ev.groups
          .map(
            (group) => `
          <details
            class="yx-seo-group"
            data-seo-group="${sanitizeText(group.id)}"
            ${videoSeoState.openGroups.has(group.id) ? 'open' : ''}
          >
            <summary class="yx-seo-group-summary">
              <span class="yx-seo-group-name">${sanitizeText(group.label)}</span>
              <span class="yx-badge ${group.passed === group.total ? 'yx-badge-good' : 'yx-badge-fix'}" data-seo-group-badge="${sanitizeText(group.id)}">
                ${group.passed} / ${group.total}
              </span>
            </summary>
            <div class="yx-seo-group-body" data-seo-group-body="${sanitizeText(group.id)}">
              ${renderSeoGroupRowsHtml(group.items)}
            </div>
          </details>
        `
          )
          .join('')}
      </div>

      <div class="yx-seo-pkg-footer">
        <span class="yx-seo-field-label yx-stat-label-inline">${icon('layers', { size: 15 })}<span>Packaging Signals</span></span>
        <div class="yx-seo-pkg-strip">
          <button type="button" class="yx-kw-chip yx-ot-chip ${pkg.customThumbnail ? 'is-active' : ''}" data-action="seo-toggle-pkg" data-payload="customThumbnail">
            ${pkg.customThumbnail ? '✓ Thumbnail' : 'Thumbnail'}
          </button>
          <button type="button" class="yx-kw-chip yx-ot-chip ${pkg.endScreen && String(pkg.pinnedComment || '').trim().length >= 10 ? 'is-active' : ''}" data-action="seo-toggle-pkg" data-payload="endScreen">
            ${pkg.endScreen && String(pkg.pinnedComment || '').trim().length >= 10 ? '✓ End Screen + Pin' : 'End Screen + Pin'}
          </button>
          <button type="button" class="yx-kw-chip yx-ot-chip ${pkg.captionsReady ? 'is-active' : ''}" data-action="seo-toggle-pkg" data-payload="captionsReady">
            ${pkg.captionsReady ? '✓ Captions' : 'Captions'}
          </button>
          <button type="button" class="yx-kw-chip yx-ot-chip ${pkg.cardsAdded ? 'is-active' : ''}" data-action="seo-toggle-pkg" data-payload="cardsAdded">
            ${pkg.cardsAdded ? '✓ Info Cards' : 'Info Cards'}
          </button>
        </div>
      </div>
    </section>
  `;

  return `
    ${toolbarHtml}
    ${heroHtml}
    <div class="yx-seo-workspace">
      ${editorHtml}
      ${checklistHtml}
    </div>
  `;
}

function syncVideoSeoLiveUI(container) {
  const key = getActiveSeoKey();
  const draft = getActiveSeoDraft();
  if (!draft) return;

  const ev = VideoSeoEngine.evaluate(draft);
  const circumference = 2 * Math.PI * 42;
  const dashOffset = circumference - (ev.score / 100) * circumference;
  const ringColor =
    ev.score >= 85 ? 'var(--yx-good)' : ev.score >= 65 ? 'var(--yx-fix)' : 'var(--yx-problem)';

  const ringEl = container.querySelector('#yx-seo-ring-fill');
  if (ringEl) {
    ringEl.style.stroke = ringColor;
    ringEl.style.strokeDashoffset = dashOffset.toFixed(1);
  }
  const numEl = container.querySelector('#yx-seo-score-num');
  if (numEl) numEl.textContent = String(ev.score);

  const passedEl = container.querySelector('#yx-seo-passed-text');
  if (passedEl) passedEl.textContent = `${ev.passedCount} / ${ev.totalChecks} checks passed`;

  const verdictSlot = container.querySelector('#yx-seo-verdict-slot');
  if (verdictSlot) verdictSlot.innerHTML = VerdictBadge(ev.verdict);

  const eyebrowEl = container.querySelector('#yx-seo-hero-eyebrow');
  if (eyebrowEl) eyebrowEl.textContent = ev.topFix ? 'Next SEO Fix' : 'Ready to Publish';

  const headEl = container.querySelector('#yx-seo-hero-heading');
  if (headEl) headEl.textContent = ev.topFix ? ev.topFix.fixAction : 'All 15 SEO checks passed';

  const reasonEl = container.querySelector('#yx-seo-hero-reason');
  if (reasonEl) {
    reasonEl.textContent = ev.topFix
      ? ev.topFix.reason
      : 'Title, description, chapters, tags, and packaging are publish-ready.';
  }

  const actionsEl = container.querySelector('#yx-seo-hero-actions');
  if (actionsEl) {
    actionsEl.innerHTML = renderSeoHeroActionsHtml(ev, key);
    wireSeoDelegatedButtons(actionsEl);
  }

  const titleMeta = container.querySelector('#yx-seo-title-meta');
  if (titleMeta) {
    titleMeta.className = `yx-badge ${ev.stats.titleLen >= 40 && ev.stats.titleLen <= 68 ? 'yx-badge-good' : 'yx-badge-fix'}`;
    titleMeta.textContent = `${ev.stats.titleLen} / 68 chars`;
  }

  const descMeta = container.querySelector('#yx-seo-desc-meta');
  if (descMeta) {
    const ok = ev.stats.densityPct >= 1 && ev.stats.densityPct <= 4.5 && ev.stats.exactMatches >= 2;
    descMeta.className = `yx-badge ${ok ? 'yx-badge-good' : 'yx-badge-fix'}`;
    descMeta.textContent = `${ev.stats.totalWords} words · ${ev.stats.densityPct}% density`;
  }

  const descStats = container.querySelector('#yx-seo-desc-stats');
  if (descStats) {
    descStats.innerHTML = `
      <span>${ev.stats.exactMatches} keyword mentions</span>
      <span>${ev.stats.chapterCount} chapters</span>
      <span>${ev.stats.linkCount} links</span>
      <span>${ev.stats.hashCount} hashtags</span>
    `;
  }

  const checkBadge = container.querySelector('#yx-seo-checklist-badge');
  if (checkBadge) {
    checkBadge.className = `yx-badge ${ev.passedCount === ev.totalChecks ? 'yx-badge-good' : 'yx-badge-info'}`;
    checkBadge.textContent = `${ev.passedCount} / ${ev.totalChecks} Passed`;
  }

  for (const group of ev.groups) {
    const gBadge = container.querySelector(`[data-seo-group-badge="${group.id}"]`);
    if (gBadge) {
      gBadge.className = `yx-badge ${group.passed === group.total ? 'yx-badge-good' : 'yx-badge-fix'}`;
      gBadge.textContent = `${group.passed} / ${group.total}`;
    }
    const gBody = container.querySelector(`[data-seo-group-body="${group.id}"]`);
    if (gBody) {
      gBody.innerHTML = renderSeoGroupRowsHtml(group.items);
      wireSeoDelegatedButtons(gBody);
    }
  }
}

async function openPushConfirmDialog() {
  const key = getActiveSeoKey();
  const draft = getActiveSeoDraft();
  const base = videoSeoState.baselinesById[key];
  if (!draft || videoSeoState.pushing) return;

  await refreshServerStatus();
  const { providers, demoMode } = getProviderState();
  const ev = VideoSeoEngine.evaluate(draft);
  const oldScore = base ? VideoSeoEngine.evaluate(base).score : ev.score;
  const writeReady = providers.youtube.writeScopeGranted;

  let dialog = document.getElementById('yx-seo-push-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'yx-seo-push-dialog';
    dialog.className = 'yx-push-dialog';
    dialog.setAttribute('aria-labelledby', 'yx-seo-push-title');
    document.body.appendChild(dialog);

    dialog.addEventListener('close', async () => {
      const choice = dialog.returnValue;
      dialog.returnValue = '';
      if (choice !== 'confirm') return;

      const curKey = getActiveSeoKey();
      const curDraft = getActiveSeoDraft();
      if (!curDraft) return;
      const latestState = getProviderState();

      if (!latestState.demoMode && latestState.providers.youtube.connected && !latestState.providers.youtube.writeScopeGranted) {
        const oauthRes = await YouTubeProvider.startOAuth(true);
        showToast(oauthRes.message || 'Write scope (youtube.force-ssl) required before pushing live.');
        return;
      }

      videoSeoState.pushing = true;
      try {
        const res = await YouTubeProvider.updateVideoMetadata({
          videoId: curDraft.id,
          title: curDraft.title,
          description: curDraft.description,
          tags: curDraft.tags,
          demoMode: latestState.demoMode
        });
        await refreshServerStatus();
        if (res.ok) {
          videoSeoState.baselinesById[curKey] = structuredClone(curDraft);
          videoSeoState.lastPushedAt[curKey] = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
          });
          showToast(`Pushed to YouTube (${res.mode || 'Demo Mode'}).`);
        } else {
          showToast(res.error || res.message || 'Push could not be completed.');
        }
      } catch {
        showToast('Could not reach local API server to push changes.');
      } finally {
        videoSeoState.pushing = false;
        renderStage();
      }
    });
  }

  const scopeStatusBadge = writeReady
    ? VerdictBadge({ status: 'good', text: 'Write Scope Active (youtube.force-ssl)' })
    : VerdictBadge({ status: 'fix', text: 'Write Scope Check' });

  const scopeNote = writeReady
    ? 'Google OAuth write permission is granted for live YouTube updates.'
    : demoMode
      ? 'Demo Mode simulates the push safely. Live pushes request youtube.force-ssl via PKCE.'
      : 'Live YouTube pushes require youtube.force-ssl via Google OAuth PKCE.';

  dialog.innerHTML = `
    <div class="yx-push-box">
      <div class="yx-push-head">
        <h2 id="yx-seo-push-title">Push changes to YouTube?</h2>
        ${VerdictBadge({ status: ev.score >= 85 ? 'good' : 'fix', text: `Score ${oldScore} → ${ev.score}` })}
      </div>

      <div class="yx-push-summary">
        <div class="yx-push-row">
          <span class="yx-eyebrow">Title</span>
          <strong>${sanitizeText(draft.title || '(Untitled)')}</strong>
        </div>
        <div class="yx-push-row">
          <span class="yx-eyebrow">Description &amp; Tags</span>
          <span>${ev.stats.totalWords} words · ${ev.stats.chapterCount} chapters · ${ev.stats.tagCount} tags (${ev.stats.tagChars}/500 chars)</span>
        </div>
      </div>

      <div class="yx-push-scope">
        <div class="yx-push-scope-top">
          ${scopeStatusBadge}
          ${
            !writeReady
              ? `<button type="button" id="yx-seo-grant-write" class="yx-btn-ghost yx-btn-sm">Request Write Scope</button>`
              : ''
          }
        </div>
        <p>${sanitizeText(scopeNote)}</p>
      </div>

      <form method="dialog" class="yx-push-actions">
        <button type="submit" class="yx-btn-ghost" value="cancel" autofocus>Cancel</button>
        <button type="submit" class="yx-btn-primary" value="confirm">Confirm Push</button>
      </form>
    </div>
  `;

  const grantBtn = dialog.querySelector('#yx-seo-grant-write');
  if (grantBtn) {
    grantBtn.addEventListener('click', async () => {
      const oauthRes = await YouTubeProvider.startOAuth(true);
      if (oauthRes.configured && oauthRes.authUrl) {
        window.open(oauthRes.authUrl, '_blank', 'noopener');
      }
      showToast(oauthRes.message || 'OAuth write scope (youtube.force-ssl) PKCE flow ready.');
    });
  }

  if (!dialog.open) dialog.showModal();
}

function renderIdeasView() {
  if (ideasState.loading || !ideasState.loaded) {
    return `
      <div class="yx-today-hero">${Skeleton({ lines: 3 })}</div>
      <div class="yx-ideas-grid">
        <div class="yx-card">${Skeleton({ lines: 4 })}</div>
        <div class="yx-card">${Skeleton({ lines: 4 })}</div>
      </div>
    `;
  }

  const formats = ['All', 'Long-form', 'Shorts'];
  const activePool = ideasState.items.filter((i) => !ideasState.dismissedIds.has(i.id));
  const visible = activePool
    .filter((i) => ideasState.format === 'All' || i.format === ideasState.format)
    .filter((i) => !ideasState.onlySaved || ideasState.savedIds.has(i.id))
    .sort((a, b) => b.score - a.score);

  const savedCount = activePool.filter((i) => ideasState.savedIds.has(i.id)).length;
  const dismissedCount = ideasState.dismissedIds.size;

  const toolbarHtml = `
    <section class="yx-ot-toolbar" aria-label="Daily ideas controls">
      <div class="yx-ot-filter-row">
        <div class="yx-ot-filter-group" role="group" aria-label="Format filter">
          ${formats
            .map(
              (fmt) => `
            <button
              type="button"
              class="yx-kw-chip yx-ot-chip ${ideasState.format === fmt ? 'is-active' : ''}"
              data-action="ideas-format"
              data-payload="${sanitizeText(fmt)}"
            >
              ${sanitizeText(fmt)}
            </button>
          `
            )
            .join('')}
          <button
            type="button"
            class="yx-kw-chip yx-ot-chip ${ideasState.onlySaved ? 'is-active' : ''}"
            data-action="ideas-toggle-saved"
          >
            Saved (${savedCount})
          </button>
          ${
            dismissedCount > 0
              ? `<button type="button" class="yx-link-quiet" data-action="ideas-restore-dismissed">Restore dismissed (${dismissedCount})</button>`
              : ''
          }
        </div>

        <button
          type="button"
          class="yx-btn-ghost yx-btn-sm"
          data-action="ideas-generate"
          ${ideasState.generating ? 'disabled' : ''}
        >
          ${icon('sparkles', { size: 15 })}
          <span>${ideasState.generating ? 'Generating…' : 'Generate More'}</span>
        </button>
      </div>
    </section>
  `;

  if (visible.length === 0) {
    return `
      ${toolbarHtml}
      <section class="yx-ot-empty">
        <p>No daily ideas match this filter.</p>
        <button type="button" class="yx-btn-ghost" data-action="ideas-generate">Generate More Ideas</button>
      </section>
    `;
  }

  const [hero, ...rest] = visible;
  const heroScore = Math.max(0, Math.min(100, Number(hero.score) || 0));
  const circumference = 2 * Math.PI * 42;
  const dashOffset = circumference - (heroScore / 100) * circumference;
  const ringColor =
    heroScore >= 85 ? 'var(--yx-good)' : heroScore >= 70 ? 'var(--yx-fix)' : 'var(--yx-problem)';
  const heroSaved = ideasState.savedIds.has(hero.id);
  const heroHookOpen = ideasState.openHookId === hero.id;

  const heroHtml = `
    <section class="yx-today-hero" aria-label="Top Daily Idea">
      <div class="yx-today-hero-main">
        <div class="yx-hero-score-col">
          <div class="yx-hero-ring-wrap">
            <svg class="yx-hero-ring-svg" viewBox="0 0 104 104" aria-hidden="true">
              <circle class="yx-hero-ring-track" cx="52" cy="52" r="42" />
              <circle
                class="yx-hero-ring-fill"
                cx="52"
                cy="52"
                r="42"
                style="stroke:${ringColor};stroke-dasharray:${circumference.toFixed(1)};stroke-dashoffset:${dashOffset.toFixed(1)}"
              />
            </svg>
            <div class="yx-hero-ring-center">
              <span class="yx-hero-ring-num">${heroScore}</span>
              <span class="yx-hero-ring-sub">IDEA</span>
            </div>
          </div>
          <div class="yx-hero-score-meta">
            <span class="yx-hero-score-title">${sanitizeText(hero.freshness)}</span>
            ${VerdictBadge({ status: 'good', text: `${hero.predictedViews} est` })}
          </div>
        </div>

        <div class="yx-hero-move-col">
          <div class="yx-hero-move-copy">
            <div class="yx-ot-metrics-row">
              <span class="yx-hero-eyebrow">#1 Daily Idea</span>
              ${VerdictBadge({ status: 'info', text: hero.format })}
            </div>
            <div class="yx-hero-heading-row">
              <h3 class="yx-hero-action-heading">${sanitizeText(hero.title)}</h3>
              <button
                type="button"
                class="yx-kw-star-btn ${heroSaved ? 'is-saved' : ''}"
                data-action="ideas-toggle-save"
                data-payload="${sanitizeText(hero.id)}"
                aria-label="${heroSaved ? 'Unsave idea' : 'Save idea'}"
                title="${heroSaved ? 'Saved' : 'Save'}"
              >${heroSaved ? '★' : '☆'}</button>
            </div>
            <p class="yx-hero-reason">${sanitizeText(hero.reason)}</p>
          </div>
          <button
            type="button"
            class="yx-btn-primary"
            data-action="ideas-draft-seo"
            data-payload="${sanitizeText(hero.id)}"
          >
            Draft in SEO
          </button>
        </div>
      </div>

      <div class="yx-today-hero-footer">
        <div class="yx-hero-quiet-links">
          <button
            type="button"
            class="yx-link-quiet"
            data-action="ideas-toggle-hook"
            data-payload="${sanitizeText(hero.id)}"
          >
            ${heroHookOpen ? 'Hide hook & angle' : 'Hook & angle'}
          </button>
          <span class="yx-quiet-sep" aria-hidden="true">·</span>
          <button
            type="button"
            class="yx-link-quiet"
            data-action="ideas-to-keywords"
            data-payload="${sanitizeText(hero.targetKeyword)}"
          >
            Research Keyword →
          </button>
          <span class="yx-quiet-sep" aria-hidden="true">·</span>
          <button
            type="button"
            class="yx-link-quiet"
            data-action="ideas-ask-coach"
            data-payload="${sanitizeText(hero.id)}"
          >
            Ask AI Coach →
          </button>
        </div>

        ${
          heroHookOpen
            ? `
          <div class="yx-hero-drawer yx-ot-blueprint">
            <div class="yx-ot-bp-row">
              <span class="yx-ot-bp-label">Opening Hook</span>
              <span class="yx-ot-bp-val">${sanitizeText(hero.hook)}</span>
            </div>
            <div class="yx-ot-bp-row">
              <span class="yx-ot-bp-label">Angle</span>
              <span class="yx-ot-bp-val">${sanitizeText(hero.angle)}</span>
            </div>
            <div class="yx-ot-bp-row">
              <span class="yx-ot-bp-label">Target Keyword</span>
              <span class="yx-ot-bp-val">${sanitizeText(hero.targetKeyword)}</span>
            </div>
          </div>
        `
            : ''
        }
      </div>
    </section>
  `;

  const gridHtml =
    rest.length > 0
      ? `
      <section class="yx-ideas-grid" aria-label="More Daily Ideas">
        ${rest
          .map((idea) => {
            const isSaved = ideasState.savedIds.has(idea.id);
            const hookOpen = ideasState.openHookId === idea.id;
            const scoreStatus = idea.score >= 85 ? 'good' : idea.score >= 70 ? 'fix' : 'problem';
            return `
              <article class="yx-card yx-ideas-card">
                <div class="yx-card-top">
                  <div class="yx-ot-metrics-row">
                    ${VerdictBadge({ status: scoreStatus, text: `${idea.score} / 100` })}
                    ${VerdictBadge({ status: 'info', text: idea.format })}
                  </div>
                  <span class="yx-ideas-views">${sanitizeText(`${idea.predictedViews} est`)}</span>
                </div>

                <h4 class="yx-ideas-title">${sanitizeText(idea.title)}</h4>
                <p class="yx-ot-why">${sanitizeText(idea.reason)}</p>

                ${
                  hookOpen
                    ? `
                  <div class="yx-hero-drawer yx-ot-blueprint">
                    <div class="yx-ot-bp-row">
                      <span class="yx-ot-bp-label">Hook</span>
                      <span class="yx-ot-bp-val">${sanitizeText(idea.hook)}</span>
                    </div>
                    <div class="yx-ot-bp-row">
                      <span class="yx-ot-bp-label">Keyword</span>
                      <span class="yx-ot-bp-val">${sanitizeText(idea.targetKeyword)}</span>
                    </div>
                  </div>
                `
                    : ''
                }

                <div class="yx-ot-card-footer">
                  <div class="yx-ot-filter-group">
                    <button
                      type="button"
                      class="yx-btn-ghost yx-btn-sm"
                      data-action="ideas-draft-seo"
                      data-payload="${sanitizeText(idea.id)}"
                    >
                      Use Idea
                    </button>
                    <button
                      type="button"
                      class="yx-link-quiet"
                      data-action="ideas-toggle-hook"
                      data-payload="${sanitizeText(idea.id)}"
                    >
                      ${hookOpen ? 'Hide hook' : 'Hook'}
                    </button>
                  </div>
                  <div class="yx-ot-filter-group">
                    <button
                      type="button"
                      class="yx-link-quiet"
                      data-action="ideas-toggle-save"
                      data-payload="${sanitizeText(idea.id)}"
                    >
                      ${isSaved ? 'Saved ★' : 'Save'}
                    </button>
                    <button
                      type="button"
                      class="yx-link-quiet"
                      data-action="ideas-dismiss"
                      data-payload="${sanitizeText(idea.id)}"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </article>
            `;
          })
          .join('')}
      </section>
    `
      : '';

  return `
    ${toolbarHtml}
    ${heroHtml}
    ${gridHtml}
  `;
}

function renderAiCoachView() {
  if (coachState.loading || !coachState.loaded) {
    return `
      <div class="yx-coach-view">
        <div class="yx-coach-quick-grid">
          <div class="yx-card">${Skeleton({ lines: 2 })}</div>
          <div class="yx-card">${Skeleton({ lines: 2 })}</div>
          <div class="yx-card">${Skeleton({ lines: 2 })}</div>
        </div>
        <div class="yx-card">${Skeleton({ lines: 6 })}</div>
      </div>
    `;
  }

  const ctx = coachState.channelContext || {
    handle: '@creatorlab',
    score: 86,
    vph: 418,
    views7d: '174.2K',
    subsDelta7d: '+1,140',
    ctr: '6.4%',
    avd: '07:42',
    videos: []
  };

  const quickActions = [
    {
      id: 'audit',
      metric: `${ctx.score} / 100`,
      verdict: {
        status: ctx.score >= 80 ? 'good' : ctx.score >= 60 ? 'fix' : 'problem',
        text: ctx.score >= 80 ? 'Strong Health' : ctx.score >= 60 ? 'Needs Polish' : 'At Risk'
      },
      action: 'Run Channel Audit',
      prompt: 'Run a full channel audit using my analytics and recent videos.'
    },
    {
      id: 'flop',
      metric: '3.4% CTR',
      verdict: { status: 'problem', text: 'CTR Drop' },
      action: 'Diagnose Flop',
      prompt: 'Diagnose why MCP Server Guide flopped at 3.4% CTR and give exact fixes.'
    },
    {
      id: 'plan',
      metric: '2 / 3 Uploads',
      verdict: { status: 'fix', text: '1 Left' },
      action: 'Build 4-Week Plan',
      prompt: 'Create a 4-week upload plan grounded in my winning videos.'
    }
  ];

  const videoWord = ctx.videos.length === 1 ? 'video' : 'videos';
  const topBarHtml = `
    <section class="yx-coach-topbar" aria-label="Channel context and answer depth">
      <button
        type="button"
        class="yx-kw-chip yx-ot-chip ${coachState.contextOpen ? 'is-active' : ''}"
        data-action="coach-toggle-context"
      >
        ${icon('radio', { size: 15 })}
        <span>${sanitizeText(`${ctx.handle} · ${ctx.score} Score · Based on ${ctx.videos.length} ${videoWord}`)}</span>
      </button>

      <div class="yx-ot-filter-group">
        <div class="yx-ot-filter-group" role="group" aria-label="Answer depth">
          <button
            type="button"
            class="yx-kw-chip yx-ot-chip ${coachState.mode === 'fast' ? 'is-active' : ''}"
            data-action="coach-mode"
            data-payload="fast"
          >
            Fast
          </button>
          <button
            type="button"
            class="yx-kw-chip yx-ot-chip ${coachState.mode === 'deep' ? 'is-active' : ''}"
            data-action="coach-mode"
            data-payload="deep"
          >
            Deep
          </button>
        </div>
        ${
          coachState.messages.length > 1
            ? `<button type="button" class="yx-link-quiet yx-coach-clear-btn" data-action="coach-clear">Clear</button>`
            : ''
        }
      </div>
    </section>
  `;

  const contextDrawerHtml = coachState.contextOpen
    ? `
      <section class="yx-hero-drawer yx-coach-ctx-drawer" aria-label="Channel summary">
        <div class="yx-coach-ctx-metrics">
          <span><strong>Views (7d):</strong> ${sanitizeText(ctx.views7d)}</span>
          <span><strong>Subs (7d):</strong> ${sanitizeText(ctx.subsDelta7d)}</span>
          <span><strong>CTR:</strong> ${sanitizeText(ctx.ctr)}</span>
          <span><strong>AVD:</strong> ${sanitizeText(ctx.avd)}</span>
          <span><strong>Live Velocity:</strong> ${sanitizeText(`${ctx.vph} VPH`)}</span>
        </div>
        ${
          ctx.videos.length
            ? `<div class="yx-coach-ctx-videos">
                ${ctx.videos
                  .map(
                    (v) =>
                      `<span class="yx-seo-tag-pill">${sanitizeText(`${v.title} (${v.views} · ${v.status})`)}</span>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </section>
    `
    : '';

  const quickGridHtml = `
    <section class="yx-coach-quick-grid" aria-label="Quick Coach Actions">
      ${quickActions
        .map(
          (qa) => `
        <button
          type="button"
          class="yx-kpi-tile yx-coach-quick-btn"
          data-action="coach-quick"
          data-payload="${sanitizeText(qa.prompt)}"
          ${coachState.thinking ? 'disabled' : ''}
        >
          <div class="yx-coach-quick-top">
            <strong class="yx-coach-quick-metric">${sanitizeText(qa.metric)}</strong>
            ${VerdictBadge(qa.verdict)}
          </div>
          <span class="yx-coach-quick-action">${sanitizeText(qa.action)}</span>
        </button>
      `
        )
        .join('')}
    </section>
  `;

  const threadHtml = coachState.messages
    .map((msg) => {
      if (msg.role === 'user') {
        return `
          <div class="yx-coach-msg yx-coach-msg-user">
            <div class="yx-coach-bubble yx-coach-bubble-user">${sanitizeText(msg.text)}</div>
          </div>
        `;
      }
      const modeLabel = msg.llmMode === 'deep' ? 'Deep analysis' : 'Quick answer';
      return `
        <div class="yx-coach-msg yx-coach-msg-ai">
          <div class="yx-coach-bubble yx-coach-bubble-ai">
            <div class="yx-coach-msg-head">
              ${VerdictBadge({
                status: msg.llmMode === 'deep' ? 'info' : 'good',
                text: modeLabel
              })}
              <strong class="yx-coach-headline">${sanitizeText(msg.headline)}</strong>
            </div>
            <ul class="yx-coach-bullets">
              ${(msg.bullets || []).map((b) => `<li>${sanitizeText(b)}</li>`).join('')}
            </ul>
            ${
              msg.nextRoute && msg.nextLabel
                ? `
              <div class="yx-coach-msg-foot">
                <button
                  type="button"
                  class="yx-link-quiet"
                  data-action="coach-follow-route"
                  data-payload="${sanitizeText(msg.nextRoute)}"
                >
                  ${sanitizeText(msg.nextLabel)}
                </button>
              </div>
            `
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  const thinkingLabel = coachState.mode === 'deep' ? 'Deep analysis' : 'Quick answer';
  const thinkingHtml = coachState.thinking
    ? `
      <div class="yx-coach-msg yx-coach-msg-ai">
        <div class="yx-coach-bubble yx-coach-bubble-ai">
          <span class="yx-eyebrow">${icon('bot', { size: 15 })}<span>Thinking (${thinkingLabel})…</span></span>
        </div>
      </div>
    `
    : '';

  const chatCardHtml = `
    <section class="yx-coach-card" aria-label="AI Coach Chat">
      <div id="yx-coach-thread" class="yx-coach-thread">
        ${threadHtml}
        ${thinkingHtml}
      </div>

      <form id="yx-coach-form" class="yx-coach-form">
        <input
          id="yx-coach-input"
          class="yx-kw-input"
          type="text"
          placeholder="Ask AI Coach about hooks, CTR drops, or your next upload..."
          aria-label="Message AI Coach"
          ${coachState.thinking ? 'disabled' : ''}
        />
        <button
          type="submit"
          class="yx-btn-primary"
          ${coachState.thinking ? 'disabled' : ''}
        >
          ${icon('send', { size: 15 })}
          <span>Ask Coach</span>
        </button>
      </form>
    </section>
  `;

  return `
    <div class="yx-coach-view">
      ${topBarHtml}
      ${contextDrawerHtml}
      ${quickGridHtml}
      ${chatCardHtml}
    </div>
  `;
}

function renderCompetitorsView() {
  if (competitorsState.loading || !competitorsState.loaded) {
    return `
      <div class="yx-kw-kpi-strip">
        <div class="yx-card">${Skeleton({ lines: 3 })}</div>
        <div class="yx-card">${Skeleton({ lines: 3 })}</div>
        <div class="yx-card">${Skeleton({ lines: 3 })}</div>
      </div>
      <div class="yx-card">${Skeleton({ lines: 6 })}</div>
    `;
  }

  const own = CompetitorsAdapter.getOwnBenchmark();
  const list = [...competitorsState.items].sort((a, b) => {
    if (competitorsState.sortBy === 'vphNum') return b.vphNum - a.vphNum;
    if (competitorsState.sortBy === 'subsNum') return b.subsNum - a.subsNum;
    return b.views30dNum - a.views30dNum;
  });

  const summary = CompetitorsAdapter.computePostingSummary(list);
  const sortLabels = {
    views30dNum: 'Sort: 30d Views ↓',
    vphNum: 'Sort: Avg VPH ↓',
    subsNum: 'Sort: Subs ↓'
  };

  const quickSuggestions = ['@siliconlab', '@promptcraft', '@buildwithai']
    .filter((h) => !isChannelTracked(h))
    .slice(0, 2);

  const toolbarHtml = `
    <section class="yx-kw-toolbar" aria-label="Competitor controls">
      <form id="yx-comp-add-form" class="yx-kw-search-form">
        <input
          id="yx-comp-input"
          class="yx-kw-input"
          type="text"
          placeholder="Add channel @handle or name (e.g. @siliconlab)..."
          aria-label="Add competitor handle"
        />
        <button type="submit" class="yx-btn-primary">
          ${icon('plus', { size: 16 })}
          <span>Add Competitor</span>
        </button>
      </form>

      <div class="yx-kw-chips-row">
        <div class="yx-kw-chips">
          ${quickSuggestions
            .map(
              (h) => `
            <button
              type="button"
              class="yx-kw-chip"
              data-action="comp-quick-add"
              data-payload="${sanitizeText(h)}"
            >
              + ${sanitizeText(h)}
            </button>
          `
            )
            .join('')}
          <button
            type="button"
            class="yx-link-quiet"
            data-action="nav-route"
            data-payload="similar-channels"
          >
            Similar Channels →
          </button>
        </div>

        <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="comp-toggle-sort">
          ${sanitizeText(sortLabels[competitorsState.sortBy] || 'Sort: 30d Views ↓')}
        </button>
      </div>
    </section>
  `;

  const kpiStripHtml = `
    <section class="yx-kw-kpi-strip" aria-label="Channel benchmark summary">
      <div class="yx-kpi-tile yx-kw-stat-tile">
        <div class="yx-kpi-tile-top">
          <span class="yx-kpi-tile-label">YOUR CHANNEL (${sanitizeText(own.handle)})</span>
          ${VerdictBadge({ status: 'info', text: own.cadence })}
        </div>
        <div class="yx-kpi-tile-bottom">
          <strong class="yx-kpi-tile-val">${sanitizeText(own.views30d)} <span class="yx-comp-submetric">/ 30d</span></strong>
          ${VerdictBadge({ status: 'good', text: own.avgVph })}
        </div>
      </div>

      <div class="yx-kpi-tile yx-kw-stat-tile">
        <div class="yx-kpi-tile-top">
          <span class="yx-kpi-tile-label">COMPETITOR AVG (${list.length} TRACKED)</span>
          ${VerdictBadge({ status: summary.vphDeltaStatus, text: summary.vphDeltaText })}
        </div>
        <div class="yx-kpi-tile-bottom">
          <strong class="yx-kpi-tile-val">${sanitizeText(summary.avgViewsText)} <span class="yx-comp-submetric">/ 30d</span></strong>
          <span class="yx-comp-submetric">${sanitizeText(summary.avgVphText)}</span>
        </div>
      </div>

      <div class="yx-kpi-tile yx-kw-stat-tile">
        <div class="yx-kpi-tile-top">
          <span class="yx-kpi-tile-label">BEST POSTING WINDOW</span>
          ${VerdictBadge({ status: 'good', text: 'Peak Overlap' })}
        </div>
        <div class="yx-kpi-tile-bottom">
          <strong class="yx-comp-window-val">${sanitizeText(summary.bestWindow)}</strong>
        </div>
      </div>
    </section>
  `;

  const ownRowHtml = `
    <tr class="yx-comp-own-row">
      <td>
        <div class="yx-comp-ch-cell">
          <strong>${sanitizeText(own.name)}</strong>
          <span class="yx-comp-handle">${sanitizeText(own.handle)} ${VerdictBadge({ status: 'info', text: 'You' })}</span>
        </div>
      </td>
      <td>${sanitizeText(own.subs)}</td>
      <td><strong>${sanitizeText(own.views30d)}</strong></td>
      <td>${VerdictBadge({ status: 'good', text: own.avgVph })}</td>
      <td>${sanitizeText(own.cadence)}</td>
      <td>${sanitizeText(own.postingTimes)}</td>
      <td class="yx-comp-topvid-cell">${sanitizeText(`${own.topVideo} (${own.topVideoViews})`)}</td>
      <td><span class="yx-comp-handle">Baseline</span></td>
    </tr>
  `;

  const compRowsHtml = list
    .map((c) => {
      const vphStatus = c.vphNum > own.vphNum * 1.25 ? 'fix' : 'good';
      const inspected = competitorsState.inspectedId === c.id;
      return `
        <tr>
          <td>
            <div class="yx-comp-ch-cell">
              <strong>${sanitizeText(c.name)}</strong>
              <span class="yx-comp-handle">${sanitizeText(`${c.handle} · ${c.niche}`)}</span>
            </div>
          </td>
          <td>${sanitizeText(c.subs)}</td>
          <td><strong>${sanitizeText(c.views30d)}</strong></td>
          <td>${VerdictBadge({ status: vphStatus, text: c.avgVph })}</td>
          <td>${sanitizeText(c.cadence)}</td>
          <td>${sanitizeText(c.postingTimes)}</td>
          <td class="yx-comp-topvid-cell">${sanitizeText(`${c.topVideo} (${c.topVideoViews})`)}</td>
          <td>
            <div class="yx-kw-row-actions">
              <button
                type="button"
                class="yx-btn-ghost yx-btn-sm"
                data-action="comp-inspect"
                data-payload="${sanitizeText(c.id)}"
              >
                ${inspected ? 'Hide' : 'Inspect'}
              </button>
              <button
                type="button"
                class="yx-btn-icon yx-comp-remove-btn"
                data-action="comp-remove"
                data-payload="${sanitizeText(c.id)}"
                aria-label="Remove ${sanitizeText(c.name)}"
                title="Remove competitor"
              >${icon('x', { size: 14 })}</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const inspectedItem = list.find((c) => c.id === competitorsState.inspectedId);
  const inspectedDrawerHtml = inspectedItem
    ? `
      <div class="yx-hero-drawer yx-ot-blueprint">
        <div class="yx-ot-bp-row">
          <span class="yx-ot-bp-label">Channel</span>
          <span class="yx-ot-bp-val">${sanitizeText(`${inspectedItem.name} (${inspectedItem.handle}) · ${inspectedItem.subsDelta}`)}</span>
        </div>
        <div class="yx-ot-bp-row">
          <span class="yx-ot-bp-label">Why they win</span>
          <span class="yx-ot-bp-val">${sanitizeText(inspectedItem.whyAhead)}</span>
        </div>
        <div class="yx-ot-bp-row">
          <span class="yx-ot-bp-label">Top Hit</span>
          <span class="yx-ot-bp-val">${sanitizeText(`${inspectedItem.topVideo} · ${inspectedItem.topVideoViews} (${inspectedItem.topMultiplier})`)}</span>
        </div>
        <div class="yx-ot-bp-actions yx-ot-filter-group">
          <button
            type="button"
            class="yx-link-quiet"
            data-action="comp-to-keywords"
            data-payload="${sanitizeText(inspectedItem.topicKeyword)}"
          >
            Research Topic →
          </button>
          <span class="yx-quiet-sep" aria-hidden="true">·</span>
          <button
            type="button"
            class="yx-link-quiet"
            data-action="comp-ask-coach"
            data-payload="${sanitizeText(inspectedItem.handle)}"
          >
            Ask AI Coach →
          </button>
        </div>
      </div>
    `
    : '';

  const tableCardHtml = `
    <section class="yx-kw-table-card" aria-label="Side-by-side competitor comparison">
      ${
        list.length === 0
          ? `<div class="yx-kw-empty">No competitors tracked yet. Add a channel above or pick from Similar Channels.</div>`
          : DataTable({
              caption: 'Competitor channel comparison',
              columns: ['Channel', 'Subs', '30d Views', 'Avg VPH', 'Cadence', 'Posting Times', 'Top Video', 'Actions'],
              rowsHtml: `${ownRowHtml}${compRowsHtml}`
            })
      }
      ${inspectedDrawerHtml}
    </section>
  `;

  return `
    ${toolbarHtml}
    ${kpiStripHtml}
    ${tableCardHtml}
  `;
}

function renderSimilarChannelsView() {
  if (similarState.loading || !similarState.loaded) {
    return `
      <div class="yx-today-hero">${Skeleton({ lines: 3 })}</div>
      <div class="yx-ot-grid">
        <div class="yx-card">${Skeleton({ lines: 4 })}</div>
        <div class="yx-card">${Skeleton({ lines: 4 })}</div>
      </div>
    `;
  }

  const tiers = ['All', 'Peer', 'Aspirational'];
  const niches = ['All', 'AI Engineering', 'Coding Tools', 'Local AI'];
  const q = similarState.query.trim().toLowerCase();

  const visible = similarState.items
    .filter((ch) => similarState.tier === 'All' || ch.tier === similarState.tier)
    .filter((ch) => similarState.niche === 'All' || ch.niche === similarState.niche)
    .filter((ch) => {
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.handle.toLowerCase().includes(q) ||
        ch.sharedTopics.some((t) => t.toLowerCase().includes(q))
      );
    })
    .sort((a, b) =>
      similarState.sortBy === 'vphNum' ? b.vphNum - a.vphNum : b.matchScore - a.matchScore
    );

  const toolbarHtml = `
    <section class="yx-kw-toolbar" aria-label="Similar channels filters">
      <form id="yx-sim-search-form" class="yx-kw-search-form">
        <input
          id="yx-sim-input"
          class="yx-kw-input"
          type="text"
          value="${sanitizeText(similarState.query)}"
          placeholder="Filter by topic or channel (e.g. local, MCP, @siliconlab)..."
          aria-label="Filter similar channels"
        />
        <button type="submit" class="yx-btn-ghost">Filter</button>
      </form>

      <div class="yx-ot-filter-row">
        <div class="yx-ot-filter-group">
          ${tiers
            .map(
              (tier) => `
            <button
              type="button"
              class="yx-kw-chip yx-ot-chip ${similarState.tier === tier ? 'is-active' : ''}"
              data-action="sim-tier"
              data-payload="${sanitizeText(tier)}"
            >
              ${sanitizeText(tier === 'All' ? 'All Sizes' : tier)}
            </button>
          `
            )
            .join('')}
          ${niches
            .map(
              (niche) => `
            <button
              type="button"
              class="yx-kw-chip yx-ot-chip ${similarState.niche === niche ? 'is-active' : ''}"
              data-action="sim-niche"
              data-payload="${sanitizeText(niche)}"
            >
              ${sanitizeText(niche)}
            </button>
          `
            )
            .join('')}
        </div>

        <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="sim-toggle-sort">
          ${similarState.sortBy === 'vphNum' ? 'Sort: Avg VPH ↓' : 'Sort: Match % ↓'}
        </button>
      </div>
    </section>
  `;

  if (visible.length === 0) {
    return `
      ${toolbarHtml}
      <section class="yx-ot-empty">
        <p>No similar channels match these filters.</p>
        <button type="button" class="yx-btn-ghost" data-action="sim-reset">Reset Filters</button>
      </section>
    `;
  }

  const [hero, ...rest] = visible;
  const heroTracked = isChannelTracked(hero.handle);
  const circumference = 2 * Math.PI * 42;
  const dashOffset = circumference - (hero.matchScore / 100) * circumference;

  const heroHtml = `
    <section class="yx-today-hero" aria-label="Top Similar Channel">
      <div class="yx-today-hero-main">
        <div class="yx-hero-score-col">
          <div class="yx-hero-ring-wrap">
            <svg class="yx-hero-ring-svg" viewBox="0 0 104 104" aria-hidden="true">
              <circle class="yx-hero-ring-track" cx="52" cy="52" r="42" />
              <circle
                class="yx-hero-ring-fill"
                cx="52"
                cy="52"
                r="42"
                style="stroke:var(--yx-good);stroke-dasharray:${circumference.toFixed(1)};stroke-dashoffset:${dashOffset.toFixed(1)}"
              />
            </svg>
            <div class="yx-hero-ring-center">
              <span class="yx-hero-ring-num">${hero.matchScore}%</span>
              <span class="yx-hero-ring-sub">MATCH</span>
            </div>
          </div>
          <div class="yx-hero-score-meta">
            <span class="yx-hero-score-title">${sanitizeText(hero.niche)}</span>
            ${VerdictBadge({ status: 'info', text: `${hero.tier} Size` })}
          </div>
        </div>

        <div class="yx-hero-move-col">
          <div class="yx-hero-move-copy">
            <span class="yx-hero-eyebrow">#1 Audience Match</span>
            <h3 class="yx-hero-action-heading">${sanitizeText(`${hero.name} (${hero.handle})`)}</h3>
            <div class="yx-ot-metrics-row">
              <strong>${sanitizeText(`${hero.subs} subs`)}</strong>
              <span>${sanitizeText(`${hero.views30d} / 30d`)}</span>
              ${VerdictBadge({ status: 'good', text: hero.avgVph })}
              <span>${sanitizeText(hero.cadence)}</span>
              <span>${sanitizeText(hero.postingTimes)}</span>
            </div>
            <p class="yx-hero-reason">${sanitizeText(hero.matchReason)}</p>
            <div class="yx-sim-topics">
              ${hero.sharedTopics.map((t) => `<span class="yx-seo-tag-pill">${sanitizeText(t)}</span>`).join('')}
            </div>
          </div>

          <button
            type="button"
            class="yx-btn-primary"
            data-action="${heroTracked ? 'sim-to-competitors' : 'sim-track'}"
            data-payload="${sanitizeText(hero.id)}"
          >
            ${heroTracked ? 'Compare Now' : 'Track Competitor'}
          </button>
        </div>
      </div>
    </section>
  `;

  const gridHtml =
    rest.length > 0
      ? `
      <section class="yx-ot-grid" aria-label="Similar Channels List">
        ${rest
          .map((ch) => {
            const tracked = isChannelTracked(ch.handle);
            return `
              <article class="yx-card yx-ot-card">
                <div class="yx-card-top">
                  <div class="yx-ot-metrics-row">
                    ${VerdictBadge({ status: 'good', text: `${ch.matchScore}% Match` })}
                    ${VerdictBadge({ status: 'info', text: ch.tier })}
                  </div>
                  <span class="yx-ot-submeta">${sanitizeText(ch.niche)}</span>
                </div>

                <div>
                  <h4 class="yx-ideas-title">${sanitizeText(ch.name)}</h4>
                  <span class="yx-comp-handle">${sanitizeText(`${ch.handle} · ${ch.subs} subs · ${ch.views30d} / 30d`)}</span>
                </div>

                <div class="yx-ot-metrics-row">
                  ${VerdictBadge({ status: 'good', text: ch.avgVph })}
                  <span>${sanitizeText(ch.cadence)}</span>
                  <span>${sanitizeText(ch.postingTimes)}</span>
                </div>

                <p class="yx-ot-why"><strong>Top hit:</strong> ${sanitizeText(`${ch.topVideo} (${ch.topVideoViews})`)}</p>
                <p class="yx-ot-why">${sanitizeText(ch.matchReason)}</p>

                <div class="yx-ot-card-footer">
                  <button
                    type="button"
                    class="yx-btn-ghost yx-btn-sm"
                    data-action="${tracked ? 'sim-to-competitors' : 'sim-track'}"
                    data-payload="${sanitizeText(ch.id)}"
                  >
                    ${tracked ? 'Tracking ✓' : 'Track Competitor'}
                  </button>
                  <button
                    type="button"
                    class="yx-link-quiet"
                    data-action="sim-to-keywords"
                    data-payload="${sanitizeText(ch.topicKeyword)}"
                  >
                    Research Topic →
                  </button>
                </div>
              </article>
            `;
          })
          .join('')}
      </section>
    `
      : '';

  return `
    ${toolbarHtml}
    ${heroHtml}
    ${gridHtml}
  `;
}

function thumbBarClass(score) {
  const n = Number(score) || 0;
  if (n >= 80) return 'is-good';
  if (n >= 65) return 'is-fix';
  return 'is-problem';
}

function renderThumbnailsView() {
  if (thumbnailsState.loading || !thumbnailsState.loaded) {
    return `
      <div class="yx-card">${Skeleton({ lines: 4 })}</div>
      <div class="yx-card">${Skeleton({ lines: 6 })}</div>
    `;
  }

  const active = getActiveThumbnail();
  const styles = ThumbnailsAdapter.STYLES;

  const toolbarHtml = `
    <section class="yx-kw-toolbar" aria-label="Thumbnail studio controls">
      <form id="yx-thumb-gen-form" class="yx-kw-search-form">
        <input
          id="yx-thumb-prompt-input"
          class="yx-kw-input"
          type="text"
          value="${sanitizeText(thumbnailsState.prompt)}"
          placeholder="Video title or visual prompt (e.g. Local AI Coding Agents)..."
          aria-label="Video title or thumbnail prompt"
        />
        <button type="submit" class="yx-btn-primary" ${thumbnailsState.busy ? 'disabled' : ''}>
          ${icon('sparkles', { size: 16 })}
          <span>${thumbnailsState.busy ? 'Working...' : 'Generate Thumbnail'}</span>
        </button>
      </form>

      <div class="yx-kw-chips-row">
        <div class="yx-kw-chips">
          ${styles
            .map(
              (s) => `
            <button
              type="button"
              class="yx-kw-chip ${thumbnailsState.styleId === s.id ? 'is-active' : ''}"
              data-action="thumb-style"
              data-payload="${sanitizeText(s.id)}"
            >
              ${sanitizeText(s.label)}
            </button>
          `
            )
            .join('')}
        </div>

        <div class="yx-thumb-upload-actions">
          <input id="yx-thumb-file-input" type="file" accept="image/*" hidden />
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="thumb-pick-upload">
            ${icon('upload', { size: 14 })}
            <span>Upload Image</span>
          </button>
          <button type="button" class="yx-link-quiet" data-action="thumb-score-sample">
            Score Sample Draft
          </button>
        </div>
      </div>
    </section>
  `;

  if (!active) return toolbarHtml;

  const inCompare = thumbnailsState.compareIds.includes(active.id);
  const s = active.scores || { overall: 82, contrast: 84, face: 74, textSize: 82, clutter: 79 };
  const fixes = Array.isArray(active.fixes) ? active.fixes.slice(0, 3) : [];
  const subMetrics = [
    { label: 'Contrast', val: s.contrast },
    { label: 'Face / Focus', val: s.face },
    { label: 'Text Size', val: s.textSize },
    { label: 'Clutter', val: s.clutter }
  ];

  const heroHtml = `
    <section class="yx-card yx-thumb-hero" aria-label="Active thumbnail studio">
      <div class="yx-thumb-hero-top">
        <div class="yx-thumb-hero-visual">
          <div id="yx-thumb-dropzone" class="yx-thumb-stage" tabindex="0" aria-label="Thumbnail canvas preview and upload dropzone">
            <img
              src="${sanitizeText(active.imageUrl)}"
              alt="${sanitizeText(active.title || 'Generated thumbnail preview')}"
              class="yx-thumb-stage-img"
            />
            <div class="yx-thumb-stage-overlay">
              <span class="yx-badge yx-badge-info">${sanitizeText(active.versionLabel)}</span>
              <span class="yx-badge ${s.overall >= 80 ? 'yx-badge-good' : s.overall >= 65 ? 'yx-badge-fix' : 'yx-badge-problem'}">
                Est. ${sanitizeText(String(active.estCtr || 6.4))}% CTR
              </span>
            </div>
            <span class="yx-thumb-drop-hint">Drop PNG/JPG here to score</span>
          </div>

          <div class="yx-thumb-strip" aria-label="Generated and uploaded iterations">
            ${thumbnailsState.items
              .slice(0, 6)
              .map(
                (item) => `
              <button
                type="button"
                class="yx-thumb-strip-item ${item.id === active.id ? 'is-active' : ''}"
                data-action="thumb-select"
                data-payload="${sanitizeText(item.id)}"
                title="${sanitizeText(item.versionLabel)}"
              >
                <img src="${sanitizeText(item.imageUrl)}" alt="${sanitizeText(item.versionLabel)}" />
                <span class="yx-thumb-strip-meta">
                  <span>${sanitizeText(item.versionLabel.split(' · ')[0])}</span>
                  <strong>${Number(item.scores?.overall || 0)}</strong>
                </span>
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="yx-thumb-hero-audit">
          <div class="yx-thumb-audit-top">
            ${ScoreMeter({
              score: s.overall,
              label: 'Thumbnail Score',
              delta: `Est. ${active.estCtr || 6.4}% CTR`
            })}
            <div class="yx-thumb-audit-actions">
              <button
                type="button"
                class="yx-btn-ghost yx-btn-sm"
                data-action="thumb-toggle-compare"
                data-payload="${sanitizeText(active.id)}"
              >
                ${inCompare ? `In Compare (${thumbnailsState.compareIds.length}/3) ✓` : `Add to Compare (${thumbnailsState.compareIds.length}/3)`}
              </button>
              <button
                type="button"
                class="yx-link-quiet"
                data-action="thumb-send-to-seo"
                data-payload="${sanitizeText(active.id)}"
              >
                Use in Video SEO →
              </button>
            </div>
          </div>

          <div class="yx-thumb-subscores" aria-label="4-part thumbnail scorecard">
            ${subMetrics
              .map(
                (m) => `
              <div class="yx-thumb-subscore">
                <div class="yx-thumb-subscore-head">
                  <span>${sanitizeText(m.label)}</span>
                  <strong>${Number(m.val)}/100</strong>
                </div>
                <div class="yx-thumb-bar-track">
                  <div class="yx-thumb-bar-fill ${thumbBarClass(m.val)}" style="width:${Number(m.val)}%"></div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="yx-thumb-hero-bottom">
        <div class="yx-thumb-refine-panel">
          <span class="yx-eyebrow">${icon('wand-2', { size: 15 })} QUICK REFINE</span>
          <form id="yx-thumb-refine-form" class="yx-thumb-refine-form">
            <input
              id="yx-thumb-refine-input"
              class="yx-kw-input"
              type="text"
              value="${sanitizeText(thumbnailsState.refineText)}"
              placeholder="Refine this thumbnail (e.g. boost contrast, bigger text)..."
              aria-label="Refine thumbnail instruction"
            />
            <button type="submit" class="yx-btn-ghost yx-btn-sm" ${thumbnailsState.busy ? 'disabled' : ''}>
              ${icon('wand-2', { size: 15 })}
              <span>Refine</span>
            </button>
          </form>

          <div class="yx-thumb-refine-chips" aria-label="Quick refine tweaks">
            <button type="button" class="yx-kw-chip" data-action="thumb-quick-refine" data-payload="contrastBoost">Boost contrast</button>
            <button type="button" class="yx-kw-chip" data-action="thumb-quick-refine" data-payload="faceZoom">Zoom face</button>
            <button type="button" class="yx-kw-chip" data-action="thumb-quick-refine" data-payload="textScale">Bigger text</button>
            <button type="button" class="yx-kw-chip" data-action="thumb-quick-refine" data-payload="declutter">Declutter</button>
          </div>
        </div>

        <div class="yx-thumb-fixes-wrap">
          <span class="yx-eyebrow">${icon('target', { size: 15 })} TOP 3 FIXES</span>
          <div class="yx-thumb-fixes">
            ${fixes
              .map(
                (f) => `
              <div class="yx-thumb-fix-row ${f.done ? 'is-done' : ''}">
                <div class="yx-thumb-fix-copy">
                  ${VerdictBadge({ status: f.score >= 80 ? 'good' : f.score >= 65 ? 'fix' : 'problem', text: f.metric })}
                  <span class="yx-thumb-fix-text">${sanitizeText(f.fixText)}</span>
                </div>
                ${
                  f.done
                    ? VerdictBadge({ status: 'good', text: 'Done' })
                    : `<button
                        type="button"
                        class="yx-btn-ghost yx-btn-sm"
                        data-action="thumb-apply-fix"
                        data-payload="${sanitizeText(f.refineKey)}"
                        ${thumbnailsState.busy ? 'disabled' : ''}
                      >
                        Apply Fix
                      </button>`
                }
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    </section>
  `;

  let workspaceBody = '';

  if (thumbnailsState.activeTab === 'previews') {
    const surfaceCls = thumbnailsState.previewTheme === 'light' ? 'yx-yt-surface-light' : 'yx-yt-surface-dark';
    const smallScore = Math.round((s.textSize + s.contrast) / 2);
    workspaceBody = `
      <div class="yx-thumb-yt-head">
        <div class="yx-thumb-yt-verdict">
          ${VerdictBadge({
            status: smallScore >= 80 ? 'good' : 'fix',
            text: smallScore >= 80 ? 'Readable at 168px Sidebar' : 'Text Small at 168px Sidebar'
          })}
          <span class="yx-ot-submeta">Check how title and badge look on 4 YouTube screens.</span>
        </div>
        <div class="yx-kw-chips">
          <button
            type="button"
            class="yx-kw-chip ${thumbnailsState.previewTheme === 'dark' ? 'is-active' : ''}"
            data-action="thumb-yt-theme"
            data-payload="dark"
          >
            YT Dark
          </button>
          <button
            type="button"
            class="yx-kw-chip ${thumbnailsState.previewTheme === 'light' ? 'is-active' : ''}"
            data-action="thumb-yt-theme"
            data-payload="light"
          >
            YT Light
          </button>
        </div>
      </div>

      <div class="yx-thumb-yt-grid">
        <div class="yx-yt-mock ${surfaceCls}">
          <span class="yx-yt-surface-label">1. DESKTOP HOME FEED</span>
          <div class="yx-yt-card-desktop">
            <div class="yx-yt-frame-16x9">
              <img src="${sanitizeText(active.imageUrl)}" alt="Desktop Home preview" />
              <span class="yx-yt-duration">14:22</span>
            </div>
            <div class="yx-yt-meta-row">
              <span class="yx-yt-avatar">CL</span>
              <div class="yx-yt-text-col">
                <strong>${sanitizeText(active.title || thumbnailsState.prompt)}</strong>
                <span>CreatorLab · 142K views · 6 hours ago</span>
              </div>
            </div>
          </div>
        </div>

        <div class="yx-yt-mock ${surfaceCls}">
          <span class="yx-yt-surface-label">2. MOBILE FEED</span>
          <div class="yx-yt-card-mobile">
            <div class="yx-yt-frame-16x9">
              <img src="${sanitizeText(active.imageUrl)}" alt="Mobile Feed preview" />
              <span class="yx-yt-duration">14:22</span>
            </div>
            <div class="yx-yt-meta-row">
              <span class="yx-yt-avatar">CL</span>
              <div class="yx-yt-text-col">
                <strong>${sanitizeText(active.title || thumbnailsState.prompt)}</strong>
                <span>CreatorLab · 142K views · 6h</span>
              </div>
            </div>
          </div>
        </div>

        <div class="yx-yt-mock ${surfaceCls}">
          <span class="yx-yt-surface-label">3. WATCH NEXT SIDEBAR (168×94)</span>
          <div class="yx-yt-card-sidebar">
            <div class="yx-yt-frame-sidebar">
              <img src="${sanitizeText(active.imageUrl)}" alt="Sidebar 168px preview" />
              <span class="yx-yt-duration">14:22</span>
            </div>
            <div class="yx-yt-text-col">
              <strong>${sanitizeText(active.title || thumbnailsState.prompt)}</strong>
              <span>CreatorLab</span>
              <span>142K views · 6 hours ago</span>
            </div>
          </div>
        </div>

        <div class="yx-yt-mock ${surfaceCls}">
          <span class="yx-yt-surface-label">4. SHORTS FEED (9:16 CROP)</span>
          <div class="yx-yt-card-shorts">
            <div class="yx-yt-frame-9x16">
              <img src="${sanitizeText(active.imageUrl)}" alt="Shorts 9:16 preview" />
              <div class="yx-yt-shorts-safe">
                <strong>${sanitizeText(active.hookText)}</strong>
                <span>@creatorlab · 48K views</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (thumbnailsState.activeTab === 'compare') {
    const compareItems = thumbnailsState.compareIds
      .map((id) => thumbnailsState.items.find((t) => t.id === id))
      .filter(Boolean);
    const bestScore = compareItems.reduce((m, t) => Math.max(m, t.scores?.overall || 0), 0);

    workspaceBody = compareItems.length
      ? `
        <div class="yx-thumb-compare-grid" data-count="${compareItems.length}">
          ${compareItems
            .map((item, idx) => {
              const sc = item.scores || { overall: 80, contrast: 80, face: 75, textSize: 80, clutter: 78 };
              const isBest = compareItems.length > 1 && sc.overall === bestScore;
              const verdict = isBest
                ? { status: 'good', text: 'Best Pick' }
                : sc.overall >= 80
                  ? { status: 'good', text: 'Strong' }
                  : sc.overall >= 65
                    ? { status: 'fix', text: 'Needs Fix' }
                    : { status: 'problem', text: 'Weak' };
              const menuId = `yx-thumb-cmp-menu-${idx}`;
              return `
                <article class="yx-thumb-compare-card ${item.id === active.id ? 'is-active' : ''}">
                  <div class="yx-thumb-compare-head">
                    <span class="yx-badge yx-badge-info">${sanitizeText(item.versionLabel)}</span>
                    <div class="yx-overflow-wrap">
                      <button
                        type="button"
                        class="yx-btn-icon"
                        popovertarget="${menuId}"
                        aria-label="More actions"
                      >
                        ${icon('more', { size: 16 })}
                      </button>
                      <div id="${menuId}" popover="auto" class="yx-popover-menu">
                        <button
                          type="button"
                          class="yx-menu-item"
                          data-action="thumb-remove-compare"
                          data-payload="${sanitizeText(item.id)}"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                  <div class="yx-yt-frame-16x9">
                    <img src="${sanitizeText(item.imageUrl)}" alt="${sanitizeText(item.versionLabel)}" />
                  </div>
                  <div class="yx-thumb-compare-score">
                    <div class="yx-thumb-compare-metric">
                      <strong>${Number(sc.overall)}<span class="yx-thumb-compare-denom">/100</span></strong>
                      <span class="yx-thumb-compare-ctr">Est. ${sanitizeText(String(item.estCtr || 6.4))}% CTR</span>
                    </div>
                    ${VerdictBadge(verdict)}
                  </div>
                  <div class="yx-thumb-compare-bars">
                    <div><span>Contrast</span><strong>${Number(sc.contrast)}</strong></div>
                    <div><span>Focus</span><strong>${Number(sc.face)}</strong></div>
                    <div><span>Text</span><strong>${Number(sc.textSize)}</strong></div>
                    <div><span>Clean</span><strong>${Number(sc.clutter)}</strong></div>
                  </div>
                  <div class="yx-thumb-compare-footer">
                    <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="thumb-select" data-payload="${sanitizeText(item.id)}">
                      ${item.id === active.id ? 'Active ✓' : 'Set Active'}
                    </button>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `
      : `<div class="yx-ot-empty">No thumbnails pinned. Click "Add to Compare" above to compare up to 3 options.</div>`;
  } else {
    const filteredWinners = thumbnailsState.winners.filter(
      (w) => thumbnailsState.winnerFilter === 'All' || w.styleId === thumbnailsState.winnerFilter
    );
    workspaceBody = `
      <div class="yx-kw-chips" style="margin-bottom:16px">
        <button type="button" class="yx-kw-chip ${thumbnailsState.winnerFilter === 'All' ? 'is-active' : ''}" data-action="thumb-winner-filter" data-payload="All">All Styles</button>
        ${styles
          .map(
            (s) => `
          <button type="button" class="yx-kw-chip ${thumbnailsState.winnerFilter === s.id ? 'is-active' : ''}" data-action="thumb-winner-filter" data-payload="${sanitizeText(s.id)}">
            ${sanitizeText(s.label)}
          </button>
        `
          )
          .join('')}
      </div>
      <div class="yx-thumb-winners-grid">
        ${filteredWinners
          .map(
            (w) => `
          <article class="yx-thumb-winner-card">
            <div class="yx-yt-frame-16x9">
              <img src="${sanitizeText(w.imageUrl)}" alt="${sanitizeText(w.title)}" />
              <span class="yx-thumb-badge">${sanitizeText(w.multiplier)}</span>
            </div>
            <div class="yx-ot-metrics-row">
              ${VerdictBadge({ status: 'good', text: `Score ${w.scores.overall}` })}
              <span>${sanitizeText(`${w.views} · ${w.vph}`)}</span>
            </div>
            <h4 class="yx-ideas-title">${sanitizeText(w.title)}</h4>
            <p class="yx-ot-why">${sanitizeText(w.whyItWins)}</p>
            <div class="yx-ot-card-footer">
              <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="thumb-use-winner" data-payload="${sanitizeText(w.id)}">
                Use Style
              </button>
              <button type="button" class="yx-link-quiet" data-action="thumb-compare-winner" data-payload="${sanitizeText(w.id)}">
                + Compare
              </button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    `;
  }

  const workspaceHtml = `
    <section class="yx-card yx-thumb-workspace" aria-label="Thumbnail previews, comparison, and winners">
      <div class="yx-kw-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected="${thumbnailsState.activeTab === 'previews'}"
          class="yx-kw-tab ${thumbnailsState.activeTab === 'previews' ? 'is-active' : ''}"
          data-action="thumb-tab"
          data-payload="previews"
        >
          YouTube Previews (4)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${thumbnailsState.activeTab === 'compare'}"
          class="yx-kw-tab ${thumbnailsState.activeTab === 'compare' ? 'is-active' : ''}"
          data-action="thumb-tab"
          data-payload="compare"
        >
          Compare (${thumbnailsState.compareIds.length}/3)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${thumbnailsState.activeTab === 'winners'}"
          class="yx-kw-tab ${thumbnailsState.activeTab === 'winners' ? 'is-active' : ''}"
          data-action="thumb-tab"
          data-payload="winners"
        >
          Similar Winners (${thumbnailsState.winners.length})
        </button>
      </div>
      ${workspaceBody}
    </section>
  `;

  return `<div class="yx-thumb-view">${toolbarHtml}${heroHtml}${workspaceHtml}</div>`;
}

function titleScoreBadgeClass(score) {
  const n = Number(score) || 0;
  if (n >= 90) return 'yx-badge-good';
  if (n >= 75) return 'yx-badge-fix';
  return 'yx-badge-problem';
}

function renderTitlesView() {
  if (titlesState.loading || !titlesState.loaded) {
    return `
      <div class="yx-card">${Skeleton({ lines: 4 })}</div>
      <div class="yx-card">${Skeleton({ lines: 8 })}</div>
    `;
  }

  const g = TitlesAdapter.scoreTitle(titlesState.graderTitle, titlesState.keyword);
  const lenCls =
    g.charCount >= 38 && g.charCount <= 60
      ? 'yx-badge-good'
      : g.charCount > 0 && g.charCount <= 72
        ? 'yx-badge-fix'
        : 'yx-badge-problem';

  const toolbarHtml = `
    <section class="yx-kw-toolbar" aria-label="Title generator controls">
      <form id="yx-titles-gen-form" class="yx-titles-search-row">
        <input
          id="yx-titles-topic-input"
          class="yx-kw-input"
          type="text"
          value="${sanitizeText(titlesState.topic)}"
          placeholder="Video topic (e.g. MCP Server Tutorial)..."
          aria-label="Video topic"
        />
        <input
          id="yx-titles-kw-input"
          class="yx-kw-input yx-titles-kw-input"
          type="text"
          value="${sanitizeText(titlesState.keyword)}"
          placeholder="Target keyword..."
          aria-label="Target keyword"
        />
        <button type="submit" class="yx-btn-primary" ${titlesState.busy ? 'disabled' : ''}>
          ${icon('sparkles', { size: 16 })}
          <span>${titlesState.busy ? 'Generating...' : 'Generate 10 Titles'}</span>
        </button>
      </form>

      <div class="yx-titles-chip-row" aria-label="Quick topic presets">
        ${TitlesAdapter.TOPIC_PRESETS.map(
          (p) => `
          <button
            type="button"
            class="yx-kw-chip ${titlesState.topic.toLowerCase() === p.topic.toLowerCase() ? 'is-active' : ''}"
            data-action="titles-preset"
            data-payload="${sanitizeText(`${p.topic}|||${p.keyword}`)}"
          >
            ${sanitizeText(p.topic)}
          </button>
        `
        ).join('')}
      </div>
    </section>
  `;

  const subDims = [
    { key: 'length', label: 'Length', val: g.breakdown.length },
    { key: 'power', label: 'Power Words', val: g.breakdown.power },
    { key: 'keyword', label: 'Keyword', val: g.breakdown.keyword },
    { key: 'curiosity', label: 'Curiosity', val: g.breakdown.curiosity }
  ];

  const heroHtml = `
    <section class="yx-card yx-titles-hero" aria-label="Live Title Grader">
      <div class="yx-titles-grader-left">
        <div class="yx-titles-grader-head">
          <span class="yx-eyebrow">${icon('type', { size: 15 })} LIVE TITLE GRADER</span>
          <span id="yx-title-grader-chars" class="yx-badge ${lenCls}">
            ${g.charCount} / 60 chars · ${sanitizeText(g.lengthStatus)}
          </span>
        </div>

        <textarea
          id="yx-titles-grader-input"
          class="yx-kw-input yx-titles-grader-input"
          rows="2"
          maxlength="100"
          placeholder="Type or click any title below to grade live..."
          aria-label="Live title grader input"
        >${sanitizeText(titlesState.graderTitle)}</textarea>

        <p id="yx-title-grader-tip" class="yx-titles-tip">${sanitizeText(g.tip)}</p>

        <div class="yx-titles-preview-strip" aria-label="YouTube feed preview">
          <div class="yx-titles-preview-row">
            <span class="yx-titles-preview-label">Desktop</span>
            <strong id="yx-title-preview-desktop">${sanitizeText(truncateTitlePreview(g.title, 70))}</strong>
          </div>
          <div class="yx-titles-preview-row">
            <span class="yx-titles-preview-label">Mobile</span>
            <strong id="yx-title-preview-mobile">${sanitizeText(truncateTitlePreview(g.title, 56))}</strong>
          </div>
        </div>

        <div class="yx-titles-actions-row">
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="titles-apply-fix">
            ${icon('wand-2', { size: 14 })}
            <span>Apply Top Fix</span>
          </button>
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="titles-copy-grader">
            ${icon('copy', { size: 14 })}
            <span>Copy</span>
          </button>
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="titles-pin-ab">
            ${icon('flask-conical', { size: 14 })}
            <span>Pin to A/B</span>
          </button>
        </div>

        <div class="yx-titles-handoff-links">
          <button type="button" class="yx-link-quiet" data-action="titles-send-to-seo">
            Video SEO →
          </button>
          <button type="button" class="yx-link-quiet" data-action="titles-send-to-thumb">
            Thumbnails →
          </button>
        </div>
      </div>

      <div class="yx-titles-grader-right">
        <div id="yx-title-grader-meter">
          ${ScoreMeter({
            score: g.score,
            label: 'Title Score',
            delta: `${g.verdict.text} · Est. ${g.estCtr}% CTR`
          })}
        </div>

        <div class="yx-thumb-subscores" aria-label="4-part title score breakdown">
          ${subDims
            .map(
              (d) => `
            <div class="yx-thumb-subscore">
              <div class="yx-thumb-subscore-head">
                <span>${sanitizeText(d.label)}</span>
                <strong id="yx-title-sub-val-${d.key}">${Number(d.val)}/100</strong>
              </div>
              <div class="yx-thumb-bar-track">
                <div id="yx-title-sub-bar-${d.key}" class="yx-thumb-bar-fill ${thumbBarClass(d.val)}" style="width:${Number(d.val)}%"></div>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    </section>
  `;

  const abA = titlesState.abVariants.find((v) => v.slot === 'A');
  const abB = titlesState.abVariants.find((v) => v.slot === 'B');
  let workspaceBody = '';

  if (titlesState.activeTab === 'list') {
    const filtered = titlesState.items.filter(
      (item) => titlesState.angleFilter === 'All' || item.angle === titlesState.angleFilter
    );
    const sorted = [...filtered].sort((a, b) =>
      titlesState.sortBy === 'short'
        ? a.charCount - b.charCount || b.score - a.score
        : b.score - a.score
    );

    workspaceBody = `
      <div class="yx-titles-list-controls">
        <div class="yx-titles-chip-row" aria-label="Filter titles by angle">
          ${TitlesAdapter.ANGLES.map(
            (ang) => `
            <button
              type="button"
              class="yx-kw-chip ${titlesState.angleFilter === ang ? 'is-active' : ''}"
              data-action="titles-angle"
              data-payload="${sanitizeText(ang)}"
            >
              ${sanitizeText(ang)}
            </button>
          `
          ).join('')}
        </div>

        <div class="yx-overflow-wrap">
          <button type="button" class="yx-btn-ghost yx-btn-sm" popovertarget="yx-titles-sort-menu">
            ${icon('sliders-horizontal', { size: 15 })}
            <span>Sort</span>
          </button>
          <div id="yx-titles-sort-menu" popover="auto" class="yx-popover-menu">
            <button
              type="button"
              class="yx-menu-item"
              data-action="titles-sort"
              data-payload="score"
            >
              ${titlesState.sortBy === 'score' ? icon('check', { size: 15 }) : ''}
              <span>Top Score</span>
            </button>
            <button
              type="button"
              class="yx-menu-item"
              data-action="titles-sort"
              data-payload="short"
            >
              ${titlesState.sortBy === 'short' ? icon('check', { size: 15 }) : ''}
              <span>Shortest</span>
            </button>
            <button
              type="button"
              class="yx-menu-item"
              data-action="titles-regenerate"
              ${titlesState.busy ? 'disabled' : ''}
            >
              ${icon('rotate-ccw', { size: 15 })}
              <span>Regenerate</span>
            </button>
          </div>
        </div>
      </div>

      <div class="yx-titles-list" role="list">
        ${sorted
          .map((item, idx) => {
            const isLoaded = item.title === titlesState.graderTitle;
            const isA = abA && abA.title === item.title;
            const isB = abB && abB.title === item.title;
            const menuId = `yx-title-menu-${idx}`;
            return `
              <article class="yx-title-row ${isLoaded ? 'is-active' : ''}" role="listitem">
                <div class="yx-title-row-rank">
                  <span class="yx-title-num">#${idx + 1}</span>
                  <span class="yx-badge ${titleScoreBadgeClass(item.score)}">${item.score}</span>
                </div>

                <div class="yx-title-main">
                  <div class="yx-title-top">
                    <button
                      type="button"
                      class="yx-title-pick-btn"
                      data-action="titles-load-grader"
                      data-payload="${sanitizeText(item.id)}"
                    >
                      ${sanitizeText(item.title)}
                    </button>
                    ${VerdictBadge(item.verdict)}
                  </div>
                  <details class="yx-title-details">
                    <summary class="yx-link-quiet">Score breakdown &amp; notes</summary>
                    <div class="yx-title-detail-panel">
                      <div class="yx-title-mini-scores" aria-label="Score breakdown">
                        <span class="yx-title-mini-pill ${thumbBarClass(item.breakdown.length)}">Length ${item.breakdown.length}</span>
                        <span class="yx-title-mini-pill ${thumbBarClass(item.breakdown.power)}">Power ${item.breakdown.power}</span>
                        <span class="yx-title-mini-pill ${thumbBarClass(item.breakdown.keyword)}">Keyword ${item.breakdown.keyword}</span>
                        <span class="yx-title-mini-pill ${thumbBarClass(item.breakdown.curiosity)}">Curiosity ${item.breakdown.curiosity}</span>
                      </div>
                      <p class="yx-titles-detail-tip">${sanitizeText(`${item.angle} · ${item.charCount}c · Est. ${item.estCtr}% CTR — ${item.tip}`)}</p>
                    </div>
                  </details>
                </div>

                <div class="yx-title-row-actions">
                  <button
                    type="button"
                    class="yx-btn-ghost yx-btn-sm ${isLoaded ? 'is-pinned' : ''}"
                    data-action="titles-load-grader"
                    data-payload="${sanitizeText(item.id)}"
                  >
                    ${isLoaded ? 'Using ✓' : 'Use'}
                  </button>
                  <div class="yx-overflow-wrap">
                    <button
                      type="button"
                      class="yx-btn-icon"
                      popovertarget="${menuId}"
                      aria-label="More title actions"
                    >
                      ${icon('more', { size: 16 })}
                    </button>
                    <div id="${menuId}" popover="auto" class="yx-popover-menu">
                      <button
                        type="button"
                        class="yx-menu-item"
                        data-action="titles-set-ab"
                        data-payload="${sanitizeText(`A|||${item.id}`)}"
                      >
                        ${isA ? 'Variant A ✓' : 'Set A'}
                      </button>
                      <button
                        type="button"
                        class="yx-menu-item"
                        data-action="titles-set-ab"
                        data-payload="${sanitizeText(`B|||${item.id}`)}"
                      >
                        ${isB ? 'Variant B ✓' : 'Set B'}
                      </button>
                      <button
                        type="button"
                        class="yx-menu-item"
                        data-action="titles-copy-item"
                        data-payload="${sanitizeText(item.id)}"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  } else {
    const comp = TitlesAdapter.buildAbComparison(titlesState.abVariants, titlesState.keyword);
    const thumbPreviewUrl = ThumbnailsAdapter.buildThumbnailSvgDataUrl({
      hookText: ThumbnailsAdapter.deriveHookText(titlesState.topic),
      badge: 'A/B TEST',
      styleId: 'tech-contrast',
      iteration: 1
    });

    workspaceBody = `
      <div class="yx-titles-ab-head">
        <div class="yx-thumb-yt-verdict">
          <span id="yx-titles-ab-lead">
            ${VerdictBadge({
              status: comp.scoreLead > 0 ? 'good' : 'info',
              text:
                comp.scoreLead > 0
                  ? `Variant ${comp.winnerSlot} Leads +${comp.scoreLead} pts · +${comp.ctrLead}% CTR`
                  : 'Variants Tied — Test Different Hook'
            })}
          </span>
          <span id="yx-titles-ab-hypothesis" class="yx-ot-submeta">${sanitizeText(comp.hypothesis)}</span>
        </div>

        <div class="yx-titles-sort-row">
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="titles-gen-ab">
            ${icon('sparkles', { size: 14 })}
            <span>Generate A/B Angles</span>
          </button>
          <button type="button" class="yx-link-quiet" data-action="titles-swap-ab">
            Swap A ↔ B
          </button>
          ${
            comp.variants.length < 3
              ? `<button type="button" class="yx-link-quiet" data-action="titles-add-ab">+ Add Variant C</button>`
              : ''
          }
        </div>
      </div>

      <div class="yx-titles-ab-grid">
        ${comp.variants
          .map((v) => {
            const isWinner = v.id === comp.winnerId && comp.scoreLead > 0;
            return `
              <article class="yx-titles-ab-card ${isWinner ? 'is-winner' : ''}" data-ab-card="${sanitizeText(v.id)}">
                <div class="yx-thumb-compare-head">
                  <span class="yx-badge yx-badge-info">Variant ${sanitizeText(v.slot)}</span>
                  <div class="yx-titles-ab-badges">
                    <span data-ab-winner="${sanitizeText(v.id)}">
                      ${isWinner ? VerdictBadge({ status: 'good', text: 'Predicted Winner' }) : ''}
                    </span>
                    <span data-ab-chars="${sanitizeText(v.id)}" class="yx-badge ${v.charCount >= 38 && v.charCount <= 60 ? 'yx-badge-good' : 'yx-badge-fix'}">
                      ${v.charCount}c
                    </span>
                  </div>
                </div>

                <div class="yx-titles-ab-thumb">
                  <div class="yx-yt-frame-16x9">
                    <img src="${sanitizeText(thumbPreviewUrl)}" alt="YouTube card preview for Variant ${sanitizeText(v.slot)}" />
                    <span class="yx-yt-duration">12:18</span>
                  </div>
                  <div class="yx-yt-meta-row">
                    <span class="yx-yt-avatar">CL</span>
                    <div class="yx-yt-text-col">
                      <strong data-ab-preview="${sanitizeText(v.id)}">${sanitizeText(truncateTitlePreview(v.title, 68))}</strong>
                      <span>CreatorLab · 142K views · 6h</span>
                    </div>
                  </div>
                </div>

                <textarea
                  rows="2"
                  maxlength="100"
                  class="yx-kw-input yx-titles-ab-input"
                  data-ab-id="${sanitizeText(v.id)}"
                  aria-label="Edit Variant ${sanitizeText(v.slot)} title"
                >${sanitizeText(v.title)}</textarea>

                <div class="yx-thumb-compare-score">
                  <div class="yx-thumb-compare-metric">
                    <strong data-ab-score="${sanitizeText(v.id)}">${v.score}<span class="yx-thumb-compare-denom">/100</span></strong>
                    <span data-ab-ctr="${sanitizeText(v.id)}" class="yx-thumb-compare-ctr">Est. ${v.estCtr}% CTR</span>
                  </div>
                  <span data-ab-verdict="${sanitizeText(v.id)}">${VerdictBadge(v.verdict)}</span>
                </div>

                <div class="yx-titles-ab-bars">
                  <div class="${comp.dimBest.length === v.id ? 'is-best' : ''}" data-ab-dim="${sanitizeText(`${v.id}:length`)}">
                    <span>Length</span>
                    <strong data-ab-dim-val="${sanitizeText(`${v.id}:length`)}">${v.breakdown.length}</strong>
                  </div>
                  <div class="${comp.dimBest.power === v.id ? 'is-best' : ''}" data-ab-dim="${sanitizeText(`${v.id}:power`)}">
                    <span>Power</span>
                    <strong data-ab-dim-val="${sanitizeText(`${v.id}:power`)}">${v.breakdown.power}</strong>
                  </div>
                  <div class="${comp.dimBest.keyword === v.id ? 'is-best' : ''}" data-ab-dim="${sanitizeText(`${v.id}:keyword`)}">
                    <span>Keyword</span>
                    <strong data-ab-dim-val="${sanitizeText(`${v.id}:keyword`)}">${v.breakdown.keyword}</strong>
                  </div>
                  <div class="${comp.dimBest.curiosity === v.id ? 'is-best' : ''}" data-ab-dim="${sanitizeText(`${v.id}:curiosity`)}">
                    <span>Curiosity</span>
                    <strong data-ab-dim-val="${sanitizeText(`${v.id}:curiosity`)}">${v.breakdown.curiosity}</strong>
                  </div>
                </div>

                <div class="yx-ot-card-footer">
                  <button
                    type="button"
                    class="yx-btn-ghost yx-btn-sm"
                    data-action="titles-ab-to-grader"
                    data-payload="${sanitizeText(v.id)}"
                  >
                    Load in Grader
                  </button>
                  <button
                    type="button"
                    class="yx-link-quiet"
                    data-action="titles-ab-to-seo"
                    data-payload="${sanitizeText(v.id)}"
                  >
                    Use in Video SEO →
                  </button>
                  ${
                    comp.variants.length > 2
                      ? `<button type="button" class="yx-link-quiet" data-action="titles-remove-ab" data-payload="${sanitizeText(v.id)}">Remove</button>`
                      : ''
                  }
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  const workspaceHtml = `
    <section class="yx-card yx-titles-workspace" aria-label="Generated titles and A/B variants">
      <div class="yx-kw-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected="${titlesState.activeTab === 'list'}"
          class="yx-kw-tab ${titlesState.activeTab === 'list' ? 'is-active' : ''}"
          data-action="titles-tab"
          data-payload="list"
        >
          Generated Titles (${titlesState.items.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${titlesState.activeTab === 'ab'}"
          class="yx-kw-tab ${titlesState.activeTab === 'ab' ? 'is-active' : ''}"
          data-action="titles-tab"
          data-payload="ab"
        >
          A/B Variants (${titlesState.abVariants.length})
        </button>
      </div>
      ${workspaceBody}
    </section>
  `;

  return `<div class="yx-titles-view">${toolbarHtml}${heroHtml}${workspaceHtml}</div>`;
}

function renderTrendChartSvg({ labels = [], values = [], formatValue = (v) => String(v), status = 'good' } = {}) {
  if (!values.length) return '';
  const w = 520;
  const h = 156;
  const padX = 20;
  const padTop = 18;
  const padBot = 26;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBot;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || 1;
  const floor = Math.max(0, min - spread * 0.25);
  const ceil = max + spread * 0.14;
  const range = ceil - floor || 1;

  const pts = values.map((v, i) => {
    const x = padX + (values.length === 1 ? plotW / 2 : (i / (values.length - 1)) * plotW);
    const y = padTop + plotH - ((v - floor) / range) * plotH;
    return { x, y, v, label: labels[i] || '' };
  });

  const strokeColor =
    status === 'fix' ? 'var(--yx-fix)' : status === 'accent' ? 'var(--yx-accent)' : 'var(--yx-good)';
  const gradId = `yxTrendGrad-${status}-${values.length}`;
  const polyPoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `M ${pts[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${pts
    .map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' L ')} L ${pts[pts.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const gridLines = [0, 0.5, 1].map((t) => {
    const gy = padTop + plotH * t;
    return `<line x1="${padX}" y1="${gy.toFixed(1)}" x2="${w - padX}" y2="${gy.toFixed(1)}" stroke="var(--yx-border)" stroke-dasharray="4 4" stroke-width="1" />`;
  });

  const tickIndices =
    pts.length <= 4
      ? pts.map((_, idx) => idx)
      : pts.length <= 8
        ? [0, Math.floor((pts.length - 1) / 2), pts.length - 1]
        : [0, 3, 7, pts.length - 1];
  const uniqueTicks = [...new Set(tickIndices)];

  return `
    <svg class="yx-trend-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Performance trend chart">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.28" />
          <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${gridLines.join('')}
      <path d="${areaPath}" fill="url(#${gradId})" />
      <polyline fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}" />
      ${pts
        .map(
          (p, idx) => `
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${idx === pts.length - 1 ? 4.5 : 3}" fill="var(--yx-surface)" stroke="${strokeColor}" stroke-width="2">
          <title>${sanitizeText(`${p.label}: ${formatValue(p.v)}`)}</title>
        </circle>
      `
        )
        .join('')}
      ${uniqueTicks
        .map((idx) => {
          const p = pts[idx];
          const anchor = idx === 0 ? 'start' : idx === pts.length - 1 ? 'end' : 'middle';
          return `<text x="${p.x.toFixed(1)}" y="${h - 6}" text-anchor="${anchor}" fill="var(--yx-muted)" font-size="11">${sanitizeText(p.label)}</text>`;
        })
        .join('')}
    </svg>
  `;
}

function renderRetentionCurveSvg({ labels = [], channel = [], benchmark = [], dipIndex = -1 } = {}) {
  if (!channel.length) return '';
  const w = 440;
  const h = 152;
  const padLeft = 30;
  const padRight = 14;
  const padTop = 14;
  const padBot = 26;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBot;

  const toPt = (arr) =>
    arr.map((val, i) => {
      const x = padLeft + (arr.length === 1 ? plotW / 2 : (i / (arr.length - 1)) * plotW);
      const y = padTop + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;
      return { x, y, val, label: labels[i] || '' };
    });

  const cPts = toPt(channel);
  const bPts = benchmark.length ? toPt(benchmark) : [];
  const cPoly = cPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const bPoly = bPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const dipPt = dipIndex >= 0 && dipIndex < cPts.length ? cPts[dipIndex] : null;

  return `
    <svg class="yx-retention-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Audience retention curve">
      ${[100, 50, 0]
        .map((pct) => {
          const gy = padTop + plotH - (pct / 100) * plotH;
          return `
            <line x1="${padLeft}" y1="${gy.toFixed(1)}" x2="${w - padRight}" y2="${gy.toFixed(1)}" stroke="var(--yx-border)" stroke-dasharray="3 4" stroke-width="1" />
            <text x="${padLeft - 6}" y="${(gy + 3).toFixed(1)}" text-anchor="end" fill="var(--yx-muted)" font-size="10">${pct}%</text>
          `;
        })
        .join('')}
      ${bPoly ? `<polyline fill="none" stroke="var(--yx-muted)" stroke-dasharray="4 4" stroke-width="1.8" points="${bPoly}" />` : ''}
      <polyline fill="none" stroke="var(--yx-accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${cPoly}" />
      ${dipPt ? `<circle cx="${dipPt.x.toFixed(1)}" cy="${dipPt.y.toFixed(1)}" r="4.5" fill="var(--yx-fix)" stroke="var(--yx-surface)" stroke-width="2"><title>Key drop-off (${dipPt.val}% at ${sanitizeText(dipPt.label)})</title></circle>` : ''}
      ${[0, Math.floor((cPts.length - 1) / 2), cPts.length - 1]
        .map((idx) => {
          const p = cPts[idx];
          const anchor = idx === 0 ? 'start' : idx === cPts.length - 1 ? 'end' : 'middle';
          return `<text x="${p.x.toFixed(1)}" y="${h - 6}" text-anchor="${anchor}" fill="var(--yx-muted)" font-size="10">${sanitizeText(p.label)}</text>`;
        })
        .join('')}
    </svg>
  `;
}

function getUserTimeZoneAbbr() {
  try {
    const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(new Date());
    return parts.find((p) => p.type === 'timeZoneName')?.value || 'Local';
  } catch {
    return 'Local';
  }
}

function localizeHeatmap(heatmap) {
  const days = heatmap?.days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const slots = heatmap?.slots || ['6–9a', '9–12p', '12–3p', '3–6p', '6–9p', '9–12a'];
  const rawMatrix = heatmap?.matrix || [];
  const slotCount = slots.length || 6;
  const total = days.length * slotCount;
  if (!total || !rawMatrix.length) return heatmap;

  // Source fixtures are indexed in EST (UTC-5 = +300m offset); shift into user's local timezone
  const slotShift = Math.round((300 - new Date().getTimezoneOffset()) / 180);
  const localMatrix = Array.from({ length: days.length }, (_, dIdx) =>
    Array.from({ length: slotCount }, (_, sIdx) => ({
      day: days[dIdx],
      slot: slots[sIdx],
      dayIdx: dIdx,
      slotIdx: sIdx,
      score: 50,
      level: 2,
      velocityLift: '+10%',
      bestFormat: sIdx === 2 || sIdx === 3 ? 'Long-form' : 'Shorts'
    }))
  );

  const flat = [];
  for (let d = 0; d < days.length; d += 1) {
    for (let s = 0; s < slotCount; s += 1) {
      const src = rawMatrix[d]?.[s];
      if (!src) continue;
      const destLin = (((d * slotCount + s + slotShift) % total) + total) % total;
      const nd = Math.floor(destLin / slotCount);
      const ns = destLin % slotCount;
      const cell = {
        ...src,
        day: days[nd],
        slot: slots[ns],
        dayIdx: nd,
        slotIdx: ns
      };
      localMatrix[nd][ns] = cell;
      flat.push(cell);
    }
  }

  const topSlots = [...flat].sort((a, b) => b.score - a.score).slice(0, 3);
  return { days, slots, matrix: localMatrix, topSlots };
}

function verdictFromStatus(status = 'good') {
  if (status === 'problem') return { status: 'problem', text: 'Fix' };
  if (status === 'fix') return { status: 'fix', text: 'Watch' };
  return { status: 'good', text: 'Good' };
}

function renderHeatmapGridHtml(heatmap, selectedSlot, actionName = 'analytics-select-slot') {
  if (!heatmap?.matrix?.length) return '';
  const slots = heatmap.slots || [];
  const days = heatmap.days || [];
  const activeSlot = selectedSlot || {
    dayIdx: heatmap.topSlots?.[0]?.dayIdx ?? 3,
    slotIdx: heatmap.topSlots?.[0]?.slotIdx ?? 2
  };

  return `
    <div class="yx-heatmap-wrap">
      <div class="yx-heatmap-grid" role="grid" aria-label="Best time to post heatmap">
        <div class="yx-heatmap-corner"></div>
        ${slots.map((s) => `<div class="yx-heatmap-col-head">${sanitizeText(s)}</div>`).join('')}
        ${days
          .map(
            (day, dIdx) => `
          <div class="yx-heatmap-day">${sanitizeText(day)}</div>
          ${(heatmap.matrix[dIdx] || [])
            .map((cell) => {
              const isSelected = activeSlot.dayIdx === cell.dayIdx && activeSlot.slotIdx === cell.slotIdx;
              return `
                <button
                  type="button"
                  class="yx-heatmap-cell ${isSelected ? 'is-selected' : ''}"
                  data-level="${Number(cell.level)}"
                  data-action="${sanitizeText(actionName)}"
                  data-payload="${cell.dayIdx}:${cell.slotIdx}"
                  title="${sanitizeText(`${cell.day} ${cell.slot} · Score ${cell.score}/100 (${cell.velocityLift})`)}"
                >
                  <span>${Number(cell.score)}</span>
                </button>
              `;
            })
            .join('')}
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderGrowHeader(activeRouteId) {
  const rangesHtml = AnalyticsAdapter.RANGES.map(
    (r) => `
      <button
        type="button"
        class="yx-kw-chip ${analyticsState.range === r.id ? 'is-active' : ''}"
        data-action="analytics-set-range"
        data-payload="${sanitizeText(r.id)}"
      >
        ${sanitizeText(r.label)}
      </button>
    `
  ).join('');

  const navItems = [
    { id: 'analytics', label: 'Channel Analytics' },
    { id: 'subscribers', label: 'Subscribers' },
    { id: 'earnings', label: 'Earnings' }
  ];

  return `
    <section class="yx-an-toolbar" aria-label="Grow timeframe and navigation">
      <div class="yx-an-toolbar-group" role="group" aria-label="Timeframe">
        ${rangesHtml}
      </div>
      <nav class="yx-an-toolbar-links" aria-label="Grow pages">
        ${navItems
          .map(
            (item) => `
          <button
            type="button"
            class="yx-link-quiet yx-grow-nav-link ${activeRouteId === item.id ? 'is-active' : ''}"
            data-action="go-route"
            data-payload="${sanitizeText(item.id)}"
            ${activeRouteId === item.id ? 'aria-current="page"' : ''}
          >
            ${sanitizeText(item.label)}
          </button>
        `
          )
          .join('')}
      </nav>
    </section>
  `;
}

function renderSortableTable({ caption = '', headers = [], activeSort = '', sortAction = '', rowsHtml = '' }) {
  return `
    <div tabindex="0" role="region" aria-label="${sanitizeText(caption)}" class="yx-table-wrap">
      <table class="yx-table">
        <thead>
          <tr>
            ${headers
              .map((h) => {
                if (!h.sortKey) {
                  return `<th scope="col">${sanitizeText(h.label)}</th>`;
                }
                const isActive = activeSort === h.sortKey;
                return `
                  <th scope="col">
                    <button
                      type="button"
                      class="yx-th-sort ${isActive ? 'is-active' : ''}"
                      data-action="${sanitizeText(sortAction)}"
                      data-payload="${sanitizeText(h.sortKey)}"
                    >
                      <span>${sanitizeText(h.label)}</span>
                      ${isActive ? '<span aria-hidden="true">↓</span>' : ''}
                    </button>
                  </th>
                `;
              })
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

function getAnalyticsFilteredVideos(videos = [], formatFilter = 'All', sortBy = 'views') {
  return [...videos]
    .filter((v) => formatFilter === 'All' || v.format === formatFilter)
    .sort((a, b) => {
      if (sortBy === 'ctr') return b.ctr - a.ctr;
      if (sortBy === 'retention') return b.retentionPct - a.retentionPct;
      if (sortBy === 'subsGained') return b.subsGained - a.subsGained;
      if (sortBy === 'subsPer1k') return b.subsPer1k - a.subsPer1k;
      if (sortBy === 'rpm') return b.rpm - a.rpm;
      if (sortBy === 'estRevenue') return b.estRevenue - a.estRevenue;
      return b.views - a.views;
    });
}

function renderAnalyticsView() {
  if (analyticsState.loading || !analyticsState.data) {
    return `
      <div class="yx-card">${Skeleton({ lines: 4 })}</div>
      <div class="yx-card">${Skeleton({ lines: 7 })}</div>
    `;
  }

  const d = analyticsState.data;
  const s = d.summary;
  const tz = getUserTimeZoneAbbr();
  const localHeatmap = localizeHeatmap(d.heatmap);

  const metricConfigs = {
    views: {
      label: 'Views',
      headline: AnalyticsAdapter.formatCompact(s.views),
      delta: s.viewsDelta,
      status: 'good',
      values: d.trends.views,
      formatValue: (v) => AnalyticsAdapter.formatCompact(v),
      note: 'Browse Features drives 42% of total channel views.'
    },
    watchTime: {
      label: 'Watch Time',
      headline: AnalyticsAdapter.formatHours(s.watchTimeHours),
      delta: s.watchDelta,
      status: 'good',
      values: d.trends.watchTime,
      formatValue: (v) => AnalyticsAdapter.formatHours(v),
      note: 'Long-form tutorials generate 95% of total watch hours.'
    },
    subscribers: {
      label: 'Subscribers',
      headline: `+${AnalyticsAdapter.formatCompact(s.subscribersNet)}`,
      delta: s.subsDelta,
      status: 'good',
      values: d.trends.subscribers,
      formatValue: (v) => `+${AnalyticsAdapter.formatCompact(v)}`,
      note: 'Local AI Agents converted 8.4 subs per 1K views.'
    },
    ctr: {
      label: 'CTR',
      headline: `${s.ctr}%`,
      delta: s.ctrDelta,
      status: 'fix',
      values: d.trends.ctr,
      formatValue: (v) => `${v}%`,
      note: `Beating ${d.channel.benchmarkCtr}% niche avg; fix "MCP Server Guide" (3.4%).`
    },
    retention: {
      label: 'Retention',
      headline: `${s.retentionPct}%`,
      delta: s.avdDelta,
      status: s.avdDelta.startsWith('-') ? 'fix' : 'good',
      values: d.trends.retention,
      formatValue: (v) => `${v}%`,
      note: `Average view duration is ${s.avgViewDurationLabel} across active uploads.`
    }
  };
  const activeCfg = metricConfigs[analyticsState.activeMetric] || metricConfigs.views;

  const heroHtml = `
    <section class="yx-card yx-an-hero" aria-label="Channel performance summary">
      <div class="yx-an-hero-left">
        <div class="yx-an-hero-head">
          <span class="yx-eyebrow">${icon('bar-chart-3', { size: 15 })} ${sanitizeText(d.rangeLabel)} · ${sanitizeText(activeCfg.label)}</span>
          ${VerdictBadge(verdictFromStatus(activeCfg.status))}
        </div>
        <div class="yx-an-hero-metric-row">
          <strong class="yx-an-hero-val">${sanitizeText(activeCfg.headline)}</strong>
          <span class="yx-an-meta-inline">${sanitizeText(activeCfg.delta)}</span>
        </div>
        <p class="yx-an-hero-note">${sanitizeText(activeCfg.note)}</p>
        <div class="yx-an-hero-actions">
          <button type="button" class="yx-btn-primary" data-action="analytics-fix-low-ctr">
            ${icon('wand-2', { size: 15 })}
            <span>Fix Low-CTR Video</span>
          </button>
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="analytics-open-drilldown" data-payload="vid-local-agents">
            Inspect Top Video
          </button>
        </div>
      </div>

      <div class="yx-an-hero-right">
        <div class="yx-an-metric-pills" role="tablist" aria-label="Trend metric switcher">
          ${Object.entries(metricConfigs)
            .map(
              ([key, cfg]) => `
            <button
              type="button"
              class="yx-kw-chip ${analyticsState.activeMetric === key ? 'is-active' : ''}"
              data-action="analytics-select-metric"
              data-payload="${sanitizeText(key)}"
            >
              ${sanitizeText(cfg.label)}
            </button>
          `
            )
            .join('')}
        </div>
        ${renderTrendChartSvg({
          labels: d.trends.labels,
          values: activeCfg.values,
          formatValue: activeCfg.formatValue,
          status: activeCfg.status
        })}
      </div>
    </section>
  `;

  const kpiCards = [
    { key: 'views', eyebrow: 'VIEWS', icon: 'eye', val: AnalyticsAdapter.formatCompact(s.views), delta: s.viewsDelta.split(' ')[0], status: 'good', pts: d.trends.views },
    { key: 'watchTime', eyebrow: 'WATCH TIME', icon: 'clock', val: AnalyticsAdapter.formatHours(s.watchTimeHours), delta: s.watchDelta.split(' ')[0], status: 'good', pts: d.trends.watchTime },
    { key: 'subscribers', eyebrow: 'SUBSCRIBERS', icon: 'user-plus', val: `+${AnalyticsAdapter.formatCompact(s.subscribersNet)}`, delta: s.subsDelta.split(' ')[0], status: 'good', pts: d.trends.subscribers }
  ];

  const kpiStripHtml = `
    <section class="yx-an-kpi-strip" aria-label="Channel KPI strip">
      ${kpiCards
        .map(
          (k) => `
        <button
          type="button"
          class="yx-card yx-an-kpi-tile ${analyticsState.activeMetric === k.key ? 'is-active' : ''}"
          data-action="analytics-select-metric"
          data-payload="${sanitizeText(k.key)}"
        >
          <div class="yx-card-top">
            <span class="yx-eyebrow">${icon(k.icon, { size: 14 })} ${sanitizeText(k.eyebrow)}</span>
            ${VerdictBadge(verdictFromStatus(k.status))}
          </div>
          <div class="yx-metric-row">
            <div class="yx-an-kpi-val-wrap">
              <strong class="yx-an-kpi-val">${sanitizeText(k.val)}</strong>
              <span class="yx-an-meta-inline">${sanitizeText(k.delta)}</span>
            </div>
            ${Sparkline({ points: k.pts, status: k.status })}
          </div>
        </button>
      `
        )
        .join('')}
    </section>
  `;

  const filteredVideos = getAnalyticsFilteredVideos(d.videos, analyticsState.formatFilter, analyticsState.videoSort);
  const selectedVideo = d.videos.find((v) => v.id === analyticsState.selectedVideoId) || null;

  let tabBodyHtml = '';
  if (analyticsState.activeTab === 'videos') {
    const drilldownVerdict =
      selectedVideo?.verdict === 'fix'
        ? { status: 'fix', text: 'Fix' }
        : selectedVideo?.verdict === 'info'
          ? { status: 'fix', text: 'Watch' }
          : { status: 'good', text: 'Good' };

    const drilldownHtml = selectedVideo
      ? `
        <section class="yx-an-drilldown" aria-label="Per-video performance drilldown">
          <div class="yx-an-drill-head">
            <div class="yx-an-drill-title-wrap">
              <div class="yx-an-drill-meta-row">
                <span class="yx-an-meta-inline">${sanitizeText(selectedVideo.format)} · ${sanitizeText(selectedVideo.duration)}</span>
                ${VerdictBadge(drilldownVerdict)}
              </div>
              <h3>${sanitizeText(selectedVideo.title)}</h3>
            </div>
            <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="analytics-close-drilldown">
              ${icon('x', { size: 14 })}
              <span>Close</span>
            </button>
          </div>

          <div class="yx-an-drill-kpis">
            <div class="yx-an-mini-stat"><span>Views</span><strong>${AnalyticsAdapter.formatCompact(selectedVideo.views)}</strong></div>
            <div class="yx-an-mini-stat"><span>CTR · Retention</span><strong>${selectedVideo.ctr}% · ${selectedVideo.retentionPct}%</strong></div>
            <div class="yx-an-mini-stat"><span>Subs · Est. Rev</span><strong>+${selectedVideo.subsGained} · ${AnalyticsAdapter.formatCurrency(selectedVideo.estRevenue)}</strong></div>
          </div>

          <div class="yx-an-drill-grid">
            <div class="yx-an-subpanel">
              <div class="yx-an-subpanel-head">
                <span class="yx-eyebrow">AUDIENCE RETENTION</span>
                <span class="yx-an-meta-inline">${sanitizeText(selectedVideo.avgViewDuration)} avg</span>
              </div>
              ${renderRetentionCurveSvg({
                labels: d.retentionCurve.labels,
                channel: selectedVideo.retentionPoints,
                benchmark: d.retentionCurve.benchmark,
                dipIndex: selectedVideo.dipIndex
              })}
              <p class="yx-an-subpanel-note">${sanitizeText(selectedVideo.dipNote)}</p>
            </div>

            <div class="yx-an-subpanel">
              <div class="yx-an-subpanel-head">
                <span class="yx-eyebrow">TRAFFIC &amp; CONVERSION</span>
                <span class="yx-an-meta-inline">${selectedVideo.subsPer1k} subs / 1K views</span>
              </div>
              <div class="yx-an-bars-list">
                ${selectedVideo.trafficSplit
                  .map(
                    (t) => `
                  <div class="yx-an-bar-row">
                    <div class="yx-an-bar-head"><span>${sanitizeText(t.label)}</span><strong>${t.pct}%</strong></div>
                    <div class="yx-thumb-bar-track"><div class="yx-thumb-bar-fill is-good" style="width:${Number(t.pct)}%"></div></div>
                  </div>
                `
                  )
                  .join('')}
              </div>
              <div class="yx-an-drill-handoffs">
                <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="analytics-handoff-seo" data-payload="${sanitizeText(selectedVideo.seoVideoId)}">Video SEO →</button>
                <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="analytics-handoff-titles" data-payload="${sanitizeText(selectedVideo.id)}">Titles →</button>
                <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="analytics-handoff-thumb" data-payload="${sanitizeText(selectedVideo.id)}">Thumbnails →</button>
              </div>
            </div>
          </div>
        </section>
      `
      : '';

    const rowsHtml = filteredVideos
      .map(
        (v) => `
        <tr
          class="yx-an-row-clickable ${analyticsState.selectedVideoId === v.id ? 'is-row-selected' : ''}"
          data-action="analytics-open-drilldown"
          data-payload="${sanitizeText(v.id)}"
          tabindex="0"
          role="button"
          aria-pressed="${analyticsState.selectedVideoId === v.id ? 'true' : 'false'}"
        >
          <td>
            <div class="yx-an-video-cell">
              <div class="yx-an-mini-thumb" style="background:${sanitizeText(v.gradient)}">
                <span>${sanitizeText(v.duration)}</span>
              </div>
              <div>
                <div class="yx-an-video-title">${sanitizeText(v.title)}</div>
                <div class="yx-an-video-meta">${sanitizeText(v.format)} · ${sanitizeText(v.publishedAgo)}</div>
              </div>
            </div>
          </td>
          <td><strong>${AnalyticsAdapter.formatCompact(v.views)}</strong></td>
          <td>${AnalyticsAdapter.formatHours(v.watchTimeHours)}</td>
          <td>${v.ctr}%</td>
          <td>${v.retentionPct}%</td>
          <td>+${v.subsGained.toLocaleString('en-US')}</td>
          <td>${AnalyticsAdapter.formatCurrency(v.estRevenue)}</td>
        </tr>
      `
      )
      .join('');

    tabBodyHtml = `
      ${drilldownHtml}
      ${renderSortableTable({
        caption: 'Top performing videos breakdown',
        activeSort: analyticsState.videoSort,
        sortAction: 'analytics-sort-videos',
        headers: [
          { label: 'Video' },
          { label: 'Views', sortKey: 'views' },
          { label: 'Watch Time' },
          { label: 'CTR', sortKey: 'ctr' },
          { label: 'Retention', sortKey: 'retention' },
          { label: 'Subs', sortKey: 'subsGained' },
          { label: 'Est. Rev', sortKey: 'estRevenue' }
        ],
        rowsHtml
      })}
    `;
  } else if (analyticsState.activeTab === 'traffic') {
    const segColors = ['var(--yx-accent)', 'var(--yx-good)', '#60a5fa', 'var(--yx-fix)', 'var(--yx-muted)'];
    tabBodyHtml = `
      <div class="yx-an-two-col">
        <div class="yx-an-subpanel">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">TRAFFIC SOURCES</span>
            ${VerdictBadge({ status: 'good', text: 'Good' })}
          </div>
          <div class="yx-an-stacked-bar" aria-label="Traffic source share bar">
            ${d.trafficSources
              .map(
                (src, idx) =>
                  `<div style="width:${Number(src.sharePct)}%;background:${segColors[idx % segColors.length]}" title="${sanitizeText(`${src.name}: ${src.sharePct}%`)}"></div>`
              )
              .join('')}
          </div>
          <div class="yx-an-bars-list">
            ${d.trafficSources
              .map(
                (src, idx) => `
              <div class="yx-an-traffic-row">
                <div class="yx-an-bar-head">
                  <span class="yx-an-dot-label"><i style="background:${segColors[idx % segColors.length]}"></i>${sanitizeText(src.name)}</span>
                  <strong>${src.sharePct}% · ${AnalyticsAdapter.formatCompact(src.views)}</strong>
                </div>
                <div class="yx-an-traffic-meta">CTR ${src.ctr}% · Retention ${src.retentionPct}%</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="yx-an-subpanel">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">RETENTION BENCHMARK</span>
            ${VerdictBadge({ status: 'good', text: 'Good' })}
          </div>
          ${renderRetentionCurveSvg({
            labels: d.retentionCurve.labels,
            channel: d.retentionCurve.channel,
            benchmark: d.retentionCurve.benchmark,
            dipIndex: d.retentionCurve.dipIndex
          })}
          <div class="yx-an-drill-kpis">
            <div class="yx-an-mini-stat"><span>30s Hook</span><strong>${d.retentionCurve.hook30s}%</strong></div>
            <div class="yx-an-mini-stat"><span>Mid-Video Hold</span><strong>${d.retentionCurve.midHold}%</strong></div>
            <div class="yx-an-mini-stat"><span>End Screen Hold</span><strong>${d.retentionCurve.endHold}%</strong></div>
          </div>
          <p class="yx-an-subpanel-note">${sanitizeText(d.retentionCurve.note)}</p>
        </div>
      </div>
    `;
  } else {
    const defaultSlot = localHeatmap.topSlots[0] || { dayIdx: 3, slotIdx: 2 };
    const slot = analyticsState.selectedSlot || { dayIdx: defaultSlot.dayIdx, slotIdx: defaultSlot.slotIdx };
    const picked = localHeatmap.matrix?.[slot.dayIdx]?.[slot.slotIdx] || localHeatmap.topSlots[0];
    tabBodyHtml = `
      <div class="yx-an-two-col">
        <div class="yx-an-subpanel">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">AUDIENCE ONLINE HEATMAP (${sanitizeText(tz)})</span>
            ${VerdictBadge({ status: 'good', text: 'Good' })}
          </div>
          ${renderHeatmapGridHtml(localHeatmap, slot, 'analytics-select-slot')}
        </div>

        <div class="yx-an-subpanel">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">SELECTED PUBLISH WINDOW</span>
            ${VerdictBadge({ status: 'good', text: 'Good' })}
          </div>
          <div class="yx-an-slot-callout">
            <strong>${sanitizeText(`${picked.day} · ${picked.slot} ${tz}`)}</strong>
            <span>${sanitizeText(`${picked.velocityLift} 2h velocity · Best for ${picked.bestFormat}`)}</span>
          </div>
          <div class="yx-an-top-slots">
            ${localHeatmap.topSlots
              .map(
                (t, idx) => `
              <div class="yx-an-top-slot-row">
                <span>#${idx + 1} ${sanitizeText(`${t.day} ${t.slot} ${tz}`)}</span>
                <strong>${sanitizeText(t.velocityLift)} (${t.score}/100)</strong>
              </div>
            `
              )
              .join('')}
          </div>
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="go-route" data-payload="scheduler">
            Schedule Next Upload →
          </button>
        </div>
      </div>
    `;
  }

  const workspaceHtml = `
    <section class="yx-card yx-an-workspace" aria-label="Channel analytics deep dive">
      <div class="yx-an-subtoolbar">
        <div class="yx-kw-tabs" role="tablist">
          <button type="button" class="yx-kw-tab ${analyticsState.activeTab === 'videos' ? 'is-active' : ''}" data-action="analytics-tab" data-payload="videos">Top Videos (${filteredVideos.length})</button>
          <button type="button" class="yx-kw-tab ${analyticsState.activeTab === 'traffic' ? 'is-active' : ''}" data-action="analytics-tab" data-payload="traffic">Traffic &amp; Retention</button>
          <button type="button" class="yx-kw-tab ${analyticsState.activeTab === 'heatmap' ? 'is-active' : ''}" data-action="analytics-tab" data-payload="heatmap">Best Time to Post</button>
        </div>
        ${
          analyticsState.activeTab === 'videos'
            ? `
          <select id="yx-an-format-select" class="yx-an-select" aria-label="Filter videos by format">
            ${['All', 'Long-form', 'Shorts']
              .map((fmt) => `<option value="${sanitizeText(fmt)}" ${analyticsState.formatFilter === fmt ? 'selected' : ''}>${sanitizeText(fmt)}</option>`)
              .join('')}
          </select>
        `
            : ''
        }
      </div>
      ${tabBodyHtml}
    </section>
  `;

  return `<div class="yx-analytics-view">${renderGrowHeader('analytics')}${heroHtml}${kpiStripHtml}${workspaceHtml}</div>`;
}

function renderSubscribersView() {
  if (analyticsState.loading || !analyticsState.data) {
    return `
      <div class="yx-card">${Skeleton({ lines: 4 })}</div>
      <div class="yx-card">${Skeleton({ lines: 7 })}</div>
    `;
  }

  const d = analyticsState.data;
  const s = d.summary;
  const subs = d.subscribers;
  const tz = getUserTimeZoneAbbr();
  const localSubHeatmap = localizeHeatmap(subs.when.heatmap);
  const peakSlot = localSubHeatmap.topSlots[0] || { day: 'Thu', slot: '12–3p', dayIdx: 3, slotIdx: 2 };
  const peakWindowLabel = `${peakSlot.day} ${peakSlot.slot} ${tz}`;
  const sortedConverters = getAnalyticsFilteredVideos(d.videos, 'All', subscribersState.sortBy);
  const topVideo = sortedConverters[0] || d.videos[0];

  const heroHtml = `
    <section class="yx-card yx-an-hero" aria-label="Subscriber growth summary">
      <div class="yx-an-hero-left">
        <div class="yx-an-hero-head">
          <span class="yx-eyebrow">${icon('user-plus', { size: 15 })} CHANNEL SUBSCRIBERS · ${sanitizeText(d.rangeLabel)}</span>
          ${VerdictBadge({ status: 'good', text: 'Good' })}
        </div>
        <div class="yx-an-hero-metric-row">
          <strong class="yx-an-hero-val">${d.channel.totalSubscribers.toLocaleString('en-US')}</strong>
          <span class="yx-an-meta-inline">+${s.subscribersNet.toLocaleString('en-US')} net (${sanitizeText(s.subsDelta)})</span>
        </div>
        <p class="yx-an-hero-note">Gained ${s.subscribersGained.toLocaleString('en-US')} · Lost ${s.subscribersLost.toLocaleString('en-US')} · Top converter: ${topVideo.subsPer1k}/1K views.</p>
        <div class="yx-an-hero-actions">
          <button type="button" class="yx-btn-primary" data-action="subs-inspect-top" data-payload="${sanitizeText(topVideo.id)}">
            ${icon('trending-up', { size: 15 })}
            <span>Inspect Top Converter</span>
          </button>
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="go-route" data-payload="ideas">
            Generate Similar Idea
          </button>
        </div>
      </div>

      <div class="yx-an-hero-right">
        <div class="yx-an-subpanel-head">
          <span class="yx-eyebrow">NET SUBSCRIBER VELOCITY</span>
          <span class="yx-an-meta-inline">${sanitizeText(subs.who.repeatLift)} repeat-viewer lift</span>
        </div>
        ${renderTrendChartSvg({
          labels: d.trends.labels,
          values: d.trends.subscribers,
          formatValue: (v) => `+${AnalyticsAdapter.formatCompact(v)}`,
          status: 'good'
        })}
      </div>
    </section>
  `;

  const summaryStripHtml = `
    <section class="yx-grid-3" aria-label="Subscriber conversion pillars">
      <article class="yx-card">
        <div class="yx-card-top">
          <span class="yx-eyebrow">${icon('users', { size: 14 })} WHO SUBSCRIBED</span>
          ${VerdictBadge({ status: 'good', text: 'Good' })}
        </div>
        <div class="yx-metric-row"><strong class="yx-an-kpi-val">${subs.who.newPct}% New</strong></div>
        <h3 class="yx-card-title">${sanitizeText(subs.who.topPersona)} (${subs.who.returningPct}% returning).</h3>
      </article>

      <article class="yx-card">
        <div class="yx-card-top">
          <span class="yx-eyebrow">${icon('clock', { size: 14 })} WHEN THEY CONVERT</span>
          ${VerdictBadge({ status: 'good', text: 'Good' })}
        </div>
        <div class="yx-metric-row"><strong class="yx-an-kpi-val">${sanitizeText(peakWindowLabel)}</strong></div>
        <h3 class="yx-card-title">${subs.when.first48hPct}% of new subs join within 48h.</h3>
      </article>

      <article class="yx-card">
        <div class="yx-card-top">
          <span class="yx-eyebrow">${icon('target', { size: 14 })} WHAT CONVERTED BEST</span>
          ${VerdictBadge({ status: 'good', text: 'Good' })}
        </div>
        <div class="yx-metric-row"><strong class="yx-an-kpi-val">+${topVideo.subsGained.toLocaleString('en-US')} Subs</strong></div>
        <h3 class="yx-card-title">${sanitizeText(topVideo.title)}</h3>
      </article>
    </section>
  `;

  let tabBodyHtml = '';
  if (subscribersState.activeTab === 'what') {
    const rowsHtml = sortedConverters
      .map(
        (v) => `
        <tr
          class="yx-an-row-clickable"
          data-action="subs-inspect-top"
          data-payload="${sanitizeText(v.id)}"
          tabindex="0"
          role="button"
        >
          <td>
            <div class="yx-an-video-title">${sanitizeText(v.title)}</div>
            <div class="yx-an-video-meta">${sanitizeText(v.format)} · ${sanitizeText(v.publishedAgo)}</div>
          </td>
          <td><strong>+${v.subsGained.toLocaleString('en-US')}</strong></td>
          <td>${v.subsPer1k}/1K</td>
          <td>${AnalyticsAdapter.formatCompact(v.views)}</td>
          <td>${sanitizeText(v.avgWatchBeforeSub)}</td>
        </tr>
      `
      )
      .join('');

    tabBodyHtml = `
      ${renderSortableTable({
        caption: 'Videos converting viewers into subscribers',
        activeSort: subscribersState.sortBy,
        sortAction: 'subs-sort',
        headers: [
          { label: 'Video' },
          { label: 'Subs Gained', sortKey: 'subsGained' },
          { label: 'Subs / 1K', sortKey: 'subsPer1k' },
          { label: 'Views', sortKey: 'views' },
          { label: 'Avg Watch' }
        ],
        rowsHtml
      })}
      <div class="yx-an-subpanel" style="margin-top:16px">
        <div class="yx-an-subpanel-head">
          <span class="yx-eyebrow">SUBSCRIPTION SOURCES</span>
          ${VerdictBadge({ status: 'good', text: 'Good' })}
        </div>
        <div class="yx-an-bars-grid">
          ${subs.sources
            .map(
              (src) => `
            <div class="yx-an-bar-row">
              <div class="yx-an-bar-head"><span>${sanitizeText(src.label)}</span><strong>${src.pct}%</strong></div>
              <div class="yx-thumb-bar-track"><div class="yx-thumb-bar-fill is-good" style="width:${Number(src.pct)}%"></div></div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (subscribersState.activeTab === 'who') {
    const renderMiniBars = (items = []) =>
      items
        .map(
          (item) => `
        <div class="yx-an-bar-row">
          <div class="yx-an-bar-head"><span>${sanitizeText(item.label)}</span><strong>${item.pct}%</strong></div>
          <div class="yx-thumb-bar-track"><div class="yx-thumb-bar-fill is-good" style="width:${Number(item.pct)}%"></div></div>
        </div>
      `
        )
        .join('');

    tabBodyHtml = `
      <div class="yx-an-two-col">
        <div class="yx-an-subpanel">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">TOP GEOGRAPHIES</span>
            ${VerdictBadge({ status: 'good', text: 'Good' })}
          </div>
          <div class="yx-an-bars-list">${renderMiniBars(subs.who.geographies)}</div>
        </div>
        <div class="yx-an-subpanel">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">AGE &amp; DEVICES</span>
            ${VerdictBadge({ status: 'good', text: 'Good' })}
          </div>
          <div class="yx-an-bars-list">${renderMiniBars(subs.who.ages)}</div>
          <div class="yx-an-bars-list" style="margin-top:12px">${renderMiniBars(subs.who.devices)}</div>
          <div class="yx-an-chip-cloud">
            ${subs.who.interests.map((tag) => `<span class="yx-tag-pill">${sanitizeText(tag)}</span>`).join('')}
          </div>
        </div>
      </div>
    `;
  } else {
    const slot = analyticsState.selectedSlot || { dayIdx: peakSlot.dayIdx, slotIdx: peakSlot.slotIdx };
    tabBodyHtml = `
      <div class="yx-an-two-col">
        <div class="yx-an-subpanel">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">SUBSCRIBER ACTIVITY HEATMAP (${sanitizeText(tz)})</span>
            ${VerdictBadge({ status: 'good', text: 'Good' })}
          </div>
          ${renderHeatmapGridHtml(localSubHeatmap, slot, 'analytics-select-slot')}
        </div>
        <div class="yx-an-subpanel">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">POST-PUBLISH CONVERSION TIMING</span>
            ${VerdictBadge({ status: 'good', text: 'Good' })}
          </div>
          <div class="yx-an-bars-list">
            ${subs.when.postPublishWindows
              .map(
                (w) => `
              <div class="yx-an-bar-row">
                <div class="yx-an-bar-head"><span>${sanitizeText(w.label)}</span><strong>${w.pct}%</strong></div>
                <div class="yx-thumb-bar-track"><div class="yx-thumb-bar-fill is-good" style="width:${Number(w.pct)}%"></div></div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  const workspaceHtml = `
    <section class="yx-card yx-an-workspace" aria-label="Subscriber insights breakdown">
      <div class="yx-kw-tabs" role="tablist">
        <button type="button" class="yx-kw-tab ${subscribersState.activeTab === 'what' ? 'is-active' : ''}" data-action="subs-tab" data-payload="what">What Converted</button>
        <button type="button" class="yx-kw-tab ${subscribersState.activeTab === 'who' ? 'is-active' : ''}" data-action="subs-tab" data-payload="who">Who Subscribed</button>
        <button type="button" class="yx-kw-tab ${subscribersState.activeTab === 'when' ? 'is-active' : ''}" data-action="subs-tab" data-payload="when">When They Subscribed</button>
      </div>
      ${tabBodyHtml}
    </section>
  `;

  return `<div class="yx-subscribers-view">${renderGrowHeader('subscribers')}${heroHtml}${summaryStripHtml}${workspaceHtml}</div>`;
}

function syncEarningsCalculatorLiveUI(container) {
  const calc = AnalyticsAdapter.calculateEarnings(earningsState);
  const setText = (sel, text) => {
    const el = container.querySelector(sel);
    if (el) el.textContent = text;
  };
  const setWidth = (sel, pct) => {
    const el = container.querySelector(sel);
    if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  };

  setText('#yx-earn-val-long-views', AnalyticsAdapter.formatCompact(earningsState.monthlyLongViews));
  setText('#yx-earn-val-long-rpm', `$${Number(earningsState.longRpm).toFixed(2)}`);
  setText('#yx-earn-val-shorts-views', AnalyticsAdapter.formatCompact(earningsState.monthlyShortsViews));
  setText('#yx-earn-val-sponsors', AnalyticsAdapter.formatCurrency(earningsState.monthlySponsors));
  setText('#yx-earn-val-goal', AnalyticsAdapter.formatCurrency(earningsState.goalMonthly));

  setText('#yx-earn-monthly-total', AnalyticsAdapter.formatCurrency(calc.monthlyTotal));
  setText('#yx-earn-annual-total', `${AnalyticsAdapter.formatCurrency(calc.annualTotal)} / yr`);
  setText('#yx-earn-daily-rate', `${AnalyticsAdapter.formatCurrency(calc.dailyRate)} / day`);
  setText('#yx-earn-blended-rpm', `$${calc.blendedRpm.toFixed(2)} blended RPM`);

  setText('#yx-earn-share-long', `${AnalyticsAdapter.formatCurrency(calc.longFormAdSense)} (${calc.shares.longPct}%)`);
  setText('#yx-earn-share-shorts', `${AnalyticsAdapter.formatCurrency(calc.shortsAdSense)} (${calc.shares.shortsPct}%)`);
  setText('#yx-earn-share-sponsors', `${AnalyticsAdapter.formatCurrency(calc.sponsors)} (${calc.shares.sponsorPct}%)`);

  setWidth('#yx-earn-bar-long', calc.shares.longPct);
  setWidth('#yx-earn-bar-shorts', calc.shares.shortsPct);
  setWidth('#yx-earn-bar-sponsors', calc.shares.sponsorPct);

  setText(
    '#yx-earn-goal-note',
    calc.viewsForGoal > 0
      ? `Target ${AnalyticsAdapter.formatCurrency(earningsState.goalMonthly)}/mo needs ${AnalyticsAdapter.formatCompact(calc.viewsForGoal)} long-form views.`
      : `Target ${AnalyticsAdapter.formatCurrency(earningsState.goalMonthly)}/mo reached with current mix.`
  );
}

function renderEarningsView() {
  if (analyticsState.loading || !analyticsState.data) {
    return `
      <div class="yx-card">${Skeleton({ lines: 4 })}</div>
      <div class="yx-card">${Skeleton({ lines: 7 })}</div>
    `;
  }

  const d = analyticsState.data;
  const s = d.summary;
  const calc = AnalyticsAdapter.calculateEarnings(earningsState);
  const filteredVideos = getAnalyticsFilteredVideos(d.videos, earningsState.formatFilter, earningsState.sortBy);

  const heroHtml = `
    <section class="yx-card yx-an-hero" aria-label="Channel estimated revenue">
      <div class="yx-an-hero-left">
        <div class="yx-an-hero-head">
          <span class="yx-eyebrow">${icon('dollar-sign', { size: 15 })} ESTIMATED AD REVENUE · ${sanitizeText(d.rangeLabel)}</span>
          ${VerdictBadge({ status: 'good', text: 'Good' })}
        </div>
        <div class="yx-an-hero-metric-row">
          <strong class="yx-an-hero-val">${AnalyticsAdapter.formatCurrency(s.estimatedRevenue)}</strong>
          <span class="yx-an-meta-inline">$${s.blendedRpm.toFixed(2)} blended RPM · ${sanitizeText(s.revenueDelta)}</span>
        </div>
        <p class="yx-an-hero-note">${calc.shares.longPct}% from long-form AdSense ($${d.channel.avgLongRpm.toFixed(2)} RPM) across ${AnalyticsAdapter.formatCompact(s.views)} views.</p>
        <div class="yx-an-hero-actions">
          <button type="button" class="yx-btn-primary" data-action="earnings-copy-forecast">
            ${icon('copy', { size: 15 })}
            <span>Copy Forecast</span>
          </button>
          <button type="button" class="yx-btn-ghost yx-btn-sm" data-action="earnings-reset">
            Reset Baseline
          </button>
        </div>
      </div>

      <div class="yx-an-hero-right">
        <div class="yx-an-subpanel-head">
          <span class="yx-eyebrow">REVENUE TREND</span>
          <span class="yx-an-meta-inline">${calc.shares.longPct}% Long-form AdSense</span>
        </div>
        ${renderTrendChartSvg({
          labels: d.trends.labels,
          values: d.trends.revenue,
          formatValue: (v) => AnalyticsAdapter.formatCurrency(v),
          status: 'good'
        })}
      </div>
    </section>
  `;

  const calculatorBodyHtml = earningsState.forecastOpen
    ? `
      <div class="yx-an-toolbar-group" role="group" aria-label="Niche RPM presets">
        ${AnalyticsAdapter.RPM_PRESETS.map(
          (p) => `
          <button
            type="button"
            class="yx-kw-chip ${earningsState.presetId === p.id ? 'is-active' : ''}"
            data-action="earnings-preset"
            data-payload="${sanitizeText(p.id)}"
          >
            ${sanitizeText(p.label)}
          </button>
        `
        ).join('')}
      </div>

      <div class="yx-earn-calc-grid">
        <div class="yx-earn-sliders">
          <label class="yx-earn-slider-row">
            <span class="yx-an-bar-head"><span>Monthly Long-Form Views</span><strong id="yx-earn-val-long-views">${AnalyticsAdapter.formatCompact(earningsState.monthlyLongViews)}</strong></span>
            <input type="range" class="yx-range-input" data-earn-field="monthlyLongViews" min="50000" max="2000000" step="5000" value="${Number(earningsState.monthlyLongViews)}" />
          </label>
          <label class="yx-earn-slider-row">
            <span class="yx-an-bar-head"><span>Long-Form RPM</span><strong id="yx-earn-val-long-rpm">$${Number(earningsState.longRpm).toFixed(2)}</strong></span>
            <input type="range" class="yx-range-input" data-earn-field="longRpm" min="2" max="25" step="0.2" value="${Number(earningsState.longRpm)}" />
          </label>
          <label class="yx-earn-slider-row">
            <span class="yx-an-bar-head"><span>Monthly Shorts Views</span><strong id="yx-earn-val-shorts-views">${AnalyticsAdapter.formatCompact(earningsState.monthlyShortsViews)}</strong></span>
            <input type="range" class="yx-range-input" data-earn-field="monthlyShortsViews" min="0" max="3000000" step="5000" value="${Number(earningsState.monthlyShortsViews)}" />
          </label>
          <label class="yx-earn-slider-row">
            <span class="yx-an-bar-head"><span>Monthly Sponsors / Affiliates</span><strong id="yx-earn-val-sponsors">${AnalyticsAdapter.formatCurrency(earningsState.monthlySponsors)}</strong></span>
            <input type="range" class="yx-range-input" data-earn-field="monthlySponsors" min="0" max="15000" step="250" value="${Number(earningsState.monthlySponsors)}" />
          </label>
          <label class="yx-earn-slider-row">
            <span class="yx-an-bar-head"><span>Monthly Target Goal</span><strong id="yx-earn-val-goal">${AnalyticsAdapter.formatCurrency(earningsState.goalMonthly)}</strong></span>
            <input type="range" class="yx-range-input" data-earn-field="goalMonthly" min="2000" max="30000" step="500" value="${Number(earningsState.goalMonthly)}" />
          </label>
        </div>

        <div class="yx-an-subpanel yx-earn-output">
          <div class="yx-an-subpanel-head">
            <span class="yx-eyebrow">PROJECTED MONTHLY EARNINGS</span>
            <span id="yx-earn-blended-rpm" class="yx-an-meta-inline">$${calc.blendedRpm.toFixed(2)} blended RPM</span>
          </div>
          <strong id="yx-earn-monthly-total" class="yx-earn-total-val">${AnalyticsAdapter.formatCurrency(calc.monthlyTotal)}</strong>
          <div class="yx-earn-submetrics">
            <span id="yx-earn-annual-total">${AnalyticsAdapter.formatCurrency(calc.annualTotal)} / yr</span>
            <span id="yx-earn-daily-rate">${AnalyticsAdapter.formatCurrency(calc.dailyRate)} / day</span>
          </div>

          <div class="yx-an-bars-list">
            <div class="yx-an-bar-row">
              <div class="yx-an-bar-head"><span>Long-Form AdSense</span><strong id="yx-earn-share-long">${AnalyticsAdapter.formatCurrency(calc.longFormAdSense)} (${calc.shares.longPct}%)</strong></div>
              <div class="yx-thumb-bar-track"><div id="yx-earn-bar-long" class="yx-thumb-bar-fill is-good" style="width:${calc.shares.longPct}%"></div></div>
            </div>
            <div class="yx-an-bar-row">
              <div class="yx-an-bar-head"><span>Sponsors &amp; Affiliates</span><strong id="yx-earn-share-sponsors">${AnalyticsAdapter.formatCurrency(calc.sponsors)} (${calc.shares.sponsorPct}%)</strong></div>
              <div class="yx-thumb-bar-track"><div id="yx-earn-bar-sponsors" class="yx-thumb-bar-fill is-good" style="width:${calc.shares.sponsorPct}%"></div></div>
            </div>
            <div class="yx-an-bar-row">
              <div class="yx-an-bar-head"><span>Shorts AdSense</span><strong id="yx-earn-share-shorts">${AnalyticsAdapter.formatCurrency(calc.shortsAdSense)} (${calc.shares.shortsPct}%)</strong></div>
              <div class="yx-thumb-bar-track"><div id="yx-earn-bar-shorts" class="yx-thumb-bar-fill is-fix" style="width:${calc.shares.shortsPct}%"></div></div>
            </div>
          </div>
          <p id="yx-earn-goal-note" class="yx-an-subpanel-note">
            ${
              calc.viewsForGoal > 0
                ? `Target ${AnalyticsAdapter.formatCurrency(earningsState.goalMonthly)}/mo needs ${AnalyticsAdapter.formatCompact(calc.viewsForGoal)} long-form views.`
                : `Target ${AnalyticsAdapter.formatCurrency(earningsState.goalMonthly)}/mo reached with current mix.`
            }
          </p>
        </div>
      </div>
    `
    : '';

  const calculatorHtml = `
    <section class="yx-card yx-earn-calc" aria-label="Interactive earnings calculator">
      <div class="yx-an-subpanel-head">
        <div class="yx-an-hero-metric-row">
          <span class="yx-eyebrow">${icon('sliders-horizontal', { size: 15 })} MONTHLY FORECAST</span>
          <strong class="yx-an-meta-inline">${AnalyticsAdapter.formatCurrency(calc.monthlyTotal)} / mo</strong>
        </div>
        <div class="yx-an-toolbar-group">
          ${VerdictBadge({ status: 'good', text: 'Good' })}
          <button
            type="button"
            class="yx-btn-ghost yx-btn-sm"
            data-action="earnings-toggle-forecast"
            aria-expanded="${earningsState.forecastOpen ? 'true' : 'false'}"
          >
            ${earningsState.forecastOpen ? 'Hide Forecast' : 'Forecast'}
          </button>
        </div>
      </div>
      ${calculatorBodyHtml}
    </section>
  `;

  const rowsHtml = filteredVideos
    .map(
      (v) => `
      <tr
        class="yx-an-row-clickable"
        data-action="subs-inspect-top"
        data-payload="${sanitizeText(v.id)}"
        tabindex="0"
        role="button"
      >
        <td>
          <div class="yx-an-video-title">${sanitizeText(v.title)}</div>
          <div class="yx-an-video-meta">${sanitizeText(v.format)} · ${sanitizeText(v.publishedAgo)}</div>
        </td>
        <td>${AnalyticsAdapter.formatCompact(v.views)}</td>
        <td>$${v.rpm.toFixed(2)}</td>
        <td>${AnalyticsAdapter.formatCurrency(v.estRevenueLow)} – ${AnalyticsAdapter.formatCurrency(v.estRevenueHigh)}</td>
        <td><strong>${AnalyticsAdapter.formatCurrency(v.estRevenue)}</strong></td>
      </tr>
    `
    )
    .join('');

  const tableHtml = `
    <section class="yx-card yx-an-workspace" aria-label="Per-video earnings estimate">
      <div class="yx-an-subtoolbar">
        <span class="yx-eyebrow">PER-VIDEO EARNINGS</span>
        <select id="yx-earn-format-select" class="yx-an-select" aria-label="Filter earnings videos by format">
          ${['All', 'Long-form', 'Shorts']
            .map((fmt) => `<option value="${sanitizeText(fmt)}" ${earningsState.formatFilter === fmt ? 'selected' : ''}>${sanitizeText(fmt)}</option>`)
            .join('')}
        </select>
      </div>
      ${renderSortableTable({
        caption: 'Per-video estimated AdSense earnings',
        activeSort: earningsState.sortBy,
        sortAction: 'earnings-sort',
        headers: [
          { label: 'Video' },
          { label: 'Views', sortKey: 'views' },
          { label: 'RPM', sortKey: 'rpm' },
          { label: 'Est. Range' },
          { label: 'Point Est.', sortKey: 'estRevenue' }
        ],
        rowsHtml
      })}
    </section>
  `;

  return `<div class="yx-earnings-view">${renderGrowHeader('earnings')}${heroHtml}${calculatorHtml}${tableHtml}</div>`;
}

function renderCommentsView() {
  if (commentsState.loading || !commentsState.data) {
    return `
      <div class="yx-card">${Skeleton({ lines: 3 })}</div>
      <div class="yx-card">${Skeleton({ lines: 8 })}</div>
    `;
  }

  const inbox = commentsState.data;
  const allComments = inbox.comments || [];
  const insights = CommentsAdapter.computeInsights(allComments);
  const filtered = CommentsAdapter.filterComments(allComments, {
    filter: commentsState.filter,
    videoId: commentsState.videoId,
    sentiment: commentsState.sentiment,
    topic: commentsState.topic,
    query: commentsState.query
  });

  let selected =
    filtered.find((c) => c.id === commentsState.selectedId) ||
    filtered[0] ||
    allComments.find((c) => c.id === commentsState.selectedId) ||
    null;
  if (filtered.length > 0 && selected && !filtered.some((c) => c.id === selected.id)) {
    selected = filtered[0];
  }
  if (selected) {
    commentsState.selectedId = selected.id;
  }

  const sentimentLabel = (s) =>
    s === 'positive' ? 'Positive' : s === 'critical' ? 'Needs Care' : 'Neutral';
  const sentimentBadgeClass = (s) =>
    s === 'positive' ? 'yx-badge-good' : s === 'critical' ? 'yx-badge-problem' : 'yx-badge-info';

  const activeKpiKey =
    commentsState.topic !== 'all'
      ? 'topic'
      : commentsState.sentiment !== 'all'
        ? 'sentiment'
        : commentsState.filter === 'unanswered' &&
            commentsState.videoId === 'all' &&
            !commentsState.query.trim()
          ? 'unanswered'
          : null;

  const kpiStripHtml = `
    <section class="yx-cm-kpi-strip" aria-label="Comments overview metrics">
      <button
        type="button"
        class="yx-card yx-an-kpi-tile yx-cm-kpi-tile ${activeKpiKey === 'unanswered' ? 'is-active' : ''}"
        data-action="comments-kpi-unanswered"
      >
        <div class="yx-cm-kpi-top">
          <span class="yx-eyebrow">UNANSWERED</span>
        </div>
        <div class="yx-an-kpi-val">${insights.unanswered}</div>
        <div class="yx-cm-kpi-note">${insights.unansweredQuestions} questions · ${insights.answered} done</div>
      </button>

      <button
        type="button"
        class="yx-card yx-an-kpi-tile yx-cm-kpi-tile ${activeKpiKey === 'sentiment' ? 'is-active' : ''}"
        data-action="comments-kpi-sentiment"
        data-payload="positive"
      >
        <div class="yx-cm-kpi-top">
          <span class="yx-eyebrow">POSITIVE SENTIMENT</span>
        </div>
        <div class="yx-an-kpi-val">${insights.positivePct}%</div>
        <div class="yx-cm-sent-bar" aria-hidden="true">
          <span class="is-good" style="width:${insights.positivePct}%"></span>
          <span class="is-neutral" style="width:${insights.neutralPct}%"></span>
          <span class="is-problem" style="width:${insights.criticalPct}%"></span>
        </div>
      </button>

      <button
        type="button"
        class="yx-card yx-an-kpi-tile yx-cm-kpi-tile ${activeKpiKey === 'topic' ? 'is-active' : ''}"
        data-action="comments-kpi-topic"
        data-payload="${sanitizeText(insights.topTopic.topic)}"
      >
        <div class="yx-cm-kpi-top">
          <span class="yx-eyebrow">TOP TOPIC</span>
        </div>
        <div class="yx-cm-kpi-topic">${sanitizeText(insights.topTopic.topic)}</div>
        <div class="yx-cm-kpi-note">${insights.topTopic.count} mentions · ${insights.topTopic.unanswered} open</div>
      </button>

      <div class="yx-card yx-an-kpi-tile yx-cm-kpi-tile yx-cm-kpi-static">
        <div class="yx-cm-kpi-top">
          <span class="yx-eyebrow">REPLY BOOST</span>
        </div>
        <div class="yx-an-kpi-val">${sanitizeText(String(inbox.replyVelocityLift || '+19%').replace(/\s*VPH/i, ''))}</div>
        <div class="yx-cm-kpi-note">First-hour reply lift</div>
      </div>
    </section>
  `;

  const topicPillsHtml = insights.topics
    .map(
      (t) => `
      <button
        type="button"
        class="yx-kw-chip ${commentsState.topic === t.topic ? 'is-active' : ''}"
        data-action="comments-toggle-topic"
        data-payload="${sanitizeText(t.topic)}"
      >
        ${sanitizeText(t.topic)} · ${t.count}
      </button>
    `
    )
    .join('');

  const insightsDrawerHtml = `
    <details class="yx-card yx-cm-insights" ${commentsState.insightsOpen ? 'open' : ''}>
      <summary class="yx-cm-insights-summary">
        <span class="yx-stat-label-inline">
          ${icon('sparkles', { size: 15 })}
          <strong>Sentiment &amp; Topic Insights</strong>
          <span class="yx-muted yx-cm-insights-meta">
            ${insights.positivePct}% positive · ${insights.topics.length} active topics
          </span>
        </span>
        <span class="yx-link-quiet">${commentsState.insightsOpen ? 'Hide' : 'Inspect'}</span>
      </summary>
      <div class="yx-cm-insights-body">
        <div class="yx-cm-insights-grid">
          <div class="yx-cm-insight-col">
            <div class="yx-eyebrow">SENTIMENT BREAKDOWN</div>
            <div class="yx-cm-bars">
              ${[
                { id: 'positive', label: 'Positive', count: insights.positive, pct: insights.positivePct, cls: 'is-good' },
                { id: 'neutral', label: 'Neutral / Questions', count: insights.neutral, pct: insights.neutralPct, cls: 'is-info' },
                { id: 'critical', label: 'Needs Care', count: insights.critical, pct: insights.criticalPct, cls: 'is-problem' }
              ]
                .map(
                  (row) => `
                <button
                  type="button"
                  class="yx-cm-bar-btn ${commentsState.sentiment === row.id ? 'is-active' : ''}"
                  data-action="comments-filter-sentiment"
                  data-payload="${row.id}"
                >
                  <div class="yx-an-bar-head">
                    <span>${sanitizeText(row.label)}</span>
                    <strong>${row.count} (${row.pct}%)</strong>
                  </div>
                  <div class="yx-cm-bar-track">
                    <div class="yx-cm-bar-fill ${row.cls}" style="width:${row.pct}%"></div>
                  </div>
                </button>
              `
                )
                .join('')}
            </div>
          </div>

          <div class="yx-cm-insight-col">
            <div class="yx-eyebrow">TOPICS &amp; REQUESTS</div>
            <div class="yx-cm-topic-chips">${topicPillsHtml}</div>
            <div class="yx-cm-request-box">
              <div class="yx-cm-request-title">
                ${insights.requests.length} viewers asked for follow-up builds and repos.
              </div>
              <button
                type="button"
                class="yx-btn-ghost yx-btn-sm"
                data-action="comments-research-keyword"
                data-payload="${sanitizeText(insights.topRequestKeyword)}"
              >
                Research in Keywords →
              </button>
            </div>
          </div>
        </div>
      </div>
    </details>
  `;

  const filterChips = [
    { id: 'unanswered', label: `Unanswered (${insights.unanswered})` },
    { id: 'all', label: `All (${insights.total})` },
    { id: 'questions', label: `Questions (${insights.unansweredQuestions})` },
    { id: 'superfans', label: `Superfans (${insights.superfans})` },
    { id: 'replied', label: `Replied (${insights.answered})` }
  ];

  const activeSubCount =
    (commentsState.videoId !== 'all' ? 1 : 0) +
    (commentsState.sentiment !== 'all' ? 1 : 0) +
    (commentsState.topic !== 'all' ? 1 : 0) +
    (commentsState.query.trim() ? 1 : 0);

  const hasAnyFilter = commentsState.filter !== 'all' || activeSubCount > 0;

  const toolbarHtml = `
    <section class="yx-cm-toolbar" aria-label="Filter comments">
      <div class="yx-cm-toolbar-row">
        <div class="yx-cm-filter-chips" role="group" aria-label="Inbox view filter">
          ${filterChips
            .map(
              (chip) => `
            <button
              type="button"
              class="yx-kw-chip ${commentsState.filter === chip.id ? 'is-active' : ''}"
              data-action="comments-set-filter"
              data-payload="${chip.id}"
            >
              ${sanitizeText(chip.label)}
            </button>
          `
            )
            .join('')}
        </div>
        <div class="yx-cm-toolbar-actions">
          <button
            type="button"
            class="yx-btn-ghost yx-cm-filter-toggle"
            data-action="comments-toggle-filters"
            aria-expanded="${commentsState.filtersOpen ? 'true' : 'false'}"
          >
            ${icon('sliders-horizontal', { size: 15 })}
            <span>${activeSubCount > 0 ? `Filters (${activeSubCount})` : 'Filters'}</span>
          </button>
          ${
            hasAnyFilter
              ? `<button type="button" class="yx-link-quiet" data-action="comments-clear-filters">Reset</button>`
              : ''
          }
        </div>
      </div>
      <div class="yx-cm-filter-controls ${commentsState.filtersOpen ? 'is-open' : ''}">
        <select id="yx-cm-video-select" class="yx-an-select" aria-label="Filter comments by video">
          <option value="all" ${commentsState.videoId === 'all' ? 'selected' : ''}>All Videos</option>
          ${(inbox.videos || [])
            .map(
              (v) =>
                `<option value="${sanitizeText(v.id)}" ${commentsState.videoId === v.id ? 'selected' : ''}>${sanitizeText(v.title)}</option>`
            )
            .join('')}
        </select>
        <select id="yx-cm-sentiment-select" class="yx-an-select" aria-label="Filter comments by sentiment">
          <option value="all" ${commentsState.sentiment === 'all' ? 'selected' : ''}>All Sentiment</option>
          <option value="positive" ${commentsState.sentiment === 'positive' ? 'selected' : ''}>Positive</option>
          <option value="neutral" ${commentsState.sentiment === 'neutral' ? 'selected' : ''}>Neutral</option>
          <option value="critical" ${commentsState.sentiment === 'critical' ? 'selected' : ''}>Needs Care</option>
        </select>
        <input
          id="yx-cm-search"
          type="search"
          class="yx-kw-input yx-cm-search"
          value="${sanitizeText(commentsState.query)}"
          placeholder="Search viewer, topic, or comment..."
          aria-label="Search comments"
        />
      </div>
    </section>
  `;

  if (filtered.length === 0) {
    const emptyIsAllDone = commentsState.filter === 'unanswered' && insights.unanswered === 0;
    const emptyCard = `
      <section class="yx-card yx-cm-empty" aria-label="Comments inbox empty">
        <div class="yx-cm-empty-icon">${icon('check', { size: 22 })}</div>
        <h3>${emptyIsAllDone ? 'All caught up on viewer comments' : 'No comments match these filters'}</h3>
        <p class="yx-muted">
          ${
            emptyIsAllDone
              ? 'Every queued comment has a creator reply.'
              : 'Reset active topic, video, or search filters.'
          }
        </p>
        <button
          type="button"
          class="yx-btn-primary"
          data-action="${emptyIsAllDone ? 'comments-show-all' : 'comments-clear-filters'}"
        >
          ${emptyIsAllDone ? 'Show All Comments' : 'Reset Filters'}
        </button>
      </section>
    `;
    return `<div class="yx-comments-view">${kpiStripHtml}${insightsDrawerHtml}${toolbarHtml}${emptyCard}</div>`;
  }

  const listHtml = filtered
    .map((c) => {
      const isSelected = selected && selected.id === c.id;
      const isSending = commentsState.sendingId === c.id;
      const secondBadge =
        !c.answered && c.isQuestion
          ? `<span class="yx-badge yx-badge-fix">Question</span>`
          : c.isSuperfan
            ? `<span class="yx-badge yx-badge-info">Superfan</span>`
            : '';
      const metaLine = c.answered
        ? `${sanitizeText(c.topic)} · ${c.likes} likes · Replied ${sanitizeText(c.creatorReply?.postedAt || 'Just now')}`
        : `${sanitizeText(c.topic)} · ${c.likes} likes`;
      return `
        <article class="yx-card yx-cm-item ${isSelected ? 'is-selected' : ''} ${c.answered ? 'is-answered' : ''}">
          <button
            type="button"
            class="yx-cm-item-select"
            data-action="comments-select"
            data-payload="${sanitizeText(c.id)}"
            aria-pressed="${isSelected ? 'true' : 'false'}"
          >
            <div class="yx-cm-item-head">
              <div class="yx-cm-author-wrap">
                <span class="yx-cm-avatar is-${sanitizeText(c.avatarTone || 'accent')}">${sanitizeText(c.initials || 'YT')}</span>
                <div>
                  <div class="yx-cm-author-row">
                    <strong class="yx-cm-author">${sanitizeText(c.author)}</strong>
                    ${secondBadge}
                  </div>
                  <div class="yx-cm-meta">${sanitizeText(c.videoTitle)} · ${sanitizeText(c.publishedAt)}</div>
                </div>
              </div>
              <span class="yx-badge ${sentimentBadgeClass(c.sentiment)}">${sanitizeText(sentimentLabel(c.sentiment))}</span>
            </div>
            <p class="yx-cm-text">${sanitizeText(c.text)}</p>
          </button>
          <div class="yx-cm-item-foot">
            <span class="yx-cm-foot-meta">${metaLine}</span>
            ${
              c.answered
                ? ''
                : `<button
                    type="button"
                    class="yx-btn-ghost yx-btn-sm"
                    data-action="comments-quick-send"
                    data-payload="${sanitizeText(c.id)}"
                    ${isSending ? 'disabled' : ''}
                  >
                    ${isSending ? 'Sending...' : 'Quick Send'}
                  </button>`
            }
          </div>
        </article>
      `;
    })
    .join('');

  const showComposerForm =
    selected && (!selected.answered || commentsState.followupId === selected.id);
  const draftValue = selected ? getCommentDraftText(selected) : '';
  const isGenerating = selected && commentsState.generatingId === selected.id;
  const isSendingSelected = selected && commentsState.sendingId === selected.id;

  const composerHtml = selected
    ? `
    <div class="yx-cm-sheet-backdrop ${commentsState.sheetOpen ? 'is-open' : ''}" data-action="comments-close-sheet"></div>
    <aside class="yx-card yx-cm-composer ${commentsState.sheetOpen ? 'is-sheet-open' : ''}" aria-label="AI Reply Studio">
      <div class="yx-cm-composer-head">
        <div>
          <div class="yx-eyebrow">AI REPLY STUDIO</div>
          <h3 class="yx-cm-composer-title">Reply to ${sanitizeText(selected.author)}</h3>
        </div>
        <div class="yx-cm-composer-head-right">
          <span class="yx-badge ${sentimentBadgeClass(selected.sentiment)}">${sanitizeText(sentimentLabel(selected.sentiment))}</span>
          <button
            type="button"
            class="yx-btn-ghost yx-cm-sheet-close"
            data-action="comments-close-sheet"
            aria-label="Close reply panel"
          >
            ${icon('x', { size: 18 })}
          </button>
        </div>
      </div>

      <div class="yx-cm-context-card">
        <div class="yx-cm-context-meta">
          <span>${sanitizeText(selected.videoTitle)}</span>
          <span>${selected.priorComments} comments on channel</span>
        </div>
        <p class="yx-cm-context-quote">${sanitizeText(selected.text)}</p>
      </div>

      ${
        selected.answered && selected.creatorReply
          ? `
        <div class="yx-cm-posted-box">
          <div class="yx-cm-posted-head">
            <strong>${sanitizeText(selected.creatorReply.author || '@creatorlab')}</strong>
            <span class="yx-badge yx-badge-good">Sent · ${sanitizeText(selected.creatorReply.postedAt || 'Just now')}</span>
          </div>
          <p class="yx-cm-posted-text">${sanitizeText(selected.creatorReply.text)}</p>
        </div>
      `
          : ''
      }

      ${
        showComposerForm
          ? `
        <div class="yx-cm-voice-block">
          <div class="yx-cm-voice-head">
            <span class="yx-eyebrow">CREATOR VOICE</span>
            <span class="yx-muted yx-cm-voice-hint">${isGenerating ? 'Drafting in @creatorlab voice...' : '@creatorlab voice'}</span>
          </div>
          <div class="yx-cm-voice-pills">
            ${CommentsAdapter.VOICES.map(
              (v) => `
              <button
                type="button"
                class="yx-kw-chip ${commentsState.voice === v.id ? 'is-active' : ''}"
                data-action="comments-set-voice"
                data-payload="${v.id}"
                ${isGenerating ? 'disabled' : ''}
              >
                ${sanitizeText(v.label)}
              </button>
            `
            ).join('')}
          </div>
        </div>

        <label class="yx-cm-field-label" for="yx-cm-reply-input">
          <span>AI Reply Draft</span>
          <span id="yx-cm-char-count" class="yx-muted">${draftValue.length} / 500</span>
        </label>
        <textarea
          id="yx-cm-reply-input"
          class="yx-seo-textarea yx-cm-textarea"
          rows="4"
          maxlength="500"
          placeholder="Write or refine your reply..."
        >${sanitizeText(draftValue)}</textarea>

        ${
          commentsState.writeScopeError
            ? `
          <div class="yx-cm-scope-warn" role="alert">
            <span>${sanitizeText(commentsState.writeScopeError)}</span>
            <button type="button" class="yx-link-quiet" data-action="go-settings">Settings &amp; Providers →</button>
          </div>
        `
            : ''
        }

        <div class="yx-cm-composer-actions">
          <div class="yx-cm-secondary-actions">
            <button
              type="button"
              class="yx-btn-ghost"
              data-action="comments-regenerate"
              data-payload="${sanitizeText(selected.id)}"
              ${isGenerating ? 'disabled' : ''}
            >
              ${icon('rotate-ccw', { size: 14 })}
              <span>${isGenerating ? 'Drafting...' : 'Regenerate'}</span>
            </button>
            <button
              type="button"
              class="yx-btn-ghost"
              data-action="comments-copy-draft"
              data-payload="${sanitizeText(selected.id)}"
            >
              ${icon('copy', { size: 14 })}
              <span>Copy</span>
            </button>
          </div>
          <button
            type="button"
            class="yx-btn-primary"
            data-action="comments-send-reply"
            data-payload="${sanitizeText(selected.id)}"
            ${isSendingSelected ? 'disabled' : ''}
          >
            ${icon('send', { size: 14 })}
            <span>${isSendingSelected ? 'Sending...' : 'Approve & Send'}</span>
          </button>
        </div>
      `
          : `
        <div class="yx-cm-composer-actions">
          <button
            type="button"
            class="yx-btn-ghost"
            data-action="comments-followup"
            data-payload="${sanitizeText(selected.id)}"
          >
            ${icon('message-square', { size: 14 })}
            <span>Send Follow-up</span>
          </button>
        </div>
      `
      }
    </aside>
  `
    : '';

  const workspaceHtml = `
    <section class="yx-cm-workspace" aria-label="Comments inbox and reply composer">
      <div class="yx-cm-list">${listHtml}</div>
      ${composerHtml}
    </section>
  `;

  return `<div class="yx-comments-view">${kpiStripHtml}${insightsDrawerHtml}${toolbarHtml}${workspaceHtml}</div>`;
}

function renderQueuedStepView(item) {
  return `
    <section class="yx-grid-3">
      ${Card({
        eyebrow: 'UPCOMING MODULE',
        iconName: item.icon || 'sparkles',
        metric: item.label,
        verdict: { status: 'info', text: 'Coming Soon' },
        title: 'This tool is wired in navigation and ⌘K.',
        primaryAction: {
          label: 'Open Settings & Providers',
          actionId: 'go-settings'
        }
      })}
    </section>
  `;
}

function resetLiveCapableRouteCaches() {
  todayState.data = null;
  analyticsState.loaded = false;
  commentsState.loaded = false;
  videoSeoState.loaded = false;
  chaptersState.loaded = false;
  transcriptsState.loaded = false;
}

function renderStage() {
  const stage = document.getElementById('yx-stage');
  const titleEl = document.getElementById('yx-view-title');
  const viewIconEl = document.getElementById('yx-view-icon');
  const badgeEl = document.getElementById('yx-provider-badge');
  const demoToggle = document.getElementById('yx-demo-toggle');
  const { demoMode, providers, routeModes, routeNotices, quota } = getProviderState();
  const isLiveCapable = LIVE_CAPABLE_ROUTES.has(activeRoute);
  const isLiveRoute =
    !demoMode &&
    Boolean(providers.youtube?.connected) &&
    isLiveCapable &&
    routeModes[activeRoute] === 'live';

  demoToggle.checked = demoMode;
  badgeEl.hidden = false;
  badgeEl.textContent = isLiveRoute ? 'Live' : 'Demo';
  badgeEl.className = `yx-badge ${isLiveRoute ? 'yx-badge-good' : 'yx-badge-fix'}`;

  let foundItem = { id: 'settings', label: 'Settings & Providers', icon: 'settings' };
  for (const g of SIDEBAR_GROUPS) {
    const match = g.items.find((i) => i.id === activeRoute);
    if (match) {
      foundItem = match;
      break;
    }
  }

  titleEl.textContent = foundItem.label;
  if (viewIconEl) {
    viewIconEl.innerHTML = icon(foundItem.icon || 'gauge', { size: 19 });
  }

  const noticeText =
    routeNotices[activeRoute] ||
    (quota?.warning80 && isLiveCapable ? quota.warningMessage : '');
  const noticeBannerHtml = noticeText
    ? `<div class="yx-mode-notice" role="status">${sanitizeText(noticeText)}</div>`
    : '';

  if (activeRoute === 'today') {
    if (!todayState.data && !todayState.loading) {
      loadTodayData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderTodayView();
  } else if (activeRoute === 'keywords') {
    if (!keywordsState.data && !keywordsState.loading) {
      loadKeywordsData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderKeywordsView();
  } else if (activeRoute === 'outliers') {
    if (!outliersState.loaded && !outliersState.loading) {
      loadOutliersData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderOutliersView();
  } else if (activeRoute === 'trending') {
    if (!trendingState.loaded && !trendingState.loading) {
      loadTrendingData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderTrendingView();
  } else if (activeRoute === 'video-seo') {
    if (!videoSeoState.loaded && !videoSeoState.loading) {
      loadVideoSeoData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderVideoSeoView();
  } else if (activeRoute === 'ideas') {
    if (!ideasState.loaded && !ideasState.loading) {
      loadIdeasData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderIdeasView();
  } else if (activeRoute === 'ai-coach') {
    if (!coachState.loaded && !coachState.loading) {
      loadCoachData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderAiCoachView();
  } else if (activeRoute === 'competitors') {
    if (!competitorsState.loaded && !competitorsState.loading) {
      loadCompetitorsData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderCompetitorsView();
  } else if (activeRoute === 'similar-channels') {
    if (!similarState.loaded && !similarState.loading) {
      loadSimilarData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderSimilarChannelsView();
  } else if (activeRoute === 'titles') {
    if (!titlesState.loaded && !titlesState.loading) {
      loadTitlesData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderTitlesView();
  } else if (activeRoute === 'thumbnails') {
    if (!thumbnailsState.loaded && !thumbnailsState.loading) {
      loadThumbnailsData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderThumbnailsView();
  } else if (activeRoute === 'analytics') {
    if (!analyticsState.loaded && !analyticsState.loading) {
      loadAnalyticsData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderAnalyticsView();
  } else if (activeRoute === 'subscribers') {
    if (!analyticsState.loaded && !analyticsState.loading) {
      loadAnalyticsData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderSubscribersView();
  } else if (activeRoute === 'earnings') {
    if (!analyticsState.loaded && !analyticsState.loading) {
      loadAnalyticsData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderEarningsView();
  } else if (activeRoute === 'comments') {
    if (!commentsState.loaded && !commentsState.loading) {
      loadCommentsData();
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderCommentsView();
  } else if (activeRoute === 'scripts') {
    stage.innerHTML = noticeBannerHtml + renderScriptsView();
  } else if (activeRoute === 'studio') {
    stage.innerHTML = noticeBannerHtml + renderStudioView();
  } else if (activeRoute === 'ab-tests') {
    stage.innerHTML = noticeBannerHtml + renderAbTestsView();
  } else if (activeRoute === 'chapters') {
    if (!chaptersState.loaded && !chaptersState.loading) {
      loadChaptersData(renderStage);
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderChaptersView();
  } else if (activeRoute === 'transcripts') {
    if (!transcriptsState.loaded && !transcriptsState.loading) {
      loadTranscriptsData(renderStage);
      return;
    }
    stage.innerHTML = noticeBannerHtml + renderTranscriptsView();
  } else if (activeRoute === 'social-outliers') {
    stage.innerHTML = noticeBannerHtml + renderSocialOutliersView();
  } else if (activeRoute === 'scheduler') {
    stage.innerHTML = noticeBannerHtml + renderSchedulerView(getStep10Context());
  } else if (activeRoute === 'bookmarks') {
    stage.innerHTML = noticeBannerHtml + renderBookmarksView(getStep10Context());
  } else if (activeRoute === 'change-history') {
    stage.innerHTML = noticeBannerHtml + renderChangeHistoryView();
  } else if (activeRoute === 'settings') {
    stage.innerHTML = noticeBannerHtml + renderSettingsView();
  } else {
    stage.innerHTML = noticeBannerHtml + renderQueuedStepView(foundItem);
  }

  wireStageActions(stage);
}

async function copyText(text, toastLabel = 'Copied') {
  showToast(toastLabel || 'Copied');
  try {
    await navigator.clipboard?.writeText?.(text);
  } catch {
    // ignore clipboard permission in headless preview
  }
}

async function handleActionClick(btn) {
  btn.closest('[popover]')?.hidePopover?.();
  const act = btn.dataset.action;
  const payload = btn.dataset.payload || '';
  if (act === 'connect-oauth') {
    window.location.assign('/auth/login');
    return;
  } else if (act === 'disconnect-oauth') {
    await YouTubeProvider.disconnectOAuth();
    resetLiveCapableRouteCaches();
    renderStage();
    showToast('Disconnected Google OAuth.');
  } else if (act === 'clear-cache') {
    await clearAllCaches();
    showToast('Client and server response caches cleared.');
  } else if (act === 'refresh-status') {
    await refreshServerStatus();
    showToast('Provider status and quota meter refreshed.');
  } else if (act === 'test-ai-providers') {
    const llmRes = await LLMProvider.generate('title-check', 'Local AI Coding Agents');
    const imgRes = await ImageProvider.generateThumbnail('High contrast terminal AI agent');
    await refreshServerStatus();
    showToast(`LLM (${llmRes.mode}) & Image (${imgRes.mode}) verified.`);
  } else if (act === 'toggle-demo-mode') {
    const { demoMode } = getProviderState();
    resetLiveCapableRouteCaches();
    setDemoMode(!demoMode);
    showToast(`Demo Mode ${!demoMode ? 'enabled' : 'disabled'}.`);
  } else if (act === 'copy-ext-path') {
    await copyText('/Users/yogesh/Developer/apps/youlyx/chrome-extension', 'Copied');
  } else if (act === 'open-cmd-palette') {
    openCommandPalette();
  } else if (act === 'go-settings') {
    navigateTo('settings');
  } else if (act === 'nav-route') {
    navigateTo(payload || 'today');
  } else if (act === 'today-dismiss-alert') {
    todayState.alertDismissed = true;
    renderStage();
  } else if (act === 'today-toggle-more') {
    todayState.moreActionsOpen = !todayState.moreActionsOpen;
    renderStage();
  } else if (act === 'today-toggle-why') {
    todayState.whyScoreOpen = !todayState.whyScoreOpen;
    renderStage();
  } else if (act === 'today-run-action') {
    todayState.completedActions.add(payload);
    renderStage();
    showToast('Action applied! Channel Score increased by +3 pts.');
  } else if (act === 'today-complete-top-action') {
    const nextAct = todayState.data?.rankedActions.find((a) => !todayState.completedActions.has(a.id));
    if (nextAct) {
      todayState.completedActions.add(nextAct.id);
      renderStage();
      showToast(`Completed: ${nextAct.title} (+3 pts)`);
    } else {
      navigateTo('video-seo');
    }
  } else if (act === 'today-reset-actions') {
    todayState.completedActions.clear();
    todayState.alertDismissed = false;
    renderStage();
    showToast('Today actions reset.');
  } else if (act === 'kw-preset' || act === 'kw-select-term') {
    loadKeywordsData(payload);
  } else if (act === 'kw-toggle-save') {
    const key = payload.toLowerCase();
    if (keywordsState.savedTerms.has(key)) {
      keywordsState.savedTerms.delete(key);
      showToast(`Removed "${payload}" from saved list.`);
    } else {
      keywordsState.savedTerms.add(key);
      showToast(`Saved "${payload}" to keyword list.`);
    }
    renderStage();
  } else if (act === 'kw-toggle-titles') {
    keywordsState.titlesDrawerOpen = !keywordsState.titlesDrawerOpen;
    renderStage();
  } else if (act === 'kw-use-video') {
    btn.closest('[popover]')?.hidePopover?.();
    keywordsState.selectedForVideo = payload;
    renderStage();
    showToast(`Queued for Video SEO: "${payload}"`);
  } else if (act === 'kw-tab') {
    keywordsState.activeTab = payload || 'related';
    renderStage();
  } else if (act === 'kw-filter') {
    keywordsState.compFilter = payload || 'all';
    renderStage();
  } else if (act === 'kw-toggle-sort') {
    keywordsState.sortBy = keywordsState.sortBy === 'score' ? 'volume' : 'score';
    renderStage();
  } else if (act === 'kw-use-angle') {
    showToast(`Angle copied to video brief: "${payload}"`);
  } else if (act === 'ot-niche') {
    outliersState.niche = payload || 'All';
    outliersState.openBlueprintId = null;
    loadOutliersData();
  } else if (act === 'ot-format') {
    outliersState.format = payload || 'All';
    outliersState.openBlueprintId = null;
    loadOutliersData();
  } else if (act === 'ot-min-mult') {
    outliersState.minMultiplier = Number(payload || 0);
    outliersState.openBlueprintId = null;
    loadOutliersData();
  } else if (act === 'ot-toggle-saved') {
    outliersState.onlySaved = !outliersState.onlySaved;
    renderStage();
  } else if (act === 'ot-toggle-sort') {
    outliersState.sortBy = outliersState.sortBy === 'multiplier' ? 'vph' : 'multiplier';
    renderStage();
  } else if (act === 'ot-reset') {
    outliersState.niche = 'All';
    outliersState.format = 'All';
    outliersState.minMultiplier = 0;
    outliersState.onlySaved = false;
    outliersState.openBlueprintId = null;
    loadOutliersData();
  } else if (act === 'tr-category') {
    trendingState.category = payload || 'All';
    trendingState.openBlueprintId = null;
    loadTrendingData();
  } else if (act === 'tr-toggle-saved') {
    trendingState.onlySaved = !trendingState.onlySaved;
    renderStage();
  } else if (act === 'tr-toggle-sort') {
    trendingState.sortBy = trendingState.sortBy === 'vph' ? 'views' : 'vph';
    renderStage();
  } else if (act === 'tr-reset') {
    trendingState.category = 'All';
    trendingState.onlySaved = false;
    trendingState.openBlueprintId = null;
    loadTrendingData();
  } else if (act === 'ot-toggle-save') {
    if (savedVideoIds.has(payload)) {
      savedVideoIds.delete(payload);
      showToast('Removed video from saved list.');
    } else {
      savedVideoIds.add(payload);
      showToast('Video saved to research list.');
    }
    renderStage();
  } else if (act === 'ot-model') {
    const viewState = activeRoute === 'trending' ? trendingState : outliersState;
    viewState.modeledId = payload;
    viewState.openBlueprintId = payload;
    renderStage();
    showToast('Modeling blueprint ready.');
  } else if (act === 'ot-toggle-blueprint') {
    const viewState = activeRoute === 'trending' ? trendingState : outliersState;
    viewState.openBlueprintId = viewState.openBlueprintId === payload ? null : payload;
    renderStage();
  } else if (act === 'ot-to-keywords') {
    activeRoute = 'keywords';
    renderSidebar();
    loadKeywordsData(payload || 'mcp server tutorial');
  } else if (act === 'seo-mode') {
    videoSeoState.mode = payload === 'draft' ? 'draft' : 'video';
    videoSeoState.showAllSuggestedTags = false;
    renderStage();
  } else if (act === 'seo-toggle-more-tags') {
    videoSeoState.showAllSuggestedTags = !videoSeoState.showAllSuggestedTags;
    renderStage();
  } else if (act === 'seo-load-sample') {
    const sample = VideoSeoEngine.createBlankDraft('mcp server tutorial', 'MCP Server Guide');
    sample.description =
      'In this video we connect AI tools to a local service and run simple requests step by step.';
    sample.tags = ['mcp', 'ai'];
    videoSeoState.draftsById.__draft__ = sample;
    videoSeoState.baselinesById.__draft__ = structuredClone(sample);
    renderStage();
    showToast('Sample draft loaded.');
  } else if (act === 'seo-load-queued-kw') {
    const kw = payload || keywordsState.selectedForVideo || 'mcp server tutorial';
    const nextDraft = VideoSeoEngine.createBlankDraft(kw, `Build ${kw} in 10 Minutes`);
    videoSeoState.mode = 'draft';
    videoSeoState.draftsById.__draft__ = nextDraft;
    videoSeoState.baselinesById.__draft__ = structuredClone(nextDraft);
    renderStage();
    showToast(`Loaded "${kw}" into Video SEO draft.`);
  } else if (act === 'seo-apply-top-fix') {
    const key = getActiveSeoKey();
    const cur = getActiveSeoDraft();
    const top = cur ? VideoSeoEngine.evaluate(cur).topFix : null;
    if (cur && top) {
      videoSeoState.draftsById[key] = VideoSeoEngine.applyFix(cur, top.id);
      videoSeoState.openGroups.add(top.group);
      renderStage();
      showToast(`Applied: ${top.fixAction}`);
    }
  } else if (act === 'seo-apply-fix') {
    const key = getActiveSeoKey();
    const cur = getActiveSeoDraft();
    if (cur && payload) {
      videoSeoState.draftsById[key] = VideoSeoEngine.applyFix(cur, payload);
      renderStage();
      showToast('SEO fix applied.');
    }
  } else if (act === 'seo-fix-all') {
    const key = getActiveSeoKey();
    const cur = getActiveSeoDraft();
    if (cur) {
      videoSeoState.draftsById[key] = VideoSeoEngine.applyAllFixes(cur);
      renderStage();
      showToast('All remaining SEO fixes applied (100/100).');
    }
  } else if (act === 'seo-reset-draft') {
    const key = getActiveSeoKey();
    if (videoSeoState.baselinesById[key]) {
      videoSeoState.draftsById[key] = structuredClone(videoSeoState.baselinesById[key]);
      renderStage();
      showToast('Changes reset to last saved state.');
    }
  } else if (act === 'seo-insert-chapters') {
    const key = getActiveSeoKey();
    const cur = getActiveSeoDraft();
    if (cur) {
      const hasZero = /^\s*0{1,2}:00\s+\S+/m.test(cur.description);
      if (hasZero) {
        showToast('Chapters already present in description.');
      } else {
        const chapters = VideoSeoEngine.buildAutoChapters(cur.targetKeyword);
        cur.description = cur.description ? `${cur.description.trim()}\n\n${chapters}` : chapters;
        videoSeoState.openGroups.add('description');
        renderStage();
        showToast('Auto chapters inserted into description.');
      }
    }
  } else if (act === 'seo-add-suggested-tag' || act === 'seo-remove-tag') {
    const key = getActiveSeoKey();
    const cur = getActiveSeoDraft();
    if (cur && payload) {
      if (act === 'seo-remove-tag') {
        cur.tags = cur.tags.filter((t) => t.toLowerCase() !== payload.toLowerCase());
      } else {
        const totalChars = cur.tags.reduce((s, t) => s + t.length, 0);
        if (totalChars + payload.length > 500) {
          showToast('Tag character budget (500 chars) reached.');
          return;
        }
        if (!cur.tags.some((t) => t.toLowerCase() === payload.toLowerCase())) {
          cur.tags.push(payload);
        }
      }
      videoSeoState.draftsById[key] = cur;
      renderStage();
    }
  } else if (act === 'seo-toggle-pkg') {
    const key = getActiveSeoKey();
    const cur = getActiveSeoDraft();
    if (cur && payload) {
      cur.packaging = { ...(cur.packaging || {}) };
      if (payload === 'endScreen') {
        const nextReady = !(cur.packaging.endScreen && String(cur.packaging.pinnedComment || '').trim().length >= 10);
        cur.packaging.endScreen = nextReady;
        cur.packaging.pinnedComment = nextReady
          ? `Download the starter template for ${cur.targetKeyword || 'this build'} in the description!`
          : '';
      } else {
        cur.packaging[payload] = !cur.packaging[payload];
      }
      videoSeoState.draftsById[key] = cur;
      renderStage();
    }
  } else if (act === 'seo-copy-field') {
    const cur = getActiveSeoDraft();
    if (cur) {
      const value =
        payload === 'title'
          ? cur.title
          : payload === 'description'
            ? cur.description
            : cur.tags.join(', ');
      await copyText(value, 'Copied');
    }
  } else if (act === 'seo-copy-package') {
    const cur = getActiveSeoDraft();
    if (cur) {
      const pkgText = `TITLE:\n${cur.title}\n\nDESCRIPTION:\n${cur.description}\n\nTAGS:\n${cur.tags.join(', ')}`;
      await copyText(pkgText, 'Copied');
    }
  } else if (act === 'seo-toggle-all-groups') {
    const groups = ['title', 'description', 'packaging'];
    const allOpen = groups.every((g) => videoSeoState.openGroups.has(g));
    if (allOpen) {
      videoSeoState.openGroups.clear();
    } else {
      groups.forEach((g) => videoSeoState.openGroups.add(g));
    }
    const stage = document.getElementById('yx-stage');
    if (stage) {
      stage.querySelectorAll('.yx-seo-group').forEach((d) => {
        d.open = !allOpen;
      });
      const toggleBtn = stage.querySelector('#yx-seo-toggle-all-btn');
      if (toggleBtn) {
        toggleBtn.setAttribute('aria-expanded', String(!allOpen));
        toggleBtn.textContent = !allOpen ? 'Collapse all' : 'Expand all';
      }
    }
  } else if (act === 'seo-open-push') {
    await openPushConfirmDialog();
  } else if (act === 'ideas-format') {
    ideasState.format = payload || 'All';
    renderStage();
  } else if (act === 'ideas-toggle-saved') {
    ideasState.onlySaved = !ideasState.onlySaved;
    renderStage();
  } else if (act === 'ideas-restore-dismissed') {
    ideasState.dismissedIds.clear();
    renderStage();
    showToast('Dismissed ideas restored.');
  } else if (act === 'ideas-generate') {
    if (ideasState.generating) return;
    ideasState.generating = true;
    renderStage();
    try {
      ideasState.batchCount += 1;
      const fresh = await IdeasAdapter.generateMore(ideasState.batchCount, coachState.channelContext);
      ideasState.items = [...fresh, ...ideasState.items];
      ideasState.onlySaved = false;
      ideasState.format = 'All';
      showToast(`Generated ${fresh.length} new daily ideas.`);
    } finally {
      ideasState.generating = false;
      renderStage();
    }
  } else if (act === 'ideas-toggle-save') {
    if (ideasState.savedIds.has(payload)) {
      ideasState.savedIds.delete(payload);
      showToast('Removed idea from saved.');
    } else {
      ideasState.savedIds.add(payload);
      showToast('Saved idea for later.');
    }
    renderStage();
  } else if (act === 'ideas-dismiss') {
    ideasState.dismissedIds.add(payload);
    if (ideasState.openHookId === payload) ideasState.openHookId = null;
    renderStage();
    showToast('Idea dismissed.');
  } else if (act === 'ideas-toggle-hook') {
    ideasState.openHookId = ideasState.openHookId === payload ? null : payload;
    renderStage();
  } else if (act === 'ideas-draft-seo') {
    const idea = ideasState.items.find((i) => i.id === payload);
    if (idea) {
      const nextDraft = VideoSeoEngine.createBlankDraft(idea.targetKeyword, idea.title);
      nextDraft.description = `${idea.hook}\n\n${idea.angle}`;
      videoSeoState.draftsById.__draft__ = nextDraft;
      videoSeoState.baselinesById.__draft__ = structuredClone(nextDraft);
      videoSeoState.mode = 'draft';
      navigateTo('video-seo');
      showToast(`Loaded "${idea.title}" into Video SEO.`);
    }
  } else if (act === 'ideas-to-keywords') {
    activeRoute = 'keywords';
    renderSidebar();
    loadKeywordsData(payload || 'mcp server tutorial');
  } else if (act === 'ideas-ask-coach') {
    const idea = ideasState.items.find((i) => i.id === payload);
    const prompt = idea
      ? `Evaluate this idea for my channel: "${idea.title}" (keyword: ${idea.targetKeyword}).`
      : 'Recommend my highest-upside next video idea.';
    navigateTo('ai-coach');
    await sendCoachMessage(prompt);
  } else if (act === 'coach-toggle-context') {
    coachState.contextOpen = !coachState.contextOpen;
    renderStage();
  } else if (act === 'coach-mode') {
    coachState.mode = payload === 'deep' ? 'deep' : 'fast';
    renderStage();
  } else if (act === 'coach-clear') {
    const ctx = coachState.channelContext || buildChannelContext(null, []);
    coachState.messages = [createCoachWelcomeMessage(ctx)];
    renderStage();
  } else if (act === 'coach-quick') {
    await sendCoachMessage(payload);
  } else if (act === 'coach-follow-route') {
    navigateTo(payload || 'today');
  } else if (act === 'comp-quick-add') {
    const channel = CompetitorsAdapter.createChannelFromHandle(payload);
    if (!isChannelTracked(channel.handle)) {
      competitorsState.items = [channel, ...competitorsState.items];
      renderStage();
      showToast(`Added ${channel.handle} to tracked competitors.`);
    }
  } else if (act === 'comp-toggle-sort') {
    const order = ['views30dNum', 'vphNum', 'subsNum'];
    const nextIdx = (order.indexOf(competitorsState.sortBy) + 1) % order.length;
    competitorsState.sortBy = order[nextIdx];
    renderStage();
  } else if (act === 'comp-inspect') {
    competitorsState.inspectedId = competitorsState.inspectedId === payload ? null : payload;
    renderStage();
  } else if (act === 'comp-remove') {
    const removed = competitorsState.items.find((c) => c.id === payload);
    competitorsState.items = competitorsState.items.filter((c) => c.id !== payload);
    if (competitorsState.inspectedId === payload) competitorsState.inspectedId = null;
    renderStage();
    showToast(`Removed ${removed ? removed.handle : 'competitor'}.`);
  } else if (act === 'comp-to-keywords') {
    activeRoute = 'keywords';
    renderSidebar();
    loadKeywordsData(payload || 'mcp server tutorial');
  } else if (act === 'comp-ask-coach') {
    navigateTo('ai-coach');
    await sendCoachMessage(`How can I outperform competitor ${payload} this month?`);
  } else if (act === 'sim-tier') {
    similarState.tier = payload || 'All';
    renderStage();
  } else if (act === 'sim-niche') {
    similarState.niche = payload || 'All';
    renderStage();
  } else if (act === 'sim-toggle-sort') {
    similarState.sortBy = similarState.sortBy === 'matchScore' ? 'vphNum' : 'matchScore';
    renderStage();
  } else if (act === 'sim-reset') {
    similarState.query = '';
    similarState.tier = 'All';
    similarState.niche = 'All';
    renderStage();
  } else if (act === 'sim-track') {
    const ch = similarState.items.find((c) => c.id === payload);
    if (ch && !isChannelTracked(ch.handle)) {
      competitorsState.items = [structuredClone(ch), ...competitorsState.items];
      renderStage();
      showToast(`Now tracking ${ch.handle} in Competitors.`);
    }
  } else if (act === 'sim-to-competitors') {
    navigateTo('competitors');
  } else if (act === 'sim-to-keywords') {
    activeRoute = 'keywords';
    renderSidebar();
    loadKeywordsData(payload || 'mcp server tutorial');
  } else if (act === 'thumb-style') {
    thumbnailsState.styleId = payload || 'tech-contrast';
    renderStage();
  } else if (act === 'thumb-pick-upload') {
    document.getElementById('yx-thumb-file-input')?.click();
  } else if (act === 'thumb-score-sample') {
    const sample = ThumbnailsAdapter.createSampleDraftUpload();
    sample.versionLabel = 'Sample Draft';
    thumbnailsState.items.unshift(sample);
    thumbnailsState.activeId = sample.id;
    addThumbnailToCompare(sample.id);
    renderStage();
    showToast(`Scored draft upload: ${sample.scores.overall}/100 with 3 fixes.`);
  } else if (act === 'thumb-select') {
    thumbnailsState.activeId = payload;
    renderStage();
  } else if (act === 'thumb-quick-refine' || act === 'thumb-apply-fix') {
    await runRefineThumbnail({ refineKey: payload });
  } else if (act === 'thumb-toggle-compare') {
    if (thumbnailsState.compareIds.includes(payload)) {
      thumbnailsState.compareIds = thumbnailsState.compareIds.filter((id) => id !== payload);
      showToast('Removed thumbnail from Compare.');
    } else {
      addThumbnailToCompare(payload);
      showToast(`Added to Compare (${thumbnailsState.compareIds.length}/3).`);
    }
    renderStage();
  } else if (act === 'thumb-remove-compare') {
    thumbnailsState.compareIds = thumbnailsState.compareIds.filter((id) => id !== payload);
    renderStage();
  } else if (act === 'thumb-tab') {
    thumbnailsState.activeTab = payload || 'previews';
    renderStage();
  } else if (act === 'thumb-yt-theme') {
    thumbnailsState.previewTheme = payload === 'light' ? 'light' : 'dark';
    renderStage();
  } else if (act === 'thumb-winner-filter') {
    thumbnailsState.winnerFilter = payload || 'All';
    renderStage();
  } else if (act === 'thumb-use-winner') {
    const win = thumbnailsState.winners.find((w) => w.id === payload);
    if (win) {
      thumbnailsState.styleId = win.styleId;
      await runGenerateThumbnail(thumbnailsState.prompt || win.title);
    }
  } else if (act === 'thumb-compare-winner') {
    const win = thumbnailsState.winners.find((w) => w.id === payload);
    if (win) {
      let existing = thumbnailsState.items.find((t) => t.id === win.id);
      if (!existing) {
        existing = {
          id: win.id,
          versionLabel: `Winner · ${win.multiplier}`,
          source: 'winner',
          title: win.title,
          prompt: win.title,
          hookText: win.hookText,
          styleId: win.styleId,
          adjustments: { contrastBoost: 1, faceZoom: 0, textScale: 0, declutter: 0 },
          imageUrl: win.imageUrl,
          scores: win.scores,
          estCtr: win.estCtr,
          fixes: []
        };
        thumbnailsState.items.push(existing);
      }
      addThumbnailToCompare(existing.id);
      thumbnailsState.activeTab = 'compare';
      renderStage();
      showToast(`Pinned winner to Compare (${thumbnailsState.compareIds.length}/3).`);
    }
  } else if (act === 'thumb-send-to-seo') {
    const activeThumb = thumbnailsState.items.find((t) => t.id === payload) || getActiveThumbnail();
    if (!videoSeoState.loaded) {
      await loadVideoSeoData();
    }
    const draft = getActiveSeoDraft();
    if (draft) {
      draft.customThumbnail = true;
      if (activeThumb?.hookText) {
        draft.thumbnailHook = activeThumb.hookText;
      }
    }
    navigateTo('video-seo');
    showToast('Thumbnail attached to active Video SEO checklist.');
  } else if (act === 'titles-preset') {
    const [topic, keyword] = payload.split('|||');
    await runGenerateTitles(topic, keyword || '');
  } else if (act === 'titles-regenerate') {
    await runGenerateTitles(titlesState.topic, titlesState.keyword, { regenerate: true });
  } else if (act === 'titles-angle') {
    titlesState.angleFilter = payload || 'All';
    renderStage();
  } else if (act === 'titles-sort') {
    titlesState.sortBy = payload === 'short' ? 'short' : 'score';
    renderStage();
  } else if (act === 'titles-tab') {
    titlesState.activeTab = payload === 'ab' ? 'ab' : 'list';
    renderStage();
  } else if (act === 'titles-load-grader') {
    const found = titlesState.items.find((t) => t.id === payload);
    if (found) {
      titlesState.graderTitle = found.title;
      renderStage();
      showToast(`Loaded into Live Grader (${found.score}/100).`);
    }
  } else if (act === 'titles-apply-fix') {
    const fix = TitlesAdapter.applyQuickFix(titlesState.graderTitle, titlesState.keyword);
    titlesState.graderTitle = fix.title;
    renderStage();
    showToast(fix.summary);
  } else if (act === 'titles-copy-grader') {
    await copyText(titlesState.graderTitle, 'Copied');
  } else if (act === 'titles-copy-item') {
    const found = titlesState.items.find((t) => t.id === payload);
    if (found) await copyText(found.title, 'Copied');
  } else if (act === 'titles-pin-ab') {
    const t = String(titlesState.graderTitle || '').trim();
    if (t) {
      const slotB = titlesState.abVariants.find((v) => v.slot === 'B');
      if (slotB) {
        slotB.title = t;
      } else {
        titlesState.abVariants.push({ id: 'ab-b', slot: 'B', title: t });
      }
      titlesState.activeTab = 'ab';
      renderStage();
      showToast('Pinned grader title as Variant B.');
    }
  } else if (act === 'titles-set-ab') {
    const [slot, id] = payload.split('|||');
    const found = titlesState.items.find((t) => t.id === id);
    if (found) {
      const existing = titlesState.abVariants.find((v) => v.slot === slot);
      if (existing) {
        existing.title = found.title;
      } else {
        titlesState.abVariants.push({ id: `ab-${slot.toLowerCase()}`, slot, title: found.title });
      }
      renderStage();
      showToast(`Set Variant ${slot} (${found.score}/100).`);
    }
  } else if (act === 'titles-gen-ab') {
    if (titlesState.items.length >= 2) {
      const byAngle = [];
      const seenAngles = new Set();
      for (const item of titlesState.items) {
        if (!seenAngles.has(item.angle)) {
          byAngle.push(item);
          seenAngles.add(item.angle);
        }
      }
      const picks = (byAngle.length >= 2 ? byAngle : titlesState.items).slice(0, 3);
      titlesState.abVariants = picks.map((p, i) => ({
        id: `ab-${String.fromCharCode(97 + i)}`,
        slot: String.fromCharCode(65 + i),
        title: p.title
      }));
      renderStage();
      showToast('Populated A/B/C variants with distinct angles.');
    }
  } else if (act === 'titles-swap-ab') {
    const a = titlesState.abVariants.find((v) => v.slot === 'A');
    const b = titlesState.abVariants.find((v) => v.slot === 'B');
    if (a && b) {
      const tmp = a.title;
      a.title = b.title;
      b.title = tmp;
      renderStage();
      showToast('Swapped Variant A and Variant B.');
    }
  } else if (act === 'titles-add-ab') {
    if (titlesState.abVariants.length < 3) {
      const fallback = titlesState.items.find(
        (it) => !titlesState.abVariants.some((v) => v.title === it.title)
      );
      titlesState.abVariants.push({
        id: 'ab-c',
        slot: 'C',
        title: fallback ? fallback.title : TitlesAdapter.applyQuickFix(titlesState.graderTitle, titlesState.keyword).title
      });
      renderStage();
    }
  } else if (act === 'titles-remove-ab') {
    titlesState.abVariants = titlesState.abVariants
      .filter((v) => v.id !== payload)
      .map((v, idx) => ({ ...v, id: `ab-${String.fromCharCode(97 + idx)}`, slot: String.fromCharCode(65 + idx) }));
    renderStage();
  } else if (act === 'titles-ab-to-grader') {
    const v = titlesState.abVariants.find((item) => item.id === payload);
    if (v) {
      titlesState.graderTitle = v.title;
      renderStage();
      showToast(`Loaded Variant ${v.slot} into Live Grader.`);
    }
  } else if (act === 'titles-send-to-seo' || act === 'titles-ab-to-seo') {
    const title =
      act === 'titles-ab-to-seo'
        ? titlesState.abVariants.find((v) => v.id === payload)?.title || titlesState.graderTitle
        : titlesState.graderTitle;
    if (!videoSeoState.loaded) {
      await loadVideoSeoData();
    }
    const draft = getActiveSeoDraft();
    if (draft && title) {
      draft.title = title;
      if (titlesState.keyword) draft.targetKeyword = titlesState.keyword;
    }
    navigateTo('video-seo');
    showToast('Title loaded into Video SEO.');
  } else if (act === 'titles-send-to-thumb') {
    const title = String(titlesState.graderTitle || titlesState.topic || '').trim();
    if (title) {
      thumbnailsState.prompt = title;
      thumbnailsState.hookText = ThumbnailsAdapter.deriveHookText(title);
      if (thumbnailsState.loaded) {
        navigateTo('thumbnails');
        await runGenerateThumbnail(title);
      } else {
        navigateTo('thumbnails');
      }
      showToast('Title sent to Thumbnail Studio.');
    }
  } else if (act === 'go-route') {
    if (payload) {
      navigateTo(payload);
    }
  } else if (act === 'analytics-set-range') {
    if (payload && payload !== analyticsState.range) {
      analyticsState.selectedVideoId = null;
      await loadAnalyticsData(payload);
    }
  } else if (act === 'analytics-set-format') {
    analyticsState.formatFilter = payload || 'All';
    renderStage();
  } else if (act === 'analytics-select-metric') {
    analyticsState.activeMetric = payload || 'views';
    renderStage();
  } else if (act === 'analytics-tab') {
    analyticsState.activeTab = payload || 'videos';
    renderStage();
  } else if (act === 'analytics-sort-videos') {
    analyticsState.videoSort = payload || 'views';
    renderStage();
  } else if (act === 'analytics-open-drilldown') {
    analyticsState.activeTab = 'videos';
    analyticsState.selectedVideoId =
      analyticsState.selectedVideoId === payload ? null : payload;
    renderStage();
  } else if (act === 'analytics-close-drilldown') {
    analyticsState.selectedVideoId = null;
    renderStage();
  } else if (act === 'analytics-select-slot') {
    const [dStr, sStr] = String(payload || '').split(':');
    const dayIdx = Number(dStr);
    const slotIdx = Number(sStr);
    if (!Number.isNaN(dayIdx) && !Number.isNaN(slotIdx)) {
      analyticsState.selectedSlot = { dayIdx, slotIdx };
      renderStage();
    }
  } else if (act === 'analytics-fix-low-ctr') {
    if (!videoSeoState.loaded) {
      await loadVideoSeoData();
    }
    videoSeoState.mode = 'video';
    videoSeoState.selectedVideoId = 'vid-mcp-guide';
    navigateTo('video-seo');
    showToast('Loaded "MCP Server Guide" in Video SEO.');
  } else if (act === 'analytics-handoff-seo') {
    if (!videoSeoState.loaded) {
      await loadVideoSeoData();
    }
    videoSeoState.mode = 'video';
    videoSeoState.selectedVideoId = payload || 'vid-local-agents';
    navigateTo('video-seo');
    showToast('Video loaded into Video SEO.');
  } else if (act === 'analytics-handoff-titles') {
    const vid = analyticsState.data?.videos?.find((v) => v.id === payload);
    if (vid) {
      titlesState.topic = vid.title;
      titlesState.keyword = vid.targetKeyword || '';
      titlesState.graderTitle = vid.title;
      titlesState.loaded = false;
    }
    navigateTo('titles');
    showToast('Loaded video into Titles Lab.');
  } else if (act === 'analytics-handoff-thumb') {
    const vid = analyticsState.data?.videos?.find((v) => v.id === payload);
    if (vid) {
      thumbnailsState.prompt = vid.title;
      thumbnailsState.hookText = vid.hookText || ThumbnailsAdapter.deriveHookText(vid.title);
    }
    navigateTo('thumbnails');
    showToast('Loaded video into Thumbnail Studio.');
  } else if (act === 'subs-tab') {
    subscribersState.activeTab = payload || 'what';
    renderStage();
  } else if (act === 'subs-sort') {
    subscribersState.sortBy = payload || 'subsGained';
    renderStage();
  } else if (act === 'subs-inspect-top') {
    analyticsState.activeTab = 'videos';
    analyticsState.formatFilter = 'All';
    analyticsState.selectedVideoId = payload || 'vid-local-agents';
    navigateTo('analytics');
  } else if (act === 'earnings-preset') {
    const preset = AnalyticsAdapter.RPM_PRESETS.find((p) => p.id === payload);
    if (preset) {
      earningsState.presetId = preset.id;
      earningsState.longRpm = preset.longRpm;
      earningsState.shortsRpm = preset.shortsRpm;
      renderStage();
      showToast(`Applied ${preset.label} RPM preset ($${preset.longRpm.toFixed(2)}).`);
    }
  } else if (act === 'earnings-toggle-forecast') {
    earningsState.forecastOpen = !earningsState.forecastOpen;
    renderStage();
  } else if (act === 'earnings-reset') {
    earningsState.presetId = 'ai-tech';
    earningsState.monthlyLongViews = 475000;
    earningsState.longRpm = 10.2;
    earningsState.monthlyShortsViews = 165000;
    earningsState.shortsRpm = 0.09;
    earningsState.monthlySponsors = 0;
    earningsState.goalMonthly = 10000;
    renderStage();
    showToast('Reset');
  } else if (act === 'earnings-copy-forecast') {
    const calc = AnalyticsAdapter.calculateEarnings(earningsState);
    const summary = `@creatorlab Monthly Forecast: ${AnalyticsAdapter.formatCurrency(calc.monthlyTotal)}/mo (${AnalyticsAdapter.formatCurrency(calc.annualTotal)}/yr) · Long-form ${AnalyticsAdapter.formatCurrency(calc.longFormAdSense)} @ $${Number(earningsState.longRpm).toFixed(2)} RPM · Sponsors ${AnalyticsAdapter.formatCurrency(calc.sponsors)} · Shorts ${AnalyticsAdapter.formatCurrency(calc.shortsAdSense)}`;
    await copyText(summary, 'Copied');
  } else if (act === 'earnings-set-format') {
    earningsState.formatFilter = payload || 'All';
    renderStage();
  } else if (act === 'earnings-sort') {
    earningsState.sortBy = payload || 'estRevenue';
    renderStage();
  } else if (act === 'comments-kpi-unanswered') {
    commentsState.filter = 'unanswered';
    commentsState.sentiment = 'all';
    commentsState.topic = 'all';
    commentsState.videoId = 'all';
    commentsState.query = '';
    commentsState.followupId = null;
    commentsState.sheetOpen = false;
    renderStage();
  } else if (act === 'comments-kpi-sentiment') {
    const nextSent = payload || 'positive';
    if (commentsState.sentiment === nextSent) {
      commentsState.sentiment = 'all';
    } else {
      commentsState.sentiment = nextSent;
      commentsState.filter = 'all';
      commentsState.topic = 'all';
    }
    commentsState.followupId = null;
    commentsState.sheetOpen = false;
    renderStage();
  } else if (act === 'comments-kpi-topic') {
    const nextTopic = payload || 'all';
    if (commentsState.topic === nextTopic) {
      commentsState.topic = 'all';
    } else {
      commentsState.topic = nextTopic;
      commentsState.filter = 'all';
      commentsState.sentiment = 'all';
    }
    commentsState.followupId = null;
    commentsState.sheetOpen = false;
    renderStage();
  } else if (act === 'comments-set-filter') {
    commentsState.filter = payload || 'unanswered';
    commentsState.followupId = null;
    commentsState.sheetOpen = false;
    renderStage();
  } else if (act === 'comments-toggle-topic') {
    commentsState.topic = commentsState.topic === payload ? 'all' : (payload || 'all');
    if (commentsState.topic !== 'all') {
      commentsState.sentiment = 'all';
    }
    renderStage();
  } else if (act === 'comments-filter-sentiment') {
    commentsState.sentiment = commentsState.sentiment === payload ? 'all' : (payload || 'all');
    if (commentsState.sentiment !== 'all') {
      commentsState.topic = 'all';
    }
    renderStage();
  } else if (act === 'comments-toggle-filters') {
    commentsState.filtersOpen = !commentsState.filtersOpen;
    renderStage();
  } else if (act === 'comments-close-sheet') {
    commentsState.sheetOpen = false;
    renderStage();
  } else if (act === 'comments-clear-filters' || act === 'comments-show-all') {
    commentsState.filter = 'all';
    commentsState.videoId = 'all';
    commentsState.sentiment = 'all';
    commentsState.topic = 'all';
    commentsState.query = '';
    commentsState.filtersOpen = false;
    commentsState.sheetOpen = false;
    renderStage();
  } else if (act === 'comments-select') {
    const comment = commentsState.data?.comments?.find((c) => c.id === payload);
    if (comment) {
      commentsState.selectedId = comment.id;
      commentsState.followupId = null;
      commentsState.writeScopeError = '';
      commentsState.sheetOpen = true;
      if (!(comment.id in commentsState.drafts) && comment.defaultDrafts?.[commentsState.voice]) {
        commentsState.drafts[comment.id] = comment.defaultDrafts[commentsState.voice];
      }
      renderStage();
    }
  } else if (act === 'comments-set-voice') {
    const nextVoice = payload || 'direct';
    commentsState.voice = nextVoice;
    const comment = commentsState.data?.comments?.find((c) => c.id === commentsState.selectedId);
    if (comment) {
      commentsState.regenSeeds[comment.id] = 0;
      await generateDraftForComment(comment, { voice: nextVoice, seed: 0 });
    } else {
      renderStage();
    }
  } else if (act === 'comments-regenerate') {
    const comment = commentsState.data?.comments?.find((c) => c.id === (payload || commentsState.selectedId));
    if (comment) {
      const nextSeed = (commentsState.regenSeeds[comment.id] || 0) + 1;
      commentsState.regenSeeds[comment.id] = nextSeed;
      await generateDraftForComment(comment, { voice: commentsState.voice, seed: nextSeed });
    }
  } else if (act === 'comments-copy-draft') {
    const comment = commentsState.data?.comments?.find((c) => c.id === (payload || commentsState.selectedId));
    const textarea = document.getElementById('yx-cm-reply-input');
    const text = textarea ? textarea.value.trim() : getCommentDraftText(comment);
    if (text) {
      await copyText(text, 'Copied');
    }
  } else if (act === 'comments-followup') {
    const comment = commentsState.data?.comments?.find((c) => c.id === (payload || commentsState.selectedId));
    if (comment) {
      commentsState.selectedId = comment.id;
      commentsState.followupId = comment.id;
      commentsState.writeScopeError = '';
      await generateDraftForComment(comment, { voice: commentsState.voice, seed: 1 });
    }
  } else if (act === 'comments-quick-send' || act === 'comments-send-reply') {
    const targetId = payload || commentsState.selectedId;
    const comment = commentsState.data?.comments?.find((c) => c.id === targetId);
    if (!comment || commentsState.sendingId) return;
    const textarea = act === 'comments-send-reply' ? document.getElementById('yx-cm-reply-input') : null;
    const replyText = String(textarea ? textarea.value : getCommentDraftText(comment)).trim();
    if (!replyText) {
      showToast('Enter a reply before sending.');
      return;
    }
    commentsState.drafts[comment.id] = replyText;
    commentsState.sendingId = comment.id;
    commentsState.writeScopeError = '';
    renderStage();
    const res = await YouTubeProvider.postCommentReply({
      commentId: comment.id,
      parentId: comment.parentId || comment.id,
      replyText,
      demoMode: getProviderState().demoMode
    });
    commentsState.sendingId = null;
    if (res?.requiresWriteScope) {
      commentsState.writeScopeError = res.message || 'Write scope required for live replies.';
      renderStage();
      return;
    }
    if (res?.ok === false) {
      showToast(res.error || 'Could not send reply.');
      renderStage();
      return;
    }
    comment.answered = true;
    comment.creatorReply = res?.reply || {
      author: '@creatorlab',
      text: replyText,
      postedAt: 'Just now'
    };
    commentsState.followupId = null;
    commentsState.sheetOpen = false;
    const nextFiltered = CommentsAdapter.filterComments(commentsState.data?.comments || [], {
      filter: commentsState.filter,
      videoId: commentsState.videoId,
      sentiment: commentsState.sentiment,
      topic: commentsState.topic,
      query: commentsState.query
    });
    if (nextFiltered.length > 0 && !nextFiltered.some((c) => c.id === commentsState.selectedId)) {
      commentsState.selectedId = nextFiltered[0].id;
    }
    renderStage();
    showToast(`Reply sent to ${comment.author}`);
  } else if (act === 'comments-research-keyword') {
    activeRoute = 'keywords';
    renderSidebar();
    loadKeywordsData(payload || 'claude code git worktree');
  } else if (act.startsWith('scripts-')) {
    await handleScriptsAction(act, payload, getStep10Context());
  } else if (act.startsWith('studio-')) {
    await handleStudioAction(act, payload, getStep10Context());
  } else if (act.startsWith('ab-')) {
    await handleAbTestsAction(act, payload, getStep10Context());
  } else if (act.startsWith('chapters-')) {
    await handleChaptersAction(act, payload, getStep10Context());
  } else if (act.startsWith('transcripts-')) {
    await handleTranscriptsAction(act, payload, getStep10Context());
  } else if (act.startsWith('social-')) {
    await handleSocialOutliersAction(act, payload, getStep10Context());
  } else if (act.startsWith('scheduler-')) {
    await handleSchedulerAction(act, payload, getStep10Context());
  } else if (act.startsWith('bookmarks-')) {
    await handleBookmarksAction(act, payload, getStep10Context());
  } else if (act.startsWith('history-')) {
    await handleChangeHistoryAction(act, payload, getStep10Context());
  }
}

let pendingSchedulerCaption = '';

function getStep10Context() {
  return {
    renderStage,
    showToast,
    copyText,
    navigateTo,
    openKeywordResearch(term) {
      activeRoute = 'keywords';
      renderSidebar();
      loadKeywordsData(term || 'mcp server tutorial');
    },
    openVideoSeoDraft(title, description) {
      videoSeoState.mode = 'draft';
      if (title) videoSeoState.customDraft.title = title;
      if (description) videoSeoState.customDraft.description = description;
      navigateTo('video-seo');
      showToast('Loaded into Video SEO.');
    },
    openVideoSeoById(videoId) {
      videoSeoState.mode = 'video';
      videoSeoState.selectedVideoId = videoId || 'vid-mcp-guide';
      navigateTo('video-seo');
    },
    openSchedulerDraft(caption) {
      if (caption) pendingSchedulerCaption = caption;
      navigateTo('scheduler');
      showToast('Hook loaded into Cross-post Scheduler.');
    },
    consumeSchedulerDraft() {
      const cap = pendingSchedulerCaption;
      pendingSchedulerCaption = '';
      return cap;
    },
    keywordsSavedTerms: keywordsState.savedTerms,
    savedVideoIds,
    ideasSavedIds: ideasState.savedIds,
    socialSavedIds: socialOutliersState.savedIds,
    socialItems: socialOutliersState.items,
    outliersList: outliersState.items,
    trendingList: trendingState.items,
    ideasList: ideasState.items
  };
}

function wireSeoDelegatedButtons(container) {
  container.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => handleActionClick(btn));
    if (btn.tagName === 'TR') {
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleActionClick(btn);
        }
      });
    }
  });
}

function wireStageActions(container) {
  const kwForm = container.querySelector('#yx-kw-search-form');
  if (kwForm) {
    kwForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector('#yx-kw-input');
      const val = input ? input.value.trim() : '';
      if (val) {
        loadKeywordsData(val);
      }
    });
  }

  const coachForm = container.querySelector('#yx-coach-form');
  if (coachForm) {
    coachForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = container.querySelector('#yx-coach-input');
      const val = input ? input.value.trim() : '';
      if (val) {
        input.value = '';
        await sendCoachMessage(val);
      }
    });
  }

  const compAddForm = container.querySelector('#yx-comp-add-form');
  if (compAddForm) {
    compAddForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector('#yx-comp-input');
      const val = input ? input.value.trim() : '';
      if (!val) return;
      const channel = CompetitorsAdapter.createChannelFromHandle(val);
      if (isChannelTracked(channel.handle)) {
        showToast(`${channel.handle} is already tracked.`);
        return;
      }
      competitorsState.items = [channel, ...competitorsState.items];
      input.value = '';
      renderStage();
      showToast(`Added ${channel.handle} to Competitors.`);
    });
  }

  const simSearchForm = container.querySelector('#yx-sim-search-form');
  if (simSearchForm) {
    simSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector('#yx-sim-input');
      similarState.query = input ? input.value.trim() : '';
      renderStage();
    });
  }

  const thumbGenForm = container.querySelector('#yx-thumb-gen-form');
  if (thumbGenForm) {
    thumbGenForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = container.querySelector('#yx-thumb-prompt-input');
      const val = input ? input.value.trim() : '';
      await runGenerateThumbnail(val);
    });
  }

  const titlesGenForm = container.querySelector('#yx-titles-gen-form');
  if (titlesGenForm) {
    titlesGenForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const topicVal = container.querySelector('#yx-titles-topic-input')?.value.trim() || '';
      const kwVal = container.querySelector('#yx-titles-kw-input')?.value.trim() || '';
      await runGenerateTitles(topicVal, kwVal);
    });
  }

  const titlesGraderInput = container.querySelector('#yx-titles-grader-input');
  if (titlesGraderInput) {
    titlesGraderInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') e.preventDefault();
    });
    titlesGraderInput.addEventListener('input', () => {
      const clean = titlesGraderInput.value.replace(/[\r\n]+/g, ' ');
      if (clean !== titlesGraderInput.value) titlesGraderInput.value = clean;
      titlesState.graderTitle = clean;
      syncTitleGraderLiveUI(container);
    });
  }

  const titlesKwInput = container.querySelector('#yx-titles-kw-input');
  if (titlesKwInput) {
    titlesKwInput.addEventListener('input', () => {
      titlesState.keyword = titlesKwInput.value;
      syncTitleGraderLiveUI(container);
      if (titlesState.activeTab === 'ab') {
        syncTitleAbLiveUI(container);
      }
    });
  }

  container.querySelectorAll('.yx-titles-ab-input').forEach((inputEl) => {
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') e.preventDefault();
    });
    inputEl.addEventListener('input', () => {
      const clean = inputEl.value.replace(/[\r\n]+/g, ' ');
      if (clean !== inputEl.value) inputEl.value = clean;
      const abId = inputEl.dataset.abId;
      const target = titlesState.abVariants.find((v) => v.id === abId);
      if (!target) return;
      target.title = clean;
      syncTitleAbLiveUI(container);
    });
  });

  const thumbRefineForm = container.querySelector('#yx-thumb-refine-form');
  if (thumbRefineForm) {
    thumbRefineForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = container.querySelector('#yx-thumb-refine-input');
      const val = input ? input.value.trim() : '';
      if (!val) {
        showToast('Enter a refinement instruction or click a quick tweak.');
        return;
      }
      thumbnailsState.refineText = val;
      await runRefineThumbnail({ instruction: val });
    });
  }

  const thumbFileInput = container.querySelector('#yx-thumb-file-input');
  if (thumbFileInput) {
    thumbFileInput.addEventListener('change', async () => {
      const file = thumbFileInput.files?.[0];
      thumbFileInput.value = '';
      if (file) {
        await handleThumbnailFileUpload(file);
      }
    });
  }

  const thumbDropzone = container.querySelector('#yx-thumb-dropzone');
  if (thumbDropzone) {
    thumbDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      thumbDropzone.classList.add('is-drag-over');
    });
    thumbDropzone.addEventListener('dragleave', () => {
      thumbDropzone.classList.remove('is-drag-over');
    });
    thumbDropzone.addEventListener('drop', async (e) => {
      e.preventDefault();
      thumbDropzone.classList.remove('is-drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        await handleThumbnailFileUpload(file);
      }
    });
  }

  const trCountry = container.querySelector('#yx-tr-country-select');
  if (trCountry) {
    trCountry.addEventListener('change', (e) => {
      trendingState.country = e.target.value || 'US';
      trendingState.openBlueprintId = null;
      loadTrendingData();
    });
  }

  const seoSelect = container.querySelector('#yx-seo-video-select');
  if (seoSelect) {
    seoSelect.addEventListener('change', (e) => {
      videoSeoState.selectedVideoId = e.target.value || 'vid-mcp-guide';
      videoSeoState.showAllSuggestedTags = false;
      renderStage();
    });
  }

  const seoKwInput = container.querySelector('#yx-seo-target-kw');
  const seoTitleInput = container.querySelector('#yx-seo-title');
  const seoDescInput = container.querySelector('#yx-seo-desc');

  if (seoKwInput) {
    seoKwInput.addEventListener('input', () => {
      const draft = getActiveSeoDraft();
      if (!draft) return;
      draft.targetKeyword = seoKwInput.value;
      syncVideoSeoLiveUI(container);
    });
  }
  if (seoTitleInput) {
    seoTitleInput.addEventListener('input', () => {
      const draft = getActiveSeoDraft();
      if (!draft) return;
      draft.title = seoTitleInput.value;
      syncVideoSeoLiveUI(container);
    });
  }
  if (seoDescInput) {
    seoDescInput.addEventListener('input', () => {
      const draft = getActiveSeoDraft();
      if (!draft) return;
      draft.description = seoDescInput.value;
      syncVideoSeoLiveUI(container);
    });
  }

  const seoTagForm = container.querySelector('#yx-seo-add-tag-form');
  if (seoTagForm) {
    seoTagForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector('#yx-seo-tag-input');
      const val = input ? input.value.trim() : '';
      const draft = getActiveSeoDraft();
      if (!val || !draft) return;
      const totalChars = draft.tags.reduce((s, t) => s + t.length, 0);
      if (totalChars + val.length > 500) {
        showToast('Tag character budget (500 chars) reached.');
        return;
      }
      if (!draft.tags.some((t) => t.toLowerCase() === val.toLowerCase())) {
        draft.tags.push(val);
      }
      renderStage();
    });
  }

  container.querySelectorAll('.yx-seo-group').forEach((detailsEl) => {
    detailsEl.addEventListener('toggle', () => {
      const gId = detailsEl.dataset.seoGroup;
      if (!gId) return;
      if (detailsEl.open) {
        videoSeoState.openGroups.add(gId);
      } else {
        videoSeoState.openGroups.delete(gId);
      }
      const toggleBtn = container.querySelector('#yx-seo-toggle-all-btn');
      if (toggleBtn) {
        const allOpen = ['title', 'description', 'packaging'].every((g) =>
          videoSeoState.openGroups.has(g)
        );
        toggleBtn.setAttribute('aria-expanded', String(allOpen));
        toggleBtn.textContent = allOpen ? 'Collapse all' : 'Expand all';
      }
    });
  });

  const anFormatSelect = container.querySelector('#yx-an-format-select');
  if (anFormatSelect) {
    anFormatSelect.addEventListener('change', (e) => {
      analyticsState.formatFilter = e.target.value || 'All';
      renderStage();
    });
  }

  const earnFormatSelect = container.querySelector('#yx-earn-format-select');
  if (earnFormatSelect) {
    earnFormatSelect.addEventListener('change', (e) => {
      earningsState.formatFilter = e.target.value || 'All';
      renderStage();
    });
  }

  container.querySelectorAll('[data-earn-field]').forEach((rangeEl) => {
    rangeEl.addEventListener('input', () => {
      const field = rangeEl.dataset.earnField;
      if (!field) return;
      earningsState[field] = Number(rangeEl.value);
      syncEarningsCalculatorLiveUI(container);
    });
  });

  const cmVideoSelect = container.querySelector('#yx-cm-video-select');
  if (cmVideoSelect) {
    cmVideoSelect.addEventListener('change', (e) => {
      commentsState.videoId = e.target.value || 'all';
      renderStage();
    });
  }

  const cmSentimentSelect = container.querySelector('#yx-cm-sentiment-select');
  if (cmSentimentSelect) {
    cmSentimentSelect.addEventListener('change', (e) => {
      commentsState.sentiment = e.target.value || 'all';
      renderStage();
    });
  }

  const cmSearchInput = container.querySelector('#yx-cm-search');
  if (cmSearchInput) {
    cmSearchInput.addEventListener('input', (e) => {
      const caret = e.target.selectionStart ?? e.target.value.length;
      commentsState.query = e.target.value;
      renderStage();
      const refreshed = document.getElementById('yx-cm-search');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(caret, caret);
      }
    });
  }

  const cmReplyInput = container.querySelector('#yx-cm-reply-input');
  if (cmReplyInput) {
    cmReplyInput.addEventListener('input', () => {
      if (commentsState.selectedId) {
        commentsState.drafts[commentsState.selectedId] = cmReplyInput.value;
      }
      syncCommentsCharCount(container);
    });
  }

  const cmInsightsEl = container.querySelector('.yx-cm-insights');
  if (cmInsightsEl) {
    cmInsightsEl.addEventListener('toggle', () => {
      commentsState.insightsOpen = cmInsightsEl.open;
      const hint = cmInsightsEl.querySelector('.yx-cm-insights-summary .yx-link-quiet');
      if (hint) hint.textContent = cmInsightsEl.open ? 'Hide' : 'Inspect';
    });
  }

  wireScriptsInputs(container);
  wireStudioInputs(container, renderStage);
  wireAbTestsInputs(container);
  wireChaptersInputs(container, renderStage);
  wireTranscriptsInputs(container, renderStage);
  wireSocialOutliersInputs(container, renderStage);
  wireSchedulerInputs(container);
  wireBookmarksInputs(container, renderStage);
  wireChangeHistoryInputs(container, renderStage);
  wireSeoDelegatedButtons(container);
}

function setNavOpen(open) {
  const shell = document.querySelector('.yx-shell');
  const toggleBtn = document.getElementById('yx-menu-toggle');
  const backdrop = document.getElementById('yx-nav-backdrop');
  if (!shell) return;
  shell.classList.toggle('is-nav-open', Boolean(open));
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(Boolean(open)));
  if (backdrop) backdrop.hidden = !open;
}

export function navigateTo(routeId) {
  activeRoute = routeId;
  setNavOpen(false);
  renderSidebar();
  renderStage();
}

/* Command Palette (Cmd+K / Ctrl+K) */
const COMMAND_ITEMS = [
  ...SIDEBAR_GROUPS.flatMap((g) =>
    g.items.map((item) => ({
      id: item.id,
      title: `${g.group.charAt(0) + g.group.slice(1).toLowerCase()}: ${item.label}`,
      icon: item.icon || 'compass',
      badge: '',
      type: 'route'
    }))
  ),
  { id: 'vid-1', title: 'Video: I Replaced My Coding Workflow With Local AI Agents', icon: 'clapperboard', badge: '94 Score', type: 'video' },
  { id: 'vid-2', title: 'Video: MCP Server Architecture in 10 Minutes', icon: 'clapperboard', badge: '71 Score', type: 'video' },
  { id: 'cmd-theme', title: 'Action: Toggle Dark / Light Theme', icon: 'sun', badge: 'Theme', type: 'command' }
];

let cmdMatches = [];
let cmdActiveIndex = 0;
let cmdSuppressOpenUntil = 0;

function openCommandPalette() {
  if (Date.now() < cmdSuppressOpenUntil) return;
  const dialog = document.getElementById('yx-cmd-dialog');
  const input = document.getElementById('yx-cmd-input');
  input.value = '';
  renderCommandResults('');
  if (!dialog.open) dialog.showModal();
  input.focus();
}

function executeCommandItem(item) {
  if (!item) return;
  cmdSuppressOpenUntil = Date.now() + 300;
  const dialog = document.getElementById('yx-cmd-dialog');
  if (dialog?.open) dialog.close();
  if (item.type === 'route') {
    navigateTo(item.id);
  } else if (item.id === 'cmd-theme') {
    toggleTheme();
  } else if (item.type === 'video') {
    const videoMap = { 'vid-1': 'vid-local-agents', 'vid-2': 'vid-mcp-guide' };
    videoSeoState.mode = 'video';
    videoSeoState.selectedVideoId = videoMap[item.id] || 'vid-mcp-guide';
    navigateTo('video-seo');
  } else {
    showToast(`Selected ${item.title}`);
  }
  document.getElementById('yx-stage')?.focus({ preventScroll: true });
}

function syncCmdHighlight() {
  const resultsEl = document.getElementById('yx-cmd-results');
  if (!resultsEl) return;
  const buttons = resultsEl.querySelectorAll('[data-cmd-index]');
  buttons.forEach((btn, idx) => {
    const active = idx === cmdActiveIndex;
    btn.classList.toggle('is-highlighted', active);
    btn.setAttribute('aria-selected', String(active));
    if (active) {
      btn.scrollIntoView({ block: 'nearest' });
    }
  });
}

function renderCommandResults(query) {
  const q = query.trim().toLowerCase();
  const resultsEl = document.getElementById('yx-cmd-results');
  const matches = COMMAND_ITEMS.filter((item) => !q || item.title.toLowerCase().includes(q));
  cmdMatches = matches;
  cmdActiveIndex = 0;

  resultsEl.innerHTML = matches
    .map(
      (item, idx) => `
      <button
        type="button"
        class="yx-cmd-item ${idx === 0 ? 'is-highlighted' : ''}"
        role="option"
        aria-selected="${idx === 0 ? 'true' : 'false'}"
        data-cmd-index="${idx}"
        data-cmd-id="${sanitizeText(item.id)}"
        data-cmd-type="${sanitizeText(item.type)}"
      >
        <span class="yx-stat-label-inline">${icon(item.icon, { size: 15 })}<span>${sanitizeText(item.title)}</span></span>
        ${item.badge ? `<span class="yx-badge yx-badge-info">${sanitizeText(item.badge)}</span>` : ''}
      </button>
    `
    )
    .join('');

  resultsEl.querySelectorAll('[data-cmd-index]').forEach((btn) => {
    const idx = Number(btn.dataset.cmdIndex);
    btn.addEventListener('mouseenter', () => {
      cmdActiveIndex = idx;
      syncCmdHighlight();
    });
    btn.addEventListener('click', () => {
      executeCommandItem(cmdMatches[idx]);
    });
  });
}

function syncThemeIcon() {
  const themeIconEl = document.getElementById('yx-theme-icon');
  if (!themeIconEl) return;
  const current = document.documentElement.getAttribute('data-theme');
  themeIconEl.innerHTML = icon(current === 'light' ? 'moon' : 'sun', { size: 16 });
}

function toggleTheme() {
  const root = document.documentElement;
  const current = root.getAttribute('data-theme');
  const next = current === 'light' ? 'dark' : 'light';
  root.setAttribute('data-theme', next);
  syncThemeIcon();
  showToast(`Switched to ${next} theme.`);
}

function initShell() {
  // Default to dark theme for high-contrast creator studio, toggleable anytime
  document.documentElement.setAttribute('data-theme', 'dark');

  const menuIconEl = document.getElementById('yx-menu-icon');
  if (menuIconEl) menuIconEl.innerHTML = icon('menu', { size: 18 });
  const cmdIconEl = document.getElementById('yx-cmd-icon');
  if (cmdIconEl) cmdIconEl.innerHTML = icon('search', { size: 15 });
  syncThemeIcon();

  const params = new URLSearchParams(window.location.search);
  const routeParam = params.get('route');
  const authParam = params.get('auth');
  if (routeParam && SIDEBAR_GROUPS.some((g) => g.items.some((item) => item.id === routeParam))) {
    activeRoute = routeParam;
  }

  if (authParam) {
    const authMessages = {
      connected: 'Connected Google OAuth (read-only).',
      missing_config: 'Set Google OAuth credentials in .env to connect.',
      cancelled: 'Google OAuth sign-in cancelled.',
      invalid_state: 'Invalid OAuth state — please try connecting again.',
      error: 'Google OAuth sign-in failed — showing Demo data.'
    };
    if (authParam === 'connected') {
      resetLiveCapableRouteCaches();
      setDemoMode(false);
    }
    showToast(authMessages[authParam] || 'Updated OAuth status.');
    params.delete('auth');
    const qs = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
  }

  renderSidebar();
  renderStage();
  refreshServerStatus();

  subscribeProviderState(() => {
    renderStage();
  });

  document.getElementById('yx-menu-toggle')?.addEventListener('click', () => {
    const shell = document.querySelector('.yx-shell');
    setNavOpen(!shell?.classList.contains('is-nav-open'));
  });

  document.getElementById('yx-nav-backdrop')?.addEventListener('click', () => {
    setNavOpen(false);
  });

  document.getElementById('yx-demo-toggle').addEventListener('change', (e) => {
    resetLiveCapableRouteCaches();
    setDemoMode(e.target.checked);
  });

  document.getElementById('yx-theme-toggle').addEventListener('click', toggleTheme);
  document.getElementById('yx-cmd-btn').addEventListener('click', openCommandPalette);

  const cmdInput = document.getElementById('yx-cmd-input');
  cmdInput.addEventListener('input', () => renderCommandResults(cmdInput.value));
  cmdInput.addEventListener('keydown', (e) => {
    if (!cmdMatches.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cmdActiveIndex = (cmdActiveIndex + 1) % cmdMatches.length;
      syncCmdHighlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cmdActiveIndex = (cmdActiveIndex - 1 + cmdMatches.length) % cmdMatches.length;
      syncCmdHighlight();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const chosen = cmdMatches[cmdActiveIndex] || cmdMatches[0];
      setTimeout(() => executeCommandItem(chosen), 0);
    }
  });

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    } else if (e.key === 'Escape') {
      setNavOpen(false);
      if (activeRoute === 'comments' && commentsState.sheetOpen) {
        commentsState.sheetOpen = false;
        renderStage();
      }
    }
  });
}

initShell();
