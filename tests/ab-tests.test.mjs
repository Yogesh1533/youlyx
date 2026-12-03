import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'youlyx-ab-test-'));
process.env.YOULYX_DB_PATH = path.join(tmpDir, 'ab-test.sqlite');

const {
  computeAbLiftSummary,
  createAbExperiment,
  getAbExperiment,
  listAbExperiments,
  updateAbExperiment,
  deleteAbExperiment
} = await import('../server/db.mjs');

test.after(() => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup issues
  }
});

test('createAbExperiment validates inputs and computes deterministic CTR & VPH lift', () => {
  const invalid = createAbExperiment('UC_AB_1', { videoId: 'vid1', variantALabel: 'Only A' });
  assert.equal(invalid, null);

  const created = createAbExperiment('UC_AB_1', {
    videoId: 'vid_title_1',
    videoTitle: 'How to Build a Local AI App',
    testType: 'title-split',
    variantALabel: 'How to Build a Local AI App',
    variantBLabel: 'I Built a Private AI App in 10 Minutes (0 Cloud)',
    notes: 'Testing curiosity gap vs direct tutorial'
  });

  assert.ok(created);
  assert.equal(created.status, 'running');
  assert.equal(created.activeVariant, 'A');
  assert.equal(created.lift.basis, 'pending');

  // Update VPH only -> VPH lift fallback
  const withVph = updateAbExperiment('UC_AB_1', created.id, {
    aVph: 120,
    bVph: 180,
    activeVariant: 'B'
  });
  assert.equal(withVph.activeVariant, 'B');
  assert.equal(withVph.lift.basis, 'vph');
  assert.equal(withVph.lift.leader, 'B');
  assert.equal(withVph.lift.liftPct, 50);

  // Update CTR -> CTR takes precedence over VPH
  const withCtr = updateAbExperiment('UC_AB_1', created.id, {
    aCtr: 4.0,
    bCtr: 6.2,
    winner: 'B',
    status: 'completed'
  });
  assert.equal(withCtr.status, 'completed');
  assert.equal(withCtr.winner, 'B');
  assert.equal(withCtr.lift.basis, 'ctr');
  assert.equal(withCtr.lift.leader, 'B');
  assert.equal(withCtr.lift.liftPct, 55);
});

test('supports 3-way Studio Test & Compare and deletion', () => {
  const threeWay = createAbExperiment('UC_AB_1', {
    videoId: 'vid_thumb_3way',
    videoTitle: '3-Way Thumbnail Test',
    testType: 'studio-3way',
    variantALabel: 'Face close-up + red arrow',
    variantBLabel: 'Split screen before/after',
    variantCLabel: 'Clean dark minimal chart'
  });

  const updated = updateAbExperiment('UC_AB_1', threeWay.id, {
    aCtr: 5.0,
    bCtr: 6.0,
    cCtr: 7.5
  });
  assert.equal(updated.lift.leader, 'C');
  assert.equal(updated.lift.liftPct, 25);

  const summaryDirect = computeAbLiftSummary({
    variantALabel: 'A',
    variantBLabel: 'B',
    aCtr: 5.0,
    bCtr: 5.0
  });
  assert.equal(summaryDirect.liftPct, 0);
  assert.ok(summaryDirect.summary.includes('tied'));

  const list = listAbExperiments('UC_AB_1', 20);
  assert.equal(list.length, 2);

  const removed = deleteAbExperiment('UC_AB_1', threeWay.id);
  assert.equal(removed, true);
  assert.equal(getAbExperiment('UC_AB_1', threeWay.id), null);
});
