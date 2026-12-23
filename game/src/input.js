// Keyboard and mouse. Driving keys are polled each frame; menu clicks and
// one-shot actions (item, pause, reset, mute) arrive as pressed-edge events.
// Holding the mouse button in a race steers toward the pointer and feeds
// the throttle, so the whole game is playable either way.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, down: false, clicked: false };
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(key);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
    });
    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
      this.mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    });
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.mouse.down = true;
      this.mouse.clicked = true;
    });
    canvas.addEventListener('pointerup', () => {
      this.mouse.down = false;
    });
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  wasPressed(...names) {
    return names.some((n) => this.pressed.has(n));
  }

  // Player driving input; pointer steering blends in while the mouse is held.
  driveInput(kartScreenAngleToPointer) {
    let throttle = 0;
    let steer = 0;
    if (this.down('w', 'arrowup')) throttle += 1;
    if (this.down('s', 'arrowdown')) throttle -= 1;
    if (this.down('a', 'arrowleft')) steer -= 1;
    if (this.down('d', 'arrowright')) steer += 1;
    if (this.mouse.down && kartScreenAngleToPointer !== null) {
      throttle = Math.max(throttle, 1);
      steer = Math.max(-1, Math.min(1, kartScreenAngleToPointer * 2.2));
    }
    return {
      throttle,
      steer,
      drift: this.down('shift', 'k'),
    };
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }
}

export const CONTROLS_TEXT = [
  ['W A S D / Arrows', 'Drive'],
  ['Shift or K', 'Drift — release for boost'],
  ['Space or E', 'Use item'],
  ['Hold mouse', 'Steer to pointer + gas'],
  ['R', 'Back to the road'],
  ['P / Esc', 'Pause'],
  ['M', 'Mute'],
];
