import type { FaceExpression } from '../types/game';

export interface InputSnapshot {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  attackJustPressed: boolean;
  pickupHeld: boolean;
  skillJustPressed: boolean;
  teleportJustPressed: boolean;
  sitJustPressed: boolean;
  portalJustPressed: boolean;
  expressionJustPressed: FaceExpression | null;
}

const GAME_PREVENT_CODES = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Space',
  'AltLeft',
  'AltRight',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
]);

const EXPRESSION_BY_CODE: Record<string, FaceExpression> = {
  F1: 'smile',
  Digit1: 'smile',
  F2: 'cry',
  Digit2: 'cry',
  F3: 'angry',
  Digit3: 'angry',
  F4: 'stunned',
  Digit4: 'stunned',
  F5: 'wink',
  Digit5: 'wink',
  F6: 'cheers',
  Digit6: 'cheers',
  F7: 'chu',
  Digit7: 'chu',
};

/**
 * Classic MapleStory keybindings with first-class macOS compatibility:
 * - Physical KeyboardEvent.code (immune to Option unicode / IME quirks)
 * - Jump: Alt (Option) OR Space
 * - Attack: Ctrl OR X (avoids macOS Ctrl+Arrow Spaces switching)
 * - Expressions: F1~F7 OR Digit 1~7 (avoids MacBook Fn media bar)
 */
export class InputManager {
  private held = new Set<string>();
  private justPressed = new Set<string>();
  private onToggleHud?: () => void;
  private onToggleDebug?: () => void;
  private isBlocked: () => boolean;

  constructor(opts: {
    isBlocked: () => boolean;
    onToggleHud?: () => void;
    onToggleDebug?: () => void;
  }) {
    this.isBlocked = opts.isBlocked;
    this.onToggleHud = opts.onToggleHud;
    this.onToggleDebug = opts.onToggleDebug;
  }

  attach(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  private isTypingInField(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isTypingInField(e.target)) return;

    // Allow Cmd shortcuts (macOS Cmd+R, Cmd+C, etc.)
    if (e.metaKey) return;

    if (e.code === 'KeyH' && !e.repeat && !this.isBlocked()) {
      this.onToggleHud?.();
      return;
    }
    if (e.code === 'Backslash' && !e.repeat && !this.isBlocked()) {
      this.onToggleDebug?.();
      return;
    }

    if (this.isBlocked()) return;

    if (GAME_PREVENT_CODES.has(e.code)) {
      e.preventDefault();
    }

    if (!this.held.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.held.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };

  private handleBlur = (): void => {
    this.held.clear();
    this.justPressed.clear();
  };

  consumeSnapshot(): InputSnapshot {
    let expressionJustPressed: FaceExpression | null = null;
    for (const [code, expr] of Object.entries(EXPRESSION_BY_CODE)) {
      if (this.justPressed.has(code)) {
        expressionJustPressed = expr;
        break;
      }
    }

    const snap: InputSnapshot = {
      left: this.held.has('ArrowLeft'),
      right: this.held.has('ArrowRight'),
      up: this.held.has('ArrowUp'),
      down: this.held.has('ArrowDown'),
      jumpHeld: this.held.has('Space') || this.held.has('AltLeft') || this.held.has('AltRight'),
      jumpJustPressed:
        this.justPressed.has('Space') ||
        this.justPressed.has('AltLeft') ||
        this.justPressed.has('AltRight'),
      attackJustPressed:
        this.justPressed.has('ControlLeft') ||
        this.justPressed.has('ControlRight') ||
        this.justPressed.has('KeyX'),
      pickupHeld: this.held.has('KeyZ'),
      skillJustPressed:
        this.justPressed.has('KeyW') ||
        this.justPressed.has('ShiftLeft') ||
        this.justPressed.has('ShiftRight'),
      teleportJustPressed: this.justPressed.has('KeyQ'),
      sitJustPressed: this.justPressed.has('KeyC'),
      portalJustPressed: this.justPressed.has('ArrowUp'),
      expressionJustPressed,
    };

    this.justPressed.clear();
    return snap;
  }
}
