export class Input {
  keys = new Set<string>();
  private pressedSet = new Set<string>();
  dx = 0;
  dy = 0;
  wheel = 0;
  locked = false;
  rightDown = false;
  clicked = false;
  enabled = false;

  constructor(private el: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressedSet.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousemove', (e) => {
      if (this.locked || this.rightDown) { this.dx += e.movementX; this.dy += e.movementY; }
    });
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 2) this.rightDown = true;
      if (e.button === 0) {
        if (!this.locked) el.requestPointerLock?.();
        else this.clicked = true;
      }
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.rightDown = false; });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.wheel += e.deltaY; }, { passive: false });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; });
  }

  down(code: string): boolean { return this.keys.has(code); }
  pressed(code: string): boolean { return this.pressedSet.has(code); }
  endFrame(): void { this.pressedSet.clear(); this.dx = 0; this.dy = 0; this.wheel = 0; this.clicked = false; }
}
