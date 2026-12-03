import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-db-test-'));
process.env.YOULYX_DB_PATH = path.join(tmpDir, 'test.sqlite');

const dbMod = await import('../server/db.mjs');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('inferChannelDefaults uses generic open-source defaults with zero personal hardcodes', () => {
  const def = dbMod.inferChannelDefaults({
    channelId: 'UC_RANDOM_CHANNEL_123456',
    channelTitle: 'Woodworking Adventures',
    channelHandle: '@woodcraft'
  });
  assert.equal(def.formatProfile, 'longform');
  assert.equal(def.nicheContext, '');
  assert.equal(def.regionCode, 'US');
  assert.equal(def.categoryId, '28');
  assert.ok(!def.nicheContext.includes('ricksclips3000'));
  assert.ok(!def.nicheContext.includes('stickman'));
});

test('updateChannelProfile supports any valid ISO region code, category, and custom niche', () => {
  dbMod.upsertChannel({
    channelId: 'UC_CH_A',
    title: 'Channel A',
    handle: '@channela'
  });

  const updated = dbMod.updateChannelProfile('UC_CH_A', {
    formatProfile: 'shorts',
    regionCode: 'jp',
    categoryId: '20',
    nicheContext: 'Indie game devlogs & shaders'
  });

  assert.equal(updated.formatProfile, 'shorts');
  assert.equal(updated.regionCode, 'JP');
  assert.equal(updated.categoryId, '20');
  assert.equal(updated.nicheContext, 'Indie game devlogs & shaders');
});

test('multi-channel isolation keeps competitors, outliers, and cache separate per channel', () => {
  dbMod.upsertChannel({ channelId: 'UC_CH_1', title: 'One', handle: '@one' });
  dbMod.upsertChannel({ channelId: 'UC_CH_2', title: 'Two', handle: '@two' });

  dbMod.upsertNicheChannel(
    'UC_CH_1',
    { competitorChannelId: 'UC_COMP_1', handle: '@comp1', title: 'Comp 1', subscribers: 1000, medianViews: 500 },
    [{ id: 'vid1', title: 'Breakout', viewsNum: 2500, duration: '08:00', durationSeconds: 480, publishedAt: new Date().toISOString() }]
  );

  dbMod.setChannelCache('UC_CH_1', 'yt:today', { views: 1234 });

  assert.equal(dbMod.listNicheChannels('UC_CH_1').length, 1);
  assert.equal(dbMod.listNicheChannels('UC_CH_2').length, 0);
  assert.equal(dbMod.getStoredOutliers('UC_CH_1', 'longform').length, 1);
  assert.equal(dbMod.getStoredOutliers('UC_CH_1', 'longform')[0].outlierScore, 5);
  assert.equal(dbMod.getStoredOutliers('UC_CH_2', 'longform').length, 0);
  assert.deepEqual(dbMod.getChannelCache('UC_CH_1', 'yt:today'), { views: 1234 });
  assert.equal(dbMod.getChannelCache('UC_CH_2', 'yt:today'), null);
});

test('quota guards track usage and enforce search.list daily cap', () => {
  const before = dbMod.getDailyCounters();
  dbMod.recordChannelQuota('UC_CH_1', 'youtube.videos.list', 5, false);
  const after = dbMod.getDailyCounters();
  assert.equal(after.usedUnits, before.usedUnits + 5);

  assert.throws(
    () => dbMod.assertQuotaAvailable(dbMod.GLOBAL_DAILY_QUOTA_BUDGET + 1),
    (err) => err.status === 429 && err.reason === 'quotaBudgetReached'
  );
});
