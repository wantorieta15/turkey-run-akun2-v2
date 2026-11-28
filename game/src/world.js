// The world: everything that moves, chases, burns or gets eaten in the
// corn maze. Owns the turkey, the farmer, his dog, the patrolling carving
// knives, the hot ovens, the corn, the score and the lives — and nothing
// about drawing or input.
//
// v2 adds the three verbs the first game was missing: a SHIFT dash that
// bursts the turkey forward on a cooldown, corn combos that pay more the
// faster the turkey eats, and two rare pickups — a golden feather that
// shields one hit, and a pumpkin that gives a life back.

import {
  TILE, MAZE_COLS, MAZE_ROWS, HUD_H, PLAYER_SPEED, PLAYER_RADIUS,
  START_LIVES, LEVELS, CORN_SCORE, COMBO_WINDOW_SECONDS, COMBO_MAX,
  SHIELD_SECONDS, FEATHER_SCORE, PUMPKIN_SCORE,
  LEVEL_CLEAR_SCORE, TILE_SCORE,
  INVULN_SECONDS, FARMER_REPATH_SECONDS, DOG_SNIFF_EVERY_SECONDS,
  DOG_SNIFF_SECONDS, SPOT_RADIUS_TILES, HIDE_STALE_SECONDS,
  DOG_CENTERING_SPEED, DOG_FARMER_GAP,
  DASH_SPEED, DASH_SECONDS, DASH_COOLDOWN_SECONDS,
} from './config.js';
import { buildMaze, floorTiles, findPath, corridorRun, isFloor } from './maze.js';
import { makeRandom, shuffleInPlace } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_LEVEL_CLEAR = 'levelclear';
export const SCREEN_CAUGHT = 'caught';
export const SCREEN_ESCAPED = 'escaped';
export const SCREEN_PAUSED = 'paused';

export const EVENT_NONE = 0;
export const EVENT_PICKUP = 1;
export const EVENT_HURT = 2;
export const EVENT_SPOTTED = 4;
export const EVENT_LEVEL_CLEAR = 8;
export const EVENT_ESCAPED = 16;
export const EVENT_CAUGHT = 32;
export const EVENT_DASH = 64;
export const EVENT_FEATHER = 128;
export const EVENT_PUMPKIN = 256;
export const EVENT_COMBO = 512;

const SPAWN = { x: 1, y: 1 };
const EXIT = { x: MAZE_COLS - 2, y: MAZE_ROWS - 2 };

function tileCenter(tile) {
  return { x: tile.x * TILE + TILE / 2, y: HUD_H + tile.y * TILE + TILE / 2 };
}

