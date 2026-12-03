// Read-Only Live Mode YouTube Data & Analytics helpers (read-only scopes; search.list used ONLY by Keywords)
import { fetchRealYouTubeTranscript } from './transcripts.mjs';

export const READ_ONLY_SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/yt-analytics-monetary.readonly'
];

function isoDateDaysAgo(days) {
  const d = new Date(Date.now() - days * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

export function parseIsoDuration(iso = 'PT0M00S') {
  const m = String(iso || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return { label: '00:00', seconds: 0 };
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  const total = h * 3600 + min * 60 + sec;
  const label =
    h > 0
      ? `${h}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
      : `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return { label, seconds: total };
}

export function formatDurationSeconds(secTotal = 0) {
  const sec = Math.max(0, Math.round(Number(secTotal || 0)));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatCompactCount(val) {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function formatRelativeAgo(isoStr) {
  if (!isoStr) return '';
  const diffMs = Math.max(0, Date.now() - new Date(isoStr).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

async function ytJson(url, accessToken, endpointName, cost, recordQuota) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  recordQuota(endpointName, cost, false, res.ok ? 'OK' : `HTTP_${res.status}`);
  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    const reason =
      errJson?.error?.errors?.[0]?.reason ||
      errJson?.error?.details?.[0]?.reason ||
      errJson?.error?.status ||
      `HTTP_${res.status}`;
    const detailReason = errJson?.error?.details?.[0]?.reason || '';
    const googleMessage = String(
      errJson?.error?.message ||
        errJson?.error?.errors?.[0]?.message ||
        `YouTube API returned ${res.status} on ${endpointName}.`
    )
      .replace(/<[^>]+>/g, '')
      .trim();

    console.warn(
      `[YouTube API] ${endpointName} HTTP ${res.status}: reason=${reason}${
        detailReason && detailReason !== reason ? ` (${detailReason})` : ''
      } — ${googleMessage}`
    );

    const err = new Error(googleMessage);
    err.status = res.status;
    err.endpoint = endpointName;
    err.reason = reason;
    err.detailReason = detailReason;
    err.googleMessage = googleMessage;
    err.missingScope =
      res.status === 403 &&
      /insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient|scope/i.test(
        `${reason} ${detailReason} ${googleMessage}`
      );
    throw err;
  }
  return res.json();
}

export async function fetchAuthenticatedChannel(accessToken, recordQuota) {
  const data = await ytJson(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true',
    accessToken,
    'youtube.channels.list',
    1,
    recordQuota
  );
  const ch = data?.items?.[0];
  if (!ch) throw new Error('No YouTube channel found on this Google account.');
  const thumbs = ch.snippet?.thumbnails || {};
  const avatarUrl = thumbs.default?.url || thumbs.medium?.url || thumbs.high?.url || '';
  return {
    channelId: ch.id,
    channelTitle: ch.snippet?.title || 'Connected Channel',
    channelHandle: ch.snippet?.customUrl || ch.snippet?.title || '',
    avatarUrl,
    uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || '',
    subscribers: Number(ch.statistics?.subscriberCount ?? 0),
    viewsTotal: Number(ch.statistics?.viewCount ?? 0),
    videoCount: Number(ch.statistics?.videoCount ?? 0)
  };
}

export async function fetchUploadsVideos(accessToken, uploadsPlaylistId, recordQuota, maxResults = 30) {
  if (!uploadsPlaylistId) return [];
  const clampedMax = Math.min(50, Math.max(1, Number(maxResults) || 30));
  const pl = await ytJson(
    `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=${clampedMax}`,
    accessToken,
    'youtube.playlistItems.list',
    1,
    recordQuota
  );
  const ids = (pl?.items || [])
    .map((item) => item.contentDetails?.videoId)
    .filter(Boolean);
  if (!ids.length) return [];

  const vids = await ytJson(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails,status&id=${encodeURIComponent(ids.join(','))}`,
    accessToken,
    'youtube.videos.list',
    1,
    recordQuota
  );
  const gradients = [
    'linear-gradient(135deg, #1e1b4b, #312e81)',
    'linear-gradient(135deg, #1e293b, #334155)',
    'linear-gradient(135deg, #3b0764, #6b21a8)',
    'linear-gradient(135deg, #134e4a, #0f766e)'
  ];
  return (vids?.items || []).map((v, idx) => {
    const dur = parseIsoDuration(v.contentDetails?.duration);
    const viewsNum = Number(v.statistics?.viewCount ?? 0);
    const title = v.snippet?.title || 'Untitled Video';
    const tags = Array.isArray(v.snippet?.tags) ? v.snippet.tags : [];
    const privacy = v.status?.privacyStatus || 'public';
    return {
      id: v.id,
      videoId: v.id,
      thumbnailUrl: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
      title,
      description: v.snippet?.description || '',
      publishedAt: v.snippet?.publishedAt || new Date().toISOString(),
      publishedAgo: formatRelativeAgo(v.snippet?.publishedAt),
      viewsNum,
      views: formatCompactCount(viewsNum),
      likesNum: Number(v.statistics?.likeCount ?? 0),
      commentsNum: Number(v.statistics?.commentCount ?? 0),
      duration: dur.label,
      durationSeconds: dur.seconds,
      format: dur.seconds > 0 && dur.seconds <= 180 ? 'Shorts' : 'Long-form',
      tags,
      targetKeyword: tags[0] || title.split(/\s+/).slice(0, 3).join(' ').toLowerCase(),
      hookText: title.split(/\s+/).slice(0, 3).join(' ').toUpperCase(),
      gradient: gradients[idx % gradients.length],
      status: privacy === 'public' ? `Published · ${formatCompactCount(viewsNum)} views` : `${privacy} Video`,
      packaging: {
        customThumbnail: true,
        endScreen: Boolean(v.snippet?.description?.includes('http')),
        pinnedComment: '',
        captionsReady: Boolean(v.contentDetails?.caption === 'true'),
        cardsAdded: false
      }
    };
  });
}

async function queryAnalyticsReport(accessToken, params, recordQuota, endpointLabel) {
  const qs = new URLSearchParams({ ids: 'channel==MINE', ...params });
  return ytJson(
    `https://youtubeanalytics.googleapis.com/v2/reports?${qs.toString()}`,
    accessToken,
    endpointLabel || 'youtubeAnalytics.reports.query',
    1,
    recordQuota
  );
}

export function computeMedianViews(videos = []) {
  const nums = videos
    .map((v) => Number(v?.viewsNum ?? v?.views ?? 0))
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);
  if (!nums.length) return 0;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? nums[mid] : Math.round((nums[mid - 1] + nums[mid]) / 2);
}

export function computeMedianNumber(values = []) {
  const nums = values
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);
  if (!nums.length) return 0;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? nums[mid] : Math.round((nums[mid - 1] + nums[mid]) / 2);
}

export async function fetchLiveTodayPayload(accessToken, sessionChannel, recordQuota) {
  const channel = await fetchAuthenticatedChannel(accessToken, recordQuota);
  const videos = await fetchUploadsVideos(accessToken, channel.uploadsPlaylistId, recordQuota, 15);
  const startDate = isoDateDaysAgo(7);
  const endDate = isoDateDaysAgo(0);

  const report = await queryAnalyticsReport(
    accessToken,
    {
      startDate,
      endDate,
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost',
      dimensions: 'day',
      sort: 'day'
    },
    recordQuota,
    'youtubeAnalytics.reports.query (7d)'
  );

  const rows = report?.rows || [];
  let views7d = 0;
  let watchMins7d = 0;
  let avdWeighted = 0;
  let subsNet7d = 0;
  const dailyViews = [];
  const dailySubs = [];
  const dailyAvd = [];

  for (const r of rows) {
    const v = Number(r[1] ?? 0);
    const wm = Number(r[2] ?? 0);
    const avd = Number(r[3] ?? 0);
    const net = Number(r[4] ?? 0) - Number(r[5] ?? 0);
    views7d += v;
    watchMins7d += wm;
    avdWeighted += avd * Math.max(1, v);
    subsNet7d += net;
    dailyViews.push(v);
    dailySubs.push(net);
    dailyAvd.push(avd);
  }

  const hasRows = rows.length > 0;
  const avgAvdSec = views7d > 0 ? Math.round(avdWeighted / views7d) : 0;
  const latestVideo = videos[0] || null;
  const medianViews = computeMedianViews(videos);
  const sumVideoViews = videos.reduce((sum, v) => sum + (Number(v.viewsNum) || 0), 0);
  const reconciledLifetimeViews = Math.max(Number(channel.viewsTotal) || 0, sumVideoViews, views7d);
  const reconciledViews7d = Math.min(views7d, reconciledLifetimeViews);

  return {
    mode: 'Live',
    channel: {
      channelId: channel.channelId,
      channelTitle: channel.channelTitle || sessionChannel?.channelTitle || '',
      channelHandle: channel.channelHandle || sessionChannel?.channelHandle || '',
      avatarUrl: channel.avatarUrl || sessionChannel?.avatarUrl || '',
      uploadsPlaylistId: channel.uploadsPlaylistId,
      subscribers: channel.subscribers,
      viewsTotal: reconciledLifetimeViews,
      videoCount: videos.length,
      medianViews
    },
    latestVideo: latestVideo
      ? {
          id: latestVideo.id,
          videoId: latestVideo.id,
          title: latestVideo.title,
          views: latestVideo.viewsNum,
          viewsNum: latestVideo.viewsNum,
          likes: latestVideo.likesNum,
          likesNum: latestVideo.likesNum,
          commentCount: latestVideo.commentsNum,
          commentsNum: latestVideo.commentsNum,
          duration: latestVideo.duration,
          durationSeconds: latestVideo.durationSeconds,
          format: latestVideo.format,
          publishedAt: latestVideo.publishedAgo,
          publishedAtIso: latestVideo.publishedAt,
          publishedAgo: latestVideo.publishedAgo,
          thumbnailUrl: latestVideo.thumbnailUrl,
          outlierScore: medianViews > 0 ? Number((latestVideo.viewsNum / medianViews).toFixed(1)) : null
        }
      : null,
    kpis: [
      {
        id: 'kpi-views',
        eyebrow: 'VIEWS (7D)',
        label: 'Views (7d)',
        icon: 'eye',
        metric: hasRows ? formatCompactCount(reconciledViews7d) : null,
        verdict: { status: reconciledViews7d > 0 ? 'good' : 'fix', text: '7d Live' },
        title: hasRows ? `${reconciledViews7d.toLocaleString('en-US')} views in 7 days.` : 'No data yet',
        points: dailyViews,
        actionLabel: 'Open Analytics',
        targetRoute: 'analytics'
      },
      {
        id: 'kpi-subs',
        eyebrow: 'SUBSCRIBERS (7D)',
        label: 'Subscribers (7d)',
        icon: 'users',
        metric: hasRows ? `${subsNet7d >= 0 ? '+' : ''}${subsNet7d.toLocaleString('en-US')}` : null,
        verdict: { status: subsNet7d >= 0 ? 'good' : 'problem', text: subsNet7d >= 0 ? 'Growing' : 'Net Drop' },
        title: hasRows ? `${(channel.subscribers ?? 0).toLocaleString('en-US')} total subscribers.` : 'No data yet',
        points: dailySubs,
        actionLabel: 'View Subscribers',
        targetRoute: 'subscribers'
      },
      {
        id: 'kpi-avd',
        eyebrow: 'AVG VIEW DURATION',
        label: 'Avg View Duration',
        icon: 'clock',
        metric: hasRows && avgAvdSec > 0 ? formatDurationSeconds(avgAvdSec) : null,
        verdict: { status: avgAvdSec >= 45 ? 'good' : 'fix', text: 'Retention' },
        title: hasRows ? `${(watchMins7d / 60).toFixed(1)} watch hours in 7 days.` : 'No data yet',
        points: dailyAvd,
        actionLabel: 'Open Analytics',
        targetRoute: 'analytics'
      },
      {
        id: 'kpi-ctr',
        eyebrow: 'IMPRESSIONS CTR',
        label: 'Impressions CTR',
        icon: 'mouse-pointer-click',
        metric: 'Not available via API',
        verdict: { status: 'fix', text: 'API Limit' },
        title: 'Not available via YouTube Analytics API.',
        points: [],
        actionLabel: 'Open Analytics',
        targetRoute: 'analytics'
      }
    ],
    videos: videos.map((v) => ({
      ...v,
      views: v.viewsNum,
      likes: v.likesNum,
      commentCount: v.commentsNum,
      publishedAtIso: v.publishedAt,
      publishedAt: v.publishedAgo
    }))
  };
}

const TRAFFIC_SOURCE_LABELS = {
  YT_SEARCH: 'YouTube Search',
  SUBSCRIBER: 'Browse Features',
  RELATED_VIDEO: 'Suggested Videos',
  SHORTS: 'Shorts Feed',
  EXT_URL: 'External & Direct',
  YT_CHANNEL: 'Channel Pages',
  NO_LINK_OTHER: 'Direct or Unknown',
  NOTIFICATION: 'Notifications',
  PLAYLIST: 'Playlists',
  END_SCREEN: 'End Screens',
  SHORTS_CONTENT_LINKS: 'Shorts Content Links'
};

export async function fetchLiveAnalyticsPayload(accessToken, range = '28d', recordQuota) {
  const daysMap = { '7d': 7, '28d': 28, '90d': 90, '365d': 365 };
  const days = daysMap[range] || 28;
  const startDate = isoDateDaysAgo(days);
  const endDate = isoDateDaysAgo(0);

  const channel = await fetchAuthenticatedChannel(accessToken, recordQuota);
  const videos = await fetchUploadsVideos(accessToken, channel.uploadsPlaylistId, recordQuota, 15);

  const dailyReport = await queryAnalyticsReport(
    accessToken,
    {
      startDate,
      endDate,
      metrics:
        'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost',
      dimensions: 'day',
      sort: 'day'
    },
    recordQuota,
    `youtubeAnalytics.reports.query (${range})`
  );

  const rows = dailyReport?.rows || [];
  let totalViews = 0;
  let totalWatchMins = 0;
  let weightedAvd = 0;
  let weightedRetPct = 0;
  let totalSubsGained = 0;
  let totalSubsLost = 0;
  const labels = [];
  const viewsTrend = [];
  const watchTrend = [];
  const subsTrend = [];
  const retentionTrend = [];

  for (const r of rows) {
    const v = Number(r[1] ?? 0);
    const wm = Number(r[2] ?? 0);
    const avd = Number(r[3] ?? 0);
    const retPct = Number(r[4] ?? 0);
    const gained = Number(r[5] ?? 0);
    const lost = Number(r[6] ?? 0);
    const net = gained - lost;
    totalViews += v;
    totalWatchMins += wm;
    weightedAvd += avd * Math.max(1, v);
    weightedRetPct += retPct * Math.max(1, v);
    totalSubsGained += gained;
    totalSubsLost += lost;
    labels.push(String(r[0] || '').slice(5));
    viewsTrend.push(v);
    watchTrend.push(Number((wm / 60).toFixed(1)));
    subsTrend.push(net);
    retentionTrend.push(Number(retPct.toFixed(1)));
  }

  const totalSubsNet = totalSubsGained - totalSubsLost;

  const videoMetricsMap = new Map();
  try {
    const byVideoReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        metrics:
          'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost',
        dimensions: 'video',
        sort: '-views',
        maxResults: '20'
      },
      recordQuota,
      `youtubeAnalytics.byVideo (${range})`
    );
    for (const r of byVideoReport?.rows || []) {
      const vidId = String(r[0] || '');
      if (!vidId) continue;
      videoMetricsMap.set(vidId, {
        views: Number(r[1] ?? 0),
        watchMins: Number(r[2] ?? 0),
        avdSec: Number(r[3] ?? 0),
        retentionPct: Number(Number(r[4] ?? 0).toFixed(1)),
        subsGained: Number(r[5] ?? 0),
        subsLost: Number(r[6] ?? 0),
        subsNet: Number(r[5] ?? 0) - Number(r[6] ?? 0)
      });
    }
  } catch {
    // Keep upload video stats if per-video report fails
  }

  let estRevenue = null;
  let revenueAvailable = false;
  try {
    const revReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        metrics: 'estimatedRevenue'
      },
      recordQuota,
      `youtubeAnalytics.monetary (${range})`
    );
    if (Array.isArray(revReport?.rows) && revReport.rows.length > 0) {
      const revVal = Number(revReport.rows[0]?.[0]);
      if (Number.isFinite(revVal)) {
        estRevenue = Number(revVal.toFixed(2));
        revenueAvailable = true;
      }
    }
  } catch {
    revenueAvailable = false;
  }

  let trafficSources = [];
  try {
    const trafficReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        metrics: 'views,estimatedMinutesWatched',
        dimensions: 'insightTrafficSourceType',
        sort: '-views',
        maxResults: '6'
      },
      recordQuota,
      `youtubeAnalytics.traffic (${range})`
    );
    const tRows = trafficReport?.rows || [];
    const tSum = tRows.reduce((acc, r) => acc + Number(r[1] ?? 0), 0);
    if (tSum > 0) {
      trafficSources = tRows.map((r, idx) => {
        const count = Number(r[1] ?? 0);
        const watchMins = Number(r[2] ?? 0);
        const sharePct = Math.max(1, Math.round((count / tSum) * 100));
        const label = TRAFFIC_SOURCE_LABELS[r[0]] || String(r[0] || 'Other').replaceAll('_', ' ');
        return {
          id: String(r[0] || `src-${idx}`).toLowerCase(),
          name: label,
          label,
          sharePct,
          pct: sharePct,
          views: count,
          watchMins
        };
      });
    }
  } catch {
    trafficSources = [];
  }

  let geographies = [];
  try {
    const countryReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        metrics: 'views,subscribersGained',
        dimensions: 'country',
        sort: '-views',
        maxResults: '5'
      },
      recordQuota,
      `youtubeAnalytics.country (${range})`
    );
    const cRows = countryReport?.rows || [];
    const cSum = cRows.reduce((acc, r) => acc + Number(r[1] ?? 0), 0);
    if (cSum > 0) {
      const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
      geographies = cRows.map((r) => {
        const code = String(r[0] || '');
        const views = Number(r[1] ?? 0);
        const subs = Number(r[2] ?? 0);
        let label = code;
        try {
          label = regionNames.of(code) || code;
        } catch {
          label = code;
        }
        return {
          code,
          label,
          views,
          subsGained: subs,
          pct: Math.max(1, Math.round((views / cSum) * 100))
        };
      });
    }
  } catch {
    geographies = [];
  }

  let devices = [];
  try {
    const deviceReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        metrics: 'views',
        dimensions: 'deviceType',
        sort: '-views'
      },
      recordQuota,
      `youtubeAnalytics.device (${range})`
    );
    const dRows = deviceReport?.rows || [];
    const dSum = dRows.reduce((acc, r) => acc + Number(r[1] ?? 0), 0);
    if (dSum > 0) {
      const devMap = {
        MOBILE: 'Mobile',
        DESKTOP: 'Desktop',
        TV: 'TV',
        TABLET: 'Tablet',
        GAME_CONSOLE: 'Console'
      };
      devices = dRows.map((r) => {
        const code = String(r[0] || '');
        const views = Number(r[1] ?? 0);
        return {
          label: devMap[code] || code,
          views,
          pct: Math.max(1, Math.round((views / dSum) * 100))
        };
      });
    }
  } catch {
    devices = [];
  }

  let formatSplit = [];
  try {
    const contentTypeReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained',
        dimensions: 'creatorContentType',
        sort: '-views'
      },
      recordQuota,
      `youtubeAnalytics.contentType (${range})`
    );
    const ctRows = contentTypeReport?.rows || [];
    const ctTotalViews = ctRows.reduce((acc, r) => acc + Number(r[1] ?? 0), 0);
    const ctLabels = {
      VIDEO_ON_DEMAND: 'Long-form Videos',
      SHORTS: 'YouTube Shorts',
      LIVE_STREAM: 'Live Streams',
      STORY: 'Stories'
    };
    if (ctTotalViews > 0) {
      formatSplit = ctRows.map((r) => {
        const type = String(r[0] || 'OTHER');
        const views = Number(r[1] ?? 0);
        const watchMins = Number(r[2] ?? 0);
        const avdSec = Math.round(Number(r[3] ?? 0));
        const retentionPct = Number(Number(r[4] ?? 0).toFixed(1));
        const subsGained = Number(r[5] ?? 0);
        return {
          type,
          label: ctLabels[type] || type.replaceAll('_', ' '),
          views,
          sharePct: Math.max(1, Math.round((views / ctTotalViews) * 100)),
          watchHours: Number((watchMins / 60).toFixed(1)),
          avdSec,
          avdFormatted: formatDurationSeconds(avdSec),
          retentionPct,
          subsGained
        };
      });
    }
  } catch {
    formatSplit = [];
  }

  let cardClickRate = null;
  try {
    const cardReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        metrics: 'cardClickRate'
      },
      recordQuota,
      `youtubeAnalytics.cardCtr (${range})`
    );
    const cVal = Number(cardReport?.rows?.[0]?.[0]);
    if (Number.isFinite(cVal) && cVal > 0) {
      cardClickRate = Number((cVal * 100).toFixed(2));
    }
  } catch {
    cardClickRate = null;
  }

  const avgAvdSec = totalViews > 0 ? Math.round(weightedAvd / totalViews) : 0;
  const avgRetentionPct = totalViews > 0 ? Number((weightedRetPct / totalViews).toFixed(1)) : null;
  const watchTimeHours = Number((totalWatchMins / 60).toFixed(1));
  const rpm =
    totalViews > 0 && revenueAvailable && estRevenue !== null
      ? Number(((estRevenue / totalViews) * 1000).toFixed(2))
      : null;
  const subsPer1k = totalViews > 0 ? Number(((totalSubsNet / totalViews) * 1000).toFixed(1)) : 0;

  const medianViews = computeMedianViews(videos);

  const liveVideos = videos.map((v) => {
    const vm = videoMetricsMap.get(v.id);
    const viewsCount = Number(v.viewsNum ?? vm?.views ?? 0);
    const videoWatchHours =
      vm && Number.isFinite(vm.watchMins) ? Number((vm.watchMins / 60).toFixed(1)) : 0;
    const videoAvdLabel =
      vm && vm.avdSec > 0 ? formatDurationSeconds(vm.avdSec) : '00:00';
    const videoRetentionPct =
      vm && Number.isFinite(vm.retentionPct) && vm.retentionPct > 0 ? vm.retentionPct : null;
    const videoSubsGained = vm ? vm.subsGained : 0;
    const videoSubsLost = vm ? vm.subsLost : 0;
    const videoSubsNet = vm ? vm.subsNet : 0;
    const videoSubsPer1k =
      viewsCount > 0 ? Number(((videoSubsGained / viewsCount) * 1000).toFixed(1)) : 0;
    const subConversionRate =
      viewsCount > 0 ? Number(((videoSubsNet / viewsCount) * 100).toFixed(2)) : 0;
    const outlierScore =
      medianViews > 0 ? Number((viewsCount / medianViews).toFixed(1)) : null;
    const share = totalViews > 0 ? viewsCount / totalViews : 0;
    const videoRev =
      revenueAvailable && estRevenue !== null ? Number((estRevenue * share).toFixed(2)) : 0;

    return {
      id: v.id,
      videoId: v.id,
      seoVideoId: v.id,
      thumbnailUrl: v.thumbnailUrl,
      title: v.title,
      targetKeyword: v.targetKeyword,
      hookText: v.hookText,
      format: v.format,
      duration: v.duration,
      durationSeconds: v.durationSeconds,
      publishedAgo: v.publishedAgo,
      publishedAt: v.publishedAgo,
      publishedAtIso: v.publishedAt,
      gradient: v.gradient,
      views: viewsCount,
      viewsNum: viewsCount,
      outlierScore,
      watchTimeHours: videoWatchHours,
      watchHours: videoWatchHours,
      ctr: 'Not available via API',
      retentionPct: videoRetentionPct,
      avgViewDuration: videoAvdLabel,
      avd: videoAvdLabel,
      subsGained: videoSubsGained,
      subsLost: videoSubsLost,
      subsNet: videoSubsNet,
      subsPer1k: videoSubsPer1k,
      subConversionRate,
      rpm: rpm ?? 0,
      cpm: 0,
      monetizedPlaybacks: 0,
      estRevenue: videoRev,
      revenue: videoRev,
      likesNum: v.likesNum,
      commentsNum: v.commentsNum
    };
  });

  const daily = rows.map((r) => {
    const dateStr = String(r[0] || '');
    const v = Number(r[1] ?? 0);
    const wm = Number(r[2] ?? 0);
    const gained = Number(r[5] ?? 0);
    const lost = Number(r[6] ?? 0);
    const net = gained - lost;
    return {
      date: dateStr,
      label: dateStr.slice(5),
      views: v,
      watchHours: Number((wm / 60).toFixed(2)),
      subscribersGained: gained,
      subscribersLost: lost,
      subscribersNet: net,
      revenue: 0
    };
  });

  const avdFormatted = avgAvdSec > 0 ? formatDurationSeconds(avgAvdSec) : '00:00';
  const sumVideoViews = videos.reduce((sum, v) => sum + (Number(v.viewsNum) || 0), 0);
  const reconciledLifetimeViews = Math.max(Number(channel.viewsTotal) || 0, sumVideoViews);
  const reconciledPeriodViews = Math.min(totalViews, reconciledLifetimeViews);

  return {
    mode: 'Live',
    range,
    rangeLabel: `Last ${days} days`,
    channelMedianViews: medianViews,
    channel: {
      channelId: channel.channelId,
      handle: channel.channelHandle,
      title: channel.channelTitle,
      avatarUrl: channel.avatarUrl,
      totalSubscribers: channel.subscribers,
      viewsTotal: reconciledLifetimeViews,
      videoCount: videos.length,
      medianViews,
      avgLongRpm: rpm ?? 0,
      avgShortsRpm: 0
    },
    summary: {
      views: reconciledPeriodViews,
      watchTimeHours,
      watchHours: watchTimeHours,
      subscribersNet: totalSubsNet,
      subscribersGained: totalSubsGained,
      subscribersLost: totalSubsLost,
      subsPer1k,
      ctr: 'Not available via API',
      avgViewDurationLabel: avdFormatted,
      avdFormatted,
      retentionPct: avgRetentionPct,
      estimatedRevenue: estRevenue ?? 0,
      blendedRpm: rpm ?? 0,
      playbackCpm: 0,
      monetizedPlaybacks: 0,
      revenueAvailable,
      cardClickRate
    },
    formatSplit,
    daily,
    trends: {
      labels,
      views: viewsTrend,
      watchTime: watchTrend,
      subscribers: subsTrend,
      ctr: [],
      retention: retentionTrend,
      revenue: []
    },
    trafficSources: trafficSources.map((t) => ({
      ...t,
      source: t.label || t.name,
      share: t.sharePct ?? t.pct ?? 0
    })),
    geographies: geographies.map((g) => ({
      ...g,
      country: g.label || g.code,
      share: g.pct ?? 0
    })),
    devices: devices.map((d) => ({
      ...d,
      device: d.label,
      share: d.pct ?? 0
    })),
    videos: liveVideos,
    subscribers: {
      geographies,
      devices
    }
  };
}

