// Real YouTube Transcript Fetcher & Retention-to-Transcript Drop-Off Analyzer (zero external deps)

import { getCachedTranscript, saveCachedTranscript } from './db.mjs';

export function formatSecTimestamp(secTotal = 0) {
  const sec = Math.max(0, Math.floor(Number(secTotal) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function decodeHtmlEntities(raw = '') {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseTimedTextXml(xml = '', videoId = 'vid') {
  const segments = [];
  const regex = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
  let match;
  let idx = 0;

  while ((match = regex.exec(String(xml || ''))) !== null) {
    const attrs = match[1] || '';
    const startMatch = attrs.match(/\bstart="([^"]+)"/i);
    const durMatch = attrs.match(/\bdur="([^"]+)"/i);
    const startSec = Number(startMatch?.[1] || 0);
    const durationSec = Number(durMatch?.[1] || 0);
    const text = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' '));
    if (!text) continue;
    idx += 1;
    segments.push({
      id: `tr-${videoId}-${idx}`,
      startSec: Number(startSec.toFixed(2)),
      durationSec: Number(durationSec.toFixed(2)),
      time: formatSecTimestamp(startSec),
      text,
      highlight: startSec <= 30
    });
  }
  return segments;
}

export function parseJson3Captions(payload, videoId = 'vid') {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  const segments = [];
  let idx = 0;

  for (const ev of events) {
    if (!Array.isArray(ev?.segs)) continue;
    const text = decodeHtmlEntities(ev.segs.map((s) => s?.utf8 || '').join(''));
    if (!text) continue;
    const startSec = Number((Number(ev.tStartMs || 0) / 1000).toFixed(2));
    const durationSec = Number((Number(ev.dDurationMs || 0) / 1000).toFixed(2));
    idx += 1;
    segments.push({
      id: `tr-${videoId}-${idx}`,
      startSec,
      durationSec,
      time: formatSecTimestamp(startSec),
      text,
      highlight: startSec <= 30
    });
  }
  return segments;
}

