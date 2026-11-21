import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  READ_ONLY_SCOPES,
  fetchAuthenticatedChannel,
  fetchLiveTodayPayload,
  fetchLiveAnalyticsPayload,
  fetchLiveCommentsPayload,
  fetchLiveVideosPayload,
  fetchLiveChaptersPayload,
  fetchLiveTranscriptsPayload
} from './youtube-live.mjs';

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

const HOST = '127.0.0.1';
const PORT = Number(process.env.YOULYX_PORT || 4173);
const ALLOWED_ORIGIN = process.env.YOULYX_WEB_ORIGIN || `http://${HOST}:${PORT}`;
const DIST_DIR = path.resolve(rootDir, 'dist');
const TOKEN_FILE = path.join(__dirname, '.tokens.enc');

// Derive 32-byte key for AES-256-GCM encryption of OAuth tokens at rest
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

function readStoredTokens() {
  if (!fs.existsSync(TOKEN_FILE)) return null;
  try {
    return decryptObject(fs.readFileSync(TOKEN_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function writeStoredTokens(tokenData) {
  fs.writeFileSync(TOKEN_FILE, encryptObject(tokenData), { mode: 0o600 });
}

function deleteStoredTokens() {
  if (fs.existsSync(TOKEN_FILE)) {
    fs.unlinkSync(TOKEN_FILE);
  }
}

const SESSION_COOKIE_NAME = 'youlyx_session';
const CACHE_TTL_MS = 15 * 60 * 1000;

function parseCookies(req) {
  const out = {};
  const header = String(req.headers?.cookie || '');
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function safeEqualStrings(a, b) {
  if (!a || !b) return false;
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function getActiveSession(req) {
  const tokens = readStoredTokens();
  if (!tokens?.access_token || !tokens?.sessionId) return null;
  const cookies = parseCookies(req);
  if (!safeEqualStrings(cookies[SESSION_COOKIE_NAME], tokens.sessionId)) return null;
  return tokens;
}

async function getValidAccessToken(req) {
  const session = getActiveSession(req);
  if (!session) return null;
  const expiresAt = Number(session.expires_at || 0);
  if (!expiresAt || expiresAt > Date.now() + 60_000) {
    return session.access_token;
  }
  const clientId = process.env.YOULYX_GOOGLE_CLIENT_ID || '';
  const clientSecret = process.env.YOULYX_GOOGLE_CLIENT_SECRET || '';
  if (!session.refresh_token || !clientId || !clientSecret) {
    if (expiresAt <= Date.now()) {
      throw new Error('OAuth session expired. Reconnect Google OAuth in Settings.');
    }
    return session.access_token;
  }

  const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refresh_token,
      grant_type: 'refresh_token'
    })
  });
  if (!refreshRes.ok) {
    throw new Error('OAuth session expired. Reconnect Google OAuth in Settings.');
  }
  const refreshed = await refreshRes.json();
  const nextSession = {
    ...session,
    access_token: refreshed.access_token || session.access_token,
    expires_at: Date.now() + Number(refreshed.expires_in || 3600) * 1000,
    updatedAt: new Date().toISOString()
  };
  writeStoredTokens(nextSession);
  return nextSession.access_token;
}

// Server-side 15-minute TTL cache & daily quota tracker
const responseCache = new Map();
const pkceSessions = new Map();
const demoPostedReplies = new Map();

function getCached(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs = CACHE_TTL_MS) {
  responseCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

function currentUtcDay() {
  return new Date().toISOString().slice(0, 10);
}

const quotaState = {
  day: currentUtcDay(),
  dailyLimit: Number(process.env.YOULYX_DAILY_QUOTA_LIMIT || 10000),
  usedUnits: 0,
  cacheHits: 0,
  cacheMisses: 0,
  resetAt: new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString(),
  recentCalls: []
};

function ensureQuotaDay() {
  const today = currentUtcDay();
  if (quotaState.day !== today) {
    quotaState.day = today;
    quotaState.usedUnits = 0;
    quotaState.cacheHits = 0;
    quotaState.cacheMisses = 0;
    quotaState.recentCalls = [];
    quotaState.resetAt = new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString();
  }
}

function recordQuota(endpoint, cost, cached, status = 'OK') {
  ensureQuotaDay();
  if (cached) {
    quotaState.cacheHits += 1;
  } else {
    quotaState.cacheMisses += 1;
    quotaState.usedUnits = Math.min(quotaState.dailyLimit, quotaState.usedUnits + cost);
  }
  quotaState.recentCalls.unshift({
    endpoint,
    cost: cached ? 0 : cost,
    cached,
    status,
    at: new Date().toISOString()
  });
  quotaState.recentCalls = quotaState.recentCalls.slice(0, 12);
}

function getQuotaSnapshot() {
  ensureQuotaDay();
  const remainingUnits = Math.max(0, quotaState.dailyLimit - quotaState.usedUnits);
  const percentUsed = Math.round((quotaState.usedUnits / Math.max(1, quotaState.dailyLimit)) * 100);
  const warning80 = percentUsed >= 80;
  return {
    ...quotaState,
    remainingUnits,
    percentUsed,
    warning80,
    warningMessage: warning80
      ? `YouTube quota is at ${percentUsed}% (${quotaState.usedUnits}/${quotaState.dailyLimit}) today.`
      : '',
    entriesCached: responseCache.size
  };
}

function getProviderStatus(req) {
  const session = getActiveSession(req);
  const hasYtOAuth = Boolean(process.env.YOULYX_GOOGLE_CLIENT_ID && process.env.YOULYX_GOOGLE_CLIENT_SECRET);
  const hasLlmKey = Boolean(process.env.YOULYX_LLM_API_KEY);
  const hasImageKey = Boolean(process.env.YOULYX_IMAGE_API_KEY);

  return {
    youtube: {
      id: 'youtube',
      name: 'YouTube Data & Analytics API',
      scope: 'Read-only analytics, comments, videos',
      connected: Boolean(session),
      oauthConfigured: hasYtOAuth,
      writeScopeGranted: false,
      channelId: session?.channel?.channelId || '',
      channelTitle: session?.channel?.channelTitle || '',
      channelHandle: session?.channel?.channelHandle || '',
      mode: session ? 'Live' : 'Demo'
    },
    llm: {
      id: 'llm',
      name: 'LLMProvider (Titles, Coach, Scripts, Replies)',
      provider: process.env.YOULYX_LLM_PROVIDER || 'gemini',
      model: process.env.YOULYX_LLM_MODEL || 'gemini-2.5-flash',
      connected: hasLlmKey,
      mode: hasLlmKey ? 'Live API' : 'Demo Mode'
    },
    image: {
      id: 'image',
      name: 'ImageProvider (Thumbnail Generator & Refiner)',
      provider: process.env.YOULYX_IMAGE_PROVIDER || 'gemini',
      model: process.env.YOULYX_IMAGE_MODEL || 'imagen-3.0-generate-002',
      connected: hasImageKey,
      mode: hasImageKey ? 'Live API' : 'Demo Mode'
    },
    keywords: {
      id: 'keywords',
      name: 'KeywordVolumeAdapter',
      connected: Boolean(process.env.YOULYX_KEYWORD_PROVIDER_URL),
      mode: process.env.YOULYX_KEYWORD_PROVIDER_URL ? 'Live Adapter' : 'Demo Mode'
    },
    outliers: {
      id: 'outliers',
      name: 'OutlierAndTrendingAdapter',
      connected: Boolean(process.env.YOULYX_OUTLIER_PROVIDER_URL),
      mode: process.env.YOULYX_OUTLIER_PROVIDER_URL ? 'Live Adapter' : 'Demo Mode'
    },
    social: {
      id: 'social',
      name: 'TikTokAndInstagramAdapter',
      connected: Boolean(process.env.YOULYX_SOCIAL_PROVIDER_URL),
      mode: process.env.YOULYX_SOCIAL_PROVIDER_URL ? 'Live Adapter' : 'Demo Mode'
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

function sendPlainText(res, status, message) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  });
  res.end(message);
}

function sendPlainAuthErrorPage(res, status, title, message) {
  const safeHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 48px auto; max-width: 520px; padding: 0 20px; color: #111827; line-height: 1.5; }
    h1 { font-size: 20px; margin-bottom: 8px; }
    p { font-size: 15px; color: #374151; margin-bottom: 20px; }
    a { font-size: 15px; color: #1d4ed8; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p>${message}</p>
  <a href="/?route=settings">Back to Settings</a>
</body>
</html>`;
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
  });
  res.end(safeHtml);
}

const STATIC_MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const BLOCKED_STATIC_ROOTS = new Set([
  'src',
  'server',
  'scripts',
  'node_modules',
  'chrome-extension',
  'package.json',
  'package-lock.json',
  'vite.config.js'
]);

function serveStaticDist(req, res, url) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(url.pathname || '/');
  } catch {
    return sendPlainText(res, 404, 'Not found');
  }

  if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
    return sendPlainText(res, 404, 'Not found');
  }

  const segments = decodedPath.split('/').filter(Boolean);
  if (
    segments.some((seg) => seg === '.' || seg === '..' || seg.startsWith('.')) ||
    (segments.length > 0 && BLOCKED_STATIC_ROOTS.has(segments[0]))
  ) {
    return sendPlainText(res, 404, 'Not found');
  }

  const relPath = segments.length === 0 ? 'index.html' : segments.join('/');
  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  const candidate = path.resolve(DIST_DIR, relPath);
  if (candidate !== indexHtmlPath && !candidate.startsWith(DIST_DIR + path.sep)) {
    return sendPlainText(res, 404, 'Not found');
  }

  if (relPath === 'index.html' && !fs.existsSync(candidate)) {
    return sendPlainText(res, 503, 'Production build missing. Run npm run build.');
  }

  let stat;
  try {
    stat = fs.statSync(candidate);
  } catch {
    return sendPlainText(res, 404, 'Not found');
  }
  if (!stat.isFile()) {
    return sendPlainText(res, 404, 'Not found');
  }

  const ext = path.extname(candidate).toLowerCase();
  const contentType = STATIC_MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl =
    ext === '.html'
      ? 'no-cache'
      : relPath.startsWith('assets/')
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=300';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': cacheControl
  });
  if (req.method === 'HEAD') {
    return res.end();
  }
  return fs.createReadStream(candidate).pipe(res);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  // Enforce strict CORS for browser requests
  const origin = req.headers.origin;
  if (origin && origin !== ALLOWED_ORIGIN) {
    return sendJson(res, 403, { error: 'Forbidden origin' });
  }

  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  const url = new URL(req.url, `http://${HOST}:${PORT}`);

  // 1. Health & Provider Status + Quota Meter
  if (req.method === 'GET' && url.pathname === '/api/status') {
    return sendJson(res, 200, {
      app: 'Youlyx',
      host: HOST,
      providers: getProviderStatus(req),
      quota: getQuotaSnapshot()
    });
  }

  function createOAuthAuthorizeUrl() {
    const state = crypto.randomBytes(16).toString('hex');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

    pkceSessions.set(state, {
      codeVerifier,
      createdAt: Date.now()
    });

    const clientId = process.env.YOULYX_GOOGLE_CLIENT_ID || '';
    const redirectUri =
      process.env.YOULYX_GOOGLE_REDIRECT_URI || `${ALLOWED_ORIGIN}/auth/callback`;

    if (!clientId) {
      return { configured: false, authUrl: '', redirectUri };
    }

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', READ_ONLY_SCOPES.join(' '));
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');
    return { configured: true, authUrl: authUrl.toString(), redirectUri };
  }

  // 2. OAuth 2.0 Read-Only PKCE + State Initiation (/auth/login & /api/auth/google/start)
  if (req.method === 'GET' && url.pathname === '/auth/login') {
    const flow = createOAuthAuthorizeUrl();
    if (!flow.configured) {
      res.writeHead(302, { Location: `${ALLOWED_ORIGIN}/?route=settings&auth=missing_config` });
      return res.end();
    }
    res.writeHead(302, { Location: flow.authUrl });
    return res.end();
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/google/start') {
    const flow = createOAuthAuthorizeUrl();
    return sendJson(res, 200, {
      configured: flow.configured,
      authUrl: flow.configured ? '/auth/login' : '',
      requestedScopes: READ_ONLY_SCOPES,
      message: flow.configured
        ? 'Redirecting to Google OAuth (read-only)...'
        : 'Set YOULYX_GOOGLE_CLIENT_ID and YOULYX_GOOGLE_CLIENT_SECRET in .env to connect.'
    });
  }

  // 3. OAuth Callback with State + PKCE Verification + HttpOnly Session Cookie
  if (
    req.method === 'GET' &&
    (url.pathname === '/auth/callback' || url.pathname === '/api/auth/google/callback')
  ) {
    const state = url.searchParams.get('state') || '';
    const session = state ? pkceSessions.get(state) : null;
    if (state) pkceSessions.delete(state);

    const expired = !state || !session || Date.now() - session.createdAt > 10 * 60 * 1000;
    if (expired) {
      return sendPlainAuthErrorPage(
        res,
        400,
        'Sign-in rejected',
        'Missing, mismatched, or expired OAuth state. Return to Settings and try connecting again.'
      );
    }

    if (url.searchParams.get('error')) {
      res.writeHead(302, { Location: `${ALLOWED_ORIGIN}/?route=settings&auth=cancelled` });
      return res.end();
    }

    const code = url.searchParams.get('code') || '';
    if (!code) {
      return sendPlainAuthErrorPage(
        res,
        400,
        'Sign-in rejected',
        'Missing OAuth authorization code. Return to Settings and try connecting again.'
      );
    }

    const clientId = process.env.YOULYX_GOOGLE_CLIENT_ID || '';
    const clientSecret = process.env.YOULYX_GOOGLE_CLIENT_SECRET || '';
    const redirectUri =
      process.env.YOULYX_GOOGLE_REDIRECT_URI || `${ALLOWED_ORIGIN}/auth/callback`;

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          code_verifier: session.codeVerifier,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri
        })
      });
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        res.writeHead(302, { Location: `${ALLOWED_ORIGIN}/?route=settings&auth=error` });
        return res.end();
      }

      let channel = { channelId: '', channelTitle: 'Connected Channel', channelHandle: '@youtube', uploadsPlaylistId: '' };
      try {
        channel = await fetchAuthenticatedChannel(tokenJson.access_token, recordQuota);
      } catch {
        // Keep safe placeholder if channel metadata fetch failed
      }

      const sessionId = crypto.randomBytes(24).toString('hex');
      writeStoredTokens({
        sessionId,
        access_token: tokenJson.access_token,
        refresh_token: tokenJson.refresh_token || '',
        expires_at: Date.now() + Number(tokenJson.expires_in || 3600) * 1000,
        scope: tokenJson.scope || READ_ONLY_SCOPES.join(' '),
        channel,
        updatedAt: new Date().toISOString()
      });
      responseCache.clear();
      res.writeHead(302, {
        Location: `${ALLOWED_ORIGIN}/?route=settings&auth=connected`,
        'Set-Cookie': `${SESSION_COOKIE_NAME}=${sessionId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`
      });
      return res.end();
    } catch {
      res.writeHead(302, { Location: `${ALLOWED_ORIGIN}/?route=settings&auth=error` });
      return res.end();
    }
  }

  // 3b. Disconnect / Clear HttpOnly Session & Server Tokens
  if (
    req.method === 'POST' &&
    (url.pathname === '/auth/logout' || url.pathname === '/api/auth/disconnect')
  ) {
    deleteStoredTokens();
    responseCache.clear();
    return sendJson(
      res,
      200,
      { ok: true, connected: false, message: 'Disconnected Google OAuth.' },
      {
        'Set-Cookie': `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
      }
    );
  }

  // 4. Server-Side LLMProvider Proxy (Titles, Coach, Scripts, Comment Replies, Daily Ideas)
  if (req.method === 'POST' && url.pathname === '/api/llm/generate') {
    const body = await readJsonBody(req).catch(() => ({}));
    const task = String(body.task || 'coach');
    const llmMode = body.mode === 'deep' ? 'deep' : 'fast';
    const prompt = String(body.prompt || '').slice(0, 2000);
    const context = body.context && typeof body.context === 'object' ? body.context : {};
    const demoMode = Boolean(body.demoMode);
    const kw = String(context.keyword || '').trim().toLowerCase();
    const seed = Number(context.seed || 0);
    const voiceKey = context.voice ? `:v=${String(context.voice).trim().toLowerCase()}` : '';
    const commentKey = context.commentId ? `:c=${String(context.commentId).trim()}` : '';
    const cacheKey = `llm:${task}:${llmMode}:${prompt}${kw ? `:kw=${kw}` : ''}${voiceKey}${commentKey}${seed ? `:s=${seed}` : ''}`;

    const cachedLlm = getCached(cacheKey);
    if (cachedLlm) {
      recordQuota(`llm.${task}`, 0, true);
      return sendJson(res, 200, { ...cachedLlm, cached: true });
    }

    const apiKey = process.env.YOULYX_LLM_API_KEY;
    const fastModel = process.env.YOULYX_LLM_MODEL || 'gemini-2.5-flash';
    const deepModel = process.env.YOULYX_LLM_DEEP_MODEL || 'gemini-2.5-pro';
    const model = llmMode === 'deep' ? deepModel : fastModel;

    if (apiKey && !demoMode) {
      try {
        const ctxSummary = context.handle
          ? `Channel ${context.handle}: Score ${context.score ?? 86}, 7d views ${context.views7d || '174.2K'}, subs ${context.subsDelta7d || '+1,140'}, CTR ${context.ctr || '6.4%'}, AVD ${context.avd || '07:42'}, VPH ${context.vph || 418}. Videos: ${(context.videos || []).map((v) => `${v.title} (${v.views}, ${v.status})`).join('; ')}.`
          : 'Channel @creatorlab (AI & tech education): Score 86, 7d views 174.2K, +1,140 subs, 6.4% CTR, 07:42 AVD, 418 VPH.';

        if (task === 'titles') {
          const titlePrompt = `Youlyx AI Title Studio. ${ctxSummary}
Generate exactly 10 high-CTR YouTube titles for topic "${prompt}"${kw ? ` targeting keyword "${kw}"` : ''}.
Rules:
- Keep acronyms and proper nouns uppercase/properly cased (MCP, AI, LLM, API, M4, Claude, Cursor). Never write "Mcp" or "Ai".
- Weave the target concept naturally once per title; never paste the raw keyword string verbatim if it sounds robotic.
- Keep every title <= 64 characters. Mix angles: How-To, Curiosity, Benchmark, Contrarian.
Return ONLY a JSON array of 10 objects: [{"title":"...","angle":"How-To|Curiosity|Benchmark|Contrarian"}].`;
          const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const resp = await fetch(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: titlePrompt }] }]
            })
          });
          if (resp.ok) {
            const data = await resp.json();
            const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const validAngles = ['How-To', 'Curiosity', 'Benchmark', 'Contrarian'];
            let parsed = [];
            try {
              const jsonMatch = rawText.match(/\[[\s\S]*\]/);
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
              // Fall through to line extraction
            }
            if (!parsed.length) {
              parsed = rawText
                .split('\n')
                .map((l) => l.replace(/^[-*•\d.)\s"]+/, '').replace(/"$/, '').trim())
                .filter(Boolean)
                .map((t, idx) => ({ title: t.slice(0, 90), angle: validAngles[idx % 4] }));
            }
            if (parsed.length > 0) {
              const fallback = buildDemoTitles(prompt, context);
              const seen = new Set(parsed.map((p) => p.title.toLowerCase()));
              for (const fb of fallback.titles) {
                if (parsed.length >= 10) break;
                if (!seen.has(fb.title.toLowerCase())) {
                  parsed.push(fb);
                  seen.add(fb.title.toLowerCase());
                }
              }
              const titles = parsed.slice(0, 10);
              const payload = {
                mode: 'Live API',
                llmMode,
                model,
                headline: `10 AI titles for "${prompt}"`,
                titles,
                bullets: titles.slice(0, 3).map((t) => t.title),
                nextRoute: 'video-seo',
                nextLabel: 'Use in Video SEO →',
                text: titles.map((t) => t.title).join(' | ')
              };
              setCached(cacheKey, payload);
              recordQuota('llm.titles', 5, false);
              return sendJson(res, 200, payload);
            }
          }
        } else if (task === 'comment_reply') {
          const voice = ['direct', 'friendly', 'concise'].includes(String(context.voice))
            ? String(context.voice)
            : 'direct';
          const voiceGuide = {
            direct: 'Direct & Practical: crisp, builder-to-builder answer with concrete next step or repo pointer.',
            friendly: 'Friendly Builder: warm, appreciative, encouraging creator tone while staying helpful.',
            concise: 'Short & Crisp: ultra-tight 1-sentence answer under 18 words.'
          }[voice];
          const toneLabel = {
            direct: 'Direct & Practical',
            friendly: 'Friendly Builder',
            concise: 'Short & Crisp'
          }[voice];
          const replyPrompt = `You are @creatorlab replying to a YouTube comment on "${String(context.videoTitle || 'your video')}".
Tone: ${voiceGuide}
Viewer (${String(context.author || '@viewer')}): "${prompt}"
Rules:
- Max 2 short sentences (under 36 words total).
- Sound like a real AI/dev educator, never robotic.
- No markdown, no quotes, no hashtags.
Return ONLY the reply text.`;
          const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const resp = await fetch(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: replyPrompt }] }]
            })
          });
          if (resp.ok) {
            const data = await resp.json();
            const reply = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '')
              .replace(/^["'\s]+|["'\s]+$/g, '')
              .slice(0, 480);
            if (reply) {
              const payload = {
                mode: 'Live API',
                llmMode,
                model,
                voice,
                toneLabel,
                reply,
                text: reply
              };
              setCached(cacheKey, payload);
              recordQuota('llm.comment_reply', 3, false);
              return sendJson(res, 200, payload);
            }
          }
        } else {
          const brevityRule =
            llmMode === 'deep'
              ? 'Provide 5 concise diagnostic bullets (max 12 words per bullet) and 1 headline.'
              : 'Provide 3 crisp action bullets (max 12 words per bullet) and 1 headline.';
          const fullPrompt = `Youlyx AI Coach (${llmMode.toUpperCase()} mode). ${ctxSummary}\n${brevityRule}\nUser request: ${prompt}`;

          const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const resp = await fetch(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: fullPrompt }] }]
            })
          });
          if (resp.ok) {
            const data = await resp.json();
            const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const lines = text
              .split('\n')
              .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
              .filter(Boolean);
            const headline = lines[0] || `AI Coach (${llmMode === 'deep' ? 'Deep' : 'Fast'})`;
            const bullets = (lines.length > 1 ? lines.slice(1) : [text]).slice(0, llmMode === 'deep' ? 6 : 3);
            const payload = {
              mode: 'Live API',
              llmMode,
              model,
              headline,
              bullets,
              nextRoute: 'video-seo',
              nextLabel: 'Open Video SEO →',
              text
            };
            setCached(cacheKey, payload);
            recordQuota(`llm.${task}`, llmMode === 'deep' ? 10 : 5, false);
            return sendJson(res, 200, payload);
          }
        }
      } catch {
        // Fallback cleanly to Demo Mode
      }
    }

    const demoReply = buildDemoLlmReply(task, prompt, llmMode, context);
    const fallbackPayload = {
      mode: 'Demo Mode',
      llmMode,
      model: `${model} (Demo Fallback)`,
      ...demoReply
    };
    setCached(cacheKey, fallbackPayload);
    recordQuota(`llm.${task} (demo)`, 0, false);
    return sendJson(res, 200, fallbackPayload);
  }

  // 5. Server-Side ImageProvider Proxy (Thumbnail generation & iteration)
  if (req.method === 'POST' && url.pathname === '/api/image/generate') {
    const body = await readJsonBody(req).catch(() => ({}));
    const prompt = String(body.prompt || 'AI coding workflow thumbnail').slice(0, 500);
    const title = String(body.title || prompt).slice(0, 120);
    const styleId = ['tech-contrast', 'split-proof', 'face-metric', 'minimal-bold'].includes(body.styleId)
      ? body.styleId
      : 'tech-contrast';
    const mode = body.mode === 'refine' ? 'refine' : 'generate';
    const instruction = String(body.instruction || '').slice(0, 300);
    const hookText = String(body.hookText || '').slice(0, 40);
    const iteration = Number(body.iteration || 1);
    const adjustments = body.adjustments && typeof body.adjustments === 'object' ? body.adjustments : {};
    const demoMode = Boolean(body.demoMode);
    const adjKey = JSON.stringify({
      contrastBoost: Number(adjustments.contrastBoost || 0),
      faceZoom: Number(adjustments.faceZoom || 0),
      textScale: Number(adjustments.textScale || 0),
      declutter: Number(adjustments.declutter || 0)
    });
    const cacheKey = `img:${mode}:${styleId}:${prompt}:${hookText}:${instruction}:${iteration}:${adjKey}`;

    const cachedImg = getCached(cacheKey);
    if (cachedImg) {
      recordQuota(mode === 'refine' ? 'image.refine' : 'image.generate', 0, true);
      return sendJson(res, 200, { ...cachedImg, cached: true });
    }

    const imageKey = process.env.YOULYX_IMAGE_API_KEY;
    const imageModel = process.env.YOULYX_IMAGE_MODEL || 'imagen-3.0-generate-002';
    const demoData = buildDemoThumbnailPayload({
      prompt,
      title,
      hookText,
      styleId,
      mode,
      instruction,
      iteration,
      adjustments
    });

    if (imageKey && !demoMode) {
      try {
        const imagenPrompt = instruction
          ? `YouTube 16:9 high-CTR thumbnail for "${title}". Visual style ${styleId}. Edit: ${instruction}.`
          : `YouTube 16:9 high-CTR thumbnail for "${title}". Visual style ${styleId}. Bold high contrast, minimal clutter.`;
        const imgUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imageModel)}:predict?key=${encodeURIComponent(imageKey)}`;
        const imgRes = await fetch(imgUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instances: [{ prompt: imagenPrompt }],
            parameters: { sampleCount: 1, aspectRatio: '16:9' }
          })
        });
        if (imgRes.ok) {
          const imgJson = await imgRes.json();
          const b64 = imgJson?.predictions?.[0]?.bytesBase64Encoded;
          const mime = imgJson?.predictions?.[0]?.mimeType || 'image/png';
          if (b64) {
            const livePayload = {
              ...demoData,
              mode: 'Live API',
              model: imageModel,
              imageUrl: `data:${mime};base64,${b64}`,
              generatedAt: new Date().toISOString()
            };
            setCached(cacheKey, livePayload);
            recordQuota(mode === 'refine' ? 'image.refine' : 'image.generate', 5, false);
            return sendJson(res, 200, livePayload);
          }
        }
      } catch {
        // Fallback cleanly to Demo Mode
      }
    }

    const payload = {
      ...demoData,
      mode: imageKey && !demoMode ? 'Live API' : 'Demo Mode',
      model: imageModel,
      generatedAt: new Date().toISOString()
    };
    setCached(cacheKey, payload);
    recordQuota(mode === 'refine' ? 'image.refine (demo)' : 'image.generate (demo)', 0, false);
    return sendJson(res, 200, payload);
  }

  // 6. Shared Read-Only Live/Demo Handler (server decides from valid OAuth token; ignores client mode query param)
  async function handleReadOnlyYouTubeRoute(cacheBaseKey, endpointLabel, buildDemo, fetchLive) {
    const session = getActiveSession(req);
    if (!session) {
      const demoCacheKey = `${cacheBaseKey}:demo`;
      const cachedDemo = getCached(demoCacheKey);
      if (cachedDemo) {
        recordQuota(endpointLabel, 0, true);
        return sendJson(res, 200, { ...cachedDemo, mode: 'Demo', cached: true });
      }
      const demoPayload = { ...buildDemo(), mode: 'Demo' };
      setCached(demoCacheKey, demoPayload);
      recordQuota(`${endpointLabel} (demo)`, 0, false);
      return sendJson(res, 200, demoPayload);
    }

    let token;
    try {
      token = await getValidAccessToken(req);
    } catch (err) {
      const reason = String(err?.message || '').replace(/\s+/g, ' ').trim();
      return sendJson(res, 200, {
        ...buildDemo(),
        mode: 'Demo',
        fallbackNotice: reason && reason.length <= 72
          ? reason
          : 'OAuth session invalid — showing Demo data.'
      });
    }

    if (!token) {
      return sendJson(res, 200, { ...buildDemo(), mode: 'Demo' });
    }

    const liveCacheKey = `${cacheBaseKey}:live`;
    const cachedLive = getCached(liveCacheKey);
    if (cachedLive) {
      recordQuota(endpointLabel, 0, true);
      return sendJson(res, 200, { ...cachedLive, mode: 'Live', cached: true });
    }

    ensureQuotaDay();
    if (quotaState.usedUnits >= quotaState.dailyLimit) {
      return sendJson(res, 200, {
        ...buildDemo(),
        mode: 'Demo',
        fallbackNotice: 'Daily YouTube quota limit reached — showing Demo data.'
      });
    }

    try {
      const livePayload = { ...(await fetchLive(token, session)), mode: 'Live' };
      setCached(liveCacheKey, livePayload);
      return sendJson(res, 200, livePayload);
    } catch (err) {
      const reason = String(err?.message || '').replace(/\s+/g, ' ').trim();
      const shortNotice = reason && reason.length <= 72
        ? `${reason} Showing Demo data.`
        : 'Live YouTube API unavailable — showing Demo data.';
      return sendJson(res, 200, {
        ...buildDemo(),
        mode: 'Demo',
        fallbackNotice: shortNotice
      });
    }
  }

  // 6a. Today Dashboard Endpoint
  if (req.method === 'GET' && url.pathname === '/api/youtube/today') {
    const buildDemoToday = () => ({
      mode: 'Demo',
      channelScore: {
        score: 86,
        delta: '+4 vs 7d',
        verdict: 'Strong Momentum'
      },
      vph: {
        current: 418,
        baseline: 302,
        deltaPercent: '+38%',
        activeVideo: 'I Replaced My Coding Workflow With Local AI Agents',
        hourlyPoints: [290, 315, 340, 328, 365, 390, 418]
      },
      rankedActions: [
        {
          id: 'act-title',
          rank: 1,
          status: 'fix',
          verdictText: 'CTR 3.4% (-2.8%)',
          title: 'Fix title on "MCP Server Guide"',
          actionLabel: 'Apply AI Title',
          targetRoute: 'video-seo',
          fixedTitle: 'Build an MCP Server in 10 Minutes (Zero Boilerplate)'
        },
        {
          id: 'act-comments',
          rank: 2,
          status: 'fix',
          verdictText: '8 Unanswered',
          title: 'Reply to 8 high-intent viewer comments',
          actionLabel: 'Reply Now',
          targetRoute: 'comments'
        },
        {
          id: 'act-post',
          rank: 3,
          status: 'good',
          verdictText: 'Peak Window',
          title: 'Post Shorts clip Thu 2:00 PM EST',
          actionLabel: 'Schedule Clip',
          targetRoute: 'scheduler'
        }
      ],
      alerts: [
        {
          id: 'al-spike',
          type: 'Outlier Spike',
          status: 'good',
          badge: '10.9× Outlier Spike',
          text: '"Local AI Agents" hit 418 VPH (+38% vs baseline).',
          actionLabel: 'Clip into 2 Shorts',
          actionId: 'today-alert-spike',
          targetRoute: 'studio'
        },
        {
          id: 'al-drop',
          type: 'Sudden Drop',
          status: 'fix',
          badge: 'CTR Drop -1.8%',
          text: '"MCP Server Guide" CTR slipped to 3.4% in 24h.',
          actionLabel: 'Swap Thumbnail',
          actionId: 'today-alert-drop',
          targetRoute: 'thumbnails'
        },
        {
          id: 'al-risk',
          type: 'Demonetisation Risk',
          status: 'good',
          badge: '0 Ad Risks',
          text: 'All 24 published videos pass ad-safety checks.',
          actionLabel: 'Scan Draft SEO',
          actionId: 'today-alert-risk',
          targetRoute: 'video-seo'
        }
      ],
      kpis: [
        {
          id: 'kpi-views',
          eyebrow: 'VIEWS (7D)',
          metric: '174.2K',
          verdict: { status: 'good', text: '+24.8% vs 7d' },
          title: '36.1K above your 4-week average.',
          points: [18, 22, 20, 25, 28, 29, 32],
          actionLabel: 'Open Analytics',
          targetRoute: 'analytics',
          details: 'Long-form: 128.4K (74%) · Shorts: 45.8K (26%)'
        },
        {
          id: 'kpi-subs',
          eyebrow: 'SUBSCRIBERS (7D)',
          metric: '+1,140',
          verdict: { status: 'good', text: '+18.2% vs 7d' },
          title: 'Total channel subscribers: 41,280.',
          points: [110, 135, 142, 160, 175, 198, 220],
          actionLabel: 'Top Converters',
          targetRoute: 'subscribers',
          details: 'Top converter: "Local AI Agents" (+490 subs)'
        },
        {
          id: 'kpi-ctr',
          eyebrow: 'IMPRESSION CTR (7D)',
          metric: '6.4%',
          verdict: { status: 'good', text: '+0.9% vs 7d' },
          title: 'Above AI/Tech benchmark (5.2%).',
          points: [5.4, 5.6, 5.5, 5.9, 6.1, 6.2, 6.4],
          actionLabel: 'Test Titles',
          targetRoute: 'titles',
          details: 'Browse Features CTR: 7.1% · Suggested CTR: 5.3%'
        },
        {
          id: 'kpi-avd',
          eyebrow: 'AVG VIEW DURATION',
          metric: '07:42',
          verdict: { status: 'fix', text: '-14s vs 7d' },
          title: '54.8% average retention across 14m videos.',
          points: [485, 478, 472, 468, 465, 460, 462],
          actionLabel: 'Fix Hook Beat',
          targetRoute: 'scripts',
          details: 'First 30s retention: 76% · Mid-video dip at 04:15'
        }
      ],
      weeklyGoals: [
        {
          id: 'goal-uploads',
          eyebrow: 'WEEKLY UPLOADS GOAL',
          metric: '2 / 3',
          percent: 67,
          verdict: { status: 'fix', text: '1 Upload Left' },
          title: '1 Long-form + 1 Short published this week.',
          actionLabel: 'Pick Next Idea',
          targetRoute: 'ideas',
          details: 'Target cadence: 2 Long-form + 1 Short per week'
        },
        {
          id: 'goal-ctr',
          eyebrow: 'WEEKLY CTR GOAL',
          metric: '6.4% / 6.0%',
          percent: 100,
          verdict: { status: 'good', text: 'Goal Hit' },
          title: 'Beating target by +0.4% across 1.9M impressions.',
          actionLabel: 'View A/B Winner',
          targetRoute: 'ab-tests',
          details: 'Winning variant: Terminal Split-Screen (+1.4% lift)'
        },
        {
          id: 'goal-subs',
          eyebrow: 'WEEKLY SUBS GOAL',
          metric: '1,140 / 1,500',
          percent: 76,
          verdict: { status: 'good', text: '76% On Track' },
          title: '360 subscribers needed by Sunday 11:59 PM.',
          actionLabel: 'Boost End Screens',
          targetRoute: 'video-seo',
          details: 'Current daily run-rate: +163 subs/day'
        }
      ]
    });

    return handleReadOnlyYouTubeRoute(
      'yt:today',
      'youtubeAnalytics.today',
      buildDemoToday,
      (token, session) => fetchLiveTodayPayload(token, session.channel, recordQuota)
    );
  }

  // 6b. Channel Analytics, Subscribers & Earnings endpoint
  if (req.method === 'GET' && url.pathname === '/api/youtube/analytics') {
    const rawRange = String(url.searchParams.get('range') || '28d').toLowerCase();
    const range = ['7d', '28d', '90d', '365d'].includes(rawRange) ? rawRange : '28d';
    return handleReadOnlyYouTubeRoute(
      `yt:analytics:${range}`,
      'youtubeAnalytics.channel',
      () => buildChannelAnalyticsPayload(range, false),
      (token) => fetchLiveAnalyticsPayload(token, range, recordQuota, buildChannelAnalyticsPayload)
    );
  }

  // 6c. Comments Inbox & Demo Reply endpoints (Read-Only Live Mode never posts live comments)
  if (req.method === 'GET' && url.pathname === '/api/youtube/comments') {
    return handleReadOnlyYouTubeRoute(
      'yt:comments:v1',
      'youtube.commentThreads.list',
      () => buildCommentsInboxPayload(false, demoPostedReplies),
      (token) => fetchLiveCommentsPayload(token, recordQuota)
    );
  }

  if (req.method === 'POST' && url.pathname === '/api/youtube/comments/reply') {
    const body = await readJsonBody(req).catch(() => ({}));
    const commentId = String(body.commentId || '').trim();
    const replyText = String(body.replyText || '').trim().slice(0, 500);
    if (!commentId || !replyText) {
      return sendJson(res, 400, { ok: false, error: 'Missing commentId or replyText.' });
    }

    const reply = { author: '@creatorlab', text: replyText, postedAt: 'Just now' };
    demoPostedReplies.set(commentId, reply);
    responseCache.delete('yt:comments:v1:demo');
    responseCache.delete('yt:comments:v1:live');
    recordQuota('youtube.comments.reply (demo)', 0, false);
    return sendJson(res, 200, {
      ok: true,
      mode: 'Demo',
      readOnlyLiveMode: true,
      commentId,
      reply,
      message: 'Reply saved in Demo Mode (Live Mode is read-only).'
    });
  }

  // 6d. Channel Videos (for Video SEO)
  if (req.method === 'GET' && url.pathname === '/api/youtube/videos') {
    return handleReadOnlyYouTubeRoute(
      'yt:videos:v1',
      'youtube.videos.list',
      () => ({ mode: 'Demo', videos: null }),
      (token) => fetchLiveVideosPayload(token, recordQuota)
    );
  }

  // 6e. Live Chapters from Video Descriptions
  if (req.method === 'GET' && url.pathname === '/api/youtube/chapters') {
    const videoId = String(url.searchParams.get('videoId') || '').trim();
    return handleReadOnlyYouTubeRoute(
      `yt:chapters:${videoId || 'default'}`,
      'youtube.videos.chapters',
      () => ({ mode: 'Demo', videos: null, byVideo: null }),
      (token) => fetchLiveChaptersPayload(token, videoId, recordQuota)
    );
  }

  // 6f. Live Captions / Transcripts (Read-Only)
  if (req.method === 'GET' && url.pathname === '/api/youtube/transcripts') {
    const videoId = String(url.searchParams.get('videoId') || '').trim();
    return handleReadOnlyYouTubeRoute(
      `yt:transcripts:${videoId || 'default'}`,
      'youtube.captions.list',
      () => ({ mode: 'Demo', videos: null, byVideo: null }),
      (token) => fetchLiveTranscriptsPayload(token, videoId, recordQuota)
    );
  }

  // 7. Cache clear endpoint for Settings
  if (req.method === 'POST' && url.pathname === '/api/cache/clear') {
    responseCache.clear();
    return sendJson(res, 200, { cleared: true, entriesCached: 0 });
  }

  // 8. Video SEO Draft Save (Demo-only; Live Mode is read-only)
  if (req.method === 'POST' && url.pathname === '/api/youtube/video/update') {
    const body = await readJsonBody(req).catch(() => ({}));
    const videoId = String(body.videoId || '').trim();
    if (!videoId) {
      return sendJson(res, 400, { ok: false, error: 'Missing videoId.' });
    }

    recordQuota('youtube.videos.update (demo)', 0, false);
    return sendJson(res, 200, {
      ok: true,
      mode: 'Demo',
      readOnlyLiveMode: true,
      videoId,
      updatedAt: new Date().toISOString(),
      message: 'Draft saved in Demo Mode (Live Mode is read-only).'
    });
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

function buildDemoLlmReply(task, prompt, mode, context = {}) {
  const q = String(prompt || '').toLowerCase();
  const handle = context.handle || '@creatorlab';
  const score = context.score ?? 86;
  const views7d = context.views7d || '174.2K';
  const subsDelta = context.subsDelta7d || '+1,140';
  const ctr = context.ctr || '6.4%';
  const avd = context.avd || '07:42';
  const vph = context.vph ?? 418;
  const isDeep = mode === 'deep';

  if (task === 'daily-ideas') {
    const headline = `Generated 3 fresh ${handle} ideas around ${vph} VPH momentum`;
    const bullets = [
      'Double down on local AI agent benchmarks (218K proven format).',
      'Repackage MCP setup into a focused 10-minute build guide.',
      'Publish one 55s Shorts benchmark clip before Thursday 2 PM.'
    ];
    return { headline, bullets, nextRoute: 'ideas', nextLabel: 'View Daily Ideas →', text: bullets.join(' ') };
  }

  if (task === 'titles') {
    return buildDemoTitles(prompt, context);
  }

  if (task === 'comment_reply') {
    return buildDemoCommentReply(prompt, context);
  }

  if (/audit|health|overview/.test(q)) {
    const headline = `${handle} Channel Audit · Score ${score}/100 (${views7d} views/7d)`;
    const fastBullets = [
      `Velocity is strong at ${vph} VPH (+38%), driven by Local AI Agents.`,
      `Fix "MCP Server Guide" title and thumbnail to lift 3.4% CTR.`,
      `Ship "Claude Code Workflow Rules" draft to hit 3/3 weekly uploads.`
    ];
    const deepBullets = [
      ...fastBullets,
      `Average CTR (${ctr}) beats 5.2% niche benchmark; Browse leads Suggested.`,
      `Hold 04:15 retention by previewing benchmark proof in first 15s.`,
      `Add end-screen links to convert ${subsDelta} weekly subs faster.`
    ];
    const bullets = isDeep ? deepBullets : fastBullets;
    return { headline, bullets, nextRoute: 'video-seo', nextLabel: 'Fix MCP Guide in SEO →', text: bullets.join(' ') };
  }

  if (/flop|drop|ctr|mcp/.test(q)) {
    const headline = `Flop Diagnosis · "MCP Server Guide" (18.4K views · 3.4% CTR)`;
    const fastBullets = [
      'Title "MCP Server Guide" is too broad and lacks concrete payoff.',
      'Missing end screen and pinned comment cut session watch time.',
      'Re-title to "Build an MCP Server in 10 Minutes (Zero Boilerplate)".'
    ];
    const deepBullets = [
      ...fastBullets,
      'Compare vs "Local AI Coding Agents" (218K views, 7.2% CTR).',
      'Front-load exact keyword "mcp server tutorial" within first 40 characters.',
      'Swap thumbnail hook text to 3 high-contrast words: "MCP IN 10M".'
    ];
    const bullets = isDeep ? deepBullets : fastBullets;
    return { headline, bullets, nextRoute: 'video-seo', nextLabel: 'Open Video SEO Fix →', text: bullets.join(' ') };
  }

  if (/4-week|plan|roadmap|schedule/.test(q)) {
    const headline = `4-Week Growth Plan · Target 50K Subs (${subsDelta}/wk pace)`;
    const fastBullets = [
      'Week 1–2: Ship Claude Code Rules + MCP Server 10-Min rebuild.',
      'Week 3–4: Launch Ollama vs Qwen local coding agent benchmark.',
      'Post Long-form Tue/Thu 2 PM EST plus 1 Shorts clip weekly.'
    ];
    const deepBullets = [
      'Week 1: Publish "Claude Code Workflow Rules" + fix MCP Server Guide.',
      'Week 2: Ship "Build an MCP Server in 10 Minutes" with starter repo.',
      'Week 3: Benchmark "Local AI Coding Agents" on M4 Max hardware.',
      'Week 4: Release "Zero-Cost Autonomous Coding Agent" + 2 Shorts teasers.',
      `Target ${ctr} -> 7.0% CTR and lift AVD from ${avd} to 08:30.`
    ];
    const bullets = isDeep ? deepBullets : fastBullets;
    return { headline, bullets, nextRoute: 'ideas', nextLabel: 'Explore Daily Ideas →', text: bullets.join(' ') };
  }

  if (/competitor|rival|similar/.test(q)) {
    const headline = `Competitor Gap · Beat @devstackdaily & @buildwithsam`;
    const fastBullets = [
      'Top rivals average 1.1K VPH with 10-minute hands-on builds.',
      'Pair zero-cost local tooling claims with live terminal proof.',
      'Post Tue/Thu 2 PM EST to catch US developer browse peaks.'
    ];
    const deepBullets = [
      ...fastBullets,
      'Your "Local AI Coding Agents" (218K) already matches top rival multipliers.',
      'Target low-competition keywords like "mcp server python tutorial" (92 score).'
    ];
    const bullets = isDeep ? deepBullets : fastBullets;
    return { headline, bullets, nextRoute: 'competitors', nextLabel: 'Open Competitors →', text: bullets.join(' ') };
  }

  const topic = String(prompt || '').trim().slice(0, 48) || 'your next upload';
  const headline = `${isDeep ? 'Deep' : 'Fast'} Strategy · "${topic}"`;
  const fastBullets = [
    `Ground "${topic}" in your ${vph} VPH local-AI proof format.`,
    `Front-load the search keyword and promise a measurable 10-minute win.`,
    `Show the finished benchmark in the first 12 seconds to hold ${avd} AVD.`
  ];
  const deepBullets = [
    ...fastBullets,
    `Benchmark title clarity against your 7.2% CTR winner before publishing.`,
    `Attach custom thumbnail, 00:00 chapters, and pinned repo link at launch.`
  ];
  const bullets = isDeep ? deepBullets : fastBullets;
  return { headline, bullets, nextRoute: 'keywords', nextLabel: 'Check in Keywords →', text: bullets.join(' ') };
}

const SERVER_TITLE_CASE_MAP = {
  mcp: 'MCP',
  ai: 'AI',
  llm: 'LLM',
  llms: 'LLMs',
  api: 'API',
  apis: 'APIs',
  m4: 'M4',
  m3: 'M3',
  m2: 'M2',
  m1: 'M1',
  ctr: 'CTR',
  seo: 'SEO',
  vph: 'VPH',
  pr: 'PR',
  prs: 'PRs',
  cli: 'CLI',
  ide: 'IDE',
  rag: 'RAG',
  sql: 'SQL',
  db: 'DB',
  ui: 'UI',
  ux: 'UX',
  json: 'JSON',
  sdk: 'SDK',
  gpu: 'GPU',
  gpus: 'GPUs',
  vram: 'VRAM',
  ram: 'RAM',
  cpu: 'CPU',
  rest: 'REST',
  http: 'HTTP',
  https: 'HTTPS',
  claude: 'Claude',
  'claude.md': 'CLAUDE.md',
  cursor: 'Cursor',
  ollama: 'Ollama',
  qwen: 'Qwen',
  gemini: 'Gemini',
  openai: 'OpenAI',
  github: 'GitHub',
  postgres: 'Postgres',
  python: 'Python',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  mac: 'Mac',
  youtube: 'YouTube'
};

const SERVER_TITLE_MINOR_WORDS = new Set(['in', 'to', 'for', 'of', 'on', 'a', 'an', 'the', 'with', 'vs', 'and', 'or', 'at', 'by']);

function formatTitleTermServer(raw = '') {
  const words = String(raw || '').trim().split(/\s+/).filter(Boolean);
  return words
    .map((word, idx) => {
      const m = word.match(/^([^a-zA-Z0-9.]*)([a-zA-Z0-9.]+)([^a-zA-Z0-9.]*)$/);
      if (!m) return word;
      const [, pre, core, post] = m;
      const low = core.toLowerCase();
      if (SERVER_TITLE_CASE_MAP[low]) {
        return `${pre}${SERVER_TITLE_CASE_MAP[low]}${post}`;
      }
      if (idx > 0 && SERVER_TITLE_MINOR_WORDS.has(low)) {
        return `${pre}${low}${post}`;
      }
      return `${pre}${low.charAt(0).toUpperCase()}${low.slice(1)}${post}`;
    })
    .join(' ');
}

function extractNaturalSubjectServer(topic = '', keyword = '') {
  const source = String(keyword || topic || 'MCP Server').trim();
  const stripped = source
    .replace(/^(how to|guide to)\s+/i, '')
    .replace(/\b(tutorial|guide|explained|course|setup guide|walkthrough)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return formatTitleTermServer(stripped || source);
}

function buildDemoTitles(prompt, context = {}) {
  const rawTopic = String(prompt || 'MCP Server Tutorial').trim();
  const topic = formatTitleTermServer(rawTopic.replace(/\s+/g, ' ').slice(0, 48) || 'MCP Server');
  const kw = String(context.keyword || '').trim().replace(/\s+/g, ' ');
  const seed = Math.max(0, Number(context.seed || 0));
  const norm = `${topic} ${kw}`.toLowerCase();

  const presets = {
    'mcp server tutorial': [
      { title: 'Build an MCP Server in 10 Minutes (Zero Boilerplate)', angle: 'How-To' },
      { title: 'Connect AI Agents to Any Tool With One MCP Server', angle: 'How-To' },
      { title: 'Stop Hardcoding Tools — Build This MCP Server Instead', angle: 'Contrarian' },
      { title: 'Why Every AI Engineer Is Switching to MCP Servers', angle: 'Curiosity' },
      { title: 'I Tested 5 MCP Server Frameworks — Only 1 Was Fast', angle: 'Benchmark' },
      { title: 'Run a Local MCP Server for Postgres & Git in 8 Min', angle: 'How-To' },
      { title: 'Most MCP Server Builds Miss This Security Flaw', angle: 'Curiosity' },
      { title: 'REST APIs vs MCP Servers: Real Agent Latency Test', angle: 'Benchmark' },
      { title: 'One MCP Server Replaced 14 Fragile Glue Scripts', angle: 'Curiosity' },
      { title: "Don't Build Another AI Tool Until You See MCP", angle: 'Contrarian' }
    ],
    'local ai coding agents': [
      { title: 'I Replaced Cloud Copilots With Local AI Coding Agents', angle: 'Curiosity' },
      { title: 'Run Local AI Coding Agents Free in 10 Minutes', angle: 'How-To' },
      { title: 'I Tested 7 Local AI Coding Agents on Real Bug Fixes', angle: 'Benchmark' },
      { title: 'Stop Paying for Coding Tokens — Run Local AI Agents', angle: 'Contrarian' },
      { title: 'Why Local AI Coding Agents Finally Beat Cloud APIs', angle: 'Curiosity' },
      { title: 'Build an Offline AI Coding Agent on Your Laptop', angle: 'How-To' },
      { title: 'Local AI Agents vs Cursor: 24-Hour Repo Test', angle: 'Benchmark' },
      { title: 'The Exact Local AI Coding Stack I Use Every Day', angle: 'How-To' },
      { title: 'Cloud Coding Agents Are Overkill for 80% of Repos', angle: 'Contrarian' },
      { title: 'My $0 Local AI Agent Shipped 4 PRs Overnight', angle: 'Curiosity' }
    ],
    'claude code workflow': [
      { title: '5 Claude Code Rules That Cut My Bugs by 60%', angle: 'Benchmark' },
      { title: 'My Production Claude Code Workflow (Subagents + Tests)', angle: 'How-To' },
      { title: 'Stop Prompting Blindly — Fix Your Claude Code Flow', angle: 'Contrarian' },
      { title: 'How This Claude Code Setup Saves 4 Hours Per Sprint', angle: 'Curiosity' },
      { title: 'Claude Code vs Cursor: Real Repo Refactor Test', angle: 'Benchmark' },
      { title: 'The 12-Line CLAUDE.md That Fixed My AI Workflow', angle: 'How-To' },
      { title: 'Why Most Claude Code Setups Waste 50% of Context', angle: 'Curiosity' },
      { title: 'Ship Parallel Subagents With Claude Code in 8 Min', angle: 'How-To' },
      { title: 'I Replaced Manual Code Reviews With Claude Rules', angle: 'Curiosity' },
      { title: 'You Are Using Claude Code Wrong (Fix in 5 Minutes)', angle: 'Contrarian' }
    ],
    'm4 mac': [
      { title: 'M4 Mac Local LLM Benchmark: 7 Models Tested', angle: 'Benchmark' },
      { title: 'Run Fast Local AI on an M4 Mac ($0 API Bill)', angle: 'How-To' },
      { title: 'Why M4 Unified Memory Crushes Cloud Agent Latency', angle: 'Curiosity' },
      { title: 'Stop Renting GPUs — My M4 Mac Local LLM Setup', angle: 'Contrarian' },
      { title: '16GB vs 64GB M4 Mac: Real Local LLM Speed Test', angle: 'Benchmark' },
      { title: 'Best Local Coding Models for M4 Mac (2026 Tested)', angle: 'Benchmark' },
      { title: 'How I Cut My AI Bill to $0 Using an M4 Mac', angle: 'Curiosity' },
      { title: 'M4 Mac LLM Setup: Quantization & Context Guide', angle: 'How-To' },
      { title: 'Most M4 Mac AI Benchmarks Test the Wrong Metric', angle: 'Contrarian' },
      { title: 'Can an M4 Mac Replace Cloud Models for Daily Code?', angle: 'Curiosity' }
    ]
  };

  let matched = null;
  if (seed === 0) {
    if (norm.includes('mcp')) matched = presets['mcp server tutorial'];
    else if (norm.includes('local') && norm.includes('agent')) matched = presets['local ai coding agents'];
    else if (norm.includes('claude code')) matched = presets['claude code workflow'];
    else if (norm.includes('m4 mac')) matched = presets['m4 mac'];
  }

  let titles;
  if (matched) {
    titles = matched;
  } else {
    const focus = extractNaturalSubjectServer(topic, kw).slice(0, 28);
    const pool = [
      { title: `Build a Clean ${focus} in 10 Minutes (Zero Fluff)`, angle: 'How-To' },
      { title: `I Tested 5 ${focus} Setups — Only 1 Held Up`, angle: 'Benchmark' },
      { title: `Stop Overcomplicating ${focus} — Use This Stack`, angle: 'Contrarian' },
      { title: `Why Top Engineers Are Switching to ${focus}`, angle: 'Curiosity' },
      { title: `${focus} vs Old Workflows: 24-Hour Speed Test`, angle: 'Benchmark' },
      { title: `How I Cut Latency 60% With ${focus}`, angle: 'How-To' },
      { title: `7 Hidden ${focus} Mistakes Costing You Hours`, angle: 'Curiosity' },
      { title: `You Don't Need Paid APIs for ${focus} Anymore`, angle: 'Contrarian' },
      { title: `The Exact ${focus} Stack I Run in Production`, angle: 'How-To' },
      { title: `I Replaced My Old Stack With ${focus} (Results)`, angle: 'Curiosity' },
      { title: `${focus} Benchmark: 100 Real Tasks Compared`, angle: 'Benchmark' },
      { title: `Most ${focus} Builds Skip This Critical Step`, angle: 'Contrarian' },
      { title: `Zero-Boilerplate ${focus} Setup for Solo Builders`, angle: 'How-To' },
      { title: `Can ${focus} Replace Cloud Tools? Tested`, angle: 'Curiosity' }
    ];
    const offset = (seed * 3) % pool.length;
    titles = Array.from({ length: 10 }, (_, idx) => {
      const item = pool[(idx + offset) % pool.length];
      return { title: item.title.slice(0, 64), angle: item.angle };
    });
  }

  return {
    headline: `10 AI titles for "${topic}"`,
    titles,
    bullets: titles.slice(0, 3).map((t) => t.title),
    nextRoute: 'video-seo',
    nextLabel: 'Use in Video SEO →',
    text: titles.map((t) => t.title).join(' | ')
  };
}

function escapeXml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function deriveServerHookText(prompt, hookText) {
  const custom = String(hookText || '').trim();
  if (custom) return custom.slice(0, 22).toUpperCase();
  const stop = new Set(['how', 'to', 'the', 'a', 'an', 'in', 'with', 'for', 'my', 'your', 'and', 'of', 'on', 'build', 'using']);
  const words = String(prompt || 'LOCAL AI AGENT')
    .replace(/[^a-zA-Z0-9+$×\-\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !stop.has(w.toLowerCase()));
  const picked = (words.length ? words : ['LOCAL', 'AI', 'AGENT']).slice(0, 3);
  return picked.join(' ').toUpperCase();
}

function buildDemoThumbnailPayload({
  prompt,
  title,
  hookText,
  styleId = 'tech-contrast',
  mode = 'generate',
  instruction = '',
  iteration = 1,
  adjustments = {}
}) {
  const hook = deriveServerHookText(title || prompt, hookText);
  const inst = String(instruction || '').toLowerCase();
  const adj = {
    contrastBoost: Number(adjustments.contrastBoost || 0) + (/contrast|pop|bright|glow/.test(inst) ? 1 : 0),
    faceZoom: Number(adjustments.faceZoom || 0) + (/face|zoom|closer|crop/.test(inst) ? 1 : 0),
    textScale: Number(adjustments.textScale || 0) + (/text|bigger|font|title/.test(inst) ? 1 : 0),
    declutter: Number(adjustments.declutter || 0) + (/clean|declutter|simple|minimal/.test(inst) ? 1 : 0)
  };

  const presets = {
    'tech-contrast': { bg1: '#0b1020', bg2: '#1e1b4b', accent: '#34d399', sub: '#a5b4fc', badge: 'ZERO COST' },
    'split-proof': { bg1: '#0f172a', bg2: '#1e3a8a', accent: '#fbbf24', sub: '#38bdf8', badge: '10X FASTER' },
    'face-metric': { bg1: '#18181b', bg2: '#312e81', accent: '#fb7185', sub: '#a5b4fc', badge: '+38% VPH' },
    'minimal-bold': { bg1: '#111827', bg2: '#1f2937', accent: '#a5b4fc', sub: '#34d399', badge: 'IN 10 MIN' }
  };
  const pal = presets[styleId] || presets['tech-contrast'];

  const baseScores = {
    'tech-contrast': { contrast: 84, face: 74, textSize: 82, clutter: 79 },
    'split-proof': { contrast: 82, face: 69, textSize: 78, clutter: 72 },
    'face-metric': { contrast: 79, face: 86, textSize: 76, clutter: 77 },
    'minimal-bold': { contrast: 88, face: 66, textSize: 87, clutter: 90 }
  }[styleId] || { contrast: 82, face: 74, textSize: 80, clutter: 78 };

  const clampScore = (n) => Math.max(40, Math.min(99, Math.round(n)));
  const contrast = clampScore(baseScores.contrast + adj.contrastBoost * 7 + (mode === 'refine' ? 2 : 0));
  const face = clampScore(baseScores.face + adj.faceZoom * 9);
  const textSize = clampScore(baseScores.textSize + adj.textScale * 8);
  const clutter = clampScore(baseScores.clutter + adj.declutter * 9);
  const overall = clampScore(contrast * 0.3 + face * 0.25 + textSize * 0.25 + clutter * 0.2);
  const estCtr = Number((4.4 + (overall - 60) * 0.08).toFixed(1));

  const fixBank = [
    { key: 'contrast', metric: 'Contrast', threshold: 88, fixText: 'Boost edge rim light so hook text pops on mobile.', refineKey: 'contrastBoost' },
    { key: 'face', metric: 'Face / Focus', threshold: 86, fixText: 'Zoom subject focal point 20% closer on right third.', refineKey: 'faceZoom' },
    { key: 'textSize', metric: 'Text Size', threshold: 88, fixText: 'Enlarge hook words to 18% frame height for sidebar clarity.', refineKey: 'textScale' },
    { key: 'clutter', metric: 'Clutter', threshold: 88, fixText: 'Remove secondary badges behind main terminal visual.', refineKey: 'declutter' }
  ];
  const scoreMap = { contrast, face, textSize, clutter };
  const fixes = [...fixBank]
    .sort((a, b) => scoreMap[a.key] - scoreMap[b.key])
    .slice(0, 3)
    .map((item, idx) => ({
      id: `fix-${idx + 1}`,
      metric: item.metric,
      score: scoreMap[item.key],
      fixText: item.fixText,
      refineKey: item.refineKey
    }));

  const faceScale = (1 + Math.min(adj.faceZoom, 3) * 0.08).toFixed(2);
  const fontSize = Math.min(138, 108 + adj.textScale * 10);
  const bgOpacity = Math.max(0.08, 0.32 - adj.declutter * 0.08).toFixed(2);
  const glowOpacity = Math.min(0.95, 0.45 + adj.contrastBoost * 0.16).toFixed(2);
  const lines = hook.split(' ');
  const line1 = lines.slice(0, Math.ceil(lines.length / 2)).join(' ');
  const line2 = lines.slice(Math.ceil(lines.length / 2)).join(' ');
  const showChips = adj.declutter < 2;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
    <defs>
      <linearGradient id="gBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${pal.bg1}" />
        <stop offset="100%" stop-color="${pal.bg2}" />
      </linearGradient>
      <radialGradient id="gGlow" cx="0.78" cy="0.46" r="0.46">
        <stop offset="0%" stop-color="${pal.accent}" stop-opacity="${glowOpacity}" />
        <stop offset="100%" stop-color="${pal.bg1}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="1280" height="720" fill="url(#gBg)" />
    <rect width="1280" height="720" fill="url(#gGlow)" />
    ${styleId === 'split-proof' ? `<rect x="640" y="0" width="640" height="720" fill="#090d16" fill-opacity="0.55" /><line x1="640" y1="36" x2="640" y2="684" stroke="${pal.accent}" stroke-width="4" stroke-dasharray="12 10" />` : ''}
    ${showChips ? `<g opacity="${bgOpacity}" stroke="${pal.sub}" stroke-width="2"><rect x="760" y="88" width="440" height="540" rx="24" fill="#0f172a" fill-opacity="0.7" /><line x1="796" y1="154" x2="1140" y2="154" /><line x1="796" y1="214" x2="1080" y2="214" /></g>` : ''}
    <g transform="translate(960 390) scale(${faceScale}) translate(-960 -390)">
      <circle cx="960" cy="295" r="108" fill="#1f2937" stroke="${pal.accent}" stroke-width="6" />
      <path d="M790 615 C790 485 1130 485 1130 615 Z" fill="#1e293b" stroke="${pal.sub}" stroke-width="5" />
      <circle cx="924" cy="285" r="11" fill="#f3f4f6" />
      <circle cx="996" cy="285" r="11" fill="#f3f4f6" />
      <path d="M926 334 Q960 364 994 334" fill="none" stroke="${pal.accent}" stroke-width="7" stroke-linecap="round" />
    </g>
    <rect x="68" y="68" width="218" height="52" rx="26" fill="${pal.accent}" />
    <text x="177" y="103" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="800" font-size="24" fill="#0f172a">${escapeXml(pal.badge)}</text>
    <text x="68" y="328" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="800" font-size="${fontSize}" letter-spacing="-2" fill="#ffffff">${escapeXml(line1)}</text>
    ${line2 ? `<text x="68" y="${328 + Math.round(fontSize * 1.05)}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="800" font-size="${fontSize}" letter-spacing="-2" fill="${pal.accent}">${escapeXml(line2)}</text>` : ''}
    <text x="68" y="646" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="600" font-size="26" fill="${pal.sub}">YOULYX STUDIO · V${iteration}</text>
  </svg>`;

  return {
    prompt,
    hookText: hook,
    styleId,
    adjustments: adj,
    imageUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    scores: { overall, contrast, face, textSize, clutter },
    estCtr,
    fixes
  };
}

function buildChannelAnalyticsPayload(range = '28d', isLive = false) {
  const presets = {
    '7d': {
      label: 'Last 7 days',
      views: 174200,
      viewsDelta: '+24.8% vs 7d',
      watchTimeHours: 20120,
      watchDelta: '+21.4% vs 7d',
      subscribersNet: 1140,
      subscribersGained: 1290,
      subscribersLost: 150,
      subsDelta: '+18.2% vs 7d',
      ctr: 6.4,
      ctrDelta: '+0.9% vs 7d',
      avgViewDurationLabel: '07:42',
      avdDelta: '-14s vs 7d',
      retentionPct: 54.8,
      retentionDelta: '-1.2% vs 7d',
      estimatedRevenue: 1385,
      revenueDelta: '+22.4% vs 7d',
      blendedRpm: 7.95,
      scale: 0.27,
      labels: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7', 'Today'],
      viewsSeries: [16200, 19400, 18100, 21900, 23400, 22800, 25100, 27300],
      watchSeries: [1890, 2240, 2090, 2520, 2690, 2630, 2890, 3170],
      subsSeries: [98, 124, 118, 146, 159, 152, 168, 175],
      ctrSeries: [5.4, 5.7, 5.6, 6.0, 6.1, 6.2, 6.3, 6.4],
      retentionSeries: [56.2, 55.9, 55.4, 55.1, 54.9, 54.7, 54.6, 54.8],
      revenueSeries: [129, 154, 144, 174, 186, 181, 199, 218]
    },
    '28d': {
      label: 'Last 28 days',
      views: 642800,
      viewsDelta: '+19.6% vs 28d',
      watchTimeHours: 74600,
      watchDelta: '+17.2% vs 28d',
      subscribersNet: 4320,
      subscribersGained: 4890,
      subscribersLost: 570,
      subsDelta: '+15.4% vs 28d',
      ctr: 6.3,
      ctrDelta: '+0.7% vs 28d',
      avgViewDurationLabel: '07:49',
      avdDelta: '+18s vs 28d',
      retentionPct: 54.8,
      retentionDelta: '+1.6% vs 28d',
      estimatedRevenue: 4860,
      revenueDelta: '+18.9% vs 28d',
      blendedRpm: 7.56,
      scale: 1,
      labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'],
      viewsSeries: [134000, 151300, 167600, 189900],
      watchSeries: [15550, 17570, 19450, 22030],
      subsSeries: [855, 1005, 1155, 1305],
      ctrSeries: [5.7, 6.0, 6.2, 6.3],
      retentionSeries: [53.2, 54.0, 54.6, 54.8],
      revenueSeries: [1013, 1143, 1267, 1437]
    },
    '90d': {
      label: 'Last 90 days',
      views: 1840000,
      viewsDelta: '+31.2% vs 90d',
      watchTimeHours: 214500,
      watchDelta: '+28.5% vs 90d',
      subscribersNet: 12650,
      subscribersGained: 14180,
      subscribersLost: 1530,
      subsDelta: '+24.1% vs 90d',
      ctr: 6.1,
      ctrDelta: '+0.8% vs 90d',
      avgViewDurationLabel: '07:38',
      avdDelta: '+26s vs 90d',
      retentionPct: 53.9,
      retentionDelta: '+2.4% vs 90d',
      estimatedRevenue: 13920,
      revenueDelta: '+29.4% vs 90d',
      blendedRpm: 7.57,
      scale: 2.86,
      labels: ['D10', 'D20', 'D30', 'D45', 'D60', 'D70', 'D80', 'D90'],
      viewsSeries: [172000, 189000, 204000, 219000, 238000, 256000, 271000, 291000],
      watchSeries: [20050, 22030, 23780, 25530, 27740, 29840, 31590, 33940],
      subsSeries: [1120, 1260, 1390, 1510, 1640, 1790, 1910, 2030],
      ctrSeries: [5.3, 5.5, 5.7, 5.8, 5.9, 6.0, 6.0, 6.1],
      retentionSeries: [51.4, 51.9, 52.4, 52.9, 53.2, 53.5, 53.7, 53.9],
      revenueSeries: [1301, 1430, 1543, 1657, 1800, 1937, 2050, 2202]
    },
    '365d': {
      label: 'Last 365 days',
      views: 6180000,
      viewsDelta: '+64.0% YoY',
      watchTimeHours: 718000,
      watchDelta: '+58.2% YoY',
      subscribersNet: 34900,
      subscribersGained: 38900,
      subscribersLost: 4000,
      subsDelta: '+51.4% YoY',
      ctr: 5.9,
      ctrDelta: '+1.1% YoY',
      avgViewDurationLabel: '07:24',
      avdDelta: '+41s YoY',
      retentionPct: 52.6,
      retentionDelta: '+3.8% YoY',
      estimatedRevenue: 46840,
      revenueDelta: '+61.5% YoY',
      blendedRpm: 7.58,
      scale: 9.61,
      labels: ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'],
      viewsSeries: [290000, 335000, 360000, 395000, 428000, 465000, 510000, 558000, 612000, 684000, 745000, 798000],
      watchSeries: [33690, 38920, 41820, 45890, 49720, 54020, 59250, 64830, 71100, 79470, 86550, 92740],
      subsSeries: [1640, 1890, 2040, 2230, 2410, 2630, 2880, 3150, 3450, 3860, 4210, 4510],
      ctrSeries: [4.8, 5.0, 5.2, 5.3, 5.5, 5.6, 5.7, 5.8, 5.8, 5.9, 5.9, 5.9],
      retentionSeries: [48.8, 49.4, 49.9, 50.4, 51.0, 51.5, 51.9, 52.1, 52.3, 52.4, 52.5, 52.6],
      revenueSeries: [2198, 2539, 2729, 2994, 3244, 3524, 3865, 4229, 4639, 5184, 5647, 6048]
    }
  };

  const p = presets[range] || presets['28d'];

  const trafficSources = [
    {
      id: 'browse',
      name: 'Browse Features',
      sharePct: 42,
      views: Math.round(p.views * 0.42),
      ctr: Number((p.ctr + 0.8).toFixed(1)),
      retentionPct: 57.4
    },
    {
      id: 'search',
      name: 'YouTube Search',
      sharePct: 26,
      views: Math.round(p.views * 0.26),
      ctr: Number((p.ctr + 0.3).toFixed(1)),
      retentionPct: 61.2
    },
    {
      id: 'suggested',
      name: 'Suggested Videos',
      sharePct: 18,
      views: Math.round(p.views * 0.18),
      ctr: Number((p.ctr - 0.9).toFixed(1)),
      retentionPct: 49.6
    },
    {
      id: 'shorts',
      name: 'Shorts Feed',
      sharePct: 10,
      views: Math.round(p.views * 0.1),
      ctr: 4.9,
      retentionPct: 81.5
    },
    {
      id: 'external',
      name: 'External & Direct',
      sharePct: 4,
      views: Math.round(p.views * 0.04),
      ctr: 6.8,
      retentionPct: 53.0
    }
  ];

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const slots = ['6–9a', '9–12p', '12–3p', '3–6p', '6–9p', '9–12a'];
  const scoreMatrix = [
    [42, 58, 72, 78, 66, 38],
    [48, 69, 86, 89, 71, 41],
    [52, 74, 88, 84, 75, 46],
    [55, 79, 98, 94, 81, 49],
    [50, 71, 82, 79, 68, 44],
    [61, 85, 83, 74, 62, 39],
    [57, 77, 81, 76, 65, 42]
  ];
  const formatBySlot = ['Shorts', 'Long-form', 'Long-form', 'Long-form', 'Shorts', 'Shorts'];

  const buildMatrix = (boost = 0) =>
    days.map((day, dIdx) =>
      slots.map((slot, sIdx) => {
        const raw = Math.min(99, Math.max(25, scoreMatrix[dIdx][sIdx] + boost));
        const level = raw >= 88 ? 5 : raw >= 76 ? 4 : raw >= 64 ? 3 : raw >= 50 ? 2 : 1;
        const velocityLift = `+${Math.round((raw - 40) * 0.58)}%`;
        return {
          day,
          slot,
          dayIdx: dIdx,
          slotIdx: sIdx,
          score: raw,
          level,
          velocityLift,
          bestFormat: formatBySlot[sIdx]
        };
      })
    );

  const heatmapMatrix = buildMatrix(0);
  const subHeatmapMatrix = buildMatrix(-2);

  const baseVideos = [
    {
      id: 'vid-local-agents',
      seoVideoId: 'vid-local-agents',
      title: 'Local AI Coding Agents: I Replaced Cloud Copilots in 15 Min',
      targetKeyword: 'local ai coding agents',
      hookText: '100% LOCAL AI',
      format: 'Long-form',
      publishedAgo: '14 days ago',
      duration: '15:30',
      gradient: 'linear-gradient(135deg, #1e293b, #334155)',
      baseViews: 218000,
      baseWatchHours: 29200,
      ctr: 7.4,
      ctrDelta: '+2.2%',
      retentionPct: 58.6,
      avgViewDuration: '09:05',
      baseSubs: 1840,
      subsPer1k: 8.4,
      rpm: 11.4,
      verdict: 'good',
      verdictText: '10.9× Outlier',
      retentionPoints: [100, 81, 72, 66, 62, 58, 53, 45, 36],
      dipIndex: 2,
      dipNote: 'Strong 81% 30s hook; gentle step-down during local install at 04:00.',
      trafficSplit: [
        { label: 'Browse Features', pct: 48 },
        { label: 'YouTube Search', pct: 25 },
        { label: 'Suggested Videos', pct: 21 },
        { label: 'External', pct: 6 }
      ],
      avgWatchBeforeSub: '06:42',
      subSourceSplit: [
        { label: 'Video Watch Page', pct: 68 },
        { label: 'End Screen Subscribe', pct: 19 },
        { label: 'Channel Page', pct: 13 }
      ]
    },
    {
      id: 'vid-claude-subagents',
      seoVideoId: 'vid-claude-subagents',
      title: 'My Production Claude Code Workflow (Subagents + Tests)',
      targetKeyword: 'claude code workflow',
      hookText: 'PRO WORKFLOW',
      format: 'Long-form',
      publishedAgo: '9 days ago',
      duration: '14:05',
      gradient: 'linear-gradient(135deg, #3b0764, #6b21a8)',
      baseViews: 146000,
      baseWatchHours: 18400,
      ctr: 6.9,
      ctrDelta: '+1.7%',
      retentionPct: 56.2,
      avgViewDuration: '07:54',
      baseSubs: 1090,
      subsPer1k: 7.5,
      rpm: 10.8,
      verdict: 'good',
      verdictText: 'High RPM',
      retentionPoints: [100, 77, 68, 63, 59, 55, 49, 41, 33],
      dipIndex: 3,
      dipNote: 'Viewers rewatched subagent prompt handoff between 06:00 and 08:00.',
      trafficSplit: [
        { label: 'Browse Features', pct: 44 },
        { label: 'YouTube Search', pct: 29 },
        { label: 'Suggested Videos', pct: 22 },
        { label: 'External', pct: 5 }
      ],
      avgWatchBeforeSub: '05:48',
      subSourceSplit: [
        { label: 'Video Watch Page', pct: 64 },
        { label: 'End Screen Subscribe', pct: 23 },
        { label: 'Channel Page', pct: 13 }
      ]
    },
    {
      id: 'vid-cursor-rules',
      seoVideoId: 'vid-local-agents',
      title: '7 Cursor + MCP Rules That Cut Token Waste by 60%',
      targetKeyword: 'cursor mcp rules',
      hookText: '-60% TOKENS',
      format: 'Long-form',
      publishedAgo: '21 days ago',
      duration: '11:48',
      gradient: 'linear-gradient(135deg, #0f172a, #1e3a8a)',
      baseViews: 104000,
      baseWatchHours: 12100,
      ctr: 6.2,
      ctrDelta: '+1.0%',
      retentionPct: 54.1,
      avgViewDuration: '06:23',
      baseSubs: 680,
      subsPer1k: 6.5,
      rpm: 9.8,
      verdict: 'good',
      verdictText: 'Steady Search',
      retentionPoints: [100, 74, 65, 60, 56, 51, 46, 38, 29],
      dipIndex: 4,
      dipNote: 'Evergreen search traffic holds 61% retention past minute 6.',
      trafficSplit: [
        { label: 'YouTube Search', pct: 46 },
        { label: 'Browse Features', pct: 32 },
        { label: 'Suggested Videos', pct: 17 },
        { label: 'External', pct: 5 }
      ],
      avgWatchBeforeSub: '05:10',
      subSourceSplit: [
        { label: 'Video Watch Page', pct: 71 },
        { label: 'End Screen Subscribe', pct: 17 },
        { label: 'Channel Page', pct: 12 }
      ]
    },
    {
      id: 'vid-mcp-guide',
      seoVideoId: 'vid-mcp-guide',
      title: 'MCP Server Guide',
      targetKeyword: 'mcp server tutorial',
      hookText: 'MCP GUIDE',
      format: 'Long-form',
      publishedAgo: '5 days ago',
      duration: '12:18',
      gradient: 'linear-gradient(135deg, #1e1b4b, #312e81)',
      baseViews: 32400,
      baseWatchHours: 3680,
      ctr: 3.4,
      ctrDelta: '-1.8%',
      retentionPct: 48.2,
      avgViewDuration: '05:55',
      baseSubs: 190,
      subsPer1k: 5.9,
      rpm: 8.6,
      verdict: 'fix',
      verdictText: 'Fix Title / CTR',
      retentionPoints: [100, 68, 56, 44, 47, 45, 41, 34, 24],
      dipIndex: 3,
      dipNote: '12-point drop at 04:00 boilerplate walkthrough + low 3.4% browse CTR.',
      trafficSplit: [
        { label: 'YouTube Search', pct: 41 },
        { label: 'Browse Features', pct: 31 },
        { label: 'Suggested Videos', pct: 23 },
        { label: 'External', pct: 5 }
      ],
      avgWatchBeforeSub: '04:55',
      subSourceSplit: [
        { label: 'Video Watch Page', pct: 62 },
        { label: 'End Screen Subscribe', pct: 21 },
        { label: 'Channel Page', pct: 17 }
      ]
    },
    {
      id: 'vid-short-bench',
      seoVideoId: 'vid-local-agents',
      title: 'M4 Max Local LLM Speed Test in 45 Seconds',
      targetKeyword: 'm4 max local llm',
      hookText: '92 TOKENS/SEC',
      format: 'Shorts',
      publishedAgo: '6 days ago',
      duration: '0:48',
      gradient: 'linear-gradient(135deg, #064e3b, #047857)',
      baseViews: 94200,
      baseWatchHours: 1120,
      ctr: 5.1,
      ctrDelta: '+0.4%',
      retentionPct: 84.5,
      avgViewDuration: '0:41',
      baseSubs: 340,
      subsPer1k: 3.6,
      rpm: 0.09,
      verdict: 'good',
      verdictText: '84.5% Viewed',
      retentionPoints: [100, 95, 92, 89, 86, 84, 82, 80, 78],
      dipIndex: 1,
      dipNote: 'Strong loop replay pushed average percentage viewed above 84%.',
      trafficSplit: [
        { label: 'Shorts Feed', pct: 86 },
        { label: 'Channel Page', pct: 8 },
        { label: 'YouTube Search', pct: 4 },
        { label: 'External', pct: 2 }
      ],
      avgWatchBeforeSub: '0:39',
      subSourceSplit: [
        { label: 'Shorts Feed', pct: 82 },
        { label: 'Channel Page', pct: 12 },
        { label: 'Video Watch Page', pct: 6 }
      ]
    },
    {
      id: 'vid-short-mcp',
      seoVideoId: 'vid-mcp-guide',
      title: 'Why Every AI App Uses MCP Now (Explained Fast)',
      targetKeyword: 'what is mcp',
      hookText: 'WHY MCP WINS',
      format: 'Shorts',
      publishedAgo: '12 days ago',
      duration: '0:54',
      gradient: 'linear-gradient(135deg, #312e81, #4338ca)',
      baseViews: 48200,
      baseWatchHours: 610,
      ctr: 4.7,
      ctrDelta: '-0.2%',
      retentionPct: 78.2,
      avgViewDuration: '0:42',
      baseSubs: 180,
      subsPer1k: 3.7,
      rpm: 0.09,
      verdict: 'info',
      verdictText: 'Shorts Funnel',
      retentionPoints: [100, 91, 86, 82, 79, 76, 73, 70, 67],
      dipIndex: 2,
      dipNote: 'Top funnel discovery Short driving viewers to long-form MCP guide.',
      trafficSplit: [
        { label: 'Shorts Feed', pct: 82 },
        { label: 'YouTube Search', pct: 10 },
        { label: 'Channel Page', pct: 6 },
        { label: 'External', pct: 2 }
      ],
      avgWatchBeforeSub: '0:40',
      subSourceSplit: [
        { label: 'Shorts Feed', pct: 79 },
        { label: 'Channel Page', pct: 14 },
        { label: 'Video Watch Page', pct: 7 }
      ]
    }
  ];

  const videos = baseVideos.map((v) => {
    const views = Math.max(1200, Math.round(v.baseViews * p.scale));
    const watchTimeHours = Math.max(80, Math.round(v.baseWatchHours * p.scale));
    const subsGained = Math.max(24, Math.round(v.baseSubs * p.scale));
    const estRevenue = Math.round((views / 1000) * v.rpm);
    return {
      ...v,
      views,
      watchTimeHours,
      subsGained,
      estRevenue,
      estRevenueLow: Math.round(estRevenue * 0.84),
      estRevenueHigh: Math.round(estRevenue * 1.18)
    };
  });

  return {
    mode: isLive ? 'Live API' : 'Demo Mode',
    range,
    rangeLabel: p.label,
    channel: {
      handle: '@creatorlab',
      totalSubscribers: 41280,
      avgLongRpm: 10.2,
      avgShortsRpm: 0.09,
      benchmarkCtr: 5.2,
      benchmarkRetention: 49.0
    },
    summary: {
      views: p.views,
      viewsDelta: p.viewsDelta,
      watchTimeHours: p.watchTimeHours,
      watchDelta: p.watchDelta,
      subscribersNet: p.subscribersNet,
      subscribersGained: p.subscribersGained,
      subscribersLost: p.subscribersLost,
      subsDelta: p.subsDelta,
      ctr: p.ctr,
      ctrDelta: p.ctrDelta,
      avgViewDurationLabel: p.avgViewDurationLabel,
      avdDelta: p.avdDelta,
      retentionPct: p.retentionPct,
      retentionDelta: p.retentionDelta,
      estimatedRevenue: p.estimatedRevenue,
      revenueDelta: p.revenueDelta,
      blendedRpm: p.blendedRpm
    },
    trends: {
      labels: p.labels,
      views: p.viewsSeries,
      watchTime: p.watchSeries,
      subscribers: p.subsSeries,
      ctr: p.ctrSeries,
      retention: p.retentionSeries,
      revenue: p.revenueSeries
    },
    trafficSources,
    retentionCurve: {
      labels: ['0:00', '0:30', '2:00', '4:00', '6:00', '8:00', '10:00', '12:00', '14:00'],
      channel: [100, 76, 67, 58, 55, 51, 45, 38, 31],
      benchmark: [100, 68, 56, 48, 43, 39, 34, 28, 22],
      hook30s: 76,
      midHold: 58,
      endHold: 31,
      dipIndex: 3,
      note: '76% 30s hook beats 68% niche benchmark; slight dip at 04:00 setup.'
    },
    heatmap: {
      days,
      slots,
      matrix: heatmapMatrix,
      topSlots: [
        { day: 'Thu', slot: '12–3p', score: 98, velocityLift: '+34%', bestFormat: 'Long-form' },
        { day: 'Thu', slot: '3–6p', score: 94, velocityLift: '+31%', bestFormat: 'Long-form' },
        { day: 'Tue', slot: '3–6p', score: 89, velocityLift: '+28%', bestFormat: 'Long-form' }
      ]
    },
    videos,
    subscribers: {
      who: {
        returningPct: 38,
        newPct: 62,
        repeatLift: '2.8×',
        topPersona: 'AI Engineers & Builders',
        personaShare: 54,
        geographies: [
          { label: 'United States', pct: 44 },
          { label: 'United Kingdom', pct: 12 },
          { label: 'Germany', pct: 9 },
          { label: 'Canada', pct: 8 },
          { label: 'India', pct: 7 }
        ],
        ages: [
          { label: '25–34 yrs', pct: 46 },
          { label: '18–24 yrs', pct: 24 },
          { label: '35–44 yrs', pct: 21 },
          { label: '45+ yrs', pct: 9 }
        ],
        devices: [
          { label: 'Desktop / Web', pct: 63 },
          { label: 'Mobile App', pct: 29 },
          { label: 'TV / Tablet', pct: 8 }
        ],
        interests: ['Local LLMs', 'MCP Servers', 'Claude Code', 'TypeScript Agents', 'Dev Tooling']
      },
      when: {
        peakWindow: 'Thu 12–3p EST',
        peakMultiplier: '2.4×',
        first48hPct: 58,
        postPublishWindows: [
          { label: '0–24 hours', pct: 37 },
          { label: '24–48 hours', pct: 21 },
          { label: 'Days 3–7', pct: 24 },
          { label: 'Day 8+ Evergreen', pct: 18 }
        ],
        heatmap: {
          days,
          slots,
          matrix: subHeatmapMatrix,
          topSlots: [
            { day: 'Thu', slot: '12–3p', score: 96, velocityLift: '+32%', bestFormat: 'Long-form' },
            { day: 'Thu', slot: '3–6p', score: 92, velocityLift: '+30%', bestFormat: 'Long-form' },
            { day: 'Tue', slot: '3–6p', score: 87, velocityLift: '+27%', bestFormat: 'Long-form' }
          ]
        }
      },
      sources: [
        { label: 'Video Watch Page', pct: 64 },
        { label: 'Shorts Feed', pct: 17 },
        { label: 'End Screens & Pinned Links', pct: 11 },
        { label: 'Channel Page', pct: 8 }
      ]
    }
  };
}

function buildDemoCommentReply(prompt, context = {}) {
  const voice = ['direct', 'friendly', 'concise'].includes(String(context.voice))
    ? String(context.voice)
    : 'direct';
  const seed = Math.abs(Number(context.seed || 0));
  const rawAuthor = String(context.author || '').trim();
  const handle = rawAuthor ? (rawAuthor.startsWith('@') ? rawAuthor : `@${rawAuthor}`) : '';
  const text = String(prompt || '').toLowerCase();
  const topic = String(context.topic || '');
  const toneLabel = {
    direct: 'Direct & Practical',
    friendly: 'Friendly Builder',
    concise: 'Short & Crisp'
  }[voice];

  const inbox = buildCommentsInboxPayload(false, null);
  const matched = inbox.comments.find((c) => c.id === context.commentId);
  if (matched && matched.defaultDrafts?.[voice] && seed === 0) {
    const reply = matched.defaultDrafts[voice];
    return { voice, toneLabel, reply, text: reply };
  }

  let bank;
  if (/mcp|inspector|transport|stdio|port|docker/.test(text) || topic === 'MCP Setup') {
    bank = {
      direct: [
        `${handle} Use stdio transport in claude_desktop_config.json and run npx @modelcontextprotocol/inspector first to verify tool schemas.`,
        `${handle} Pin the absolute python/node binary path in your MCP config — GUI clients skip shell PATH overrides.`
      ],
      friendly: [
        `Great catch ${handle}! Try testing your server with MCP Inspector first — happy to drop the exact JSON snippet if you get stuck.`,
        `Appreciate you building along ${handle}! Using the full binary path usually clears that up fast.`
      ],
      concise: [
        `Test with MCP Inspector first and use absolute binary paths in config.`,
        `Switch to stdio transport and verify your tool schema via MCP Inspector.`
      ]
    };
  } else if (/m4|ram|quant|ollama|qwen|gpu|memory|benchmark/.test(text) || topic === 'Local LLMs') {
    bank = {
      direct: [
        `${handle} On 32GB unified memory, Qwen 2.5 Coder 14B Q4_K_M hits ~42 tok/s with a 16K context window.`,
        `${handle} Keep context capped at 16K and offload KV cache to Metal — zero swapping even with Docker running.`
      ],
      friendly: [
        `Thanks for testing it ${handle}! Qwen 14B Q4_K_M is the sweet spot on 32GB Macs — let me know what tok/s you see.`,
        `Awesome question ${handle}! Cap context at 16K and Metal handles the rest cleanly.`
      ],
      concise: [
        `Go with Qwen 14B Q4_K_M and cap context at 16K for smooth Metal speeds.`,
        `14B Q4_K_M fits cleanly in 32GB with room left for your IDE.`
      ]
    };
  } else if (/claude|subagent|worktree|rule|cursor/.test(text) || topic === 'Claude Code') {
    bank = {
      direct: [
        `${handle} Put repo invariants in CLAUDE.md and scope subagents to read-only research — cuts redundant file reads by ~55%.`,
        `${handle} Keep each rule file under 60 lines and trigger test runners only on the changed module.`
      ],
      friendly: [
        `Glad that workflow clicked ${handle}! Keeping CLAUDE.md tight and scoping subagents saves a ton of context.`,
        `So glad it helped ${handle}! Let me know if you want a deep dive on parallel worktree subagents next.`
      ],
      concise: [
        `Keep CLAUDE.md under 60 lines and scope subagents strictly to read-only passes.`,
        `Scoped subagents + concise project rules cut token burn in half.`
      ]
    };
  } else if (/audio|fast|intro|slow|skip|chapter|pacing|music/.test(text) || context.sentiment === 'critical') {
    bank = {
      direct: [
        `${handle} Fair feedback — I added timestamped chapters in the description and I am tightening the first 60s in the next video.`,
        `${handle} Noted on pacing. The next upload jumps straight into the live terminal build in the first 15 seconds.`
      ],
      friendly: [
        `Thanks for the honest feedback ${handle}! Adding clearer chapters right away and tightening the intro on the next build.`,
        `Really appreciate you calling that out ${handle} — we are trimming setup talk in the next upload.`
      ],
      concise: [
        `Fair point — tightening the intro pacing starting with the next upload.`,
        `Noted! Added jump chapters below and trimming setup time in the next video.`
      ]
    };
  } else {
    bank = {
      direct: [
        `${handle} Good question — starter repo and full config are linked at the top of the description. Let me know which step breaks.`,
        `${handle} Adding that comparison to the upcoming roadmap — testing real repo latency and failure recovery side-by-side.`
      ],
      friendly: [
        `Thanks for watching ${handle}! Grab the starter repo in the description and tell me what you are building with it.`,
        `Love this idea ${handle} — adding it to the upcoming testing queue!`
      ],
      concise: [
        `Starter repo is linked in the top description — appreciate you watching!`,
        `Added to the build queue — stay tuned for the follow-up breakdown.`
      ]
    };
  }

  const options = bank[voice] || bank.direct;
  const reply = options[seed % options.length].trim();
  return { voice, toneLabel, reply, text: reply };
}

function buildCommentsInboxPayload(isLive, postedRepliesMap) {
  const baseComments = [
    {
      id: 'cmt-1',
      parentId: 'cmt-1',
      author: '@devon_builds',
      initials: 'DB',
      avatarTone: 'accent',
      videoId: 'vid-mcp-guide',
      videoTitle: 'MCP Server Architecture in 10 Minutes',
      text: 'Followed your stdio setup at 04:12, but Claude Desktop throws ENOENT on uv. Should I use the absolute binary path?',
      publishedAt: '18m ago',
      likes: 42,
      isQuestion: true,
      isSuperfan: true,
      priorComments: 9,
      sentiment: 'neutral',
      topic: 'MCP Setup',
      priority: 98,
      answered: false,
      creatorReply: null,
      defaultDrafts: {
        direct: '@devon_builds Yes — GUI apps skip your shell PATH, so put the full `which uv` path in claude_desktop_config.json.',
        friendly: 'Great catch @devon_builds! GUI apps do not inherit shell PATH — drop your full `which uv` path in the config and it boots right up.',
        concise: 'Yes, use the full `which uv` binary path in claude_desktop_config.json.'
      }
    },
    {
      id: 'cmt-2',
      parentId: 'cmt-2',
      author: '@priya_ai',
      initials: 'PA',
      avatarTone: 'good',
      videoId: 'vid-local-agents',
      videoTitle: 'I Replaced My Coding Workflow With Local AI Agents',
      text: 'Running this on a 32GB M4 MacBook Pro. Should I pick Qwen 2.5 Coder 14B or 32B for multi-file tool calls?',
      publishedAt: '44m ago',
      likes: 31,
      isQuestion: true,
      isSuperfan: true,
      priorComments: 6,
      sentiment: 'positive',
      topic: 'Local LLMs',
      priority: 95,
      answered: false,
      creatorReply: null,
      defaultDrafts: {
        direct: '@priya_ai Stick with 14B Q4_K_M on 32GB — you get ~40 tok/s and room for a 16K context window without swap.',
        friendly: 'Awesome setup @priya_ai! 14B Q4_K_M is the sweet spot on 32GB so your IDE and Metal stay snappy.',
        concise: 'Use 14B Q4_K_M on 32GB for fast ~40 tok/s tool calls without memory swap.'
      }
    },
    {
      id: 'cmt-3',
      parentId: 'cmt-3',
      author: '@marcus_ship',
      initials: 'MS',
      avatarTone: 'fix',
      videoId: 'vid-mcp-guide',
      videoTitle: 'MCP Server Architecture in 10 Minutes',
      text: 'The first 3 minutes felt rushed compared to your agents video, and the terminal font was small on mobile.',
      publishedAt: '1h ago',
      likes: 19,
      isQuestion: false,
      isSuperfan: false,
      priorComments: 2,
      sentiment: 'critical',
      topic: 'Pacing & Audio',
      priority: 91,
      answered: false,
      creatorReply: null,
      defaultDrafts: {
        direct: '@marcus_ship Fair feedback — bumping terminal font to 20pt and slowing down the schema walkthrough in Part 2.',
        friendly: 'Really appreciate the honest note @marcus_ship! Increasing terminal zoom for mobile and pacing out the setup better in the next upload.',
        concise: 'Fair point — bumping terminal font size and slowing down setup pacing in the next video.'
      }
    },
    {
      id: 'cmt-4',
      parentId: 'cmt-4',
      author: '@linus_stack',
      initials: 'LS',
      avatarTone: 'accent',
      videoId: 'vid-claude-rules',
      videoTitle: '5 Claude Code Rules That Cut Token Waste',
      text: 'Can you make a follow-up video showing how you run parallel git worktrees with subagents without merge conflicts?',
      publishedAt: '2h ago',
      likes: 58,
      isQuestion: true,
      isSuperfan: true,
      priorComments: 12,
      sentiment: 'positive',
      topic: 'Video Requests',
      priority: 89,
      answered: false,
      creatorReply: null,
      defaultDrafts: {
        direct: '@linus_stack Filming that exact parallel worktree + scoped-lock pattern for an upcoming follow-up.',
        friendly: 'Love that request @linus_stack! Putting parallel git worktrees + subagent locks onto the build queue.',
        concise: 'Great idea — adding a dedicated parallel git worktrees + subagents walkthrough to the build queue.'
      }
    },
    {
      id: 'cmt-5',
      parentId: 'cmt-5',
      author: '@hana_rust',
      initials: 'HR',
      avatarTone: 'good',
      videoId: 'vid-m4-bench',
      videoTitle: 'Best Local Coding Models on M4 Max',
      text: 'Did you disable Spotlight and Xcode indexing during the tok/s runs, or was this real-world background load?',
      publishedAt: '3h ago',
      likes: 16,
      isQuestion: true,
      isSuperfan: false,
      priorComments: 3,
      sentiment: 'neutral',
      topic: 'Local LLMs',
      priority: 86,
      answered: false,
      creatorReply: null,
      defaultDrafts: {
        direct: '@hana_rust Real-world load — VS Code, Docker, and browser open so the numbers reflect normal daily coding.',
        friendly: 'Great question @hana_rust! Ran everything with VS Code and Docker open so the benchmarks match real workdays.',
        concise: 'Real-world load with VS Code and Docker running so speeds match daily use.'
      }
    },
    {
      id: 'cmt-6',
      parentId: 'cmt-6',
      author: '@kev_ops',
      initials: 'KO',
      avatarTone: 'accent',
      videoId: 'vid-claude-rules',
      videoTitle: '5 Claude Code Rules That Cut Token Waste',
      text: 'Rule #3 alone dropped our daily API spend from $14 to $5.20 across a 90K-line TypeScript monorepo.',
      publishedAt: '4h ago',
      likes: 64,
      isQuestion: false,
      isSuperfan: true,
      priorComments: 7,
      sentiment: 'positive',
      topic: 'Claude Code',
      priority: 82,
      answered: false,
      creatorReply: null,
      defaultDrafts: {
        direct: '@kev_ops Huge win on a 90K-line monorepo — glad the read-before-edit scoping cut your token overhead.',
        friendly: 'Love hearing real numbers like that @kev_ops! Cutting spend by >60% on a 90K-line repo is awesome.',
        concise: 'Awesome result on a 90K-line monorepo — glad Rule #3 delivered!'
      }
    },
    {
      id: 'cmt-7',
      parentId: 'cmt-7',
      author: '@nina_ml',
      initials: 'NM',
      avatarTone: 'problem',
      videoId: 'vid-mcp-guide',
      videoTitle: 'MCP Server Architecture in 10 Minutes',
      text: 'Stuck on step 3: MCP Inspector hangs at "Connecting..." over SSE. Is the Docker port flag missing from the README?',
      publishedAt: '5h ago',
      likes: 23,
      isQuestion: true,
      isSuperfan: false,
      priorComments: 1,
      sentiment: 'critical',
      topic: 'MCP Setup',
      priority: 88,
      answered: false,
      creatorReply: null,
      defaultDrafts: {
        direct: '@nina_ml Good catch — add `-p 3001:3001` and bind `0.0.0.0` instead of `localhost` inside Docker. Updating the README right away.',
        friendly: 'Thanks for flagging that @nina_ml! Bind `0.0.0.0` with `-p 3001:3001` in Docker — updating the README now.',
        concise: 'Bind `0.0.0.0` and expose `-p 3001:3001` in Docker — updating the README now.'
      }
    },
    {
      id: 'cmt-8',
      parentId: 'cmt-8',
      author: '@tomas_v',
      initials: 'TV',
      avatarTone: 'good',
      videoId: 'vid-local-agents',
      videoTitle: 'I Replaced My Coding Workflow With Local AI Agents',
      text: 'Would love a template repo with your exact Ollama + MCP + test runner hooks ready to clone.',
      publishedAt: '6h ago',
      likes: 29,
      isQuestion: false,
      isSuperfan: true,
      priorComments: 5,
      sentiment: 'positive',
      topic: 'Video Requests',
      priority: 80,
      answered: false,
      creatorReply: null,
      defaultDrafts: {
        direct: '@tomas_v Starter template is live now — check the top link in the description for the docker-compose + MCP hooks.',
        friendly: 'Got you covered @tomas_v! Added the clean Ollama + MCP starter repo to the top of the description.',
        concise: 'Just linked the starter repo with Ollama + MCP hooks in the description!'
      }
    },
    {
      id: 'cmt-9',
      parentId: 'cmt-9',
      author: '@sara_dev',
      initials: 'SD',
      avatarTone: 'good',
      videoId: 'vid-local-agents',
      videoTitle: 'I Replaced My Coding Workflow With Local AI Agents',
      text: 'Tested your diff-check hook on our staging repo — caught two broken imports before CI even kicked off.',
      publishedAt: '1d ago',
      likes: 37,
      isQuestion: false,
      isSuperfan: true,
      priorComments: 8,
      sentiment: 'positive',
      topic: 'Claude Code',
      priority: 72,
      answered: true,
      creatorReply: {
        author: '@creatorlab',
        text: 'Love that @sara_dev — pre-commit typechecks catch 80% of agent drift before CI.',
        postedAt: '22h ago'
      },
      defaultDrafts: {
        direct: '@sara_dev Pre-commit typechecks catch most agent drift before CI.',
        friendly: 'So glad it saved a broken CI build @sara_dev!',
        concise: 'Awesome — local pre-commit checks are huge for agent reliability.'
      }
    },
    {
      id: 'cmt-10',
      parentId: 'cmt-10',
      author: '@jules_eng',
      initials: 'JE',
      avatarTone: 'accent',
      videoId: 'vid-mcp-guide',
      videoTitle: 'MCP Server Architecture in 10 Minutes',
      text: 'Cleanest explanation of Resources vs Tools I have seen yet. Bookmarked for our backend team.',
      publishedAt: '1d ago',
      likes: 45,
      isQuestion: false,
      isSuperfan: false,
      priorComments: 4,
      sentiment: 'positive',
      topic: 'MCP Setup',
      priority: 68,
      answered: true,
      creatorReply: {
        author: '@creatorlab',
        text: 'Thanks @jules_eng! Keeping Resources read-only and Tools side-effectful keeps schemas clean.',
        postedAt: '20h ago'
      },
      defaultDrafts: {
        direct: '@jules_eng Keeping Resources read-only and Tools side-effectful keeps schemas clean.',
        friendly: 'Appreciate the share with your team @jules_eng!',
        concise: 'Thanks for sharing — glad the Resources vs Tools split helped!'
      }
    },
    {
      id: 'cmt-11',
      parentId: 'cmt-11',
      author: '@alex_chen',
      initials: 'AC',
      avatarTone: 'fix',
      videoId: 'vid-m4-bench',
      videoTitle: 'Best Local Coding Models on M4 Max',
      text: 'Can you include DeepSeek R1 Distill 32B in the next quantization comparison?',
      publishedAt: '2d ago',
      likes: 28,
      isQuestion: true,
      isSuperfan: false,
      priorComments: 2,
      sentiment: 'positive',
      topic: 'Video Requests',
      priority: 64,
      answered: true,
      creatorReply: {
        author: '@creatorlab',
        text: 'Queued up for the upcoming M4 Max re-test alongside Qwen 2.5 Coder 32B.',
        postedAt: '1d ago'
      },
      defaultDrafts: {
        direct: '@alex_chen Queued up for the upcoming M4 Max re-test.',
        friendly: 'Already queued for the upcoming M4 Max benchmark @alex_chen!',
        concise: 'Added DeepSeek R1 Distill 32B to the next benchmark run.'
      }
    },
    {
      id: 'cmt-12',
      parentId: 'cmt-12',
      author: '@omar_sys',
      initials: 'OS',
      avatarTone: 'good',
      videoId: 'vid-claude-rules',
      videoTitle: '5 Claude Code Rules That Cut Token Waste',
      text: 'Do these rules work identically inside Cursor .cursorrules or only Claude Code CLI?',
      publishedAt: '2d ago',
      likes: 21,
      isQuestion: true,
      isSuperfan: false,
      priorComments: 3,
      sentiment: 'neutral',
      topic: 'Claude Code',
      priority: 60,
      answered: true,
      creatorReply: {
        author: '@creatorlab',
        text: 'Rules 1–4 translate 1:1 to .cursor/rules/*.mdc; only subagent dispatch is Claude Code specific.',
        postedAt: '2d ago'
      },
      defaultDrafts: {
        direct: '@omar_sys Rules 1–4 map 1:1 to .cursor/rules/*.mdc; subagent dispatch is CLI-specific.',
        friendly: 'Mostly yes @omar_sys — Rules 1–4 drop straight into .cursor/rules!',
        concise: 'Rules 1–4 work in .cursor/rules; subagent routing is Claude Code only.'
      }
    }
  ];

  const comments = baseComments.map((c) => {
    const override = postedRepliesMap?.get(c.id);
    if (!override) return c;
    return {
      ...c,
      answered: true,
      creatorReply: override
    };
  });

  const videos = [
    { id: 'vid-mcp-guide', title: 'MCP Server Architecture in 10 Minutes' },
    { id: 'vid-local-agents', title: 'I Replaced My Coding Workflow With Local AI Agents' },
    { id: 'vid-claude-rules', title: '5 Claude Code Rules That Cut Token Waste' },
    { id: 'vid-m4-bench', title: 'Best Local Coding Models on M4 Max' }
  ];

  return {
    mode: isLive ? 'Live API' : 'Demo Mode',
    channel: '@creatorlab',
    replyVelocityLift: '+19%',
    avgResponseTime: '42m avg',
    videos,
    comments
  };
}

server.listen(PORT, HOST, () => {
  console.log(`Youlyx production server bound strictly to http://${HOST}:${PORT}`);
});
