import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-tr-test-'));
process.env.YOULYX_DB_PATH = path.join(tmpDir, 'tr.sqlite');

const {
  decodeHtmlEntities,
  parseTimedTextXml,
  parseJson3Captions,
  extractCaptionTracksFromHtml,
  analyzeRetentionDropoffs
} = await import('../server/transcripts.mjs');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('decodeHtmlEntities and parseTimedTextXml decode YouTube timedtext cleanly', () => {
  assert.equal(decodeHtmlEntities('Tom &amp; Jerry&#39;s &quot;Show&quot;'), 'Tom & Jerry\'s "Show"');
  const xml = `
    <transcript>
      <text start="0.5" dur="4.2">Hey everyone welcome back &amp; today we build an app</text>
      <text start="18.0" dur="5.0">First let me talk about my sponsor for two minutes</text>
    </transcript>
  `;
  const segs = parseTimedTextXml(xml, 'abc123');
  assert.equal(segs.length, 2);
  assert.equal(segs[0].time, '00:00');
  assert.equal(segs[0].text, 'Hey everyone welcome back & today we build an app');
  assert.equal(segs[1].time, '00:18');
  assert.equal(segs[1].startSec, 18);
});

test('parseJson3Captions parses JSON3 caption events', () => {
  const json3 = {
    events: [
      { tStartMs: 12000, dDurationMs: 3500, segs: [{ utf8: 'Here is the ' }, { utf8: 'key trick.' }] },
      { tStartMs: 45000, dDurationMs: 2000, segs: [{ utf8: 'Now watch the benchmark.' }] }
    ]
  };
  const segs = parseJson3Captions(json3, 'vid9');
  assert.equal(segs.length, 2);
  assert.equal(segs[0].time, '00:12');
  assert.equal(segs[0].text, 'Here is the key trick.');
  assert.equal(segs[1].time, '00:45');
});

test('extractCaptionTracksFromHtml extracts captionTracks JSON array safely', () => {
  const html = `<html><script>var ytInitialPlayerResponse = {"captions":{"playerCaptionsTracklistRenderer":{"captionTracks":[{"baseUrl":"https://www.youtube.com/api/timedtext?v=abc","languageCode":"en","kind":"asr"}]}}};</script></html>`;
  const tracks = extractCaptionTracksFromHtml(html);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].languageCode, 'en');
  assert.equal(extractCaptionTracksFromHtml('<html>no captions</html>').length, 0);
});

test('analyzeRetentionDropoffs correlates steepest drops with exact spoken transcript lines', () => {
  const retentionCurve = [
    { pctElapsed: 0, watchPct: 100, relativePerformance: 0.6 },
    { pctElapsed: 5, watchPct: 92, relativePerformance: 0.55 },
    { pctElapsed: 10, watchPct: 76, relativePerformance: 0.35 },
    { pctElapsed: 20, watchPct: 74, relativePerformance: 0.5 },
    { pctElapsed: 50, watchPct: 71, relativePerformance: 0.52 },
    { pctElapsed: 55, watchPct: 60, relativePerformance: 0.3 },
    { pctElapsed: 90, watchPct: 55, relativePerformance: 0.5 }
  ];

  const transcriptSegments = [
    { startSec: 2, durationSec: 5, time: '00:02', text: 'In this video we test five local models.' },
    { startSec: 12, durationSec: 8, time: '00:12', text: 'Before we start let me ramble about my channel history.' },
    { startSec: 102, durationSec: 8, time: '01:42', text: 'Now let us read forty lines of boilerplate config.' }
  ];

  const result = analyzeRetentionDropoffs({
    retentionCurve,
    transcriptSegments,
    durationSeconds: 200
  });

  assert.equal(result.hasCurve, true);
  assert.equal(result.hookRetention30s, 76);
  assert.ok(result.dropoffs.length >= 2);
  assert.equal(result.dropoffs[0].phase, 'Opening Hook');
  assert.equal(result.dropoffs[0].dropPct, 24);
  assert.ok(result.dropoffs[0].spokenExcerpt.includes('ramble about my channel history'));
  assert.equal(result.dropoffs[1].phase, 'Mid-Video Dip');
  assert.ok(result.dropoffs[1].spokenExcerpt.includes('boilerplate config'));
});
