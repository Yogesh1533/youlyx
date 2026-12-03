import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  READ_ONLY_SCOPES,
  fetchAuthenticatedChannel,
  fetchUploadsVideos,
  computeMedianViews,
  fetchLiveTodayPayload,
  fetchLiveAnalyticsPayload,
  fetchLiveVideoInspectPayload,
  fetchLiveCommentsPayload,
  fetchLiveVideosPayload,
  fetchLiveChaptersPayload,
  fetchLiveTranscriptsPayload,
  fetchLiveCompetitorChannel,
  fetchLiveTrendingPayload,
  fetchLiveSimilarChannels,
  fetchLiveKeywordAnalysis,
  fetchYouTubeSuggestions,
  fetchVideosBatchStats,
  updateYouTubeVideoMetadata,
  postYouTubeCommentReply
} from './youtube-live.mjs';
import { fetchRealYouTubeTranscript, analyzeRetentionDropoffs } from './transcripts.mjs';
import { findFfmpegBinary, buildVerticalClipArgs, runLocalClipExport } from './media.mjs';
import {
  parseYouTubeStudioCsv,
  analyzeGrowthQuadrants,
  computeLaunchRanking,
  computeBestPublishTimes,
  formatAnalyticsCsvExport
} from './analytics-insights.mjs';
import {
  fetchChannelRssFeed,
  fetchThumbnailFingerprint,
  discoverHiddenOutliers
} from './discovery.mjs';
import {
  expandKeywordsZeroQuota,
  fetchYouTubeTrendSeasonality,
  checkChannelSearchRank
} from './keywords-intel.mjs';
import {
  CACHE_TTL_MS,
  GLOBAL_DAILY_QUOTA_BUDGET,
  SEARCH_LIST_DAILY_CAP,
  VISION_DAILY_CAP,
  YOUTUBE_CATEGORIES,
  getConfig,
  setConfig,
  upsertChannel,
  getChannel,
  listChannels,
  getSelectedChannelId,
  setSelectedChannelId,
  markChannelNeedsReconnect,
  disconnectChannelInDb,
  updateChannelProfile,
  getChannelCache,
  setChannelCache,
  clearChannelCache,
  countCachedEntries,
  getDailyCounters,
  assertQuotaAvailable,
  recordChannelQuota,
  incrementLlmCounter,
  incrementVisionCounter,
  listNicheChannels,
  upsertNicheChannel,
  removeNicheChannel,
  getStoredOutliers,
  saveKeywordResult,
  listChannelKeywords,
  saveChannelIdeas,
  listChannelIdeas,
  scoreTitleForProfile,
  saveChannelTitles,
  listChannelTitles,
  saveThumbnailCritique,
  getThumbnailCritiques,
  shouldTakeChannelSnapshot,
  recordVideoSnapshots,
  computeChannelVelocityCard,
  saveChannelComments,
  saveCommentDraft,
  getCommentDraftsMap,
  saveMinedQuestions,
  getMinedQuestions,
  recordRichSnapshots,
  computeTrueVphMap,
  listPackagingChanges,
  upsertStudioMetrics,
  getStudioMetricsMap,
  getStudioMetric,
  recordMetadataChange,
  getMetadataChange,
  listMetadataChanges,
  addCoachMessage,
  listCoachMessages,
  clearCoachMessages,
  buildNichePack,
  importNichePackProfileAndKeywords,
  saveStudioCsvImport,
  listStudioCsvVideos,
  getStudioCsvTotals,
  recordThumbnailFingerprint,
  listThumbnailArchive,
  saveDiscoveredOutliers,
  listDiscoveredOutliers,
  recordKeywordRank,
  listKeywordRankHistory,
  createAbExperiment,
  listAbExperiments,
  updateAbExperiment,
  deleteAbExperiment
} from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Load .env from disk if present without logging any secret values
function loadDotEnv() {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}
loadDotEnv();

const HOST = String(process.env.YOULYX_HOST || '127.0.0.1').trim();
const PORT = Number(process.env.YOULYX_PORT ?? process.env.YOULYX_API_PORT ?? 4173);
const ALLOWED_ORIGIN = process.env.YOULYX_WEB_ORIGIN || `http://127.0.0.1:${PORT}`;
const DIST_DIR = path.resolve(rootDir, 'dist');
const TOKEN_FILE = process.env.YOULYX_TOKEN_FILE
  ? path.resolve(process.env.YOULYX_TOKEN_FILE)
  : path.join(__dirname, '.tokens.enc');
const THUMB_ARCHIVE_DIR = process.env.YOULYX_THUMB_ARCHIVE_DIR
  ? path.resolve(process.env.YOULYX_THUMB_ARCHIVE_DIR)
  : path.join(__dirname, '.thumb-archive');
fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https://i.ytimg.com https://yt3.ggpht.com data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'"
].join('; ');

function getEncryptionKey() {
  const raw = process.env.YOULYX_TOKEN_ENCRYPTION_KEY || '';
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw || 'youlyx-local-dev-key').digest();
}

function encryptObject(obj) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: encrypted.toString('hex')
  });
}

function decryptObject(payloadStr) {
  const { iv, tag, data } = JSON.parse(payloadStr);
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(data, 'hex')), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

// Multi-channel token vault in one encrypted 0600 file outside dist/
function readTokenVault() {
  if (!fs.existsSync(TOKEN_FILE)) return { channels: {} };
  try {
    const raw = decryptObject(fs.readFileSync(TOKEN_FILE, 'utf8'));
    if (raw && typeof raw === 'object' && raw.channels && typeof raw.channels === 'object') {
      return raw;
    }
    // Migrate legacy single-channel token structure seamlessly
    if (raw && raw.access_token && raw.channel?.channelId) {
      const chId = String(raw.channel.channelId);
      const migrated = {
        channels: {
          [chId]: {
            access_token: raw.access_token,
            refresh_token: raw.refresh_token || '',
            expires_at: Number(raw.expires_at || 0),
            scope: raw.scope || READ_ONLY_SCOPES.join(' '),
            channel: raw.channel,
            updatedAt: raw.updatedAt || new Date().toISOString()
          }
        }
      };
      writeTokenVault(migrated);
      return migrated;
    }
    return { channels: {} };
  } catch {
    return { channels: {} };
  }
}

function writeTokenVault(vault) {
  const safeVault =
    vault && typeof vault === 'object' && vault.channels ? vault : { channels: {} };
  fs.writeFileSync(TOKEN_FILE, encryptObject(safeVault), { mode: 0o600 });
  try {
    fs.chmodSync(TOKEN_FILE, 0o600);
  } catch {
    // Best effort chmod
  }
}

function syncVaultToDatabase() {
  const vault = readTokenVault();
  for (const [channelId, entry] of Object.entries(vault.channels || {})) {
    if (!channelId || !entry) continue;
    upsertChannel({
      ...(entry.channel || {}),
      channelId,
      connected: true,
      needsReconnect: Boolean(entry.needsReconnect)
    });
  }
}
syncVaultToDatabase();

function getChannelTokenEntry(channelId) {
  const targetId = channelId || getSelectedChannelId();
  if (!targetId) return null;
  const vault = readTokenVault();
  return vault.channels?.[targetId] || null;
}

function saveChannelTokenEntry(channelId, entry) {
  if (!channelId) return;
  const vault = readTokenVault();
  vault.channels = vault.channels || {};
  vault.channels[channelId] = {
    ...(vault.channels[channelId] || {}),
    ...entry,
    updatedAt: new Date().toISOString()
  };
  writeTokenVault(vault);
}

function removeChannelTokenEntry(channelId) {
  if (!channelId) return;
  const vault = readTokenVault();
  if (vault.channels && channelId in vault.channels) {
    delete vault.channels[channelId];
    writeTokenVault(vault);
  }
  disconnectChannelInDb(channelId);
}

async function getValidAccessTokenForChannel(channelId) {
  const targetId = channelId || getSelectedChannelId();
  if (!targetId) return null;
  const entry = getChannelTokenEntry(targetId);
  if (!entry || !entry.access_token) return null;

  const expiresAt = Number(entry.expires_at || 0);
  if (!expiresAt || expiresAt > Date.now() + 60_000) {
    return entry.access_token;
  }

  const clientId = process.env.YOULYX_GOOGLE_CLIENT_ID || '';
  const clientSecret = process.env.YOULYX_GOOGLE_CLIENT_SECRET || '';
  if (!entry.refresh_token || !clientId || !clientSecret) {
    if (expiresAt <= Date.now()) {
      markChannelNeedsReconnect(targetId, true);
      saveChannelTokenEntry(targetId, { ...entry, needsReconnect: true });
      throw new Error('OAuth session expired. Reconnect this channel in Settings.');
    }
    return entry.access_token;
  }

  const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: entry.refresh_token,
      grant_type: 'refresh_token'
    })
  });

  if (!refreshRes.ok) {
    // Never disconnect automatically; mark as Needs reconnect
    markChannelNeedsReconnect(targetId, true);
    saveChannelTokenEntry(targetId, { ...entry, needsReconnect: true });
    throw new Error('OAuth token expired. Reconnect this channel in Settings.');
  }

  const refreshed = await refreshRes.json();
  const nextEntry = {
    ...entry,
    access_token: refreshed.access_token || entry.access_token,
    expires_at: Date.now() + Number(refreshed.expires_in || 3600) * 1000,
    needsReconnect: false
  };
  saveChannelTokenEntry(targetId, nextEntry);
  markChannelNeedsReconnect(targetId, false);
  return nextEntry.access_token;
}

const pkceSessions = new Map();
const recentQuotaCalls = [];

function makeQuotaRecorder(channelId) {
  return function recordQuota(endpoint, cost, cached, status = 'OK') {
    recordChannelQuota(channelId, endpoint, cost, cached);
    recentQuotaCalls.unshift({
      channelId,
      endpoint,
      cost: cached ? 0 : cost,
      cached,
      status,
      at: new Date().toISOString()
    });
    if (recentQuotaCalls.length > 16) recentQuotaCalls.length = 16;
  };
}

function getQuotaSnapshot() {
  const counters = getDailyCounters();
  const channels = listChannels().map((ch) => ({
    channelId: ch.channelId,
    title: ch.title,
    handle: ch.handle,
    avatarUrl: ch.avatarUrl,
    formatProfile: ch.formatProfile,
    quotaUsedToday: ch.quotaUsedToday,
    percentOfGlobal: Math.round((ch.quotaUsedToday / GLOBAL_DAILY_QUOTA_BUDGET) * 100)
  }));
  const warning80 = counters.percentUsed >= 80;
  return {
    ...counters,
    warning80,
    warningMessage: warning80
      ? `YouTube quota is at ${counters.percentUsed}% (${counters.usedUnits}/${counters.dailyLimit}) today.`
      : '',
    entriesCached: countCachedEntries(),
    perChannel: channels,
    recentCalls: recentQuotaCalls.slice(0, 12)
  };
}

// Background Snapshot Tracker (own + niche videos -> true VPH + packaging history)
const SNAPSHOT_INTERVAL_MINUTES = Math.max(
  0,
  Number(process.env.YOULYX_SNAPSHOT_INTERVAL_MINUTES ?? 360) || 0
);

async function runBatchedRichSnapshotsForChannel(channelId) {
  const ch = getChannel(channelId);
  if (!ch || !ch.connected || ch.needsReconnect) {
    return { ok: false, snapshotsRecorded: 0, changesDetected: 0, reason: 'Channel not connected.' };
  }
  const token = await getValidAccessTokenForChannel(channelId);
  if (!token) {
    return { ok: false, snapshotsRecorded: 0, changesDetected: 0, reason: 'OAuth token unavailable.' };
  }

  const recorder = makeQuotaRecorder(channelId);
  let snapshotsRecorded = 0;
  let changesDetected = 0;

  let uploadsId = ch.uploadsPlaylistId;
  if (!uploadsId) {
    const fresh = await fetchAuthenticatedChannel(token, recorder);
    uploadsId = fresh.uploadsPlaylistId;
    upsertChannel({ ...ch, ...fresh });
  }

  if (uploadsId) {
    assertQuotaAvailable(2);
    const ownVids = await fetchUploadsVideos(token, uploadsId, recorder, 15);
    recordVideoSnapshots(channelId, ownVids);
    const ownRes = recordRichSnapshots(channelId, ownVids, 'own');
    snapshotsRecorded += ownRes.snapshotsRecorded;
    changesDetected += ownRes.changesDetected;
    // Byte-hash archive top 8 own thumbnails (0 API quota units) to catch true visual thumbnail swaps
    for (const v of ownVids.slice(0, 8)) {
      const fp = await fetchThumbnailFingerprint(v.id || v.videoId, THUMB_ARCHIVE_DIR);
      if (fp.ok) {
        const rec = recordThumbnailFingerprint(channelId, {
          videoId: fp.videoId,
          scope: 'own',
          sha256: fp.sha256,
          fileName: fp.fileName,
          views: v.viewsNum ?? v.views ?? 0
        });
        if (rec.changed) changesDetected += 1;
      }
    }
    const median = computeMedianViews(ownVids);
    if (median > 0) {
      upsertChannel({ ...ch, medianViews: median, videoCount: ownVids.length });
    }
  }

  // Also snapshot up to 50 tracked competitor videos in ONE 1-unit videos.list call
  const nicheOutliers = getStoredOutliers(channelId, ch.formatProfile);
  const nicheVideoIds = nicheOutliers.map((v) => v.videoId).filter(Boolean).slice(0, 50);
  if (nicheVideoIds.length > 0) {
    assertQuotaAvailable(1);
    const batchVids = await fetchVideosBatchStats(token, nicheVideoIds, recorder);
    const compRes = recordRichSnapshots(channelId, batchVids, 'competitor');
    snapshotsRecorded += compRes.snapshotsRecorded;
    changesDetected += compRes.changesDetected;
    for (const v of batchVids.slice(0, 8)) {
      const fp = await fetchThumbnailFingerprint(v.id || v.videoId, THUMB_ARCHIVE_DIR);
      if (fp.ok) {
        const rec = recordThumbnailFingerprint(channelId, {
          videoId: fp.videoId,
          scope: 'competitor',
          sha256: fp.sha256,
          fileName: fp.fileName,
          views: v.viewsNum ?? v.views ?? 0
        });
        if (rec.changed) changesDetected += 1;
      }
    }
  }

  return { ok: true, channelId, snapshotsRecorded, changesDetected };
}

// Startup snapshot check: store daily stats per video per channel in SQLite if older than 24 hours
async function runStartupSnapshotsIfNeeded() {
  const channels = listChannels().filter((c) => c.connected && !c.needsReconnect);
  for (const ch of channels) {
    if (!shouldTakeChannelSnapshot(ch.channelId)) continue;
    try {
      await runBatchedRichSnapshotsForChannel(ch.channelId);
    } catch {
      // Best-effort startup snapshot
    }
  }
}

const FIXED_LLM_SYSTEM_PROMPT =
  'You are Youlyx, a concise YouTube creator strategist. Use only the real channel data provided in the user message. Max 12 words per sentence. Never invent metrics. Follow the exact JSON output format requested.';

const llmRuntimeState = {
  verified: false,
  testedAt: null,
  lastError: ''
};

function isLocalLlmUrl(baseUrl = '') {
  try {
    const parsed = new URL(baseUrl);
    return (
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '::1' ||
      parsed.hostname === 'host.docker.internal'
    );
  } catch {
    return false;
  }
}

function getStoredLlmApiKey() {
  const enc = getConfig('llm_api_key_enc', '');
  if (!enc) return '';
  try {
    const obj = decryptObject(enc);
    return String(obj?.apiKey || '').trim();
  } catch {
    return '';
  }
}

function setStoredLlmApiKey(apiKey) {
  const clean = String(apiKey || '').trim();
  if (!clean) {
    setConfig('llm_api_key_enc', '');
    return;
  }
  setConfig('llm_api_key_enc', encryptObject({ apiKey: clean }));
}

function isWriteModeEnabled() {
  return getConfig('write_mode_enabled', '0') === '1';
}

function getImageGenConfig() {
  const provider = (
    getConfig('image_provider', '') ||
    String(process.env.YOULYX_IMAGE_PROVIDER || 'openai-compatible')
  ).trim();
  const baseUrl = (
    getConfig('image_base_url', '') ||
    String(process.env.YOULYX_IMAGE_BASE_URL || '') ||
    getLlmConfig().baseUrl
  )
    .trim()
    .replace(/\/+$/, '');
  const apiKey = String(process.env.YOULYX_IMAGE_API_KEY || '').trim() || getLlmConfig().apiKey;
  const model = (
    getConfig('image_model', '') ||
    String(process.env.YOULYX_IMAGE_MODEL || '')
  ).trim();
  const localEndpoint = isLocalLlmUrl(baseUrl);
  const configured =
    provider === 'gemini'
      ? Boolean(apiKey && model)
      : Boolean(baseUrl && model && (apiKey || localEndpoint));
  return {
    configured,
    provider,
    baseUrl,
    apiKey,
    model,
    localEndpoint
  };
}

