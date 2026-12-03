// Zero-Quota Recursive Long-Tail Keyword Expansion, YouTube Search Seasonality & Search Rank Tracker

import { fetchYouTubeSuggestions } from './youtube-live.mjs';

export function classifyKeywordIntent(phrase = '') {
  const lower = String(phrase || '').toLowerCase();
  if (/\b(vs|versus|alternative|alternatives|compared|compare|better than|or)\b/.test(lower)) {
    return 'Comparison';
  }
  if (/\b(fix|error|not working|broken|issue|problem|crash|slow|bug|troubleshoot|why does|why is)\b/.test(lower)) {
    return 'Problem / Fix';
  }
  if (/\b(how to|tutorial|guide|step by step|for beginners|beginner|learn|setup|install|course|explained)\b/.test(lower)) {
    return 'Tutorial';
  }
  if (/\b(best|top \d+|review|worth it|ranked|tier list|2025|2026|honest)\b/.test(lower)) {
    return 'Review / List';
  }
  return 'Discovery';
}

export function buildExpansionSeeds(seed = '', mode = 'modifiers') {
  const clean = String(seed || '').trim();
  if (!clean) return [];

  const modifierSeeds = [
    clean,
    `how to ${clean}`,
    `best ${clean}`,
    `${clean} tutorial`,
    `${clean} vs`,
    `${clean} for beginners`,
    `why ${clean}`,
    `${clean} fix`
  ];

  if (mode === 'deep') {
    const letters = 'abcdefghilmnoprstw'.split('');
    return [...modifierSeeds, ...letters.map((ch) => `${clean} ${ch}`)];
  }
  return modifierSeeds;
}

// 0 YouTube API Quota Units — expands real YouTube Autocomplete suggestions & clusters by viewer intent
export async function expandKeywordsZeroQuota(seed, { mode = 'modifiers', fetcher = fetchYouTubeSuggestions } = {}) {
  const clean = String(seed || '').trim();
  if (!clean) {
    return { query: '', quotaCost: 0, totalFound: 0, clusters: {}, keywords: [] };
  }

  const queries = buildExpansionSeeds(clean, mode);
  const seen = new Map();

  // Polite batches of 4 concurrent requests
  for (let i = 0; i < queries.length; i += 4) {
    const batch = queries.slice(i, i + 4);
    const results = await Promise.all(
      batch.map(async (q) => {
        const res = await fetcher(q);
        return { seedQuery: q, suggestions: Array.isArray(res?.suggestions) ? res.suggestions : [] };
      })
    );

    for (const r of results) {
      r.suggestions.forEach((rawPhrase, idx) => {
        const phrase = String(rawPhrase || '').trim();
        if (!phrase) return;
        const key = phrase.toLowerCase();
        const rankScore = Math.max(20, 96 - idx * 7);
        const existing = seen.get(key);
        if (!existing) {
          seen.set(key, {
            keyword: phrase,
            intent: classifyKeywordIntent(phrase),
            demandScore: rankScore,
            appearances: 1,
            bestRank: idx + 1,
            seedQuery: r.seedQuery
          });
        } else {
          existing.appearances += 1;
          existing.bestRank = Math.min(existing.bestRank, idx + 1);
          existing.demandScore = Math.min(99, Math.max(existing.demandScore, rankScore) + 4);
        }
      });
    }
  }

  const keywords = Array.from(seen.values()).sort(
    (a, b) => b.demandScore - a.demandScore || b.appearances - a.appearances
  );

  const clusters = {
    Tutorial: [],
    Comparison: [],
    'Problem / Fix': [],
    'Review / List': [],
    Discovery: []
  };
  for (const kw of keywords) {
    if (!clusters[kw.intent]) clusters[kw.intent] = [];
    clusters[kw.intent].push(kw);
  }

  return {
    query: clean,
    mode,
    quotaCost: 0,
    totalFound: keywords.length,
    clusters,
    keywords: keywords.slice(0, 80)
  };
}

