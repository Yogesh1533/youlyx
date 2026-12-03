import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-disc-test-'));
process.env.YOULYX_DB_PATH = path.join(tmpDir, 'disc.sqlite');

const dbMod = await import('../server/db.mjs');
const discMod = await import('../server/discovery.mjs');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('parseYouTubeRssFeed extracts videoId, title, views, and likes at 0 API quota units', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
    <entry>
      <yt:videoId>dQw4w9WgXcQ</yt:videoId>
      <yt:channelId>UC_SAMPLE_CHANNEL_123456</yt:channelId>
      <title>How Small Channels Beat Big Channels &amp; Grow Fast</title>
      <author><name>Indie Creator</name></author>
      <published>2026-11-30T12:00:00+00:00</published>
      <media:group>
        <media:thumbnail url="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" />
        <media:community>
          <media:starRating count="4200" />
          <media:statistics views="128500" />
        </media:community>
      </media:group>
    </entry>
  </feed>`;

  const entries = discMod.parseYouTubeRssFeed(sampleXml);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].videoId, 'dQw4w9WgXcQ');
  assert.equal(entries[0].title, 'How Small Channels Beat Big Channels & Grow Fast');
  assert.equal(entries[0].views, 128500);
  assert.equal(entries[0].likes, 4200);
});

test('recordThumbnailFingerprint detects true visual swaps even when YouTube URL stays identical', () => {
  dbMod.upsertChannel({ channelId: 'UC_THUMB_1', title: 'Thumb Lab', handle: '@thumblab' });

  const hash1 = discMod.hashThumbnailBytes(Buffer.from('fake-jpeg-bytes-version-1'));
  const hash2 = discMod.hashThumbnailBytes(Buffer.from('fake-jpeg-bytes-version-2'));
  assert.notEqual(hash1, hash2);

  const first = dbMod.recordThumbnailFingerprint('UC_THUMB_1', {
    videoId: 'vid_swap1',
    scope: 'competitor',
    sha256: hash1,
    fileName: `vid_swap1-${hash1.slice(0, 12)}.jpg`,
    views: 5000,
    nowIso: '2026-12-01T10:00:00Z'
  });
  assert.equal(first.recorded, true);
  assert.equal(first.changed, false);

  const same = dbMod.recordThumbnailFingerprint('UC_THUMB_1', {
    videoId: 'vid_swap1',
    scope: 'competitor',
    sha256: hash1,
    fileName: `vid_swap1-${hash1.slice(0, 12)}.jpg`,
    views: 6200,
    nowIso: '2026-12-01T12:00:00Z'
  });
  assert.equal(same.changed, false);

  const swapped = dbMod.recordThumbnailFingerprint('UC_THUMB_1', {
    videoId: 'vid_swap1',
    scope: 'competitor',
    sha256: hash2,
    fileName: `vid_swap1-${hash2.slice(0, 12)}.jpg`,
    views: 8400,
    nowIso: '2026-12-01T18:00:00Z'
  });
  assert.equal(swapped.changed, true);

  const changes = dbMod.listPackagingChanges('UC_THUMB_1');
  assert.equal(changes.length, 1);
  assert.equal(changes[0].field, 'thumbnail');
  assert.ok(changes[0].oldValue.startsWith('/api/thumb-archive/vid_swap1-'));
  assert.ok(changes[0].newValue.startsWith('/api/thumb-archive/vid_swap1-'));
  assert.notEqual(changes[0].oldValue, changes[0].newValue);
  assert.equal(dbMod.listThumbnailArchive('UC_THUMB_1', 'vid_swap1').length, 2);
});

test('saveDiscoveredOutliers persists hidden small-channel outliers sorted by outlier score', () => {
  const saved = dbMod.saveDiscoveredOutliers('__discover__', 'woodworking jigs', [
    {
      videoId: 'hid_1',
      title: 'The Only Router Jig You Need',
      views: 140000,
      channelId: 'UC_SMALL_1',
      channelTitle: 'Shop Tiny',
      channelHandle: '@shoptiny',
      subscribers: 8200,
      channelMedianViews: 6000,
      outlierScore: 23.33,
      viewsPerSub: 17.07,
      baselineSource: 'rss-15-median'
    },
    {
      videoId: 'hid_2',
      title: 'Basic Crosscut Sled',
      views: 25000,
      channelId: 'UC_SMALL_2',
      channelTitle: 'Garage Build',
      channelHandle: '@garagebuild',
      subscribers: 12000,
      channelMedianViews: 9000,
      outlierScore: 2.78,
      viewsPerSub: 2.08,
      baselineSource: 'rss-15-median'
    }
  ]);
  assert.equal(saved, 2);
  const list = dbMod.listDiscoveredOutliers('__discover__', 10);
  assert.equal(list.length, 2);
  assert.equal(list[0].videoId, 'hid_1');
  assert.equal(list[0].outlierScore, 23.33);
});
