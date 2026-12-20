// Keyboard + mouse yoke. Arrows/WASD fly, Shift/Ctrl or E/Q throttle, SPACE drops.
export function makeInput(canvas, onAction) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, active: false };
  const held = (...codes) => codes.some((c) => keys.has(c));
  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') onAction('drop');
    if (e.code === 'KeyC') onAction('camera');
    if (e.code === 'KeyP') onAction('pause');
    if (e.code === 'KeyM') onAction('mute');
    if (e.code === 'KeyH') onAction('help');
    if (e.code === 'KeyR') onAction('restart');
    if (e.code === 'Enter') onAction('start');
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    mouse.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    mouse.active = true;
  });
  canvas.addEventListener('pointerdown', () => onAction('start'));
  canvas.addEventListener('pointerleave', () => { mouse.active = false; });
  return {
    read() {
      let pitch = (held('ArrowDown', 'KeyS') ? 1 : 0) - (held('ArrowUp', 'KeyW') ? 1 : 0);
      // Pull back (Down/S) climbs, push forward (Up/W) descends — like a real yoke.
      let roll = (held('ArrowRight', 'KeyD') ? 1 : 0) - (held('ArrowLeft', 'KeyA') ? 1 : 0);
      if (mouse.active && pitch === 0 && roll === 0) {
        roll = Math.max(-1, Math.min(1, mouse.x * 1.25));
        pitch = Math.max(-1, Math.min(1, mouse.y * 1.15));
      }
      const throttleDelta = (held('ShiftLeft', 'ShiftRight', 'KeyE') ? 0.55 : 0)
        - (held('ControlLeft', 'ControlRight', 'KeyQ') ? 0.55 : 0);
      return { pitch, roll, throttleDelta, brake: held('KeyB') };
    },
  };
}