function tileOf(px, py) {
  return { x: Math.floor(px / TILE), y: Math.floor((py - HUD_H) / TILE) };
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function makeWorld(seed) {
  const world = {
    seed,
    levelIndex: 0,
    level: LEVELS[0],
    grid: [],
    tallCorn: new Set(),
    torches: [],
    ovens: [],
    knives: [],
    corn: [],
    feathers: [],
    pumpkins: [],
    player: null,
    farmer: null,
    dog: null,
    score: 0,
    cornEaten: 0,
    lives: START_LIVES,
    time: 0,
    levelTime: 0,
    distanceTiles: 0,
    invuln: 0,
    spotted: false,
    spotFlash: 0,
    banner: '',
    bannerTime: 0,
    exitOpen: false,
    maxExitDistance: 1,
    combo: 0,
    comboTimer: 0,
    bestCombo: 0,
    dashTime: 0,
    dashCooldown: 0,
    dashX: 1,
    dashY: 0,
    dashing: false,
    shield: 0,
    events: EVENT_NONE,
    over: false,
    won: false,
    rng: makeRandom(seed),
  };
  setupLevel(world, 0);
  return world;
}

function farTile(world, fromTile, minDist) {
  const floors = floorTiles(world.grid).filter((t) => {
    const d = Math.abs(t.x - fromTile.x) + Math.abs(t.y - fromTile.y);
    return d >= minDist;
  });
  if (floors.length === 0) return { x: MAZE_COLS - 2, y: 1 };
  return floors[Math.floor(world.rng() * floors.length)];
}

function setupLevel(world, levelIndex) {
  world.levelIndex = levelIndex;
  world.level = LEVELS[levelIndex];
  const seed = world.seed + levelIndex * 1013;
  const { grid, rng } = buildMaze(seed, 6 + levelIndex * 3);
  world.grid = grid;
  world.rng = rng;
  world.levelTime = 0;
  world.banner = '';
  world.bannerTime = 0;
  world.exitOpen = false;
  world.tallCorn = new Set();
  world.torches = [];
  world.ovens = [];
  world.knives = [];
  world.corn = [];
  world.feathers = [];
  world.pumpkins = [];
  world.combo = 0;
  world.comboTimer = 0;
  world.dashTime = 0;
  world.dashCooldown = 0;
  world.dashing = false;
  world.shield = 0;

  const floors = floorTiles(grid);
  const awayFrom = (tile, min) => Math.abs(tile.x - SPAWN.x) + Math.abs(tile.y - SPAWN.y) >= min
    && Math.abs(tile.x - EXIT.x) + Math.abs(tile.y - EXIT.y) >= 2;
  const shuffled = shuffleInPlace(rng, floors.slice());
  const takenTile = (tile) => world.ovens.some((o) => o.tile.x === tile.x && o.tile.y === tile.y)
    || world.feathers.some((f) => f.tile.x === tile.x && f.tile.y === tile.y)
    || world.pumpkins.some((p) => p.tile.x === tile.x && p.tile.y === tile.y);

  // Tall corn hideouts: floor tiles where the turkey can vanish from sight.
  let placed = 0;
  for (const tile of shuffled) {
    if (placed >= world.level.tallCorn) break;
    if (!awayFrom(tile, 3)) continue;
    world.tallCorn.add(`${tile.x},${tile.y}`);
    placed += 1;
  }
  // Torches: warm light pools along the corridors.
  placed = 0;
  for (const tile of shuffled) {
    if (placed >= world.level.torches) break;
    if (!awayFrom(tile, 2) || world.tallCorn.has(`${tile.x},${tile.y}`)) continue;
    world.torches.push({ ...tileCenter(tile), phase: rng() * Math.PI * 2 });
    placed += 1;
  }
  // Ovens: glowing hot traps. Never on the spawn, the exit, or tall corn.
  placed = 0;
  for (const tile of shuffled) {
    if (placed >= world.level.ovens) break;
    if (!awayFrom(tile, 4) || world.tallCorn.has(`${tile.x},${tile.y}`)) continue;
    world.ovens.push({ ...tileCenter(tile), tile: { ...tile }, phase: rng() * Math.PI * 2 });
    placed += 1;
  }
  // Golden feathers: one per level, far from the spawn, worth a shield.
  placed = 0;
  for (const tile of shuffled) {
    if (placed >= world.level.feathers) break;
    if (!awayFrom(tile, 5) || world.tallCorn.has(`${tile.x},${tile.y}`)) continue;
    if (takenTile(tile)) continue;
    world.feathers.push({ ...tileCenter(tile), tile: { ...tile }, taken: false, bob: rng() * Math.PI * 2 });
    placed += 1;
  }
  // Pumpkins: a life back, only from level 2 on.
  placed = 0;
  for (const tile of shuffled) {
    if (placed >= world.level.pumpkins) break;
    if (!awayFrom(tile, 5) || world.tallCorn.has(`${tile.x},${tile.y}`)) continue;
    if (takenTile(tile)) continue;
    world.pumpkins.push({ ...tileCenter(tile), tile: { ...tile }, taken: false, bob: rng() * Math.PI * 2 });
    placed += 1;
  }
  // Corn kernels to collect.
  placed = 0;
  for (const tile of shuffled) {
    if (placed >= world.level.corn) break;
    if (!awayFrom(tile, 2)) continue;
    if (takenTile(tile)) continue;
    world.corn.push({ ...tileCenter(tile), tile: { ...tile }, taken: false, bob: rng() * Math.PI * 2 });
    placed += 1;
  }
  // Carving knives patrolling straight corridors.
  placed = 0;
  let guard = 0;
  while (placed < world.level.knives && guard < 300) {
    guard += 1;
    const tile = shuffled[Math.floor(rng() * shuffled.length)];
    if (!awayFrom(tile, 4)) continue;
    const run = corridorRun(grid, tile);
    if (run.to - run.from < 3) continue;
    if (world.knives.some((k) => k.run.fixed === run.fixed && k.run.axis === run.axis)) continue;
    const speed = (1.6 + levelIndex * 0.5 + rng() * 0.5) * TILE;
    world.knives.push({
      run,
      pos: run.from + rng() * (run.to - run.from),
      dir: rng() < 0.5 ? 1 : -1,
      speed,
      phase: rng() * Math.PI * 2,
    });
    placed += 1;
  }

  const spawnPx = tileCenter(SPAWN);
  world.player = {
    x: spawnPx.x, y: spawnPx.y, vx: 0, vy: 0,
    facing: 1, moving: false, walkPhase: 0, lastTile: { ...SPAWN },
  };
  const farmerTile = farTile(world, SPAWN, 12);
  const farmerPx = tileCenter(farmerTile);
  world.farmer = {
    x: farmerPx.x, y: farmerPx.y, tile: farmerTile,
    path: [], repath: 0, target: { ...SPAWN }, walkPhase: 0, moving: false,
  };
  const dogTile = farTile(world, SPAWN, 8);
  const dogPx = tileCenter(dogTile);
  world.dog = {
    x: dogPx.x, y: dogPx.y, tile: dogTile,
    sniffTimer: DOG_SNIFF_EVERY_SECONDS, sniffing: 0, walkPhase: 0, moving: false,
  };
  world.maxExitDistance = Math.max(1, findPath(grid, SPAWN, EXIT).length);
  world.invuln = 0;
  world.spotted = false;
  world.spotFlash = 0;
}

export function resetRun(world) {
  world.score = 0;
  world.cornEaten = 0;
  world.lives = START_LIVES;
  world.time = 0;
  world.distanceTiles = 0;
  world.bestCombo = 0;
  world.over = false;
  world.won = false;
  setupLevel(world, 0);
}

// Jump straight to a level (used by the screenshot staging for the
// escape scene); keeps the run's score and lives.
export function startLevel(world, levelIndex) {
  setupLevel(world, levelIndex);
}

export function playerHidden(world) {
  const tile = tileOf(world.player.x, world.player.y);
  return world.tallCorn.has(`${tile.x},${tile.y}`);
}

function solidAt(world, px, py, radius) {
  // Circle-vs-wall-tiles collision: any wall tile the circle overlaps blocks.
  const minTx = Math.floor((px - radius) / TILE);
  const maxTx = Math.floor((px + radius) / TILE);
  const minTy = Math.floor((py - HUD_H - radius) / TILE);
  const maxTy = Math.floor((py - HUD_H + radius) / TILE);
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (tx < 0 || ty < 0 || tx >= MAZE_COLS || ty >= MAZE_ROWS) return true;
      if (world.grid[ty][tx] !== 0) {
        const cx = Math.max(tx * TILE, Math.min(px, tx * TILE + TILE));
        const cy = Math.max(HUD_H + ty * TILE, Math.min(py, HUD_H + ty * TILE + TILE));
        if (Math.hypot(px - cx, py - cy) < radius) return true;
      }
    }
  }
  return false;
}

