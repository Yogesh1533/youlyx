import test from 'node:test';
import assert from 'node:assert/strict';

const motionUtils = await import('../src/utils/motion.js');

test('Framer Motion choreography module exports all UI animation helpers safely in Node', () => {
  assert.equal(typeof motionUtils.prefersReducedMotion, 'function');
  assert.equal(typeof motionUtils.animateRouteEntrance, 'function');
  assert.equal(typeof motionUtils.animateSidebarActiveIndicator, 'function');
  assert.equal(typeof motionUtils.animateCmdPaletteOpen, 'function');
  assert.equal(typeof motionUtils.animateCmdPaletteClose, 'function');
  assert.equal(typeof motionUtils.animatePopoverOpen, 'function');
  assert.equal(typeof motionUtils.animateToastShow, 'function');
  assert.equal(typeof motionUtils.animateToastHide, 'function');
  assert.equal(typeof motionUtils.animateThemeToggle, 'function');
  assert.equal(typeof motionUtils.bindInteractiveMotion, 'function');
  assert.equal(typeof motionUtils.bindShellChromeMotion, 'function');

  // Calling with null containers should safely no-op without throwing
  assert.equal(motionUtils.prefersReducedMotion(), false);
  motionUtils.animateRouteEntrance(null);
  motionUtils.animateSidebarActiveIndicator(null);
  motionUtils.animateCmdPaletteOpen(null, null);
  motionUtils.animateCmdPaletteClose(null, null);
  motionUtils.animatePopoverOpen(null);
  motionUtils.animateToastShow(null);
  motionUtils.animateToastHide(null);
  motionUtils.animateThemeToggle(null);
});