export function extractCaptionTracksFromHtml(html = '') {
  const marker = '"captionTracks":';
  const startIdx = String(html || '').indexOf(marker);
  if (startIdx === -1) return [];

  const arrStart = html.indexOf('[', startIdx + marker.length);
  if (arrStart === -1) return [];

  let depth = 0;
  let inString = false;
  let escaped = false;
  let arrEnd = -1;

  for (let i = arrStart; i < html.length && i < arrStart + 100_000; i += 1) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      depth += 1;
    } else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        arrEnd = i;
        break;
      }
    }
  }

  if (arrEnd === -1) return [];
  try {
    const parsed = JSON.parse(html.slice(arrStart, arrEnd + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function pickPreferredCaptionTrack(tracks = [], lang = 'en') {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  const target = String(lang || 'en').toLowerCase();

  // 1. Prefer manual captions in target language
  const manualExact = tracks.find(
    (t) => String(t?.languageCode || '').toLowerCase() === target && t?.kind !== 'asr'
  );
  if (manualExact) return manualExact;

  // 2. Auto-generated captions in target language
  const asrExact = tracks.find(
    (t) => String(t?.languageCode || '').toLowerCase() === target
  );
  if (asrExact) return asrExact;

  // 3. Language prefix match (e.g. en-US)
  const prefixMatch = tracks.find((t) =>
    String(t?.languageCode || '').toLowerCase().startsWith(target)
  );
  if (prefixMatch) return prefixMatch;

  // 4. First available track
  return tracks[0];
}

export async function fetchRealYouTubeTranscript(videoId, { lang = 'en', force = false } = {}) {
  const cleanId = String(videoId || '').trim();
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(cleanId)) {
    return { ok: false, videoId: cleanId, segments: [], plainText: '', error: 'Invalid YouTube videoId.' };
  }

  if (!force) {
    const cached = getCachedTranscript(cleanId);
    if (cached && cached.segments.length > 0) {
      return { ok: true, cached: true, ...cached };
    }
  }

  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(cleanId)}&hl=en`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      signal: AbortSignal.timeout(7000)
    });
    if (!watchRes.ok) {
      return {
        ok: false,
        videoId: cleanId,
        segments: [],
        plainText: '',
        error: `YouTube watch page returned HTTP ${watchRes.status}.`
      };
    }
    const html = await watchRes.text();
    const tracks = extractCaptionTracksFromHtml(html);
    const track = pickPreferredCaptionTrack(tracks, lang);
    if (!track?.baseUrl) {
      return {
        ok: false,
        videoId: cleanId,
        segments: [],
        plainText: '',
        error: 'No public caption tracks found for this video.'
      };
    }

    const trackLang = String(track.languageCode || lang || 'en');
    const sourceLabel = track.kind === 'asr' ? 'youtube-auto-captions' : 'youtube-captions';

    // Try JSON3 first, fall back to XML timedtext
    let segments = [];
    const json3Url = track.baseUrl.includes('fmt=')
      ? track.baseUrl.replace(/fmt=[^&]+/, 'fmt=json3')
      : `${track.baseUrl}&fmt=json3`;

    const capRes = await fetch(json3Url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Youlyx/1.0)' },
      signal: AbortSignal.timeout(6000)
    });

    if (capRes.ok) {
      const bodyText = await capRes.text();
      if (bodyText.trim().startsWith('{')) {
        try {
          segments = parseJson3Captions(JSON.parse(bodyText), cleanId);
        } catch {
          segments = [];
        }
      } else if (bodyText.includes('<text')) {
        segments = parseTimedTextXml(bodyText, cleanId);
      }
    }

    if (segments.length === 0) {
      const xmlRes = await fetch(track.baseUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Youlyx/1.0)' },
        signal: AbortSignal.timeout(6000)
      });
      if (xmlRes.ok) {
        const xmlText = await xmlRes.text();
        segments = parseTimedTextXml(xmlText, cleanId);
      }
    }

    if (segments.length === 0) {
      return {
        ok: false,
        videoId: cleanId,
        segments: [],
        plainText: '',
        error: 'Caption track returned zero transcript segments.'
      };
    }

    const plainText = segments.map((s) => `[${s.time}] ${s.text}`).join('\n');
    const saved = saveCachedTranscript(cleanId, {
      language: trackLang,
      source: sourceLabel,
      segments,
      plainText
    });

    return {
      ok: true,
      cached: false,
      ...(saved || {
        videoId: cleanId,
        language: trackLang,
        source: sourceLabel,
        segments,
        plainText
      })
    };
  } catch (err) {
    return {
      ok: false,
      videoId: cleanId,
      segments: [],
      plainText: '',
      error: String(err?.message || 'Transcript fetch failed.')
    };
  }
}

// Correlate YouTube Analytics audienceWatchRatio curve with timestamped transcript segments
export function analyzeRetentionDropoffs({
  retentionCurve = [],
  transcriptSegments = [],
  durationSeconds = 0,
  topN = 4
} = {}) {
  const curve = Array.isArray(retentionCurve)
    ? [...retentionCurve]
        .map((p) => ({
          pctElapsed: Number(p.pctElapsed ?? Math.round((Number(p.ratio) || 0) * 100)),
          watchPct: Number(p.watchPct ?? Number(((Number(p.watchRatio) || 0) * 100).toFixed(1))),
          relativePerformance: Number(p.relativePerformance ?? 0)
        }))
        .sort((a, b) => a.pctElapsed - b.pctElapsed)
    : [];

  const segs = Array.isArray(transcriptSegments) ? transcriptSegments : [];
  const inferredDuration =
    Number(durationSeconds) > 0
      ? Number(durationSeconds)
      : segs.length > 0
        ? Math.ceil(Number(segs[segs.length - 1].startSec || 0) + Number(segs[segs.length - 1].durationSec || 5))
        : 0;

  if (curve.length < 2) {
    return {
      hasCurve: false,
      durationSeconds: inferredDuration,
      hookRetention30s: null,
      dropoffs: [],
      summary: 'Retention curve not yet available from YouTube Analytics API.'
    };
  }

  // Estimate 30-second hook retention (or ~10% mark if duration unknown)
  const targetHookPct =
    inferredDuration > 0 ? Math.min(50, Math.max(5, Math.round((30 / inferredDuration) * 100))) : 10;
  let hookPoint = curve[0];
  let minHookDiff = Infinity;
  for (const p of curve) {
    const diff = Math.abs(p.pctElapsed - targetHookPct);
    if (diff < minHookDiff) {
      minHookDiff = diff;
      hookPoint = p;
    }
  }
  const hookRetention30s = Number(hookPoint.watchPct.toFixed(1));

  // Find raw step drops across consecutive points (ignore final 95%+ outro drop)
  const rawDrops = [];
  for (let i = 1; i < curve.length; i += 1) {
    const prev = curve[i - 1];
    const curr = curve[i];
    if (prev.pctElapsed >= 94) continue;
    const dropPct = Number((prev.watchPct - curr.watchPct).toFixed(1));
    if (dropPct >= 2.5) {
      rawDrops.push({
        fromPct: prev.pctElapsed,
        toPct: curr.pctElapsed,
        fromWatchPct: prev.watchPct,
        toWatchPct: curr.watchPct,
        dropPct,
        relativePerformance: curr.relativePerformance
      });
    }
  }

  // Merge immediately adjacent drop buckets so multi-second exits form one crisp window
  const merged = [];
  for (const d of rawDrops) {
    const last = merged[merged.length - 1];
    if (last && d.fromPct <= last.toPct + 2 && last.toPct - last.fromPct <= 12) {
      last.toPct = d.toPct;
      last.toWatchPct = d.toWatchPct;
      last.dropPct = Number((last.fromWatchPct - last.toWatchPct).toFixed(1));
      last.relativePerformance = Math.min(last.relativePerformance, d.relativePerformance);
    } else {
      merged.push({ ...d });
    }
  }

  const topDrops = merged
    .sort((a, b) => b.dropPct - a.dropPct)
    .slice(0, Math.max(1, topN))
    .map((d, idx) => {
      const startSec = inferredDuration > 0 ? Math.round((d.fromPct / 100) * inferredDuration) : 0;
      const endSec = inferredDuration > 0 ? Math.round((d.toPct / 100) * inferredDuration) : 0;
      const startLabel = inferredDuration > 0 ? formatSecTimestamp(startSec) : `${d.fromPct}%`;
      const endLabel = inferredDuration > 0 ? formatSecTimestamp(endSec) : `${d.toPct}%`;

      const matchingLines =
        inferredDuration > 0 && segs.length > 0
          ? segs.filter((s) => {
              const sStart = Number(s.startSec || 0);
              return sStart >= Math.max(0, startSec - 4) && sStart <= endSec + 2;
            })
          : [];

      const spokenExcerpt = matchingLines
        .map((l) => l.text)
        .join(' ')
        .slice(0, 260)
        .trim();

      const phase =
        (inferredDuration > 0 && startSec <= 30) || d.fromPct <= 10
          ? 'Opening Hook'
          : d.fromPct <= 35
            ? 'Early Setup'
            : d.fromPct <= 75
              ? 'Mid-Video Dip'
              : 'Late Exit';

      const severity = d.dropPct >= 10 ? 'problem' : d.dropPct >= 5 ? 'fix' : 'info';

      const diagnosis =
        phase === 'Opening Hook'
          ? 'Viewers bounced during the intro — cut preamble and prove the title promise faster.'
          : phase === 'Early Setup'
            ? 'Setup dragged before the core payoff — tighten transitions and show an early visual result.'
            : phase === 'Mid-Video Dip'
              ? 'Mid-video pacing slowed — add a pattern interrupt, visual reset, or chapter payoff.'
              : 'Viewers sensed the ending early — avoid signaling "wrapping up" before the final takeaway.';

      return {
        id: `drop-${idx + 1}`,
        phase,
        severity,
        fromPct: d.fromPct,
        toPct: d.toPct,
        startSec,
        endSec,
        windowLabel: `${startLabel} – ${endLabel}`,
        fromWatchPct: d.fromWatchPct,
        toWatchPct: d.toWatchPct,
        dropPct: d.dropPct,
        spokenExcerpt,
        spokenLines: matchingLines.slice(0, 4).map((l) => ({ time: l.time, text: l.text })),
        diagnosis
      };
    });

  const summary =
    topDrops.length > 0
      ? `30s hook holds ${hookRetention30s}% · Steepest drop: -${topDrops[0].dropPct}% at ${topDrops[0].windowLabel} (${topDrops[0].phase}).`
      : `30s hook holds ${hookRetention30s}% with smooth retention and no sharp cliff drops.`;

  return {
    hasCurve: true,
    durationSeconds: inferredDuration,
    hookRetention30s,
    dropoffs: topDrops,
    summary
  };
}
