// Rival drivers. Each has a personality — line preference, drift appetite,
// item timing, mistake rate — and drives the same physics the player does.
// A gentle rubber band keeps the pack honest without ever feeling scripted:
// it only nudges top speed a few percent based on the gap to the player.

import { clamp, wrapAngle } from './util.js';
import { CENTER, ROAD_HALF, SAMPLES } from './track.js';
import { useItem } from './items.js';

export const PERSONALITIES = [
  null, // the player
  { skill: 0.94, drift: 0.8, aggression: 0.75, line: -0.45, itemDelay: 1.4 }, // Momo: bold inside lines
  { skill: 0.9, drift: 0.35, aggression: 0.3, line: 0.25, itemDelay: 3.2 }, // Old Bao: steady, patient
  { skill: 0.87, drift: 0.95, aggression: 0.55, line: 0.6, itemDelay: 1.0 }, // Pip: drifts everything
  { skill: 0.96, drift: 0.6, aggression: 0.65, line: -0.15, itemDelay: 1.8 }, // Suki: the one to beat
  { skill: 0.85, drift: 0.5, aggression: 0.9, line: 0.4, itemDelay: 0.7 }, // Fen: fires items instantly
  { skill: 0.92, drift: 0.45, aggression: 0.4, line: -0.6, itemDelay: 2.4 }, // Taro: metronome
  { skill: 0.89, drift: 0.7, aggression: 0.5, line: 0.1, itemDelay: 1.6 }, // Wren: wanderer
];

export const DIFFICULTIES = {
  cozy: { label: 'Cozy', aiSpeed: 0.9, rubber: 0.05, blurb: 'A gentle lantern stroll' },
  spicy: { label: 'Spicy', aiSpeed: 0.965, rubber: 0.035, blurb: 'The market means business' },
  inferno: { label: 'Inferno', aiSpeed: 1.005, rubber: 0.02, blurb: 'Firecrackers at dawn' },
};

export class DriverBrain {
  constructor(kart, difficulty) {
    this.kart = kart;
    this.persona = PERSONALITIES[kart.rosterIndex] || PERSONALITIES[1];
    this.difficulty = difficulty;
    this.wanderPhase = kart.rosterIndex * 1.7;
    this.itemTimer = 0;
    this.mistakeTimer = 0;
    this.mistakeSteer = 0;
    this.driftHold = 0;
    this.stuckTimer = 0;
  }

  // Returns the same input shape the player's keyboard produces.
  think(race, dt, events) {
    const kart = this.kart;
    const p = this.persona;
    if (kart.finished) return { throttle: 0.55, steer: this.steerToward(race, 0), drift: false };

    // Rubber band + difficulty + personality set the pace.
    const player = race.player;
    const gap = (player.progress - kart.progress) / SAMPLES; // laps behind player
    const band = clamp(gap * 0.14, -this.difficulty.rubber, this.difficulty.rubber);
    kart.topSpeedFactor = this.difficulty.aiSpeed * (0.94 + p.skill * 0.09) + band;

    // Occasional human-ish mistakes: a wide line held a beat too long.
    this.mistakeTimer -= dt;
    if (this.mistakeTimer <= 0 && race.rng() < dt * 0.045 * (1.15 - p.skill)) {
      this.mistakeTimer = 0.7 + race.rng() * 0.8;
      this.mistakeSteer = (race.rng() < 0.5 ? -1 : 1) * (0.35 + race.rng() * 0.4);
    }
    const mistake = this.mistakeTimer > 0 ? this.mistakeSteer : 0;

    // Racing line: apex-seeking offset that breathes with the corners.
    const ahead = CENTER[(kart.sampleIndex + 34) % SAMPLES];
    const apex = clamp(-Math.sign(wrapAngle(Math.atan2(ahead.ty, ahead.tx) - kart.heading)) * ahead.curve, -1, 1);
    const wander = Math.sin(race.time * 0.35 + this.wanderPhase) * 0.22;
    let lateral = clamp(p.line + wander + apex * 0.35, -0.82, 0.82) * (ROAD_HALF - 30);

    // Dodge hazards and slower karts directly ahead.
    lateral += this.avoidOffset(race);
    lateral = clamp(lateral, -(ROAD_HALF - 18), ROAD_HALF - 18);

    const steer = clamp(this.steerToward(race, lateral) + mistake, -1, 1);

    // Throttle by how hard the road bends over the next stretch.
    const bend = Math.max(
      CENTER[(kart.sampleIndex + 18) % SAMPLES].curve,
      CENTER[(kart.sampleIndex + 40) % SAMPLES].curve * 0.9,
    );
    const targetSpeed = 432 * clamp(1.12 - bend * (0.62 - p.skill * 0.16), 0.42, 1.05);
    let throttle = kart.forwardSpeed < targetSpeed ? 1 : kart.forwardSpeed > targetSpeed + 70 ? -0.55 : 0.25;
    if (kart.surface === 'off') throttle = 1;

    // Drift the sharp ones if this driver likes to slide.
    const sharp = bend > 0.52 && kart.forwardSpeed > 235;
    if (sharp && Math.abs(steer) > 0.45 && race.rng() < p.drift) this.driftHold = 0.85;
    this.driftHold = Math.max(0, this.driftHold - dt);
    const drift = this.driftHold > 0 && Math.abs(steer) > 0.2;

    // Stuck against the scenery or spun facing traffic: reverse out.
    if (kart.speed < 26 && race.time > 2 && kart.spinTime <= 0) this.stuckTimer += dt;
    else this.stuckTimer = 0;
    if (this.stuckTimer > 1.1) {
      throttle = -1;
      if (this.stuckTimer > 1.9) this.stuckTimer = 0;
    }

    this.maybeUseItem(race, dt, events);
    return { throttle, steer, drift };
  }

