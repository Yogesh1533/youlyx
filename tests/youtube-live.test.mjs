import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-ytlive-test-'));
process.env.YOULYX_DB_PATH = path.join(tmpDir, 'ytlive.sqlite');

const {
  parseIsoDuration,
  formatDurationSeconds,
  formatCompactCount,
  computeMedianViews,
  computeMedianNumber
} = await import('../server/youtube-live.mjs');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('parseIsoDuration parses hours, minutes, and seconds', () => {
  assert.deepEqual(parseIsoDuration('PT59S'), { label: '00:59', seconds: 59 });
  assert.deepEqual(parseIsoDuration('PT12M5S'), { label: '12:05', seconds: 725 });
  assert.deepEqual(parseIsoDuration('PT1H2M3S'), { label: '1:02:03', seconds: 3723 });
  assert.deepEqual(parseIsoDuration('invalid'), { label: '00:00', seconds: 0 });
});

test('formatDurationSeconds formats MM:SS cleanly', () => {
  assert.equal(formatDurationSeconds(0), '00:00');
  assert.equal(formatDurationSeconds(65), '01:05');
  assert.equal(formatDurationSeconds(600), '10:00');
});

test('formatCompactCount formats thousands and millions', () => {
  assert.equal(formatCompactCount(950), '950');
  assert.equal(formatCompactCount(12_400), '12.4K');
  assert.equal(formatCompactCount(2_500_000), '2.5M');
});

test('computeMedianViews and computeMedianNumber handle odd and even arrays', () => {
  assert.equal(computeMedianViews([{ viewsNum: 100 }, { viewsNum: 500 }, { viewsNum: 200 }]), 200);
  assert.equal(computeMedianViews([{ views: 100 }, { views: 300 }]), 200);
  assert.equal(computeMedianViews([]), 0);
  assert.equal(computeMedianNumber([10, 40, 20, 30]), 25);
});