// 10. ANALYTICS DEPTH — Per-video retention curve & traffic sources from YouTube Analytics API
export async function fetchLiveVideoInspectPayload(accessToken, videoId, recordQuota) {
  const cleanId = String(videoId || '').trim();
  if (!cleanId) throw new Error('Missing videoId for inspection.');

  const startDate = '2020-01-01';
  const endDate = isoDateDaysAgo(0);

  let retentionCurve = [];
  let avgViewPercentage = null;
  try {
    const retReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        dimensions: 'elapsedVideoTimeRatio',
        metrics: 'audienceWatchRatio,relativeRetentionPerformance',
        filters: `video==${cleanId}`,
        sort: 'elapsedVideoTimeRatio'
      },
      recordQuota,
      'youtubeAnalytics.videoRetention'
    );
    const rows = retReport?.rows || [];
    retentionCurve = rows.map((r) => ({
      ratio: Number(r[0] ?? 0),
      pctElapsed: Math.round(Number(r[0] ?? 0) * 100),
      watchRatio: Number(r[1] ?? 0),
      watchPct: Number((Number(r[1] ?? 0) * 100).toFixed(1)),
      relativePerformance: Number(r[2] ?? 0)
    }));
  } catch {
    retentionCurve = [];
  }

  let trafficSources = [];
  try {
    const trafficReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        dimensions: 'insightTrafficSourceType',
        metrics: 'views,estimatedMinutesWatched',
        filters: `video==${cleanId}`,
        sort: '-views',
        maxResults: '8'
      },
      recordQuota,
      'youtubeAnalytics.videoTraffic'
    );
    const tRows = trafficReport?.rows || [];
    const tSum = tRows.reduce((acc, r) => acc + Number(r[1] ?? 0), 0);
    if (tSum > 0) {
      trafficSources = tRows.map((r) => {
        const views = Number(r[1] ?? 0);
        const watchMins = Number(r[2] ?? 0);
        const share = Math.max(1, Math.round((views / tSum) * 100));
        const label = TRAFFIC_SOURCE_LABELS[r[0]] || String(r[0] || 'Other').replaceAll('_', ' ');
        return {
          source: label,
          views,
          watchMins,
          share
        };
      });
    }
  } catch {
    trafficSources = [];
  }

  try {
    const summaryReport = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage',
        filters: `video==${cleanId}`
      },
      recordQuota,
      'youtubeAnalytics.videoSummary'
    );
    const row = summaryReport?.rows?.[0];
    if (row && Number.isFinite(Number(row[3]))) {
      avgViewPercentage = Number(Number(row[3]).toFixed(1));
    }
  } catch {
    // Optional summary
  }

  return {
    videoId: cleanId,
    impressionsCtr: 'Not available via API',
    impressions: 'Not available via API',
    avgViewPercentage,
    retentionCurve,
    trafficSources
  };
}

