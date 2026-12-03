import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForServer(baseUrl, getStderr, timeoutMs = 40000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/quota`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not start in time. stderr: ${getStderr()}`);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-srv-test-'));
const port = await getFreePort();
const baseUrl = `http://127.0.0.1:${port}`;
let stderrBuf = '';

const child = spawn(process.execPath, [path.join(rootDir, 'server/index.mjs')], {
  cwd: rootDir,
  env: {
    ...process.env,
    YOULYX_HOST: '127.0.0.1',
    YOULYX_PORT: String(port),
    YOULYX_WEB_ORIGIN: baseUrl,
    YOULYX_DB_PATH: path.join(tmpDir, 'srv.sqlite'),
    YOULYX_TOKEN_FILE: path.join(tmpDir, '.tokens.enc'),
    YOULYX_TOKEN_ENCRYPTION_KEY: '11'.repeat(32),
    YOULYX_EXT_TOKEN: '',
    YOULYX_LLM_BASE_URL: '',
    YOULYX_LLM_API_KEY: '',
    YOULYX_LLM_MODEL: '',
    YOULYX_VISION_MODEL: ''
  },
  stdio: ['ignore', 'pipe', 'pipe']
});
child.stderr?.on('data', (chunk) => {
  stderrBuf += chunk.toString('utf8');
});

test.before(async () => {
  await waitForServer(baseUrl, () => stderrBuf);
});

test.after(() => {
  child.kill('SIGTERM');
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('GET /api/providers/status and /api/settings/config return sanitized state', async () => {
  const statusRes = await fetch(`${baseUrl}/api/providers/status`);
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.providers.llm.configured, false);

  const cfgRes = await fetch(`${baseUrl}/api/settings/config`);
  assert.equal(cfgRes.status, 200);
  const cfgJson = await cfgRes.json();
  assert.equal(cfgJson.ok, true);
  assert.ok(cfgJson.extension.token.length >= 32, 'auto-generates random pairing token');
  assert.equal(cfgJson.llm.apiKey, undefined, 'never leaks raw API key');
  assert.ok(cfgJson.mcp.configJson.includes('youlyx'), 'returns ready-to-copy MCP config JSON');
});

test('POST /api/settings/llm configures local Ollama without API key and encrypts cloud API keys', async () => {
  const localRes = await fetch(`${baseUrl}/api/settings/llm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434/v1',
      model: 'llama3.1:8b',
      visionModel: 'llava',
      dailyCap: 150
    })
  });
  assert.equal(localRes.status, 200);
  const localJson = await localRes.json();
  assert.equal(localJson.llm.configured, true);
  assert.equal(localJson.llm.localEndpoint, true);
  assert.equal(localJson.llm.apiKeyConfigured, false);

  const cloudRes = await fetch(`${baseUrl}/api/settings/llm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-secret-value-12345',
      dailyCap: 100
    })
  });
  assert.equal(cloudRes.status, 200);
  const cloudJson = await cloudRes.json();
  assert.equal(cloudJson.llm.configured, true);
  assert.equal(cloudJson.llm.apiKeyConfigured, true);
  assert.equal(cloudJson.llm.apiKey, undefined);
});

