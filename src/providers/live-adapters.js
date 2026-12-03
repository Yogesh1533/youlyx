// Live Data Adapters for Youlyx (zero mock rows; all state keyed by active channel_id on server)
import { ProviderState, callLlmTask, fetchProviderStatus } from './index.js';

export function safeFixed(val, digits = 1, fallback = 'No data yet') {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return fallback;
  }
  return Number(val).toFixed(digits);
}

export function safeLocale(val, fallback = 'No data yet') {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return fallback;
  }
  return Number(val).toLocaleString('en-US');
}

export const AnalyticsAdapter = {
  currentRange: '28d',
  activeMetric: 'views',
  cache: new Map(),
  loading: false,
  inspectLoading: false,
  inspectedVideo: null,

  async fetchAnalytics(range = this.currentRange, { force = false } = {}) {
    this.currentRange = range;
    const chId = ProviderState.selectedChannelId || 'default';
    const key = `${chId}:${range}:live`;
    if (!force && this.cache.has(key)) {
      return this.cache.get(key);
    }

    this.loading = true;
    try {
      const res = await fetch(`/api/youtube/analytics?range=${encodeURIComponent(range)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.cache.set(key, data);
      await fetchProviderStatus();
      return data;
    } catch {
      return {
        mode: 'Disconnected',
        connected: false,
        range,
        channel: {},
        summary: {},
        daily: [],
        videos: [],
        trafficSources: [],
        geographies: [],
        devices: []
      };
    } finally {
      this.loading = false;
    }
  },

  async inspectVideo(videoId) {
    if (!videoId) return null;
    this.inspectLoading = true;
    try {
      const res = await fetch(`/api/youtube/video-inspect?videoId=${encodeURIComponent(videoId)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.inspectedVideo = data;
      await fetchProviderStatus();
      return data;
    } catch {
      this.inspectedVideo = null;
      return null;
    } finally {
      this.inspectLoading = false;
    }
  },

  formatCompact(num) {
    if (num === null || num === undefined || num === '' || Number.isNaN(Number(num))) {
      return 'No data yet';
    }
    const n = Number(num);
    if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return n.toLocaleString('en-US');
  },

  formatCurrency(num) {
    if (num === null || num === undefined || num === '' || Number.isNaN(Number(num))) {
      return 'No data yet';
    }
    const n = Number(num);
    return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
};

export const CompetitorIntelligenceAdapter = {
  competitors: [],
  loadedChannelId: '',
  loading: false,
  loadingHandle: false,
  validationError: '',

  async fetchCompetitors({ force = false } = {}) {
    const chId = ProviderState.selectedChannelId || '';
    if (!force && this.loadedChannelId === chId && this.competitors.length > 0) {
      return this.competitors;
    }
    this.loading = true;
    try {
      const res = await fetch('/api/youtube/competitors');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.competitors = Array.isArray(data.competitors) ? data.competitors : [];
      this.loadedChannelId = data.channelId || chId;
      return this.competitors;
    } catch {
      this.competitors = [];
      return [];
    } finally {
      this.loading = false;
    }
  },

  getSortedCompetitors() {
    return [...this.competitors].sort(
      (a, b) => (Number(b.subscribers ?? b.subs) || 0) - (Number(a.subscribers ?? a.subs) || 0)
    );
  },

  validateInput(rawInput) {
    const clean = String(rawInput || '').trim();
    if (!clean) {
      this.validationError = 'Enter a channel @handle.';
      return { ok: false, error: this.validationError };
    }
    this.validationError = '';
    return { ok: true, clean };
  },

  async addCompetitorLive(rawInput) {
    const check = this.validateInput(rawInput);
    if (!check.ok) return check;

    this.loadingHandle = true;
    this.validationError = '';
    try {
      const res = await fetch('/api/youtube/competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: check.clean })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        this.validationError = data?.error || `Channel ${check.clean} not found.`;
        return { ok: false, error: this.validationError };
      }
      this.competitors = Array.isArray(data.competitors) ? data.competitors : this.competitors;
      this.loadedChannelId = data.channelId || ProviderState.selectedChannelId;
      await fetchProviderStatus();
      return { ok: true, entry: data.entry };
    } catch {
      this.validationError = 'Could not reach YouTube API for handle lookup.';
      return { ok: false, error: this.validationError };
    } finally {
      this.loadingHandle = false;
    }
  },

  async removeCompetitor(competitorChannelId) {
    try {
      const res = await fetch('/api/youtube/competitors/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitorChannelId })
      });
      const data = await res.json();
      if (Array.isArray(data.competitors)) {
        this.competitors = data.competitors;
      } else {
        this.competitors = this.competitors.filter(
          (c) => c.competitorChannelId !== competitorChannelId && c.id !== competitorChannelId
        );
      }
    } catch {
      this.competitors = this.competitors.filter(
        (c) => c.competitorChannelId !== competitorChannelId && c.id !== competitorChannelId
      );
    }
  }
};

export const OutlierAndTrendingAdapter = {
  outliers: [],
  nicheCount: 0,
  outliersLoading: false,
  outliersLoadedChannelId: '',

  trending: [],
  trendingLoading: false,
  trendingLoadedKey: '',
  trendingCategoryId: '28',
  trendingRegionCode: 'US',
  trendingError: '',

  async fetchOutliers({ force = false } = {}) {
    const chId = ProviderState.selectedChannelId || '';
    if (!force && this.outliersLoadedChannelId === chId && this.outliers.length > 0) {
      return this.outliers;
    }
    this.outliersLoading = true;
    try {
      const res = await fetch(`/api/youtube/outliers${force ? '?force=1' : ''}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.outliers = Array.isArray(data.outliers) ? data.outliers : [];
      this.nicheCount = Number(data.nicheCount || 0);
      this.outliersLoadedChannelId = data.channelId || chId;
      await fetchProviderStatus();
      return this.outliers;
    } catch {
      this.outliers = [];
      return [];
    } finally {
      this.outliersLoading = false;
    }
  },

  async fetchTrending({ categoryId = '', regionCode = '', force = false } = {}) {
    const ch = ProviderState.selectedChannel;
    const chId = ProviderState.selectedChannelId || '';
    const profile = ch?.formatProfile || 'longform';
    const cat = categoryId || (profile === 'shorts' ? ch?.categoryId || '24' : '28');
    const reg = regionCode || ch?.regionCode || 'US';
    const key = `${chId}:${profile}:${cat}:${reg}`;

    if (!force && this.trendingLoadedKey === key && this.trending.length > 0) {
      return this.trending;
    }

    this.trendingLoading = true;
    this.trendingError = '';
    try {
      const qs = new URLSearchParams({ categoryId: cat, regionCode: reg });
      const res = await fetch(`/api/youtube/trending?${qs.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.trending = Array.isArray(data.items) ? data.items : [];
      this.trendingCategoryId = data.categoryId || cat;
      this.trendingRegionCode = data.regionCode || reg;
      this.trendingError = data.error || '';
      this.trendingLoadedKey = key;
      await fetchProviderStatus();
      return this.trending;
    } catch {
      this.trending = [];
      return [];
    } finally {
      this.trendingLoading = false;
    }
  },

  getOutliers() {
    return this.outliers;
  },

  getTrending() {
    return this.trending;
  }
};

export const SimilarChannelsAdapter = {
  channels: [],
  nicheCount: 0,
  loading: false,
  loadedChannelId: '',

  async fetchSimilarChannels({ force = false } = {}) {
    const chId = ProviderState.selectedChannelId || '';
    if (!force && this.loadedChannelId === chId && this.channels.length > 0) {
      return this.channels;
    }
    this.loading = true;
    try {
      const res = await fetch('/api/youtube/similar-channels');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.channels = Array.isArray(data.channels) ? data.channels : [];
      this.nicheCount = Number(data.nicheCount || 0);
      this.loadedChannelId = data.channelId || chId;
      await fetchProviderStatus();
      return this.channels;
    } catch {
      this.channels = [];
      return [];
    } finally {
      this.loading = false;
    }
  },

  getFiltered() {
    return this.channels;
  }
};

export const KeywordVolumeAdapter = {
  currentQuery: '',
  loading: false,
  error: '',
  searchListRemaining: 50,
  searchListCap: 50,
  currentResult: null,
  items: [],
  loadedChannelId: '',

  async fetchStoredKeywords({ force = false } = {}) {
    const chId = ProviderState.selectedChannelId || '';
    if (!force && this.loadedChannelId === chId && this.items.length > 0) {
      return this.items;
    }
    try {
      const res = await fetch('/api/youtube/keywords');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.items = Array.isArray(data.items) ? data.items : [];
      this.searchListRemaining = Number(data.searchListRemaining ?? 50);
      this.searchListCap = Number(data.searchListCap ?? 50);
      this.loadedChannelId = data.channelId || chId;
      if (!this.currentResult && this.items.length > 0) {
        this.currentResult = this.items[0];
      }
      return this.items;
    } catch {
      return [];
    }
  },

  async searchKeyword(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) {
      this.error = 'Enter a keyword first.';
      return null;
    }
    this.currentQuery = q;
    this.loading = true;
    this.error = '';
    try {
      const res = await fetch('/api/youtube/keywords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: q })
      });
      const data = await res.json();
      this.searchListRemaining = Number(data.searchListRemaining ?? this.searchListRemaining);
      this.searchListCap = Number(data.searchListCap ?? 50);
      if (Array.isArray(data.items)) {
        this.items = data.items;
      }
      if (!res.ok || !data.ok) {
        this.error = data.error || 'Keyword lookup failed.';
        return null;
      }
      this.currentResult = data.result;
      await fetchProviderStatus();
      return data.result;
    } catch {
      this.error = 'Unable to reach server for keyword analysis.';
      return null;
    } finally {
      this.loading = false;
    }
  }
};

export const DailyIdeasAdapter = {
  loading: false,
  error: '',
  model: '',
  ideas: [],
  loadedChannelId: '',

  async fetchIdeas({ force = false } = {}) {
    const chId = ProviderState.selectedChannelId || '';
    if (!force && this.loadedChannelId === chId && this.ideas.length > 0) {
      return this.ideas;
    }
    try {
      const res = await fetch('/api/youtube/ideas');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.ideas = Array.isArray(data.ideas) ? data.ideas : [];
      this.loadedChannelId = data.channelId || chId;
      return this.ideas;
    } catch {
      return [];
    }
  },

  getIdeas() {
    return this.ideas;
  },

  async generateIdeas() {
    this.loading = true;
    this.error = '';
    try {
      const res = await fetch('/api/youtube/ideas/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        this.error = data.error || 'Unable to generate daily ideas.';
        return this.ideas;
      }
      this.model = data.model || '';
      this.ideas = Array.isArray(data.ideas) ? data.ideas : [];
      this.loadedChannelId = ProviderState.selectedChannelId;
      await fetchProviderStatus();
      return this.ideas;
    } catch {
      this.error = 'Failed to reach server for Daily Ideas.';
      return this.ideas;
    } finally {
      this.loading = false;
    }
  }
};

export const TitleStudioAdapter = {
  topic: '',
  targetKeyword: '',
  angleFilter: 'all',
  loading: false,
  error: '',
  selectedTitle: '',
  mode: 'Live',
  model: '',
  variants: [],
  loadedChannelId: '',

  async fetchTitles({ force = false } = {}) {
    const chId = ProviderState.selectedChannelId || '';
    if (!force && this.loadedChannelId === chId && this.variants.length > 0) {
      return this.variants;
    }
    try {
      const res = await fetch('/api/youtube/titles');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.variants = Array.isArray(data.titles) ? data.titles : [];
      this.loadedChannelId = data.channelId || chId;
      if (this.variants[0]) {
        if (!this.topic && this.variants[0].topic) this.topic = this.variants[0].topic;
        if (!this.targetKeyword && this.variants[0].keyword) this.targetKeyword = this.variants[0].keyword;
      }
      return this.variants;
    } catch {
      return [];
    }
  },

  getFilteredVariants() {
    if (this.angleFilter === 'all') return this.variants;
    return this.variants.filter((v) => v.angle === this.angleFilter);
  },

  async generateTitles({ topic, keyword, channelContext = {} } = {}) {
    if (typeof topic === 'string' && topic.trim()) this.topic = topic.trim();
    if (typeof keyword === 'string') this.targetKeyword = keyword.trim();
    this.loading = true;
    this.error = '';
    try {
      const data = await callLlmTask({
        task: 'titles',
        prompt: this.topic,
        context: {
          ...channelContext,
          keyword: this.targetKeyword
        }
      });
      if (data.needsProvider || data.capHit || data.error || !Array.isArray(data.titles)) {
        this.error = data.error || 'Unable to generate titles.';
        if (data.needsProvider) this.mode = 'Not configured';
        return this.variants;
      }
      this.mode = data.mode || 'Live';
      this.model = data.model || '';
      this.variants = data.titles;
      this.loadedChannelId = ProviderState.selectedChannelId;
      this.selectedTitle = this.variants[0]?.title || '';
      return this.variants;
    } finally {
      this.loading = false;
    }
  }
};

export const ThumbnailStudioAdapter = {
  selectedVideoId: '',
  loading: false,
  error: '',
  critiqueEnabled: true,
  visionConfigured: false,
  visionModel: '',
  visionError: '',
  visionCallsUsed: 0,
  visionDailyCap: 20,
  visionCallsRemaining: 20,
  critiques: [],
  loadedChannelId: '',

  async fetchThumbnailsState({ force = false } = {}) {
    const chId = ProviderState.selectedChannelId || '';
    if (!force && this.loadedChannelId === chId) {
      return this.critiques;
    }
    try {
      const res = await fetch('/api/youtube/thumbnails');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.critiqueEnabled = Boolean(data.critiqueEnabled);
      this.visionConfigured = Boolean(data.visionConfigured);
      this.visionModel = data.visionModel || '';
      this.visionError = data.visionError || '';
      this.visionCallsUsed = Number(data.visionCallsUsed ?? 0);
      this.visionDailyCap = Number(data.visionDailyCap ?? 20);
      this.visionCallsRemaining = Number(data.visionCallsRemaining ?? 20);
      this.critiques = Array.isArray(data.critiques) ? data.critiques : [];
      this.loadedChannelId = data.channelId || chId;
      return this.critiques;
    } catch {
      return [];
    }
  },

  async critiqueThumbnail({ videoId, videoTitle, thumbnailUrl }) {
    this.loading = true;
    this.error = '';
    try {
      const res = await fetch('/api/youtube/thumbnails/critique', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId, videoTitle, thumbnailUrl })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        this.error = data.error || 'Thumbnail critique failed.';
        return null;
      }
      this.critiques = Array.isArray(data.critiques) ? data.critiques : this.critiques;
      this.visionCallsUsed = Number(data.visionCallsUsed ?? this.visionCallsUsed);
      this.visionCallsRemaining = Number(data.visionCallsRemaining ?? this.visionCallsRemaining);
      await fetchProviderStatus();
      return data.critique;
    } catch {
      this.error = 'Could not reach server for thumbnail critique.';
      return null;
    } finally {
      this.loading = false;
    }
  }
};

