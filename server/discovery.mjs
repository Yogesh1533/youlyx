// Zero-Quota YouTube RSS Monitor, Byte-Hash Thumbnail Archiving & Hidden Small-Channel Outlier Discovery

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { decodeHtmlEntities } from './transcripts.mjs';
import { computeMedianNumber, parseIsoDuration } from './youtube-live.mjs';

export function parseYouTubeRssFeed(xml = '') {
  const raw = String(xml || '');
  if (!raw || !raw.includes('<entry>')) return [];

  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;

  const extractTag = (block, tagName) => {
    const m = block.match(new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i'));
    return m ? decodeHtmlEntities(m[1]) : '';
  };

  while ((match = entryRegex.exec(raw)) !== null) {
    const block = match[1];
    const videoId = extractTag(block, 'yt:videoId');
    if (!videoId) continue;
    const channelId = extractTag(block, 'yt:channelId');
    const title = extractTag(block, 'title');
    const publishedAt = extractTag(block, 'published');
    const authorName = extractTag(block, 'name');
    const viewsMatch = block.match(/<media:statistics\b[^>]*\bviews="(\d+)"/i);
    const likesMatch = block.match(/<media:starRating\b[^>]*\bcount="(\d+)"/i);
    const thumbMatch = block.match(/<media:thumbnail\b[^>]*\burl="([^"]+)"/i);

    entries.push({
      id: videoId,
      videoId,
      channelId,
      channelTitle: authorName,
      title,
      publishedAt,
      views: Number(viewsMatch?.[1] || 0),
      viewsNum: Number(viewsMatch?.[1] || 0),
      likes: Number(likesMatch?.[1] || 0),
      likesNum: Number(likesMatch?.[1] || 0),
      thumbnailUrl: thumbMatch?.[1] || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    });
  }
  return entries;
}

export async function fetchChannelRssFeed(channelId) {
  const cleanId = String(channelId || '').trim();
  if (!/^UC[A-Za-z0-9_-]{22}$/.test(cleanId)) {
    return { ok: false, channelId: cleanId, entries: [], error: 'Invalid UC channel ID.' };
  }
  try {
    const res = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(cleanId)}`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Youlyx/1.0)' },
        signal: AbortSignal.timeout(5000)
      }
    );
    if (!res.ok) {
      return { ok: false, channelId: cleanId, entries: [], error: `RSS HTTP ${res.status}` };
    }
    const xml = await res.text();
    const entries = parseYouTubeRssFeed(xml);
    return { ok: true, channelId: cleanId, entries };
  } catch (err) {
    return { ok: false, channelId: cleanId, entries: [], error: String(err?.message || 'RSS fetch failed') };
  }
}

export function hashThumbnailBytes(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function fetchThumbnailFingerprint(videoId, archiveDir) {
  const cleanId = String(videoId || '').trim();
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(cleanId)) {
    return { ok: false, error: 'Invalid videoId.' };
  }
  try {
    const url = `https://i.ytimg.com/vi/${encodeURIComponent(cleanId)}/hqdefault.jpg`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) {
      return { ok: false, error: `Thumbnail HTTP ${res.status}` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 512) {
      return { ok: false, error: 'Thumbnail payload too small.' };
    }
    const sha256 = hashThumbnailBytes(buf);
    const fileName = `${cleanId}-${sha256.slice(0, 12)}.jpg`;

    if (archiveDir) {
      fs.mkdirSync(archiveDir, { recursive: true });
      const targetPath = path.join(archiveDir, fileName);
      if (!fs.existsSync(targetPath)) {
        fs.writeFileSync(targetPath, buf);
      }
    }

    return {
      ok: true,
      videoId: cleanId,
      sha256,
      fileName,
      byteLength: buf.length,
      archiveUrl: `/api/thumb-archive/${fileName}`
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || 'Thumbnail fetch failed') };
  }
}