function moveWithWalls(world, body, dx, dy) {
  const nextX = body.x + dx;
  if (!solidAt(world, nextX, body.y, PLAYER_RADIUS)) body.x = nextX;
  const nextY = body.y + dy;
  if (!solidAt(world, body.x, nextY, PLAYER_RADIUS)) body.y = nextY;
}

function hurtPlayer(world, cause) {
  if (world.invuln > 0 || world.over) return EVENT_NONE;
  // A golden feather shield eats the hit instead of a life.
  if (world.shield > 0) {
    world.shield = 0;
    world.invuln = 1.0;
    world.spotFlash = 0.4;
    return EVENT_HURT;
  }
  world.lives -= 1;
  world.invuln = INVULN_SECONDS;
  world.spotFlash = 0.6;
  const spawnPx = tileCenter(SPAWN);
  world.player.x = spawnPx.x;
  world.player.y = spawnPx.y;
  world.player.lastTile = { ...SPAWN };
  if (world.lives <= 0) {
    world.over = true;
    return EVENT_HURT | EVENT_CAUGHT;
  }
  return EVENT_HURT;
}

function updateFarmer(world, dt) {
  const farmer = world.farmer;
  farmer.repath -= dt;
  if (farmer.repath <= 0) {
    farmer.repath = FARMER_REPATH_SECONDS;
    const playerTile = tileOf(world.player.x, world.player.y);
    if (playerHidden(world)) {
      // The turkey is buried in tall corn: the farmer hunts where he last saw it.
      farmer.target = farmer.target || playerTile;
    } else {
      farmer.target = playerTile;
    }
    farmer.tile = tileOf(farmer.x, farmer.y);
    farmer.path = findPath(world.grid, farmer.tile, farmer.target);
  }
  const speed = world.level.farmerSpeed;
  farmer.moving = false;
  if (farmer.path.length > 0) {
    const next = tileCenter(farmer.path[0]);
    const d = dist(farmer, next);
    if (d < 4) {
      farmer.path.shift();
    } else {
      const step = Math.min(d, speed * dt);
      farmer.x += ((next.x - farmer.x) / d) * step;
      farmer.y += ((next.y - farmer.y) / d) * step;
      farmer.moving = true;
      farmer.walkPhase += dt * 9;
    }
  }
  farmer.tile = tileOf(farmer.x, farmer.y);
}

