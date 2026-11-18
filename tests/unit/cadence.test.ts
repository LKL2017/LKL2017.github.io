import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameCadence } from '../../src/engine/frame-cadence.ts';

test('stable 60 Hz presentation retains every frame despite timestamp jitter', () => {
  const cadence = new FrameCadence();
  let accepted = 0;
  for (let i = 0; i < 180; i++) {
    const time = i * 1000 / 60 + (i % 3 - 1) * .25;
    if (cadence.due(time, 1000 / 60)) accepted++;
  }
  assert.equal(accepted, 180);
});

test('120 Hz ticker stays within a 60 fps budget; idle time causes no catch-up burst', () => {
  const cadence = new FrameCadence();
  let accepted = 0;
  for (let i = 0; i < 240; i++) if (cadence.due(i * 1000 / 120, 1000 / 60)) accepted++;
  assert.equal(accepted, 120);
  assert.equal(cadence.due(10000, 1000 / 60), true);
  assert.equal(cadence.due(10001, 1000 / 60), false);
  cadence.reset();
  assert.equal(cadence.due(10001, 1000 / 30), true);
  assert.equal(cadence.due(10005, 1000 / 30), false);
});
