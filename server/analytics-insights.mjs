// YouTube Growth Analytics Intelligence & Zero-Friction Studio CSV Importer (zero external deps)

function parseDurationToSeconds(raw = '') {
  const str = String(raw || '').trim();
  if (!str) return 0;
  if (/^\d+$/.test(str)) return Number(str);
  const parts = str.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function parseNumericCell(raw = '') {
  const cleaned = String(raw ?? '')
    .replace(/[$€£¥,%]/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned || cleaned === '—' || cleaned === '-') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function parseCsvMatrix(csvText = '') {
  const input = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

export function parseYouTubeStudioCsv(csvText = '') {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return { ok: false, error: 'CSV must contain a header row and at least one video row.', videos: [], totals: null };
  }

  const headers = matrix[0].map((h) => String(h || '').trim().toLowerCase());
  const findCol = (patterns) =>
    headers.findIndex((h) => patterns.some((p) => (p instanceof RegExp ? p.test(h) : h === p)));

  const idxId = findCol(['content', 'video id', /^content\b/, /^video\s*id/]);
  const idxTitle = findCol(['video title', 'title', /^video\s*title/]);
  const idxPub = findCol(['video publish time', 'publish time', 'published', /^video\s*publish/]);
  const idxDur = findCol(['duration', /^duration/]);
  const idxViews = findCol(['views', /^views$/]);
  const idxWatchHrs = findCol(['watch time (hours)', /^watch\s*time/]);
  const idxSubs = findCol(['subscribers', /^subscribers$/]);
  const idxImpressions = findCol(['impressions', /^impressions$/]);
  const idxCtr = findCol([
    'impressions click-through rate (%)',
    'impressions click-through rate',
    /click-through\s*rate/,
    /\bctr\b/
  ]);
  const idxAvgPct = findCol(['average percentage viewed (%)', /average\s*percentage\s*viewed/, /retention/]);
  const idxAvd = findCol(['average view duration', /^average\s*view\s*duration/]);
  const idxReturning = findCol(['returning viewers', /^returning\s*viewers/]);
  const idxNew = findCol(['new viewers', /^new\s*viewers/]);
  const idxRevenue = findCol([/estimated\s*revenue/, /^revenue/]);

  if (idxViews === -1 && idxTitle === -1 && idxId === -1) {
    return {
      ok: false,
      error: 'Unrecognized CSV headers. Export "Table data.csv" from YouTube Studio -> Analytics -> Advanced Mode.',
      videos: [],
      totals: null
    };
  }

  let totals = null;
  const videos = [];

  for (let r = 1; r < matrix.length; r += 1) {
    const cols = matrix[r];
    const rawId = idxId >= 0 ? String(cols[idxId] || '').trim() : '';
    const rawTitle = idxTitle >= 0 ? String(cols[idxTitle] || '').trim() : '';

    const isTotalRow =
      rawId.toLowerCase() === 'total' ||
      rawTitle.toLowerCase() === 'total' ||
      (cols[0] && String(cols[0]).trim().toLowerCase() === 'total');

    const views = idxViews >= 0 ? Math.round(parseNumericCell(cols[idxViews])) : 0;
    const watchHours = idxWatchHrs >= 0 ? Number(parseNumericCell(cols[idxWatchHrs]).toFixed(2)) : 0;
    const subscribers = idxSubs >= 0 ? Math.round(parseNumericCell(cols[idxSubs])) : 0;
    const impressions = idxImpressions >= 0 ? Math.round(parseNumericCell(cols[idxImpressions])) : 0;
    const ctrPct = idxCtr >= 0 ? Number(parseNumericCell(cols[idxCtr]).toFixed(2)) : 0;
    const avgViewPct = idxAvgPct >= 0 ? Number(parseNumericCell(cols[idxAvgPct]).toFixed(1)) : 0;
    const avgViewDurationSec = idxAvd >= 0 ? parseDurationToSeconds(cols[idxAvd]) : 0;
    const durationSeconds = idxDur >= 0 ? parseDurationToSeconds(cols[idxDur]) : 0;
    const returningViewers = idxReturning >= 0 ? Math.round(parseNumericCell(cols[idxReturning])) : 0;
    const newViewers = idxNew >= 0 ? Math.round(parseNumericCell(cols[idxNew])) : 0;
    const revenue = idxRevenue >= 0 ? Number(parseNumericCell(cols[idxRevenue]).toFixed(2)) : 0;

    if (isTotalRow) {
      totals = {
        views,
        watchHours,
        subscribers,
        impressions,
        ctrPct,
        avgViewPct,
        avgViewDurationSec,
        returningViewers,
        newViewers,
        revenue
      };
      continue;
    }

    const videoId = rawId || `csv-${r}`;
    const title = rawTitle || rawId || `Video ${r}`;
    if (!title && views <= 0) continue;

    let publishedAt = '';
    if (idxPub >= 0 && cols[idxPub]) {
      const parsedDate = new Date(String(cols[idxPub]).trim());
      if (!Number.isNaN(parsedDate.getTime())) {
        publishedAt = parsedDate.toISOString();
      }
    }

    videos.push({
      videoId,
      title,
      publishedAt,
      durationSeconds,
      views,
      watchHours,
      subscribers,
      impressions,
      ctrPct,
      avgViewPct,
      avgViewDurationSec,
      returningViewers,
      newViewers,
      revenue
    });
  }

  return {
    ok: videos.length > 0,
    error: videos.length > 0 ? '' : 'No video rows found in CSV.',
    totals,
    videos
  };
}

function medianOf(nums = []) {
  const valid = nums.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!valid.length) return 0;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 1 ? valid[mid] : Number(((valid[mid - 1] + valid[mid]) / 2).toFixed(2));
}

function percentileOf(sortedAsc = [], p = 0.5) {
  if (!sortedAsc.length) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.floor((sortedAsc.length - 1) * p)));
  return sortedAsc[idx];
}

