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
  private onToggleWorldMap?: () => void;
  private onEscapeModal?: () => void;
  private isBlocked: () => boolean;

  constructor(opts: {
    isBlocked: () => boolean;
    onToggleHud?: () => void;
    onToggleDebug?: () => void;
    onToggleWorldMap?: () => void;
    onEscapeModal?: () => void;
  }) {
    this.isBlocked = opts.isBlocked;
    this.onToggleHud = opts.onToggleHud;
    this.onToggleDebug = opts.onToggleDebug;
    this.onToggleWorldMap = opts.onToggleWorldMap;
    this.onEscapeModal = opts.onEscapeModal;
  }

  attach(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private clearKeys(): void {
    this.held.clear();
    this.justPressed.clear();
  }

  private isTypingInField(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      const type = ((target as HTMLInputElement).type || 'text').toLowerCase();
      return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset'].includes(type);
    }
    return false;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isTypingInField(e.target)) return;

    // Allow Cmd shortcuts (macOS Cmd+R, Cmd+C, etc.)
    if (e.metaKey) return;

    if (e.code === 'KeyH' && !e.repeat && !e.ctrlKey && !e.altKey && !this.isBlocked()) {
      this.onToggleHud?.();
      return;
    }
    if (e.code === 'Backslash' && !e.repeat && !e.ctrlKey && !e.altKey && !this.isBlocked()) {
      this.onToggleDebug?.();
      return;
    }
    if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.altKey) {
      this.onToggleWorldMap?.();
      return;
    }
    if (e.code === 'Escape' && !e.repeat && this.isBlocked()) {
      this.onEscapeModal?.();
      return;
    }

    if (this.isBlocked()) {
      this.clearKeys();
      return;
    }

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
    this.clearKeys();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearKeys();
    }
  };

  consumeSnapshot(): InputSnapshot {
    if (this.isBlocked() || this.isTypingInField(document.activeElement)) {
      this.clearKeys();
      return {
        left: false,
        right: false,
        up: false,
        down: false,
        jumpHeld: false,
        jumpJustPressed: false,
        attackJustPressed: false,
        pickupHeld: false,
        skillJustPressed: false,
        teleportJustPressed: false,
        sitJustPressed: false,
        portalJustPressed: false,
        expressionJustPressed: null,
      };
    }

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
