// Kart physics: arcade driving with a real drift model. Velocity is split
// into forward and lateral parts; grip bleeds the lateral part away, and
// drifting drops that grip so the kart slides, charges a two-tier boost and
// pays it out on release. Surfaces, spin-outs and boost states live here.

import { clamp, wrapAngle } from './util.js';
import { SAMPLES, TRACK_LENGTH, surfaceAt } from './track.js';

const SAMPLE_SPACING = TRACK_LENGTH / SAMPLES;

export const KART_RADIUS = 24;

// The eight lantern-market racers. Colours and patterns keep every kart
// readable at a glance; personalities steer the AI in ai.js.
export const RACERS = [
  { name: 'You', color: '#ffcf4d', dark: '#c98f16', pattern: 'stripe', helmet: '#fff3d6' },
  { name: 'Momo', color: '#ff6b81', dark: '#c73e55', pattern: 'dots', helmet: '#ffe3e9' },
  { name: 'Old Bao', color: '#4ecdc4', dark: '#2a9d94', pattern: 'stripe', helmet: '#e2fffc' },
  { name: 'Pip', color: '#7bd88f', dark: '#45a85e', pattern: 'dots', helmet: '#eaffef' },
  { name: 'Suki', color: '#b18cff', dark: '#7e55d6', pattern: 'stripe', helmet: '#f0e8ff' },
  { name: 'Fen', color: '#ff9f43', dark: '#d6771f', pattern: 'dots', helmet: '#ffedd9' },
  { name: 'Taro', color: '#54a8ff', dark: '#2f76c9', pattern: 'stripe', helmet: '#e3f1ff' },
  { name: 'Wren', color: '#f2f2f2', dark: '#9aa3ad', pattern: 'dots', helmet: '#ffffff' },
];

let nextId = 1;

export class Kart {
  constructor(rosterIndex, isPlayer) {
    const spec = RACERS[rosterIndex];
    this.id = nextId++;
    this.rosterIndex = rosterIndex;
    this.isPlayer = isPlayer;
    this.name = spec.name;
    this.color = spec.color;
    this.dark = spec.dark;
    this.pattern = spec.pattern;
    this.helmet = spec.helmet;

    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.heading = 0;
    this.steerVisual = 0;
    this.hop = 0; // little bounce when a drift starts

    this.sampleIndex = 0;
    this.progress = 0; // unwrapped centerline samples; SAMPLES per lap
    this.lap = 1;
    this.position = rosterIndex + 1;
    this.surface = 'road';
    this.offroadTime = 0;

    this.drifting = false;
    this.driftDir = 0;
    this.driftCharge = 0;
    this.boostTime = 0;
    this.boostPower = 0;
    this.spinTime = 0;
    this.spinAngle = 0;
    this.immuneTime = 0;
    this.shield = false;
    this.goldenTime = 0;
    this.item = null;
    this.itemCount = 0;
    this.rouletteTime = 0;

    this.finished = false;
    this.finishTime = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = Infinity;
    this.topSpeedFactor = 1; // difficulty / rubber-banding knob for AI
    this.wrongWay = false;
  }

