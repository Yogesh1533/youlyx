import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-kw-test-'));
process.env.YOULYX_DB_PATH = path.join(tmpDir, 'kw.sqlite');

const dbMod = await import('../server/db.mjs');
const kwMod = await import('../server/keywords-intel.mjs');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('classifyKeywordIntent categorizes viewer search intents accurately', () => {
  assert.equal(kwMod.classifyKeywordIntent('how to build local ai agent'), 'Tutorial');
  assert.equal(kwMod.classifyKeywordIntent('ollama vs lm studio'), 'Comparison');
  assert.equal(kwMod.classifyKeywordIntent('fix ffmpeg audio sync error'), 'Problem / Fix');
  assert.equal(kwMod.classifyKeywordIntent('best budget microphone 2026'), 'Review / List');
  assert.equal(kwMod.classifyKeywordIntent('sourdough bread crumb structure'), 'Discovery');
});

test('expandKeywordsZeroQuota deduplicates, ranks, and clusters long-tail phrases at 0 API units', async () => {
  const mockFetcher = async (q) => {
    if (q === 'local ai') {
      return { available: true, suggestions: ['local ai agents', 'local ai vs cloud ai'] };
    }
    if (q === 'how to local ai') {
      return { available: true, suggestions: ['how to run local ai on mac', 'local ai agents'] };
    }
    if (q === 'local ai fix') {
      return { available: true, suggestions: ['local ai slow response fix'] };
    }
    return { available: true, suggestions: [] };
  };

  const res = await kwMod.expandKeywordsZeroQuota('local ai', {
    mode: 'modifiers',
    fetcher: mockFetcher
  });

  assert.equal(res.quotaCost, 0);
  assert.equal(res.totalFound, 4);
  assert.equal(res.clusters.Tutorial.length, 1);
  assert.equal(res.clusters.Comparison.length, 1);
  assert.equal(res.clusters['Problem / Fix'].length, 1);
  assert.equal(res.keywords[0].keyword, 'local ai agents');
  assert.equal(res.keywords[0].appearances, 2);
});

test('summarizeTrendCurve detects Rising, Steady, and Declining YouTube search trends', () => {
  const rising = kwMod.summarizeTrendCurve([
    { label: 'Jan', value: 20 },
    { label: 'Mar', value: 25 },
    { label: 'May', value: 30 },
    { label: 'Jul', value: 45 },
    { label: 'Sep', value: 75 },
    { label: 'Nov', value: 92 }
  ]);
  assert.equal(rising.available, true);
  assert.equal(rising.verdictText, 'Rising');
  assert.ok(rising.momentumPct >= 15);
  assert.equal(rising.peakLabel, 'Nov');

  const declining = kwMod.summarizeTrendCurve([
    { label: 'Jan', value: 90 },
    { label: 'Mar', value: 85 },
    { label: 'May', value: 70 },
    { label: 'Jul', value: 50 },
    { label: 'Sep', value: 30 },
    { label: 'Nov', value: 18 }
  ]);
  assert.equal(declining.verdictText, 'Declining');
  assert.ok(declining.momentumPct <= -15);
});

test('recordKeywordRank and listKeywordRankHistory compute rank movement deltas per keyword', () => {
  dbMod.upsertChannel({ channelId: 'UC_RANK_1', title: 'Rank Lab', handle: '@ranklab' });

  const first = dbMod.recordKeywordRank('UC_RANK_1', {
    keyword: 'local ai coding',
    rank: 14,
    videoId: 'vid_r1',
    videoTitle: 'Local AI Setup',
    checkedAt: '2026-11-20T00:00:00Z'
  });
  assert.equal(first.rank, 14);
  assert.equal(first.delta, null);

  const second = dbMod.recordKeywordRank('UC_RANK_1', {
    keyword: 'local ai coding',
    rank: 5,
    videoId: 'vid_r1',
    videoTitle: 'Local AI Setup',
    checkedAt: '2026-12-01T00:00:00Z'
  });
  assert.equal(second.rank, 5);
  assert.equal(second.delta, 9);

  const history = dbMod.listKeywordRankHistory('UC_RANK_1');
  assert.equal(history.length, 1);
  assert.equal(history[0].rank, 5);
  assert.equal(history[0].delta, 9);
  assert.equal(history[0].checksCount, 2);
});
