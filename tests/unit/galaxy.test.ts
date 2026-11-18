import test from 'node:test';
import assert from 'node:assert/strict';
import { densityMap, generateGalaxy } from '../../src/scenes/starfield/galaxy.ts';

test('galaxy layout and cloud density reproduce independently of generation order', () => {
  const first = generateGalaxy(20261116, 1000);
  generateGalaxy(7, 1000);
  const repeated = generateGalaxy(20261116, 1000);
  assert.deepEqual(first, repeated);
  assert.deepEqual(densityMap(first), densityMap(repeated));
  assert.notDeepEqual(first, generateGalaxy(20261117, 1000));
  assert.ok(first.every(star => Number.isFinite(star.radius) && Number.isFinite(star.angle)));
});

test('background and central stars do not alter the arm gas mask or local HII regions', () => {
  const all = generateGalaxy(20261116, 2000);
  const arms = all.filter(star => star.population === 'arm');
  const extraField = generateGalaxy(7, 1000).filter(star => star.population !== 'arm');
  const mask = densityMap(arms);
  assert.deepEqual(mask, densityMap([...arms, ...extraField]));
  assert.ok(mask.some((value, i) => i % 4 === 0 && value > 0));
  for (let i = 0; i < mask.length; i += 4) assert.ok(mask[i + 1]! <= mask[i]!);
});