function buildChannelIntelligenceSummary(channelId) {
  const ch = getChannel(channelId);
  if (!ch) return 'No connected YouTube channel yet.';
  const today = getChannelCache(channelId, 'yt:today');
  const studioMap = getStudioMetricsMap(channelId);
  const vphMap = computeTrueVphMap(channelId);
  const outliers = getStoredOutliers(channelId, ch.formatProfile).slice(0, 5);
  const mined = getMinedQuestions(channelId);
  const pkgChanges = listPackagingChanges(channelId, 5);

  const lines = [
    `Channel: ${ch.title} (${ch.handle}) | Subs: ${ch.subscribers} | Median views: ${ch.medianViews} | Format: ${ch.formatProfile} | Niche: ${ch.nicheContext || 'Not specified'}`
  ];
  if (studioMap.__channel__?.ctrPct) {
    lines.push(
      `Studio Sync Channel CTR: ${studioMap.__channel__.ctrPct}% (${studioMap.__channel__.impressions} impressions)`
    );
  }
  if (Array.isArray(today?.videos) && today.videos.length > 0) {
    lines.push('Recent Uploads:');
    for (const v of today.videos.slice(0, 6)) {
      const vid = v.videoId || v.id;
      const vph = vphMap[vid]?.vph ? ` | ${vphMap[vid].vph} VPH` : '';
      const ctr = studioMap[vid]?.ctrPct ? ` | ${studioMap[vid].ctrPct}% CTR` : '';
      lines.push(`- "${String(v.title || '').slice(0, 90)}" (${v.views || 0} views${vph}${ctr})`);
    }
  }
  if (outliers.length > 0) {
    lines.push('Top Niche Outliers:');
    for (const o of outliers) {
      lines.push(`- [${o.outlierScore}x] "${String(o.title || '').slice(0, 80)}" by ${o.channelHandle} (${o.views} views)`);
    }
  }
  if (Array.isArray(mined.questions) && mined.questions.length > 0) {
    lines.push('Top Viewer Questions:');
    for (const q of mined.questions.slice(0, 4)) {
      lines.push(`- ${String(q.question || q.topic || '').slice(0, 100)}`);
    }
  }
  if (pkgChanges.length > 0) {
    lines.push(`Recent Packaging Changes Detected: ${pkgChanges.length}`);
  }
  return lines.join('\n');
}

async function callLlmChatMessages({ messages, maxTokensOverride = null }) {
  const cfg = getLlmConfig();
  if (!cfg.configured) {
    const err = new Error(cfg.error);
    err.status = 503;
    err.needsProvider = true;
    throw err;
  }
  const counters = getDailyCounters();
  if (counters.llmCallsUsed >= cfg.dailyCap) {
    const err = new Error(`Daily LLM call cap reached (${counters.llmCallsUsed}/${cfg.dailyCap}).`);
    err.status = 429;
    err.capHit = true;
    throw err;
  }
  const maxTokens = maxTokensOverride
    ? Math.max(1, Math.min(cfg.maxTokens, Math.floor(maxTokensOverride)))
    : cfg.maxTokens;
  const callsToday = incrementLlmCounter();

  const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {})
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: maxTokens,
      messages
    })
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(`LLM API error (HTTP ${resp.status}): ${errText.slice(0, 140)}`);
    err.status = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
    throw err;
  }
  const data = await resp.json();
  const content = String(data?.choices?.[0]?.message?.content || '').trim();
  return { content, model: cfg.model, callsToday, dailyCap: cfg.dailyCap };
}

function getExtToken() {
  const stored = getConfig('ext_pairing_token', '').trim();
  if (stored) return stored;
  const fromEnv = String(process.env.YOULYX_EXT_TOKEN || '').trim();
  if (fromEnv) {
    setConfig('ext_pairing_token', fromEnv);
    return fromEnv;
  }
  const generated = crypto.randomBytes(24).toString('hex');
  setConfig('ext_pairing_token', generated);
  return generated;
}

function regenerateExtToken() {
  const next = crypto.randomBytes(24).toString('hex');
  setConfig('ext_pairing_token', next);
  return next;
}

function getLlmConfig() {
  const provider = (getConfig('llm_provider', '') || String(process.env.YOULYX_LLM_PROVIDER || '')).trim() || 'openai-compatible';
  const baseUrl = (getConfig('llm_base_url', '') || String(process.env.YOULYX_LLM_BASE_URL || ''))
    .trim()
    .replace(/\/+$/, '');
  const storedKey = getStoredLlmApiKey();
  const apiKey = storedKey || String(process.env.YOULYX_LLM_API_KEY || '').trim();
  const model = (getConfig('llm_model', '') || String(process.env.YOULYX_LLM_MODEL || '')).trim();
  const rawMaxTokens = (getConfig('llm_max_tokens', '') || String(process.env.YOULYX_LLM_MAX_TOKENS || '1500')).trim();
  const rawDailyCap = (getConfig('llm_daily_cap', '') || String(process.env.YOULYX_LLM_DAILY_CAP || '200')).trim();
  const maxTokens = Number(rawMaxTokens);
  const dailyCap = Number(rawDailyCap);
  const localEndpoint = isLocalLlmUrl(baseUrl);

  const missing = [];
  if (!baseUrl) missing.push('Base URL (YOULYX_LLM_BASE_URL)');
  if (!apiKey && !localEndpoint) missing.push('API Key (YOULYX_LLM_API_KEY)');
  if (!model) missing.push('Model (YOULYX_LLM_MODEL)');
  if (!rawMaxTokens || !Number.isFinite(maxTokens) || maxTokens <= 0) missing.push('Max Tokens');
  if (!rawDailyCap || !Number.isFinite(dailyCap) || dailyCap <= 0) missing.push('Daily Cap');

  if (missing.length > 0) {
    return {
      configured: false,
      provider,
      baseUrl,
      apiKey,
      apiKeyConfigured: Boolean(apiKey),
      localEndpoint,
      model,
      maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? Math.floor(maxTokens) : 1500,
      dailyCap: Number.isFinite(dailyCap) && dailyCap > 0 ? Math.floor(dailyCap) : 200,
      missing,
      error: `LLM provider not configured: missing ${missing.join(', ')}. Configure in Settings or .env.`
    };
  }

  return {
    configured: true,
    provider,
    baseUrl,
    apiKey,
    apiKeyConfigured: Boolean(apiKey),
    localEndpoint,
    model,
    maxTokens: Math.floor(maxTokens),
    dailyCap: Math.floor(dailyCap),
    missing: [],
    error: ''
  };
}

function getVisionConfig() {
  const visionModel = (getConfig('vision_model', '') || String(process.env.YOULYX_VISION_MODEL || '')).trim();
  const llmCfg = getLlmConfig();
  if (!visionModel) {
    return {
      configured: false,
      model: '',
      dailyCap: VISION_DAILY_CAP,
      error: 'Set a Vision Model in Settings (or YOULYX_VISION_MODEL in .env) to enable thumbnail critique.'
    };
  }
  if (!llmCfg.baseUrl || (!llmCfg.apiKey && !llmCfg.localEndpoint)) {
    return {
      configured: false,
      model: visionModel,
      dailyCap: VISION_DAILY_CAP,
      error: 'Configure your LLM Base URL and API Key in Settings for vision calls.'
    };
  }
  return {
    configured: true,
    model: visionModel,
    baseUrl: llmCfg.baseUrl,
    apiKey: llmCfg.apiKey,
    maxTokens: Math.min(400, llmCfg.maxTokens || 400),
    dailyCap: VISION_DAILY_CAP,
    error: ''
  };
}

async function callLlmProvider({ userPrompt, disableReasoning = false, maxTokensOverride = null }) {
  const cfg = getLlmConfig();
  if (!cfg.configured) {
    const err = new Error(cfg.error);
    err.status = 503;
    err.needsProvider = true;
    throw err;
  }

  const counters = getDailyCounters();
  if (counters.llmCallsUsed >= cfg.dailyCap) {
    const err = new Error(
      `Daily LLM call cap reached (${counters.llmCallsUsed}/${cfg.dailyCap}).`
    );
    err.status = 429;
    err.capHit = true;
    throw err;
  }

  const maxTokens = maxTokensOverride
    ? Math.max(1, Math.min(cfg.maxTokens, Math.floor(maxTokensOverride)))
    : cfg.maxTokens;

  const endpoint = `${cfg.baseUrl}/chat/completions`;
  const buildBody = (withNoThink) => {
    const body = {
      model: cfg.model,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: FIXED_LLM_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt }
      ]
    };
    if (withNoThink) {
      body.chat_template_kwargs = { enable_thinking: false };
    }
    return JSON.stringify(body);
  };

  const callsToday = incrementLlmCounter();

  const llmHeaders = {
    'Content-Type': 'application/json',
    ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {})
  };

  let resp = await fetch(endpoint, {
    method: 'POST',
    headers: llmHeaders,
    body: buildBody(disableReasoning)
  });

  if (!resp.ok && disableReasoning && (resp.status === 400 || resp.status === 422)) {
    resp = await fetch(endpoint, {
      method: 'POST',
      headers: llmHeaders,
      body: buildBody(false)
    });
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    let msg = `LLM API error (HTTP ${resp.status}).`;
    try {
      const parsed = JSON.parse(errText);
      const upstreamMsg = parsed?.error?.message || parsed?.message;
      if (upstreamMsg) msg = String(upstreamMsg).slice(0, 160);
    } catch {
      // Keep default message
    }
    const err = new Error(msg);
    err.status = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
    throw err;
  }

  const data = await resp.json();
  const content = String(data?.choices?.[0]?.message?.content || '').trim();
  return {
    content,
    model: cfg.model,
    callsToday,
    dailyCap: cfg.dailyCap,
    maxTokens
  };
}

async function callVisionCritique({ thumbnailUrl, videoTitle }) {
  const vCfg = getVisionConfig();
  if (!vCfg.configured) {
    const err = new Error(vCfg.error);
    err.status = 503;
    err.needsProvider = true;
    throw err;
  }

  const counters = getDailyCounters();
  if (counters.visionCallsUsed >= VISION_DAILY_CAP) {
    const err = new Error(`Daily Vision cap reached (${counters.visionCallsUsed}/${VISION_DAILY_CAP}).`);
    err.status = 429;
    err.capHit = true;
    throw err;
  }

  // Fetch thumbnail bytes and convert to base64 data URI so the vision model can inspect it directly
  let imageDataUrl = thumbnailUrl;
  try {
    const imgRes = await fetch(thumbnailUrl, { signal: AbortSignal.timeout(5000) });
    if (imgRes.ok) {
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const mime = imgRes.headers.get('content-type') || 'image/jpeg';
      imageDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
    }
  } catch {
    // Fallback to direct HTTPS URL if fetch fails
  }

  const callsToday = incrementVisionCounter();
  const promptText = `Critique this YouTube thumbnail for "${videoTitle}".
Return ONLY a JSON object with 3 keys: {"face":"...","contrast":"...","textSize":"..."}.
Each value MUST be max 12 words, direct and actionable.`;

  const resp = await fetch(`${vCfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(vCfg.apiKey ? { Authorization: `Bearer ${vCfg.apiKey}` } : {})
    },
    body: JSON.stringify({
      model: vCfg.model,
      max_tokens: vCfg.maxTokens,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: promptText },
            { type: 'image_url', image_url: { url: imageDataUrl } }
          ]
        }
      ]
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Vision model error (HTTP ${resp.status}): ${errText.slice(0, 120)}`);
  }

  const data = await resp.json();
  const raw = String(data?.choices?.[0]?.message?.content || '').trim();

  const clamp12Words = (str, fallback) => {
    const clean = String(str || fallback || '')
      .replace(/^[-*•\d.)\s"]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const words = clean.split(' ').filter(Boolean);
    return words.slice(0, 12).join(' ');
  };

  let bullets = [];
  try {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      const obj = JSON.parse(match[0]);
      bullets = [
        { aspect: 'Face', text: clamp12Words(obj.face || obj.Face, 'Add an expressive close-up face for stronger eye contact.') },
        { aspect: 'Contrast', text: clamp12Words(obj.contrast || obj.Contrast, 'Increase foreground-to-background separation with brighter subject lighting.') },
        { aspect: 'Text size', text: clamp12Words(obj.textSize || obj.text_size || obj['Text size'], 'Keep overlay text under four bold high-contrast words.') }
      ];
    }
  } catch {
    // Fall back to line parsing
  }

  if (bullets.length !== 3) {
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean);
    const aspects = ['Face', 'Contrast', 'Text size'];
    bullets = aspects.map((aspect, idx) => ({
      aspect,
      text: clamp12Words(
        lines[idx]?.replace(/^(face|contrast|text\s*size)\s*:\s*/i, ''),
        `${aspect} check completed on live thumbnail.`
      )
    }));
  }

  return {
    model: vCfg.model,
    callsToday,
    dailyCap: VISION_DAILY_CAP,
    remainingToday: Math.max(0, VISION_DAILY_CAP - callsToday),
    bullets
  };
}

function getProviderStatus() {
  const counters = getDailyCounters();
  const hasYtOAuth = Boolean(process.env.YOULYX_GOOGLE_CLIENT_ID && process.env.YOULYX_GOOGLE_CLIENT_SECRET);
  const llmCfg = getLlmConfig();
  const visionCfg = getVisionConfig();
  const selectedId = getSelectedChannelId();
  const selectedChannel = getChannel(selectedId);
  const tokenEntry = getChannelTokenEntry(selectedId);
  const grantedScopes = String(tokenEntry?.scope || '');

  return {
    youtube: {
      id: 'youtube',
      name: 'YouTube Data & Analytics API',
      scope: 'Read-only analytics, comments, videos',
      connected: Boolean(selectedChannel && selectedChannel.connected && !selectedChannel.needsReconnect),
      oauthConfigured: hasYtOAuth,
      writeScopeGranted: false,
      commentsScopeGranted: grantedScopes.includes('youtube.force-ssl'),
      channelId: selectedChannel?.channelId || '',
      channelTitle: selectedChannel?.title || '',
      channelHandle: selectedChannel?.handle || '',
      avatarUrl: selectedChannel?.avatarUrl || '',
      subscribers: selectedChannel?.subscribers ?? null,
      formatProfile: selectedChannel?.formatProfile || 'longform',
      mode: selectedChannel ? (selectedChannel.needsReconnect ? 'Needs reconnect' : 'Live') : 'Disconnected'
    },
    llm: {
      id: 'llm',
      name: 'LLMProvider (Titles, Ideas, Scripts, Coach)',
      provider: llmCfg.provider || 'Not set',
      model: llmCfg.model || 'Not set',
      configured: llmCfg.configured,
      verified: llmRuntimeState.verified,
      connected: Boolean(llmCfg.configured),
      callsToday: counters.llmCallsUsed,
      dailyCap: llmCfg.dailyCap,
      maxTokens: llmCfg.maxTokens,
      testedAt: llmRuntimeState.testedAt,
      lastError: llmRuntimeState.lastError,
      mode: !llmCfg.configured ? 'Not configured' : llmRuntimeState.verified ? 'Live' : 'Ready'
    },
    vision: {
      id: 'vision',
      name: 'VisionProvider (Thumbnail Critique)',
      model: visionCfg.model || 'Not set (YOULYX_VISION_MODEL)',
      configured: visionCfg.configured,
      connected: visionCfg.configured,
      callsToday: counters.visionCallsUsed,
      dailyCap: VISION_DAILY_CAP,
      remainingToday: counters.visionCallsRemaining,
      mode: visionCfg.configured ? 'Live' : 'Not configured'
    },
    image: {
      id: 'image',
      name: 'ImageProvider (Thumbnail Generation)',
      provider: process.env.YOULYX_IMAGE_PROVIDER || 'gemini',
      model: process.env.YOULYX_IMAGE_MODEL || 'Not configured',
      connected: Boolean(process.env.YOULYX_IMAGE_API_KEY),
      mode: process.env.YOULYX_IMAGE_API_KEY ? 'Live' : 'Not configured'
    },
    social: {
      id: 'social',
      name: 'TikTok & Instagram Provider',
      connected: Boolean(process.env.YOULYX_SOCIAL_PROVIDER_URL),
      mode: process.env.YOULYX_SOCIAL_PROVIDER_URL ? 'Live' : 'Not configured'
    }
  };
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 2_500_000) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

// 12. SECURITY — Rate limiter on /api routes (sliding 60s window per IP)
const rateLimitBuckets = new Map();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 180;

function checkApiRateLimit(req) {
  const ip = req.socket?.remoteAddress || '127.0.0.1';
  const now = Date.now();
  let bucket = rateLimitBuckets.get(ip);
  if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    bucket = { windowStart: now, count: 0 };
    rateLimitBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  return {
    allowed: bucket.count <= RATE_LIMIT_MAX_REQ,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQ - bucket.count)
  };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function serveStaticDist(req, res, url) {
  let relPath;
  try {
    relPath = decodeURIComponent(url.pathname || '/');
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    return res.end('Bad request');
  }

  // 12. SECURITY: /.env, /.secrets, any dotfile, /server.js, /package.json and /src return 404
  const segments = relPath.split('/').filter(Boolean);
  const hasDotSegment = segments.some((seg) => seg.startsWith('.'));
  const isBlockedFile =
    /^\/(?:server\.js|server\.mjs|package\.json|package-lock\.json|vite\.config\.[^/]+|project\.md|README\.md)$/i.test(
      relPath
    ) ||
    relPath === '/server' ||
    relPath.startsWith('/server/') ||
    relPath === '/src' ||
    relPath.startsWith('/src/') ||
    relPath === '/tests' ||
    relPath.startsWith('/tests/') ||
    relPath === '/scripts' ||
    relPath.startsWith('/scripts/') ||
    relPath === '/extension' ||
    relPath.startsWith('/extension/') ||
    relPath === '/chrome-extension' ||
    relPath.startsWith('/chrome-extension/');

  if (hasDotSegment || isBlockedFile) {
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.end('Not found');
  }

  if (!fs.existsSync(DIST_DIR)) {
    return sendJson(res, 404, {
      error: 'Production build not found in dist/. Run `npm run build` first.'
    });
  }

  if (relPath === '/') relPath = '/index.html';

  const safeTarget = path.resolve(DIST_DIR, `.${relPath}`);
  const isInsideDist = safeTarget === DIST_DIR || safeTarget.startsWith(`${DIST_DIR}${path.sep}`);
  let filePath = isInsideDist ? safeTarget : path.join(DIST_DIR, 'index.html');

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    if (path.extname(relPath)) {
      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end('Not found');
    }
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isImmutableAsset = relPath.startsWith('/assets/') && ext !== '.html';

  const headers = {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
  };
  if (ext === '.html') {
    headers['Content-Security-Policy'] = CSP_HEADER;
  }

  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    return res.end();
  }
  fs.createReadStream(filePath).pipe(res);
}

function verifyOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const allowed = new Set([
    ALLOWED_ORIGIN,
    `http://127.0.0.1:${PORT}`,
    `http://localhost:${PORT}`,
    'http://127.0.0.1:4173',
    'http://localhost:4173',
    'http://127.0.0.1:5173',
    'http://localhost:5173'
  ]);
  return allowed.has(origin);
}

function computeCompetitorVerdict(ownSubs = 0, compSubs = 0) {
  const own = Number(ownSubs) || 0;
  const comp = Number(compSubs) || 0;
  if (own >= comp && own > 0) {
    return { status: 'good', text: 'You Lead' };
  }
  if (comp <= Math.max(own * 2, 100)) {
    return { status: 'fix', text: 'Close Pace' };
  }
  return { status: 'problem', text: 'Ahead' };
}

function parseTimestampSec(ts = '00:00') {
  const parts = String(ts || '00:00')
    .trim()
    .split(':')
    .map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function formatSecTs(totalSec = 0) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  // 13. CHROME EXTENSION CORS & ENDPOINTS (/api/ext, /api/ext/studio-sync, /api/ext/track-competitor)
  if (url.pathname === '/api/ext' || url.pathname.startsWith('/api/ext/')) {
    const reqOrigin = String(req.headers.origin || '');
    const configuredExtOrigin = String(process.env.YOULYX_EXT_ORIGIN || '').trim();
    const isExtOrigin = configuredExtOrigin
      ? reqOrigin === configuredExtOrigin
      : /^chrome-extension:\/\/[a-p]{32}$/.test(reqOrigin);

    const extCorsHeaders = {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...(isExtOrigin
        ? {
            'Access-Control-Allow-Origin': reqOrigin,
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'X-Youlyx-Token, Content-Type',
            Vary: 'Origin'
          }
        : {})
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(isExtOrigin ? 204 : 403, extCorsHeaders);
      return res.end();
    }

    if (reqOrigin && !isExtOrigin) {
      res.writeHead(403, extCorsHeaders);
      return res.end(JSON.stringify({ error: 'Extension origin not allowed' }));
    }

    const expectedToken = getExtToken();
    const providedToken = String(req.headers['x-youlyx-token'] || '').trim();
    const validToken =
      expectedToken.length > 0 &&
      providedToken.length === expectedToken.length &&
      crypto.timingSafeEqual(Buffer.from(providedToken), Buffer.from(expectedToken));

    if (!validToken) {
      res.writeHead(401, extCorsHeaders);
      return res.end(JSON.stringify({ error: 'Invalid or missing extension token' }));
    }

    // 13a. Local YouTube Studio Impressions & CTR Sync (strictly local 127.0.0.1 SQLite)
    if (req.method === 'POST' && url.pathname === '/api/ext/studio-sync') {
      const activeChannelId = getSelectedChannelId();
      if (!activeChannelId) {
        res.writeHead(400, extCorsHeaders);
        return res.end(JSON.stringify({ ok: false, error: 'Connect a YouTube channel in Youlyx Settings first.' }));
      }
      const body = await readJsonBody(req).catch(() => ({}));
      const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
      const synced = upsertStudioMetrics(activeChannelId, items);
      if (synced > 0) {
        clearChannelCache(activeChannelId);
      }
      res.writeHead(200, extCorsHeaders);
      return res.end(JSON.stringify({ ok: true, channelId: activeChannelId, synced }));
    }

    // 13b. 1-Click Track Competitor from YouTube Watch Page
    if (req.method === 'POST' && url.pathname === '/api/ext/track-competitor') {
      const activeChannelId = getSelectedChannelId();
      const token = activeChannelId ? await getValidAccessTokenForChannel(activeChannelId).catch(() => null) : null;
      if (!activeChannelId || !token) {
        res.writeHead(400, extCorsHeaders);
        return res.end(JSON.stringify({ ok: false, error: 'Connect a YouTube channel in Youlyx Settings first.' }));
      }
      const body = await readJsonBody(req).catch(() => ({}));
      const handleOrUrl = String(body.handleOrUrl || '').trim();
      if (!handleOrUrl) {
        res.writeHead(400, extCorsHeaders);
        return res.end(JSON.stringify({ ok: false, error: 'Missing channel handle or URL.' }));
      }
      try {
        assertQuotaAvailable(3);
        const recorder = makeQuotaRecorder(activeChannelId);
        const fetched = await fetchLiveCompetitorChannel(token, handleOrUrl, recorder);
        upsertNicheChannel(activeChannelId, fetched.competitor, fetched.videos);
        recordRichSnapshots(activeChannelId, fetched.videos, 'competitor');
        res.writeHead(200, extCorsHeaders);
        return res.end(JSON.stringify({ ok: true, competitor: fetched.competitor }));
      } catch (err) {
        res.writeHead(Number(err?.status || 400), extCorsHeaders);
        return res.end(JSON.stringify({ ok: false, error: String(err?.message || 'Could not track channel.') }));
      }
    }

    // 13c. Batched In-Feed Outlier & VPH Scores for YouTube Homepage / Search / Channel Grids (0 API units!)
    if (req.method === 'POST' && url.pathname === '/api/ext/feed-scores') {
      const activeChannelId = getSelectedChannelId();
      const activeChannel = getChannel(activeChannelId);
      const body = await readJsonBody(req).catch(() => ({}));
      const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];

      const trackedOutliers = activeChannelId
        ? getStoredOutliers(activeChannelId, activeChannel?.formatProfile || 'longform')
        : [];
      const discovered = listDiscoveredOutliers(activeChannelId || '__discover__', 50);
      const nicheChannels = activeChannelId ? listNicheChannels(activeChannelId) : [];
      const vphMap = activeChannelId ? computeTrueVphMap(activeChannelId) : {};

      const outlierByVid = new Map();
      for (const o of [...trackedOutliers, ...discovered]) {
        if (o.videoId && !outlierByVid.has(o.videoId)) outlierByVid.set(o.videoId, o);
      }
      const medianByHandle = new Map();
      for (const nc of nicheChannels) {
        if (nc.handle && nc.medianViews > 0) medianByHandle.set(nc.handle.toLowerCase(), nc.medianViews);
        if (nc.title && nc.medianViews > 0) medianByHandle.set(nc.title.toLowerCase(), nc.medianViews);
      }

      const scores = {};
      for (const item of items) {
        const vid = String(item?.videoId || '').trim();
        if (!vid) continue;
        const views = Number(item?.views || 0);
        const chKey = String(item?.channelHandle || '').trim().toLowerCase();
        const trueVph = vphMap[vid]?.vph ?? null;

        const exact = outlierByVid.get(vid);
        if (exact && Number(exact.outlierScore) > 0) {
          const s = Number(exact.outlierScore);
          scores[vid] = {
            outlierScore: s,
            label: `${s.toFixed(1)}×`,
            status: s >= 2.0 ? 'good' : s >= 1.2 ? 'fix' : 'problem',
            trueVph,
            source: 'tracked'
          };
          continue;
        }

        const compMedian = chKey ? medianByHandle.get(chKey) : 0;
        const baseline = compMedian || activeChannel?.medianViews || 0;
        if (views > 0 && baseline > 0) {
          const s = Number((views / baseline).toFixed(1));
          scores[vid] = {
            outlierScore: s,
            label: `${s.toFixed(1)}×`,
            status: s >= 2.0 ? 'good' : s >= 1.0 ? 'fix' : 'problem',
            trueVph,
            source: compMedian ? 'competitor-median' : 'channel-median'
          };
        }
      }

      res.writeHead(200, extCorsHeaders);
      return res.end(JSON.stringify({ ok: true, scores }));
    }

    const activeChannelId = getSelectedChannelId();
    const activeChannel = getChannel(activeChannelId);
    const videoId = String(url.searchParams.get('videoId') || '').trim();
    const query = String(url.searchParams.get('q') || '').trim();
    const rawViews = Number(url.searchParams.get('views') || 0);
    const vphMap = activeChannelId ? computeTrueVphMap(activeChannelId) : {};
    const trueVph = videoId && vphMap[videoId] ? vphMap[videoId].vph : null;

    let outlierScore = null;
    let outlierLabel = 'No baseline';
    if (videoId && activeChannelId) {
      const outliers = getStoredOutliers(activeChannelId, activeChannel?.formatProfile || 'longform');
      const matched = outliers.find((o) => o.videoId === videoId);
      if (matched) {
        outlierScore = matched.outlierScore;
        outlierLabel = `${matched.outlierScore.toFixed(1)}× outlier`;
      } else if (rawViews > 0 && (activeChannel?.medianViews || 0) > 0) {
        outlierScore = Number((rawViews / activeChannel.medianViews).toFixed(1));
        outlierLabel = `${outlierScore.toFixed(1)}× vs median (estimate)`;
      }
    } else if (rawViews > 0 && (activeChannel?.medianViews || 0) > 0) {
      outlierScore = Number((rawViews / activeChannel.medianViews).toFixed(1));
      outlierLabel = `${outlierScore.toFixed(1)}× vs median (estimate)`;
    }

    let keywordOpportunity = null;
    if (query) {
      const storedKw = listChannelKeywords(activeChannelId).find(
        (k) => k.keyword.toLowerCase() === query.toLowerCase()
      );
      if (storedKw) {
        keywordOpportunity = {
          keyword: storedKw.keyword,
          score: storedKw.opportunityScore,
          verdictStatus: storedKw.verdictStatus,
          verdictText: `${storedKw.verdictText} · ${storedKw.opportunityScore}/100 (estimate)`
        };
      } else {
        const sug = await fetchYouTubeSuggestions(query);
        const count = sug.suggestions.length;
        const estScore = sug.available ? Math.max(25, Math.min(92, Math.round((count / 10) * 85))) : 50;
        const status = estScore >= 65 ? 'good' : estScore >= 40 ? 'fix' : 'problem';
        const text = estScore >= 65 ? 'Good' : estScore >= 40 ? 'Okay' : 'Hard';
        keywordOpportunity = {
          keyword: query,
          score: estScore,
          verdictStatus: status,
          verdictText: `${text} · ${estScore}/100 (estimate)`
        };
      }
    }

    res.writeHead(200, extCorsHeaders);
    return res.end(
      JSON.stringify({
        ok: true,
        videoId,
        channelId: activeChannelId,
        channelTitle: activeChannel?.title || '',
        channelHandle: activeChannel?.handle || '',
        medianViews: activeChannel?.medianViews || 0,
        formatProfile: activeChannel?.formatProfile || 'longform',
        outlierScore,
        outlierLabel,
        trueVph,
        keywordOpportunity
      })
    );
  }

  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname.startsWith('/api/')) {
    const rl = checkApiRateLimit(req);
    if (!rl.allowed) {
      return sendJson(
        res,
        429,
        { error: 'Rate limit exceeded. Try again in 60 seconds.' },
        { 'Retry-After': '60' }
      );
    }
  }

  if (req.method === 'POST' && !verifyOrigin(req)) {
    return sendJson(res, 403, { error: 'Origin not allowed' });
  }

  // 1. Health, Multi-Channel Roster & Provider Status
  if (req.method === 'GET' && url.pathname === '/api/providers/status') {
    const selectedChannelId = getSelectedChannelId();
    const channels = listChannels();
    const selectedChannel = getChannel(selectedChannelId);
    return sendJson(res, 200, {
      selectedChannelId,
      selectedChannel,
      channels,
      providers: getProviderStatus(),
      quota: getQuotaSnapshot()
    });
  }

  // 2. Quota Status Endpoint
  if (req.method === 'GET' && url.pathname === '/api/quota') {
    return sendJson(res, 200, getQuotaSnapshot());
  }

  // 2a. Runtime Settings & Extension Pairing Config (never returns raw API keys)
  if (req.method === 'GET' && url.pathname === '/api/settings/config') {
    const llmCfg = getLlmConfig();
    const visionCfg = getVisionConfig();
    const extToken = getExtToken();
    return sendJson(res, 200, {
      ok: true,
      llm: {
        provider: llmCfg.provider,
        baseUrl: llmCfg.baseUrl,
        model: llmCfg.model,
        visionModel: visionCfg.model,
        maxTokens: llmCfg.maxTokens,
        dailyCap: llmCfg.dailyCap,
        apiKeyConfigured: llmCfg.apiKeyConfigured,
        localEndpoint: llmCfg.localEndpoint,
        configured: llmCfg.configured
      },
      extension: {
        token: extToken,
        serverUrl: ALLOWED_ORIGIN
      },
      mcp: {
        command: 'node',
        args: [path.join(rootDir, 'server', 'mcp.mjs')],
        configJson: JSON.stringify(
          {
            mcpServers: {
              youlyx: {
                command: 'node',
                args: [path.join(rootDir, 'server', 'mcp.mjs')]
              }
            }
          },
          null,
          2
        )
      },
      snapshots: {
        intervalMinutes: SNAPSHOT_INTERVAL_MINUTES
      },
      writeMode: {
        enabled: isWriteModeEnabled()
      },
      imageGen: {
        configured: getImageGenConfig().configured,
        provider: getImageGenConfig().provider,
        model: getImageGenConfig().model
      },
      media: findFfmpegBinary(),
      categories: YOUTUBE_CATEGORIES
    });
  }

  // 2f. Opt-In Write Mode Toggle (defaults to safe Read-Only)
  if (req.method === 'POST' && url.pathname === '/api/settings/write-mode') {
    const body = await readJsonBody(req).catch(() => ({}));
    const enabled = Boolean(body.enabled);
    setConfig('write_mode_enabled', enabled ? '1' : '0');
    return sendJson(res, 200, { ok: true, enabled });
  }

  // 2g. Persistent Change History (metadata write snapshots + detected packaging diffs)
  if (req.method === 'GET' && url.pathname === '/api/change-history') {
    const channelId = String(url.searchParams.get('channelId') || getSelectedChannelId()).trim();
    const limit = Number(url.searchParams.get('limit') || 50);
    return sendJson(res, 200, {
      ok: true,
      channelId,
      writeModeEnabled: isWriteModeEnabled(),
      metadataChanges: channelId ? listMetadataChanges(channelId, limit) : [],
      packagingChanges: channelId ? listPackagingChanges(channelId, limit) : []
    });
  }

  // 2h. Opt-In Live YouTube Video Metadata Update (snapshots before-state for 1-click rollback)
  if (req.method === 'POST' && url.pathname === '/api/youtube/video/update') {
    if (!isWriteModeEnabled()) {
      return sendJson(res, 403, {
        ok: false,
        writeModeRequired: true,
        error: 'Read-Only mode is active. Enable Write Mode in Settings to push live edits to YouTube.'
      });
    }
    const { channelId, token } = await resolveActiveChannelContext(url);
    if (!channelId || !token) {
      return sendJson(res, 401, { ok: false, error: 'Connect a YouTube channel in Settings first.' });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const videoId = String(body.videoId || '').trim();
    if (!videoId) {
      return sendJson(res, 400, { ok: false, error: 'Missing videoId.' });
    }
    try {
      assertQuotaAvailable(51);
      const recorder = makeQuotaRecorder(channelId);
      const updated = await updateYouTubeVideoMetadata(
        token,
        {
          videoId,
          title: body.title,
          description: body.description,
          tags: Array.isArray(body.tags) ? body.tags : undefined
        },
        recorder
      );
      const changeEntry = recordMetadataChange(channelId, {
        videoId,
        videoTitle: updated.after.title,
        field: String(body.field || 'Metadata'),
        before: updated.before,
        after: updated.after,
        pushedLive: true
      });
      clearChannelCache(channelId);
      return sendJson(res, 200, { ok: true, ...updated, changeEntry });
    } catch (err) {
      return sendJson(res, Number(err?.status || 500), {
        ok: false,
        error: String(err?.message || 'Failed to update video metadata.')
      });
    }
  }

  // 2i. 1-Click Rollback of Metadata Change
  if (req.method === 'POST' && url.pathname === '/api/youtube/video/rollback') {
    if (!isWriteModeEnabled()) {
      return sendJson(res, 403, {
        ok: false,
        writeModeRequired: true,
        error: 'Enable Write Mode in Settings to push a rollback to YouTube.'
      });
    }
    const { channelId, token } = await resolveActiveChannelContext(url);
    if (!channelId || !token) {
      return sendJson(res, 401, { ok: false, error: 'Connect a YouTube channel in Settings first.' });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const change = getMetadataChange(channelId, Number(body.changeId || 0));
    if (!change) {
      return sendJson(res, 404, { ok: false, error: 'Change history entry not found.' });
    }
    try {
      assertQuotaAvailable(51);
      const recorder = makeQuotaRecorder(channelId);
      const restored = await updateYouTubeVideoMetadata(
        token,
        {
          videoId: change.videoId,
          title: change.before.title,
          description: change.before.description,
          tags: change.before.tags
        },
        recorder
      );
      const rollbackEntry = recordMetadataChange(channelId, {
        videoId: change.videoId,
        videoTitle: restored.after.title,
        field: 'Rollback',
        before: restored.before,
        after: restored.after,
        pushedLive: true
      });
      clearChannelCache(channelId);
      return sendJson(res, 200, { ok: true, restored, rollbackEntry });
    } catch (err) {
      return sendJson(res, Number(err?.status || 500), {
        ok: false,
        error: String(err?.message || 'Rollback failed.')
      });
    }
  }

  // 2j. Opt-In Live Comment Reply Posting
  if (req.method === 'POST' && url.pathname === '/api/youtube/comments/reply') {
    if (!isWriteModeEnabled()) {
      return sendJson(res, 403, {
        ok: false,
        writeModeRequired: true,
        error: 'Read-Only mode is active. Enable Write Mode in Settings to post live comment replies.'
      });
    }
    const { channelId, token } = await resolveActiveChannelContext(url);
    if (!channelId || !token) {
      return sendJson(res, 401, { ok: false, error: 'Connect a YouTube channel first.' });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    try {
      assertQuotaAvailable(50);
      const recorder = makeQuotaRecorder(channelId);
      const posted = await postYouTubeCommentReply(
        token,
        { parentId: body.parentId, textOriginal: body.text },
        recorder
      );
      clearChannelCache(channelId);
      return sendJson(res, 200, { ok: true, posted });
    } catch (err) {
      return sendJson(res, Number(err?.status || 500), {
        ok: false,
        error: String(err?.message || 'Failed to post comment reply.')
      });
    }
  }

  // 2k. Multi-Turn Channel-Grounded AI Coach (persistent SQLite thread)
  if (req.method === 'GET' && url.pathname === '/api/coach/history') {
    const channelId = String(url.searchParams.get('channelId') || getSelectedChannelId()).trim();
    return sendJson(res, 200, {
      ok: true,
      channelId,
      messages: channelId ? listCoachMessages(channelId, 40) : []
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/coach/clear') {
    const body = await readJsonBody(req).catch(() => ({}));
    const channelId = String(body.channelId || getSelectedChannelId()).trim();
    if (channelId) clearCoachMessages(channelId);
    return sendJson(res, 200, { ok: true, messages: [] });
  }

  if (req.method === 'POST' && url.pathname === '/api/coach/chat') {
    const body = await readJsonBody(req).catch(() => ({}));
    const channelId = String(body.channelId || getSelectedChannelId()).trim() || '__global__';
    const userText = String(body.message || '').trim().slice(0, 2000);
    if (!userText) {
      return sendJson(res, 400, { ok: false, error: 'Enter a question for AI Coach.' });
    }

    const intelBlock = buildChannelIntelligenceSummary(channelId === '__global__' ? '' : channelId);
    const prior = listCoachMessages(channelId, 10).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content
    }));

    const systemContent = [
      'You are Youlyx AI Coach, an evidence-first YouTube strategist.',
      'Ground advice strictly in the real channel data below. Never invent metrics.',
      'Give concrete packaging, hook, retention, and topic advice tailored to this creator—avoid generic clickbait.',
      '',
      '--- LIVE CHANNEL CONTEXT ---',
      intelBlock
    ].join('\n');

    try {
      const llmRes = await callLlmChatMessages({
        messages: [
          { role: 'system', content: systemContent },
          ...prior,
          { role: 'user', content: userText }
        ]
      });
      const userMsg = addCoachMessage(channelId, { role: 'user', content: userText });
      const assistantMsg = addCoachMessage(channelId, {
        role: 'assistant',
        content: llmRes.content,
        model: llmRes.model
      });
      return sendJson(res, 200, {
        ok: true,
        model: llmRes.model,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        messages: listCoachMessages(channelId, 40)
      });
    } catch (err) {
      return sendJson(res, Number(err?.status || 502), {
        ok: false,
        needsProvider: Boolean(err?.needsProvider),
        capHit: Boolean(err?.capHit),
        error: String(err?.message || 'AI Coach request failed.')
      });
    }
  }

  // 2l. BYO Image Generation Proxy (Gemini Imagen or OpenAI-compatible /images/generations)
  if (req.method === 'POST' && url.pathname === '/api/image/generate') {
    const imgCfg = getImageGenConfig();
    if (!imgCfg.configured) {
      return sendJson(res, 503, {
        ok: false,
        needsProvider: true,
        error: 'Configure YOULYX_IMAGE_PROVIDER, YOULYX_IMAGE_MODEL, and API key (or local base URL) in .env.'
      });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const prompt = String(body.prompt || '').trim().slice(0, 1000);
    if (!prompt) {
      return sendJson(res, 400, { ok: false, error: 'Enter a thumbnail concept prompt.' });
    }
    try {
      if (imgCfg.provider === 'gemini') {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imgCfg.model)}:predict?key=${encodeURIComponent(imgCfg.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              instances: [{ prompt }],
              parameters: { sampleCount: 1, aspectRatio: '16:9' }
            })
          }
        );
        if (!resp.ok) throw new Error(`Gemini Imagen error (HTTP ${resp.status}).`);
        const json = await resp.json();
        const b64 = json?.predictions?.[0]?.bytesBase64Encoded;
        if (!b64) throw new Error('Image provider returned no image bytes.');
        return sendJson(res, 200, {
          ok: true,
          provider: 'gemini',
          model: imgCfg.model,
          imageDataUrl: `data:image/png;base64,${b64}`
        });
      }

      const resp = await fetch(`${imgCfg.baseUrl}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(imgCfg.apiKey ? { Authorization: `Bearer ${imgCfg.apiKey}` } : {})
        },
        body: JSON.stringify({
          model: imgCfg.model,
          prompt,
          size: '1792x1024',
          response_format: 'b64_json'
        })
      });
      if (!resp.ok) throw new Error(`Image API error (HTTP ${resp.status}).`);
      const json = await resp.json();
      const first = json?.data?.[0] || {};
      const imageDataUrl = first.b64_json
        ? `data:image/png;base64,${first.b64_json}`
        : first.url || '';
      if (!imageDataUrl) throw new Error('Image API returned empty output.');
      return sendJson(res, 200, {
        ok: true,
        provider: imgCfg.provider,
        model: imgCfg.model,
        imageDataUrl
      });
    } catch (err) {
      return sendJson(res, 502, {
        ok: false,
        error: String(err?.message || 'Thumbnail image generation failed.')
      });
    }
  }

  // 2m. Community Niche Pack Export & Import
  if (req.method === 'GET' && url.pathname === '/api/niche-pack/export') {
    const channelId = String(url.searchParams.get('channelId') || getSelectedChannelId()).trim();
    const pack = channelId ? buildNichePack(channelId) : null;
    if (!pack) {
      return sendJson(res, 404, { ok: false, error: 'Connect a channel before exporting a Niche Pack.' });
    }
    return sendJson(res, 200, { ok: true, pack });
  }

  if (req.method === 'POST' && url.pathname === '/api/niche-pack/import') {
    const channelId = getSelectedChannelId();
    if (!channelId) {
      return sendJson(res, 400, { ok: false, error: 'Connect a channel first to import a Niche Pack.' });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const pack = body.pack && typeof body.pack === 'object' ? body.pack : body;
    const imported = importNichePackProfileAndKeywords(channelId, pack);
    if (!imported.ok) {
      return sendJson(res, 400, imported);
    }

    // Best-effort live competitor resolution (up to 5 channels to protect daily quota)
    let competitorsAdded = 0;
    const token = await getValidAccessTokenForChannel(channelId).catch(() => null);
    if (token && imported.competitorHandles.length > 0) {
      const recorder = makeQuotaRecorder(channelId);
      for (const handle of imported.competitorHandles.slice(0, 5)) {
        try {
          assertQuotaAvailable(3);
          const fetched = await fetchLiveCompetitorChannel(token, handle, recorder);
          upsertNicheChannel(channelId, fetched.competitor, fetched.videos);
          competitorsAdded += 1;
        } catch {
          // Skip invalid handles or quota limits cleanly
        }
      }
    }

    return sendJson(res, 200, {
      ok: true,
      channel: imported.channel,
      keywordsImported: imported.keywordsImported,
      competitorsAdded,
      competitorHandlesQueued: imported.competitorHandles.length
    });
  }

  // 2n. Local FFmpeg Shorts Clipper Capabilities & Safe Export
  if (req.method === 'GET' && url.pathname === '/api/media/capabilities') {
    return sendJson(res, 200, {
      ok: true,
      ffmpeg: findFfmpegBinary(),
      exportsDir: path.join(rootDir, 'exports')
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/media/clip') {
    const body = await readJsonBody(req).catch(() => ({}));
    const startSec = Number(body.startSec || 0);
    const durationSec = Number(body.durationSec || 30);
    const cropMode = body.cropMode === 'blur-bg' ? 'blur-bg' : 'center';
    const outputName = String(body.outputName || 'youlyx-short');
    const exportsDir = path.join(rootDir, 'exports');

    if (body.dryRun) {
      const args = buildVerticalClipArgs({
        inputPath: String(body.inputPath || 'input.mp4'),
        outputPath: path.join(exportsDir, `${outputName.replace(/[^a-zA-Z0-9_-]+/g, '-')}.mp4`),
        startSec,
        durationSec,
        cropMode
      });
      return sendJson(res, 200, {
        ok: true,
        dryRun: true,
        args,
        commandPreview: `ffmpeg ${args.join(' ')}`
      });
    }

    const result = await runLocalClipExport({
      inputPath: body.inputPath,
      startSec,
      durationSec,
      outputName,
      cropMode,
      exportsDir
    });
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  // 2d. Packaging History & True VPH Velocity
  if (req.method === 'GET' && url.pathname === '/api/packaging-history') {
    const channelId = String(url.searchParams.get('channelId') || getSelectedChannelId()).trim();
    const limit = Number(url.searchParams.get('limit') || 50);
    return sendJson(res, 200, {
      ok: true,
      channelId,
      changes: channelId ? listPackagingChanges(channelId, limit) : [],
      trueVphByVideo: channelId ? computeTrueVphMap(channelId) : {},
      studioMetrics: channelId ? getStudioMetricsMap(channelId) : {},
      snapshotIntervalMinutes: SNAPSHOT_INTERVAL_MINUTES
    });
  }

  // 2e. Manual Batched Snapshot Trigger (own + tracked competitor videos -> VPH & Packaging diffs)
  if (req.method === 'POST' && url.pathname === '/api/snapshots/run') {
    const body = await readJsonBody(req).catch(() => ({}));
    const channelId = String(body.channelId || getSelectedChannelId()).trim();
    if (!channelId) {
      return sendJson(res, 400, { ok: false, error: 'Connect a YouTube channel first.' });
    }
    try {
      const result = await runBatchedRichSnapshotsForChannel(channelId);
      return sendJson(res, result.ok ? 200 : 400, {
        ...result,
        changes: listPackagingChanges(channelId, 20),
        trueVphByVideo: computeTrueVphMap(channelId)
      });
    } catch (err) {
      return sendJson(res, Number(err?.status || 500), {
        ok: false,
        error: String(err?.message || 'Snapshot run failed.')
      });
    }
  }

  // 2b. Save Runtime LLM & Vision Settings (encrypted API key in SQLite)
  if (req.method === 'POST' && url.pathname === '/api/settings/llm') {
    const body = await readJsonBody(req).catch(() => ({}));
    const provider = String(body.provider || 'openai-compatible').trim().slice(0, 64);
    const baseUrl = String(body.baseUrl || '').trim().replace(/\/+$/, '').slice(0, 300);
    const model = String(body.model || '').trim().slice(0, 120);
    const visionModel = String(body.visionModel || '').trim().slice(0, 120);
    const maxTokens = Math.min(8192, Math.max(64, Math.floor(Number(body.maxTokens) || 1500)));
    const dailyCap = Math.min(5000, Math.max(1, Math.floor(Number(body.dailyCap) || 200)));

    if (baseUrl) {
      try {
        const parsed = new URL(baseUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          return sendJson(res, 400, { ok: false, error: 'Base URL must use http:// or https://.' });
        }
      } catch {
        return sendJson(res, 400, { ok: false, error: 'Enter a valid LLM Base URL.' });
      }
    }

    setConfig('llm_provider', provider);
    setConfig('llm_base_url', baseUrl);
    setConfig('llm_model', model);
    setConfig('vision_model', visionModel);
    setConfig('llm_max_tokens', String(maxTokens));
    setConfig('llm_daily_cap', String(dailyCap));

    if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
      setStoredLlmApiKey(body.apiKey.trim());
    } else if (body.clearApiKey === true) {
      setStoredLlmApiKey('');
    }

    llmRuntimeState.verified = false;
    llmRuntimeState.lastError = '';

    const updated = getLlmConfig();
    const updatedVision = getVisionConfig();
    return sendJson(res, 200, {
      ok: true,
      llm: {
        provider: updated.provider,
        baseUrl: updated.baseUrl,
        model: updated.model,
        visionModel: updatedVision.model,
        maxTokens: updated.maxTokens,
        dailyCap: updated.dailyCap,
        apiKeyConfigured: updated.apiKeyConfigured,
        localEndpoint: updated.localEndpoint,
        configured: updated.configured
      },
      providers: getProviderStatus()
    });
  }

  // 2c. Rotate Chrome Extension Pairing Token
  if (req.method === 'POST' && url.pathname === '/api/settings/ext-token/regenerate') {
    const token = regenerateExtToken();
    return sendJson(res, 200, {
      ok: true,
      token,
      serverUrl: ALLOWED_ORIGIN
    });
  }

  // 2o. Zero-Friction YouTube Studio CSV Import (Works with or without Google OAuth!)
  if (req.method === 'POST' && url.pathname === '/api/analytics/import-csv') {
    const body = await readJsonBody(req, 3_000_000).catch(() => ({}));
    const csvText = String(body.csvText || '').trim();
    if (!csvText) {
      return sendJson(res, 400, { ok: false, error: 'Upload or paste a YouTube Studio CSV export.' });
    }
    const parsed = parseYouTubeStudioCsv(csvText);
    if (!parsed.ok) {
      return sendJson(res, 400, { ok: false, error: parsed.error });
    }
    const targetChannelId = getSelectedChannelId() || '__csv__';
    const importedCount = saveStudioCsvImport(targetChannelId, parsed.videos, parsed.totals);
    if (targetChannelId !== '__csv__') {
      clearChannelCache(targetChannelId);
    }
    const storedVideos = listStudioCsvVideos(targetChannelId);
    const growthQuadrants = analyzeGrowthQuadrants(storedVideos);
    const launchRanking = computeLaunchRanking(storedVideos);
    const bestPublishTimes = computeBestPublishTimes(storedVideos);

    return sendJson(res, 200, {
      ok: true,
      channelId: targetChannelId,
      importedCount,
      totals: parsed.totals,
      growthQuadrants,
      launchRanking,
      bestPublishTimes
    });
  }

  // 2p. 1-Click CSV Export of Analytics + 4-Quadrant Growth Diagnosis
  if (req.method === 'GET' && url.pathname === '/api/analytics/export') {
    const rawRange = String(url.searchParams.get('range') || '28d').toLowerCase();
    const range = ['7d', '28d', '90d', '365d'].includes(rawRange) ? rawRange : '28d';
    const channelId = getSelectedChannelId() || '__csv__';
    const cached = channelId !== '__csv__' ? getChannelCache(channelId, `yt:analytics:${range}`) : null;
    const videos = Array.isArray(cached?.videos) && cached.videos.length > 0
      ? cached.videos
      : listStudioCsvVideos(channelId);
    const quadrants = analyzeGrowthQuadrants(videos);
    const csv = formatAnalyticsCsvExport(videos, quadrants);

    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="youlyx-analytics-${range}.csv"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store'
    });
    return res.end(csv);
  }

  // 2q. Serve Locally Archived Thumbnail Snapshots (strict filename regex, zero traversal)
  if (req.method === 'GET' && url.pathname.startsWith('/api/thumb-archive/')) {
    const fileName = url.pathname.slice('/api/thumb-archive/'.length);
    if (!/^[A-Za-z0-9_-]{6,20}-[a-f0-9]{12}\.jpg$/.test(fileName)) {
      return sendJson(res, 404, { error: 'Not found' });
    }
    const targetPath = path.join(THUMB_ARCHIVE_DIR, fileName);
    if (!targetPath.startsWith(`${THUMB_ARCHIVE_DIR}${path.sep}`) || !fs.existsSync(targetPath)) {
      return sendJson(res, 404, { error: 'Not found' });
    }
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable'
    });
    return fs.createReadStream(targetPath).pipe(res);
  }

  // 2r. Zero-Quota YouTube RSS Competitor Sync (0 API quota units!)
  if (req.method === 'POST' && url.pathname === '/api/competitors/rss-sync') {
    const channelId = getSelectedChannelId();
    if (!channelId) {
      return sendJson(res, 400, { ok: false, error: 'Connect a channel first.' });
    }
    const nicheList = listNicheChannels(channelId);
    if (nicheList.length === 0) {
      return sendJson(res, 400, { ok: false, error: 'Add competitor channels first.' });
    }
    let channelsPolled = 0;
    let videosSynced = 0;
    let changesDetected = 0;

    for (const comp of nicheList.slice(0, 25)) {
      const rss = await fetchChannelRssFeed(comp.competitorChannelId);
      if (!rss.ok || rss.entries.length === 0) continue;
      channelsPolled += 1;
      const rssMedian = computeMedianViews(rss.entries);
      const effectiveMedian = Math.max(comp.medianViews || 0, rssMedian);
      upsertNicheChannel(
        channelId,
        {
          ...comp,
          medianViews: effectiveMedian
        },
        rss.entries
      );
      const snap = recordRichSnapshots(channelId, rss.entries, 'competitor');
      videosSynced += rss.entries.length;
      changesDetected += snap.changesDetected;
      // Archive thumbnail fingerprint of newest upload per competitor (0 API units)
      const newest = rss.entries[0];
      if (newest?.videoId) {
        const fp = await fetchThumbnailFingerprint(newest.videoId, THUMB_ARCHIVE_DIR);
        if (fp.ok) {
          const rec = recordThumbnailFingerprint(channelId, {
            videoId: fp.videoId,
            scope: 'competitor',
            sha256: fp.sha256,
            fileName: fp.fileName,
            views: newest.views || 0
          });
          if (rec.changed) changesDetected += 1;
        }
      }
    }

    return sendJson(res, 200, {
      ok: true,
      quotaCost: 0,
      channelsPolled,
      videosSynced,
      changesDetected,
      outliers: getStoredOutliers(channelId, getChannel(channelId)?.formatProfile || 'longform')
    });
  }

  // 2s. Hidden Small-Channel Outlier Discovery (supports OAuth OR YOULYX_YOUTUBE_API_KEY)
  if (req.method === 'GET' && url.pathname === '/api/outliers/discover') {
    const channelId = getSelectedChannelId() || '__discover__';
    return sendJson(res, 200, {
      ok: true,
      items: listDiscoveredOutliers(channelId, 20)
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/outliers/discover') {
    const body = await readJsonBody(req).catch(() => ({}));
    const query = String(body.query || '').trim();
    const maxSubscribers = Math.max(0, Number(body.maxSubscribers ?? 100_000) || 0);
    const days = Math.max(7, Math.min(365, Number(body.days || 180)));
    const activeCtx = await resolveActiveChannelContext(url);
    const apiKey = String(process.env.YOULYX_YOUTUBE_API_KEY || '').trim();
    const scopeId = activeCtx.channelId || '__discover__';

    if (!activeCtx.token && !apiKey) {
      return sendJson(res, 401, {
        ok: false,
        error: 'Connect Google OAuth in Settings or set YOULYX_YOUTUBE_API_KEY in .env.'
      });
    }

    try {
      assertQuotaAvailable(102, { isSearchList: true });
      const recorder = makeQuotaRecorder(activeCtx.channelId || '');
      const discovered = await discoverHiddenOutliers({
        query,
        maxSubscribers,
        days,
        formatProfile: activeCtx.channel?.formatProfile || 'longform',
        accessToken: activeCtx.token || '',
        apiKey,
        recordQuota: recorder
      });
      saveDiscoveredOutliers(scopeId, discovered.query, discovered.items);
      return sendJson(res, 200, {
        ok: true,
        ...discovered,
        savedItems: listDiscoveredOutliers(scopeId, 20)
      });
    } catch (err) {
      return sendJson(res, Number(err?.status || 500), {
        ok: false,
        error: String(err?.message || 'Hidden outlier discovery failed.')
      });
    }
  }

  // 2t. Zero-Quota Recursive Long-Tail Keyword Expansion + YouTube Search Seasonality (0 API units!)
  if (req.method === 'POST' && url.pathname === '/api/keywords/expand') {
    const body = await readJsonBody(req).catch(() => ({}));
    const query = String(body.query || '').trim();
    const mode = body.mode === 'deep' ? 'deep' : 'modifiers';
    if (!query) {
      return sendJson(res, 400, { ok: false, error: 'Enter a seed keyword to expand.' });
    }
    const activeCh = getChannel(getSelectedChannelId());
    const [expanded, seasonality] = await Promise.all([
      expandKeywordsZeroQuota(query, { mode }),
      fetchYouTubeTrendSeasonality(query, { geo: activeCh?.regionCode || '' })
    ]);
    return sendJson(res, 200, {
      ok: true,
      ...expanded,
      seasonality
    });
  }

  // 2u. Channel Search Rank Tracker (Where your videos rank #1-#25 for saved keywords)
  if (req.method === 'GET' && url.pathname === '/api/keywords/ranks') {
    const channelId = getSelectedChannelId();
    return sendJson(res, 200, {
      ok: true,
      channelId,
      ranks: channelId ? listKeywordRankHistory(channelId, 50) : []
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/keywords/rank-check') {
    const body = await readJsonBody(req).catch(() => ({}));
    const keyword = String(body.keyword || '').trim();
    const activeCtx = await resolveActiveChannelContext(url);
    const apiKey = String(process.env.YOULYX_YOUTUBE_API_KEY || '').trim();
    if (!activeCtx.channelId) {
      return sendJson(res, 400, { ok: false, error: 'Connect a channel first to track search rank.' });
    }
    if (!keyword) {
      return sendJson(res, 400, { ok: false, error: 'Enter a keyword to check rank.' });
    }
    try {
      assertQuotaAvailable(100, { isSearchList: true });
      const recorder = makeQuotaRecorder(activeCtx.channelId);
      const checked = await checkChannelSearchRank({
        keyword,
        channelId: activeCtx.channelId,
        accessToken: activeCtx.token || '',
        apiKey,
        recordQuota: recorder
      });
      const recorded = recordKeywordRank(activeCtx.channelId, checked);
      return sendJson(res, 200, {
        ok: true,
        result: recorded,
        ranks: listKeywordRankHistory(activeCtx.channelId, 50)
      });
    } catch (err) {
      return sendJson(res, Number(err?.status || 500), {
        ok: false,
        error: String(err?.message || 'Search rank check failed.')
      });
    }
  }

  // 2v. Real SQLite A/B Packaging Experiments (Title/Thumbnail Split & Studio 3-Way Tracking)
  if (req.method === 'GET' && url.pathname === '/api/ab-tests') {
    const scopeId = getSelectedChannelId() || '__ab__';
    const vphMap = scopeId !== '__ab__' ? computeTrueVphMap(scopeId) : {};
    const studioMap = scopeId !== '__ab__' ? getStudioMetricsMap(scopeId) : {};
    const experiments = listAbExperiments(scopeId, 40).map((e) => ({
      ...e,
      liveVph: vphMap[e.videoId]?.vph ?? null,
      liveStudioCtr: studioMap[e.videoId]?.ctrPct ?? null
    }));
    return sendJson(res, 200, {
      ok: true,
      writeModeEnabled: isWriteModeEnabled(),
      experiments
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/ab-tests') {
    const scopeId = getSelectedChannelId() || '__ab__';
    const body = await readJsonBody(req).catch(() => ({}));
    const created = createAbExperiment(scopeId, body);
    if (!created) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Provide videoId, Variant A, and Variant B labels to create an experiment.'
      });
    }
    return sendJson(res, 200, {
      ok: true,
      experiment: created,
      experiments: listAbExperiments(scopeId, 40)
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/ab-tests/update') {
    const scopeId = getSelectedChannelId() || '__ab__';
    const body = await readJsonBody(req).catch(() => ({}));
    const id = Number(body.id || 0);
    const updated = updateAbExperiment(scopeId, id, body);
    if (!updated) {
      return sendJson(res, 404, { ok: false, error: 'A/B experiment not found.' });
    }

    let pushedTitle = false;
    if (body.pushLiveTitle && isWriteModeEnabled() && scopeId !== '__ab__') {
      const targetKey = body.winner || updated.activeVariant;
      const targetTitle =
        targetKey === 'B'
          ? updated.variantBLabel
          : targetKey === 'C'
            ? updated.variantCLabel
            : updated.variantALabel;
      if (targetTitle) {
        try {
          const token = await getValidAccessTokenForChannel(scopeId);
          if (token) {
            assertQuotaAvailable(51);
            const recorder = makeQuotaRecorder(scopeId);
            const liveUpd = await updateYouTubeVideoMetadata(
              token,
              { videoId: updated.videoId, title: targetTitle },
              recorder
            );
            recordMetadataChange(scopeId, {
              videoId: updated.videoId,
              videoTitle: liveUpd.after.title,
              field: `A/B Variant ${targetKey}`,
              before: liveUpd.before,
              after: liveUpd.after,
              pushedLive: true
            });
            clearChannelCache(scopeId);
            pushedTitle = true;
          }
        } catch {
          // Keep SQLite experiment update even if live push fails
        }
      }
    }

    return sendJson(res, 200, {
      ok: true,
      pushedTitle,
      experiment: updated,
      experiments: listAbExperiments(scopeId, 40)
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/ab-tests/delete') {
    const scopeId = getSelectedChannelId() || '__ab__';
    const body = await readJsonBody(req).catch(() => ({}));
    const deleted = deleteAbExperiment(scopeId, Number(body.id || 0));
    return sendJson(res, 200, {
      ok: deleted,
      experiments: listAbExperiments(scopeId, 40)
    });
  }

  // 0a. Multi-Channel Selection (remembered in server config, not in URL)
  if (req.method === 'POST' && url.pathname === '/api/channels/select') {
    const body = await readJsonBody(req).catch(() => ({}));
    const channelId = String(body.channelId || '').trim();
    const selected = setSelectedChannelId(channelId);
    if (!selected) {
      return sendJson(res, 404, { ok: false, error: 'Channel not found.' });
    }
    return sendJson(res, 200, {
      ok: true,
      selectedChannelId: selected.channelId,
      selectedChannel: selected,
      channels: listChannels()
    });
  }

  // 0b. Update Channel Format Profile (longform | shorts) & Region/Category
  if (req.method === 'POST' && url.pathname === '/api/channels/profile') {
    const body = await readJsonBody(req).catch(() => ({}));
    const channelId = String(body.channelId || getSelectedChannelId()).trim();
    const updated = updateChannelProfile(channelId, {
      formatProfile: body.formatProfile,
      categoryId: body.categoryId,
      regionCode: body.regionCode,
      nicheContext: body.nicheContext
    });
    if (!updated) {
      return sendJson(res, 404, { ok: false, error: 'Channel not found.' });
    }
    return sendJson(res, 200, {
      ok: true,
      channel: updated,
      channels: listChannels()
    });
  }

  // 3. Google OAuth 2.0 Authorization Code + PKCE Starter (Per-channel consent flow)
  if (req.method === 'GET' && url.pathname === '/auth/google/start') {
    const clientId = process.env.YOULYX_GOOGLE_CLIENT_ID;
    const redirectUri =
      process.env.YOULYX_GOOGLE_REDIRECT_URI || `http://${HOST}:${PORT}/auth/google/callback`;

    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const state = crypto.randomBytes(16).toString('hex');
    pkceSessions.set(state, { codeVerifier, createdAt: Date.now() });

    const scopes = READ_ONLY_SCOPES.join(' ');

    if (!clientId) {
      return sendJson(res, 200, {
        configured: false,
        pkceReady: true,
        scopes: READ_ONLY_SCOPES,
        message: 'Set YOULYX_GOOGLE_CLIENT_ID and YOULYX_GOOGLE_CLIENT_SECRET in .env to enable Google OAuth.'
      });
    }

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', scopes);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent select_account');
    authUrl.searchParams.set('state', state);

    return sendJson(res, 200, {
      configured: true,
      pkceReady: true,
      scopes: READ_ONLY_SCOPES,
      authUrl: authUrl.toString()
    });
  }

  // 3a. Google OAuth Callback (Supports both /auth/google/callback and /auth/callback)
  if (
    req.method === 'GET' &&
    (url.pathname === '/auth/google/callback' || url.pathname === '/auth/callback')
  ) {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const pkce = state ? pkceSessions.get(state) : null;
    if (state) pkceSessions.delete(state);

    const isExpired = pkce && Date.now() - Number(pkce.createdAt || 0) > 10 * 60 * 1000;
    if (!code || !pkce || isExpired) {
      res.writeHead(400, {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store'
      });
      return res.end(
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>OAuth Error</title></head><body><h1>Invalid or expired OAuth state</h1><p>Please restart Google OAuth sign-in from Youlyx Settings.</p></body></html>'
      );
    }

    const clientId = process.env.YOULYX_GOOGLE_CLIENT_ID || '';
    const clientSecret = process.env.YOULYX_GOOGLE_CLIENT_SECRET || '';
    const redirectUri =
      process.env.YOULYX_GOOGLE_REDIRECT_URI || `http://${HOST}:${PORT}/auth/google/callback`;

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          code_verifier: pkce.codeVerifier
        })
      });
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        res.writeHead(302, { Location: `${ALLOWED_ORIGIN}/` });
        return res.end();
      }

      const tempRecorder = makeQuotaRecorder('');
      const channel = await fetchAuthenticatedChannel(tokenJson.access_token, tempRecorder);
      const existingEntry = getChannelTokenEntry(channel.channelId);

      saveChannelTokenEntry(channel.channelId, {
        access_token: tokenJson.access_token,
        refresh_token: tokenJson.refresh_token || existingEntry?.refresh_token || '',
        expires_at: Date.now() + Number(tokenJson.expires_in || 3600) * 1000,
        scope: tokenJson.scope || READ_ONLY_SCOPES.join(' '),
        channel,
        needsReconnect: false
      });

      upsertChannel({
        ...channel,
        connected: true,
        needsReconnect: false
      });
      setSelectedChannelId(channel.channelId);
      clearChannelCache(channel.channelId);

      res.writeHead(302, { Location: `${ALLOWED_ORIGIN}/` });
      return res.end();
    } catch {
      res.writeHead(302, { Location: `${ALLOWED_ORIGIN}/` });
      return res.end();
    }
  }

  // 3b. Disconnect Per Channel (only when explicitly triggered by user after confirm dialog)
  if (
    req.method === 'POST' &&
    (url.pathname === '/api/channels/disconnect' ||
      url.pathname === '/auth/logout' ||
      url.pathname === '/api/auth/disconnect')
  ) {
    const body = await readJsonBody(req).catch(() => ({}));
    const targetId = String(body.channelId || getSelectedChannelId()).trim();
    if (targetId) {
      removeChannelTokenEntry(targetId);
    }
    return sendJson(res, 200, {
      ok: true,
      disconnectedChannelId: targetId,
      selectedChannelId: getSelectedChannelId(),
      channels: listChannels(),
      message: 'Disconnected channel.'
    });
  }

  // 4a. Server-Side LLMProvider Test Call
  if (req.method === 'POST' && url.pathname === '/api/llm/test') {
    const cfg = getLlmConfig();
    if (!cfg.configured) {
      llmRuntimeState.verified = false;
      llmRuntimeState.lastError = cfg.error;
      return sendJson(res, 503, {
        ok: false,
        verified: false,
        needsProvider: true,
        error: cfg.error
      });
    }

    try {
      const result = await callLlmProvider({
        userPrompt: 'Reply with OK.',
        disableReasoning: true,
        maxTokensOverride: 16
      });
      llmRuntimeState.verified = true;
      llmRuntimeState.testedAt = new Date().toISOString();
      llmRuntimeState.lastError = '';
      return sendJson(res, 200, {
        ok: true,
        verified: true,
        mode: 'Live',
        model: result.model,
        callsToday: result.callsToday,
        dailyCap: result.dailyCap
      });
    } catch (err) {
      const status = Number(err?.status || 502);
      if (!err?.capHit) {
        llmRuntimeState.verified = false;
      }
      llmRuntimeState.lastError = String(err?.message || 'LLM test call failed.');
      return sendJson(res, status, {
        ok: false,
        verified: llmRuntimeState.verified,
        capHit: Boolean(err?.capHit),
        needsProvider: Boolean(err?.needsProvider),
        error: llmRuntimeState.lastError
      });
    }
  }

  // Helper for resolving active channel and token
  async function resolveActiveChannelContext(reqUrl) {
    const requestedId = String(reqUrl.searchParams.get('channelId') || '').trim();
    const channelId = requestedId || getSelectedChannelId();
    const channel = getChannel(channelId);
    if (!channelId || !channel) {
      return { channelId: '', channel: null, token: null, error: 'No channel connected.' };
    }
    try {
      const token = await getValidAccessTokenForChannel(channelId);
      return { channelId, channel, token, error: token ? '' : 'Channel disconnected.' };
    } catch (err) {
      return {
        channelId,
        channel: getChannel(channelId),
        token: null,
        error: String(err?.message || 'OAuth session expired.'),
        needsReconnect: true
      };
    }
  }

  // 1. COMPETITORS + NICHE LIST (per channel, stored in SQLite)
  if (req.method === 'GET' && url.pathname === '/api/youtube/competitors') {
    const { channelId, channel } = await resolveActiveChannelContext(url);
    if (!channelId || !channel) {
      return sendJson(res, 200, { connected: false, competitors: [] });
    }
    const ownSubs = Number(channel.subscribers || 0);
    const list = listNicheChannels(channelId).map((c) => {
      const verdict = computeCompetitorVerdict(ownSubs, c.subscribers);
      return {
        ...c,
        verdictStatus: verdict.status,
        verdictText: verdict.text
      };
    });
    return sendJson(res, 200, {
      connected: true,
      channelId,
      ownSubscribers: ownSubs,
      competitors: list
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/youtube/competitors') {
    const { channelId, channel, token, error } = await resolveActiveChannelContext(url);
    if (!channelId || !token) {
      return sendJson(res, 401, { ok: false, error: error || 'Connect a channel first.' });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const rawHandle = String(body.handle || '').trim();
    if (!rawHandle) {
      return sendJson(res, 400, { ok: false, error: 'Enter a channel @handle.' });
    }

    try {
      assertQuotaAvailable(3);
      const recorder = makeQuotaRecorder(channelId);
      const { competitor, videos } = await fetchLiveCompetitorChannel(token, rawHandle, recorder);
      upsertNicheChannel(channelId, competitor, videos);
      // Clear cached outliers & similar channels for this channel
      setChannelCache(channelId, 'outliers:v1', null, 0);
      setChannelCache(channelId, 'similar:v1', null, 0);

      const ownSubs = Number(channel?.subscribers || 0);
      const verdict = computeCompetitorVerdict(ownSubs, competitor.subscribers);
      const list = listNicheChannels(channelId).map((c) => {
        const v = computeCompetitorVerdict(ownSubs, c.subscribers);
        return { ...c, verdictStatus: v.status, verdictText: v.text };
      });
      return sendJson(res, 200, {
        ok: true,
        channelId,
        entry: { ...competitor, verdictStatus: verdict.status, verdictText: verdict.text },
        competitors: list
      });
    } catch (err) {
      return sendJson(res, Number(err?.status || 400), {
        ok: false,
        error: String(err?.message || 'Channel lookup failed.')
      });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/youtube/competitors/remove') {
    const { channelId, channel } = await resolveActiveChannelContext(url);
    const body = await readJsonBody(req).catch(() => ({}));
    const compId = String(body.competitorChannelId || body.id || '').trim();
    if (channelId && compId) {
      removeNicheChannel(channelId, compId);
    }
    const ownSubs = Number(channel?.subscribers || 0);
    const list = listNicheChannels(channelId).map((c) => {
      const v = computeCompetitorVerdict(ownSubs, c.subscribers);
      return { ...c, verdictStatus: v.status, verdictText: v.text };
    });
    return sendJson(res, 200, { ok: true, competitors: list });
  }

  // 2. OUTLIERS (per channel, top 20 over 90 days, filtered by format profile)
  if (req.method === 'GET' && url.pathname === '/api/youtube/outliers') {
    const { channelId, channel, token } = await resolveActiveChannelContext(url);
    if (!channelId || !channel) {
      return sendJson(res, 200, { connected: false, nicheCount: 0, outliers: [] });
    }
    const nicheList = listNicheChannels(channelId);
    const force = url.searchParams.get('force') === '1';

    // Refresh any niche channel whose videos haven't been refreshed in 6 hours
    if (token && nicheList.length > 0) {
      const recorder = makeQuotaRecorder(channelId);
      for (const nc of nicheList) {
        const ageMs = Date.now() - new Date(nc.updatedAt || 0).getTime();
        if (!force && ageMs < CACHE_TTL_MS) continue;
        try {
          assertQuotaAvailable(2);
          if (nc.uploadsPlaylistId) {
            const vids = await fetchUploadsVideos(token, nc.uploadsPlaylistId, recorder, 30);
            const cutoff28d = Date.now() - 28 * 86400 * 1000;
            const uploads28d = vids.filter((v) => new Date(v.publishedAt).getTime() >= cutoff28d).length;
            const medianViews = computeMedianViews(vids);
            upsertNicheChannel(
              channelId,
              {
                ...nc,
                uploads28d,
                medianViews
              },
              vids
            );
          }
        } catch {
          // Keep existing stored videos if quota or network fails
        }
      }
    }

    const outliers = getStoredOutliers(channelId, channel.formatProfile);
    return sendJson(res, 200, {
      connected: true,
      channelId,
      formatProfile: channel.formatProfile,
      nicheCount: nicheList.length,
      outliers
    });
  }

  // 3. TRENDING (videos.list chart=mostPopular, Category 28 for channel 1; 24/1 + AU/US for shorts)
  if (req.method === 'GET' && url.pathname === '/api/youtube/trending') {
    const { channelId, channel, token, error } = await resolveActiveChannelContext(url);
    if (!channelId || !channel || !token) {
      return sendJson(res, 200, { connected: false, items: [], error });
    }
    const reqCategory = url.searchParams.get('categoryId') || channel.categoryId;
    const reqRegion = url.searchParams.get('regionCode') || channel.regionCode || 'US';

    if (reqCategory !== channel.categoryId || reqRegion !== channel.regionCode) {
      updateChannelProfile(channelId, { categoryId: reqCategory, regionCode: reqRegion });
    }

    const updatedChannel = getChannel(channelId);
    const cacheKey = `trending:${updatedChannel.formatProfile}:${updatedChannel.categoryId}:${updatedChannel.regionCode}`;
    const cached = getChannelCache(channelId, cacheKey);
    const recorder = makeQuotaRecorder(channelId);

    if (cached) {
      recorder('youtube.videos.list (mostPopular)', 0, true);
      return sendJson(res, 200, { ...cached, connected: true, cached: true });
    }

    try {
      assertQuotaAvailable(2);
      const live = await fetchLiveTrendingPayload(
        token,
        {
          formatProfile: updatedChannel.formatProfile,
          categoryId: updatedChannel.categoryId,
          regionCode: updatedChannel.regionCode
        },
        recorder
      );
      setChannelCache(channelId, cacheKey, live);
      return sendJson(res, 200, { ...live, connected: true, channelId });
    } catch (err) {
      return sendJson(res, 200, {
        connected: true,
        channelId,
        formatProfile: updatedChannel.formatProfile,
        categoryId: updatedChannel.categoryId,
        regionCode: updatedChannel.regionCode,
        items: [],
        error: String(err?.message || 'Failed to load trending videos.')
      });
    }
  }

  // 4. SIMILAR CHANNELS (Derived from niche channels' brandingSettings featured channels)
  if (req.method === 'GET' && url.pathname === '/api/youtube/similar-channels') {
    const { channelId, channel, token } = await resolveActiveChannelContext(url);
    if (!channelId || !channel || !token) {
      return sendJson(res, 200, { connected: false, channels: [] });
    }
    const nicheList = listNicheChannels(channelId);
    if (nicheList.length === 0) {
      return sendJson(res, 200, {
        connected: true,
        channelId,
        nicheCount: 0,
        channels: []
      });
    }

    const cacheKey = `similar:v1:${nicheList.map((n) => n.competitorChannelId).join(',')}`;
    const cached = getChannelCache(channelId, cacheKey);
    const recorder = makeQuotaRecorder(channelId);

    if (cached) {
      recorder('youtube.channels.list (similar)', 0, true);
      return sendJson(res, 200, { ...cached, connected: true, cached: true });
    }

    try {
      assertQuotaAvailable(2);
      const discovered = await fetchLiveSimilarChannels(token, nicheList, channelId, recorder);
      const payload = {
        channelId,
        nicheCount: nicheList.length,
        channels: discovered
      };
      setChannelCache(channelId, cacheKey, payload);
      return sendJson(res, 200, { ...payload, connected: true });
    } catch (err) {
      return sendJson(res, 200, {
        connected: true,
        channelId,
        nicheCount: nicheList.length,
        channels: [],
        error: String(err?.message || 'Could not resolve similar channels.')
      });
    }
  }

  // 5. KEYWORDS (Autocomplete suggestions + search.list top 10, max 50/day globally)
  if (req.method === 'GET' && url.pathname === '/api/youtube/keywords') {
    const { channelId } = await resolveActiveChannelContext(url);
    const counters = getDailyCounters();
    return sendJson(res, 200, {
      channelId,
      searchListRemaining: counters.searchListRemaining,
      searchListCap: SEARCH_LIST_DAILY_CAP,
      items: listChannelKeywords(channelId)
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/youtube/keywords') {
    const { channelId, token, error } = await resolveActiveChannelContext(url);
    if (!channelId || !token) {
      return sendJson(res, 401, { ok: false, error: error || 'Connect a YouTube channel first.' });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const query = String(body.keyword || body.q || '').trim();
    if (!query) {
      return sendJson(res, 400, { ok: false, error: 'Enter a keyword to research.' });
    }

    const cacheKey = `kw:${query.toLowerCase()}`;
    const cached = getChannelCache(channelId, cacheKey);
    const recorder = makeQuotaRecorder(channelId);

    if (cached) {
      recorder('youtube.search.list', 0, true);
      const counters = getDailyCounters();
      return sendJson(res, 200, {
        ok: true,
        cached: true,
        result: cached,
        items: listChannelKeywords(channelId),
        searchListRemaining: counters.searchListRemaining,
        searchListCap: SEARCH_LIST_DAILY_CAP
      });
    }

    try {
      assertQuotaAvailable(102, { isSearchList: true });
      const analysis = await fetchLiveKeywordAnalysis(token, query, recorder);
      saveKeywordResult(channelId, analysis);
      setChannelCache(channelId, cacheKey, analysis);
      const counters = getDailyCounters();
      return sendJson(res, 200, {
        ok: true,
        result: analysis,
        items: listChannelKeywords(channelId),
        searchListRemaining: counters.searchListRemaining,
        searchListCap: SEARCH_LIST_DAILY_CAP
      });
    } catch (err) {
      const counters = getDailyCounters();
      return sendJson(res, Number(err?.status || 500), {
        ok: false,
        error: String(err?.message || 'Keyword analysis failed.'),
        items: listChannelKeywords(channelId),
        searchListRemaining: counters.searchListRemaining,
        searchListCap: SEARCH_LIST_DAILY_CAP
      });
    }
  }

  // 6. DAILY IDEAS (Scoped strictly to active channel's outliers, trending, own stats & format profile)
  if (req.method === 'GET' && url.pathname === '/api/youtube/ideas') {
    const { channelId, channel } = await resolveActiveChannelContext(url);
    return sendJson(res, 200, {
      channelId,
      formatProfile: channel?.formatProfile || 'longform',
      ideas: listChannelIdeas(channelId)
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/youtube/ideas/generate') {
    const { channelId, channel, token } = await resolveActiveChannelContext(url);
    if (!channelId || !channel) {
      return sendJson(res, 401, { ok: false, error: 'Connect a channel first.' });
    }

    const formatProfile = channel.formatProfile;
    const outliers = getStoredOutliers(channelId, formatProfile).slice(0, 6);
    const trendingCacheKey = `trending:${formatProfile}:${channel.categoryId}:${channel.regionCode}`;
    let trendingItems = getChannelCache(channelId, trendingCacheKey)?.items || [];
    if (trendingItems.length === 0 && token) {
      try {
        assertQuotaAvailable(2);
        const tr = await fetchLiveTrendingPayload(
          token,
          {
            formatProfile,
            categoryId: channel.categoryId,
            regionCode: channel.regionCode
          },
          makeQuotaRecorder(channelId)
        );
        setChannelCache(channelId, trendingCacheKey, tr);
        trendingItems = tr.items || [];
      } catch {
        trendingItems = [];
      }
    }

    const todayCached = getChannelCache(channelId, 'yt:today');
    const ownVideos = Array.isArray(todayCached?.videos) ? todayCached.videos.slice(0, 6) : [];

    // Candidate source videos (strictly from this channel's outliers, trending, or own uploads)
    const sourceCandidates = [
      ...outliers.map((o) => ({
        videoId: o.videoId,
        title: o.title,
        thumbnailUrl: o.thumbnailUrl,
        tag: `Outlier ${o.outlierScore}× (${o.channelHandle})`
      })),
      ...trendingItems.slice(0, 5).map((t) => ({
        videoId: t.videoId,
        title: t.title,
        thumbnailUrl: t.thumbnailUrl,
        tag: `Trending (${t.channelTitle})`
      })),
      ...ownVideos.map((v) => ({
        videoId: v.id || v.videoId,
        title: v.title,
        thumbnailUrl: v.thumbnailUrl,
        tag: `Own upload (${v.views} views)`
      }))
    ].filter((s) => s.videoId && s.title);

    if (sourceCandidates.length === 0) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Load Today, Outliers, or Trending for this channel first so ideas can cite real source videos.'
      });
    }

    const sourcesPromptBlock = sourceCandidates
      .slice(0, 10)
      .map(
        (s, idx) =>
          `[${idx + 1}] videoId="${s.videoId}" | "${s.title}" | ${s.tag}`
      )
      .join('\n');

    const nicheDesc = channel.nicheContext || 'this YouTube channel audience';
    const ownStatsLine = `Channel: ${channel.title} (${channel.handle}) | Profile: ${formatProfile} | Niche: ${nicheDesc} | Subscribers: ${channel.subscribers} | Median Views: ${channel.medianViews}`;

    const userPrompt =
      formatProfile === 'shorts'
        ? `${ownStatsLine}
Source Videos (outliers, trending, own uploads):
${sourcesPromptBlock}

Task: Propose 3 high-retention YouTube Shorts concepts tailored to this channel's niche (${nicheDesc}).
Each idea MUST cite one source videoId from the list above.
Keep every sentence 12 words or fewer.
Return ONLY a JSON array of 3 objects:
[{"title":"...","hookLine":"max 12 words","beats":["Beat 1 max 12 words","Beat 2 max 12 words","Beat 3 max 12 words"],"punchline":"max 12 words","sourceVideoId":"exact videoId from list"}]`
        : `${ownStatsLine}
Source Videos (outliers, trending, own uploads):
${sourcesPromptBlock}

Task: Propose 3 high-impact long-form video ideas tailored to this channel's niche (${nicheDesc}).
Each idea MUST cite one source videoId from the list above.
Keep every sentence 12 words or fewer.
Return ONLY a JSON array of 3 objects:
[{"title":"...","reason":"max 12 words why this wins now","sourceVideoId":"exact videoId from list"}]`;

    try {
      const llmRes = await callLlmProvider({ userPrompt, disableReasoning: true });
      let parsed = [];
      try {
        const match = llmRes.content.match(/\[[\s\S]*\]/);
        if (match) {
          const arr = JSON.parse(match[0]);
          if (Array.isArray(arr)) parsed = arr;
        }
      } catch {
        parsed = [];
      }

      const clampWords = (str, maxW = 12) =>
        String(str || '')
          .replace(/\s+/g, ' ')
          .trim()
          .split(' ')
          .filter(Boolean)
          .slice(0, maxW)
          .join(' ');

      const ideas = [0, 1, 2].map((idx) => {
        const raw = parsed[idx] || {};
        const matchedSource =
          sourceCandidates.find((s) => s.videoId === raw.sourceVideoId) ||
          sourceCandidates[idx % sourceCandidates.length];
        const vidId = matchedSource.videoId;
        const beats = Array.isArray(raw.beats)
          ? raw.beats.slice(0, 3).map((b) => clampWords(b, 12))
          : formatProfile === 'shorts'
            ? [
                'Open immediately on the central tension or surprise.',
                'Escalate the stakes with one clear visual reveal.',
                'Deliver a crisp payoff that rewards rewatching.'
              ]
            : [];

        return {
          id: `idea-${Date.now()}-${idx + 1}`,
          channelId,
          formatProfile,
          title: String(raw.title || `Concept inspired by ${matchedSource.title}`).trim().slice(0, 90),
          hookLine:
            formatProfile === 'shorts'
              ? clampWords(raw.hookLine || 'Wait until you see how this plays out.', 12)
              : '',
          beats,
          punchline:
            formatProfile === 'shorts'
              ? clampWords(raw.punchline || 'The unexpected payoff flips the opening setup.', 12)
              : '',
          reason:
            formatProfile === 'longform'
              ? clampWords(raw.reason || 'High outlier multiplier in your channel topic cluster.', 12)
              : '',
          sourceVideoId: vidId,
          sourceVideoTitle: matchedSource.title,
          sourceVideoUrl: `https://www.youtube.com/watch?v=${vidId}`,
          sourceThumbnailUrl: matchedSource.thumbnailUrl || `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`
        };
      });

      saveChannelIdeas(channelId, ideas);
      return sendJson(res, 200, {
        ok: true,
        mode: 'Live',
        model: llmRes.model,
        formatProfile,
        ideas
      });
    } catch (err) {
      return sendJson(res, Number(err?.status || 502), {
        ok: false,
        needsProvider: Boolean(err?.needsProvider),
        capHit: Boolean(err?.capHit),
        error: String(err?.message || 'Failed to generate daily ideas.')
      });
    }
  }

  // 7. TITLES (Scoped strictly to active channel, scored 0-100 per format profile)
  if (req.method === 'GET' && url.pathname === '/api/youtube/titles') {
    const { channelId, channel } = await resolveActiveChannelContext(url);
    return sendJson(res, 200, {
      channelId,
      formatProfile: channel?.formatProfile || 'longform',
      titles: listChannelTitles(channelId)
    });
  }

  // 8. THUMBNAILS (Critique only, longform channels, reads YOULYX_VISION_MODEL from .env, cap 20/day)
  if (req.method === 'GET' && url.pathname === '/api/youtube/thumbnails') {
    const { channelId, channel } = await resolveActiveChannelContext(url);
    const vCfg = getVisionConfig();
    const counters = getDailyCounters();
    return sendJson(res, 200, {
      channelId,
      formatProfile: channel?.formatProfile || 'longform',
      critiqueEnabled: (channel?.formatProfile || 'longform') === 'longform',
      visionConfigured: vCfg.configured,
      visionModel: vCfg.model,
      visionError: vCfg.error,
      visionCallsUsed: counters.visionCallsUsed,
      visionDailyCap: VISION_DAILY_CAP,
      visionCallsRemaining: counters.visionCallsRemaining,
      critiques: getThumbnailCritiques(channelId)
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/youtube/thumbnails/critique') {
    const { channelId, channel } = await resolveActiveChannelContext(url);
    if (!channelId || !channel) {
      return sendJson(res, 401, { ok: false, error: 'Connect a channel first.' });
    }
    if (channel.formatProfile === 'shorts') {
      return sendJson(res, 400, {
        ok: false,
        error: 'Thumbnail critique is off for Shorts channels.'
      });
    }

    const body = await readJsonBody(req).catch(() => ({}));
    const videoId = String(body.videoId || '').trim();
    const videoTitle = String(body.videoTitle || 'Channel Video').trim();
    const thumbnailUrl =
      String(body.thumbnailUrl || '').trim() ||
      (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '');

    if (!videoId || !thumbnailUrl) {
      return sendJson(res, 400, { ok: false, error: 'Select one of your channel thumbnails first.' });
    }

    try {
      const result = await callVisionCritique({ thumbnailUrl, videoTitle });
      const critique = {
        videoId,
        videoTitle,
        thumbnailUrl,
        model: result.model,
        bullets: result.bullets,
        createdAt: new Date().toISOString()
      };
      saveThumbnailCritique(channelId, critique);
      return sendJson(res, 200, {
        ok: true,
        critique,
        critiques: getThumbnailCritiques(channelId),
        visionCallsUsed: result.callsToday,
        visionDailyCap: result.dailyCap,
        visionCallsRemaining: result.remainingToday
      });
    } catch (err) {
      return sendJson(res, Number(err?.status || 502), {
        ok: false,
        needsProvider: Boolean(err?.needsProvider),
        capHit: Boolean(err?.capHit),
        error: String(err?.message || 'Thumbnail critique failed.')
      });
    }
  }

  // 4b. Server-Side LLMProvider Proxy (Titles, Scripts, Coach — strictly scoped to active channel)
  if (req.method === 'POST' && url.pathname === '/api/llm/generate') {
    const cfg = getLlmConfig();
    if (!cfg.configured) {
      return sendJson(res, 503, {
        mode: 'Not configured',
        needsProvider: true,
        error: cfg.error
      });
    }

    const { channelId, channel } = await resolveActiveChannelContext(url);
    const formatProfile = channel?.formatProfile || 'longform';
    const body = await readJsonBody(req).catch(() => ({}));
    const task = String(body.task || 'coach');
    const prompt = String(body.prompt || '').slice(0, 2000);
    const context = body.context && typeof body.context === 'object' ? body.context : {};
    const kw = String(context.keyword || '').trim();
    const format = String(context.format || (formatProfile === 'shorts' ? 'Shorts' : 'Long-form')).trim();
    const maxDurationSec = Number(context.maxDurationSeconds || 0);

    // Ensure LLM context uses ONLY the active channel's data
    const todayCached = channelId ? getChannelCache(channelId, 'yt:today') : null;
    const channelVideos = Array.isArray(todayCached?.videos) ? todayCached.videos.slice(0, 8) : [];
    const videoLines = channelVideos
      .map((v) => `- "${String(v.title || '').slice(0, 100)}" (${Number(v.views || 0).toLocaleString('en-US')} views)`)
      .join('\n');

    const channelBlock = [
      channel ? `Channel: ${channel.title} (${channel.handle})` : 'Connected YouTube channel',
      channel ? `Format profile: ${formatProfile} | Niche: ${channel.nicheContext}` : '',
      videoLines ? `This channel's recent videos:\n${videoLines}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    const disableReasoning = task === 'titles' || task === 'daily-ideas' || task === 'ideas';

    try {
      if (task === 'titles') {
        const profileRule =
          formatProfile === 'shorts'
            ? 'Every title MUST be 40 characters or less with an immediate story/curiosity hook.'
            : `Every title MUST be 40 to 70 characters${kw ? ` and place the keyword "${kw}" in the first 3 words` : ''}.`;

        const userPrompt = `${channelBlock}

Task: Generate 8 YouTube titles for topic "${prompt}"${kw ? ` targeting keyword "${kw}"` : ''}.
${profileRule}
Return ONLY a JSON array of 8 objects: [{"title":"...","angle":"How-To|Curiosity|Benchmark|Contrarian"}].`;
        const result = await callLlmProvider({ userPrompt, disableReasoning });
        const validAngles = ['How-To', 'Curiosity', 'Benchmark', 'Contrarian'];
        let parsed = [];
        try {
          const jsonMatch = result.content.match(/\[[\s\S]*\]/);
          if (jsonMatch) {
            const arr = JSON.parse(jsonMatch[0]);
            if (Array.isArray(arr)) {
              parsed = arr
                .map((item, idx) => ({
                  title: String(item?.title || item || '').trim().slice(0, 90),
                  angle: validAngles.includes(item?.angle) ? item.angle : validAngles[idx % 4]
                }))
                .filter((item) => item.title);
            }
          }
        } catch {
          // Fall through
        }
        if (!parsed.length) {
          parsed = result.content
            .split('\n')
            .map((l) => l.replace(/^[-*•\d.)\s"]+/, '').replace(/",?$/, '').trim())
            .filter((l) => l.length > 6 && !l.startsWith('{') && !l.startsWith('[') && !l.startsWith(']'))
            .map((t, idx) => ({ title: t.slice(0, 90), angle: validAngles[idx % 4] }));
        }

        const scoredTitles = parsed
          .slice(0, 8)
          .map((item, idx) => {
            const scored = scoreTitleForProfile(item.title, formatProfile, kw);
            return {
              id: `ttl-${Date.now()}-${idx + 1}`,
              title: item.title,
              angle: item.angle,
              chars: scored.chars,
              score: scored.score,
              verdictStatus: scored.verdictStatus,
              verdictText: scored.verdictText
            };
          })
          .sort((a, b) => b.score - a.score);

        if (channelId) {
          saveChannelTitles(channelId, prompt, kw, scoredTitles);
        }

        return sendJson(res, 200, {
          mode: 'Live',
          model: result.model,
          formatProfile,
          callsToday: result.callsToday,
          dailyCap: result.dailyCap,
          headline: `Titles for "${prompt}"`,
          titles: scoredTitles,
          bullets: scoredTitles.slice(0, 3).map((t) => t.title)
        });
      }

      if (task === 'script') {
        const effectiveMaxSec = maxDurationSec > 0 ? maxDurationSec : format === 'Shorts' ? 55 : 360;
        const maxTsLabel = formatSecTs(effectiveMaxSec);
        const userPrompt = `${channelBlock}

Task: Write a ${format} YouTube script outline for "${prompt}".
Maximum video length is ${maxTsLabel} (${effectiveMaxSec} seconds). Every timestamp MUST be between 00:00 and ${maxTsLabel}.
Max 12 words per beat instruction.
Return ONLY a JSON array of 5 objects: [{"label":"Hook|Problem|Steps|Proof|CTA","time":"MM:SS","text":"concise beat instruction"}].`;
        const result = await callLlmProvider({ userPrompt, disableReasoning: false });
        let beats = [];
        try {
          const jsonMatch = result.content.match(/\[[\s\S]*\]/);
          if (jsonMatch) {
            const arr = JSON.parse(jsonMatch[0]);
            if (Array.isArray(arr)) {
              beats = arr
                .map((b, idx) => {
                  const sec = Math.min(parseTimestampSec(b?.time || '00:00'), effectiveMaxSec);
                  return {
                    id: idx === 0 ? 'hook' : `beat-${idx + 1}`,
                    label: String(b?.label || `Beat ${idx + 1}`).trim().slice(0, 24),
                    time: idx === 0 ? '00:00' : formatSecTs(sec),
                    text: String(b?.text || '').trim().slice(0, 220)
                  };
                })
                .filter((b) => b.text);
            }
          }
        } catch {
          // Fall through
        }
        if (!beats.length) {
          const lines = result.content
            .split('\n')
            .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
            .filter(Boolean)
            .slice(0, 5);
          const stepSec = Math.max(1, Math.floor(effectiveMaxSec / Math.max(lines.length, 1)));
          beats = lines.map((text, idx) => ({
            id: idx === 0 ? 'hook' : `beat-${idx + 1}`,
            label: idx === 0 ? 'Hook' : `Beat ${idx + 1}`,
            time: formatSecTs(Math.min(idx * stepSec, effectiveMaxSec)),
            text: text.slice(0, 220)
          }));
        }
        beats = beats.map((b, idx) => {
          const sec = Math.min(parseTimestampSec(b.time), effectiveMaxSec);
          return {
            ...b,
            time: idx === 0 ? '00:00' : formatSecTs(sec)
          };
        });
        return sendJson(res, 200, {
          mode: 'Live',
          model: result.model,
          callsToday: result.callsToday,
          dailyCap: result.dailyCap,
          script: {
            topic: prompt,
            format,
            runtime: maxTsLabel,
            maxDurationSeconds: effectiveMaxSec,
            beats
          }
        });
      }

      // Default: Command-Palette AI Coach
      const userPrompt = `${channelBlock}

Task: Answer this creator question with 1 short headline and 3 action bullets (max 12 words per bullet):
"${prompt}"`;
      const result = await callLlmProvider({ userPrompt, disableReasoning: false });
      const lines = result.content
        .split('\n')
        .map((l) => l.replace(/^[-*•#\d.)\s]+/, '').trim())
        .filter(Boolean);
      const headline = lines[0] || 'AI Coach Answer';
      const bullets = (lines.length > 1 ? lines.slice(1) : [result.content]).slice(0, 4);
      return sendJson(res, 200, {
        mode: 'Live',
        model: result.model,
        callsToday: result.callsToday,
        dailyCap: result.dailyCap,
        headline,
        bullets,
        text: result.content
      });
    } catch (err) {
      const status = Number(err?.status || 502);
      return sendJson(res, status, {
        mode: err?.needsProvider ? 'Not configured' : 'Error',
        needsProvider: Boolean(err?.needsProvider),
        capHit: Boolean(err?.capHit),
        error: String(err?.message || 'LLM request failed.')
      });
    }
  }

  // 6. Shared Read-Only Live YouTube Handler (Scoped by channel_id, 6-hour SQLite cache)
  async function handleLiveYouTubeRoute(cacheBaseKey, endpointLabel, fetchLive, emptyPayload = {}) {
    const { channelId, channel, token, error, needsReconnect } = await resolveActiveChannelContext(url);
    if (!channelId || !channel) {
      return sendJson(res, 200, {
        ...emptyPayload,
        mode: 'Disconnected',
        connected: false,
        needsProvider: true,
        error: {
          status: 401,
          endpoint: endpointLabel,
          reason: 'notConnected',
          message: 'Connect a YouTube channel in Settings to load live data.'
        }
      });
    }

    if (!token) {
      return sendJson(res, 200, {
        ...emptyPayload,
        channelId,
        mode: needsReconnect ? 'Needs reconnect' : 'Disconnected',
        connected: false,
        needsReconnect: Boolean(needsReconnect),
        error: {
          status: 401,
          endpoint: endpointLabel,
          reason: 'authExpired',
          message: error || 'OAuth session expired. Reconnect this channel in Settings.',
          missingScope: true
        }
      });
    }

    const recorder = makeQuotaRecorder(channelId);
    const cachedLive = getChannelCache(channelId, cacheBaseKey);
    if (cachedLive) {
      recorder(endpointLabel, 0, true);
      return sendJson(res, 200, {
        ...cachedLive,
        channelId,
        formatProfile: channel.formatProfile,
        mode: 'Live',
        connected: true,
        cached: true
      });
    }

    try {
      assertQuotaAvailable(2);
      const rawPayload = await fetchLive(token, channel, recorder);
      const livePayload = {
        ...rawPayload,
        channelId,
        formatProfile: channel.formatProfile,
        mode: 'Live',
        connected: true
      };
      setChannelCache(channelId, cacheBaseKey, livePayload);
      return sendJson(res, 200, livePayload);
    } catch (err) {
      const status = Number(err?.status || 500);
      const reason = String(err?.reason || 'apiError');
      const detailReason = String(err?.detailReason || '');
      const message = String(err?.googleMessage || err?.message || 'YouTube API request failed.');
      const missingScope = Boolean(
        err?.missingScope ||
          status === 403 ||
          reason === 'insufficientPermissions' ||
          detailReason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'
      );
      return sendJson(res, 200, {
        ...emptyPayload,
        channelId,
        formatProfile: channel.formatProfile,
        mode: 'Live',
        connected: true,
        error: {
          status,
          endpoint: err?.endpoint || endpointLabel,
          reason,
          detailReason,
          message,
          missingScope
        }
      });
    }
  }

  // 6a. Today Dashboard Endpoint (Selected channel only, remembers in server config, includes Velocity vs median)
  if (req.method === 'GET' && url.pathname === '/api/youtube/today') {
    return handleLiveYouTubeRoute(
      'yt:today',
      'youtubeAnalytics.today',
      async (token, channel, recorder) => {
        const payload = await fetchLiveTodayPayload(token, channel, recorder);
        const updatedCh = upsertChannel({
          ...channel,
          ...(payload.channel || {}),
          channelId: channel.channelId
        });
        if (Array.isArray(payload.videos) && payload.videos.length > 0) {
          recordRichSnapshots(channel.channelId, payload.videos, 'own');
        }
        if (shouldTakeChannelSnapshot(channel.channelId) && Array.isArray(payload.videos)) {
          recordVideoSnapshots(channel.channelId, payload.videos);
        }
        const studioMap = getStudioMetricsMap(channel.channelId);
        const vphMap = computeTrueVphMap(channel.channelId);
        const channelStudio = studioMap.__channel__ || null;
        const kpis = Array.isArray(payload.kpis)
          ? payload.kpis.map((kpi) => {
              if (kpi.id === 'kpi-ctr' && channelStudio && channelStudio.ctrPct > 0) {
                return {
                  ...kpi,
                  metric: `${channelStudio.ctrPct.toFixed(1)}%`,
                  verdict: {
                    status: channelStudio.ctrPct >= 5 ? 'good' : 'fix',
                    text: 'Studio Sync'
                  },
                  title:
                    channelStudio.impressions > 0
                      ? `${channelStudio.impressions.toLocaleString('en-US')} impressions synced locally from YouTube Studio.`
                      : 'Synced locally from YouTube Studio extension.'
                };
              }
              return kpi;
            })
          : [];
        const enrichedVideos = (payload.videos || []).map((v) => ({
          ...v,
          trueVph: vphMap[v.id]?.vph ?? null,
          studioImpressions: studioMap[v.id]?.impressions ?? null,
          studioCtrPct: studioMap[v.id]?.ctrPct ?? null
        }));
        const velocityCard = computeChannelVelocityCard(
          channel.channelId,
          enrichedVideos,
          payload.channel?.medianViews || updatedCh?.medianViews || 0,
          updatedCh?.formatProfile || channel.formatProfile
        );
        return {
          ...payload,
          kpis,
          videos: enrichedVideos,
          channel: {
            ...payload.channel,
            formatProfile: updatedCh?.formatProfile || channel.formatProfile,
            nicheContext: updatedCh?.nicheContext || channel.nicheContext
          },
          velocityCard
        };
      },
      {
        channel: null,
        latestVideo: null,
        velocityCard: null,
        videos: [],
        kpis: []
      }
    );
  }

  // 6b. Channel Analytics, Subscribers & Earnings endpoint (Live API + Studio Sync + Zero-OAuth Studio CSV fallback)
  if (req.method === 'GET' && url.pathname === '/api/youtube/analytics') {
    const rawRange = String(url.searchParams.get('range') || '28d').toLowerCase();
    const range = ['7d', '28d', '90d', '365d'].includes(rawRange) ? rawRange : '28d';

    const activeCtx = await resolveActiveChannelContext(url);
    if (!activeCtx.channelId || !activeCtx.token) {
      const csvVideos = listStudioCsvVideos(activeCtx.channelId || '__csv__');
      if (csvVideos.length > 0) {
        const totals = getStudioCsvTotals(activeCtx.channelId || '__csv__');
        const medianViews = computeMedianViews(csvVideos);
        const totalViews = totals?.views || csvVideos.reduce((acc, v) => acc + v.views, 0);
        const totalWatchHours =
          totals?.watchHours || Number(csvVideos.reduce((acc, v) => acc + v.watchHours, 0).toFixed(1));
        const totalSubs = totals?.subscribers || csvVideos.reduce((acc, v) => acc + v.subsGained, 0);
        const totalImpressions = totals?.impressions || csvVideos.reduce((acc, v) => acc + v.impressions, 0);
        const weightedCtr =
          totals?.ctrPct ||
          (totalImpressions > 0
            ? Number(
                (
                  csvVideos.reduce((acc, v) => acc + v.ctrPct * v.impressions, 0) / totalImpressions
                ).toFixed(2)
              )
            : 0);
        const totalReturning = totals?.returningViewers || csvVideos.reduce((acc, v) => acc + v.returningViewers, 0);
        const totalNew = totals?.newViewers || csvVideos.reduce((acc, v) => acc + v.newViewers, 0);
        const avgDurSec =
          totals?.avgViewDurationSec ||
          Math.round(
            csvVideos.reduce((acc, v) => acc + v.avgViewDurationSec, 0) / Math.max(csvVideos.length, 1)
          );
        const enrichedCsv = csvVideos.map((v) => ({
          ...v,
          avd: formatSecTs(v.avgViewDurationSec || 0),
          outlierScore: medianViews > 0 ? Number((v.views / medianViews).toFixed(1)) : null
        }));
        const shortsVids = enrichedCsv.filter((v) => v.format === 'Shorts');
        const longVids = enrichedCsv.filter((v) => v.format !== 'Shorts');
        const formatSplit = [
          longVids.length > 0
            ? {
                type: 'VIDEO_ON_DEMAND',
                label: 'Long-form Videos',
                views: longVids.reduce((a, v) => a + v.views, 0),
                sharePct: Math.round(
                  (longVids.reduce((a, v) => a + v.views, 0) / Math.max(totalViews, 1)) * 100
                ),
                watchHours: Number(longVids.reduce((a, v) => a + v.watchHours, 0).toFixed(1)),
                avdFormatted: formatSecTs(
                  Math.round(longVids.reduce((a, v) => a + v.avgViewDurationSec, 0) / longVids.length)
                ),
                retentionPct: Number(
                  (longVids.reduce((a, v) => a + (v.avgViewPct || 0), 0) / longVids.length).toFixed(1)
                ),
                subsGained: longVids.reduce((a, v) => a + v.subsGained, 0)
              }
            : null,
          shortsVids.length > 0
            ? {
                type: 'SHORTS',
                label: 'YouTube Shorts',
                views: shortsVids.reduce((a, v) => a + v.views, 0),
                sharePct: Math.round(
                  (shortsVids.reduce((a, v) => a + v.views, 0) / Math.max(totalViews, 1)) * 100
                ),
                watchHours: Number(shortsVids.reduce((a, v) => a + v.watchHours, 0).toFixed(1)),
                avdFormatted: formatSecTs(
                  Math.round(shortsVids.reduce((a, v) => a + v.avgViewDurationSec, 0) / shortsVids.length)
                ),
                retentionPct: Number(
                  (shortsVids.reduce((a, v) => a + (v.avgViewPct || 0), 0) / shortsVids.length).toFixed(1)
                ),
                subsGained: shortsVids.reduce((a, v) => a + v.subsGained, 0)
              }
            : null
        ].filter(Boolean);

        return sendJson(res, 200, {
          mode: 'Studio CSV',
          connected: true,
          csvOnly: true,
          range,
          rangeLabel: 'Imported YouTube Studio CSV',
          channelMedianViews: medianViews,
          channel: {
            title: 'Studio CSV Import',
            handle: 'Local CSV Dataset',
            medianViews
          },
          summary: {
            views: totalViews,
            watchHours: totalWatchHours,
            watchTimeHours: totalWatchHours,
            subscribersNet: totalSubs,
            subscribersGained: totalSubs,
            subscribersLost: 0,
            impressions: totalImpressions,
            ctr: weightedCtr > 0 ? `${weightedCtr.toFixed(1)}%` : 'Not available',
            ctrSource: 'Studio CSV',
            avdFormatted: formatSecTs(avgDurSec),
            returningViewers: totalReturning,
            newViewers: totalNew
          },
          daily: [],
          videos: enrichedCsv,
          formatSplit,
          launchRanking: computeLaunchRanking(enrichedCsv),
          growthQuadrants: analyzeGrowthQuadrants(enrichedCsv),
          bestPublishTimes: computeBestPublishTimes(enrichedCsv),
          trafficSources: [],
          geographies: [],
          devices: []
        });
      }
    }

    return handleLiveYouTubeRoute(
      `yt:analytics:${range}`,
      'youtubeAnalytics.channel',
      async (token, channel, recorder) => {
        const live = await fetchLiveAnalyticsPayload(token, range, recorder);
        const studioMap = getStudioMetricsMap(channel.channelId);
        const csvMap = new Map(listStudioCsvVideos(channel.channelId).map((c) => [c.videoId, c]));
        const csvTotals = getStudioCsvTotals(channel.channelId);
        const vphMap = computeTrueVphMap(channel.channelId);
        const chStudio = studioMap.__channel__ || null;

        const mergedVideos = (live.videos || []).map((v) => {
          const vid = v.videoId || v.id;
          const sm = studioMap[vid];
          const cv = csvMap.get(vid);
          const ctrPct = sm?.ctrPct || cv?.ctrPct || 0;
          const impressions = sm?.impressions || cv?.impressions || null;
          return {
            ...v,
            ctrPct,
            ctr: ctrPct > 0 ? `${ctrPct.toFixed(1)}%` : v.ctr,
            impressions,
            returningViewers: cv?.returningViewers ?? null,
            newViewers: cv?.newViewers ?? null,
            retentionPct: v.retentionPct ?? cv?.retentionPct ?? null,
            trueVph: vphMap[vid]?.vph ?? null
          };
        });

        const bestCtr = chStudio?.ctrPct || csvTotals?.ctrPct || 0;
        return {
          ...live,
          summary: {
            ...live.summary,
            ctr: bestCtr > 0 ? `${bestCtr.toFixed(1)}%` : live.summary.ctr,
            impressions: chStudio?.impressions ?? csvTotals?.impressions ?? null,
            returningViewers: csvTotals?.returningViewers ?? null,
            newViewers: csvTotals?.newViewers ?? null,
            ctrSource: chStudio?.ctrPct ? 'Studio Sync' : csvTotals?.ctrPct ? 'Studio CSV' : 'API Limit'
          },
          videos: mergedVideos,
          launchRanking: computeLaunchRanking(mergedVideos),
          growthQuadrants: analyzeGrowthQuadrants(mergedVideos),
          bestPublishTimes: computeBestPublishTimes(mergedVideos)
        };
      },
      {
        range,
        channel: {},
        summary: {},
        daily: [],
        videos: [],
        formatSplit: [],
        launchRanking: null,
        growthQuadrants: null,
        bestPublishTimes: null,
        trafficSources: [],
        geographies: [],
        devices: []
      }
    );
  }

  // 10. ANALYTICS DEPTH — Per-video Inspect (retention curve + real transcript drop-off diagnostics + Studio Sync CTR)
  if (req.method === 'GET' && url.pathname === '/api/youtube/video-inspect') {
    const videoId = String(url.searchParams.get('videoId') || '').trim();
    if (!videoId) {
      return sendJson(res, 400, { ok: false, error: 'Missing videoId.' });
    }
    return handleLiveYouTubeRoute(
      `yt:inspect:${videoId}`,
      'youtubeAnalytics.videoInspect',
      async (token, channel, recorder) => {
        const base = await fetchLiveVideoInspectPayload(token, videoId, recorder);
        const studioMetric = getStudioMetric(channel.channelId, videoId);
        const todayCached = getChannelCache(channel.channelId, 'yt:today');
        const vidMeta = (todayCached?.videos || []).find((v) => (v.videoId || v.id) === videoId);
        const transcript = await fetchRealYouTubeTranscript(videoId);
        const dropoffAnalysis = analyzeRetentionDropoffs({
          retentionCurve: base.retentionCurve || [],
          transcriptSegments: transcript.ok ? transcript.segments : [],
          durationSeconds: Number(vidMeta?.durationSeconds || 0)
        });
        return {
          ...base,
          impressionsCtr:
            studioMetric && studioMetric.ctrPct > 0
              ? `${studioMetric.ctrPct.toFixed(1)}% (Studio Sync)`
              : base.impressionsCtr,
          impressions:
            studioMetric && studioMetric.impressions > 0
              ? studioMetric.impressions
              : base.impressions,
          studioSyncedAt: studioMetric?.syncedAt || null,
          transcriptSource: transcript.ok ? transcript.source : 'unavailable',
          dropoffAnalysis
        };
      },
      {
        videoId,
        impressionsCtr: 'Not available via API',
        retentionCurve: [],
        trafficSources: [],
        dropoffAnalysis: null
      }
    );
  }

  // 11. COMMENTS (Keeps 403 message; sentiment badge per video; LLM question mining; draft replies only)
  if (req.method === 'GET' && url.pathname === '/api/youtube/comments') {
    return handleLiveYouTubeRoute(
      'yt:comments:v1',
      'youtube.commentThreads.list',
      async (token, channel, recorder) => {
        let videoCommentCounts = [];
        let totalComments = 0;
        try {
          const cachedVids = getChannelCache(channel.channelId, 'yt:videos:v1');
          const vPayload = cachedVids || (await fetchLiveVideosPayload(token, recorder));
          if (!cachedVids) setChannelCache(channel.channelId, 'yt:videos:v1', vPayload);
          const vids = Array.isArray(vPayload?.videos) ? vPayload.videos : [];
          videoCommentCounts = vids.map((v) => ({
            id: v.id,
            title: v.title,
            duration: v.duration,
            thumbnailUrl: v.thumbnailUrl,
            commentCount: Number(v.commentCount ?? v.commentsNum ?? 0),
            sentimentStatus: 'info',
            sentimentLabel: Number(v.commentCount ?? v.commentsNum ?? 0) > 0 ? 'Pending Scope' : 'No Comments'
          }));
          totalComments = videoCommentCounts.reduce((sum, v) => sum + v.commentCount, 0);
        } catch {
          // Keep 0 if videos lookup fails
        }

        try {
          const liveComments = await fetchLiveCommentsPayload(token, recorder);
          const comments = Array.isArray(liveComments.comments) ? liveComments.comments : [];
          saveChannelComments(channel.channelId, comments);
          const draftsMap = getCommentDraftsMap(channel.channelId);

          // Compute sentiment badge per video from real loaded comments
          const byVidSentiment = new Map();
          for (const c of comments) {
            if (!c.videoId) continue;
            const cur = byVidSentiment.get(c.videoId) || { pos: 0, crit: 0, total: 0 };
            cur.total += 1;
            if (c.sentiment === 'positive') cur.pos += 1;
            if (c.sentiment === 'critical') cur.crit += 1;
            byVidSentiment.set(c.videoId, cur);
          }

          videoCommentCounts = videoCommentCounts.map((v) => {
            const agg = byVidSentiment.get(v.id);
            if (!agg || agg.total === 0) {
              return {
                ...v,
                sentimentStatus: v.commentCount > 0 ? 'fix' : 'info',
                sentimentLabel: v.commentCount > 0 ? 'Neutral' : 'No Comments'
              };
            }
            if (agg.crit > agg.pos) {
              return { ...v, sentimentStatus: 'problem', sentimentLabel: 'Critical' };
            }
            if (agg.pos > 0) {
              return { ...v, sentimentStatus: 'good', sentimentLabel: 'Positive' };
            }
            return { ...v, sentimentStatus: 'fix', sentimentLabel: 'Neutral' };
          });

          const mined = getMinedQuestions(channel.channelId);
          return {
            ...liveComments,
            comments: comments.map((c) => ({
              ...c,
              draftReply: draftsMap[c.id] || c.defaultDrafts?.direct || ''
            })),
            totalComments,
            videoCommentCounts,
            minedQuestions: mined.questions
          };
        } catch (err) {
          const status = Number(err?.status || 403);
          const reason = String(err?.reason || 'insufficientPermissions');
          const detailReason = String(err?.detailReason || '');
          const message = String(err?.googleMessage || err?.message || 'YouTube API request failed.');
          const missingScope = Boolean(
            err?.missingScope ||
              status === 403 ||
              reason === 'insufficientPermissions' ||
              detailReason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'
          );
          return {
            comments: [],
            videos: videoCommentCounts,
            totalComments,
            videoCommentCounts,
            minedQuestions: [],
            error: {
              status,
              endpoint: err?.endpoint || 'youtube.commentThreads.list',
              reason,
              detailReason,
              message,
              missingScope
            }
          };
        }
      },
      {
        comments: [],
        videos: [],
        totalComments: 0,
        videoCommentCounts: [],
        minedQuestions: []
      }
    );
  }

  // 11a. LLM Question Mining on Loaded Viewer Comments
  if (req.method === 'POST' && url.pathname === '/api/youtube/comments/questions') {
    const { channelId } = await resolveActiveChannelContext(url);
    if (!channelId) {
      return sendJson(res, 401, { ok: false, error: 'Connect a channel first.' });
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const comments = Array.isArray(body.comments) ? body.comments.slice(0, 25) : [];
    if (comments.length === 0) {
      return sendJson(res, 400, { ok: false, error: 'No loaded viewer comments to mine.' });
    }

    const commentLines = comments
      .map((c, idx) => `${idx + 1}. [${c.videoTitle || 'Video'}] ${String(c.text || '').slice(0, 180)}`)
      .join('\n');

    const userPrompt = `Viewer comments on this channel:
${commentLines}

Task: Extract the top 3 questions viewers asked. Max 12 words per question.
Return ONLY a JSON array of 3 strings: ["Question 1?", "Question 2?", "Question 3?"].`;

    try {
      const llmRes = await callLlmProvider({ userPrompt, disableReasoning: true });
      let questions = [];
      try {
        const match = llmRes.content.match(/\[[\s\S]*\]/);
        if (match) {
          const arr = JSON.parse(match[0]);
          if (Array.isArray(arr)) {
            questions = arr.map((q) => String(q || '').trim()).filter(Boolean).slice(0, 5);
          }
        }
      } catch {
        // Fallback
      }
      if (questions.length === 0) {
        questions = comments
          .filter((c) => c.isQuestion)
          .map((c) => String(c.text || '').trim().slice(0, 90))
          .slice(0, 3);
      }
      saveMinedQuestions(channelId, questions, []);
      // Clear cached comments payload so next read includes minedQuestions
      setChannelCache(channelId, 'yt:comments:v1', null, 0);
      return sendJson(res, 200, { ok: true, questions });
    } catch (err) {
      return sendJson(res, Number(err?.status || 502), {
        ok: false,
        error: String(err?.message || 'Question mining failed.')
      });
    }
  }

  // 11b. Save Comment Reply Draft Locally (Never sent to YouTube)
  if (req.method === 'POST' && url.pathname === '/api/youtube/comments/draft') {
    const { channelId } = await resolveActiveChannelContext(url);
    const body = await readJsonBody(req).catch(() => ({}));
    const commentId = String(body.commentId || '').trim();
    const draftText = String(body.draftText || '').trim();
    if (channelId && commentId) {
      saveCommentDraft(channelId, commentId, draftText);
    }
    return sendJson(res, 200, { ok: true, commentId, draftText, draftOnly: true });
  }

  // 6d. Channel Videos (for Video SEO, Thumbnails, Studio)
  if (req.method === 'GET' && url.pathname === '/api/youtube/videos') {
    return handleLiveYouTubeRoute(
      'yt:videos:v1',
      'youtube.videos.list',
      (token, _ch, recorder) => fetchLiveVideosPayload(token, recorder),
      { videos: [] }
    );
  }

  // 6e. Live Chapters from Video Descriptions
  if (req.method === 'GET' && url.pathname === '/api/youtube/chapters') {
    const videoId = String(url.searchParams.get('videoId') || '').trim();
    return handleLiveYouTubeRoute(
      `yt:chapters:${videoId || 'default'}`,
      'youtube.videos.chapters',
      (token, _ch, recorder) => fetchLiveChaptersPayload(token, videoId, recorder),
      { videos: [], byVideo: {} }
    );
  }

  // 6f. Live Captions / Transcripts (Read-Only)
  if (req.method === 'GET' && url.pathname === '/api/youtube/transcripts') {
    const videoId = String(url.searchParams.get('videoId') || '').trim();
    return handleLiveYouTubeRoute(
      `yt:transcripts:${videoId || 'default'}`,
      'youtube.captions.list',
      (token, _ch, recorder) => fetchLiveTranscriptsPayload(token, videoId, recorder),
      { videos: [], byVideo: {} }
    );
  }

  // 7. Cache clear endpoint for Settings
  if (req.method === 'POST' && url.pathname === '/api/cache/clear') {
    const body = await readJsonBody(req).catch(() => ({}));
    clearChannelCache(body.channelId || null);
    return sendJson(res, 200, { cleared: true, entriesCached: countCachedEntries() });
  }

  if (
    (req.method === 'GET' || req.method === 'HEAD') &&
    !url.pathname.startsWith('/api/') &&
    url.pathname !== '/api' &&
    !url.pathname.startsWith('/auth/') &&
    url.pathname !== '/auth'
  ) {
    return serveStaticDist(req, res, url);
  }

  return sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`Youlyx production server bound strictly to http://${HOST}:${PORT}`);
  runStartupSnapshotsIfNeeded();
  if (SNAPSHOT_INTERVAL_MINUTES > 0) {
    const timer = setInterval(async () => {
      const activeChannels = listChannels().filter((c) => c.connected && !c.needsReconnect);
      for (const ch of activeChannels) {
        try {
          await runBatchedRichSnapshotsForChannel(ch.channelId);
        } catch {
          // Best-effort periodic snapshot
        }
      }
    }, SNAPSHOT_INTERVAL_MINUTES * 60 * 1000);
    timer.unref();
  }
});
