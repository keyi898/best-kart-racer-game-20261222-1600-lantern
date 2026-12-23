// The Paper Lantern circuit: a closed Catmull-Rom loop around a canal-side
// night market. This module owns the geometry — centerline samples, road
// surfaces, the plank-bridge shortcut, item-box rows, boost pads, the start
// grid and the seeded decoration layout the renderer paints once.

import { clamp, makeRng, TAU } from './util.js';

export const WORLD = { w: 2800, h: 2050 };
export const ROAD_HALF = 94; // half the drivable road width, world px
export const SAMPLES = 720;

// Hand-placed control points, counter-clockwise from the start straight.
// The northern loop (points 6..9) is the slow way round; a plank bridge
// cuts across the canal bend for drivers brave enough to find it.
const CONTROL = [
  [560, 1620], [1150, 1680], [1750, 1600], [2200, 1380],
  [2350, 980], [2140, 660], [1760, 720], [1520, 420],
  [1120, 500], [880, 260], [520, 340], [320, 680],
  [560, 1010], [360, 1330],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildCenterline() {
  const pts = [];
  const n = CONTROL.length;
  const per = Math.floor(SAMPLES / n);
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) pts.push(catmull(p0, p1, p2, p3, j / per));
  }
  while (pts.length < SAMPLES) pts.push(pts[pts.length - 1].slice());
  const samples = pts.slice(0, SAMPLES).map(([x, y], i) => {
    const prev = pts[(i - 1 + SAMPLES) % SAMPLES];
    const next = pts[(i + 1) % SAMPLES];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    return { x, y, tx, ty, nx: -ty, ny: tx, curve: 0 };
  });
  // Curvature: how hard the road bends over the next stretch, for AI braking.
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[i];
    const b = samples[(i + 26) % SAMPLES];
    const dot = clamp(a.tx * b.tx + a.ty * b.ty, -1, 1);
    a.curve = Math.acos(dot);
  }
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % SAMPLES];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { samples, length };
}

const built = buildCenterline();
// Rotate the sample ring so index 0 (the start/finish line) sits on the
// southern straight, not in the bend where the control points begin.
const START_ROTATION = 36;
export const CENTER = built.samples.slice(START_ROTATION).concat(built.samples.slice(0, START_ROTATION));
export const TRACK_LENGTH = built.length;

export function sampleAt(frac) {
  const i = ((Math.floor(frac * SAMPLES) % SAMPLES) + SAMPLES) % SAMPLES;
  return CENTER[i];
}

export function pointAt(index, lateral = 0) {
  const s = CENTER[((index % SAMPLES) + SAMPLES) % SAMPLES];
  return { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral, angle: Math.atan2(s.ty, s.tx), sample: s };
}

// Nearest centerline sample to (x, y), searching a window around a hint so a
// kart's progress can never teleport across the infield. A full search is
// used only when no hint is known (respawn, first placement).
export function nearestSample(x, y, hint = -1) {
  let best = 0;
  let bestD = Infinity;
  const scan = (i) => {
    const s = CENTER[((i % SAMPLES) + SAMPLES) % SAMPLES];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) {
      bestD = d;
      best = ((i % SAMPLES) + SAMPLES) % SAMPLES;
    }
  };
  if (hint < 0) {
    for (let i = 0; i < SAMPLES; i += 2) scan(i);
    for (let i = best - 2; i <= best + 2; i++) scan(i);
  } else {
    for (let i = hint - 78; i <= hint + 78; i++) scan(i);
  }
  return { index: best, dist: Math.sqrt(bestD), sample: CENTER[best] };
}

// ---- The plank-bridge shortcut -------------------------------------------
// A quadratic bow from just before the northern hairpin to just after it,
// riding over the canal on bamboo planks. Narrower and a touch slower than
// tarmac, but it skips the whole loop.
const SHORTCUT_FROM = 0.495;
const SHORTCUT_TO = 0.615;
export const SHORTCUT_HALF = 36;

function buildShortcut() {
  const a = sampleAt(SHORTCUT_FROM);
  const b = sampleAt(SHORTCUT_TO);
  // Bow the bridge toward the infield pond so it reads as its own ribbon.
  const cx = (a.x + b.x) / 2 - 130;
  const cy = (a.y + b.y) / 2 + 340;
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const u = 1 - t;
    pts.push({
      x: u * u * a.x + 2 * u * t * cx + t * t * b.x,
      y: u * u * a.y + 2 * u * t * cy + t * t * b.y,
    });
  }
  return pts;
}

export const SHORTCUT = buildShortcut();

