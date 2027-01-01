export type GameAction = 'left' | 'right' | 'jump' | 'roll' | 'board' | 'pause';

export class InputController {
  private readonly swipeThreshold = 24;
  private readonly doubleTapWindowMs = 280;
  private readonly doubleTapMaxMove = 18;
  private readonly bufferDurationMs = 140;

  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private firedThisGesture = false;
  private lastTapTime = 0;
  private lastTapX = 0;
  private lastTapY = 0;
  private enabled = false;

  private bufferedAction: { action: GameAction; expiresAt: number } | null = null;

  constructor(
    private readonly target: HTMLElement,
    private readonly onAction: (action: GameAction) => void
  ) {
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);

    target.addEventListener('pointerdown', this.handlePointerDown, { passive: false });
    target.addEventListener('pointermove', this.handlePointerMove, { passive: false });
    target.addEventListener('pointerup', this.handlePointerUp, { passive: false });
    target.addEventListener('pointercancel', this.handlePointerUp, { passive: false });
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.activePointerId = null;
      this.firedThisGesture = false;
      this.bufferedAction = null;
    }
  }

  consumeBuffered(): GameAction | null {
    if (!this.bufferedAction) return null;
    if (performance.now() > this.bufferedAction.expiresAt) {
      this.bufferedAction = null;
      return null;
    }
    const act = this.bufferedAction.action;
    this.bufferedAction = null;
    return act;
  }

  buffer(action: GameAction): void {
    this.bufferedAction = {
      action,
      expiresAt: performance.now() + this.bufferDurationMs,
    };
  }

  private emit(action: GameAction): void {
    if (!this.enabled) return;
    this.onAction(action);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.enabled) return;
    // Ignore clicks on UI buttons overlay
    if ((e.target as HTMLElement)?.closest('button')) return;
    if (this.activePointerId !== null) return;
    this.activePointerId = e.pointerId;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.firedThisGesture = false;
    try {
      this.target.setPointerCapture(e.pointerId);
    } catch {
      // Ignore unsupported capture on synthetic events
    }
    e.preventDefault();
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.enabled || e.pointerId !== this.activePointerId || this.firedThisGesture) return;
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) >= this.swipeThreshold) {
      this.firedThisGesture = true;
      if (absX > absY) {
        this.emit(dx > 0 ? 'right' : 'left');
      } else {
        this.emit(dy > 0 ? 'roll' : 'jump');
      }
      e.preventDefault();
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.pointerId !== this.activePointerId) return;
    const moveDist = Math.hypot(e.clientX - this.startX, e.clientY - this.startY);
    if (this.enabled && !this.firedThisGesture && moveDist < this.doubleTapMaxMove) {
      const now = performance.now();
      const tapDist = Math.hypot(e.clientX - this.lastTapX, e.clientY - this.lastTapY);
      if (now - this.lastTapTime <= this.doubleTapWindowMs && tapDist < 60) {
        this.lastTapTime = 0;
        this.emit('board');
      } else {
        this.lastTapTime = now;
        this.lastTapX = e.clientX;
        this.lastTapY = e.clientY;
      }
    }
    try {
      if (this.target.hasPointerCapture(e.pointerId)) {
        this.target.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    this.activePointerId = null;
    this.firedThisGesture = false;
  }

  private handleBlur(): void {
    this.activePointerId = null;
    this.firedThisGesture = false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' || k === 'p') {
      this.onAction('pause');
      return;
    }
    if (!this.enabled) return;

    if (k === 'arrowleft' || k === 'a') {
      e.preventDefault();
      this.emit('left');
    } else if (k === 'arrowright' || k === 'd') {
      e.preventDefault();
      this.emit('right');
    } else if (k === 'arrowup' || k === 'w') {
      e.preventDefault();
      this.emit('jump');
    } else if (k === 'arrowdown' || k === 's') {
      e.preventDefault();
      this.emit('roll');
    } else if (k === ' ') {
      e.preventDefault();
      this.emit('board');
    }
  }

  dispose(): void {
    this.target.removeEventListener('pointerdown', this.handlePointerDown);
    this.target.removeEventListener('pointermove', this.handlePointerMove);
    this.target.removeEventListener('pointerup', this.handlePointerUp);
    this.target.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('keydown', this.handleKeyDown);
  }
}