function updateDog(world, dt) {
  const dog = world.dog;
  if (dog.sniffing > 0) {
    dog.sniffing -= dt;
    dog.moving = false;
    return;
  }
  dog.sniffTimer -= dt;
  if (dog.sniffTimer <= 0) {
    dog.sniffTimer = DOG_SNIFF_EVERY_SECONDS;
    dog.sniffing = DOG_SNIFF_SECONDS;
    return;
  }
  // Greedy chase with wall sliding: fastest axis first, then the other.
  const speed = world.level.dogSpeed;
  const dx = world.player.x - dog.x;
  const dy = world.player.y - dog.y;
  dog.moving = false;
  const tryMove = (mx, my) => {
    const nx = dog.x + mx;
    const ny = dog.y + my;
    if (!solidAt(world, nx, ny, PLAYER_RADIUS - 2)) {
      dog.x = nx;
      dog.y = ny;
      dog.moving = true;
      dog.walkPhase += dt * 12;
      return true;
    }
    return false;
  };
  // After every chase step, drift the dog back toward the centre line of
  // its corridor on the axis it is NOT travelling, so it runs down the
  // middle instead of hugging a wall; and never crowd the farmer — keep
  // a gap so the two chasers read as two separate threats, not one blob.
  let travelAxis = 'x';
  if (Math.abs(dx) > Math.abs(dy)) {
    if (!tryMove(Math.sign(dx) * speed * dt, 0)) tryMove(0, Math.sign(dy) * speed * dt);
  } else {
    travelAxis = 'y';
    if (!tryMove(0, Math.sign(dy) * speed * dt)) tryMove(Math.sign(dx) * speed * dt, 0);
  }
  const centreNudge = DOG_CENTERING_SPEED * dt;
  if (travelAxis === 'x') {
    const centreY = HUD_H + Math.floor((dog.y - HUD_H) / TILE) * TILE + TILE / 2;
    const off = centreY - dog.y;
    if (Math.abs(off) > 2) {
      const ny = dog.y + Math.sign(off) * Math.min(Math.abs(off), centreNudge);
      if (!solidAt(world, dog.x, ny, PLAYER_RADIUS - 2)) dog.y = ny;
    }
  } else {
    const centreX = Math.floor(dog.x / TILE) * TILE + TILE / 2;
    const off = centreX - dog.x;
    if (Math.abs(off) > 2) {
      const nx = dog.x + Math.sign(off) * Math.min(Math.abs(off), centreNudge);
      if (!solidAt(world, nx, dog.y, PLAYER_RADIUS - 2)) dog.x = nx;
    }
  }
  const fdx = dog.x - world.farmer.x;
  const fdy = dog.y - world.farmer.y;
  const farmerGap = Math.hypot(fdx, fdy);
  if (farmerGap > 0 && farmerGap < DOG_FARMER_GAP) {
    const push = (DOG_FARMER_GAP - farmerGap) * 0.5;
    const nx = dog.x + (fdx / farmerGap) * push;
    const ny = dog.y + (fdy / farmerGap) * push;
    if (!solidAt(world, nx, ny, PLAYER_RADIUS - 2)) {
      dog.x = nx;
      dog.y = ny;
    }
  }
  dog.tile = tileOf(dog.x, dog.y);
}

