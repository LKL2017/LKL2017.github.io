import { describe, expect, it } from 'vitest';
import { InputManager } from '../../src/engine/InputManager';

describe('InputManager virtual touch keys', () => {
  it('supports held virtual keys and one-shot edge triggers across frames', () => {
    let blocked = false;
    const input = new InputManager({ isBlocked: () => blocked });

    input.setVirtualKey('ArrowRight', true);
    input.triggerVirtualKey('KeyX');

    const first = input.consumeSnapshot();
    expect(first.right).toBe(true);
    expect(first.left).toBe(false);
    expect(first.attackJustPressed).toBe(true);

    // One-shot trigger clears after first consume, while held key remains true
    const second = input.consumeSnapshot();
    expect(second.right).toBe(true);
    expect(second.attackJustPressed).toBe(false);

    input.setVirtualKey('ArrowRight', false);
    const third = input.consumeSnapshot();
    expect(third.right).toBe(false);
  });

  it('clears virtual keys when blocked by modal', () => {
    let blocked = false;
    const input = new InputManager({ isBlocked: () => blocked });

    input.setVirtualKey('ArrowLeft', true);
    input.triggerVirtualKey('KeyW');

    blocked = true;
    const blockedSnap = input.consumeSnapshot();
    expect(blockedSnap.left).toBe(false);
    expect(blockedSnap.skillJustPressed).toBe(false);

    blocked = false;
    const resumedSnap = input.consumeSnapshot();
    expect(resumedSnap.left).toBe(false);
    expect(resumedSnap.skillJustPressed).toBe(false);
  });
});
