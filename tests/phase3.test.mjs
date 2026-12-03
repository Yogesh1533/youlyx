import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-p3-test-'));
process.env.YOULYX_DB_PATH = path.join(tmpDir, 'p3.sqlite');

const dbMod = await import('../server/db.mjs');
const mediaMod = await import('../server/media.mjs');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('metadata_change_log stores before/after snapshots for 1-click rollback', () => {
  dbMod.upsertChannel({ channelId: 'UC_P3', title: 'Lab', handle: '@lab' });
  const saved = dbMod.recordMetadataChange('UC_P3', {
    videoId: 'vid_p3',
    videoTitle: 'New Title',
    field: 'Title',
    before: { title: 'Old Title', description: 'Old desc', tags: ['a'] },
    after: { title: 'New Title', description: 'Old desc', tags: ['a'] },
    pushedLive: true
  });
  assert.ok(saved.id > 0);
  assert.equal(saved.before.title, 'Old Title');
  assert.equal(saved.after.title, 'New Title');
  assert.equal(dbMod.listMetadataChanges('UC_P3').length, 1);
});

test('coach_messages persists multi-turn threads per channel and clears cleanly', () => {
  dbMod.addCoachMessage('UC_P3', { role: 'user', content: 'Audit my hook' });
  dbMod.addCoachMessage('UC_P3', { role: 'assistant', content: 'Cut the first 12 seconds.', model: 'llama3.1:8b' });
  const thread = dbMod.listCoachMessages('UC_P3');
  assert.equal(thread.length, 2);
  assert.equal(thread[0].role, 'user');
  assert.equal(thread[1].model, 'llama3.1:8b');

  dbMod.clearCoachMessages('UC_P3');
  assert.equal(dbMod.listCoachMessages('UC_P3').length, 0);
});

test('community Niche Packs export cleanly without secrets and import profile + keywords', () => {
  dbMod.upsertChannel({
    channelId: 'UC_PACK_SRC',
    title: 'Dev Channel',
    handle: '@devch',
    formatProfile: 'longform',
    nicheContext: 'Local AI engineering',
    regionCode: 'GB',
    categoryId: '28'
  });
  dbMod.saveKeywordResult('UC_PACK_SRC', {
    keyword: 'local llm tutorial',
    opportunityScore: 81,
    verdictStatus: 'good',
    verdictText: 'Good'
  });
  dbMod.upsertNicheChannel('UC_PACK_SRC', {
    competitorChannelId: 'UC_COMP_P3',
    handle: '@peerdev',
    title: 'Peer Dev',
    subscribers: 10000,
    medianViews: 4000
  });

  const pack = dbMod.buildNichePack('UC_PACK_SRC');
  assert.equal(pack.schemaVersion, 1);
  assert.equal(pack.profile.regionCode, 'GB');
  assert.deepEqual(pack.keywords, ['local llm tutorial']);
  assert.equal(pack.competitors[0].handle, '@peerdev');
  assert.equal(pack.access_token, undefined);

  dbMod.upsertChannel({ channelId: 'UC_PACK_DST', title: 'Fresh', handle: '@fresh' });
  const imported = dbMod.importNichePackProfileAndKeywords('UC_PACK_DST', pack);
  assert.equal(imported.ok, true);
  assert.equal(imported.keywordsImported, 1);
  assert.equal(imported.channel.nicheContext, 'Local AI engineering');
  assert.equal(imported.channel.regionCode, 'GB');
  assert.deepEqual(imported.competitorHandles, ['@peerdev']);
});

test('media.mjs builds safe 9:16 FFmpeg args and sanitizes filenames', () => {
  assert.equal(mediaMod.sanitizeOutputBasename('../../evil; rm -rf /?.mp4'), 'evil-rm-rf');

  const centerArgs = mediaMod.buildVerticalClipArgs({
    inputPath: '/tmp/in.mp4',
    outputPath: '/tmp/out.mp4',
    startSec: 15,
    durationSec: 45,
    cropMode: 'center'
  });
  assert.ok(centerArgs.includes('15'));
  assert.ok(centerArgs.includes('45'));
  assert.ok(centerArgs.some((a) => a.includes('crop=1080:1920')));

  const blurArgs = mediaMod.buildVerticalClipArgs({
    inputPath: '/tmp/in.mp4',
    outputPath: '/tmp/out.mp4',
    startSec: 0,
    durationSec: 20,
    cropMode: 'blur-bg'
  });
  assert.ok(blurArgs.some((a) => a.includes('boxblur')));
});