// 4-Quadrant Growth Diagnosis (Winners, Hidden Gems, Hook Fixes, Misses)
export function analyzeGrowthQuadrants(videos = []) {
  const list = Array.isArray(videos) ? videos : [];
  if (list.length === 0) {
    return {
      hasCtrData: false,
      medianCtr: null,
      medianRetention: null,
      medianViews: 0,
      topAction: null,
      quadrants: { winners: [], hiddenGems: [], hookFixes: [], misses: [] }
    };
  }

  const normalized = list.map((v) => {
    const rawCtr =
      typeof v.ctrPct === 'number'
        ? v.ctrPct
        : typeof v.studioCtrPct === 'number'
          ? v.studioCtrPct
          : typeof v.ctr === 'string'
            ? parseNumericCell(v.ctr)
            : 0;
    const retention = Number(v.retentionPct ?? v.avgViewPct ?? 0) || 0;
    const views = Number(v.viewsNum ?? v.views ?? 0) || 0;
    const impressions = Number(v.impressions ?? v.studioImpressions ?? 0) || 0;
    return {
      videoId: v.videoId || v.id || '',
      title: v.title || 'Untitled Video',
      thumbnailUrl: v.thumbnailUrl || (v.videoId || v.id ? `https://i.ytimg.com/vi/${v.videoId || v.id}/mqdefault.jpg` : ''),
      views,
      impressions,
      ctrPct: rawCtr > 0 ? Number(rawCtr.toFixed(2)) : 0,
      retentionPct: retention > 0 ? Number(retention.toFixed(1)) : 0,
      subsGained: Number(v.subsGained ?? v.subscribers ?? 0) || 0
    };
  });

  const ctrVals = normalized.map((v) => v.ctrPct).filter((n) => n > 0);
  const retVals = normalized.map((v) => v.retentionPct).filter((n) => n > 0);
  const viewVals = normalized.map((v) => v.views).filter((n) => n > 0);

  const hasCtrData = ctrVals.length >= 2;
  const medianCtr = hasCtrData ? medianOf(ctrVals) : null;
  const medianRetention = retVals.length >= 1 ? medianOf(retVals) : null;
  const medianViews = medianOf(viewVals);

  const winners = [];
  const hiddenGems = [];
  const hookFixes = [];
  const misses = [];

  for (const v of normalized) {
    if (hasCtrData && medianRetention !== null && v.ctrPct > 0 && v.retentionPct > 0) {
      const highCtr = v.ctrPct >= medianCtr;
      const highRet = v.retentionPct >= medianRetention;
      if (highCtr && highRet) {
        winners.push({ ...v, quadrant: 'winner', action: 'Double down on this topic & packaging formula.' });
      } else if (!highCtr && highRet) {
        hiddenGems.push({
          ...v,
          quadrant: 'hidden-gem',
          action: 'Strong retention, weak click — test a bolder thumbnail & clearer title.'
        });
      } else if (highCtr && !highRet) {
        hookFixes.push({
          ...v,
          quadrant: 'hook-fix',
          action: 'People clicked but bounced — inspect 0:00–0:30 drop-off and tighten hook.'
        });
      } else {
        misses.push({ ...v, quadrant: 'miss', action: 'Both packaging and retention trailed median — pivot angle.' });
      }
    } else if (medianRetention !== null && v.retentionPct > 0) {
      // Retention + views fallback before CTR is synced/imported
      const highViews = v.views >= medianViews;
      const highRet = v.retentionPct >= medianRetention;
      if (highViews && highRet) {
        winners.push({ ...v, quadrant: 'winner', action: 'Outperformed on views & retention — make a sequel.' });
      } else if (!highViews && highRet) {
        hiddenGems.push({
          ...v,
          quadrant: 'hidden-gem',
          action: 'High retention but under-distributed — repackage Title & Thumbnail.'
        });
      } else if (highViews && !highRet) {
        hookFixes.push({
          ...v,
          quadrant: 'hook-fix',
          action: 'Strong reach but lower retention — tighten opening 30s pacing.'
        });
      } else {
        misses.push({ ...v, quadrant: 'miss', action: 'Below channel median — test a fresher angle.' });
      }
    }
  }

  hiddenGems.sort((a, b) => b.retentionPct - a.retentionPct);
  winners.sort((a, b) => b.views - a.views);
  hookFixes.sort((a, b) => b.views - a.views);

  let topAction = null;
  if (hiddenGems.length > 0) {
    const gem = hiddenGems[0];
    topAction = {
      type: 'repackage',
      verdict: 'Highest ROI Fix',
      videoId: gem.videoId,
      headline: `Repackage "${gem.title}"`,
      detail:
        gem.ctrPct > 0
          ? `Holds ${gem.retentionPct}% retention (above ${medianRetention}% median) but only ${gem.ctrPct}% CTR. Fix Title & Thumbnail first.`
          : `Holds ${gem.retentionPct}% retention (above ${medianRetention}% median) with lower reach. Fix Title & Thumbnail first.`
    };
  } else if (hookFixes.length > 0) {
    const hf = hookFixes[0];
    topAction = {
      type: 'hook',
      verdict: 'Hook Opportunity',
      videoId: hf.videoId,
      headline: `Inspect hook on "${hf.title}"`,
      detail: `Attracted ${hf.views.toLocaleString('en-US')} views${hf.ctrPct > 0 ? ` (${hf.ctrPct}% CTR)` : ''} but retained ${hf.retentionPct}%. Inspect drop-off timestamps.`
    };
  } else if (winners.length > 0) {
    const win = winners[0];
    topAction = {
      type: 'sequel',
      verdict: 'Repeat Winner',
      videoId: win.videoId,
      headline: `Make a follow-up to "${win.title}"`,
      detail: `Top performer (${win.views.toLocaleString('en-US')} views, ${win.retentionPct}% retention). Build a Part 2 or deeper breakdown.`
    };
  }

  return {
    hasCtrData,
    medianCtr,
    medianRetention,
    medianViews,
    topAction,
    quadrants: {
      winners: winners.slice(0, 5),
      hiddenGems: hiddenGems.slice(0, 5),
      hookFixes: hookFixes.slice(0, 5),
      misses: misses.slice(0, 5)
    }
  };
}