  steerToward(race, lateral) {
    const kart = this.kart;
    // Knocked far off the road: head back to the tarmac first, race second.
    if (kart.surface === 'off' && kart.roadDist > 150) {
      const s = CENTER[kart.sampleIndex];
      const want = Math.atan2(s.y - kart.y, s.x - kart.x);
      return clamp(wrapAngle(want - kart.heading) * 2.1, -1, 1);
    }
    const lookAhead = 46 + kart.speed * 0.34;
    const idx = (kart.sampleIndex + Math.round(lookAhead / (6051 / SAMPLES))) % SAMPLES;
    const s = CENTER[idx];
    const tx = s.x + s.nx * lateral;
    const ty = s.y + s.ny * lateral;
    const want = Math.atan2(ty - kart.y, tx - kart.x);
    return clamp(wrapAngle(want - kart.heading) * 2.1, -1, 1);
  }

  avoidOffset(race) {
    const kart = this.kart;
    let offset = 0;
    const fx = Math.cos(kart.heading);
    const fy = Math.sin(kart.heading);
    const consider = (x, y, strength) => {
      const dx = x - kart.x;
      const dy = y - kart.y;
      const ahead = dx * fx + dy * fy;
      const side = -dx * fy + dy * fx;
      if (ahead > 10 && ahead < 150 && Math.abs(side) < 52) {
        offset += (side > 0 ? -1 : 1) * strength * (1 - ahead / 170);
      }
    };
    for (const h of race.hazards) consider(h.x, h.y, 66);
    for (const other of race.karts) {
      if (other !== kart && other.speed < kart.speed - 60) consider(other.x, other.y, 40);
    }
    return clamp(offset, -70, 70);
  }

  maybeUseItem(race, dt, events) {
    const kart = this.kart;
    if (!kart.item || kart.rouletteTime > 0) {
      this.itemTimer = 0;
      return;
    }
    this.itemTimer += dt;
    const p = this.persona;
    const kind = kart.item;
    let ready = this.itemTimer > p.itemDelay;
    if (kind === 'kite') {
      // Fire when the kart ahead is in honest range.
      const ahead = race.karts.some((o) => o !== kart && o.progress > kart.progress && o.progress - kart.progress < 95);
      ready = ready && ahead;
    }
    if (kind === 'umbrella') ready = this.itemTimer > 0.4;
    if (kind === 'golden') ready = this.itemTimer > 0.5;
    if ((kind === 'oil' || kind === 'crackers') && kart.position <= 2) ready = this.itemTimer > 0.8;
    if (ready && race.rng() < 0.35 + p.aggression * 0.65) {
      if (useItem(race, kart, events)) this.itemTimer = 0;
    }
  }
}
