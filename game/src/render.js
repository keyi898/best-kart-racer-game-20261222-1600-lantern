// Rendering: the whole night market is painted once onto an offscreen
// canvas (ground, canal pond, road ribbon, stalls, willows, lantern poles,
// strings of festival bulbs, the start gantry), then each frame blits the
// visible slice and draws the living parts — karts, item boxes, hazards,
// kites, particles and fireflies — on top.

import { clamp, TAU } from './util.js';
import { CENTER, POND, ROAD_HALF, SAMPLES, SHORTCUT, SHORTCUT_HALF, WORLD, buildDecor, pointAt } from './track.js';
import { ITEMS } from './items.js';

const LANTERN_COLORS = ['#ffb347', '#ff7e67', '#ffd166', '#ff9ecf', '#8be9d8'];

function roadPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(CENTER[0].x, CENTER[0].y);
  for (let i = 2; i < SAMPLES; i += 2) ctx.lineTo(CENTER[i].x, CENTER[i].y);
  ctx.closePath();
}

function strokeRoad(ctx, width, style, dash = null) {
  roadPath(ctx);
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(dash || []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function glowDot(ctx, x, y, r, color, alpha = 0.5) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function paintGround(ctx, decor) {
  const g = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  g.addColorStop(0, '#232c52');
  g.addColorStop(0.55, '#1b2342');
  g.addColorStop(1, '#141b34');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  // Soft meadow patches so the infield is not one flat colour.
  for (let i = 0; i < 46; i++) {
    const s = decor.speckles[i * 37 % decor.speckles.length];
    glowDot(ctx, s.x, s.y, 190 + (i % 5) * 60, i % 3 ? '#2c3a6e' : '#274a4a', 0.16);
  }
  ctx.fillStyle = '#ffffff';
  for (const s of decor.speckles) {
    ctx.globalAlpha = s.a;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function paintPond(ctx, decor) {
  ctx.save();
  ctx.translate(POND.x, POND.y);
  ctx.rotate(-0.12);
  const g = ctx.createRadialGradient(0, 0, 40, 0, 0, POND.rx);
  g.addColorStop(0, '#1d5a74');
  g.addColorStop(0.75, '#17455c');
  g.addColorStop(1, '#123448');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, POND.rx, POND.ry, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(139,233,216,0.35)';
  ctx.lineWidth = 5;
  ctx.stroke();
  // Moonlit ripples and lantern reflections.
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const rx = Math.cos(a) * POND.rx * (0.25 + (i % 7) / 9);
    const ry = Math.sin(a) * POND.ry * (0.25 + (i % 5) / 7);
    ctx.strokeStyle = i % 4 ? 'rgba(190,240,255,0.16)' : 'rgba(255,180,90,0.28)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(rx - 16, ry);
    ctx.quadraticCurveTo(rx, ry - 5, rx + 16, ry);
    ctx.stroke();
  }
  // Lily pads with lotus buds.
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const x = Math.cos(a) * POND.rx * 0.62;
    const y = Math.sin(a) * POND.ry * 0.6;
    ctx.fillStyle = '#2e7d5b';
    ctx.beginPath();
    ctx.arc(x, y, 15 + (i % 3) * 5, 0.4, TAU - 0.4);
    ctx.lineTo(x, y);
    ctx.fill();
    if (i % 3 === 0) {
      ctx.fillStyle = '#ff9ecf';
      ctx.beginPath();
      ctx.arc(x + 6, y - 6, 6, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
  for (const boat of decor.boats) {
    ctx.save();
    ctx.translate(boat.x, boat.y);
    ctx.rotate(boat.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(4, 8, 58, 17, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#7a4a2b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 16, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#96603a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 44, 11, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = LANTERN_COLORS[Math.floor(boat.hue * 5) % 5];
    ctx.beginPath();
    ctx.arc(30, 0, 8, 0, TAU);
    ctx.fill();
    glowDot(ctx, 30, 0, 44, '#ffb347', 0.4);
    ctx.restore();
  }
}

function paintShortcut(ctx) {
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(SHORTCUT[0].x, SHORTCUT[0].y);
    for (const p of SHORTCUT) ctx.lineTo(p.x, p.y);
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path();
  ctx.lineWidth = SHORTCUT_HALF * 2 + 22;
  ctx.strokeStyle = 'rgba(6,10,24,0.55)';
  ctx.stroke();
  path();
  ctx.lineWidth = SHORTCUT_HALF * 2 + 8;
  ctx.strokeStyle = '#5d3d22';
  ctx.stroke();
  path();
  ctx.lineWidth = SHORTCUT_HALF * 2;
  ctx.strokeStyle = '#8a6238';
  ctx.stroke();
  // Plank seams across the bridge.
  ctx.strokeStyle = 'rgba(70,45,20,0.65)';
  ctx.lineWidth = 3;
  for (let i = 2; i < SHORTCUT.length - 2; i += 3) {
    const a = SHORTCUT[i - 1];
    const b = SHORTCUT[i + 1];
    let nx = -(b.y - a.y);
    let ny = b.x - a.x;
    const len = Math.hypot(nx, ny) || 1;
    nx = (nx / len) * SHORTCUT_HALF;
    ny = (ny / len) * SHORTCUT_HALF;
    ctx.beginPath();
    ctx.moveTo(SHORTCUT[i].x - nx, SHORTCUT[i].y - ny);
    ctx.lineTo(SHORTCUT[i].x + nx, SHORTCUT[i].y + ny);
    ctx.stroke();
  }
  // Rope rails with lantern posts.
  for (let i = 0; i < SHORTCUT.length; i += 6) {
    const a = SHORTCUT[Math.max(0, i - 1)];
    const b = SHORTCUT[Math.min(SHORTCUT.length - 1, i + 1)];
    let nx = -(b.y - a.y);
    let ny = b.x - a.x;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    for (const side of [-1, 1]) {
      const x = SHORTCUT[i].x + nx * side * (SHORTCUT_HALF + 6);
      const y = SHORTCUT[i].y + ny * side * (SHORTCUT_HALF + 6);
      ctx.fillStyle = '#4a2f18';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, TAU);
      ctx.fill();
      if (i % 12 === 0) {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(x, y - 3, 7, 0, TAU);
        ctx.fill();
        glowDot(ctx, x, y - 3, 40, '#ffb347', 0.42);
      }
    }
  }
}

function paintRoad(ctx, boostPads) {
  strokeRoad(ctx, ROAD_HALF * 2 + 34, 'rgba(5,8,20,0.6)');
  strokeRoad(ctx, ROAD_HALF * 2 + 18, '#e8dcc3'); // cream rumble base
  strokeRoad(ctx, ROAD_HALF * 2 + 18, '#c94f4f', [30, 30]); // red rumble dashes
  const g = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  g.addColorStop(0, '#41466b');
  g.addColorStop(1, '#343a5e');
  strokeRoad(ctx, ROAD_HALF * 2, g);
  // Worn racing-line sheen down the middle.
  strokeRoad(ctx, ROAD_HALF * 1.15, 'rgba(255,255,255,0.045)');
  strokeRoad(ctx, 5, 'rgba(255,240,200,0.5)', [34, 40]); // centre dashes
  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= SAMPLES; i += 3) {
      const s = CENTER[i % SAMPLES];
      const x = s.x + s.nx * side * (ROAD_HALF - 7);
      const y = s.y + s.ny * side * (ROAD_HALF - 7);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,225,170,0.75)';
    ctx.stroke();
  }
  // Boost pads: glowing chevrons.
  for (const pad of boostPads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    glowDot(ctx, 0, 0, 62, '#37e0c8', 0.34);
    ctx.fillStyle = 'rgba(20,60,66,0.85)';
    roundRect(ctx, -34, -30, 68, 60, 10);
    ctx.fill();
    ctx.fillStyle = '#5ff2d6';
    for (let i = 0; i < 3; i++) {
      const x = -20 + i * 18;
      ctx.beginPath();
      ctx.moveTo(x, -20);
      ctx.lineTo(x + 14, 0);
      ctx.lineTo(x, 20);
      ctx.lineTo(x + 6, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  // Start/finish checker band.
  const s0 = CENTER[0];
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(Math.atan2(s0.ty, s0.tx));
  const cell = 16;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < Math.floor((ROAD_HALF * 2) / cell); col++) {
      ctx.fillStyle = (row + col) % 2 ? '#14161f' : '#f5f0e1';
      ctx.fillRect(-cell * 1.5 + row * cell, -ROAD_HALF + col * cell, cell, cell);
    }
  }
  ctx.restore();
}

function paintGantry(ctx) {
  const a = pointAt(0, -(ROAD_HALF + 26));
  const b = pointAt(0, ROAD_HALF + 26);
  for (const p of [a, b]) {
    ctx.fillStyle = '#5d3d22';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#8a6238';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, TAU);
    ctx.fill();
  }
  // Banner strung between the posts, sagging in the middle.
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(angle);
  const w = Math.hypot(b.x - a.x, b.y - a.y);
  ctx.fillStyle = '#b8324a';
  ctx.beginPath();
  ctx.moveTo(-w / 2, -30);
  ctx.quadraticCurveTo(0, -6, w / 2, -30);
  ctx.lineTo(w / 2, 14);
  ctx.quadraticCurveTo(0, 34, -w / 2, 14);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  // The lettering sits on its own horizontal sign on the grass beside the
  // line, so it reads from above whichever way the road runs.
  const signDirX = (a.x - b.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
  const signDirY = (a.y - b.y) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
  ctx.save();
  ctx.translate(mx + signDirX * (ROAD_HALF + 66), my + signDirY * (ROAD_HALF + 66));
  ctx.fillStyle = 'rgba(120,24,44,0.94)';
  roundRect(ctx, -198, -23, 396, 46, 14);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffe9b8';
  ctx.font = '700 24px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PAPER LANTERN GRAND PRIX', 0, 2);
  ctx.restore();
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * 18 - 34;
    ctx.fillStyle = LANTERN_COLORS[i % LANTERN_COLORS.length];
    ctx.beginPath();
    ctx.ellipse(x, y, 9, 12, 0, 0, TAU);
    ctx.fill();
    glowDot(ctx, x, y, 36, '#ffb347', 0.35);
  }
}

function paintStall(ctx, stall) {
  ctx.save();
  ctx.translate(stall.x, stall.y);
  ctx.rotate(stall.angle);
  const w = stall.w;
  const h = w * 0.72;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  roundRect(ctx, -w / 2 + 5, -h / 2 + 9, w, h, 8);
  ctx.fill();
  ctx.fillStyle = '#4c3421';
  roundRect(ctx, -w / 2, -h / 2, w, h, 8);
  ctx.fill();
  // Striped awning in festival colours.
  const stripes = ['#c94f4f', '#f2e3c2', '#2a9d8f', '#f2e3c2'];
  const base = Math.floor(stall.hue * 4);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = stripes[(base + i) % stripes.length];
    ctx.fillRect(-w / 2 + (w / 6) * i, -h / 2, w / 6 + 1, h * 0.62);
  }
  ctx.fillStyle = 'rgba(255,190,90,0.9)';
  ctx.fillRect(-w / 2 + 6, h * 0.16, w - 12, 7);
  // Crates of glowing wares.
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = LANTERN_COLORS[(base + i) % LANTERN_COLORS.length];
    ctx.beginPath();
    ctx.arc(-w / 4 + i * (w / 4), h * 0.34, 6.5, 0, TAU);
    ctx.fill();
  }
  glowDot(ctx, 0, 0, w * 0.95, '#ffb347', 0.22);
  ctx.restore();
}

function paintHouse(ctx, house) {
  ctx.save();
  ctx.translate(house.x, house.y);
  ctx.rotate(house.angle);
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  roundRect(ctx, -house.w / 2 + 7, -house.h / 2 + 11, house.w, house.h, 6);
  ctx.fill();
  ctx.fillStyle = house.tone > 0.5 ? '#57497a' : '#63495e';
  roundRect(ctx, -house.w / 2, -house.h / 2, house.w, house.h, 6);
  ctx.fill();
  ctx.fillStyle = '#42365e';
  roundRect(ctx, -house.w / 2 + 10, -house.h / 2 + 10, house.w - 20, house.h - 20, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,200,120,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-house.w / 2 + 8, 0);
  ctx.lineTo(house.w / 2 - 8, 0);
  ctx.stroke();
  // Lit windows.
  ctx.fillStyle = '#ffcf87';
  const cols = Math.floor(house.w / 30);
  for (let i = 0; i < cols; i++) {
    if ((i * 7 + Math.floor(house.tone * 10)) % 3 === 0) continue;
    ctx.fillRect(-house.w / 2 + 14 + i * 30, house.h / 2 - 16, 13, 9);
  }
  ctx.restore();
}

function paintTree(ctx, tree) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(tree.x + 7, tree.y + 11, tree.r * 0.95, tree.r * 0.8, 0, 0, TAU);
  ctx.fill();
  const tones = ['#1f4d3f', '#27624c', '#2f7355', '#3a8a63'];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + tree.sway;
    const x = tree.x + Math.cos(a) * tree.r * 0.42;
    const y = tree.y + Math.sin(a) * tree.r * 0.42;
    ctx.fillStyle = tones[(i + Math.floor(tree.tone * 4)) % tones.length];
    ctx.beginPath();
    ctx.arc(x, y, tree.r * (0.52 - i * 0.03), 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#43a06f';
  ctx.beginPath();
  ctx.arc(tree.x - tree.r * 0.16, tree.y - tree.r * 0.2, tree.r * 0.4, 0, TAU);
  ctx.fill();
  if (tree.tone > 0.72) {
    // A few trees carry festival lanterns in their branches.
    for (let i = 0; i < 4; i++) {
      const a = tree.sway + i * 1.7;
      const x = tree.x + Math.cos(a) * tree.r * 0.66;
      const y = tree.y + Math.sin(a) * tree.r * 0.66;
      ctx.fillStyle = LANTERN_COLORS[i % LANTERN_COLORS.length];
      ctx.beginPath();
      ctx.ellipse(x, y, 6, 8, 0, 0, TAU);
      ctx.fill();
      glowDot(ctx, x, y, 30, '#ffb347', 0.32);
    }
  }
}

function paintLanternPole(ctx, pole) {
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(pole.x + 4, pole.y + 7, 12, 8, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#3a2a18';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(pole.x, pole.y + 10);
  ctx.lineTo(pole.x, pole.y - 14);
  ctx.stroke();
  const color = LANTERN_COLORS[Math.floor(pole.hue * LANTERN_COLORS.length) % LANTERN_COLORS.length];
  glowDot(ctx, pole.x, pole.y - 22, 58, '#ffb347', 0.5);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(pole.x, pole.y - 22, 12, 15, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,50,20,0.55)';
  ctx.lineWidth = 1.6;
  for (const off of [-7, 0, 7]) {
    ctx.beginPath();
    ctx.ellipse(pole.x + off * 0.55, pole.y - 22, Math.max(2, 12 - Math.abs(off) * 1.15), 15, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = '#7a2d2d';
  ctx.fillRect(pole.x - 6, pole.y - 39, 12, 4);
  ctx.fillRect(pole.x - 6, pole.y - 9, 12, 4);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pole.x, pole.y - 5);
  ctx.lineTo(pole.x + Math.sin(pole.sway) * 4, pole.y + 6);
  ctx.stroke();
}

function paintStringLights(ctx, str) {
  const mx = (str.ax + str.bx) / 2;
  const my = (str.ay + str.by) / 2 + 34;
  ctx.strokeStyle = 'rgba(20,16,30,0.85)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(str.ax, str.ay - 26);
  ctx.quadraticCurveTo(mx, my - 26, str.bx, str.by - 26);
  ctx.stroke();
  for (let i = 1; i < 14; i++) {
    const t = i / 14;
    const u = 1 - t;
    const x = u * u * str.ax + 2 * u * t * mx + t * t * str.bx;
    const y = u * u * (str.ay - 26) + 2 * u * t * (my - 26) + t * t * (str.by - 26);
    const color = LANTERN_COLORS[(i + Math.floor(str.seed)) % LANTERN_COLORS.length];
    glowDot(ctx, x, y + 8, 30, '#ffb347', 0.36);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 7, 9, 0, 0, TAU);
    ctx.fill();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// Paint the static world once; returns the offscreen canvas.
export function buildStaticLayer(boostPads) {
  const decor = buildDecor();
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.w;
  canvas.height = WORLD.h;
  const ctx = canvas.getContext('2d');
  paintGround(ctx, decor);
  paintPond(ctx, decor);
  for (const house of decor.houses) paintHouse(ctx, house);
  paintShortcut(ctx);
  paintRoad(ctx, boostPads);
  for (const stall of decor.stalls) paintStall(ctx, stall);
  for (const tree of decor.trees) paintTree(ctx, tree);
  for (const pole of decor.lanterns) paintLanternPole(ctx, pole);
  for (const str of decor.strings) paintStringLights(ctx, str);
  paintGantry(ctx);
  // A whisper of vignette baked into the corners of the world.
  const v = ctx.createRadialGradient(WORLD.w / 2, WORLD.h / 2, WORLD.h * 0.42, WORLD.w / 2, WORLD.h / 2, WORLD.w * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(4,6,18,0.5)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  return canvas;
}

// ---- Dynamic pieces -------------------------------------------------------

export function drawItemIcon(ctx, kind, x, y, size, time = 0) {
  const item = ITEMS[kind];
  if (!item) return;
  ctx.save();
  ctx.translate(x, y);
  const s = size / 40;
  ctx.scale(s, s);
  ctx.fillStyle = item.color;
  ctx.strokeStyle = 'rgba(30,20,10,0.65)';
  ctx.lineWidth = 2.4;
  if (kind === 'steam' || kind === 'triple') {
    // A steamed bun with curls of steam.
    ctx.beginPath();
    ctx.ellipse(0, 6, 15, 11, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.6;
    for (const off of [-7, 0, 7]) {
      ctx.beginPath();
      ctx.moveTo(off, -6);
      ctx.quadraticCurveTo(off + 4, -12, off, -18 + Math.sin(time * 5 + off) * 2);
      ctx.stroke();
    }
    if (kind === 'triple') {
      ctx.fillStyle = '#7a3b12';
      ctx.font = '900 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('x3', 0, 12);
    }
  } else if (kind === 'kite') {
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(13, 0);
    ctx.lineTo(0, 18);
    ctx.lineTo(-13, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(0, 18);
    ctx.moveTo(-13, 0);
    ctx.lineTo(13, 0);
    ctx.stroke();
    ctx.strokeStyle = item.color;
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.quadraticCurveTo(6, 26, 0, 32);
    ctx.stroke();
  } else if (kind === 'crackers') {
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(-11 + i * 7.5, (i % 2) * 5 - 2);
      ctx.rotate(0.24);
      ctx.fillRect(-3.4, -12, 6.8, 24);
      ctx.strokeRect(-3.4, -12, 6.8, 24);
      ctx.restore();
    }
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, -16, 4 + Math.sin(time * 14) * 1.4, 0, TAU);
    ctx.fill();
  } else if (kind === 'oil') {
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.quadraticCurveTo(14, 2, 11, 9);
    ctx.quadraticCurveTo(7, 18, 0, 18);
    ctx.quadraticCurveTo(-7, 18, -11, 9);
    ctx.quadraticCurveTo(-14, 2, 0, -18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-4, 6, 3.4, 6, 0.4, 0, TAU);
    ctx.fill();
  } else if (kind === 'umbrella') {
    ctx.beginPath();
    ctx.arc(0, 4, 18, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30,60,40,0.7)';
    for (const a of [-0.7, -0.35, 0, 0.35, 0.7]) {
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(Math.sin(a) * 18, 4 - Math.cos(a) * 18);
      ctx.stroke();
    }
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0, 16);
    ctx.quadraticCurveTo(0, 21, 6, 20);
    ctx.stroke();
  } else if (kind === 'golden') {
    glowDot(ctx, 0, 0, 34, '#ffe45e', 0.65);
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 17, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160,90,10,0.7)';
    for (const off of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.ellipse(off * 0.6, 0, Math.max(2.4, 14 - Math.abs(off) * 1.3), 17, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = '#b8324a';
    ctx.fillRect(-7, -21, 14, 5);
    ctx.fillRect(-7, 16, 14, 5);
  }
  ctx.restore();
}

function drawItemBox(ctx, box, time) {
  if (!box.active) return;
  const bob = Math.sin(time * 2.6 + box.phase) * 4;
  const spin = Math.sin(time * 1.8 + box.phase) * 0.32;
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 16, 20, 8, 0, 0, TAU);
  ctx.fill();
  ctx.translate(0, bob - 8);
  ctx.rotate(spin);
  glowDot(ctx, 0, 0, 52, '#ffd166', 0.45);
  const g = ctx.createLinearGradient(-20, -20, 20, 20);
  g.addColorStop(0, '#fff3c4');
  g.addColorStop(0.5, '#ffd166');
  g.addColorStop(1, '#f4842c');
  ctx.fillStyle = g;
  roundRect(ctx, -21, -21, 42, 42, 11);
  ctx.fill();
  ctx.strokeStyle = '#fff8e1';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#8a4b12';
  ctx.font = '900 30px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 2);
  ctx.restore();
}

function drawHazard(ctx, h, time) {
  ctx.save();
  ctx.translate(h.x, h.y);
  if (h.kind === 'oil') {
    const wob = 1 + Math.sin(time * 3 + h.x) * 0.05;
    ctx.scale(wob, wob);
    ctx.fillStyle = 'rgba(16,22,38,0.88)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 23, 0.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(80,140,220,0.35)';
    ctx.beginPath();
    ctx.ellipse(-8, -6, 15, 8, 0.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,190,220,0.3)';
    ctx.beginPath();
    ctx.ellipse(9, 5, 10, 5, 0.4, 0, TAU);
    ctx.fill();
  } else {
    // Firecracker string, fuse sparking once armed.
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i / 5) * TAU + h.x);
      ctx.translate(15, 0);
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = i % 2 ? '#d64545' : '#b8324a';
      roundRect(ctx, -5, -11, 10, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-5, -3, 10, 5);
      ctx.restore();
    }
    ctx.fillStyle = '#7a2d2d';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, TAU);
    ctx.fill();
    if (h.armTime <= 0) {
      const spark = 5 + Math.sin(time * 26) * 2.4;
      glowDot(ctx, 0, -12, 30, '#ffb347', 0.7);
      ctx.fillStyle = '#ffe45e';
      ctx.beginPath();
      ctx.arc(0, -12, spark, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawKite(ctx, p, time) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.heading + Math.PI / 2 + Math.sin(p.wobble) * 0.16);
  ctx.scale(1.3, 1.3);
  glowDot(ctx, 0, 0, 52, '#ef476f', 0.4);
  ctx.fillStyle = '#ef476f';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(17, 2);
  ctx.lineTo(0, 26);
  ctx.lineTo(-17, 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fff0f3';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(0, 26);
  ctx.moveTo(-17, 2);
  ctx.lineTo(17, 2);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(0, 1, 6, 0, TAU);
  ctx.fill();
  // Ribbon tail.
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  for (let i = 1; i <= 4; i++) {
    ctx.lineTo(Math.sin(time * 10 + i * 1.4) * 7, 26 + i * 11);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawKart(ctx, kart, time, showName) {
  const spin = kart.spinTime > 0 ? kart.spinAngle : 0;
  const hopScale = 1 + kart.hop * 0.14;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Ground shadow stays put while the kart hops.
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(4, 9, 30, 20, kart.heading, 0, TAU);
  ctx.fill();
  if (kart.goldenTime > 0) glowDot(ctx, 0, 0, 86, '#ffe45e', 0.55 + Math.sin(time * 9) * 0.14);
  if (kart.immuneTime > 0 && kart.spinTime <= 0 && Math.floor(time * 12) % 2 === 0) {
    ctx.globalAlpha = 0.55;
  }
  ctx.rotate(kart.heading + spin);
  ctx.scale(hopScale, hopScale);

  // Boost flames.
  if (kart.boostTime > 0 || kart.goldenTime > 0) {
    const flame = 30 + Math.sin(time * 42 + kart.id) * 9 + kart.boostPower * 12;
    for (const side of [-11, 11]) {
      const g = ctx.createLinearGradient(-24, side, -24 - flame, side);
      g.addColorStop(0, 'rgba(255,240,180,0.95)');
      g.addColorStop(0.45, kart.goldenTime > 0 ? 'rgba(255,210,60,0.85)' : 'rgba(90,200,255,0.85)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-23, side - 6);
      ctx.lineTo(-24 - flame, side);
      ctx.lineTo(-23, side + 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Wheels; the fronts visibly steer.
  ctx.fillStyle = '#15161f';
  for (const [wx, wy, front] of [[16, -21, 1], [16, 21, 1], [-17, -22, 0], [-17, 22, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.steerVisual * 0.42);
    roundRect(ctx, -10, -6, 20, 12, 5);
    ctx.fill();
    ctx.fillStyle = '#3c4152';
    roundRect(ctx, -6, -3.4, 12, 6.8, 3);
    ctx.fill();
    ctx.fillStyle = '#15161f';
    ctx.restore();
  }

  // Body: rounded nose, tapered tail, festival paint.
  const body = ctx.createLinearGradient(-26, 0, 30, 0);
  body.addColorStop(0, kart.dark);
  body.addColorStop(0.55, kart.color);
  body.addColorStop(1, kart.color);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.quadraticCurveTo(30, -17, 12, -19);
  ctx.lineTo(-16, -17);
  ctx.quadraticCurveTo(-27, -15, -27, 0);
  ctx.quadraticCurveTo(-27, 15, -16, 17);
  ctx.lineTo(12, 19);
  ctx.quadraticCurveTo(30, 17, 30, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,16,30,0.55)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Paint pattern.
  ctx.save();
  ctx.clip();
  if (kart.pattern === 'stripe') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-27, -5, 58, 10);
    ctx.fillStyle = kart.dark;
    ctx.fillRect(-27, -1.6, 58, 3.2);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const [dx, dy] of [[18, -9], [4, 10], [-12, -11], [-20, 8], [22, 8]]) {
      ctx.beginPath();
      ctx.arc(dx, dy, 4.6, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
  // Nose lantern emblem.
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.ellipse(21, 0, 5.5, 7, 0, 0, TAU);
  ctx.fill();

  // Seat and driver: helmet with a stripe, little arms to the wheel.
  ctx.fillStyle = '#2b2f42';
  roundRect(ctx, -16, -12, 22, 24, 7);
  ctx.fill();
  ctx.strokeStyle = kart.dark;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, -10);
  ctx.lineTo(11, -7);
  ctx.moveTo(-2, 10);
  ctx.lineTo(11, 7);
  ctx.stroke();
  ctx.strokeStyle = '#20232f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(13, 0, 7.5, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = kart.helmet;
  ctx.beginPath();
  ctx.arc(-4, 0, 11.5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,16,30,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.arc(-4, 0, 11.5, -0.62, 0.62);
  ctx.lineTo(-4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(24,28,44,0.9)';
  roundRect(ctx, 2, -7.5, 6, 15, 3);
  ctx.fill();

  // The signature rear lantern on its bamboo pole, swaying as you drive.
  const sway = Math.sin(time * 4 + kart.id * 2) * 3 - kart.steerVisual * 5;
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(-24, 0);
  ctx.quadraticCurveTo(-33, sway * 0.4, -37, sway);
  ctx.stroke();
  glowDot(ctx, -40, sway, kart.goldenTime > 0 ? 62 : 42, kart.goldenTime > 0 ? '#ffe45e' : '#ffb347', 0.55);
  ctx.fillStyle = kart.goldenTime > 0 ? '#ffe45e' : kart.color;
  ctx.beginPath();
  ctx.ellipse(-40, sway, 8.5, 11, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,50,20,0.6)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(-40, sway, 4.4, 11, 0, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#7a2d2d';
  ctx.fillRect(-45, sway - 14, 10, 3.6);
  ctx.fillRect(-45, sway + 10.4, 10, 3.6);

  ctx.restore();

  // Shield bubble and spin stars ride above the kart, unrotated.
  if (kart.shield) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.strokeStyle = 'rgba(144,224,168,0.9)';
    ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(144,224,168,0.13)';
    ctx.beginPath();
    ctx.arc(0, 0, 40 + Math.sin(time * 5) * 2, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if (kart.spinTime > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y - 30);
    ctx.fillStyle = '#ffe45e';
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + (i / 3) * TAU;
      const x = Math.cos(a) * 17;
      const y = Math.sin(a) * 6;
      ctx.beginPath();
      ctx.arc(x, y, 4.4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  if (showName) {
    ctx.save();
    ctx.font = '700 15px system-ui, sans-serif';
    const w = ctx.measureText(kart.name).width + 18;
    ctx.fillStyle = kart.isPlayer ? 'rgba(255,207,77,0.92)' : 'rgba(16,20,38,0.72)';
    roundRect(ctx, kart.x - w / 2, kart.y - 58, w, 21, 10);
    ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#4a2f00' : '#f2ead8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(kart.name, kart.x, kart.y - 47);
    ctx.restore();
  }
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    const t = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = t * (p.alpha ?? 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (p.grow ? 1 + (1 - t) * 1.6 : 1), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawFireflies(ctx, time, cam) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 42; i++) {
    const seed = i * 137.5;
    const x = cam.x + ((seed * 7 + Math.sin(time * 0.24 + seed) * 90) % Math.max(1, cam.w));
    const y = cam.y + ((seed * 11 + Math.cos(time * 0.19 + seed * 2) * 70) % Math.max(1, cam.h));
    const tw = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.2 + seed));
    ctx.globalAlpha = tw * 0.5;
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// Full world frame. cam = {x, y, w, h} in world units (top-left + size).
export function renderWorld(ctx, race, cam, time) {
  ctx.drawImage(race.staticLayer, cam.x, cam.y, cam.w, cam.h, cam.x, cam.y, cam.w, cam.h);
  for (const h of race.hazards) drawHazard(ctx, h, time);
  for (const box of race.itemBoxes) drawItemBox(ctx, box, time);
  drawParticles(ctx, race.particles);
  const sorted = [...race.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, time, race.showNames);
  for (const p of race.projectiles) drawKite(ctx, p, time);
  drawFireflies(ctx, time, cam);
}