export function resetAllChannelAdapters() {
  AnalyticsAdapter.cache.clear();
  AnalyticsAdapter.inspectedVideo = null;
  CompetitorIntelligenceAdapter.competitors = [];
  CompetitorIntelligenceAdapter.loadedChannelId = '';
  CompetitorIntelligenceAdapter.validationError = '';
  OutlierAndTrendingAdapter.outliers = [];
  OutlierAndTrendingAdapter.outliersLoadedChannelId = '';
  OutlierAndTrendingAdapter.trending = [];
  OutlierAndTrendingAdapter.trendingLoadedKey = '';
  SimilarChannelsAdapter.channels = [];
  SimilarChannelsAdapter.loadedChannelId = '';
  KeywordVolumeAdapter.items = [];
  KeywordVolumeAdapter.currentResult = null;
  KeywordVolumeAdapter.loadedChannelId = '';
  KeywordVolumeAdapter.error = '';
  DailyIdeasAdapter.ideas = [];
  DailyIdeasAdapter.loadedChannelId = '';
  DailyIdeasAdapter.error = '';
  TitleStudioAdapter.variants = [];
  TitleStudioAdapter.topic = '';
  TitleStudioAdapter.targetKeyword = '';
  TitleStudioAdapter.loadedChannelId = '';
  TitleStudioAdapter.error = '';
  ThumbnailStudioAdapter.critiques = [];
  ThumbnailStudioAdapter.selectedVideoId = '';
  ThumbnailStudioAdapter.loadedChannelId = '';
  ThumbnailStudioAdapter.error = '';
}
