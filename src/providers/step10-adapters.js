// Live helpers for studio, optimization, social, and library pages (zero fabricated data)

export const STEP10_VIDEOS = [];

let liveVideosLoaded = false;

export function parseTimestampSeconds(ts = '00:00') {
  const parts = String(ts || '00:00')
    .trim()
    .split(':')
    .map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

export function formatSecondsAsTimestamp(totalSec = 0) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export async function syncLiveChannelVideos({ force = false } = {}) {
  if (liveVideosLoaded && !force && STEP10_VIDEOS.length > 0) {
    return STEP10_VIDEOS;
  }
  try {
    const res = await fetch('/api/youtube/videos');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data.videos) && data.videos.length > 0) {
      STEP10_VIDEOS.length = 0;
      for (const v of data.videos) {
        const words = String(v.title || '')
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length > 2)
          .slice(0, 3)
          .join(' ');
        STEP10_VIDEOS.push({
          id: v.id,
          title: v.title,
          runtime: v.duration || '00:00',
          duration: v.duration || '00:00',
          durationSeconds: Number(v.durationSeconds) || parseTimestampSeconds(v.duration || '00:00'),
          views: Number(v.viewsNum ?? v.views) || 0,
          likes: Number(v.likesNum ?? v.likes) || 0,
          commentCount: Number(v.commentsNum ?? v.commentCount) || 0,
          publishedAt: v.publishedAt || '',
          publishedAtIso: v.publishedAtIso || v.publishedAt || '',
          description: v.description || '',
          tags: Array.isArray(v.tags) ? v.tags : [],
          keyword: v.targetKeyword || words || 'youtube video',
          thumbnailUrl: v.thumbnailUrl || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`
        });
      }
      liveVideosLoaded = true;
    }
  } catch {
    // Keep current list if network error
  }
  return STEP10_VIDEOS;
}

export const ScriptsAdapter = {
  clampBeatsToDuration(beats = [], maxDurationSeconds = 0) {
    if (!Array.isArray(beats)) return [];
    const maxSec = Number(maxDurationSeconds) || 0;
    if (maxSec <= 0) return beats;
    return beats
      .map((b) => {
        const sec = parseTimestampSeconds(b.time);
        const clamped = Math.min(sec, maxSec);
        return {
          ...b,
          time: formatSecondsAsTimestamp(clamped)
        };
      })
      .filter((b, idx, arr) => idx === 0 || parseTimestampSeconds(b.time) <= maxSec);
  },

  formatPlainText(script) {
    return (script?.beats || [])
      .map((b) => `[${b.time}] ${b.label}: ${b.text}`)
      .join('\n\n');
  }
};

export const StudioAdapter = {
  TYPES: ['All', 'Shorts Clip', 'B-Roll', 'Voiceover', 'Music', 'Motion Graphic'],

  getInitialAssets() {
    return [];
  }
};

export const AbTestsAdapter = {
  getInitialTests() {
    return [];
  }
};

export const ChaptersAdapter = {
  getInitialByVideo() {
    return {};
  },

  formatBlock(chapters = []) {
    return chapters
      .filter((c) => String(c.time || '').trim() || String(c.title || '').trim())
      .map((c) => `${String(c.time || '').trim() || '00:00'} ${String(c.title || '').trim()}`)
      .join('\n');
  }
};

export const TranscriptsAdapter = {
  getByVideo(videos = STEP10_VIDEOS) {
    const out = {};
    for (const v of videos) {
      const descLines = String(v.description || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
        .slice(0, 6);
      out[v.id] = descLines.map((line, i) => ({
        id: `tr-${i + 1}`,
        time: formatSecondsAsTimestamp(
          Math.min(i * 15, Math.max(0, Number(v.durationSeconds) || 0))
        ),
        text: line.slice(0, 140),
        highlight: i === 0
      }));
    }
    return out;
  },

  formatTranscript(lines = []) {
    return lines.map((l) => `[${l.time}] ${l.text}`).join('\n');
  },

  formatSrt(lines = []) {
    return lines
      .map((l, idx) => `${idx + 1}\n00:${l.time},000 --> 00:${l.time},500\n${l.text}`)
      .join('\n\n');
  }
};

export const SocialOutliersAdapter = {
  getItems() {
    return [];
  }
};

export const SchedulerAdapter = {
  PLATFORMS: ['YouTube Shorts', 'TikTok', 'Instagram Reels'],
  SLOTS: ['Next peak window', '+1 day peak', '+3 days peak', 'Save as draft'],

  getAccounts() {
    return [];
  },

  getInitialPosts() {
    return [];
  }
};

export const ChangeHistoryAdapter = {
  getInitialLogs() {
    return [];
  }
};