test('/api/ext enforces pairing token authentication and supports token rotation', async () => {
  const unauthRes = await fetch(`${baseUrl}/api/ext`);
  assert.equal(unauthRes.status, 401);

  const cfgRes = await fetch(`${baseUrl}/api/settings/config`);
  const { extension } = await cfgRes.json();
  const initialToken = extension.token;

  const okRes = await fetch(`${baseUrl}/api/ext`, {
    headers: { 'X-Youlyx-Token': initialToken }
  });
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(okJson.ok, true);

  const rotRes = await fetch(`${baseUrl}/api/settings/ext-token/regenerate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: '{}'
  });
  assert.equal(rotRes.status, 200);
  const rotJson = await rotRes.json();
  assert.notEqual(rotJson.token, initialToken);

  const oldTokenRes = await fetch(`${baseUrl}/api/ext`, {
    headers: { 'X-Youlyx-Token': initialToken }
  });
  assert.equal(oldTokenRes.status, 401);

  const newTokenRes = await fetch(`${baseUrl}/api/ext`, {
    headers: { 'X-Youlyx-Token': rotJson.token }
  });
  assert.equal(newTokenRes.status, 200);
});

test('security hardening blocks sensitive files, bad origins, and invalid OAuth state', async () => {
  for (const blocked of ['/.env', '/package.json', '/server/index.mjs', '/src/main.js']) {
    const res = await fetch(`${baseUrl}${blocked}`);
    assert.equal(res.status, 404, `Expected 404 for ${blocked}`);
  }

  const badOriginRes = await fetch(`${baseUrl}/api/cache/clear`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: '{}'
  });
  assert.equal(badOriginRes.status, 403);

  const badOauthRes = await fetch(`${baseUrl}/auth/callback?code=fake&state=invalid`);
  assert.equal(badOauthRes.status, 400);

  const unauthSyncRes = await fetch(`${baseUrl}/api/ext/studio-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ videoId: '__channel__', impressions: 5000, ctrPct: 5.5 }] })
  });
  assert.equal(unauthSyncRes.status, 401);

  const pkgHistRes = await fetch(`${baseUrl}/api/packaging-history`);
  assert.equal(pkgHistRes.status, 200);
  const pkgHistJson = await pkgHistRes.json();
  assert.equal(pkgHistJson.ok, true);
  assert.ok(Array.isArray(pkgHistJson.changes));

  // Phase 3: Write Mode defaults to Read-Only (403 on write routes) and toggles cleanly
  const blockedWrite = await fetch(`${baseUrl}/api/youtube/video/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ videoId: 'abc123', title: 'Attempt' })
  });
  assert.equal(blockedWrite.status, 403);

  const toggleOn = await fetch(`${baseUrl}/api/settings/write-mode`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ enabled: true })
  });
  assert.equal(toggleOn.status, 200);
  assert.equal((await toggleOn.json()).enabled, true);

  // Phase 3: Media dry-run FFmpeg command builder + Change History + Coach History
  const clipRes = await fetch(`${baseUrl}/api/media/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ inputPath: 'demo.mp4', startSec: 10, durationSec: 25, dryRun: true })
  });
  assert.equal(clipRes.status, 200);
  const clipJson = await clipRes.json();
  assert.ok(clipJson.commandPreview.includes('crop=1080:1920'));

  const chHistRes = await fetch(`${baseUrl}/api/change-history`);
  assert.equal(chHistRes.status, 200);
  const coachHistRes = await fetch(`${baseUrl}/api/coach/history`);
  assert.equal(coachHistRes.status, 200);

  // Step 1 Analytics Upgrade: Zero-OAuth Studio CSV Import -> Analytics & Export CSV
  const csvSample = [
    'Content,Video title,Video publish time,Duration,Views,Watch time (hours),Subscribers,Impressions,Impressions click-through rate (%),Average percentage viewed (%),Average view duration,Returning viewers,New viewers',
    'Total,,,,22000,800,300,250000,5.5,52.0,0:04:00,5000,9000',
    'csv_v1,Great Retention Hidden Gem,2026-11-25T14:00:00Z,500,4000,200,80,90000,2.8,65.0,0:05:25,1100,1500',
    'csv_v2,Viral Winner Video,2026-11-29T14:00:00Z,600,18000,600,220,160000,7.9,61.0,0:06:05,3900,7500'
  ].join('\n');

  const csvImportRes = await fetch(`${baseUrl}/api/analytics/import-csv`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ csvText: csvSample })
  });
  assert.equal(csvImportRes.status, 200);
  const csvImportJson = await csvImportRes.json();
  assert.equal(csvImportJson.ok, true);
  assert.equal(csvImportJson.importedCount, 2);
  assert.equal(csvImportJson.growthQuadrants.topAction.videoId, 'csv_v1');

  const csvAnalyticsRes = await fetch(`${baseUrl}/api/youtube/analytics?range=28d`);
  assert.equal(csvAnalyticsRes.status, 200);
  const csvAnalyticsJson = await csvAnalyticsRes.json();
  assert.equal(csvAnalyticsJson.connected, true);
  assert.equal(csvAnalyticsJson.mode, 'Studio CSV');
  assert.equal(csvAnalyticsJson.launchRanking.videoId, 'csv_v2');
  assert.equal(csvAnalyticsJson.launchRanking.rank, 1);

  const exportRes = await fetch(`${baseUrl}/api/analytics/export?range=28d`);
  assert.equal(exportRes.status, 200);
  const exportCsv = await exportRes.text();
  assert.ok(exportCsv.includes('Growth Quadrant'));
  assert.ok(exportCsv.includes('hidden-gem'));

  // Step 2: Thumbnail archive path traversal protection & hidden outlier discovery listing
  const badThumbRes = await fetch(`${baseUrl}/api/thumb-archive/..%2F.env`);
  assert.equal(badThumbRes.status, 404);

  const discListRes = await fetch(`${baseUrl}/api/outliers/discover`);
  assert.equal(discListRes.status, 200);
  const discListJson = await discListRes.json();
  assert.equal(discListJson.ok, true);
  assert.ok(Array.isArray(discListJson.items));

  // Step 3: Keyword rank listing endpoint
  const ranksRes = await fetch(`${baseUrl}/api/keywords/ranks`);
  assert.equal(ranksRes.status, 200);
  const ranksJson = await ranksRes.json();
  assert.equal(ranksJson.ok, true);
  assert.ok(Array.isArray(ranksJson.ranks));

  // Step 4: Chrome Extension batched in-feed outlier scoring (401 unauth + 200 paired)
  const unauthFeedRes = await fetch(`${baseUrl}/api/ext/feed-scores`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ videoId: 'feed_vid_1', views: 50000 }] })
  });
  assert.equal(unauthFeedRes.status, 401);

  const cfgRes = await fetch(`${baseUrl}/api/settings/config`);
  const cfgJson = await cfgRes.json();
  const extTok = cfgJson.extension.token;

  const authFeedRes = await fetch(`${baseUrl}/api/ext/feed-scores`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Youlyx-Token': extTok,
      Origin: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    },
    body: JSON.stringify({ items: [{ videoId: 'feed_vid_1', views: 50000 }] })
  });
  assert.equal(authFeedRes.status, 200);
  const authFeedJson = await authFeedRes.json();
  assert.equal(authFeedJson.ok, true);
  assert.equal(typeof authFeedJson.scores, 'object');

  // Step 4: Real SQLite A/B Packaging Experiments CRUD
  const createAbRes = await fetch(`${baseUrl}/api/ab-tests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      videoId: 'csv_v1',
      videoTitle: 'Great Retention Hidden Gem',
      testType: 'title-split',
      variantALabel: 'Original Title A',
      variantBLabel: 'Curiosity Title B'
    })
  });
  assert.equal(createAbRes.status, 200);
  const createAbJson = await createAbRes.json();
  assert.equal(createAbJson.ok, true);
  assert.ok(createAbJson.experiment?.id);

  const updAbRes = await fetch(`${baseUrl}/api/ab-tests/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      id: createAbJson.experiment.id,
      aCtr: 3.0,
      bCtr: 5.4,
      winner: 'B',
      status: 'completed'
    })
  });
  assert.equal(updAbRes.status, 200);
  const updAbJson = await updAbRes.json();
  assert.equal(updAbJson.ok, true);
  assert.equal(updAbJson.experiment.lift.leader, 'B');
  assert.equal(updAbJson.experiment.lift.liftPct, 80);

  const listAbRes = await fetch(`${baseUrl}/api/ab-tests`);
  assert.equal(listAbRes.status, 200);
  const listAbJson = await listAbRes.json();
  assert.equal(listAbJson.ok, true);
  assert.ok(listAbJson.experiments.some((e) => e.id === createAbJson.experiment.id));

  const delAbRes = await fetch(`${baseUrl}/api/ab-tests/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ id: createAbJson.experiment.id })
  });
  assert.equal(delAbRes.status, 200);
  const delAbJson = await delAbRes.json();
  assert.equal(delAbJson.ok, true);
});
