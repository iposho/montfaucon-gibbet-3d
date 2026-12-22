import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDeepLink } from './deepLink.ts';

test('deep links resolve presets, aliases and hotspots', () => {
  assert.deepEqual(parseDeepLink('#vault'), { kind: 'camera', id: 'vault' });
  assert.deepEqual(parseDeepLink('#crypt'), { kind: 'camera', id: 'vault' });
  assert.deepEqual(parseDeepLink('#PARIS'), { kind: 'camera', id: 'parisView' });
  assert.deepEqual(parseDeepLink('#pillars'), { kind: 'hotspot', id: 'pillars' });
  assert.equal(parseDeepLink('#nonsense'), null);
  assert.equal(parseDeepLink(''), null);
});