// 1. COMPETITORS + NICHE LIST (per channel)
export async function fetchLiveCompetitorChannel(accessToken, rawInput, recordQuota) {
  const cleaned = String(rawInput || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?youtube\.com\//i, '')
    .replace(/^channel\//i, '')
    .replace(/\/+$/, '');

  const isChannelId = /^UC[A-Za-z0-9_-]{22}$/.test(cleaned);
  const handle = cleaned.startsWith('@') ? cleaned : `@${cleaned.replace(/^@/, '')}`;
  const queryParam = isChannelId
    ? `id=${encodeURIComponent(cleaned)}`
    : `forHandle=${encodeURIComponent(handle)}`;

  const data = await ytJson(
    `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails,brandingSettings&${queryParam}`,
    accessToken,
    'youtube.channels.list (niche)',
    1,
    recordQuota
  );
  const ch = data?.items?.[0];
  if (!ch) {
    throw new Error(`No YouTube channel found for ${isChannelId ? cleaned : handle}.`);
  }
  const thumbs = ch.snippet?.thumbnails || {};
  const avatarUrl = thumbs.default?.url || thumbs.medium?.url || thumbs.high?.url || '';
  const uploadsId = ch.contentDetails?.relatedPlaylists?.uploads || '';
  const vids = uploadsId ? await fetchUploadsVideos(accessToken, uploadsId, recordQuota, 30) : [];

  const cutoff28d = Date.now() - 28 * 86400 * 1000;
  const uploads28d = vids.filter((v) => new Date(v.publishedAt).getTime() >= cutoff28d).length;
  const medianViews = computeMedianViews(vids);
  const subsNum = Number(ch.statistics?.subscriberCount ?? 0);
  const viewsTotalNum = Number(ch.statistics?.viewCount ?? 0);

  // Extract featured channels from brandingSettings (and any featured channel references in brandingSettings)
  const rawFeatured = Array.isArray(ch.brandingSettings?.channel?.featuredChannelsUrls)
    ? ch.brandingSettings.channel.featuredChannelsUrls
    : [];
  const featuredSet = new Set(rawFeatured.filter(Boolean));
  const descText = `${ch.brandingSettings?.channel?.description || ''} ${ch.snippet?.description || ''}`;
  const idMatches = descText.match(/UC[A-Za-z0-9_-]{22}/g) || [];
  for (const m of idMatches) {
    if (m !== ch.id) featuredSet.add(m);
  }
  const ownCustom = String(ch.snippet?.customUrl || handle).toLowerCase();
  const handleMatches = descText.match(/@[A-Za-z0-9_.-]{3,28}/g) || [];
  for (const hm of handleMatches) {
    const cleanH = hm.replace(/[.,;:)']+$/, '');
    if (cleanH.length >= 4 && cleanH.toLowerCase() !== ownCustom && !/@gmail|@yahoo|@outlook|@hotmail|@proton/i.test(cleanH)) {
      featuredSet.add(cleanH);
    }
  }

  return {
    competitor: {
      id: ch.id,
      competitorChannelId: ch.id,
      channelId: ch.id,
      name: ch.snippet?.title || handle,
      title: ch.snippet?.title || handle,
      handle: ch.snippet?.customUrl || handle,
      avatarUrl,
      uploadsPlaylistId: uploadsId,
      subs: subsNum,
      subscribers: subsNum,
      viewsTotal: viewsTotalNum,
      videoCount: Number(ch.statistics?.videoCount ?? 0),
      uploads28d,
      medianViews,
      featuredChannels: Array.from(featuredSet).slice(0, 12)
    },
    videos: vids
  };
}

// 3. TRENDING (videos.list chart=mostPopular, any valid YouTube region & category; filters <=180s for Shorts profile)
export async function fetchLiveTrendingPayload(
  accessToken,
  { formatProfile = 'longform', categoryId = '28', regionCode = 'US' } = {},
  recordQuota
) {
  const upperRegion = String(regionCode || '').trim().toUpperCase();
  const safeRegion = /^[A-Z]{2}$/.test(upperRegion) ? upperRegion : 'US';
  const cleanCategory = String(categoryId || '').trim();
  const safeCategory = /^\d{1,2}$/.test(cleanCategory)
    ? cleanCategory
    : formatProfile === 'shorts'
      ? '24'
      : '28';

  const vidsData = await ytJson(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&chart=mostPopular&regionCode=${encodeURIComponent(safeRegion)}&videoCategoryId=${encodeURIComponent(safeCategory)}&maxResults=50`,
    accessToken,
    'youtube.videos.list (mostPopular)',
    1,
    recordQuota
  );

  const rawItems = vidsData?.items || [];
  const channelIds = Array.from(
    new Set(rawItems.map((v) => v.snippet?.channelId).filter(Boolean))
  ).slice(0, 50);

  const channelMetaMap = new Map();
  if (channelIds.length > 0) {
    try {
      const chData = await ytJson(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(channelIds.join(','))}`,
        accessToken,
        'youtube.channels.list (trending avatars)',
        1,
        recordQuota
      );
      for (const ch of chData?.items || []) {
        const thumbs = ch.snippet?.thumbnails || {};
        channelMetaMap.set(ch.id, {
          avatarUrl: thumbs.default?.url || thumbs.medium?.url || thumbs.high?.url || '',
          handle: ch.snippet?.customUrl || ch.snippet?.title || '',
          subscribers: Number(ch.statistics?.subscriberCount ?? 0)
        });
      }
    } catch {
      // Proceed without avatars if channels batch fails
    }
  }

  const parsed = rawItems.map((v) => {
    const dur = parseIsoDuration(v.contentDetails?.duration);
    const views = Number(v.statistics?.viewCount ?? 0);
    const chId = v.snippet?.channelId || '';
    const chMeta = channelMetaMap.get(chId) || {};
    return {
      id: v.id,
      videoId: v.id,
      title: v.snippet?.title || 'Trending Video',
      thumbnailUrl: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
      channelId: chId,
      channelTitle: v.snippet?.channelTitle || 'YouTube Creator',
      channelHandle: chMeta.handle || v.snippet?.channelTitle || '',
      channelAvatarUrl: chMeta.avatarUrl || '',
      subscribers: chMeta.subscribers || 0,
      views,
      likes: Number(v.statistics?.likeCount ?? 0),
      duration: dur.label,
      durationSeconds: dur.seconds,
      publishedAt: v.snippet?.publishedAt || '',
      publishedAgo: formatRelativeAgo(v.snippet?.publishedAt)
    };
  });

  const filtered =
    formatProfile === 'shorts'
      ? parsed.filter((v) => v.durationSeconds > 0 && v.durationSeconds <= 180)
      : parsed;

  return {
    formatProfile,
    categoryId: safeCategory,
    regionCode: safeRegion,
    totalFetched: parsed.length,
    items: filtered.slice(0, 21)
  };
}

// 4. SIMILAR CHANNELS (Derived from niche channels' featured channels in brandingSettings)
export async function fetchLiveSimilarChannels(accessToken, nicheChannels = [], ownChannelId = '', recordQuota) {
  const existingIds = new Set(
    nicheChannels.map((c) => String(c.competitorChannelId || c.id || '')).filter(Boolean)
  );
  const existingHandles = new Set(
    nicheChannels.map((c) => String(c.handle || '').toLowerCase()).filter(Boolean)
  );
  if (ownChannelId) existingIds.add(String(ownChannelId));

  const candidateIds = new Map(); // id -> sourceNicheTitle
  const candidateHandles = new Map(); // handleLower -> { raw, sourceNicheTitle }

  for (const nc of nicheChannels) {
    const feats = Array.isArray(nc.featuredChannels) ? nc.featuredChannels : [];
    for (const ref of feats) {
      const str = String(ref || '').trim();
      if (!str) continue;
      if (/^UC[A-Za-z0-9_-]{22}$/.test(str)) {
        if (!existingIds.has(str) && !candidateIds.has(str)) {
          candidateIds.set(str, nc.title || nc.handle);
        }
      } else if (str.startsWith('@')) {
        const lower = str.toLowerCase();
        if (!existingHandles.has(lower) && !candidateHandles.has(lower)) {
          candidateHandles.set(lower, { raw: str, source: nc.title || nc.handle });
        }
      }
    }
  }

  const results = [];
  const seenIds = new Set(existingIds);

  const idList = Array.from(candidateIds.keys()).slice(0, 25);
  if (idList.length > 0) {
    try {
      const chData = await ytJson(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(idList.join(','))}`,
        accessToken,
        'youtube.channels.list (similar by id)',
        1,
        recordQuota
      );
      for (const ch of chData?.items || []) {
        if (seenIds.has(ch.id)) continue;
        seenIds.add(ch.id);
        const thumbs = ch.snippet?.thumbnails || {};
        results.push({
          id: ch.id,
          channelId: ch.id,
          name: ch.snippet?.title || ch.id,
          handle: ch.snippet?.customUrl || `@${(ch.snippet?.title || '').replace(/\s+/g, '').toLowerCase()}`,
          avatarUrl: thumbs.default?.url || thumbs.medium?.url || thumbs.high?.url || '',
          subs: Number(ch.statistics?.subscriberCount ?? 0),
          videoCount: Number(ch.statistics?.videoCount ?? 0),
          sourceLabel: 'From your niche list',
          featuredBy: candidateIds.get(ch.id) || ''
        });
      }
    } catch {
      // Ignore failed batch lookup
    }
  }

  const handleList = Array.from(candidateHandles.values()).slice(0, 6);
  for (const item of handleList) {
    try {
      const chData = await ytJson(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&forHandle=${encodeURIComponent(item.raw)}`,
        accessToken,
        'youtube.channels.list (similar by handle)',
        1,
        recordQuota
      );
      const ch = chData?.items?.[0];
      if (!ch || seenIds.has(ch.id)) continue;
      seenIds.add(ch.id);
      const thumbs = ch.snippet?.thumbnails || {};
      results.push({
        id: ch.id,
        channelId: ch.id,
        name: ch.snippet?.title || item.raw,
        handle: ch.snippet?.customUrl || item.raw,
        avatarUrl: thumbs.default?.url || thumbs.medium?.url || thumbs.high?.url || '',
        subs: Number(ch.statistics?.subscriberCount ?? 0),
        videoCount: Number(ch.statistics?.videoCount ?? 0),
        sourceLabel: 'From your niche list',
        featuredBy: item.source || ''
      });
    } catch {
      // Skip invalid handles found in descriptions
    }
  }

  return results;
}

