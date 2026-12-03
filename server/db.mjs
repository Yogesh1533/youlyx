import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REQUESTED_DB_PATH = process.env.YOULYX_DB_PATH
  ? path.resolve(process.env.YOULYX_DB_PATH)
  : path.join(__dirname, '.youlyx.sqlite');

export const YOUTUBE_CATEGORIES = Object.freeze({
  '1': 'Film & Animation',
  '2': 'Autos & Vehicles',
  '10': 'Music',
  '15': 'Pets & Animals',
  '17': 'Sports',
  '19': 'Travel & Events',
  '20': 'Gaming',
  '22': 'People & Blogs',
  '23': 'Comedy',
  '24': 'Entertainment',
  '25': 'News & Politics',
  '26': 'Howto & Style',
  '27': 'Education',
  '28': 'Science & Technology'
});

export function normalizeRegionCode(code, fallback = 'US') {
  const clean = String(code || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(clean) ? clean : fallback;
}

export function normalizeCategoryId(categoryId, fallback = '28') {
  const clean = String(categoryId || '').trim();
  return Object.prototype.hasOwnProperty.call(YOUTUBE_CATEGORIES, clean) ? clean : fallback;
}

export const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours per channel
export const GLOBAL_DAILY_QUOTA_BUDGET = 8000;
export const SEARCH_LIST_DAILY_CAP = 50;
export const VISION_DAILY_CAP = 20;

function tryOpenAndConfigureDb(targetPath) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const instance = new DatabaseSync(targetPath);
  try {
    fs.chmodSync(targetPath, 0o600);
  } catch {
    // Best effort on chmod
  }
  try {
    instance.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    return instance;
  } catch (walErr) {
    // Network/SMB/exFAT volumes often reject SQLite WAL shared-memory locks.
    // Try standard rollback journal mode on the same file first.
    try {
      instance.exec('PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON;');
      return instance;
    } catch {
      try {
        instance.close();
      } catch {
        // ignore close failure
      }
      throw walErr;
    }
  }
}

function openDatabaseWithFallback() {
  try {
    return { db: tryOpenAndConfigureDb(REQUESTED_DB_PATH), dbPath: REQUESTED_DB_PATH };
  } catch (err) {
    // If the user explicitly set YOULYX_DB_PATH, rethrow rather than silently redirecting.
    if (process.env.YOULYX_DB_PATH) {
      throw err;
    }
    const localDir = path.join(os.homedir(), '.youlyx');
    const fallbackPath = path.join(localDir, 'youlyx.sqlite');
    fs.mkdirSync(localDir, { recursive: true });

    // Migrate existing DB + WAL once to local SSD if not yet present so no channel data is lost.
    if (!fs.existsSync(fallbackPath) && fs.existsSync(REQUESTED_DB_PATH)) {
      try {
        fs.copyFileSync(REQUESTED_DB_PATH, fallbackPath);
        if (fs.existsSync(`${REQUESTED_DB_PATH}-wal`)) {
          fs.copyFileSync(`${REQUESTED_DB_PATH}-wal`, `${fallbackPath}-wal`);
        }
      } catch {
        // Proceed with fresh local DB if copy fails
      }
    }

    const fallbackDb = tryOpenAndConfigureDb(fallbackPath);
    console.warn(
      `[Youlyx] SQLite could not open ${REQUESTED_DB_PATH} on this volume (likely SMB/network mount). Using local database at ${fallbackPath}.`
    );
    return { db: fallbackDb, dbPath: fallbackPath };
  }
}

const { db, dbPath: DB_PATH } = openDatabaseWithFallback();

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS server_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS channels (
    channel_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    handle TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT '',
    uploads_playlist_id TEXT NOT NULL DEFAULT '',
    subscribers INTEGER NOT NULL DEFAULT 0,
    views_total INTEGER NOT NULL DEFAULT 0,
    video_count INTEGER NOT NULL DEFAULT 0,
    median_views INTEGER NOT NULL DEFAULT 0,
    format_profile TEXT NOT NULL DEFAULT 'longform',
    niche_context TEXT NOT NULL DEFAULT '',
    category_id TEXT NOT NULL DEFAULT '28',
    region_code TEXT NOT NULL DEFAULT 'US',
    connected INTEGER NOT NULL DEFAULT 1,
    needs_reconnect INTEGER NOT NULL DEFAULT 0,
    quota_used_today INTEGER NOT NULL DEFAULT 0,
    quota_day TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS api_cache (
    channel_id TEXT NOT NULL,
    cache_key TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (channel_id, cache_key)
  );

  CREATE TABLE IF NOT EXISTS niche_channels (
    channel_id TEXT NOT NULL,
    competitor_channel_id TEXT NOT NULL,
    handle TEXT NOT NULL,
    title TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT '',
    uploads_playlist_id TEXT NOT NULL DEFAULT '',
    subscribers INTEGER NOT NULL DEFAULT 0,
    views_total INTEGER NOT NULL DEFAULT 0,
    video_count INTEGER NOT NULL DEFAULT 0,
    uploads_28d INTEGER NOT NULL DEFAULT 0,
    median_views INTEGER NOT NULL DEFAULT 0,
    featured_channels_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, competitor_channel_id)
  );

  CREATE TABLE IF NOT EXISTS niche_videos (
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    competitor_channel_id TEXT NOT NULL,
    competitor_title TEXT NOT NULL,
    competitor_handle TEXT NOT NULL,
    competitor_avatar_url TEXT NOT NULL DEFAULT '',
    competitor_subscribers INTEGER NOT NULL DEFAULT 0,
    competitor_median_views INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    thumbnail_url TEXT NOT NULL,
    published_at TEXT NOT NULL,
    duration_label TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    comments INTEGER NOT NULL DEFAULT 0,
    outlier_score REAL NOT NULL DEFAULT 0,
    views_per_sub REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, video_id)
  );

  CREATE TABLE IF NOT EXISTS video_snapshots (
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    snapshot_at INTEGER NOT NULL,
    snapshot_date TEXT NOT NULL,
    title TEXT NOT NULL,
    published_at TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    comments INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (channel_id, video_id, snapshot_date)
  );

  CREATE TABLE IF NOT EXISTS keywords (
    channel_id TEXT NOT NULL,
    keyword TEXT NOT NULL,
    opportunity_score INTEGER NOT NULL,
    verdict_status TEXT NOT NULL,
    verdict_text TEXT NOT NULL,
    suggestion_count INTEGER NOT NULL DEFAULT 0,
    suggestion_rank INTEGER NOT NULL DEFAULT 0,
    median_views INTEGER NOT NULL DEFAULT 0,
    median_subs INTEGER NOT NULL DEFAULT 0,
    suggestions_json TEXT NOT NULL DEFAULT '[]',
    top_videos_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, keyword)
  );

  CREATE TABLE IF NOT EXISTS comments (
    channel_id TEXT NOT NULL,
    comment_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    video_title TEXT NOT NULL,
    author TEXT NOT NULL,
    author_avatar_url TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL,
    published_at TEXT NOT NULL,
    likes INTEGER NOT NULL DEFAULT 0,
    is_question INTEGER NOT NULL DEFAULT 0,
    sentiment TEXT NOT NULL DEFAULT 'neutral',
    answered INTEGER NOT NULL DEFAULT 0,
    draft_reply TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, comment_id)
  );

  CREATE TABLE IF NOT EXISTS comment_questions (
    channel_id TEXT PRIMARY KEY,
    questions_json TEXT NOT NULL DEFAULT '[]',
    video_sentiments_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ideas (
    channel_id TEXT NOT NULL,
    idea_id TEXT NOT NULL,
    title TEXT NOT NULL,
    format_profile TEXT NOT NULL,
    hook_line TEXT NOT NULL DEFAULT '',
    beats_json TEXT NOT NULL DEFAULT '[]',
    punchline TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    source_video_id TEXT NOT NULL DEFAULT '',
    source_video_title TEXT NOT NULL DEFAULT '',
    source_video_url TEXT NOT NULL DEFAULT '',
    source_thumbnail_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, idea_id)
  );

  CREATE TABLE IF NOT EXISTS titles (
    channel_id TEXT NOT NULL,
    title_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    keyword TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    angle TEXT NOT NULL DEFAULT '',
    chars INTEGER NOT NULL DEFAULT 0,
    score INTEGER NOT NULL DEFAULT 0,
    verdict_status TEXT NOT NULL DEFAULT 'info',
    verdict_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, title_id)
  );

  CREATE TABLE IF NOT EXISTS thumbnail_critiques (
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    video_title TEXT NOT NULL,
    thumbnail_url TEXT NOT NULL,
    model TEXT NOT NULL,
    bullets_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, video_id)
  );

  CREATE TABLE IF NOT EXISTS video_transcripts (
    video_id TEXT PRIMARY KEY,
    language TEXT NOT NULL DEFAULT 'en',
    source TEXT NOT NULL DEFAULT 'youtube-captions',
    segments_json TEXT NOT NULL DEFAULT '[]',
    plain_text TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS video_vph_snapshots (
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    captured_at INTEGER NOT NULL,
    scope TEXT NOT NULL DEFAULT 'own',
    title TEXT NOT NULL DEFAULT '',
    thumbnail_url TEXT NOT NULL DEFAULT '',
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    comments INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (channel_id, video_id, captured_at)
  );

  CREATE TABLE IF NOT EXISTS packaging_changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'own',
    field TEXT NOT NULL,
    old_value TEXT NOT NULL DEFAULT '',
    new_value TEXT NOT NULL DEFAULT '',
    views_at_change INTEGER NOT NULL DEFAULT 0,
    detected_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_metrics (
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    impressions INTEGER NOT NULL DEFAULT 0,
    ctr_pct REAL NOT NULL DEFAULT 0,
    avg_view_duration_sec INTEGER NOT NULL DEFAULT 0,
    source_page TEXT NOT NULL DEFAULT 'studio',
    synced_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, video_id)
  );

  CREATE TABLE IF NOT EXISTS metadata_change_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    video_title TEXT NOT NULL DEFAULT '',
    field TEXT NOT NULL DEFAULT 'Metadata',
    before_json TEXT NOT NULL DEFAULT '{}',
    after_json TEXT NOT NULL DEFAULT '{}',
    pushed_live INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS coach_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_csv_videos (
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    published_at TEXT NOT NULL DEFAULT '',
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    watch_hours REAL NOT NULL DEFAULT 0,
    subscribers INTEGER NOT NULL DEFAULT 0,
    impressions INTEGER NOT NULL DEFAULT 0,
    ctr_pct REAL NOT NULL DEFAULT 0,
    avg_view_pct REAL NOT NULL DEFAULT 0,
    avg_view_duration_sec INTEGER NOT NULL DEFAULT 0,
    returning_viewers INTEGER NOT NULL DEFAULT 0,
    new_viewers INTEGER NOT NULL DEFAULT 0,
    revenue REAL NOT NULL DEFAULT 0,
    imported_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, video_id)
  );

  CREATE TABLE IF NOT EXISTS thumbnail_archive (
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'own',
    sha256 TEXT NOT NULL,
    file_name TEXT NOT NULL,
    views_at_capture INTEGER NOT NULL DEFAULT 0,
    captured_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, video_id, sha256)
  );

  CREATE TABLE IF NOT EXISTS discovered_outliers (
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    query TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    thumbnail_url TEXT NOT NULL DEFAULT '',
    published_at TEXT NOT NULL DEFAULT '',
    duration TEXT NOT NULL DEFAULT '00:00',
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    competitor_channel_id TEXT NOT NULL DEFAULT '',
    competitor_title TEXT NOT NULL DEFAULT '',
    competitor_handle TEXT NOT NULL DEFAULT '',
    competitor_avatar_url TEXT NOT NULL DEFAULT '',
    subscribers INTEGER NOT NULL DEFAULT 0,
    channel_median_views INTEGER NOT NULL DEFAULT 0,
    outlier_score REAL NOT NULL DEFAULT 0,
    views_per_sub REAL NOT NULL DEFAULT 0,
    baseline_source TEXT NOT NULL DEFAULT 'views-per-sub',
    discovered_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, video_id)
  );

  CREATE TABLE IF NOT EXISTS keyword_rank_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    keyword TEXT NOT NULL,
    rank INTEGER,
    video_id TEXT NOT NULL DEFAULT '',
    video_title TEXT NOT NULL DEFAULT '',
    checked_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ab_experiments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    video_title TEXT NOT NULL DEFAULT '',
    test_type TEXT NOT NULL DEFAULT 'title-split',
    status TEXT NOT NULL DEFAULT 'running',
    variant_a_label TEXT NOT NULL DEFAULT '',
    variant_b_label TEXT NOT NULL DEFAULT '',
    variant_c_label TEXT NOT NULL DEFAULT '',
    active_variant TEXT NOT NULL DEFAULT 'A',
    a_ctr REAL NOT NULL DEFAULT 0,
    b_ctr REAL NOT NULL DEFAULT 0,
    c_ctr REAL NOT NULL DEFAULT 0,
    a_vph INTEGER NOT NULL DEFAULT 0,
    b_vph INTEGER NOT NULL DEFAULT 0,
    c_vph INTEGER NOT NULL DEFAULT 0,
    winner TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export function currentUtcDay() {
  return new Date().toISOString().slice(0, 10);
}

