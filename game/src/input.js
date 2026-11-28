// Keyboard and mouse input: one job, no game logic. Tracks held keys,
// the mouse position, clicks, and edge-triggered "just pressed" actions
// the screens consume (start, restart, pause, mute, dash).
//
// SHIFT is the dash key on purpose: Space stays the confirm key, so a
// dash pressed in play can never queue a restart on the caught screen.

export function makeInput(canvas) {
  const input = {
    keys: new Set(),
    mouse: { x: 0, y: 0 },
    clicked: false,
    pressed: new Set(),
    paused: false,
    muted: false,
  };

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
  };

  window.addEventListener('keydown', (event) => {
    if (KEYMAP[event.code]) {
      input.keys.add(KEYMAP[event.code]);
      event.preventDefault();
    }
    if (event.code === 'Enter' || event.code === 'Space') {
      input.pressed.add('confirm');
      event.preventDefault();
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      input.pressed.add('dash');
      event.preventDefault();
    }
    if (event.code === 'KeyR') input.pressed.add('restart');
    if (event.code === 'KeyP') input.pressed.add('pause');
    if (event.code === 'KeyM') input.pressed.add('mute');
  });
  window.addEventListener('keyup', (event) => {
    if (KEYMAP[event.code]) input.keys.delete(KEYMAP[event.code]);
  });
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = (event.clientX - rect.left) * (canvas.width / rect.width);
    input.mouse.y = (event.clientY - rect.top) * (canvas.height / rect.height);
  });
  canvas.addEventListener('mousedown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = (event.clientX - rect.left) * (canvas.width / rect.width);
    input.mouse.y = (event.clientY - rect.top) * (canvas.height / rect.height);
    input.clicked = true;
  });
  window.addEventListener('blur', () => input.keys.clear());

  return input;
}

// Normalised -1..1 movement from the held keys.
export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (input.keys.has('left')) x -= 1;
  if (input.keys.has('right')) x += 1;
  if (input.keys.has('up')) y -= 1;
  if (input.keys.has('down')) y += 1;
  if (x !== 0 && y !== 0) {
    x *= Math.SQRT1_2;
    y *= Math.SQRT1_2;
  }
  return { x, y };
}

// Consume one edge-triggered action; true only on the frame it happened.
export function takePress(input, name) {
  if (input.pressed.has(name)) {
    input.pressed.delete(name);
    return true;
  }
  return false;
}

export function takeClick(input) {
  if (input.clicked) {
    input.clicked = false;
    return true;
  }
  return false;
}

export function insideButton(input, rect) {
  return input.mouse.x >= rect.x && input.mouse.x <= rect.x + rect.w
    && input.mouse.y >= rect.y && input.mouse.y <= rect.y + rect.h;
}