// 5. KEYWORDS (Server-side YouTube autocomplete suggestions + search.list top 10)
export async function fetchYouTubeSuggestions(query) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ) return { available: true, suggestions: [] };
  try {
    const res = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(cleanQ)}`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Youlyx/1.0)' },
        signal: AbortSignal.timeout(3500)
      }
    );
    if (!res.ok) return { available: false, suggestions: [] };
    const json = await res.json();
    const list = Array.isArray(json?.[1])
      ? json[1].map((s) => String(s || '').trim()).filter(Boolean)
      : [];
    return { available: true, suggestions: list.slice(0, 12) };
  } catch {
    return { available: false, suggestions: [] };
  }
}

export async function fetchLiveKeywordAnalysis(accessToken, rawQuery, recordQuota) {
  const keyword = String(rawQuery || '').trim();
  if (!keyword) throw new Error('Enter a keyword to analyze.');

  const suggestResult = await fetchYouTubeSuggestions(keyword);
  const suggestions = suggestResult.suggestions;

  // search.list (100 units) used ONLY by Keywords
  const searchData = await ytJson(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=10&q=${encodeURIComponent(keyword)}`,
    accessToken,
    'youtube.search.list',
    100,
    recordQuota
  );

  const searchItems = searchData?.items || [];
  const videoIds = searchItems.map((it) => it.id?.videoId).filter(Boolean);
  const channelIds = Array.from(
    new Set(searchItems.map((it) => it.snippet?.channelId).filter(Boolean))
  );

  const videoStatsMap = new Map();
  if (videoIds.length > 0) {
    const vData = await ytJson(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(videoIds.join(','))}`,
      accessToken,
      'youtube.videos.list (keywords top10)',
      1,
      recordQuota
    );
    for (const v of vData?.items || []) {
      const dur = parseIsoDuration(v.contentDetails?.duration);
      videoStatsMap.set(v.id, {
        views: Number(v.statistics?.viewCount ?? 0),
        duration: dur.label,
        durationSeconds: dur.seconds,
        publishedAt: v.snippet?.publishedAt || ''
      });
    }
  }

  const channelSubsMap = new Map();
  if (channelIds.length > 0) {
    const cData = await ytJson(
      `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(channelIds.join(','))}`,
      accessToken,
      'youtube.channels.list (keywords top10)',
      1,
      recordQuota
    );
    for (const c of cData?.items || []) {
      const thumbs = c.snippet?.thumbnails || {};
      channelSubsMap.set(c.id, {
        subs: Number(c.statistics?.subscriberCount ?? 0),
        avatarUrl: thumbs.default?.url || thumbs.medium?.url || '',
        handle: c.snippet?.customUrl || c.snippet?.title || ''
      });
    }
  }

  const topVideos = searchItems
    .map((it) => {
      const vidId = it.id?.videoId || '';
      if (!vidId) return null;
      const vs = videoStatsMap.get(vidId) || { views: 0, duration: '00:00', durationSeconds: 0 };
      const cs = channelSubsMap.get(it.snippet?.channelId || '') || { subs: 0, avatarUrl: '', handle: '' };
      return {
        videoId: vidId,
        title: it.snippet?.title || '',
        thumbnailUrl: `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`,
        channelId: it.snippet?.channelId || '',
        channelTitle: it.snippet?.channelTitle || '',
        channelHandle: cs.handle || it.snippet?.channelTitle || '',
        channelAvatarUrl: cs.avatarUrl || '',
        views: vs.views,
        channelSubs: cs.subs,
        duration: vs.duration
      };
    })
    .filter(Boolean);

  const medianViews = computeMedianNumber(topVideos.map((v) => v.views));
  const medianSubs = computeMedianNumber(topVideos.map((v) => v.channelSubs));

  const kwLower = keyword.toLowerCase();
  const suggestionCount = suggestions.length;
  const matchIdx = suggestions.findIndex((s) => s.toLowerCase().includes(kwLower));
  const suggestionRank = matchIdx >= 0 ? matchIdx + 1 : suggestionCount > 0 ? 1 : 0;

  const demandProxy = suggestResult.available
    ? Math.min(
        100,
        Math.round(
          (Math.min(suggestionCount, 10) / 10) * 55 +
            (suggestionRank > 0 ? ((11 - Math.min(suggestionRank, 10)) / 10) * 45 : 15)
        )
      )
    : 50;

  const viewsLog = Math.min(100, (Math.log10(Math.max(1, medianViews)) / 6.5) * 100);
  const subsLog = Math.min(100, (Math.log10(Math.max(1, medianSubs)) / 6.5) * 100);
  const competitionProxy = Math.round(viewsLog * 0.55 + subsLog * 0.45);

  const opportunityScore = Math.max(
    1,
    Math.min(99, Math.round(demandProxy * 0.55 + (100 - competitionProxy) * 0.45))
  );

  const verdictStatus = opportunityScore >= 65 ? 'good' : opportunityScore >= 40 ? 'fix' : 'problem';
  const verdictText = opportunityScore >= 65 ? 'Good' : opportunityScore >= 40 ? 'Okay' : 'Hard';

  return {
    keyword,
    opportunityScore,
    verdictStatus,
    verdictText,
    suggestAvailable: suggestResult.available,
    suggestionCount,
    suggestionRank,
    medianViews,
    medianSubs,
    suggestions,
    topVideos
  };
}

export async function fetchLiveCommentsPayload(accessToken, recordQuota) {
  const channel = await fetchAuthenticatedChannel(accessToken, recordQuota);
  const data = await ytJson(
    `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${encodeURIComponent(channel.channelId)}&maxResults=25`,
    accessToken,
    'youtube.commentThreads.list',
    1,
    recordQuota
  );

  const items = data?.items || [];
  const videoTitleCache = new Map();
  const videoIds = Array.from(new Set(items.map((it) => it.snippet?.videoId).filter(Boolean)));
  if (videoIds.length) {
    const vData = await ytJson(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoIds.slice(0, 15).join(','))}`,
      accessToken,
      'youtube.videos.list',
      1,
      recordQuota
    );
    for (const v of vData?.items || []) {
      videoTitleCache.set(v.id, v.snippet?.title || 'Channel Video');
    }
  }

  const comments = items.map((thread, idx) => {
    const top = thread.snippet?.topLevelComment?.snippet || {};
    const author = top.authorDisplayName || '@viewer';
    const authorAvatarUrl = top.authorProfileImageUrl || '';
    const cleanInitials =
      author
        .replace(/^@/, '')
        .split(/[\s_-]+/)
        .slice(0, 2)
        .map((s) => s.charAt(0).toUpperCase())
        .join('') || 'YT';
    const text = top.textOriginal || top.textDisplay || '';
    const videoId = thread.snippet?.videoId || '';
    const videoTitle = videoTitleCache.get(videoId) || 'Channel Video';
    const replies = thread.replies?.comments || [];
    const ownerReply =
      replies.find((r) => r.snippet?.authorChannelId?.value === channel.channelId) || replies[0];
    const isQuestion = text.includes('?') || /^(how|what|why|when|can|should|does|is|where|which)\b/i.test(text);
    const sentiment = /love|great|awesome|thanks|helpful|clean|best|amazing|clear|good/i.test(text)
      ? 'positive'
      : /bug|broken|slow|issue|bad|hate|confusing|stuck|wrong|error/i.test(text)
        ? 'critical'
        : 'neutral';

    return {
      id: thread.id,
      parentId: thread.snippet?.topLevelComment?.id || thread.id,
      author: author.startsWith('@') ? author : `@${author}`,
      authorAvatarUrl,
      initials: cleanInitials.slice(0, 2),
      avatarTone: sentiment === 'positive' ? 'good' : sentiment === 'critical' ? 'problem' : 'accent',
      videoId,
      videoTitle,
      text,
      publishedAt: formatRelativeAgo(top.publishedAt),
      likes: Number(top.likeCount ?? 0),
      isQuestion,
      isSuperfan: Number(top.likeCount ?? 0) >= 5,
      priorComments: 1,
      sentiment,
      topic: 'Channel Feedback',
      priority: 95 - idx,
      answered: Boolean(ownerReply),
      creatorReply: ownerReply
        ? {
            author: channel.channelHandle || channel.channelTitle,
            text: ownerReply.snippet?.textOriginal || '',
            postedAt: formatRelativeAgo(ownerReply.snippet?.publishedAt)
          }
        : null,
      defaultDrafts: {
        direct: `${author.startsWith('@') ? author : `@${author}`} Thanks for watching — appreciate the feedback on this upload.`
      }
    };
  });

  const videos = Array.from(new Set(comments.map((c) => c.videoId).filter(Boolean))).map((id) => ({
    id,
    title: videoTitleCache.get(id) || 'Channel Video'
  }));

  return {
    mode: 'Live',
    channel: channel.channelHandle || channel.channelTitle,
    videos,
    comments
  };
}