// Pure trend-curve analyzer (shared by live Google Trends YouTube Search fetch & unit tests)
export function summarizeTrendCurve(points = []) {
  const valid = (Array.isArray(points) ? points : [])
    .map((p) => ({
      label: String(p.label || p.formattedAxisTime || p.time || ''),
      value: Number(p.value ?? p.val ?? 0)
    }))
    .filter((p) => Number.isFinite(p.value));

  if (valid.length < 4) {
    return {
      available: false,
      verdictStatus: 'info',
      verdictText: 'Unavailable',
      momentumPct: 0,
      recentAvg: 0,
      priorAvg: 0,
      peakLabel: '',
      peakValue: 0,
      points: valid
    };
  }

  const recentSlice = valid.slice(-Math.min(8, Math.floor(valid.length / 3) || 2));
  const priorSlice = valid.slice(0, valid.length - recentSlice.length);
  const avg = (arr) => arr.reduce((sum, p) => sum + p.value, 0) / Math.max(arr.length, 1);

  const recentAvg = Number(avg(recentSlice).toFixed(1));
  const priorAvg = Number(avg(priorSlice).toFixed(1));
  const momentumPct =
    priorAvg > 0
      ? Math.round(((recentAvg - priorAvg) / priorAvg) * 100)
      : recentAvg > 0
        ? 100
        : 0;

  let peak = valid[0];
  for (const p of valid) {
    if (p.value > peak.value) peak = p;
  }

  const verdictStatus = momentumPct >= 15 ? 'good' : momentumPct <= -15 ? 'problem' : 'fix';
  const verdictText = momentumPct >= 15 ? 'Rising' : momentumPct <= -15 ? 'Declining' : 'Steady';

  return {
    available: true,
    verdictStatus,
    verdictText,
    momentumPct,
    recentAvg,
    priorAvg,
    peakLabel: peak.label,
    peakValue: peak.value,
    points: valid
  };
}

// Best-effort 12-month Google Trends YouTube Search (gprop=youtube) fetcher (0 YouTube API units)
export async function fetchYouTubeTrendSeasonality(keyword, { geo = '' } = {}) {
  const clean = String(keyword || '').trim();
  if (!clean) return summarizeTrendCurve([]);

  try {
    const reqObj = {
      comparisonItem: [{ keyword: clean, geo: String(geo || '').toUpperCase(), time: 'today 12-m' }],
      category: 0,
      property: 'youtube'
    };
    const exploreUrl = `https://trends.google.com/trends/api/explore?hl=en-US&tz=0&req=${encodeURIComponent(JSON.stringify(reqObj))}`;
    const exploreRes = await fetch(exploreUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(4500)
    });
    if (!exploreRes.ok) return summarizeTrendCurve([]);

    const exploreText = (await exploreRes.text()).replace(/^\)\]\}'\s*/, '');
    const exploreJson = JSON.parse(exploreText);
    const widget = (exploreJson?.widgets || []).find((w) => w.id === 'TIMESERIES');
    if (!widget?.token || !widget?.request) return summarizeTrendCurve([]);

    const multiUrl = `https://trends.google.com/trends/api/widgetdata/multiline?hl=en-US&tz=0&req=${encodeURIComponent(JSON.stringify(widget.request))}&token=${encodeURIComponent(widget.token)}`;
    const multiRes = await fetch(multiUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(4500)
    });
    if (!multiRes.ok) return summarizeTrendCurve([]);

    const multiText = (await multiRes.text()).replace(/^\)\]\}'\s*/, '');
    const multiJson = JSON.parse(multiText);
    const timeline = Array.isArray(multiJson?.default?.timelineData)
      ? multiJson.default.timelineData
      : [];

    const points = timeline.map((row) => ({
      label: row.formattedAxisTime || row.formattedTime || '',
      value: Number(row.value?.[0] ?? 0)
    }));
    return summarizeTrendCurve(points);
  } catch {
    return summarizeTrendCurve([]);
  }
}

// Check where the creator's channel ranks (#1-#25) in YouTube Search for a target keyword
export async function checkChannelSearchRank({
  keyword,
  channelId,
  accessToken = '',
  apiKey = '',
  recordQuota
} = {}) {
  const cleanKw = String(keyword || '').trim();
  const cleanCh = String(channelId || '').trim();
  if (!cleanKw || !cleanCh) {
    throw new Error('Both keyword and connected channelId are required to check search rank.');
  }
  if (!accessToken && !apiKey) {
    const err = new Error('Connect Google OAuth or configure YOULYX_YOUTUBE_API_KEY.');
    err.status = 401;
    throw err;
  }

  const baseUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=25&q=${encodeURIComponent(cleanKw)}`;
  const finalUrl = accessToken ? baseUrl : `${baseUrl}&key=${encodeURIComponent(apiKey)}`;
  const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};

  const res = await fetch(finalUrl, { headers });
  if (typeof recordQuota === 'function') {
    recordQuota('youtube.search.list', 100, false, res.ok ? 'OK' : `HTTP_${res.status}`);
  }
  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    const err = new Error(errJson?.error?.message || `Search rank check failed (HTTP ${res.status}).`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const items = Array.isArray(data?.items) ? data.items : [];
  const idx = items.findIndex((it) => it?.snippet?.channelId === cleanCh);

  return {
    keyword: cleanKw,
    channelId: cleanCh,
    rank: idx >= 0 ? idx + 1 : null,
    videoId: idx >= 0 ? items[idx]?.id?.videoId || '' : '',
    videoTitle: idx >= 0 ? items[idx]?.snippet?.title || '' : '',
    totalChecked: items.length,
    checkedAt: new Date().toISOString()
  };
}
