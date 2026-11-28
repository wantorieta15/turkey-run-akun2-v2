// The night maze: a cornfield (farmyard, maze) or a kitchen floor plan,
// carved by a recursive backtracker, then loosened with a few extra gaps
// so the turkey always has more than one way out. Also owns the grid
// pathfinding the farmer, the dog and the screenshot autopilot share.

import { MAZE_COLS, MAZE_ROWS } from './config.js';
import { makeRandom, shuffleInPlace } from './random.js';

export const WALL = 1;
export const FLOOR = 0;

export function buildMaze(seed, extraGaps) {
  const rng = makeRandom(seed);
  const grid = [];
  for (let y = 0; y < MAZE_ROWS; y += 1) {
    grid.push(new Array(MAZE_COLS).fill(WALL));
  }
  // Recursive backtracker over the rooms at odd coordinates.
  const stack = [[1, 1]];
  grid[1][1] = FLOOR;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx > 0 && nx < MAZE_COLS - 1 && ny > 0 && ny < MAZE_ROWS - 1 && grid[ny][nx] === WALL) {
        options.push([nx, ny, cx + dx / 2, cy + dy / 2]);
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    shuffleInPlace(rng, options);
    const [nx, ny, wx, wy] = options[0];
    grid[wy][wx] = FLOOR;
    grid[ny][nx] = FLOOR;
    stack.push([nx, ny]);
  }
  // Knock a few extra holes so chases stay fair: never a perfect maze.
  let gaps = extraGaps;
  let guard = 0;
  while (gaps > 0 && guard < 400) {
    guard += 1;
    const x = 1 + Math.floor(rng() * (MAZE_COLS - 2));
    const y = 1 + Math.floor(rng() * (MAZE_ROWS - 2));
    if (grid[y][x] !== WALL) continue;
    const horizontal = grid[y][x - 1] === FLOOR && grid[y][x + 1] === FLOOR;
    const vertical = grid[y - 1][x] === FLOOR && grid[y + 1][x] === FLOOR;
    if (horizontal !== vertical) {
      grid[y][x] = FLOOR;
      gaps -= 1;
    }
  }
  return { grid, rng };
}

export function isFloor(grid, x, y) {
  if (x < 0 || y < 0 || x >= MAZE_COLS || y >= MAZE_ROWS) return false;
  return grid[y][x] === FLOOR;
}

export function floorTiles(grid) {
  const tiles = [];
  for (let y = 0; y < MAZE_ROWS; y += 1) {
    for (let x = 0; x < MAZE_COLS; x += 1) {
      if (grid[y][x] === FLOOR) tiles.push({ x, y });
    }
  }
  return tiles;
}

// Breadth-first shortest path on the grid. Returns an array of {x, y}
// tiles from the tile after `from` up to and including `to`, or [] when
// no route exists. `blocked` is an optional Set of "x,y" tiles to avoid.
export function findPath(grid, from, to, blocked) {
  const key = (x, y) => `${x},${y}`;
  if (!isFloor(grid, to.x, to.y) || !isFloor(grid, from.x, from.y)) return [];
  if (from.x === to.x && from.y === to.y) return [];
  const prev = new Map();
  const seen = new Set([key(from.x, from.y)]);
  const queue = [{ x: from.x, y: from.y }];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!isFloor(grid, nx, ny) || seen.has(key(nx, ny))) continue;
      if (blocked && blocked.has(key(nx, ny))) continue;
      seen.add(key(nx, ny));
      prev.set(key(nx, ny), cur);
      if (nx === to.x && ny === to.y) {
        const path = [{ x: nx, y: ny }];
        let step = cur;
        while (!(step.x === from.x && step.y === from.y)) {
          path.unshift(step);
          step = prev.get(key(step.x, step.y));
        }
        return path;
      }
      queue.push({ x: nx, y: ny });
    }
  }
  return [];
}

export function pathLength(grid, from, to) {
  return findPath(grid, from, to).length;
}

// A straight corridor run (for a patrolling carving knife): the longest
// horizontal or vertical stretch of floor through `tile`.
export function corridorRun(grid, tile) {
  let x0 = tile.x;
  let x1 = tile.x;
  while (isFloor(grid, x0 - 1, tile.y)) x0 -= 1;
  while (isFloor(grid, x1 + 1, tile.y)) x1 += 1;
  let y0 = tile.y;
  let y1 = tile.y;
  while (isFloor(grid, tile.x, y0 - 1)) y0 -= 1;
  while (isFloor(grid, tile.x, y1 + 1)) y1 += 1;
  if (x1 - x0 >= y1 - y0) return { axis: 'x', from: x0, to: x1, fixed: tile.y };
  return { axis: 'y', from: y0, to: y1, fixed: tile.x };
}
