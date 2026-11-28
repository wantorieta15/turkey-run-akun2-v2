// The renderer: everything the player sees, drawn on one canvas with
// plain 2D shapes — no image assets. Maze tiles, hand-drawn sprites
// (turkey, farmer, dog, oven, knife, corn), moonlight darkness, the HUD
// bar and the title / caught / escaped screens.
//
// v2 direction — "moonlit, not pitch black": v1's night veil (0.46) and
// narrow light pool (230) made the maze go nearly black when the frame
// was shrunk to a contact sheet. The veil is now 0.30, the player's pool
// is 300 wide, the dirt paths are warm and bright, the corn is saturated
// green, and every actor is drawn bigger, so the frame reads as a night
// game at a glance. The farmer finally carries his pitchfork, the knife
// leaves a motion streak, and the HUD shows the v2 verbs: combo, dash
// readiness and the golden-feather shield.

import {
  TILE, MAZE_COLS, MAZE_ROWS, HUD_H, VIEW_W, VIEW_H, PLAYER_RADIUS,
  PLAYER_LIGHT_RADIUS, NIGHT_ALPHA, VIGNETTE_ALPHA, DASH_COOLDOWN_SECONDS,
} from './config.js';
import { exitTileCenter } from './world.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_CAUGHT, SCREEN_ESCAPED, SCREEN_PAUSED } from './world.js';

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return (((h ^ (h >> 16)) >>> 0) % 1000) / 1000;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawHeart(ctx, x, y, size, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 16, size / 16);
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.bezierCurveTo(-9, -3, -5, -9, 0, -4);
  ctx.bezierCurveTo(5, -9, 9, -3, 0, 5);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = '#ff4d6d';
    ctx.fill();
  } else {
    ctx.strokeStyle = '#7a5a52';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const dark = document.createElement('canvas');
  dark.width = VIEW_W;
  dark.height = VIEW_H;
  const darkCtx = dark.getContext('2d');
  const particles = [];
  const ui = { startButton: null, restartButton: null };

  function burst(x, y, kind) {
    const colors = kind === 'corn' ? ['#ffd94d', '#ffb347', '#fff3b0']
      : kind === 'feather' ? ['#ffe9a0', '#ffd94d', '#fffbe0']
      : kind === 'dust' ? ['#d8c9a8', '#b09a6a', '#fff3b0']
      : ['#ffb347', '#ff7b2f', '#ffe9b0'];
    const count = kind === 'dust' ? 10 : 14;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 90;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        life: 0.5 + Math.random() * 0.4,
        age: 0,
        size: 2 + Math.random() * 3.5,
        color: colors[i % colors.length],
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 140 * dt;
      if (p.age >= p.life) particles.splice(i, 1);
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Moonlit dirt paths: warm and bright, so the corridors read against
  // the corn even under the night veil. Kitchen tiles are pale checker
  // stone instead of dark brown.
  function drawFloorTile(x, y, theme, time) {
    const px = x * TILE;
    const py = HUD_H + y * TILE;
    const h = hash2(x, y);
    if (theme === 'kitchen') {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#8a7660' : '#7d6b55';
    } else if (theme === 'maze') {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#453619' : '#3d2f15';
    } else {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#4e3d22' : '#463720';
    }
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = 'rgba(255, 220, 140, 0.08)';
    ctx.beginPath();
    ctx.arc(px + 8 + h * 30, py + 10 + hash2(y, x) * 26, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.10)';
    ctx.beginPath();
    ctx.arc(px + 14 + hash2(x + 9, y) * 22, py + 30 + hash2(x, y + 5) * 12, 1.6, 0, Math.PI * 2);
    ctx.fill();
    if (theme !== 'kitchen' && h > 0.86) {
      // A stray dry leaf on the ground.
      ctx.fillStyle = '#a8823a';
      ctx.save();
      ctx.translate(px + 24, py + 24);
      ctx.rotate(h * 3);
      ctx.fillRect(-5, -2, 10, 4);
      ctx.restore();
    }
  }

  // Three seeded corn-wall variants break the repetition: tall stalks
  // with a ripe golden cob, a dense young stand, and a dry patch with
  // fallen leaves and a bare stalk. The base green is brighter than v1
  // and varies per tile so no two neighbours are the same shade.
  function drawCornWall(x, y, time) {
    const px = x * TILE;
    const py = HUD_H + y * TILE;
    const h = hash2(x, y);
    const variant = Math.floor(h * 3);
    const bases = ['#2e541f', '#38651f', '#28461a'];
    ctx.fillStyle = bases[variant];
    ctx.fillRect(px, py, TILE, TILE);
    const sway = Math.sin(time * 1.4 + x * 0.7 + y) * 2;
    const stalk = (sx, top, leaf, stem) => {
      ctx.strokeStyle = stem;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(sx, py + TILE);
      ctx.quadraticCurveTo(sx + sway, py + 24, sx + sway * 1.4, py + top);
      ctx.stroke();
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.ellipse(sx + sway, py + 14, 7, 3.5, -0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(sx + sway, py + 22, 6, 3, 0.7, 0, Math.PI * 2);
      ctx.fill();
    };
    if (variant === 0) {
      // Tall stand with a ripe cob peeking out of the middle stalk.
      for (let i = 0; i < 3; i += 1) {
        stalk(px + 9 + i * 15 + sway * (i % 2 === 0 ? 1 : -1) * 0.5, 4 + hash2(x + i, y) * 8, '#7cc24a', i === 1 ? '#5da838' : '#4d8a2c');
      }
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.ellipse(px + 24 + sway, py + 26, 4.5, 8, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4d8a2c';
      ctx.beginPath();
      ctx.ellipse(px + 20 + sway, py + 30, 4, 2.5, -0.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (variant === 1) {
      // Dense young stand: four shorter, brighter stalks.
      for (let i = 0; i < 4; i += 1) {
        stalk(px + 6 + i * 11, 12 + hash2(x, y + i) * 6, '#8fd14f', '#6aa83a');
      }
    } else {
      // Dry patch: two bare stalks, fallen leaves, bare earth showing.
      ctx.fillStyle = '#33260f';
      ctx.fillRect(px + 4, py + 34, TILE - 8, 10);
      for (let i = 0; i < 2; i += 1) {
        stalk(px + 13 + i * 22, 10 + hash2(x + i, y) * 6, '#a89a4a', '#7a6a2c');
      }
      ctx.fillStyle = '#c9a86a';
      ctx.save();
      ctx.translate(px + 24, py + 38);
      ctx.rotate(h * 3);
      ctx.fillRect(-6, -2, 12, 4);
      ctx.restore();
      ctx.fillStyle = '#e0c078';
      ctx.save();
      ctx.translate(px + 12, py + 30);
      ctx.rotate(h * 5);
      ctx.fillRect(-4, -1.5, 8, 3);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(px, py + TILE - 4, TILE, 4);
  }

  function drawKitchenWall(x, y) {
    const px = x * TILE;
    const py = HUD_H + y * TILE;
    ctx.fillStyle = '#5a4028';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#7a5a38';
    ctx.fillRect(px + 2, py + 2, TILE - 4, 12);
    ctx.fillStyle = '#9a7a50';
    ctx.fillRect(px + 2, py + 2, TILE - 4, 3);
    ctx.fillStyle = '#453017';
    ctx.fillRect(px + 6, py + 20, 12, 22);
    ctx.fillRect(px + 30, py + 20, 12, 22);
    ctx.fillStyle = '#e0c078';
    ctx.fillRect(px + 21, py + 28, 6, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(px + 2, py + 16, TILE - 4, 2);
  }

  function drawTallCorn(x, y, time, foreground) {
    const px = x * TILE;
    const py = HUD_H + y * TILE;
    const sway = Math.sin(time * 1.8 + x + y * 0.5) * 2.5;
    ctx.globalAlpha = foreground ? 0.92 : 1;
    for (let i = 0; i < 4; i += 1) {
      const sx = px + 6 + i * 11;
      ctx.strokeStyle = foreground ? '#8fd14f' : '#6aa83a';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(sx, py + TILE);
      ctx.quadraticCurveTo(sx + sway, py + 20, sx + sway * 1.5, py + 2);
      ctx.stroke();
      ctx.fillStyle = '#9adb5a';
      ctx.beginPath();
      ctx.ellipse(sx + sway, py + 12, 6, 3, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (foreground) {
      ctx.globalAlpha = 1;
      return;
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(20, 60, 10, 0.18)';
    ctx.fillRect(px, py, TILE, TILE);
  }

  function drawTorch(t, time) {
    const flick = Math.sin(time * 9 + t.phase) * 0.5 + Math.sin(time * 23 + t.phase * 2) * 0.5;
    ctx.fillStyle = '#6a4520';
    ctx.fillRect(t.x - 2, t.y - 6, 4, 16);
    const r = 7 + flick * 1.5;
    const grad = ctx.createRadialGradient(t.x, t.y - 10, 1, t.x, t.y - 10, r * 2.4);
    grad.addColorStop(0, 'rgba(255, 240, 170, 0.95)');
    grad.addColorStop(0.4, 'rgba(255, 170, 60, 0.7)');
    grad.addColorStop(1, 'rgba(255, 120, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(t.x, t.y - 10, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffcf4d';
    ctx.beginPath();
    ctx.ellipse(t.x, t.y - 10, r * 0.55, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff8c1a';
    ctx.beginPath();
    ctx.ellipse(t.x, t.y - 7, r * 0.35, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawOven(o, time) {
    const pulse = 0.5 + Math.sin(time * 3 + o.phase) * 0.5;
    const glow = ctx.createRadialGradient(o.x, o.y, 4, o.x, o.y, 60 + pulse * 16);
    glow.addColorStop(0, `rgba(255, 120, 20, ${0.55 + pulse * 0.25})`);
    glow.addColorStop(1, 'rgba(255, 120, 20, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(o.x, o.y, 60 + pulse * 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6a452c';
    roundRect(ctx, o.x - 21, o.y - 19, 42, 38, 4);
    ctx.fill();
    ctx.fillStyle = '#8a5a38';
    roundRect(ctx, o.x - 21, o.y - 19, 42, 8, 4);
    ctx.fill();
    ctx.fillStyle = '#1a0d06';
    roundRect(ctx, o.x - 12, o.y - 6, 24, 18, 3);
    ctx.fill();
    ctx.fillStyle = `rgba(255, ${110 + Math.floor(pulse * 70)}, 30, 0.95)`;
    ctx.beginPath();
    ctx.moveTo(o.x - 9, o.y + 10);
    ctx.quadraticCurveTo(o.x - 4, o.y - 2 - pulse * 5, o.x, o.y + 2);
    ctx.quadraticCurveTo(o.x + 4, o.y - 2 - pulse * 5, o.x + 9, o.y + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#453017';
    ctx.fillRect(o.x - 4, o.y - 28, 8, 9);
    ctx.fillStyle = '#ff5a1a';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', o.x, o.y - 32);
  }

  // The carving knife, drawn 1.3x bigger than v1 with a motion streak
  // along its patrol run, so it reads as a moving blade, not a grey dot.
  function drawKnife(pos, knife, time) {
    const angle = knife.run.axis === 'x' ? (knife.dir > 0 ? 0 : Math.PI) : (knife.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-Math.cos(angle) * 26, -Math.sin(angle) * 26);
    ctx.lineTo(-Math.cos(angle) * 12, -Math.sin(angle) * 12);
    ctx.stroke();
    ctx.rotate(angle + Math.sin(time * 6 + knife.phase) * 0.06);
    const glint = ctx.createLinearGradient(-20, 0, 24, 0);
    glint.addColorStop(0, '#f2f5f9');
    glint.addColorStop(0.6, '#aab4c2');
    glint.addColorStop(1, '#e8edf2');
    ctx.fillStyle = glint;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(3, -6.5);
    ctx.lineTo(-15, -5);
    ctx.lineTo(-15, 5);
    ctx.lineTo(3, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2b1a10';
    ctx.fillRect(-28, -5, 14, 10);
    ctx.fillStyle = '#c9a86a';
    ctx.fillRect(-15, -5, 2.5, 10);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(18, -2.5);
    ctx.lineTo(-8, -3.5);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 90, 60, 0.45)';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 24 + Math.sin(time * 5 + knife.phase) * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCornCob(cob, time) {
    const bob = Math.sin(time * 2.4 + cob.bob) * 2;
    ctx.save();
    ctx.translate(cob.x, cob.y + bob);
    ctx.fillStyle = '#4d8a2c';
    ctx.beginPath();
    ctx.ellipse(-7, 2, 7, 3.5, -0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(7, 2, 7, 3.5, 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.ellipse(0, -2, 7.5, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8a91c';
    for (let r = -1; r <= 1; r += 1) {
      for (let c = -1; c <= 1; c += 1) {
        ctx.beginPath();
        ctx.arc(c * 4, -2 + r * 6, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // A golden feather: a glowing shield pickup, impossible to miss.
  function drawFeather(feather, time) {
    const bob = Math.sin(time * 2.4 + feather.bob) * 2.5;
    const glow = ctx.createRadialGradient(feather.x, feather.y + bob, 2, feather.x, feather.y + bob, 30);
    glow.addColorStop(0, 'rgba(255, 233, 160, 0.55)');
    glow.addColorStop(1, 'rgba(255, 233, 160, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(feather.x, feather.y + bob, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(feather.x, feather.y + bob);
    ctx.rotate(-0.6 + Math.sin(time * 2 + feather.bob) * 0.15);
    ctx.fillStyle = '#ffe9a0';
    ctx.beginPath();
    ctx.ellipse(0, 0, 5, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d8a920';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(0, 11);
    ctx.stroke();
    ctx.restore();
  }

  // A pumpkin: a life back, drawn fat and orange with a green stalk.
  function drawPumpkin(pumpkin, time) {
    const bob = Math.sin(time * 2.4 + pumpkin.bob) * 2;
    ctx.save();
    ctx.translate(pumpkin.x, pumpkin.y + bob);
    ctx.fillStyle = '#ff7b2f';
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e85d10';
    ctx.beginPath();
    ctx.ellipse(-5, 0, 4, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(5, 0, 4, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7ed957';
    ctx.fillRect(-2, -14, 4, 6);
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(-4, -2, 1.5, 0, Math.PI * 2);
    ctx.arc(4, -2, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGate(world, time) {
    const exit = exitTileCenter();
    const glow = 0.6 + Math.sin(time * 2) * 0.25;
    const grad = ctx.createRadialGradient(exit.x, exit.y, 4, exit.x, exit.y, 64);
    grad.addColorStop(0, `rgba(180, 255, 150, ${0.5 * glow})`);
    grad.addColorStop(1, 'rgba(180, 255, 150, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(exit.x, exit.y, 64, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6a4520';
    ctx.fillRect(exit.x - 22, exit.y - 20, 5, 40);
    ctx.fillRect(exit.x + 17, exit.y - 20, 5, 40);
    ctx.fillStyle = '#8a5f30';
    ctx.fillRect(exit.x - 24, exit.y - 24, 48, 7);
    ctx.strokeStyle = '#d8ffb0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(exit.x - 16, exit.y + 6);
    ctx.lineTo(exit.x + 16, exit.y + 6);
    ctx.lineTo(exit.x + 10, exit.y);
    ctx.moveTo(exit.x + 16, exit.y + 6);
    ctx.lineTo(exit.x + 10, exit.y + 12);
    ctx.stroke();
  }

  // REVISER: the gate label used to be drawn inside drawGate, before the
  // actors — so the turkey standing on the exit covered it ("B...OR" on
  // the escape shot). The label is now drawn last, after every actor and
  // knife, and sits higher, so it is never covered.
  function drawGateLabel(world) {
    const exit = exitTileCenter();
    ctx.fillStyle = '#a8e063';
    ctx.font = 'bold 12px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    const gateLabel = world.levelIndex >= 2 ? 'BACK DOOR' : 'FOREST →';
    const labelW = ctx.measureText(gateLabel).width + 14;
    ctx.fillStyle = 'rgba(10, 25, 5, 0.85)';
    roundRect(ctx, exit.x - labelW / 2, exit.y - 50, labelW, 17, 8);
    ctx.fill();
    ctx.fillStyle = '#c8ffb0';
    ctx.fillText(gateLabel, exit.x, exit.y - 37);
    ctx.textAlign = 'left';
  }

  // The hero, drawn bigger than v1 (body 17x15 instead of 15x13) with a
  // brighter halo, so the eye finds the turkey first even on a shrunk
  // contact sheet. A gold ring shows while the feather shield is up,
  // and a dust trail follows a dash.
  function drawTurkey(player, world, time, hidden) {
    const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * 3 : Math.sin(time * 2) * 1;
    const legSwing = player.moving ? Math.sin(player.walkPhase) * 5 : 0;
    ctx.save();
    ctx.translate(player.x, player.y - bob);
    if (hidden) ctx.globalAlpha = 0.75;
    if (player.facing < 0) ctx.scale(-1, 1);
    // Feather fan.
    ctx.fillStyle = '#7a4a22';
    for (let i = -2; i <= 2; i += 1) {
      ctx.save();
      ctx.rotate(i * 0.42);
      ctx.beginPath();
      ctx.ellipse(-13, -9, 7.5, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i === 0 ? '#a9713a' : '#7a4a22';
      ctx.restore();
    }
    // Legs.
    ctx.strokeStyle = '#ff9d2e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-4, 11);
    ctx.lineTo(-4 + legSwing, 18);
    ctx.moveTo(4, 11);
    ctx.lineTo(4 - legSwing, 18);
    ctx.stroke();
    // Body.
    const bodyGrad = ctx.createRadialGradient(-3, -4, 2, 0, 0, 22);
    bodyGrad.addColorStop(0, '#b07a42');
    bodyGrad.addColorStop(1, '#7a4a22');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5e3a1a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Wing.
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath();
    ctx.ellipse(-3, 1, 9, 7, -0.4, 0, Math.PI * 2);
    ctx.fill();
    // Head, beak, wattle, eye.
    ctx.fillStyle = '#c98d54';
    ctx.beginPath();
    ctx.arc(11, -14, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff8c1a';
    ctx.beginPath();
    ctx.moveTo(17, -16);
    ctx.lineTo(25, -13);
    ctx.lineTo(17, -10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e23b3b';
    ctx.beginPath();
    ctx.ellipse(14, -6, 2.5, 4.5, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(12, -16, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (world.shield > 0) {
      ctx.strokeStyle = 'rgba(255, 233, 160, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(player.x, player.y - bob, 26 + Math.sin(time * 5) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (hidden) {
      ctx.fillStyle = 'rgba(190, 255, 150, 0.9)';
      ctx.font = 'bold 10px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HIDDEN', player.x, player.y - 32);
    }
  }

  // The farmer, now carrying his pitchfork — the chase reads as a threat,
  // not a stroll. Bigger body, brighter shirt, lantern dot kept.
  function drawFarmer(farmer, time) {
    const legSwing = farmer.moving ? Math.sin(farmer.walkPhase) * 4 : 0;
    ctx.save();
    ctx.translate(farmer.x, farmer.y);
    ctx.strokeStyle = '#2b4a7a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-4, 8);
    ctx.lineTo(-4 + legSwing, 16);
    ctx.moveTo(4, 8);
    ctx.lineTo(4 - legSwing, 16);
    ctx.stroke();
    // Pitchfork in the right hand, tines up.
    ctx.strokeStyle = '#8a7a5a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(13, 14);
    ctx.lineTo(19, -18);
    ctx.stroke();
    ctx.strokeStyle = '#d8d2c0';
    ctx.lineWidth = 2;
    for (let t = -1; t <= 1; t += 1) {
      ctx.beginPath();
      ctx.moveTo(19 + t * 4, -18);
      ctx.lineTo(19 + t * 4, -26);
      ctx.stroke();
    }
    // Overalls + red shirt.
    ctx.fillStyle = '#d43d2a';
    roundRect(ctx, -12, -11, 24, 19, 5);
    ctx.fill();
    ctx.fillStyle = '#2b4a7a';
    ctx.fillRect(-12, -2, 24, 11);
    ctx.fillStyle = '#c9a86a';
    ctx.fillRect(-2, -2, 4, 4);
    // Head + beard + straw hat.
    ctx.fillStyle = '#e8b88a';
    ctx.beginPath();
    ctx.arc(0, -18, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8e0cc';
    ctx.beginPath();
    ctx.ellipse(0, -12, 6.5, 4.5, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = '#e8c93a';
    ctx.beginPath();
    ctx.ellipse(0, -23, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -25, 7.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(-3, -19, 1.5, 0, Math.PI * 2);
    ctx.arc(3, -19, 1.5, 0, Math.PI * 2);
    ctx.fill();
    // Lantern glow dot.
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.arc(-14, 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDog(dog, time) {
    const wag = Math.sin(time * 10) * 0.4;
    const legSwing = dog.moving ? Math.sin(dog.walkPhase) * 4 : 0;
    ctx.save();
    ctx.translate(dog.x, dog.y);
    const dir = dog.moving ? Math.sign(dog.x - (dog.px || dog.x)) || 1 : 1;
    if (dir < 0) ctx.scale(-1, 1);
    dog.px = dog.x;
    ctx.strokeStyle = '#6b4a2c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, 6);
    ctx.lineTo(-6 + legSwing, 13);
    ctx.moveTo(6, 6);
    ctx.lineTo(6 - legSwing, 13);
    ctx.stroke();
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b4a2c';
    ctx.beginPath();
    ctx.ellipse(-14, -4, 5, 3.5, wag, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath();
    ctx.arc(13, -6, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5e3a1a';
    ctx.beginPath();
    ctx.ellipse(10, -11, 3, 5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(16, -11, 3, 5, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(19, -7, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(15, -4, 1.4, 0, Math.PI * 2);
    ctx.fill();
    if (dog.sniffing > 0) {
      // v1 drew the sniff text bare, and it landed on top of the turkey
      // whenever the dog closed in. A dark pill keeps it readable and
      // off the hero.
      ctx.fillStyle = 'rgba(10, 10, 10, 0.72)';
      roundRect(ctx, -34, -34, 68, 15, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = 'bold 10px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('sniff sniff…', 0, -23);
    }
    ctx.restore();
  }

  // Moonlight, not pitch black: a thinner veil (NIGHT_ALPHA 0.30, was
  // 0.46) and a wider player pool (300, was 230), so the maze, the corn
  // and the turkey all stay readable when the frame is shrunk.
  function applyNightLight(world, time) {
    darkCtx.clearRect(0, 0, VIEW_W, VIEW_H);
    darkCtx.fillStyle = `rgba(5, 7, 22, ${NIGHT_ALPHA})`;
    darkCtx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
    darkCtx.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r) => {
      const g = darkCtx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      darkCtx.fillStyle = g;
      darkCtx.beginPath();
      darkCtx.arc(x, y, r, 0, Math.PI * 2);
      darkCtx.fill();
    };
    hole(world.player.x, world.player.y, PLAYER_LIGHT_RADIUS);
    hole(world.farmer.x, world.farmer.y, 120);
    for (const t of world.torches) hole(t.x, t.y - 10, 140);
    for (const o of world.ovens) hole(o.x, o.y, 100);
    const exit = exitTileCenter();
    hole(exit.x, exit.y, 130);
    darkCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(dark, 0, 0);
    // Vignette, gentler than v1.
    const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.32, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${VIGNETTE_ALPHA})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
  }

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function drawHud(world, screen, muted) {
    const grad = ctx.createLinearGradient(0, 0, 0, HUD_H);
    grad.addColorStop(0, '#33200f');
    grad.addColorStop(1, '#1c1106');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, HUD_H);
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(0, HUD_H - 3, VIEW_W, 3);

    // Lives.
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 12px Trebuchet MS, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LIVES', 14, 20);
    for (let i = 0; i < 3; i += 1) {
      drawHeart(ctx, 30 + i * 26, 42, 20, i < world.lives);
    }
    // Golden-feather shield timer, under the hearts.
    if (world.shield > 0) {
      ctx.fillStyle = '#ffe9a0';
      ctx.font = 'bold 11px Trebuchet MS, sans-serif';
      ctx.fillText(`◆ SHIELD ${Math.ceil(world.shield)}s`, 14, 66);
    }
    // Score.
    ctx.fillText('SCORE', 108, 20);
    ctx.font = 'bold 26px Trebuchet MS, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(world.score).padStart(5, '0'), 108, 48);
    // Corn + combo.
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 12px Trebuchet MS, sans-serif';
    ctx.fillText('CORN', 226, 20);
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.ellipse(238, 40, 7, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Trebuchet MS, sans-serif';
    ctx.fillText(`× ${world.cornEaten}`, 250, 48);
    if (world.combo >= 2) {
      ctx.fillStyle = '#ffd94d';
      ctx.font = 'bold 13px Trebuchet MS, sans-serif';
      ctx.fillText(`COMBO ×${world.combo}`, 226, 66);
    }
    // Level + distance bar.
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 12px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(world.level.name, 560, 18);
    ctx.fillText('TO FREEDOM', 560, 60);
    const barX = 420;
    const barY = 28;
    const barW = 280;
    ctx.fillStyle = '#120a04';
    roundRect(ctx, barX, barY, barW, 16, 8);
    ctx.fill();
    const progress = world.exitProgressValue || 0;
    const pg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    pg.addColorStop(0, '#ffb347');
    pg.addColorStop(1, '#7ed957');
    ctx.fillStyle = pg;
    if (progress > 0.01) {
      roundRect(ctx, barX + 2, barY + 2, Math.max(8, (barW - 4) * progress), 12, 6);
      ctx.fill();
    }
    ctx.fillStyle = '#2b1a05';
    ctx.beginPath();
    ctx.arc(barX + 10 + (barW - 20) * progress, barY + 8, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 9px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('T', barX + 10 + (barW - 20) * progress, barY + 11);
    // Dash readiness: a small bar between the distance bar and the clock.
    const dashReady = world.dashCooldown <= 0;
    const dashFrac = dashReady ? 1 : 1 - world.dashCooldown / DASH_COOLDOWN_SECONDS;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 11px Trebuchet MS, sans-serif';
    ctx.fillText('DASH', 716, 20);
    ctx.fillStyle = '#120a04';
    roundRect(ctx, 716, 28, 64, 12, 6);
    ctx.fill();
    ctx.fillStyle = dashReady ? '#7ed957' : '#8a7a5f';
    if (dashFrac > 0.02) {
      roundRect(ctx, 718, 30, Math.max(6, 60 * dashFrac), 8, 4);
      ctx.fill();
    }
    ctx.fillStyle = dashReady ? '#7ed957' : '#c9a86a';
    ctx.font = 'bold 10px Trebuchet MS, sans-serif';
    ctx.fillText(dashReady ? 'READY' : '…', 716, 56);
    ctx.textAlign = 'left';
    // Time + sound. On the title screen the run has not started, so the
    // clock shows dashes instead of a running time (v1 showed 00:06).
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 12px Trebuchet MS, sans-serif';
    ctx.fillText('TIME', VIEW_W - 16, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Trebuchet MS, sans-serif';
    ctx.fillText(screen === SCREEN_TITLE ? '--:--' : formatTime(world.time), VIEW_W - 16, 48);
    ctx.fillStyle = '#c9a86a';
    ctx.font = '11px Trebuchet MS, sans-serif';
    ctx.fillText(muted ? 'SOUND OFF (M)' : 'SOUND ON (M)', VIEW_W - 16, 66);
    if (world.spotted && screen === SCREEN_PLAY) {
      const blink = Math.sin(world.time * 10) > 0 ? 1 : 0.45;
      ctx.globalAlpha = blink;
      ctx.fillStyle = 'rgba(20, 5, 5, 0.78)';
      roundRect(ctx, VIEW_W / 2 - 135, HUD_H + 10, 270, 28, 14);
      ctx.fill();
      ctx.strokeStyle = '#ff5a4d';
      ctx.lineWidth = 2;
      roundRect(ctx, VIEW_W / 2 - 135, HUD_H + 10, 270, 28, 14);
      ctx.stroke();
      ctx.fillStyle = '#ff6a5e';
      ctx.font = 'bold 15px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!  SPOTTED!  RUN!  !', VIEW_W / 2, HUD_H + 29);
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';
  }

  function drawButton(label, x, y, w, h, hover) {
    ctx.fillStyle = hover ? '#ffb347' : '#e8930c';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#7a4a00';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 10);
    ctx.stroke();
    ctx.fillStyle = '#2b1a05';
    ctx.font = 'bold 22px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h / 2 + 8);
    ctx.textAlign = 'left';
    return { x, y, w, h };
  }

  function drawTitle(world, time, mouse, best) {
    ctx.fillStyle = 'rgba(8, 6, 18, 0.66)';
    ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.fillText('T H A N K S G I V I N G   E V E  ·  T H E   F A R M   A T   M I D N I G H T', VIEW_W / 2, 148);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 74px Trebuchet MS, sans-serif';
    ctx.fillText('TURKEY RUN', VIEW_W / 2, 226);
    ctx.fillStyle = '#7ed957';
    ctx.font = 'bold 30px Trebuchet MS, sans-serif';
    ctx.fillText('— Midnight Corn Maze —', VIEW_W / 2, 270);
    ctx.fillStyle = '#f5e6c8';
    ctx.font = '19px Trebuchet MS, sans-serif';
    ctx.fillText('Tomorrow you are Thanksgiving dinner. Tonight, you run.', VIEW_W / 2, 312);
    ctx.fillText('Dodge the farmer, his dog, the ovens and the carving knives —', VIEW_W / 2, 340);
    ctx.fillText('eat the corn, hide in the tall corn, and reach the forest gate.', VIEW_W / 2, 368);
    ctx.fillStyle = '#c9a86a';
    ctx.font = '16px Trebuchet MS, sans-serif';
    ctx.fillText('WASD / ARROWS to run  ·  SHIFT to dash  ·  3 lives  ·  3 levels: Farmyard → Corn Maze → Kitchen', VIEW_W / 2, 408);
    ctx.fillText('The farmer hunts by sight — tall corn hides you. The dog never sleeps.', VIEW_W / 2, 432);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.fillText('DASH with SHIFT  ·  CORN COMBOS up to ×4  ·  GOLDEN FEATHER shield  ·  PUMPKIN gives a life back', VIEW_W / 2, 458);
    const btn = { x: VIEW_W / 2 - 130, y: 478, w: 260, h: 56 };
    const hover = mouse.x >= btn.x && mouse.x <= btn.x + btn.w && mouse.y >= btn.y && mouse.y <= btn.y + btn.h;
    ui.startButton = drawButton('▶  START THE RUN', btn.x, btn.y, btn.w, btn.h, hover);
    if (Math.sin(time * 4) > -0.2) {
      ctx.fillStyle = '#ffe9b0';
      ctx.font = 'bold 15px Trebuchet MS, sans-serif';
      ctx.fillText('or press ENTER', VIEW_W / 2, 562);
    }
    if (best > 0) {
      ctx.fillStyle = '#ffb347';
      ctx.font = 'bold 15px Trebuchet MS, sans-serif';
      ctx.fillText(`BEST SCORE: ${best}`, VIEW_W / 2, 596);
    }
    ctx.textAlign = 'left';
  }

  function drawStats(world) {
    const lines = [
      `SCORE  ${world.score}`,
      `CORN EATEN  ${world.cornEaten}`,
      `BEST COMBO  ×${world.bestCombo}`,
      `GROUND COVERED  ${world.distanceTiles} tiles`,
      `TIME  ${formatTime(world.time)}`,
      `REACHED  ${world.level.name}`,
    ];
    ctx.font = '19px Trebuchet MS, sans-serif';
    ctx.fillStyle = '#f5e6c8';
    ctx.textAlign = 'center';
    lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 396 + i * 28));
    ctx.textAlign = 'left';
  }

  function drawCaught(world, time, mouse) {
    ctx.fillStyle = 'rgba(40, 4, 4, 0.70)';
    ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5a4d';
    ctx.font = 'bold 68px Trebuchet MS, sans-serif';
    ctx.fillText('CAUGHT!', VIEW_W / 2, 248);
    ctx.fillStyle = '#f5e6c8';
    ctx.font = '20px Trebuchet MS, sans-serif';
    ctx.fillText('The farmer got you. Tomorrow, Thanksgiving dinner awaits…', VIEW_W / 2, 290);
    ctx.fillText('unless you run again — faster this time.', VIEW_W / 2, 318);
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.fillText('— THE OVEN AND THE CARVING KNIFE WERE WAITING TOO —', VIEW_W / 2, 348);
    ctx.fillStyle = '#ffe9a0';
    ctx.font = '15px Trebuchet MS, sans-serif';
    ctx.fillText('TIP: SHIFT dashes through a gap — the dog cannot turn as fast as you.', VIEW_W / 2, 372);
    drawStats(world);
    const btn = { x: VIEW_W / 2 - 130, y: 574, w: 260, h: 56 };
    const hover = mouse.x >= btn.x && mouse.x <= btn.x + btn.w && mouse.y >= btn.y && mouse.y <= btn.y + btn.h;
    ui.restartButton = drawButton('↻  RUN AGAIN  (R)', btn.x, btn.y, btn.w, btn.h, hover);
    ctx.textAlign = 'left';
  }

  function drawEscaped(world, time, mouse) {
    ctx.fillStyle = 'rgba(10, 32, 8, 0.70)';
    ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7ed957';
    ctx.font = 'bold 68px Trebuchet MS, sans-serif';
    ctx.fillText('ESCAPED!', VIEW_W / 2, 248);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 26px Trebuchet MS, sans-serif';
    ctx.fillText('You made it to the forest — no Thanksgiving dinner this year!', VIEW_W / 2, 294);
    ctx.fillStyle = '#f5e6c8';
    ctx.font = '20px Trebuchet MS, sans-serif';
    ctx.fillText('Three levels. One farmer. One very fast dog. Zero dinners.', VIEW_W / 2, 328);
    drawStats(world);
    const btn = { x: VIEW_W / 2 - 130, y: 574, w: 260, h: 56 };
    const hover = mouse.x >= btn.x && mouse.x <= btn.x + btn.w && mouse.y >= btn.y && mouse.y <= btn.y + btn.h;
    ui.restartButton = drawButton('↻  PLAY AGAIN  (R)', btn.x, btn.y, btn.w, btn.h, hover);
    ctx.textAlign = 'left';
  }

  function draw(world, screen, time, mouse, best, muted) {
    ui.startButton = null;
    ui.restartButton = null;
    const theme = world.level.theme;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#141021';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    for (let y = 0; y < MAZE_ROWS; y += 1) {
      for (let x = 0; x < MAZE_COLS; x += 1) {
        if (world.grid[y][x] === 0) drawFloorTile(x, y, theme, time);
      }
    }
    // Tall-corn hideouts under the actors.
    for (const key of world.tallCorn) {
      const [x, y] = key.split(',').map(Number);
      drawTallCorn(x, y, time, false);
    }
    for (const cob of world.corn) {
      if (!cob.taken) drawCornCob(cob, time);
    }
    for (const f of world.feathers) {
      if (!f.taken) drawFeather(f, time);
    }
    for (const p of world.pumpkins) {
      if (!p.taken) drawPumpkin(p, time);
    }
    for (const o of world.ovens) drawOven(o, time);
    for (const t of world.torches) drawTorch(t, time);
    for (let y = 0; y < MAZE_ROWS; y += 1) {
      for (let x = 0; x < MAZE_COLS; x += 1) {
        if (world.grid[y][x] !== 0) {
          if (theme === 'kitchen') drawKitchenWall(x, y);
          else drawCornWall(x, y, time);
        }
      }
    }
    drawGate(world, time);
    // A soft warm halo under the turkey, so the hero never sinks into
    // the dark maze — the eye should find the turkey first, even on a
    // shrunk contact sheet.
    const halo = ctx.createRadialGradient(world.player.x, world.player.y, 4, world.player.x, world.player.y, 64);
    halo.addColorStop(0, 'rgba(255, 214, 120, 0.32)');
    halo.addColorStop(0.6, 'rgba(255, 190, 90, 0.13)');
    halo.addColorStop(1, 'rgba(255, 190, 90, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(world.player.x, world.player.y, 64, 0, Math.PI * 2);
    ctx.fill();
    // Actors, back to front by row.
    const actors = [
      { y: world.dog.y, draw: () => drawDog(world.dog, time) },
      { y: world.farmer.y, draw: () => drawFarmer(world.farmer, time) },
      { y: world.player.y, draw: () => drawTurkey(world.player, world, time, world.hiddenNow) },
    ];
    actors.sort((a, b) => a.y - b.y);
    for (const actor of actors) actor.draw();
    // Knives glide above the floor.
    for (let i = 0; i < world.knives.length; i += 1) {
      const knife = world.knives[i];
      let pos;
      if (knife.run.axis === 'x') pos = { x: knife.pos * TILE + TILE / 2, y: HUD_H + knife.run.fixed * TILE + TILE / 2 };
      else pos = { x: knife.run.fixed * TILE + TILE / 2, y: HUD_H + knife.pos * TILE + TILE / 2 };
      drawKnife(pos, knife, time);
    }
    // REVISER anchor 1: the gate label draws last so no actor covers it.
    drawGateLabel(world);
    // Tall corn in front of a hidden turkey.
    if (world.hiddenNow) {
      const tx = Math.floor(world.player.x / TILE);
      const ty = Math.floor((world.player.y - HUD_H) / TILE);
      if (world.tallCorn.has(`${tx},${ty}`)) drawTallCorn(tx, ty, time, true);
    }
    drawParticles();
    applyNightLight(world, time);
    if (world.spotFlash > 0) {
      ctx.fillStyle = `rgba(255, 60, 40, ${Math.min(0.35, world.spotFlash * 0.5)})`;
      ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
    }
    drawHud(world, screen, muted);
    if (world.bannerTime > 0 && world.banner) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7ed957';
      ctx.font = 'bold 34px Trebuchet MS, sans-serif';
      ctx.globalAlpha = Math.min(1, world.bannerTime);
      ctx.fillText(world.banner, VIEW_W / 2, HUD_H + 120);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }
    if (screen === SCREEN_TITLE) drawTitle(world, time, mouse, best);
    else if (screen === SCREEN_CAUGHT) drawCaught(world, time, mouse);
    else if (screen === SCREEN_ESCAPED) drawEscaped(world, time, mouse);
    else if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(8, 6, 18, 0.7)';
      ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H - HUD_H);
      ctx.fillStyle = '#ffe9b0';
      ctx.font = 'bold 44px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', VIEW_W / 2, 360);
      ctx.font = '19px Trebuchet MS, sans-serif';
      ctx.fillText('Press P to keep running', VIEW_W / 2, 400);
      ctx.textAlign = 'left';
    }
  }

  return { draw, burst, updateParticles, ui };
}
