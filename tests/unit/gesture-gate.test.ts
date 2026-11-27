import assert from 'node:assert/strict';
import test from 'node:test';
import { GestureGate } from '../../src/story/gesture-gate.ts';

test('the first event takes the lock for the whole transition', () => {
  const gate = new GestureGate();
  assert.equal(gate.locked(0), false);
  assert.equal(gate.accept(0), true);
  assert.equal(gate.accept(50), false);
  assert.equal(gate.accept(3000), false);
});

test('the transition must finish before the full quiet period begins', () => {
  const gate = new GestureGate();
  gate.accept(0);
  gate.release(2000);
  assert.equal(gate.locked(2199), true);
  assert.equal(gate.accept(2200), true);
});

test('inertial events extend the quiet period, and touch does not acquire an idle gate', () => {
  const gate = new GestureGate();
  gate.accept(0);
  gate.release(2000);
  gate.touch(2150);
  gate.touch(2300);
  assert.equal(gate.accept(2499), false);
  gate.touch(2500);
  assert.equal(gate.accept(2500), true);
});

test('the accepted event fixes the direction even if the next wheel event reverses', () => {
  const gate = new GestureGate();
  const events = [{ now: 100, direction: -1 }, { now: 110, direction: 1 }, { now: 130, direction: 1 }];
  const accepted = events.filter(event => gate.accept(event.now));
  assert.deepEqual(accepted, [events[0]]);
});
