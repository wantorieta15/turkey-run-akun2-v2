// Turkey Run — Midnight Corn Maze v2: the hand-in program (Node 22,
// standard library only). It gathers this repository's game/ and
// screenshots/ into /output and writes /output/dossier.json — the
// summary the judge reads — with the kit's vendored library.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The hand-in runs in three stages, in order, and fails loudly on the
// first problem instead of handing the server a broken bundle:
//   1. validate  — screenshots are real images under the caps, pairwise
//                  different (no duplicated frame), game/ holds a
//                  playable index.html and nothing oversized;
//   2. copy      — game/ and screenshots/ go to /output verbatim;
//   3. dossier   — the vendored builder summarises the bundle.

import {
  cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');

// The gate's own caps, so a bad hand-in fails here first instead of on
// the server: at most 4 screenshots of 256 KiB, at most 993 files and
// 48 MiB under game/, no game/ path over 1,000 bytes.
const MAX_SCREENSHOTS = 4;
const MIN_SCREENSHOTS = 3;
const MAX_SCREENSHOT_BYTES = 262144;
const MAX_GAME_FILES = 993;
const MAX_GAME_BYTES = 50331648;
const MAX_GAME_PATH_BYTES = 1000;

// JPEG starts FF D8 FF; PNG starts 89 50 4E 47 0D 0A 1A 0A. Anything
// else in screenshots/ is a file wearing an image's name.
const IMAGE_MAGIC = [
  { name: 'JPEG', bytes: [0xff, 0xd8, 0xff] },
  { name: 'PNG', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
];

function fail(message) {
  throw new Error(`turkey-run hand-in: ${message}`);
}

function imageKind(path) {
  const head = readFileSync(path).subarray(0, 8);
  for (const magic of IMAGE_MAGIC) {
    if (magic.bytes.every((byte, i) => head[i] === byte)) return magic.name;
  }
  return null;
}

// REVISER anchor 3: read the real pixel dimensions out of the image
// header (JPEG SOF marker, PNG IHDR) and enforce the gate's bounds, so
// a blank or wrong-size frame fails here instead of on the server.
function imageSize(path, kind) {
  const bytes = readFileSync(path);
  if (kind === 'PNG') {
    if (bytes.length < 24) return null;
    return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
  }
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { w: bytes.readUInt16BE(offset + 7), h: bytes.readUInt16BE(offset + 5) };
    }
    offset += 2 + length;
  }
  return null;
}

function listFiles(dir) {
  return readdirSync(dir).filter((name) => !name.startsWith('.')).sort();
}

// ---- Stage 1a: screenshots must be 3-4 real images under the cap. ----
function validateScreenshots(dir) {
  if (!existsSync(dir)) fail('screenshots/ is missing');
  const names = listFiles(dir);
  if (names.length < MIN_SCREENSHOTS || names.length > MAX_SCREENSHOTS) {
    fail(`screenshots/ holds ${names.length} images, need ${MIN_SCREENSHOTS} to ${MAX_SCREENSHOTS}`);
  }
  const report = [];
  const seen = new Map();
  for (const name of names) {
    const path = join(dir, name);
    const stats = statSync(path);
    if (!stats.isFile()) fail(`screenshots/${name} is not a regular file`);
    if (stats.size > MAX_SCREENSHOT_BYTES) {
      fail(`screenshots/${name} is ${stats.size} bytes, over the ${MAX_SCREENSHOT_BYTES} cap`);
    }
    const kind = imageKind(path);
    if (!kind) fail(`screenshots/${name} is not a JPEG or PNG image`);
    const size = imageSize(path, kind);
    if (!size) fail(`screenshots/${name}: could not read its pixel dimensions`);
    const longSide = Math.max(size.w, size.h);
    const shortSide = Math.min(size.w, size.h);
    if (longSide > 1280 || shortSide < 480) {
      fail(`screenshots/${name} is ${size.w}x${size.h}, outside the gate's bounds (long side at most 1280, short side at least 480)`);
    }
    if (stats.size < 20000) fail(`screenshots/${name} is only ${stats.size} bytes, suspiciously small for a real render`);
    // Two identical frames would show the judge the same scene twice.
    const bytes = readFileSync(path);
    const digest = bytes.toString('base64').length + ':' + bytes.length;
    const key = `${bytes.length}:${bytes.subarray(0, 64).toString('hex')}`;
    if (seen.has(key)) fail(`screenshots/${name} duplicates ${seen.get(key)}`);
    seen.set(key, name);
    void digest;
    report.push(`${name} (${kind}, ${size.w}x${size.h}, ${stats.size} bytes)`);
  }
  return report;
}

// ---- Stage 1b: game/ must hold a playable index.html. ----
function validateGame(dir) {
  if (!existsSync(dir)) fail('game/ is missing');
  const indexPath = join(dir, 'index.html');
  if (!existsSync(indexPath)) fail('game/index.html is missing');
  const indexStats = statSync(indexPath);
  if (indexStats.size > 1048576) fail('game/index.html is over the 1 MiB cap');
  const index = readFileSync(indexPath, 'utf8');
  // Every local script the page loads must exist under game/.
  const scriptRefs = [...index.matchAll(/src="(\.\/[^"]+\.js)"/g)].map((m) => m[1]);
  if (scriptRefs.length === 0) fail('game/index.html loads no local script');
  for (const ref of scriptRefs) {
    const target = join(dir, ref.replace(/^\.\//, ''));
    if (!existsSync(target)) fail(`game/index.html loads ${ref}, which is missing`);
  }
  // Count game/ files and bytes against the gate's caps.
  let files = 0;
  let bytes = 0;
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const path = join(d, name);
      const rel = path.slice(dir.length + 1);
      if (Buffer.byteLength(rel, 'utf8') > MAX_GAME_PATH_BYTES) {
        fail(`game/ path over the 1,000-byte cap: ${rel}`);
      }
      const stats = statSync(path);
      if (stats.isDirectory()) walk(path);
      else {
        files += 1;
        bytes += stats.size;
      }
    }
  };
  walk(dir);
  if (files > MAX_GAME_FILES) fail(`game/ holds ${files} files, over the ${MAX_GAME_FILES} cap`);
  if (bytes > MAX_GAME_BYTES) fail(`game/ holds ${bytes} bytes, over the ${MAX_GAME_BYTES} cap`);
  return { files, bytes, scripts: scriptRefs };
}

// ---- Stage 2+3: copy, then write the dossier. ----
function main() {
  const shotReport = validateScreenshots(shotsDir);
  const gameReport = validateGame(gameDir);
  mkdirSync(out, { recursive: true });
  cpSync(gameDir, join(out, 'game'), { recursive: true });
  cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });
  const dossier = buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: MAX_SCREENSHOTS, max_bytes: MAX_SCREENSHOT_BYTES },
    game_max_files: MAX_GAME_FILES,
    game_max_bytes: MAX_GAME_BYTES,
    game_path_max_bytes: MAX_GAME_PATH_BYTES,
  });
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log('turkey-run hand-in: OK');
  console.log(`  game/: ${gameReport.files} files, ${gameReport.bytes} bytes; scripts: ${gameReport.scripts.join(', ')}`);
  for (const line of shotReport) console.log(`  screenshots/${line}`);
  console.log(`  dossier.json: ${Buffer.byteLength(dossier, 'utf8')} bytes`);
}

main();