export function shortcutDistance(x, y) {
  let best = Infinity;
  for (const p of SHORTCUT) {
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// What a kart is driving on: 'road', 'plank' (the shortcut) or 'off'
// (cobbles and grass — slow, rattly, no drift charge).
export function surfaceAt(x, y, hint) {
  const near = nearestSample(x, y, hint);
  if (near.dist <= ROAD_HALF) return { kind: 'road', near };
  if (shortcutDistance(x, y) <= SHORTCUT_HALF) return { kind: 'plank', near };
  return { kind: 'off', near };
}

// ---- Race furniture -------------------------------------------------------
export const ITEM_ROWS = [0.07, 0.29, 0.5, 0.72, 0.9];
export const BOOST_PADS = [0.17, 0.42, 0.62, 0.83];

export function makeItemBoxes() {
  const boxes = [];
  for (const frac of ITEM_ROWS) {
    for (const lateral of [-64, -22, 22, 64]) {
      const p = pointAt(Math.floor(frac * SAMPLES), lateral);
      boxes.push({ x: p.x, y: p.y, angle: p.angle, active: true, respawn: 0, phase: boxes.length * 0.7 });
    }
  }
  return boxes;
}

export function makeBoostPads() {
  const pads = [];
  for (const frac of BOOST_PADS) {
    for (const lateral of [-42, 42]) {
      const p = pointAt(Math.floor(frac * SAMPLES), lateral);
      pads.push({ x: p.x, y: p.y, angle: p.angle });
    }
  }
  return pads;
}

// Eight grid slots in four rows behind the start line, pole on the inside.
export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 46 + row * 74;
  const lateral = col === 0 ? -40 : 40;
  const index = SAMPLES - Math.round((back / TRACK_LENGTH) * SAMPLES);
  const p = pointAt(index, lateral);
  return { ...p, index: ((index % SAMPLES) + SAMPLES) % SAMPLES };
}

// ---- Decoration layout (seeded, painted once by the renderer) -------------
export function buildDecor(seed = 20261223) {
  const rng = makeRng(seed);
  const decor = { lanterns: [], stalls: [], trees: [], houses: [], strings: [], speckles: [], boats: [] };

  // Lantern poles hugging both edges, alternating sides.
  for (let i = 6; i < SAMPLES; i += 13) {
    const side = (i / 13) % 2 === 0 ? 1 : -1;
    const p = pointAt(i, side * (ROAD_HALF + 34));
    decor.lanterns.push({ x: p.x, y: p.y, hue: rng(), sway: rng() * TAU });
  }
  // Strings of festival bulbs slung across the road at chosen straights.
  for (const frac of [0.03, 0.21, 0.37, 0.56, 0.76, 0.95]) {
    const i = Math.floor(frac * SAMPLES);
    const a = pointAt(i, -(ROAD_HALF + 30));
    const b = pointAt(i, ROAD_HALF + 30);
    decor.strings.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, seed: rng() * 10 });
  }
  // Market stalls and willows scattered off-road, kept clear of the ribbon.
  const clearOfRoad = (x, y, margin) => nearestSample(x, y).dist > ROAD_HALF + margin
    && shortcutDistance(x, y) > SHORTCUT_HALF + margin;
  let guard = 0;
  while (decor.stalls.length < 34 && guard++ < 900) {
    const i = Math.floor(rng() * SAMPLES);
    const side = rng() < 0.5 ? -1 : 1;
    const p = pointAt(i, side * (ROAD_HALF + 90 + rng() * 130));
    if (p.x < 90 || p.y < 90 || p.x > WORLD.w - 90 || p.y > WORLD.h - 90) continue;
    if (!clearOfRoad(p.x, p.y, 46)) continue;
    decor.stalls.push({ x: p.x, y: p.y, angle: rng() * TAU, hue: rng(), w: 64 + rng() * 36 });
  }
  guard = 0;
  while (decor.trees.length < 90 && guard++ < 1600) {
    const x = 60 + rng() * (WORLD.w - 120);
    const y = 60 + rng() * (WORLD.h - 120);
    if (!clearOfRoad(x, y, 26)) continue;
    decor.trees.push({ x, y, r: 30 + rng() * 38, tone: rng(), sway: rng() * TAU });
  }
  guard = 0;
  while (decor.houses.length < 26 && guard++ < 900) {
    const x = 110 + rng() * (WORLD.w - 220);
    const y = 110 + rng() * (WORLD.h - 220);
    if (!clearOfRoad(x, y, 120)) continue;
    decor.houses.push({ x, y, w: 96 + rng() * 80, h: 74 + rng() * 50, angle: (rng() - 0.5) * 0.7, tone: rng() });
  }
  for (let i = 0; i < 2600; i++) {
    decor.speckles.push({ x: rng() * WORLD.w, y: rng() * WORLD.h, r: 1 + rng() * 2.6, a: 0.04 + rng() * 0.1 });
  }
  // Little moored boats on the infield canal pond.
  decor.boats.push({ x: 1280, y: 1030, angle: 0.5, hue: 0.05 });
  decor.boats.push({ x: 1560, y: 1120, angle: -0.4, hue: 0.55 });
  decor.boats.push({ x: 1420, y: 920, angle: 1.2, hue: 0.85 });
  return decor;
}

export const POND = { x: 1420, y: 1030, rx: 430, ry: 250 };