// "1 of 10" Launch Ranking comparing latest upload vs previous up-to-9 uploads
export function computeLaunchRanking(videos = []) {
  const list = Array.isArray(videos) ? videos : [];
  if (list.length < 2) return null;

  const sortedByDate = [...list].sort((a, b) => {
    const ta = new Date(a.publishedAtIso || a.publishedAt || 0).getTime() || 0;
    const tb = new Date(b.publishedAtIso || b.publishedAt || 0).getTime() || 0;
    return tb - ta;
  });

  const window10 = sortedByDate.slice(0, 10);
  const latest = window10[0];
  const latestViews = Number(latest.viewsNum ?? latest.views ?? 0) || 0;

  const ranked = [...window10].sort(
    (a, b) => (Number(b.viewsNum ?? b.views ?? 0) || 0) - (Number(a.viewsNum ?? a.views ?? 0) || 0)
  );
  const rank = ranked.findIndex((v) => (v.videoId || v.id) === (latest.videoId || latest.id)) + 1;

  const priorViews = window10
    .slice(1)
    .map((v) => Number(v.viewsNum ?? v.views ?? 0) || 0)
    .sort((a, b) => a - b);

  const typicalLow = percentileOf(priorViews, 0.25);
  const typicalMedian = percentileOf(priorViews, 0.5);
  const typicalHigh = percentileOf(priorViews, 0.75);
  const ratioVsMedian = typicalMedian > 0 ? Number((latestViews / typicalMedian).toFixed(2)) : 1;

  const status = rank <= 3 ? 'good' : rank <= 6 ? 'fix' : 'problem';
  const verdictText = rank <= 3 ? 'Outperforming' : rank <= 6 ? 'Typical' : 'Underperforming';

  return {
    rank,
    ofCount: window10.length,
    videoId: latest.videoId || latest.id || '',
    title: latest.title || '',
    views: latestViews,
    typicalLow,
    typicalMedian,
    typicalHigh,
    ratioVsMedian,
    status,
    verdictText,
    summary: `#${rank} of ${window10.length} recent uploads · ${latestViews.toLocaleString('en-US')} views vs ${typicalLow.toLocaleString('en-US')}–${typicalHigh.toLocaleString('en-US')} typical range.`
  };
}

