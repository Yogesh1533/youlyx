import { ChaptersAdapter, TranscriptsAdapter, STEP10_VIDEOS } from './step10-adapters.js';

export const LIVE_CAPABLE_ROUTES = new Set([
  'today',
  'analytics',
  'subscribers',
  'earnings',
  'comments',
  'video-seo',
  'chapters',
  'transcripts'
]);

function deriveFallback(err, resData, youtubeConnected) {
  if (resData?.fallbackNotice) return resData.fallbackNotice;
  if (!err && !youtubeConnected) {
    return 'Connect Google OAuth in Settings to enable Live Mode.';
  }
  const msg = String(err?.message || '').trim();
  if (msg && msg.length <= 72) return `${msg} Showing Demo data.`;
  return 'Live YouTube API unavailable — showing Demo data.';
}

export function createLivePageAdapters({
  YouTubeProvider,
  AnalyticsAdapter,
  CommentsAdapter,
  getProviderState,
  setRouteMode,
  getDemoMyVideos
}) {
  function wantsLive() {
    const st = getProviderState();
    return !st.demoMode;
  }

  function isServerConnected() {
    return Boolean(getProviderState().providers?.youtube?.connected);
  }

  async function runAdapter({ routeId, mirrorRoutes = [], demoFn, liveFn }) {
    const targets = [routeId, ...mirrorRoutes];
    if (!wantsLive()) {
      const data = await demoFn();
      for (const r of targets) setRouteMode(r, 'demo', '');
      return { data, mode: 'demo', notice: '' };
    }

    try {
      const data = await liveFn();
      const isLive = String(data?.mode || '').toLowerCase() === 'live';
      const notice = isLive ? '' : deriveFallback(null, data, isServerConnected());
      const mode = isLive ? 'live' : 'demo';
      for (const r of targets) setRouteMode(r, mode, notice);
      return { data, mode, notice };
    } catch (err) {
      const data = await demoFn();
      const notice = deriveFallback(err, null, isServerConnected());
      for (const r of targets) setRouteMode(r, 'demo', notice);
      return { data, mode: 'demo', notice };
    }
  }

  const TodayPageAdapter = {
    demo: async () => {
      if (isServerConnected()) return YouTubeProvider.getDemoTodayFallback();
      try {
        return await YouTubeProvider.getTodayDashboard();
      } catch {
        return YouTubeProvider.getDemoTodayFallback();
      }
    },
    live: () => YouTubeProvider.getTodayDashboard(),
    load: () =>
      runAdapter({
        routeId: 'today',
        demoFn: () => TodayPageAdapter.demo(),
        liveFn: () => TodayPageAdapter.live()
      })
  };

  const AnalyticsPageAdapter = {
    demo: async (range = '28d') => {
      if (isServerConnected()) return AnalyticsAdapter.getFallbackAnalytics(range);
      try {
        return await YouTubeProvider.getChannelAnalytics(range);
      } catch {
        return AnalyticsAdapter.getFallbackAnalytics(range);
      }
    },
    live: (range = '28d') => YouTubeProvider.getChannelAnalytics(range),
    load: (range = '28d') =>
      runAdapter({
        routeId: 'analytics',
        mirrorRoutes: ['subscribers', 'earnings'],
        demoFn: () => AnalyticsPageAdapter.demo(range),
        liveFn: () => AnalyticsPageAdapter.live(range)
      })
  };

  const SubscribersPageAdapter = {
    demo: (range = '28d') => AnalyticsPageAdapter.demo(range),
    live: (range = '28d') => AnalyticsPageAdapter.live(range),
    load: (range = '28d') => AnalyticsPageAdapter.load(range)
  };

  const EarningsPageAdapter = {
    demo: (range = '28d') => AnalyticsPageAdapter.demo(range),
    live: (range = '28d') => AnalyticsPageAdapter.live(range),
    load: (range = '28d') => AnalyticsPageAdapter.load(range)
  };

  const CommentsPageAdapter = {
    demo: async (forceRefresh = false) => {
      if (isServerConnected()) return CommentsAdapter.getFallbackInbox();
      try {
        return await YouTubeProvider.getComments(forceRefresh);
      } catch {
        return CommentsAdapter.getFallbackInbox();
      }
    },
    live: (forceRefresh = false) => YouTubeProvider.getComments(forceRefresh),
    load: (forceRefresh = false) =>
      runAdapter({
        routeId: 'comments',
        demoFn: () => CommentsPageAdapter.demo(forceRefresh),
        liveFn: () => CommentsPageAdapter.live(forceRefresh)
      })
  };

  const VideoSeoPageAdapter = {
    demo: async () => ({ mode: 'Demo', videos: getDemoMyVideos() }),
    live: () => YouTubeProvider.getLiveVideos(),
    load: () =>
      runAdapter({
        routeId: 'video-seo',
        demoFn: () => VideoSeoPageAdapter.demo(),
        liveFn: async () => {
          const res = await VideoSeoPageAdapter.live();
          if (res?.mode === 'Live' && Array.isArray(res.videos) && res.videos.length) {
            return res;
          }
          return {
            mode: 'Demo',
            videos: getDemoMyVideos(),
            fallbackNotice: res?.fallbackNotice || 'Connect Google OAuth in Settings to enable Live Mode.'
          };
        }
      })
  };

  const ChaptersPageAdapter = {
    demo: async (videoId = 'vid-mcp-guide') => ({
      mode: 'Demo',
      videos: STEP10_VIDEOS,
      selectedVideoId: videoId,
      byVideo: ChaptersAdapter.getInitialByVideo()
    }),
    live: (videoId = '') => YouTubeProvider.getLiveChapters(videoId),
    load: (videoId = 'vid-mcp-guide') =>
      runAdapter({
        routeId: 'chapters',
        demoFn: () => ChaptersPageAdapter.demo(videoId),
        liveFn: async () => {
          const res = await ChaptersPageAdapter.live(videoId);
          if (res?.mode === 'Live' && res.byVideo) return res;
          return {
            ...(await ChaptersPageAdapter.demo(videoId)),
            fallbackNotice: res?.fallbackNotice || 'Connect Google OAuth in Settings to enable Live Mode.'
          };
        }
      })
  };

  const TranscriptsPageAdapter = {
    demo: async (videoId = 'vid-mcp-guide') => ({
      mode: 'Demo',
      videos: STEP10_VIDEOS,
      selectedVideoId: videoId,
      byVideo: TranscriptsAdapter.getByVideo()
    }),
    live: (videoId = '') => YouTubeProvider.getLiveTranscripts(videoId),
    load: (videoId = 'vid-mcp-guide') =>
      runAdapter({
        routeId: 'transcripts',
        demoFn: () => TranscriptsPageAdapter.demo(videoId),
        liveFn: async () => {
          const res = await TranscriptsPageAdapter.live(videoId);
          if (res?.mode === 'Live' && res.byVideo) return res;
          return {
            ...(await TranscriptsPageAdapter.demo(videoId)),
            fallbackNotice: res?.fallbackNotice || 'Connect Google OAuth in Settings to enable Live Mode.'
          };
        }
      })
  };

  return {
    TodayPageAdapter,
    AnalyticsPageAdapter,
    SubscribersPageAdapter,
    EarningsPageAdapter,
    CommentsPageAdapter,
    VideoSeoPageAdapter,
    ChaptersPageAdapter,
    TranscriptsPageAdapter
  };
}
