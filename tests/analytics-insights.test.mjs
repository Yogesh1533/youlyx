import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseYouTubeStudioCsv,
  analyzeGrowthQuadrants,
  computeLaunchRanking,
  computeBestPublishTimes,
  formatAnalyticsCsvExport
} from '../server/analytics-insights.mjs';

const SAMPLE_STUDIO_CSV = `Content,Video title,Video publish time,Duration,Views,Watch time (hours),Subscribers,Impressions,Impressions click-through rate (%),Average percentage viewed (%),Average view duration,Returning viewers,New viewers
Total,,,,42000,1450.5,620,520000,5.6,51.2,0:04:10,9800,19200
vid_win,"Build Local AI Agents, Step by Step",2026-11-28T15:00:00Z,610,18000,720.2,310,180000,7.8,62.4,0:06:20,4500,8200
vid_gem,"Deep Dive Into SQLite WAL Mode",2026-11-22T15:00:00Z,540,4200,190.0,95,95000,2.9,66.0,0:05:56,1200,1800
vid_hook,"I Quit VS Code Forever?!",2026-11-15T19:00:00Z,480,14500,380.1,160,170000,8.2,31.5,0:02:31,2900,7100
vid_miss,"Random Desk Setup Q&A",2026-11-08T09:00:00Z,300,1800,45.0,12,45000,3.1,28.0,0:01:24,400,700`;

test('parseYouTubeStudioCsv parses quoted titles, totals row, CTR, retention, and returning viewers', () => {
  const res = parseYouTubeStudioCsv(SAMPLE_STUDIO_CSV);
  assert.equal(res.ok, true);
  assert.equal(res.videos.length, 4);
  assert.equal(res.totals.views, 42000);
  assert.equal(res.totals.ctrPct, 5.6);
  assert.equal(res.totals.returningViewers, 9800);
  assert.equal(res.videos[0].videoId, 'vid_win');
  assert.equal(res.videos[0].title, 'Build Local AI Agents, Step by Step');
  assert.equal(res.videos[0].avgViewDurationSec, 380);
});

test('analyzeGrowthQuadrants classifies Winners, Hidden Gems, Hook Fixes, and Misses + topAction', () => {
  const parsed = parseYouTubeStudioCsv(SAMPLE_STUDIO_CSV);
  const diag = analyzeGrowthQuadrants(parsed.videos);
  assert.equal(diag.hasCtrData, true);
  assert.equal(diag.quadrants.winners.length, 1);
  assert.equal(diag.quadrants.winners[0].videoId, 'vid_win');
  assert.equal(diag.quadrants.hiddenGems.length, 1);
  assert.equal(diag.quadrants.hiddenGems[0].videoId, 'vid_gem');
  assert.equal(diag.quadrants.hookFixes.length, 1);
  assert.equal(diag.quadrants.hookFixes[0].videoId, 'vid_hook');
  assert.equal(diag.quadrants.misses.length, 1);
  assert.equal(diag.quadrants.misses[0].videoId, 'vid_miss');
  assert.equal(diag.topAction.type, 'repackage');
  assert.equal(diag.topAction.videoId, 'vid_gem');
});

test('computeLaunchRanking ranks latest upload against prior uploads with typical range', () => {
  const parsed = parseYouTubeStudioCsv(SAMPLE_STUDIO_CSV);
  const ranking = computeLaunchRanking(parsed.videos);
  assert.equal(ranking.rank, 1);
  assert.equal(ranking.ofCount, 4);
  assert.equal(ranking.videoId, 'vid_win');
  assert.equal(ranking.status, 'good');
  assert.ok(ranking.ratioVsMedian > 1);
});

test('computeBestPublishTimes and formatAnalyticsCsvExport produce structured slots and valid CSV', () => {
  const parsed = parseYouTubeStudioCsv(SAMPLE_STUDIO_CSV);
  const times = computeBestPublishTimes(parsed.videos);
  assert.equal(times.ready, true);
  assert.ok(times.topSlots.length >= 1);

  const diag = analyzeGrowthQuadrants(parsed.videos);
  const csvOut = formatAnalyticsCsvExport(parsed.videos, diag);
  assert.ok(csvOut.includes('Growth Quadrant'));
  assert.ok(csvOut.includes('hidden-gem'));
  assert.ok(csvOut.includes('"Build Local AI Agents, Step by Step"'));
});