export async function fetchLiveVideosPayload(accessToken, recordQuota) {
  const channel = await fetchAuthenticatedChannel(accessToken, recordQuota);
  const videos = await fetchUploadsVideos(accessToken, channel.uploadsPlaylistId, recordQuota, 15);
  const medianViews = computeMedianViews(videos);
  return {
    mode: 'Live',
    channel: { ...channel, videoCount: videos.length, medianViews },
    videos: videos.map((v) => ({
      ...v,
      views: v.viewsNum,
      likes: v.likesNum,
      commentCount: v.commentsNum,
      publishedAtIso: v.publishedAt,
      outlierScore: medianViews > 0 ? Number((v.viewsNum / medianViews).toFixed(1)) : null
    }))
  };
}

export async function fetchLiveChaptersPayload(accessToken, requestedVideoId, recordQuota) {
  const channel = await fetchAuthenticatedChannel(accessToken, recordQuota);
  const videos = await fetchUploadsVideos(accessToken, channel.uploadsPlaylistId, recordQuota, 12);
  const byVideo = {};
  for (const v of videos) {
    const parsed = [];
    const lines = String(v.description || '').split(/\r?\n/);
    for (const line of lines) {
      const m = line.trim().match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+[-–—]?\s*(.+)$/);
      if (m) {
        parsed.push({
          id: `ch-${v.id}-${parsed.length + 1}`,
          time: m[1].length === 4 ? `0${m[1]}` : m[1],
          title: m[2].trim()
        });
      }
    }
    byVideo[v.id] = parsed;
  }
  return {
    mode: 'Live',
    videos: videos.map((v) => ({
      id: v.id,
      videoId: v.id,
      title: v.title,
      duration: v.duration,
      durationSeconds: v.durationSeconds,
      thumbnailUrl: v.thumbnailUrl,
      keyword: v.targetKeyword
    })),
    selectedVideoId: byVideo[requestedVideoId] ? requestedVideoId : videos[0]?.id || '',
    byVideo
  };
}

