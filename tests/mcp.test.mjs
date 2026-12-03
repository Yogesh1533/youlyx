import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-mcp-test-'));
process.env.YOULYX_DB_PATH = path.join(tmpDir, 'mcp.sqlite');

const dbMod = await import('../server/db.mjs');
const { handleMcpMessage, MCP_TOOLS } = await import('../server/mcp.mjs');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('MCP initialize, ping, tools/list, and resources/list conform to JSON-RPC 2.0', async () => {
  const initRes = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(initRes.id, 1);
  assert.equal(initRes.result.serverInfo.name, 'youlyx-mcp');

  const pingRes = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual(pingRes.result, {});

  const toolsRes = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.equal(toolsRes.result.tools.length, MCP_TOOLS.length);
  assert.ok(toolsRes.result.tools.some((t) => t.name === 'diagnose_retention_dropoffs'));

  const resList = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'resources/list' });
  assert.equal(resList.result.resources.length, 2);
});

test('MCP tools expose analytics, Studio Sync CTR, packaging diffs, true VPH, and drop-off diagnostics', async () => {
  dbMod.upsertChannel({
    channelId: 'UC_MCP_1',
    title: 'Creator Lab',
    handle: '@creatorlab',
    subscribers: 5000,
    medianViews: 2000
  });
  dbMod.setSelectedChannelId('UC_MCP_1');

  // Record 2 snapshots 2 hours apart with a title + thumbnail packaging change
  const t1 = Date.now() - 2 * 3_600_000;
  const t2 = Date.now();
  dbMod.recordRichSnapshots(
    'UC_MCP_1',
    [{ videoId: 'vid_mcp_1', title: 'Old Boring Title', thumbnailUrl: 'https://i.ytimg.com/vi/vid_mcp_1/default.jpg', views: 1000 }],
    'own',
    t1
  );
  const snapRes = dbMod.recordRichSnapshots(
    'UC_MCP_1',
    [{ videoId: 'vid_mcp_1', title: 'New High-CTR Title', thumbnailUrl: 'https://i.ytimg.com/vi/vid_mcp_1/maxresdefault.jpg', views: 1600 }],
    'own',
    t2
  );
  assert.equal(snapRes.changesDetected, 2);

  // Sync Studio Impressions & CTR locally
  dbMod.upsertStudioMetrics('UC_MCP_1', [
    { videoId: '__channel__', impressions: 45000, ctrPct: 6.8 },
    { videoId: 'vid_mcp_1', impressions: 12000, ctrPct: 7.4 }
  ]);

  // Cache analytics, inspect retention curve, and transcript
  dbMod.setChannelCache('UC_MCP_1', 'yt:today', {
    videos: [{ id: 'vid_mcp_1', title: 'New High-CTR Title', durationSeconds: 200, views: 1600 }]
  });
  dbMod.setChannelCache('UC_MCP_1', 'yt:analytics:28d', {
    summary: { views: 25000 },
    videos: [{ videoId: 'vid_mcp_1', title: 'New High-CTR Title', views: 1600 }]
  });
  dbMod.setChannelCache('UC_MCP_1', 'yt:inspect:vid_mcp_1', {
    avgViewPercentage: 54.2,
    retentionCurve: [
      { pctElapsed: 0, watchPct: 100, relativePerformance: 0.6 },
      { pctElapsed: 10, watchPct: 82, relativePerformance: 0.4 },
      { pctElapsed: 50, watchPct: 60, relativePerformance: 0.5 }
    ]
  });
  dbMod.saveCachedTranscript('vid_mcp_1', {
    language: 'en',
    source: 'youtube-captions',
    segments: [
      { id: '1', startSec: 4, durationSec: 6, time: '00:04', text: 'Slow intro talking about unrelated stuff.' },
      { id: '2', startSec: 22, durationSec: 8, time: '00:22', text: 'Here is the real tutorial.' }
    ],
    plainText: '[00:04] Slow intro talking about unrelated stuff.\n[00:22] Here is the real tutorial.'
  });

  // 1. get_packaging_history -> detects 2 packaging changes + 300 VPH
  const pkgRes = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: { name: 'get_packaging_history', arguments: {} }
  });
  const pkgData = JSON.parse(pkgRes.result.content[0].text);
  assert.equal(pkgData.changes.length, 2);
  assert.equal(pkgData.trueVphByVideo.vid_mcp_1.vph, 300);

  // 2. get_channel_analytics -> merges Studio Sync CTR & True VPH
  const anRes = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 11,
    method: 'tools/call',
    params: { name: 'get_channel_analytics', arguments: { range: '28d' } }
  });
  const anData = JSON.parse(anRes.result.content[0].text);
  assert.equal(anData.studioChannelMetrics.ctrPct, 6.8);
  assert.equal(anData.videos[0].studioCtrPct, 7.4);
  assert.equal(anData.videos[0].trueVph, 300);

  // 3. diagnose_retention_dropoffs -> correlates cached curve + cached transcript
  const diagRes = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 12,
    method: 'tools/call',
    params: { name: 'diagnose_retention_dropoffs', arguments: { videoId: 'vid_mcp_1' } }
  });
  const diagData = JSON.parse(diagRes.result.content[0].text);
  assert.equal(diagData.hasRetentionCurve, true);
  assert.equal(diagData.hasTranscript, true);
  assert.equal(diagData.studioCtrPct, 7.4);
  assert.ok(diagData.dropoffs[0].spokenExcerpt.includes('unrelated stuff'));
});