export function getConfig(key, defaultValue = '') {
  const row = db.prepare('SELECT value FROM server_config WHERE key = ?').get(key);
  return row ? row.value : defaultValue;
}

export function setConfig(key, value) {
  db.prepare(
    'INSERT INTO server_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(String(key), String(value));
}

export function inferChannelDefaults(channelMeta = {}) {
  const formatProfile =
    channelMeta.formatProfile === 'shorts' || channelMeta.format_profile === 'shorts'
      ? 'shorts'
      : 'longform';

  return {
    formatProfile,
    nicheContext: String(channelMeta.nicheContext || channelMeta.niche_context || '').trim(),
    categoryId: normalizeCategoryId(
      channelMeta.categoryId || channelMeta.category_id,
      formatProfile === 'shorts' ? '24' : '28'
    ),
    regionCode: normalizeRegionCode(channelMeta.regionCode || channelMeta.region_code, 'US')
  };
}

export function upsertChannel(meta = {}) {
  const channelId = String(meta.channelId || meta.channel_id || '').trim();
  if (!channelId) return null;

  const existing = db.prepare('SELECT * FROM channels WHERE channel_id = ?').get(channelId);
  const defaults = inferChannelDefaults(meta);
  const today = currentUtcDay();

  const title = String(meta.channelTitle || meta.title || existing?.title || 'Connected Channel');
  const handle = String(meta.channelHandle || meta.handle || existing?.handle || '@youtube');
  const avatarUrl = String(meta.avatarUrl ?? meta.avatar_url ?? existing?.avatar_url ?? '');
  const uploadsPlaylistId = String(
    meta.uploadsPlaylistId ?? meta.uploads_playlist_id ?? existing?.uploads_playlist_id ?? ''
  );
  const subscribers = Number(meta.subscribers ?? existing?.subscribers ?? 0);
  const viewsTotal = Number(meta.viewsTotal ?? meta.views_total ?? existing?.views_total ?? 0);
  const videoCount = Number(meta.videoCount ?? meta.video_count ?? existing?.video_count ?? 0);
  const medianViews = Number(meta.medianViews ?? meta.median_views ?? existing?.median_views ?? 0);
  const formatProfile =
    meta.formatProfile || meta.format_profile || existing?.format_profile || defaults.formatProfile;
  const nicheContext =
    meta.nicheContext || meta.niche_context || existing?.niche_context || defaults.nicheContext;
  const categoryId =
    meta.categoryId ||
    meta.category_id ||
    existing?.category_id ||
    (formatProfile === 'shorts' ? '24' : '28');
  const regionCode =
    meta.regionCode || meta.region_code || existing?.region_code || defaults.regionCode;
  const connected =
    meta.connected !== undefined ? (meta.connected ? 1 : 0) : (existing?.connected ?? 1);
  const needsReconnect =
    meta.needsReconnect !== undefined
      ? meta.needsReconnect
        ? 1
        : 0
      : (existing?.needs_reconnect ?? 0);
  const quotaDay = existing?.quota_day === today ? today : today;
  const quotaUsedToday = existing?.quota_day === today ? Number(existing.quota_used_today || 0) : 0;
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO channels (
      channel_id, title, handle, avatar_url, uploads_playlist_id,
      subscribers, views_total, video_count, median_views,
      format_profile, niche_context, category_id, region_code,
      connected, needs_reconnect, quota_used_today, quota_day, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(channel_id) DO UPDATE SET
      title = excluded.title,
      handle = excluded.handle,
      avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE channels.avatar_url END,
      uploads_playlist_id = CASE WHEN excluded.uploads_playlist_id != '' THEN excluded.uploads_playlist_id ELSE channels.uploads_playlist_id END,
      subscribers = excluded.subscribers,
      views_total = excluded.views_total,
      video_count = excluded.video_count,
      median_views = CASE WHEN excluded.median_views > 0 THEN excluded.median_views ELSE channels.median_views END,
      format_profile = excluded.format_profile,
      niche_context = excluded.niche_context,
      category_id = excluded.category_id,
      region_code = excluded.region_code,
      connected = excluded.connected,
      needs_reconnect = excluded.needs_reconnect,
      updated_at = excluded.updated_at`
  ).run(
    channelId,
    title,
    handle,
    avatarUrl,
    uploadsPlaylistId,
    subscribers,
    viewsTotal,
    videoCount,
    medianViews,
    formatProfile,
    nicheContext,
    categoryId,
    regionCode,
    connected,
    needsReconnect,
    quotaUsedToday,
    quotaDay,
    nowIso
  );

  const selected = getConfig('selected_channel_id', '');
  if (!selected) {
    setConfig('selected_channel_id', channelId);
  }

  return getChannel(channelId);
}

export function formatChannelRow(row) {
  if (!row) return null;
  const today = currentUtcDay();
  const quotaUsedToday = row.quota_day === today ? Number(row.quota_used_today || 0) : 0;
  const formatProfile = row.format_profile === 'shorts' ? 'shorts' : 'longform';
  return {
    channelId: row.channel_id,
    channelTitle: row.title,
    title: row.title,
    channelHandle: row.handle,
    handle: row.handle,
    avatarUrl: row.avatar_url || '',
    uploadsPlaylistId: row.uploads_playlist_id || '',
    subscribers: Number(row.subscribers || 0),
    viewsTotal: Number(row.views_total || 0),
    videoCount: Number(row.video_count || 0),
    medianViews: Number(row.median_views || 0),
    formatProfile,
    velocityHours: formatProfile === 'shorts' ? 24 : 48,
    thumbnailCritiqueEnabled: formatProfile === 'longform',
    nicheContext: row.niche_context || '',
    categoryId: row.category_id || (formatProfile === 'shorts' ? '24' : '28'),
    regionCode: row.region_code || 'US',
    connected: Boolean(row.connected),
    needsReconnect: Boolean(row.needs_reconnect),
    statusLabel: row.needs_reconnect ? 'Needs reconnect' : row.connected ? 'Connected' : 'Disconnected',
    quotaUsedToday,
    updatedAt: row.updated_at
  };
}

export function getChannel(channelId) {
  if (!channelId) return null;
  const row = db.prepare('SELECT * FROM channels WHERE channel_id = ?').get(String(channelId));
  return formatChannelRow(row);
}

export function listChannels() {
  const rows = db.prepare('SELECT * FROM channels ORDER BY rowid ASC').all();
  return rows.map(formatChannelRow);
}

export function getSelectedChannelId() {
  const saved = getConfig('selected_channel_id', '');
  if (saved) {
    const ch = getChannel(saved);
    if (ch && ch.connected) return ch.channelId;
  }
  const all = listChannels().filter((c) => c.connected);
  if (all.length > 0) {
    setConfig('selected_channel_id', all[0].channelId);
    return all[0].channelId;
  }
  const anyAll = listChannels();
  if (anyAll.length > 0) {
    setConfig('selected_channel_id', anyAll[0].channelId);
    return anyAll[0].channelId;
  }
  return '';
}

export function setSelectedChannelId(channelId) {
  const ch = getChannel(channelId);
  if (!ch) return null;
  setConfig('selected_channel_id', ch.channelId);
  return ch;
}

export function markChannelNeedsReconnect(channelId, needsReconnect = true) {
  if (!channelId) return;
  db.prepare('UPDATE channels SET needs_reconnect = ?, updated_at = ? WHERE channel_id = ?').run(
    needsReconnect ? 1 : 0,
    new Date().toISOString(),
    String(channelId)
  );
}

export function disconnectChannelInDb(channelId) {
  if (!channelId) return;
  db.prepare('DELETE FROM channels WHERE channel_id = ?').run(String(channelId));
  db.prepare('DELETE FROM api_cache WHERE channel_id = ?').run(String(channelId));
  const currentSelected = getConfig('selected_channel_id', '');
  if (currentSelected === channelId) {
    const remaining = listChannels();
    setConfig('selected_channel_id', remaining[0]?.channelId || '');
  }
}

export function updateChannelProfile(channelId, { formatProfile, categoryId, regionCode, nicheContext } = {}) {
  const existing = getChannel(channelId);
  if (!existing) return null;
  const nextProfile =
    formatProfile === 'shorts'
      ? 'shorts'
      : formatProfile === 'longform'
        ? 'longform'
        : existing.formatProfile;
  const nextCategory = categoryId
    ? normalizeCategoryId(categoryId, existing.categoryId || '28')
    : nextProfile !== existing.formatProfile
      ? nextProfile === 'shorts'
        ? '24'
        : '28'
      : existing.categoryId;
  const nextRegion = regionCode
    ? normalizeRegionCode(regionCode, existing.regionCode || 'US')
    : existing.regionCode;
  const nextNiche =
    typeof nicheContext === 'string'
      ? nicheContext.trim().slice(0, 240)
      : existing.nicheContext;

  db.prepare(
    `UPDATE channels
     SET format_profile = ?, category_id = ?, region_code = ?, niche_context = ?, updated_at = ?
     WHERE channel_id = ?`
  ).run(nextProfile, nextCategory, nextRegion, nextNiche, new Date().toISOString(), String(channelId));

  // Clear trending/outliers cache for this channel so profile rules take effect immediately
  db.prepare("DELETE FROM api_cache WHERE channel_id = ? AND (cache_key LIKE 'trending%' OR cache_key LIKE 'outliers%')").run(
    String(channelId)
  );

  return getChannel(channelId);
}

// 6-hour per-channel SQLite API Cache
export function getChannelCache(channelId, cacheKey) {
  if (!channelId || !cacheKey) return null;
  const row = db
    .prepare('SELECT payload_json, expires_at FROM api_cache WHERE channel_id = ? AND cache_key = ?')
    .get(String(channelId), String(cacheKey));
  if (!row) return null;
  if (Number(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM api_cache WHERE channel_id = ? AND cache_key = ?').run(
      String(channelId),
      String(cacheKey)
    );
    return null;
  }
  try {
    return JSON.parse(row.payload_json);
  } catch {
    return null;
  }
}

export function setChannelCache(channelId, cacheKey, payload, ttlMs = CACHE_TTL_MS) {
  if (!channelId || !cacheKey) return;
  const expiresAt = Date.now() + ttlMs;
  db.prepare(
    `INSERT INTO api_cache (channel_id, cache_key, payload_json, expires_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(channel_id, cache_key) DO UPDATE SET
       payload_json = excluded.payload_json,
       expires_at = excluded.expires_at`
  ).run(String(channelId), String(cacheKey), JSON.stringify(payload), expiresAt);
}

export function clearChannelCache(channelId = null) {
  if (channelId) {
    db.prepare('DELETE FROM api_cache WHERE channel_id = ?').run(String(channelId));
  } else {
    db.prepare('DELETE FROM api_cache').run();
  }
}

export function countCachedEntries(channelId = null) {
  const now = Date.now();
  if (channelId) {
    const r = db
      .prepare('SELECT COUNT(*) AS cnt FROM api_cache WHERE channel_id = ? AND expires_at > ?')
      .get(String(channelId), now);
    return Number(r?.cnt || 0);
  }
  const r = db.prepare('SELECT COUNT(*) AS cnt FROM api_cache WHERE expires_at > ?').get(now);
  return Number(r?.cnt || 0);
}

// Daily Quota & Cost Guards (persisted in SQLite server_config & channels)
export function getDailyCounters() {
  const today = currentUtcDay();
  const savedDay = getConfig('counters_day', '');
  if (savedDay !== today) {
    setConfig('counters_day', today);
    setConfig('quota_used_global', '0');
    setConfig('quota_cache_hits', '0');
    setConfig('quota_cache_misses', '0');
    setConfig('search_list_used', '0');
    setConfig('llm_calls_used', '0');
    setConfig('vision_calls_used', '0');
    db.prepare('UPDATE channels SET quota_used_today = 0, quota_day = ?').run(today);
  }

  const dailyLimit = GLOBAL_DAILY_QUOTA_BUDGET;
  const usedUnits = Number(getConfig('quota_used_global', '0')) || 0;
  const cacheHits = Number(getConfig('quota_cache_hits', '0')) || 0;
  const cacheMisses = Number(getConfig('quota_cache_misses', '0')) || 0;
  const searchListUsed = Number(getConfig('search_list_used', '0')) || 0;
  const llmCallsUsed = Number(getConfig('llm_calls_used', '0')) || 0;
  const visionCallsUsed = Number(getConfig('vision_calls_used', '0')) || 0;

  return {
    day: today,
    dailyLimit,
    usedUnits,
    remainingUnits: Math.max(0, dailyLimit - usedUnits),
    percentUsed: Math.round((usedUnits / dailyLimit) * 100),
    cacheHits,
    cacheMisses,
    searchListUsed,
    searchListCap: SEARCH_LIST_DAILY_CAP,
    searchListRemaining: Math.max(0, SEARCH_LIST_DAILY_CAP - searchListUsed),
    llmCallsUsed,
    visionCallsUsed,
    visionDailyCap: VISION_DAILY_CAP,
    visionCallsRemaining: Math.max(0, VISION_DAILY_CAP - visionCallsUsed)
  };
}

export function assertQuotaAvailable(cost = 1, { isSearchList = false } = {}) {
  const counters = getDailyCounters();
  if (counters.usedUnits + cost > counters.dailyLimit) {
    const err = new Error(
      `Daily 8,000-unit YouTube quota budget reached (${counters.usedUnits}/${counters.dailyLimit}).`
    );
    err.status = 429;
    err.reason = 'quotaBudgetReached';
    throw err;
  }
  if (isSearchList && counters.searchListUsed >= SEARCH_LIST_DAILY_CAP) {
    const err = new Error(
      `Daily search.list cap reached (${counters.searchListUsed}/${SEARCH_LIST_DAILY_CAP}).`
    );
    err.status = 429;
    err.reason = 'searchCapReached';
    throw err;
  }
}

export function recordChannelQuota(channelId, endpoint, cost, cached = false) {
  const counters = getDailyCounters();
  if (cached) {
    setConfig('quota_cache_hits', String(counters.cacheHits + 1));
    return;
  }
  setConfig('quota_cache_misses', String(counters.cacheMisses + 1));
  const nextGlobal = Math.min(counters.dailyLimit, counters.usedUnits + cost);
  setConfig('quota_used_global', String(nextGlobal));

  if (endpoint === 'youtube.search.list') {
    setConfig('search_list_used', String(counters.searchListUsed + 1));
  }

  if (channelId) {
    const today = counters.day;
    db.prepare(
      `UPDATE channels
       SET quota_used_today = CASE WHEN quota_day = ? THEN quota_used_today + ? ELSE ? END,
           quota_day = ?
       WHERE channel_id = ?`
    ).run(today, cost, cost, today, String(channelId));
  }
}

export function incrementLlmCounter() {
  const counters = getDailyCounters();
  const next = counters.llmCallsUsed + 1;
  setConfig('llm_calls_used', String(next));
  return next;
}

export function incrementVisionCounter() {
  const counters = getDailyCounters();
  const next = counters.visionCallsUsed + 1;
  setConfig('vision_calls_used', String(next));
  return next;
}

// 1. COMPETITORS + NICHE LIST (per channel)
export function listNicheChannels(channelId) {
  if (!channelId) return [];
  const rows = db
    .prepare('SELECT * FROM niche_channels WHERE channel_id = ? ORDER BY subscribers DESC')
    .all(String(channelId));
  return rows.map((r) => ({
    id: r.competitor_channel_id,
    channelId: r.channel_id,
    competitorChannelId: r.competitor_channel_id,
    handle: r.handle,
    name: r.title,
    title: r.title,
    avatarUrl: r.avatar_url,
    uploadsPlaylistId: r.uploads_playlist_id,
    subs: Number(r.subscribers || 0),
    subscribers: Number(r.subscribers || 0),
    viewsTotal: Number(r.views_total || 0),
    videoCount: Number(r.video_count || 0),
    uploads28d: Number(r.uploads_28d || 0),
    medianViews: Number(r.median_views || 0),
    featuredChannels: JSON.parse(r.featured_channels_json || '[]'),
    updatedAt: r.updated_at
  }));
}

export function upsertNicheChannel(channelId, comp = {}, videos = []) {
  if (!channelId || !comp.competitorChannelId) return null;
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO niche_channels (
      channel_id, competitor_channel_id, handle, title, avatar_url,
      uploads_playlist_id, subscribers, views_total, video_count,
      uploads_28d, median_views, featured_channels_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(channel_id, competitor_channel_id) DO UPDATE SET
      handle = excluded.handle,
      title = excluded.title,
      avatar_url = excluded.avatar_url,
      uploads_playlist_id = excluded.uploads_playlist_id,
      subscribers = excluded.subscribers,
      views_total = excluded.views_total,
      video_count = excluded.video_count,
      uploads_28d = excluded.uploads_28d,
      median_views = excluded.median_views,
      featured_channels_json = excluded.featured_channels_json,
      updated_at = excluded.updated_at`
  ).run(
    String(channelId),
    String(comp.competitorChannelId),
    String(comp.handle || ''),
    String(comp.title || comp.name || ''),
    String(comp.avatarUrl || ''),
    String(comp.uploadsPlaylistId || ''),
    Number(comp.subscribers ?? comp.subs ?? 0),
    Number(comp.viewsTotal ?? 0),
    Number(comp.videoCount ?? 0),
    Number(comp.uploads28d ?? 0),
    Number(comp.medianViews ?? 0),
    JSON.stringify(Array.isArray(comp.featuredChannels) ? comp.featuredChannels : []),
    nowIso
  );

  if (Array.isArray(videos) && videos.length > 0) {
    const insertVid = db.prepare(
      `INSERT INTO niche_videos (
        channel_id, video_id, competitor_channel_id, competitor_title,
        competitor_handle, competitor_avatar_url, competitor_subscribers,
        competitor_median_views, title, thumbnail_url, published_at,
        duration_label, duration_seconds, views, likes, comments,
        outlier_score, views_per_sub, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_id, video_id) DO UPDATE SET
        competitor_subscribers = excluded.competitor_subscribers,
        competitor_median_views = excluded.competitor_median_views,
        title = excluded.title,
        thumbnail_url = excluded.thumbnail_url,
        published_at = excluded.published_at,
        duration_label = excluded.duration_label,
        duration_seconds = excluded.duration_seconds,
        views = excluded.views,
        likes = excluded.likes,
        comments = excluded.comments,
        outlier_score = excluded.outlier_score,
        views_per_sub = excluded.views_per_sub,
        updated_at = excluded.updated_at`
    );

    const median = Math.max(1, Number(comp.medianViews || 0));
    const subs = Math.max(0, Number(comp.subscribers ?? comp.subs ?? 0));

    for (const v of videos) {
      const views = Number(v.viewsNum ?? v.views ?? 0);
      const outlierScore = Number((views / median).toFixed(2));
      const viewsPerSub = subs > 0 ? Number((views / subs).toFixed(2)) : 0;
      insertVid.run(
        String(channelId),
        String(v.id || v.videoId),
        String(comp.competitorChannelId),
        String(comp.title || comp.name || ''),
        String(comp.handle || ''),
        String(comp.avatarUrl || ''),
        subs,
        Number(comp.medianViews || 0),
        String(v.title || ''),
        String(v.thumbnailUrl || `https://i.ytimg.com/vi/${v.id || v.videoId}/mqdefault.jpg`),
        String(v.publishedAt || nowIso),
        String(v.duration || '00:00'),
        Number(v.durationSeconds || 0),
        views,
        Number(v.likesNum ?? v.likes ?? 0),
        Number(v.commentsNum ?? v.comments ?? 0),
        outlierScore,
        viewsPerSub,
        nowIso
      );
    }
  }
}

export function removeNicheChannel(channelId, competitorChannelId) {
  if (!channelId || !competitorChannelId) return;
  const cleanCompId = String(competitorChannelId).replace(/^comp-/, '');
  db.prepare(
    'DELETE FROM niche_channels WHERE channel_id = ? AND (competitor_channel_id = ? OR handle = ?)'
  ).run(String(channelId), cleanCompId, cleanCompId);
  db.prepare('DELETE FROM niche_videos WHERE channel_id = ? AND competitor_channel_id = ?').run(
    String(channelId),
    cleanCompId
  );
}

// 2. OUTLIERS (top 20 over 90 days, filtered by formatProfile)
export function getStoredOutliers(channelId, formatProfile = 'longform') {
  if (!channelId) return [];
  const cutoffIso = new Date(Date.now() - 90 * 86400 * 1000).toISOString();
  const rows = db
    .prepare(
      `SELECT * FROM niche_videos
       WHERE channel_id = ? AND published_at >= ?
       ORDER BY outlier_score DESC`
    )
    .all(String(channelId), cutoffIso);

  const filtered = rows.filter((r) => {
    if (formatProfile === 'shorts') {
      return Number(r.duration_seconds) > 0 && Number(r.duration_seconds) <= 180;
    }
    return true;
  });

  return filtered.slice(0, 20).map((r) => ({
    id: r.video_id,
    videoId: r.video_id,
    channelId: r.channel_id,
    competitorChannelId: r.competitor_channel_id,
    channelTitle: r.competitor_title,
    channelHandle: r.competitor_handle,
    channelAvatarUrl: r.competitor_avatar_url,
    subscribers: Number(r.competitor_subscribers || 0),
    channelMedianViews: Number(r.competitor_median_views || 0),
    title: r.title,
    thumbnailUrl: r.thumbnail_url,
    publishedAt: r.published_at,
    duration: r.duration_label,
    durationSeconds: Number(r.duration_seconds || 0),
    views: Number(r.views || 0),
    outlierScore: Number(r.outlier_score || 0),
    viewsPerSub: Number(r.views_per_sub || 0)
  }));
}

// 5. KEYWORDS (per channel)
export function saveKeywordResult(channelId, item) {
  if (!channelId || !item?.keyword) return;
  db.prepare(
    `INSERT INTO keywords (
      channel_id, keyword, opportunity_score, verdict_status, verdict_text,
      suggestion_count, suggestion_rank, median_views, median_subs,
      suggestions_json, top_videos_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(channel_id, keyword) DO UPDATE SET
      opportunity_score = excluded.opportunity_score,
      verdict_status = excluded.verdict_status,
      verdict_text = excluded.verdict_text,
      suggestion_count = excluded.suggestion_count,
      suggestion_rank = excluded.suggestion_rank,
      median_views = excluded.median_views,
      median_subs = excluded.median_subs,
      suggestions_json = excluded.suggestions_json,
      top_videos_json = excluded.top_videos_json,
      updated_at = excluded.updated_at`
  ).run(
    String(channelId),
    String(item.keyword).toLowerCase(),
    Number(item.opportunityScore || 0),
    String(item.verdictStatus || 'fix'),
    String(item.verdictText || 'Okay'),
    Number(item.suggestionCount || 0),
    Number(item.suggestionRank || 0),
    Number(item.medianViews || 0),
    Number(item.medianSubs || 0),
    JSON.stringify(item.suggestions || []),
    JSON.stringify(item.topVideos || []),
    new Date().toISOString()
  );
}

export function listChannelKeywords(channelId) {
  if (!channelId) return [];
  const rows = db
    .prepare('SELECT * FROM keywords WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 20')
    .all(String(channelId));
  return rows.map((r) => ({
    keyword: r.keyword,
    opportunityScore: Number(r.opportunity_score || 0),
    verdictStatus: r.verdict_status,
    verdictText: r.verdict_text,
    suggestionCount: Number(r.suggestion_count || 0),
    suggestionRank: Number(r.suggestion_rank || 0),
    medianViews: Number(r.median_views || 0),
    medianSubs: Number(r.median_subs || 0),
    suggestions: JSON.parse(r.suggestions_json || '[]'),
    topVideos: JSON.parse(r.top_videos_json || '[]'),
    updatedAt: r.updated_at
  }));
}

// 6. DAILY IDEAS (per channel)
export function saveChannelIdeas(channelId, ideas = []) {
  if (!channelId) return;
  db.prepare('DELETE FROM ideas WHERE channel_id = ?').run(String(channelId));
  const stmt = db.prepare(
    `INSERT INTO ideas (
      channel_id, idea_id, title, format_profile, hook_line, beats_json,
      punchline, reason, source_video_id, source_video_title,
      source_video_url, source_thumbnail_url, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const nowIso = new Date().toISOString();
  for (const item of ideas) {
    stmt.run(
      String(channelId),
      String(item.id || `idea-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      String(item.title || ''),
      String(item.formatProfile || 'longform'),
      String(item.hookLine || ''),
      JSON.stringify(Array.isArray(item.beats) ? item.beats : []),
      String(item.punchline || ''),
      String(item.reason || ''),
      String(item.sourceVideoId || ''),
      String(item.sourceVideoTitle || ''),
      String(item.sourceVideoUrl || ''),
      String(item.sourceThumbnailUrl || ''),
      nowIso
    );
  }
}

export function listChannelIdeas(channelId) {
  if (!channelId) return [];
  const rows = db
    .prepare('SELECT * FROM ideas WHERE channel_id = ? ORDER BY rowid ASC')
    .all(String(channelId));
  return rows.map((r) => ({
    id: r.idea_id,
    channelId: r.channel_id,
    title: r.title,
    formatProfile: r.format_profile,
    hookLine: r.hook_line,
    beats: JSON.parse(r.beats_json || '[]'),
    punchline: r.punchline,
    reason: r.reason,
    sourceVideoId: r.source_video_id,
    sourceVideoTitle: r.source_video_title,
    sourceVideoUrl: r.source_video_url,
    sourceThumbnailUrl: r.source_thumbnail_url,
    createdAt: r.created_at
  }));
}

// 7. TITLES & LOCAL FORMAT-PROFILE SCORING (per channel)
export function scoreTitleForProfile(rawTitle = '', formatProfile = 'longform', targetKeyword = '') {
  const title = String(rawTitle || '').trim();
  const chars = title.length;
  const words = title.split(/\s+/).filter(Boolean);
  const first3Words = words.slice(0, 3).join(' ').toLowerCase();
  const first4Words = words.slice(0, 4).join(' ').toLowerCase();
  const lower = title.toLowerCase();

  if (formatProfile === 'shorts') {
    // shorts: Titles score on hook strength and length of 40 characters or less
    let lenScore = 0;
    if (chars >= 8 && chars <= 40) {
      lenScore = 55;
    } else if (chars > 40 && chars <= 52) {
      lenScore = Math.max(15, 55 - (chars - 40) * 3);
    } else if (chars < 8) {
      lenScore = 15;
    } else {
      lenScore = 10;
    }

    let hookScore = 15;
    if (/\b(when|why|how|pov|never|stop|wait|secret|bro|he|she|nobody|every|what if|tried|accidentally)\b/i.test(first4Words)) {
      hookScore += 18;
    }
    if (/[?!…]/.test(title) || /\b\d+\b/.test(title)) {
      hookScore += 10;
    }
    if (/\b(vs|went wrong|plot twist|instant regret|caught|level|boss|ending)\b/i.test(lower)) {
      hookScore += 7;
    }

    const total = Math.max(0, Math.min(100, Math.round(lenScore + Math.min(45, hookScore))));
    const verdictStatus = total >= 75 ? 'good' : total >= 50 ? 'fix' : 'problem';
    const verdictText =
      total >= 75
        ? 'Strong Hook ≤40c'
        : chars > 40
          ? `Over 40c (${chars}c)`
          : 'Weak Hook';
    return { score: total, chars, verdictStatus, verdictText };
  }

  // longform: Titles score on length 40-70 characters and keyword in the first 3 words
  let lenScore = 0;
  if (chars >= 40 && chars <= 70) {
    lenScore = 50;
  } else if (chars >= 32 && chars < 40) {
    lenScore = 30;
  } else if (chars > 70 && chars <= 80) {
    lenScore = 25;
  } else {
    lenScore = 12;
  }

  const kw = String(targetKeyword || '').trim().toLowerCase();
  const kwTokens = kw.split(/\s+/).filter((w) => w.length > 2);
  let kwScore = 0;
  if (kwTokens.length > 0) {
    const inFirst3 = kwTokens.some((tok) => first3Words.includes(tok));
    const inFull = kwTokens.some((tok) => lower.includes(tok));
    if (inFirst3) {
      kwScore = 38;
    } else if (inFull) {
      kwScore = 20;
    } else {
      kwScore = 5;
    }
  } else {
    // When no explicit keyword entered, check if first 3 words have strong specific subject tokens
    const strongFirst3 = words.slice(0, 3).some((w) => w.length >= 4 && !/^(the|this|that|with|from)$/i.test(w));
    kwScore = strongFirst3 ? 30 : 15;
  }

  let clarityBonus = 6;
  if (/\b\d+\b/.test(title) || /[:()[\]—-]/.test(title)) {
    clarityBonus += 6;
  }

  const total = Math.max(0, Math.min(100, Math.round(lenScore + kwScore + clarityBonus)));
  const verdictStatus = total >= 75 ? 'good' : total >= 50 ? 'fix' : 'problem';
  const verdictText =
    total >= 75
      ? 'Optimal 40-70c'
      : chars < 40
        ? `Too Short (${chars}c)`
        : chars > 70
          ? `Too Long (${chars}c)`
          : 'Keyword Late';
  return { score: total, chars, verdictStatus, verdictText };
}

export function saveChannelTitles(channelId, topic, keyword, variants = []) {
  if (!channelId) return;
  db.prepare('DELETE FROM titles WHERE channel_id = ?').run(String(channelId));
  const stmt = db.prepare(
    `INSERT INTO titles (
      channel_id, title_id, topic, keyword, title, angle, chars, score, verdict_status, verdict_text, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const nowIso = new Date().toISOString();
  for (const v of variants) {
    stmt.run(
      String(channelId),
      String(v.id),
      String(topic || ''),
      String(keyword || ''),
      String(v.title || ''),
      String(v.angle || ''),
      Number(v.chars || 0),
      Number(v.score || 0),
      String(v.verdictStatus || 'info'),
      String(v.verdictText || ''),
      nowIso
    );
  }
}

export function listChannelTitles(channelId) {
  if (!channelId) return [];
  const rows = db
    .prepare('SELECT * FROM titles WHERE channel_id = ? ORDER BY score DESC')
    .all(String(channelId));
  return rows.map((r) => ({
    id: r.title_id,
    topic: r.topic,
    keyword: r.keyword,
    title: r.title,
    angle: r.angle,
    chars: Number(r.chars || 0),
    score: Number(r.score || 0),
    verdictStatus: r.verdict_status,
    verdictText: r.verdict_text,
    createdAt: r.created_at
  }));
}

// 8. THUMBNAIL CRITIQUES (per channel)
export function saveThumbnailCritique(channelId, critique = {}) {
  if (!channelId || !critique.videoId) return;
  db.prepare(
    `INSERT INTO thumbnail_critiques (
      channel_id, video_id, video_title, thumbnail_url, model, bullets_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(channel_id, video_id) DO UPDATE SET
      video_title = excluded.video_title,
      thumbnail_url = excluded.thumbnail_url,
      model = excluded.model,
      bullets_json = excluded.bullets_json,
      created_at = excluded.created_at`
  ).run(
    String(channelId),
    String(critique.videoId),
    String(critique.videoTitle || ''),
    String(critique.thumbnailUrl || ''),
    String(critique.model || ''),
    JSON.stringify(Array.isArray(critique.bullets) ? critique.bullets : []),
    new Date().toISOString()
  );
}

export function getThumbnailCritiques(channelId) {
  if (!channelId) return [];
  const rows = db
    .prepare('SELECT * FROM thumbnail_critiques WHERE channel_id = ? ORDER BY created_at DESC')
    .all(String(channelId));
  return rows.map((r) => ({
    videoId: r.video_id,
    videoTitle: r.video_title,
    thumbnailUrl: r.thumbnail_url,
    model: r.model,
    bullets: JSON.parse(r.bullets_json || '[]'),
    createdAt: r.created_at
  }));
}

// 9. SNAPSHOTS + VELOCITY
export function shouldTakeChannelSnapshot(channelId) {
  if (!channelId) return false;
  const row = db
    .prepare('SELECT MAX(snapshot_at) AS latest FROM video_snapshots WHERE channel_id = ?')
    .get(String(channelId));
  const latest = Number(row?.latest || 0);
  return Date.now() - latest >= 24 * 60 * 60 * 1000;
}

export function recordVideoSnapshots(channelId, videos = []) {
  if (!channelId || !Array.isArray(videos) || videos.length === 0) return;
  const now = Date.now();
  const dateStr = currentUtcDay();
  const stmt = db.prepare(
    `INSERT INTO video_snapshots (
      channel_id, video_id, snapshot_at, snapshot_date, title, published_at, duration_seconds, views, likes, comments
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(channel_id, video_id, snapshot_date) DO UPDATE SET
      snapshot_at = excluded.snapshot_at,
      views = excluded.views,
      likes = excluded.likes,
      comments = excluded.comments`
  );
  for (const v of videos) {
    stmt.run(
      String(channelId),
      String(v.id || v.videoId),
      now,
      dateStr,
      String(v.title || ''),
      String(v.publishedAtIso || v.publishedAt || new Date().toISOString()),
      Number(v.durationSeconds || 0),
      Number(v.viewsNum ?? v.views ?? 0),
      Number(v.likesNum ?? v.likes ?? 0),
      Number(v.commentsNum ?? v.commentCount ?? 0)
    );
  }
}

export function computeChannelVelocityCard(channelId, videos = [], medianViews = 0, formatProfile = 'longform') {
  const targetHours = formatProfile === 'shorts' ? 24 : 48;
  const latest = videos[0] || null;
  if (!latest || medianViews <= 0) {
    return {
      targetHours,
      metric: 'No data yet',
      verdictStatus: 'info',
      verdictText: `${targetHours}h Window`,
      title: `Needs video snapshots for ${targetHours}h velocity.`
    };
  }

  const snaps = db
    .prepare(
      'SELECT * FROM video_snapshots WHERE channel_id = ? AND video_id = ? ORDER BY snapshot_at ASC'
    )
    .all(String(channelId), String(latest.id || latest.videoId));

  const latestViews = Number(latest.viewsNum ?? latest.views ?? 0);
  const pubMs = new Date(latest.publishedAtIso || latest.publishedAt || Date.now()).getTime();
  const ageHours = Math.max(1, (Date.now() - pubMs) / 3600000);

  let ratio = 1;
  if (snaps.length >= 2) {
    const firstSnap = snaps[0];
    const lastSnap = snaps[snaps.length - 1];
    const deltaViews = Math.max(0, Number(lastSnap.views) - Number(firstSnap.views));
    const deltaHours = Math.max(1, (Number(lastSnap.snapshot_at) - Number(firstSnap.snapshot_at)) / 3600000);
    const estWindowViews =
      ageHours <= targetHours * 1.5
        ? latestViews
        : Math.round((deltaViews / deltaHours) * targetHours) || latestViews;
    ratio = estWindowViews / Math.max(1, medianViews);
  } else {
    ratio = latestViews / Math.max(1, medianViews);
  }

  const cleanRatio = Number(ratio.toFixed(1));
  const verdictStatus = cleanRatio >= 1.2 ? 'good' : cleanRatio >= 0.8 ? 'fix' : 'problem';
  const verdictText = cleanRatio >= 1.2 ? 'Ahead' : cleanRatio >= 0.8 ? 'Close Pace' : 'Below Median';

  return {
    targetHours,
    ratio: cleanRatio,
    metric: `${cleanRatio.toFixed(1)}× (${targetHours}h estimate)`,
    verdictStatus,
    verdictText,
    title: `Hour-${targetHours} velocity vs ${medianViews.toLocaleString('en-US')} median views (estimate).`
  };
}

// 11. COMMENTS & QUESTION MINING (per channel)
export function saveChannelComments(channelId, comments = []) {
  if (!channelId || !Array.isArray(comments)) return;
  const stmt = db.prepare(
    `INSERT INTO comments (
      channel_id, comment_id, video_id, video_title, author, author_avatar_url,
      text, published_at, likes, is_question, sentiment, answered, draft_reply, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(channel_id, comment_id) DO UPDATE SET
      likes = excluded.likes,
      sentiment = excluded.sentiment,
      answered = excluded.answered,
      updated_at = excluded.updated_at`
  );
  const nowIso = new Date().toISOString();
  for (const c of comments) {
    stmt.run(
      String(channelId),
      String(c.id),
      String(c.videoId || ''),
      String(c.videoTitle || ''),
      String(c.author || ''),
      String(c.authorAvatarUrl || ''),
      String(c.text || ''),
      String(c.publishedAt || ''),
      Number(c.likes || 0),
      c.isQuestion ? 1 : 0,
      String(c.sentiment || 'neutral'),
      c.answered ? 1 : 0,
      String(c.draftReply || ''),
      nowIso
    );
  }
}

export function saveCommentDraft(channelId, commentId, draftText) {
  if (!channelId || !commentId) return;
  db.prepare(
    'UPDATE comments SET draft_reply = ?, updated_at = ? WHERE channel_id = ? AND comment_id = ?'
  ).run(String(draftText || ''), new Date().toISOString(), String(channelId), String(commentId));
}

export function getCommentDraftsMap(channelId) {
  if (!channelId) return {};
  const rows = db
    .prepare("SELECT comment_id, draft_reply FROM comments WHERE channel_id = ? AND draft_reply != ''")
    .all(String(channelId));
  return Object.fromEntries(rows.map((r) => [r.comment_id, r.draft_reply]));
}

export function saveMinedQuestions(channelId, questions = [], videoSentiments = []) {
  if (!channelId) return;
  db.prepare(
    `INSERT INTO comment_questions (channel_id, questions_json, video_sentiments_json, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET
       questions_json = excluded.questions_json,
       video_sentiments_json = excluded.video_sentiments_json,
       updated_at = excluded.updated_at`
  ).run(
    String(channelId),
    JSON.stringify(questions),
    JSON.stringify(videoSentiments),
    new Date().toISOString()
  );
}

export function getMinedQuestions(channelId) {
  if (!channelId) return { questions: [], videoSentiments: [] };
  const row = db
    .prepare('SELECT questions_json, video_sentiments_json FROM comment_questions WHERE channel_id = ?')
    .get(String(channelId));
  if (!row) return { questions: [], videoSentiments: [] };
  return {
    questions: JSON.parse(row.questions_json || '[]'),
    videoSentiments: JSON.parse(row.video_sentiments_json || '[]')
  };
}

// 12. REAL TRANSCRIPTS CACHE
export function getCachedTranscript(videoId, maxAgeMs = 7 * 86400 * 1000) {
  if (!videoId) return null;
  const row = db
    .prepare('SELECT * FROM video_transcripts WHERE video_id = ?')
    .get(String(videoId));
  if (!row) return null;
  const ageMs = Date.now() - new Date(row.updated_at).getTime();
  if (Number.isFinite(ageMs) && ageMs > maxAgeMs) return null;
  try {
    return {
      videoId: row.video_id,
      language: row.language,
      source: row.source,
      segments: JSON.parse(row.segments_json || '[]'),
      plainText: row.plain_text || '',
      updatedAt: row.updated_at
    };
  } catch {
    return null;
  }
}

export function saveCachedTranscript(videoId, { language = 'en', source = 'youtube-captions', segments = [], plainText = '' } = {}) {
  if (!videoId) return null;
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO video_transcripts (video_id, language, source, segments_json, plain_text, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(video_id) DO UPDATE SET
       language = excluded.language,
       source = excluded.source,
       segments_json = excluded.segments_json,
       plain_text = excluded.plain_text,
       updated_at = excluded.updated_at`
  ).run(
    String(videoId),
    String(language || 'en'),
    String(source || 'youtube-captions'),
    JSON.stringify(Array.isArray(segments) ? segments : []),
    String(plainText || ''),
    nowIso
  );
  return getCachedTranscript(videoId);
}

// 13. TRUE VPH SNAPSHOTS & PACKAGING HISTORY (Title/Thumbnail Diffs)
export function recordRichSnapshots(channelId, videos = [], scope = 'own', nowMs = Date.now()) {
  if (!channelId || !Array.isArray(videos) || videos.length === 0) {
    return { snapshotsRecorded: 0, changesDetected: 0 };
  }
  const latestStmt = db.prepare(
    `SELECT * FROM video_vph_snapshots
     WHERE channel_id = ? AND video_id = ?
     ORDER BY captured_at DESC
     LIMIT 1`
  );
  const insertSnap = db.prepare(
    `INSERT OR REPLACE INTO video_vph_snapshots (
       channel_id, video_id, captured_at, scope, title, thumbnail_url, views, likes, comments
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertChange = db.prepare(
    `INSERT INTO packaging_changes (
       channel_id, video_id, scope, field, old_value, new_value, views_at_change, detected_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const detectedIso = new Date(nowMs).toISOString();
  let snapshotsRecorded = 0;
  let changesDetected = 0;

  for (const v of videos) {
    const vidId = String(v.videoId || v.id || '').trim();
    if (!vidId) continue;
    const title = String(v.title || '').trim();
    const thumbnailUrl = String(
      v.thumbnailUrl || `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`
    ).trim();
    const views = Number(v.viewsNum ?? v.views ?? 0) || 0;
    const likes = Number(v.likesNum ?? v.likes ?? 0) || 0;
    const comments = Number(v.commentsNum ?? v.commentCount ?? v.comments ?? 0) || 0;

    const prev = latestStmt.get(String(channelId), vidId);
    if (prev) {
      if (prev.title && title && prev.title !== title) {
        insertChange.run(String(channelId), vidId, String(scope), 'title', prev.title, title, views, detectedIso);
        changesDetected += 1;
      }
      if (prev.thumbnail_url && thumbnailUrl && prev.thumbnail_url !== thumbnailUrl) {
        insertChange.run(
          String(channelId),
          vidId,
          String(scope),
          'thumbnail',
          prev.thumbnail_url,
          thumbnailUrl,
          views,
          detectedIso
        );
        changesDetected += 1;
      }
    }

    insertSnap.run(
      String(channelId),
      vidId,
      Math.floor(nowMs),
      String(scope),
      title,
      thumbnailUrl,
      views,
      likes,
      comments
    );
    snapshotsRecorded += 1;
  }

  return { snapshotsRecorded, changesDetected };
}

export function computeTrueVphMap(channelId) {
  if (!channelId) return {};
  const rows = db
    .prepare(
      `SELECT video_id, captured_at, views, title, scope
       FROM video_vph_snapshots
       WHERE channel_id = ?
       ORDER BY video_id ASC, captured_at DESC`
    )
    .all(String(channelId));

  const byVideo = new Map();
  for (const r of rows) {
    if (!byVideo.has(r.video_id)) byVideo.set(r.video_id, []);
    byVideo.get(r.video_id).push(r);
  }

  const out = {};
  for (const [videoId, snaps] of byVideo.entries()) {
    if (snaps.length < 2) continue;
    const latest = snaps[0];
    // Pick the most recent prior snapshot at least 15 minutes older (preferring ~1-24h window)
    const prior =
      snaps.find((s) => Number(latest.captured_at) - Number(s.captured_at) >= 15 * 60 * 1000) ||
      snaps[1];
    const deltaMs = Number(latest.captured_at) - Number(prior.captured_at);
    if (deltaMs <= 0) continue;
    const hoursElapsed = Number((deltaMs / 3_600_000).toFixed(2));
    const deltaViews = Math.max(0, Number(latest.views) - Number(prior.views));
    const vph = Math.round(deltaViews / Math.max(hoursElapsed, 0.25));
    out[videoId] = {
      videoId,
      title: latest.title,
      scope: latest.scope,
      vph,
      deltaViews,
      hoursElapsed,
      latestViews: Number(latest.views),
      capturedAt: new Date(Number(latest.captured_at)).toISOString()
    };
  }
  return out;
}

export function listPackagingChanges(channelId, limit = 50) {
  if (!channelId) return [];
  const rows = db
    .prepare(
      `SELECT * FROM packaging_changes
       WHERE channel_id = ?
       ORDER BY detected_at DESC, id DESC
       LIMIT ?`
    )
    .all(String(channelId), Math.max(1, Math.min(200, Number(limit) || 50)));
  return rows.map((r) => ({
    id: r.id,
    channelId: r.channel_id,
    videoId: r.video_id,
    scope: r.scope,
    field: r.field,
    oldValue: r.old_value,
    newValue: r.new_value,
    viewsAtChange: Number(r.views_at_change || 0),
    detectedAt: r.detected_at
  }));
}

// 14. LOCAL YOUTUBE STUDIO EXTENSION SYNC (Impressions & CTR)
export function upsertStudioMetrics(channelId, items = []) {
  if (!channelId || !Array.isArray(items) || items.length === 0) return 0;
  const stmt = db.prepare(
    `INSERT INTO studio_metrics (
       channel_id, video_id, impressions, ctr_pct, avg_view_duration_sec, source_page, synced_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id, video_id) DO UPDATE SET
       impressions = CASE WHEN excluded.impressions > 0 THEN excluded.impressions ELSE studio_metrics.impressions END,
       ctr_pct = CASE WHEN excluded.ctr_pct > 0 THEN excluded.ctr_pct ELSE studio_metrics.ctr_pct END,
       avg_view_duration_sec = CASE WHEN excluded.avg_view_duration_sec > 0 THEN excluded.avg_view_duration_sec ELSE studio_metrics.avg_view_duration_sec END,
       source_page = excluded.source_page,
       synced_at = excluded.synced_at`
  );
  const nowIso = new Date().toISOString();
  let count = 0;
  for (const item of items) {
    const vid = String(item.videoId || '__channel__').trim().slice(0, 64);
    const impressions = Math.max(0, Math.min(10_000_000_000, Math.round(Number(item.impressions) || 0)));
    const ctrPct = Math.max(0, Math.min(100, Number(Number(item.ctrPct || 0).toFixed(2))));
    const avdSec = Math.max(0, Math.min(86400, Math.round(Number(item.avgViewDurationSec) || 0)));
    if (impressions <= 0 && ctrPct <= 0 && avdSec <= 0) continue;
    stmt.run(
      String(channelId),
      vid,
      impressions,
      ctrPct,
      avdSec,
      String(item.sourcePage || 'studio').slice(0, 64),
      nowIso
    );
    count += 1;
  }
  return count;
}

export function getStudioMetricsMap(channelId) {
  if (!channelId) return {};
  const rows = db
    .prepare('SELECT * FROM studio_metrics WHERE channel_id = ?')
    .all(String(channelId));
  const out = {};
  for (const r of rows) {
    out[r.video_id] = {
      videoId: r.video_id,
      impressions: Number(r.impressions || 0),
      ctrPct: Number(r.ctr_pct || 0),
      avgViewDurationSec: Number(r.avg_view_duration_sec || 0),
      sourcePage: r.source_page || 'studio',
      syncedAt: r.synced_at
    };
  }
  return out;
}

export function getStudioMetric(channelId, videoId) {
  if (!channelId || !videoId) return null;
  const map = getStudioMetricsMap(channelId);
  return map[String(videoId)] || null;
}

export function listChannelComments(channelId, limit = 50) {
  if (!channelId) return [];
  const rows = db
    .prepare(
      `SELECT * FROM comments
       WHERE channel_id = ?
       ORDER BY is_question DESC, likes DESC
       LIMIT ?`
    )
    .all(String(channelId), Math.max(1, Math.min(200, Number(limit) || 50)));
  return rows.map((r) => ({
    id: r.comment_id,
    videoId: r.video_id,
    videoTitle: r.video_title,
    author: r.author,
    text: r.text,
    publishedAt: r.published_at,
    likes: Number(r.likes || 0),
    isQuestion: Boolean(r.is_question),
    sentiment: r.sentiment,
    answered: Boolean(r.answered)
  }));
}

// 15. PERSISTENT METADATA CHANGE LOG & ROLLBACK SNAPSHOTS
export function recordMetadataChange(
  channelId,
  { videoId, videoTitle = '', field = 'Metadata', before = {}, after = {}, pushedLive = false } = {}
) {
  if (!channelId || !videoId) return null;
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO metadata_change_log (
         channel_id, video_id, video_title, field, before_json, after_json, pushed_live, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(channelId),
      String(videoId),
      String(videoTitle || ''),
      String(field || 'Metadata'),
      JSON.stringify(before || {}),
      JSON.stringify(after || {}),
      pushedLive ? 1 : 0,
      nowIso
    );
  return getMetadataChange(channelId, Number(info.lastInsertRowid));
}

export function getMetadataChange(channelId, changeId) {
  if (!channelId || !changeId) return null;
  const r = db
    .prepare('SELECT * FROM metadata_change_log WHERE channel_id = ? AND id = ?')
    .get(String(channelId), Number(changeId));
  if (!r) return null;
  return {
    id: r.id,
    channelId: r.channel_id,
    videoId: r.video_id,
    videoTitle: r.video_title,
    field: r.field,
    before: JSON.parse(r.before_json || '{}'),
    after: JSON.parse(r.after_json || '{}'),
    pushedLive: Boolean(r.pushed_live),
    createdAt: r.created_at
  };
}

export function listMetadataChanges(channelId, limit = 50) {
  if (!channelId) return [];
  const rows = db
    .prepare(
      `SELECT * FROM metadata_change_log
       WHERE channel_id = ?
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(String(channelId), Math.max(1, Math.min(200, Number(limit) || 50)));
  return rows.map((r) => ({
    id: r.id,
    channelId: r.channel_id,
    videoId: r.video_id,
    videoTitle: r.video_title,
    field: r.field,
    before: JSON.parse(r.before_json || '{}'),
    after: JSON.parse(r.after_json || '{}'),
    pushedLive: Boolean(r.pushed_live),
    createdAt: r.created_at
  }));
}

// 16. MULTI-TURN AI COACH THREADS (per channel)
export function addCoachMessage(channelId, { role, content, model = '' } = {}) {
  if (!channelId || !role || !content) return null;
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO coach_messages (channel_id, role, content, model, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(String(channelId), String(role), String(content), String(model || ''), nowIso);
  return {
    id: Number(info.lastInsertRowid),
    channelId: String(channelId),
    role: String(role),
    content: String(content),
    model: String(model || ''),
    createdAt: nowIso
  };
}

export function listCoachMessages(channelId, limit = 40) {
  if (!channelId) return [];
  const rows = db
    .prepare(
      `SELECT * FROM coach_messages
       WHERE channel_id = ?
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(String(channelId), Math.max(1, Math.min(100, Number(limit) || 40)));
  return rows.reverse().map((r) => ({
    id: r.id,
    channelId: r.channel_id,
    role: r.role,
    content: r.content,
    model: r.model,
    createdAt: r.created_at
  }));
}

export function clearCoachMessages(channelId) {
  if (!channelId) return;
  db.prepare('DELETE FROM coach_messages WHERE channel_id = ?').run(String(channelId));
}

// 17. SHAREABLE COMMUNITY NICHE PACKS (Zero private tokens or personal analytics)
export function buildNichePack(channelId) {
  const ch = getChannel(channelId);
  if (!ch) return null;
  const competitors = listNicheChannels(channelId).map((c) => ({
    handle: c.handle,
    channelId: c.competitorChannelId,
    title: c.title
  }));
  const keywords = listChannelKeywords(channelId).map((k) => k.keyword);
  return {
    schemaVersion: 1,
    exportedBy: 'youlyx',
    exportedAt: new Date().toISOString(),
    name: `${ch.nicheContext || ch.title || 'Creator'} Niche Pack`,
    profile: {
      formatProfile: ch.formatProfile,
      nicheContext: ch.nicheContext,
      categoryId: ch.categoryId,
      regionCode: ch.regionCode
    },
    competitors,
    keywords
  };
}

export function importNichePackProfileAndKeywords(channelId, pack = {}) {
  if (!channelId || !pack || typeof pack !== 'object') {
    return { ok: false, error: 'Invalid niche pack JSON.' };
  }
  const prof = pack.profile && typeof pack.profile === 'object' ? pack.profile : {};
  const updatedChannel = updateChannelProfile(channelId, {
    formatProfile: prof.formatProfile,
    nicheContext: typeof prof.nicheContext === 'string' ? prof.nicheContext : undefined,
    categoryId: prof.categoryId,
    regionCode: prof.regionCode
  });

  const rawKeywords = Array.isArray(pack.keywords) ? pack.keywords : [];
  let keywordsImported = 0;
  for (const kw of rawKeywords.slice(0, 50)) {
    const clean = String(kw || '').trim().slice(0, 100);
    if (!clean) continue;
    saveKeywordResult(channelId, {
      keyword: clean,
      opportunityScore: 50,
      verdictStatus: 'fix',
      verdictText: 'Imported',
      suggestionCount: 0,
      suggestionRank: 0,
      medianViews: 0,
      medianSubs: 0,
      suggestions: [],
      topVideos: []
    });
    keywordsImported += 1;
  }

  const competitorHandles = Array.isArray(pack.competitors)
    ? pack.competitors
        .map((c) => String(typeof c === 'string' ? c : c?.handle || c?.channelId || '').trim())
        .filter(Boolean)
        .slice(0, 30)
    : [];

  return {
    ok: true,
    channel: updatedChannel,
    keywordsImported,
    competitorHandles
  };
}

// 18. ZERO-FRICTION YOUTUBE STUDIO CSV IMPORTS (Works with or without OAuth)
export function saveStudioCsvImport(channelId = '__csv__', videos = [], totals = null) {
  const scopeId = String(channelId || '__csv__');
  const nowIso = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO studio_csv_videos (
       channel_id, video_id, title, published_at, duration_seconds,
       views, watch_hours, subscribers, impressions, ctr_pct,
       avg_view_pct, avg_view_duration_sec, returning_viewers, new_viewers,
       revenue, imported_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id, video_id) DO UPDATE SET
       title = excluded.title,
       published_at = CASE WHEN excluded.published_at != '' THEN excluded.published_at ELSE studio_csv_videos.published_at END,
       duration_seconds = CASE WHEN excluded.duration_seconds > 0 THEN excluded.duration_seconds ELSE studio_csv_videos.duration_seconds END,
       views = excluded.views,
       watch_hours = excluded.watch_hours,
       subscribers = excluded.subscribers,
       impressions = excluded.impressions,
       ctr_pct = excluded.ctr_pct,
       avg_view_pct = excluded.avg_view_pct,
       avg_view_duration_sec = excluded.avg_view_duration_sec,
       returning_viewers = excluded.returning_viewers,
       new_viewers = excluded.new_viewers,
       revenue = excluded.revenue,
       imported_at = excluded.imported_at`
  );

  const studioMetricRows = [];
  let count = 0;

  for (const v of Array.isArray(videos) ? videos : []) {
    const vid = String(v.videoId || '').trim();
    if (!vid) continue;
    stmt.run(
      scopeId,
      vid,
      String(v.title || ''),
      String(v.publishedAt || ''),
      Number(v.durationSeconds || 0),
      Number(v.views || 0),
      Number(v.watchHours || 0),
      Number(v.subscribers || 0),
      Number(v.impressions || 0),
      Number(v.ctrPct || 0),
      Number(v.avgViewPct || 0),
      Number(v.avgViewDurationSec || 0),
      Number(v.returningViewers || 0),
      Number(v.newViewers || 0),
      Number(v.revenue || 0),
      nowIso
    );
    count += 1;
    if (Number(v.impressions) > 0 || Number(v.ctrPct) > 0) {
      studioMetricRows.push({
        videoId: vid,
        impressions: Number(v.impressions || 0),
        ctrPct: Number(v.ctrPct || 0),
        avgViewDurationSec: Number(v.avgViewDurationSec || 0),
        sourcePage: 'studio-csv'
      });
    }
  }

  if (totals && (Number(totals.impressions) > 0 || Number(totals.ctrPct) > 0)) {
    studioMetricRows.push({
      videoId: '__channel__',
      impressions: Number(totals.impressions || 0),
      ctrPct: Number(totals.ctrPct || 0),
      avgViewDurationSec: Number(totals.avgViewDurationSec || 0),
      sourcePage: 'studio-csv'
    });
  }

  if (studioMetricRows.length > 0) {
    upsertStudioMetrics(scopeId, studioMetricRows);
  }
  if (totals) {
    setConfig(`studio_csv_totals:${scopeId}`, JSON.stringify({ ...totals, importedAt: nowIso }));
  }

  return count;
}

export function listStudioCsvVideos(channelId = '__csv__') {
  const scopeId = String(channelId || '__csv__');
  let rows = db
    .prepare('SELECT * FROM studio_csv_videos WHERE channel_id = ? ORDER BY views DESC')
    .all(scopeId);
  if (rows.length === 0 && scopeId !== '__csv__') {
    rows = db
      .prepare("SELECT * FROM studio_csv_videos WHERE channel_id = '__csv__' ORDER BY views DESC")
      .all();
  }
  return rows.map((r) => ({
    id: r.video_id,
    videoId: r.video_id,
    title: r.title,
    publishedAtIso: r.published_at,
    publishedAt: r.published_at ? r.published_at.slice(0, 10) : '',
    durationSeconds: Number(r.duration_seconds || 0),
    format: Number(r.duration_seconds) > 0 && Number(r.duration_seconds) <= 180 ? 'Shorts' : 'Long-form',
    views: Number(r.views || 0),
    viewsNum: Number(r.views || 0),
    watchHours: Number(r.watch_hours || 0),
    watchTimeHours: Number(r.watch_hours || 0),
    subsGained: Number(r.subscribers || 0),
    subscribers: Number(r.subscribers || 0),
    impressions: Number(r.impressions || 0),
    ctrPct: Number(r.ctr_pct || 0),
    ctr: Number(r.ctr_pct || 0) > 0 ? `${Number(r.ctr_pct).toFixed(1)}%` : 'Not available via API',
    retentionPct: Number(r.avg_view_pct || 0) || null,
    avgViewPct: Number(r.avg_view_pct || 0),
    avgViewDurationSec: Number(r.avg_view_duration_sec || 0),
    returningViewers: Number(r.returning_viewers || 0),
    newViewers: Number(r.new_viewers || 0),
    revenue: Number(r.revenue || 0),
    thumbnailUrl: `https://i.ytimg.com/vi/${r.video_id}/mqdefault.jpg`,
    importedAt: r.imported_at
  }));
}

export function getStudioCsvTotals(channelId = '__csv__') {
  const raw =
    getConfig(`studio_csv_totals:${String(channelId || '__csv__')}`, '') ||
    getConfig('studio_csv_totals:__csv__', '');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// 19. BYTE-HASH THUMBNAIL ARCHIVE (Detects true visual swaps even when YouTube keeps the same URL)
export function recordThumbnailFingerprint(
  channelId,
  { videoId, scope = 'own', sha256, fileName, views = 0, nowIso = new Date().toISOString() } = {}
) {
  if (!channelId || !videoId || !sha256 || !fileName) {
    return { recorded: false, changed: false };
  }

  const prev = db
    .prepare(
      `SELECT sha256, file_name FROM thumbnail_archive
       WHERE channel_id = ? AND video_id = ?
       ORDER BY captured_at DESC
       LIMIT 1`
    )
    .get(String(channelId), String(videoId));

  let changed = false;
  if (prev && prev.sha256 !== sha256) {
    db.prepare(
      `INSERT INTO packaging_changes (
         channel_id, video_id, scope, field, old_value, new_value, views_at_change, detected_at
       ) VALUES (?, ?, ?, 'thumbnail', ?, ?, ?, ?)`
    ).run(
      String(channelId),
      String(videoId),
      String(scope),
      `/api/thumb-archive/${prev.file_name}`,
      `/api/thumb-archive/${fileName}`,
      Number(views || 0),
      nowIso
    );
    changed = true;
  }

  db.prepare(
    `INSERT OR IGNORE INTO thumbnail_archive (
       channel_id, video_id, scope, sha256, file_name, views_at_capture, captured_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    String(channelId),
    String(videoId),
    String(scope),
    String(sha256),
    String(fileName),
    Number(views || 0),
    nowIso
  );

  return { recorded: true, changed };
}

export function listThumbnailArchive(channelId, videoId = '') {
  if (!channelId) return [];
  const rows = videoId
    ? db
        .prepare(
          'SELECT * FROM thumbnail_archive WHERE channel_id = ? AND video_id = ? ORDER BY captured_at DESC'
        )
        .all(String(channelId), String(videoId))
    : db
        .prepare('SELECT * FROM thumbnail_archive WHERE channel_id = ? ORDER BY captured_at DESC LIMIT 60')
        .all(String(channelId));
  return rows.map((r) => ({
    channelId: r.channel_id,
    videoId: r.video_id,
    scope: r.scope,
    sha256: r.sha256,
    fileName: r.file_name,
    archiveUrl: `/api/thumb-archive/${r.file_name}`,
    viewsAtCapture: Number(r.views_at_capture || 0),
    capturedAt: r.captured_at
  }));
}

// 20. HIDDEN SMALL-CHANNEL DISCOVERED OUTLIERS
export function saveDiscoveredOutliers(channelId = '__discover__', query = '', items = []) {
  const scopeId = String(channelId || '__discover__');
  if (!Array.isArray(items) || items.length === 0) return 0;
  const nowIso = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO discovered_outliers (
       channel_id, video_id, query, title, thumbnail_url, published_at, duration, duration_seconds,
       views, competitor_channel_id, competitor_title, competitor_handle, competitor_avatar_url,
       subscribers, channel_median_views, outlier_score, views_per_sub, baseline_source, discovered_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id, video_id) DO UPDATE SET
       query = excluded.query,
       views = excluded.views,
       subscribers = excluded.subscribers,
       channel_median_views = excluded.channel_median_views,
       outlier_score = excluded.outlier_score,
       views_per_sub = excluded.views_per_sub,
       baseline_source = excluded.baseline_source,
       discovered_at = excluded.discovered_at`
  );
  let count = 0;
  for (const it of items) {
    if (!it?.videoId) continue;
    stmt.run(
      scopeId,
      String(it.videoId),
      String(query || it.query || ''),
      String(it.title || ''),
      String(it.thumbnailUrl || ''),
      String(it.publishedAt || ''),
      String(it.duration || '00:00'),
      Number(it.durationSeconds || 0),
      Number(it.views || 0),
      String(it.channelId || ''),
      String(it.channelTitle || ''),
      String(it.channelHandle || ''),
      String(it.channelAvatarUrl || ''),
      Number(it.subscribers || 0),
      Number(it.channelMedianViews || 0),
      Number(it.outlierScore || 0),
      Number(it.viewsPerSub || 0),
      String(it.baselineSource || 'views-per-sub'),
      nowIso
    );
    count += 1;
  }
  return count;
}

export function listDiscoveredOutliers(channelId = '__discover__', limit = 20) {
  const scopeId = String(channelId || '__discover__');
  let rows = db
    .prepare(
      `SELECT * FROM discovered_outliers
       WHERE channel_id = ?
       ORDER BY outlier_score DESC, views_per_sub DESC
       LIMIT ?`
    )
    .all(scopeId, Math.max(1, Math.min(50, Number(limit) || 20)));
  if (rows.length === 0 && scopeId !== '__discover__') {
    rows = db
      .prepare(
        `SELECT * FROM discovered_outliers
         WHERE channel_id = '__discover__'
         ORDER BY outlier_score DESC, views_per_sub DESC
         LIMIT ?`
      )
      .all(Math.max(1, Math.min(50, Number(limit) || 20)));
  }
  return rows.map((r) => ({
    videoId: r.video_id,
    query: r.query,
    title: r.title,
    thumbnailUrl: r.thumbnail_url,
    publishedAt: r.published_at,
    duration: r.duration,
    durationSeconds: Number(r.duration_seconds || 0),
    views: Number(r.views || 0),
    channelId: r.competitor_channel_id,
    channelTitle: r.competitor_title,
    channelHandle: r.competitor_handle,
    channelAvatarUrl: r.competitor_avatar_url,
    subscribers: Number(r.subscribers || 0),
    channelMedianViews: Number(r.channel_median_views || 0),
    outlierScore: Number(r.outlier_score || 0),
    viewsPerSub: Number(r.views_per_sub || 0),
    baselineSource: r.baseline_source,
    discoveredAt: r.discovered_at
  }));
}

// 21. SEARCH RANK TRACKER HISTORY (per channel, per keyword)
export function recordKeywordRank(
  channelId,
  { keyword, rank = null, videoId = '', videoTitle = '', checkedAt = new Date().toISOString() } = {}
) {
  if (!channelId || !keyword) return null;
  const cleanKw = String(keyword).trim();
  const prev = db
    .prepare(
      `SELECT rank FROM keyword_rank_history
       WHERE channel_id = ? AND lower(keyword) = lower(?)
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(String(channelId), cleanKw);

  const numericRank = rank !== null && rank !== undefined && Number(rank) > 0 ? Math.floor(Number(rank)) : null;
  const info = db
    .prepare(
      `INSERT INTO keyword_rank_history (channel_id, keyword, rank, video_id, video_title, checked_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(channelId),
      cleanKw,
      numericRank,
      String(videoId || ''),
      String(videoTitle || ''),
      String(checkedAt)
    );

  const prevRank = prev && prev.rank !== null ? Number(prev.rank) : null;
  const delta = prevRank !== null && numericRank !== null ? prevRank - numericRank : null;

  return {
    id: Number(info.lastInsertRowid),
    channelId: String(channelId),
    keyword: cleanKw,
    rank: numericRank,
    prevRank,
    delta,
    videoId: String(videoId || ''),
    videoTitle: String(videoTitle || ''),
    checkedAt: String(checkedAt)
  };
}

export function listKeywordRankHistory(channelId, limit = 50) {
  if (!channelId) return [];
  const rows = db
    .prepare(
      `SELECT * FROM keyword_rank_history
       WHERE channel_id = ?
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(String(channelId), Math.max(1, Math.min(200, Number(limit) || 50)));

  // Compute latest per keyword with delta vs previous check
  const byKw = new Map();
  for (const r of rows) {
    const key = r.keyword.toLowerCase();
    if (!byKw.has(key)) byKw.set(key, []);
    byKw.get(key).push(r);
  }

  const latest = [];
  for (const list of byKw.values()) {
    const curr = list[0];
    const prev = list[1] || null;
    const currRank = curr.rank !== null ? Number(curr.rank) : null;
    const prevRank = prev && prev.rank !== null ? Number(prev.rank) : null;
    const delta = currRank !== null && prevRank !== null ? prevRank - currRank : null;
    latest.push({
      id: curr.id,
      keyword: curr.keyword,
      rank: currRank,
      prevRank,
      delta,
      videoId: curr.video_id,
      videoTitle: curr.video_title,
      checkedAt: curr.checked_at,
      checksCount: list.length
    });
  }
  return latest;
}

// 22. REAL A/B PACKAGING EXPERIMENTS (Time-Split Title/Thumb & Studio 3-Way Test & Compare)
export function computeAbLiftSummary(exp) {
  const variants = [
    { key: 'A', label: exp.variantALabel, ctr: Number(exp.aCtr || 0), vph: Number(exp.aVph || 0) },
    { key: 'B', label: exp.variantBLabel, ctr: Number(exp.bCtr || 0), vph: Number(exp.bVph || 0) },
    ...(exp.variantCLabel
      ? [{ key: 'C', label: exp.variantCLabel, ctr: Number(exp.cCtr || 0), vph: Number(exp.cVph || 0) }]
      : [])
  ];

  const hasCtr = variants.filter((v) => v.ctr > 0).length >= 2;
  const hasVph = variants.filter((v) => v.vph > 0).length >= 2;

  if (!hasCtr && !hasVph) {
    return { leader: '', liftPct: 0, basis: 'pending', summary: 'Log CTR or VPH for at least 2 variants to calculate lift.' };
  }

  const metricKey = hasCtr ? 'ctr' : 'vph';
  const sorted = [...variants].sort((x, y) => y[metricKey] - x[metricKey]);
  const top = sorted[0];
  const second = sorted[1];
  const liftPct =
    second[metricKey] > 0
      ? Number((((top[metricKey] - second[metricKey]) / second[metricKey]) * 100).toFixed(1))
      : 0;

  return {
    leader: top.key,
    liftPct,
    basis: metricKey,
    summary:
      liftPct > 0
        ? `Variant ${top.key} leads by +${liftPct}% on ${metricKey.toUpperCase()} (${top[metricKey]} vs ${second[metricKey]}).`
        : `Variant ${top.key} and Variant ${second.key} are tied on ${metricKey.toUpperCase()}.`
  };
}

function formatAbExperimentRow(r) {
  if (!r) return null;
  const base = {
    id: r.id,
    channelId: r.channel_id,
    videoId: r.video_id,
    videoTitle: r.video_title,
    testType: r.test_type,
    status: r.status,
    variantALabel: r.variant_a_label,
    variantBLabel: r.variant_b_label,
    variantCLabel: r.variant_c_label,
    activeVariant: r.active_variant,
    aCtr: Number(r.a_ctr || 0),
    bCtr: Number(r.b_ctr || 0),
    cCtr: Number(r.c_ctr || 0),
    aVph: Number(r.a_vph || 0),
    bVph: Number(r.b_vph || 0),
    cVph: Number(r.c_vph || 0),
    winner: r.winner || '',
    notes: r.notes || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
  return { ...base, lift: computeAbLiftSummary(base) };
}

export function createAbExperiment(
  channelId,
  {
    videoId,
    videoTitle = '',
    testType = 'title-split',
    variantALabel = '',
    variantBLabel = '',
    variantCLabel = '',
    notes = ''
  } = {}
) {
  const scopeId = String(channelId || '__ab__');
  if (!videoId || !variantALabel || !variantBLabel) return null;
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO ab_experiments (
         channel_id, video_id, video_title, test_type, status,
         variant_a_label, variant_b_label, variant_c_label, active_variant,
         notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'running', ?, ?, ?, 'A', ?, ?, ?)`
    )
    .run(
      scopeId,
      String(videoId).trim(),
      String(videoTitle || '').trim(),
      ['title-split', 'studio-3way', 'thumbnail-split'].includes(testType) ? testType : 'title-split',
      String(variantALabel).trim().slice(0, 140),
      String(variantBLabel).trim().slice(0, 140),
      String(variantCLabel || '').trim().slice(0, 140),
      String(notes || '').trim().slice(0, 300),
      nowIso,
      nowIso
    );
  return getAbExperiment(scopeId, Number(info.lastInsertRowid));
}

export function getAbExperiment(channelId, id) {
  const scopeId = String(channelId || '__ab__');
  const row = db
    .prepare('SELECT * FROM ab_experiments WHERE channel_id = ? AND id = ?')
    .get(scopeId, Number(id));
  return formatAbExperimentRow(row);
}

export function listAbExperiments(channelId, limit = 40) {
  const scopeId = String(channelId || '__ab__');
  let rows = db
    .prepare('SELECT * FROM ab_experiments WHERE channel_id = ? ORDER BY id DESC LIMIT ?')
    .all(scopeId, Math.max(1, Math.min(100, Number(limit) || 40)));
  if (rows.length === 0 && scopeId !== '__ab__') {
    rows = db
      .prepare("SELECT * FROM ab_experiments WHERE channel_id = '__ab__' ORDER BY id DESC LIMIT ?")
      .all(Math.max(1, Math.min(100, Number(limit) || 40)));
  }
  return rows.map(formatAbExperimentRow);
}

export function updateAbExperiment(channelId, id, patch = {}) {
  const scopeId = String(channelId || '__ab__');
  const existing = getAbExperiment(scopeId, id);
  if (!existing) return null;

  const nextStatus = ['running', 'completed', 'archived'].includes(patch.status)
    ? patch.status
    : existing.status;
  const nextActive = ['A', 'B', 'C'].includes(patch.activeVariant)
    ? patch.activeVariant
    : existing.activeVariant;
  const nextWinner = ['A', 'B', 'C', ''].includes(patch.winner)
    ? patch.winner
    : existing.winner;

  const numOr = (val, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  db.prepare(
    `UPDATE ab_experiments
     SET status = ?, active_variant = ?, winner = ?,
         a_ctr = ?, b_ctr = ?, c_ctr = ?,
         a_vph = ?, b_vph = ?, c_vph = ?,
         notes = ?, updated_at = ?
     WHERE channel_id = ? AND id = ?`
  ).run(
    nextStatus,
    nextActive,
    nextWinner,
    numOr(patch.aCtr, existing.aCtr),
    numOr(patch.bCtr, existing.bCtr),
    numOr(patch.cCtr, existing.cCtr),
    Math.round(numOr(patch.aVph, existing.aVph)),
    Math.round(numOr(patch.bVph, existing.bVph)),
    Math.round(numOr(patch.cVph, existing.cVph)),
    typeof patch.notes === 'string' ? patch.notes.trim().slice(0, 300) : existing.notes,
    new Date().toISOString(),
    scopeId,
    Number(id)
  );
  return getAbExperiment(scopeId, id);
}

export function deleteAbExperiment(channelId, id) {
  const scopeId = String(channelId || '__ab__');
  const res = db
    .prepare('DELETE FROM ab_experiments WHERE channel_id = ? AND id = ?')
    .run(scopeId, Number(id));
  return Number(res.changes || 0) > 0;
}