// Real Best Time to Post computed strictly from historical upload timestamps vs channel median
export function computeBestPublishTimes(videos = []) {
  const list = Array.isArray(videos) ? videos : [];
  const valid = list
    .map((v) => {
      const d = new Date(v.publishedAtIso || v.publishedAt || '');
      const views = Number(v.viewsNum ?? v.views ?? 0) || 0;
      if (Number.isNaN(d.getTime()) || views <= 0) return null;
      return { date: d, views };
    })
    .filter(Boolean);

  if (valid.length < 3) {
    return { ready: false, sampleSize: valid.length, topSlots: [] };
  }

  const medianViews = Math.max(1, medianOf(valid.map((x) => x.views)));
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const slotMap = new Map();

  for (const item of valid) {
    const day = dayNames[item.date.getUTCDay()];
    const blockStart = Math.floor(item.date.getUTCHours() / 4) * 4;
    const blockLabel = `${String(blockStart).padStart(2, '0')}:00–${String(blockStart + 4).padStart(2, '0')}:00 UTC`;
    const key = `${day} · ${blockLabel}`;
    if (!slotMap.has(key)) {
      slotMap.set(key, { slot: key, day, blockLabel, uploads: 0, totalRatio: 0, totalViews: 0 });
    }
    const bucket = slotMap.get(key);
    bucket.uploads += 1;
    bucket.totalRatio += item.views / medianViews;
    bucket.totalViews += item.views;
  }

  const topSlots = Array.from(slotMap.values())
    .map((b) => ({
      slot: b.slot,
      day: b.day,
      blockLabel: b.blockLabel,
      uploads: b.uploads,
      avgMultiplier: Number((b.totalRatio / b.uploads).toFixed(2)),
      avgViews: Math.round(b.totalViews / b.uploads)
    }))
    .sort((a, b) => b.avgMultiplier - a.avgMultiplier || b.uploads - a.uploads)
    .slice(0, 4);

  return {
    ready: true,
    sampleSize: valid.length,
    topSlots
  };
}

export function formatAnalyticsCsvExport(videos = [], quadrants = null) {
  const escapeCsv = (val) => {
    const s = String(val ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const quadrantByVid = new Map();
  if (quadrants?.quadrants) {
    for (const arr of Object.values(quadrants.quadrants)) {
      for (const item of arr) quadrantByVid.set(item.videoId, item.quadrant);
    }
  }

  const header = [
    'Video ID',
    'Title',
    'Format',
    'Views',
    'Outlier Multiplier',
    'Watch Hours',
    'Avg View Duration',
    'Retention %',
    'Impressions',
    'CTR %',
    'Subs Gained',
    'Growth Quadrant'
  ];

  const rows = [header.map(escapeCsv).join(',')];
  for (const v of Array.isArray(videos) ? videos : []) {
    const vid = v.videoId || v.id || '';
    rows.push(
      [
        vid,
        v.title || '',
        v.format || '',
        v.viewsNum ?? v.views ?? 0,
        v.outlierScore ?? '',
        v.watchHours ?? v.watchTimeHours ?? 0,
        v.avd || v.avgViewDuration || '',
        v.retentionPct ?? v.avgViewPct ?? '',
        v.impressions ?? v.studioImpressions ?? '',
        v.ctrPct ?? v.ctr ?? '',
        v.subsGained ?? v.subscribers ?? 0,
        quadrantByVid.get(vid) || ''
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return rows.join('\n');
}