// Hidden Small-Channel Outlier Discovery (supports OAuth token OR plain YOULYX_YOUTUBE_API_KEY)
async function ytAuthOrKeyJson(url, { accessToken, apiKey }, endpointName, cost, recordQuota) {
  const finalUrl = accessToken
    ? url
    : `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(apiKey)}`;
  const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
  const res = await fetch(finalUrl, { headers });
  if (typeof recordQuota === 'function') {
    recordQuota(endpointName, cost, false, res.ok ? 'OK' : `HTTP_${res.status}`);
  }
  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    const msg = errJson?.error?.message || `YouTube API returned HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export async function discoverHiddenOutliers({
  query,
  maxSubscribers = 100_000,
  days = 180,
  formatProfile = 'longform',
  accessToken = '',
  apiKey = '',
  recordQuota
} = {}) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ) throw new Error('Enter a niche topic to discover hidden outliers.');
  if (!accessToken && !apiKey) {
    const err = new Error('Connect Google OAuth in Settings or set YOULYX_YOUTUBE_API_KEY in .env.');
    err.status = 401;
    throw err;
  }

  const publishedAfter = new Date(Date.now() - Math.max(7, Math.min(365, Number(days) || 180)) * 86400 * 1000).toISOString();
  const authOpts = { accessToken, apiKey };

  // 1. Search candidate videos (100 quota units)
  const searchData = await ytAuthOrKeyJson(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=20&order=relevance&publishedAfter=${encodeURIComponent(publishedAfter)}&q=${encodeURIComponent(cleanQ)}`,
    authOpts,
    'youtube.search.list',
    100,
    recordQuota
  );

  const searchItems = searchData?.items || [];
  const videoIds = searchItems.map((it) => it.id?.videoId).filter(Boolean);
  const channelIds = Array.from(new Set(searchItems.map((it) => it.snippet?.channelId).filter(Boolean)));
  if (videoIds.length === 0) return { query: cleanQ, items: [] };

  // 2. Batch video stats (1 unit) + channel stats (1 unit)
  const [vData, cData] = await Promise.all([
    ytAuthOrKeyJson(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(videoIds.join(','))}`,
      authOpts,
      'youtube.videos.list (discover)',
      1,
      recordQuota
    ),
    ytAuthOrKeyJson(
      `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(channelIds.join(','))}`,
      authOpts,
      'youtube.channels.list (discover)',
      1,
      recordQuota
    )
  ]);

  const chMap = new Map();
  for (const c of cData?.items || []) {
    const thumbs = c.snippet?.thumbnails || {};
    chMap.set(c.id, {
      channelId: c.id,
      title: c.snippet?.title || '',
      handle: c.snippet?.customUrl || c.snippet?.title || '',
      avatarUrl: thumbs.default?.url || thumbs.medium?.url || '',
      subscribers: Number(c.statistics?.subscriberCount ?? 0),
      videoCount: Number(c.statistics?.videoCount ?? 0)
    });
  }

  const maxSubsNum = Number(maxSubscribers || 0);
  const candidates = [];

  for (const v of vData?.items || []) {
    const chId = v.snippet?.channelId || '';
    const ch = chMap.get(chId);
    if (!ch) continue;
    if (maxSubsNum > 0 && ch.subscribers > maxSubsNum) continue;

    const dur = parseIsoDuration(v.contentDetails?.duration);
    if (formatProfile === 'shorts' && (dur.seconds <= 0 || dur.seconds > 180)) continue;

    const views = Number(v.statistics?.viewCount ?? 0);
    if (views <= 0) continue;

    const viewsPerSub = Number((views / Math.max(ch.subscribers, 1)).toFixed(2));
    candidates.push({
      videoId: v.id,
      title: v.snippet?.title || '',
      thumbnailUrl: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
      publishedAt: v.snippet?.publishedAt || '',
      duration: dur.label,
      durationSeconds: dur.seconds,
      views,
      likes: Number(v.statistics?.likeCount ?? 0),
      comments: Number(v.statistics?.commentCount ?? 0),
      channelId: chId,
      channelTitle: ch.title,
      channelHandle: ch.handle,
      channelAvatarUrl: ch.avatarUrl,
      subscribers: ch.subscribers,
      viewsPerSub,
      channelMedianViews: 0,
      outlierScore: viewsPerSub
    });
  }

  // 3. Zero-quota RSS rolling median lookup for top 10 unique candidate channels!
  const topCandidateChannelIds = Array.from(
    new Set(
      [...candidates]
        .sort((a, b) => b.viewsPerSub - a.viewsPerSub)
        .map((c) => c.channelId)
    )
  ).slice(0, 10);

  const rssMedians = new Map();
  await Promise.all(
    topCandidateChannelIds.map(async (cid) => {
      const rss = await fetchChannelRssFeed(cid);
      if (rss.ok && rss.entries.length > 0) {
        const med = computeMedianNumber(rss.entries.map((e) => e.views));
        if (med > 0) rssMedians.set(cid, med);
      }
    })
  );

  const scored = candidates
    .map((item) => {
      const med = rssMedians.get(item.channelId) || 0;
      const outlierScore =
        med > 0 ? Number((item.views / med).toFixed(2)) : item.viewsPerSub;
      return {
        ...item,
        channelMedianViews: med,
        outlierScore,
        baselineSource: med > 0 ? 'rss-15-median' : 'views-per-sub'
      };
    })
    .sort((a, b) => b.outlierScore - a.outlierScore || b.viewsPerSub - a.viewsPerSub)
    .slice(0, 15);

  return { query: cleanQ, maxSubscribers: maxSubsNum, items: scored };
}
