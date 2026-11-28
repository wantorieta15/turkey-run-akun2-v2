// Bootstrap and the frame loop: the screen state machine (title → play
// → caught / escaped), the clock, and the wiring between input, world,
// renderer and sound. Screenshot mode (?shot=…) stages one fixed scene
// and draws it once instead of looping.

import { VIEW_W, VIEW_H } from './config.js';
import {
  SCREEN_TITLE, SCREEN_PLAY, SCREEN_CAUGHT, SCREEN_ESCAPED, SCREEN_PAUSED,
  EVENT_PICKUP, EVENT_HURT, EVENT_SPOTTED, EVENT_LEVEL_CLEAR,
  EVENT_ESCAPED, EVENT_CAUGHT, EVENT_DASH, EVENT_FEATHER, EVENT_PUMPKIN,
  EVENT_COMBO,
  makeWorld, resetRun, stepWorld, playerHidden, exitProgress,
} from './world.js';
import { createRenderer } from './render.js';
import { makeInput, moveVector, takePress, takeClick, insideButton } from './input.js';
import { makeAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) && seedParam > 0
  ? seedParam
  : (Date.now() % 2147483647);

const world = makeWorld(seed);
const renderer = createRenderer(canvas);
const input = makeInput(canvas);
const audio = makeAudio();

let screen = SCREEN_TITLE;
let time = 0;
let best = 0;
try {
  best = Number(window.localStorage.getItem('turkey-run-best') || 0) || 0;
} catch {
  best = 0;
}

function saveBest() {
  if (world.score > best) {
    best = world.score;
    try {
      window.localStorage.setItem('turkey-run-best', String(best));
    } catch {
      // Private mode or no storage: the best score just does not persist.
    }
  }
}

function playEvents(events) {
  if (events & EVENT_PICKUP) {
    audio.pickup();
    renderer.burst(world.player.x, world.player.y - 8, 'corn');
  }
  if (events & EVENT_COMBO) audio.combo(world.combo);
  if (events & EVENT_FEATHER) {
    audio.feather();
    renderer.burst(world.player.x, world.player.y - 8, 'feather');
  }
  if (events & EVENT_PUMPKIN) audio.pumpkin();
  if (events & EVENT_DASH) {
    audio.dash();
    renderer.burst(world.player.x, world.player.y + 10, 'dust');
  }
  if (events & EVENT_HURT) {
    audio.hurt();
    renderer.burst(world.player.x, world.player.y, 'feather');
  }
  if (events & EVENT_SPOTTED) audio.spotted();
  if (events & EVENT_LEVEL_CLEAR) audio.levelClear();
  if (events & EVENT_ESCAPED) {
    audio.escaped();
    saveBest();
    screen = SCREEN_ESCAPED;
  }
  if (events & EVENT_CAUGHT) {
    audio.caught();
    saveBest();
    screen = SCREEN_CAUGHT;
  }
}

function startRun() {
  audio.ensure();
  audio.gobble();
  resetRun(world);
  screen = SCREEN_PLAY;
}

function drawFrame() {
  world.hiddenNow = playerHidden(world);
  world.exitProgressValue = exitProgress(world);
  renderer.draw(world, screen, time, input.mouse, best, audio.muted);
}

// ---- Screenshot mode: one staged scene, drawn once, then idle. ----
if (shotName) {
  const staged = stageShot(shotName, world, seed);
  screen = staged.screen;
  best = staged.best || 0;
  time = world.time;
  drawFrame();
  window.__shotReady = true;
  window.__shotScreen = screen;
} else {
  // ---- Live game. ----
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    audio.muted = input.muted;

    if (takePress(input, 'mute')) {
      input.muted = !input.muted;
      audio.muted = input.muted;
    }

    if (screen === SCREEN_TITLE) {
      if (takePress(input, 'confirm')) startRun();
      else if (takeClick(input) && renderer.ui.startButton && insideButton(input, renderer.ui.startButton)) startRun();
    } else if (screen === SCREEN_PLAY) {
      if (takePress(input, 'pause')) {
        screen = SCREEN_PAUSED;
      } else if (takePress(input, 'restart')) {
        startRun();
      } else {
        const move = moveVector(input);
        move.dash = takePress(input, 'dash');
        const events = stepWorld(world, dt, move);
        renderer.updateParticles(dt);
        playEvents(events);
      }
    } else if (screen === SCREEN_PAUSED) {
      if (takePress(input, 'pause') || takePress(input, 'confirm')) screen = SCREEN_PLAY;
      renderer.updateParticles(dt);
    } else if (screen === SCREEN_CAUGHT || screen === SCREEN_ESCAPED) {
      if (takePress(input, 'restart') || takePress(input, 'confirm')) startRun();
      else if (takeClick(input) && renderer.ui.restartButton && insideButton(input, renderer.ui.restartButton)) startRun();
      renderer.updateParticles(dt);
    }
    drawFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

window.__game = { world, get screen() { return screen; } };