export async function fetchVideosBatchStats(accessToken, videoIds = [], recordQuota) {
  const cleanIds = Array.from(
    new Set((Array.isArray(videoIds) ? videoIds : []).map((id) => String(id || '').trim()).filter(Boolean))
  ).slice(0, 50);
  if (cleanIds.length === 0) return [];

  const vids = await ytJson(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(cleanIds.join(','))}`,
    accessToken,
    'youtube.videos.list (snapshot batch)',
    1,
    recordQuota
  );
  return (vids?.items || []).map((v) => {
    const dur = parseIsoDuration(v.contentDetails?.duration);
    const thumbs = v.snippet?.thumbnails || {};
    return {
      id: v.id,
      videoId: v.id,
      title: v.snippet?.title || '',
      thumbnailUrl:
        thumbs.maxres?.url ||
        thumbs.high?.url ||
        thumbs.medium?.url ||
        `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
      publishedAt: v.snippet?.publishedAt || '',
      durationSeconds: dur.seconds,
      viewsNum: Number(v.statistics?.viewCount ?? 0),
      likesNum: Number(v.statistics?.likeCount ?? 0),
      commentsNum: Number(v.statistics?.commentCount ?? 0)
    };
  });
}

export async function fetchLiveTranscriptsPayload(accessToken, requestedVideoId, recordQuota) {
  const channel = await fetchAuthenticatedChannel(accessToken, recordQuota);
  const videos = await fetchUploadsVideos(accessToken, channel.uploadsPlaylistId, recordQuota, 12);
  const target = videos.find((v) => v.id === requestedVideoId) || videos[0] || null;

  const byVideo = {};
  const sourcesByVideo = {};

  for (const v of videos) {
    const lines = String(v.description || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 8)
      .map((line, idx) => {
        const m = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/);
        return {
          id: `tr-${v.id}-${idx + 1}`,
          time: m ? m[1] : formatDurationSeconds(idx * 45),
          text: m ? m[2] : line,
          highlight: idx < 2
        };
      });
    byVideo[v.id] = lines.length
      ? lines
      : [{ id: `tr-${v.id}-1`, time: '00:00', text: v.title, highlight: true }];
    sourcesByVideo[v.id] = 'description-fallback';
  }

  // Fetch real timestamped captions for the selected video (cached in SQLite)
  if (target?.id) {
    const real = await fetchRealYouTubeTranscript(target.id);
    if (real.ok && Array.isArray(real.segments) && real.segments.length > 0) {
      byVideo[target.id] = real.segments;
      sourcesByVideo[target.id] = real.source || 'youtube-captions';
    }
  }

  return {
    mode: 'Live',
    videos: videos.map((v) => ({
      id: v.id,
      videoId: v.id,
      title: v.title,
      duration: v.duration,
      thumbnailUrl: v.thumbnailUrl,
      transcriptSource: sourcesByVideo[v.id] || 'description-fallback'
    })),
    selectedVideoId: target ? target.id : '',
    sourcesByVideo,
    byVideo
  };
}