  placeAt(x, y, heading, sampleIndex) {
    this.x = x;
    this.y = y;
    this.heading = heading;
    this.vx = 0;
    this.vy = 0;
    this.sampleIndex = sampleIndex;
    // Grid slots sit behind the line: negative progress until crossing it.
    this.progress = sampleIndex > SAMPLES / 2 ? sampleIndex - SAMPLES : sampleIndex;
    this.lap = 1;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  get forwardSpeed() {
    return this.vx * Math.cos(this.heading) + this.vy * Math.sin(this.heading);
  }

  get driftTier() {
    if (this.driftCharge >= 1.55) return 2;
    if (this.driftCharge >= 0.65) return 1;
    return 0;
  }

  startBoost(seconds, power = 1) {
    this.boostTime = Math.max(this.boostTime, seconds);
    this.boostPower = Math.max(this.boostPower, power);
  }

  // One hit, exactly one spin. Shields and the golden lantern swallow it.
  // Returns 'spin' | 'shield' | 'immune' so callers can play the right cue.
  takeHit(source) {
    if (this.spinTime > 0 || this.immuneTime > 0 || this.goldenTime > 0) return 'immune';
    if (this.shield) {
      this.shield = false;
      this.immuneTime = 1.2;
      return 'shield';
    }
    this.spinTime = 1.15;
    this.spinAngle = 0;
    this.drifting = false;
    this.driftCharge = 0;
    this.boostTime = 0;
    this.immuneTime = 2.4;
    this.lastHitBy = source;
    return 'spin';
  }

  // input: { throttle: -1..1, steer: -1..1, drift: bool }
  step(dt, input, events) {
    const fx = Math.cos(this.heading);
    const fy = Math.sin(this.heading);
    let fwd = this.vx * fx + this.vy * fy;
    let lat = -this.vx * fy + this.vy * fx;

    const surf = surfaceAt(this.x, this.y, this.sampleIndex);
    this.surface = surf.kind;
    this.roadDist = surf.near.dist;
    const onRoad = surf.kind !== 'off';
    this.offroadTime = onRoad ? 0 : this.offroadTime + dt;

    if (this.spinTime > 0) {
      this.spinTime -= dt;
      this.spinAngle += dt * 11;
      fwd *= Math.exp(-2.6 * dt);
      lat *= Math.exp(-3.2 * dt);
      input = { throttle: 0, steer: 0, drift: false };
    }

    // --- Drift state -----------------------------------------------------
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && fwd > 185 && onRoad && this.spinTime <= 0;
    if (wantDrift && !this.drifting) {
      this.drifting = true;
      this.driftDir = Math.sign(input.steer);
      this.driftCharge = 0;
      this.hop = 1;
      events.push({ type: 'driftStart', kart: this });
    }
    if (this.drifting) {
      const stillDrifting = input.drift && fwd > 130 && this.spinTime <= 0;
      if (stillDrifting) {
        this.driftCharge += dt * (onRoad ? 1 : 0.25);
        // Counter-steering trims the slide without killing the charge.
        if (Math.sign(input.steer) === -this.driftDir) this.driftCharge += dt * 0.35;
      } else {
        const tier = this.driftTier;
        if (tier > 0) {
          this.startBoost(tier === 2 ? 1.15 : 0.62, tier === 2 ? 1.18 : 1);
          events.push({ type: 'driftBoost', kart: this, tier });
        }
        this.drifting = false;
        this.driftCharge = 0;
      }
    }
    this.hop = Math.max(0, this.hop - dt * 5);

    // --- Steering ---------------------------------------------------------
    const speedRatio = clamp(Math.abs(fwd) / 430, 0, 1);
    let turnRate = 2.75 * clamp(Math.abs(fwd) / 150, 0, 1) * (1 - 0.32 * speedRatio);
    if (this.drifting) turnRate *= 1.45;
    const steer = this.drifting
      ? this.driftDir * (0.72 + 0.38 * clamp(input.steer * this.driftDir, -1, 1))
      : input.steer;
    if (this.spinTime <= 0) {
      this.heading = wrapAngle(this.heading + steer * turnRate * dt * Math.sign(fwd || 1));
    }
    this.steerVisual += (clamp(steer, -1, 1) - this.steerVisual) * Math.min(1, dt * 12);

    // --- Engine, drag, grip ----------------------------------------------
    let maxSpeed = 432 * this.topSpeedFactor;
    if (surf.kind === 'plank') maxSpeed *= 0.94;
    if (surf.kind === 'off') maxSpeed *= this.roadDist > 240 ? 0.3 : 0.52; // deep mud far from the road
    if (this.boostTime > 0) {
      this.boostTime -= dt;
      maxSpeed = Math.max(maxSpeed, 432 * (1.32 * this.boostPower));
      fwd += 620 * dt;
      if (this.boostTime <= 0) this.boostPower = 0;
    }
    if (this.goldenTime > 0) {
      this.goldenTime -= dt;
      maxSpeed = Math.max(maxSpeed, 432 * 1.24);
      fwd += 420 * dt;
    }
    if (input.throttle > 0) {
      const headroom = clamp(1 - fwd / (maxSpeed * 1.25), 0.12, 1);
      fwd += 335 * input.throttle * headroom * dt;
    } else if (input.throttle < 0) {
      if (fwd > 24) fwd -= 520 * dt; // brake
      else fwd = Math.max(fwd - 190 * dt, -125); // reverse
    }
    // Rolling drag pulls speed toward the surface cap instead of a hard wall,
    // so boost overshoot decays gracefully and off-road bogs down.
    if (fwd > maxSpeed) fwd -= (fwd - maxSpeed) * Math.min(1, dt * 1.7);
    fwd -= fwd * dt * (onRoad ? 0.16 : 0.85);
    if (Math.abs(fwd) < 2 && input.throttle === 0) fwd = 0;

    const grip = this.drifting ? 2.1 : onRoad ? 9.5 : 5.5;
    lat *= Math.exp(-grip * dt);

    const nfx = Math.cos(this.heading);
    const nfy = Math.sin(this.heading);
    this.vx = nfx * fwd - nfy * lat;
    this.vy = nfy * fwd + nfx * lat;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    this.immuneTime = Math.max(0, this.immuneTime - dt);
    this.rouletteTime = Math.max(0, this.rouletteTime - dt);

    // --- Progress ---------------------------------------------------------
    // Continuous progress: nearest sample plus the projection of the kart
    // onto that sample's tangent, unwrapped beside the current progress.
    // It may only advance as fast as the kart actually travelled (with a
    // little slack for the bridge, whose heading differs from the road's),
    // so cutting across the infield toward a later stretch earns nothing.
    const near = surfaceAt(this.x, this.y, this.sampleIndex).near;
    this.sampleIndex = near.index;
    const along = (this.x - near.sample.x) * near.sample.tx
      + (this.y - near.sample.y) * near.sample.ty;
    let cont = near.index + along / SAMPLE_SPACING;
    while (cont - this.progress > SAMPLES / 2) cont -= SAMPLES;
    while (this.progress - cont > SAMPLES / 2) cont += SAMPLES;
    const maxDelta = (this.speed * dt) / SAMPLE_SPACING * 1.35 + 0.02;
    this.progressLag = cont - this.progress;
    if (surf.kind !== 'off' && Math.abs(this.progressLag) < 30) {
      this.progress = cont; // back on the road: trust the geometry again
    } else {
      this.progress += clamp(this.progressLag, -maxDelta * 1.6, maxDelta);
    }
    const tangentAngle = Math.atan2(near.sample.ty, near.sample.tx);
    this.wrongWay = Math.abs(wrapAngle(this.heading - tangentAngle)) > 2.2 && fwd > 90;
  }

  // Soft circle collision: karts shove each other, the golden lantern wins.
  collideWith(other, events) {
    const dx = other.x - this.x;
    const dy = other.y - this.y;
    const d2 = dx * dx + dy * dy;
    const min = KART_RADIUS * 2 - 4;
    if (d2 >= min * min || d2 === 0) return;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const push = (min - d) / 2;
    this.x -= nx * push;
    this.y -= ny * push;
    other.x += nx * push;
    other.y += ny * push;
    const rel = (other.vx - this.vx) * nx + (other.vy - this.vy) * ny;
    if (rel < 0) {
      const impulse = -rel * 0.55;
      this.vx -= nx * impulse;
      this.vy -= ny * impulse;
      other.vx += nx * impulse;
      other.vy += ny * impulse;
      events.push({ type: 'bump', kart: this, other });
    }
    if (this.goldenTime > 0 && other.goldenTime <= 0) {
      const result = other.takeHit(this);
      if (result === 'spin') events.push({ type: 'hit', kart: other, by: this, how: 'golden' });
    } else if (other.goldenTime > 0 && this.goldenTime <= 0) {
      const result = this.takeHit(other);
      if (result === 'spin') events.push({ type: 'hit', kart: this, by: other, how: 'golden' });
    }
  }
}
