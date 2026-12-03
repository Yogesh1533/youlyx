import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeText, clampWords } from '../src/utils/sanitize.js';

test('sanitizeText escapes HTML special characters', () => {
  assert.equal(
    sanitizeText('<script>alert("xss" & \'1\')</script>'),
    '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;'
  );
  assert.equal(sanitizeText(null), '');
  assert.equal(sanitizeText(undefined), '');
  assert.equal(sanitizeText(42), '42');
});

test('clampWords enforces maximum word count', () => {
  assert.equal(clampWords('Short clean sentence', 12), 'Short clean sentence');
  assert.equal(
    clampWords('one two three four five six', 4),
    'one two three four…'
  );
});
