// Youlyx Unified Data & Provider Layer
// - YouTubeProvider: Own analytics, comments, video search via server-side OAuth / API proxy
// - LLMProvider: Server-side LLM calls for Titles, Coach, Scripts, Comment Replies
// - ImageProvider: Server-side Image generation for Thumbnails
// - KeywordAdapter, OutlierAdapter, TrendingAdapter, SocialAdapter: Default to Demo Mode until live source connected
// - Full response caching + quota telemetry

import { LIVE_CAPABLE_ROUTES, createLivePageAdapters } from './live-adapters.js';

export { LIVE_CAPABLE_ROUTES };

const CACHE_TTL_MS = 15 * 60 * 1000;
const clientCache = new Map();

const state = {
  demoMode: true,
  routeModes: {},
  routeNotices: {},
  quota: {
    dailyLimit: 10000,
    usedUnits: 0,
    remainingUnits: 10000,
    percentUsed: 0,
    warning80: false,
    warningMessage: '',
    cacheHits: 0,
    cacheMisses: 0,
    entriesCached: 0
  },
  providers: {
    youtube: {
      id: 'youtube',
      name: 'YouTube Data & Analytics API',
      scope: 'Read-only analytics, comments, videos',
      connected: false,
      oauthConfigured: false,
      writeScopeGranted: false,
      channelId: '',
      channelTitle: '',
      channelHandle: '',
      mode: 'Demo'
    },
    llm: {
      id: 'llm',
      name: 'LLMProvider (Titles, Coach, Scripts, Replies)',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      connected: false,
      mode: 'Demo Mode'
    },
    image: {
      id: 'image',
      name: 'ImageProvider (Thumbnails & Refiner)',
      provider: 'gemini',
      model: 'imagen-3.0-generate-002',
      connected: false,
      mode: 'Demo Mode'
    },
    keywords: {
      id: 'keywords',
      name: 'KeywordVolumeAdapter',
      scope: 'Search volume, competition, related terms',
      connected: false,
      mode: 'Demo Mode'
    },
    outliers: {
      id: 'outliers',
      name: 'OutlierAndTrendingAdapter',
      scope: 'Outlier multipliers, VPH, trending feed',
      connected: false,
      mode: 'Demo Mode'
    },
    social: {
      id: 'social',
      name: 'TikTokAndInstagramAdapter',
      scope: 'Short-form outliers, sounds, scheduler',
      connected: false,
      mode: 'Demo Mode'
    }
  }
};

const listeners = new Set();

export function subscribeProviderState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  for (const fn of listeners) fn(state);
}

export function getProviderState() {
  return state;
}

export function setDemoMode(enabled) {
  state.demoMode = Boolean(enabled);
  if (state.demoMode) {
    state.routeModes = {};
    state.routeNotices = {};
  }
  notify();
}

export function setRouteMode(routeId, mode, notice = '') {
  state.routeModes[routeId] = mode === 'live' ? 'live' : 'demo';
  state.routeNotices[routeId] = notice || '';
}

export async function refreshServerStatus() {
  try {
    const res = await fetch('/api/status', { credentials: 'include' });
    if (!res.ok) return state;
    const data = await res.json();
    if (data.providers) state.providers = { ...state.providers, ...data.providers };
    if (data.quota) state.quota = { ...state.quota, ...data.quota };
    notify();
  } catch {
    // Keep client Demo Mode defaults if backend is unreachable
  }
  return state;
}

export async function cachedRequest(key, fetcher, ttlMs = CACHE_TTL_MS) {
  const cached = clientCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    state.quota.cacheHits += 1;
    notify();
    return cached.value;
  }
  if (cached) clientCache.delete(key);
  state.quota.cacheMisses += 1;
  const result = await fetcher();
  clientCache.set(key, { value: result, expiresAt: Date.now() + ttlMs });
  state.quota.entriesCached = clientCache.size;
  notify();
  return result;
}

export async function clearAllCaches() {
  clientCache.clear();
  state.quota.entriesCached = 0;
  try {
    await fetch('/api/cache/clear', { method: 'POST', credentials: 'include' });
  } catch {
    // ignore
  }
  notify();
}