// Opt-in YouTube Write Helpers (only called when user explicitly enables Write Mode in Settings)
export async function updateYouTubeVideoMetadata(
  accessToken,
  { videoId, title, description, tags },
  recordQuota
) {
  const cleanId = String(videoId || '').trim();
  if (!cleanId) throw new Error('Missing videoId for update.');

  // 1. Fetch current snippet so categoryId & before snapshot are exact
  const currentRes = await ytJson(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(cleanId)}`,
    accessToken,
    'youtube.videos.list (pre-update)',
    1,
    recordQuota
  );
  const existing = currentRes?.items?.[0];
  if (!existing?.snippet) {
    throw new Error(`Video ${cleanId} not found on this channel.`);
  }

  const before = {
    title: existing.snippet.title || '',
    description: existing.snippet.description || '',
    tags: Array.isArray(existing.snippet.tags) ? existing.snippet.tags : [],
    categoryId: existing.snippet.categoryId || '28'
  };

  const nextSnippet = {
    title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 100) : before.title,
    description: typeof description === 'string' ? description.slice(0, 5000) : before.description,
    tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 30) : before.tags,
    categoryId: before.categoryId
  };

  const updateRes = await fetch(
    'https://www.googleapis.com/youtube/v3/videos?part=snippet',
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        id: cleanId,
        snippet: nextSnippet
      })
    }
  );
  recordQuota('youtube.videos.update', 50, false, updateRes.ok ? 'OK' : `HTTP_${updateRes.status}`);

  if (!updateRes.ok) {
    const errJson = await updateRes.json().catch(() => null);
    const msg = errJson?.error?.message || `YouTube videos.update failed (HTTP ${updateRes.status}).`;
    const err = new Error(msg);
    err.status = updateRes.status;
    throw err;
  }

  return { videoId: cleanId, before, after: nextSnippet };
}

export async function postYouTubeCommentReply(
  accessToken,
  { parentId, textOriginal },
  recordQuota
) {
  const cleanParent = String(parentId || '').trim();
  const cleanText = String(textOriginal || '').trim().slice(0, 10000);
  if (!cleanParent || !cleanText) {
    throw new Error('Both parentId and reply text are required.');
  }

  const replyRes = await fetch(
    'https://www.googleapis.com/youtube/v3/comments?part=snippet',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        snippet: {
          parentId: cleanParent,
          textOriginal: cleanText
        }
      })
    }
  );
  recordQuota('youtube.comments.insert', 50, false, replyRes.ok ? 'OK' : `HTTP_${replyRes.status}`);

  if (!replyRes.ok) {
    const errJson = await replyRes.json().catch(() => null);
    const msg = errJson?.error?.message || `YouTube comments.insert failed (HTTP ${replyRes.status}).`;
    const err = new Error(msg);
    err.status = replyRes.status;
    throw err;
  }

  const posted = await replyRes.json();
  return {
    id: posted.id || '',
    parentId: cleanParent,
    text: cleanText,
    publishedAt: posted?.snippet?.publishedAt || new Date().toISOString()
  };
}