function updateKnives(world, dt) {
  for (const knife of world.knives) {
    knife.pos += knife.dir * (knife.speed * dt) / TILE;
    if (knife.pos >= knife.run.to) {
      knife.pos = knife.run.to;
      knife.dir = -1;
    } else if (knife.pos <= knife.run.from) {
      knife.pos = knife.run.from;
      knife.dir = 1;
    }
  }
}

function knifePosition(world, knife) {
  if (knife.run.axis === 'x') {
    return { x: knife.pos * TILE + TILE / 2, y: HUD_H + knife.run.fixed * TILE + TILE / 2 };
  }
  return { x: knife.run.fixed * TILE + TILE / 2, y: HUD_H + knife.pos * TILE + TILE / 2 };
}

export function knifePositions(world) {
  return world.knives.map((k) => knifePosition(world, k));
}

// One fixed step of the live game. `move` is {x, y} in -1..1, with an
// optional `dash` edge flag from the SHIFT key. Returns an event bitmask
// for sounds and flashes.
export function stepWorld(world, dt, move) {
  let events = EVENT_NONE;
  world.time += dt;
  world.levelTime += dt;
  if (world.invuln > 0) world.invuln -= dt;
  if (world.spotFlash > 0) world.spotFlash -= dt;
  if (world.bannerTime > 0) world.bannerTime -= dt;
  if (world.comboTimer > 0) {
    world.comboTimer -= dt;
    if (world.comboTimer <= 0) world.combo = 0;
  }
  if (world.shield > 0) world.shield -= dt;
  if (world.dashCooldown > 0) world.dashCooldown -= dt;

  const player = world.player;
  const mx = move.x;
  const my = move.y;
  player.moving = mx !== 0 || my !== 0;
  // Start a dash: only off cooldown, only while running somewhere.
  if (move.dash && world.dashCooldown <= 0 && world.dashTime <= 0 && player.moving) {
    const len = Math.hypot(mx, my) || 1;
    world.dashX = mx / len;
    world.dashY = my / len;
    world.dashTime = DASH_SECONDS;
    world.dashCooldown = DASH_COOLDOWN_SECONDS;
    events |= EVENT_DASH;
  }
  if (world.dashTime > 0) {
    world.dashTime -= dt;
    world.dashing = true;
    moveWithWalls(world, player, world.dashX * DASH_SPEED * dt, world.dashY * DASH_SPEED * dt);
  } else {
    world.dashing = false;
    if (player.moving) {
      if (mx !== 0) player.facing = mx > 0 ? 1 : -1;
      player.walkPhase += dt * 11;
      moveWithWalls(world, player, mx * PLAYER_SPEED * dt, my * PLAYER_SPEED * dt);
    }
  }
  if (player.moving || world.dashing) {
    const tile = tileOf(player.x, player.y);
    if (tile.x !== player.lastTile.x || tile.y !== player.lastTile.y) {
      player.lastTile = tile;
      world.distanceTiles += 1;
      world.score += TILE_SCORE;
    }
  }

  updateFarmer(world, dt);
  updateDog(world, dt);
  updateKnives(world, dt);

  // Spotted: the farmer is close and the turkey is out in the open.
  const farmerDist = dist(world.farmer, player) / TILE;
  const wasSpotted = world.spotted;
  world.spotted = farmerDist <= SPOT_RADIUS_TILES && !playerHidden(world);
  if (world.spotted && !wasSpotted) events |= EVENT_SPOTTED;

  // Corn pickup: chains into a combo while the window holds.
  for (const cob of world.corn) {
    if (!cob.taken && dist(cob, player) < TILE * 0.55) {
      cob.taken = true;
      world.cornEaten += 1;
      world.combo = world.comboTimer > 0 ? Math.min(world.combo + 1, COMBO_MAX) : 1;
      world.comboTimer = COMBO_WINDOW_SECONDS;
      if (world.combo > world.bestCombo) world.bestCombo = world.combo;
      world.score += CORN_SCORE * world.combo;
      events |= EVENT_PICKUP;
      if (world.combo >= 2) events |= EVENT_COMBO;
    }
  }
  // Golden feather: a shield for the next hit.
  for (const feather of world.feathers) {
    if (!feather.taken && dist(feather, player) < TILE * 0.55) {
      feather.taken = true;
      world.shield = SHIELD_SECONDS;
      world.score += FEATHER_SCORE;
      events |= EVENT_FEATHER;
    }
  }
  // Pumpkin: a life back, or points when already full.
  for (const pumpkin of world.pumpkins) {
    if (!pumpkin.taken && dist(pumpkin, player) < TILE * 0.55) {
      pumpkin.taken = true;
      if (world.lives < START_LIVES) world.lives += 1;
      else world.score += PUMPKIN_SCORE;
      events |= EVENT_PUMPKIN;
    }
  }

  // Ovens burn on touch.
  for (const oven of world.ovens) {
    if (dist(oven, player) < TILE * 0.62) {
      events |= hurtPlayer(world, 'oven');
      if (world.over) return events;
    }
  }
  // Knives cut on touch.
  for (const pos of knifePositions(world)) {
    if (dist(pos, player) < TILE * 0.55) {
      events |= hurtPlayer(world, 'knife');
      if (world.over) return events;
    }
  }
  // The farmer and his dog catch on touch.
  if (dist(world.farmer, player) < TILE * 0.62 || dist(world.dog, player) < TILE * 0.58) {
    events |= hurtPlayer(world, 'caught');
    if (world.over) return events;
  }

  // Reached the gate: next level, or the great escape on the last one.
  const exitPx = tileCenter(EXIT);
  if (dist(exitPx, player) < TILE * 0.6) {
    const timeBonus = Math.max(0, world.level.timeBonus - Math.floor(world.levelTime) * 2);
    world.score += LEVEL_CLEAR_SCORE + timeBonus;
    if (world.levelIndex >= LEVELS.length - 1) {
      world.over = true;
      world.won = true;
      return events | EVENT_LEVEL_CLEAR | EVENT_ESCAPED;
    }
    setupLevel(world, world.levelIndex + 1);
    world.banner = `LEVEL ${world.levelIndex} CLEAR!  +${LEVEL_CLEAR_SCORE + timeBonus}`;
    world.bannerTime = 2.2;
    return events | EVENT_LEVEL_CLEAR;
  }
  return events;
}

// Distance left to the gate, in tiles along the shortest path.
export function distanceToExit(world) {
  const tile = tileOf(world.player.x, world.player.y);
  return findPath(world.grid, tile, EXIT).length;
}

export function exitProgress(world) {
  const left = distanceToExit(world);
  return Math.max(0, Math.min(1, 1 - left / world.maxExitDistance));
}

export function exitTileCenter() {
  return tileCenter(EXIT);
}

export function spawnTileCenter() {
  return tileCenter(SPAWN);
}