export const YouTubeProvider = {
  async startOAuth() {
    const res = await fetch('/api/auth/google/start', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    return res.json();
  },
  async disconnectOAuth() {
    clientCache.clear();
    state.routeModes = {};
    state.routeNotices = {};
    state.demoMode = true;
    const res = await fetch('/auth/logout', {
      method: 'POST',
      credentials: 'include'
    });
    const data = await res.json();
    await refreshServerStatus();
    return data;
  },
  getDemoTodayFallback() {
    return {
      mode: 'Demo',
      channelScore: { score: 86, delta: '+4 vs 7d', verdict: 'Strong Momentum' },
      vph: {
        current: 418,
        baseline: 302,
        deltaPercent: '+38%',
        activeVideo: 'I Replaced My Coding Workflow With Local AI Agents',
        hourlyPoints: [290, 315, 340, 328, 365, 390, 418]
      },
      rankedActions: [
        {
          id: 'act-title',
          rank: 1,
          status: 'fix',
          verdictText: 'CTR 3.4% (-2.8%)',
          title: 'Fix title on "MCP Server Guide"',
          actionLabel: 'Apply AI Title',
          targetRoute: 'video-seo',
          fixedTitle: 'Build an MCP Server in 10 Minutes (Zero Boilerplate)'
        },
        {
          id: 'act-comments',
          rank: 2,
          status: 'fix',
          verdictText: '8 Unanswered',
          title: 'Reply to 8 high-intent viewer comments',
          actionLabel: 'Reply Now',
          targetRoute: 'comments'
        },
        {
          id: 'act-post',
          rank: 3,
          status: 'good',
          verdictText: 'Peak Window',
          title: 'Post Shorts clip Thu 2:00 PM EST',
          actionLabel: 'Schedule Clip',
          targetRoute: 'scheduler'
        }
      ],
      alerts: [
        {
          id: 'al-spike',
          type: 'Outlier Spike',
          status: 'good',
          badge: '10.9× Outlier Spike',
          text: '"Local AI Agents" hit 418 VPH (+38% vs baseline).',
          actionLabel: 'Clip into 2 Shorts',
          actionId: 'today-alert-spike',
          targetRoute: 'studio'
        },
        {
          id: 'al-drop',
          type: 'Sudden Drop',
          status: 'fix',
          badge: 'CTR Drop -1.8%',
          text: '"MCP Server Guide" CTR slipped to 3.4% in 24h.',
          actionLabel: 'Swap Thumbnail',
          actionId: 'today-alert-drop',
          targetRoute: 'thumbnails'
        },
        {
          id: 'al-risk',
          type: 'Demonetisation Risk',
          status: 'good',
          badge: '0 Ad Risks',
          text: 'All 24 published videos pass ad-safety checks.',
          actionLabel: 'Scan Draft SEO',
          actionId: 'today-alert-risk',
          targetRoute: 'video-seo'
        }
      ],
      kpis: [
        {
          id: 'kpi-views',
          eyebrow: 'VIEWS (7D)',
          metric: '174.2K',
          verdict: { status: 'good', text: '+24.8% vs 7d' },
          title: '36.1K above your 4-week average.',
          points: [18, 22, 20, 25, 28, 29, 32],
          actionLabel: 'Open Analytics',
          targetRoute: 'analytics',
          details: 'Long-form: 128.4K (74%) · Shorts: 45.8K (26%)'
        },
        {
          id: 'kpi-subs',
          eyebrow: 'SUBSCRIBERS (7D)',
          metric: '+1,140',
          verdict: { status: 'good', text: '+18.2% vs 7d' },
          title: 'Total channel subscribers: 41,280.',
          points: [110, 135, 142, 160, 175, 198, 220],
          actionLabel: 'Top Converters',
          targetRoute: 'subscribers',
          details: 'Top converter: "Local AI Agents" (+490 subs)'
        },
        {
          id: 'kpi-ctr',
          eyebrow: 'IMPRESSION CTR (7D)',
          metric: '6.4%',
          verdict: { status: 'good', text: '+0.9% vs 7d' },
          title: 'Above AI/Tech benchmark (5.2%).',
          points: [5.4, 5.6, 5.5, 5.9, 6.1, 6.2, 6.4],
          actionLabel: 'Test Titles',
          targetRoute: 'titles',
          details: 'Browse Features CTR: 7.1% · Suggested CTR: 5.3%'
        },
        {
          id: 'kpi-avd',
          eyebrow: 'AVG VIEW DURATION',
          metric: '07:42',
          verdict: { status: 'fix', text: '-14s vs 7d' },
          title: '54.8% average retention across 14m videos.',
          points: [485, 478, 472, 468, 465, 460, 462],
          actionLabel: 'Fix Hook Beat',
          targetRoute: 'scripts',
          details: 'First 30s retention: 76% · Mid-video dip at 04:15'
        }
      ],
      weeklyGoals: [
        {
          id: 'goal-uploads',
          eyebrow: 'WEEKLY UPLOADS GOAL',
          metric: '2 / 3',
          percent: 67,
          verdict: { status: 'fix', text: '1 Upload Left' },
          title: '1 Long-form + 1 Short published this week.',
          actionLabel: 'Pick Next Idea',
          targetRoute: 'ideas',
          details: 'Target cadence: 2 Long-form + 1 Short per week'
        },
        {
          id: 'goal-ctr',
          eyebrow: 'WEEKLY CTR GOAL',
          metric: '6.4% / 6.0%',
          percent: 100,
          verdict: { status: 'good', text: 'Goal Hit' },
          title: 'Beating target by +0.4% across 1.9M impressions.',
          actionLabel: 'View A/B Winner',
          targetRoute: 'ab-tests',
          details: 'Winning variant: Terminal Split-Screen (+1.4% lift)'
        },
        {
          id: 'goal-subs',
          eyebrow: 'WEEKLY SUBS GOAL',
          metric: '1,140 / 1,500',
          percent: 76,
          verdict: { status: 'good', text: '76% On Track' },
          title: '360 subscribers needed by Sunday 11:59 PM.',
          actionLabel: 'Boost End Screens',
          targetRoute: 'video-seo',
          details: 'Current daily run-rate: +163 subs/day'
        }
      ]
    };
  },
  async getTodayDashboard() {
    return cachedRequest('yt:today', async () => {
      const res = await fetch('/api/youtube/today', { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
  },
  async getChannelAnalytics(range = '28d') {
    const norm = ['7d', '28d', '90d', '365d'].includes(String(range).toLowerCase())
      ? String(range).toLowerCase()
      : '28d';
    return cachedRequest(`yt:analytics:${norm}`, async () => {
      const res = await fetch(`/api/youtube/analytics?range=${encodeURIComponent(norm)}`, {
        credentials: 'include'
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
  },
  async searchVideos(query) {
    const norm = String(query || '').trim().toLowerCase() || 'mcp server tutorial';
    return cachedRequest(`yt:search:${norm}`, async () => {
      const presets = {
        'mcp server tutorial': [
          {
            id: 'vid-mcp-1',
            title: 'Build Your First MCP Server in 10 Minutes',
            hookText: 'MCP IN 10 MIN',
            channel: 'CreatorLab',
            views: '142K',
            vph: '890 VPH',
            age: '6 days ago',
            multiplier: '8.4× OUTLIER',
            duration: '12:18',
            gradient: 'linear-gradient(135deg, #1e1b4b, #312e81)'
          },
          {
            id: 'vid-mcp-2',
            title: 'MCP Architecture Explained for AI Engineers',
            hookText: 'HOW MCP WORKS',
            channel: 'DevStack Daily',
            views: '94K',
            vph: '620 VPH',
            age: '2 weeks ago',
            multiplier: '5.2× OUTLIER',
            duration: '16:42',
            gradient: 'linear-gradient(135deg, #0f172a, #1e3a8a)'
          },
          {
            id: 'vid-mcp-3',
            title: 'Connect Claude & Cursor to Local Databases via MCP',
            hookText: 'LOCAL DB + MCP',
            channel: 'BuildWithAI',
            views: '68K',
            vph: '410 VPH',
            age: '9 days ago',
            multiplier: '4.1× OUTLIER',
            duration: '14:05',
            gradient: 'linear-gradient(135deg, #134e4a, #0f766e)'
          }
        ],
        'local ai coding agents': [
          {
            id: 'vid-loc-1',
            title: 'I Replaced Cloud Copilots With Local AI Coding Agents',
            hookText: '100% LOCAL AI',
            channel: 'CreatorLab',
            views: '218K',
            vph: '1.1K VPH',
            age: '5 days ago',
            multiplier: '11.4× OUTLIER',
            duration: '15:30',
            gradient: 'linear-gradient(135deg, #1e293b, #334155)'
          },
          {
            id: 'vid-loc-2',
            title: 'Best Local Coding Models on M4 Max (2026 Benchmark)',
            hookText: 'M4 MAX BENCH',
            channel: 'SiliconLab',
            views: '112K',
            vph: '540 VPH',
            age: '11 days ago',
            multiplier: '6.3× OUTLIER',
            duration: '18:12',
            gradient: 'linear-gradient(135deg, #312e81, #4338ca)'
          },
          {
            id: 'vid-loc-3',
            title: 'Zero-Cost Autonomous Coding Agent Setup',
            hookText: 'ZERO API COST',
            channel: 'OpenCode',
            views: '79K',
            vph: '390 VPH',
            age: '2 weeks ago',
            multiplier: '3.9× OUTLIER',
            duration: '11:48',
            gradient: 'linear-gradient(135deg, #064e3b, #047857)'
          }
        ],
        'claude code workflow': [
          {
            id: 'vid-cc-1',
            title: 'My Production Claude Code Workflow (Subagents + Tests)',
            hookText: 'PRO WORKFLOW',
            channel: 'ShipFast AI',
            views: '164K',
            vph: '940 VPH',
            age: '4 days ago',
            multiplier: '9.6× OUTLIER',
            duration: '14:52',
            gradient: 'linear-gradient(135deg, #3b0764, #6b21a8)'
          },
          {
            id: 'vid-cc-2',
            title: '5 Claude Code Rules That Cut Token Waste by 60%',
            hookText: '-60% TOKENS',
            channel: 'PromptCraft',
            views: '88K',
            vph: '470 VPH',
            age: '1 week ago',
            multiplier: '4.8× OUTLIER',
            duration: '10:25',
            gradient: 'linear-gradient(135deg, #1e1b4b, #3730a3)'
          },
          {
            id: 'vid-cc-3',
            title: 'Claude Code vs Cursor: Real Repo Refactor Test',
            hookText: 'REAL REPO TEST',
            channel: 'CodeBench',
            views: '129K',
            vph: '580 VPH',
            age: '12 days ago',
            multiplier: '5.5× OUTLIER',
            duration: '17:10',
            gradient: 'linear-gradient(135deg, #0f172a, #1d4ed8)'
          }
        ]
      };
      if (presets[norm]) return presets[norm];
      const label = norm.split(/\s+/).slice(0, 3).join(' ').toUpperCase();
      return [
        {
          id: `vid-${norm}-1`,
          title: `${query.trim()} — Complete Practical Guide`,
          hookText: `${label}`,
          channel: 'TechBuilder',
          views: '84K',
          vph: '520 VPH',
          age: '5 days ago',
          multiplier: '6.2× OUTLIER',
          duration: '13:40',
          gradient: 'linear-gradient(135deg, #1e1b4b, #312e81)'
        },
        {
          id: `vid-${norm}-2`,
          title: `Why Everyone Is Switching to ${query.trim()}`,
          hookText: 'FAST SETUP',
          channel: 'DevPulse',
          views: '61K',
          vph: '380 VPH',
          age: '1 week ago',
          multiplier: '4.4× OUTLIER',
          duration: '11:15',
          gradient: 'linear-gradient(135deg, #0f172a, #1e3a8a)'
        },
        {
          id: `vid-${norm}-3`,
          title: `7 Mistakes Beginners Make With ${query.trim()}`,
          hookText: '7 MISTAKES',
          channel: 'CodeFoundry',
          views: '47K',
          vph: '295 VPH',
          age: '2 weeks ago',
          multiplier: '3.5× OUTLIER',
          duration: '15:08',
          gradient: 'linear-gradient(135deg, #134e4a, #0f766e)'
        }
      ];
    });
  },
  async getMyVideos() {
    return cachedRequest('yt:my-videos', async () => structuredClone(MY_CHANNEL_VIDEOS));
  },
  async getLiveVideos() {
    return cachedRequest('yt:videos', async () => {
      const res = await fetch('/api/youtube/videos', { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
  },
  async getLiveChapters(videoId = '') {
    return cachedRequest(`yt:chapters:${videoId || 'default'}`, async () => {
      const res = await fetch(`/api/youtube/chapters?videoId=${encodeURIComponent(videoId)}`, {
        credentials: 'include'
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
  },
  async getLiveTranscripts(videoId = '') {
    return cachedRequest(`yt:transcripts:${videoId || 'default'}`, async () => {
      const res = await fetch(`/api/youtube/transcripts?videoId=${encodeURIComponent(videoId)}`, {
        credentials: 'include'
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
  },
  async updateVideoMetadata({ videoId, title, description, tags, demoMode }) {
    const res = await fetch('/api/youtube/video/update', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoId, title, description, tags, demoMode })
    });
    return res.json();
  },
  async getComments(forceRefresh = false) {
    const key = 'yt:comments';
    if (forceRefresh) {
      clientCache.delete(key);
    }
    return cachedRequest(key, async () => {
      const res = await fetch('/api/youtube/comments', { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
  },
  async postCommentReply({ commentId, parentId, replyText, demoMode }) {
    clientCache.delete('yt:comments');
    try {
      const res = await fetch('/api/youtube/comments/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commentId,
          parentId: parentId || commentId,
          replyText,
          demoMode: demoMode ?? state.demoMode
        })
      });
      return await res.json();
    } catch {
      return {
        ok: true,
        mode: 'Demo Mode',
        commentId,
        writeScopeGranted: false,
        reply: {
          author: '@creatorlab',
          text: String(replyText || '').trim(),
          postedAt: 'Just now'
        },
        message: 'Reply saved locally in Demo Mode.'
      };
    }
  }
};

const KEYWORD_PRESETS = {
  'mcp server tutorial': {
    term: 'mcp server tutorial',
    overallScore: 91,
    verdict: { status: 'good', text: 'High Opportunity' },
    volume: '148K / mo',
    volumeNum: 148000,
    volumeDelta: '+42% (7d)',
    trend7d: [58, 64, 67, 74, 83, 91, 100],
    competition: 'Low',
    competitionScore: 24,
    competitionStatus: 'good',
    avgVph: '640 VPH avg',
    heroReason: 'Search demand jumped 42% with low creator supply.',
    titleSuggestions: [
      {
        title: 'Build an MCP Server in 10 Minutes (Step-by-Step)',
        score: 94,
        hook: 'Fast payoff + exact keyword front-loaded'
      },
      {
        title: 'MCP Server Tutorial: Connect AI Agents to Any Tool',
        score: 90,
        hook: 'Broad developer outcome + clear use case'
      },
      {
        title: 'Stop Hardcoding Tools — Build This MCP Server Instead',
        score: 87,
        hook: 'Curiosity contrast for intermediate builders'
      }
    ],
    relatedKeywords: [
      {
        id: 'rel-1',
        term: 'mcp server python tutorial',
        volume: '62K / mo',
        volumeNum: 62000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 92,
        trend: [44, 51, 56, 63, 72, 81, 90]
      },
      {
        id: 'rel-2',
        term: 'model context protocol explained',
        volume: '94K / mo',
        volumeNum: 94000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 89,
        trend: [50, 54, 60, 68, 74, 82, 88]
      },
      {
        id: 'rel-3',
        term: 'cursor mcp setup guide',
        volume: '41K / mo',
        volumeNum: 41000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 88,
        trend: [38, 45, 52, 58, 66, 77, 84]
      },
      {
        id: 'rel-4',
        term: 'typescript mcp server example',
        volume: '33K / mo',
        volumeNum: 33000,
        competition: 'Medium',
        competitionStatus: 'fix',
        score: 79,
        trend: [42, 46, 48, 53, 59, 64, 68]
      },
      {
        id: 'rel-5',
        term: 'ai agent tool calling vs mcp',
        volume: '27K / mo',
        volumeNum: 27000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 86,
        trend: [30, 38, 44, 52, 61, 70, 79]
      }
    ],
    questions: [
      {
        id: 'q-1',
        term: 'how to build an mcp server from scratch',
        volume: '39K / mo',
        volumeNum: 39000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 91,
        trend: [40, 48, 55, 62, 70, 79, 88]
      },
      {
        id: 'q-2',
        term: 'what is mcp server in ai agents',
        volume: '54K / mo',
        volumeNum: 54000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 88,
        trend: [46, 51, 58, 61, 69, 75, 83]
      },
      {
        id: 'q-3',
        term: 'how to deploy mcp server remotely',
        volume: '18K / mo',
        volumeNum: 18000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 85,
        trend: [25, 31, 39, 47, 56, 65, 74]
      },
      {
        id: 'q-4',
        term: 'is mcp better than rest api for llms',
        volume: '14K / mo',
        volumeNum: 14000,
        competition: 'Medium',
        competitionStatus: 'fix',
        score: 76,
        trend: [32, 35, 39, 44, 49, 53, 58]
      }
    ]
  },
  'local ai coding agents': {
    term: 'local ai coding agents',
    overallScore: 88,
    verdict: { status: 'good', text: 'High Opportunity' },
    volume: '112K / mo',
    volumeNum: 112000,
    volumeDelta: '+34% (7d)',
    trend7d: [52, 56, 61, 68, 76, 84, 92],
    competition: 'Low',
    competitionScore: 29,
    competitionStatus: 'good',
    avgVph: '675 VPH avg',
    heroReason: 'High developer watch time and low competition.',
    titleSuggestions: [
      {
        title: 'Local AI Coding Agents That Actually Beat Cloud IDEs',
        score: 92,
        hook: 'Bold claim + high developer curiosity'
      },
      {
        title: 'Run Local AI Coding Agents Offline (Full Setup)',
        score: 88,
        hook: 'Clear privacy & zero-cost promise'
      },
      {
        title: 'Best Open Weights for Local AI Coding Agents',
        score: 85,
        hook: 'Benchmark-driven click intent'
      }
    ],
    relatedKeywords: [
      {
        id: 'rel-l1',
        term: 'ollama coding agent setup',
        volume: '76K / mo',
        volumeNum: 76000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 90,
        trend: [48, 53, 59, 66, 72, 80, 87]
      },
      {
        id: 'rel-l2',
        term: 'offline ai code editor',
        volume: '58K / mo',
        volumeNum: 58000,
        competition: 'Medium',
        competitionStatus: 'fix',
        score: 80,
        trend: [45, 48, 52, 56, 60, 65, 70]
      },
      {
        id: 'rel-l3',
        term: 'qwen coder local agent',
        volume: '49K / mo',
        volumeNum: 49000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 87,
        trend: [39, 44, 51, 58, 67, 75, 83]
      },
      {
        id: 'rel-l4',
        term: 'vram requirements local coding llm',
        volume: '29K / mo',
        volumeNum: 29000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 85,
        trend: [33, 39, 45, 50, 57, 64, 72]
      }
    ],
    questions: [
      {
        id: 'ql-1',
        term: 'can local ai agents replace cursor',
        volume: '34K / mo',
        volumeNum: 34000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 89,
        trend: [36, 42, 49, 57, 64, 73, 81]
      },
      {
        id: 'ql-2',
        term: 'how much ram for local coding agent',
        volume: '26K / mo',
        volumeNum: 26000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 86,
        trend: [31, 36, 42, 47, 54, 60, 68]
      }
    ]
  },
  'claude code workflow': {
    term: 'claude code workflow',
    overallScore: 84,
    verdict: { status: 'good', text: 'Strong Trend' },
    volume: '89K / mo',
    volumeNum: 89000,
    volumeDelta: '+29% (7d)',
    trend7d: [49, 54, 59, 63, 71, 79, 86],
    competition: 'Medium',
    competitionScore: 42,
    competitionStatus: 'fix',
    avgVph: '660 VPH avg',
    heroReason: 'Fast-growing agent topic with strong click intent.',
    titleSuggestions: [
      {
        title: 'My Exact Claude Code Workflow for Shipping Apps Fast',
        score: 89,
        hook: 'First-person authority + clear result'
      },
      {
        title: 'Claude Code Workflow: 5 Rules That Cut Bugs in Half',
        score: 86,
        hook: 'Numbered rules + measurable payoff'
      },
      {
        title: 'Stop Prompting Blindly — Use This Claude Code Workflow',
        score: 83,
        hook: 'Pattern interrupt for active users'
      }
    ],
    relatedKeywords: [
      {
        id: 'rel-c1',
        term: 'claude code subagents guide',
        volume: '43K / mo',
        volumeNum: 43000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 89,
        trend: [37, 44, 51, 58, 66, 74, 83]
      },
      {
        id: 'rel-c2',
        term: 'claude md best practices',
        volume: '38K / mo',
        volumeNum: 38000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 86,
        trend: [35, 41, 46, 53, 60, 68, 76]
      },
      {
        id: 'rel-c3',
        term: 'claude code vs cursor',
        volume: '95K / mo',
        volumeNum: 95000,
        competition: 'High',
        competitionStatus: 'problem',
        score: 68,
        trend: [61, 64, 66, 69, 72, 74, 77]
      }
    ],
    questions: [
      {
        id: 'qc-1',
        term: 'how to structure claude code projects',
        volume: '24K / mo',
        volumeNum: 24000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 87,
        trend: [30, 36, 43, 49, 57, 65, 73]
      },
      {
        id: 'qc-2',
        term: 'how to save tokens in claude code',
        volume: '31K / mo',
        volumeNum: 31000,
        competition: 'Low',
        competitionStatus: 'good',
        score: 90,
        trend: [34, 41, 48, 56, 65, 74, 82]
      }
    ]
  }
};

function buildDynamicKeywordData(rawQuery) {
  const clean = String(rawQuery || '').trim() || 'mcp server tutorial';
  const norm = clean.toLowerCase();
  if (KEYWORD_PRESETS[norm]) return KEYWORD_PRESETS[norm];

  let hash = 0;
  for (let i = 0; i < norm.length; i += 1) {
    hash = (hash * 31 + norm.charCodeAt(i)) % 1000;
  }
  const score = 68 + (hash % 27);
  const compScore = 22 + (hash % 48);
  const compStatus = compScore < 35 ? 'good' : compScore < 58 ? 'fix' : 'problem';
  const compLabel = compStatus === 'good' ? 'Low' : compStatus === 'fix' ? 'Medium' : 'High';
  const volK = 24 + (hash % 110);
  const deltaPct = 12 + (hash % 32);
  const base = 38 + (hash % 20);

  return {
    term: clean,
    overallScore: score,
    verdict: {
      status: score >= 80 ? 'good' : score >= 65 ? 'fix' : 'problem',
      text: score >= 80 ? 'High Opportunity' : score >= 65 ? 'Balanced Niche' : 'Crowded Term'
    },
    volume: `${volK}K / mo`,
    volumeNum: volK * 1000,
    volumeDelta: `+${deltaPct}% (7d)`,
    trend7d: [base, base + 4, base + 9, base + 13, base + 19, base + 25, base + 31],
    competition: compLabel,
    competitionScore: compScore,
    competitionStatus: compStatus,
    avgVph: `${320 + (hash % 420)} VPH avg`,
    heroReason:
      compStatus === 'good'
        ? 'Rising search velocity with low channel competition.'
        : 'Strong search volume; narrow angle wins clicks.',
    titleSuggestions: [
      {
        title: `${clean}: Complete Guide for Builders (2026)`,
        score: Math.min(96, score + 4),
        hook: 'Exact keyword match + clear scope'
      },
      {
        title: `How I Use ${clean} to Ship 3× Faster`,
        score: Math.min(94, score + 1),
        hook: 'Personal proof + speed payoff'
      },
      {
        title: `7 ${clean} Mistakes Slowing You Down`,
        score: Math.max(66, score - 3),
        hook: 'Avoidance hook for high CTR'
      }
    ],
    relatedKeywords: [
      {
        id: `rel-${hash}-1`,
        term: `${clean} tutorial`,
        volume: `${Math.round(volK * 0.72)}K / mo`,
        volumeNum: Math.round(volK * 720),
        competition: 'Low',
        competitionStatus: 'good',
        score: Math.min(95, score + 3),
        trend: [35, 42, 48, 55, 62, 70, 78]
      },
      {
        id: `rel-${hash}-2`,
        term: `${clean} examples`,
        volume: `${Math.round(volK * 0.48)}K / mo`,
        volumeNum: Math.round(volK * 480),
        competition: 'Low',
        competitionStatus: 'good',
        score: Math.min(92, score + 1),
        trend: [30, 35, 41, 47, 54, 61, 69]
      },
      {
        id: `rel-${hash}-3`,
        term: `best ${clean} setup`,
        volume: `${Math.round(volK * 0.36)}K / mo`,
        volumeNum: Math.round(volK * 360),
        competition: 'Medium',
        competitionStatus: 'fix',
        score: Math.max(64, score - 5),
        trend: [40, 43, 47, 50, 54, 58, 62]
      }
    ],
    questions: [
      {
        id: `q-${hash}-1`,
        term: `how to start with ${clean}`,
        volume: `${Math.round(volK * 0.31)}K / mo`,
        volumeNum: Math.round(volK * 310),
        competition: 'Low',
        competitionStatus: 'good',
        score: Math.min(93, score + 2),
        trend: [28, 34, 40, 48, 55, 63, 71]
      },
      {
        id: `q-${hash}-2`,
        term: `is ${clean} worth learning in 2026`,
        volume: `${Math.round(volK * 0.22)}K / mo`,
        volumeNum: Math.round(volK * 220),
        competition: 'Low',
        competitionStatus: 'good',
        score: Math.max(68, score - 2),
        trend: [24, 29, 34, 41, 47, 54, 60]
      }
    ]
  };
}

export const KeywordVolumeAdapter = {
  async lookup(query) {
    const clean = String(query || '').trim() || 'mcp server tutorial';
    const norm = clean.toLowerCase();
    return cachedRequest(`kw:${norm}`, async () => buildDynamicKeywordData(clean));
  },
  getTermSummary(term) {
    const data = buildDynamicKeywordData(term);
    return {
      id: `saved-${data.term.toLowerCase()}`,
      term: data.term,
      volume: data.volume,
      volumeNum: data.volumeNum,
      competition: data.competition,
      competitionStatus: data.competitionStatus,
      score: data.overallScore,
      trend: data.trend7d
    };
  }
};

const OUTLIER_FEED = [
  {
    id: 'out-1',
    title: 'I Replaced Cloud Copilots With Local AI Agents',
    channel: 'BuildWithSam',
    channelAvg: '18K avg',
    views: '256K',
    viewsNum: 256000,
    multiplier: 14.2,
    vph: '1.4K VPH',
    vphNum: 1400,
    age: '3 days ago',
    niche: 'AI Engineering',
    format: 'Long-form',
    duration: '15:42',
    hookText: '0 -> $0 API',
    gradient: 'linear-gradient(135deg, #1e1b4b, #312e81)',
    topicKeyword: 'local ai coding agents',
    whyWorked: 'Bold zero-cost promise paired with live offline benchmark.',
    blueprint: {
      titleFormula: '[Big Action] With [Zero-Cost Alternative]',
      thumbCue: 'Split terminal vs cloud bill crossed out',
      hook: 'Show local agent editing a real repo in 8 seconds.'
    }
  },
  {
    id: 'out-2',
    title: 'Build Your First MCP Server in 10 Minutes',
    channel: 'DevStack Daily',
    channelAvg: '21K avg',
    views: '254K',
    viewsNum: 254000,
    multiplier: 12.1,
    vph: '1.1K VPH',
    vphNum: 1100,
    age: '5 days ago',
    niche: 'AI Engineering',
    format: 'Long-form',
    duration: '11:28',
    hookText: 'MCP IN 10M',
    gradient: 'linear-gradient(135deg, #0f172a, #1e3a8a)',
    topicKeyword: 'mcp server tutorial',
    whyWorked: 'Exact search keyword plus clear ten-minute outcome.',
    blueprint: {
      titleFormula: 'Build Your First [Tech] in [Short Time]',
      thumbCue: 'Clean diagram of 3 connected tool nodes',
      hook: 'Demo working tool call before writing line one.'
    }
  },
  {
    id: 'out-3',
    title: 'One Config File Fixed My Claude Code Loop',
    channel: 'ShipFast AI',
    channelAvg: '14K avg',
    views: '137K',
    viewsNum: 137000,
    multiplier: 9.8,
    vph: '860 VPH',
    vphNum: 860,
    age: '4 days ago',
    niche: 'Coding Tools',
    format: 'Shorts',
    duration: '0:54',
    hookText: '1 FILE FIX',
    gradient: 'linear-gradient(135deg, #3b0764, #6b21a8)',
    topicKeyword: 'claude code workflow',
    whyWorked: 'High curiosity single-file tweak solves common failure.',
    blueprint: {
      titleFormula: 'One [Small Thing] Fixed My [Painful Loop]',
      thumbCue: 'Zoomed CLAUDE.md snippet with green check',
      hook: 'Open on failing retry loop, flip one setting.'
    }
  },
  {
    id: 'out-4',
    title: 'M4 Max vs Dual RTX 4090 for Local LLMs',
    channel: 'SiliconLab',
    channelAvg: '32K avg',
    views: '246K',
    viewsNum: 246000,
    multiplier: 7.7,
    vph: '790 VPH',
    vphNum: 790,
    age: '6 days ago',
    niche: 'Hardware & Local',
    format: 'Long-form',
    duration: '18:05',
    hookText: 'M4 vs 4090',
    gradient: 'linear-gradient(135deg, #1e293b, #334155)',
    topicKeyword: 'local ai coding agents',
    whyWorked: 'Side-by-side tokens-per-second showdown fuels debate.',
    blueprint: {
      titleFormula: '[Hardware A] vs [Hardware B] for [Task]',
      thumbCue: 'Two chips facing off with tok/s meter',
      hook: 'Put live speed race on screen in first 5 seconds.'
    }
  },
  {
    id: 'out-5',
    title: 'Why 80% of Tech Channels Stall at 10K Subs',
    channel: 'StudioMetrics',
    channelAvg: '19K avg',
    views: '125K',
    viewsNum: 125000,
    multiplier: 6.6,
    vph: '540 VPH',
    vphNum: 540,
    age: '1 week ago',
    niche: 'Creator Growth',
    format: 'Long-form',
    duration: '13:19',
    hookText: 'STALL AT 10K',
    gradient: 'linear-gradient(135deg, #134e4a, #0f766e)',
    topicKeyword: 'youtube packaging ctr',
    whyWorked: 'Diagnoses painful plateau with real CTR retention data.',
    blueprint: {
      titleFormula: 'Why [% Audience] Stall at [Milestone]',
      thumbCue: 'Flat subscriber chart with red arrow turning up',
      hook: 'Show exact video packaging swap that broke the plateau.'
    }
  },
  {
    id: 'out-6',
    title: 'Cursor Rules Trick That Cut My Bugs in Half',
    channel: 'PromptCraft',
    channelAvg: '24K avg',
    views: '122K',
    viewsNum: 122000,
    multiplier: 5.1,
    vph: '490 VPH',
    vphNum: 490,
    age: '8 days ago',
    niche: 'Coding Tools',
    format: 'Long-form',
    duration: '10:44',
    hookText: '-50% BUGS',
    gradient: 'linear-gradient(135deg, #312e81, #4338ca)',
    topicKeyword: 'claude code workflow',
    whyWorked: 'Specific measurable payoff earns saves from builders.',
    blueprint: {
      titleFormula: '[Tool] Trick That Cut [Pain] in Half',
      thumbCue: 'Before/after diff count badge',
      hook: 'Show messy PR vs clean rule-guided diff immediately.'
    }
  },
  {
    id: 'out-7',
    title: '30-Second Local Model Speed Test on Mac Mini',
    channel: 'MiniCluster',
    channelAvg: '11K avg',
    views: '48K',
    viewsNum: 48000,
    multiplier: 4.4,
    vph: '380 VPH',
    vphNum: 380,
    age: '5 days ago',
    niche: 'Hardware & Local',
    format: 'Shorts',
    duration: '0:38',
    hookText: 'MAC MINI 64GB',
    gradient: 'linear-gradient(135deg, #064e3b, #047857)',
    topicKeyword: 'local ai coding agents',
    whyWorked: 'Fast visual benchmark proves compact desktop value.',
    blueprint: {
      titleFormula: '[Short Time] [Test] on [Compact Hardware]',
      thumbCue: 'Mac Mini box + bold tok/s counter',
      hook: 'Start timer immediately as prompt streams.'
    }
  },
  {
    id: 'out-8',
    title: 'I Tested 5 Thumbnail Angles on One AI Video',
    channel: 'ThumbLab',
    channelAvg: '15K avg',
    views: '54K',
    viewsNum: 54000,
    multiplier: 3.6,
    vph: '310 VPH',
    vphNum: 310,
    age: '10 days ago',
    niche: 'Creator Growth',
    format: 'Long-form',
    duration: '12:02',
    hookText: '5 THUMBS TEST',
    gradient: 'linear-gradient(135deg, #4c1d95, #6d28d9)',
    topicKeyword: 'youtube thumbnail ctr',
    whyWorked: 'Real A/B test numbers make CTR lessons concrete.',
    blueprint: {
      titleFormula: 'I Tested [Number] [Asset] on One Video',
      thumbCue: 'Winning thumbnail circled next to CTR jump',
      hook: 'Reveal worst performer first, then the winner.'
    }
  }
];

const TRENDING_FEED = [
  {
    id: 'tr-1',
    title: 'MCP Agents Just Unlocked Real Browser Automation',
    channel: 'AI Systems Weekly',
    views: '412K',
    viewsNum: 412000,
    vphNum: 4200,
    age: '14 hours ago',
    category: 'AI & Tech',
    format: 'Long-form',
    duration: '14:16',
    hookText: 'LIVE BROWSER MCP',
    gradient: 'linear-gradient(135deg, #1e1b4b, #4338ca)',
    topicKeyword: 'mcp server tutorial',
    baselineText: '9.4× baseline',
    whyWorked: 'Fresh release demo hooks developers seeking live workflows.',
    countryWeights: { US: 1.0, UK: 0.88, CA: 0.92, AU: 0.84, IN: 0.78 },
    blueprint: {
      titleFormula: '[New Feature] Just Unlocked [Big Capability]',
      thumbCue: 'Live cursor controlling browser window + MCP badge',
      hook: 'Run an end-to-end live booking task in 10 seconds.'
    }
  },
  {
    id: 'tr-2',
    title: 'Zero-Boilerplate Fullstack App With Claude Code',
    channel: 'CodeFoundry',
    views: '298K',
    viewsNum: 298000,
    vphNum: 3500,
    age: '19 hours ago',
    category: 'Coding & Dev',
    format: 'Long-form',
    duration: '16:50',
    hookText: 'SHIP IN 15 MIN',
    gradient: 'linear-gradient(135deg, #0f172a, #1d4ed8)',
    topicKeyword: 'claude code workflow',
    baselineText: '7.8× baseline',
    whyWorked: 'End-to-end build with zero skipped steps drives completion.',
    countryWeights: { US: 0.9, UK: 1.18, CA: 0.96, AU: 0.95, IN: 0.88 },
    blueprint: {
      titleFormula: 'Zero-Boilerplate [Project] With [Agent Tool]',
      thumbCue: 'Blank editor to live deployed URL arrow',
      hook: 'Show live deployed app first, then replay the prompt.'
    }
  },
  {
    id: 'tr-3',
    title: 'How Small Channels Win Suggested Traffic in 2026',
    channel: 'CreatorSignal',
    views: '245K',
    viewsNum: 245000,
    vphNum: 3100,
    age: '1 day ago',
    category: 'Creator Economy',
    format: 'Long-form',
    duration: '13:34',
    hookText: 'SUGGESTED WINS',
    gradient: 'linear-gradient(135deg, #064e3b, #059669)',
    topicKeyword: 'youtube suggested traffic',
    baselineText: '8.1× baseline',
    whyWorked: 'Actionable session-time framework tailored to small creators.',
    countryWeights: { US: 0.85, UK: 0.95, CA: 1.24, AU: 1.05, IN: 0.82 },
    blueprint: {
      titleFormula: 'How [Small Cohort] Win [Traffic Source] in 2026',
      thumbCue: 'Traffic source bar chart surging upward',
      hook: 'Contrast search vs browse retention curves in 6 seconds.'
    }
  },
  {
    id: 'tr-4',
    title: 'Open-Weight Reasoning Models Beat APIs on Cost',
    channel: 'InferenceLab',
    views: '334K',
    viewsNum: 334000,
    vphNum: 2850,
    age: '1 day ago',
    category: 'AI & Tech',
    format: 'Long-form',
    duration: '17:08',
    hookText: '10X CHEAPER AI',
    gradient: 'linear-gradient(135deg, #3b0764, #7e22ce)',
    topicKeyword: 'local ai coding agents',
    baselineText: '6.9× baseline',
    whyWorked: 'Cost-per-million-tokens chart sparks immediate developer sharing.',
    countryWeights: { US: 0.88, UK: 0.9, CA: 0.87, AU: 1.32, IN: 0.94 },
    blueprint: {
      titleFormula: '[Open Tech] Beats [Paid Incumbent] on [Metric]',
      thumbCue: 'API invoice vs local GPU cost tag',
      hook: 'Reveal monthly invoice drop before explaining model weights.'
    }
  },
  {
    id: 'tr-5',
    title: 'Python FastAPI + AI Agents Production Starter',
    channel: 'BackendPulse',
    views: '189K',
    viewsNum: 189000,
    vphNum: 2600,
    age: '22 hours ago',
    category: 'Coding & Dev',
    format: 'Long-form',
    duration: '19:12',
    hookText: 'FASTAPI + AGENT',
    gradient: 'linear-gradient(135deg, #134e4a, #0d9488)',
    topicKeyword: 'mcp server python tutorial',
    baselineText: '6.4× baseline',
    whyWorked: 'Clean production repo template attracts high-intent programmers.',
    countryWeights: { US: 0.78, UK: 0.84, CA: 0.86, AU: 0.9, IN: 1.52 },
    blueprint: {
      titleFormula: '[Stack] + [AI Pattern] Production Starter',
      thumbCue: 'Folder tree + green 200 OK latency badge',
      hook: 'Benchmark cold start and streaming response first.'
    }
  },
  {
    id: 'tr-6',
    title: 'Stop Making 20-Minute Intros: The 15-Second Hook Rule',
    channel: 'RetentionCraft',
    views: '164K',
    viewsNum: 164000,
    vphNum: 2150,
    age: '2 days ago',
    category: 'Creator Economy',
    format: 'Long-form',
    duration: '11:45',
    hookText: '15-SEC HOOK',
    gradient: 'linear-gradient(135deg, #1e293b, #475569)',
    topicKeyword: 'youtube hook retention',
    baselineText: '5.5× baseline',
    whyWorked: 'Overlays real drop-off graphs to prove intro trimming works.',
    countryWeights: { US: 0.92, UK: 0.98, CA: 0.91, AU: 0.97, IN: 0.76 },
    blueprint: {
      titleFormula: 'Stop [Common Mistake]: The [Tight Rule]',
      thumbCue: 'Retention cliff highlighted in bright green',
      hook: 'Audit a real 30-second intro live and cut half.'
    }
  },
  {
    id: 'tr-7',
    title: 'Tiny 9B Model Running Coding Tools Locally',
    channel: 'EdgeCompute',
    views: '142K',
    viewsNum: 142000,
    vphNum: 1940,
    age: '18 hours ago',
    category: 'AI & Tech',
    format: 'Shorts',
    duration: '0:49',
    hookText: '9B TOOL CALLING',
    gradient: 'linear-gradient(135deg, #0f172a, #334155)',
    topicKeyword: 'local ai coding agents',
    baselineText: '5.9× baseline',
    whyWorked: 'Surprising small-model capability fits crisp vertical demo.',
    countryWeights: { US: 0.86, UK: 0.88, CA: 0.9, AU: 0.94, IN: 1.15 },
    blueprint: {
      titleFormula: 'Tiny [Model Size] Running [Hard Task] Locally',
      thumbCue: 'Laptop RAM meter + passing test suite',
      hook: 'Show model completing multi-file refactor in real time.'
    }
  },
  {
    id: 'tr-8',
    title: 'TypeScript Type Gymnastics Made Simple for AI SDKs',
    channel: 'TypeSafeDev',
    views: '118K',
    viewsNum: 118000,
    vphNum: 1680,
    age: '2 days ago',
    category: 'Coding & Dev',
    format: 'Long-form',
    duration: '14:30',
    hookText: 'CLEAN TYPES',
    gradient: 'linear-gradient(135deg, #312e81, #1e40af)',
    topicKeyword: 'typescript mcp server example',
    baselineText: '4.8× baseline',
    whyWorked: 'Simplifies intimidating generics into three reusable patterns.',
    countryWeights: { US: 0.84, UK: 0.93, CA: 0.89, AU: 0.91, IN: 1.05 },
    blueprint: {
      titleFormula: '[Hard Topic] Made Simple for [Use Case]',
      thumbCue: 'Red squiggle line turning into clean autocomplete',
      hook: 'Fix broken schema inference live in 20 seconds.'
    }
  },
  {
    id: 'tr-9',
    title: 'My Weekly AI Video Pipeline (Idea to Publish in 4 Hours)',
    channel: 'SoloStudio',
    views: '132K',
    viewsNum: 132000,
    vphNum: 1520,
    age: '2 days ago',
    category: 'Creator Economy',
    format: 'Long-form',
    duration: '12:55',
    hookText: '4-HOUR VIDEO',
    gradient: 'linear-gradient(135deg, #4c1d95, #5b21b6)',
    topicKeyword: 'youtube creator workflow',
    baselineText: '4.6× baseline',
    whyWorked: 'Shows realistic solo production checklist without hype.',
    countryWeights: { US: 0.9, UK: 0.92, CA: 0.94, AU: 0.98, IN: 0.85 },
    blueprint: {
      titleFormula: 'My Weekly [Workflow] ([Start] to [End] in [Time])',
      thumbCue: '4-step timeline card with timestamps',
      hook: 'Walk through the exact 4-hour timeblock split.'
    }
  }
];

function formatVph(vphNum) {
  if (vphNum >= 1000) {
    return `${(vphNum / 1000).toFixed(1).replace(/\.0$/, '')}K VPH`;
  }
  return `${Math.round(vphNum)} VPH`;
}

export const OutlierAndTrendingAdapter = {
  async getOutliers({ niche = 'All', format = 'All', minMultiplier = 0 } = {}) {
    return cachedRequest(`outliers:${niche}:${format}:${minMultiplier}`, async () => {
      const items = OUTLIER_FEED.filter((item) => {
        if (niche !== 'All' && item.niche !== niche) return false;
        if (format !== 'All' && item.format !== format) return false;
        if (item.multiplier < Number(minMultiplier || 0)) return false;
        return true;
      });
      return {
        items,
        niches: ['All', 'AI Engineering', 'Coding Tools', 'Creator Growth', 'Hardware & Local'],
        formats: ['All', 'Long-form', 'Shorts']
      };
    });
  },

  async getTrending({ category = 'All', country = 'US' } = {}) {
    return cachedRequest(`trending:${category}:${country}`, async () => {
      const filtered = TRENDING_FEED.filter(
        (item) => category === 'All' || item.category === category
      );
      const weighted = filtered
        .map((item) => {
          const weight = item.countryWeights?.[country] ?? 1.0;
          const vphNum = Math.round(item.vphNum * weight);
          return {
            ...item,
            vphNum,
            vph: formatVph(vphNum)
          };
        })
        .sort((a, b) => b.vphNum - a.vphNum)
        .map((item, idx) => ({
          ...item,
          rank: idx + 1
        }));

      return {
        items: weighted,
        country,
        categories: ['All', 'AI & Tech', 'Coding & Dev', 'Creator Economy'],
        countries: [
          { code: 'US', label: 'United States' },
          { code: 'UK', label: 'United Kingdom' },
          { code: 'CA', label: 'Canada' },
          { code: 'AU', label: 'Australia' },
          { code: 'IN', label: 'India' }
        ]
      };
    });
  }
};

const MY_CHANNEL_VIDEOS = [
  {
    id: 'vid-mcp-guide',
    title: 'MCP Server Guide',
    targetKeyword: 'mcp server tutorial',
    status: 'Published · 3.4% CTR',
    views: '18.4K',
    duration: '12:18',
    hookText: 'MCP GUIDE',
    gradient: 'linear-gradient(135deg, #1e1b4b, #312e81)',
    description:
      'In this video we connect AI tools to a local service using MCP and run through basic requests step by step so your workflow stays clean and predictable.',
    tags: ['mcp', 'ai', 'coding'],
    packaging: {
      customThumbnail: true,
      endScreen: false,
      pinnedComment: '',
      captionsReady: true,
      cardsAdded: false
    }
  },
  {
    id: 'vid-local-agents',
    title: 'Local AI Coding Agents: I Replaced Cloud Copilots in 15 Min',
    targetKeyword: 'local ai coding agents',
    status: 'Published · 7.2% CTR',
    views: '218K',
    duration: '15:30',
    hookText: '100% LOCAL AI',
    gradient: 'linear-gradient(135deg, #1e293b, #334155)',
    description:
      'Learn how local ai coding agents run offline on your machine without cloud API costs. We benchmark speed, tool calling, and real repo edits using local ai coding agents.\n\n' +
      '00:00 Hook & Live Benchmark\n' +
      '02:15 Local Model Stack Setup\n' +
      '06:40 Real Repo Refactor Test\n' +
      '11:20 Speed vs Cloud Copilots\n' +
      '14:10 Next Steps & Prompts\n\n' +
      'Starter repo & configs: https://creatorlab.dev/local-ai-agents\n\n' +
      '#localai #codingagents #aitools',
    tags: [
      'local ai coding agents',
      'ollama coding agent setup',
      'offline ai code editor',
      'qwen coder local agent',
      'local llm coding',
      'ai coding workflow',
      'creatorlab',
      'open weights coding'
    ],
    packaging: {
      customThumbnail: true,
      endScreen: true,
      pinnedComment: 'Grab the offline benchmark config and prompt rules in the repo link above.',
      captionsReady: true,
      cardsAdded: false
    }
  },
  {
    id: 'vid-claude-subagents',
    title: 'Claude Code Workflow Rules for Faster Shipping',
    targetKeyword: 'claude code workflow',
    status: 'Unlisted Draft',
    views: 'Draft',
    duration: '14:05',
    hookText: '5 AGENT RULES',
    gradient: 'linear-gradient(135deg, #3b0764, #6b21a8)',
    description:
      'Discover how a structured claude code workflow reduces token waste and keeps edits focused across large codebases. Today we walk through task scoping, subagent handoffs, verification checks, and our practical claude code workflow template for daily shipping.\n\n' +
      'Download the checklist and sample repository rules here: https://creatorlab.dev/claude-code-workflow\n\n' +
      'Follow along to test these patterns on your next feature branch and keep automated checks green every single commit without noisy context resets.\n\n' +
      '#claudecode #aiengineering #devtools',
    tags: ['claude code', 'ai coding', 'subagents', 'developer tools'],
    packaging: {
      customThumbnail: true,
      endScreen: true,
      pinnedComment: '',
      captionsReady: true,
      cardsAdded: false
    }
  }
];

const SEO_POWER_WORDS = [
  'build',
  'fix',
  'stop',
  'replace',
  'replaced',
  'zero',
  'fast',
  'faster',
  'best',
  'mistakes',
  'actually',
  'complete',
  'first',
  'beat',
  'cut',
  'ship',
  'unlock',
  'real'
];

const SEO_ACRONYMS = new Set([
  'MCP',
  'AI',
  'API',
  'LLM',
  'SEO',
  'SQL',
  'CLI',
  'IDE',
  'RTX',
  'CTR',
  'VPH',
  'JSON',
  'HTML',
  'CSS'
]);

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toTitleCase(str) {
  const minor = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
  return String(str || '')
    .trim()
    .split(/\s+/)
    .map((word, idx) => {
      const bare = word.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (SEO_ACRONYMS.has(bare)) return word.toUpperCase();
      const lower = word.toLowerCase();
      if (idx > 0 && minor.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function countWords(text) {
  const tokens = String(text || '').trim().match(/\S+/g);
  return tokens ? tokens.length : 0;
}

function countKeywordMatches(text, keyword) {
  const kw = String(keyword || '').trim();
  if (!kw) return 0;
  const rx = new RegExp(`\\b${escapeRegExp(kw)}\\b`, 'gi');
  return (String(text || '').match(rx) || []).length;
}

function measureTagsChars(tags) {
  return (tags || []).reduce((sum, t) => sum + String(t || '').trim().length, 0);
}

function buildSmartTitle(rawTitle, keyword, { ensureKw, ensureLen, ensureNum, ensurePower, ensureCase }) {
  let title = String(rawTitle || '').trim();
  const kw = String(keyword || '').trim();
  const kwTitle = toTitleCase(kw || 'YouTube Video');

  if (ensureCase) {
    title = title
      .split(/\s+/)
      .map((w) => {
        const clean = w.replace(/[^a-zA-Z]/g, '');
        if (clean.length >= 4 && clean === clean.toUpperCase() && !SEO_ACRONYMS.has(clean)) {
          return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
        }
        return w;
      })
      .join(' ');
  }

  if (ensureKw && kw) {
    const idx = title.toLowerCase().indexOf(kw.toLowerCase());
    if (idx === -1 || idx > 40) {
      const kwWords = new Set(kw.toLowerCase().split(/\s+/));
      const filler = new Set(['guide', 'tutorial']);
      const remaining = title
        .split(/\s+/)
        .filter((w) => {
          const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
          return clean && !kwWords.has(clean) && !filler.has(clean);
        })
        .join(' ')
        .replace(/^[:\-—\s]+/, '')
        .trim();
      title = remaining ? `${kwTitle}: ${remaining}` : `${kwTitle}: Step-by-Step Setup`;
    }
  }

  if (ensurePower) {
    const lower = title.toLowerCase();
    const hasPower = SEO_POWER_WORDS.some((pw) => new RegExp(`\\b${pw}\\b`, 'i').test(lower));
    if (!hasPower) {
      if (title.includes(':')) {
        const [left, ...rest] = title.split(':');
        const right = rest.join(':').trim();
        if (/^(step-by-step|guide|setup)/i.test(right) || !right) {
          const timeSuffix = /\d+\s*min/i.test(right) ? ' in 10 Min' : '';
          title = `${left.trim()}: Build a Working Setup${timeSuffix}`;
        } else {
          title = `${left.trim()}: Build ${right}`;
        }
      } else {
        const cleaned = title.replace(/\bguide\b/i, '').trim() || kwTitle;
        title = `Build Your First ${cleaned}`;
      }
    }
  }

  if (ensureNum && !/\d+|step-by-step/i.test(title)) {
    if (/\brules\b/i.test(title) && title.length + 2 <= 68) {
      title = `5 ${title}`;
    } else {
      const candidate = `${title} in 10 Min`;
      title = candidate.length <= 68 ? candidate : `${title} (2026)`;
    }
  }

  if (ensureLen) {
    if (title.length < 40) {
      const suffix = /\d+/.test(title)
        ? ' (Step-by-Step)'
        : title.includes(':')
          ? ' in 10 Minutes'
          : ': Step-by-Step Setup in 10 Min';
      if (title.length + suffix.length <= 68) {
        title = `${title}${suffix}`;
      } else {
        title = `${title} — Complete Walkthrough`.slice(0, 66).trim();
      }
    }
    if (title.length > 68) {
      title = title.slice(0, 66).replace(/\s+\S*$/, '').trim();
    }
  }

  return title.slice(0, 100).trim();
}

export const VideoSeoEngine = {
  createBlankDraft(keyword = 'mcp server tutorial', title = '') {
    const kw = String(keyword || 'mcp server tutorial').trim();
    return {
      id: '__draft__',
      title: String(title || '').trim(),
      targetKeyword: kw,
      status: 'Draft Mode',
      views: 'Draft',
      duration: '12:00',
      hookText: 'NEW DRAFT',
      gradient: 'linear-gradient(135deg, #1e1b4b, #312e81)',
      description: '',
      tags: [],
      packaging: {
        customThumbnail: false,
        endScreen: false,
        pinnedComment: '',
        captionsReady: false,
        cardsAdded: false
      }
    };
  },

  buildAutoChapters(targetKeyword = 'this workflow') {
    const label = toTitleCase(String(targetKeyword || 'Core').split(/\s+/).slice(0, 2).join(' '));
    return [
      `00:00 Hook & ${label} Overview`,
      '01:30 Core Setup & Architecture',
      '04:20 Live Step-by-Step Build',
      '08:45 Benchmarks & Common Pitfalls',
      '11:15 Next Steps & Resources'
    ].join('\n');
  },

  getSuggestedTags(targetKeyword, existingTags = []) {
    const kw = String(targetKeyword || '').trim().toLowerCase() || 'mcp server tutorial';
    const existingSet = new Set((existingTags || []).map((t) => String(t).trim().toLowerCase()));
    const preset = KEYWORD_PRESETS[kw] || buildDynamicKeywordData(kw);

    const candidates = [
      { tag: kw, score: preset.overallScore || 90 },
      ...(preset.relatedKeywords || []).map((r) => ({ tag: r.term.toLowerCase(), score: r.score })),
      ...(preset.questions || []).map((q) => ({ tag: q.term.toLowerCase(), score: q.score })),
      { tag: `${kw} 2026`, score: 85 },
      { tag: `${kw} step by step`, score: 83 },
      { tag: `${kw} for developers`, score: 81 },
      { tag: 'ai engineering', score: 80 },
      { tag: 'creatorlab', score: 78 }
    ];

    const seen = new Set();
    const out = [];
    for (const item of candidates) {
      const clean = item.tag.trim();
      if (!clean || seen.has(clean) || existingSet.has(clean)) continue;
      seen.add(clean);
      out.push({ tag: clean, score: item.score });
      if (out.length >= 10) break;
    }
    return out;
  },

  evaluate(draft) {
    const title = String(draft?.title || '').trim();
    const desc = String(draft?.description || '').trim();
    const kw = String(draft?.targetKeyword || '').trim();
    const tags = Array.isArray(draft?.tags) ? draft.tags.filter((t) => String(t).trim()) : [];
    const pkg = draft?.packaging || {};

    const titleLen = title.length;
    const kwIdxTitle = kw ? title.toLowerCase().indexOf(kw.toLowerCase()) : -1;
    const hasNumber = /\d+|step-by-step/i.test(title);
    const hasPower = SEO_POWER_WORDS.some((pw) => new RegExp(`\\b${pw}\\b`, 'i').test(title));
    const capsWords = title
      .split(/\s+/)
      .map((w) => w.replace(/[^a-zA-Z]/g, ''))
      .filter((w) => w.length >= 4 && w === w.toUpperCase() && !SEO_ACRONYMS.has(w));

    const totalWords = countWords(desc);
    const kwWords = countWords(kw);
    const exactMatches = countKeywordMatches(desc, kw);
    const densityPct = totalWords && kwWords ? Number(((exactMatches * kwWords) / totalWords * 100).toFixed(1)) : 0;
    const introHasKw = Boolean(kw && desc.slice(0, 160).toLowerCase().includes(kw.toLowerCase()));
    const chapterLines = desc.match(/^\s*\d{1,2}:\d{2}\s+\S+/gm) || [];
    const hasZeroStart = /^\s*0{1,2}:00\s+\S+/m.test(desc);
    const linkMatches = desc.match(/https?:\/\/\S+/gi) || [];
    const hashMatches = desc.match(/(?:^|\s)#[\p{L}\p{N}_]+/gu) || [];

    const tagChars = measureTagsChars(tags);
    const firstTagMatches = Boolean(kw && tags[0] && tags[0].trim().toLowerCase() === kw.toLowerCase());

    const checks = [
      // Group 1: Title (35 pts)
      {
        id: 'title-length',
        group: 'title',
        label: 'Optimal title length (40–68 chars)',
        metric: `${titleLen} chars`,
        points: 8,
        passed: titleLen >= 40 && titleLen <= 68,
        fixAction: 'Fix title length',
        reason: 'Titles between 40 and 68 characters avoid mobile truncation.'
      },
      {
        id: 'title-keyword',
        group: 'title',
        label: 'Target keyword front-loaded (<40 chars)',
        metric: kwIdxTitle >= 0 && kwIdxTitle <= 40 ? 'Front-loaded' : 'Missing early',
        points: 9,
        passed: Boolean(kw && kwIdxTitle >= 0 && kwIdxTitle <= 40),
        fixAction: 'Front-load keyword',
        reason: 'Putting your exact keyword early boosts search click-through.'
      },
      {
        id: 'title-number',
        group: 'title',
        label: 'Specific number or timeframe hook',
        metric: hasNumber ? 'Specific' : 'No number',
        points: 6,
        passed: hasNumber,
        fixAction: 'Add number hook',
        reason: 'Concrete numbers or timeframes increase browse CTR.'
      },
      {
        id: 'title-power',
        group: 'title',
        label: 'Action or curiosity power word',
        metric: hasPower ? 'Hook verb' : 'Add hook',
        points: 6,
        passed: hasPower,
        fixAction: 'Add power verb',
        reason: 'Strong action verbs turn passive topics into clickable promises.'
      },
      {
        id: 'title-case',
        group: 'title',
        label: 'Clean casing without spammy ALL-CAPS',
        metric: capsWords.length < 2 ? 'Clean case' : 'Too many caps',
        points: 6,
        passed: capsWords.length < 2,
        fixAction: 'Normalize case',
        reason: 'Clean casing improves trust in desktop and mobile feeds.'
      },
      // Group 2: Description (35 pts)
      {
        id: 'desc-intro-kw',
        group: 'description',
        label: 'Target keyword in first 160 chars',
        metric: introHasKw ? 'In intro' : 'Not in intro',
        points: 8,
        passed: introHasKw,
        fixAction: 'Add intro keyword',
        reason: 'The first two lines carry the highest search snippet weight.'
      },
      {
        id: 'desc-density',
        group: 'description',
        label: 'Balanced keyword density (1.0%–4.5%)',
        metric: `${densityPct}% (${exactMatches}×)`,
        points: 7,
        passed: exactMatches >= 2 && densityPct >= 1.0 && densityPct <= 4.5,
        fixAction: 'Balance density',
        reason: 'Two to three natural mentions signal relevance without stuffing.'
      },
      {
        id: 'desc-chapters',
        group: 'description',
        label: 'Timestamp chapters starting at 00:00',
        metric: `${chapterLines.length} chapters`,
        points: 8,
        passed: hasZeroStart && chapterLines.length >= 3,
        fixAction: 'Add chapters',
        reason: 'Chapters create Google Search key moments and lift retention.'
      },
      {
        id: 'desc-length',
        group: 'description',
        label: 'Rich summary depth (80+ words)',
        metric: `${totalWords} words`,
        points: 6,
        passed: totalWords >= 80,
        fixAction: 'Expand summary',
        reason: 'Rich descriptions give YouTube context for suggested traffic.'
      },
      {
        id: 'desc-cta-hashtags',
        group: 'description',
        label: 'Resource link + 2–5 topic hashtags',
        metric: `${linkMatches.length} link · ${hashMatches.length} tags`,
        points: 6,
        passed: linkMatches.length >= 1 && hashMatches.length >= 2 && hashMatches.length <= 5,
        fixAction: 'Add CTA & hashtags',
        reason: 'Resource links convert viewers and 3 hashtags aid topic discovery.'
      },
      // Group 3: Tags / Packaging (30 pts)
      {
        id: 'tags-count',
        group: 'packaging',
        label: '7+ tags within 100–500 char budget',
        metric: `${tags.length} tags · ${tagChars}/500`,
        points: 7,
        passed: tags.length >= 7 && tagChars >= 100 && tagChars <= 500,
        fixAction: 'Fill optimal tags',
        reason: 'Seven to twelve relevant tags cover common search variations.'
      },
      {
        id: 'tags-first',
        group: 'packaging',
        label: 'Primary keyword set as tag #1',
        metric: firstTagMatches ? 'Exact #1' : 'Reorder tag',
        points: 6,
        passed: firstTagMatches,
        fixAction: 'Set #1 tag',
        reason: 'Leading your tag list reinforces the primary search term.'
      },
      {
        id: 'pkg-thumbnail',
        group: 'packaging',
        label: 'High-contrast custom thumbnail attached',
        metric: pkg.customThumbnail ? 'Ready' : 'Not set',
        points: 6,
        passed: Boolean(pkg.customThumbnail),
        fixAction: 'Attach thumbnail',
        reason: 'Custom thumbnails drive browse CTR more than any metadata tweak.'
      },
      {
        id: 'pkg-endscreen',
        group: 'packaging',
        label: 'End screen + pinned comment CTA ready',
        metric: pkg.endScreen && String(pkg.pinnedComment || '').trim().length >= 10 ? 'Ready' : 'Missing',
        points: 6,
        passed: Boolean(pkg.endScreen && String(pkg.pinnedComment || '').trim().length >= 10),
        fixAction: 'Add end screen & pin',
        reason: 'End screens and pinned prompts chain viewers into another session.'
      },
      {
        id: 'pkg-captions',
        group: 'packaging',
        label: 'Verified captions + info cards added',
        metric: pkg.captionsReady && pkg.cardsAdded ? 'Ready' : 'Incomplete',
        points: 5,
        passed: Boolean(pkg.captionsReady && pkg.cardsAdded),
        fixAction: 'Enable captions & cards',
        reason: 'Clean captions improve indexable speech and accessibility.'
      }
    ];

    const score = checks.reduce((sum, c) => sum + (c.passed ? c.points : 0), 0);
    const passedCount = checks.filter((c) => c.passed).length;
    const failing = checks.filter((c) => !c.passed);

    const groups = ['title', 'description', 'packaging'].map((key) => {
      const items = checks.filter((c) => c.group === key);
      return {
        id: key,
        label: key === 'title' ? 'Title' : key === 'description' ? 'Description' : 'Tags / Packaging',
        passed: items.filter((i) => i.passed).length,
        total: items.length,
        items
      };
    });

    const verdict =
      score >= 85
        ? { status: 'good', text: 'Search & Click Ready' }
        : score >= 65
          ? { status: 'fix', text: 'Needs Polish' }
          : { status: 'problem', text: 'Weak Packaging' };

    return {
      score,
      verdict,
      passedCount,
      totalChecks: checks.length,
      checks,
      failing,
      topFix: failing[0] || null,
      groups,
      stats: {
        titleLen,
        totalWords,
        exactMatches,
        densityPct,
        chapterCount: chapterLines.length,
        linkCount: linkMatches.length,
        hashCount: hashMatches.length,
        tagCount: tags.length,
        tagChars
      }
    };
  },

  applyFix(draft, checkId) {
    const next = structuredClone(draft);
    next.packaging = { ...(next.packaging || {}) };
    next.tags = Array.isArray(next.tags) ? [...next.tags] : [];
    const kw = String(next.targetKeyword || 'mcp server tutorial').trim() || 'mcp server tutorial';
    const kwTitle = toTitleCase(kw);

    if (checkId.startsWith('title-')) {
      const currentEval = VideoSeoEngine.evaluate(next);
      const passedIds = new Set(currentEval.checks.filter((c) => c.passed).map((c) => c.id));
      next.title = buildSmartTitle(next.title || kwTitle, kw, {
        ensureKw: checkId === 'title-keyword' || passedIds.has('title-keyword'),
        ensureLen: checkId === 'title-length' || passedIds.has('title-length'),
        ensureNum: checkId === 'title-number' || passedIds.has('title-number'),
        ensurePower: checkId === 'title-power' || passedIds.has('title-power'),
        ensureCase: checkId === 'title-case' || passedIds.has('title-case')
      });
      return next;
    }

    if (checkId === 'desc-intro-kw') {
      const intro = `Learn ${kw} step by step with practical examples and real benchmarks.`;
      if (!next.description.toLowerCase().slice(0, 160).includes(kw.toLowerCase())) {
        next.description = next.description ? `${intro}\n\n${next.description}` : intro;
      }
      return next;
    }

    if (checkId === 'desc-chapters') {
      if (!/^\s*0{1,2}:00\s+\S+/m.test(next.description)) {
        const chapters = VideoSeoEngine.buildAutoChapters(kw);
        next.description = next.description ? `${next.description.trim()}\n\n${chapters}` : chapters;
      }
      return next;
    }

    if (checkId === 'desc-cta-hashtags') {
      const hasLink = /https?:\/\/\S+/i.test(next.description);
      const hashMatches = next.description.match(/(?:^|\s)#[\p{L}\p{N}_]+/gu) || [];
      const slug = kw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'guide';
      const parts = [];
      if (!hasLink) parts.push(`Starter repo & checklist: https://creatorlab.dev/${slug}`);
      if (hashMatches.length < 2) {
        const mainTag = `#${kw.toLowerCase().replace(/[^a-z0-9]/g, '') || 'youtube'}`;
        parts.push(`${mainTag} #aiengineering #devtools`);
      } else if (hashMatches.length > 5) {
        let kept = 0;
        next.description = next.description.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, (m) => {
          kept += 1;
          return kept <= 3 ? m : '';
        });
      }
      if (parts.length > 0) {
        next.description = next.description ? `${next.description.trim()}\n\n${parts.join('\n')}` : parts.join('\n');
      }
      return next;
    }

    if (checkId === 'desc-length' || checkId === 'desc-density') {
      let desc = next.description.trim();
      const kwMatches = countKeywordMatches(desc, kw);
      if (kwMatches < 2) {
        desc = `${desc ? `${desc}\n\n` : ''}In this ${kw} walkthrough, we cover clean setup, production habits, and avoiding silent edge-case bugs.`;
      }
      if (countWords(desc) < 80) {
        desc = `${desc}\n\nWhether you are shipping your first prototype or refining an existing developer stack, follow each section in order, bookmark the repository link, and test the final configuration locally before deploying to production.`;
      }
      // Trim excess keyword repetitions if density > 4.5%
      let guard = 0;
      while (guard < 4) {
        const wCount = countWords(desc);
        const matches = countKeywordMatches(desc, kw);
        const dPct = wCount ? ((matches * countWords(kw)) / wCount) * 100 : 0;
        if (dPct <= 4.5) break;
        desc = `${desc}\n\nExplore the companion template, verify every output step against real test fixtures, and share your setup questions in the comments below.`;
        guard += 1;
      }
      next.description = desc.trim();
      return next;
    }

    if (checkId === 'tags-first') {
      const lowerKw = kw.toLowerCase();
      next.tags = [kw, ...next.tags.filter((t) => t.trim().toLowerCase() !== lowerKw)];
      while (measureTagsChars(next.tags) > 500 && next.tags.length > 1) {
        next.tags.pop();
      }
      return next;
    }

    if (checkId === 'tags-count') {
      const lowerKw = kw.toLowerCase();
      if (!next.tags.some((t) => t.trim().toLowerCase() === lowerKw)) {
        next.tags.unshift(kw);
      }
      const suggestions = VideoSeoEngine.getSuggestedTags(kw, next.tags);
      for (const s of suggestions) {
        const currentChars = measureTagsChars(next.tags);
        if (next.tags.length >= 9 && currentChars >= 140) break;
        if (currentChars + s.tag.length > 480) continue;
        next.tags.push(s.tag);
      }
      return next;
    }

    if (checkId === 'pkg-thumbnail') {
      next.packaging.customThumbnail = true;
      return next;
    }

    if (checkId === 'pkg-endscreen') {
      next.packaging.endScreen = true;
      if (String(next.packaging.pinnedComment || '').trim().length < 10) {
        next.packaging.pinnedComment = `Download the starter template and ${kw} checklist in the description!`;
      }
      return next;
    }

    if (checkId === 'pkg-captions') {
      next.packaging.captionsReady = true;
      next.packaging.cardsAdded = true;
      return next;
    }

    return next;
  },

  applyAllFixes(draft) {
    let current = structuredClone(draft);
    const ordered = VideoSeoEngine.evaluate(current).failing.map((c) => c.id);
    for (const id of ordered) {
      current = VideoSeoEngine.applyFix(current, id);
    }
    return current;
  }
};

export const LLMProvider = {
  async generate(task, prompt, options = {}) {
    const mode = options.mode === 'deep' ? 'deep' : 'fast';
    const context = options.context || null;
    const kwKey = context?.keyword ? `:kw=${String(context.keyword).trim().toLowerCase()}` : '';
    const voiceKey = context?.voice ? `:v=${String(context.voice).trim().toLowerCase()}` : '';
    const commentKey = context?.commentId ? `:c=${String(context.commentId).trim()}` : '';
    const seedKey = context?.seed ? `:s=${Number(context.seed)}` : '';
    return cachedRequest(
      `llm:${task}:${mode}:${prompt}${kwKey}${voiceKey}${commentKey}${seedKey}:${state.demoMode ? 'd' : 'l'}`,
      async () => {
        const res = await fetch('/api/llm/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ task, prompt, mode, context, demoMode: state.demoMode })
        });
        return res.json();
      }
    );
  },
  async generateCommentReply({ comment, voice = 'direct', seed = 0 } = {}) {
    if (!comment) return { reply: '', voice, toneLabel: 'Direct & Practical' };
    try {
      const data = await this.generate('comment_reply', comment.text, {
        context: {
          commentId: comment.id,
          author: comment.author,
          videoTitle: comment.videoTitle,
          topic: comment.topic,
          sentiment: comment.sentiment,
          voice,
          seed
        }
      });
      if (data?.reply || data?.text) {
        return {
          ...data,
          reply: String(data.reply || data.text).trim()
        };
      }
    } catch {
      // Fallback to local adapter if server is unreachable
    }
    return CommentsAdapter.buildFallbackReply(comment, voice, seed);
  },
  async generateTitles({ topic = 'MCP Server Tutorial', keyword = '', seed = 0 } = {}) {
    try {
      const data = await this.generate('titles', topic, {
        context: { keyword, seed }
      });
      if (Array.isArray(data?.titles) && data.titles.length >= 10) {
        return data;
      }
    } catch {
      // Fallback to local adapter if server is unreachable
    }
    return TitlesAdapter.generateFallbackTitles(topic, keyword, seed);
  }
};

const DAILY_IDEAS_SEED = [
  {
    id: 'idea-1',
    title: 'Build an MCP Server in Python in 10 Minutes',
    score: 95,
    format: 'Long-form',
    targetKeyword: 'mcp server python tutorial',
    predictedViews: '120K–190K',
    reason: 'Search demand jumped +42% with very low creator competition.',
    hook: 'Show Claude reading a live local database in 9 seconds.',
    angle: 'Zero-boilerplate walkthrough using official Python MCP SDK.',
    freshness: 'Today · High Demand'
  },
  {
    id: 'idea-2',
    title: 'Local AI Agents vs Cloud Copilots: 24-Hour Repo Test',
    score: 92,
    format: 'Long-form',
    targetKeyword: 'local ai coding agents',
    predictedViews: '140K–230K',
    reason: 'Models your 218K winner with side-by-side latency proof.',
    hook: 'Display a $0 local run beating paid API tokens.',
    angle: 'Same feature branch shipped offline vs cloud frontier model.',
    freshness: 'Today · Proven Format'
  },
  {
    id: 'idea-3',
    title: 'Why Every AI Engineer Is Switching to MCP (55s)',
    score: 89,
    format: 'Shorts',
    targetKeyword: 'model context protocol explained',
    predictedViews: '75K–130K',
    reason: 'Fast Shorts hook funnels viewers to your long-form MCP guide.',
    hook: 'Visual diagram replacing 10 brittle REST glue scripts.',
    angle: 'Three-beat explanation: problem, protocol, 5-line demo.',
    freshness: 'Today · Funnel Clip'
  },
  {
    id: 'idea-4',
    title: '5 Claude Code Rules That Cut Token Waste by 60%',
    score: 86,
    format: 'Long-form',
    targetKeyword: 'how to save tokens in claude code',
    predictedViews: '85K–140K',
    reason: 'High search intent from builders hitting daily context limits.',
    hook: 'Before/after token meter drop on a real refactor.',
    angle: 'Actionable rules viewers copy directly into CLAUDE.md.',
    freshness: 'Today · High CTR'
  },
  {
    id: 'idea-5',
    title: 'One-Command Local Coding Agent on Mac (No API Key)',
    score: 82,
    format: 'Shorts',
    targetKeyword: 'ollama coding agent setup',
    predictedViews: '60K–110K',
    reason: 'Zero-cost local setup drives strong saves and comments.',
    hook: 'Turn off Wi-Fi on screen, then run live tests.',
    angle: '60-second setup with terminal zoom and pinned command.',
    freshness: 'Today · Rising Term'
  },
  {
    id: 'idea-6',
    title: 'Cursor MCP Setup Guide: Connect 3 Tools Fast',
    score: 78,
    format: 'Long-form',
    targetKeyword: 'cursor mcp setup guide',
    predictedViews: '55K–95K',
    reason: 'Steady search volume with repeatable template download CTA.',
    hook: 'Automate docs, GitHub PRs, and Postgres inside one editor.',
    angle: 'Step-by-step config file walkthrough with downloadable starter pack.',
    freshness: 'Today · Search Play'
  }
];

const EXTRA_IDEA_POOLS = [
  [
    {
      title: 'I Built a Full App Using Only Local Open Weights',
      score: 93,
      format: 'Long-form',
      targetKeyword: 'local ai coding agents',
      predictedViews: '130K–210K',
      reason: 'Challenge narrative triggers strong browse CTR from developers.',
      hook: 'Start timer, unplug ethernet, ship full dashboard locally.',
      angle: 'Honest trade-offs, token speed, and final bug count.',
      freshness: 'Fresh Batch · Outlier Match'
    },
    {
      title: 'Stop Prompting Blindly: Use Subagent Workflows',
      score: 87,
      format: 'Long-form',
      targetKeyword: 'claude code subagents guide',
      predictedViews: '70K–120K',
      reason: 'Contrarian opener targets intermediate builders scaling multi-file edits.',
      hook: 'Compare single-thread chaos vs isolated parallel subagent diffs.',
      angle: 'Three reusable subagent templates viewers can fork today.',
      freshness: 'Fresh Batch · High Retention'
    },
    {
      title: '3 MCP Bugs That Silently Break AI Tools (Shorts)',
      score: 84,
      format: 'Shorts',
      targetKeyword: 'mcp server tutorial',
      predictedViews: '65K–105K',
      reason: 'Pain-point debugging clips earn high replay and save rates.',
      hook: 'Show red JSON-RPC error turning green in three edits.',
      angle: 'Rapid-fire checklist covering stdio logs, schemas, and timeouts.',
      freshness: 'Fresh Batch · High Saves'
    }
  ],
  [
    {
      title: 'Deploy a Remote MCP Server With Zero Downtime',
      score: 90,
      format: 'Long-form',
      targetKeyword: 'how to deploy mcp server remotely',
      predictedViews: '80K–135K',
      reason: 'Rising question query with almost no production tutorials.',
      hook: 'Move from localhost prototype to authenticated HTTPS endpoint fast.',
      angle: 'Production auth, rate limits, and live client verification.',
      freshness: 'Fresh Batch · Untapped Search'
    },
    {
      title: 'M4 Mac Local Coding Benchmark: 7 Models Tested',
      score: 88,
      format: 'Long-form',
      targetKeyword: 'qwen coder local agent',
      predictedViews: '95K–160K',
      reason: 'Hardware benchmarks pull high-CPM developer traffic.',
      hook: 'Live tokens-per-second scoreboard across seven quantized weights.',
      angle: 'Real bug-fix accuracy rather than synthetic chat benchmarks.',
      freshness: 'Fresh Batch · Benchmark'
    },
    {
      title: 'This 12-Line CLAUDE.md Cut My Bugs in Half',
      score: 81,
      format: 'Shorts',
      targetKeyword: 'claude md best practices',
      predictedViews: '58K–98K',
      reason: 'Compact file-reveal hook drives high comment engagement.',
      hook: 'Zoom into the exact 12-line markdown rule file.',
      angle: 'Explain each rule in 8 seconds with live pass/fail test.',
      freshness: 'Fresh Batch · Quick Win'
    }
  ],
  [
    {
      title: 'AI Agent Tool Calling vs MCP: When to Use Which',
      score: 89,
      format: 'Long-form',
      targetKeyword: 'ai agent tool calling vs mcp',
      predictedViews: '82K–130K',
      reason: 'Decision comparison queries convert confused engineers quickly.',
      hook: 'Side-by-side architecture chart showing maintenance cost after 10 tools.',
      angle: 'Clear decision matrix with real code in both styles.',
      freshness: 'Fresh Batch · Comparison'
    },
    {
      title: 'Automate PR Reviews With a Local Git MCP Server',
      score: 85,
      format: 'Long-form',
      targetKeyword: 'mcp server tutorial',
      predictedViews: '68K–115K',
      reason: 'Practical team workflow appeals to senior engineering viewers.',
      hook: 'Watch the local agent catch a regression before commit.',
      angle: 'Weekend build that integrates directly with daily git habits.',
      freshness: 'Fresh Batch · Workflow'
    },
    {
      title: 'Local LLM VRAM Cheat Sheet for Coders (Shorts)',
      score: 79,
      format: 'Shorts',
      targetKeyword: 'vram requirements local coding llm',
      predictedViews: '52K–88K',
      reason: 'Clear spec table creates instant bookmarks among hardware buyers.',
      hook: '16GB vs 32GB vs 64GB model size tier list.',
      angle: 'Match exact model quantizations to common laptop RAM sizes.',
      freshness: 'Fresh Batch · Reference'
    }
  ]
];

export const IdeasAdapter = {
  async getDailyIdeas() {
    return cachedRequest('ideas:daily', async () => structuredClone(DAILY_IDEAS_SEED));
  },
  async generateMore(batchIndex = 1, context = null) {
    await LLMProvider.generate('daily-ideas', `batch-${batchIndex}`, {
      mode: 'fast',
      context
    }).catch(() => null);

    const idx = Math.max(0, batchIndex - 1);
    if (idx < EXTRA_IDEA_POOLS.length) {
      return EXTRA_IDEA_POOLS[idx].map((item, i) => ({
        ...item,
        id: `idea-gen-${batchIndex}-${i + 1}`
      }));
    }

    const baseTopics = [
      { kw: 'mcp server python tutorial', topic: 'MCP Testing Harness', fmt: 'Long-form', baseScore: 91 },
      { kw: 'local ai coding agents', topic: 'Offline Agent Memory', fmt: 'Long-form', baseScore: 86 },
      { kw: 'claude code workflow', topic: 'Fast Diff Review Trick', fmt: 'Shorts', baseScore: 82 }
    ];
    return baseTopics.map((t, i) => ({
      id: `idea-gen-${batchIndex}-${i + 1}`,
      title: `${t.topic}: Production Setup #${batchIndex}`,
      score: Math.max(74, t.baseScore - ((batchIndex + i) % 6)),
      format: t.fmt,
      targetKeyword: t.kw,
      predictedViews: t.fmt === 'Shorts' ? '55K–95K' : '75K–135K',
      reason: 'High-intent developer workflow aligned with your 418 VPH baseline.',
      hook: `Demo working ${t.topic.toLowerCase()} in first 10 seconds.`,
      angle: 'Practical code template with measurable benchmark numbers.',
      freshness: `Batch #${batchIndex} · AI Pick`
    }));
  }
};

const OWN_CHANNEL_BENCHMARK = {
  id: 'own-creatorlab',
  name: 'CreatorLab',
  handle: '@creatorlab',
  niche: 'AI Engineering',
  subs: '41.3K',
  subsNum: 41300,
  subsDelta: '+1.1K / 7d',
  views30d: '640K',
  views30dNum: 640000,
  avgVph: '418 VPH',
  vphNum: 418,
  cadence: '2.5 / wk',
  cadenceNum: 2.5,
  postingTimes: 'Tue, Thu · 2 PM EST',
  topVideo: 'Local AI Coding Agents',
  topVideoViews: '218K · 7.2% CTR',
  topMultiplier: '10.9×',
  topicKeyword: 'local ai coding agents',
  whyAhead: 'Your strongest format pairs offline coding proof with clear 15-min benchmarks.'
};

const INITIAL_COMPETITORS = [
  {
    id: 'comp-devstack',
    name: 'DevStack Daily',
    handle: '@devstackdaily',
    niche: 'AI Engineering',
    subs: '68.4K',
    subsNum: 68400,
    subsDelta: '+2.4K / 7d',
    views30d: '1.12M',
    views30dNum: 1120000,
    avgVph: '790 VPH',
    vphNum: 790,
    cadence: '3.0 / wk',
    cadenceNum: 3.0,
    postingTimes: 'Tue, Thu · 2 PM EST',
    topVideo: 'Build Your First MCP Server in 10 Minutes',
    topVideoViews: '254K',
    topMultiplier: '12.1×',
    topicKeyword: 'mcp server tutorial',
    whyAhead: 'Ships 10-minute exact-keyword tutorials within 48h of SDK releases.',
    trend: [520, 580, 610, 670, 710, 760, 790]
  },
  {
    id: 'comp-sam',
    name: 'BuildWithSam',
    handle: '@buildwithsam',
    niche: 'Local AI',
    subs: '52.1K',
    subsNum: 52100,
    subsDelta: '+3.1K / 7d',
    views30d: '940K',
    views30dNum: 940000,
    avgVph: '860 VPH',
    vphNum: 860,
    cadence: '2.0 / wk',
    cadenceNum: 2.0,
    postingTimes: 'Mon, Thu · 1 PM EST',
    topVideo: 'I Replaced Cloud Copilots With Local AI Agents',
    topVideoViews: '256K',
    topMultiplier: '14.2×',
    topicKeyword: 'local ai coding agents',
    whyAhead: 'Bold cost-savings thumbnails with live terminal benchmarks in 8s.',
    trend: [480, 560, 640, 700, 750, 820, 860]
  },
  {
    id: 'comp-shipfast',
    name: 'ShipFast AI',
    handle: '@shipfastai',
    niche: 'Coding Tools',
    subs: '39.8K',
    subsNum: 39800,
    subsDelta: '+1.6K / 7d',
    views30d: '710K',
    views30dNum: 710000,
    avgVph: '640 VPH',
    vphNum: 640,
    cadence: '3.0 / wk',
    cadenceNum: 3.0,
    postingTimes: 'Wed, Fri · 11 AM EST',
    topVideo: 'My Production Claude Code Workflow (Subagents + Tests)',
    topVideoViews: '164K',
    topMultiplier: '9.6×',
    topicKeyword: 'claude code workflow',
    whyAhead: 'Shares downloadable rule templates pinned in the first comment.',
    trend: [410, 460, 495, 530, 580, 610, 640]
  },
  {
    id: 'comp-codebench',
    name: 'CodeBench',
    handle: '@codebench',
    niche: 'Coding Tools',
    subs: '84.5K',
    subsNum: 84500,
    subsDelta: '+1.2K / 7d',
    views30d: '830K',
    views30dNum: 830000,
    avgVph: '510 VPH',
    vphNum: 510,
    cadence: '1.5 / wk',
    cadenceNum: 1.5,
    postingTimes: 'Tue, Sat · 12 PM EST',
    topVideo: 'Claude Code vs Cursor: Real Repo Refactor Test',
    topVideoViews: '129K',
    topMultiplier: '5.5×',
    topicKeyword: 'claude code vs cursor',
    whyAhead: 'Consistent head-to-head repo tests build strong returning viewer trust.',
    trend: [430, 445, 460, 480, 490, 502, 510]
  }
];

const SIMILAR_CHANNELS_CATALOG = [
  {
    id: 'sim-siliconlab',
    name: 'SiliconLab',
    handle: '@siliconlab',
    niche: 'Local AI',
    tier: 'Peer',
    matchScore: 94,
    subs: '46.2K',
    subsNum: 46200,
    subsDelta: '+1.9K / 7d',
    views30d: '780K',
    views30dNum: 780000,
    avgVph: '540 VPH',
    vphNum: 540,
    cadence: '2.0 / wk',
    cadenceNum: 2.0,
    postingTimes: 'Tue, Thu · 3 PM EST',
    topVideo: 'Best Local Coding Models on M4 Max',
    topVideoViews: '112K',
    topMultiplier: '6.3×',
    topicKeyword: 'local ai coding agents',
    sharedTopics: ['Local LLMs', 'M4 Max', 'Coding Agents'],
    matchReason: '94% audience overlap across local coding hardware and Mac benchmarks.',
    whyAhead: 'Clear GPU/RAM comparison charts lift mid-video retention past 58%.',
    trend: [380, 410, 440, 465, 495, 520, 540]
  },
  {
    id: 'sim-promptcraft',
    name: 'PromptCraft',
    handle: '@promptcraft',
    niche: 'Coding Tools',
    tier: 'Peer',
    matchScore: 91,
    subs: '37.9K',
    subsNum: 37900,
    subsDelta: '+1.5K / 7d',
    views30d: '620K',
    views30dNum: 620000,
    avgVph: '470 VPH',
    vphNum: 470,
    cadence: '2.5 / wk',
    cadenceNum: 2.5,
    postingTimes: 'Mon, Wed · 2 PM EST',
    topVideo: '5 Claude Code Rules That Cut Token Waste by 60%',
    topVideoViews: '88K',
    topMultiplier: '4.8×',
    topicKeyword: 'how to save tokens in claude code',
    sharedTopics: ['Claude Code', 'Token Efficiency', 'CLAUDE.md'],
    matchReason: 'Near-identical subscriber size and workflow optimization audience.',
    whyAhead: 'High comment-to-view ratio by sharing copyable markdown rule packs.',
    trend: [320, 355, 380, 405, 430, 452, 470]
  },
  {
    id: 'sim-opencodelab',
    name: 'OpenCode Lab',
    handle: '@opencodelab',
    niche: 'Local AI',
    tier: 'Peer',
    matchScore: 89,
    subs: '33.4K',
    subsNum: 33400,
    subsDelta: '+1.3K / 7d',
    views30d: '590K',
    views30dNum: 590000,
    avgVph: '445 VPH',
    vphNum: 445,
    cadence: '2.0 / wk',
    cadenceNum: 2.0,
    postingTimes: 'Thu, Sun · 1 PM EST',
    topVideo: 'Zero-Cost Autonomous Coding Agent Setup',
    topVideoViews: '79K',
    topMultiplier: '3.9×',
    topicKeyword: 'ollama coding agent setup',
    sharedTopics: ['Open Weights', 'Ollama', 'Offline Agents'],
    matchReason: 'Strong viewer overlap on zero-cost local coding workflows.',
    whyAhead: 'Clean one-command terminal demos spark frequent developer shares.',
    trend: [310, 340, 360, 390, 410, 430, 445]
  },
  {
    id: 'sim-buildwithai',
    name: 'BuildWithAI',
    handle: '@buildwithai',
    niche: 'AI Engineering',
    tier: 'Aspirational',
    matchScore: 87,
    subs: '118K',
    subsNum: 118000,
    subsDelta: '+3.8K / 7d',
    views30d: '1.65M',
    views30dNum: 1650000,
    avgVph: '980 VPH',
    vphNum: 980,
    cadence: '2.5 / wk',
    cadenceNum: 2.5,
    postingTimes: 'Tue, Thu · 2 PM EST',
    topVideo: 'Connect Claude & Cursor to Local Databases via MCP',
    topVideoViews: '184K',
    topMultiplier: '7.4×',
    topicKeyword: 'mcp server tutorial',
    sharedTopics: ['MCP Servers', 'AI Agents', 'Tool Calling'],
    matchReason: 'Aspirational benchmark channel winning on practical MCP integrations.',
    whyAhead: 'Pairs Shorts teasers with deep 14-minute architecture tutorials.',
    trend: [720, 770, 815, 860, 905, 945, 980]
  },
  {
    id: 'sim-agentforge',
    name: 'AgentForge',
    handle: '@agentforge',
    niche: 'AI Engineering',
    tier: 'Aspirational',
    matchScore: 85,
    subs: '96.0K',
    subsNum: 96000,
    subsDelta: '+2.9K / 7d',
    views30d: '1.34M',
    views30dNum: 1340000,
    avgVph: '810 VPH',
    vphNum: 810,
    cadence: '2.0 / wk',
    cadenceNum: 2.0,
    postingTimes: 'Tue, Fri · 12 PM EST',
    topVideo: 'Subagent Patterns That Ship Production PRs',
    topVideoViews: '152K',
    topMultiplier: '6.8×',
    topicKeyword: 'claude code subagents guide',
    sharedTopics: ['Subagents', 'Production AI', 'Eval Tests'],
    matchReason: 'Shared engineering audience interested in reliable multi-agent shipping.',
    whyAhead: 'Uses clean diagram openers in the first 10 seconds to hold 75% retention.',
    trend: [610, 650, 690, 725, 755, 785, 810]
  },
  {
    id: 'sim-devpulse',
    name: 'DevPulse',
    handle: '@devpulse',
    niche: 'Coding Tools',
    tier: 'Peer',
    matchScore: 82,
    subs: '28.7K',
    subsNum: 28700,
    subsDelta: '+940 / 7d',
    views30d: '430K',
    views30dNum: 430000,
    avgVph: '380 VPH',
    vphNum: 380,
    cadence: '3.0 / wk',
    cadenceNum: 3.0,
    postingTimes: 'Mon, Wed, Fri · 11 AM EST',
    topVideo: 'Cursor MCP Setup: 3 Tools in 8 Minutes',
    topVideoViews: '61K',
    topMultiplier: '4.4×',
    topicKeyword: 'cursor mcp setup guide',
    sharedTopics: ['Cursor IDE', 'MCP Setup', 'Dev Productivity'],
    matchReason: 'Fast-growing peer posting short developer tooling walkthroughs.',
    whyAhead: 'High cadence (3×/wk) keeps browse impressions steady between hits.',
    trend: [275, 295, 315, 335, 350, 368, 380]
  }
];

export const CompetitorsAdapter = {
  getOwnBenchmark() {
    return structuredClone(OWN_CHANNEL_BENCHMARK);
  },
  async getInitialCompetitors() {
    return cachedRequest('comp:initial', async () => structuredClone(INITIAL_COMPETITORS));
  },
  async getSimilarChannels() {
    return cachedRequest('comp:similar', async () => structuredClone(SIMILAR_CHANNELS_CATALOG));
  },
  createChannelFromHandle(rawInput) {
    const cleaned = String(rawInput || '').trim().replace(/^https?:\/\/(www\.)?youtube\.com\//i, '').replace(/\/+$/, '');
    const normalizedHandle = (cleaned.startsWith('@') ? cleaned : `@${cleaned.replace(/[^a-zA-Z0-9._-]/g, '')}`).toLowerCase();
    const bare = normalizedHandle.slice(1) || 'newchannel';

    const catalogMatch = SIMILAR_CHANNELS_CATALOG.find(
      (c) => c.handle.toLowerCase() === normalizedHandle || c.name.toLowerCase() === cleaned.toLowerCase()
    );
    if (catalogMatch) return structuredClone(catalogMatch);

    let hash = 0;
    for (let i = 0; i < bare.length; i += 1) {
      hash = (hash * 31 + bare.charCodeAt(i)) % 1000;
    }
    const subsK = 28 + (hash % 75);
    const viewsM = Number((0.42 + (hash % 95) / 100).toFixed(2));
    const vphNum = 340 + (hash % 520);
    const cadenceNum = [1.5, 2.0, 2.5, 3.0][hash % 4];
    const slots = ['Tue, Thu · 2 PM EST', 'Mon, Thu · 1 PM EST', 'Wed, Fri · 11 AM EST', 'Tue, Sat · 12 PM EST'];
    const displayName = cleaned.replace(/^@/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()) || 'Tracked Channel';

    return {
      id: `comp-custom-${bare}`,
      name: displayName,
      handle: normalizedHandle,
      niche: 'AI Engineering',
      subs: `${subsK}.${hash % 9}K`,
      subsNum: subsK * 1000,
      subsDelta: `+${(0.8 + (hash % 22) / 10).toFixed(1)}K / 7d`,
      views30d: viewsM >= 1 ? `${viewsM.toFixed(2)}M` : `${Math.round(viewsM * 1000)}K`,
      views30dNum: Math.round(viewsM * 1000000),
      avgVph: `${vphNum} VPH`,
      vphNum,
      cadence: `${cadenceNum.toFixed(1)} / wk`,
      cadenceNum,
      postingTimes: slots[hash % slots.length],
      topVideo: `${displayName}: Complete AI Workflow Guide`,
      topVideoViews: `${90 + (hash % 140)}K`,
      topMultiplier: `${(4.2 + (hash % 65) / 10).toFixed(1)}×`,
      topicKeyword: 'ai coding workflow',
      whyAhead: 'Strong keyword consistency and crisp 12-minute hands-on walkthroughs.',
      trend: [vphNum - 120, vphNum - 95, vphNum - 70, vphNum - 45, vphNum - 25, vphNum - 10, vphNum]
    };
  },
  computePostingSummary(list = []) {
    if (!list.length) {
      return {
        avgViewsText: '0',
        avgVphNum: 0,
        avgVphText: '0 VPH',
        vphDeltaText: 'No rivals',
        vphDeltaStatus: 'info',
        bestWindow: 'Tue, Thu · 2 PM EST'
      };
    }
    const avgViewsNum = Math.round(list.reduce((s, c) => s + (c.views30dNum || 0), 0) / list.length);
    const avgVphNum = Math.round(list.reduce((s, c) => s + (c.vphNum || 0), 0) / list.length);
    const avgViewsText =
      avgViewsNum >= 1000000
        ? `${(avgViewsNum / 1000000).toFixed(2)}M`
        : `${Math.round(avgViewsNum / 1000)}K`;
    const diff = OWN_CHANNEL_BENCHMARK.vphNum - avgVphNum;
    const freq = new Map();
    for (const c of list) {
      freq.set(c.postingTimes, (freq.get(c.postingTimes) || 0) + 1);
    }
    let bestWindow = list[0].postingTimes;
    let maxHits = 0;
    for (const [win, hits] of freq.entries()) {
      if (hits > maxHits) {
        maxHits = hits;
        bestWindow = win;
      }
    }
    return {
      avgViewsText,
      avgVphNum,
      avgVphText: `${avgVphNum} VPH`,
      vphDeltaText: diff >= 0 ? `You +${diff} VPH` : `-${Math.abs(diff)} vs avg`,
      vphDeltaStatus: diff >= 0 ? 'good' : 'fix',
      bestWindow
    };
  }
};

function escapeThumbXml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function clampThumbScore(n) {
  return Math.max(35, Math.min(99, Math.round(Number(n) || 0)));
}

export const ThumbnailsAdapter = {
  STYLES: [
    { id: 'tech-contrast', label: 'High-Contrast Tech', badge: 'ZERO COST', bg1: '#0b1020', bg2: '#1e1b4b', accent: '#34d399', sub: '#a5b4fc' },
    { id: 'split-proof', label: 'Split-Screen Proof', badge: '10X FASTER', bg1: '#0f172a', bg2: '#1e3a8a', accent: '#fbbf24', sub: '#38bdf8' },
    { id: 'face-metric', label: 'Face + Metric', badge: '+38% VPH', bg1: '#18181b', bg2: '#312e81', accent: '#fb7185', sub: '#a5b4fc' },
    { id: 'minimal-bold', label: 'Minimal Bold', badge: 'IN 10 MIN', bg1: '#111827', bg2: '#1f2937', accent: '#a5b4fc', sub: '#34d399' }
  ],

  deriveHookText(prompt) {
    const stop = new Set(['how', 'to', 'the', 'a', 'an', 'in', 'with', 'for', 'my', 'your', 'and', 'of', 'on', 'build', 'using']);
    const words = String(prompt || 'LOCAL AI AGENT')
      .replace(/[^a-zA-Z0-9+$×\-\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !stop.has(w.toLowerCase()));
    const picked = (words.length ? words : ['LOCAL', 'AI', 'AGENT']).slice(0, 3);
    return picked.join(' ').toUpperCase();
  },

  buildThumbnailSvgDataUrl({
    hookText = 'LOCAL AI AGENT',
    badge = 'ZERO COST',
    styleId = 'tech-contrast',
    iteration = 1,
    adjustments = {},
    clutteredDraft = false
  } = {}) {
    const pal = this.STYLES.find((s) => s.id === styleId) || this.STYLES[0];
    const adj = {
      contrastBoost: Number(adjustments.contrastBoost || 0),
      faceZoom: Number(adjustments.faceZoom || 0),
      textScale: Number(adjustments.textScale || 0),
      declutter: Number(adjustments.declutter || 0)
    };
    const faceScale = clutteredDraft ? '0.68' : (1 + Math.min(adj.faceZoom, 3) * 0.08).toFixed(2);
    const fontSize = clutteredDraft ? 58 : Math.min(138, 108 + adj.textScale * 10);
    const bgOpacity = clutteredDraft ? '0.78' : Math.max(0.08, 0.32 - adj.declutter * 0.08).toFixed(2);
    const glowOpacity = clutteredDraft ? '0.18' : Math.min(0.95, 0.45 + adj.contrastBoost * 0.16).toFixed(2);
    const lines = String(hookText || 'LOCAL AI AGENT').trim().split(/\s+/);
    const line1 = lines.slice(0, Math.ceil(lines.length / 2)).join(' ');
    const line2 = lines.slice(Math.ceil(lines.length / 2)).join(' ');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
      <defs>
        <linearGradient id="gBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${clutteredDraft ? '#27272a' : pal.bg1}" />
          <stop offset="100%" stop-color="${clutteredDraft ? '#3f3f46' : pal.bg2}" />
        </linearGradient>
        <radialGradient id="gGlow" cx="0.78" cy="0.46" r="0.46">
          <stop offset="0%" stop-color="${pal.accent}" stop-opacity="${glowOpacity}" />
          <stop offset="100%" stop-color="${pal.bg1}" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="1280" height="720" fill="url(#gBg)" />
      <rect width="1280" height="720" fill="url(#gGlow)" />
      ${styleId === 'split-proof' ? `<rect x="640" y="0" width="640" height="720" fill="#090d16" fill-opacity="0.55" /><line x1="640" y1="36" x2="640" y2="684" stroke="${pal.accent}" stroke-width="4" stroke-dasharray="12 10" />` : ''}
      ${adj.declutter < 2 ? `<g opacity="${bgOpacity}" stroke="${pal.sub}" stroke-width="2"><rect x="760" y="88" width="440" height="540" rx="24" fill="#0f172a" fill-opacity="0.7" /><line x1="796" y1="154" x2="1140" y2="154" /><line x1="796" y1="214" x2="1080" y2="214" /></g>` : ''}
      ${clutteredDraft ? `<g opacity="0.72" fill="#52525b"><rect x="52" y="160" width="380" height="44" rx="8"/><rect x="52" y="220" width="440" height="44" rx="8"/><rect x="52" y="510" width="520" height="60" rx="10"/><rect x="460" y="70" width="220" height="36" rx="8"/></g>` : ''}
      <g transform="translate(960 390) scale(${faceScale}) translate(-960 -390)">
        <circle cx="960" cy="295" r="108" fill="#1f2937" stroke="${pal.accent}" stroke-width="6" />
        <path d="M790 615 C790 485 1130 485 1130 615 Z" fill="#1e293b" stroke="${pal.sub}" stroke-width="5" />
        <circle cx="924" cy="285" r="11" fill="#f3f4f6" />
        <circle cx="996" cy="285" r="11" fill="#f3f4f6" />
        <path d="M926 334 Q960 364 994 334" fill="none" stroke="${pal.accent}" stroke-width="7" stroke-linecap="round" />
      </g>
      <rect x="68" y="68" width="218" height="52" rx="26" fill="${clutteredDraft ? '#71717a' : pal.accent}" />
      <text x="177" y="103" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="800" font-size="24" fill="#0f172a">${escapeThumbXml(badge || pal.badge)}</text>
      <text x="68" y="328" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="800" font-size="${fontSize}" letter-spacing="-2" fill="${clutteredDraft ? '#d4d4d8' : '#ffffff'}">${escapeThumbXml(line1)}</text>
      ${line2 ? `<text x="68" y="${328 + Math.round(fontSize * 1.05)}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="800" font-size="${fontSize}" letter-spacing="-2" fill="${clutteredDraft ? '#a1a1aa' : pal.accent}">${escapeThumbXml(line2)}</text>` : ''}
      <text x="68" y="646" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="600" font-size="26" fill="${pal.sub}">${clutteredDraft ? 'DRAFT UPLOAD · LOW CONTRAST' : `YOULYX STUDIO · V${iteration}`}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  },

  buildFixesForScores(scores) {
    const overall = clampThumbScore(
      scores.contrast * 0.3 + scores.face * 0.25 + scores.textSize * 0.25 + scores.clutter * 0.2
    );
    const estCtr = Number((4.2 + (overall - 55) * 0.085).toFixed(1));
    const fixBank = [
      { key: 'contrast', metric: 'Contrast', fixText: 'Boost edge rim light so hook text pops on mobile.', refineKey: 'contrastBoost' },
      { key: 'face', metric: 'Face / Focus', fixText: 'Zoom subject focal point 20% closer on right third.', refineKey: 'faceZoom' },
      { key: 'textSize', metric: 'Text Size', fixText: 'Enlarge hook words to 18% frame height for sidebar clarity.', refineKey: 'textScale' },
      { key: 'clutter', metric: 'Clutter', fixText: 'Remove secondary badges behind main terminal visual.', refineKey: 'declutter' }
    ];
    const fixes = [...fixBank]
      .sort((a, b) => scores[a.key] - scores[b.key])
      .slice(0, 3)
      .map((item, idx) => ({
        id: `fix-${idx + 1}`,
        metric: item.metric,
        score: clampThumbScore(scores[item.key]),
        fixText: item.fixText,
        refineKey: item.refineKey
      }));
    return {
      scores: {
        overall,
        contrast: clampThumbScore(scores.contrast),
        face: clampThumbScore(scores.face),
        textSize: clampThumbScore(scores.textSize),
        clutter: clampThumbScore(scores.clutter)
      },
      estCtr,
      fixes
    };
  },

  scoreFromAdjustments(styleId = 'tech-contrast', adjustments = {}) {
    const baseMap = {
      'tech-contrast': { contrast: 84, face: 74, textSize: 82, clutter: 79 },
      'split-proof': { contrast: 82, face: 69, textSize: 78, clutter: 72 },
      'face-metric': { contrast: 79, face: 86, textSize: 76, clutter: 77 },
      'minimal-bold': { contrast: 88, face: 66, textSize: 87, clutter: 90 }
    };
    const base = baseMap[styleId] || baseMap['tech-contrast'];
    const scored = this.buildFixesForScores({
      contrast: base.contrast + Number(adjustments.contrastBoost || 0) * 7,
      face: base.face + Number(adjustments.faceZoom || 0) * 9,
      textSize: base.textSize + Number(adjustments.textScale || 0) * 8,
      clutter: base.clutter + Number(adjustments.declutter || 0) * 9
    });
    return scored;
  },

  getInitialSession(defaultTitle = 'I Replaced My Coding Workflow With Local AI Agents') {
    const hook1 = this.deriveHookText(defaultTitle);
    const s1 = this.scoreFromAdjustments('tech-contrast', {});
    const v1 = {
      id: 'thumb-v1',
      versionLabel: 'v1 · Generated',
      source: 'generated',
      title: defaultTitle,
      prompt: defaultTitle,
      hookText: hook1,
      styleId: 'tech-contrast',
      adjustments: { contrastBoost: 0, faceZoom: 0, textScale: 0, declutter: 0 },
      imageUrl: this.buildThumbnailSvgDataUrl({ hookText: hook1, badge: 'ZERO COST', styleId: 'tech-contrast', iteration: 1 }),
      ...s1
    };

    const s2 = this.scoreFromAdjustments('split-proof', { contrastBoost: 1 });
    const v2 = {
      id: 'thumb-v2',
      versionLabel: 'v2 · Split Variant',
      source: 'generated',
      title: defaultTitle,
      prompt: defaultTitle,
      hookText: 'LOCAL VS CLOUD',
      styleId: 'split-proof',
      adjustments: { contrastBoost: 1, faceZoom: 0, textScale: 0, declutter: 0 },
      imageUrl: this.buildThumbnailSvgDataUrl({
        hookText: 'LOCAL VS CLOUD',
        badge: '10X FASTER',
        styleId: 'split-proof',
        iteration: 2,
        adjustments: { contrastBoost: 1 }
      }),
      ...s2
    };

    return { items: [v1, v2], activeId: v1.id, compareIds: [v1.id, v2.id] };
  },

  createSampleDraftUpload() {
    const scored = this.buildFixesForScores({ contrast: 54, face: 48, textSize: 52, clutter: 58 });
    return {
      id: `thumb-draft-${Date.now()}`,
      versionLabel: 'Sample Draft',
      source: 'upload',
      title: 'MCP Server Setup Guide (Draft Upload)',
      prompt: 'MCP Server Setup Guide',
      hookText: 'MCP SETUP GUIDE',
      styleId: 'tech-contrast',
      adjustments: { contrastBoost: 0, faceZoom: 0, textScale: 0, declutter: 0 },
      imageUrl: this.buildThumbnailSvgDataUrl({
        hookText: 'MCP SERVER GUIDE',
        badge: 'DRAFT V1',
        styleId: 'tech-contrast',
        clutteredDraft: true
      }),
      ...scored
    };
  },

  findSimilarWinners(query = '') {
    const rawWinners = [
      {
        id: 'win-1',
        title: 'I Replaced My Coding Workflow With Local AI Agents',
        channel: '@creatorlab',
        views: '218K',
        vph: '1,120 VPH',
        multiplier: '11.4× Outlier',
        styleId: 'tech-contrast',
        hookText: '100% LOCAL AI',
        badge: 'ZERO COST',
        whyItWins: '3-word neon hook paired with clean dark terminal focus.',
        scores: { overall: 92, contrast: 95, face: 88, textSize: 94, clutter: 90 },
        estCtr: 7.4
      },
      {
        id: 'win-2',
        title: 'Build Your First MCP Server in 10 Minutes',
        channel: '@devstackdaily',
        views: '142K',
        vph: '890 VPH',
        multiplier: '8.4× Outlier',
        styleId: 'split-proof',
        hookText: 'MCP IN 10 MIN',
        badge: 'FAST BUILD',
        whyItWins: 'Before/after split framing creates instant curiosity at small size.',
        scores: { overall: 89, contrast: 90, face: 84, textSize: 91, clutter: 88 },
        estCtr: 7.1
      },
      {
        id: 'win-3',
        title: 'Why I Ditched Cloud AI APIs on My M4 Mac',
        channel: '@siliconlab',
        views: '194K',
        vph: '980 VPH',
        multiplier: '9.2× Outlier',
        styleId: 'face-metric',
        hookText: '$0/MO API BILL',
        badge: 'SAVE $400',
        whyItWins: 'Close reaction shot + bold dollar metric beats generic logos.',
        scores: { overall: 91, contrast: 89, face: 95, textSize: 90, clutter: 87 },
        estCtr: 7.3
      },
      {
        id: 'win-4',
        title: 'Claude Code Workflow Rules That Cut Bugs in Half',
        channel: '@buildwithsam',
        views: '116K',
        vph: '740 VPH',
        multiplier: '6.8× Outlier',
        styleId: 'minimal-bold',
        hookText: '50% FEWER BUGS',
        badge: 'PRO RULES',
        whyItWins: 'Minimal background leaves zero clutter at 168px sidebar width.',
        scores: { overall: 88, contrast: 92, face: 78, textSize: 93, clutter: 94 },
        estCtr: 6.9
      },
      {
        id: 'win-5',
        title: 'Ollama vs Cursor Agent: Real 100-File Benchmark',
        channel: '@promptcraft',
        views: '158K',
        vph: '820 VPH',
        multiplier: '7.6× Outlier',
        styleId: 'split-proof',
        hookText: '100 FILES TEST',
        badge: 'BENCHMARK',
        whyItWins: 'Dashed VS divider signals an objective head-to-head result.',
        scores: { overall: 87, contrast: 88, face: 80, textSize: 89, clutter: 86 },
        estCtr: 6.8
      },
      {
        id: 'win-6',
        title: 'Stop Overcomplicating Your AI Agent Stack',
        channel: '@indiecoders',
        views: '104K',
        vph: '660 VPH',
        multiplier: '5.9× Outlier',
        styleId: 'face-metric',
        hookText: 'ONE CLEAN STACK',
        badge: 'NO BLOAT',
        whyItWins: 'High-contrast portrait + 3 short words stays legible on Shorts.',
        scores: { overall: 86, contrast: 86, face: 92, textSize: 85, clutter: 84 },
        estCtr: 6.6
      }
    ];

    const tokens = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    return rawWinners
      .map((w) => {
        const hay = `${w.title} ${w.hookText} ${w.styleId}`.toLowerCase();
        const hits = tokens.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0);
        return {
          ...w,
          relevance: hits,
          imageUrl: this.buildThumbnailSvgDataUrl({
            hookText: w.hookText,
            badge: w.badge,
            styleId: w.styleId,
            iteration: 1,
            adjustments: { contrastBoost: 1 }
          })
        };
      })
      .sort((a, b) => b.relevance - a.relevance || b.scores.overall - a.scores.overall);
  }
};

export const ImageProvider = {
  async generateThumbnail(prompt, options = {}) {
    const styleId = options.styleId || 'tech-contrast';
    const hookText = options.hookText || ThumbnailsAdapter.deriveHookText(prompt);
    const mode = options.mode === 'refine' ? 'refine' : 'generate';
    const instruction = options.instruction || '';
    const iteration = Number(options.iteration || 1);
    const adjustments = options.adjustments || {};
    const cacheKey = `img:${mode}:${styleId}:${prompt}:${hookText}:${instruction}:${iteration}:${JSON.stringify(adjustments)}`;

    return cachedRequest(cacheKey, async () => {
      try {
        const res = await fetch('/api/image/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            title: options.title || prompt,
            hookText,
            styleId,
            mode,
            instruction,
            iteration,
            adjustments,
            demoMode: state.demoMode
          })
        });
        if (res.ok) {
          return res.json();
        }
      } catch {
        // Fallback to local adapter if server is unavailable
      }
      const scored = ThumbnailsAdapter.scoreFromAdjustments(styleId, adjustments);
      return {
        mode: 'Demo Mode',
        model: state.providers.image.model,
        prompt,
        hookText,
        styleId,
        adjustments,
        imageUrl: ThumbnailsAdapter.buildThumbnailSvgDataUrl({
          hookText,
          styleId,
          iteration,
          adjustments
        }),
        ...scored
      };
    });
  },

  async scoreUploadedImage(dataUrl, fileName = 'Uploaded Thumbnail') {
    const fallback = () => {
      const scored = ThumbnailsAdapter.buildFixesForScores({ contrast: 64, face: 58, textSize: 62, clutter: 60 });
      return {
        id: `thumb-up-${Date.now()}`,
        versionLabel: 'Upload',
        source: 'upload',
        title: fileName,
        prompt: fileName,
        hookText: ThumbnailsAdapter.deriveHookText(fileName),
        styleId: 'tech-contrast',
        adjustments: { contrastBoost: 0, faceZoom: 0, textScale: 0, declutter: 0 },
        imageUrl: dataUrl,
        ...scored
      };
    };

    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });
      const w = 160;
      const h = 90;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return fallback();
      ctx.drawImage(img, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);

      const lums = [];
      let focalContrast = 0;
      let highContrastBand = 0;
      let edgeNoise = 0;

      for (let y = 0; y < h; y++) {
        let rowSharp = 0;
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          lums.push(lum);
          if (x > 0) {
            const pi = (y * w + x - 1) * 4;
            const plum = 0.2126 * data[pi] + 0.7152 * data[pi + 1] + 0.0722 * data[pi + 2];
            const diff = Math.abs(lum - plum);
            if (diff > 32) {
              rowSharp += 1;
              edgeNoise += 1;
            }
            if (x > w * 0.25 && x < w * 0.85 && y > h * 0.18 && y < h * 0.78 && diff > 24) {
              focalContrast += 1;
            }
          }
        }
        if (rowSharp > 10) highContrastBand += 1;
      }

      const sorted = [...lums].sort((a, b) => a - b);
      const p5 = sorted[Math.floor(sorted.length * 0.05)] || 0;
      const p95 = sorted[Math.floor(sorted.length * 0.95)] || 0;
      const spread = p95 - p5;

      const contrast = clampThumbScore(45 + (spread / 230) * 50);
      const face = clampThumbScore(44 + Math.min(52, (focalContrast / (w * h * 0.08)) * 45));
      const textSize = clampThumbScore(46 + Math.min(50, (highContrastBand / (h * 0.5)) * 44));
      const clutterRatio = edgeNoise / (w * h);
      const clutter = clampThumbScore(96 - Math.max(0, (clutterRatio - 0.14) * 180));

      const scored = ThumbnailsAdapter.buildFixesForScores({ contrast, face, textSize, clutter });
      return {
        id: `thumb-up-${Date.now()}`,
        versionLabel: 'Upload',
        source: 'upload',
        title: fileName,
        prompt: fileName,
        hookText: ThumbnailsAdapter.deriveHookText(fileName),
        styleId: 'tech-contrast',
        adjustments: { contrastBoost: 0, faceZoom: 0, textScale: 0, declutter: 0 },
        imageUrl: dataUrl,
        ...scored
      };
    } catch {
      return fallback();
    }
  },

  async refineUploadedCanvas(base, { refineKey = '', instruction = '' } = {}) {
    const nextAdj = {
      ...(base.adjustments || { contrastBoost: 0, faceZoom: 0, textScale: 0, declutter: 0 })
    };
    const inst = String(instruction || '').toLowerCase();
    if (refineKey && refineKey in nextAdj) nextAdj[refineKey] += 1;
    if (/contrast|pop|bright/.test(inst)) nextAdj.contrastBoost += 1;
    if (/face|zoom|crop/.test(inst)) nextAdj.faceZoom += 1;
    if (/text|bigger|font/.test(inst)) nextAdj.textScale += 1;
    if (/clean|declutter|simple/.test(inst)) nextAdj.declutter += 1;
    if (!refineKey && !inst) nextAdj.contrastBoost += 1;

    let refinedUrl = base.imageUrl;
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = base.imageUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const zoom = 1 + Math.min(nextAdj.faceZoom, 3) * 0.1;
        const cPct = 100 + Math.min(nextAdj.contrastBoost, 3) * 14;
        const sPct = 100 + Math.min(nextAdj.contrastBoost, 3) * 10;
        ctx.filter = `contrast(${cPct}%) saturate(${sPct}%)`;
        const dw = 1280 * zoom;
        const dh = 720 * zoom;
        const dx = -(dw - 1280) * 0.65;
        const dy = -(dh - 720) * 0.35;
        ctx.drawImage(img, dx, dy, dw, dh);
        ctx.filter = 'none';

        if (nextAdj.declutter > 0) {
          const grad = ctx.createRadialGradient(840, 360, 180, 640, 360, 820);
          grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
          grad.addColorStop(1, `rgba(11, 16, 32, ${Math.min(0.65, nextAdj.declutter * 0.25)})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 1280, 720);
        }

        if (nextAdj.textScale > 0) {
          const hook = base.hookText || 'HIGH CTR FIX';
          ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
          ctx.fillRect(54, 480, Math.min(720, hook.length * 46 + 60), 142);
          ctx.fillStyle = '#34d399';
          ctx.font = '800 84px Plus Jakarta Sans, sans-serif';
          ctx.fillText(hook, 78, 578);
        }
        refinedUrl = canvas.toDataURL('image/png');
      }
    } catch {
      // keep existing imageUrl if canvas export blocked
    }

    const baseScores = base.scores || { contrast: 60, face: 58, textSize: 60, clutter: 58 };
    const scored = ThumbnailsAdapter.buildFixesForScores({
      contrast: baseScores.contrast + (nextAdj.contrastBoost - (base.adjustments?.contrastBoost || 0)) * 12,
      face: baseScores.face + (nextAdj.faceZoom - (base.adjustments?.faceZoom || 0)) * 12,
      textSize: baseScores.textSize + (nextAdj.textScale - (base.adjustments?.textScale || 0)) * 12,
      clutter: baseScores.clutter + (nextAdj.declutter - (base.adjustments?.declutter || 0)) * 12
    });
    return {
      ...base,
      source: 'upload',
      adjustments: nextAdj,
      imageUrl: refinedUrl,
      ...scored
    };
  },

  async refineThumbnail({ base, instruction = '', refineKey = '', iteration = 2 }) {
    if (base?.source === 'upload' && !String(base.imageUrl || '').startsWith('data:image/svg+xml')) {
      return this.refineUploadedCanvas(base, { refineKey, instruction });
    }
    const nextAdj = {
      ...(base?.adjustments || { contrastBoost: 0, faceZoom: 0, textScale: 0, declutter: 0 })
    };
    if (refineKey && refineKey in nextAdj) nextAdj[refineKey] += 1;
    const inst = String(instruction || '').toLowerCase();
    if (/contrast|pop|bright|glow/.test(inst)) nextAdj.contrastBoost += 1;
    if (/face|zoom|closer|crop/.test(inst)) nextAdj.faceZoom += 1;
    if (/text|bigger|font|title/.test(inst)) nextAdj.textScale += 1;
    if (/clean|declutter|simple|minimal/.test(inst)) nextAdj.declutter += 1;
    if (!refineKey && !inst) nextAdj.contrastBoost += 1;

    return this.generateThumbnail(base?.prompt || base?.title || 'AI coding workflow thumbnail', {
      title: base?.title || base?.prompt,
      hookText: base?.hookText,
      styleId: base?.styleId || 'tech-contrast',
      mode: 'refine',
      instruction,
      iteration,
      adjustments: nextAdj
    });
  }
};

function clampTitleScore(n) {
  return Math.max(0, Math.min(99, Math.round(Number(n) || 0)));
}

const TITLE_POWER_WORDS = new Set([
  'build', 'replaced', 'stop', 'zero', 'free', 'real', 'fast', 'secret', 'mistakes',
  'rules', 'cut', 'tested', 'benchmark', 'simple', 'actually', 'proven', 'exact',
  'best', 'why', 'how', 'guide', 'workflow', 'minutes', 'min', 'hours', 'step-by-step',
  'local', 'offline', 'crushes', 'overkill', 'flaw', 'fix', 'fixed', 'saves', 'beat',
  'beats', 'only', 'wrong', 'switches', 'switching', 'shipped', 'boilerplate', 'hidden'
]);

const TITLE_CURIOSITY_MARKERS = [
  'vs', 'instead', 'without', 'stop', 'replaced', 'ditched', 'actually', 'wrong',
  'truth', 'why', 'tested', 'real', 'only 1', 'miss this', 'flaw', 'hidden', 'secret',
  'overkill', 'finally', 'can ', 'dont ', "don't "
];

const TITLE_CASE_MAP = {
  mcp: 'MCP',
  ai: 'AI',
  llm: 'LLM',
  llms: 'LLMs',
  api: 'API',
  apis: 'APIs',
  m4: 'M4',
  m3: 'M3',
  m2: 'M2',
  m1: 'M1',
  ctr: 'CTR',
  seo: 'SEO',
  vph: 'VPH',
  pr: 'PR',
  prs: 'PRs',
  cli: 'CLI',
  ide: 'IDE',
  rag: 'RAG',
  sql: 'SQL',
  db: 'DB',
  ui: 'UI',
  ux: 'UX',
  json: 'JSON',
  sdk: 'SDK',
  gpu: 'GPU',
  gpus: 'GPUs',
  vram: 'VRAM',
  ram: 'RAM',
  cpu: 'CPU',
  rest: 'REST',
  http: 'HTTP',
  https: 'HTTPS',
  claude: 'Claude',
  'claude.md': 'CLAUDE.md',
  cursor: 'Cursor',
  ollama: 'Ollama',
  qwen: 'Qwen',
  gemini: 'Gemini',
  openai: 'OpenAI',
  github: 'GitHub',
  postgres: 'Postgres',
  python: 'Python',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  mac: 'Mac',
  youtube: 'YouTube'
};

const TITLE_MINOR_WORDS = new Set(['in', 'to', 'for', 'of', 'on', 'a', 'an', 'the', 'with', 'vs', 'and', 'or', 'at', 'by']);

function formatTitleTerm(raw = '') {
  return String(raw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word, idx) => {
      const m = word.match(/^([^a-zA-Z0-9.]*)([a-zA-Z0-9.]+)([^a-zA-Z0-9.]*)$/);
      if (!m) return word;
      const [, pre, core, post] = m;
      const low = core.toLowerCase();
      if (TITLE_CASE_MAP[low]) return `${pre}${TITLE_CASE_MAP[low]}${post}`;
      if (idx > 0 && TITLE_MINOR_WORDS.has(low)) return `${pre}${low}${post}`;
      return `${pre}${low.charAt(0).toUpperCase()}${low.slice(1)}${post}`;
    })
    .join(' ');
}

function normalizeTitleAcronyms(title = '') {
  return String(title || '').replace(/\b(mcp|ai|llms?|apis?|m[1-4]|ctr|seo|vph|prs?|cli|ide|rag|sql|db|ui|ux|json|sdk|gpus?|vram|ram|cpu|rest|https?|claude(?:\.md)?|cursor|ollama|qwen|gemini|openai|github|postgres|python|typescript|javascript|youtube)\b/gi, (match) => {
    const mapped = TITLE_CASE_MAP[match.toLowerCase()];
    return mapped || match;
  });
}

function extractNaturalSubject(topic = '', keyword = '') {
  const source = String(keyword || topic || 'MCP Server').trim();
  const stripped = source
    .replace(/^(how to|guide to)\s+/i, '')
    .replace(/\b(tutorial|guide|explained|course|setup guide|walkthrough)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return formatTitleTerm(stripped || source);
}

export const TitlesAdapter = {
  TOPIC_PRESETS: [
    { topic: 'MCP Server Tutorial', keyword: 'mcp server tutorial' },
    { topic: 'Local AI Coding Agents', keyword: 'local ai coding agents' },
    { topic: 'Claude Code Workflow', keyword: 'claude code workflow' },
    { topic: 'M4 Mac AI Benchmark', keyword: 'm4 mac local llm' }
  ],
  ANGLES: ['All', 'How-To', 'Curiosity', 'Benchmark', 'Contrarian'],

  scoreTitle(rawTitle = '', targetKeyword = '') {
    const title = String(rawTitle || '').trim();
    const charCount = title.length;
    if (!title) {
      return {
        title: '',
        charCount: 0,
        score: 0,
        estCtr: 2.5,
        mobileTruncated: false,
        lengthStatus: 'Empty',
        verdict: { status: 'problem', text: 'Enter Title' },
        breakdown: { length: 0, power: 0, keyword: 0, curiosity: 0 },
        weakestKey: 'length',
        tip: 'Type a 40–60 character title to see live score feedback.'
      };
    }

    // 1. Length score (sweet spot 40-60 chars before mobile truncation)
    let lengthScore = 44;
    let lengthStatus = 'Too Short';
    if (charCount >= 42 && charCount <= 58) {
      lengthScore = 98;
      lengthStatus = 'Optimal';
    } else if (charCount >= 38 && charCount <= 60) {
      lengthScore = 93;
      lengthStatus = 'Optimal';
    } else if (charCount >= 30 && charCount <= 37) {
      lengthScore = 78;
      lengthStatus = 'Slightly Short';
    } else if (charCount >= 61 && charCount <= 68) {
      lengthScore = 74;
      lengthStatus = 'Truncates at 60c';
    } else if (charCount >= 20 && charCount <= 29) {
      lengthScore = 58;
      lengthStatus = 'Short';
    } else if (charCount >= 69 && charCount <= 80) {
      lengthScore = 56;
      lengthStatus = 'Truncates at 60c';
    } else if (charCount > 80) {
      lengthScore = 36;
      lengthStatus = 'Too Long';
    }

    // 2. Power & Specificity score
    const words = title.toLowerCase().replace(/[^a-z0-9\-\s]/g, ' ').split(/\s+/).filter(Boolean);
    const powerHits = words.filter((w) => TITLE_POWER_WORDS.has(w)).length;
    const hasNumber = /\d/.test(title);
    const hasSymbolStat = /[%$×]/.test(title);
    const letters = title.replace(/[^a-zA-Z]/g, '');
    const upperCount = (title.match(/[A-Z]/g) || []).length;
    const upperRatio = letters.length ? upperCount / letters.length : 0;
    let powerScore = 52 + Math.min(30, powerHits * 11) + (hasNumber ? 12 : 0) + (hasSymbolStat ? 6 : 0);
    if (upperRatio > 0.48 && letters.length > 10) powerScore -= 18;
    powerScore = clampTitleScore(powerScore);

    // 3. Keyword match & front-load score
    const kwNorm = String(targetKeyword || '').trim().toLowerCase();
    const subjectNorm = kwNorm
      .replace(/^(how to|guide to)\s+/i, '')
      .replace(/\b(tutorial|guide|explained|course|setup guide|walkthrough)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const titleLower = title.toLowerCase();
    let keywordScore = 76;
    if (kwNorm) {
      const exactIdx = titleLower.indexOf(kwNorm);
      const subjIdx = subjectNorm ? titleLower.indexOf(subjectNorm) : -1;
      if ((exactIdx !== -1 && exactIdx <= 24) || (subjIdx !== -1 && subjIdx <= 28)) {
        keywordScore = 97;
      } else if (exactIdx !== -1 || subjIdx !== -1) {
        keywordScore = 88;
      } else {
        const kwTokens = (subjectNorm || kwNorm).split(/\s+/).filter((t) => t.length > 1);
        const hits = kwTokens.filter((t) => titleLower.includes(t));
        const ratio = kwTokens.length ? hits.length / kwTokens.length : 0;
        const firstHit = hits.length ? titleLower.indexOf(hits[0]) : 99;
        keywordScore = Math.round(30 + ratio * 56 + (firstHit <= 25 && ratio >= 0.5 ? 8 : 0));
      }
    } else {
      keywordScore = words.length >= 4 ? 82 : 66;
    }
    keywordScore = clampTitleScore(keywordScore);

    // 4. Curiosity & Hook tension score
    let curiosityScore = 50;
    const markerHits = TITLE_CURIOSITY_MARKERS.filter((m) => titleLower.includes(m)).length;
    curiosityScore += Math.min(26, markerHits * 13);
    if (/(\([^)]+\)|\[[^\]]+\]|:\s|—|\?)/.test(title)) curiosityScore += 14;
    if (/\b(i built|i replaced|i tested|i cut|my )\b/i.test(title)) curiosityScore += 12;
    if (hasNumber) curiosityScore += 6;
    curiosityScore = clampTitleScore(curiosityScore);

    const score = clampTitleScore((lengthScore + powerScore + keywordScore + curiosityScore) / 4);
    const estCtr = Number(Math.max(2.5, Math.min(8.9, 3.6 + (score - 45) * 0.075)).toFixed(1));
    const verdict =
      score >= 90
        ? { status: 'good', text: 'Strong' }
        : score >= 75
          ? { status: 'fix', text: 'Good' }
          : { status: 'problem', text: 'Weak' };

    const dims = [
      { key: 'length', val: lengthScore },
      { key: 'power', val: powerScore },
      { key: 'keyword', val: keywordScore },
      { key: 'curiosity', val: curiosityScore }
    ];
    dims.sort((a, b) => a.val - b.val);
    const weakestKey = dims[0].key;

    let tip = 'Strong hook, ideal length, and front-loaded keyword.';
    if (dims[0].val < 84) {
      if (weakestKey === 'length') {
        tip = charCount > 60
          ? 'Trim past 60 chars so mobile feeds never truncate.'
          : 'Expand to 42–58 chars with a clear payoff.';
      } else if (weakestKey === 'keyword') {
        tip = kwNorm
          ? `Fit "${extractNaturalSubject(targetKeyword, targetKeyword)}" near the start.`
          : 'Add a specific topic keyword near the start.';
      } else if (weakestKey === 'power') {
        tip = 'Add a concrete number or strong verb like "Cut" or "Tested".';
      } else {
        tip = /[()[\]]/.test(title)
          ? 'Add tension or contrast like "Stop" or "Only 1 Held Up".'
          : 'Add contrast or payoff brackets like "(Zero Boilerplate)".';
      }
    }

    return {
      title,
      charCount,
      score,
      estCtr,
      mobileTruncated: charCount > 60,
      lengthStatus,
      verdict,
      breakdown: {
        length: lengthScore,
        power: powerScore,
        keyword: keywordScore,
        curiosity: curiosityScore
      },
      weakestKey,
      tip
    };
  },

  applyQuickFix(rawTitle = '', targetKeyword = '') {
    let next = String(rawTitle || '').trim() || `${extractNaturalSubject('', targetKeyword || 'Local AI Agent')} Guide`;
    const analysis = this.scoreTitle(next, targetKeyword);
    const dim = analysis.weakestKey;

    if (dim === 'keyword' && targetKeyword.trim()) {
      const subject = extractNaturalSubject(targetKeyword, targetKeyword);
      if (!next.toLowerCase().includes(subject.toLowerCase())) {
        next = `${subject}: ${next}`;
      }
    } else if (dim === 'power') {
      if (!/\d/.test(next)) {
        next = `${next} in 10 Minutes`;
      } else {
        next = `Tested: ${next}`;
      }
    } else if (dim === 'curiosity') {
      if (!/[():—?]/.test(next)) {
        next = `${next} (Zero Boilerplate)`;
      } else {
        next = `Why ${next.replace(/^how to\s+/i, '')}`;
      }
    }

    next = normalizeTitleAcronyms(next);

    if (next.length > 60) {
      const clipped = next.slice(0, 58).replace(/\s+\S*$/, '').trim();
      next = clipped.length >= 34 ? clipped : next.slice(0, 58).trim();
    } else if (next.length < 40 && !next.includes('(')) {
      next = `${next} (Step-by-Step)`;
    }

    const labels = {
      length: 'Title Length',
      power: 'Power Words',
      keyword: 'Keyword Placement',
      curiosity: 'Curiosity Hook'
    };

    return {
      title: next,
      fixedDimension: labels[dim] || 'Title',
      summary: `Improved ${labels[dim] || 'title'} (${next.length} chars).`
    };
  },

  generateFallbackTitles(topic = 'MCP Server Tutorial', keyword = '', seed = 0) {
    const cleanTopic = formatTitleTerm(String(topic || 'MCP Server').trim() || 'MCP Server');
    const focus = extractNaturalSubject(cleanTopic, keyword).slice(0, 28);
    const pool = [
      { title: `Build a Clean ${focus} in 10 Minutes (Zero Fluff)`, angle: 'How-To' },
      { title: `I Tested 5 ${focus} Setups — Only 1 Held Up`, angle: 'Benchmark' },
      { title: `Stop Overcomplicating ${focus} — Use This Stack`, angle: 'Contrarian' },
      { title: `Why Top Engineers Are Switching to ${focus}`, angle: 'Curiosity' },
      { title: `${focus} vs Old Workflows: 24-Hour Speed Test`, angle: 'Benchmark' },
      { title: `How I Cut Latency 60% With ${focus}`, angle: 'How-To' },
      { title: `7 Hidden ${focus} Mistakes Costing You Hours`, angle: 'Curiosity' },
      { title: `You Don't Need Paid APIs for ${focus} Anymore`, angle: 'Contrarian' },
      { title: `The Exact ${focus} Stack I Run in Production`, angle: 'How-To' },
      { title: `I Replaced My Old Stack With ${focus} (Results)`, angle: 'Curiosity' },
      { title: `${focus} Benchmark: 100 Real Tasks Compared`, angle: 'Benchmark' },
      { title: `Most ${focus} Builds Skip This Critical Step`, angle: 'Contrarian' }
    ];
    const offset = (Math.max(0, Number(seed || 0)) * 3) % pool.length;
    const titles = Array.from({ length: 10 }, (_, idx) => {
      const item = pool[(idx + offset) % pool.length];
      return { title: normalizeTitleAcronyms(item.title.slice(0, 64)), angle: item.angle };
    });
    return {
      mode: 'Demo Mode',
      headline: `10 AI titles for "${cleanTopic}"`,
      titles
    };
  },

  enrichTitles(rawTitles = [], targetKeyword = '') {
    return rawTitles
      .map((item, idx) => {
        const raw = typeof item === 'string' ? item : item?.title || '';
        const text = normalizeTitleAcronyms(raw);
        const angle = item?.angle || ['How-To', 'Curiosity', 'Benchmark', 'Contrarian'][idx % 4];
        const scored = this.scoreTitle(text, targetKeyword);
        return {
          id: `title-${idx + 1}`,
          angle,
          ...scored
        };
      })
      .filter((t) => t.title)
      .sort((a, b) => b.score - a.score);
  },

  buildAbComparison(variants = [], targetKeyword = '') {
    const evaluated = variants.map((v, idx) => {
      const slot = v.slot || String.fromCharCode(65 + idx);
      const scored = this.scoreTitle(v.title || '', targetKeyword);
      return {
        id: v.id || `ab-${slot.toLowerCase()}`,
        slot,
        ...scored
      };
    });
    if (!evaluated.length) {
      return { variants: [], winnerId: null, scoreLead: 0, ctrLead: 0, dimBest: {}, hypothesis: '' };
    }
    const sorted = [...evaluated].sort((a, b) => b.score - a.score);
    const winner = sorted[0];
    const runnerUp = sorted[1] || winner;
    const scoreLead = Math.max(0, winner.score - runnerUp.score);
    const ctrLead = Number(Math.max(0, winner.estCtr - runnerUp.estCtr).toFixed(1));

    const dimBest = {};
    for (const dim of ['length', 'power', 'keyword', 'curiosity']) {
      let bestVal = -1;
      let bestId = winner.id;
      for (const v of evaluated) {
        if ((v.breakdown[dim] || 0) > bestVal) {
          bestVal = v.breakdown[dim] || 0;
          bestId = v.id;
        }
      }
      dimBest[dim] = bestId;
    }

    const hypothesis =
      scoreLead > 0
        ? `Variant ${winner.slot} wins by +${scoreLead} pts on stronger hook clarity.`
        : 'Tied scores — test curiosity framing against direct how-to.';

    return {
      variants: evaluated,
      winnerId: winner.id,
      winnerSlot: winner.slot,
      scoreLead,
      ctrLead,
      dimBest,
      hypothesis
    };
  }
};

export const AnalyticsAdapter = {
  RANGES: [
    { id: '7d', label: '7D' },
    { id: '28d', label: '28D' },
    { id: '90d', label: '90D' },
    { id: '365d', label: '365D' }
  ],

  RPM_PRESETS: [
    { id: 'ai-tech', label: 'AI & Tech', longRpm: 10.2, shortsRpm: 0.09 },
    { id: 'software', label: 'Dev / SaaS', longRpm: 12.8, shortsRpm: 0.09 },
    { id: 'finance', label: 'Tech Finance', longRpm: 16.5, shortsRpm: 0.11 },
    { id: 'creator', label: 'Creator Edu', longRpm: 8.9, shortsRpm: 0.08 },
    { id: 'gaming', label: 'Gaming', longRpm: 3.4, shortsRpm: 0.05 }
  ],

  formatCompact(num) {
    const n = Number(num) || 0;
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
    if (abs >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    if (abs >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return Math.round(n).toLocaleString('en-US');
  },

  formatCurrency(num) {
    const n = Math.round(Number(num) || 0);
    return `$${n.toLocaleString('en-US')}`;
  },

  formatHours(num) {
    return `${this.formatCompact(num)} hrs`;
  },

  calculateEarnings({
    monthlyLongViews = 475000,
    longRpm = 10.2,
    monthlyShortsViews = 165000,
    shortsRpm = 0.09,
    monthlySponsors = 0,
    goalMonthly = 10000
  } = {}) {
    const lViews = Math.max(0, Number(monthlyLongViews) || 0);
    const lRpm = Math.max(0, Number(longRpm) || 0);
    const sViews = Math.max(0, Number(monthlyShortsViews) || 0);
    const sRpm = Math.max(0, Number(shortsRpm) || 0);
    const sponsors = Math.max(0, Number(monthlySponsors) || 0);
    const goal = Math.max(500, Number(goalMonthly) || 10000);

    const longFormAdSense = Math.round((lViews / 1000) * lRpm);
    const shortsAdSense = Math.round((sViews / 1000) * sRpm);
    const monthlyTotal = longFormAdSense + shortsAdSense + Math.round(sponsors);
    const annualTotal = monthlyTotal * 12;
    const dailyRate = Math.round(monthlyTotal / 30);
    const totalViews = lViews + sViews;
    const blendedRpm = totalViews > 0 ? Number((((longFormAdSense + shortsAdSense) / totalViews) * 1000).toFixed(2)) : 0;

    const denom = Math.max(1, monthlyTotal);
    const shortsPct = shortsAdSense > 0 ? Math.max(1, Math.round((shortsAdSense / denom) * 100)) : 0;
    const sponsorPct = sponsors > 0 ? Math.max(1, Math.round((sponsors / denom) * 100)) : 0;
    const longPct = Math.max(0, 100 - shortsPct - sponsorPct);

    const remainingFromAdSense = Math.max(0, goal - sponsors - shortsAdSense);
    const viewsForGoal = lRpm > 0 ? Math.round((remainingFromAdSense / lRpm) * 1000) : 0;

    return {
      longFormAdSense,
      shortsAdSense,
      sponsors: Math.round(sponsors),
      monthlyTotal,
      annualTotal,
      dailyRate,
      blendedRpm,
      shares: { longPct, shortsPct, sponsorPct },
      viewsForGoal
    };
  },

  getFallbackAnalytics(range = '28d') {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const slots = ['6–9a', '9–12p', '12–3p', '3–6p', '6–9p', '9–12a'];
    const matrix = days.map((day, dIdx) =>
      slots.map((slot, sIdx) => ({
        day,
        slot,
        dayIdx: dIdx,
        slotIdx: sIdx,
        score: dIdx === 3 && sIdx === 2 ? 98 : 60 + ((dIdx * 5 + sIdx * 7) % 30),
        level: dIdx === 3 && sIdx === 2 ? 5 : 3,
        velocityLift: '+24%',
        bestFormat: sIdx === 2 || sIdx === 3 ? 'Long-form' : 'Shorts'
      }))
    );

    return {
      mode: 'Demo Mode',
      range,
      rangeLabel: range === '7d' ? 'Last 7 days' : 'Last 28 days',
      channel: {
        handle: '@creatorlab',
        totalSubscribers: 41280,
        avgLongRpm: 10.2,
        avgShortsRpm: 0.09,
        benchmarkCtr: 5.2,
        benchmarkRetention: 49.0
      },
      summary: {
        views: 642800,
        viewsDelta: '+19.6% vs 28d',
        watchTimeHours: 74600,
        watchDelta: '+17.2% vs 28d',
        subscribersNet: 4320,
        subscribersGained: 4890,
        subscribersLost: 570,
        subsDelta: '+15.4% vs 28d',
        ctr: 6.3,
        ctrDelta: '+0.7% vs 28d',
        avgViewDurationLabel: '07:49',
        avdDelta: '+18s vs 28d',
        retentionPct: 54.8,
        retentionDelta: '+1.6% vs 28d',
        estimatedRevenue: 4860,
        revenueDelta: '+18.9% vs 28d',
        blendedRpm: 7.56
      },
      trends: {
        labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'],
        views: [134000, 151300, 167600, 189900],
        watchTime: [15550, 17570, 19450, 22030],
        subscribers: [855, 1005, 1155, 1305],
        ctr: [5.7, 6.0, 6.2, 6.3],
        retention: [53.2, 54.0, 54.6, 54.8],
        revenue: [1013, 1143, 1267, 1437]
      },
      trafficSources: [
        { id: 'browse', name: 'Browse Features', sharePct: 42, views: 269976, ctr: 7.1, retentionPct: 57.4 },
        { id: 'search', name: 'YouTube Search', sharePct: 26, views: 167128, ctr: 6.6, retentionPct: 61.2 },
        { id: 'suggested', name: 'Suggested Videos', sharePct: 18, views: 115704, ctr: 5.4, retentionPct: 49.6 },
        { id: 'shorts', name: 'Shorts Feed', sharePct: 10, views: 64280, ctr: 4.9, retentionPct: 81.5 },
        { id: 'external', name: 'External & Direct', sharePct: 4, views: 25712, ctr: 6.8, retentionPct: 53.0 }
      ],
      retentionCurve: {
        labels: ['0:00', '0:30', '2:00', '4:00', '6:00', '8:00', '10:00', '12:00', '14:00'],
        channel: [100, 76, 67, 58, 55, 51, 45, 38, 31],
        benchmark: [100, 68, 56, 48, 43, 39, 34, 28, 22],
        hook30s: 76,
        midHold: 58,
        endHold: 31,
        dipIndex: 3,
        note: '76% 30s hook beats 68% niche benchmark; slight dip at 04:00 setup.'
      },
      heatmap: {
        days,
        slots,
        matrix,
        topSlots: [{ day: 'Thu', slot: '12–3p', score: 98, velocityLift: '+34%', bestFormat: 'Long-form' }]
      },
      videos: [
        {
          id: 'vid-local-agents',
          seoVideoId: 'vid-local-agents',
          title: 'Local AI Coding Agents: I Replaced Cloud Copilots in 15 Min',
          targetKeyword: 'local ai coding agents',
          hookText: '100% LOCAL AI',
          format: 'Long-form',
          publishedAgo: '14 days ago',
          duration: '15:30',
          gradient: 'linear-gradient(135deg, #1e293b, #334155)',
          views: 218000,
          watchTimeHours: 29200,
          ctr: 7.4,
          ctrDelta: '+2.2%',
          retentionPct: 58.6,
          avgViewDuration: '09:05',
          subsGained: 1840,
          subsPer1k: 8.4,
          rpm: 11.4,
          estRevenue: 2485,
          estRevenueLow: 2087,
          estRevenueHigh: 2932,
          verdict: 'good',
          verdictText: '10.9× Outlier',
          retentionPoints: [100, 81, 72, 66, 62, 58, 53, 45, 36],
          dipIndex: 2,
          dipNote: 'Strong 81% 30s hook.',
          trafficSplit: [{ label: 'Browse Features', pct: 48 }, { label: 'YouTube Search', pct: 25 }],
          avgWatchBeforeSub: '06:42',
          subSourceSplit: [{ label: 'Video Watch Page', pct: 68 }, { label: 'End Screen Subscribe', pct: 19 }]
        },
        {
          id: 'vid-mcp-guide',
          seoVideoId: 'vid-mcp-guide',
          title: 'MCP Server Guide',
          targetKeyword: 'mcp server tutorial',
          hookText: 'MCP GUIDE',
          format: 'Long-form',
          publishedAgo: '5 days ago',
          duration: '12:18',
          gradient: 'linear-gradient(135deg, #1e1b4b, #312e81)',
          views: 32400,
          watchTimeHours: 3680,
          ctr: 3.4,
          ctrDelta: '-1.8%',
          retentionPct: 48.2,
          avgViewDuration: '05:55',
          subsGained: 190,
          subsPer1k: 5.9,
          rpm: 8.6,
          estRevenue: 279,
          estRevenueLow: 234,
          estRevenueHigh: 329,
          verdict: 'fix',
          verdictText: 'Fix Title / CTR',
          retentionPoints: [100, 68, 56, 44, 47, 45, 41, 34, 24],
          dipIndex: 3,
          dipNote: '12-point drop at 04:00 setup.',
          trafficSplit: [{ label: 'YouTube Search', pct: 41 }, { label: 'Browse Features', pct: 31 }],
          avgWatchBeforeSub: '04:55',
          subSourceSplit: [{ label: 'Video Watch Page', pct: 62 }, { label: 'End Screen Subscribe', pct: 21 }]
        }
      ],
      subscribers: {
        who: {
          returningPct: 38,
          newPct: 62,
          repeatLift: '2.8×',
          topPersona: 'AI Engineers & Builders',
          personaShare: 54,
          geographies: [{ label: 'United States', pct: 44 }, { label: 'United Kingdom', pct: 12 }],
          ages: [{ label: '25–34 yrs', pct: 46 }, { label: '18–24 yrs', pct: 24 }],
          devices: [{ label: 'Desktop / Web', pct: 63 }, { label: 'Mobile App', pct: 29 }],
          interests: ['Local LLMs', 'MCP Servers', 'Claude Code']
        },
        when: {
          peakWindow: 'Thu 12–3p EST',
          peakMultiplier: '2.4×',
          first48hPct: 58,
          postPublishWindows: [
            { label: '0–24 hours', pct: 37 },
            { label: '24–48 hours', pct: 21 },
            { label: 'Days 3–7', pct: 24 },
            { label: 'Day 8+ Evergreen', pct: 18 }
          ],
          heatmap: {
            days,
            slots,
            matrix,
            topSlots: [{ day: 'Thu', slot: '12–3p', score: 96, velocityLift: '+32%', bestFormat: 'Long-form' }]
          }
        },
        sources: [
          { label: 'Video Watch Page', pct: 64 },
          { label: 'Shorts Feed', pct: 17 },
          { label: 'End Screens & Pinned Links', pct: 11 },
          { label: 'Channel Page', pct: 8 }
        ]
      }
    };
  }
};

export const CommentsAdapter = {
  VOICES: [
    { id: 'direct', label: 'Direct & Practical' },
    { id: 'friendly', label: 'Friendly Builder' },
    { id: 'concise', label: 'Short & Crisp' }
  ],

  computeInsights(comments = []) {
    const total = comments.length;
    const unanswered = comments.filter((c) => !c.answered).length;
    const answered = total - unanswered;
    const questions = comments.filter((c) => c.isQuestion).length;
    const unansweredQuestions = comments.filter((c) => !c.answered && c.isQuestion).length;
    const superfans = comments.filter((c) => c.isSuperfan).length;
    const positive = comments.filter((c) => c.sentiment === 'positive').length;
    const neutral = comments.filter((c) => c.sentiment === 'neutral').length;
    const critical = comments.filter((c) => c.sentiment === 'critical').length;
    const denom = Math.max(1, total);
    const positivePct = Math.round((positive / denom) * 100);
    const criticalPct = Math.round((critical / denom) * 100);
    const neutralPct = Math.max(0, 100 - positivePct - criticalPct);

    const topicMap = new Map();
    for (const c of comments) {
      const key = c.topic || 'General';
      if (!topicMap.has(key)) {
        topicMap.set(key, { topic: key, count: 0, unanswered: 0, positive: 0, critical: 0 });
      }
      const entry = topicMap.get(key);
      entry.count += 1;
      if (!c.answered) entry.unanswered += 1;
      if (c.sentiment === 'positive') entry.positive += 1;
      if (c.sentiment === 'critical') entry.critical += 1;
    }

    const topics = Array.from(topicMap.values())
      .map((t) => ({
        ...t,
        status: t.critical > 0 && t.critical >= t.positive ? 'fix' : t.positive >= t.critical ? 'good' : 'neutral'
      }))
      .sort((a, b) => b.count - a.count || b.unanswered - a.unanswered);

    const requests = comments
      .filter((c) => c.topic === 'Video Requests' || /follow-up|next|include|template|repo/i.test(c.text))
      .slice(0, 3);

    return {
      total,
      unanswered,
      answered,
      questions,
      unansweredQuestions,
      superfans,
      positive,
      neutral,
      critical,
      positivePct,
      neutralPct,
      criticalPct,
      topics,
      topTopic: topics[0] || { topic: 'MCP Setup', count: 0, unanswered: 0 },
      requests,
      topRequestKeyword: 'claude code git worktree'
    };
  },

  filterComments(comments = [], { filter = 'unanswered', videoId = 'all', sentiment = 'all', topic = 'all', query = '' } = {}) {
    const q = String(query || '').trim().toLowerCase();
    return comments
      .filter((c) => {
        if (filter === 'unanswered' && c.answered) return false;
        if (filter === 'questions' && (!c.isQuestion || c.answered)) return false;
        if (filter === 'superfans' && !c.isSuperfan) return false;
        if (filter === 'replied' && !c.answered) return false;
        if (videoId !== 'all' && c.videoId !== videoId) return false;
        if (sentiment !== 'all' && c.sentiment !== sentiment) return false;
        if (topic !== 'all' && c.topic !== topic) return false;
        if (q) {
          const hay = `${c.author} ${c.text} ${c.videoTitle} ${c.topic}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.answered !== b.answered) return a.answered ? 1 : -1;
        return (b.priority || 0) - (a.priority || 0);
      });
  },

  buildFallbackReply(comment, voice = 'direct', seed = 0) {
    const v = ['direct', 'friendly', 'concise'].includes(voice) ? voice : 'direct';
    const handle = comment?.author || '@viewer';
    if (seed === 0 && comment?.defaultDrafts?.[v]) {
      return {
        mode: 'Demo Mode',
        voice: v,
        toneLabel: this.VOICES.find((x) => x.id === v)?.label || 'Direct & Practical',
        reply: comment.defaultDrafts[v],
        text: comment.defaultDrafts[v]
      };
    }
    const variants = {
      direct: [
        `${handle} Starter config and exact commands are pinned in the description — test step 2 with absolute paths and let me know.`,
        `${handle} Appreciate the detail — queuing that up for a follow-up build with full repo links.`
      ],
      friendly: [
        `Great point ${handle}! Thanks for watching and building along — grab the linked config below and tell me how it runs.`,
        `Appreciate you ${handle}! Adding that exact setup to the upcoming walkthrough.`
      ],
      concise: [
        `${handle} Full config is pinned in the description — let me know if that clears it up!`,
        `Noted ${handle} — adding this to the upcoming build list.`
      ]
    };
    const pool = variants[v] || variants.direct;
    const reply = pool[Math.abs(Number(seed || 0)) % pool.length];
    return {
      mode: 'Demo Mode',
      voice: v,
      toneLabel: this.VOICES.find((x) => x.id === v)?.label || 'Direct & Practical',
      reply,
      text: reply
    };
  },

  getFallbackInbox() {
    const comments = [
      {
        id: 'cmt-1',
        parentId: 'cmt-1',
        author: '@devon_builds',
        initials: 'DB',
        avatarTone: 'accent',
        videoId: 'vid-mcp-guide',
        videoTitle: 'MCP Server Architecture in 10 Minutes',
        text: 'Followed your stdio setup at 04:12, but Claude Desktop throws ENOENT on uv. Should I use the absolute binary path?',
        publishedAt: '18m ago',
        likes: 42,
        isQuestion: true,
        isSuperfan: true,
        priorComments: 9,
        sentiment: 'neutral',
        topic: 'MCP Setup',
        priority: 98,
        answered: false,
        creatorReply: null,
        defaultDrafts: {
          direct: '@devon_builds Yes — GUI apps skip your shell PATH, so put the full `which uv` path in claude_desktop_config.json.',
          friendly: 'Great catch @devon_builds! GUI apps do not inherit shell PATH — drop your full `which uv` path in the config and it boots right up.',
          concise: 'Yes, use the full `which uv` binary path in claude_desktop_config.json.'
        }
      },
      {
        id: 'cmt-2',
        parentId: 'cmt-2',
        author: '@priya_ai',
        initials: 'PA',
        avatarTone: 'good',
        videoId: 'vid-local-agents',
        videoTitle: 'I Replaced My Coding Workflow With Local AI Agents',
        text: 'Running this on a 32GB M4 MacBook Pro. Should I pick Qwen 2.5 Coder 14B or 32B for multi-file tool calls?',
        publishedAt: '44m ago',
        likes: 31,
        isQuestion: true,
        isSuperfan: true,
        priorComments: 6,
        sentiment: 'positive',
        topic: 'Local LLMs',
        priority: 95,
        answered: false,
        creatorReply: null,
        defaultDrafts: {
          direct: '@priya_ai Stick with 14B Q4_K_M on 32GB — you get ~40 tok/s and room for a 16K context window without swap.',
          friendly: 'Awesome setup @priya_ai! 14B Q4_K_M is the sweet spot on 32GB so your IDE and Metal stay snappy.',
          concise: 'Use 14B Q4_K_M on 32GB for fast ~40 tok/s tool calls without memory swap.'
        }
      }
    ];
    return {
      mode: 'Demo Mode',
      channel: '@creatorlab',
      replyVelocityLift: '+19%',
      avgResponseTime: '42m avg',
      videos: [
        { id: 'vid-mcp-guide', title: 'MCP Server Architecture in 10 Minutes' },
        { id: 'vid-local-agents', title: 'I Replaced My Coding Workflow With Local AI Agents' }
      ],
      comments
    };
  }
};

export const {
  TodayPageAdapter,
  AnalyticsPageAdapter,
  SubscribersPageAdapter,
  EarningsPageAdapter,
  CommentsPageAdapter,
  VideoSeoPageAdapter,
  ChaptersPageAdapter,
  TranscriptsPageAdapter
} = createLivePageAdapters({
  YouTubeProvider,
  AnalyticsAdapter,
  CommentsAdapter,
  getProviderState,
  setRouteMode,
  getDemoMyVideos: () => structuredClone(MY_CHANNEL_VIDEOS)
});
