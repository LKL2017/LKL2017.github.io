import test from 'node:test';
import assert from 'node:assert/strict';
import { generateGalaxy } from '../../src/scenes/starfield/galaxy.ts';

test('galaxy layout and flow phases reproduce independently of generation order', () => {
  const first = generateGalaxy(20261116, 1000);
  generateGalaxy(7, 1000);
  const repeated = generateGalaxy(20261116, 1000);
  assert.deepEqual(first, repeated);
  assert.notDeepEqual(first, generateGalaxy(20261117, 1000));
  assert.ok(first.every(star => Number.isFinite(star.radius) && Number.isFinite(star.angle)));
});
